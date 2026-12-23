const appToast = require('../../../../utils/appToast');
const signingCopy = require('../../package-resources/locales/zh-CN/auditSigning');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/pendingApprovals/pendingApprovals');
const { callFunction, getErrorText, showShortToast } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const workContextView = require('../../utils/workContextView');
const { formatSystemClock } = require('../../../../utils/dateTime');

const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
Page({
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
    loading: false,
    lastUpdateTime: '',
    lastPendingCount: 0,
    activeWorkContext: null,
    hasActiveAssignment: false
  },

  _pollTimer: null,
  _isPageVisible: true,

  onShow() {
    this._isPageVisible = true;
    const organizationState = orgSession.consume(this);
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this.setData({ pending: [], lastPendingCount: 0, lastUpdateTime: '', loading: false });
    }
    this.refreshActiveWorkContext();
    if (this.data.hasActiveAssignment) {
      this.loadData();
      this.startPolling();
    } else {
      this.setData({ pending: [], loading: false, lastPendingCount: 0, lastUpdateTime: '' });
      this.stopPolling();
    }
  },

  onHide() {
    this._isPageVisible = false;
    orgSession.invalidateRequests(this);
    this.stopPolling();
    if (this.data.loading) this.setData({ loading: false });
  },

  onUnload() {
    this.stopPolling();
    orgSession.invalidateRequests(this);
  },

  // Pull-to-refresh handler
  onPullDownRefresh() {
    let that = this;
    this.setData({ navRefreshing: true });
    this.loadData().then(function() {
      that.setData({ navRefreshing: false });
      wx.stopPullDownRefresh();
    });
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
    const request = orgSession.beginRequest(this, 'pendingApprovalCount');
    try {
      let res = await callFunction({ name: 'checkPendingCount', data: {} });
      if (orgSession.isRequestCurrent(this, request) && res.status === 'success') {
        if (res.count !== this.data.lastPendingCount) {
          // Count changed — full reload
          this.loadData();
        } else if (res.count > 0 && res.latestAt) {
          // Update the "last update" time even if count didn't change
          this.setData({
            lastUpdateTime: this._formatTime()
          });
        }
      }
    } catch (e) {
      // Silently ignore poll failures to avoid spamming user with toast
    }
  },

  async loadData() {
    if (!this.data.hasActiveAssignment) return;
    const request = orgSession.beginRequest(this, 'pendingApprovals');
    this.setData({ loading: true });
    try {
      let res = await callFunction({ name: 'listPendingApprovals', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success') {
        const current = this.data.activeWorkContext || {};
        let pending = (res.pending || []).map(function(item) {
          const row = workContextView.normalizePendingItem(item, current);
          const action = { pass: localeCopy.copy_8e2f75159e, sign: localeCopy.copy_49cbf30d6b,
            estamp: localeCopy.copy_7e6630535d, either: signingCopy.either }[row.actionType] || localeCopy.copy_a63d02480e;
          row.stepSummary = localeCopy.stepSummary(row.sortOrder, action, row.round);
          row.organizationLabel = row.requiredOrganizationName ? localeCopy.organizationLabel(row.requiredOrganizationName) : '';
          row.eligibleContextTexts = row.eligibleContextLabels.map(localeCopy.canProcessWithRole);
          return row;
        });
        this.setData({
          pending: pending,
          lastPendingCount: pending.length,
          lastUpdateTime: this._formatTime()
        });
      } else if (res.status === 'forbidden') {
        this.showWorkContextGuide(localeCopy.workContextRequiredDescription);
      } else {
        showShortToast(res.message || localeCopy.copy_e52119b17e);
      }
    } catch (e) {
      showShortToast(getErrorText(e, localeCopy.copy_e52119b17e));
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ loading: false });
    }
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
    if (item && item.requiresContextSwitch) {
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
