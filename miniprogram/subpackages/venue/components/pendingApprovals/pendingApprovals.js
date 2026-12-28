const showActionIssue = require('../../package-resources/utils/actionFeedback');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals');
const { callFunction, createResultError, getErrorText, showShortToast } = require('../../../../utils/api');
const { buildFlowTimeline } = require('../../utils/flowTimeline');
const eventBus = require('../../../../utils/eventBus');
const orgSession = require('../../../../utils/orgSession');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const { formatSystemClock } = require('../../../../utils/dateTime');
const {
  decoratePendingBooking,
  decorateApproverCandidates,
  showWorkContextModal
} = require('../../utils/workContextPresentation');

function isFlowApprovalTarget(record) {
  const target = record && typeof record === 'object' ? record : {};
  const progress = target.approvalProgress && typeof target.approvalProgress === 'object'
    ? target.approvalProgress
    : target;
  const flowId = progress.flowId === undefined ? target.approvalFlowId : progress.flowId;
  const currentStep = progress.currentStep === undefined
    ? target.approvalCurrentStep
    : progress.currentStep;
  const stepText = currentStep === null || currentStep === undefined ? '' : String(currentStep).trim();
  const stepIndex = Number(currentStep);
  return Boolean(String(flowId || '').trim())
    && Boolean(stepText)
    && Number.isInteger(stepIndex)
    && stepIndex >= 0;
}

function resolveVenueApprovalEndpoint(record, action) {
  const flowManaged = isFlowApprovalTarget(record);
  if (action === 'approve') {
    return flowManaged ? 'approveVenueBookingStep' : 'approveVenueBooking';
  }
  return flowManaged ? 'rejectVenueBookingStep' : 'rejectVenueBooking';
}

