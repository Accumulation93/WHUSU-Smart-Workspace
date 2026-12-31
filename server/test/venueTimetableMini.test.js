'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const loadAdmin = require('../../scripts/lib/loadVenueManagementPage');
const { walkElements } = require('../../scripts/lib/wxmlElements');
const dates = require('../../miniprogram/utils/dateTime');
const source = path.resolve(__dirname, '../../miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js');
const load = createRequire(source);
const initial = '2035-10-08';
const tap = (date, time) => ({ currentTarget: { dataset: { date, time } }, detail: { y: 320 } });
const success = date => ({ status: 'success', dailySchedules: [
  { date, openSlots: [{ timeStart: '00:00', timeEnd: '24:00' }] }
] });
function fixture(admin, checkAvailability, now) {
  let page, seq = 0, hidden = 0;
  const calls = [], alerts = [], forms = [];
  const wx = { nextTick() {}, showLoading() {}, hideLoading() { hidden++; }, showModal(options) { alerts.push(options.content); } };
  const environment = { wx, Page(value) { page = value; }, require(name) {
    if (name.endsWith('/operationEvents') || name.includes('/locales/')) return load(name);
    if (name.endsWith('/dateTime')) return now === undefined ? dates : {
      ...dates, getSystemDate: () => dates.getSystemDate(now, 8), getSystemMinuteOfDay: () => dates.getSystemMinuteOfDay(now, 8)
    };
    if (name.endsWith('/actionFeedback')) return value => alerts.push(value);
    if (name.endsWith('/adminTimeSelection')) return load(name);
    if (name.endsWith('/venueBookingDetail')) return load(name);
    if (name.endsWith('/orgSession')) return { beginRequest: () => ++seq, isRequestCurrent: (_, n) => n === seq };
    if (name.endsWith('/appToast')) return wx;
    if (name.endsWith('/api')) return {
      callFunction: request => new Promise((resolve, reject) => calls.push({ request, resolve, reject })),
      showShortToast(value) { alerts.push(value); }, getErrorText: load('../../../../utils/api').getErrorText
    };
    return {};
  } };
  if (now !== undefined) environment.Date = class extends Date { static now() { return now; } };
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

test('次周申请关闭后，从另一场地卡片新建只查询和提交项目当天，原草稿不受影响', async () => {
  const now = Date.parse('2035-10-07T23:00:00Z');
  const { page, calls, read } = fixture(false, true, now);
  const later = '2035-10-15';
  page.setData({ scheduleWeekStart: later, canSubmitVenueBooking: true, venues: [{ id: 'B', name: 'Room B' }] });
  page.loadApprovalFlowOptions = page.loadPendingCount = page._emitVenueChanged = () => {};
  const timetable = read();
  calls[0].resolve(success(later));
  await timetable;
  page.onTimeTargetTap(tap(later, '13:30'));
  calls[1].resolve(success(later));
  await new Promise(resolve => setImmediate(resolve));
  page._initWeekStart();
  assert.equal(page.data.bookingStartDate, later);
  assert.equal(page.data.bookingTimeStart, '13:30');
  page.closeBooking();
  page.closeSchedule();
  page.openBooking({ currentTarget: { dataset: { id: 'B' } } });
  assert.deepEqual({ ...calls[2].request.data }, { venueId: 'B', dateFrom: initial, dateTo: initial });
  const day = success(initial);
  day.dailySchedules[0].openSlots = [{ timeStart: '09:00', timeEnd: '18:00' }];
  calls[2].resolve(day);
  await new Promise(resolve => setImmediate(resolve));
  for (const field of ['bookingStartDate', 'bookingEndDate', 'bookingStartDateDisplay', 'bookingEndDateDisplay']) {
    assert.equal(page.data[field], initial);
  }
  page.onFieldInput({ currentTarget: { dataset: { field: 'bookingTitle' } }, detail: { value: 'New meeting' } });
  const save = page.submitBooking();
  const write = calls[3].request;
  assert.equal(write.name, 'createVenueBooking');
  assert.equal(write.data.venueId, 'B');
  assert.equal(write.data.timeStart, initial + 'T09:00');
  assert.equal(write.data.timeEnd, initial + 'T10:00');
  calls[3].resolve({ status: 'success', id: 'new' });
  await save;
  const refresh = page.loadMyBookings();
  assert.equal(calls[4].request.name, 'listMyVenueBookings');
  calls[4].resolve({ status: 'success', bookings: [{ ...write.data, id: 'new', status: 'approved' }] });
  await refresh;
  assert.equal(page.data.myBookings[0].timeStart, initial + 'T09:00');
});

test('周表选中的时刻在日程重查时被占用，保留原时刻供改选，只提交新时段并回读', async () => {
  const { page, calls, alerts, read } = fixture(false, true);
  const markup = fs.readFileSync(source.replace('.js', '.wxml'), 'utf8');
  const submit = markup.split('\n').find(line => line.includes('catchtap="submitBooking"'));
  const disabled = submit.split('disabled="{{')[1].split('}}"')[0];
  const blocked = () => Boolean(vm.runInNewContext(disabled, { ...page.data }));
  const beforeEndLabel = markup.slice(0, markup.indexOf('{{localeCopy.copy_2bd6adcbb9}}'));
  const endCondition = beforeEndLabel.slice(beforeEndLabel.lastIndexOf('wx:if="{{') + 'wx:if="{{'.length).split('}}"')[0];
  const showsEndField = () => Boolean(vm.runInNewContext(endCondition, { ...page.data }));
  assert.ok(markup.includes('{{bookingTimeIssue}}'));
  assert.ok(markup.includes('fmt.hour(timeStartInput)') && markup.includes('fmt.min(timeStartInput)'));
  page.setData({ canSubmitVenueBooking: true });
  page.loadApprovalFlowOptions = page.loadPendingCount = page._emitVenueChanged = () => {};
  const week = read();
  calls[0].resolve(success(initial));
  await week;
  page.onTimeTargetTap(tap(initial, '10:30'));
  page.onFieldInput({ currentTarget: { dataset: { field: 'bookingTitle' } }, detail: { value: 'Meeting' } });
  assert.equal(calls[1].request.data.dateTo, initial);
  const day = success(initial);
  day.dailySchedules[0].bookedSlots = [{ timeStart: '10:30', timeEnd: '11:30' }];
  calls[1].resolve(day);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.bookingTimeIssue, page.data.localeCopy.occupiedRange('10:30'));
  assert.equal(page.data.bookingScheduleError, '');
  assert.equal(page.data.timeStartInput, '10:30');
  assert.equal(page.data.bookingTimeStart, '');
  assert.equal(page.data.bookingTimeEnd, '');
  assert.equal(page.data.timelineSelection, null);
  assert.equal(blocked(), true);
  assert.equal(showsEndField(), false, '冲突时仅提示真实原因，不重复要求先选开始时间');
  await page.submitBooking();
  assert.equal(calls.length, 2);
  assert.equal(alerts.pop(), page.data.bookingTimeIssue);
  const hour = { currentTarget: { dataset: { target: 'startHour' } } };
  page.onKbOpen(hour);
  assert.equal(page.data._kbHourVal, '10');
  assert.equal(page.data._kbMinVal, '30');
  page.onKbClose();
  assert.equal(blocked(), true);
  assert.equal(showsEndField(), false);
  assert.equal(alerts.length, 0);
  page.onKbOpen(hour);
  for (const key of '1200') page.onKbKey({ currentTarget: { dataset: { key } } });
  page.onKbConfirm();
  assert.equal(page.data.bookingTimeIssue, '');
  assert.equal(page.data.bookingTimeStart, '12:00');
  assert.equal(page.data.bookingTimeEnd, '13:00');
  assert.equal(blocked(), false);
  assert.equal(showsEndField(), true);
  const save = page.submitBooking();
  const write = calls[2].request;
  assert.equal(write.name, 'createVenueBooking');
  assert.equal(write.data.title, 'Meeting');
  assert.equal(write.data.timeStart, initial + 'T12:00');
  assert.equal(write.data.timeEnd, initial + 'T13:00');
  calls[2].resolve({ status: 'success', id: 'booking' });
  await save;
  assert.equal(calls[3].request.name, 'getVenueSchedule');
  day.dailySchedules[0].bookedSlots.push({ title: write.data.title, status: 'approved', timeStart: '12:00', timeEnd: '13:00' });
  calls[3].resolve(day);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(page.data.timetableColumns[0].eventBlocks.some(row => row.label === 'Meeting'));
});

