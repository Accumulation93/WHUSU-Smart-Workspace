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

const { venueApprovalRequest, venueApprovalOutdated, venueApprovalChanged } = require('../../utils/venueApprovalAction');
const directApprovalCopy = require('../../package-resources/locales/zh-CN/approvalDirect');

function emptyNextApprovers() {
  return {
    canDesignateNext: false, nextApproverLoading: false, nextApproverPickerVisible: false,
    nextApproverCandidates: [], nextApproverAssignmentIds: [], nextApproverSelections: []
  };
}

function closedApproval() {
  return {
    ...emptyNextApprovers(), approvalVisible: false, approvalTarget: null, approvalAction: '',
    approvalComment: '', approvalSubmitting: false, expandedNodeKey: ''
  };
}

Component({
  behaviors: [require('../../../../utils/operationEvents').use('closeApproval goApprovalHistory goWorkContextSwitch loadData openApprove openNextApproverPicker openReject submitApproval toggleFlowNode viewDetail'), require('../../../../utils/dialogFocus').dialogFocusBehavior],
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

    ...closedApproval()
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
        ...closedApproval(), loading: false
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
      this.setData({ pending: [], loading: false, loadFailed: false, loaded: false, pendingErrorText: '',
        lastPendingCount: 0, lastPendingSignature: '', lastUpdateTime: '', ...closedApproval() });
    }
    this.triggerEvent('dialogchange', { visible: false });
  },

  _onVenueChanged(change) {
    if (change && change === this._localVenueChange) return;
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
    return this._readPending(true);
  },

  _pendingReadFailure(error, polling) {
    const denied = Number(error && error.statusCode) === 403 || ['forbidden', 'permission_denied', 'authorization_forbidden']
      .some(code => error && (error.status === code || error.code === code));
    if (polling && !denied) return;
    const message = getErrorText(error, localeCopy.copy_e52119b17e);
    const patch = { loadFailed: true, pendingErrorText: message };
    if (!polling) patch.loading = false;
    if (denied) {
      orgSession.beginRequest(this, 'pendingVenueCandidates');
      orgSession.beginRequest(this, 'pendingVenueSubmit');
      Object.assign(patch, {
        pending: [], loaded: false, lastPendingCount: 0, lastPendingSignature: '', lastUpdateTime: '',
        ...closedApproval()
      });
    }
    const notify = !polling || this.data.approvalVisible;
    this.setData(patch);
    if (message && notify) showShortToast(message);
  },

  loadData() {
    return this._readPending(false);
  },

  async _readPending(polling) {
    if (!this._isPageVisible || this.data.approvalSubmitting) return;
    const request = orgSession.beginRequest(this, 'pendingVenueApprovals');
    if (!polling) this.setData({ loading: true });
    try {
      const res = await callFunction({ name: 'listPendingVenueApprovals', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success' && Array.isArray(res.pending)) {
        const signature = this._buildPendingSignature(res.pending);
        const viewing = this.data.approvalVisible && !this.data.approvalAction;
        if (polling && !viewing && !this.data.loadFailed && this.data.loaded
          && signature === this.data.lastPendingSignature && res.pending.length === this.data.lastPendingCount) {
          this.setData({ lastUpdateTime: this._formatTime() });
          return;
        }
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
        const patch = {
          loading: false,
          pendingErrorText: '',
          loadFailed: false,
          loaded: true,
          pending: pending,
          lastPendingCount: pending.length,
          lastPendingSignature: signature,
          lastUpdateTime: this._formatTime()
        };
        const target = this.data.approvalTarget;
        // 只读详情允许查看其他岗位的待办，不能把不可办理误判为已撤回。
        const latest = viewing && target && pending.find(item => item.id === target.id);
        const outdated = this.data.approvalVisible && (viewing
          ? !latest || (latest.status && latest.status !== 'pending')
          : venueApprovalOutdated(target, pending));
        if (outdated) {
          orgSession.beginRequest(this, 'pendingVenueCandidates');
          Object.assign(patch, closedApproval());
        } else if (viewing) {
          patch.approvalTarget = latest;
        }
        this.setData(patch);
        if (outdated) showShortToast(directApprovalCopy.directApproveChanged);
        return pending.length;
      } else this._pendingReadFailure(res, polling);
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this._pendingReadFailure(e, polling);
    }
  },

  _formatTime() {
    return formatSystemClock(Date.now(), true);
  },

  // ═══ Approval actions ═══

  openApprove(e) {
    if (!this._isPageVisible || this.data.approvalSubmitting || this.data.loading || this.data.loadFailed || !this.data.loaded) return;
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
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({
      ...emptyNextApprovers(),
      approvalVisible: true,
      approvalTarget: item,
      approvalAction: 'approve',
      approvalComment: '',
      canDesignateNext: Boolean(canDesignateNext)
    });
  },

  goApprovalHistory() {
    navigateToTrustedRoute('/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory');
  },

  openReject(e) {
    if (!this._isPageVisible || this.data.approvalSubmitting || this.data.loading || this.data.loadFailed || !this.data.loaded) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return p.id === id; });
    if (!item) return;
    if (!this._guardApprovalContext(item)) return;
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({
      ...emptyNextApprovers(),
      approvalVisible: true,
      approvalTarget: item,
      approvalAction: 'reject',
      approvalComment: ''
    });
  },

  closeApproval() {
    if (this.data.approvalSubmitting) return;
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    orgSession.beginRequest(this, 'pendingVenueSubmit');
    this.setData(closedApproval());
  },

  onApprovalCommentInput(e) {
    if (!this._isPageVisible || !this.data.approvalVisible || !this.data.approvalAction || this.data.approvalSubmitting) return;
    this.setData({ approvalComment: e.detail.value });
  },

  async openNextApproverPicker() {
    if (!this._isPageVisible || !this.data.approvalVisible || this.data.approvalSubmitting
      || this.data.nextApproverLoading || this.data.nextApproverPickerVisible
      || this.data.loadFailed || !this.data.loaded || this.data.loading) return;
    const target = this.data.approvalTarget;
    if (!target || !this.data.canDesignateNext || this.data.approvalAction !== 'approve') return showActionIssue('changed');
    const request = orgSession.beginRequest(this, 'pendingVenueCandidates');
    const current = () => this._isPageVisible && orgSession.isRequestCurrent(this, request)
      && this.data.approvalTarget === target && this.data.approvalVisible && !this.data.approvalSubmitting;
    this.setData({ nextApproverLoading: true });
    try {
      const res = await callFunction({
        name: 'listVenueApproverCandidates',
        data: { bookingId: target.id, flowId: target.currentFlowId }
      });
      if (!current()) return;
      if (res.status === 'success' && Array.isArray(res.candidates)) {
        this.setData({
          nextApproverLoading: false,
          nextApproverPickerVisible: true,
          nextApproverCandidates: decorateApproverCandidates(res.candidates)
        });
      } else showShortToast(localeCopy.copy_e58fa637eb);
    } catch (e) {
      if (current()) showShortToast(getErrorText(e, localeCopy.copy_e58fa637eb));
    } finally {
      if (current() && this.data.nextApproverLoading) this.setData({ nextApproverLoading: false });
    }
  },

  closeNextApproverPicker() {
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({ nextApproverLoading: false, nextApproverPickerVisible: false, nextApproverCandidates: [] });
  },

  confirmNextApprovers(e) {
    if (!this._isPageVisible || !this.data.nextApproverPickerVisible || !this.data.approvalVisible
      || this.data.approvalAction !== 'approve' || this.data.approvalSubmitting) return;
    if (!this.data.approvalTarget || !this.data.canDesignateNext) {
      this.closeNextApproverPicker();
      return showActionIssue('changed');
    }
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    const detail = e.detail || {};
    const items = Array.isArray(detail.items) ? detail.items : [];
    this.setData({
      nextApproverAssignmentIds: Array.isArray(detail.keys) ? detail.keys : [],
      nextApproverSelections: items,
      nextApproverPickerVisible: false, nextApproverCandidates: []
    });
  },

  async submitApproval() {
    if (!this._isPageVisible || this.data.approvalSubmitting || this.data.loading || this.data.loadFailed || !this.data.loaded
      || this.data.nextApproverLoading || this.data.nextApproverPickerVisible) return;
    const { approvalTarget: target, approvalAction: action, approvalComment: comment } = this.data;

    if (!target || !action) {
      if (this.data.approvalVisible) showActionIssue('changed');
      return;
    }
    if (!this._guardApprovalContext(target)) return;

    const operation = venueApprovalRequest(target, action, comment);
    operation.data.nextApproverAssignmentIds = action === 'approve' ? (this.data.nextApproverAssignmentIds || []) : [];

    orgSession.beginRequest(this, 'pendingVenueApprovals');
    const request = orgSession.beginRequest(this, 'pendingVenueSubmit');
    const current = () => this._isPageVisible && orgSession.isRequestCurrent(this, request)
      && this.data.approvalTarget === target && this.data.approvalAction === action;
    this.setData({ approvalSubmitting: true });
    try {
      const res = await callFunction(operation);
      if (!current()) return;
      if (venueApprovalChanged(res, action)) {
        this.setData(closedApproval());
        showShortToast(directApprovalCopy.directApproveChanged);
        return this.loadData();
      }
      if (res.status === 'success') {
        if (operation.name === 'approveVenueBookingStep') showShortToast(localeCopy.stepApproved, 'success');
        const pending = this.data.pending.filter(item => item.id !== target.id);
        this.setData({
          ...closedApproval(), pending,
          lastPendingCount: pending.length,
          lastPendingSignature: this._buildPendingSignature(pending),
          lastUpdateTime: this._formatTime()
        });
        eventBus.emit('approval:done');
        // 自动通过可能跨越多步，管理页与宿主角标共用本次回读的结果。
        const pendingCount = await this.loadData();
        if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
        this._localVenueChange = { reason: action, bookingId: target.id, pendingCount };
        try {
          eventBus.emit('venue:changed', this._localVenueChange);
        } finally {
          this._localVenueChange = null;
        }
      } else if (res.status === 'forbidden') {
        showWorkContextModal({
          content: localeCopy.requiredContextGeneric,
          onConfirm: () => { if (current()) this.goWorkContextSwitch(); }
        });
      } else {
        showShortToast(getErrorText(createResultError(res, localeCopy.copy_0531ed9e78)));
      }
    } catch (e) {
      if (!current()) return;
      showShortToast(getErrorText(e, localeCopy.copy_0531ed9e78));
    } finally {
      if (current()) this.setData({ approvalSubmitting: false });
    }
  },

  // ═══ Navigation ═══

  viewDetail(e) {
    if (!this._isPageVisible || this.data.approvalSubmitting || this.data.loading || this.data.loadFailed || !this.data.loaded) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return p.id === id; });
    if (item) {
      orgSession.beginRequest(this, 'pendingVenueCandidates');
      this.setData({
        ...emptyNextApprovers(),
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
