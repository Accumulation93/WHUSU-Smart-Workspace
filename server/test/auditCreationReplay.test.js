'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// 使用实际路由、请求去重和操作记录逻辑。数据库、上传目录与身份服务不依赖外部环境。
const pool = {};
const writes = [];
const receipts = new Map();
const actor = { type: 'user', id: 'member', hr_id: 'member', assignment_id: 'job', person_id: 'person' };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {
  async attachUploadedFiles({ submissionId }) { writes.push(['attach', submissionId]); }
} };
const { orgStorage } = require('../src/utils/orgContext');
const { runAudit, currentAudit } = require('../src/utils/operationContext');
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor });
Object.assign(require('../src/modules/audit/services/auditAssignmentContext'), {
  resolveActorAssignment: async () => actor, resolveActorAssignmentForUpdate: async () => actor
});
require('../src/core/models/unifiedIdentity').lockActiveBusinessSubjects = async () => {};
const authorization = require('../src/modules/audit/models/auditManagementAuthorization');
authorization.requireSubmissionAction = async () => {};
const template = async id => ({ id, starter_type: 'self', is_active: 1 });
Object.assign(require('../src/modules/audit/models/auditFlowTemplate'), { getById: template, getByIdForUpdate: template });
require('../src/modules/audit/models/auditFlowTemplateStep').getRowsByTemplateId =
  async () => [{ id: 'step', action_type: 'pass', allow_approver_designation: 1 }];
require('../src/modules/audit/models/auditFlowTemplateStepCondition').getByTemplateId =
  async () => [{ template_step_id: 'step', condition_type: 'submitter' }];
Object.assign(require('../src/modules/audit/models/auditSubmission'), {
  generateSubmissionNumber: async () => 'S' + (writes.length + 1),
  create: async id => writes.push(['create', id])
});
require('../src/modules/audit/models/auditSubmissionStep').create = async (id, data) => writes.push(['step', data.submissionId]);
require('../src/modules/audit/models/auditEvent').create = async (id, data) => writes.push([data.eventType, data.submissionId]);
const router = require('../src/modules/audit/routes/auditUser');

pool.getConnection = async () => ({
  async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
  async query(sql, params) {
    if (sql.includes('INSERT IGNORE INTO request_deduplication')) {
      const key = JSON.stringify(params.slice(0, 4));
      if (receipts.has(key)) return [{ affectedRows: 0 }];
      receipts.set(key, { resource_id: params[4], response_json: null });
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('SELECT resource_id, response_json')) {
      assert.match(sql, /FOR UPDATE/);
      return [[receipts.get(JSON.stringify(params))]];
    }
    if (sql.includes('UPDATE request_deduplication')) {
      const receipt = receipts.get(JSON.stringify(params.slice(1, 5)));
      assert.equal(receipt.resource_id, params[5]);
      receipt.response_json = params[0];
      return [{ affectedRows: 1 }];
    }
    assert.fail(sql);
  }
});

function send(path, body, { account = 'account', org = 'org' } = {}) {
  const handler = router.stack.find(item => item.route?.path === '/' + path).route.stack[0].handle;
  const req = { body, authAccount: { id: account, personId: actor.person_id } };
  return orgStorage.run(org, () => runAudit('/api/' + path, () => true, async () => {
    let response, statusCode = 200;
    await handler(req, {
      status(code) { statusCode = code; return this; },
      json(value) { response = value; }
    });
    return { statusCode, response, receipt: currentAudit().receipt };
  }));
}

for (const path of ['startAuditSubmission', 'startAdHocAudit']) {
  const isTemplate = path === 'startAuditSubmission';
  const input = { clientRequestId: 'request-1', title: 'Request', description: 'Details',
    files: [{ fileId: 'file', fileToken: 'upload' }],
    ...(isTemplate ? { templateId: 'flow', stepOverrides: [] } :
      { steps: [{ actionType: 'both', name: 'Confirm', conditions: [{ conditionType: 'submitter' }] }] }) };

  test(path + ' 同号同内容返回原回执，仅一次写入、绑定附件、创建步骤和记录提交事件', async t => {
    writes.length = 0;
    receipts.clear();
    const first = await send(path, input);
    assert.equal(first.response.status, 'success', first.response.message);
    assert.match(first.response.id, /^[a-f0-9]{64}$/);
    assert.equal(first.receipt, 'new');
    const again = await send(path, { ...input, files: [{ fileToken: 'upload', fileId: 'file' }] });
    assert.deepEqual(again.response, first.response);
    assert.equal(again.receipt, 'existing');
    for (const change of [{ title: 'Other' }, { files: [{ fileId: 'file', fileToken: 'another' }] },
      isTemplate ? { templateId: 'another' } : { steps: [{ ...input.steps[0], actionType: 'pass' }] }]) {
      const conflict = await send(path, { ...input, ...change });
      assert.equal(conflict.receipt, 'conflict');
      assert.equal(conflict.statusCode, 409);
      assert.deepEqual(conflict.response, { status: 'conflict' });
    }
    const differentAccount = await send(path, input, { account: 'another-account' });
    assert.equal(differentAccount.receipt, 'conflict');
    assert.equal(differentAccount.response.id, undefined);
    const assignment = actor.assignment_id;
    try {
      actor.assignment_id = 'another-job';
      assert.equal((await send(path, input)).statusCode, 409);
    } finally {
      actor.assignment_id = assignment;
    }
    const denied = t.mock.method(authorization, 'requireSubmissionAction', async () => {
      throw Object.assign(new Error('denied'), { code: 'authorization_forbidden' });
    });
    assert.equal((await send(path, input)).response.status, 'forbidden');
    denied.mock.restore();
    assert.deepEqual(writes, ['create', 'attach', 'step', 'submit'].map(action => [action, first.response.id]));
    const anotherOrg = await send(path, input, { org: 'another-org' });
    assert.equal(anotherOrg.receipt, 'new');
    assert.notEqual(anotherOrg.response.id, first.response.id);
  });

  test(path + ' 去重行缺少回执或返回其他申请时，不交出申请编号也不重新提交', async () => {
    writes.length = 0;
    receipts.clear();
    const first = await send(path, input);
    const receipt = receipts.values().next().value;
    for (const stored of [null, '{', JSON.stringify({ ...first.response, id: 'other' })]) {
      receipt.response_json = stored;
      const retry = await send(path, input);
      assert.deepEqual(retry.response, { status: 'request_in_progress' });
    }
    assert.equal(writes.length, 4);
  });

  test(path + ' 不带请求号沿用旧端行为，非法请求号拒绝写入', async () => {
    writes.length = 0;
    const legacy = { ...input, clientRequestId: undefined };
    const first = await send(path, legacy);
    const second = await send(path, legacy);
    assert.equal(first.receipt, 'absent');
    assert.equal(second.receipt, 'absent');
    assert.notEqual(first.response.id, second.response.id);
    assert.equal((await send(path, { ...input, clientRequestId: 'invalid id' })).response.status, 'invalid_params');
    assert.equal(writes.length, 8);
  });
}
