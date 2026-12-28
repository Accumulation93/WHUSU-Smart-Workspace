'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const drafts = require('../miniprogram/utils/draftLeave');
const feedback = require('../miniprogram/utils/appToast');
let guard;
global.Component = definition => { guard = definition; };
require('../miniprogram/components/draft-leave-guard/draft-leave-guard');
const stack = [{}, {}];
global.getCurrentPages = () => stack;
const backs = [];
global.wx = {
  nextTick(fn) { fn(); },
  navigateBack(options) { backs.push(options); },
  hideKeyboard(options) { options.complete(); }
};
function attach() {
  const instance = {
    ...guard.methods,
    data: { ...guard.data, message: 'fixture' },
    setData(patch, done) { Object.assign(this.data, patch); if (done) done(); }
  };
  guard.lifetimes.attached.call(instance);
  return instance;
}
test('顶栏和系统返回共用确认，取消重启保护，过期弹框不能离开新页', async () => {
  const host = { render(payload) { this.dialog = payload && payload.dialog; } };
  feedback.registerInstance(host);
  assert.equal(drafts.intercept(), false);
  const instance = attach();
  assert.equal(drafts.intercept(), true);
  const first = host.dialog.id;
  instance.onSystemBack();
  assert.equal(host.dialog.id, first);
  feedback.answerDialog(host, first, 'cancel');
  await Promise.resolve();
  assert.equal(instance.data.armed, true);
  assert.equal(backs.length, 0);
  instance.onSystemBack();
  assert.notEqual(host.dialog.id, first);
  feedback.answerDialog(host, host.dialog.id, 'confirm');
  await Promise.resolve();
  assert.equal(backs.length, 0);
  instance.onSystemBack();
  instance.onSystemBack();
  assert.equal(backs.length, 1);
  assert.equal(instance.data.armed, false);
  backs[0].fail();
  assert.equal(instance.data.armed, true);
  feedback.answerDialog(host, host.dialog.id, 'confirm');
  instance.onSystemBack();
  guard.lifetimes.detached.call(instance);
  feedback.answerDialog(host, host.dialog.id, 'confirm');
  await Promise.resolve();
  assert.equal(backs.length, 1);
  assert.equal(drafts.intercept(), false);
  feedback.unregisterInstance(host);
});

test('草稿恢复原值时原生层先收起，迟到的关闭不触发返回，新草稿仍受保护', async () => {
  const host = { render(payload) { this.dialog = payload && payload.dialog; } };
  feedback.registerInstance(host);
  const instance = attach();
  const before = backs.length;
  const change = active => {
    instance.data.active = active;
    guard.properties.active.observer.call(instance, active);
  };
  change(false);
  assert.equal(instance.data.armed, false);
  assert.equal(drafts.intercept(), false);
  change(true);
  instance.onSystemBack();
  assert.equal(host.dialog, undefined);
  assert.equal(instance.data.armed, true);
  instance.onEntered();
  assert.equal(drafts.intercept(), true);
  const id = host.dialog.id;
  change(false);
  instance.onSystemBack();
  change(true);
  feedback.answerDialog(host, id, 'confirm');
  await Promise.resolve();
  assert.equal(backs.length, before);
  assert.equal(instance.data.armed, true);
  guard.pageLifetimes.hide.call(instance);
  assert.equal(drafts.intercept(), false);
  guard.pageLifetimes.show.call(instance);
  assert.equal(instance.data.armed, true);
  guard.lifetimes.detached.call(instance);
  feedback.unregisterInstance(host);
});

test('提交后等原生拦截层收起，仅执行一次已确认的导航，不再请求放弃草稿', () => {
  const instance = attach();
  let count = 0;
  instance.release(() => { count++; });
  assert.equal(count, 0);
  assert.equal(instance.data.armed, false);
  instance.onSystemBack();
  instance.onSystemBack();
  assert.equal(count, 1);
  guard.lifetimes.detached.call(instance);
});
