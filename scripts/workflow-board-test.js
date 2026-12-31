'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { runInNewContext } = require('node:vm');
const core = require('../shared/workflowBoard');
const copy = require('../shared/locales/zh-CN/workflowBoard');
const insightCopy = require('../shared/locales/zh-CN/workspaceInsights');
const { buildInsights } = require('../shared/workspaceInsights');
const { formatAbsoluteDate } = require('../miniprogram/utils/dateTime');
const detail = require('../shared/locales/zh-CN/generated/subpackages/venue/utils/venueBookingDetail');
const labels = core.venueStatusLabels(detail);
const pendingCopy = require('../shared/locales/zh-CN/generated/subpackages/audit/pages/pendingApprovals/pendingApprovals');
const actions = core.auditActionLabels(pendingCopy, require('../shared/locales/zh-CN/auditSigning'));

function counts(board) {
  assert.equal(board.layout, 'compact');
  assert.ok(board.value >= board.items.reduce((total, item) => total + item.value, 0));
  assert.ok(board.items.every(item => item.label && Number.isInteger(item.value) && item.value > 0));
  return Object.fromEntries(board.items.map(item => [item.key, item.value]));
}

test('两端按完整列表统计总数，审核仅标记重提数，借用仅列有记录的活跃状态', async () => {
  const browser = await import('../web/src/shared/workflowBoard.js');
  const mini = require('../miniprogram/utils/workflowBoard');
  const pending = Array.from({ length: 1001 }, (_, i) => ({
    actionType: ['pass', 'sign', 'estamp', 'both', 'either'][i % 5], round: i === 940 ? 3 : 1,
    submitterName: 'not-for-board'
  }));
  pending.push({ actionType: 'future', round: '2' }, { actionType: 'constructor' }, {});
  const statuses = ['inUse', 'approved', 'pending', 'completed', 'rejected', 'cancelled', 'future'];
  const rows = statuses.map(displayStatus => ({ status: 'approved', displayStatus }));
  for (const api of [core, browser, mini]) {
    assert.equal(api.buildAuditBoard([], copy.audit, pendingCopy), null);
    assert.equal(api.buildVenueBoard([], copy.venue, labels), null);
    const audit = api.buildAuditBoard(pending, copy.audit, pendingCopy);
    assert.equal(audit.title, pendingCopy.copy_5aaf844f1e);
    assert.equal(audit.value, 1004);
    assert.equal(audit.note, copy.audit.resubmitted(2));
    assert.deepEqual(counts(audit), {});
    assert.ok(!JSON.stringify(audit).includes('not-for-board'));
    assert.ok(!api.buildAuditBoard([pending[0]], copy.audit, pendingCopy).note);
    const venue = api.buildVenueBoard(rows, copy.venue, labels);
    assert.equal(venue.value, 7);
    assert.deepEqual(venue.items.map(item => item.key), statuses.slice(0, 3));
    assert.deepEqual(counts(venue), { inUse: 1, approved: 1, pending: 1 });
    const inactive = api.buildVenueBoard(rows.slice(3), copy.venue, labels);
    assert.equal(inactive.value, 4);
    assert.deepEqual(counts(inactive), {});
    assert.deepEqual(venue, api.buildVenueBoard(rows, copy.venue, labels, item => item.displayStatus));
  }
});

test('两端只把已确认的本地日期画入趋势，未确认的记录保留在不限日期的统计中', async () => {
  const web = await import('../web/src/shared/workflowBoard.js');
  const mini = require('../miniprogram/utils/workflowBoard');
  const start = '2035-04-01T16:00:00Z';
  const date = value => formatAbsoluteDate(value, 8);
  for (const api of [core, web, mini]) {
    const pending = api.pendingInsightSource([
      { round: '2', actionType: 'both', createdAt: start, submitterName: 'private-name' },
      { round: 1, actionType: 'pass', createdAt: start, createdAtReviewStatus: 'review_required' },
      { round: 1.5, actionType: 'constructor' }
    ], insightCopy, date, actions, copy.audit.other);
    pending.anchor = '2035-04-02';
    const audit = buildInsights(pending, {}, insightCopy);
    assert.equal(audit.total, 3);
    assert.equal(audit.trend.points.at(-1).value, 1);
    assert.equal(buildInsights(pending, { range: 7 }, insightCopy).total, 1);
    assert.equal(pending.rows[2].round, insightCopy.audit.unknownRound);
    assert.equal(pending.rows[2].action, copy.audit.other);
    assert.ok(!JSON.stringify(pending).includes('private-name'));
    const bookings = api.bookingInsightSource([
      { timeStart: start, displayStatus: 'approved', venueName: ' Hall ', title: 'private-title' },
      { timeStart: '2035-04-08T15:59:00Z', displayStatus: 'pending', venueName: 'Hall' },
      { timeStart: '2035-04-08T16:00:00Z', displayStatus: 'cancelled', venueName: 'Lab' },
      { timeStart: start, timeStartReviewStatus: 'review_required' },
      { fullTimeStart: start, fullTimeStartReviewStatus: 'review_required' }
    ], insightCopy, date, labels);
    bookings.anchor = pending.anchor;
    assert.ok(!JSON.stringify(bookings).includes('private-title'));
    assert.equal(buildInsights(bookings, {}, insightCopy).total, 5);
    const week = buildInsights(bookings, { range: -7, group: 'site' }, insightCopy);
    assert.equal(week.total, 2);
    assert.equal(week.trend.start, '2035-04-02');
    assert.equal(week.trend.end, '2035-04-08');
    assert.deepEqual(week.trend.points.map(point => point.value), [1, 0, 0, 0, 0, 0, 1]);
    assert.equal(week.comparison.items[0].label, 'Hall');
    assert.equal(week.comparison.items[0].value, 2);
    assert.equal(buildInsights(bookings, { range: -30 }, insightCopy).total, 3);
    assert.equal(buildInsights(bookings, { range: -30, site: 'Lab' }, insightCopy).total, 1);
  }
});

