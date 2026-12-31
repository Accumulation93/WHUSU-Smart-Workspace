'use strict';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const root = '../src/modules/venue/';
const requestWork = require('../src/utils/requestWork');
let rows, current, counts, available;

// 保留真实的当前成员、任职、审批规则、流程快照和列表路由。只用内存行模拟数据库。
const pool = {
  withTransaction: work => work(pool),
  async getConnection() {
    counts.leased++;
    counts.acquired++;
    return { query: pool.query, async beginTransaction() {}, async rollback() { counts.rolledBack++; },
      async commit() { counts.committed++; }, release() { counts.leased--; } };
  },
  async query(sql, params) {
    if (this === pool && counts.leased) counts.nestedQueries++;
    if (/FROM venue_bookings vb/.test(sql)) {
      if (/FOR UPDATE/.test(sql)) {
        counts.locked++;
        return [rows.filter(row => row.id === params[0])];
      }
      return [rows];
    }
    if (/FROM hr_info h/.test(sql)) {
      assert.deepEqual(params, ['hr', 'org']);
      counts.members++;
      return [[{ id: 'hr', org_id: 'org', name: 'Reviewer' }]];
    }
    if (/FROM membership_assignments ma/.test(sql)) {
      if (params.length === 1) {
        assert.deepEqual(params, ['org']);
        counts.candidateReads++;
        return [[member('b')]];
      }
      assert.deepEqual(params, [current.assignmentId, 'org']);
      counts.assignments++;
      return [available ? [current] : []];
    }
    if (/FROM venue_booking_rules/.test(sql)) {
      counts.rules++;
      assert.equal(params[1], 'org');
      return [[{ rule_type: 'person', approver_hr_id: 'hr', approver_assignment_id: params[0] }]];
    }
    throw new Error(sql);
  }
};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require('../src/utils/orgContext').getCurrentOrgId = async () => 'org';
require('../src/core/models/authorizationIdentity').loadActor = async () => current;
require('../src/core/models/unifiedIdentity').lockActiveBusinessSubjects = async () => {};
require('../src/core/services/authorizationSession').createAuthorizationSession = async () => ({
  mode: 'enforced',
  check({ capability, resource }) {
    return { allowed: capability !== 'venue.bookings.approve' || resource.id !== 'read-only' };
  }
});
require(root + 'services/venueViewerScope').resolveVenueOrgNames = async () => ({ org: 'Org' });
Object.assign(require(root + 'utils/venueNotificationHelper'), {
  createVenueBookingStatusNotification: async () => {},
  clearPendingAfterCommit: async () => { counts.leasedAtCleanup = counts.leased; }
});
const flow = require(root + 'services/venueApprovalMultiFlow');
const bookingModel = require(root + 'models/venueBooking');
const admin = require(root + 'routes/venueAdmin');
const approval = require(root + 'routes/venueApprovalAdmin');
const user = require(root + 'routes/venueUser');

function member(assignmentId) {
  return { role: 'user', contextId: 'context-' + assignmentId, organizationId: 'org', personId: 'reviewer',
    legacyHrId: 'hr', membershipId: 'member', assignmentId, assignmentKind: 'staff',
    name: 'Reviewer', departmentId: 'dept', identityCategoryId: 'identity' };
}

function booking(id, assignmentId, legacy = false) {
  const row = {
    id, venue_id: assignmentId, venue_name: 'Room', creator_type: 'user',
    creator_org_id: 'org', approval_org_id: 'org', user_hr_id: 'owner', status: 'pending',
    time_start: '2099-12-31 08:00:00', time_end: '2099-12-31 09:00:00',
    creator_context_snapshot: JSON.stringify({ assignmentId: 'owner-job', organizationId: 'org',
      personName: 'Owner', departmentId: 'dept', identityCategoryId: 'identity' })
  };
  if (legacy) return row;
  const definition = flow.buildFlowDefinitionSnapshot([{ id: 'f', name: 'Review' }], {
    f: [{ id: 'step', name: 'Review', approval_mode: 'hr_rule',
      rules: [{ id: 'r', assignment_id: assignmentId, legacy_hr_id: 'hr' }] }]
  }, 'f', 'org', { id: 'owner', name: 'Owner' });
  return { ...row, approval_flow_id: 'f', approval_current_step: 0, approval_total_steps: 1,
    approval_flow_snapshot_json: JSON.stringify(definition), approval_snapshots_json: '[]',
    approval_flow_state_json: JSON.stringify(flow.buildInitialFlowState([{ id: 'f' }], 'f', [])) };
}

