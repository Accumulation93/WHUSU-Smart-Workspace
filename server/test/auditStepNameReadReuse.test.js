'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const org = 'org-a';
const db = {
  withTransaction: run => run(db),
  async query(sql, params) {
    assert.ok(params.includes(org));
    assert.match(sql, /FROM (hr_info|identities|departments|work_groups) /);
    const ids = params.find(Array.isArray) || params.slice(0, -1);
    return [ids.filter(id => id !== 'former').map(id => ({ id, name: 'n-' + id }))];
  }
};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: db };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const assignments = require('../src/modules/audit/services/auditAssignmentContext');
const stepModel = require('../src/modules/audit/models/auditSubmissionStep');
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user', id: 'member' } });
assignments.resolveActorAssignment = async () => ({ assignment_id: 'job' });
assignments.getSubmissionSubmitterAssignments = async () => [{ assignment_id: 'job' }];
require('../src/modules/audit/models/auditManagementAuthorization').session = async () => ({ check: () => ({ allowed: true }) });
require('../src/modules/audit/models/auditSubmission').getById = async () => ({
  id: 'case', status: 'approved', submitted_by: 'member', submitted_assignment_id: 'job'
});
require('../src/modules/audit/models/auditEvent').getBySubmissionId = async () => [];
require('../src/modules/audit/models/auditSubmissionFile').getCurrentMetadataBySubmissionId = async () => [];
require('../src/modules/audit/models/auditSubmissionSignature').getBySubmissionId = async () => [];
const user = require('../src/modules/audit/routes/auditUser');
const handler = user.stack.find(item => item.route?.path === '/getSubmissionDetail').route.stack[0].handle;

async function detail(steps) {
  stepModel.getBySubmissionId = async () => steps.map((step, i) => ({
    id: 's' + i, round: 1 + Math.floor(i / 5), sort_order: i % 5 + 1, status: 'approved', action_type: 'pass', ...step
  }));
  let result;
  await orgStorage.run(org, () => handler({
    body: { submissionId: 'case' }, unifiedAuthorization: { reference: { organizationId: org } }
  }, { json(value) { result = value; } }));
  assert.equal(result.status, 'success', result.message);
  return result.steps;
}

const named = { approver_type: 'specific_person', approver_hr_id: 'h11,h22' };
const scope = { approver_type: 'identity', approver_identity_id: 'i11,i22', scope_type: 'specific_work_group',
  scope_department_id: 'd11,d22', scope_work_group_id: 'g11,g22' };

test('三轮审批详情的每个多选字段只在收集编号和生成展示时各拆分一次', async t => {
  const split = String.prototype.split;
  const counts = { 'h11,h22': 0, 'i11,i22': 0, 'd11,d22': 0, 'g11,g22': 0 };
  t.mock.method(String.prototype, 'split', function(separator, ...args) {
    if (separator === ',' && Object.hasOwn(counts, this)) counts[this]++;
    return split.call(this, separator, ...args);
  });
  const steps = await detail(Array.from({ length: 15 }, (_, i) => i % 5 < 3 ? named : scope));
  assert.deepEqual(steps.map(step => step.id), Array.from({ length: 15 }, (_, i) => 's' + i));
  assert.equal(steps[0].approverName, 'n-h11、n-h22');
  assert.deepEqual(steps[0].originalApproverNames, ['n-h11', 'n-h22']);
  assert.equal(steps[3].approverIdentityName, 'n-i11、n-i22');
  assert.equal(steps[3].scopeDepartmentName, 'n-d11、n-d22');
  assert.equal(steps[3].scopeWorkGroupName, 'n-g11、n-g22');
  assert.match(steps[3].approverDesc, /n-d11、n-d22·n-g11、n-g22 n-i11、n-i22/);
  assert.deepEqual(counts, { 'h11,h22': 18, 'i11,i22': 12, 'd11,d22': 12, 'g11,g22': 12 });
});

test('旧名单的顺序、重名、缺名和空白回显不变，有条件说明时优先显示条件', async () => {
  const steps = await detail([
    { ...named, approver_hr_id: ' h22 , former,, h11, h22 ' },
    { ...named, approver_hr_id: '   ' },
    { ...scope, scope_type: 'specific_department', step_conditions_json: JSON.stringify([{ conditionType: 'submitter' }]) }
  ]);
  assert.equal(steps[0].approverName, 'n-h22、former、n-h11、n-h22');
  assert.deepEqual(steps[0].originalApproverNames, ['n-h22', 'n-h11', 'n-h22']);
  assert.ok(steps[0].approverDesc.includes(steps[0].approverName));
  assert.deepEqual(steps[1].originalApproverNames, []);
  assert.ok(steps[1].approverName && steps[1].approverDesc.includes(steps[1].approverName));
  assert.equal(steps[2].approverDesc, steps[2].stepConditionsDisplay[0]);
  assert.equal(steps[2].scopeDepartmentName, 'n-d11、n-d22');
});
