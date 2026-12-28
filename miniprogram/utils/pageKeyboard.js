'use strict';

const { getNavigationBarMetrics } = require('./navigationBarMetrics');

// 页面字段只保存位置，不缓存输入值、光标内容或事件对象。弹窗独立交给 dialogFocus。
const GAP = 16;
// 切换普通键盘和安全键盘期间，旧框失焦、全局零高度和新框聚焦可能跨越整个动画。
const SWITCH_DELAY = 440;
const panes = {
  profile: { selector: '#profile-form-scroll', key: 'profileFormScrollTop' },
  questions: { selector: '#template-question-scroll', key: 'templateQuestionScrollTop', anchor: 'templateQuestionScrollInto' },
  config: { selector: '#template-config-scroll', key: 'templateConfigScrollTop' },
  objective: { selector: '#objective-scroll', key: 'objectiveScrollTop', anchor: 'objectiveScrollAnchor' }
};

function currentPage() {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
  return pages[pages.length - 1];
}

function windowSize() {
  const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : {};
  return { height: Number(info.windowHeight) || 0, width: Number(info.windowWidth) || 0 };
}

// 只移动到能完整看见的位置。超高多行框输入时优先展示刚增加的一行。
function moveFor(field, top, bottom, growing) {
  if (!field || field.bottom <= field.top || bottom <= top) return 0;
  const remaining = bottom - top - (field.bottom - field.top);
  const gap = Math.min(GAP, Math.max(0, remaining / 2));
  if (remaining < 0) return growing ? field.bottom - bottom : field.top - top;
  if (field.top < top + gap) return field.top - top - gap;
  return Math.max(0, field.bottom - bottom + gap);
}

function cancelTimers(state) {
  state.version++;
  for (const timer of state.timers) clearTimeout(timer);
  state.timers = [];
}

function active(state, version) {
  return state.page._pageField === state && state.version === version && currentPage() === state.page;
}

function paneScroll(owner, pane, top) {
  const patch = { [pane.key]: owner.data[pane.key] === top ? top + 0.1 : top };
  if (pane.anchor && owner.data[pane.anchor]) patch[pane.anchor] = '';
  owner.setData(patch);
}

// 键盘收起后只还原程序自己移动的距离。手势改变了滚动位置时保留用户的位置。
function untouched(position, top) {
  return position && Math.abs(position.target - top) <= 2;
}

function shouldRestore(position, top) {
  return untouched(position, top) && position.target !== position.start;
}

// 连续切换内层表单和页面字段时，旧表单不再参与新字段的测量。
function leavePane(state, previous) {
  const { pane, paneOwner, inner } = previous;
  const { page } = state;
  state.inner = null;
  if (!pane || !inner || inner.target === inner.start) return;
  const query = paneOwner.createSelectorQuery();
  query.select(pane.selector).fields({ scrollOffset: true });
  query.exec(rows => {
    if (currentPage() !== page || page._pageField !== state) return;
    if (pane === state.pane && paneOwner === state.paneOwner) return;
    const list = rows && rows[0];
    if (list && shouldRestore(inner, list.scrollTop)) paneScroll(paneOwner, pane, inner.start);
  });
}

