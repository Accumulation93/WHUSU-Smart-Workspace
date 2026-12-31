'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const org = 'org-a';
const pool = {};
const upload = { fileId: 'tmp-1', fileName: 'form.pdf', fileHash: 'hash', mimeType: 'application/pdf', fileSize: 750 };
const actor = { type: 'user', id: 'member', hr_id: 'member', assignment_id: 'job', person_id: 'person', name: 'Member' };
const existing = { id: 'original', org_id: org, submitted_by: actor.id, submitted_assignment_id: 'job',
  type: 'template', status: 'withdrawn', template_id: 'flow' };
const currentFiles = [{ id: 'file-a', revision_round: 1, file_hash: 'hash', sort_order: 1 }];
const oldSteps = [{ id: 'step-a', round: 1, sort_order: 1, status: 'approved' }];
// 只把写入和事务落在内存，用真实模板读取模型、步骤保存模型和申请处理函数。
const trace = [];
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {
  async attachUploadedFiles({ uploadedFiles }) { assert.deepEqual(uploadedFiles, [upload]); trace.push('files'); }
} };
const { orgStorage } = require('../src/utils/orgContext');
const { submissionEditVersion } = require('../src/modules/audit/services/auditSubmissionVersion');
const stepModel = require('../src/modules/audit/models/auditFlowTemplateStep');
const { resolveCurrentActor } = require('../src/core/services/currentActor');
const auth = { authAccount: { id: 'account', personId: actor.person_id }, authContext: {
  role: 'user', contextId: 'context', organizationId: org, legacyHrId: actor.hr_id,
  assignmentId: actor.assignment_id, personId: actor.person_id
} };
Object.assign(require('../src/modules/audit/services/auditAssignmentContext'), {
  resolveActorAssignment: async () => actor, resolveActorAssignmentForUpdate: async () => actor
});
require('../src/modules/audit/models/auditManagementAuthorization').requireSubmissionAction =
  async (conn, id, ref, subject, action) => trace.push(action);
require('../src/core/models/unifiedIdentity').lockActiveBusinessSubjects = async () => trace.push('lock-actor');
Object.assign(require('../src/utils/requestDeduplication'), {
  claim: async () => ({ claimed: true }), complete: async () => trace.push('complete')
});
Object.assign(require('../src/modules/audit/models/auditSubmission'), {
  generateSubmissionNumber: async () => 'S1', create: async () => trace.push('new'), update: async () => trace.push('update-title')
});
const router = require('../src/modules/audit/routes/auditUser');

test('未取得连接的读取请求按原路径查当前组织在职成员', async () => {
  let queries = 0;
  pool.query = async (sql, args) => {
    assert.match(sql, /FROM hr_info h/);
    assert.match(sql, /om.status = 'active'/);
    assert.deepEqual(args, [actor.hr_id, org]);
    queries++;
    return [[actor]];
  };
  const result = await orgStorage.run(org, () => resolveCurrentActor(auth));
  assert.equal(result.actor.id, actor.hr_id);
  assert.equal(queries, 1);
});

