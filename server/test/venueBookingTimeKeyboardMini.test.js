'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const vm = require('node:vm');

const file = path.resolve(__dirname, '../../miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js');
const load = createRequire(file);
const today = '2035-10-10';
const timestamp = (date, time) => Date.parse(date + 'T' + time + ':00Z');
const fixedTime = timestamp(today, '10:29');

function booking(start, end, day = today, wx = {}) {
  let definition;
  const alerts = [];
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    wx, setTimeout, clearTimeout,
    Page(value) { definition = value; },
    Date: class extends Date { static now() { return fixedTime; } },
    require(name) {
      if (name.endsWith('/operationEvents') || name.includes('/locales/')) return load(name);
      if (name.endsWith('/utils/orgSession')) return { beginRequest() {}, invalidateRequests() {} };
      if (name.endsWith('/utils/api')) return { showShortToast(value) { alerts.push(value); } };
      if (name.endsWith('/utils/dateTime')) return {
        getSystemDate: () => today,
        getSystemMinuteOfDay: () => 629,
        systemDateTimeToTimestamp: timestamp
      };
      return {};
    }
  }, { filename: file });
  const page = {
    ...definition, data: { ...definition.data, bookingStartDate: day,
      bookingTimeStart: start, bookingTimeEnd: end, bookingVisible: true,
      _dayData: { openSlots: [{ timeStart: '08:00', timeEnd: '24:00' }] } },
    setData(patch) { Object.assign(this.data, patch); },
    open(target) { this.onKbOpen({ currentTarget: { dataset: { target } } }); },
    type(digits) {
      for (const key of digits) {
        assert.ok(!this.data._kbGray[key], this.data._kbField + ' ' + key);
        this.onKbKey({ currentTarget: { dataset: { key } } });
      }
    },
    alerts
  };
  return page;
}

test('开始分钟可以输入同一小时内晚于当前时刻的时间', () => {
  const page = booking('10:30', '11:30');
  page.open('startMin');
  page.type('45');
  page.onKbConfirm();
  assert.equal(page.data.bookingTimeStart, '10:45');
  assert.equal(page.data._activeDuration, 45);
  assert.equal(page.data._kbVisible, false);
  assert.equal(page.alerts.length, 0);
});

test('结束分钟按完整两位数判断，保留有效十位并排除不可用个位', () => {
  const page = booking('10:30', '10:40');
  page.data._dayData.bookedSlots = [{ timeStart: '10:46', timeEnd: '11:00' }];
  page.open('endMin');
  page.type('4');
  assert.equal(page.data._kbGray[7], true);
  page.type('6');
  page.onKbConfirm();
  assert.equal(page.data.bookingTimeEnd, '10:46');
  assert.equal(page.data._activeDuration, 16);
  assert.equal(page.alerts.length, 0);
});

test('09、19、23 点均可输入同一小时内较晚的结束时间', () => {
  for (const hour of ['09', '19', '23']) {
    const page = booking(hour + ':30', hour + ':40', '2035-10-11');
    page.open('endHour');
    page.type(hour);
    assert.equal(page.data._kbField, 'min');
    page.type('50');
    page.onKbConfirm();
    assert.equal(page.data.bookingTimeEnd, hour + ':50');
    assert.equal(page.alerts.length, 0);
  }
});

test('切换时分字段及退格后仍按分钟检查，不能越过活动占用或未开放时段', () => {
  const page = booking('10:30', '10:40');
  page.data._dayData.activitySlots = [{ timeStart: '10:47', timeEnd: '11:00' }];
  page.open('endHour');
  page.onKbSwitchField({ currentTarget: { dataset: { field: 'min' } } });
  page.type('4');
  assert.equal(page.data._kbGray[8], true);
  page.onKbBackspace();
  page.type('35');
  page.onKbConfirm();
  assert.equal(page.data.bookingTimeEnd, '10:35');
  assert.equal(page._setEndTime('10:48', { silent: true }), false);
  page.data._dayData.openSlots[0].timeEnd = '10:38';
  assert.equal(page._setEndTime('10:39', { silent: true }), false);
  assert.equal(page.data.bookingTimeEnd, '10:35');
});

test('未来日期的开放时段、活动占用和分钟边界与确认时保持一致', () => {
  const page = booking('09:30', '09:40', '2035-10-11');
  page.data._dayData.openSlots = [{timeStart:'09:20', timeEnd:'11:00'}];
  page.data._dayData.activitySlots = [{timeStart:'09:45', timeEnd:'10:40'}];
  page.open('startHour');
  assert.equal(page.data._kbGray[8], true);
  page.type('09');
  assert.equal(page.data._kbGray[1], true);
  page.type('4');
  assert.equal(page.data._kbGray[5], true);
  page.type('4');
  page.onKbConfirm();
  assert.equal(page.data.bookingTimeStart, '09:44');
  assert.equal(page.data.bookingTimeEnd, '09:45');
  page.open('endHour');
  assert.equal(page.data._kbGray[1], true);
  assert.ok(!page.data._kbGray[9]);
  page.type('09');
  page.type('45');
  page.onKbConfirm();
  assert.equal(page.alerts.length, 0);
});

test('预约窗口的最早截止和最远开放边界，同一小时按分钟限制', () => {
  const page = booking('11:10', '12:10');
  page.data.bookingVenueId = 'v';
  page.data.venues = [{id:'v', bookingWindow:{openAdvanceMode:'minutes', openAdvanceMinutes:60,
    deadlineAdvanceMode:'minutes', deadlineAdvanceMinutes:30}}];
  page.open('startHour');
  assert.equal(page.data._kbGray[0],true);
  page.type('1');
  assert.equal(page.data._kbGray[0],true);
  assert.equal(page.data._kbGray[2],true);
  page.type('1');
  page.type('3');
  assert.equal(page.data._kbGray[0],true);
  page.onKbBackspace();
  page.type('29');
  page.onKbConfirm();
  assert.equal(page.data.bookingTimeStart,'11:29');
});

