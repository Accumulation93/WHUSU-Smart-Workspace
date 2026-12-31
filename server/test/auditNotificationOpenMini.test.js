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
  const calls = [], reads = [], responses = [], marks = [], markReplies = [];
  wx.request = async request => {
    const name = request.url.split('/').pop();
    calls.push(name);
    if (name === 'markSubmissionRead') marks.push(structuredClone(request.data));
    const data = name === 'getSubmissionDetail' ? await responses.shift()
      : name === 'markSubmissionRead' && markReplies.length ? await markReplies.shift() : { status: 'success' };
    if (data instanceof Error) return request.fail({ errMsg: data.message });
    request.success({ statusCode: 200, data });
  };
  const eventChannel = new EventEmitter();
  const rendered = [];
  const page = { ...definition, data: JSON.parse(JSON.stringify(definition.data)), _pageActive: true,
    bindDialogKeyboard() {}, unbindDialogKeyboard() {}, refreshActiveWorkContext() {},
    getOpenerEventChannel() { return eventChannel; },
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) rendered.push(callback); } };
  page.data.submissionId = detail.submission.id;
  receipt.whenOpened(item, { eventChannel }, row => reads.push(row.id));
  return { page, calls, reads, responses, state, marks, markReplies, render() { rendered.splice(0).forEach(callback => callback()); } };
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
    const { page, reads, state, responses, render, marks } = initialize();
    responses.push(detail);
    await page.loadDetail();
    if (action === 'switch') state.contextId = 'role-1';
    if (action === 'hide') page._pageActive = false;
    if (action === 'dispose') session.invalidateRequests(page);
    render();
    assert.deepEqual(reads, []);
    assert.deepEqual(marks, []);
    if (action === 'hide') {
      page.onShow();
      page.onShow();
      assert.deepEqual(reads, ['n']);
      assert.equal(marks.length, 1);
    }
  }
});

test('申请人已读慢不阻塞详情和通知，连续刷新只确认已渲染的状态与步骤', async () => {
  const { page, responses, reads, marks, markReplies, render } = initialize();
  let finish;
  markReplies.push(new Promise(resolve => { finish = resolve; }));
  responses.push(detail, ...[2, 3].map(currentStepIndex => ({ ...detail,
    submission: { ...detail.submission, status: 'in_progress', currentStepIndex } })));
  const opening = page.loadDetail();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.loading, false);
  assert.equal(page.data.submission.status, 'rejected');
  assert.deepEqual(marks, []);
  render();
  await opening;
  assert.deepEqual(reads, ['n']);
  assert.deepEqual(marks, [{ submissionId: 'submission-2', readState: { status: 'rejected', currentStepIndex: 1 } }]);
  await page.loadDetail();
  await page.loadDetail();
  render();
  assert.deepEqual(reads, ['n']);
  assert.equal(marks.length, 2);
  assert.deepEqual(marks[1], { submissionId: 'submission-2', readState: { status: 'in_progress', currentStepIndex: 3 } });
  finish({ status: 'state_changed' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.submission.currentStepIndex, 3);
  assert.equal(page.data.detailReadError, '');
  assert.equal(marks.length, 2);
});

test('已读超时不重发、不影响已展示详情，只使同一工作角色的消息缓存失效', async () => {
  const queries = require('../../miniprogram/utils/messageQueries');
  for (const switched of [false, true]) {
    const { page, calls, reads, marks, markReplies, responses, state, render } = initialize();
    queries.invalidate();
    let finish;
    markReplies.push(new Promise(resolve => { finish = resolve; }));
    responses.push(detail);
    await page.loadDetail();
    render();
    if (switched) state.contextId = 'role-1';
    await queries.load('listNotifications');
    finish(new Error('request:fail timeout'));
    await new Promise(resolve => setImmediate(resolve));
    await queries.load('listNotifications');
    assert.equal(calls.filter(name => name === 'listNotifications').length, switched ? 1 : 2);
    assert.equal(marks.length, 1);
    assert.deepEqual(reads, ['n']);
    assert.equal(page.data.loading, false);
    assert.equal(page.data.submission.status, 'rejected');
    assert.equal(page.data.detailReadError, '');
  }
});

test('审批人和缺少原始步骤的详情不写申请已读，消息回执仍只确认一次', async () => {
  const { page, responses, reads, marks, render } = initialize();
  responses.push({ ...detail, userIsSubmitter: false, userIsApprover: true },
    { ...detail, submission: { ...detail.submission, currentStepIndex: undefined } },
    { ...detail, submission: { ...detail.submission, status: 'draft', currentStepIndex: 0 } });
  for (let index = 0; index < 3; index++) {
    await page.loadDetail();
    render();
    assert.deepEqual(reads, ['n']);
    assert.equal(marks.length, index === 2 ? 1 : 0);
  }
  assert.deepEqual(marks[0], { submissionId: 'submission-2', readState: { status: 'draft', currentStepIndex: 0 } });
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