async function run(edit, size) {
  trace.length = 0;
  const saved = [], reads = [];
  function query(locked, sql, [key, orgId, ...rest]) {
    const stage = locked ? 'tx' : 'pre';
    if (sql.includes('FROM hr_info h')) {
      assert.deepEqual([key, orgId], [actor.hr_id, org]);
      assert.equal(locked, false);
      trace.push('pre:actor');
      return [[actor]];
    }
    if (sql.includes('FROM audit_flow_templates ')) {
      assert.deepEqual([key, orgId], ['flow', org]);
      assert.equal(sql.includes('FOR UPDATE'), locked);
      trace.push(stage + ':template');
      return [[{ id: 'flow', starter_type: 'self', is_active: 1 }]];
    }
    if (sql.includes('FROM audit_flow_template_steps ')) {
      assert.deepEqual([key, orgId], ['flow', org]);
      assert.match(sql, /ORDER BY sort_order/);
      trace.push(stage + ':steps');
      return [Array.from({ length: size }, (_, index) => ({
        id: 's' + index, name: stage + index, sort_order: index + 1, action_type: 'pass', allow_approver_designation: 1
      }))];
    }
    if (sql.includes('FROM audit_flow_template_step_conditions ')) {
      const joined = sql.includes('JOIN audit_flow_template_steps');
      assert.equal(orgId, org);
      if (joined) {
        assert.equal(key, 'flow');
        assert.match(sql, /ORDER BY s.sort_order, c.sort_order/);
      } else assert.equal(key.length, size);
      const kind = joined ? 'joined' : 'attached';
      // 各次查询用不同的条件值，验证保存时确实取了锁后有序查询的结果。
      const rows = Array.from({ length: size }, (_, index) => [1, 2, 3].map(order => ({
        template_step_id: 's' + index, id: 'c' + index + order, sort_order: order, condition_type: 'identity_scope',
        identity_scope: 'specific', specific_identity_id: [stage, kind, index, order].join('-')
      }))).flat();
      trace.push(stage + ':' + kind);
      reads.push({ stage, kind, rows: rows.length });
      return [rows];
    }
    if (sql.includes('FROM audit_submissions ')) {
      assert.equal(sql.includes('FOR UPDATE'), locked);
      trace.push(stage + ':submission');
      return [[existing]];
    }
    assert.ok(locked);
    if (sql.includes('FROM audit_submission_files')) {
      assert.match(sql, /FOR UPDATE/);
      trace.push('lock-files');
      return [currentFiles];
    }
    if (sql.includes('DELETE FROM audit_submission_steps')) { trace.push('clear-draft'); return []; }
    if (sql.includes('FROM audit_submission_steps')) {
      assert.match(sql, /FOR UPDATE/);
      trace.push('lock-steps');
      return [oldSteps];
    }
    if (sql.includes('INSERT INTO audit_submission_steps')) { saved.push(rest); trace.push('step'); return []; }
    if (sql.includes('INSERT INTO audit_events')) { trace.push('event-' + rest[0]); return []; }
    assert.fail(sql);
  }
  let acquired = false;
  let inTransaction = false;
  pool.query = () => assert.fail('已持有连接的预查与写入不得再次向池申请连接');
  pool.getConnection = async () => {
    assert.equal(acquired, false);
    acquired = true;
    return {
      async beginTransaction() { inTransaction = true; trace.push('begin'); },
      commit: async () => trace.push('commit'), rollback: async () => trace.push('rollback'),
      release: () => trace.push('release'), query: (...args) => query(inTransaction, ...args)
    };
  };
  const route = edit ? '/updateAuditSubmission' : '/startAuditSubmission';
  const handler = router.stack.find(item => item.route?.path === route).route.stack[0].handle;
  const body = { templateId: 'flow', title: 'Request', description: 'Details', stepOverrides: [],
    ...(edit ? { submissionId: existing.id, type: 'template', retainedFileIds: ['file-a'], files: [],
      editVersion: submissionEditVersion(existing, oldSteps, currentFiles), editRequestId: 'audit-edit-local-001' }
      : { files: [upload], clientRequestId: 'request-local-001' }) };
  let response;
  const req = { body, ...auth };
  await orgStorage.run(org, () => handler(req, { json(value) { response = value; } }));
  assert.equal(response.status, 'success', response.message);
  assert.equal(trace[0], 'pre:actor');
  assert.equal(saved.length, size);
  assert.deepEqual(trace.slice(-2), ['commit', 'release']);
  return { saved, reads, order: trace.slice(), status: response.status, number: response.submissionNumber || '' };
}

for (const edit of [false, true]) {
  test((edit ? '编辑已撤回申请' : '新建申请') + '只去掉随模板步骤附带的条件，锁后步骤和条件逐条一致', async t => {
    const old = t.mock.method(stepModel, 'getRowsByTemplateId', stepModel.getByTemplateId);
    const before = await run(edit, 8);
    old.mock.restore();
    const after = await run(edit, 8);
    assert.deepEqual(before.reads.filter(row => row.kind === 'attached'), [
      { stage: 'pre', kind: 'attached', rows: 24 }, { stage: 'tx', kind: 'attached', rows: 24 }
    ]);
    const stages = edit ? ['pre', 'tx'] : ['tx'];
    assert.deepEqual(after.reads, stages.map(stage => ({ stage, kind: 'joined', rows: 24 })));
    assert.deepEqual(after, {
      ...before, reads: before.reads.filter(row => row.kind === 'joined'),
      order: before.order.filter(event => !event.endsWith(':attached'))
    });
    for (const [index, step] of after.saved.entries()) {
      const [id, order, , , , raw, , , name, status, round, organization] = step;
      assert.deepEqual([id, order, name, status, round, organization],
        ['s' + index, index + 1, 'tx' + index, edit ? 'draft' : 'pending', edit ? 0 : 1, org]);
      assert.deepEqual(JSON.parse(raw).map(row => row.specificIdentityId),
        [1, 2, 3].map(order => 'tx-joined-' + index + '-' + order));
    }
  });
}
