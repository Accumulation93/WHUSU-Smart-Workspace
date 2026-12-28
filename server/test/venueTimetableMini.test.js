'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const loadAdmin = require('../../scripts/lib/loadVenueManagementPage');
const dates = require('../../miniprogram/utils/dateTime');
const source = path.resolve(__dirname, '../../miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js');
const load = createRequire(source);
const initial = '2035-10-08';
const tap = (date, time) => ({ currentTarget: { dataset: { date, time } }, detail: { y: 320 } });
const success = date => ({ status: 'success', dailySchedules: [
  { date, openSlots: [{ timeStart: '00:00', timeEnd: '24:00' }] }
] });
function fixture(admin, checkAvailability) {
  let page, seq = 0, hidden = 0;
  const calls = [], alerts = [], forms = [];
  const wx = { showLoading() {}, hideLoading() { hidden++; }, showModal(options) { alerts.push(options.content); } };
  const environment = { wx, Page(value) { page = value; }, require(name) {
    if (name.includes('/locales/')) return load(name);
    if (name.endsWith('/dateTime')) return dates;
    if (name.endsWith('/actionFeedback')) return value => alerts.push(value);
    if (name.endsWith('/venueBookingDetail')) return load(name);
    if (name.endsWith('/orgSession')) return { beginRequest: () => ++seq, isRequestCurrent: (_, n) => n === seq };
    if (name.endsWith('/appToast')) return wx;
    if (name.endsWith('/api')) return {
      callFunction: request => new Promise((resolve, reject) => calls.push({ request, resolve, reject })),
      showShortToast(value) { alerts.push(value); }, getErrorText: load('../../../../utils/api').getErrorText
    };
    return {};
  } };
  if (admin) page = loadAdmin(environment);
  else vm.runInNewContext(fs.readFileSync(source, 'utf8'), environment);
  Object.assign(page.data, { scheduleVenueId: 'v', scheduleVisible: true, scheduleWeekStart: initial,
    authorizationEnforced: true, actionCapabilities: { 'venue.bookings.createApproved': true } });
  page.setData = delta => Object.assign(page.data, delta);
  if (!checkAvailability) page._openBookingForm = page._loadAdminAvailability = (date, time) => forms.push({ date, time });
  const read = () => admin ? page.loadVenueTimetable() : page.loadTimetable();
  const close = () => admin ? page.closeVenueSchedule() : page.closeSchedule();
  return { page, calls, forms, alerts, read, close, hidden: () => hidden };
}

test('管理端日程初始化和前后切周都按请求的起始日期显示整周标题', async () => {
  const { page, calls } = fixture(true);
  const copy = load('../../../../locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking');
  page._initWeekStart();
  const monday = page.data.scheduleWeekStart;
  assert.equal(page.data.scheduleWeekLabel, copy.weekFrom(monday));
  for (const [index, change] of ['onTimetableNextWeek', 'onTimetablePrevWeek'].entries()) {
    page[change]();
    const date = calls[index].request.data.dateFrom;
    assert.equal(date, index === 0 ? dates.addDateDays(monday, 7) : monday);
    assert.equal(page.data.scheduleWeekLabel, copy.weekFrom(date));
    calls[index].resolve(success(date));
    await new Promise(resolve => setImmediate(resolve));
  }
});

