const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const time = require('../../miniprogram/utils/dateTime');
const detail = require('../../miniprogram/subpackages/venue/utils/venueBookingDetail');
const loadVenueManagementPage = require('../../scripts/lib/loadVenueManagementPage');

function loadPage(name) {
  const base = path.resolve(__dirname, '../../miniprogram/subpackages/venue/pages', name);
  let definition;
  const environment = {
    Page(value) { definition = value; }, console, setTimeout, clearTimeout,
    require(request) {
      if (request.endsWith('/venueBookingDetail')) return detail;
      if (request.endsWith('/dateTime')) return time;
      if (request.endsWith('/operationEvents') || request.includes('locales/')) return require(path.resolve(base, request));
      return {};
    }
  };
  if (name === 'venueManage') definition = loadVenueManagementPage(environment);
  else vm.runInNewContext(fs.readFileSync(path.join(base, name + '.js'), 'utf8'), environment);
  assert.ok(definition);
  return Object.assign({}, definition, { data: { scheduleVenueName: '测试场地' }, setData(patch) { Object.assign(this.data, patch); } });
}

function verifyBookingSchedule(pages, offset) {
  const start = Date.UTC(2026, 11, 31, 23, 59) - offset * 3600000;
  const end = start + 60000;
  const iso = value => new Date(value).toISOString();
  const sql = value => iso(value).slice(0, -1).replace('T', ' ');
  const clock = Date.now;
  try {
    Date.now = () => start;
    const expected = time.formatTimeRange(iso(start), iso(end));
    for (const [from, to] of [[iso(start), iso(end)], [sql(start), sql(end)]]) {
      const list = detail.prepareVenueBookingDetail({ timeStart: from, timeEnd: to, status: 'approved' });
      assert.strictEqual(list.timeRangeText, expected);
      assert.strictEqual(list.displayStatus, 'inUse');
      assert.strictEqual(list.timeStart, from);
      assert.strictEqual(list.timeEnd, to);
    }
    for (const page of pages) {
      for (const [from, to] of [['2026-12-31 23:59', '2027-01-01 00:00'],
        ['2026-12-31 23:59', '2026-12-31 24:00'], [iso(start), iso(end)], [sql(start), sql(end)]]) {
        const slot = Object.freeze({ id: 'night', status: 'approved', timeStart: '23:59', timeEnd: '24:00',
          fullTimeStart: from, fullTimeEnd: to, fullTimeEndReviewStatus: 'review_required',
          createdAt: iso(start), createdAtReviewStatus: 'review_required' });
        const column = page._buildDayColumn({ bookedSlots: [slot] }, '2026-12-31', 'day', '12/31');
        const block = column.eventBlocks[0];
        const tap = () => page.onTimetableBlockTap({ currentTarget: { dataset: { block } } });
        Date.now = () => start;
        tap();
        const shown = page.data.bookingDetail;
        assert.strictEqual(shown.timeStartText, '2026-12-31 23:59');
        assert.strictEqual(shown.timeEndText, time.formatListTime(iso(end), { reviewStatus: 'review_required' }));
        assert.strictEqual(shown.timeRangeText, time.formatTimeRange(iso(start), iso(end), { endReviewStatus: 'review_required' }));
        assert.strictEqual(shown.createdAtText, time.formatListTime(iso(start), { reviewStatus: 'review_required' }));
        assert.strictEqual(shown.displayStatus, 'inUse');
        assert.strictEqual(shown.timeEndDisplay, '24:00');
        page.closeBookingDetail();
        Date.now = () => end;
        tap();
        assert.strictEqual(page.data.bookingDetail.displayStatus, 'completed');
        page.closeBookingDetail();
      }
      const precise = { id: 'boundary', status: 'approved', visibility: 'details', timeStart: '23:59', timeEnd: '24:00',
        fullTimeStart: '2026-12-31 23:59', fullTimeEnd: '2027-01-01 00:00',
        timeStartInstant: iso(end - 1000), timeEndInstant: iso(end + 1000) };
      const event = page._buildDayColumn({ bookedSlots: [precise] }, '2026-12-31', 'day', '12/31').eventBlocks[0];
      for (const [delta, status] of [[-1001, 'approved'], [-1000, 'inUse'], [0, 'inUse'], [999, 'inUse'], [1000, 'completed']]) {
        Date.now = () => end + delta;
        page.onTimetableBlockTap({ currentTarget: { dataset: { block: event } } });
        assert.strictEqual(page.data.bookingDetail.displayStatus, status);
        assert.strictEqual(page.data.bookingDetail.timeEndDisplay, '24:00');
        page.closeBookingDetail();
      }
      const occupied = { visibility: 'occupancy_only', timeStart: '23:59', timeEnd: '24:00',
        fullTimeStart: '2026-12-31 23:59', fullTimeEnd: '2027-01-01 00:01' };
      const block = page._buildDayColumn({ bookedSlots: [occupied] }, '2026-12-31', 'day', '12/31').eventBlocks[0];
      page.onTimetableBlockTap({ currentTarget: { dataset: { block } } });
      assert.strictEqual(page.data.bookingDetailVisible, false);
      assert.strictEqual(page.data.occupiedPopupVisible, true);
      assert.match(page.data.occupiedPopupTime, /23:59.*24:00/);
      page.closeOccupiedPopup();
    }
  } finally { Date.now = clock; }
}

