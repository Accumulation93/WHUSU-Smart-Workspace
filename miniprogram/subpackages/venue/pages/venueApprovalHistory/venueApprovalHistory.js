const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory');
const { callFunction, getErrorText, showShortToast } = require('../../../../utils/api');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const { prepareVenueBookingDetail, validBookingRows } = require('../../utils/venueBookingDetail');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const STATUS_LABELS = {
  pending: localeCopy.copy_8f73640107,
  approved: localeCopy.copy_ce171a2581,
  inUse: localeCopy.copy_ad310c8780,
  completed: localeCopy.copy_2220286f1c,
  rejected: localeCopy.copy_5d5af942c5,
  cancelled: localeCopy.copy_fd4601c1f9
};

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
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    navRefreshing: false,
    localeCopy,
    history: [],
    retryAction: feedback.retryAction,
    errorText: '',
    loading: false,
    historyLoaded: false,
    currentContextText: localeCopy.copy_7c80a228a6
  },

  onHide() { orgSession.invalidateRequests(this); },
  onUnload() { orgSession.invalidateRequests(this); },

  onShow() {
    const organizationState = orgSession.consume(this);
    const role = organizationState.snapshot.role === 'admin' ? 'admin' : 'user';
    const profile = authContext.getRuntimeProfile(role) || {};
    const organizationName = organizationState.snapshot.orgName || localeCopy.copy_2b8b8bf904;
    const workContextName = profile.assignmentLabel || localeCopy.copy_5825b0b531;
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this.setData({
        history: [],
        loading: false,
        historyLoaded: false,
        currentContextText: organizationName + ' · ' + workContextName
      });
    } else {
      this.setData({ currentContextText: organizationName + ' · ' + workContextName });
    }
    this.loadData();
  },

  onPullDownRefresh() {
    const that = this;
    this.setData({ navRefreshing: true });
    this.loadData().then(function() {
      that.setData({ navRefreshing: false });
      wx.stopPullDownRefresh();
    });
  },

  async loadData() {
    const request = orgSession.beginRequest(this, 'venueApprovalHistory');
    this.setData({ loading: true, errorText: '' });
    try {
      const res = await callFunction({ name: 'listVenueApprovalHistory', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res && res.status === 'success' && validBookingRows(res.history)) {
        const history = res.history.map(function(item) {
          const displayStatus = item.displayStatus || item.status || '';
          return prepareVenueBookingDetail(Object.assign({}, item, {
            _statusLabel: STATUS_LABELS[displayStatus] || displayStatus,
            _statusClass: displayStatus
          }));
        });
        this.setData({ history: history, historyLoaded: true });
      } else {
        this.showHistoryError(res);
      }
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) {
        this.showHistoryError(error);
      }
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ loading: false });
    }
  },

  showHistoryError(error) {
    const errorText = getErrorText(error, localeCopy.copy_e52119b17e);
    this.setData({ history: [], historyLoaded: false, errorText: errorText || localeCopy.copy_e52119b17e });
    if (errorText) showShortToast(errorText);
  },

  viewDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.loading || !this.data.historyLoaded || !id) return;
    navigateToTrustedRoute('/subpackages/venue/pages/venueApprovalHistoryDetail/venueApprovalHistoryDetail?id=' + encodeURIComponent(id));
  }
});