test('借用时间条和两张周表的图例色块不嵌入微信原生 text', () => {
  function check(markup, dotClass, expected) {
    const actual = [];
    walkElements(markup, (node, parents) => {
      if (!node.classes.includes(dotClass)) return;
      assert.equal(node.name, 'view');
      assert.ok(!parents.some(parent => parent.name === 'text'), dotClass + ' 位于 text 内会失去宽高');
      actual.push(node.classes.find(name => expected.includes(name)));
    });
    assert.deepEqual(actual, expected);
  }
  const booking = fs.readFileSync(source.replace('.js', '.wxml'), 'utf8');
  const management = fs.readFileSync(path.resolve(path.dirname(source), '../venueManage/venueManagementContent.wxml'), 'utf8');
  check(booking, 'tl-dot', ['free', 'booked', 'activity']);
  for (const markup of [booking, management]) {
    check(markup, 'tt-dot', ['open', 'booked', 'pending', 'activity', 'closed']);
  }
});

const slot = (timeStart, timeEnd) => ({ timeStart, timeEnd });
function timeline(page) {
  return Array.from(page.data.timelineBlocks, block => [
    Math.round(Number(block.left) * 14.4), Math.round(Number(block.width) * 14.4), block.status
  ]);
}

test('时间条按分钟保留相邻开放段之间的空档，区分活动和借用，重叠时不提前释放', () => {
  const { page } = fixture(false, true, Date.parse('2035-10-07T23:00:00Z'));
  const day = {
    openSlots: [slot('10:25', '12:00'), slot('09:00', '10:25')],
    bookedSlots: [slot('09:00', '10:05'), slot('10:00', '10:15')],
    activitySlots: [slot('09:45', '10:10'), slot('10:45', '12:00')]
  };
  page._applyDateSchedule(day, initial);
  assert.deepEqual(timeline(page), [
    [0, 540, 'closed'], [540, 75, 'booked'], [615, 30, 'free'], [645, 75, 'activity'], [720, 720, 'closed']
  ]);
  assert.equal(page.data.bookingTimeStart, '10:15');
  assert.equal(page.data.bookingTimeEnd, '10:45');
  assert.equal(page.data._activeDuration, 30);
  assert.equal(page._validateRange(day, initial, '10:15', '10:45'), null);
  assert.ok(page._validateRange(day, initial, '10:14', '10:45'));
  assert.ok(page._validateRange(day, initial, '10:15', '10:46'));
});

