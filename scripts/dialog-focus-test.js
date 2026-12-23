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
const handlers = new Set();
const runtime = {
  module: { exports: {} },
  setTimeout(callback) { timers.add(callback); return callback; },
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
first.callback([body, field, group]);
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
assert.equal(timers.size + handlers.size, 0);
console.log('弹窗焦点检查通过，覆盖 5 种正文高度、键盘边界、切换输入、离页、迟到测量及口令隐私。');
