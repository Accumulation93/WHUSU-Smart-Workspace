'use strict';

// 首次切换时原生失焦可能比触摸早一帧以上。只等键盘自然收起，显式关窗、离页和切焦立即执行。
const KEYBOARD_CLOSE_DELAY = 160;

// 只存控件位置标识。口令、输入内容和事件对象都不进入页面数据。
function offsetFor(body, field, group, keyboardTop) {
  if (!body || !field || body.bottom <= body.top || field.bottom <= field.top) return null;
  const top = body.top;
  const bottom = Math.min(body.bottom, keyboardTop);
  if (bottom <= top) return null;
  const room = bottom - top;
  const target = group && group.top <= field.top && group.bottom >= field.bottom
    && group.bottom - group.top + 12 <= room ? group : field;
  const gap = Math.min(10, Math.max(0, (room - (target.bottom - target.top)) / 2));
  const move = target.top < top + gap || target.bottom - target.top > room
    ? target.top - top - gap : Math.max(0, target.bottom - bottom + gap);
  if (Math.abs(move) < 1) return null;
  return Math.max(0, Math.round((body.scrollTop || 0) + move));
}

function clearTimers(focus) {
  focus.timers.forEach(timer => clearTimeout(timer));
  focus.timers = [];
}

// 页面抽屉与 root-portal 分别接收高度。只改当前窗口，避免上层输入连带挤压背景窗口。
function publishHeight(owner, focus, height) {
  const patch = {};
  if (owner.data.dialogTouchFocusId && (!height || focus.id !== owner.data.dialogTouchFocusId)) {
    patch.dialogTouchFocusId = '';
  }
  const insets = owner.data.dialogBodyInset;
  if (insets && focus.body && Number(insets[focus.body] || 0) !== height) {
    patch['dialogBodyInset.' + focus.body] = height;
  }
  if (owner.data.dialogKeyboardHeight !== undefined && Number(owner.data.dialogKeyboardHeight) !== height) {
    patch.dialogKeyboardHeight = height;
  }
  if (Object.keys(patch).length) owner.setData(patch);
}

function release(owner) {
  const focus = owner._dialogFocus;
  if (!focus) return;
  owner._dialogFocus = null;
  owner._dialogKeyboardIdle = true;
  clearTimers(focus);
  if (focus.listener && typeof wx.offKeyboardHeightChange === 'function') wx.offKeyboardHeightChange(focus.listener);
  if (focus.resize) wx.offWindowResize(focus.resize);
}

function stop(owner) {
  const focus = owner._dialogFocus || owner._dialogBlur;
  clearTouch(owner);
  if (owner._dialogBlur) clearTimers(owner._dialogBlur);
  owner._dialogBlur = null;
  owner._dialogRestore = null;
  release(owner);
  if (focus) publishHeight(owner, focus, 0);
}

function setScroll(owner, body, top) {
  // 手势滚动后上一次绑定值可能与目标相同，保证原生滚动区能收到这次定位。
  const previous = owner.data.dialogFieldScroll && owner.data.dialogFieldScroll[body];
  owner.setData({ ['dialogFieldScroll.' + body]: previous === top ? top + 0.1 : top });
}

function selectBody(query, key) {
  query.select('#kb-' + key).fields({
    rect: true, scrollOffset: true, computedStyle: ['border-top-width', 'border-bottom-width']
  });
}

function atOffset(body, desired) {
  const current = Math.max(0, body.scrollTop || 0);
  if (!(body.scrollHeight > 0)) return Math.abs(current - desired) <= 1.5;
  // rect 包含上下边框，scrollHeight 只计算滚动内容。横屏收键盘时原生视口会自动钳制偏移。
  const top = parseFloat(body['border-top-width']);
  const bottom = parseFloat(body['border-bottom-width']);
  const height = body.bottom - body.top - (top || 0) - (bottom || 0);
  const expected = Math.min(desired, Math.max(0, body.scrollHeight - height));
  if (Math.abs(current - expected) <= 1.5) return true;
  // 部分原生滚动区不回传样式。仅在触底时允许两条边框及取整误差，向上翻动仍视为手势。
  return expected < desired && !Number.isFinite(top + bottom) && current > expected && current <= expected + 3;
}

// 只撤销键盘自动滚动的距离。期间用户手动翻动了正文则保留新的阅读位置。
function restoreScroll(owner, focus) {
  const record = focus.scroll;
  focus.scroll = null;
  if (!record || record.from === record.to) return;
  owner._dialogRestore = record;
  const query = owner.createSelectorQuery();
  selectBody(query, focus.body);
  query.exec(rows => {
    if (owner._dialogRestore !== record) return;
    owner._dialogRestore = null;
    const body = rows && rows[0];
    if (!body || !Number.isFinite(body.scrollTop)) return;
    if (!atOffset(body, record.to)) return;
    if (Math.abs(body.scrollTop - record.from) >= 1) setScroll(owner, record.body, record.from);
  });
}