test('改选日期只有五分钟空档也能直接提交，借用记录回读原时段', async () => {
  const { page, calls, alerts } = fixture(false, true, Date.parse('2035-10-07T23:00:00Z'));
  const date = '2035-10-09';
  page.setData({ bookingVisible: true, bookingVenueId: 'v', bookingStartDate: initial, scheduleVisible: false,
    canSubmitVenueBooking: true });
  page.loadPendingCount = page._emitVenueChanged = () => {};
  const change = page.onStartDateChange({ detail: { value: date } });
  calls[0].resolve({ status: 'success', dailySchedules: [{
    date, openSlots: [slot('09:00', '12:00')], bookedSlots: [slot('09:00', '10:15'), slot('10:20', '12:00')]
  }] });
  await change;
  assert.deepEqual(alerts, []);
  assert.equal(page.data.bookingStartDate, date);
  assert.equal(page.data._activeDuration, 5);
  assert.deepEqual(timeline(page).filter(row => row[2] === 'free'), [[615, 5, 'free']]);
  assert.deepEqual(Array.from(page.data.startHours, item => item.value), [10]);
  page.onFieldInput({ currentTarget: { dataset: { field: 'bookingTitle' } }, detail: { value: 'Meeting' } });
  const save = page.submitBooking();
  assert.equal(calls[1].request.name, 'createVenueBooking');
  const saved = calls[1].request.data;
  assert.equal(saved.timeStart, date + 'T10:15');
  assert.equal(saved.timeEnd, date + 'T10:20');
  calls[1].resolve({ status: 'success', id: 'booking' });
  await save;
  const read = page.loadMyBookings();
  assert.equal(calls[2].request.name, 'listMyVenueBookings');
  calls[2].resolve({ status: 'success', bookings: [{ ...saved, id: 'booking', status: 'approved' }] });
  await read;
  assert.equal(page.data.myBookings[0].timeStart, saved.timeStart);
  assert.equal(page.data.myBookings[0].timeEnd, saved.timeEnd);
});

