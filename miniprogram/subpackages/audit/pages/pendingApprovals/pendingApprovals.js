const appToast = require('../../../../utils/appToast');
const feedbackCopy = require('../../../../locales/zh-CN/requestFeedback');
const signingCopy = require('../../package-resources/locales/zh-CN/auditSigning');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/pendingApprovals/pendingApprovals');
const boardCopy = require('../../package-resources/locales/zh-CN/workflowBoard').audit;
const { auditActionLabels, buildAuditBoard, pendingInsightSource } = require('../../../../utils/workflowBoard');
const insightCopy = require('../../../../locales/zh-CN/workspaceInsights');
const { buildInsights } = require('../../../../utils/workspaceInsights');
const actionLabels = auditActionLabels(localeCopy, signingCopy);
const { callFunction, getErrorText, showShortToast } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const workContextView = require('../../utils/workContextView');
const { formatSystemClock, formatAbsoluteDate } = require('../../../../utils/dateTime');

const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

function pendingInsights(rows, selection) {
  if (!selection || !rows.length) return null;
  const source = pendingInsightSource(rows, insightCopy, formatAbsoluteDate, actionLabels, boardCopy.other);
  return buildInsights(source, selection, insightCopy);
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('loadData onLoad openWorkContextGuide viewDetail')],
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  onLoad() {
    this.applyNavigationBarMetrics();
  },
  data: {
    signingCopy,
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    navRefreshing: false,
    localeCopy,
    pending: [],
    pendingBoard: null,
    insightTitle: insightCopy.audit.title,
    insights: null,
    loadError: '',
    loading: false,
    lastUpdateTime: '',
    lastPendingCount: 0,
    activeWorkContext: null,
    hasActiveAssignment: false
  },

  _pollTimer: null,
  _isPageVisible: true,
  _pendingRevision: '',

  onShow() {
    this._isPageVisible = true;
    const organizationState = orgSession.consume(this);
    if (!organizationState.snapshot.token) return reLaunchTrustedRoute('/subpackages/main/pages/login/login');
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this._pendingRevision = '';
      this.setData({ pending: [], pendingBoard: null, insights: null, lastPendingCount: 0, lastUpdateTime: '', loading: false, loadError: '' });
    }
    this.refreshActiveWorkContext();
    if (this.data.hasActiveAssignment) {
      this.loadData();
      this.startPolling();
    } else {
      this.setData({ pending: [], pendingBoard: null, insights: null, loading: false, loadError: '', lastPendingCount: 0, lastUpdateTime: '' });
      this.stopPolling();
    }
  },

  onHide() {
    this._isPageVisible = false;
    orgSession.invalidateRequests(this);
    this.stopPolling();
    if (this.data.loading || this.data.navRefreshing) this.setData({ loading: false, navRefreshing: false });
  },

  onUnload() {
    this._isPageVisible = false;
    this.stopPolling();
    orgSession.invalidateRequests(this);
  },

  async onPullDownRefresh() {
    const request = orgSession.beginRequest(this, 'pendingRefresh');
    this.setData({ navRefreshing: true });
    await this.loadData();
    if (!orgSession.isRequestCurrent(this, request)) return;
    this.setData({ navRefreshing: false });
    wx.stopPullDownRefresh();
  },

  // ═══ Polling: check every 30s for new pending approvals ═══
  startPolling() {
    this.stopPolling();
    let that = this;
    this._pollTimer = setInterval(function() {
      if (that._isPageVisible) {
        that.checkForUpdates();
      }
    }, 30000); // 30 seconds
  },

  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  async checkForUpdates() {
    if (!this._isPageVisible || !this.data.hasActiveAssignment || this.data.loading || this.data.loadError) return;
    // 手动刷新开始后，之前发出的轮询不能再触发一次读取。
    const request = orgSession.beginRequest(this, 'pendingApprovals');
    try {
      const res = await callFunction({ name: 'checkPendingCount', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (!res || res.status !== 'success') return this._handleReadFailure(res, true);
      const first = this.data.pending[0];
      const changed = res.pendingRevision
        ? res.pendingRevision !== this._pendingRevision
        : first && first.createdAt && res.latestAt && res.latestAt !== first.createdAt;
      if (res.count !== this.data.lastPendingCount || changed) return this.loadData();
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this._handleReadFailure(e, true);
    }
  },

  async loadData() {
    if (!this.data.hasActiveAssignment) return;
    const request = orgSession.beginRequest(this, 'pendingApprovals');
    this.setData({ loading: true, loadError: '' });
    try {
      const res = await callFunction({ name: 'listPendingApprovals', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res && res.status === 'success' && Array.isArray(res.pending)
          && res.pending.every(row => row && row.id && row.submissionId)) {
        const current = this.data.activeWorkContext || {};
        const pending = res.pending.map(function(item) {
          const row = workContextView.normalizePendingItem(item, current);
          const action = actionLabels[row.actionType] || boardCopy.other;
          row.stepSummary = localeCopy.stepSummary(row.sortOrder, action, row.round);
          row.organizationLabel = row.requiredOrganizationName ? localeCopy.organizationLabel(row.requiredOrganizationName) : '';
          row.eligibleContextTexts = row.eligibleContextLabels.map(localeCopy.canProcessWithRole);
          return row;
        });
        this._pendingRevision = res.pendingRevision || '';
        this.setData({
          pending,
          pendingBoard: buildAuditBoard(pending, boardCopy, localeCopy),
          insights: pendingInsights(pending, this.data.insights && this.data.insights.selection),
          loading: false,
          lastPendingCount: pending.length,
          lastUpdateTime: this._formatTime()
        });
      } else {
        throw res;
      }
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this._handleReadFailure(e);
    }
  },

  _handleReadFailure(error, polling) {
    const denied = workContextView.isContextFailure(error) || (error && error.statusCode === 403);
    // 轮询暂时失败时保留上次刷新时间；已明确失权时，列表和汇总一起清空。
    if (polling && !denied) return;
    const loadError = denied ? localeCopy.noAssignmentActionDescription : getErrorText(error, feedbackCopy.readFailed) || feedbackCopy.readFailed;
    this._pendingRevision = '';
    this.setData({ pending: [], pendingBoard: null, insights: null, lastPendingCount: 0, lastUpdateTime: '', loadError, loading: false });
    if (denied) this.showWorkContextGuide(loadError);
    else showShortToast(loadError);
  },

  onInsightChange(e) {
    if (!this.data.pendingBoard || this.data.loading || this.data.loadError || !this.data.hasActiveAssignment) return;
    this.setData({ insights: pendingInsights(this.data.pending, e.detail.value) });
  },

  _formatTime() {
    return formatSystemClock(Date.now(), true);
  },

  refreshActiveWorkContext() {
    const snapshot = orgSession.getSnapshot();
    const current = workContextView.normalizeCurrentWorkContext(
      authContext.getWorkContexts(),
      authContext.getSelection(),
      authContext.getRuntimeProfile(snapshot.role) || {}
    );
    this.setData({ activeWorkContext: current, hasActiveAssignment: current.hasAssignment });
  },

  showWorkContextGuide(message) {
    appToast.showModal({
      title: localeCopy.workContextRequiredTitle,
      content: message || localeCopy.workContextRequiredDescription,
      confirmText: localeCopy.switchWorkContext,
      cancelText: localeCopy.cancel,
      success(result) {
        if (result.confirm) navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
      }
    });
  },

  openWorkContextGuide() {
    this.showWorkContextGuide(localeCopy.noAssignmentActionDescription);
  },

  viewDetail(e) {
    const item = (this.data.pending || []).find(function(row) {
      return row.submissionId === e.currentTarget.dataset.submissionId;
    });
    if (!item || this.data.loadError || !this.data.hasActiveAssignment) return;
    if (item.requiresContextSwitch) {
      const contextText = item.eligibleContextLabels.length
        ? localeCopy.switchToEligibleRoles(item.eligibleContextLabels.join(localeCopy.assignmentSeparator))
        : localeCopy.workContextRequiredDescription;
      this.showWorkContextGuide(contextText);
      return;
    }
    let submissionId = e.currentTarget.dataset.submissionId;
    navigateToTrustedRoute('/subpackages/audit/pages/submissionDetail/submissionDetail?id=' + submissionId);
  }
});
