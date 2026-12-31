'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const venue = '../src/modules/venue/';
const actor = { type: 'user', id: 'viewer', legacyHrId: 'viewer', personId: 'reader',
  contextId: 'ctx', assignmentId: 'current', organizationId: 'org', assignmentKind: 'staff' };
const reference = { organizationId: 'org' };
const queries = [];
const actions = [];
let rows;

// 按真实查询的列名组装结果，避免将全行返给模型而掩盖漏选字段。
const pool = {
  withTransaction: work => work(pool),
  async query(sql, params) {
    assert.match(sql, /FROM venue_bookings vb/);
    const select = sql.split('FROM venue_bookings')[0].trim().slice(7);
    const fields = select.split(',').map(column => {
      const match = column.trim().match(/^(?:vb|v|h)\.(\w+)(?: AS (\w+))?$/);
      assert.ok(match, column);
      return match[2] || match[1];
    });
    queries.push({ sql, params, fields });
    return [rows.map(row => Object.fromEntries(fields.map(key => [key, row[key]])))];
  }
};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require('../src/utils/orgContext').getCurrentOrgId = async () => 'org';
require('../src/core/models/systemConfig').get = async () => ({ timezone: 8 });
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { ...actor } });
require('../src/core/services/authenticatedContext').getAuthenticatedContext = () => actor;
require('../src/core/services/authorizationReference').referenceFromRequest = () => reference;
require('../src/core/models/authorizationIdentity').loadActor = async () => actor;
require('../src/core/services/authorizationSession').createAuthorizationSession = async () => ({
  mode: 'enforced',
  check({ capability, resource }) {
    actions.push({ capability, resource });
    return { allowed: capability !== 'venue.bookings.cancel' && capability !== 'venue.bookings.delete' };
  },
  project: row => row
});
require('../src/modules/audit/services/directApprovalActor').resolve = async () =>
  ({ adminLevel: 'super_admin', assignment: actor });
require(venue + 'services/venueAssignmentContext').resolveCurrentActorAssignment = async () => actor;
Object.assign(require(venue + 'services/venueViewerScope'), {
  resolveVenueViewerScope: async () => ({ orgs: new Set(['org']), hrIds: new Set(), adminIds: new Set() }),
  resolveVenueOrgNames: async () => ({ org: 'Org' })
});
require(venue + 'models/venue').getById = async () => ({ id: 'v', is_active: 1, name: 'Hall' });
require(venue + 'models/venueActivityRule').getByVenueId = async () => [];
require(venue + 'models/venueOpenRule').getByVenueId = async () => [];
const user = require(venue + 'routes/venueUser');
const admin = require(venue + 'routes/venueAdmin');
const flow = require(venue + 'services/venueApprovalMultiFlow');
const bookingAccess = require(venue + 'models/venueBookingAuthorization');
const definition = flow.buildFlowDefinitionSnapshot([{ id: 'f', name: 'Review' }], {
  f: [{ id: 'step', name: 'Saved step', approval_mode: 'hr_rule', rules: [{ id: 'r', assignment_id: 'current' }] }]
}, 'f', 'org', { id: 'old', name: 'Owner' });
const state = flow.buildInitialFlowState([{ id: 'f' }], 'f', []);
const snapshot = JSON.stringify({ organizationId: 'org', personId: 'owner', assignmentId: 'a', assignmentKind: 'staff',
  departmentId: 'd', identityCategoryId: 'i', personName: 'Owner', departmentName: 'Saved', identityCategoryName: 'Member' });
function booking(id) {
  return { id, venue_id: 'v', venue_name: 'Hall', venue_location: 'Room', creator_person_id: 'owner',
    creator_assignment_id: 'a', creator_type: 'user', creator_org_id: 'org', approval_org_id: 'org',
    user_hr_id: 'old', user_name: 'Current', creator_context_snapshot: snapshot,
    title: 'Event', description: 'Text', status: 'approved',
    time_start: '2026-12-01 15:59:00', time_end: '2026-12-01 16:01:01', created_at: '2026-11-20 09:00:00',
    approval_flow_id: 'f', approval_flow_snapshot_json: JSON.stringify(definition), approval_total_steps: 1,
    approval_snapshots_json: '[{"approverHrId":"approver","approverName":"Historical"}]',
    approval_current_step: 1, approver_hr_id: 'approver', approval_comment: 'Approved' };
}

