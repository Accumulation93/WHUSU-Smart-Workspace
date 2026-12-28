'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async function auditResubmitMigrationCases({ post, admin, orgStorage, bytes, signature }) {
  const templateId = 'resubmit-template';
  await orgStorage.run('org-a', async () => {
    await require('../../src/modules/audit/models/auditFlowTemplate').create(templateId, { name: '签署后重提', starterType: 'self' });
    for (const [index, actionType] of ['sign', 'both'].entries()) {
      const templateStepId = 'resubmit-step-' + index;
      await require('../../src/modules/audit/models/auditFlowTemplateStep').create(templateStepId, {
        templateId, sortOrder: index + 1, actionType, allowApproverDesignation: index === 1
      });
      await require('../../src/modules/audit/models/auditFlowTemplateStepCondition').create('resubmit-cond-' + index, {
        templateStepId, conditionType: 'identity_scope', departmentScope: 'all', workGroupScope: 'all', identityScope: 'all'
      });
    }
  });
  const upload = () => orgStorage.run('org-a', () => require('../../src/modules/audit/utils/fileSecurity').createTempUpload({
    buffer: bytes, fileName: 'request.pdf', mimeType: 'application/pdf', accountId: 'account-a'
  }));
  async function ok(name, body) {
    const result = await post(name, body);
    assert.equal(result.status, 'success', name + ' ' + JSON.stringify({status: result.status, message: result.message}));
    return result;
  }
  const body = { templateId, title: '申请重提回归', description: '', stepOverrides: [] };
  const created = await ok('startAuditSubmission', { ...body, files: [await upload()] });
  const submissionId = created.id;
  const request = { submissionId, stepOverrides: [] };
  const current = async () => {
    const [files] = await admin.query('SELECT * FROM audit_submission_files WHERE org_id=? AND submission_id=? AND is_current=1', ['org-a', submissionId]);
    assert.equal(files.length, 1);
    return files[0];
  };
  const fresh = await current();
  const detail = await ok('getSubmissionDetail', { submissionId });
  assert.equal(detail.submission.title, body.title);
  assert.equal(detail.submission.status, 'in_progress');
  assert.deepEqual(fs.readFileSync(fresh.file_path), bytes);
  const [[first]] = await admin.query('SELECT id FROM audit_submission_steps WHERE org_id=? AND submission_id=? AND round=1 AND sort_order=1', ['org-a', submissionId]);
  await ok('approveStep', { submissionId, stepId: first.id, signatures: [{ ...signature, fileId: fresh.id }] });
  const signed = await current();
  const signedBytes = fs.readFileSync(signed.file_path);
  assert.notDeepEqual(signedBytes, bytes);
  await ok('withdrawSubmission', { submissionId });
  await ok('resubmitAudit', request);
  const second = await current();
  assert.equal(second.revision_round, 2);
  assert.deepEqual(fs.readFileSync(second.file_path), bytes);
  await ok('withdrawSubmission', { submissionId });

  // 复现旧部署将签署版复制到原件路径、再将签署记录指回该路径的行为。
  fs.copyFileSync(signed.file_path, fresh.file_path);
  await admin.query('UPDATE audit_submission_files SET file_path=? WHERE org_id=? AND submission_id=? AND id=?',
    [fresh.file_path, 'org-a', submissionId, signed.id]);
  await ok('updateAuditSubmission', { ...request, ...body, type: 'template', retainedFileIds: [second.id], files: [] });
  fs.writeFileSync(second.file_path, signedBytes);
  const missing = await post('resubmitAudit', request);
  assert.equal(missing.status, 'original_required', JSON.stringify(missing));
  assert.equal(missing.originalFileId, second.id);
  assert.equal((await current()).revision_round, 2);
  assert.equal((await ok('getSubmissionDetail', { submissionId })).submission.status, 'withdrawn');
  fs.writeFileSync(second.file_path, bytes);
  await ok('resubmitAudit', request);
  const third = await current();
  assert.equal(third.revision_round, 3);
  assert.deepEqual(fs.readFileSync(third.file_path), bytes);
  assert.deepEqual(fs.readFileSync(third.original_file_path), bytes);
  assert.deepEqual(fs.readFileSync(fresh.file_path), signedBytes);
  const after = await ok('getSubmissionDetail', { submissionId });
  assert.equal(after.submission.status, 'in_progress');
  const [steps] = await admin.query('SELECT round, status FROM audit_submission_steps WHERE org_id=? AND submission_id=? AND round IN (0,3)', ['org-a', submissionId]);
  assert.equal(steps.length, 2);
  assert(steps.every(step => step.round === 3 && step.status === 'pending'));
  await ok('withdrawSubmission', { submissionId });
  await ok('resubmitAudit', request);
  assert.equal((await current()).revision_round, 4);
  console.log('模板新建、签署、撤回、部署覆盖、修改、原件损坏回滚、重试和第四轮回读通过');
};
