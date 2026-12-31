'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

// 直接调用场地读取路由，记录模型查询、时间转换和审批快照的解析次数。
const queries = [];
let rows = [];
const db = require.resolve('../src/config/db');
require.cache[db] = { loaded: true, exports: {
  async query(sql, params) {
    queries.push({ sql, params });
    if (/FROM venue_bookings/.test(sql)) return [rows];
    if (/FROM hr_info/.test(sql)) {
      if (params.flat(2).includes('lookup-failed')) throw new Error('lookup failed');
      return [[{ org_id: 'org', id: 'reviewer', name: 'Current' }, { org_id: 'org', id: 'other', name: 'Other' }]];
    }
    throw new Error(sql);
  }
} };
const venue = '../src/modules/venue/';
const viewer = { type: 'user', id: 'reviewer', personId: 'person', contextId: 'ctx', assignmentId: 'assignment' };
require('../src/utils/orgContext').getCurrentOrgId = async () => 'org';
require('../src/core/models/systemConfig').get = async () => ({ timezone: 8 });
require('../src/core/services/authenticatedContext').getAuthenticatedContext = () => viewer;
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: viewer });
require('../src/core/services/authorizationReference').referenceFromRequest = () => ({ organizationId: 'org' });
require(venue + 'services/venueAssignmentContext').resolveCurrentActorAssignment = async () => viewer;
Object.assign(require(venue + 'services/venueViewerScope'), {
  resolveVenueViewerScope: async () => ({ orgs: new Set(['org']), hrIds: new Set(), adminIds: new Set() }),
  resolveVenueOrgNames: async () => ({ org: 'Org' })
});
const visibilityChecks = [];
require(venue + 'models/venuePublicAuthorization').prepare = async () => ({
  schedule() {}, venue: row => row, booking(row) {
    visibilityChecks.push(row.id);
    return row.id !== 'occupied';
  }
});
Object.assign(require(venue + 'models/venueBookingAuthorization'), {
  relatedRead: async (_, __, records) => records,
  ownedRead: async (_, __, records) => records,
  list: async () => rows
});
require('../src/modules/audit/models/todoAuthorization').prepareRelated = async () => () => true;
require(venue + 'services/venueApprovalMultiFlow').evaluateWorkContextEligibility = async () => ({
  visible: true, canProcessInCurrentContext: true, eligible: [{ actor: viewer }],
  selected: { eligibility: { applicantHrInfo: { name: 'Owner' }, summary: { flowSummary: [], activeFlowIds: ['flow'] },
    matchedFlows: [{ flowId: 'flow' }] } }
});
require(venue + 'models/venue').getById = async () => ({ id: 'v', name: 'Hall', is_active: 1 });
require(venue + 'models/venueOpenRule').getByVenueId = async () => [];
require(venue + 'models/venueActivityRule').getByVenueId = async () => [];
const dateTime = require('../src/utils/dateTime');
const formatListTime = dateTime.formatListTime;
let timeCalls = 0;
dateTime.formatListTime = (...args) => {
  timeCalls++;
  return formatListTime(...args);
};
const userRouter = require(venue + 'routes/venueUser');
const adminRouter = require(venue + 'routes/venueAdmin');

async function call(path, body) {
  queries.length = 0;
  timeCalls = 0;
  visibilityChecks.length = 0;
  const router = path === 'listAllVenueBookings' ? adminRouter : userRouter;
  const handler = router.stack.find(item => item.route?.path === '/' + path).route.stack[0].handle;
  let response;
  await handler({ body, unifiedAuthorization: { reference: { organizationId: 'org' } } }, { json(value) { response = value; } });
  assert.equal(response.status, 'success', response.message);
  return response;
}

