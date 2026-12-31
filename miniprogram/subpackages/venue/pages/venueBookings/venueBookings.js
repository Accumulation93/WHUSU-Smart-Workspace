const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/venueBookings/venueBookings');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

const navigationCopy = require('../../../../locales/zh-CN/generated/utils/trustedNavigation');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const appToast = require('../../../../utils/appToast');
const REDIRECT_TIMEOUT_MS = 12000;

// 兼容旧入口：借用管理已统一并入场地管理页。
Page({
  behaviors: [require('../../../../utils/operationEvents').use('onLoad openManagement')],
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  data: { localeCopy, navigationTitle: localeCopy.navigationTitle, navTopPx: 0, failed: false, retry: feedback.retryAction, failure: navigationCopy.copy_4becb061c6 },
  onLoad() {
    this.applyNavigationBarMetrics();
    this.openManagement();
  },

  onShow() {
    this._hidden = false;
    if (this._pendingFailure) {
      this._pendingFailure = false;
      appToast.showToast({ title: this.data.failure, icon: 'none' });
    }
  },

  onHide() { this._hidden = true; },

  openManagement() {
    if (this._redirectAttempt || this._closed || this._hidden) return;
    const attempt = {};
    this._redirectAttempt = attempt;
    if (this.data.failed) this.setData({ failed: false });
    const finish = failed => {
      if (this._redirectAttempt !== attempt) return;
      clearTimeout(attempt.timer);
      this._redirectAttempt = null;
      if (!failed) return;
      this.setData({ failed: true });
      if (this._hidden) {
        this._pendingFailure = true;
        return;
      }
      appToast.showToast({ title: this.data.failure, icon: 'none' });
    };
    attempt.timer = setTimeout(() => finish(true), REDIRECT_TIMEOUT_MS);
    try {
      wx.redirectTo({ url: '/subpackages/venue/pages/venueManage/venueManage?tab=bookings',
        success: () => finish(false), fail: () => finish(true) });
    } catch (_) { finish(true); }
  },

  onUnload() {
    this._closed = true;
    if (this._redirectAttempt) clearTimeout(this._redirectAttempt.timer);
    this._redirectAttempt = null;
  }
});