test('时间键盘展开时不能同时打开审批人选择器，点击遮罩只收回键盘', async () => {
  const page = booking('10:30', '11:30');
  Object.assign(page.data, { bookingVenueId:'v', selectedFlowId:'f', selectedFlowAllowDesignateFirst:true });
  page.open('startMin');
  page.type('42');
  await page.openFirstApproverPicker();
  assert.equal(page.data.firstApproverPickerVisible,false);
  assert.equal(page.data._kbVisible,true);
  page.onKbClose();
  assert.equal(page.data._kbVisible,false);
  assert.equal(page.data.bookingVisible,true);
  assert.equal(page.data.bookingTimeStart,'10:42');
  const markup = fs.readFileSync(file.slice(0,-3) + '.wxml','utf8');
  assert.ok(markup.includes('class="time-keyboard-mask" catchtap="onKbClose" catchtouchmove="noop"'));
});

test('预约时轴旋转后重算宽度，忽略旧方向和关闭后的测量结果', () => {
  const callbacks = [];
  const query = { select() { return this; }, boundingClientRect() { return this; }, exec(cb) { callbacks.push(cb); } };
  const page = booking('06:00', '18:00', today, { nextTick(cb) { cb(); }, createSelectorQuery() { return query; } });
  page.applyNavigationBarMetrics = () => {};
  page.data.timelineBlocks = [{}];
  page._dragHandle = 'end';
  page.onResize();
  page.onResize();
  assert.equal(page._dragHandle, null);
  callbacks[1]([{ width: 400 }]);
  callbacks[0]([{ width: 800 }]);
  assert.equal(page.data._timelineWidth, 400);
  assert.equal(page.data.startHandleX, 100);
  assert.equal(page.data.endHandleX, 300);
  page.onResize();
  page._cancelBookingDay();
  callbacks[2]([{ width: 900 }]);
  assert.equal(page.data._timelineWidth, 400);
  page.onResize();
  callbacks[3]([]);
  assert.ok(page._timelineRetry);
  page._cancelBookingDay();
  assert.equal(page._timelineRetry, null);
});

test('预约保留零点与一分钟时段，最晚结束时间与服务端同日解析一致', () => {
  const { parseSystemDateTime } = require('../src/utils/dateTime');
  const date = '2035-10-11';
  const page = booking('00:00', '00:01', date, { nextTick(cb) { cb(); } });
  page.data._dayData.openSlots[0].timeStart = '00:00';
  assert.equal(page._setStartTime('00:00'), true);
  assert.equal(page._setEndTime('00:01'), true);
  assert.equal(page.data._activeDuration, 1);
  assert.equal(page._setEndTime('00:00', { silent: true }), false);
  assert.equal(page._setStartTime('23:30'), true);
  assert.equal(page.data.bookingTimeEnd, '23:59');
  assert.equal(page.data._activeDuration, 29);
  assert.ok(parseSystemDateTime(date + 'T' + page.data.bookingTimeEnd, 8));
  assert.equal(parseSystemDateTime(date + 'T24:00', 8), null);
  assert.equal(page._setEndTime('23:45'), true);
  page.onDurationTap({ currentTarget: { dataset: { minutes: 30 } } });
  assert.equal(page.alerts.length, 1);
  assert.equal(page.data.bookingTimeEnd, '23:45');
  assert.equal(page.data._activeDuration, 15);
  assert.equal(page._setEndTime('24:00'), false);
  assert.equal(page._setStartTime('23:59'), false);
  assert.ok(page._validateRange(page.data._dayData, date, '23:30', '24:00'));
  page.data._timelineWidth = 200;
  page._updateHandlePositions();
  page.onHandleTouchStart({ currentTarget: { dataset: { handle: 'end' } }, touches: [{ clientX: 100 }] });
  page.onHandleTouchMove({ touches: [{ clientX: 310 }] });
  page.onHandleTouchEnd();
  assert.equal(page.data.bookingTimeEnd, '23:59');
  assert.equal(page._setStartTime('23:58'), true);
  assert.equal(page.data._activeDuration, 1);
  assert.equal(page._setStartTime('23:29'), true);
  page.onDurationTap({ currentTarget: { dataset: { minutes: 30 } } });
  assert.equal(page.data._activeDuration, 30);
  assert.equal(page.data.bookingTimeEnd, '23:59');
});

test('预约排期加载中不接受旧手柄，隐藏或卸载后不重新测量和启动定时器', () => {
  for (const action of ['onHide', 'onUnload']) {
    const ticks = [], measurements = [];
    const query = { select() { return this; }, boundingClientRect() { return this; }, exec(cb) { measurements.push(cb); } };
    const page = booking('10:30', '11:00', today, { nextTick(cb) { ticks.push(cb); }, createSelectorQuery() { return query; } });
    Object.assign(page, { applyNavigationBarMetrics() {}, unbindDialogKeyboard() {}, releaseDialogScrollLock() {} });
    page.data.timelineBlocks = [{}];
    page.data.bookingScheduleLoading = true;
    page.onHandleTouchStart({ currentTarget: { dataset: { handle: 'start' } }, touches: [{ clientX: 100 }] });
    assert.ok(!page._dragHandle);
    page.data.bookingScheduleLoading = false;
    page._queryTimelineWidth();
    measurements.shift()([]);
    assert.ok(page._timelineRetry);
    page.onResize();
    page[action]();
    ticks.shift()();
    assert.equal(measurements.length, 0);
    assert.equal(page._timelineRetry, null);
  }
});
