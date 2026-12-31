'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const stepModel = require('../src/modules/audit/models/auditFlowTemplateStep');
const assignments = require('../src/modules/audit/services/auditAssignmentContext');
const org = 'org-a';
const submitter = { id: 'author', hr_id: 'author', assignment_id: 'mine' };
const members = ['a1', 'a2', 'a3', 'b1', 'c1'].map(id => ({
  id: id[0], hr_id: id[0], name: id[0], assignment_id: id, assignment_kind: 'staff'
}));
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user' } });
assignments.resolveActorAssignment = async () => submitter;
assignments.listActiveAssignments = async (orgId, options) => {
  assert.equal(orgId, org);
  assert.equal(options.includeNatureLabel, true);
  return members;
};
const router = require('../src/modules/audit/routes/auditUser');
const handler = router.stack.find(layer => layer.route?.path === '/listEligibleApprovers').route.stack[0].handle;
const steps = Array.from({ length: 8 }, (_, index) => ({
  id: 's' + index, sort_order: index + 1, approver_type: 'identity', allow_approver_designation: 1
}));
const conditions = steps.flatMap(step => (step.sort_order === 1 ? ['a1', 'a2', 'b1'] : ['a3', 'c1']).map(id => ({
  template_step_id: step.id, condition_type: 'person', person_hr_ids: id[0], assignment_ids: id
})));

async function select(editSubmissionId) {
  const reads = [];
  pool.query = async (sql, [key, orgId]) => {
    assert.equal(orgId, org);
    if (sql.includes('FROM audit_submissions ')) {
      assert.equal(key, 'edit');
      return [[{ id: key, submitted_by: 'author', submitted_assignment_id: 'mine', status: 'withdrawn', template_id: 'flow' }]];
    }
    if (sql.includes('FROM audit_flow_templates ')) {
      assert.equal(key, 'flow');
      return [[{ id: key, starter_type: 'self', is_active: 1 }]];
    }
    if (sql.includes('FROM audit_flow_template_steps')) {
      assert.equal(key, 'flow');
      if (sql.includes('SELECT *')) {
        reads.push(steps.length);
        return [steps.map(step => ({ ...step }))];
      }
      assert.match(sql, /SELECT id, approver_type, allow_approver_designation FROM audit_flow_template_steps\s+WHERE template_id = \? AND org_id = \? AND sort_order = 1 LIMIT 1/);
      reads.push(1);
      const { id, approver_type, allow_approver_designation } = steps[0];
      return [[{ id, approver_type, allow_approver_designation }]];
    }
    assert.match(sql, /FROM audit_flow_template_step_conditions WHERE template_step_id (?:IN \(\?\)|= \?) AND org_id = \? ORDER BY sort_order/);
    const ids = Array.isArray(key) ? key : [key];
    const rows = conditions.filter(condition => ids.includes(condition.template_step_id));
    reads.push(rows.length);
    return [rows];
  };
  let response;
  const body = { templateId: 'flow', stepIndex: 1, editSubmissionId };
  await orgStorage.run(org, () => handler({ body }, { json(value) { response = value; } }));
  assert.equal(response.status, 'success', response.message);
  return { reads, response };
}

for (const editId of ['', 'edit']) {
  test((editId ? '修改原模板申请' : '新建申请') + '选首步审核人只读取第一步和对应条件，兼任人员分组与原流程一致', async t => {
    const original = t.mock.method(stepModel, 'getFirstStepForDesignation', async templateId =>
      (await stepModel.getByTemplateId(templateId)).find(step => step.sort_order === 1));
    const before = await select(editId);
    original.mock.restore();
    const after = await select(editId);
    assert.deepEqual(before.reads, [8, 17, 3]);
    assert.deepEqual(after.reads, [1, 3]);
    assert.deepEqual(after.response, before.response);
    assert.deepEqual(after.response.approvers.map(item => item.eligibleAssignmentIds), [['a1', 'a2'], ['b1']]);
  });
}
