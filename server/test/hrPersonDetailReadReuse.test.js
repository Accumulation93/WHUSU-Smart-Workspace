'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// 实际详情路由和两个查询模型。只模拟已授权目录、模板和数据库返回行。
process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const { orgStorage } = require('../src/utils/orgContext');
const router = require('../src/core/routes/hrProfile');
const handler = router.stack.find(layer => layer.route?.path === '/getHrPersonDetail').route.stack[0].handle;
const org = 'detail-org';
const recordId = 'record-1';
const field = (field_id, is_pending, field_value) => ({ record_id: recordId, field_id, is_pending, field_value });
const sameTime = '2026-11-03 15:30:00';
const event = (id, action, reviewer_name) => ({
  id, action, reviewer_name, reviewer_person_id: 'person-' + id, reviewer_context_id: 'context-' + id, created_at: sameTime
});

function fixture(t, { showReview = true } = {}) {
  const row = { id: 'hr-1', name: '成员' };
  const fields = new Set(['name', 'reviewStatus', 'profile:a', 'profile:b']);
  if (!showReview) fields.delete('reviewStatus');
  const member = { row, fields, admin: showReview, writableFields: new Set(), reviewGrants: showReview ? [fields] : [] };
  let record;
  t.mock.method(require('../src/core/models/hrAuthorization'), 'readDirectory', async (_, options, build) => {
    assert.deepEqual(options, { hrId: row.id });
    return build({ members: new Map([[row.id, member]]) });
  });
  t.mock.method(require('../src/core/models/hrProfileTemplate'), 'getByTemplateKey', async () => ({ id: 'template' }));
  t.mock.method(require('../src/core/models/hrProfileField'), 'getByTemplateId', async () =>
    ['b', 'a', 'hidden'].map(id => ({ id, label: id, type: 'text', required: id === 'a' })));
  t.mock.method(require('../src/core/models/hrProfileRecord'), 'getByHrId', async () => record);

  return async ({ history = [], values = [], missing = false } = {}) => {
    record = missing ? null : { id: recordId, audit_status: 'pending', updated_at: sameTime };
    const calls = [];
    pool.query = async (query, params) => {
      const sql = query.replace(/\s+/g, ' ');
      if (sql.includes('FROM hr_profile_review_events')) {
        calls.push('history');
        assert.match(sql, /WHERE event_row.record_id = \? AND event_row.org_id = \? ORDER BY event_row.created_at DESC, event_row.id DESC/);
        assert.match(sql, /event_row.action IN \(\?, \?\) AS is_submission/);
        assert.doesNotMatch(sql, /values_snapshot|SELECT \*/);
        assert.deepEqual(params, ['submitted', 'maintained', recordId, org]);
        return [history.map(item => ({ ...item, is_submission: Number(params.slice(0, 2).includes(item.action)) }))];
      }
      calls.push('values');
      assert.match(sql, /SELECT record_id, field_id, field_value, is_pending FROM hr_profile_record_values/);
      assert.match(sql, /record_id IN \(\?\) AND is_pending IN \(0, 1\) AND org_id = \? ORDER BY record_id, field_id, is_pending/);
      assert.deepEqual(params, [recordId, org]);
      return [values];
    };
    const req = { body: { hrId: row.id }, unifiedAuthorization: { reference: { organizationId: org } },
      logger: { error: (_, info) => assert.fail(info.error) } };
    const result = await orgStorage.run(org, () => handler(req, { json: value => value }));
    assert.equal(result.status, 'success');
    assert.deepEqual(calls.sort(), missing ? [] : showReview ? ['history', 'values'] : ['values']);
    return result;
  };
}

