'use strict';

// 仅向前端控制器和门户页面传入内存读取函数，不加载网络客户端或数据库。
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createManagementInsights } = require('../shared/managementInsights');
const { formatAbsoluteDate } = require('../shared/dateTimeFormat');
const copy = require('../shared/locales/zh-CN/workspaceInsights');

const AUDIT = 'listAllAuditSubmissions', VENUE = 'listAllVenueBookings';
const PEOPLE = 'getOrganizationPeopleOverview', ACTIVITIES = 'listAccessibleScoreActivities';
const LEGACY = 'listScoreActivities', RESULT = 'getScoreResults';
const AUDIT_READ = 'audit.submissions.read', VENUE_READ = 'venue.bookings.read';
const TODAY = '2027-01-02', FIRST = '2026-12-04';
const NO_VIEW = 'not-for-view';
const access = (...grants) => ({
  mode: 'enforced', contextId: 'ctx-a', role: 'user', organizationId: 'org-a', revision: 1,
  capabilities: Array.from(new Set([AUDIT_READ, VENUE_READ, ...grants])), grantedCapabilities: grants
});
const auditResult = submissions => ({ status: 'success', submissions });
const venueResult = bookings => ({ status: 'success', bookings });
const audit = (n, createdAt = '2027-01-01T16:00:00Z') => ({
  id: 'a-' + String(10000 - n).padStart(5, '0'), createdAt, type: n % 2 ? 'ad_hoc' : 'template',
  status: n % 2 ? 'withdrawn' : 'in_progress', title: NO_VIEW, submitterName: NO_VIEW
});
const venue = (n, timeStart = '2027-01-01T16:00:00Z', timeEnd) => ({
  id: 'v-' + n, venueId: 'room-' + n % 3, venueName: 'Room', venueLocation: n % 3 ? 'East' : 'West',
  timeStart, timeEnd: timeEnd || new Date(Date.parse(timeStart) + 3600000).toISOString(),
  visibility: 'details', title: NO_VIEW, userName: NO_VIEW, status: n % 2 ? 'approved' : 'cancelled'
});
const page = rows => ({ limit, offset }) => auditResult(rows.slice(offset, offset + limit));

// 仿照现有场地接口，按时间相交返回；最后一天包含到次日零点前。
function calendar(rows) {
  return ({ timeFrom, timeTo }) => {
    const start = Date.parse(timeFrom + 'T00:00:00+08:00');
    const end = Date.parse(timeTo + 'T00:00:00+08:00') + 86400000;
    return venueResult(rows.filter(row => Date.parse(row.timeEnd) > start && Date.parse(row.timeStart) < end)
      .sort((a, b) => Date.parse(b.timeStart) - Date.parse(a.timeStart) || b.id.localeCompare(a.id)).slice(0, 200));
  };
}

function fixture(t, handlers, create = createManagementInsights) {
  const calls = [], states = [{ visible: false, model: null, busy: false, errors: [] }];
  const controller = create({
    dateOf: value => typeof value === 'number' || value instanceof Date ? TODAY : formatAbsoluteDate(value, 8),
    copy,
    publish: state => states.push(state),
    read: async (name, data) => {
      calls.push({ name, ...data });
      if (!handlers[name] || calls.length > 33) throw Error('unexpected request');
      return handlers[name](data);
    }
  });
  t.after(() => {
    // 失败请求也要核对，控制器内部会把异常转换成页面状态。
    for (const { name } of calls) {
      assert.ok([AUDIT, VENUE, PEOPLE, ACTIVITIES, LEGACY, RESULT].includes(name) && handlers[name], 'unexpected read: ' + name);
    }
    assert.ok(states.every(state => !JSON.stringify(state).includes(NO_VIEW)), 'raw record rendered');
  });
  return { controller, calls, state: () => states.at(-1) };
}

function unavailable(state) {
  assert.equal(state.busy, false);
  assert.ok(state.errors.length > 0);
  assert.equal(state.model?.total, undefined, 'partial results must not be displayed as complete');
}