test('同日预约截止分钟不可选，最远开放分钟可选，窗口只限制开始时刻', () => {
  const { page } = fixture(false, true, Date.parse('2035-10-08T02:29:45Z'));
  const day = { openSlots: [slot('09:00', '12:00')] };
  const bookingWindow = {
    openAdvanceMode: 'duration', openAdvanceMinutes: 20,
    deadlineAdvanceMode: 'duration', deadlineAdvanceMinutes: 15
  };
  page.setData({ bookingVenueId: 'v', venues: [{ id: 'v', bookingWindow }] });
  page._applyDateSchedule(day, initial);
  assert.deepEqual(timeline(page), [[0, 645, 'closed'], [645, 5, 'free'], [650, 790, 'closed']]);
  assert.equal(page.data.bookingTimeStart, '10:45');
  assert.equal(page.data.bookingTimeEnd, '11:45');
  for (let minute = 644; minute <= 650; minute++) {
    assert.equal(page._isScheduleStartAllowed(day, initial, minute, bookingWindow), minute >= 645 && minute < 650);
  }
  page.setData({ venues: [] });
  page._applyDateSchedule(day, initial);
  assert.equal(page.data.bookingTimeStart, '10:30');
});

test('23:58 仍能借用一分钟，23:59 只能作为结束，次日 00:00 可单独选择', () => {
  const { page } = fixture(false, true, Date.parse('2035-10-08T15:57:10Z'));
  const day = { openSlots: [slot('00:00', '24:00')] };
  page._applyDateSchedule(day, initial);
  assert.deepEqual(timeline(page), [[0, 1438, 'closed'], [1438, 1, 'free'], [1439, 1, 'closed']]);
  assert.equal(page.data.bookingTimeStart, '23:58');
  assert.equal(page.data.bookingTimeEnd, '23:59');
  page._applyDateSchedule(day, '2035-10-09');
  assert.equal(page.data.bookingTimeStart, '00:00');
  assert.equal(page.data.bookingTimeEnd, '01:00');
});

test('当天满档与改选满档均说明没有可借时段，改选失败保留原日期', async () => {
  const { page, calls, alerts } = fixture(false, true, Date.parse('2035-10-07T23:00:00Z'));
  const full = { openSlots: [slot('09:00', '12:00')], activitySlots: [slot('09:00', '12:00')] };
  page.setData({ bookingVisible: true, bookingVenueId: 'v', bookingStartDate: initial });
  page._applyDateSchedule(full, initial);
  assert.equal(page.data.bookingTimeIssue, page.data.localeCopy.copy_824768a506);
  assert.equal(page.data.bookingTimeStart, '');
  page._applyDateSchedule({ openSlots: full.openSlots }, initial);
  const date = '2035-10-09';
  const change = page.onStartDateChange({ detail: { value: date } });
  calls[0].resolve({ status: 'success', dailySchedules: [{ ...full, date }] });
  await change;
  assert.equal(alerts.pop(), page.data.localeCopy.copy_824768a506);
  assert.equal(page.data.bookingStartDate, initial);
  assert.equal(page.data.bookingTimeStart, '09:00');
  assert.equal(page.data.bookingTimeEnd, '10:00');
  assert.equal(page.data.bookingTimeIssue, '');
});

