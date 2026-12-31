'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const requestWork = require('../src/utils/requestWork');

const bookings = [];
const queries = [];
let notifications = [];
const db = require.resolve('../src/config/db');
require.cache[db] = { loaded: true, exports: {
  async query(sql, params) {
    queries.push(sql);
    if (/FROM venue_bookings/.test(sql)) {
      assert.deepEqual(params, [['org', 'other']]);
      return [structuredClone(bookings)];
    }
    // 按旧逻辑模拟查询与清理。后台任务即使吞掉异常，也能从查询记录和消息内容发现回归。
    const [org, target, id, recipient, type] = params;
    const matches = row => row.org === org && row.target === target && row.id === id;
    if (/SELECT COUNT\(\*\) AS count FROM notifications/.test(sql)) {
      const count = notifications.filter(row => matches(row) && row.type === type &&
        row.recipient === recipient && !row.read).length;
      return [[{ count }]];
    }
    if (/DELETE FROM notifications/.test(sql)) {
      const oldLength = notifications.length;
      notifications = notifications.filter(row => !matches(row) || row.type !== params[3]);
      return [{ affectedRows: oldLength - notifications.length }];
    }
    throw new Error(sql);
  }
} };

function actor(organizationId) {
  const assignment = { organizationId, assignmentId: 'assignment-' + organizationId,
    identityCategoryId: 'head', departmentId: 'dept' };
  return { type: 'user', id: 'reviewer-' + organizationId, organizationId,
    contextId: 'context-' + organizationId, assignmentId: assignment.assignmentId, assignment };
}
const reviewer = actor('org');
require('../src/utils/orgContext').getCurrentOrgId = async () => 'org';
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: reviewer });
require('../src/core/services/authorizationReference').referenceFromRequest = () => ({ organizationId: 'org' });
require('../src/modules/audit/models/todoAuthorization').prepareRelated = async () => () => true;
Object.assign(require('../src/modules/venue/services/venueAssignmentContext'), {
  resolveCurrentActorAssignment: async () => reviewer.assignment,
  listAccountWorkActors: async () => [reviewer, actor('other')]
});
require('../src/modules/venue/services/venueViewerScope').resolveVenueOrgNames = async () => ({ org: 'A', other: 'B' });
const engine = require('../src/modules/venue/services/venueApprovalMultiFlow');
const router = require('../src/modules/venue/routes/venueUser');
const handler = router.stack.find(item => item.route?.path === '/listPendingVenueApprovals').route.stack[0].handle;

function booking(id, org) {
  const flow = { id: 'flow', steps: [{ id: 'step', name: '审批', approval_mode: 'hr_rule', rules: [{
    department_scope: 'same', identity_scope: 'specific', specific_identity_id: 'head', work_group_scope: 'all'
  }] }] };
  const definition = engine.buildFlowDefinitionSnapshot([flow], { flow: flow.steps }, 'flow', org,
    { id: 'applicant', name: '申请人', department_id: 'dept' });
  return { id, status: 'pending', title: id, venue_id: 'venue', user_hr_id: 'applicant', approval_org_id: org,
    creator_org_id: org, approval_flow_id: 'flow', approval_total_steps: 1, approval_current_step: 0,
    approval_flow_state_json: JSON.stringify(engine.buildInitialFlowState([flow], 'flow', null)),
    approval_flow_snapshot_json: JSON.stringify(definition), approval_snapshots_json: '[]' };
}

async function list() {
  let response;
  await requestWork.run(() => handler({ authAccount: { id: 'account' }, body: {} }, { json(data) { response = data; } }));
  assert.equal(response.status, 'success', response.message);
  return response.pending;
}

test('重复及并发打开场地待审列表时不读写旧待办、已读消息或其他收件人的通知', async () => {
  const base = { org: 'org', target: 'booking', type: 'pending_approval', recipient: reviewer.id, read: false };
  notifications = [
    { ...base, id: 'unread' }, { ...base, id: 'read', read: true },
    { ...base, id: 'another', recipient: 'second' }, { ...base, id: 'another', org: 'other' },
    { ...base, id: 'another', type: 'booking_approved' }, { ...base, id: 'elsewhere', org: 'other' }
  ];
  bookings.push(...['unread', 'read', 'another', 'none'].map(id => booking(id, 'org')), booking('elsewhere', 'other'));
  const originalMessages = structuredClone(notifications);
  const originalBookings = structuredClone(bookings);
  const first = await list();
  assert.deepEqual(first.map(item => [item.id, item.canProcessInCurrentContext]),
    [['unread', true], ['read', true], ['another', true], ['none', true], ['elsewhere', false]]);
  assert.deepEqual(await Promise.all([list(), list()]), [first, first]);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(notifications, originalMessages);
  assert.deepEqual(bookings, originalBookings);
  assert.equal(queries.length, 3);
  assert.ok(queries.every(sql => /^\s*SELECT[\s\S]*FROM venue_bookings/.test(sql)));
});
