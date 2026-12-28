'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bookingQueryRange } = require('../src/modules/venue/services/venueBookingRange');

for (const [offset, start, end] of [
  [-12, '2026-12-31 12:00:00.000', '2027-01-01 12:00:00.000'],
  [0, '2026-12-31 00:00:00.000', '2027-01-01 00:00:00.000'],
  [8, '2026-12-30 16:00:00.000', '2026-12-31 16:00:00.000'],
  [12, '2026-12-30 12:00:00.000', '2026-12-31 12:00:00.000']
]) {
  test('两端旧版整日请求按系统偏移换算，含最后一分钟，偏移 ' + offset, () => {
    const expected = { timeFrom: start, timeTo: end };
    assert.deepEqual(bookingQueryRange({ timeFrom: '2026-12-31 00:00', timeTo: '2026-12-31 23:59' }, offset), expected);
    assert.deepEqual(bookingQueryRange({ timeFrom: '2026-12-31', timeTo: '2026-12-31' }, offset), expected);
  });
}

test('待审批没有日期限制，单边条件只补所传一侧，闰日跨月', () => {
  assert.deepEqual(bookingQueryRange({ status: 'pending' }, 8), {});
  assert.deepEqual(bookingQueryRange({ timeFrom: '', timeTo: null }, 8), {});
  assert.deepEqual(bookingQueryRange({ timeFrom: '2028-02-29 00:00' }, 8), { timeFrom: '2028-02-28 16:00:00.000' });
  assert.deepEqual(bookingQueryRange({ timeTo: '2028-02-29T23:59' }, 0), { timeTo: '2028-03-01 00:00:00.000' });
});

test('明确的非日末上界及带秒时刻保持原有排他边界', () => {
  assert.deepEqual(bookingQueryRange({ timeFrom: '2026-10-01 08:59:59', timeTo: '2026-10-01 09:00' }, 8),
    { timeFrom: '2026-10-01 00:59:59.000', timeTo: '2026-10-01 01:00:00.000' });
  assert.deepEqual(bookingQueryRange({ timeTo: '2026-10-01 23:59:00' }, 8), { timeTo: '2026-10-01 15:59:00.000' });
});

test('日历日期、时刻、参数类型或范围异常时拒绝查询', () => {
  for (const value of ['2026-02-29 23:59', '2026-04-31', '2026-01-01 24:00', '2026-01-01 bad 23:59', ' ', 0, false, [], {}]) {
    assert.equal(bookingQueryRange({ timeFrom: value }, 8), null);
    assert.equal(bookingQueryRange({ timeTo: value }, 8), null);
  }
  assert.equal(bookingQueryRange({ timeFrom: '2026-10-02 00:00', timeTo: '2026-10-01 23:59' }, 8), null);
  assert.equal(bookingQueryRange({ timeFrom: '2026-10-02 10:00', timeTo: '2026-10-02 09:00' }, 8), null);
  assert.equal(bookingQueryRange({ timeTo: '9999-12-31 23:59' }, 0), null);
});