for (const admin of [false, true]) {
  const title = admin ? '管理端' : '普通端';
  test(title + '切周途中、读取失败及成功重试后都只允许当周单元打开表单', async () => {
    const { page, calls, forms, alerts, read } = fixture(admin);
    const start = read();
    calls[0].resolve(success(initial));
    await start;
    assert.equal(page.data.timetableColumns.length, 7);
    assert.equal(page.data.timetableColumns[0].timeTargets.at(-1).time, '23:30');
    page.onTimetableNextWeek();
    assert.equal(calls[1].request.data.dateFrom, '2035-10-15');
    assert.equal(calls[1].request.data.dateTo, '2035-10-21');
    assert.equal(page.data.timetableColumns.length, 0);
    if (!admin) assert.equal(page._getScheduleDayData(initial), null);
    calls[1].resolve({ status: 'error' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(alerts.length, 1);
    page.onTimeTargetTap(tap(initial, '23:30'));
    assert.equal(forms.length, 0);
    const retry = read();
    calls[2].resolve(success('2035-10-15'));
    await retry;
    page.onTimeTargetTap(tap('2035-10-15', '23:30'));
    assert.deepEqual(forms, [{ date: '2035-10-15', time: '23:30' }]);
  });
  test(title + '迟到失败不影响新请求，成功响应缺失日程时提示，关闭后不回填', async () => {
    const { page, calls, alerts, read, close, hidden } = fixture(admin);
    const older = read(), newer = read();
    calls[0].reject(new Error('network'));
    await older;
    assert.equal(hidden(), 0);
    assert.equal(alerts.length, 0);
    calls[1].resolve({ status: 'success' });
    await newer;
    assert.equal(alerts.length, 1);
    assert.equal(hidden(), 1);
    assert.equal(page.data.timetableColumns.length, 0);
    const late = read();
    close();
    calls[2].resolve(success(initial));
    await late;
    assert.equal(page.data.timetableColumns.length, 0);
    assert.equal(hidden(), 2);
  });
}

test('普通端空白与日期表头不会用屏幕纵坐标猜测借用时间', async () => {
  const { page, calls, forms, alerts, read } = fixture(false);
  const start = read();
  calls[0].resolve(success(initial));
  await start;
  page.onTimetableOpenTap(tap(initial));
  assert.deepEqual(forms, []);
  assert.equal(alerts.length, 1);
});

function adminDraft() {
  const data = fixture(true);
  const {page}=data;
  const day=success(initial).dailySchedules[0];
  page.setData({scheduleVenueName:'Meeting room',timetableColumns:[{date:initial,timeTargets:[{time:'09:00'}]}]});
  page.onTimeTargetTap(tap(initial,'09:00'));
  page.onAdminFieldInput({currentTarget:{dataset:{field:'adminBookingTitle'}},detail:{value:'Meeting'}});
  page.setData({adminBookingTimeEnd:'10:00',_adminDayData:day});
  return data;
}

test('管理员预约锁定打开时的场地和日期，事由为空、场地变化、无日程或角色无权均不写入', async () => {
  const {page,calls,alerts}=adminDraft();
  assert.equal(page.data.adminBookingVenueId,'v');
  assert.equal(page.data.adminBookingVenueName,'Meeting room');
  page.setData({adminBookingTitle:'    '});
  await page.submitAdminBooking();
  assert.ok(alerts.pop());
  page.setData({adminBookingTitle:'Meeting',scheduleVenueId:'v2'});
  await page.submitAdminBooking();
  assert.equal(alerts.pop(),'changed');
  page.setData({scheduleVenueId:'v',_adminDayData:success('2035-10-15').dailySchedules[0]});
  await page.submitAdminBooking();
  assert.equal(alerts.pop(),'changed');
  page.setData({_adminDayData:null});
  await page.submitAdminBooking();
  assert.equal(alerts.pop(),'changed');
  page.setData({actionCapabilities:{}});
  await page.submitAdminBooking();
  assert.equal(alerts.pop(),'forbidden');
  assert.equal(calls.length,0);
});

test('管理员重复点击只保存一次，失败后保留草稿重试，成功后回读原场地排期', async () => {
  const {page,calls,alerts}=adminDraft();
  const pending=page.submitAdminBooking();
  await page.submitAdminBooking();
  page.closeAdminBooking();
  page.closeVenueSchedule();
  page.onAdminSelectPurpose({currentTarget:{dataset:{text:'stale'}}});
  page.onAdminFieldInput({currentTarget:{dataset:{field:'adminBookingTitle'}},detail:{value:'stale'}});
  assert.equal(page.data.adminBookingTitle,'Meeting');
  assert.equal(page.data.adminBookingVisible,true);
  assert.equal(page.data.scheduleVisible,true);
  assert.equal(calls.length,1);
  calls[0].reject(new Error('test'));
  await pending;
  assert.equal(page.data.adminBookingVisible,true);
  assert.equal(page.data.adminBookingSaving,false);
  assert.ok(alerts.pop());
  const retry=page.submitAdminBooking();
  const write=calls[1].request;
  assert.equal(write.name,'createAdminVenueBooking');
  assert.equal(write.data.venueId,'v');
  assert.equal(write.data.title,'Meeting');
  assert.equal(write.data.timeStart,initial+'T09:00');
  assert.equal(write.data.timeEnd,initial+'T10:00');
  calls[1].resolve({status:'success'});
  await retry;
  assert.equal(page.data.adminBookingVisible,false);
  assert.equal(page.data.adminBookingSaving,false);
  assert.equal(calls[2].request.name,'getVenueSchedule');
  assert.equal(calls[2].request.data.venueId,'v');
  const schedule=success(initial);
  schedule.dailySchedules[0].bookedSlots=[{title:write.data.title,timeStart:'09:00',timeEnd:'10:00',status:'approved'}];
  calls[2].resolve(schedule);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(page.data.timetableColumns.length,7);
  assert.ok(page.data.timetableColumns[0].eventBlocks.some(row=>row.label==='Meeting'));
});

test('不同场地的管理端申请不能被上一份迟到的响应关闭或解锁', async () => {
  const {page,calls,alerts}=adminDraft();
  const first=page.submitAdminBooking();
  page.setData({scheduleVenueId:'next',adminBookingVenueId:'next',adminBookingTitle:'Next',adminBookingSaving:false});
  const second=page.submitAdminBooking();
  calls[0].resolve({status:'success'});
  await first;
  assert.equal(alerts.length,0);
  assert.equal(page.data.adminBookingVisible,true);
  assert.equal(page.data.adminBookingSaving,true);
  assert.equal(page.data.adminBookingTitle,'Next');
  calls[1].reject(new Error('test'));
  await second;
  assert.equal(page.data.adminBookingSaving,false);
  assert.equal(page.data.adminBookingVisible,true);
});

test('普通端和管理端查询可借时段失败都提示读取失败，保留明确的权限提示', async () => {
  const feedback = load('../../../../locales/zh-CN/requestFeedback');
  for (const admin of [false, true]) {
    const { page, calls, alerts } = fixture(admin, true);
    page.setData({ bookingVenueId: 'v', bookingVisible: true, adminBookingVisible: true });
    for (const status of ['error', 'forbidden']) {
      const pending = admin ? page._loadAdminAvailability(initial) : page._loadScheduleForDate(initial);
      calls.at(-1).resolve({ status });
      await pending;
      assert.equal(alerts.pop(), status === 'error' ? feedback.readFailed : feedback.forbidden);
    }
  }
});

test('管理员代订区分未确认和明确拒绝，保留草稿且不自动重发', async () => {
  const feedback = load('../../../../locales/zh-CN/requestFeedback');
  for (const status of ['error', 'unrecognized_response', 'forbidden', 'invalid_params']) {
    const { page, calls, alerts } = adminDraft();
    const pending = page.submitAdminBooking();
    calls[0].resolve({ status });
    await pending;
    const expected = status === 'forbidden' ? feedback.forbidden : status === 'invalid_params' ? feedback.invalidInput : 'unknown';
    assert.deepEqual(alerts, [expected]);
    assert.equal(calls.length, 1);
    assert.equal(page.data.adminBookingVisible, true);
    assert.equal(page.data.adminBookingSaving, false);
    assert.equal(page.data.adminBookingTitle, 'Meeting');
  }
});
