'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const org = 'org';
const actor = { type: 'user', id: 'head', assignmentId: 'a-head', personId: 'p-head', contextId: 'ctx' };
const head = { hr_id: actor.id, legacy_hr_id: actor.id, person_id: actor.personId, assignment_id: actor.assignmentId,
  org_id: org, identity_id: 'head', department_id: 'dept', assignment_kind: 'staff' };
const at = '2026-12-08 11:00:00';
const condition = JSON.stringify([{ conditionType: 'person', personHrIds: actor.id, assignmentIds: actor.assignmentId }]);
const steps = Array.from({ length: 36 }, (_, i) => ({
  id: 's' + i, submission_id: 'sub' + i, submission_number: 'N' + i, title: 'Request ' + i, step_name: 'Review',
  step_conditions_json: condition, submitted_by: 'author' + i, submitted_assignment_id: 'author-job' + i,
  submitted_context_snapshot: { assignmentId: 'author-job' + i, personId: 'author-p' + i, departmentId: 'dept' },
  sort_order: 1, round: 1, created_at: at, action_type: 'sign', description: 'Approval for a student group meeting'
}));
let trace;
const pool = { async query(sql, args) {
  if (sql.includes('information_schema.COLUMNS')) return [[{ COLUMN_NAME: 'step_conditions_json' }]];
  if (sql.includes('FROM membership_assignments ma')) return [[head]];
  if (sql.includes('FROM audit_submission_steps ass')) {
    assert.match(sql, /NULL AS scope_type/);
    assert.doesNotMatch(sql, /ass\.scope_type/);
    assert.deepEqual(args, [org]);
    trace.audit += steps.length;
    return [steps];
  }
  if (sql.includes('FROM venue_bookings b')) {
    assert.deepEqual(args, [org]);
    assert.match(sql, /JOIN venues v ON v.id = b.venue_id/);
    trace.venue += bookings.length;
    assert.match(sql, /b\.status = 'pending'\s+AND b\.approval_org_id = \?/);
    assert.doesNotMatch(sql, /b\.\*|b\.description|b\.approval_comment|b\.approver_context_snapshot|v\.location/);
    // 只返回生产查询实际选择的预约字段，防止夹具补齐遗漏的历史字段。
    const fields = Array.from(sql.split('FROM venue_bookings')[0].matchAll(/\bb\.([a-z_]+)|\bv\.name AS (venue_name)\b/g),
      match => match[1] || match[2]);
    for (const key of ['creator_admin_grant_id', 'approval_reject_step', 'approval_org_id']) {
      assert.ok(fields.includes(key));
    }
    return [bookings.map(row => Object.fromEntries(fields.map(key => [key, row[key]])))];
  }
  if (sql.includes('FROM venue_booking_rules')) {
    assert.deepEqual(args, [org, 'room']);
    return [[{ venue_id: 'room', rule_type: 'identity', approver_identity_id: 'head' }]];
  }
  if (sql.includes('FROM hr_info')) {
    assert.match(sql, /SELECT id, name\s+FROM hr_info/);
    assert.equal(args.at(-1), org);
    const ids = args.slice(0, -1);
    trace.names.push(ids);
    return [ids.map(id => ({ id, name: 'Current ' + id }))];
  }
  assert.fail(sql);
} };
function mock(name, exports) {
  const id = require.resolve('../src/' + name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
mock('config/db', pool);
mock('utils/logger', { logger: {} });
mock('core/models/hrAuthorization', { reviewTodos: async () => [] });
mock('modules/scoring/services/scoringTaskService', { getUserScoringTasks: async () => [] });
mock('middleware/timeReviewPresentation', { async annotateTimeReviewPresentation(rows) {
  trace.times += rows.length;
  for (const row of rows) row.time_startReviewStatus = 'review_required';
} });
mock('modules/audit/models/todoAuthorization', {
  async filterAuditSteps(rows) { trace.auditChecks += rows.length; return rows; },
  async prepareRelated() {
    return row => {
      assert.equal(row.assignment.id, 'job-' + row.id);
      trace.venueChecks++;
      return true;
    };
  }
});

const work = require('../src/utils/requestWork');
const { orgStorage } = require('../src/utils/orgContext');
const assignments = require('../src/modules/venue/services/venueAssignmentContext');
const profile = require('node:test').mock.method(assignments, 'toRuleProfile');
const flow = require('../src/modules/venue/services/venueApprovalMultiFlow');
const todo = require('../src/modules/audit/services/todoService');
const chain = { id: 'flow', steps: [{ id: 'one', name: 'Step', approval_mode: 'hr_rule', rules: [{
  department_scope: 'same', work_group_scope: 'all', identity_scope: 'specific', specific_identity_id: 'head'
}] }] };
const bookings = Array.from({ length: 120 }, (_, i) => {
  const id = 'b' + i;
  const name = i < 2 ? '' : 'Original ' + id;
  const row = {
    id, user_hr_id: 'applicant' + i, venue_id: 'room', venue_name: 'Space', title: 'Meeting ' + id,
    time_start: at, time_end: '2026-12-08 12:00:00', created_at: at, status: 'pending',
    approval_org_id: org, creator_org_id: org, creator_assignment_id: 'job-' + id, creator_person_id: 'p' + i,
    creator_context_snapshot: JSON.stringify({ assignmentId: 'job-' + id, personId: 'p' + i, organizationId: org,
      assignmentKind: 'staff', identityCategoryId: 'member', departmentId: 'dept', personName: name }),
    description: 'Project group meeting to prepare the end of term presentation',
    approval_current_step: 0, approval_total_steps: i % 2
  };
  if (i % 2) {
    row.approval_flow_id = chain.id;
    row.approval_flow_state_json = JSON.stringify(flow.buildInitialFlowState([chain], chain.id, null));
    row.approval_flow_snapshot_json = JSON.stringify(flow.buildFlowDefinitionSnapshot([chain],
      { flow: chain.steps }, chain.id, org, { id: row.user_hr_id, name, department_id: 'dept' }));
    row.approval_snapshots_json = '[]';
  }
  return row;
});

function read(countOnly) {
  trace = { audit: 0, venue: 0, auditChecks: 0, venueChecks: 0, names: [], times: 0 };
  return orgStorage.run(org, () => work.run(() => {
    work.getState().readOnly = true;
    return todo.listAll(actor, org, { countOnly, unsorted: true, authorizationReference: {} });
  }));
}

test('待办数量与列表逐项一致，普通和流程场地预约均按提交时的资料显示申请人', async () => {
  const count = await read(true);
  assert.deepEqual(trace, { audit: 36, venue: 120, auditChecks: 36, venueChecks: 120, names: [], times: 0 });
  assert.equal(profile.mock.calls.filter(call => call.arguments[0].source === 'snapshot').length, 0);
  const list = await read(false);
  assert.deepEqual(trace, { audit: 36, venue: 120, auditChecks: 36, venueChecks: 120,
    names: [steps.map(step => step.submitted_by)], times: 120 });
  assert.equal(list.length, steps.length + bookings.length);
  assert.deepEqual(count, list.map(({ id, category }) => ({ id, category })));
  for (const [i, step] of steps.entries()) {
    assert.equal(list[i].displayFacts.submitterName, 'Current ' + step.submitted_by);
    assert.equal(list[i].displayFacts.currentStepName, 'Review');
  }
  for (const [i, booking] of bookings.entries()) {
    const facts = list[steps.length + i].displayFacts;
    assert.equal(facts.applicantName, i < 2 ? '' : 'Original ' + booking.id);
    assert.equal(facts.currentStepName, i % 2 ? 'Step' : '');
    assert.equal(facts.businessTitle, booking.title);
    assert.equal(facts.venueName, booking.venue_name);
    assert.equal(facts.startTime, '2026-12-08T11:00:00.000Z');
    assert.equal(facts.endTime, '2026-12-08T12:00:00.000Z');
    assert.equal(list[steps.length + i].createdAt, booking.created_at);
    assert.equal(facts.startTimeReviewStatus, 'review_required');
  }
});