const pages = ['venueBooking', 'venueManage'].map(loadPage);
for (const offset of [-12, 0, 8, 12]) {
  time.setSystemTimezoneConfig(offset, 'activity-test');
  verifyBookingSchedule(pages, offset);
  const shifted = value => new Date(Date.parse(value) + offset * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  const cases = [
    ['2026-12-31T18:20:37Z', shifted('2026-12-31T18:20:37Z')],
    ['2027-01-01T00:40:58Z', shifted('2027-01-01T00:40:58Z')],
    ['2035-01-01 12:00', '2035-01-01 12:00'],
    ['2035-01-01 24:00', '2035-01-02 00:00']
  ];
  for (const [value, expected] of cases) assert.strictEqual(detail.formatActivityOccurrence(value), expected);
  for (const page of pages) {
    for (const [value, expected] of cases) {
      page.viewActivityScheduleDetail({ name: '活动', occurrenceStart: value, occurrenceEnd: value, cycleType: 'daily', cycleValues: {} });
      const [date, clock] = expected.split(' ');
      const [year, month, day] = date.split('-').map(Number);
      assert.strictEqual(page.data.activityDetail.occurrenceTime, `${year}年${month}月${day}日 ${clock}-${clock}`);
      assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(page.data.activityDetail.occurrenceTime));
      assert.strictEqual(page.data.activityDetail.venueName, '测试场地');
      page.closeActivityDetail();
      assert.strictEqual(page.data.activityDetailVisible, false);
      assert.strictEqual(page.data.activityDetail, null);
    }
    const activity = {name:'活动',occurrenceStart:'2035-01-01 16:30',occurrenceEnd:'2035-01-01 18:30',cycleType:'daily',cycleValues:{periodStartDate:'2035-01-01',periodStartTime:'16:30',periodEndDate:'2035-01-01',periodEndTime:'18:30'}};
    const original = JSON.stringify(activity);
    page.viewActivityScheduleDetail(activity);
    assert.strictEqual(page.data.activityDetail.cycleLabel, '重复活动有效期：2035年1月1日 16:30-18:30');
    assert.strictEqual(JSON.stringify(activity), original);
    page.closeActivityDetail();
  }
  assert.strictEqual(detail.formatActivityTimeRange('2035-01-01 12:00', '2035-01-01 18:30'), '2035年1月1日 12:00-18:30');
  assert.strictEqual(detail.formatActivityTimeRange('2035-01-01 23:00', '2035-01-01 24:00'), '2035年1月1日 23:00-2035年1月2日 00:00');
  assert.strictEqual(detail.formatActivityTimeRange('2035-01-01 12:00', '2035-01-01 18:30', {endReviewStatus:'review_required'}), '2035年1月1日 12:00-2035年1月1日 18:30 · 时间待核对');
}
time.clearSystemTimezoneConfig();
console.log('两处小程序活动和借用详情的四个系统时区、跨年、列表与日程、占用及关闭检查通过');
