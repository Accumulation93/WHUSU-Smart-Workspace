'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const org = 'org-one';
const job = { assignment_id: 'job', person_id: 'person', hr_id: 'member', assignment_kind: 'staff' };
const pool = { query() { assert.fail('详情事务内不应再次申请连接'); } };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const assignment = require('../src/modules/audit/services/auditAssignmentContext');
assignment.resolveActorAssignment = async (actor, orgId, connection) => connection.job;
assignment.getSubmissionSubmitterAssignments = async () => [job];
const management = require('../src/modules/audit/models/auditManagementAuthorization');
const sessions = require('../src/core/services/authorizationSession');
const router = require('../src/modules/audit/routes/auditUser');
const handler = router.stack.find(item => item.route?.path === '/getSubmissionDetail').route.stack[0].handle;

// 运行真实读取模型、岗位条件、旧模式检查与详情路由。两次事务之间模拟审批、转交、撤权等。
async function inspect(t, options = {}) {
  const reads = [], locks = [], checks = [], legacy = [];
  const facts = {
    submission: { id: 'case', org_id: org, submitted_by: 'member', submitted_assignment_id: 'job',
      status: 'in_progress', title: 'Private', current_step_index: 1, updated_at: '2026-12-31 08:00:00' },
    step: { id: 'step', round: 1, sort_order: 1, status: 'pending', action_type: 'pass',
      step_conditions_json: JSON.stringify([{ conditionType: 'submitter' }]) },
    event: { id: 'submit', event_type: 'submit', operator_hr_id: 'member' },
    file: { id: 'file', file_hash: 'original', revision_round: 1, sort_order: 1 },
    signature: { id: 'mark', step_id: 'step', file_id: 'file', signer_hr_id: 'member', signature_type: 'stamp' }
  };
  options.before?.(facts);
  const reference = { organizationId: org, accountId: 'account', personId: 'person', sessionId: 'session', contextId: 'role' };
  if (options.foreign) reference.organizationId = 'org-other';
  pool.withTransaction = async run => {
    const phase = reads.length + 1;
    if (phase === 2) options.between?.(facts);
    const current = structuredClone(facts);
    reads.push([]);
    return run({ phase, job: phase === 2 && options.jobEnded ? null : job, async query(sql, args) {
      assert.ok(args.includes(org));
      const table = sql.match(/FROM (\w+)/)?.[1];
      reads[phase - 1].push(table);
      if (table === 'hr_info') return [[{ id: job.hr_id, name: 'Member' }]];
      if (table === 'audit_submissions') return [current.submission ? [current.submission] : []];
      if (table === 'audit_submission_steps') return [[current.step]];
      if (table === 'audit_events') return [[current.event]];
      if (table === 'audit_submission_files') return [[current.file]];
      if (table === 'audit_submission_signatures') {
        assert.doesNotMatch(sql, /image_data|SELECT \*/);
        return [[current.signature]];
      }
      if (options.legacy && table === 'organizations') {
        assert.match(sql, /FOR UPDATE/);
        legacy.push(phase);
        return [[{ id: org }]];
      }
      if (options.legacy && sql.includes('INSERT IGNORE INTO authorization_organizations')) return [{ affectedRows: 0 }];
      if (options.legacy && table === 'authorization_organizations') return [[{ mode: 'shadow' }]];
      assert.fail(sql);
    } });
  };
  const mock = t.mock.method(sessions, 'createAuthorizationSession', async (connection, ref, config) => {
    assert.equal(ref, reference);
    locks.push(config.lock);
    return { mode: connection.phase === 2 && options.modeChanged ? 'shadow' : 'enforced', check({ capability, resource, businessGranted }) {
      assert.deepEqual(resource, { id: 'case', type: 'audit.submissions', organizationId: org });
      const action = capability.slice('audit.submissions.'.length);
      checks.push([connection.phase, action]);
      return { allowed: businessGranted && !options.deny?.(connection.phase, action) };
    } };
  });
  const req = { body: { submissionId: 'case' },
    authAccount: { id: 'account', personId: job.person_id },
    authContext: { personId: job.person_id, legacyHrId: job.hr_id, role: 'user', contextId: 'role', organizationId: org },
    unifiedAuthorization: options.legacy ? null : { reference } };
  let result;
  try {
    await orgStorage.run(org, () => handler(req, { status() { return this; }, json(value) { result = value; } }));
  } finally {
    mock.mock.restore();
  }
  return { result, reads, checks, locks, legacy };
}

