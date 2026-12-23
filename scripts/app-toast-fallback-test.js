'use strict';

// 使用真实控制器和组件。调用微信自带的反馈接口即记录失败，组件未挂载也不例外。
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const controller = path.resolve(__dirname, '../miniprogram/utils/appToast.js');
const componentFile = path.resolve(__dirname, '../miniprogram/components/app-toast/app-toast.js');
const nativeCalls = [];
let currentPage;
const wx = { hideKeyboard(options) { if (options.complete) options.complete(); } };
for (const method of ['showToast', 'showLoading', 'hideToast', 'hideLoading', 'showModal', 'showActionSheet']) {
  wx[method] = () => nativeCalls.push(method);
}
const original = { ...wx };
const moduleState = { exports: {} };
const errors = [];
vm.runInNewContext(fs.readFileSync(controller, 'utf8'), {
  module: moduleState, require: createRequire(controller), getCurrentPages: () => currentPage ? [currentPage] : [],
  wx, setTimeout, clearTimeout, console: { error(value) { errors.push(value); } }
}, { filename: controller });
const appToast = moduleState.exports;
appToast.installAppToast();
assert.deepEqual(wx, original);
let component;
vm.runInNewContext(fs.readFileSync(componentFile, 'utf8'), {
  Component(value) { component = value; },
  require(name) { return name.endsWith('/appToast') ? appToast : createRequire(componentFile)(name); }
}, { filename: componentFile });

function mount() {
  const host = {
    properties: { loading: false, loadingText: '正在保存' },
    data: { ...component.data },
    ...component.methods,
    setData(patch) { Object.assign(this.data, patch); },
    tap(action, index, id = this.data.dialog.id) {
      this.respond({ currentTarget: { dataset: { id: String(id), action, index } } });
    },
    loading(value) {
      this.properties.loading = value;
      component.observers['loading, loadingText'].call(this);
    }
  };
  component.lifetimes.attached.call(host);
  return host;
}

