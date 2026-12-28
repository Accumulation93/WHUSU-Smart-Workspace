'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { dialogFields } = require('./dialog-fields');

const sample = '<wxs module="a">var fake = "<input />"</wxs><!-- <input/> -->'
  + '<view class="ui-dialog-shell"><scroll-view class="ui-dialog-body">'
  + '<input wx:if="{{count > 0}}" placeholder="{{a ? \'<input/>\' : \'x\'}}" />'
  + '</scroll-view></view><input />';
const parsed = dialogFields(sample);
assert.equal(parsed.length, 1);
assert.equal(parsed[0].attrs['wx:if'], '{{count > 0}}');
assert.equal(parsed[0].body.name, 'scroll-view');

const timers = new Set();
function advance(ms) {
  for (const fn of Array.from(timers)) {
    if (fn.delay <= ms && timers.delete(fn)) fn();
  }
}
const handlers = new Set();
const runtime = {
  module: { exports: {} },
  setTimeout(callback, delay) { callback.delay = delay; timers.add(callback); return callback; },
  clearTimeout(callback) { timers.delete(callback); },
  wx: {
    getWindowInfo() { return { windowHeight: 844 }; },
    onKeyboardHeightChange(fn) { handlers.add(fn); },
    offKeyboardHeightChange(fn) { handlers.delete(fn); }
  }
};
const file = path.resolve(__dirname, '../miniprogram/utils/dialogFocus.js');
vm.runInNewContext(fs.readFileSync(file, 'utf8'), runtime, { filename: file });
const { dialogFocusBehavior: behavior, offsetFor } = runtime.module.exports;
const body = { top: 184.04, bottom: 429.86, scrollTop: 176 };
const field = { top: 405.61, bottom: 447.61 };
const group = { top: 405.61, bottom: 499.61 };
assert.equal(offsetFor(body, field, group, 516), 256);
assert.equal(offsetFor(body, field, { top: 40, bottom: 720 }, 516), 204);
assert.equal(offsetFor(body, field, null, 400), 234);
assert.equal(offsetFor(body, { top: 16, bottom: 58 }, null, 516), 0);
assert.equal(offsetFor(body, { top: 222, bottom: 264 }, null, 516), null);
assert.equal(offsetFor(body, null, null, 516), null);
assert.equal(offsetFor(body, field, group, 160), null);
for (const height of [104, 180, 246, 420, 700]) {
  for (let top = -240; top < 800; top += 13) {
    const bounds = { top: 100, bottom: 100 + height, scrollTop: 500 };
    const destination = offsetFor(bounds, { top, bottom: top + 42 }, { top, bottom: top + 96 }, Infinity);
    const after = top - ((destination ?? 500) - 500);
    assert(after >= 100 && after + (height >= 108 ? 96 : 42) <= bounds.bottom);
  }
}