Component({
  behaviors: [require('../../../../utils/dialogFocus').dialogFocusBehavior],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    active: { type: Boolean, value: true, observer: '_syncActive' }
  },
  observers: {
    'approvalVisible,nextApproverPickerVisible': function(approvalVisible, nextApproverPickerVisible) {
      this.triggerEvent('dialogchange', { visible: Boolean(approvalVisible || nextApproverPickerVisible) });
    }
  },
  lifetimes: {
    attached() {
      this._attached = true;
      this._pageVisible = true;
      this._syncActive();
    },
    detached() {
      this._attached = false;
      this._suspend();
    }
  },
  pageLifetimes: {
    show() { this._pageVisible = true; this._syncActive(); },
    hide() { this._pageVisible = false; this._syncActive(); }
  },
  data: {
    localeCopy,
    pending: [],
    loading: false,
    pendingErrorText: '',
    loadFailed: false,
    loaded: false,
    lastUpdateTime: '',
    lastPendingCount: 0,
    lastPendingSignature: '',

    // Approval popup
    approvalVisible: false,
    approvalTarget: null,       // the booking being approved/rejected
    approvalAction: '',         // 'approve' | 'reject'
    approvalComment: '',
    approvalSubmitting: false,
    canDesignateNext: false,
    nextApproverPickerVisible: false,
    nextApproverCandidates: [],
    nextApproverAssignmentIds: [],
    nextApproverSelections: [],

    // ── Expandable flow ──
    expandedNodeKey: '',
  },

  methods: {
  _syncActive() {
    if (!this._attached) return;
    if (!this.data.active || !this._pageVisible) { this._suspend(); return; }
    if (this._isPageVisible) return;
    this._isPageVisible = true;
    const organizationState = orgSession.consume(this);
    if (organizationState.changed) {
      this._clearApprovalSyncTimer();
      orgSession.invalidateRequests(this);
      this.setData({
        pending: [], loadFailed: false, loaded: false, lastPendingCount: 0, lastPendingSignature: '', lastUpdateTime: '',
        approvalVisible: false, approvalTarget: null, expandedNodeKey: '', loading: false
      });
    }
    this.loadData();
    this.startPolling();
    if (!this._boundVenueChanged) {
      this._boundVenueChanged = this._onVenueChanged.bind(this);
      eventBus.on('venue:changed', this._boundVenueChanged);
    }
  },

  _suspend() {
    this._isPageVisible = false;
    orgSession.invalidateRequests(this);
    this._clearApprovalSyncTimer();
    this.stopPolling();
    if (this._boundVenueChanged) {
      eventBus.off('venue:changed', this._boundVenueChanged);
      this._boundVenueChanged = null;
    }
    if (this._attached) {
      this.setData({ pending: [], loading: false, loadFailed: false, loaded: false, approvalVisible: false, approvalTarget: null,
        approvalAction: '', approvalComment: '', nextApproverPickerVisible: false,
        nextApproverCandidates: [], nextApproverAssignmentIds: [], nextApproverSelections: [],
        expandedNodeKey: '', approvalSubmitting: false });
    }
    this.triggerEvent('dialogchange', { visible: false });
  },

  _onVenueChanged() {
    if (this._isPageVisible) this.loadData();
  },

  _buildPendingSignature(pending) {
    return (pending || []).map(function(item) {
      return [
        item.id,
        item.status,
        item.approvalCurrentStep,
        item.approvalTotalSteps,
        item.currentStepName,
        item.currentFlowId,
        item.canProcessInCurrentContext === true ? '1' : '0',
        item.candidateMissing === true ? '1' : '0',
        (item.flowSummary || []).map(function(flow) {
          return [flow.flowId, flow.stepIndex, flow.active ? 1 : 0, flow.completed ? 1 : 0,
            flow.superseded ? 1 : 0, Object.keys(flow.designated || {}).join(',')].join(',');
        }).join(';'),
        item.createdAt
      ].join(':');
    }).sort().join('|');
  },

  // ═══ Polling ═══
  startPolling() {
    this.stopPolling();
    let that = this;
    this._pollTimer = setInterval(function() {
      if (that._isPageVisible) {
        that.checkForUpdates();
      }
    }, 30000);
  },

  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  _clearApprovalSyncTimer() {
    if (!this._approvalSyncTimer) return;
    clearTimeout(this._approvalSyncTimer);
    this._approvalSyncTimer = null;
  },

  _scheduleApprovalSync() {
    this._clearApprovalSyncTimer();
    const request = orgSession.beginRequest(this, 'pendingVenueApprovalSyncDelay');
    this._approvalSyncTimer = setTimeout(() => {
      this._approvalSyncTimer = null;
      if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
      this.loadData();
    }, 2000);
  },

  async checkForUpdates() {
    if (!this._isPageVisible || this.data.loading || this.data.approvalSubmitting) return;
    const request = orgSession.beginRequest(this, 'pendingVenueApprovals');
    try {
      const res = await callFunction({ name: 'listPendingVenueApprovals', data: {} });
      if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success' && Array.isArray(res.pending)) {
        const pending = res.pending;
        let count = pending.length;
        let signature = this._buildPendingSignature(pending);
        if (this.data.loadFailed || count !== this.data.lastPendingCount || signature !== this.data.lastPendingSignature) {
          this.loadData();
        } else if (count > 0) {
          this.setData({ lastUpdateTime: this._formatTime() });
        }
      } else this._pendingReadFailure(res, true);
    } catch (e) {
      if (this._isPageVisible && orgSession.isRequestCurrent(this, request)) this._pendingReadFailure(e, true);
    }
  },

  _pendingReadFailure(error, polling) {
    const denied = Number(error && error.statusCode) === 403 || ['forbidden', 'permission_denied', 'authorization_forbidden']
      .some(code => error && (error.status === code || error.code === code));
    if (polling && !denied) return;
    const message = getErrorText(error, localeCopy.copy_e52119b17e);
    const patch = { loadFailed: true, pendingErrorText: message };
    if (denied) {
      orgSession.beginRequest(this, 'pendingVenueCandidates');
      Object.assign(patch, {
        pending: [], loaded: false, lastPendingCount: 0, lastPendingSignature: '', lastUpdateTime: '',
        approvalVisible: false, approvalTarget: null, approvalAction: '', approvalComment: '', expandedNodeKey: '',
        nextApproverPickerVisible: false, nextApproverCandidates: [], canDesignateNext: false,
        nextApproverAssignmentIds: [], nextApproverSelections: []
      });
    }
    const notify = !polling || this.data.approvalVisible;
    this.setData(patch);
    if (message && notify) showShortToast(message);
  },

  async loadData() {
    if (!this._isPageVisible) return;
    const request = orgSession.beginRequest(this, 'pendingVenueApprovals');
    this.setData({ loading: true });
    try {
      let res = await callFunction({ name: 'listPendingVenueApprovals', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success' && Array.isArray(res.pending)) {
        const pending = res.pending.map(function(rawItem) {
          const item = decoratePendingBooking(rawItem);
          if (item.approvalTotalSteps > 0) {
            item._approvalPercent = Math.round(item.approvalCurrentStep / item.approvalTotalSteps * 100);
          } else {
            item._approvalPercent = 0;
          }
          // Build full flow timeline using shared utility
          item._flowTimeline = buildFlowTimeline({
            totalSteps: item.approvalTotalSteps,
            currentStep: item.approvalCurrentStep,
            isApproved: item.approvalCurrentStep >= item.approvalTotalSteps,
            isRejected: false,
            rejectStep: -1,
            flowId: item.currentFlowId,
            flowSteps: item.flowSteps || [],
            snapshots: item.snapshots || []
          });
          return item;
        });
        this.setData({
          pendingErrorText: '',
          loadFailed: false,
          loaded: true,
          pending: pending,
          lastPendingCount: pending.length,
          lastPendingSignature: this._buildPendingSignature(pending),
          lastUpdateTime: this._formatTime()
        });
      } else this._pendingReadFailure(res);
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this._pendingReadFailure(e);
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ loading: false });
    }
  },

  _formatTime() {
    return formatSystemClock(Date.now(), true);
  },

  // ═══ Approval actions ═══

  openApprove(e) {
    if (this.data.loading || this.data.loadFailed || !this.data.loaded) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return p.id === id; });
    if (!item) return;
    if (!this._guardApprovalContext(item)) return;
    const flow = (item.flowSummary || []).find(function(current) {
      return current.flowId === item.currentFlowId;
    });
    const canDesignateNext = flow
      && flow.allowDesignateNext
      && Number(flow.stepIndex) + 1 < Number(flow.totalSteps);
    this.setData({
      approvalVisible: true,
      approvalTarget: item,
      approvalAction: 'approve',
      approvalComment: '',
      canDesignateNext: Boolean(canDesignateNext),
      nextApproverAssignmentIds: [],
      nextApproverSelections: []
    });
  },

  goApprovalHistory() {
    navigateToTrustedRoute('/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory');
  },

  openReject(e) {
    if (this.data.loading || this.data.loadFailed || !this.data.loaded) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return p.id === id; });
    if (!item) return;
    if (!this._guardApprovalContext(item)) return;
    this.setData({
      approvalVisible: true,
      approvalTarget: item,
      approvalAction: 'reject',
      approvalComment: ''
    });
  },

  closeApproval() {
    if (this.data.approvalSubmitting) return;
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({ approvalVisible: false, approvalTarget: null, approvalAction: '', approvalComment: '', expandedNodeKey: '',
      nextApproverPickerVisible: false, nextApproverCandidates: [], nextApproverAssignmentIds: [], nextApproverSelections: [], canDesignateNext: false });
  },

  onApprovalCommentInput(e) {
    this.setData({ approvalComment: e.detail.value });
  },

  async openNextApproverPicker() {
    const request = orgSession.beginRequest(this, 'pendingVenueCandidates');
    try {
      const target = this.data.approvalTarget;
      if (!target || !this.data.canDesignateNext || this.data.approvalAction !== 'approve') return showActionIssue('changed');
      const res = await callFunction({
        name: 'listVenueApproverCandidates',
        data: { bookingId: target.id, flowId: target.currentFlowId }
      });
      if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request) || this.data.approvalTarget !== target) return;
      if (res.status === 'success') {
        this.setData({
          nextApproverPickerVisible: true,
          nextApproverCandidates: decorateApproverCandidates(res.candidates)
        });
      } else showShortToast(localeCopy.copy_e58fa637eb);
    } catch (e) {
      if (this._isPageVisible && orgSession.isRequestCurrent(this, request)) showShortToast(getErrorText(e, localeCopy.copy_e58fa637eb));
    }
  },

  closeNextApproverPicker() {
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({ nextApproverPickerVisible: false });
  },

  confirmNextApprovers(e) {
    const detail = e.detail || {};
    const items = Array.isArray(detail.items) ? detail.items : [];
    this.setData({
      nextApproverAssignmentIds: Array.isArray(detail.keys) ? detail.keys : [],
      nextApproverSelections: items,
      nextApproverPickerVisible: false
    });
  },

  async submitApproval() {
    if (!this._isPageVisible || this.data.approvalSubmitting || this.data.loading || this.data.loadFailed || !this.data.loaded) return;
    let that = this;
    let target = this.data.approvalTarget;
    let action = this.data.approvalAction;
    let comment = this.data.approvalComment;

    if (!target || !action) {
      if (this.data.approvalVisible) showActionIssue('changed');
      return;
    }
    if (!this._guardApprovalContext(target)) return;

    let endpoint = resolveVenueApprovalEndpoint(target, action);

    const request = orgSession.beginRequest(this, 'pendingVenueSubmit');
    this.setData({ approvalSubmitting: true });
    try {
      let res = await callFunction({
        name: endpoint,
        data: {
          id: target.id,
          comment: comment,
          flowId: target.currentFlowId,
          nextApproverAssignmentIds: action === 'approve' ? (this.data.nextApproverAssignmentIds || []) : []
        }
      });
      if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success') {
        if (action === 'approve' && isFlowApprovalTarget(target)) showShortToast(localeCopy.stepApproved, 'success');
        this.setData({ approvalSubmitting: false });
        that.closeApproval();

        const targetId = target.id;
        const pending = that.data.pending.filter(function(item) { return item.id !== targetId; });
        that.setData({
          pending: pending,
          lastPendingCount: pending.length,
          lastPendingSignature: that._buildPendingSignature(pending),
          lastUpdateTime: that._formatTime()
        });

        eventBus.emit('venue:changed', { reason: action, bookingId: targetId });
        eventBus.emit('approval:done');

        // 自动通过可能跨越多步；只接受服务端重新计算后的权威待办，禁止手工猜测下一步。
        await that.loadData();
      } else if (res.status === 'forbidden') {
        showWorkContextModal({
          content: localeCopy.requiredContextGeneric,
          onConfirm: this.goWorkContextSwitch.bind(this)
        });
      } else {
        showShortToast(getErrorText(createResultError(res, localeCopy.copy_0531ed9e78)));
      }
    } catch (e) {
      if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
      showShortToast(getErrorText(e, localeCopy.copy_0531ed9e78));
    } finally {
      if (this._isPageVisible && orgSession.isRequestCurrent(this, request)) this.setData({ approvalSubmitting: false });
    }
  },

  // ═══ Navigation ═══

  viewDetail(e) {
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return p.id === id; });
    if (item) {
      this.setData({
        approvalVisible: true,
        approvalTarget: item,
        approvalAction: '',
        approvalComment: ''
      });
    }
  },

  _guardApprovalContext(item) {
    if (item && item.canProcessInCurrentContext === true) return true;
    const required = item && item._requiredContextText;
    showWorkContextModal({
      content: required
        ? localeCopy.switchToEligibleRoles(required)
        : localeCopy.requiredContextGeneric,
      onConfirm: this.goWorkContextSwitch.bind(this)
    });
    return false;
  },

  goWorkContextSwitch() {
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  // ── Expandable flow ──
  toggleFlowNode(e) {
    const key = e.currentTarget.dataset.nodeKey;
    if (!key) return;
    this.setData({ expandedNodeKey: this.data.expandedNodeKey === key ? '' : key });
  },

  noop() {}
  }
});
