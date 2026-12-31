'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const copy = require('../src/locales/zh-CN/generated/modules/audit/services/notificationOutboxService');

const org = 'org';
const activity = { id: 'activity', target_kind: 'person', is_paused: 0, end_date: '2099-12-31' };
const targets = ['a758', 'a759'];
const rule = { id: 'rule', is_active: 1, allow_self_assessment: 0, scorer_selection: 'criteria',
  scorer_criteria: { departmentIds: null, identityIds: null, workGroupIds: null, natureIds: null } };
// 前两条任职属于同一人。最后两人也是被评人，各自只需评另一人。
const members = Array.from({ length: 760 }, (_, i) => {
  const id = Math.max(1, i);
  return { id: 'a' + i, assignment_id: 'a' + i, legacy_hr_id: 'h' + id, person_id: 'p' + id,
    membership_id: 'm' + id, department_id: 'd' + (i % 20), assignment_kind: 'staff', identity_id: 'role' };
});
const users = members.map(row => ({ id: row.legacy_hr_id, person_id: row.person_id, assignment_id: row.id }));
const additional = new Set([0, 1, 3]);

function completions(deadline) {
  return members.flatMap(({ id }, i) => {
    const count = deadline && additional.has(i) ? 2 : [0, 1, 2, 0][i % 4];
    return targets.slice(0, count).filter(target => target !== id).map(target => ({
      scorer_assignment_id: i % 2 ? null : id, scorer_subject_key: 'assignment:' + id,
      target_assignment_id: target === 'a758' ? target : null, target_subject_key: 'assignment:' + target
    }));
  });
}

let reads, records, delivered, queried, scenario;
function job(type, options = {}) {
  scenario = options;
  records = completions(type === 'score_deadline_24h');
  delivered = [];
  queried = [];
  reads = { users: 0, directory: 0, completed: 0, checks: 0, deliveries: 0 };
  return { event_type: type, event_key: type, org_id: org, payload_json: { targetId: activity.id } };
}

const pool = { async query(sql, args) {
  if (sql.includes('FROM score_activities')) {
    assert.deepEqual(args, [activity.id, org]);
    return [[activity]];
  }
  if (sql.includes('FROM organization_memberships om')) {
    assert.deepEqual(args, [org]);
    reads.users++;
    return [users];
  }
  if (sql.includes('FROM rate_target_rules')) {
    assert.deepEqual(args, [activity.id, org]);
    return [[scenario.rule || rule]];
  }
  if (sql.includes('FROM rate_rule_clauses')) {
    assert.deepEqual(args, [rule.id, org]);
    return [[{ id: 'clause', scope_type: 'assignments', target_assignment_ids: targets }]];
  }
  if (sql.includes('FROM clause_template_configs')) {
    assert.deepEqual(args, ['clause', org]);
    return [[{ clause_id: 'clause' }]];
  }
  if (sql.includes('FROM score_records sr')) {
    const ids = args[2];
    assert.ok(Array.isArray(ids) && ids.length > 0 && ids.length <= 32);
    assert.deepEqual(args, [org, activity.id, ids, org, activity.id, ids.map(id => 'assignment:' + id), org]);
    assert.match(sql, /sr\.scorer_assignment_id IN \(\?\)/);
    assert.match(sql, /sr\.scorer_subject_key IN \(\?\)/);
    assert.match(sql, /ma\.id = matched\.assignment_id/);
    reads.completed++;
    if (reads.completed === scenario.failBatch) throw new Error('completion_read_failed');
    queried.push(...ids);
    return [ids.flatMap(id => records
      .filter(row => row.scorer_assignment_id === id || row.scorer_subject_key === 'assignment:' + id)
      .map(row => ({ recipient_assignment_id: id,
        target_assignment_id: row.target_assignment_id, target_subject_key: row.target_subject_key })))];
  }
  if (sql.includes('FROM membership_assignments ma')) {
    assert.doesNotMatch(sql, /p\.student_id|ma\.id\s*=\s*\?/);
    reads.directory++;
    assert.deepEqual(args, [org]);
    return [members];
  }
  assert.fail(sql);
} };

