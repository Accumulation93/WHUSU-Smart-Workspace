'use strict';

const assert = require('assert');
const Module = require('module');

let booking;
let allowRelated = true;
const reviewPath = require.resolve('../src/middleware/timeReviewPresentation');
require.cache[reviewPath] = { id: reviewPath, filename: reviewPath, loaded: true,
  exports: { async annotateTimeReviewPresentation(rows) { rows[0].time_startReviewStatus = 'review_required'; } } };
// 本文件只验证旧模式的多流程业务资格；真实授权数据库链由 authorizationIntegration 覆盖。
const modePath = require.resolve('../src/core/models/authorizationBusinessRoute');
require.cache[modePath] = { id: modePath, filename: modePath, loaded: true, exports: { async isEnforced() { return false; } } };
const authorizationPath = require.resolve('../src/modules/audit/models/todoAuthorization');
require.cache[authorizationPath] = { id: authorizationPath, filename: authorizationPath, loaded: true,
  exports: { async filterAuditSteps(rows) { return rows; }, async prepareRelated() { return () => allowRelated; } } };
const mocks = {
  '../../../config/db': { async query() { throw new Error('待办选择流程不应额外查询数据库'); } },
  '../../../core/models/unifiedIdentity': {},
  '../../../core/services/adminPermissions': { async loadEffectivePermissions() { return { permissions: {} }; } },
  '../models/auditSubmissionStep': { async getPendingByApprover() { return []; } },
  '../models/messageData': {
    async getPendingVenueBookings() { return [booking]; },
    async getHrPeople() { return [{ id: 'hr-applicant', name: '申请人' }]; },
    async getPendingHrProfiles() { return []; }
  },
  '../../venue/models/venueBookingRule': { async getByVenueIdForOrg() { return []; }, async getByVenueIdsForOrg() { return []; } },
  '../../venue/services/venueBookingRuleAuthorization': { evaluateBookingRules() { return false; } },
  '../../venue/services/venueAssignmentContext': {
    async resolveCurrentActorAssignment(actor, orgId) {
      return actor.organizationId === orgId ? actor.assignment : null;
    },
    async resolveBookingApplicantAssignment() { return null; },
    toRuleProfile() { return {}; }
  },
  '../../scoring/services/scoringTaskService': { async getUserScoringTasks() { return []; } }
};

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
  return originalLoad.call(this, request, parent, isMain);
};
const todoService = require('../src/modules/audit/services/todoService');
const engine = require('../src/modules/venue/services/venueApprovalMultiFlow');
Module._load = originalLoad;

const orgId = 'org-1';
const head = {
  type: 'user', id: 'hr-head', assignmentId: 'assignment-b', organizationId: orgId, contextId: 'ctx-head',
  assignment: { assignmentId: 'assignment-b', organizationId: orgId, departmentId: 'dept-1', identityCategoryId: 'head' }
};
const admin = { type: 'admin', id: 'admin-1', organizationId: orgId, contextId: 'ctx-admin', profile: {} };
const flows = [
  { id: 'flow-a', steps: [{ id: 'a1', name: '管理员', approval_mode: 'admin_any' }] },
  { id: 'flow-b', steps: [{ id: 'b1', name: '部门负责人', approval_mode: 'hr_rule', rules: [{
    department_scope: 'same', work_group_scope: 'all', identity_scope: 'specific', specific_identity_id: 'head'
  }] }] }
];

function makeBooking(selectedFlowId) {
  const state = engine.buildInitialFlowState(flows, selectedFlowId, null);
  const steps = Object.fromEntries(flows.map(flow => [flow.id, flow.steps]));
  const snapshot = engine.buildFlowDefinitionSnapshot(flows, steps, selectedFlowId, orgId,
    { id: 'hr-applicant', name: '申请人', department_id: 'dept-1' });
  return {
    id: 'booking-1', venue_id: 'venue-1', venue_name: '会议室', title: '并行流程借用',
    user_hr_id: 'hr-applicant', status: 'pending', approval_org_id: orgId,
    approval_flow_id: selectedFlowId || 'flow-a', approval_flow_state_json: JSON.stringify(state),
    approval_flow_snapshot_json: JSON.stringify(snapshot), approval_snapshots_json: '[]',
    approval_total_steps: 1, approval_current_step: 0, created_at: '2026-08-25 02:00:00',
    time_start: '2026-08-26 02:00:00'
  };
}

async function listAndCheck(actor, expectedName) {
  const items = await todoService.listAll(actor, orgId);
  const countItems = await todoService.listAll(actor, orgId, { countOnly: true });
  assert.deepStrictEqual(countItems, items.map(({ id, category }) => ({ id, category })));
  assert.strictEqual(items.length, expectedName ? 1 : 0);
  if (!expectedName) return;
  const [item] = items;
  assert.strictEqual(item.displayFacts.currentStepName, expectedName);
  assert.strictEqual(item.displayFacts.currentStepOrder, 1);
  assert.strictEqual(item.displayFacts.stepOrder, 1);
  assert.ok(item.description.includes(expectedName));
  return item;
}

(async function run() {
  booking = makeBooking(null);
  const item = await listAndCheck(head, '部门负责人');
  assert.strictEqual(item.sourceType, 'venue_approval');
  assert.strictEqual(item.displayFacts.businessTitle, '并行流程借用');
  assert.strictEqual(item.displayFacts.venueName, '会议室');
  assert.strictEqual(item.displayFacts.startTimeReviewStatus, 'review_required');
  assert.strictEqual(item.displayFacts.startTime, '2026-08-26T02:00:00.000Z');
  await listAndCheck(admin, '管理员');
  await listAndCheck({ ...head, assignment: { ...head.assignment, departmentId: 'dept-2' } }, null);
  await listAndCheck({ ...head, organizationId: 'org-2' }, null);
  allowRelated = false;
  await listAndCheck(admin, null);
  await listAndCheck(head, null);
  allowRelated = true;
  booking = makeBooking('flow-b');
  await listAndCheck(head, '部门负责人');
  await listAndCheck(admin, null);
  console.log('消息中心场地多流程待办一致性测试通过');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
