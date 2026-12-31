'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { runInNewContext } = require('node:vm');

const source = path.resolve(__dirname, '../pages/venueBooking/venueBooking.js');
const load = createRequire(source);
const markup = fs.readFileSync(source.slice(0, -3) + '.wxml', 'utf8');
const day = '2099-10-05';
const tap = dataset => ({ currentTarget: { dataset } });
const flush = () => new Promise(resolve => setImmediate(resolve));
const available = () => ({ status: 'success', dailySchedules: [
  { date: day, openSlots: [{ timeStart: '08:00', timeEnd: '21:00' }] }
] });

function fixture() {
  let page, context = 'first', loading = false;
  const calls = [], alerts = [];
  const wx = { getStorageSync: key => key === 'activeContextId' ? context : '', nextTick() {} };
  const session = { exports: {} };
  const bus = { exports: {} };
  runInNewContext(fs.readFileSync(load.resolve('../../../../utils/eventBus'), 'utf8'), { module: bus });
  const sessionFile = load.resolve('../../../../utils/orgSession');
  runInNewContext(fs.readFileSync(sessionFile, 'utf8'), { wx, module: session, require: createRequire(sessionFile) });
  runInNewContext(fs.readFileSync(source, 'utf8'), {
    wx, Date, setTimeout, clearTimeout, Page: value => { page = value; },
    require(name) {
      if (name.endsWith('/orgSession')) return session.exports;
      if (name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/dateTime') || name.endsWith('/venueBookingDetail')) return load(name);
      if (name.endsWith('/eventBus')) return bus.exports;
      if (name.endsWith('/api')) return {
        callFunction: request => new Promise((resolve, reject) => calls.push({ request, resolve, reject })),
        showShortToast: value => alerts.push(value), getErrorText: load(name).getErrorText
      };
      if (name.endsWith('/appToast')) return {
        showLoading() { loading = true; }, hideLoading() { loading = false; },
        showModal: options => { alerts.push(options.content); return Promise.resolve({ confirm: true }); }
      };
      if (name.endsWith('/workContextPresentation')) return { canSubmitVenueBooking: () => true, decorateApproverCandidates: rows => rows };
      if (name.endsWith('/actionFeedback')) return value => alerts.push(value);
      return {};
    }
  }, { filename: source });
  Object.assign(page, {
    setData(patch) { Object.assign(this.data, patch); },
    refreshManagementAccess() {}, loadVenues() {}, loadPurposes() {}, loadPendingCount() {}, startPolling() {}
  });
  page.setData({ venues: [{ id: 'v', name: 'Room' }], scheduleWeekStart: day, canSubmitVenueBooking: true });
  session.exports.consume(page);
  function draft(ready = true) {
    page.setData({
      bookingVisible: true, bookingVenueId: 'v', bookingTitle: 'Meeting', bookingDesc: 'Draft',
      bookingStartDate: day, bookingStartDateDisplay: day, selectedFlowId: 'f',
      selectedFlowAllowDesignateFirst: true, approvalFlowOptions: [{ id: 'f' }, { id: 'other' }]
    });
    if (ready) page._applyDateSchedule(available().dailySchedules[0], day, '12:00');
  }
  return { page, draft, calls, alerts, eventBus: bus.exports, loading: () => loading, switchRole() { context = 'second'; } };
}

test('周表加载时切到后台，返回后恢复原周并忽略旧响应', async () => {
  const { page, calls, alerts, loading } = fixture();
  const first = page.openSchedule(tap({ id: 'v' }));
  page.onHide();
  assert.equal(loading(), false);
  page.onShow();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].request, calls[0].request);
  calls[0].reject(new Error('offline'));
  await first;
  assert.equal(loading(), true);
  assert.deepEqual(alerts, []);
  calls[1].resolve(available());
  await flush();
  assert.equal(loading(), false);
  assert.equal(page.data.timetableColumns.length, 7);
  assert.equal(page.data.timetableColumns[0].date, day);
  page.onHide();
  page.onShow();
  assert.equal(calls.length, 2);
});