function resetCounts() {
  counts = { members: 0, assignments: 0, rules: 0, locked: 0, committed: 0, rolledBack: 0,
    acquired: 0, leased: 0, nestedQueries: 0, candidateReads: 0 };
}
beforeEach(() => { rows = []; current = member('a'); available = true; resetCounts(); });

async function invoke(path, body = {}) {
  resetCounts();
  const router = path === 'createVenueBooking' ? user : path.endsWith('Step') ? approval : admin;
  const handle = router.stack.find(item => item.route?.path === '/' + path).route.stack[0].handle;
  const req = { body, authAccount: { id: 'account', personId: current.personId }, authSession: { id: 'session' },
    authContext: { ...current }, unifiedAuthorization: { reference: { organizationId: 'org', contextId: current.contextId } } };
  let result;
  await requestWork.run(async () => {
    requestWork.getState().readOnly = path === 'listAllVenueBookings';
    await handle(req, { status() { return this; }, json(data) { result = data; } });
  });
  assert.ok(result);
  assert.equal(counts.leased, 0, path);
  return result;
}

test('场地申请前置校验不占事务连接', async () => {
  const result = await invoke('createVenueBooking', { title: '缺少时段的申请' });
  assert.equal(result.status, 'invalid_params', result.message);
  assert.deepEqual([counts.members, counts.assignments, counts.acquired], [1, 1, 0]);
});

test('多步审批用同一事务读取任职和下一步候选人，释放连接后再清理待办', async t => {
  const row = booking('review', 'a');
  row.approval_total_steps = 2;
  row.approval_flow_snapshot_json = JSON.stringify(flow.buildFlowDefinitionSnapshot([{ id: 'f' }], {
    f: ['a', 'b'].map(key => ({ id: 'step-' + key, name: key, approval_mode: 'hr_rule',
      rules: [{ id: 'rule-' + key, assignment_id: key }] }))
  }, 'f', 'org', { id: 'owner', name: 'Owner' }));
  rows = [row];
  t.mock.method(bookingModel, 'updateStatus', async () => {});
  t.mock.method(bookingModel, 'updateApprovalFlowState', async () => {});
  const response = await invoke('approveVenueBookingStep', { id: row.id, flowId: 'f', expectedStepIndex: 0 });
  assert.equal(response.status, 'success', response.message);
  assert.equal(response.completed, false);
  assert.equal(response.candidateMissing, false);
  assert.deepEqual([counts.acquired, counts.locked, counts.assignments, counts.candidateReads, counts.committed],
    [1, 1, 1, 1, 1]);
  assert.deepEqual([counts.nestedQueries, counts.leasedAtCleanup], [0, 0]);
});

async function list() {
  const result = await invoke('listAllVenueBookings');
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(result.bookings.map(item => item.id), rows.map(item => item.id));
  return result.bookings.map(item => item.userCanApprove);
}

test('同一组织 200 条待审只读取一次当前成员和任职，仍逐条核对指定的审核人', async t => {
  rows = Array.from({ length: 200 }, (_, i) => booking('item-' + i, i % 2 ? 'b' : 'a'));
  assert.deepEqual(await list(), rows.map((_, i) => i % 2 === 0));
  t.diagnostic('成员查询 ' + counts.members + ' 次，任职查询 ' + counts.assignments + ' 次');
  assert.deepEqual([counts.members, counts.assignments], [1, 1]);
});

test('同一成员切换任职或任职恢复后，新请求按新角色判断，旧规则与流程各自匹配', async () => {
  rows = [booking('a', 'a'), booking('b', 'b'), booking('old-a', 'a', true), booking('old-b', 'b', true),
    booking('read-only', 'a'), { ...booking('other', 'a'), approval_org_id: 'other' }];
  for (const [job, active, left, right] of [['a', true, true, false], ['b', true, false, true],
    ['b', false, false, false], ['b', true, false, true]]) {
    current = member(job);
    available = active;
    assert.deepEqual(await list(), [left, right, left, right, false, false]);
    assert.deepEqual([counts.members, counts.assignments], [1, 1]);
  }
});