function measure(state, version, restoring) {
  // 慢设备上两次测量可能重叠，旧坐标回调会把刚执行的自动滚动误判成用户拖动。
  if (!active(state, version) || state.measuring === version) return;
  state.measuring = version;
  const { page, owner, pane, paneOwner } = state;
  const query = owner.createSelectorQuery();
  query.selectViewport().scrollOffset();
  query.select('#' + state.id).boundingClientRect();
  if (state.group) query.select('#' + state.group).boundingClientRect();
  if (pane) {
    if (paneOwner !== owner) query.in(paneOwner);
    query.select(pane.selector).fields({ rect: true, scrollOffset: true });
  }
  query.exec(rows => {
    if (!active(state, version)) return;
    state.measuring = null;
    if (!rows) return stop(state);
    const [viewport, field] = rows;
    const group = state.group && rows[2];
    const list = pane && rows[state.group ? 3 : 2];
    const y = viewport ? Number(viewport.scrollTop) : NaN;
    const scroll = list ? Number(list.scrollTop) : NaN;
    if (restoring) {
      if (shouldRestore(state.inner, scroll)) paneScroll(paneOwner, pane, state.inner.start);
      if (shouldRestore(state.outer, y)) wx.pageScrollTo({ scrollTop: state.outer.start, duration: 0 });
      stop(state);
      return;
    }
    if (!field || !Number.isFinite(y) || !state.height || state.blurred) return;
    const window = windowSize();
    if (!window.height) return;
    if (state.width !== window.width) {
      state.width = window.width;
      state.fullHeight = window.height;
    }
    // 部分设备先缩小可视窗口，不能再从缩小后的窗口重复扣除键盘。
    state.fullHeight = Math.max(window.height, state.fullHeight);
    const bottom = Math.min(window.height, state.fullHeight - state.height);
    const top = Number(page.data.navTopPx) || getNavigationBarMetrics().totalHeight;
    if (bottom <= top) return;
    if (state.manual) return;
    if (state.outer && !untouched(state.outer, y)) {
      state.outer = null;
      if (!state.refocus) { state.manual = true; return; }
    }
    // 首次测量即使没有移动，也要记下位置，避免后续复测把用户手动滚走的页面拉回来。
    if (!state.outer) state.outer = { start: y, target: y };
    if (pane && list && Number.isFinite(scroll)) {
      if (state.inner && !untouched(state.inner, scroll)) {
        state.inner = null;
        if (!state.refocus) { state.manual = true; return; }
      }
      if (!state.inner) state.inner = { start: scroll, target: scroll };
      state.refocus = false;
      const low = Math.max(top, list.top);
      const high = Math.min(bottom, list.bottom);
      const room = high - low >= Math.min(field.bottom - field.top, bottom - top);
      const delta = moveFor(field, room ? low : list.top, room ? high : list.bottom, state.growing);
      const max = Number.isFinite(list.scrollHeight)
        ? Math.max(0, list.scrollHeight - (list.bottom - list.top)) : Infinity;
      const target = Math.max(0, Math.min(max, Math.round(scroll + delta)));
      if (Math.abs(target - scroll) > 1) {
        state.inner.target = target;
        paneScroll(paneOwner, pane, target);
        return;
      }
      if (pane === panes.objective) return;
    }
    state.refocus = false;
    // 本人口令的保存按钮跟在输入框下方。能容纳整组时一起显示，极矮窗口优先保证输入。
    const area = group && group.top <= field.top && group.bottom >= field.bottom
      && group.bottom - group.top + 2 * GAP <= bottom - top ? group : field;
    const target = Math.max(0, Math.round(y + moveFor(area, top, bottom, state.growing)));
    if (Math.abs(target - y) <= 1) return;
    state.outer.target = target;
    wx.pageScrollTo({ scrollTop: target, duration: 0 });
  });
}

function stop(state) {
  if (!state || state.page._pageField !== state) return;
  cancelTimers(state);
  if (state.listener) wx.offKeyboardHeightChange(state.listener);
  state.page._pageField = null;
  state.owner._pageFieldOwner = null;
  if (state.page.data.pageKeyboardInset) state.page.setData({ pageKeyboardInset: 0 });
}