test('切换身份后不恢复上个身份的周表', async () => {
  const { page, calls, switchRole } = fixture();
  const first = page.openSchedule(tap({ id: 'v' }));
  page.onHide();
  switchRole();
  page.onShow();
  calls[0].resolve(available());
  await first;
  assert.equal(calls.length, 1);
  assert.equal(page.data.scheduleVisible, false);
  assert.equal(page.data.timetableColumns.length, 0);
});

test('初次读取时段失败只重查当前日期，保留预选时间与草稿，改选失败不覆盖原时段', async () => {
  const { page, calls, draft } = fixture();
  draft(false);
  const read = page._loadScheduleForDate(day, '13:30');
  calls[0].reject(new Error('offline'));
  await read;
  assert.ok(page.data.bookingScheduleError);
  assert.match(markup, /wx:elif="\{\{bookingScheduleError\}\}"[\s\S]*?catchtap="retryBookingSchedule"/);
  await page.submitBooking();
  const retry = page.retryBookingSchedule();
  page.retryBookingSchedule();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].request, calls[0].request);
  calls[1].resolve(available());
  await retry;
  assert.equal(page.data.bookingScheduleError, '');
  assert.equal(page.data.bookingTitle, 'Meeting');
  assert.equal(page.data.bookingDesc, 'Draft');
  assert.equal(page.data.bookingTimeStart, '13:30');
  const next = page.onStartDateChange({ detail: { value: '2099-10-06' } });
  calls[2].resolve({ status: 'forbidden' });
  await next;
  assert.equal(page.data.bookingScheduleError, '');
  assert.equal(page.data.bookingStartDate, day);
  assert.equal(page.data.bookingTimeStart, '13:30');
});

test('完整响应没有开放时段才显示不可用，缺少当日数据允许重试', async () => {
  const { page, calls, draft } = fixture();
  draft(false);
  const read = page._loadScheduleForDate(day);
  calls[0].resolve({ status: 'success', dailySchedules: [] });
  await read;
  assert.ok(page.data.bookingScheduleError);
  const next = page.retryBookingSchedule();
  calls[1].resolve({ status: 'success', dailySchedules: [{ date: day, openSlots: [] }] });
  await next;
  assert.equal(page.data.bookingScheduleError, '');
  assert.equal(page.data.timelineBlocks.length, 0);
  assert.equal(page.data._dayData.date, day);
});

test('首步审批人加载时不提交，失败可重试，确认后随申请提交所选岗位', async () => {
  const { page, calls, draft } = fixture();
  draft();
  const first = page.openFirstApproverPicker();
  await page.openFirstApproverPicker();
  await page.submitBooking();
  assert.equal(calls.length, 1);
  calls[0].reject(new Error('offline'));
  await first;
  assert.equal(page.data.firstApproverLoading, false);
  const retry = page.openFirstApproverPicker();
  const person = { name: 'Example', assignmentId: 'a' };
  calls[1].resolve({ status: 'success', candidates: [person] });
  await retry;
  assert.equal(page.data.firstApproverPickerVisible, true);
  page.confirmFirstApprovers({ detail: { keys: ['a'], items: [person] } });
  const save = page.submitBooking();
  assert.deepEqual(Array.from(calls[2].request.data.firstApproverAssignmentIds), ['a']);
  calls[2].resolve({ status: 'success', id: 'booking' });
  await save;
  assert.equal(page.data.bookingVisible, false);
});

test('读取首步审批人期间切换流程、打开时间键盘或切后台均能解除等待', async () => {
  for (const change of [page => page.onBookingFlowSelect({ detail: { value: 1 } }),
    page => page.onKbOpen(tap({ target: 'startHour' })), page => { page.onHide(); page.onShow(); }]) {
    const { page, calls, draft } = fixture();
    draft();
    const first = page.openFirstApproverPicker();
    change(page);
    calls[0].resolve({ status: 'success', candidates: [] });
    await first;
    assert.equal(page.data.firstApproverLoading, false);
    assert.equal(page.data.firstApproverPickerVisible, false);
  }
});

