'use strict';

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

function stop(owner) {
  const focus = owner._dialogFocus;
  if (!focus) return;
  owner._dialogFocus = null;
  clearTimers(focus);
  if (focus.listener && typeof wx.offKeyboardHeightChange === 'function') wx.offKeyboardHeightChange(focus.listener);
}

function measure(owner, focus, version) {
  if (owner._dialogFocus !== focus || focus.version !== version) return;
  const query = owner.createSelectorQuery();
  query.select('#kb-' + focus.body).fields({ rect: true, scrollOffset: true });
  query.select(focus.selector).boundingClientRect();
  if (focus.group) query.select('#' + focus.group).boundingClientRect();
  query.exec(rows => {
    if (owner._dialogFocus !== focus || focus.version !== version || !rows) return;
    const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : {};
    const limit = info.windowHeight ? info.windowHeight - focus.height : Infinity;
    const top = offsetFor(rows[0], rows[1], rows[2], limit);
    if (top === null) return;
    // 手势滚动后上一次绑定值可能与目标相同，保证原生滚动区能收到这次定位。
    const previous = owner.data.dialogFieldScroll && owner.data.dialogFieldScroll[focus.body];
    owner.setData({ ['dialogFieldScroll.' + focus.body]: previous === top ? top + 0.1 : top });
  });
}

function schedule(owner, height) {
  const focus = owner._dialogFocus;
  if (!focus || !Number.isFinite(height)) return;
  focus.height = Math.max(0, height);
  const version = ++focus.version;
  clearTimers(focus);
  // Portal 与页面独立渲染。首帧定位，再在键盘动画结束后校正，不持续抢占手势。
  for (const delay of [32, 160, 350]) {
    focus.timers.push(setTimeout(() => measure(owner, focus, version), delay));
  }
}

const methods = {
  onDialogFieldFocus(event) {
    const target = event.currentTarget;
    const data = target.dataset || {};
    if (!target.id || !data.kb || typeof this.createSelectorQuery !== 'function') return;
    stop(this);
    const focus = this._dialogFocus = {
      id: target.id, body: data.kb, group: data.kbGroup,
      selector: '#' + target.id + (data.kbChild ? ' >>> .input' : ''),
      version: 0, timers: []
    };
    if (!this._dialogKeyboardBound && typeof wx.onKeyboardHeightChange === 'function') {
      focus.listener = change => {
        if (this._dialogFocus === focus) schedule(this, Number(change.height));
      };
      wx.onKeyboardHeightChange(focus.listener);
    }
    schedule(this, Number(event.detail && event.detail.height) || this.data.dialogKeyboardHeight || 0);
  },
  onDialogFieldBlur(event) {
    if (this._dialogFocus && this._dialogFocus.id === event.currentTarget.id) stop(this);
  }
};
const definition = {
  data: { dialogFieldScroll: {} },
  methods,
  lifetimes: { detached() { stop(this); } },
  pageLifetimes: { hide() { stop(this); } }
};
const dialogFocusBehavior = typeof Behavior === 'function' ? Behavior(definition) : definition;
module.exports = { dialogFocusBehavior, offsetFor, schedule, stop };