function schedule(state, height, growing) {
  if (!state || !Number.isFinite(height) || state.page._pageField !== state) return;
  cancelTimers(state);
  const version = state.version;
  state.growing = !!growing;
  state.closing = height <= 0 || state.blurred;
  if (state.closing || state.touching) {
    if (!state.height && !state.blurred) return;
    // 新框真正聚焦之前不移动旧框。若手指滑开而没有失焦，也不主动恢复页面。
    const delay = state.touching || state.switched ? SWITCH_DELAY : state.blurred ? 280 : 140;
    state.timers.push(setTimeout(() => {
      if (state.version !== version) return;
      if (currentPage() !== state.page) return stop(state);
      state.touching = false;
      state.switched = false;
      if (state.closing) measure(state, version, true);
    }, delay));
    return;
  }
  state.height = height;
  const inset = Math.ceil(height + GAP);
  if (state.page.data.pageKeyboardInset !== inset) state.page.setData({ pageKeyboardInset: inset });
  for (const delay of [32, 180, 360]) {
    state.timers.push(setTimeout(() => {
      if (delay === 360 && active(state, version)) state.switched = false;
      measure(state, version, false);
    }, delay));
  }
}

function stateFor(owner, event) {
  const state = owner._pageFieldOwner;
  return state && state.id === event.currentTarget.id ? state : null;
}

const methods = {
  onPageFieldTouch(event) {
    const page = currentPage();
    const state = page && page._pageField;
    if (!state || !state.height || (state.owner === this && state.id === event.currentTarget.id)) return;
    state.touching = true;
    schedule(state, state.closing ? 0 : state.height);
  },
  onPageFieldFocus(event) {
    const page = currentPage();
    const target = event.currentTarget;
    if (!page || !target || !target.id || typeof this.createSelectorQuery !== 'function') return;
    const { pagePane, pageGroup } = target.dataset || {};
    const pane = panes[pagePane];
    const paneOwner = pane === panes.objective ? page : this;
    const size = windowSize();
    let state = page._pageField;
    const switched = !!(state && state.height && (state.id !== target.id || state.owner !== this));
    const reported = Number(event.detail && event.detail.height);
    let previous;
    if (!state) {
      state = { page, timers: [], version: 0, height: 0, fullHeight: size.height, width: size.width };
      page._pageField = state;
      if (typeof wx.onKeyboardHeightChange === 'function' && typeof wx.offKeyboardHeightChange === 'function') {
        state.listener = e => {
          const height = Number(e.height);
          // 全局通知没有字段 ID。新字段已明确报告正高度时，旧键盘的迟到零值不能替它收键。
          if (!height && state.switched && state.confirmed && !state.blurred) return;
          schedule(state, height);
        };
        wx.onKeyboardHeightChange(state.listener);
      }
    } else {
      state.owner._pageFieldOwner = null;
      if (pane !== state.pane || paneOwner !== state.paneOwner) {
        previous = { pane: state.pane, paneOwner: state.paneOwner, inner: state.inner };
      }
    }
    Object.assign(state, {
      id: target.id, owner: this, pane, paneOwner, group: pageGroup,
      blurred: false, refocus: true, manual: false, closing: false, touching: false,
      switched, confirmed: reported > 0
    });
    if (previous) leavePane(state, previous);
    this._pageFieldOwner = state;
    const height = reported || state.height;
    if (height > 0) schedule(state, height);
    else cancelTimers(state);
  },
  onPageFieldBlur(event) {
    const state = stateFor(this, event);
    if (!state) return;
    state.blurred = true;
    schedule(state, 0);
  },
  onPageFieldKeyboard(event) {
    const state = stateFor(this, event);
    if (!state) return;
    const height = Number(event.detail.height);
    if (height > 0) state.confirmed = true;
    schedule(state, height);
  },
  onPageFieldGrow(event) {
    const state = stateFor(this, event);
    if (state && state.height && !state.closing && !state.touching) schedule(state, state.height, true);
  }
};

const definition = {
  methods,
  lifetimes: { detached() { stop(this._pageFieldOwner); } },
  pageLifetimes: {
    hide() { stop(this._pageFieldOwner); },
    resize() {
      const state = this._pageFieldOwner;
      if (state && state.height && !state.closing && !state.touching) schedule(state, state.height);
    }
  }
};
const pageKeyboardBehavior = typeof Behavior === 'function' ? Behavior(definition) : definition;
module.exports = { pageKeyboardBehavior, methods, moveFor };