test('普通参与者、仅有管理写权限和已撤权的角色均不能通过展开或刷新触发读取', async t => {
  const { controller, calls, state } = fixture(t, {});
  for (const value of [access(), access('audit.submissions.delete', 'venue.bookings.create'), null]) {
    controller.setScope(value, {});
    await controller.change({});
    await controller.refresh();
    assert.equal(state().visible, false);
  }
  assert.deepEqual(calls, []);
});

test('旧管理身份按本组织权限显示，仅有借用权限时不能强制切换到审核', async t => {
  const { controller, calls, state } = fixture(t, { [VENUE]: () => venueResult([venue(0)]) });
  const shadow = { ...access(), mode: 'shadow', role: 'admin' };
  const profile = { organizationId: 'org-a', adminLevel: 'admin', permissions: { 'venue.bookings': true } };
  controller.setScope(shadow, profile);
  assert.equal(state().visible, true);
  assert.equal(calls.length, 0);
  await controller.change({});
  assert.equal(state().model.selection.domain, 'venue');
  await controller.change({ domain: 'audit' });
  assert.equal(state().model.selection.domain, 'venue');
  controller.setScope(shadow, { ...profile, organizationId: 'other' });
  assert.equal(state().visible, false);
  assert.equal(state().model, null);
});

test('影子模式仅采用当前组织已确认的管理员身份，不能用超级管理员资料覆盖普通成员身份', async t => {
  const { controller, calls, state } = fixture(t, { [AUDIT]: page([audit(0)]), [VENUE]: calendar([venue(0)]),
    [PEOPLE]: () => ({ status: 'success', groups: [] }), [LEGACY]: () => ({ status: 'success', list: [] }) });
  const shadow = { ...access(), mode: 'shadow' };
  const profile = { adminLevel: 'super_admin', organizationId: shadow.organizationId };
  controller.setScope(shadow, profile);
  assert.equal(state().visible, false);
  controller.setScope({ ...shadow, role: 'admin' }, { ...profile, authorizationAccessUnavailable: true });
  assert.equal(state().visible, false);
  controller.setScope({ ...shadow, role: 'admin' }, profile);
  assert.equal(state().visible, true);
  await controller.change({});
  assert.deepEqual(calls.map(call => call.name).sort(), [PEOPLE, AUDIT, VENUE, LEGACY].sort());
  controller.setScope(access(), profile);
  assert.equal(state().visible, false);
  assert.equal(state().model, null);
});

test('按审核创建日和借用开始日分别取数，跨年近 7 天与 30 天、分组切换均在本地完成', async t => {
  const rows = [
    audit(0), audit(1, '2026-12-26T16:00:00Z'), audit(2, '2026-12-26T15:59:59Z'),
    audit(3, '2026-12-03T16:00:00Z'), audit(4, '2026-12-03T15:59:59Z')
  ];
  const bookings = [
    venue(1), venue(2, '2026-12-26T15:59:59Z'), venue(3, '2026-12-03T15:59:59Z'),
    venue(4, '2027-01-02T16:00:00Z'), venue(5, '2026-12-19T03:00:00Z')
  ];
  const { controller, calls, state } = fixture(t, { [AUDIT]: page(rows), [VENUE]: calendar(bookings) });
  controller.setScope(access(AUDIT_READ, VENUE_READ));
  assert.equal(calls.length, 0);
  await controller.change({});
  assert.equal(state().busy, false);
  assert.deepEqual(state().errors, []);
  const model = () => state().model;
  assert.equal(model().selection.range, 7);
  assert.equal(model().selection.domain, 'audit');
  assert.equal(model().total, 2);
  assert.deepEqual(model().trend.points.map(point => point.value), [1, 0, 0, 0, 0, 0, 1]);
  await controller.change({ domain: 'audit', range: 30, group: 'status' });
  assert.equal(model().total, 4);
  assert.deepEqual(model().comparison.items.map(item => item.value), [2, 2]);
  const status = model().controls.find(control => control.key === 'status');
  await controller.change({ ...model().selection, status: status.options[1].value });
  assert.equal(model().total, 2);
  await controller.change({ domain: 'venue', range: 7 });
  assert.equal(model().total, 1);
  await controller.change({ ...model().selection, range: 30, group: 'site' });
  assert.equal(model().total, 3);
  assert.equal(model().comparison.items.length, 2);
  assert.deepEqual(model().comparison.items.map(row => row.value), [2, 1]);
  assert.equal(new Set(model().comparison.items.map(row => row.label)).size, 2);
  assert.equal(model().trend.start, FIRST);
  assert.equal(model().trend.end, TODAY);
  assert.equal(calls.length, 2);
  const call = calls.find(request => request.name === VENUE);
  assert.deepEqual([call.timeFrom, call.timeTo], [FIRST, TODAY]);
  await controller.change(null);
  assert.equal(state().model, null);
});

