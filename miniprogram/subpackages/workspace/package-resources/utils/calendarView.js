'use strict';
const DAY=86400000;
function date(value){return new Date(value+'T00:00:00.000Z');}
function dateText(value){return new Date(value).toISOString().slice(0,10);}
function addDays(value,g){return dateText(date(value).getTime()+g*DAY);}
function period(c,i,d){
const k=date(c),F=k.getUTCFullYear(),G=k.getUTCMonth();
let start=c,end=addDays(c,1);
if(i==='month'||i==='list'){start=dateText(Date.UTC(F,G,1));end=dateText(Date.UTC(F,G+1,1));}
if(i==='month'){start=addDays(start,-((date(start).getUTCDay()+6)%7));end=addDays(start,42);}
if(i==='week'){start=addDays(c,-((k.getUTCDay()+6)%7));end=addDays(start,7);}
return{start,end,from:new Date(date(start).getTime()-d*60000).toISOString(),to:new Date(date(end).getTime()-d*60000).toISOString()};
}
function move(c,i,x){
if(i==='day')return addDays(c,x);
if(i==='week')return addDays(c,x*7);
const k=date(c),p=new Date(Date.UTC(k.getUTCFullYear(),k.getUTCMonth()+x,1));
const S=new Date(Date.UTC(p.getUTCFullYear(),p.getUTCMonth()+1,0)).getUTCDate();
return dateText(Date.UTC(p.getUTCFullYear(),p.getUTCMonth(),Math.min(k.getUTCDate(),S)));
}
function days(c,i,d,T,U){
const H=period(c,i,d),I=[];
for(let value=H.start;value<H.end;value=addDays(value,1)){
const start=date(value).getTime()-d*60000,end=start+DAY;
I.push({date:value,label:Number(value.slice(-2)),selected:value===c,today:value===U,
outside:value.slice(0,7)!==c.slice(0,7),items:T.filter(item=>Date.parse(item.startAt)<end&&Date.parse(item.endAt)>start)});
}
return I;
}