function mock(path, exports) {
  const id = require.resolve('../src/' + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
mock('config/db', pool);
mock('core/models/systemConfig', { get: async () => ({ timezone: 8 }) });
mock('utils/logger', { logger: {} });
mock('modules/audit/models/notificationOutbox', {});
mock('modules/audit/models/notification', { async batchCreate(items) {
  reads.deliveries++;
  delivered.push(...items);
} });
mock('modules/audit/models/todoAuthorization', {
  async prepareRelatedAssignments(orgId, ids) {
    assert.equal(orgId, org);
    assert.deepEqual(ids, members.map(row => row.id));
    return new Map(members.map(row => [row.id, { personId: row.person_id, allowed: target => {
      reads.checks++;
      assert.equal(target.organizationId, org);
      assert.ok(targets.includes(target.id));
      return true;
    } }]));
  }
});
const { processJob, forEachRecipientBatch } = require('../src/modules/audit/services/notificationOutboxService');

function checkDelivery(type) {
  const deadline = type === 'score_deadline_24h';
  const expected = new Map();
  for (let i = 1; i < members.length; i++) {
    if ((deadline && (i === 1 || i === 3)) || i % 4 === 2) continue;
    // h1 两个任职合计还有 3 项待评，末位成员只需评另一人。
    const pending = i === 1 ? 3 : (i % 4 === 1 || i === 759 ? 1 : 2);
    expected.set('h' + i, copy.copy_50fc130639 + pending + copy.copy_67a5467bc2);
  }
  assert.equal(delivered.length, deadline ? 567 : 569);
  assert.deepEqual(new Map(delivered.map(row => [row.recipientId, row.description])), expected);
  assert.equal(records.length, deadline ? 574 : 569);
  for (const item of delivered) {
    assert.equal(item.targetId, activity.id);
    assert.equal(item.type, type);
    assert.equal(item.eventKey, type + ':user:' + item.recipientId);
  }
  assert.deepEqual(reads, { users: 1, directory: 1, completed: 24, checks: 1518, deliveries: 1 });
  assert.deepEqual(queried.sort(), members.map(row => row.id).sort());
}

test('评分群发按任职扣除已评，兼任合并投递，截止提醒重读最新完成情况', async () => {
  for (const type of ['score_activity_started', 'score_deadline_24h']) {
    await processJob(job(type));
    checkDelivery(type);
  }
});

test('第二批完成情况读取失败不投递，同一事件重试完整投递一次', async () => {
  const type = 'score_activity_started';
  await assert.rejects(processJob(job(type, { failBatch: 2 })), /completion_read_failed/);
  assert.equal(reads.completed, 2);
  assert.equal(queried.length, 32);
  assert.equal(reads.deliveries, 0);
  assert.deepEqual(delivered, []);
  await processJob(job(type));
  checkDelivery(type);
});

test('当前规则不匹配任何任职时不查完成记录，不产生收件人', async () => {
  const other = { ...rule, scorer_criteria: { ...rule.scorer_criteria, identityIds: ['other'] } };
  await processJob(job('score_deadline_24h', { rule: other }));
  assert.equal(reads.directory, 1);
  assert.equal(reads.completed, 0);
  assert.equal(reads.checks, 0);
  assert.deepEqual(delivered, []);
});

test('两批并行时，一批失败会等另一批结束，不再启动第三批', async () => {
  const started = [];
  let settled = false;
  await assert.rejects(forEachRecipientBatch(users, async group => {
    started.push(group[0].assignment_id);
    if (started.length === 2) throw new Error('batch_read_failed');
    await new Promise(resolve => setImmediate(resolve));
    settled = true;
  }), /batch_read_failed/);
  assert.deepEqual(started, ['a0', 'a32']);
  assert.equal(settled, true);
});
