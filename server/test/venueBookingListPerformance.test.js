'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const localeCopy = require('../src/locales/zh-CN/generated/modules/venue/routes/venueUser');

// 运行真实路由和快照解析，只替换数据库、身份与已授权的记录集合。
const queries = [];
let bookings = [];
let venues = [];
const venueRules = [
  ['v0', 'admin'], ['v0', 'direct'], ['v0', 'person'], ['v1', 'admin'], ['v2', 'direct', 0],
  ['v3', 'direct', 1, 'other'], ['v500', 'identity']
].map(([venue_id, rule_type, is_active = 1, org_id = 'org']) => ({ venue_id, rule_type, is_active, org_id }));
const policy = {
  id: 'p0', venue_id: 'v0', org_id: 'org', open_advance_mode: 'days', open_advance_days: 3, open_advance_minutes: 4320,
  deadline_advance_mode: 'duration', deadline_advance_days: null, deadline_advance_minutes: 45
};
const policies = [policy, { ...policy, id: 'other', venue_id: 'v3', org_id: 'other' },
  { ...policy, id: 'last', venue_id: 'v500', open_advance_mode: null, open_advance_days: null,
    open_advance_minutes: null, deadline_advance_minutes: 0 }];
const dbPath = require.resolve('../src/config/db');
require.cache[dbPath] = { loaded: true, exports: {
  async query(sql, params) {
    queries.push({ sql, params });
    if (/FROM venues /.test(sql)) return [venues];
    if (/FROM venue_booking_(rules|policies)/.test(sql)) {
      const batch = /venue_id IN/.test(sql);
      const org = batch ? params[0] : params[1];
      const ids = batch ? params.slice(1) : [params[0]];
      assert.equal(org, 'org');
      assert.match(sql, /org_id = \?/);
      assert.ok(ids.length > 0 && ids.length <= 500);
      const rules = sql.includes('venue_booking_rules');
      if (rules) assert.match(sql, /is_active = 1/);
      return [(rules ? venueRules : policies).filter(row =>
        row.org_id === org && ids.includes(row.venue_id) && (!rules || row.is_active))];
    }
    if (/FROM venue_bookings/.test(sql)) return [bookings];
    if (/FROM admin_info/.test(sql)) {
      assert.match(sql, /JOIN venue_bookings b ON b\.creator_admin_id = a\.id/);
      assert.match(sql, /b\.id IN \(\?\) AND b\.creator_type = 'admin'/);
      assert.match(sql, /AND \(a\.org_id = b\.creator_org_id\s+OR \(a\.org_id = '' AND a\.admin_level = 'super_admin'\)\s+OR b\.creator_org_id = ''\)/);
      const admins = new Map([
        ['admin', { name: 'Admin', org_id: 'org', admin_level: 'admin' }],
        ['other-admin', { name: 'Other admin', org_id: 'other', admin_level: 'admin' }],
        ['global', { name: 'Global', org_id: '', admin_level: 'super_admin' }],
        ['unscoped', { name: 'Unscoped', org_id: '', admin_level: 'admin' }]
      ]);
      return [bookings.flatMap(row => {
        const admin = admins.get(row.creator_admin_id);
        if (!params[0].includes(row.id) || !admin || row.creator_type !== 'admin') return [];
        if (row.creator_org_id && row.creator_org_id !== admin.org_id
          && !(admin.org_id === '' && admin.admin_level === 'super_admin')) return [];
        return [{ booking_id: row.id, name: admin.name }];
      })];
    }
    if (/FROM hr_info/.test(sql)) return [[
      { id: 'legacy', org_id: 'other', name: 'Legacy', department_id: 'd', identity_id: 'i', work_group_id: 'w' },
      { id: 'blank', org_id: 'org', name: '' },
      { id: 'approver', org_id: 'org', name: 'Approver' }
    ]];
    if (/FROM (departments|identities|work_groups)/.test(sql)) return [[]];
    throw new Error(sql);
  }
} };
const venue = '../src/modules/venue/';
require('../src/utils/orgContext').getCurrentOrgId = async () => 'org';
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user' } });
require('../src/core/services/authenticatedContext').getAuthenticatedContext = () => ({ personId: 'local' });
require('../src/core/services/authorizationReference').referenceFromRequest = req => req.unifiedAuthorization.reference;
require('../src/core/models/systemConfig').get = async () => ({ timezone: 8 });
require(venue + 'services/venueAssignmentContext').resolveCurrentActorAssignment = async () => ({ legacyHrId: 'mine' });
Object.assign(require(venue + 'services/venueViewerScope'), {
  resolveVenueViewerScope: async () => ({ orgs: new Set(['org']), hrIds: new Set(), adminIds: new Set() }),
  resolveVenueOrgNames: async () => ({ org: 'Current', other: 'Other' })
});
require(venue + 'models/venue').getById = async () => ({ id: 'v', is_active: 1, name: 'Hall' });
require(venue + 'models/venueOpenRule').getByVenueId = async () => [];
require(venue + 'models/venueActivityRule').getByVenueId = async () => [];
require(venue + 'models/venuePublicAuthorization').prepare = async org => {
  assert.equal(org, 'org');
  return {
    schedule() {}, booking: item => item.id !== 'hidden',
    venue: item => item.id === 'v4' ? null : item.id === 'v1' ? { ...item, description: undefined } : item
  };
};
Object.assign(require(venue + 'models/venueBookingAuthorization'), {
  list: async () => bookings.filter(row => row.id !== 'hidden'),
  ownedRead: async (org, reference, rows) => rows
});
const user = require(venue + 'routes/venueUser');
const admin = require(venue + 'routes/venueAdmin');

