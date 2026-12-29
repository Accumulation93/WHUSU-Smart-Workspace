'use strict';

const assert = require('node:assert/strict');

module.exports = async function liveApprovalNatureCases({ post, admin, orgStorage }) {
  await admin.query(`INSERT INTO assignment_natures(id,org_id,name)
    VALUES ('live','org-a','兼职'),('live','org-b','另一个组织'),('staff','org-b','组织外的名称')`);
  await admin.query(`INSERT INTO membership_assignments(id,membership_id,org_id,department_id,identity_id,assignment_kind)
    VALUES ('assignment-c','member-a','org-a','dept-a','identity-a','live')`);
  await orgStorage.run('org-a', async () => {
    await require('../../src/modules/audit/models/auditFlowTemplate').create('live-template', {
      name: '性质筛选', starterType: 'self'
    });
    await require('../../src/modules/audit/models/auditFlowTemplateStep').create('live-step', {
      templateId: 'live-template', sortOrder: 1, actionType: 'pass', allowApproverDesignation: true
    });
    await require('../../src/modules/audit/models/auditFlowTemplateStepCondition').create('live-condition', {
      templateStepId: 'live-step', conditionType: 'identity_scope', natureIds: ['live'],
      departmentScope: 'all', identityScope: 'all', workGroupScope: 'all'
    });
  });
  const auditRows = async request => {
    const response = await post('listEligibleApprovers', request);
    assert.equal(response.status, 'success', JSON.stringify(response));
    return response.approvers.flatMap(person => person.eligibleAssignments)
      .map(row => [row.assignmentId, row.assignmentNatureLabel]).sort();
  };
  const selected = [['assignment-c', '兼职']];
  const unfiltered = [['assignment-a', ''], ['assignment-b', ''], ...selected];
  assert.deepEqual(await auditRows({ templateId: 'live-template', stepIndex: 1 }), selected);
  assert.deepEqual(await auditRows({ all: true }), unfiltered);

  await admin.query(`INSERT INTO venue_approval_flows(id,venue_id,org_id,allow_designate_first)
    VALUES ('live-flow','direct-venue','org-a',1)`);
  await admin.query(`INSERT INTO venue_approval_flow_steps(id,flow_id,org_id) VALUES ('live-check','live-flow','org-a')`);
  await admin.query(`INSERT INTO venue_approval_flow_step_rules(id,step_id,org_id,nature_ids)
    VALUES ('live-rule','live-check','org-a',?)`, [JSON.stringify(['live'])]);
  const venueRows = async (request = { venueId: 'direct-venue' }) => {
    const response = await post('listVenueApproverCandidates', { ...request, flowId: 'live-flow' });
    assert.equal(response.status, 'success', response.message);
    assert.equal(response.stepIndex, request.bookingId ? 1 : 0);
    for (const row of response.candidates) {
      assert.equal(Object.hasOwn(row, 'studentId'), false);
      assert.equal(Object.hasOwn(row.assignment, 'studentId'), false);
    }
    assert.equal(JSON.stringify(response).includes('TEST-PRIVATE-SIGNER'), false);
    return response.candidates.map(row => [row.assignmentId, row.assignment.assignmentNatureLabel]).sort();
  };
  assert.deepEqual(await venueRows(), selected);
  await admin.query("UPDATE venue_approval_flow_step_rules SET nature_ids=NULL WHERE org_id='org-a' AND id='live-rule'");
  assert.deepEqual(await venueRows(), unfiltered);
  const context = require('../../src/modules/venue/services/venueAssignmentContext');
  const flow = require('../../src/modules/venue/services/venueApprovalMultiFlow');
  const applicant = await context.loadAssignmentById('assignment-a', 'org-a', true, admin);
  const snapshot = context.toAssignmentSnapshot(applicant);
  assert.equal(snapshot.studentId, 'TEST-PRIVATE-SIGNER');
  const flows = [{ id: 'live-flow', allow_designate_next: 1 }];
  const definition = flow.buildFlowDefinitionSnapshot(flows, { 'live-flow': [
    { id: 'first', approval_mode: 'hr_rule', rules: [{ department_scope: 'all', identity_scope: 'all', work_group_scope: 'all' }] },
    { id: 'next', approval_mode: 'hr_rule', rules: [{ nature_ids: ['live'] }] }
  ] }, 'live-flow', 'org-a', context.toRuleProfile(applicant));
  await admin.query(`INSERT INTO venue_bookings(id,venue_id,user_hr_id,creator_person_id,creator_org_id,approval_org_id,
      creator_assignment_id,time_start,time_end,status,approval_flow_id,approval_total_steps,approval_current_step,
      creator_context_snapshot,approval_flow_snapshot_json,approval_flow_state_json,approval_snapshots_json)
    VALUES ('live-booking','direct-venue','hr-a','person-a','org-a','org-a','assignment-a',
      UTC_TIMESTAMP()+INTERVAL 30 DAY,UTC_TIMESTAMP()+INTERVAL 31 DAY,'pending','live-flow',2,0,?,?,?,'[]')`,
  [JSON.stringify(snapshot), JSON.stringify(definition), JSON.stringify(flow.buildInitialFlowState(flows, 'live-flow'))]);
  assert.deepEqual(await venueRows({ bookingId: 'live-booking' }), selected);
  console.log('场地首步及下一步候选回包均不带学号，内部快照保留原记录');
  console.log('实时审核与场地候选按工作角色性质筛选，保留未配置名称的角色，不借用其他组织同编号的名称');
};