test('审核多页按 100 条取、重叠 1 条并回读首页，包含同秒创建的 199 条', async t => {
  const rows = Array.from({ length: 199 }, (_, n) => audit(n));
  const { controller, calls, state } = fixture(t, { [AUDIT]: page(rows) });
  controller.setScope(access(AUDIT_READ));
  await controller.change({});
  assert.equal(state().model.total, 199);
  assert.deepEqual(calls.map(call => call.offset), [0, 99, 198, 0]);
  assert.ok(calls.slice(0, 3).every(call => call.limit === 100));
});

test('取满一页但已经早于本期时及时停止，不继续读取更早记录', async t => {
  const rows = Array.from({ length: 100 }, (_, n) => audit(n, n < 99 ? undefined : '2026-12-03T15:59:59Z'));
  const { controller, calls, state } = fixture(t, { [AUDIT]: page(rows) });
  controller.setScope(access(AUDIT_READ));
  await controller.change({});
  assert.equal(state().model.total, 99);
  assert.equal(calls.length, 1);
});

for (const boundary of ['overlap', 'head']) {
  test('审核翻页时列表漂移，不展示残缺数字，检测点 ' + boundary, async t => {
    const rows = Array.from({ length: 113 }, (_, n) => audit(n));
    let n = 0;
    const { controller, state } = fixture(t, {
      [AUDIT]: args => {
        const output = page(rows)(args);
        if (++n > 1 && (boundary === 'overlap' ? args.offset > 0 : args.offset === 0)) {
          output.submissions[0] = audit(-1);
        }
        return output;
      }
    });
    controller.setScope(access(AUDIT_READ));
    await controller.change({});
    unavailable(state());
  });
}

test('场地达到 200 条时拆为相邻日期段，跨段的借用只按开始日计入一次', async t => {
  const rows = Array.from({ length: 211 }, (_, n) => venue(n,
    n <= 100 ? '2026-12-18T15:00:00Z' : '2026-12-19T03:00:00Z'));
  rows[0].timeEnd = '2026-12-19T15:00:00Z';
  const { controller, calls, state } = fixture(t, { [VENUE]: calendar(rows) });
  controller.setScope(access(VENUE_READ));
  await controller.change({});
  await controller.change({ ...state().model.selection, range: 30 });
  assert.equal(state().model.total, 211);
  assert.deepEqual(state().model.trend.points.map(row => row.value).filter(Boolean), [101, 110]);
  assert.deepEqual(calls.map(call => [call.timeFrom, call.timeTo]).sort(), [
    [FIRST, '2026-12-18'], [FIRST, TODAY], ['2026-12-19', TODAY]
  ]);
});

test('单日场地仍满 200 条时保留重试，不显示不完整统计', async t => {
  const rows = Array.from({ length: 201 }, (_, n) => venue(n));
  const { controller, calls, state } = fixture(t, { [VENUE]: calendar(rows) });
  controller.setScope(access(VENUE_READ));
  await controller.change({});
  unavailable(state());
  assert.ok(calls.length <= 16);
});