const queries = [];
const changes = [];
const owner = {
  ...behavior.methods,
  data: { dialogFieldScroll: {} },
  createSelectorQuery() {
    const ids = [];
    return {
      select(id) { ids.push(id); return this; },
      fields(options) { assert(options.rect && options.scrollOffset); },
      boundingClientRect() {},
      exec(callback) { queries.push({ ids, callback }); }
    };
  },
  setData(patch) { changes.push(patch); }
};
function focus(id) {
  owner.onDialogFieldFocus({
    currentTarget: { id, dataset: { kb: 'member', kbGroup: 'member-credential' } },
    detail: { height: 328, value: 'fixture-never-retain' }
  });
  assert(!JSON.stringify(owner._dialogFocus).includes('fixture-never-retain'));
  const first = Array.from(timers)[0];
  timers.delete(first);
  first();
  return queries.shift();
}
const first = focus('member-passphrase');
assert.deepEqual(first.ids, ['#kb-member', '#member-passphrase', '#member-credential']);
behavior.pageLifetimes.resize.call(owner);
first.callback([body, field, group]);
assert.equal(changes.length, 0, '普通对话框旋转必须作废旧坐标');
const rotated = Array.from(timers)[0];
timers.delete(rotated);
rotated();
queries.shift().callback([body, field, group]);
assert.equal(changes[0]['dialogFieldScroll.member'], 256);
const stale = focus('member-passphrase');
const next = focus('member-name');
stale.callback([body, field, group]);
owner.onDialogFieldBlur({ currentTarget: { id: 'member-passphrase' } });
assert.equal(owner._dialogFocus.id, 'member-name');
handlers.forEach(fn => fn({ height: 280 }));
next.callback([body, field, group]);
assert.equal(changes.length, 1);
const hidden = focus('member-passphrase');
behavior.pageLifetimes.hide.call(owner);
hidden.callback([body, field, group]);
assert.equal(changes.length, 1);
assert.equal(timers.size + handlers.size, 0);
focus('member-name');
owner.onDialogFieldBlur({ currentTarget: { id: 'member-name' } });
assert.equal(handlers.size, 0);
advance(180);
assert.equal(timers.size + handlers.size, 0);
// 旋转后系统可能不再上报键盘高度。两类选择器也应重新定位，旧视口回调不得覆盖。
for (const name of ['personnel-picker', 'scoring-object-picker']) {
  const file = path.resolve(__dirname, '../miniprogram/components', name, name + '.js');
  const localRequire = require('node:module').createRequire(file);
  let picker;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Component(definition) { picker = definition; }, clearTimeout,
    require(id) { return id.endsWith('/dialogFocus') ? runtime.module.exports : localRequire(id); }
  }, { filename: file });
  assert(picker.behaviors.includes(behavior));
  const host = { ...owner, ...picker.methods, data: { ...picker.data, dialogFieldScroll: {} } };
  const resize = () => behavior.pageLifetimes.resize.call(host);
  const measure = () => {
    const timer = Array.from(timers)[0];
    timers.delete(timer);
    timer();
    return queries.shift();
  };
  host.onDialogFieldFocus({ currentTarget: { id: 'field-personnel-0', dataset: { kb: 'personnel' } }, detail: { height: 185 } });
  const previous = measure();
  runtime.wx.getWindowInfo = () => ({ windowHeight: 375 });
  resize();
  const count = changes.length;
  previous.callback([body, field]);
  assert.equal(changes.length, count);
  const bounds = { top: 96, bottom: 220, scrollTop: 0 };
  const input = { top: 210, bottom: 242 };
  measure().callback([bounds, input]);
  assert.equal(changes.at(-1)['dialogFieldScroll.personnel'], 62);
  const stale = measure();
  handlers.forEach(fn => fn({ height: 165 }));
  stale.callback([bounds, input]);
  assert.equal(changes.length, count + 1);
  measure().callback([bounds, input]);
  assert.equal(changes.at(-1)['dialogFieldScroll.personnel'], 42);
  const pending = measure();
  if (name === 'personnel-picker') host._onVisibleChange(false);
  else picker.observers['visible,value'].call(host, false, []);
  resize();
  pending.callback([bounds, input]);
  assert.equal(changes.length, count + 2);
  assert.equal(timers.size + handlers.size, 0);
}
// 仅字段事件、不发全局事件的安全键盘。模拟原生 scroll-view 的实际读回，检查手势与关闭。
const ticks = [];
const resizeEvents = new Set();
runtime.wx.nextTick = fn => ticks.push(fn);
runtime.wx.onWindowResize = fn => resizeEvents.add(fn);
runtime.wx.offWindowResize = fn => resizeEvents.delete(fn);
runtime.wx.getWindowInfo = () => ({ windowHeight: 844 });
const flush = () => {
  while (ticks.length) ticks.shift()();
  advance(Infinity);
};
let position = 62;
let boxBottom = 688;
let boxHeight = 42;
let measuredChild = false;
const panel = {
  ...behavior.methods,
  data: { dialogFieldScroll: {}, dialogBodyInset: {}, dialogKeyboardHeight: 0 },
  setData(patch) {
    for (const [path, value] of Object.entries(patch)) {
      const [prop, key] = path.split('.');
      if (key) this.data[prop][key] = value;
      else this.data[prop] = value;
      if (prop === 'dialogFieldScroll') position = value;
    }
  },
  createSelectorQuery() {
    return {
      select(selector) {
        if (selector.includes('>>>')) {
          assert.equal(selector, '#role-source >>> .field-input');
          measuredChild = true;
        }
        return this;
      },
      fields() {}, boundingClientRect() {},
      exec(done) {
        const height = panel.data.dialogBodyInset.member || 0;
        done([{ top: 140, bottom: 790 - height, scrollHeight: 1920, scrollTop: position },
          { top: boxBottom - boxHeight - position, bottom: boxBottom - position }]);
      }
    };
  }
};
const fieldEvent = (id, height) => ({
  currentTarget: { id, dataset: { kb: 'member', kbChild: id === 'role-source' } },
  detail: { height, value: 'mock-private-field' }
});
const initial = fieldEvent('role-source', 328);
panel.onDialogFieldFocus(initial);
flush();
assert(measuredChild);
assert.equal(panel.data.dialogKeyboardHeight, 328);
assert.equal(panel.data.dialogBodyInset.member, 328);
assert.equal(boxBottom - position, 790 - 328 - 10);
const priorResize = Array.from(resizeEvents)[0];
panel.onDialogFieldBlur(initial);
panel.onDialogFieldFocus(fieldEvent('password', 0));
panel.onDialogKeyboardHeightChange(fieldEvent('role-source', 130));
flush();
assert.equal(panel.data.dialogBodyInset.member, 328, '切焦时不清零，忽略旧字段迟到事件');
assert.equal(resizeEvents.size, 1);
priorResize();
assert.equal(timers.size, 0);
panel.onDialogKeyboardHeightChange(fieldEvent('password', 410));
flush();
assert.equal(panel.data.dialogKeyboardHeight, 410);
assert.equal(boxBottom - position, 790 - 410 - 10);
boxBottom += 50;
for (const fn of resizeEvents) fn();
flush();
assert.equal(boxBottom - position, 790 - 410 - 10, '旋转后重测');
panel.onDialogKeyboardHeightChange(fieldEvent('password', 0));
flush();
assert.equal(position, 62, '安全键盘收起恢复原生正文原位置');
assert.equal(panel.data.dialogKeyboardHeight, 0);
panel.onDialogKeyboardHeightChange(fieldEvent('password', 310));
flush();
const manual = position + 95;
position = manual;
panel.onDialogFieldBlur(fieldEvent('password'));
flush();
assert.equal(position, manual, '不撤销用户手势');
assert.equal(panel.data.dialogBodyInset.member, 0);
assert.equal(handlers.size + resizeEvents.size, 0);
assert(!JSON.stringify(panel).includes('mock-private-field'));
position = 0;
boxBottom = 900;
boxHeight = 510;
panel.onDialogFieldFocus(fieldEvent('reason', 390));
panel.onDialogFieldLineChange({ currentTarget: { id: 'reason' }, detail: { height: 480, lineCount: 20 } });
flush();
assert.equal(boxBottom - position, 790 - 390 - 10, '多行输入超过正文时新增一行仍可见');
panel.onDialogFieldBlur(fieldEvent('reason'));
flush();
assert.equal(position, 0);

