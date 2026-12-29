'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { EventEmitter } = require('node:events');

const app = { globalData: {} };
global.getApp = () => app;
global.Behavior = value => value;
let definition;
global.Page = value => { definition = value; };
global.wx = {
  getStorageSync() {}, setStorageSync() {}, removeStorageSync() {},
  getWindowInfo() { return { windowWidth: 390, statusBarHeight: 20 }; }
};
const receipt = require('../../miniprogram/utils/notificationNavigationReceipt');
const session = require('../../miniprogram/utils/orgSession');
require('../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail');
const item = { id: 'n', organizationId: 'org', contextId: 'role-2',
  targetUrl: '/subpackages/audit/pages/submissionDetail/submissionDetail?id=submission-2' };
const detail = { status: 'success', userIsSubmitter: true, steps: [], files: [], events: [],
  submission: { id: 'submission-2', status: 'rejected', currentStepIndex: 1, title: 'Review' } };

function initialize() {
  const state = { role: 'user', contextId: 'role-2', orgId: 'org', token: 'mock', version: 47,
    authState: { context: { role: 'user' }, profile: { name: 'A' } } };
  app.globalData = { __authSessionSnapshot: state };
  const calls = [], reads = [], responses = [];
  wx.request = async request => {
    const name = request.url.split('/').pop();
    calls.push(name);
    const data = name === 'getSubmissionDetail' ? await responses.shift() : { status: 'success' };
    request.success({ statusCode: 200, data });
  };
  const eventChannel = new EventEmitter();
  const rendered = [];
  const page = { ...definition, data: JSON.parse(JSON.stringify(definition.data)), _pageActive: true,
    getOpenerEventChannel() { return eventChannel; },
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) rendered.push(callback); } };
  page.data.submissionId = detail.submission.id;
  receipt.whenOpened(item, { eventChannel }, row => reads.push(row.id));
  return { page, calls, reads, responses, state, render() { rendered.splice(0).forEach(callback => callback()); } };
}

test('切换工作角色后校验实际返回的身份，旧登录的待跳转通知不得跨会话使用', () => {
  const { state } = initialize();
  const mismatch = { ...state, contextId: 'role-1' };
  assert.throws(() => receipt.activatedSession(item, mismatch), { status: 'context_forbidden' });
  assert.equal(receipt.stage(item, mismatch), false);
  assert.equal(receipt.stage(item, state), true);
  assert.equal(receipt.take(item.targetUrl, { ...state, version: state.version + 1 }), null);
});

test('驳回通知只在同一申请详情读取成功并完成渲染后确认一次，失败可在原页面重试', async () => {
  const { page, reads, calls, responses, render } = initialize();
  responses.push({ status: 'forbidden' }, { ...detail, submission: { ...detail.submission, id: 'other' } }, detail, detail);
  for (let i = 0; i < 2; i += 1) {
    await page.loadDetail();
    render();
    assert.deepEqual(reads, []);
    assert.ok(page.data.detailReadError);
    assert.ok(!calls.includes('markSubmissionRead'));
  }
  await page.loadDetail();
  assert.equal(page.data.detailReadError, '');
  assert.deepEqual(reads, []);
  render();
  assert.deepEqual(reads, ['n']);
  await page.loadDetail();
  render();
  assert.deepEqual(reads, ['n']);
});

test('详情渲染前离页或切换工作角色，不能把原消息标成已读', async () => {
  for (const action of ['hide', 'switch', 'dispose']) {
    const { page, reads, state, responses, render } = initialize();
    responses.push(detail);
    await page.loadDetail();
    if (action === 'switch') state.contextId = 'role-1';
    if (action === 'hide') page._pageActive = false;
    if (action === 'dispose') session.invalidateRequests(page);
    render();
    assert.deepEqual(reads, []);
  }
});

test('写入已读超时只提示一次，返回后仅原会话短时重试，撤销或失去权限则停止', async () => {
  for (const action of ['retry', 'switch', 'login', 'expired', 'not_found', 'forbidden']) {
    const { state } = initialize();
    const calls = [], failures = [];
    const write = async ({ name, data }) => {
      calls.push({ name, data });
      if (calls.length === 1) throw new Error('timeout');
      return { status: ['not_found', 'forbidden'].includes(action) ? action : 'success' };
    };
    const first = await receipt.confirmRead(item, session, write, () => failures.push(item.id));
    assert.equal(first, false);
    assert.deepEqual(calls, [{ name: 'markNotificationRead', data: { id: 'n', organizationId: 'org' } }]);
    if (action === 'switch') state.contextId = 'role-1';
    if (action === 'login') state.version += 1;
    if (action === 'expired') app.globalData.__pendingNotificationReadRetry.entries[0].expires = Date.now() - 1;
    assert.equal(await receipt.retryPendingReads(session, write), action === 'retry');
    assert.equal(await receipt.retryPendingReads(session, write), false);
    assert.deepEqual(failures, ['n']);
    assert.equal(calls.length, ['switch', 'login', 'expired'].includes(action) ? 1 : 2);
  }
});