function booking(id, day, hour, name = 'Historical') {
  const event = { approverHrId: viewer.id, approverAssignmentId: viewer.assignmentId,
    approverContextId: viewer.contextId, approverPersonId: viewer.personId, approverIdentityType: 'user',
    flowId: 'flow', stepIndex: 0, approverName: name, comment: id };
  return {
    id, venue_id: 'v', venue_name: 'Hall', creator_org_id: 'org', approval_org_id: 'org', status: 'approved',
    creator_context_snapshot: JSON.stringify({ assignmentId: 'a', personName: 'Owner', organizationId: 'org',
      identityId: 'i', identityName: 'Member', departmentId: 'd', departmentName: 'Saved', workGroupName: 'Group' }),
    approval_flow_id: 'flow', approval_total_steps: 1, approval_current_step: 1,
    approval_snapshots_json: JSON.stringify([event]),
    time_start: '2026-12-' + day + ' 0' + hour + ':00:00', time_end: '2026-12-' + day + ' 0' + hour + ':59:00'
  };
}

for (const path of ['listMyVenueBookings', 'listPendingVenueApprovals', 'listAllVenueBookings']) {
  test(path + ' 按缺失姓名的审批人去重补查，保留同名和同一人不同时间的快照', async () => {
    async function snapshots(events) {
      rows = events.map((event, i) => ({
        ...booking('b' + i, 21, i),
        ...(path === 'listPendingVenueApprovals' ? { status: 'pending', approval_total_steps: 2 } : {}),
        approval_snapshots_json: JSON.stringify([event])
      }));
      const result = await call(path, {});
      return (result.bookings || result.pending).map(item => (item.approvalProgress || item).snapshots[0]);
    }
    const saved = [{ approverHrId: 'reviewer', approverName: 'Original' },
      { approverHrId: 'other', approverName: 'Original' }];
    const reads = () => queries.filter(q => q.sql.includes('FROM hr_info')).map(q => q.params.flat());
    assert.deepEqual(await snapshots(saved), saved);
    assert.deepEqual(reads(), []);
    const missing = [{ approverHrId: 'reviewer' }, { approverHrId: 'reviewer', approverName: '' },
      { approverHrId: 'gone' }, {}];
    const mixed = await snapshots([...saved, ...missing]);
    assert.deepEqual(mixed.map(row => row.approverName), ['Original', 'Original', 'Current', 'Current', '', '']);
    assert.deepEqual(reads(), [[['org', 'reviewer'], ['org', 'gone']]]);
    assert.deepEqual(await snapshots([{}]), [{}]);
    assert.deepEqual(await snapshots([...saved, {}]), [...saved, { approverName: '' }]);
    assert.deepEqual(reads(), []);
    const unavailable = [...saved, { approverHrId: 'lookup-failed' }];
    assert.deepEqual(await snapshots(unavailable), unavailable);
    assert.deepEqual(reads(), [[['org', 'lookup-failed']]]);
  });
}

for (const days of [1, 7]) {
  test(days + ' 日场地表只解析一次每份审批记录，快照已有姓名时不补查', async t => {
    rows = Array.from({ length: days * 6 }, (_, index) => booking('b' + index, 21 + Math.floor(index / 6), index % 6));
    const inputs = new Set(rows.map(row => row.approval_snapshots_json));
    let parses = 0;
    const parse = JSON.parse;
    t.mock.method(JSON, 'parse', (raw, ...args) => {
      if (inputs.has(raw)) parses += 1;
      return parse(raw, ...args);
    });
    const result = await call('getVenueSchedule', { venueId: 'v', dateFrom: '2026-12-21', dateTo: '2026-12-' + (20 + days) });
    const slots = result.dailySchedules.flatMap(day => day.bookedSlots);
    assert.deepEqual(slots.map(row => row.id), rows.map(row => row.id));
    assert.deepEqual(visibilityChecks, rows.map(row => row.id));
    assert.equal(timeCalls, 2 * rows.length);
    assert.ok(slots.every(row => row.approvalProgress.snapshots[0].approverName === 'Historical'
      && row.approvalProgress.snapshots[0].comment === row.id));
    const nameQueries = queries.filter(item => item.sql.includes('FROM hr_info'));
    t.diagnostic(rows.length + ' 条申请，快照解析 ' + parses + ' 次，补查 ' + nameQueries.length + ' 次');
    assert.equal(parses, rows.length);
    assert.equal(nameQueries.length, 0);
  });
}