test('大数据量下每类最多 16 次读取，不把请求上限当作实际条数', async t => {
  const rows = Array.from({ length: 2000 }, (_, n) => audit(n));
  const bookings = Array.from({ length: 3000 }, (_, n) => venue(n,
    new Date(Date.parse(FIRST + 'T02:00:00Z') + Math.floor(n / 100) * 86400000).toISOString()));
  const { controller, calls, state } = fixture(t, { [AUDIT]: page(rows), [VENUE]: calendar(bookings) });
  controller.setScope(access(AUDIT_READ, VENUE_READ));
  await controller.change({});
  unavailable(state());
  for (const name of [AUDIT, VENUE]) {
    const count = calls.filter(call => call.name === name).length;
    assert.ok(count > 1 && count <= 16, name + ': ' + count);
  }
});

test('读取失败、重试成功与真实空结果可以区分，刷新后不残留先前总数', async t => {
  let n = 0;
  const { controller, state } = fixture(t, {
    [AUDIT]: () => {
      if (++n === 1) throw Error(NO_VIEW);
      if (n === 2) return auditResult([audit(1)]);
      if (n === 3) return { status: 'forbidden', message: NO_VIEW };
      return auditResult([]);
    }
  });
  controller.setScope(access(AUDIT_READ));
  await controller.change({});
  unavailable(state());
  await controller.refresh();
  assert.equal(state().model.total, 1);
  assert.deepEqual(state().errors, []);
  await controller.refresh();
  unavailable(state());
  await controller.refresh();
  assert.equal(state().model.total, 0);
  assert.deepEqual(state().errors, []);
});

test('部分业务未能取全时仍可读另一类，重新加载后恢复原来的可用筛选', async t => {
  let partial = true;
  const { controller, state } = fixture(t, {
    [AUDIT]: () => ({ ...auditResult([audit(1)]), partial }),
    [VENUE]: calendar([venue(0), venue(1), venue(2)])
  });
  controller.setScope(access(AUDIT_READ, VENUE_READ));
  await controller.change({});
  assert.equal(state().model.selection.domain, 'venue');
  assert.equal(state().model.total, 3);
  assert.deepEqual(state().errors, [copy.admin.failure(copy.admin.audit, copy.admin.incomplete)]);
  await controller.change({ ...state().model.selection, range: 30, group: 'site' });
  assert.equal(new Set(state().model.comparison.items.map(item => item.label)).size, 3);
  partial = false;
  await controller.refresh();
  assert.deepEqual(state().errors, []);
  assert.equal(state().model.selection.domain, 'venue');
  assert.equal(state().model.selection.group, 'site');
  assert.equal(state().model.selection.range, 30);
  await controller.change({ ...state().model.selection, domain: 'audit' });
  assert.equal(state().model.total, 1);
  assert.equal(state().model.selection.range, 30);
  assert.equal(state().model.selection.site, undefined);
});

test('缺少关键日期、记录重复或借用详情不可读时均不能作为零条或完整结果', async t => {
  const inputs = [
    [AUDIT, auditResult([{ ...audit(1), createdAt: '' }])],
    [AUDIT, auditResult([audit(1), audit(1)])],
    [AUDIT, { status: 'success' }],
    [VENUE, venueResult([{ ...venue(0), timeStart: '' }])],
    [VENUE, venueResult([venue(0), venue(0)])],
    [VENUE, venueResult([{ ...venue(0), visibility: 'occupied' }])]
  ];
  for (const [api, result] of inputs) {
    const { controller, state } = fixture(t, { [api]: () => result });
    controller.setScope(access(api === AUDIT ? AUDIT_READ : VENUE_READ));
    await controller.change({});
    unavailable(state());
  }
});

test('本期审核创建时间或借用开始时间待核对时，不把未确认的日期画进趋势', async t => {
  const { controller, state } = fixture(t, {
    [AUDIT]: page([audit(1), { ...audit(2), createdAtReviewStatus: 'review_required' }]),
    [VENUE]: calendar([venue(1), { ...venue(2), timeStartReviewStatus: 'review_required' }])
  });
  controller.setScope(access(AUDIT_READ, VENUE_READ));
  await controller.change({});
  unavailable(state());
  assert.deepEqual(state().errors, [copy.admin.audit, copy.admin.venue]
    .map(label => copy.admin.failure(label, copy.admin.incomplete)));
});