test('待办详情只在首次和返回前各查一次权限，审批、撤回各按返回前的权限决定', async t => {
  const { result, reads, checks, locks } = await inspect(t, { deny: (phase, action) => phase === 2 && action === 'cancel' });
  assert.equal(result.status, 'success', result.message);
  assert.equal(result.canApproveCurrentStep, true);
  assert.equal(result.canWithdrawSubmission, false);
  assert.equal(result.signatures[0].id, 'mark');
  assert.deepEqual(locks, [false, false]);
  assert.deepEqual(checks, [[1, 'read'], [2, 'read'], [2, 'approve'], [2, 'cancel']]);
  assert.equal(reads.length, 2);
  assert.equal(reads.flat().filter(table => table === 'hr_info').length, 3);
  const denied = await inspect(t, { deny: (phase, action) => phase === 2 && action === 'approve' });
  assert.equal(denied.result.canApproveCurrentStep, false);
  assert.equal(denied.result.canWithdrawSubmission, true);
});

test('首次拒绝不读附件，读取期间撤权后不返回任何详情', async t => {
  for (const phase of [1, 2]) {
    const { result, reads } = await inspect(t, { deny: number => number === phase });
    assert.equal(result.status, 'forbidden', result.message);
    assert.equal(reads.length, phase);
    assert.equal(reads.at(-1).includes('audit_submission_files'), false);
    assert.equal(result.submission, undefined);
    assert.equal(result.signatures, undefined);
  }
});

test('岗位失效、跨组织授权引用及授权模式变化均不能借用首次许可', async t => {
  for (const options of [{ jobEnded: true }, { modeChanged: true }, { foreign: true }]) {
    const { result, reads } = await inspect(t, options);
    assert.equal(result.status, 'forbidden', result.message);
    assert.equal(result.submission, undefined);
    assert.equal(result.files, undefined);
    assert.equal(reads.at(-1).includes('audit_submission_files'), false);
  }
});

test('同一秒内转交、重提、改正文、换附件、换签章、删除均不返回旧详情', async t => {
  for (const between of [
    facts => { facts.step.step_conditions_json = '[]'; },
    facts => { facts.step.round++; },
    facts => { facts.submission.title = 'Updated'; },
    facts => { facts.file.file_hash = 'replaced'; },
    facts => { facts.signature.id = 'other'; },
    facts => { facts.event.id = 'edited'; },
    facts => { facts.submission = null; }
  ]) {
    const { result } = await inspect(t, { between });
    assert.ok(['conflict', 'not_found'].includes(result.status), result.message);
    assert.equal(result.submission, undefined);
    assert.equal(result.steps, undefined);
  }
});

test('可编辑申请按同一版本生成编辑标记，旧模式仍检查组织锁和权限模式', async t => {
  const before = facts => { facts.submission.status = 'rejected'; facts.step.status = 'rejected'; };
  const { result, checks } = await inspect(t, { before });
  assert.equal(result.canUpdateSubmission, true);
  assert.match(result.editVersion, /^[a-f0-9]{64}$/);
  assert.deepEqual(checks, [[1, 'read'], [2, 'read'], [2, 'update'], [2, 'cancel']]);
  const old = await inspect(t, { before, legacy: true });
  assert.deepEqual(old.legacy, [1, 2]);
  assert.deepEqual(old.result, result);
});

test('管理与审批写入仍在持锁会话中校验', async t => {
  const flags = [];
  t.mock.method(sessions, 'createAuthorizationSession', async (conn, ref, config) => {
    flags.push(config.lock);
    return { mode: 'enforced', check: () => ({ allowed: true }) };
  });
  const ref = { organizationId: org };
  await management.session({}, org, ref);
  await management.requireApproval({}, org, ref, 'case');
  assert.deepEqual(flags, [true, true]);
});