test('跨周借用的完整起止时刻只换算一次，每天分别裁切并保留原始精度', async () => {
  rows = [{ ...booking('week', 21, 0), time_start: '2026-12-20 15:59:00', time_end: '2026-12-27 16:00:00' }];
  const result = await call('getVenueSchedule', { venueId: 'v', dateFrom: '2026-12-21', dateTo: '2026-12-27' });
  assert.equal(result.dailySchedules.length, 7);
  for (const day of result.dailySchedules) {
    assert.equal(day.bookedSlots.length, 1);
    const [slot] = day.bookedSlots;
    assert.deepEqual([slot.timeStart, slot.timeEnd], ['00:00', '24:00']);
    assert.deepEqual([slot.fullTimeStart, slot.fullTimeEnd], ['2026-12-20 23:59', '2026-12-28 00:00']);
    assert.deepEqual([slot.timeStartInstant, slot.timeEndInstant], ['2026-12-20T15:59:00.000Z', '2026-12-27T16:00:00.000Z']);
  }
  assert.equal(timeCalls, 2);
  assert.deepEqual(visibilityChecks, ['week']);
});

test('跨日旧单只补缺少的姓名，保留末分钟占用、流程空值和匿名时段', async () => {
  rows = [
    { ...booking('cross', 21, 1, ''), time_start: '2026-12-21 15:59:00', time_end: '2026-12-21 16:01:01' },
    { ...booking('empty', 22, 3), approval_snapshots_json: 'null' },
    { ...booking('occupied', 22, 4), approval_snapshots_json: '[{"approverHrId":"other"}]' },
    { ...booking('saved', 22, 5), approval_snapshots_json: '[{"approverHrId":"known","approverName":"Saved"}]' }
  ];
  const result = await call('getVenueSchedule', { venueId: 'v', dateFrom: '2026-12-21', dateTo: '2026-12-22' });
  const [first, next, empty, occupied, saved] = result.dailySchedules.flatMap(day => day.bookedSlots);
  assert.deepEqual([first.timeStart, first.timeEnd, next.timeStart, next.timeEnd], ['23:59', '24:00', '00:00', '00:02']);
  assert.equal(first.approvalProgress.snapshots[0].approverName, 'Current');
  assert.deepEqual(next.approvalProgress, first.approvalProgress);
  assert.deepEqual(empty.approvalProgress.snapshots, []);
  assert.equal(occupied.visibility, 'occupancy_only');
  assert.equal(occupied.approvalProgress, undefined);
  assert.equal(occupied.timeStartInstant, undefined);
  assert.deepEqual(visibilityChecks, rows.map(row => row.id));
  assert.equal(timeCalls, rows.length * 2 + 1);
  assert.equal(saved.approvalProgress.snapshots[0].approverName, 'Saved');
  assert.deepEqual(queries.filter(q => q.sql.includes('FROM hr_info')).map(q => q.params), [[[['org', 'reviewer']]]]);
});

test('历史详情优先取申请时的组织信息和审批人姓名，缺名时按审批组织补齐', async t => {
  for (const name of ['Historical', '  ']) {
    rows = [booking('record', 21, 0, name)];
    const { detail } = await call('getVenueApprovalHistoryDetail', { id: 'record' });
    assert.deepEqual([detail.userDept, detail.userIdentity, detail.userWorkGroup], ['Saved', 'Member', 'Group']);
    assert.equal(detail.approvalEvents[0].approverName, name.trim() || 'Current');
    assert.equal(detail.approvalEvents[0].isMine, true);
    t.diagnostic('详情查询 ' + queries.length + ' 次，关联 ' + (queries[0].sql.match(/JOIN /g) || []).length + ' 张表');
    assert.deepEqual(queries[0].params, ['record', 'org']);
    assert.match(queries[0].sql, /h\.org_id = b\.creator_org_id/);
    assert.doesNotMatch(queries[0].sql, /JOIN (departments|identities|work_groups)/);
    assert.deepEqual(queries.slice(1).map(q => q.params), name.trim() ? [] : [[['reviewer'], 'org']]);
  }
});