test('保存期间锁定申请，明确失败后可改时长再保存且只回读一次', async () => {
  const { page, calls, draft, eventBus } = fixture();
  const events = [];
  page.onShow();
  eventBus.on('venue:changed', value => events.push(value));
  draft();
  page.setData({ scheduleVisible: true, scheduleVenueId: 'v', scheduleWeekStart: day });
  const first = page.submitBooking();
  await page.submitBooking();
  page.onSelectPurpose(tap({ text: 'Other' }));
  page.onFieldInput({ ...tap({ field: 'bookingDesc' }), detail: { value: 'Other' } });
  page.onBookingFlowSelect({ detail: { value: 1 } });
  page.onDurationTap(tap({ minutes: 120 }));
  page.closeBooking();
  assert.equal(calls.length, 1);
  assert.equal(page.data.bookingTitle, 'Meeting');
  assert.equal(page.data.bookingDesc, 'Draft');
  assert.equal(page.data.selectedFlowId, 'f');
  assert.equal(page.data.bookingTimeEnd, '13:00');
  calls[0].resolve({ status: 'invalid_params' });
  await first;
  assert.equal(page.data.bookingSaving, false);
  page.onDurationTap(tap({ minutes: 120 }));
  const retry = page.submitBooking();
  assert.equal(calls[1].request.name, 'createVenueBooking');
  assert.equal(calls[1].request.data.timeStart, day + 'T12:00');
  assert.equal(calls[1].request.data.timeEnd, day + 'T14:00');
  calls[1].resolve({ status: 'success', id: 'new' });
  await retry;
  assert.equal(page.data.bookingVisible, false);
  assert.equal(calls.length, 3);
  assert.equal(events.length, 1);
  assert.deepEqual({ ...events[0] }, { reason: 'create', bookingId: 'new' });
  assert.equal(calls[2].request.name, 'getVenueSchedule');
  const data = available();
  data.dailySchedules[0].bookedSlots = [{ id: 'new', title: 'Meeting', timeStart: '12:00', timeEnd: '14:00', status: 'approved' }];
  calls[2].resolve(data);
  await flush();
  assert.equal(page.data.timetableColumns[0].eventBlocks[0].label, 'Meeting');
  eventBus.emit('venue:changed', { reason: 'create', bookingId: 'new' });
  assert.equal(calls.length, 4);
  assert.equal(calls[3].request.name, 'getVenueSchedule');
  calls[3].resolve(available());
  await flush();
  assert.equal(page.data.timetableColumns[0].eventBlocks.length, 0);
});

test('提交后切后台，返回时提示结果待确认，不自动重发', async () => {
  for (const late of [true, false]) {
    const { page, calls, alerts, draft } = fixture();
    draft();
    const first = page.submitBooking();
    page.onHide();
    if (late) page.onShow();
    calls[0].resolve({ status: 'success', id: 'new' });
    await first;
    if (!late) page.onShow();
    assert.equal(calls.length, 1);
    assert.deepEqual(alerts, ['unknown']);
    assert.equal(page.data.bookingSaving, false);
    assert.equal(page.data.bookingTitle, 'Meeting');
  }
});

test('前台到截止分钟就停用原时段，保留草稿，改选后允许提交', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse(day + 'T11:29:59+08:00') });
  const { page, calls, draft } = fixture();
  page.onShow();
  page.data.venues[0].bookingWindow = { deadlineAdvanceMode: 'duration', deadlineAdvanceMinutes: 30 };
  draft(false);
  const initial = page._loadScheduleForDate(day, '12:00');
  calls[0].resolve(available());
  await initial;
  assert.equal(page.data.bookingTimeStart, '12:00');
  t.mock.timers.tick(1000);
  assert.ok(page.data.bookingTimeIssue);
  assert.equal(page.data.timeStartInput, '12:00');
  assert.equal(page.data.bookingTimeStart, '');
  assert.equal(page.data.bookingDesc, 'Draft');
  await page.submitBooking();
  assert.equal(calls.length, 1);
  assert.equal(page._setStartTime('12:01'), true);
  const saved = page.submitBooking();
  assert.equal(calls[1].request.data.timeStart, day + 'T12:01');
  calls[1].resolve({ status: 'success' });
  await saved;
  assert.equal(page.data.bookingVisible, false);
  assert.equal(page._bookingClock, null);
});