async function call(router, path, body = {}) {
  queries.length = 0;
  const handler = router.stack.find(item => item.route?.path === '/' + path).route.stack[0].handle;
  const request = { body, unifiedAuthorization: { reference: { organizationId: 'org' } } };
  let response;
  await handler(request, { json(value) { response = value; } });
  assert.equal(response.status, 'success', response.message);
  return response;
}

const base = {
  venue_id: 'v', venue_name: 'Hall', status: 'approved', creator_type: 'user',
  creator_org_id: 'org', approval_org_id: 'org',
  time_start: '2026-12-20 01:00:00', time_end: '2026-12-20 02:00:00'
};
const snapshot = JSON.stringify({
  personName: 'Historical', organizationId: 'org', departmentId: 'd', identityId: 'i', assignmentId: 'a',
  departmentName: 'Department', identityName: 'Identity', workGroupName: 'Group'
});

for (const size of [0, 5, 500, 501]) {
  test('场地列表按组织批量取规则和窗口，保留顺序、字段范围及无规则默认值 ' + size, async t => {
    venues = Array.from({ length: size }, (_, index) => ({ id: 'v' + index, name: 'Hall ' + index, description: 'Info' }));
    const result = await call(user, 'listVenuesForBooking');
    const fromRow = require(venue + 'services/venueBookingWindow').fromRow;
    const expected = venues.filter(row => row.id !== 'v4').map(row => {
      const rules = venueRules.filter(rule => rule.org_id === 'org' && rule.venue_id === row.id && rule.is_active);
      const window = policies.find(item => item.org_id === 'org' && item.venue_id === row.id);
      return { ...row, location: undefined, imageUrl: undefined, description: row.id === 'v1' ? undefined : row.description,
        approvalType: !rules.length ? 'admin' : rules.some(rule => rule.rule_type === 'direct') ? 'direct' : 'approval',
        bookingWindow: fromRow(window) };
    });
    assert.deepEqual(result.venues, expected);
    t.diagnostic('场地数 ' + size + '，规则与窗口查询 ' + (queries.length - 1) + ' 次');
    assert.equal(queries.length, 1 + 2 * Math.ceil(size / 500));
  });
}