test('期外待核对的旧数据不会导致本期审核及场地统计失效', async t => {
  const earlier = '2026-12-03T15:59:59Z';
  const { controller, state } = fixture(t, {
    [AUDIT]: page([audit(1), { ...audit(2, earlier), createdAtReviewStatus: 'review_required' }]),
    [VENUE]: calendar([venue(1), { ...venue(2, earlier), timeStartReviewStatus: 'review_required' }])
  });
  controller.setScope(access(AUDIT_READ, VENUE_READ));
  await controller.change({});
  assert.deepEqual(state().errors, []);
  for (const domain of ['audit', 'venue']) {
    await controller.change({ domain, range: 30 });
    assert.equal(state().model.selection.domain, domain);
    assert.equal(state().model.total, 1);
    assert.equal(state().model.trend.points[0].value, 0);
  }
});

test('微信和网页产物与共享源对授权、时间待核对、分组和撤权的处理一致', async t => {
  const mini = require('../miniprogram/utils/managementInsights');
  const web = await import('../web/src/shared/managementInsights.js');
  async function collect(create) {
    const { controller, state } = fixture(t, {
      [AUDIT]: page([{ ...audit(1), createdAtReviewStatus: 'review_required' }]),
      [VENUE]: calendar([venue(1), venue(2), venue(3)])
    }, create);
    controller.setScope(access(AUDIT_READ, VENUE_READ));
    await controller.change({});
    const first = state();
    await controller.change({ domain: 'venue', group: 'site', range: 30 });
    const second = state();
    controller.setScope(access());
    return [first, second, state()];
  }
  const source = await collect(createManagementInsights);
  for (const implementation of [mini, web]) {
    const actual = await collect(implementation.createManagementInsights);
    assert.deepEqual(actual.map(value => value.errors), source.map(value => value.errors));
    assert.deepEqual(actual, source);
  }
});

test('同身份授权版本变化后清空旧数据，重复展开与刷新不并发重复读取', async t => {
  let resolve;
  const late = new Promise(done => { resolve = done; });
  const { controller, calls, state } = fixture(t, { [AUDIT]: () => late });
  controller.setScope(access(AUDIT_READ));
  const pending = controller.change({});
  const repeat = controller.change({});
  const refresh = controller.refresh();
  resolve(auditResult([audit(1)]));
  await Promise.all([pending, repeat, refresh]);
  assert.equal(calls.length, 1);
  assert.equal(state().model.total, 1);
  controller.setScope({ ...access(AUDIT_READ), revision: 2 });
  assert.equal(state().visible, true);
  assert.equal(state().model, null);
  assert.deepEqual(state().errors, []);
});

for (const action of ['clear', 'close', 'revoke', 'switch']) {
  test('离开原范围后忽略迟到的满页，停止后续分页 ' + action, async t => {
    let resolve;
    const late = new Promise(done => { resolve = done; });
    const { controller, calls, state } = fixture(t, {
      [AUDIT]: () => late, [VENUE]: () => venueResult([venue(0)])
    });
    controller.setScope(access(AUDIT_READ));
    const pending = controller.change({});
    assert.equal(state().busy, true);
    if (action === 'clear') controller.clear();
    if (action === 'close') await controller.change(null);
    if (action === 'revoke') controller.setScope(access());
    if (action === 'switch') {
      controller.setScope({ ...access(VENUE_READ), contextId: 'ctx-b', organizationId: 'org-b' });
      await controller.change({});
    }
    resolve(auditResult(Array.from({ length: 100 }, (_, n) => audit(n))));
    await pending;
    assert.equal(calls.filter(request => request.name === AUDIT).length, 1);
    assert.equal(state().busy, false);
    if (action === 'switch') {
      assert.equal(state().model.selection.domain, 'venue');
      assert.equal(state().model.total, 1);
    } else {
      assert.equal(state().model, null);
      assert.equal(state().visible, action === 'close');
    }
  });
}