test('同一账号在成员与管理员身份之间切换，各自匹配对应的审批步骤', async () => {
  const adminStep = booking('admin', 'a');
  adminStep.approval_flow_snapshot_json = JSON.stringify(flow.buildFlowDefinitionSnapshot([{ id: 'f' }], {
    f: [{ id: 'admin-step', name: 'Admin', approval_mode: 'admin_any' }]
  }, 'f', 'org', { id: 'owner', name: 'Owner' }));
  rows = [booking('member', 'a'), adminStep];
  assert.deepEqual(await list(), [true, false]);
  current = { role: 'admin', contextId: 'admin-cx', personId: 'reviewer', organizationId: 'org',
    adminLevel: 'super_admin', adminGrantId: 'admin-grant', name: 'Reviewer' };
  assert.deepEqual(await list(), [false, true]);
  assert.deepEqual([counts.members, counts.assignments], [0, 0]);
  current = member('a');
  assert.deepEqual(await list(), [true, false]);
  assert.deepEqual([counts.members, counts.assignments], [1, 1]);
});

test('已审批和其他组织待审批只展示记录，不为它们读取当前成员任职', async () => {
  rows = [{ ...booking('approved', 'a'), status: 'approved' },
    { ...booking('other', 'a'), approval_org_id: 'other' },
    { ...booking('other-old', 'a', true), approval_org_id: 'other' }];
  assert.deepEqual(await list(), [undefined, false, false]);
  assert.deepEqual([counts.members, counts.assignments, counts.rules], [0, 0, 0]);
});

test('真正提交时按锁定的申请重新读取任职，离任后不沿用列表结果，恢复后正常通过', async t => {
  rows = [booking('review', 'a')];
  assert.deepEqual(await list(), [true]);
  const body = { id: 'review', flowId: 'f', expectedStepIndex: 0, comment: 'OK', nextApproverAssignmentIds: [] };
  available = false;
  const unavailable = await invoke('approveVenueBookingStep', body);
  assert.equal(unavailable.status, 'forbidden');
  assert.deepEqual([counts.locked, counts.members, counts.assignments, counts.rolledBack], [1, 1, 1, 1]);
  available = true;
  t.mock.method(bookingModel, 'findConflict', async () => null);
  t.mock.method(bookingModel, 'updateStatus', async (id, status) => {
    assert.equal(id, rows[0].id);
    rows[0].status = status;
  });
  t.mock.method(bookingModel, 'updateApprovalFlowState', async (id, value) => {
    assert.equal(id, rows[0].id);
    rows[0].approval_current_step = value.currentStep;
    rows[0].approval_snapshots_json = value.snapshotsJson;
  });
  const completed = await invoke('approveVenueBookingStep', body);
  assert.equal(completed.status, 'success', completed.message);
  assert.equal(completed.bookingStatus, 'approved');
  assert.deepEqual([counts.locked, counts.members, counts.assignments, counts.committed], [1, 1, 1, 1]);
  assert.deepEqual([counts.nestedQueries, counts.leasedAtCleanup], [0, 0]);
  const [saved] = (await invoke('listAllVenueBookings')).bookings;
  assert.equal(saved.status, 'approved');
  assert.equal(saved.approvalProgress.snapshots[0].approverAssignmentId, 'a');
});

test('旧申请的通过和驳回也在操作时重新读取任职', async () => {
  rows = [booking('legacy', 'a', true)];
  assert.deepEqual(await list(), [true]);
  available = false;
  for (const path of ['approveVenueBooking', 'rejectVenueBooking']) {
    const result = await invoke(path, { id: 'legacy', comment: 'OK' });
    assert.equal(result.status, 'forbidden');
    assert.deepEqual([counts.locked, counts.members, counts.assignments, counts.rolledBack], [1, 1, 1, 1]);
    assert.equal(counts.nestedQueries, 0, path);
  }
});
