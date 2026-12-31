// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';
const DAY=86400000;
function date(value) { return new Date(value+'T00:00:00.000Z'); }
function dateText(value) { return new Date(value).toISOString().slice(0,10); }
function addDays(value,count) { return dateText(date(value).getTime()+count*DAY); }
function period(selected,mode,offset) {
  const current=date(selected), year=current.getUTCFullYear(),month=current.getUTCMonth();
  let start=selected,end=addDays(selected,1);
  if (mode==='month' || mode==='list') { start=dateText(Date.UTC(year,month,1)); end=dateText(Date.UTC(year,month+1,1)); }
  if (mode==='month') { start=addDays(start,-((date(start).getUTCDay()+6)%7)); end=addDays(start,42); }
  if (mode==='week') { start=addDays(selected,-((current.getUTCDay()+6)%7)); end=addDays(start,7); }
  return {start,end,from:new Date(date(start).getTime()-offset*60000).toISOString(),to:new Date(date(end).getTime()-offset*60000).toISOString()};
}
function move(selected,mode,amount) {
  if (mode==='day') return addDays(selected,amount);
  if (mode==='week') return addDays(selected,amount*7);
  const current=date(selected),target=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+amount,1));
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  return dateText(Date.UTC(target.getUTCFullYear(),target.getUTCMonth(),Math.min(current.getUTCDate(),last)));
}
function days(selected,mode,offset,items,today) {
  const range=period(selected,mode,offset), output=[];
  for (let value=range.start;value<range.end;value=addDays(value,1)) {
    const start=date(value).getTime()-offset*60000,end=start+DAY;
    output.push({date:value,label:Number(value.slice(-2)),selected:value===selected,today:value===today,
      outside:value.slice(0,7)!==selected.slice(0,7),items:items.filter(item=>Date.parse(item.startAt)<end && Date.parse(item.endAt)>start)});
  }
  return output;
}
// 条长比较屏幕上的六周。标题只统计所选自然月，跨日项在覆盖的每一天各计一次。
function monthGrid(days, selected, copy) {
  let total = 0, occupied = 0, gridPeak = 0;
  for (const day of days) {
    const count = day.items.length;
    gridPeak = Math.max(gridPeak, count);
    if (day.outside) continue;
    total += 1;
    if (count) occupied += 1;
  }
  const cells = days.map(day => {
    const count = day.items.length;
    return Object.assign({}, day, {
      markerWidth: gridPeak ? 100 * count / gridPeak : 0,
      accessibleLabel: copy.calendarDayLabel.replace('{date}', day.date).replace('{count}', String(count))
    });
  });
  return {
    cells,
    summary: {
      days: copy.monthScheduleDays.replace('{month}', selected.slice(0, 7)).replace('{days}', String(occupied)).replace('{total}', String(total))
    }
  };
}
function blank(selected) {
  return {title:'',description:'',location:'',startDate:selected,endDate:selected,startTime:'09:00',endTime:'10:00',allDay:false,
    recurrence:{frequency:'none',interval:1,weekdays:[]},visibility:'private',targets:[{type:'self'}],reminders:[15],scope:'series'};
}
function noMatchingWeekday(draft) {
  const {startDate,recurrence:rule}=draft;
  if ((draft.id && draft.scope!=='series') || rule.frequency!=='weekly' || !rule.until ||
    !rule.weekdays || !rule.weekdays.length || !startDate || rule.until<startDate) return false;
  const interval=rule.interval===undefined ? 1 : rule.interval;
  if (!Number.isInteger(interval) || interval<1 || interval>99) return false;
  const start=date(startDate),weekday=start.getUTCDay() || 7;
  const remaining=(date(rule.until)-start)/DAY;
  return rule.weekdays.every(day=>day-weekday+(day<weekday ? 7*interval : 0)>remaining);
}
function edit(detail,offset) {
  const start=new Date(Date.parse(detail.startAt)+offset*60000),end=new Date(Date.parse(detail.endAt)+offset*60000);
  const clock=value=>String(value.getUTCHours()).padStart(2,'0')+':'+String(value.getUTCMinutes()).padStart(2,'0');
  return Object.assign(blank(dateText(start)),detail.form,{id:detail.id,version:detail.version,occurrenceDate:detail.occurrenceDate,
    visibility:detail.visibility,targets:detail.targets,startDate:dateText(start),endDate:dateText(end),startTime:clock(start),endTime:clock(end),scope:'instance'});
}
function cloneDraft(value) { return JSON.parse(JSON.stringify(value)); }
function draftUi(draft) {
  return {endMode:draft.recurrence.until ? 'until' : draft.recurrence.count ? 'count' : 'none',reminder:draft.reminders && draft.reminders.length ? draft.reminders[0] : -1};
}
function createScopeDrafts(detail,offset) {
  const occurrence=cloneDraft(edit(detail,offset));
  if(detail.seriesForm && detail.seriesForm.recurrence) occurrence.recurrence=cloneDraft(detail.seriesForm.recurrence);
  const series=Object.assign(cloneDraft(occurrence),cloneDraft(detail.seriesForm || detail.form || {}),{scope:'series'});
  return {occurrence:{draft:occurrence,ui:draftUi(occurrence)},series:{draft:series,ui:draftUi(series)}};
}
function switchScopeDraft(drafts,currentDraft,nextScope,currentUi) {
  if (!['instance','following','series'].includes(nextScope)) throw new Error('invalid_calendar_scope');
  const next=cloneDraft(drafts),currentKey=currentDraft.scope==='series' ? 'series' : 'occurrence',nextKey=nextScope==='series' ? 'series' : 'occurrence';
  next[currentKey]={draft:cloneDraft(currentDraft),ui:cloneDraft(currentUi || draftUi(currentDraft))};
  const entry=cloneDraft(next[nextKey]);
  entry.draft.scope=nextScope;
  next[nextKey]=cloneDraft(entry);
  return {drafts:next,draft:entry.draft,ui:entry.ui};
}
function timeline(day,offset) {
  const start=date(day.date).getTime()-offset*60000;
  const timed=day.items.filter(item=>!item.allDay).map(item=>Object.assign({},item,{
    key:item.id+':'+item.occurrenceDate,startMinute:Math.max(0,(Date.parse(item.startAt)-start)/60000),
    endMinute:Math.min(1440,(Date.parse(item.endAt)-start)/60000)
  })).sort((a,b)=>a.startMinute-b.startMinute||b.endMinute-a.endMinute);
  let group=[],ends=[],groupEnd=-1;
  function finish(){const count=ends.length;for(const item of group){item.conflict=count>1;item.position='top:'+(item.startMinute/14.4)+'%;height:'+((item.endMinute-item.startMinute)/14.4)+'%;left:'+(item.column*100/count)+'%;width:'+(100/count)+'%;';}group=[];ends=[];}
  for(const item of timed){if(item.startMinute>=groupEnd){finish();groupEnd=-1;}let column=ends.findIndex(end=>end<=item.startMinute);if(column<0)column=ends.length;ends[column]=item.endMinute;item.column=column;group.push(item);groupEnd=Math.max(groupEnd,item.endMinute);}
  finish();
  return Object.assign({},day,{timed,allDayItems:day.items.filter(item=>item.allDay),hours:Array.from({length:24},(_,hour)=>({label:String(hour).padStart(2,'0')+':00',items:timed.filter(item=>Math.floor(item.startMinute/60)===hour)}))});
}
function timeText(item, offset, formatters, timeCopy, messageCopy) {
  const startReviewStatus = item.startAtReviewStatus || item.startTimeReviewStatus;
  const endReviewStatus = item.endAtReviewStatus || item.endTimeReviewStatus;
  if (!item.allDay) return formatters.formatTimeRange(item.startAt, item.endAt, {
    timezoneOffset: offset / 60,
    startReviewStatus,
    endReviewStatus
  }) || formatters.formatDisplayTime(item.startAt, {timezoneOffset: offset / 60, reviewStatus: startReviewStatus})
    || formatters.formatDisplayTime(item.endAt, {timezoneOffset: offset / 60, reviewStatus: endReviewStatus});
  const calendarOffset = Number.isFinite(item.timezoneOffset) ? item.timezoneOffset : offset;
  const startDate = formatters.formatAbsoluteDate(item.startAt, calendarOffset / 60);
  const endExclusive = formatters.formatAbsoluteDate(item.endAt, calendarOffset / 60);
  const endDate = endExclusive ? addDays(endExclusive, -1) : '';
  const displayDate = value => {
    if (!value) return '';
    const parts = value.split('-').map(Number);
    return timeCopy.calendarDate(parts[0], parts[1], parts[2]);
  };
  const start = displayDate(startDate), end = displayDate(endDate);
  if (start && end) return start === end ? messageCopy.allDayDate(start) : messageCopy.allDayDateRange(start, end);
  return start || end ? messageCopy.allDayDate(start || end) : '';
}
function participantSourceSummary(clause, metadata, copy, relations) {
  if (clause.type === 'self') return [copy.participantSelf];
  if (clause.type === 'people') {
    const ids = clause.personIds || [], matches = (metadata.people || []).filter(person => ids.includes(person.personId));
    if (!ids.length) return [copy.participantPeopleEmpty];
    return [matches.length === ids.length ? copy.participantPeopleSummary(ids.length, matches.map(person => person.name).join('、')) : copy.participantPeopleCount.replace('{count}', String(ids.length))];
  }
  const lines = [];
  if (clause.sameNature) lines.push(copy.scopeFieldLine(relations.nature, relations.calendarSameNatureSummary));
  else if (clause.natureIds == null) lines.push(copy.scopeFieldLine(relations.nature, relations.legacyScope));
  else if (clause.natureIds.length) lines.push(copy.scopeFieldLine(relations.nature, (metadata.natures || []).filter(item => clause.natureIds.includes(item.id)).map(item => item.name).join('、')));
  [['departmentIds','departments','sameDepartment','department'], ['identityCategoryIds','identities','sameIdentity','identity'], ['workGroupIds','workGroups','sameWorkGroup','workGroup']].forEach(([key,options,same,label]) => {
    if (clause[same]) lines.push(copy.scopeFieldLine(copy[label], copy[same]));
    else if ((clause[key] || []).length) lines.push(copy.scopeFieldLine(copy[label], (metadata[options] || []).filter(item => clause[key].includes(item.id)).map(item => item.name).join('、')));
  });
  return lines.length ? lines : [copy.participantScopeEmpty];
}
const sharedModule = Object.freeze({ addDays, period, move, days, monthGrid, blank, noMatchingWeekday, edit, createScopeDrafts, switchScopeDraft, timeline, timeText, participantSourceSummary });

export { addDays, period, move, days, monthGrid, blank, noMatchingWeekday, edit, createScopeDrafts, switchScopeDraft, timeline, timeText, participantSourceSummary };
export default sharedModule;