// 门户在角色资料、管理权限与导航授权任一种先完成时，都必须在条件凑齐后显示入口。
// 用真实 Page 方法和微信侧共享模块，替换的仅是宿主、网络和无关的消息刷新。
function portal(accessValue, profile) {
  const filename = require.resolve('../miniprogram/subpackages/main/pages/portal/portal.js');
  const local = require('node:module').createRequire(filename);
  let page, hasUser = accessValue.role === 'admin';
  const calls = [];
  const dependencies = {
    orgSession: { beginRequest: () => ({}), isRequestCurrent: () => true, isCurrent: () => true },
    authContext: { refreshCatalog: async () => { hasUser = true; return {}; } },
    adminPermissions: { refreshMyPermissions: async () => profile },
    authorizationAccess: { readCurrentAuthorizationAccess: async () => accessValue },
    api: { callFunction: ({ name }) => calls.push(name) }
  };
  require('node:vm').runInNewContext(require('node:fs').readFileSync(filename, 'utf8'), {
    Page: definition => { page = definition; },
    require: name => {
      if (name.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
      const module = name.split('/').at(-1);
      if (name.includes('/locales/') || ['managementInsights', 'authorizationEntryView'].includes(module)) return local(name);
      return dependencies[module] || {};
    }
  });
  page.data.hasUser = hasUser;
  page._isPageVisible = true;
  page.setData = patch => Object.assign(page.data, patch);
  page.refreshCurrentUser = () => {
    page.data.hasUser = hasUser;
    return { hasUser, isAdminRole: accessValue.role === 'admin' };
  };
  page.retryPendingNotificationReads = () => {};
  page.loadMessageOverview = () => {};
  return { page, calls };
}

test('微信门户先读授权或先恢复资料，旧管理员与获授权成员均可见且不会预加载', async () => {
  for (const role of ['admin', 'user']) {
    for (const accessFirst of [true, false]) {
      const admin = role === 'admin';
      const { page, calls } = portal(admin ? { ...access(), role, mode: 'shadow' } : access(VENUE_READ),
        admin ? { organizationId: 'org-a', adminLevel: 'admin', permissions: { 'venue.bookings': true } } : null);
      if (accessFirst) await page.refreshAuthorizationEntry();
      if (admin) await page.refreshAdminPermissionState();
      else await page.restoreCurrentUser({});
      if (!accessFirst) await page.refreshAuthorizationEntry();
      assert.equal(page.data.overview?.visible, true, role + ', accessFirst=' + accessFirst);
      assert.equal(page.data.overview.model, null);
      assert.deepEqual(calls, []);
    }
  }
});


const grants = ['hr.people.read', 'scoring.results.read', AUDIT_READ, VENUE_READ];
const activity = id => ({ id, name: 'Activity ' + id, targetKind: 'person', activityStatus: 'open' });
const result = (id, total = 15) => ({
  status: 'success', dataType: 'overview', activity: activity(id), stats: { totalMembers: total, scoredMembers: 10, recordCount: 31 },
  pagination: { total, offset: total, nextOffset: total, returnedCount: 0, hasMore: false },
  overviewRows: [], skippedRecords: { count: 0, samples: [] }, filterOptions: { name: NO_VIEW }
});

test('组织首页四类业务分开统计，日期只影响申请与借用，进入考核目录不取成绩', async t => {
  const { controller, state, calls } = fixture(t, {
    [PEOPLE]: () => ({ status: 'success', groups: [
      { count: 8, membershipStatus: 'active', assignments: [{ department: 'A' }, { department: 'B' }] },
      { count: 4, membershipStatus: 'left', assignments: [] }
    ] }),
    [ACTIVITIES]: () => ({ status: 'success', list: [activity('a'), activity('b')] }),
    [AUDIT]: page([audit(0), audit(1, '2026-12-13T14:00:00Z')]), [VENUE]: calendar([venue(0)])
  });
  controller.setScope(access(...grants));
  assert.equal(calls.length, 0);
  await controller.change({});
  assert.deepEqual(state().errors, []);
  const view = () => state().model;
  assert.deepEqual(view().domains.map(row => row.value), ['people','scoring','audit','venue']);
  assert.equal(view().total, 12);
  assert.equal(view().note, copy.hr.multiple);
  assert.equal(view().summary, copy.admin.scope);
  await controller.change({ ...view().selection, department: 'A' });
  assert.equal(view().total, 8);
  assert.equal(view().domains[0].metric, copy.hr.metric(12));
  await controller.change({ domain: 'audit', range: 30 });
  assert.equal(view().total, 2);
  await controller.change({ domain: 'scoring' });
  assert.equal(view().total, 2);
  assert.equal(view().selection.activity, -1);
  assert.equal(view().domains[2].note, copy.admin.auditPeriod(30));
  await controller.change({ domain: 'people' });
  assert.equal(view().total, 12);
  assert.equal(calls.length, 4);
});

test('活动顺序变化后仍刷新原活动，活动退出授权范围时不查询下一场', async t => {
  let ids = ['a','b'];
  const { controller, state, calls } = fixture(t, {
    [ACTIVITIES]: () => ({ status: 'success', list: ids.map(activity) }),
    [RESULT]: ({ activityId }) => result(activityId)
  });
  controller.setScope(access(grants[1]));
  await controller.change({});
  const select = index => controller.change({ domain: 'scoring', activity: index });
  await select(1);
  assert.equal(state().model.total, 15);
  await select(-1);
  await select(1);
  assert.equal(calls.length, 2);
  ids = ['b','a'];
  await controller.refresh();
  assert.equal(state().model.selection.activity, 0);
  ids = ['a'];
  await controller.refresh();
  assert.deepEqual(state().errors, [copy.admin.resultGone]);
  assert.equal(state().model.selection.activity, -1);
  assert.deepEqual(calls.filter(call => call.name === RESULT).map(call => call.activityId), ['b','b']);
});

test('快速换场只读取首尾两个场次，同一时刻最多一次汇总，迟到结果不覆盖新选择', async t => {
  let release;
  const { controller, state, calls } = fixture(t, {
    [ACTIVITIES]: () => ({ status: 'success', list: ['a','b','c'].map(activity) }),
    [RESULT]: ({ activityId }) => activityId === 'a' ? new Promise(resolve => { release = resolve; }) : result(activityId, 22)
  });
  controller.setScope(access(grants[1]));
  await controller.change({});
  const pending = controller.change({ domain: 'scoring', activity: 0 });
  controller.change({ domain: 'scoring', activity: 1 });
  controller.change({ domain: 'scoring', activity: 2 });
  assert.equal(calls.length, 2);
  release(result('a'));
  await pending;
  assert.deepEqual(calls.filter(call => call.name === RESULT).map(call => call.activityId), ['a','c']);
  assert.equal(state().model.total, 22);
  assert.equal(state().busy, false);
});

test('单场失败保留目录，重试只读原活动，切换身份立即清空并丢弃旧响应', async t => {
  let release, failed = true;
  const { controller, state } = fixture(t, {
    [ACTIVITIES]: () => ({ status: 'success', list: [activity('a')] }),
    [RESULT]: () => failed ? { status: 'forbidden' } : new Promise(resolve => { release = resolve; })
  });
  controller.setScope(access(grants[1]));
  await controller.change({});
  await controller.change({ domain: 'scoring', activity: 0 });
  assert.equal(state().model.total, 1);
  assert.equal(state().model.selection.activity, -1);
  assert.equal(state().errors[0], copy.admin.resultFailed('Activity a'));
  failed = false;
  const retry = controller.refresh();
  await new Promise(resolve => setImmediate(resolve));
  controller.setScope(access('scoring.tasks.read','scoring.activities.read'));
  release(result('a'));
  await retry;
  assert.equal(state().visible, false);
  assert.equal(state().model, null);
});
