'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const org = 'org-a';
const submission = { org_id: org, id: 'case', submitted_by: 'member', submitted_assignment_id: 'job',
  title: 'Request', description: 'Schedule', submitted_context_snapshot: '{"name":"Member","assignmentId":"job"}' };
const legacy = { id: 'b', revision_round: 1, sort_order: 1, file_name: 'Original.pdf',
  mime_type: null, file_size: null, file_hash: 'original', original_file_path: null };
const current = { id: 'a', revision_round: 2, sort_order: 1, file_name: 'Review.pdf',
  mime_type: 'application/pdf', file_size: 312, file_hash: 'reviewed', original_file_hash: 'first' };
const expected = [
  { id: 'a', fileName: 'Review.pdf', mimeType: 'application/pdf', fileSize: 312, fileHash: 'reviewed', sortOrder: 1 },
  { id: 'b', fileName: 'Original.pdf', mimeType: '', fileSize: null, fileHash: 'original', sortOrder: 1 }
];
const reads = [], actions = [];
let files, events;

function query(source, sql, params) {
  if (sql.includes('FROM hr_info')) return [[{ id: 'member', name: 'Member' }]];
  assert.deepEqual(params, [submission.id, org]);
  if (sql.includes('FROM audit_submissions ')) return [[submission]];
  if (sql.includes('FROM audit_submission_steps ')) return [[]];
  if (sql.includes('FROM audit_events ')) return [events];
  if (sql.includes('FROM audit_submission_signatures ')) return [[
    { id: 'old', file_id: 'removed', signer_hr_id: 'member' },
    { id: 'kept', file_id: current.id, signer_hr_id: 'member' }
  ]];
  const statement = sql.replace(/\s+/g, ' ').trim();
  assert.match(statement, / FROM audit_submission_files WHERE submission_id = \? AND org_id = \? AND is_current = 1 ORDER BY sort_order, id$/);
  const fields = statement.split(' FROM ')[0].slice(7).split(',').map(name => name.trim());
  assert.deepEqual(fields.sort(), ['file_hash', 'file_name', 'file_size', 'id', 'mime_type', 'revision_round', 'sort_order']);
  reads.push(source);
  return [files.map(row => Object.fromEntries(fields.map(field => [field, row[field]])))];
}

let transactionNumber;
const pool = {
  query: (...args) => query('pool', ...args),
  withTransaction(work) {
    const current = ++transactionNumber;
    return work({ query: (...args) => query(current, ...args) });
  }
};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const { submissionEditVersion, editEventId } = require('../src/modules/audit/services/auditSubmissionVersion');
const assignments = require('../src/modules/audit/services/auditAssignmentContext');
assignments.resolveActorAssignment = async () => ({ assignment_id: 'job' });
assignments.getSubmissionSubmitterAssignments = async () => [{ assignment_id: 'job' }];
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user', id: 'member' } });
require('../src/core/services/authorizationSession').createAuthorizationSession = async () => ({
  mode: 'enforced',
  check({ capability }) { actions.push(capability); return { allowed: true }; }
});
const user = require('../src/modules/audit/routes/auditUser');
const admin = require('../src/modules/audit/routes/auditAdmin');

async function open(router, extra = {}) {
  reads.length = actions.length = 0;
  transactionNumber = 0;
  const path = router === user ? '/getSubmissionDetail' : '/getAuditProgress';
  const handle = router.stack.find(layer => layer.route?.path === path).route.stack[0].handle;
  let response;
  await orgStorage.run(org, () => handle({
    body: { submissionId: submission.id, ...extra }, unifiedAuthorization: { reference: { organizationId: org } }
  }, { json(value) { response = value; } }));
  assert.equal(response.status, 'success', response.message);
  assert.equal(response.submission.description, submission.description);
  return response;
}

test('普通详情和管理进度只读取当前附件展示列及轮次，兼容空附件与缺少原件属性的旧单', async () => {
  submission.status = 'approved';
  events = [{ id: 'submit', event_type: 'submit', operator_hr_id: 'member', comment: 'Note' }];
  for (const sample of [[current, legacy], []]) {
    files = sample;
    const detail = await open(user);
    assert.deepEqual(reads, [1, 2], '展示前必须在新事务核对当前附件及轮次');
    assert.deepEqual(actions, ['audit.submissions.read', 'audit.submissions.read']);
    assert.deepEqual(detail.files, files.length ? expected : []);
    assert.deepEqual(detail.signatures.map(item => item.id), files.length ? ['kept'] : []);
    assert.equal(detail.events[0].comment, 'Note');
    assert.equal(detail.editVersion, undefined);
    const progress = await open(admin);
    assert.deepEqual(reads, [1]);
    assert.deepEqual(actions, ['audit.submissions.read']);
    assert.deepEqual(progress.files, detail.files);
    assert.equal(progress.events[0].comment, 'Note');
  }
});

test('修改后按提交标识回读，附件轮次改变仍可与完整行算出的编辑版本逐一对应', async () => {
  submission.status = 'withdrawn';
  files = [current, legacy];
  events = [];
  const before = await open(user);
  assert.equal(before.editVersion, submissionEditVersion(submission, [], files));
  const check = { editVersion: before.editVersion, editRequestId: 'audit-edit-sample-001' };
  files = [{ ...current, revision_round: 3 }, legacy];
  events = [{ id: editEventId(submission, check), event_type: 'edit', operator_hr_id: 'member' }];
  const after = await open(user, check);
  assert.deepEqual(reads, [1, 2]);
  assert.deepEqual(actions, ['audit.submissions.read', 'audit.submissions.read', 'audit.submissions.update']);
  assert.equal(after.editApplied, true);
  assert.deepEqual(after.files, before.files);
  assert.notEqual(after.editVersion, before.editVersion);
  assert.equal(after.editVersion, submissionEditVersion(submission, [], files));
});