test('系统刚到开始分钟、后台过夜和提前截止都不提交，草稿不改签', async t => {
  const start = Date.parse(day + 'T12:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start - 3600000 });
  for (const [offset, deadline, background] of [[0, 0, false], [43200000, 0, true], [-1800000, 30, true]]) {
    t.mock.timers.setTime(start - 3600000);
    const { page, calls, draft } = fixture();
    page.onShow();
    if (deadline) page.data.venues[0].bookingWindow = { deadlineAdvanceMode: 'duration', deadlineAdvanceMinutes: deadline };
    draft();
    if (background) page.onHide();
    t.mock.timers.setTime(start + offset);
    if (background) page.onShow();
    await page.submitBooking();
    assert.equal(calls.length, 0);
    assert.ok(page.data.bookingTimeIssue);
    assert.equal(page.data.timeStartInput, '12:00');
    assert.equal(page.data.bookingTitle, 'Meeting');
    page.onHide();
  }
});

test('前台恢复原周，去掉过期入口，同步已改或已撤回的详情', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse(day + 'T09:59:30+08:00') });
  const { page, calls } = fixture();
  const first = page.openSchedule(tap({ id: 'v' }));
  const response = available();
  const slot = { id: 'A', title: 'Meeting', status: 'pending', timeStart: '14:00', timeEnd: '15:00' };
  response.dailySchedules[0].bookedSlots = [slot];
  calls[0].resolve(response);
  await first;
  page.onTimetableBlockTap(tap({ block: page.data.timetableColumns[0].eventBlocks[0] }));
  page.onHide();
  t.mock.timers.tick(3600000);
  page.onShow();
  assert.equal(calls[1].request.data.dateFrom, day);
  response.dailySchedules[0].bookedSlots = [{ ...slot, title: 'Updated' }];
  calls[1].resolve(response);
  await flush();
  assert.equal(page.data.bookingDetail.title, 'Updated');
  assert.equal(page.data.timetableColumns[0].timeTargets[0].time, '11:00');
  page.onHide();
  page.onShow();
  calls[2].resolve(available());
  await flush();
  assert.equal(page.data.bookingDetailVisible, false);
  assert.equal(page.data.bookingDetail, null);
  page.onHide();
});

test('取消后迅速切回前台，先等操作结束，再只读一次更新列表', async () => {
  const { page, calls } = fixture();
  const row = { id: 'A', status: 'pending' };
  page.setData({ activeTab: 'bookings' });
  page.refreshManagementAccess = () => page._applyVenueAccess({ mode: 'legacy' }, true);
  page.onShow();
  calls[0].resolve({ status: 'success', bookings: [row] });
  await flush();
  page.cancelMyBooking(tap({ id: 'A' }));
  await flush();
  page.onHide();
  page.onShow();
  page.cancelMyBooking(tap({ id: 'A' }));
  await flush();
  assert.equal(calls.length, 2);
  calls[1].resolve({ status: 'success' });
  await flush();
  assert.deepEqual(calls.map(c => c.request.name), ['listMyVenueBookings', 'cancelVenueBooking', 'listMyVenueBookings']);
  calls[2].resolve({ status: 'success', bookings: [{ ...row, status: 'cancelled' }] });
  await flush();
  assert.equal(page.data.myBookings[0].displayStatus, 'cancelled');
  assert.equal(page.data.myBookings[0]._canCancel, false);
  page.onHide();
});

async function openAdminWeek() {
  let context = 'first';
  const calls = [], alerts = [];
  const wx = { getStorageSync: key => key === 'activeContextId' ? context : '',
    showLoading() {}, hideLoading() {}, showModal: options => alerts.push(options.content) };
  const session = { exports: {} };
  const sessionFile = load.resolve('../../../../utils/orgSession');
  runInNewContext(fs.readFileSync(sessionFile, 'utf8'), { wx, module: session, require: createRequire(sessionFile) });
  const page = require('../../../../scripts/lib/loadVenueManagementPage')({
    wx, Date, require(name) {
      if (name.endsWith('/orgSession')) return session.exports;
      if (name.endsWith('/dateTime') || name.endsWith('/adminTimeSelection')) return load(name);
      if (name.endsWith('/authorizationAccess')) return { readCurrentAuthorizationAccess: async () => ({
        mode: 'enforced', grantedCapabilities: ['venue.resources.read', 'venue.bookings.createApproved']
      }) };
      if (name.endsWith('/adminPermissions')) return { filterTabs: () => ['venue'] };
      if (name.endsWith('/authContext')) return { getRuntimeProfile: () => ({}) };
      if (name.endsWith('/actionFeedback')) return key => alerts.push(key);
      if (name.endsWith('/api')) return {
        callFunction: request => new Promise(resolve => calls.push({ request, resolve })),
        showShortToast: text => alerts.push(text), getErrorText: load(name).getErrorText
      };
      return {};
    }
  });
  Object.assign(page, { setData(patch) { Object.assign(this.data, patch); },
    bindDialogKeyboard() {}, unbindDialogKeyboard() {}, releaseDialogScrollLock() {}, loadReferenceData() {},
    loadVenues() { this.setData({ venues: [{ id: 'v', name: 'Room' }] }); }
  });
  page.onShow();
  await flush();
  page._setScheduleWeek(day);
  const week = page.openVenueSchedule(tap({ id: 'v' }));
  return { page, calls, alerts, week, switchRole() { context = 'second'; } };
}