test('成员详情只读一次审核历史，保留同秒倒序并分开选择最近一次本人提交和管理员维护', async t => {
  const read = fixture(t);
  const history = [
    event('6', 'approve', '审核人'), event('5', 'maintained', '最近维护人'), event('4', 'maintained', '之前维护人'),
    event('3', 'reject', '审核人'), event('2', 'submitted', '最近提交人'), event('1', 'submitted', '之前提交人')
  ];
  const result = await read({ history });
  assert.deepEqual(result.reviewHistory, history.map(item => ({
    id: item.id, action: item.action, reason: '', reviewerName: item.reviewer_name,
    reviewerPersonId: item.reviewer_person_id, reviewerContextId: item.reviewer_context_id, createdAt: sameTime
  })));
  assert.equal(result.maintainedByName, '最近维护人');
  assert.equal(result.maintainedByPersonId, 'person-5');
  assert.equal(result.selfSubmittedByName, '最近提交人');
  const partial = await read({ history: history.slice(0, 4) });
  assert.equal(partial.selfSubmittedAt, null);
  assert.equal(partial.maintainedByName, '最近维护人');
});

test('成员详情合并读取两类资料，同字段互不覆盖，空值和原顺序不变，审核仍核对全部待审字段', async t => {
  const read = fixture(t);
  const values = [field('a', 0, '原文'), field('a', 1, null), field('b', 0, null), field('b', 1, '')];
  const result = await read({ values });
  assert.deepEqual(Object.keys(result.values), ['a', 'b']);
  assert.deepEqual(Object.keys(result.pendingValues), ['a', 'b']);
  assert.deepEqual(result.values, { a: '原文', b: null });
  assert.deepEqual(result.pendingValues, { a: null, b: '' });
  assert.equal(result.canReviewProfiles, true);
  assert.deepEqual(result.missingRequiredFieldIds, ['a']);
  for (const id of ['hidden', 'retired']) {
    const mixed = await read({ values: [...values, field(id, 0, '旧值'), field(id, 1, '待审')] });
    assert.deepEqual(mixed.values, result.values);
    assert.deepEqual(mixed.pendingValues, result.pendingValues);
    assert.equal(mixed.canReviewProfiles, false);
  }
});

test('成员无资料记录时不查询值或审核历史，保留空集合和空提交人', async t => {
  const result = await fixture(t)({ missing: true });
  assert.deepEqual(result.values, {});
  assert.deepEqual(result.pendingValues, {});
  assert.deepEqual(result.reviewHistory, []);
  assert.equal(result.selfSubmittedAt, null);
  assert.equal(result.maintainedByName, '');
  assert.equal(result.canReviewProfiles, false);
});

test('仅可查看资料时仍读取生效及待审值，不取审核历史或提交人', async t => {
  const read = fixture(t, { showReview: false });
  const result = await read({
    history: [event('2', 'maintained', '维护人'), event('1', 'submitted', '提交人')],
    values: [field('a', 0, '原文'), field('a', 1, null), field('b', 1, '新值')]
  });
  assert.deepEqual(result.values, { a: '原文' });
  assert.deepEqual(result.pendingValues, { a: null, b: '新值' });
  assert.deepEqual(result.missingRequiredFieldIds, ['a']);
  assert.equal(result.isComplete, false);
  assert.equal(result.hasPending, false);
  assert.equal(result.canReviewProfiles, false);
  assert.deepEqual(result.reviewHistory, []);
  for (const key of ['auditStatus', 'reviewStatus', 'auditStatusText', 'rejectionReason', 'selfSubmittedAt',
    'selfSubmittedByName', 'maintainedAt', 'maintainedByName', 'maintainedByPersonId', 'lastChangedAt']) {
    assert.equal(result[key], undefined, key);
  }
});

test('批量目录按成员分别保留最近一次本人提交与管理员维护', async () => {
  const history = [
    { record_id: 'one', ...event('4', 'submitted', '甲') },
    { record_id: 'two', ...event('3', 'submitted', '乙') },
    { record_id: 'one', ...event('2', 'maintained', '管理员') },
    { record_id: 'one', ...event('1', 'submitted', '之前提交人') }
  ];
  pool.query = async (sql, params) => {
    assert.match(sql, /ORDER BY event_row.created_at DESC, event_row.id DESC/);
    assert.deepEqual(params, [org, ['one', 'two'], 'submitted', 'maintained']);
    return [history];
  };
  const model = require('../src/core/models/hrProfileReviewEvent');
  const latest = await model.listLatestSubmissionsByRecordIds(['one', 'two', 'one'], org);
  assert.deepEqual(latest.get('one'), { self: history[0], admin: history[2] });
  assert.deepEqual(latest.get('two'), { self: history[1], admin: null });
});
