'use strict';
const assert = require('node:assert/strict');
const {normalizeTimes, expand} = require('../src/core/services/calendarRecurrence');
const calendar = require('../src/core/services/calendarOccurrences');
const base = {startDate:'2026-01-01',endDate:'2026-01-01',startTime:'09:00',endTime:'10:00'};
const occurrences = (input,from='2026-01-01T00:00:00Z',to='2026-12-31T23:59:59Z') => expand(normalizeTimes({...base,...input},480),from,to);
assert.equal(occurrences({})[0].startAt,'2026-01-01T01:00:00.000Z');
assert.equal(occurrences({recurrence:{frequency:'daily',interval:2,count:3}}).length,3);
assert.deepEqual(occurrences({recurrence:{frequency:'weekly',weekdays:[1,3,5],count:4}}).map(x=>x.occurrenceDate),['2026-01-02','2026-01-05','2026-01-07','2026-01-09']);
assert.deepEqual(occurrences({startDate:'2026-01-31',endDate:'2026-01-31',recurrence:{frequency:'monthly',count:3}}).map(x=>x.occurrenceDate),['2026-01-31','2026-03-31','2026-05-31']);
assert.deepEqual(occurrences({startDate:'2024-02-29',endDate:'2024-02-29',recurrence:{frequency:'yearly'}},'2028-01-01T00:00:00Z','2028-12-31T00:00:00Z').map(x=>x.occurrenceDate),['2028-02-29']);
assert.equal(occurrences({allDay:true,endDate:'2026-01-03'})[0].endAt,'2026-01-02T16:00:00.000Z');
assert.equal(occurrences({startDate:'2025-12-31',endDate:'2026-01-02'}).length,1);
assert.equal(occurrences({recurrence:{frequency:'daily',until:'2026-01-02'}}).length,2);
assert.equal(occurrences({startDate:'2000-01-01',endDate:'2000-01-01',recurrence:{frequency:'daily'}}).length,365);
assert.throws(()=>normalizeTimes({...base,startDate:'2026-02-30'},480));
assert.throws(()=>normalizeTimes({...base,recurrence:{frequency:'daily',count:2,until:'2026-02-01'}},480));
assert.throws(()=>normalizeTimes({...base,recurrence:{frequency:'weekly',weekdays:[0]}},480));
const tuesday={...base,startDate:'2026-12-29',endDate:'2026-12-29'};
const weekly=(weekdays,interval,until)=>({...tuesday,recurrence:{frequency:'weekly',weekdays,interval,until}});
const view=require('../../shared/calendarView');
for(const [draft,first] of [
  [weekly([1],1,'2026-12-31'),null],
  [weekly([1],1,'2027-01-04'),'2027-01-04'],
  [weekly([1],2,'2027-01-10'),null],
  [weekly([1],2,'2027-01-11'),'2027-01-11'],
  [weekly([5,1,4],2,'2026-12-31'),'2026-12-31'],
  [weekly([2],3,'2026-12-29'),'2026-12-29'],
  [weekly([],1,'2026-12-31'),'2026-12-29']
]){
  assert.equal(view.noMatchingWeekday(draft),!first);
  if(first)assert.equal(occurrences(draft,'2026-12-28','2027-01-12')[0].occurrenceDate,first);
  else assert.throws(()=>normalizeTimes(draft,480),e=>e.code==='invalidSchedule');
}
assert.throws(()=>occurrences({},'2026-01-01','2029-01-01'));

// 对照日历各视图的实际查询范围，确认为本次改期及后续场次保留原日期标识。
for (const offset of [-720, 0, 480, 720]) {
  const draft = {...base, title:'例会', startDate:'2030-01-01', endDate:'2030-01-01', recurrence:{frequency:'monthly',count:3}};
  const series = calendar.normalizeSpec(draft,offset);
  const change = (scope,fields) => ({
    scope, action:'update', version:2, occurrenceDate:series.startDate,
    spec:calendar.normalizeSpec({...draft,...fields},offset,series.startDate)
  });
  const dates = (update,from,to) => calendar.expand(series,[update],from,to).map(item=>item.occurrenceDate);
  const onDate = (update,date,mode='day') => {
    const {from,to}=view.period(date,mode,offset);
    return dates(update,from,to);
  };
  for (const scope of ['instance','following']) {
    const later = change(scope,{startDate:'2030-01-10',endDate:'2030-01-14'});
    for (let day=10;day<=14;day++) assert.deepEqual(onDate(later,'2030-01-'+day),[series.startDate]);
    assert.deepEqual(onDate(later,'2030-01-14','week'),[series.startDate]);
    // 该月的六周网格包含 2 月 10 日，两个范围都能看到 2 月场次。
    assert.deepEqual(onDate(later,'2030-01-14','month'),[series.startDate,'2030-02-01']);
    assert.deepEqual(onDate(later,'2030-01-14','list'),[series.startDate]);
    assert.deepEqual(onDate(later,'2030-01-01'),[]);
    assert.deepEqual(onDate(later,'2030-02-14'),scope==='following'?['2030-02-01']:[]);

    // 提前且缩短时，只在新时段内出现。开始和结束边界均按左闭右开判断。
    const earlier = change(scope,{startDate:'2029-12-20',endDate:'2029-12-20',endTime:'09:15'});
    for (const update of [later,earlier]) {
      const {startAt,endAt}=update.spec;
      const iso=ms=>new Date(ms).toISOString();
      assert.deepEqual(dates(update,iso(startAt-1),iso(startAt)),[]);
      assert.deepEqual(dates(update,iso(startAt),iso(startAt+1)),[series.startDate]);
      assert.deepEqual(dates(update,iso(endAt-1),iso(endAt)),[series.startDate]);
      assert.deepEqual(dates(update,iso(endAt),iso(endAt+1)),[]);
    }
  }
  // 候选范围超过一年时仍能取到跨段的原场次，全天结束日不列入日程。
  const long = change('instance',{allDay:true,startDate:'2031-01-01',endDate:'2032-01-01'});
  assert.deepEqual(onDate(long,'2031-12-31'),[series.startDate]);
  assert.deepEqual(onDate(long,'2032-01-01'),[]);
}
console.log('PASS 日程时区、跨天、全天、每日间隔、星期组合、月末、闰年、次数/截止及查询跨度校验');
