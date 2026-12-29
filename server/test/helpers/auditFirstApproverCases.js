'use strict';

const assert = require('node:assert/strict');
const { protocolResponse } = require('../../src/utils/publicMessage');
const copy = require('../../src/locales/zh-CN/auditSigning');

module.exports = async function auditFirstApproverCases({ post, admin, orgStorage, bytes }) {
  const templateId = 'first-selection';
  const files = await orgStorage.run('org-a', async () => {
    await require('../../src/modules/audit/models/auditFlowTemplate').create(templateId, {
      name: '指定初审人', starterType: 'self'
    });
    await require('../../src/modules/audit/models/auditFlowTemplateStep').create('selection-step', {
      templateId, sortOrder: 1, actionType: 'pass', allowApproverDesignation: true
    });
    await require('../../src/modules/audit/models/auditFlowTemplateStepCondition').create('selection-condition', {
      templateStepId: 'selection-step', conditionType: 'identity_scope', departmentScope: 'all',
      workGroupScope: 'all', identityScope: 'specific', specificIdentityId: 'identity-a'
    });
    return [await require('../../src/modules/audit/utils/fileSecurity').createTempUpload({
      buffer: bytes, fileName: 'request.pdf', mimeType: 'application/pdf', accountId: 'account-a'
    })];
  });
  const ok = async (name, data) => {
    const result = await post(name, data);
    assert.equal(result.status, 'success', name + ' ' + result.status);
    return result;
  };
  const select = id => [{ stepIndex: 1, personHrIds: ['hr-a'], assignmentIds: [id] }];
  const stepOverrides = select('assignment-b');
  const { id: submissionId } = await ok('startAuditSubmission', {
    title: '原申请', templateId, files, stepOverrides
  });
  await ok('withdrawSubmission', { submissionId });
  const detail = () => ok('getSubmissionDetail', { submissionId });
  const initial = await detail();
  const save = {
    submissionId, title: '已保存的草稿', type: 'template', templateId, stepOverrides,
    retainedFileIds: [initial.files[0].id], files: []
  };
  await ok('updateAuditSubmission', save);
  const before = await detail();
  const { editVersion } = before;
  const edit = { ...save, editVersion, title: '修改申请' };
  const submit = { submissionId, editVersion, stepOverrides };
  const cases = [['updateAuditSubmission', edit, copy.saveApproverUnavailable],
    ['resubmitAudit', submit, copy.resubmitApproverUnavailable]];
  await admin.query("INSERT INTO identities (id,name,org_id) VALUES ('identity-other','其他身份','org-a')");
  for (const state of [['inactive', 'identity-a'], ['active', 'identity-other']]) {
    // 同一人仍有有效任职，不能将选中的失效任职放宽为该人的其他任职。
    await admin.query("UPDATE membership_assignments SET status=?,identity_id=? WHERE org_id='org-a' AND id='assignment-b'", state);
    for (const [name, body, message] of cases) {
      const result = await post(name, body);
      assert.equal(result.status, 'first_approver_unavailable');
      assert.ok(message);
      assert.equal(protocolResponse(result).message, message);
      assert.deepEqual(protocolResponse(result, 'codes-v1'), { status: result.status, feedbackVersion: 1 });
      const unchanged = await detail();
      assert.equal(unchanged.submission.status, 'withdrawn');
      assert.equal(unchanged.submission.title, save.title);
      assert.equal(unchanged.editVersion, editVersion);
      assert.equal(unchanged.files[0].id, initial.files[0].id);
    }
  }
  for (const [name, body] of cases) {
    const incomplete = { ...body, stepOverrides: [{ stepIndex: 1, personHrIds: ['hr-a'] }] };
    assert.equal((await post(name, incomplete)).status, 'invalid_params');
    assert.notEqual((await post(name, body, { 'X-Test-Org': 'org-b' })).status, 'first_approver_unavailable');
  }
  const replacement = select('assignment-a');
  await ok('updateAuditSubmission', { ...edit, stepOverrides: replacement });
  await ok('resubmitAudit', { submissionId, stepOverrides: replacement, editVersion: (await detail()).editVersion });
  const after = await detail();
  assert.equal(after.submission.status, 'in_progress');
  assert.equal(after.submission.title, edit.title);
  const first = after.steps.find(step => step.round === 2 && step.sortOrder === 1);
  assert.deepEqual(JSON.parse(first.stepConditionsJson).filter(row => row.designationOverride)
    .map(row => row.assignmentIds), ['assignment-a']);
  await admin.query("UPDATE membership_assignments SET identity_id='identity-a' WHERE org_id='org-a' AND id='assignment-b'");
};
