'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const org = 'org-a';
const applicant = { id: 'case', status: 'approved', submitted_by: 'member', submitted_assignment_id: 'job',
  submitted_context_snapshot: JSON.stringify({ name: 'Historical', assignmentId: 'job' }) };
const db = { withTransaction: run => run(db) };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: db };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const assignments = require('../src/modules/audit/services/auditAssignmentContext');
const management = require('../src/modules/audit/models/auditManagementAuthorization');
const stepModel = require('../src/modules/audit/models/auditSubmissionStep');
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user', id: 'member' } });
assignments.resolveActorAssignment = async () => ({ assignment_id: 'job' });
assignments.getSubmissionSubmitterAssignments = async () => [{ assignment_id: 'job' }];
require('../src/modules/audit/models/auditSubmission').getById = async () => applicant;
require('../src/modules/audit/models/auditEvent').getBySubmissionId = async () => [{ id: 'start', event_type: 'submit', operator_hr_id: 'member' }];
require('../src/modules/audit/models/auditSubmissionFile').getCurrentMetadataBySubmissionId = async () => [];
require('../src/modules/audit/models/auditSubmissionSignature').getBySubmissionId = async () => [];
const user = require('../src/modules/audit/routes/auditUser');
const admin = require('../src/modules/audit/routes/auditAdmin');

function fixture(includeNature) {
  const person = { conditionType: 'person', personHrIds: 'reviewer, delegate', assignmentIds: 'job-a,job-b' };
  const scope = { conditionType: 'identity_scope', identityScope: 'specific', specificIdentityId: 'leader',
    departmentScope: 'specific', specificDepartmentId: 'department', workGroupScope: 'specific', specificWorkGroupId: 'group',
    ...(includeNature ? { natureIds: ['staff'] } : {}) };
  return Array.from({ length: 15 }, (_, i) => ({
    id: 'step-' + i, round: 1 + Math.floor(i / 5), sort_order: i % 5 + 1,
    approver_type: 'specific_person', approver_hr_id: 'reviewer', approver_identity_id: 'leader',
    action_type: 'pass', status: 'approved', step_conditions_json: JSON.stringify([person, scope])
  }));
}

for (const [router, name, includeNature] of [
  [user, '/getSubmissionDetail', false], [user, '/getSubmissionDetail', true], [admin, '/getAuditProgress', false]
]) {
  test(name + ' 复用人员名称和条件，工作性质条件 ' + includeNature, async t => {
    const steps = fixture(includeNature);
    stepModel.getBySubmissionId = async () => steps;
    const people = [], reads = [];
    const counts = { people: 0, natures: 0, conditions: 0, submitter: 0 };
    management.session = async () => ({ check(input) { reads.push(input.capability); return { allowed: true }; } });
    management.readDecision = async (orgId, reference, type, action) => {
      reads.push(type + '.' + action);
      return { allowed: true };
    };
    db.query = async (sql, params) => {
      assert.ok(params.includes(org));
      if (sql.includes('FROM assignment_natures')) {
        counts.natures++;
        return [[{ id: 'staff', name: 'Staff' }]];
      }
      const ids = params.find(Array.isArray) || params.slice(0, -1);
      if (sql.includes('FROM hr_info')) {
        counts.people++;
        people.push(...ids);
      }
      return [ids.map(id => ({ id, name: 'current-' + id }))];
    };
    const parse = JSON.parse;
    t.mock.method(JSON, 'parse', (value, reviver) => {
      if (value === steps[0].step_conditions_json) counts.conditions++;
      if (value === applicant.submitted_context_snapshot) counts.submitter++;
      return parse(value, reviver);
    });
    const handler = router.stack.find(item => item.route?.path === name).route.stack[0].handle;
    let result;
    await orgStorage.run(org, () => handler({
      body: { submissionId: applicant.id }, unifiedAuthorization: { reference: { organizationId: org } }
    }, { json(value) { result = value; } }));
    assert.equal(result.status, 'success', result.message);
    assert.deepEqual(result.steps.map(step => step.id), steps.map(step => step.id));
    assert.equal(result.submission.submitterName, router === user ? 'Historical' : 'current-member');
    assert.equal(result.events[0].operatorName, 'current-member');
    assert.equal(result.steps[0].approverName, 'current-reviewer');
    assert.match(result.steps[1].stepConditionsDisplay[0], /current-reviewer、current-delegate/);
    assert.match(result.steps[1].stepConditionsDisplay[1], /current-department.*current-group.*current-leader/);
    assert.equal(result.steps.at(-1).stepConditionsJson, steps.at(-1).step_conditions_json);
    if (router === user) {
      assert.deepEqual(result.steps[0].conditionFacts[1].natureNames, includeNature ? ['Staff'] : []);
      assert.deepEqual(result.steps[0].originalApproverNames, ['current-reviewer']);
      assert.equal(result.userIsSubmitter, true);
      assert.deepEqual(reads, ['audit.submissions.read', 'audit.submissions.read']);
    } else {
      assert.deepEqual(reads, ['audit.submissions.read']);
    }
    assert.deepEqual(people.sort(), ['delegate', 'member', 'reviewer']);
    assert.deepEqual(counts, { people: 1, natures: Number(includeNature), conditions: steps.length,
      submitter: Number(router === user) });
  });
}

test('模板预览直接使用已经读取的步骤条件，保留步骤及条件顺序', async t => {
  const counts = { reads: 0, parses: 0, natures: 0 };
  const parse = JSON.parse;
  t.mock.method(JSON, 'parse', (value, reviver) => {
    if (typeof value === 'string' && value.includes('"conditionType"')) counts.parses++;
    return parse(value, reviver);
  });
  db.query = async (sql, params) => {
    assert.ok(params.includes(org));
    if (sql.includes('FROM audit_flow_templates ')) return [[{ id: 'flow', is_active: 1, starter_type: 'self' }]];
    if (sql.includes('FROM audit_flow_template_steps ')) {
      return [[{ id: 'step-a', sort_order: 1, action_type: 'pass' }, { id: 'step-b', sort_order: 2, action_type: 'pass' }]];
    }
    if (sql.includes('FROM audit_flow_template_step_conditions ')) {
      counts.reads++;
      return [[
        { template_step_id: 'step-a', condition_type: 'person', person_hr_ids: 'reviewer', assignment_ids: 'job-a' },
        { template_step_id: 'step-b', condition_type: 'submitter' },
        { template_step_id: 'step-a', condition_type: 'submitter' }
      ]];
    }
    if (sql.includes('FROM assignment_natures')) { counts.natures++; return [[]]; }
    assert.match(sql, /FROM hr_info/);
    return [[{ id: 'reviewer', name: 'Reviewer' }]];
  };
  const handler = user.stack.find(item => item.route?.path === '/previewTemplateSteps').route.stack[0].handle;
  let result;
  await orgStorage.run(org, () => handler({ body: { templateId: 'flow' } }, { json(value) { result = value; } }));
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(result.steps.map(step => step.conditions.map(item => item.conditionType)),
    [['person', 'submitter'], ['submitter']]);
  assert.deepEqual(result.steps[0].conditionFacts[0].personNames, ['Reviewer']);
  assert.equal(result.steps[0].conditions[0].assignmentIds, 'job-a');
  assert.deepEqual(counts, { reads: 1, parses: 0, natures: 0 });
});