test('我的借用按原顺序返回各自固化的步骤，申请编号读取次数线性增长', async t => {
  const size = 1000;
  let reads = 0;
  bookings = Array.from({ length: size }, (_, index) => ({
    ...base, get id() { reads += 1; return 'id-' + index; },
    approval_flow_id: 'flow', approval_total_steps: 2, approval_current_step: 1,
    approval_flow_snapshot_json: JSON.stringify({ schemaVersion: 1, organizationId: 'org',
      flows: [{ id: 'flow', steps: [
        { id: 'a', name: 'step-' + index, approval_mode: 'admin_any' },
        { id: 'b', name: 'next', sort_order: 5, approval_mode: 'admin_any' }
      ] }] }),
    approval_snapshots_json: JSON.stringify([{ approverHrId: 'approver', approverName: index ? '' : 'Original' }])
  }));
  const result = await call(user, 'listMyVenueBookings');
  assert.equal(result.bookings.length, size);
  for (const [index, item] of result.bookings.entries()) {
    assert.equal(item.id, 'id-' + index);
    assert.equal(item.approvalProgress.snapshots[0].approverName, index ? 'Approver' : 'Original');
    assert.deepEqual(item.approvalProgress.flowSteps.map(step => [step.stepIndex, step.sortOrder, step.name]),
      [[0, 1, 'step-' + index], [1, 5, 'next']]);
  }
  t.diagnostic('申请数 ' + size + '，原申请编号读取 ' + reads + ' 次');
  assert.ok(reads <= size * 5);
  assert.equal(queries.length, 2);
  assert.doesNotMatch(queries[0].sql, /JOIN (departments|identities|work_groups)/);
});

test('我的借用保留无流程、缺少快照、旧姓名和独立操作权限', async () => {
  bookings = [
    { ...base, id: 'direct', authorizationCanCancel: false, user_name: 'Legacy' },
    { ...base, id: 'missing', authorizationCanEnd: false, status: 'rejected', approval_flow_id: 'f',
      approval_total_steps: 2, approval_current_step: -1, approval_reject_step: 1, approval_snapshots_json: '[]' }
  ];
  const { bookings: [direct, missing] } = await call(user, 'listMyVenueBookings');
  assert.equal(direct.approvalProgress, null);
  assert.equal(direct.userName, 'Legacy');
  assert.deepEqual([direct.canCancel, direct.canEnd, missing.canCancel, missing.canEnd], [false, true, true, false]);
  assert.deepEqual(missing.approvalProgress, {
    flowId: 'f', currentStep: -1, totalSteps: 2, isApproved: false, isRejected: true,
    rejectStep: 1, snapshots: [], flowSteps: [], flowSnapshotAvailable: false
  });
  assert.equal(queries.length, 1);
});

test('我的借用和管理列表逐条还原同一审批进度，兼容缺失及旧版快照', async () => {
  const definition = JSON.stringify({ schemaVersion: 1, organizationId: 'org',
    flows: [{ id: 'f', steps: [{ id: 'one', name: 'saved', approval_mode: 'admin_any' }] }] });
  bookings = [null, '', 'not-json', 'null', '[{"approverHrId":"approver","approverName":"Stored"}]']
    .map((raw, i) => ({ ...base, id: 'row-' + i, approval_flow_id: 'f', approval_total_steps: 1,
      approval_current_step: 1, approval_snapshots_json: raw, approval_flow_snapshot_json: definition }));
  bookings.push({ ...base, id: 'none' });
  const mine = (await call(user, 'listMyVenueBookings')).bookings.map(row => row.approvalProgress);
  const managed = (await call(admin, 'listAllVenueBookings')).bookings.map(row => row.approvalProgress);
  assert.deepEqual(managed, mine);
  assert.deepEqual(mine.slice(0, 4).map(item => item.snapshots), [[], [], [], null]);
  assert.equal(mine[4].snapshots[0].approverName, 'Stored');
  assert.equal(mine[4].flowSteps[0].name, 'saved');
  assert.equal(mine[4].isApproved, true);
  assert.equal(mine[5], null);
});