// 同一正文内交接。真实全局高度与字段事件顺序可能相反，不能在手指抬起前重排抽屉。
const keyboardFile = path.resolve(__dirname, '../miniprogram/utils/dialogKeyboard.js');
const pageRuntime = { module: { exports: {} }, wx: runtime.wx, require() { return runtime.module.exports; } };
vm.runInNewContext(fs.readFileSync(keyboardFile, 'utf8'), pageRuntime, { filename: keyboardFile });
Object.assign(panel, pageRuntime.module.exports.dialogKeyboardBehavior.methods);
panel.bindDialogKeyboard();
const keyboard = height => handlers.forEach(fn => fn({ height }));
const input = (id, height) => ({
  currentTarget: { id, dataset: { kb: 'login' } },
  detail: { height }
});
const tapTarget = (id, timeStamp = 100) => ({
  target: input(id).currentTarget, currentTarget: { id: 'kb-login' }, timeStamp
});
const student = 'field-login-2';
const password = 'field-login-3';
boxBottom = 700;
boxHeight = 42;
for (const earlyClose of [false, true]) {
  for (const [from, to] of [[student, password], [password, student]]) {
    panel.onDialogFieldFocus(input(from, 318));
    advance(400);
    const before = position;
    if (earlyClose) {
      keyboard(0);
      panel.onDialogFieldBlur(input(from));
      advance(130);
      assert.equal(panel.data.dialogKeyboardHeight, 318, '冷启动时 129ms 后触摸到达前抽屉仍然稳定');
    }
    panel.onDialogFieldTouchStart(tapTarget(to));
    if (!earlyClose) {
      panel.onDialogFieldBlur(input(from));
      keyboard(0);
    }
    advance(170);
    assert.equal(panel.data.dialogKeyboardHeight, 318, '抬手前抽屉不能回弹');
    assert.equal(position, before);
    panel.onDialogFieldTouchEnd(tapTarget(to, 255));
    keyboard(362);
    panel.onDialogFieldTap(tapTarget(to, 256));
    assert.equal(panel.data.dialogTouchFocusId, to, '原生未转交时点一次即请求目标焦点');
    panel.onDialogFieldFocus(input(to, 0));
    panel.onDialogKeyboardHeightChange(input(from, 0));
    advance(2000);
    assert.equal(panel._dialogFocus.id, to);
    assert.equal(panel.data.dialogKeyboardHeight, 362, '新键盘先于 focus 到达时继承其高度');
    panel.onDialogFieldBlur(input(to));
    advance(180);
    assert.equal(panel.data.dialogTouchFocusId, '');
    assert.equal(panel.data.dialogKeyboardHeight, 0);
  }
}
panel.onDialogFieldFocus(input(student, 318));
advance(400);
const target = tapTarget(password);
panel.onDialogFieldTouchStart(target);
panel.onDialogFieldFocus(input(password, 300));
panel.onDialogFieldBlur(input(student));
panel.onDialogFieldTouchEnd(target);
panel.onDialogFieldTap(target);
assert.equal(panel.data.dialogTouchFocusId, '', '原生已转交不重复聚焦');
const same = tapTarget(password);
const disabled = tapTarget(student);
disabled.target.dataset.kbDisabled = true;
const elsewhere = tapTarget(student);
elsewhere.target.dataset.kb = 'other';
for (const event of [same, disabled, elsewhere, { target: { id: 'submit' } }]) {
  panel.onDialogFieldTouchStart(event);
  assert(!panel._dialogTouch, '当前字段、禁用项、别的弹窗及按钮不参与焦点转交');
}
panel.onDialogFieldTouchStart(tapTarget(student));
panel.onDialogFieldTouchCancel(tapTarget(student));
panel.onDialogFieldTap(tapTarget(student));
assert.equal(panel.data.dialogTouchFocusId, '', '取消后迟到的点按不抢焦点');
panel.onDialogFieldTouchStart(tapTarget(student));
panel.onDialogFieldTouchEnd(tapTarget(student, 470));
panel.onDialogFieldTap(tapTarget(student, 471));
assert.equal(panel.data.dialogTouchFocusId, '', '长按后不抢焦点');
panel.onDialogFieldTouchStart(tapTarget(student));
panel.onDialogFieldBlur(input(password));
panel.onDialogFieldTouchEnd(tapTarget(student));
position = 97;
advance(400);
assert.equal(position, 97, '滑动结束没有 tap 时保留手势');
assert.equal(panel.data.dialogKeyboardHeight, 0);
assert.equal(panel.data.dialogTouchFocusId, '');
panel.onDialogFieldFocus(fieldEvent('name', 319));
const child = fieldEvent('role-source').currentTarget;
panel.onDialogFieldTouchStart({ target: child });
assert(!panel._dialogTouch);
for (const phase of ['touchstart', 'touchend', 'tap']) {
  panel.onDialogChildTouch({ currentTarget: child, detail: { phase } });
}
assert.equal(panel.data.dialogTouchFocusId, child.id);
panel.unbindDialogKeyboard();
assert.equal(timers.size, 0, '主动离页不等待键盘自然关闭');
assert.equal(panel.data.dialogKeyboardHeight, 0);
advance(2000);
assert.equal(panel.data.dialogKeyboardHeight, 0);
assert.equal(panel.data.dialogTouchFocusId, '');
assert.equal(handlers.size + resizeEvents.size + timers.size, 0);
panel.onDialogFieldFocus(input(student, 274));
panel.onDialogFieldBlur(input(student));
behavior.pageLifetimes.hide.call(panel);
assert.equal(panel.data.dialogKeyboardHeight, 0, '失焦等待期间隐藏弹窗也必须同步恢复');
assert.equal(handlers.size + resizeEvents.size + timers.size, 0);