test('有未来借用时默认显示未来 30 天，所有时段合计仍包含历史记录', t => {
  const now = Date.parse('2035-04-01T02:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now });
  const bookings = [{ timeStart: '2035-03-22T02:00:00Z' }, { timeStart: '2035-04-03T02:00:00Z' }];
  const source = core.bookingInsightSource(bookings, insightCopy, formatAbsoluteDate, labels);
  const result = buildInsights(source, {}, insightCopy);
  assert.equal(result.total, 2);
  assert.equal(result.trend.start, '2035-04-01');
  assert.equal(result.trend.end, '2035-04-30');
  assert.equal(result.trend.future, true);
  assert.equal(result.trend.points[2].value, 1);
  assert.equal(buildInsights(source, { range: 30 }, insightCopy).total, 1);
  assert.equal(buildInsights(source, { range: -7 }, insightCopy).total, 1);
});

test('同名场地按位置和序号区分，同一场地多条记录保持同一分组', () => {
  const at = insightCopy.siteAt('Hall', 'East');
  const first = insightCopy.siteIndex(at, 1);
  const rows = ['a', 'b', 'c', 'a', 'd'].map((id, index) => ({
    venueId: 'private-' + id, venueName: index === 4 ? first : 'Hall', venueLocation: index === 2 ? 'West' : 'East'
  }));
  const map = core.venueLabels(rows, insightCopy);
  assert.deepEqual(map, core.venueLabels([...rows].reverse(), insightCopy));
  assert.equal(map.get('private-c'), insightCopy.siteAt('Hall', 'West'));
  assert.equal(map.get('private-d'), first);
  assert.equal(map.get('private-a'), insightCopy.siteIndex(at, 2));
  assert.equal(new Set(map.values()).size, 4);
  const source = core.bookingInsightSource(rows, insightCopy, formatAbsoluteDate, labels);
  const result = buildInsights(source, { group: 'site' }, insightCopy);
  assert.equal(result.comparison.items.length, 4);
  assert.equal(result.comparison.items[0].value, 2);
  assert.ok(!JSON.stringify(result).includes('private-'));
});

function mount(moduleName, pageName) {
  const source = path.resolve(__dirname, '../miniprogram/subpackages', moduleName, 'pages', pageName, pageName + '.js');
  const load = createRequire(source);
  const calls = [], patches = [];
  let page, response, generation = 0;
  runInNewContext(fs.readFileSync(source, 'utf8'), {
    Page(config) { page = config; }, Date, setTimeout, clearTimeout, clearInterval,
    require(id) {
      if (id.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
      if (id.includes('/locales/') || ['/workflowBoard', '/workspaceInsights', '/dateTime', '/venueBookingDetail', '/workContextView'].some(end => id.endsWith(end))) return load(id);
      if (id.endsWith('/api')) return {
        callFunction({ name }) { calls.push(name); return response; },
        showShortToast() {}, getErrorText: (_, fallback) => fallback
      };
      if (id.endsWith('/orgSession')) return {
        beginRequest: () => ++generation, isRequestCurrent: (_, request) => request === generation,
        invalidateRequests() { generation++; }
      };
      if (id.endsWith('/appToast')) return { showModal() {} };
      if (id.endsWith('/actionFeedback')) return () => {};
      return {};
    }
  }, { filename: source });
  page._isPageVisible = true;
  page._formatTime = () => '10:00';
  Object.assign(page.data, { hasActiveAssignment: true, activeTab: 'bookings' });
  page.setData = (patch, done) => {
    patches.push(patch);
    for (const [key, value] of Object.entries(patch)) {
      const item = /^(myBookings|bookings)\[(\d+)\]$/.exec(key);
      if (item) page.data[item[1]][Number(item[2])] = value;
      else page.data[key] = value;
    }
    if (done) done();
  };
  return { page, calls, patches, respond(value) { response = value; } };
}

test('审核刷新、空列表、失权和离开页面都不会留下错误的待审批数', async () => {
  const { page, calls, respond, patches } = mount('audit', 'pendingApprovals');
  const pending = ['both', 'either', 'unexpected'].map((actionType, index) => ({
    id: 'step-' + index, submissionId: 'form-' + index, sortOrder: 1, round: index + 1, actionType
  }));
  respond({ status: 'success', pending });
  await page.loadData();
  assert.equal(page.data.pendingBoard.note, copy.audit.resubmitted(2));
  assert.equal(page.data.pendingBoard.value, 3);
  assert.deepEqual(counts(page.data.pendingBoard), {});
  assert.ok(page.data.pending[0].stepSummary.includes(actions.both));
  assert.ok(page.data.pending[1].stepSummary.includes(actions.either));
  assert.ok(page.data.pending[2].stepSummary.includes(copy.audit.other));
  assert.ok(patches.at(-1).pending && patches.at(-1).pendingBoard);
  assert.equal(page.data.insights, null);
  page.onInsightChange({ detail: { value: {} } });
  assert.equal(page.data.insights.total, 3);
  page.onInsightChange({ detail: { value: { round: insightCopy.audit.repeated, group: 'action' } } });
  assert.equal(page.data.insights.total, 2);
  assert.equal(page.data.pending.length, 3);
  assert.deepEqual(Object.keys(patches.at(-1)), ['insights']);
  page.onInsightChange({ detail: { value: null } });
  assert.equal(page.data.insights, null);
  assert.deepEqual(calls, ['listPendingApprovals']);
  for (const result of [{ status: 'forbidden' }, { status: 'success', pending: [pending[0], null] }, { status: 'success', pending: [] }]) {
    respond(result);
    await page.loadData();
    assert.equal(page.data.pendingBoard, null);
    assert.equal(!!page.data.loadError, result.status !== 'success' || result.pending.length > 0);
  }
  respond({ status: 'success', pending });
  const late = page.loadData();
  page.onHide();
  await late;
  assert.equal(page.data.pendingBoard, null);
});

test('待审轮询明确无权时清除列表与统计，只提示一次，手动刷新可恢复', async () => {
  for (const http of [false, true]) {
    const { page, calls, respond } = mount('audit', 'pendingApprovals');
    const ready = { status: 'success', pendingRevision: 'first', pending: [{ id: 's', submissionId: 'a', actionType: 'pass' }] };
    const messages = [];
    page.showWorkContextGuide = text => messages.push(text);
    respond(ready);
    await page.loadData();
    page.onInsightChange({ detail: { value: {} } });
    assert.equal(page.data.insights.total, 1);
    respond(http ? Promise.reject({ statusCode: 403 }) : { status: 'forbidden' });
    await page.checkForUpdates();
    await page.checkForUpdates();
    assert.equal(page.data.pendingBoard, null);
    assert.equal(page.data.insights, null);
    assert.equal(page.data.pending.length, 0);
    assert.equal(page.data.lastPendingCount, 0);
    assert.equal(page.data.lastUpdateTime, '');
    assert.equal(page._pendingRevision, '');
    assert.equal(page.data.loadError, page.data.localeCopy.noAssignmentActionDescription);
    assert.deepEqual(messages, [page.data.loadError]);
    assert.deepEqual(calls, ['listPendingApprovals', 'checkPendingCount']);
    respond(ready);
    await page.loadData();
    assert.equal(page.data.pendingBoard.value, 1);
    assert.equal(page.data.loadError, '');
  }
});

test('待审轮询临时失败和手动刷新后迟到的拒绝不影响本次成功结果', async () => {
  const { page, respond } = mount('audit', 'pendingApprovals');
  const messages = [];
  page.showWorkContextGuide = text => messages.push(text);
  let reject;
  respond(new Promise((resolve, fail) => { reject = fail; }));
  const polling = page.checkForUpdates();
  respond({ status: 'success', pendingRevision: 'new', pending: [{ id: 's', submissionId: 'a', actionType: 'sign' }] });
  await page.loadData();
  reject({ statusCode: 403 });
  await polling;
  respond(Promise.reject(new Error('network')));
  await page.checkForUpdates();
  assert.equal(page.data.pendingBoard.value, 1);
  assert.equal(page.data.lastUpdateTime, '10:00');
  assert.equal(page._pendingRevision, 'new');
  assert.equal(page.data.loadError, '');
  assert.deepEqual(messages, []);
});

for (const name of ['venueBooking', 'myVenueBookings']) {
  test(name + ' 展开借用分析后跨时刻联动，失权同步清空图表', async t => {
    const start = Date.parse('2035-04-01T02:00:00Z');
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start - 1000 });
    const { page, respond, calls, patches } = mount('venue', name);
    const load = () => name === 'venueBooking' ? page.loadMyBookings() : page.loadBookings();
    respond({ status: 'success', bookings: [
      { id: 'meeting', status: 'approved', timeStart: new Date(start).toISOString(),
        timeEnd: new Date(start + 60000).toISOString(), venueName: 'Hall' },
      { id: 'other', status: 'pending', venueName: 'Room' }
    ] });
    await load();
    assert.equal(page.data.insights, null);
    page.onInsightChange({ detail: { value: { site: 'Hall', range: -7 } } });
    assert.equal(page.data.insights.total, 1);
    assert.equal(page.data.insights.comparison.items[0].label, labels.approved);
    assert.deepEqual(Object.keys(patches.at(-1)), ['insights']);
    t.mock.timers.tick(1100);
    assert.equal(page.data.insights.comparison.items[0].label, labels.inUse);
    assert.equal(page.data.insights.selection.site, 'Hall');
    assert.equal(page.data.bookingBoard.value, 2);
    assert.deepEqual(calls, ['listMyVenueBookings']);
    respond({ status: 'forbidden' });
    await load();
    assert.equal(page.data.insights, null);
  });

  test(name + ' 首次渲染跨过借用开始或结束时刻时立即校正状态与统计', async t => {
    const start = Date.parse('2035-04-01T02:00:00Z');
    const end = start + 60000;
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start - 10 });
    const { page, respond, calls } = mount('venue', name);
    const primary = name === 'venueBooking';
    const field = primary ? 'myBookings' : 'bookings';
    const setData = page.setData;
    page.setData = (patch, done) => {
      if (patch[field]) t.mock.timers.tick(100);
      setData(patch, done);
    };
    respond({ status: 'success', bookings: [{
      id: 'meeting', status: 'approved', timeStart: new Date(start).toISOString(), timeEnd: new Date(end).toISOString()
    }] });
    for (const status of ['inUse', 'completed']) {
      if (status === 'completed') t.mock.timers.setTime(end - 10);
      if (primary) await page.loadMyBookings();
      else await page.loadBookings();
      t.mock.timers.tick(25);
      assert.equal(page.data[field][0].displayStatus, status);
      assert.equal(page.data.bookingBoard.value, 1);
      assert.deepEqual(counts(page.data.bookingBoard), status === 'completed' ? {} : { inUse: 1 });
    }
    assert.deepEqual(calls, ['listMyVenueBookings', 'listMyVenueBookings']);
  });

  test(name + ' 到时更新看板和详情，不再取数。权限拒绝后丢弃旧结果', async t => {
    const start = Date.parse('2035-04-01T02:00:00Z');
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start - 1000 });
    const { page, calls, respond, patches } = mount('venue', name);
    const primary = name === 'venueBooking';
    const load = () => primary ? page.loadMyBookings() : page.loadBookings();
    const rows = primary ? 'myBookings' : 'bookings';
    const bookings = [
      { id: 'pending', status: 'pending' },
      { id: 'live', status: 'approved', timeStart: new Date(start).toISOString(), timeEnd: new Date(start + 60000).toISOString() }
    ];
    respond({ status: 'success', bookings });
    if (!primary) page._pendingBookingId = 'live';
    await load();
    if (primary) page.viewMyBookingDetail({ currentTarget: { dataset: { id: 'live' } } });
    assert.ok(patches.some(patch => patch[rows] && patch.bookingBoard));
    function check(status) {
      const values = counts(page.data.bookingBoard);
      assert.equal(page.data.bookingBoard.value, 2);
      assert.deepEqual(values, status === 'completed' ? { pending: 1 } : { [status]: 1, pending: 1 });
      assert.equal(page.data.bookingDetail.displayStatus, status);
      assert.equal(page.data[rows][1].displayStatus, status);
    }
    check('approved');
    t.mock.timers.tick(1100);
    check('inUse');
    t.mock.timers.tick(60000);
    check('completed');
    for (const patch of patches.slice(-2)) {
      assert.equal(patch[rows], undefined);
      assert.deepEqual(Object.keys(patch).sort(), ['bookingBoard', 'bookingDetail', rows + '[1]'].sort());
    }
    assert.deepEqual(calls, ['listMyVenueBookings']);
    respond({ status: 'forbidden' });
    await load();
    assert.equal(page.data.bookingBoard, null);
    assert.equal(page.data[rows].length, 0);
  });
}
