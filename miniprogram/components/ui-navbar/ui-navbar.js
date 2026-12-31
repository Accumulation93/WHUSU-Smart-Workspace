'use strict';

const { getNavigationBarMetrics } = require('../../utils/navigationBarMetrics');
const copy = require('../../locales/zh-CN/uiNavbar');
const draftLeave = require('../../utils/draftLeave');

// 顶栏标题一律带“ - WHUSU智慧工作台”后缀。语言系统里的页面标题本来就带后缀，
// 这里只做兜底补齐，保证任何页面都不会只显示一个短标题。
const BRAND = copy.brandName;
const BRAND_SUFFIX = ' - ' + BRAND;
const FALLBACK_WINDOW_WIDTH = 375;
// 品牌后缀含 5 个汉字、5 个拉丁字母和分隔符，按字体较宽的一档预留。
const BRAND_SUFFIX_EM = 10.25;

function withBrandSuffix(title) {
  const text = String(title === null || title === undefined ? '' : title).trim();
  if (!text) return BRAND;
  if (text.slice(-BRAND_SUFFIX.length) === BRAND_SUFFIX) return text;
  return text + BRAND_SUFFIX;
}


function readPageDepth() {
  try {
    const stack = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    return Array.isArray(stack) ? stack.length : 1;
  } catch (_) {
    return 1;
  }
}

/**
 * 全站统一顶栏。页面把 `<ui-navbar title="{{navigationTitle}}" />` 放在模板第一行即可：
 * 组件自己量状态栏与胶囊位置、自己固定定位、自己占位，页面不再需要算高度。
 *
 * 完整标题先借用左侧留白，仍放不下时才按可用宽度收紧，始终单行。
 * 返回键默认“有上一页才显示”，与微信原生一致；
 * 左侧放自定义内容时传 leftMode="slot"。
 */
Component({
  behaviors: [require('../../utils/operationEvents').use('onBackTap')],
  options: {
    multipleSlots: true,
    styleIsolation: 'apply-shared'
  },

  properties: {
    title: { type: String, value: '' },
    // auto：有上一页才显示返回键；always：总是显示；never：不显示
    backMode: { type: String, value: 'auto' },
    interceptBack: { type: Boolean, value: false },
    // back：左侧是返回键；slot：左侧由页面自定义
    leftMode: { type: String, value: 'back' },
    placeholder: { type: Boolean, value: true },
    refreshing: { type: Boolean, value: false }
  },

  data: {
    statusBarHeight: 20,
    barHeight: 44,
    capsuleInset: 0,
    totalHeight: 64,
    headingText: BRAND,
    headingLeft: 0,
    headingBalance: 0,
    headingFit: 0,
    showBack: false,
    backAria: copy.backAria,
    refreshingText: copy.refreshing
  },

  observers: {
    title: function () {
      this.refresh();
    },
    backMode: function () {
      this.refresh();
    },
    leftMode: function () {
      this.refresh();
    }
  },

  lifetimes: {
    attached() {
      this.resumeGeometry();
    },
    detached() { this.stopGeometry(); this._hostPage = null; }
  },

  pageLifetimes: {
    // 页面栈变化会影响返回键，回到页面时重新判断。
    show() {
      this.resumeGeometry();
    },
    hide() { this.stopGeometry(); },
    // Pad 横竖屏切换后状态栏与胶囊会移动，几何与标题宽度都要重算。
    resize(event) {
      if (this._geometryVisible === false) return;
      this.resumeGeometry(event && event.size);
    }
  },

  methods: {
    stopGeometry() {
      this._geometryVisible = false;
      (this._geometryTimers || []).forEach(timer => clearTimeout(timer));
      this._geometryTimers = [];
    },
    resumeGeometry(size) {
      this.stopGeometry(); this._geometryVisible = true;
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
      this._hostPage = pages[pages.length - 1];
      this._windowSize = size || null;
      this.refresh();
      // 微信旋转事件早于状态栏和胶囊稳定；有限次重测，隐藏及卸载立即取消。
      this._geometryTimers = [80, 240, 600].map(delay => setTimeout(() => {
        if (this._geometryVisible) this.refresh();
      }, delay));
    },
    // 几何、返回键、标题一次算完，只写一次 data。
    refresh() {
      const metrics = getNavigationBarMetrics(this._windowSize);
      const mode = this.data.backMode;
      const leftMode = this.data.leftMode;
      const showBack = leftMode === 'back' && (mode === 'always' || (mode === 'auto' && readPageDepth() > 1));
      const heading = this.computeHeading(metrics, leftMode, showBack);
      this.setData({
        statusBarHeight: metrics.statusBarHeight,
        barHeight: metrics.barHeight,
        capsuleInset: metrics.capsuleInset,
        totalHeight: metrics.totalHeight,
        showBack: showBack,
        headingText: heading.text,
        headingLeft: heading.left,
        headingBalance: heading.balance,
        headingFit: heading.fit
      });
      // 顶栏占位与宿主已有的可用高度必须来自同一次测量，避免返回后仍保留横屏补偿。
      const host = this._hostPage;
      if (this._geometryVisible && host && host.data && typeof host.data.navTopPx === 'number' && host.data.navTopPx !== metrics.totalHeight) {
        host.setData({ navTopPx: metrics.totalHeight });
      }
    },

    computeHeading(metrics, leftMode, showBack) {
      const text = withBrandSuffix(this.data.title);
      const screenWidth = Number(metrics.windowWidth) > 0 ? Number(metrics.windowWidth) : FALLBACK_WINDOW_WIDTH;
      const capsuleInset = Number(metrics.capsuleInset) || 0;
      const hasLeftControl = leftMode === 'slot' || showBack;
      // 预留左侧 20rpx 内边距、64rpx 按钮和间距，平板使用固定尺寸。
      const controlEnd = screenWidth < 520 ? Math.ceil(screenWidth * 84 / 750) : 48;
      const left = hasLeftControl ? controlEnd + 8 : 12;
      // 只限制标题上限。使用完整安全区计算，不扣掉可收缩的对称留白。
      const titleLength = text === BRAND ? 0 : text.length - BRAND_SUFFIX.length;
      const fit = Math.max(1, screenWidth - left - capsuleInset - 2) / (titleLength + BRAND_SUFFIX_EM);
      return { text, left, balance: Math.max(0, capsuleInset - left), fit };
    },

    onBackTap() {
      if (!this.data.showBack) return;
      if (draftLeave.intercept()) return;
      if (this.data.interceptBack) {
        this.triggerEvent('back');
        return;
      }
      wx.navigateBack({
        delta: 1,
        fail: () => {
          wx.reLaunch({ url: '/subpackages/main/pages/portal/portal' });
        }
      });
    },

    // 供宿主页面在几何可能变化时主动调用。
    refreshGeometry() {
      this.refresh();
    }
  }
});
