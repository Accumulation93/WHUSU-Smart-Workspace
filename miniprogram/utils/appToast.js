'use strict';

// 消息归属发起它的页面，加载与成功状态不占确认队列。页面挂载前也只等待自绘组件。
const common = require('../locales/zh-CN/common');
const operations = require('./operationEvents');
const labels = require('../locales/zh-CN/personnelPicker');
const feedback = require('../locales/zh-CN/requestFeedback');

const pages = new Map();
const hidden = new WeakSet();
let nextId = 0;

function currentPage() {
  const stack = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
  return stack[stack.length - 1] || null;
}

function forPage(page) {
  // 启动期间页面栈可能为空，首个页面在 onLoad 中发出的新消息也要沿用该队列。
  if (page && pages.has(null) && !pages.has(page)) {
    const early = pages.get(null);
    pages.delete(null);
    early.page = page;
    pages.set(page, early);
  }
  if (!pages.has(page)) {
    const state = { page, host: null, instances: new Set(), queue: [], status: null, timer: null };
    pages.set(page, state);
  }
  return pages.get(page);
}

function notify(options, ok, result) {
  const callback = ok ? options.success : options.fail;
  try {
    if (typeof callback === 'function') callback(result);
  } finally {
    if (typeof options.complete === 'function') options.complete(result);
  }
}

function settle(entry, ok, reason, data) {
  if (entry.name === 'showActionSheet' && (reason === 'page hidden' || reason === 'duplicate')) reason = 'cancel';
  const result = Object.assign({ errMsg: entry.name + (ok ? ':ok' : ':fail ' + reason) }, data);
  if (!ok) Object.assign(result, { confirm: false, cancel: true });
  if (entry.resolve) {
    if (ok || entry.name === 'showModal') entry.resolve(result);
    else entry.reject(result);
  } else {
    Promise.resolve().then(() => notify(entry.options, ok, result));
  }
}

function render(state, payload) {
  if (!state.host) return false;
  try {
    state.host.render(payload);
    return true;
  } catch (_) {
    // 不输出可能含个人资料的参数，也不注销实例。下一次仍使用相同组件。
    console.error('appToast render failed');
    return false;
  }
}

function present(state) {
  if (!state.host || state.page !== currentPage()) return;
  const entry = state.queue[0];
  if (!entry) {
    render(state, state.status);
    return;
  }
  if (entry.started) return;
  entry.started = true;
  const open = () => {
    clearTimeout(entry.timer);
    if (!state.host || state.queue[0] !== entry || state.page !== currentPage() || entry.visible) return;
    entry.visible = true;
    if (render(state, { dialog: entry.dialog })) {
      operations.signal('showDialog', null, state.page);
    } else {
      entry.visible = false;
      if (!entry.retried) {
        entry.retried = true;
        entry.timer = setTimeout(open, 100);
      } else {
        state.queue.shift();
        settle(entry, false, 'render');
        present(state);
      }
    }
  };
  if (typeof wx === 'undefined' || typeof wx.hideKeyboard !== 'function') return open();
  // 部分宿主在没有活动输入时不派发键盘回调，不能无限等待。
  entry.timer = setTimeout(open, 300);
  try { wx.hideKeyboard({ complete: open }); } catch (_) { open(); }
}

function registerInstance(instance) {
  const page = currentPage();
  if (page) hidden.delete(page);
  const state = forPage(page);
  // 立即重定向的页面可能根本没有机会挂载组件，不能把它的确认交给新页面。
  for (const pending of pages.values()) {
    if (pending !== state && !pending.host) discard(pending);
  }
  if (state.instances.has(instance)) return;
  state.instances.add(instance);
  instance._toastState = state;
  // 嵌套组件意外挂载第二份时，不能抢走已经展示的确认操作。
  if (state.host) return;
  state.host = instance;
  operations.signal('enter', null, page);
  if (state.queue.length || state.status) present(state);
}

function unregisterInstance(instance) {
  const state = instance._toastState;
  if (!state) return;
  instance._toastState = null;
  state.instances.delete(instance);
  if (state.host !== instance) return;
  state.host = null;
  operations.signal('leave', null, state.page);
  discard(state);
  // 原窗口已经销毁，剩余组件只能接收新消息，不能继承旧窗口的提交回调。
  if (state.instances.size && currentPage() === state.page) {
    for (const remaining of state.instances) registerInstance(remaining);
  }
}

function discard(state) {
  pages.delete(state.page);
  if (state.page) hidden.add(state.page);
  clearTimeout(state.timer);
  for (const entry of state.queue.splice(0)) {
    clearTimeout(entry.timer);
    settle(entry, false, 'page hidden');
  }
}

function enqueue(name, options, dialog) {
  const page = currentPage();
  const entry = { name, options, dialog };
  let answer;
  if (![options.success, options.fail, options.complete].some(fn => typeof fn === 'function')) {
    answer = new Promise((resolve, reject) => { entry.resolve = resolve; entry.reject = reject; });
  }
  if (hidden.has(page)) {
    settle(entry, false, 'page hidden');
    return answer;
  }
  const state = forPage(page);
  entry.key = JSON.stringify(dialog);
  if (state.queue.some(item => item.key === entry.key)) {
    settle(entry, false, 'duplicate');
    return answer;
  }
  dialog.id = ++nextId;
  state.queue.push(entry);
  present(state);
  return answer;
}