// 568 × 320 横屏，登录抽屉上下各有 1px 边框。正文恢复高度后，原生最大偏移由 164 降到 125。
runtime.wx.getWindowInfo = () => ({ windowHeight: 320 });
for (const borders of [{ 'border-top-width': '1px', 'border-bottom-width': '1px' }, {}]) {
  const drawer = {
    ...panel,
    data: { dialogFieldScroll: {}, dialogBodyInset: {}, dialogKeyboardHeight: 0 },
    setData(patch) {
      panel.setData.call(this, patch);
      position = Math.min(position, this.data.dialogKeyboardHeight ? 164 : 125);
    },
    createSelectorQuery() {
      const bottom = this.data.dialogKeyboardHeight ? 250 : 289;
      return {
        select() { return this; },
        fields() {}, boundingClientRect() {},
        exec(done) {
          done([{ top: 95, bottom, scrollHeight: 317, scrollTop: position, ...borders },
            { top: 365 - position, bottom: 404 - position }]);
        }
      };
    }
  };
  for (const manual of [false, true]) {
    position = 20;
    drawer.onDialogFieldFocus(fieldEvent('password', 70));
    flush();
    assert.equal(position, 164);
    if (manual) position = 120;
    drawer.onDialogFieldBlur(fieldEvent('password'));
    flush();
    assert.equal(position, manual ? 120 : 20, '横屏收键盘后仅撤销自动滚动，保留用户手势');
  }
}
assert.equal(handlers.size + resizeEvents.size + timers.size, 0);
console.log('弹窗焦点检查通过，覆盖 5 种正文高度、安全键盘、旋转、切焦、手势、滚动恢复与口令隐私。');