async function call(method, body = {}, authContext) {
  actions.length = queries.length = 0;
  const router = method === 'listAllVenueBookings' ? admin : user;
  const handle = router.stack.find(layer => layer.route?.path === '/' + method).route.stack[0].handle;
  let result;
  await handle({ body, authContext, unifiedAuthorization: { reference } }, { json(value) { result = value; } });
  assert.equal(result.status, 'success', result.message);
  assert.equal(queries.length, 1);
  const fields = queries[0].fields;
  assert.equal(fields.includes('approval_flow_state_json'), method === 'listAllVenueBookings');
  assert.ok(!fields.includes('approver_context_snapshot'));
  return result;
}

for (const method of ['listMyVenueBookings', 'listAllVenueBookings']) {
  test(method + ' 每份申请只解读一次历史资源、一次展示资料，各操作保留独立结论', async t => {
    rows = Array.from({ length: 200 }, (_, i) => booking('b' + i));
    let reads = 0;
    const parse = JSON.parse;
    t.mock.method(JSON, 'parse', (raw, ...args) => {
      if (raw === snapshot) reads++;
      return parse(raw, ...args);
    });
    const { bookings } = await call(method);
    assert.equal(reads, rows.length * 2);
    assert.equal(actions.length, rows.length * 3);
    assert.deepEqual(bookings.map(item => item.id), rows.map(row => row.id));
    const mine = method === 'listMyVenueBookings';
    const expected = mine ? ['read', 'cancel', 'update'] : ['read', 'delete', 'approve'];
    assert.deepEqual(actions.filter(item => item.resource.id === 'b0').map(item => item.capability),
      expected.map(name => 'venue.bookings.' + name));
    assert.ok(actions.every(item => item.resource.assignment.id === 'a'));
    assert.ok(bookings.every(item => item.userName === 'Owner' && item.userDept === 'Saved'
      && item.approvalProgress.snapshots[0].approverName === 'Historical'
      && item.approvalProgress.flowSteps[0].name === 'Saved step'
      && (mine ? !item.canCancel && item.canEnd : !item.adminCanDelete)));
  });
}

test('管理员按本人任职查看旧单，缺失流程和无效申请资料沿用旧显示', async () => {
  rows = [{ ...booking('old'), creator_context_snapshot: '{', approval_flow_snapshot_json: null }];
  const result = await call('listMyVenueBookings', {}, { role: 'admin', adminLevel: 'super_admin' });
  assert.deepEqual(queries[0].params, ['org', 'reader', 'current']);
  assert.equal(result.bookings[0].approvalProgress.flowSnapshotAvailable, false);
  assert.equal(result.bookings[0].creatorAssignmentId, '');
  assert.ok(actions.every(item => !item.resource.assignment));
});

test('管理端待审保留运行中的流程状态与审批步骤', async () => {
  rows = [{ ...booking('pending'), status: 'pending', approval_flow_state_json: JSON.stringify(state),
    approval_current_step: 0, approval_snapshots_json: '[]' }];
  const { bookings: [item] } = await call('listAllVenueBookings', { venueId: 'v', status: 'pending' });
  assert.deepEqual(queries[0].params, ['org', 'v', 'pending']);
  assert.equal(item.userCanApprove, true);
  assert.equal(item.approvalProgress.flowSteps[0].name, 'Saved step');
});

test('日程保留跨日秒级原始时刻、审批人及说明', async () => {
  rows = [booking('cross')];
  const result = await call('getVenueSchedule', { venueId: 'v', dateFrom: '2026-12-01', dateTo: '2026-12-02' });
  const slots = result.dailySchedules.flatMap(day => day.bookedSlots);
  assert.deepEqual(slots.map(s => [s.timeStart, s.timeEnd]), [['23:59', '24:00'], ['00:00', '00:02']]);
  assert.ok(slots.every(s => s.timeEndInstant === '2026-12-01T16:01:01.000Z'
    && s.approverHrId === 'approver' && s.approvalComment === 'Approved' && s.userName === 'Owner'));
});

test('审批历史继续按两类资源分别判断并保留原始详情对象', async () => {
  actions.length = 0;
  const item = booking('history');
  const [value] = await bookingAccess.relatedRead('org', reference, [item]);
  assert.equal(value, item);
  assert.deepEqual(actions.map(a => [a.capability, a.resource.type]), [
    ['venue.bookings.read', 'venue.bookings'], ['venue.approvalHistory.read', 'venue.approvalHistory']
  ]);
});
