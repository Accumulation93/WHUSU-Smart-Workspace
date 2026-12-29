'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function auditResubmitMigrationCases({ post, admin, orgStorage, bytes, signature }) {
  const migration = fs.readFileSync(path.join(__dirname, '../../db/deploy/20260907120000_performance_cache_versions.sql'), 'utf8');
  const triggers = migration.split('$$').map(sql => sql.trim())
    .filter(sql => /^CREATE TRIGGER cv_audit_(submissions|submission_steps)_/.test(sql));
  assert.equal(triggers.length, 6);
  for (const sql of triggers) await admin.query(sql);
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

  // 模板修订为一步且指定首步审核人，后续不编辑直接重提仍应只有这一步。
  await ok('withdrawSubmission', { submissionId });
  const shorter = 'resubmit-short';
  await orgStorage.run('org-a', async () => {
    await require('../../src/modules/audit/models/auditFlowTemplate').create(shorter, { name: '初核', starterType: 'self' });
    await require('../../src/modules/audit/models/auditFlowTemplateStep').create('short-step', {
      templateId: shorter, name: '初核', sortOrder: 1, actionType: 'pass', allowApproverDesignation: true
    });
    await require('../../src/modules/audit/models/auditFlowTemplateStepCondition').create('short-cond', {
      templateStepId: 'short-step', conditionType: 'identity_scope', departmentScope: 'all', workGroupScope: 'all', identityScope: 'all'
    });
  });
  const designated = { submissionId, stepOverrides: [{ stepIndex: 1, personHrIds: ['hr-a'], assignmentIds: ['assignment-a'] }] };
  await ok('updateAuditSubmission', { ...body, ...designated, type: 'template', templateId: shorter,
    retainedFileIds: [(await current()).id], files: [] });
  await ok('resubmitAudit', designated);
  await ok('withdrawSubmission', { submissionId });
  await ok('resubmitAudit', designated);
  const history = (await ok('getSubmissionDetail', { submissionId })).steps;
  assert.equal(history.filter(step => step.round === 4).length, 2);
  for (const round of [5, 6]) {
    const rows = history.filter(step => step.round === round);
    assert.deepEqual(rows.map(step => step.stepName), ['初核']);
    const overrides = JSON.parse(rows[0].stepConditionsJson).filter(item => item.designationOverride);
    assert.deepEqual(overrides.map(item => item.assignmentIds), ['assignment-a']);
  }
  await verifyShortenedRounds({ post, admin, ok, upload });
};

async function verifyShortenedRounds({ post, admin, ok, upload }) {
  const steps = ['初核', '复核'].map(name => ({ name, actionType: 'pass', approverType: 'identity',
    approverIdentityId: 'identity-a', scopeType: 'all', conditions: [] }));
  const create = async () => (await ok('startAdHocAudit', {
    title: '自定义申请', description: '', steps, files: [await upload()]
  })).id;
  const submissionId = await create();
  const request = { submissionId, stepOverrides: [] };
  const detail = () => ok('getSubmissionDetail', { submissionId });
  const version = async () => Number((await admin.query('SELECT version FROM cache_domain_versions WHERE org_id=? AND domain=?',
    ['org-a', 'audit']))[0][0].version);
  await ok('withdrawSubmission', { submissionId });
  await ok('updateAuditSubmission', { ...request, title: '仅初核', type: 'ad_hoc',
    retainedFileIds: [(await detail()).files[0].id], files: [], steps: steps.slice(0, 1) });
  const draft = (await detail()).steps.filter(step => step.round === 0);
  assert.deepEqual(draft.map(step => step.stepName), ['初核']);
  await ok('resubmitAudit', request);
  await ok('withdrawSubmission', { submissionId });
  const before = await version();
  await ok('resubmitAudit', request);
  assert.ok(await version() > before);
  const rows = (await detail()).steps;
  assert.equal(rows.some(step => step.round === 0), false);
  assert.deepEqual(rows.filter(step => step.round === 1).sort((a,b) => a.sortOrder - b.sortOrder)
    .map(step => step.stepName), ['初核', '复核']);
  for (const round of [2, 3]) assert.deepEqual(rows.filter(step => step.round === round).map(step => step.stepName), ['初核']);
  await ok('rejectStep', { submissionId, stepId: rows.find(step => step.round === 3).id, rejectionReason: '请修改' });
  await ok('resubmitAudit', request);
  const final = (await detail()).steps.filter(step => step.round === 4);
  assert.deepEqual(final.map(step => step.stepName), ['初核']);
  await ok('approveStep', { submissionId, stepId: final[0].id, signatures: [] });
  assert.equal((await detail()).submission.status, 'approved');
  assert.equal((await post('resubmitAudit', request)).status, 'invalid_state');

  // 旧版从驳回步骤接续时只保存后缀，第一步的配置仍须恢复，但审批结论不能沿用。
  const legacy = { submissionId: await create() };
  const initial = (await ok('getSubmissionDetail', legacy)).steps;
  await ok('approveStep', { ...legacy, stepId: initial.find(step => step.sortOrder === 1).id, signatures: [] });
  await ok('rejectStep', { ...legacy, stepId: initial.find(step => step.sortOrder === 2).id, rejectionReason: '请修改' });
  await admin.query(`INSERT INTO audit_submission_steps
    (id, submission_id, round, sort_order, step_name, action_type, status, step_conditions_json, org_id)
    SELECT ?, submission_id, 2, sort_order, step_name, action_type, status, step_conditions_json, org_id
    FROM audit_submission_steps WHERE org_id=? AND submission_id=? AND round=1 AND sort_order=2`,
  ['legacy-reject-2', 'org-a', legacy.submissionId]);
  await ok('resubmitAudit', { ...legacy, resubmitMode: 'from_rejector' });
  const restored = (await ok('getSubmissionDetail', legacy)).steps.filter(step => step.round === 3);
  assert.deepEqual(restored.map(step => [step.stepName, step.status]), [['初核', 'pending'], ['复核', 'pending']]);
  console.log('审核模板与自定义申请缩短后撤回、驳回、再提交、首步指定、结案和旧版接续通过');
}