test('管理员切到有部分占用的小时，先显示可用分钟，保留事由和说明并按所选时段保存回读', async () => {
  const {page, calls, alerts} = fixture(true, true);
  const markup = fs.readFileSync(path.resolve(path.dirname(source), '../venueManage/venueManagementContent.wxml'), 'utf8');
  let key, endKey;
  walkElements(markup, ({ name, attrs }) => {
    if (name === 'picker' && attrs.bindchange === 'onAdminStartHourChange') key = attrs['range-key'];
    if (name === 'picker' && attrs.bindchange === 'onAdminEndHourChange') endKey = attrs['range-key'];
  });
  const day = {date: initial, openSlots: [slot('10:00','12:00')], bookedSlots: [slot('10:30','11:30')]};
  page._buildAdminTimetable([day]);
  page.onTimeTargetTap(tap(initial, '10:00'));
  calls[0].resolve({status:'success', dailySchedules:[day]});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.adminBookingTimeEnd, '10:30');
  const input = (field, value) => page.onAdminFieldInput({currentTarget:{dataset:{field}},detail:{value}});
  input('adminBookingTitle', 'Meeting');
  input('adminBookingDesc', 'Keep this draft');
  assert.deepEqual(page.data.adminStartHours.map(hour => hour[key]), ['10','11:30']);
  page.onAdminStartHourChange({detail:{value:'1'}});
  assert.deepEqual(alerts, []);
  assert.equal(page.data.adminStartMinIdx, 30);
  assert.equal(page.data.adminBookingTimeStart, '11:30');
  assert.equal(page.data.adminBookingTimeEnd, '12:00');
  page.onAdminStartMinChange({detail:{value:'29'}});
  assert.ok(alerts.pop());
  assert.equal(page.data.adminStartMinIdx, 30);
  const pickEnd = value => page.onAdminEndHourChange({detail:{value:String(value)}});
  assert.equal(page.data.adminEndHours[1][endKey], '11:59');
  pickEnd(1);
  assert.equal(page.data.adminBookingTimeEnd, '11:59');
  page.onAdminEndMinChange({detail:{value:'55'}});
  assert.equal(page.data.adminBookingTimeEnd, '11:55');
  pickEnd(0);
  assert.ok(alerts.pop());
  assert.equal(page.data.adminBookingTimeEnd, '11:55');
  assert.equal(page.data.adminEndHours[2][endKey], '12:00');
  pickEnd(2);
  assert.equal(page.data.adminBookingTimeEnd, '12:00');
  assert.deepEqual(alerts, []);
  const save = page.submitAdminBooking();
  const {name, data} = calls[1].request;
  assert.equal(name,'createAdminVenueBooking');
  assert.deepEqual({...data}, {venueId:'v', title:'Meeting', description:'Keep this draft',
    timeStart:initial+'T11:30', timeEnd:initial+'T12:00'});
  calls[1].resolve({status:'success'});
  await save;
  assert.equal(calls[2].request.name,'getVenueSchedule');
  const saved = {...day, bookedSlots: day.bookedSlots.concat({...slot('11:30','12:00'),title:data.title,status:'approved'})};
  calls[2].resolve({status:'success',dailySchedules:[saved]});
  await new Promise(resolve => setImmediate(resolve));
  const block = page.data.timetableColumns[0].eventBlocks.find(row => row.label === data.title);
  assert.equal(block.booking.timeStart, '11:30');
  assert.equal(block.booking.timeEnd, '12:00');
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