// 两类选择器共用正文。关闭时才撤销定位，避免重开后已折叠的摘要仍停在上次的滚动位置。
function resetPicker(owner) {
  stop(owner);
  const positions = owner.data.dialogFieldScroll;
  if (positions && positions.personnel) owner.setData({ dialogFieldScroll: { ...positions, personnel: 0 } });
}

function measure(owner, focus, version) {
  if (owner._dialogFocus !== focus || focus.version !== version) return;
  const query = owner.createSelectorQuery();
  selectBody(query, focus.body);
  query.select(focus.selector).boundingClientRect();
  if (focus.group) query.select('#' + focus.group).boundingClientRect();
  query.exec(rows => {
    if (owner._dialogFocus !== focus || focus.version !== version || !rows) return;
    const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : {};
    const limit = info.windowHeight ? info.windowHeight - focus.height : Infinity;
    const body = rows[0];
    const field = rows[1];
    if (!body || !field) return;
    const scrollTop = Math.max(0, body.scrollTop || 0);
    if (focus.scroll && !atOffset(body, focus.scroll.to)) {
      focus.scroll = null;
    }
    // 多行输入超过整个正文高度时，新增行按尾端定位，避免每次换行都滚回开头。
    const target = focus.tail && field.bottom - field.top > Math.min(limit, body.bottom) - body.top
      ? { top: field.bottom - focus.tail, bottom: field.bottom } : field;
    const top = offsetFor(body, target, rows[2], limit);
    if (top === null || atOffset(body, top)) return;
    if (!focus.scroll) focus.scroll = { body: focus.body, from: scrollTop };
    focus.scroll.to = top;
    setScroll(owner, focus.body, top);
  });
}

function finishClose(owner, focus) {
  if (!focus.closing || owner._dialogTouch || (owner._dialogFocus || owner._dialogBlur) !== focus) return;
  if (owner._dialogBlur === focus) owner._dialogBlur = null;
  focus.height = 0;
  focus.closing = false;
  publishHeight(owner, focus, 0);
  restoreScroll(owner, focus);
}

function deferClose(owner, focus) {
  focus.closing = true;
  ++focus.version;
  clearTimers(focus);
  // 原生失焦或高度 0 有时先于触摸到达。短暂等待同批事件，已有触摸时等到点按或取消。
  if (!focus.height) finishClose(owner, focus);
  else if (!owner._dialogTouch) focus.timers.push(setTimeout(() => finishClose(owner, focus), KEYBOARD_CLOSE_DELAY));
}

function schedule(owner, height) {
  if (!Number.isFinite(height)) return false;
  const focus = owner._dialogFocus;
  if (owner._dialogTouch) {
    if (height > 0) owner._dialogTouch.height = height;
    else if (focus && !focus.closing) deferClose(owner, focus);
    return true;
  }
  if (!focus) return false;
  if (height <= 0) {
    if (!focus.closing) deferClose(owner, focus);
    return true;
  }
  focus.closing = false;
  focus.height = height;
  const version = ++focus.version;
  clearTimers(focus);
  publishHeight(owner, focus, height);
  owner._dialogRestore = null;
  // Portal 与页面独立渲染。首帧定位，再在键盘动画结束后校正，不持续抢占手势。
  for (const delay of [32, 160, 350]) {
    focus.timers.push(setTimeout(() => measure(owner, focus, version), delay));
  }
  return true;
}

function resize(owner) {
  const focus = owner._dialogFocus;
  if (focus && focus.height && !focus.closing && !owner._dialogTouch) schedule(owner, focus.height);
}

function clearTouch(owner) {
  const touch = owner._dialogTouch;
  if (touch) clearTimeout(touch.timer);
  owner._dialogTouch = null;
  return touch;
}

function endTouch(owner, touch) {
  if (owner._dialogTouch !== touch) return;
  clearTouch(owner);
  const focus = owner._dialogFocus || owner._dialogBlur;
  if (focus && focus.closing) finishClose(owner, focus);
  else if (owner.data.dialogTouchFocusId === touch.id) owner.setData({ dialogTouchFocusId: '' });
}