async function main() {
  const early = appToast.showModal({ title: '启动消息', showCancel: false });
  currentPage = {};
  const onLoad = appToast.showModal({ content: '加载消息', showCancel: false });
  const host = mount();
  const embedded = mount();
  embedded.loading(true);
  assert.equal(embedded.data.visible, false, '重复组件不能遮挡原页的确认');
  assert.equal(embedded.data.dialog, null);
  component.lifetimes.detached.call(embedded);
  assert.equal(host.data.dialog.title, '启动消息');
  const firstId = host.data.dialog.id;
  host.tap('confirm');
  assert.equal((await early).confirm, true);
  host.tap('confirm', null, firstId);
  assert.equal(host.data.dialog.content, '加载消息', '旧按钮不能关闭下一条消息');
  host.tap('confirm');
  await onLoad;
  await appToast.showLoading({ title: '读取中', mask: true });
  assert.equal(host.data.state, 'loading');
  const long = '保留换行\n' + '字段'.repeat(600);
  await appToast.showToast({ title: long, icon: 'none', image: '/test.png' });
  const id = host.data.dialog.id;
  await appToast.showToast({ title: long, icon: 'none' });
  host.loading(true);
  appToast.hideLoading();
  appToast.hideToast();
  assert.equal(host.data.visible, false);
  assert.equal(host.data.dialog.id, id);
  assert.equal(host.data.dialog.content, long);
  host.tap('cancel');
  assert.equal(host.data.dialog.id, id, '无取消按钮时不能伪造取消');
  host.tap('confirm');
  assert.equal(host.data.dialog, null, '相同消息只显示一次');
  assert.equal(host.data.state, 'loading', '声明式加载仍然有效');
  await appToast.showToast({ title: '保存成功', icon: 'success' });
  assert.equal(host.data.state, 'success');
  appToast.hideLoading();
  assert.equal(host.data.state, 'success');
  appToast.hideToast();
  assert.equal(host.data.state, 'loading');
  host.loading(false);
  assert.equal(host.data.visible, false);

  const events = [];
  appToast.showModal({
    title: '确认', success: result => events.push(result.confirm), fail: () => events.push('fail'),
    complete: result => events.push(result.cancel)
  });
  const duplicate = appToast.showModal({ title: '确认' });
  assert.equal((await duplicate).confirm, false);
  host.tap('cancel');
  await Promise.resolve();
  assert.deepEqual(events, [false, true]);
  const edit = appToast.showModal({ editable: true, placeholderText: '请填写事由' });
  host.edit({ currentTarget: { dataset: { id: host.data.dialog.id } }, detail: { value: '保留完整事由' } });
  host.tap('confirm');
  assert.equal((await edit).content, '保留完整事由');
  const selection = appToast.showActionSheet({ itemList: ['第一项', '第二项'] });
  host.tap('choose', 2);
  assert.ok(host.data.dialog);
  host.tap('choose', '1');
  assert.equal((await selection).tapIndex, 1);
  const cancelled = appToast.showActionSheet({ itemList: ['选择'] });
  host.tap('cancel');
  await assert.rejects(cancelled, error => /cancel/.test(error.errMsg));
  appToast.showActionSheet({ itemList: ['选择'], success: () => events.push('wrong'),
    fail: () => events.push('fail'), complete: () => events.push('complete') });
  host.tap('cancel');
  await Promise.resolve();
  assert.deepEqual(events.slice(2), ['fail', 'complete']);

  let closeKeyboard;
  wx.hideKeyboard = options => { closeKeyboard = options.complete; };
  const stale = appToast.showModal({ title: '旧页面' });
  const staleQueue = appToast.showModal({ title: '旧页面排队' });
  const staleSelection = appToast.showActionSheet({ itemList: ['旧页面导出'] });
  assert.equal(host.data.dialog, null, '先等待键盘收起');
  component.pageLifetimes.hide.call(host);
  assert.equal((await stale).cancel, true);
  assert.equal((await staleQueue).cancel, true);
  await assert.rejects(staleSelection, error => /cancel/.test(error.errMsg));
  assert.equal((await appToast.showModal({ title: '迟到' })).cancel, true);
  currentPage = {};
  const redirected = appToast.showModal({ title: '重定向' });
  currentPage = {};
  appToast.showLoading('正在读取');
  appToast.hideLoading();
  const next = mount();
  closeKeyboard();
  assert.equal((await redirected).cancel, true);
  assert.equal(next.data.dialog, null);
  assert.equal(next.data.visible, false);
  wx.hideKeyboard = original.hideKeyboard;
  const savedRender = next.render;
  next.render = () => { throw new Error('render'); };
  const retry = appToast.showModal({ title: '重试' });
  next.render = savedRender;
  await new Promise(resolve => setTimeout(resolve, 130));
  assert.equal(next.data.dialog.title, '重试');
  next.tap('confirm');
  assert.equal((await retry).confirm, true);
  assert.equal(errors.length, 1);
  const prior = appToast.showModal({ title: '已离开的弹窗' });
  const priorId = next.data.dialog.id;
  const standby = mount();
  component.lifetimes.detached.call(next);
  assert.equal((await prior).confirm, false, '卸载原组件时旧的确认必须作废');
  const replacement = appToast.showModal({ title: '当前弹窗' });
  next.tap('confirm', null, priorId);
  assert.equal(standby.data.dialog.title, '当前弹窗');
  standby.tap('cancel');
  assert.equal((await replacement).cancel, true);
  component.lifetimes.detached.call(standby);
  component.lifetimes.detached.call(host);
  assert.deepEqual(nativeCalls, []);
  console.log('消息与确认组件检查通过，覆盖排队、取消、键盘、长文本、重复点击、加载冲突、离页与渲染重试。');
  execFileSync(process.execPath, [path.join(__dirname, 'app-feedback-audit.js')], { stdio: 'inherit' });
}

const watchdog = setTimeout(() => { throw new Error('消息回调未结束'); }, 10000);
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => clearTimeout(watchdog));
