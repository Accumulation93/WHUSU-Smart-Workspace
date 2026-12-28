'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const loadPage = require('../../scripts/lib/loadVenueManagementPage');
const dates = require('../../miniprogram/utils/dateTime');
const detail = require('../../miniprogram/subpackages/venue/utils/venueBookingDetail');
const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
const event = id => ({ currentTarget: { dataset: { id } } });
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup() {
  const calls = [], issues = [];
  const state = { pending: [{ id: 'p', status: 'pending' }], timed: [], venues: [] };
  let seq = 0;
  const page = loadPage({ wx: {}, require(name) {
    if (name.endsWith('/dateTime')) return dates;
    if (name.endsWith('/venueBookingDetail')) return detail;
    if (name.endsWith('/orgSession')) return { beginRequest: () => ++seq, isRequestCurrent: (_, n) => n === seq };
    if (name.endsWith('/actionFeedback')) return key => issues.push(key);
    if (name.endsWith('/api')) return {
      async callFunction({ name, data }) {
        calls.push({ name, data });
        if (name === 'listVenues') return { status: 'success', venues: state.venues };
        if (data.status === 'pending' && !data.timeFrom) return state.error || { status: 'success', bookings: state.pending };
        return { status: 'success', bookings: state.timed.filter(row => !data.status || row.status === data.status) };
      },
      createResultError: result => result, showShortToast: text => issues.push(text)
    };
    return {};
  } });
  page.setData = patch => Object.assign(page.data, patch);
  page._initBookingsTimeRange();
  return { page, calls, issues, state };
}

test('清除自选日期时恢复默认日期，倒序和无效日期不请求', async () => {
  const { page, calls } = setup();
  const { timeFrom, timeTo } = page.data;
  assert.equal(page.data.timeFrom, dates.addDateDays(page.data.timeTo, -7));
  page.onTimeFromChange({ detail: { value: dates.addDateDays(page.data.timeTo, 1) } });
  page.onTimeToChange({ detail: { value: '2026-02-29' } });
  assert.equal(calls.length, 0);
  page.data.timeFrom = '2020-01-01';
  page.data.timeTo = '2020-01-07';
  page.onClearTime();
  await tick();
  assert.equal(page.data.timeFrom, timeFrom);
  assert.equal(page.data.timeFromDisplay, timeFrom);
  assert.equal(page.data.timeTo, timeTo);
  assert.equal(page.data.timeToDisplay, timeTo);
  assert.equal(calls[1].data.timeFrom, timeFrom + ' 00:00');
  assert.equal(calls[1].data.timeTo, timeTo + ' 23:59');
});

test('全部保留日期外待审批且去重，指定状态与卡片一致', async () => {
  const { page, state } = setup();
  state.timed = [...state.pending, { id: 'r', status: 'rejected' }, { id: 'a', status: 'approved' },
    { id: 'c', status: 'approved', timeStart: '2020-01-01T00:00:00Z', timeEnd: '2020-01-01T01:00:00Z' }];
  for (const [status, expected] of [['', 'p,r,a,c'], ['pending', 'p'], ['rejected', 'r'], ['approved', 'a'], ['completed', 'c'], ['cancelled', '']]) {
    page.data.filterStatus = status;
    await page.loadBookingsData();
    assert.equal(page.data.bookings.map(row => row.id).join(','), expected);
  }
});

test('同名场地用可见地点区分，点击后两个请求都只发对应编号', async () => {
  const { page, state, calls } = setup();
  state.venues = [{ id: '1', name: 'Room', location: 'A' }, { id: '2', name: 'Room', location: 'B' }];
  await page.loadVenues();
  assert.ok(page.data.venues.every(row => row.showFilterLocation));
  page.onFilterVenue(event('2'));
  await tick();
  assert.equal(calls.length, 3);
  assert.ok(calls.slice(1).every(call => call.data.venueId === '2'));
});

test('任一读取失败禁止旧记录操作，权限拒绝清空，重试只读', async () => {
  const { page, state, issues, calls } = setup();
  await page.loadBookingsData();
  state.error = { status: 'success' };
  await page.loadBookingsData();
  assert.equal(page.data.bookingsLoadFailed, true);
  assert.equal(page.data.bookings[0].id, 'p');
  page.viewBookingDetail(event('p'));
  page.openApprovePopup(event('p'));
  assert.ok(!page.data.bookingDetailVisible && !page.data.approvalPopupVisible);
  state.error = { status: 'forbidden' };
  await page.loadBookingsData();
  assert.equal(page.data.bookings.length, 0);
  assert.deepEqual(issues, [feedback.readFailed, feedback.forbidden]);
  state.error = null;
  await page.loadBookingsData();
  assert.equal(page.data.bookingsLoadFailed, false);
  assert.equal(page.data.bookings.length, 1);
  assert.ok(calls.every(call => call.name === 'listAllVenueBookings'));
});

test('同一批次无编号或重复编号的借用不能进入详情，不影响待审批与日期列表间正常去重', async () => {
  const { page, state, issues } = setup();
  const first = { id: 'p', title: 'first', status: 'pending' };
  const second = { id: 'p', title: 'second', status: 'pending' };
  for (const invalid of [[first, second], [{ title: 'missing' }], [{ id: ' ' }]]) {
    for (const key of ['pending', 'timed']) {
      state.pending = [first];
      state.timed = [first];
      state[key] = invalid;
      await page.loadBookingsData();
      assert.equal(page.data.bookingsLoadFailed, true);
      assert.equal(issues.at(-1), feedback.readFailed);
      page.viewBookingDetail(event('p'));
      assert.equal(page.data.bookingDetailVisible, false);
    }
  }
  const room = { ...first, venueName: 'Room', venueLocation: 'Floor 2' };
  state.pending = [room];
  state.timed = [room];
  await page.loadBookingsData();
  assert.equal(page.data.bookings.length, 1);
  page.viewBookingDetail(event('p'));
  assert.equal(page.data.bookingDetail.venueLocation, 'Floor 2');
  const fs = require('node:fs');
  const path = require('node:path');
  for (const [file, key] of [['pages/venueManage/venueManagementContent', 'bookingDetail'],
    ['components/venueBookingDetail/venueBookingDetail', 'booking']]) {
    const title = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/venue', file + '.wxml'), 'utf8');
    assert.ok(title.includes('{{' + key + '.venueName}}<text wx:if="{{' + key + '.venueLocation}}"> · {{' + key + '.venueLocation}}</text>'));
  }
});
