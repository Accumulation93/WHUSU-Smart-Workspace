'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const dbPath = require.resolve('../src/config/db');
require.cache[dbPath] = { loaded: true, exports: {} };
const { readDesignationAssignmentIds } = require('../src/modules/venue/utils/approvalFlowValidation');
const { fmtLocalDate, fmtLocalTime } = require('../src/modules/venue/services/venueActivitySchedule');
const { clearPendingAfterCommit } = require('../src/modules/venue/utils/venueNotificationHelper');
const notificationModel = require('../src/modules/audit/models/notification');

for (const prefix of ['firstApprover', 'nextApprover']) {
  test(prefix + ' 兼容旧版单选，显式多选优先，保留清空和错误的区别', () => {
    const single = prefix + 'AssignmentId';
    const list = single + 's';
    const read = body => readDesignationAssignmentIds(body, list, single);
    assert.deepEqual(read(null), { valid: true, hasList: false, ids: [] });
    assert.deepEqual(read({ [single]: ' a ' }), { valid: true, hasList: false, ids: ['a'] });
    assert.deepEqual(read({ [single]: 'a', [list]: [] }), { valid: true, hasList: true, ids: [] });
    assert.deepEqual(read({ [single]: 'a', [list]: [' b ', 'b', '', null, 'c'] }),
      { valid: true, hasList: true, ids: ['b', 'c'] });
    for (const value of [null, 'b', {}, false]) {
      assert.deepEqual(read({ [single]: 'a', [list]: value }), { valid: false, ids: [] });
    }
  });
}

test('本地借用日期和时间保留月日补零、闰日与跨年边界', () => {
  for (const [value, day, time] of [
    [new Date(2028, 1, 29, 0, 3), '2028-02-29', '00:03'],
    [new Date(2028, 11, 31, 23, 59), '2028-12-31', '23:59'],
    [new Date(2029, 0, 1, 0, 0), '2029-01-01', '00:00']
  ]) {
    assert.equal(fmtLocalDate(value), day);
    assert.equal(fmtLocalTime(value), time);
  }
});

test('已提交的审批只清理本条借用，清理失败按原来源记录且不向上抛错', async t => {
  const errors = [];
  t.mock.method(console, 'error', (...args) => errors.push(args));
  const cleanup = t.mock.method(notificationModel, 'deleteByTarget', async (_, id) => {
    if (id !== 'ok') throw new Error(id);
  });
  await clearPendingAfterCommit('ok', 'venueAdmin');
  for (const name of ['venueAdmin', 'venueApprovalAdmin']) await clearPendingAfterCommit(name, name);
  assert.deepEqual(cleanup.mock.calls.map(call => call.arguments),
    [['booking', 'ok'], ['booking', 'venueAdmin'], ['booking', 'venueApprovalAdmin']]);
  assert.deepEqual(errors, [
    ['[venueAdmin] pending notification cleanup failed:', 'venueAdmin'],
    ['[venueApprovalAdmin] pending notification cleanup failed:', 'venueApprovalAdmin']
  ]);
});

test('审批推进成功只清理一次旧待办，首次清理失败才补试一次', async t => {
  const errors = [];
  t.mock.method(console, 'error', (...args) => errors.push(args));
  let failed = false;
  const cleanup = t.mock.method(notificationModel, 'deleteByTarget', async (_, id) => {
    if (id === 'always' || (id === 'retry' && !failed)) {
      failed = true;
      throw new Error(id);
    }
    return 0;
  });
  for (const id of ['ok', 'retry', 'always']) {
    await clearPendingAfterCommit(id, 'venueApprovalAdmin', { retryOnce: true });
  }
  assert.deepEqual(cleanup.mock.calls.map(call => call.arguments[1]), ['ok', 'retry', 'retry', 'always', 'always']);
  assert.deepEqual(errors.map(args => args[1]), ['retry', 'always', 'always']);
});
