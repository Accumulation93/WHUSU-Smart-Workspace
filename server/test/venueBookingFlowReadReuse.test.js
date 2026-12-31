'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const venue = '../src/modules/venue/';
let rows;
const pool = {
  async query(sql, args) {
    if (/FROM venue_bookings b/.test(sql)) return [rows];
    if (/SELECT org_id, id, name FROM hr_info WHERE \(org_id, id\) IN/.test(sql)) {
      assert.deepEqual(args, [[['org', 'first']]]);
      return [[{ org_id: 'org', id: 'first', name: 'Current' }]];
    }
    throw new Error(sql);
  }
};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const context = require(venue + 'services/venueAssignmentContext');
function reviewer(key) {
  const assignment = { organizationId: 'org', personId: 'reviewer', legacyHrId: 'hr',
    assignmentId: key, departmentId: 'dept', identityCategoryId: 'identity' };
  return { ...assignment, type: 'user', id: 'hr', contextId: 'ctx-' + key, assignment };
}
const current = reviewer('second');
require('../src/utils/orgContext').getCurrentOrgId = async () => 'org';
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { ...current } });
require('../src/core/models/authorizationIdentity').loadActor = async () => current;
require('../src/core/services/authorizationReference').referenceFromRequest = () => ({ organizationId: 'org' });
require('../src/modules/audit/models/todoAuthorization').prepareRelated = async () => () => true;
context.resolveCurrentActorAssignment = async () => current.assignment;
context.listAccountWorkActors = async () => [reviewer('other'), current];
require(venue + 'services/venueViewerScope').resolveVenueOrgNames = async () => ({ org: 'Org' });
require(venue + 'models/venueBookingAuthorization').list = async () => rows;
const service = require(venue + 'services/venueApprovalMultiFlow');
const admin = require(venue + 'routes/venueAdmin');
const user = require(venue + 'routes/venueUser');

test('跨组织待办按审批组织与人员成对补查，保留已有姓名，缺少组织或引用不符时不补名', async t => {
  const { fillBookingApproverNames } = require(venue + 'models/venueBooking');
  const calls = [];
  t.mock.method(pool, 'query', async (sql, params) => {
    calls.push({ sql, params });
    return [[{ org_id: 'a', id: 'first', name: 'One' }, { org_id: 'b', id: 'second', name: 'Two' }]];
  });
  const saved = { approverHrId: 'first', approverName: 'Historical' };
  const orphan = { approverHrId: 'first' };
  const first = { approverHrId: 'first' };
  const second = { approverHrId: 'second' };
  const wrongOrg = { approverHrId: 'second' };
  await fillBookingApproverNames([{ approvalOrgId: 'a', snapshots: [saved] }, { snapshots: [orphan] }]);
  assert.equal(calls.length, 0);
  await fillBookingApproverNames([
    { approvalOrgId: 'a', approvalProgress: { snapshots: [first, saved, wrongOrg] } },
    { approvalOrgId: 'b', snapshots: [second] }, { snapshots: [orphan] }
  ]);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /WHERE \(org_id, id\) IN \(\?\)/);
  assert.deepEqual(calls[0].params, [[['a', 'first'], ['a', 'second'], ['b', 'second']]]);
  assert.deepEqual([first, second, saved, wrongOrg, orphan].map(item => item.approverName),
    ['One', 'Two', 'Historical', '', '']);
});

function booking(id, multi = false) {
  const flows = multi ? [{ id: 'alternate' }, { id: 'main' }] : [{ id: 'main' }];
  const selected = multi ? null : 'main';
  const step = key => ({ id: key, name: key, approval_mode: 'hr_rule',
    rules: [{ id: 'rule-' + key, assignment_id: key }] });
  const definition = service.buildFlowDefinitionSnapshot(flows, {
    alternate: [step('alternate')], main: [step('first'), step('second')]
  }, selected, 'org', { id: 'owner', name: 'Owner' });
  const state = service.buildInitialFlowState(flows, selected, []);
  const event = { stepIndex: 0, approverHrId: 'first', approverAssignmentId: 'first',
    approverPersonId: 'first', approverAdminGrantId: '' };
  state.flows.main.stepIndex = 1;
  state.flows.main.approvedSteps.push({ ...event, approverType: 'user' });
  return { id, venue_id: 'venue', status: 'pending', user_hr_id: 'owner',
    approval_org_id: 'org', creator_org_id: 'org', creator_context_snapshot: JSON.stringify({
      personName: 'Owner', assignmentId: 'owner', departmentId: 'dept', identityCategoryId: 'identity'
    }), approval_flow_id: flows[0].id, approval_current_step: 1, approval_total_steps: 2,
    approval_flow_snapshot_json: JSON.stringify(definition), approval_flow_state_json: JSON.stringify(state),
    approval_snapshots_json: JSON.stringify([{ ...event, flowId: 'main', approverIdentityType: 'user', comment: id }]) };
}