// 正文代理触摸。按下时只冻结当前窗口，滑动、长按、取消均不主动请求焦点。
function fieldTouch(owner, event, phase, child) {
  const target = child ? event.currentTarget : event.target || event.currentTarget;
  const data = target && target.dataset;
  if (!data || !data.kb || !target.id || data.kbDisabled || (data.kbChild && !child)) return;
  const time = Number.isFinite(event.timeStamp) ? event.timeStamp : Date.now();
  if (phase === 'touchstart') {
    const focus = owner._dialogFocus || owner._dialogBlur;
    if (!focus || !focus.height || focus.body !== data.kb || focus.id === target.id) return;
    clearTouch(owner);
    ++focus.version;
    clearTimers(focus);
    const touch = owner._dialogTouch = { id: target.id, time };
    // 原生控件被移除可能没有结束事件。
    touch.timer = setTimeout(() => endTouch(owner, touch), 1500);
    return;
  }
  const touch = owner._dialogTouch;
  if (!touch || touch.id !== target.id) return;
  if (phase === 'touchcancel' || time - touch.time >= 350) return endTouch(owner, touch);
  if (phase === 'touchend') {
    clearTimeout(touch.timer);
    touch.timer = setTimeout(() => endTouch(owner, touch), 280);
  }
  // 原生已获焦则 touch 已被移除。只有真正点按且仍未转交时才驱动一次。
  if (phase === 'tap' && owner.data.dialogTouchFocusId !== touch.id) {
    owner.setData({ dialogTouchFocusId: touch.id });
  }
}

const methods = {
  onDialogFieldTouchStart(event) { fieldTouch(this, event, 'touchstart'); },
  onDialogFieldTouchEnd(event) { fieldTouch(this, event, 'touchend'); },
  onDialogFieldTouchCancel(event) { fieldTouch(this, event, 'touchcancel'); },
  onDialogFieldTap(event) { fieldTouch(this, event, 'tap'); },
  onDialogChildTouch(event) { fieldTouch(this, event, event.detail.phase, true); },
  onDialogFieldFocus(event) {
    const target = event.currentTarget;
    const data = target.dataset || {};
    if (!target.id || !data.kb || typeof this.createSelectorQuery !== 'function') return;
    const old = this._dialogFocus || this._dialogBlur;
    const carry = old && old.body === data.kb;
    const pending = this._dialogRestore;
    const touch = clearTouch(this);
    if (carry) {
      release(this);
      clearTimers(old);
    } else stop(this);
    this._dialogBlur = null;
    this._dialogKeyboardIdle = false;
    this._dialogRestore = null;
    const focus = this._dialogFocus = {
      id: target.id, body: data.kb, group: data.kbGroup,
      selector: '#' + target.id + (data.kbChild ? ' >>> .field-input' : ''),
      scroll: carry ? old.scroll : (pending && pending.body === data.kb ? pending : null),
      version: 0, timers: []
    };
    if (!this._dialogKeyboardBound && typeof wx.onKeyboardHeightChange === 'function') {
      focus.listener = change => {
        if (this._dialogFocus === focus) schedule(this, Number(change.height));
      };
      wx.onKeyboardHeightChange(focus.listener);
    }
    if (typeof wx.onWindowResize === 'function' && typeof wx.offWindowResize === 'function') {
      focus.resize = () => { if (this._dialogFocus === focus) resize(this); };
      wx.onWindowResize(focus.resize);
    }
    const height = Number(event.detail && event.detail.height);
    const transferred = touch && touch.id === target.id && touch.height;
    schedule(this, height > 0 ? height : transferred || (carry && old.height) || this.data.dialogKeyboardHeight || 0);
  },
  onDialogKeyboardHeightChange(event) {
    const focus = this._dialogFocus;
    if (!focus || focus.id !== event.currentTarget.id) return;
    schedule(this, Number(event.detail && event.detail.height));
  },
  onDialogFieldLineChange(event) {
    const focus = this._dialogFocus;
    if (!focus || focus.id !== event.currentTarget.id || focus.closing || this._dialogTouch) return;
    const detail = event.detail || {};
    const lineHeight = Number(detail.height) / Number(detail.lineCount);
    focus.tail = Number.isFinite(lineHeight) && lineHeight > 0 ? lineHeight : 0;
    schedule(this, focus.height);
  },
  onDialogViewportResize() { resize(this); },
  onDialogFieldBlur(event) {
    const focus = this._dialogFocus;
    if (!focus || focus.id !== event.currentTarget.id) return;
    release(this);
    this._dialogBlur = focus;
    deferClose(this, focus);
  }
};
const definition = {
  data: { dialogFieldScroll: {}, dialogBodyInset: {}, dialogTouchFocusId: '' },
  methods,
  lifetimes: {
    detached() {
      clearTouch(this);
      release(this);
      if (this._dialogBlur) clearTimers(this._dialogBlur);
      this._dialogBlur = null;
      this._dialogRestore = null;
    }
  },
  pageLifetimes: {
    hide() { stop(this); },
    resize() {
      if (this._dialogFocus && !this._dialogFocus.resize) resize(this);
    }
  }
};
const dialogFocusBehavior = typeof Behavior === 'function' ? Behavior(definition) : definition;
module.exports = { dialogFocusBehavior, offsetFor, schedule, stop, resetPicker };
