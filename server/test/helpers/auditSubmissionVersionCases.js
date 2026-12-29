'use strict';

const assert = require('node:assert/strict');

module.exports = async function auditSubmissionVersionCases(post, editBody) {
  const { submissionId } = editBody;
  const detail = async fields => {
    const result = await post('getSubmissionDetail', { submissionId, ...fields });
    assert.equal(result.status, 'success', JSON.stringify(result));
    assert.match(result.editVersion, /^[a-f0-9]{64}$/);
    return result;
  };
  const before = await detail();
  const editVersion = before.editVersion;
  const editRequestId = 'client-B-attachment-edit';
  const save = { ...editBody, editVersion, editRequestId };
  const stale = { ...editBody, title: '另一台设备的旧稿', files: [], editVersion };
  assert.equal((await detail()).editVersion, editVersion);
  assert.equal(before.editApplied, undefined);
  for (const invalid of [null, '', [], 'short']) {
    assert.equal((await post('updateAuditSubmission', { ...stale, editVersion: invalid })).status, 'invalid_params');
    assert.equal((await post('resubmitAudit', { submissionId, editVersion: invalid })).status, 'invalid_params');
  }
  assert.equal((await post('updateAuditSubmission', { ...save, editRequestId: '' })).status, 'invalid_params');
  assert.equal((await post('updateAuditSubmission', { ...save, editVersion: undefined })).status, 'invalid_params');
  assert.equal((await post('updateAuditSubmission', stale, { 'X-Test-Assignment': 'assignment-b' })).status, 'forbidden');
  assert.notEqual((await post('resubmitAudit', { submissionId, editVersion }, { 'X-Test-Org': 'org-b' })).status, 'success');
  assert.equal((await detail({ editVersion, editRequestId })).editApplied, false);

  const saved = await post('updateAuditSubmission', save);
  assert.equal(saved.status, 'success', JSON.stringify(saved));
  const after = await detail({ editVersion, editRequestId });
  assert.notEqual(after.editVersion, editVersion);
  assert.equal(after.editApplied, true);
  assert.equal(after.files.length, 2);
  assert.equal((await detail({ editVersion, editRequestId: 'client-A-title-edit' })).editApplied, false);
  assert.equal((await detail({ editVersion: after.editVersion, editRequestId })).editApplied, false);
  assert.equal((await post('updateAuditSubmission', stale)).status, 'state_changed');
  assert.equal((await post('resubmitAudit', { submissionId, editVersion, title: stale.title })).status, 'state_changed');
  const unchanged = await detail();
  assert.equal(unchanged.editVersion, after.editVersion);
  assert.deepEqual(unchanged.files, after.files);
  assert.deepEqual(unchanged.events, after.events);
  assert.equal(unchanged.submission.title, editBody.title);

  // 两个设备都从最新页面出发。排在行锁之后的请求不得覆盖先完成的草稿。
  const concurrent = ['client-A-new-title', 'client-B-new-title'].map(editRequestId => ({
    ...stale, editVersion: after.editVersion, editRequestId, title: editRequestId,
    retainedFileIds: after.files.map(file => file.id)
  }));
  const writes = await Promise.all(concurrent.map(request => post('updateAuditSubmission', request)));
  assert.deepEqual(writes.map(row => row.status).sort(), ['state_changed', 'success']);
  const winner = writes.findIndex(row => row.status === 'success');
  const latest = await detail({ editVersion, editRequestId });
  assert.equal(latest.submission.title, concurrent[winner].title);
  assert.equal(latest.events.length, after.events.length + 1);
  assert.equal(latest.editApplied, true);
  for (const [index, row] of concurrent.entries()) {
    const recovered = await detail({ editVersion: row.editVersion, editRequestId: row.editRequestId });
    assert.equal(recovered.editApplied, index === winner);
  }
  return latest.editVersion;
};