function showModal(options) {
  const settings = options || {};
  const editable = !!settings.editable;
  return enqueue('showModal', settings, {
    title: String(settings.title || ''),
    content: String(settings.content || (settings.title || editable ? '' : feedback.incompleteHelp)),
    editable,
    placeholder: String(settings.placeholderText || ''),
    cancel: settings.showCancel !== false,
    cancelText: settings.cancelText || common.actions.cancel,
    confirmText: settings.confirmText || (settings.showCancel === false ? common.actions.close : labels.confirm),
    danger: /^#(?:ef4444|dc2626)$/i.test(settings.confirmColor)
  });
}

function showActionSheet(options) {
  const settings = options || {};
  if (!Array.isArray(settings.itemList) || !settings.itemList.length) {
    showModal({ title: feedback.incompleteTitle, content: feedback.incompleteHelp, showCancel: false });
    const error = { errMsg: 'showActionSheet:fail itemList' };
    if (!settings.success && !settings.fail && !settings.complete) return Promise.reject(error);
    Promise.resolve().then(() => notify(settings, false, error));
    return;
  }
  return enqueue('showActionSheet', settings, {
    title: settings.alertText || settings.title || labels.choose,
    items: settings.itemList.map((label, index) => ({ index, label: String(label) })),
    cancel: true,
    cancelText: common.actions.cancel
  });
}

function answerDialog(instance, id, action, value) {
  const state = instance._toastState;
  const entry = state && state.queue[0];
  if (!entry || !entry.visible || state.host !== instance || state.page !== currentPage() || entry.dialog.id !== Number(id)) return;
  const dialog = entry.dialog;
  const cancelled = action === 'cancel';
  if (cancelled && !dialog.cancel) return;
  if (!cancelled && (dialog.items
    ? action !== 'choose' || !Number.isInteger(value) || value < 0 || value >= dialog.items.length
    : action !== 'confirm')) return;
  operations.signal(cancelled ? 'cancelDialog' : 'confirmDialog', null, state.page);
  state.queue.shift();
  const result = dialog.items ? (cancelled ? {} : { tapIndex: value }) : { confirm: !cancelled, cancel: cancelled };
  if (dialog.editable && !cancelled) result.content = String(value || '');
  if (dialog.editable && typeof wx !== 'undefined' && typeof wx.hideKeyboard === 'function') {
    try { wx.hideKeyboard({}); } catch (_) {}
  }
  render(state, state.status);
  settle(entry, !dialog.items || !cancelled, 'cancel', result);
  if (state.queue.length) present(state);
}

function clearStatus(state) {
  clearTimeout(state.timer);
  state.status = null;
  if (!state.queue.length) render(state, null);
}

function show(options) {
  const settings = options || {};
  const text = String(settings.text || settings.title || '').trim();
  const state = settings.state || settings.icon;
  const page = currentPage();
  if (hidden.has(page)) return false;
  if (state !== 'success' && state !== 'loading') {
    showModal({ content: text || feedback.incompleteHelp, showCancel: false });
    return true;
  }
  const owner = forPage(page);
  const loading = state === 'loading';
  clearTimeout(owner.timer);
  owner.status = {
    text: text || (loading ? common.loading : ''),
    state,
    blocking: settings.blocking == null ? (loading ? settings.mask !== false : !!settings.mask) : !!settings.blocking
  };
  if (!owner.queue.length) present(owner);
  const duration = loading ? 20000 : Math.min(6000, Math.max(Number(settings.duration) || 0, 1800 + 70 * Math.max(0, text.length - 6)));
  owner.timer = setTimeout(() => clearStatus(owner), duration);
  return true;
}

function statusResult(options, name, ok) {
  const result = { errMsg: name + (ok ? ':ok' : ':fail page hidden') };
  if (options && (options.success || options.fail || options.complete)) {
    Promise.resolve().then(() => notify(options, ok, result));
    return;
  }
  return Promise.resolve(result);
}

function showToast(options) {
  return statusResult(options, 'showToast', show(options));
}

function showLoading(options, settings) {
  if (typeof options === 'string') return show(Object.assign({}, settings, { text: options, state: 'loading' }));
  return statusResult(options, 'showLoading', show(Object.assign({}, options, { state: 'loading' })));
}

function hide(loadingOnly, options) {
  const state = pages.get(currentPage());
  const visible = !!(state && state.status && (!loadingOnly || state.status.state === 'loading'));
  if (visible) clearStatus(state);
  if (!options) return visible;
  return statusResult(options, loadingOnly ? 'hideLoading' : 'hideToast', true);
}

function hideToast(options) { return hide(false, options); }
function hideLoading(options) { return hide(true, options); }

// 兼容旧启动入口；所有业务直接引用模块，不修改微信运行时。
function installAppToast() {}

module.exports = {
  installAppToast, registerInstance, unregisterInstance, answerDialog,
  show, showToast, showLoading, hideLoading, hideToast, showModal, showActionSheet
};
