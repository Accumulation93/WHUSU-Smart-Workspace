'use strict';

// 逐字符扫描所有源码字段，忽略构建产生的副本。弹窗与隐藏的评分键盘代理另有自己的逻辑。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pageFields } = require('./dialog-fields');
const { pageKeyboardBehavior, methods } = require('../miniprogram/utils/pageKeyboard');
const root = path.resolve(__dirname, '..', 'miniprogram');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
let sources = 0, fields = 0, panes = 0, password = 0;
for (const file of fs.readdirSync(root, { recursive: true })) {
  if (!file.endsWith('.wxml') || file.split(path.sep).includes('package-resources')) continue;
  const content = read(file);
  const list = pageFields(content).filter(row => {
    if (file.endsWith('assignment-nature-create.wxml') && row.attrs.bindfocus === 'focusField') return false;
    if (file.endsWith('score.wxml') && row.attrs.bindinput === 'onPhysicalInput') return false;
    return true;
  });
  if (!list.length) continue;
  const script = read(file.slice(0, -5).replace(/Content$/, 'Behavior') + '.js');
  assert.match(script, /behaviors:\s*\[[^\]]*\bpageKeyboardBehavior\b/, file);
  if (/^Page\(\{/m.test(script)) assert.ok(content.includes('pageKeyboardInset'), file);
  const seen = new Set();
  sources++;
  for (const row of list) {
    const key = file + ':' + row.line;
    const { attrs, ancestors } = row;
    assert.ok(attrs.id && !seen.has(attrs.id), key);
    seen.add(attrs.id);
    assert.equal(attrs['adjust-position'], '{{false}}', key);
    assert.ok(Number(attrs['cursor-spacing']) > 0, key);
    assert.equal(attrs.bindtouchstart, 'onPageFieldTouch', key);
    assert.ok(['onPageFieldFocus', 'onQuestionContentFocus'].includes(attrs.bindfocus), key);
    assert.ok(['onPageFieldBlur', 'onTemplateQuestionBlur'].includes(attrs.bindblur), key);
    assert.equal(attrs.bindkeyboardheightchange, 'onPageFieldKeyboard', key);
    if (row.name === 'textarea' && attrs['auto-height']) assert.equal(attrs.bindlinechange, 'onPageFieldGrow', key);
    const body = ancestors.find(n => n.name === 'scroll-view');
    if (body) {
      assert.ok(body.attrs.id && body.attrs['scroll-top'] && attrs['data-page-pane'], key);
      panes++;
    }
    if (attrs.password) {
      assert.ok(attrs['data-page-group'] && ancestors.some(n => n.attrs.id === attrs['data-page-group']), key);
      password++;
    }
    fields++;
  }
}
for (const entry of ['org/pages/assignmentNatures/assignmentNatures', 'workspace/pages/admin/admin',
  'venue/pages/venueManage/venueManage', 'venue/pages/venueBooking/venueBooking']) {
  assert.ok(read('subpackages/' + entry + '.wxml').includes('pageKeyboardInset'), entry);
}
assert.ok(password && fields && panes);
console.log({ sources, fields, panes, password });

// 用实际 Behavior 驱动可控的选择器、滚动和软键盘时序，不在夹具中复制定位算法。
const timers = new Map();
let clock = 0, seq = 0, host, windowInfo, listeners;
global.setTimeout = (fn, ms) => {
  timers.set(++seq, { at: clock + ms, fn });
  return seq;
};
global.clearTimeout = id => timers.delete(id);
function tick(ms) {
  const end = clock + ms;
  while (true) {
    const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
    if (!next) break;
    const [id, task] = next;
    timers.delete(id);
    clock = task.at;
    task.fn();
  }
  clock = end;
}

function fixture(width = 390, height = 844, pane = '') {
  timers.clear();
  listeners = new Set();
  windowInfo = { windowHeight: height, windowWidth: width };
  const calls = [];
  const page = host = {
    ...methods,
    data: { navTopPx: 74, templateQuestionScrollInto: 'question-2', objectiveScrollAnchor: 'objective-top' },
    y: 225, inner: 80, fieldBottom: height - 50, size: 46, paneTop: 220, paneBottom: height - 18,
    setData(patch) {
      assert.ok(!JSON.stringify(patch).includes('test-only-content'));
      Object.assign(this.data, patch);
      for (const key of Object.keys(patch)) if (key.endsWith('ScrollTop')) this.inner = patch[key];
    },
    createSelectorQuery() {
      const page = this;
      let list = false, group = false, viewport = false;
      return {
        selectViewport() { viewport = true; return this; }, scrollOffset() {},
        select(selector) { if (selector === '#profile-passphrase-form') group = true; return this; },
        boundingClientRect() {}, in(owner) { assert.equal(owner, host); return this; }, fields() { list = true; },
        exec(fn) {
          const bottom = page.fieldBottom - (page.y - 225) - (page.inner - 80);
          const rows = viewport ? [{ scrollTop: page.y }, { bottom, top: bottom - page.size }] : [];
          if (group) rows.push({ bottom: bottom + 60, top: bottom - page.size });
          if (list) rows.push({ scrollTop: page.inner, scrollHeight: 2000, top: page.paneTop, bottom: page.paneBottom });
          if (page.delay) setTimeout(() => fn(rows), page.delay);
          else fn(rows);
        }
      };
    }
  };
  global.getCurrentPages = () => [host];
  global.wx = {
    getWindowInfo: () => windowInfo,
    onKeyboardHeightChange: listener => listeners.add(listener),
    offKeyboardHeightChange: listener => listeners.delete(listener),
    pageScrollTo({ scrollTop, duration }) {
      assert.equal(duration, 0);
      page.y = scrollTop;
      calls.push(scrollTop);
    }
  };
  const event = (id, height) => ({
    currentTarget: { id, dataset: { pagePane: pane, pageGroup: page.group } },
    detail: { value: 'test-only-content', height }
  });
  return { page, calls, focus: (h, id = 'name') => page.onPageFieldFocus(event(id, h)),
    touch: id => page.onPageFieldTouch(event(id)),
    blur: (id = 'name') => page.onPageFieldBlur(event(id)), height: (h, id = 'name') => page.onPageFieldKeyboard(event(id, h)),
    grow: () => page.onPageFieldGrow(event('name')), system: h => listeners.forEach(fn => fn({ height: h })) };
}
function clean(page) {
  tick(600);
  assert.equal(listeners.size, 0);
  assert.equal(timers.size, 0);
  assert.equal(page.data.pageKeyboardInset || 0, 0);
}
for (const [width, height, keyboard] of [[320, 568, 273], [390, 844, 320], [768, 1024, 356], [1280, 800, 298]]) {
  const f = fixture(width, height);
  f.focus(0);
  tick(50);
  assert.deepEqual(f.calls, []);
  f.system(keyboard);
  tick(440);
  assert.equal(f.page.fieldBottom - f.page.y + 225, height - keyboard - 16);
  assert.equal(f.calls.length, 1);
  f.height(0);
  clean(f.page);
  assert.equal(f.page.y, 225);
}
for (const [keyboard, button] of [[340, 60], [680, 0]]) {
  const f = fixture();
  f.page.group = 'profile-passphrase-form';
  f.focus(keyboard, 'page-account-passphrase');
  tick(420);
  assert.equal(f.page.fieldBottom - f.page.y + 225 + button, 844 - keyboard - 16);
  f.blur('page-account-passphrase');
  clean(f.page);
  assert.equal(f.page.y, 225);
}
{
  const f = fixture();
  f.page.fieldBottom = 220;
  f.focus(370);
  tick(420);
  f.blur();
  clean(f.page);
  assert.deepEqual(f.calls, []);
}
{
  const f = fixture();
  f.page.fieldBottom = 220;
  f.focus(330);
  tick(70);
  f.page.y += 150;
  tick(420);
  f.blur();
  clean(f.page);
  assert.deepEqual(f.calls, []);
  assert.equal(f.page.y, 375);
}
for (const delta of [0, 27]) {
  const f = fixture(390, 844, 'profile');
  f.focus(300);
  tick(420);
  const auto = f.page.inner;
  assert.ok(auto > 80);
  f.page.inner += delta;
  f.blur();
  f.page.onPageFieldFocus({ currentTarget: { id: 'profile-password', dataset: {} }, detail: { height: 302 } });
  tick(420);
  f.blur('profile-password');
  clean(f.page);
  assert.equal(f.page.inner, delta ? auto + delta : 80);
}
{
  const f = fixture();
  f.focus(300);
  tick(100);
  f.blur();
  f.focus(380, 'passphrase');
  f.blur('name');
  f.height(0, 'name');
  tick(440);
  assert.equal(f.page.y, 225 + 380 - 50 + 16);
  f.height(0, 'passphrase');
  clean(f.page);
  assert.equal(f.page.y, 225);
}
{
  const f = fixture();
  f.focus(300);
  tick(60);
  f.page.y += 68;
  tick(500);
  f.blur();
  clean(f.page);
  assert.equal(f.calls.length, 1);
  assert.equal(f.page.y, 225 + 300 - 50 + 16 + 68);
}
{
  const f = fixture();
  f.focus(300);
  windowInfo.windowHeight -= 300;
  tick(500);
  assert.equal(f.page.y, 225 + 300 - 50 + 16);
  f.page.fieldBottom += 250;
  f.page.size += 250;
  f.grow();
  tick(410);
  assert.equal(f.page.y, 225 + 300 - 50 + 16 + 250);
  f.blur();
  clean(f.page);
  assert.equal(f.page.y, 225);
}
for (const pane of ['questions', 'config', 'profile', 'objective']) {
  const f = fixture(390, 844, pane);
  f.focus(350);
  tick(500);
  assert.equal(f.page.inner, 80 + 350 - 50 + 16);
  assert.equal(f.page.y, 225);
  if (pane === 'questions') assert.equal(f.page.data.templateQuestionScrollInto, '');
  if (pane === 'objective') assert.equal(f.page.data.objectiveScrollAnchor, '');
  f.blur();
  clean(f.page);
  assert.equal(f.page.inner, 80);
}
// 旧键盘的归零可能在新框聚焦前、聚焦后或新框明确给出高度后才到达。
for (const pane of ['', 'profile', 'questions', 'config', 'objective']) {
  for (const zero of ['beforeFocus', 'afterFocus', 'afterHeight']) {
    const f = fixture(390, 844, pane);
    const offset = () => pane ? f.page.inner : f.page.y;
    const original = offset();
    f.focus(310);
    tick(420);
    const first = offset();
    assert.equal(first, original + 276);
    f.touch('next');
    f.blur();
    if (zero === 'beforeFocus') f.system(0);
    tick(320);
    assert.equal(offset(), first);
    f.focus(0, 'next');
    if (zero === 'afterFocus') f.system(0);
    f.height(0, 'name');
    tick(290);
    assert.equal(offset(), first);
    f.height(355, 'next');
    if (zero === 'afterHeight') f.system(0);
    tick(500);
    assert.equal(offset(), original + 321);
    assert.equal(f.page.data.pageKeyboardInset, 371);
    f.height(0, 'next');
    f.blur('next');
    clean(f.page);
    assert.equal(offset(), original);
  }
  // 手指从第二个框开始滑动，既不应把第二框强行设焦，也不应在收键时撤销手势。
  for (const blurred of [false, true]) {
    const f = fixture(390, 844, pane);
    const axis = pane ? 'inner' : 'y';
    f.focus(320);
    tick(420);
    f.touch('next');
    if (blurred) f.blur();
    f.page[axis] += 63;
    const dragged = f.page[axis];
    tick(540);
    assert.equal(f.page[axis], dragged);
    if (!blurred) {
      assert.equal(f.page._pageField.id, 'name');
      f.height(0);
    }
    clean(f.page);
    assert.equal(f.page[axis], dragged);
  }
}
{
  const f = fixture();
  f.page.delay = 110;
  f.focus(310);
  tick(45);
  f.touch('next');
  tick(180);
  assert.deepEqual(f.calls, []);
  f.blur();
  f.focus(350, 'next');
  tick(480);
  assert.deepEqual(f.calls, [541]);
  f.blur('next');
  clean(f.page);
  assert.equal(f.page.y, 225);
}
{
  const f = fixture();
  f.focus(310);
  tick(420);
  f.height(0);
  tick(25);
  f.grow();
  pageKeyboardBehavior.pageLifetimes.resize.call(f.page);
  clean(f.page);
  assert.equal(f.page.y, 225);
}
{
  const f = fixture();
  f.focus(310);
  tick(420);
  f.page.delay = 170;
  f.blur();
  tick(295);
  f.touch('next');
  tick(220);
  assert.equal(f.page.y, 501);
  f.focus(360, 'next');
  tick(460);
  assert.equal(f.page.y, 551);
  f.blur('next');
  clean(f.page);
  assert.equal(f.page.y, 225);
}
{
  const f = fixture();
  f.focus(310);
  tick(420);
  f.touch('next');
  tick(550);
  assert.equal(f.page.y, 501);
  f.touch('next');
  f.blur();
  clean(f.page);
  assert.equal(f.page.y, 225);
}
{
  const f = fixture();
  f.page.delay = 270;
  f.focus(300);
  tick(45);
  pageKeyboardBehavior.lifetimes.detached.call(f.page);
  clean(f.page);
  assert.deepEqual(f.calls, []);
}
console.log('页面键盘定位、滚动恢复、焦点切换和卸载保护通过');