function monthGrid(days,c,e){
let J=0,K=0,q=0;
for(const day of days){
const g=day.items.length;
q=Math.max(q,g);
if(day.outside)continue;
J+=1;
if(g)K+=1;
}
const cells=days.map(day=>{
const g=day.items.length;
return Object.assign({},day,{
markerWidth:q?100*g/q:0,
accessibleLabel:e.calendarDayLabel.replace('{date}',day.date).replace('{count}',String(g))
});
});
return{
cells,
summary:{
days:e.monthScheduleDays.replace('{month}',c.slice(0,7)).replace('{days}',String(K)).replace('{total}',String(J))
}
};
}
function blank(c){
return{title:'',description:'',location:'',startDate:c,endDate:c,startTime:'09:00',endTime:'10:00',allDay:false,
recurrence:{frequency:'none',interval:1,weekdays:[]},visibility:'private',targets:[{type:'self'}],reminders:[15],scope:'series'};
}
function noMatchingWeekday(j){
const{startDate,recurrence:rule}=j;
if((j.id&&j.scope!=='series')||rule.frequency!=='weekly'|| !rule.until||
!rule.weekdays|| !rule.weekdays.length|| !startDate||rule.until<startDate)return false;
const r=rule.interval===undefined?1:rule.interval;
if(!Number.isInteger(r)||r<1||r>99)return false;
const start=date(startDate),L=start.getUTCDay()||7;
const V=(date(rule.until)-start)/DAY;
return rule.weekdays.every(day=>day-L+(day<L?7*r:0)>V);
}
function edit(f,d){
const start=new Date(Date.parse(f.startAt)+d*60000),end=new Date(Date.parse(f.endAt)+d*60000);
const clock=value=>String(value.getUTCHours()).padStart(2,'0')+':'+String(value.getUTCMinutes()).padStart(2,'0');
return Object.assign(blank(dateText(start)),f.form,{id:f.id,version:f.version,occurrenceDate:f.occurrenceDate,
visibility:f.visibility,targets:f.targets,startDate:dateText(start),endDate:dateText(end),startTime:clock(start),endTime:clock(end),scope:'instance'});
}
function cloneDraft(value){return JSON.parse(JSON.stringify(value));}
function draftUi(j){
return{endMode:j.recurrence.until?'until':j.recurrence.count?'count':'none',reminder:j.reminders&&j.reminders.length?j.reminders[0]:-1};
}
function createScopeDrafts(f,d){
const s=cloneDraft(edit(f,d));
if(f.seriesForm&&f.seriesForm.recurrence)s.recurrence=cloneDraft(f.seriesForm.recurrence);
const M=Object.assign(cloneDraft(s),cloneDraft(f.seriesForm||f.form||{}),{scope:'series'});
return{occurrence:{draft:s,ui:draftUi(s)},series:{draft:M,ui:draftUi(M)}};
}
function switchScopeDraft(W,y,z,X){
if(!['instance','following','series'].includes(z))throw new Error('invalid_calendar_scope');
const t=cloneDraft(W),Y=y.scope==='series'?'series':'occurrence',N=z==='series'?'series':'occurrence';
t[Y]={draft:cloneDraft(y),ui:cloneDraft(X||draftUi(y))};
const u=cloneDraft(t[N]);
u.draft.scope=z;
t[N]=cloneDraft(u);
return{drafts:t,draft:u.draft,ui:u.ui};
}
function timeline(day,d){
const start=date(day.date).getTime()-d*60000;
const timed=day.items.filter(item=>!item.allDay).map(item=>Object.assign({},item,{
key:item.id+':'+item.occurrenceDate,startMinute:Math.max(0,(Date.parse(item.startAt)-start)/60000),
endMinute:Math.min(1440,(Date.parse(item.endAt)-start)/60000)
})).sort((a,b)=>a.startMinute-b.startMinute||b.endMinute-a.endMinute);
let A=[],m=[],v=-1;
function finish(){const g=m.length;for(const item of A){item.conflict=g>1;item.position='top:'+(item.startMinute/14.4)+'%;height:'+((item.endMinute-item.startMinute)/14.4)+'%;left:'+(item.column*100/g)+'%;width:'+(100/g)+'%;';}A=[];m=[];}
for(const item of timed){if(item.startMinute>=v){finish();v=-1;}let w=m.findIndex(end=>end<=item.startMinute);if(w<0)w=m.length;m[w]=item.endMinute;item.column=w;A.push(item);v=Math.max(v,item.endMinute);}
finish();
return Object.assign({},day,{timed,allDayItems:day.items.filter(item=>item.allDay),hours:Array.from({length:24},(_,O)=>({label:String(O).padStart(2,'0')+':00',items:timed.filter(item=>Math.floor(item.startMinute/60)===O)}))});
}
function timeText(item,d,n,Z,B){
const startReviewStatus=item.startAtReviewStatus||item.startTimeReviewStatus;
const endReviewStatus=item.endAtReviewStatus||item.endTimeReviewStatus;
if(!item.allDay)return n.formatTimeRange(item.startAt,item.endAt,{
timezoneOffset:d/60,
startReviewStatus,
endReviewStatus
})||n.formatDisplayTime(item.startAt,{timezoneOffset:d/60,reviewStatus:startReviewStatus})
||n.formatDisplayTime(item.endAt,{timezoneOffset:d/60,reviewStatus:endReviewStatus});
const P=Number.isFinite(item.timezoneOffset)?item.timezoneOffset:d;
const startDate=n.formatAbsoluteDate(item.startAt,P/60);
const Q=n.formatAbsoluteDate(item.endAt,P/60);
const _0=Q?addDays(Q,-1):'';
const displayDate=value=>{
if(!value)return'';
const C=value.split('-').map(Number);
return Z.calendarDate(C[0],C[1],C[2]);
};
const start=displayDate(startDate),end=displayDate(_0);
if(start&&end)return start===end?B.allDayDate(start):B.allDayDateRange(start,end);
return start||end?B.allDayDate(start||end):'';
}
function participantSourceSummary(h,D,e,o){
if(h.type==='self')return[e.participantSelf];
if(h.type==='people'){
const ids=h.personIds||[],R=(D.people||[]).filter(E=>ids.includes(E.personId));
if(!ids.length)return[e.participantPeopleEmpty];
return[R.length===ids.length?e.participantPeopleSummary(ids.length,R.map(E=>E.name).join('、')):e.participantPeopleCount.replace('{count}',String(ids.length))];
}
const l=[];
if(h.sameNature)l.push(e.scopeFieldLine(o.nature,o.calendarSameNatureSummary));
else if(h.natureIds==null)l.push(e.scopeFieldLine(o.nature,o.legacyScope));
else if(h.natureIds.length)l.push(e.scopeFieldLine(o.nature,(D.natures||[]).filter(item=>h.natureIds.includes(item.id)).map(item=>item.name).join('、')));
[['departmentIds','departments','sameDepartment','department'],['identityCategoryIds','identities','sameIdentity','identity'],['workGroupIds','workGroups','sameWorkGroup','workGroup']].forEach(([key,options,same,label])=>{
if(h[same])l.push(e.scopeFieldLine(e[label],e[same]));
else if((h[key]||[]).length)l.push(e.scopeFieldLine(e[label],(D[options]||[]).filter(item=>h[key].includes(item.id)).map(item=>item.name).join('、')));
});
return l.length?l:[e.participantScopeEmpty];
}
module.exports={addDays,period,move,days,monthGrid,blank,noMatchingWeekday,edit,createScopeDrafts,switchScopeDraft,timeline,timeText,participantSourceSummary};
