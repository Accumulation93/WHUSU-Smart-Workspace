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
    wx, Page: value => { page = value; },
    require(name) {
      if (name.endsWith('/orgSession')) return session.exports;
      if (name.includes('/locales/') || name.endsWith('/dateTime') || name.endsWith('/venueBookingDetail')) return load(name);
      if (name.endsWith('/eventBus')) return bus.exports;
      if (name.endsWith('/api')) return {
        callFunction: request => new Promise((resolve, reject) => calls.push({ request, resolve, reject })),
        showShortToast: value => alerts.push(value), getErrorText: load(name).getErrorText
      };
      if (name.endsWith('/appToast')) return {
        showLoading() { loading = true; }, hideLoading() { loading = false; },
        showModal: options => alerts.push(options.content)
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