test('管理员周表和快速借用读取中退后台，保留所选周及原时刻，旧响应不回填', async () => {
  const { page, calls, week } = await openAdminWeek();
  page.onHide();
  page.onShow();
  await flush();
  calls[0].resolve({ status: 'error' });
  await week;
  assert.equal(calls[1].request.data.dateFrom, day);
  calls[1].resolve(available());
  await flush();
  assert.equal(page.data.timetableColumns[0].date, day);
  assert.equal(page.data.scheduleWeekLabel, load('../../../../locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking').weekFrom(day));
  page.onTimeTargetTap(tap({ date: day, time: '10:00' }));
  page.onHide();
  calls[2].resolve({ status: 'error' });
  page.onShow();
  await flush();
  assert.deepEqual(calls[2].request, calls[3].request);
  calls[3].resolve(available());
  await flush();
  assert.equal(page.data._adminDayData.date, day);
  assert.equal(page.data.adminBookingTimeStart, '10:00');
  assert.equal(page.data.adminBookingTimeEnd, '11:00');
  page.closeAdminBooking();
  assert.equal(calls[4].request.data.dateFrom, day);
  calls[4].resolve(available());
  await flush();
  assert.equal(page.data.timetableColumns.length, 7);
  page.onUnload();
});

for (const mode of ['beforeShow', 'afterShow', 'failure', 'switchRole']) {
  test('管理员补录时切后台，返回后处理原回执且不重复提交 ' + mode, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse(day + 'T15:00:00+08:00') });
    const { page, calls, alerts, week, switchRole } = await openAdminWeek();
    calls[0].resolve(available());
    await week;
    page.onTimeTargetTap(tap({ date: day, time: '10:00' }));
    calls[1].resolve(available());
    await flush();
    page.onAdminFieldInput({ ...tap({ field: 'adminBookingTitle' }), detail: { value: 'Meeting' } });
    const saved = page.submitAdminBooking();
    assert.equal(calls[2].request.name, 'createAdminVenueBooking');
    assert.equal(calls[2].request.data.timeStart, day + 'T10:00');
    page.onHide();
    if (mode === 'switchRole') switchRole();
    if (mode === 'afterShow') {
      page.onShow();
      await flush();
      assert.equal(page.data.adminBookingSaving, true);
      await page.submitAdminBooking();
    }
    calls[2].resolve({ status: mode === 'failure' ? 'invalid_params' : 'success' });
    await saved;
    if (mode !== 'afterShow') {
      assert.equal(alerts.length, 0);
      page.onShow();
      await flush();
    }
    assert.equal(calls.filter(c => c.request.name === 'createAdminVenueBooking').length, 1);
    assert.equal(page.data.adminBookingSaving, false);
    if (mode === 'failure') {
      assert.equal(page.data.adminBookingVisible, true);
      assert.equal(page.data.adminBookingTitle, 'Meeting');
      assert.ok(alerts[0]);
    } else if (mode === 'switchRole') {
      assert.equal(page.data.scheduleVisible, false);
      assert.equal(page.data.adminBookingTitle, '');
      assert.equal(calls.length, 3);
    } else {
      assert.equal(page.data.adminBookingVisible, false);
      assert.equal(calls[3].request.data.dateFrom, day);
      calls[3].resolve(available());
      await flush();
      assert.equal(page.data.timetableColumns[0].date, day);
    }
    page.onUnload();
  });
}
