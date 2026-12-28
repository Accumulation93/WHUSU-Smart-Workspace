'use strict';

const assert = require('node:assert/strict');
const { toMysqlUtc } = require('../../src/utils/dateTime');

// 复用隔离库的真实 HTTP、当前岗位及全组织读取授权。只有本组织的记录允许进入管理列表。
module.exports = async function venueBookingRangeCases(db, call) {
  const [[config]] = await db.query("SELECT timezone FROM system_config WHERE id='default'");
  const dates = { timeFrom: '2026-12-31 00:00', timeTo: '2026-12-31 23:59' };
  const query = { ...dates, status: 'approved', venueId: 'venue' };
  for (const invalid of [{ timeFrom: '2026-02-29 00:00' }, { timeTo: '2026-12-31 24:00' },
    { timeFrom: '2027-01-01 00:00', timeTo: dates.timeTo }, { timeFrom: ['2026-12-31 00:00'] }]) {
    assert.equal((await call('listAllVenueBookings', invalid)).status, 'invalid_params');
  }

  const day = { venueId: 'venue', dateFrom: '2026-12-31' };
  for (const invalid of [{ dateFrom: '2026-02-29' }, { dateTo: '2027-01-32' },
    { dateTo: '2026-12-30' }, { dateFrom: '2026-03-01', dateTo: '2026-04-01' }]) {
    assert.equal((await call('getVenueSchedule', { ...day, ...invalid })).status, 'invalid_params');
  }
  const month = await call('getVenueSchedule', { ...day, dateFrom: '2026-03-01', dateTo: '2026-03-31' });
  assert.equal(month.status, 'success', JSON.stringify(month));
  assert.equal(month.dailySchedules.length, 31);

  for (const offset of [-12, 0, 8, 12]) {
    const midnight = Date.UTC(2026, 11, 31) - offset * 3600000;
    const at = seconds => toMysqlUtc(midnight + seconds * 1000);
    const record = (id, start, end, org = 'org', status = 'approved') =>
      [id, 'venue', id, at(start), at(end), status, org, org];
    const records = [
      record('range-before', -120, 0),
      record('range-overlap', -60, 60),
      record('range-first', 0, 60),
      record('range-span', -180, 86460),
      record('range-last', 86340, 86400),
      record('range-last-second', 86399, 86401),
      record('range-next', 86400, 86460),
      record('range-other', 3600, 7200, 'other'),
      record('range-rejected', 60, 120, 'org', 'rejected')
    ];
    await db.query("UPDATE system_config SET timezone=? WHERE id='default'", [offset]);
    await db.query('INSERT INTO venue_bookings(id,venue_id,title,time_start,time_end,status,creator_org_id,approval_org_id) VALUES ?', [records]);
    const result = await call('listAllVenueBookings', query);
    assert.equal(result.status, 'success', JSON.stringify(result));
    assert.deepEqual(result.bookings.map(item => item.id), ['range-last-second', 'range-last', 'range-first', 'range-overlap', 'range-span']);
    assert.equal(result.bookings[0].timeStart, new Date(midnight + 86399000).toISOString());
    assert.ok(result.bookings.every(item => !item.adminCanDelete));
    assert.deepEqual((await call('listAllVenueBookings', { ...query, status: 'rejected' })).bookings.map(item => item.id), ['range-rejected']);
    assert.deepEqual((await call('listAllVenueBookings', { ...query, venueId: 'other-venue' })).bookings, []);
    const after = await call('listAllVenueBookings', { ...query, timeTo: '' });
    assert.equal(after.bookings[0].id, 'range-next');
    assert.ok(!after.bookings.some(item => item.id === 'range-before'));
    const before = await call('listAllVenueBookings', { ...query, timeFrom: '' });
    assert.ok(before.bookings.some(item => item.id === 'range-before'));
    assert.ok(!before.bookings.some(item => item.id === 'range-next'));

    const schedule = await call('getVenueSchedule', day);
    assert.equal(schedule.status, 'success', JSON.stringify(schedule));
    assert.deepEqual(schedule.dailySchedules.map(item => item.date), [day.dateFrom]);
    const slots = new Map(schedule.dailySchedules[0].bookedSlots.map(item => [item.id, item]));
    assert.deepEqual([...slots.keys()].sort(),
      ['range-first', 'range-last', 'range-last-second', 'range-other', 'range-overlap', 'range-span']);
    const times = slot => [slot.timeStart, slot.timeEnd];
    assert.deepEqual(times(slots.get('range-last')), ['23:59', '24:00']);
    assert.deepEqual(times(slots.get('range-last-second')), ['23:59', '24:00']);
    assert.deepEqual(times(slots.get('range-span')), ['00:00', '24:00']);
    assert.equal(slots.get('range-last').fullTimeEnd, '2027-01-01 00:00');
    assert.equal(slots.get('range-last').visibility, 'details');
    const boundary = slots.get('range-last-second');
    assert.equal(boundary.fullTimeStart, '2026-12-31 23:59');
    assert.equal(boundary.fullTimeEnd, '2027-01-01 00:00');
    assert.equal(boundary.timeStartInstant, result.bookings[0].timeStart);
    assert.equal(boundary.timeEndInstant, new Date(midnight + 86401000).toISOString());
    assert.equal('timeStartInstant' in slots.get('range-other'), false);
    assert.equal('timeEndInstant' in slots.get('range-other'), false);
    assert.equal(slots.get('range-other').visibility, 'occupancy_only');
    assert.equal(slots.get('range-other').status, 'occupied');
    assert.notEqual(slots.get('range-other').title, 'range-other');
    const pair = await call('getVenueSchedule', { ...day, dateTo: '2027-01-01' });
    assert.equal(pair.status, 'success', JSON.stringify(pair));
    assert.deepEqual(pair.dailySchedules.map(item => item.date), ['2026-12-31', '2027-01-01']);
    const next = pair.dailySchedules[1].bookedSlots;
    assert.deepEqual(next.map(item => item.id).sort(), ['range-last-second', 'range-next', 'range-span']);
    assert.deepEqual(times(next.find(item => item.id === 'range-last-second')), ['00:00', '00:01']);
    const continuation = next.find(item => item.id === 'range-last-second');
    assert.equal(continuation.timeStartInstant, boundary.timeStartInstant);
    assert.equal(continuation.timeEndInstant, boundary.timeEndInstant);
    await db.query('DELETE FROM venue_bookings WHERE id IN (?)', [records.map(row => row[0])]);
  }
  await db.query("UPDATE system_config SET timezone=? WHERE id='default'", [config.timezone]);
};
