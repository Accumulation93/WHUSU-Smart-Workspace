'use strict';

const assert = require('node:assert/strict');
const { test, mock } = require('node:test');

const fixtures = new Map();
const pool = { async query(sql, params) {
  if (sql.includes('information_schema.COLUMNS')) {
    assert.deepEqual(params, ['audit_submission_steps']);
    return [[{ COLUMN_NAME: 'scope_type' }]];
  }
  const [org, ids] = params;
  const fixture = fixtures.get(org);
  if (sql.includes('FROM audit_submission_steps ass')) {
    fixture.reads++;
    fixture.columns = sql.split('FROM audit_submission_steps ass')[0].trim().slice('SELECT '.length).split(/,\s*/);
    return [fixture.rows];
  }
  assert.match(sql, /FROM membership_assignments ma/);
  assert.match(sql, /ma\.id IN \(\?\)/);
  fixture.batches.push(ids.length);
  if (fixture.failAt === fixture.batches.length) throw Error('read interrupted');
  return [ids.map(id => fixture.assignments.get(id)).filter(Boolean)];
} };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const work = require('../src/utils/requestWork');
const { orgStorage } = require('../src/utils/orgContext');
const assignments = require('../src/modules/audit/services/auditAssignmentContext');
const convert = mock.method(assignments, 'snapshotToAssignment');
const steps = require('../src/modules/audit/models/auditSubmissionStep');

const rule = JSON.stringify([{ conditionType: 'identity_scope', departmentScope: 'own',
  workGroupScope: 'all', identityScope: 'all' }]);
function prepare(org, count, historical = 0) {
  const fixture = { reads: 0, batches: [], rows: [], assignments: new Map() };
  fixtures.set(org, fixture);
  for (let i = 0; i < count; i++) {
    const job = { org_id: org, person_id: 'p' + i, hr_id: 'h' + i, assignment_id: 'a' + i,
      department_id: org + '-' + i % 2, identity_id: 'member', assignment_kind: 'staff' };
    const snapshot = assignments.assignmentSnapshot(job);
    fixture.assignments.set(job.assignment_id, job);
    fixture.rows.push({
      id: 'step-' + i, submission_id: 'sub-' + i, round: 1, step_conditions_json: rule,
      submitted_by: job.hr_id, submitted_assignment_id: job.assignment_id,
      submitted_context_snapshot: i < historical ? null : (i % 2 ? JSON.stringify(snapshot) : snapshot),
      created_at: new Date(Date.UTC(2026, 11, 14, 8, 0, i))
    });
  }
  return fixture;
}

function read(org, role, unsorted = true) {
  const reviewer = { assignment_id: 'reviewer-' + role, department_id: org + '-' + role, assignment_kind: 'staff' };
  return orgStorage.run(org, () => steps.getPendingByApprover({}, reviewer, { unsorted }));
}

function request(run) {
  return work.run(() => {
    work.getState().readOnly = true;
    return run();
  });
}

test('同一只读请求的两种排序共用一次待审查询，保留步骤时间和申请名称', async () => {
  const f = prepare('list', 4);
  const [sorted, original] = await request(() => Promise.all([read('list', 0, false), read('list', 0)]));
  assert.deepEqual(sorted, [f.rows[2], f.rows[0]]);
  assert.deepEqual(original, [f.rows[0], f.rows[2]]);
  assert.equal(f.reads, 1);
  assert.deepEqual(f.columns.sort(), [
    'ass.id', 'ass.submission_id', 'ass.sort_order', 'ass.round', 'ass.action_type', 'ass.created_at',
    'ass.step_conditions_json', 'ass.approver_type', 'ass.approver_identity_id', 'ass.scope_type', 'ass.step_name',
    'asub.submission_number', 'asub.title', 'asub.submitted_by', 'asub.submitted_assignment_id', 'asub.submitted_context_snapshot'
  ].sort());
});

test('轮询按申请转换一次资料，仍按创建时间倒序，下一次读取重新取值', async () => {
  const f = prepare('poll', 10, 1);
  convert.mock.resetCalls();
  await work.run(async () => {
    assert.deepEqual(await read('poll', 0, false), [8, 6, 4, 2, 0].map(i => f.rows[i]));
    assert.equal(convert.mock.callCount(), 10);
    f.rows = f.rows.slice(0, 8);
    assert.deepEqual(await read('poll', 0, false), [6, 4, 2, 0].map(i => f.rows[i]));
  });
  assert.equal(f.reads, 2);
  assert.deepEqual(f.batches, [1, 1]);
});

test('同次读取的两个任职共享 200 份申请资料，分别核对审批范围，其他组织和请求独立读取', async () => {
  const a = prepare('a', 200, 20);
  const b = prepare('b', 4);
  convert.mock.resetCalls();
  const [first, second, other] = await request(() => Promise.all([read('a', 0), read('a', 1), read('b', 0)]));
  assert.deepEqual(first, a.rows.filter((_, i) => i % 2 === 0));
  assert.deepEqual(second, a.rows.filter((_, i) => i % 2 === 1));
  assert.deepEqual(other, [b.rows[0], b.rows[2]]);
  assert.equal(convert.mock.callCount(), 204);
  assert.deepEqual([a.reads, b.reads], [1, 1]);
  assert.deepEqual(a.batches, [20]);
  assert.deepEqual(b.batches, []);
  a.rows = [a.rows[20]];
  assert.deepEqual(await request(() => read('a', 0)), a.rows);
  assert.equal(a.reads, 2);
});

test('历史任职每批最多 500 项，读到第二批失败后能重试，多份申请可共用同一任职', async () => {
  const f = prepare('old', 501, 501);
  f.rows.push({ ...f.rows[0], id: 'extra', submission_id: 'extra' });
  f.failAt = 2;
  await request(async () => {
    await assert.rejects(read('old', 0), /read interrupted/);
    assert.deepEqual(await read('old', 0), f.rows.filter((_, i) => i % 2 === 0 || i === 501));
  });
  assert.equal(f.reads, 1);
  assert.deepEqual(f.batches, [500, 1, 500, 1]);
});

test('保留提交时的部门和最后一轮，找不到历史任职的申请不参与计数', async () => {
  const f = prepare('prior', 3, 1);
  f.assignments.delete('a0');
  f.assignments.get('a2').department_id = 'prior-1';
  const later = { ...f.rows[2], id: 'resubmitted', round: 2 };
  f.rows.push(later);
  convert.mock.resetCalls();
  assert.deepEqual(await request(() => read('prior', 0)), [later]);
  assert.equal(convert.mock.callCount(), 3);
  assert.deepEqual(f.batches, [1]);
});
