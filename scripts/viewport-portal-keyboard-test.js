'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = path.resolve(__dirname, '../miniprogram/components/viewport-portal/viewport-portal.js');
const listeners = new Set();
const removed = [];
let definition;
vm.runInNewContext(fs.readFileSync(source, 'utf8'), {
  Component(value) { definition = value; },
  wx: {
    onKeyboardHeightChange(handler) { listeners.add(handler); },
    offKeyboardHeightChange(handler) { removed.push(handler); listeners.delete(handler); }
  }
});
function instance() {
  return Object.assign({}, definition.methods, {
    data: { portalKeyboardHeight: 0 }, writes: 0,
    setData(patch) { this.writes += 1; Object.assign(this.data, patch); }
  });
}
const first = instance();
const second = instance();
definition.lifetimes.attached.call(first);
definition.pageLifetimes.show.call(first);
definition.lifetimes.attached.call(second);
assert.equal(listeners.size, 2, '每个已挂载组件只注册自己的监听');
for (const handler of listeners) handler({ height: 240 });
assert.equal(first.data.portalKeyboardHeight, 240);
assert.equal(second.data.portalKeyboardHeight, 240);
const stale = first._portalKeyboardHandler;
stale({ height: 240 });
assert.equal(first.writes, 1, '相同高度不重复发送渲染数据');
definition.pageLifetimes.hide.call(first);
assert.equal(listeners.size, 1);
assert.equal(first.data.portalKeyboardHeight, 0);
stale({ height: 300 });
assert.equal(first.data.portalKeyboardHeight, 0, '隐藏后的迟到事件不生效');
assert.equal(second.data.portalKeyboardHeight, 240, '隐藏一个窗口不能清理其他监听');
definition.pageLifetimes.show.call(first);
assert.equal(listeners.size, 2);
stale({ height: 300 });
assert.equal(first.data.portalKeyboardHeight, 0, '重新显示也不接受旧监听的事件');
first._portalKeyboardHandler({ height: 180 });
assert.equal(first.data.portalKeyboardHeight, 180);
first._portalKeyboardHandler({ height: -1 });
assert.equal(first.data.portalKeyboardHeight, 0);
first._portalKeyboardHandler({ height: Infinity });
assert.equal(first.data.portalKeyboardHeight, 0);
const detached = first._portalKeyboardHandler;
definition.lifetimes.detached.call(first);
const writes = first.writes;
detached({ height: 300 });
assert.equal(first.writes, writes, '卸载后不再setData');
assert.equal(listeners.size, 1);
definition.lifetimes.detached.call(second);
assert.equal(listeners.size, 0);
assert.equal(removed.length, 3);
// 指定按正文传入的高度时，底层窗口不监听上层键盘，安全键盘可直接更新。
const lower = instance(), upper = instance();
lower.data.keyboardHeight = 0;
upper.data.keyboardHeight = 0;
definition.lifetimes.attached.call(lower);
definition.lifetimes.attached.call(upper);
assert.equal(listeners.size, 0);
const update = (portal, height) => {
  portal.data.keyboardHeight = height;
  definition.properties.keyboardHeight.observer.call(portal, height);
};
update(upper, 285);
update(upper, 285);
assert.equal(upper.writes, 1);
assert.equal(upper.data.portalKeyboardHeight, 285);
assert.equal(lower.data.portalKeyboardHeight, 0);
definition.pageLifetimes.hide.call(upper);
update(upper, 310);
assert.equal(upper.data.portalKeyboardHeight, 0);
update(upper, 0);
definition.pageLifetimes.show.call(upper);
assert.equal(upper.data.portalKeyboardHeight, 0);
update(lower, 320);
assert.equal(lower.data.portalKeyboardHeight, 320);
update(lower, 0);
assert.equal(lower.data.portalKeyboardHeight, 0);
definition.lifetimes.detached.call(lower);
definition.lifetimes.detached.call(upper);
assert.equal(listeners.size, 0);
let unsupported;
vm.runInNewContext(fs.readFileSync(source, 'utf8'), { Component(value) { unsupported = value; }, wx: {} });
const fallback = Object.assign({}, unsupported.methods, { data: { portalKeyboardHeight: 0 } });
unsupported.lifetimes.attached.call(fallback);
unsupported.lifetimes.detached.call(fallback);
assert.equal(fallback.data.portalKeyboardHeight, 0);
const template = fs.readFileSync(source.replace(/\.js$/, '.wxml'), 'utf8');
assert.ok(template.includes(`class="ui-portal-surface {{portalKeyboardHeight ? 'ui-portal-surface--typing' : ''}}" style="--kb-height: {{portalKeyboardHeight}}px;"`));
const root = path.resolve(__dirname, '../miniprogram');
const style = fs.readFileSync(path.join(root, 'app.wxss'), 'utf8');
const typing = style.slice(style.indexOf('.ui-portal-surface--typing .ui-overlay {'), style.indexOf('.button-row.ui-action-pair {'));
assert.match(typing, /--ui-dialog-edge:\s*4px;/);
for (const kind of ['grid', 'grid-body', 'grid-actions']) {
  assert.ok(typing.includes('.ui-portal-surface--typing .ui-overlay .ui-dialog-shell--' + kind));
}
assert.match(typing, /--ui-dialog-body-reserve:\s*0px;/, '普通弹窗由网格按真实标题、底栏分配空间，不能再扣固定预留');
assert.doesNotMatch(typing, /(?:^|[;\s])(?:height|max-height|min-height|top|bottom|transform)\s*:/m);
const compactStart = style.lastIndexOf('@media (max-height: 480px)');
assert.ok(compactStart > style.indexOf('.ui-overlay .ui-dialog-shell.ui-dialog-shell--grid {'));
const compact = style.slice(compactStart, style.indexOf('.ui-portal-surface--typing .ui-overlay {', compactStart));
for (const kind of ['compact', 'complex', 'wide', 'viewport']) {
  assert.ok(compact.includes('.ui-overlay .ui-dialog-shell.ui-dialog-shell--' + kind));
}
assert.ok(compact.includes('.ui-sheet-overlay .ui-dialog-shell.ui-dialog-shell--compact'));
assert.ok(compact.includes('--ui-dialog-capsule-floor: var(--ui-navbar-height, 108px)'));
const login = fs.readFileSync(path.join(root, 'subpackages/main/pages/login/login.wxml'), 'utf8');
assert.ok(login.includes('--ui-navbar-height: {{navTopPx}}px;'));
const compactEdge = Number(compact.match(/--ui-dialog-edge:\s*(\d+)px/)[1]);
const bodyReserve = Number(compact.match(/--ui-dialog-body-reserve:\s*(\d+)px/)[1]);
assert.equal(bodyReserve, 0);
const { offsetFor } = require('../miniprogram/utils/dialogFocus');
// 采用复测中实测的标题与底栏占用，覆盖未上报顶栏高度、横屏小窗、带键盘的窄屏。
for (const [width,height,keyboard,nav,header,footer,fieldHeight] of [
  [320,284,0,108,40,47,36], [320,480,260,64,40,47,36],
  [568,320,0,108,49,56,44], [568,320,116,44,49,56,44],
  [640,360,0,108,49,56,44], [844,390,160,44,49,56,44], [900,320,0,108,47,56,44]
]) {
  const top = nav + compactEdge + header;
  const bottom = height - keyboard - compactEdge - footer - bodyReserve;
  const field = { top: bottom + 120, bottom: bottom + 120 + fieldHeight };
  const moved = offsetFor({ top, bottom, scrollTop: 0 }, field, null, height - keyboard);
  assert.ok(moved > 0 && field.top - moved >= top && field.bottom - moved <= bottom, width + '×' + height);
}
// 三档最窄复现。标题、底栏与边框使用几何复现中的占用，滚动后必须能看到整个字段。
for (const [height, keyboard, fixed, input] of [[568, 298, 84, 68], [667, 336, 89, 80], [1024, 430, 106, 44], [768, 441, 106, 44]]) {
  const edge = Number(typing.match(/--ui-dialog-edge:\s*(\d+)px/)[1]);
  const top = 108 + edge + 50;
  const bottom = height - keyboard - edge - (fixed - 50);
  const field = {top: bottom + 200, bottom: bottom + 200 + input};
  const offset = offsetFor({top, bottom, scrollTop:0}, field, null, height - keyboard);
  assert.ok(offset > 0 && field.top - offset >= top && field.bottom - offset <= bottom);
}
for (const name of ['calendar-rules', 'calendar-system']) {
  const markup = fs.readFileSync(path.join(root, 'subpackages/workspace/components', name, name + '.wxml'), 'utf8');
  assert.ok(markup.includes('class="button-row ui-action-pair ui-dialog-footer"'));
}
const venue = fs.readFileSync(path.join(root, 'subpackages/venue/styles/blue-polish.wxss'), 'utf8');
const timetableStart = venue.indexOf('@media (min-width: 520px) and (max-height: 480px)');
assert.ok(timetableStart >= 0);
const timetable = venue.slice(timetableStart, venue.indexOf('.tt-time-header,', timetableStart));
for (const item of ['schedule-nav', 'nav-arrow', 'tt-legend', 'tt-dot']) {
  assert.ok(timetable.includes('.timetable-popup .' + item));
}
assert.doesNotMatch(timetable, /\.tt-(?:time-label|col-header|event-block|time-target)/, '小窗不得单独改变时间刻度或点击位置');
assert.ok(timetable.includes('grid-template-rows: auto minmax(0, 1fr) auto;'));
assert.ok(timetable.includes('.timetable-popup .timetable-scroll {'));
assert.ok(timetable.includes('--ui-dialog-available: 100%;'));
for (const page of ['venueManage', 'venueBooking']) {
  const source = fs.readFileSync(path.join(root, 'subpackages/venue/pages', page, page + '.wxss'), 'utf8');
  assert.ok(source.includes('../../styles/blue-polish.wxss'));
}
const admin = fs.readFileSync(path.join(root, 'subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss'), 'utf8');
assert.match(admin, /\.validation-errors-card \.modal-footer\s*\{[^}]*gap:\s*var\(--ui-action-gap\)/);
console.log('Portal键盘监听：挂载/去重/多窗口隔离/隐藏/重绑/迟到事件/卸载/API缺失检查通过；未模拟真实手机键盘。');