async function list(path) {
  const router = path === 'listAllVenueBookings' ? admin : user;
  const handle = router.stack.find(layer => layer.route?.path === '/' + path).route.stack[0].handle;
  const req = { body: { status: 'pending' }, authAccount: { id: 'account' },
    unifiedAuthorization: { reference: { organizationId: 'org' } } };
  let result;
  await handle(req, { json(data) { result = data; } });
  assert.equal(result.status, 'success', result.message);
  return result.bookings || result.pending;
}

for (const path of ['listAllVenueBookings', 'listPendingVenueApprovals']) {
  test(path + ' 每条借用只解析一次流程定义和审批记录，仍逐个身份匹配并展示实际路线', async t => {
    rows = Array.from({ length: 40 }, (_, i) => booking('item-' + i, i % 2 === 1));
    const definitions = new Set(rows.map(row => row.approval_flow_snapshot_json));
    const events = new Set(rows.map(row => row.approval_snapshots_json));
    const states = new Set(rows.map(row => row.approval_flow_state_json));
    const history = [];
    let definitionReads = 0, stateReads = 0;
    const parse = JSON.parse;
    t.mock.method(JSON, 'parse', (raw, ...args) => {
      const parsed = parse(raw, ...args);
      if (definitions.has(raw)) definitionReads++;
      if (events.has(raw)) history.push(parsed);
      if (states.has(raw)) stateReads++;
      return parsed;
    });
    const result = await list(path);
    assert.equal(result.length, rows.length);
    for (const item of result) {
      const progress = item.approvalProgress || item;
      assert.equal(progress.flowId || item.currentFlowId, 'main');
      assert.deepEqual(progress.flowSteps.map(step => step.name), ['first', 'second']);
      assert.equal(progress.snapshots[0].comment, item.id);
      assert.equal(progress.snapshots[0].approverName, 'Current');
      if (item.approvalProgress) assert.equal(item.userCanApprove, true);
      else assert.deepEqual(item.requiredWorkContexts.map(entry => entry.assignmentId), ['second']);
    }
    assert.equal(definitionReads, rows.length);
    assert.equal(history.length, rows.length);
    assert.equal(stateReads, rows.length * (path === 'listAllVenueBookings' ? 1 : 2));
    assert.ok(history.every(events => !Object.hasOwn(events[0], 'approverName')));
  });
}

test('同一借用在下一次读取和实际审批时重新校验，旧数据仍按原格式展示', async () => {
  const row = booking('saved');
  rows = [row];
  assert.equal((await list('listAllVenueBookings'))[0].userCanApprove, true);
  for (const raw of ['null', 'invalid', '[]', null]) {
    row.approval_snapshots_json = raw;
    const [item] = await list('listAllVenueBookings');
    assert.equal(item.userCanApprove, false);
    assert.equal(item.approvalBlockedReason, service.REASONS.FLOW_SNAPSHOT_MISSING);
    assert.deepEqual(item.approvalProgress, service.bookingListProgress(row));
    assert.deepEqual(await list('listPendingVenueApprovals'), []);
    const result = await service.prepareApproval(row, current, '', [], 'org', 'main');
    assert.equal(result.reason, service.REASONS.FLOW_SNAPSHOT_MISSING);
  }
});

test('同一编号的不同借用行按自己的流程读取，组织不匹配时没有对应步骤', () => {
  const reads = new WeakMap();
  const a = booking('saved'), b = booking('saved');
  b.approval_flow_snapshot_json = null;
  assert.equal(service.getSnapshotFlowSteps(a, 'org', 'main', reads).length, 2);
  assert.deepEqual(service.getSnapshotFlowSteps(a, 'second-org', 'main', reads), []);
  assert.equal(service.getSnapshotFlowSteps(a, 'org', 'main', reads).length, 2);
  assert.deepEqual(service.getSnapshotFlowSteps(b, 'org', 'main', reads), []);
});

test('历史借用缺少单独的状态字段时，每个身份从同一份记录重建自己的流程状态', async t => {
  const row = booking('older');
  row.approval_flow_state_json = null;
  rows = [row];
  const parse = JSON.parse;
  let reads = 0;
  t.mock.method(JSON, 'parse', (value, ...args) => {
    if (value === row.approval_snapshots_json) reads++;
    return parse(value, ...args);
  });
  const [item] = await list('listPendingVenueApprovals');
  assert.equal(item.approvalCurrentStep, 1);
  assert.deepEqual(item.requiredWorkContexts.map(entry => entry.assignmentId), ['second']);
  assert.equal(reads, 1);
});