for (const [router, path] of [[user, 'getVenueSchedule'], [admin, 'listAllVenueBookings']]) {
  test(path + ' 保留历史、跨组织、管理员与匿名占用的展示，只查缺失姓名', async t => {
    bookings = [
      { ...base, id: 'saved', user_hr_id: 'saved', creator_context_snapshot: snapshot },
      { ...base, id: 'cross', user_hr_id: 'legacy', creator_org_id: 'other' },
      { ...base, id: 'old', user_hr_id: 'legacy', creator_org_id: '' },
      { ...base, id: 'admin', creator_type: 'admin', creator_admin_id: 'admin' },
      { ...base, id: 'blank', user_hr_id: 'blank' },
      { ...base, id: 'gone', user_hr_id: 'gone' },
      { ...base, id: 'hidden', user_hr_id: 'hidden' }
    ];
    const response = await call(router, path, { venueId: 'v', dateFrom: '2026-12-20' });
    const rows = response.bookings || response.dailySchedules[0].bookedSlots;
    if (router === user) assert.equal(rows[6].visibility, 'occupancy_only');
    else assert.equal(rows.length, 6);
    assert.deepEqual(rows.slice(0, 6).map(item => item.displayFacts.creatorName),
      ['Historical', 'Legacy', 'Legacy', 'Admin', '', '']);
    assert.deepEqual(rows.slice(0, 6).map(item => item.userName),
      ['Historical', 'Legacy', 'Legacy', 'Admin', localeCopy.copy_de00c3e48a, localeCopy.copy_e075eae47d]);
    assert.deepEqual(rows.slice(0, 6).map(item => item.creatorName), rows.slice(0, 6).map(item => item.userName));
    assert.deepEqual([rows[0].userDept, rows[0].userIdentity, rows[0].userWorkGroup], ['Department', 'Identity', 'Group']);
    assert.deepEqual([rows[1].userDept, rows[1].userIdentity, rows[1].userWorkGroup], ['', '', '']);
    const names = queries.filter(q => !/FROM venue_bookings/.test(q.sql));
    t.diagnostic('申请人补充查询 ' + names.length + ' 次');
    assert.equal(names.length, 2);
    const hr = names.find(q => q.sql.includes('FROM hr_info'));
    assert.doesNotMatch(hr.sql, /SELECT \*|student_id/);
    assert.deepEqual(hr.params.flat().sort(), ['blank', 'gone', 'legacy']);
  });

  test(path + ' 管理员按每条借用的创建组织补名，兼容全局超管和未记组织的历史单', async () => {
    bookings = [
      ['normal', 'admin', 'org'], ['wrong', 'other-admin', 'org'], ['cross', 'other-admin', 'other'],
      ['legacy', 'other-admin', ''], ['super', 'global', 'org'], ['invalid', 'unscoped', 'org'],
      ['hidden', 'admin', 'org']
    ].map(([id, creator_admin_id, creator_org_id]) => ({ ...base, id, creator_admin_id, creator_org_id, creator_type: 'admin' }));
    const response = await call(router, path, { venueId: 'v', dateFrom: '2026-12-20' });
    const rows = (response.bookings || response.dailySchedules[0].bookedSlots).slice(0, 6);
    const expected = ['Admin', '', 'Other admin', 'Other admin', 'Global', ''];
    assert.deepEqual(rows.map(row => row.displayFacts.creatorName), expected);
    assert.deepEqual(rows.map(row => row.creatorName), expected.map(name => name || localeCopy.copy_c01a9aef59));
    assert.deepEqual(rows.map(row => row.userName), rows.map(row => row.creatorName));
    const adminQueries = queries.filter(q => q.sql.includes('FROM admin_info'));
    assert.equal(adminQueries.length, 1);
    assert.deepEqual(adminQueries[0].params, [['normal', 'wrong', 'cross', 'legacy', 'super', 'invalid']]);
  });

  test(path + ' 已保存姓名的历史申请无需再查当前人员资料', async () => {
    bookings = Array.from({ length: 200 }, (_, i) => ({
      ...base, id: 'booking-' + i, user_hr_id: 'member-' + i, creator_context_snapshot: snapshot
    }));
    const response = await call(router, path, { venueId: 'v', dateFrom: '2026-12-20' });
    const rows = response.bookings || response.dailySchedules[0].bookedSlots;
    assert.equal(rows.length, 200);
    assert.ok(rows.every(row => row.userName === 'Historical' && row.userDept === 'Department'));
    assert.equal(queries.filter(q => !/FROM venue_bookings/.test(q.sql)).length, 0);
  });
}
