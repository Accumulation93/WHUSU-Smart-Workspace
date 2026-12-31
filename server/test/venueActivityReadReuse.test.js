'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const dateTime = require('../src/utils/dateTime');
const parse = dateTime.parseSystemDateTime;
let conversions = 0;
dateTime.parseSystemDateTime = (...args) => {
  conversions++;
  return parse(...args);
};
const { getActivitySlots } = require('../src/modules/venue/services/venueActivitySchedule');
dateTime.parseSystemDateTime = parse;

test('场地周表每个活动时段只换算一次起止时刻，详情与时间轴一致', t => {
  conversions = 0;
  let reads = 0;
  const rules = Array.from({ length: 6 }, (_, i) => ({
    id: 'r' + i, venue_id: 'v', activity_name: '例会' + i, is_active: 1, cycle_type: 'daily',
    time_start: (10 + i) + ':00:00', time_end: (10 + i) + ':30:00',
    get cycle_values() { reads++; return '{"periodMode":"none","values":[]}'; }
  }));
  for (let day = 1; day <= 7; day++) {
    const date = '2026-12-0' + day;
    const slots = getActivitySlots(date, rules, 8);
    assert.equal(slots.length, 6);
    slots.forEach((slot, i) => {
      const start = date + 'T0' + (2 + i) + ':00:00.000Z';
      const end = date + 'T0' + (2 + i) + ':30:00.000Z';
      assert.deepEqual(slot, {
        ruleId: 'r' + i, ruleName: '例会' + i, timeStart: (10 + i) + ':00', timeEnd: (10 + i) + ':30',
        fullTimeStart: start, fullTimeEnd: end,
        activity: {
          id: 'r' + i, name: '例会' + i, venueId: 'v', cycleType: 'daily',
          cycleValues: { periodMode: 'none', values: [] }, occurrenceStart: start, occurrenceEnd: end
        }
      });
    });
  }
  t.diagnostic('42 段占用，时刻换算 ' + conversions + ' 次，周期读取 ' + reads + ' 次');
  assert.equal(conversions, 84);
  assert.equal(reads, 42);
});

test('旧版跨年活动和重复活动保留完整时刻，按日裁切，恰好午夜结束时次日不占用', () => {
  const values = { startDate: '2026-12-31', startTime: '23:30', endDate: '2027-01-01', endTime: '01:00' };
  const range = { id: 'range', is_active: 1, cycle_type: 'datetime_range', cycle_values: values };
  const repeat = { id: 'repeat', is_active: 1, cycle_type: 'repeat',
    cycle_values: { ...values, endTime: '00:00', intervalUnit: 'day', intervalValue: 1, repeatCount: 2 } };
  conversions = 0;
  const slots = ['2026-12-31', '2027-01-01', '2027-01-02'].flatMap(date => getActivitySlots(date, [range, repeat], 5.5));
  assert.deepEqual(slots.map(s => [s.ruleId, s.timeStart, s.timeEnd]), [
    ['range', '23:30', '24:00'], ['repeat', '23:30', '24:00'],
    ['range', '00:00', '01:00'], ['repeat', '23:30', '24:00']
  ]);
  assert.deepEqual(slots[0].activity, slots[2].activity);
  assert.equal(slots[2].fullTimeStart, '2026-12-31T18:00:00.000Z');
  assert.equal(slots[2].fullTimeEnd, '2026-12-31T19:30:00.000Z');
  assert.equal(slots[3].fullTimeEnd, '2027-01-01T18:30:00.000Z');
  for (const slot of slots) {
    assert.equal(slot.fullTimeStart, slot.activity.occurrenceStart);
    assert.equal(slot.fullTimeEnd, slot.activity.occurrenceEnd);
  }
  assert.equal(conversions, slots.length * 2);
});
