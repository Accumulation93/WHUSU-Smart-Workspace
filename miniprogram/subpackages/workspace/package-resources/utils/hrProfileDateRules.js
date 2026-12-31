'use strict';


function createHrProfileDate(F){
const G=8;
const H= -12;
const I=14;

const o={
'\u3007':0,'\u96f6':0,'\u4e00':1,'\u4e8c':2,'\u4e24':2,
'\u4e09':3,'\u56db':4,'\u4e94':5,'\u516d':6,'\u4e03':7,'\u516b':8,'\u4e5d':9
};
const w={
jan:1,feb:2,mar:3,apr:4,may:5,jun:6,
jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12
};
const J= /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*,?$/i;

function padDatePart(value,K){
return String(value).padStart(K||2,'0');
}

function systemTimezoneOffset(value){
const raw=Number(value);
const j=Number.isFinite(raw)?raw:F().offset;
const L=Number.isFinite(j)?j:G;
return Math.max(H,Math.min(I,L));
}

function normalizeCharacters(value){
let c=String(value==null?'':value);
c=c.replace(/[\uFF10-\uFF19]/g,(M)=>String.fromCharCode(M.charCodeAt(0)-0xfee0));
c=c.replace(/\u3000/g,' ');
c=c.replace(/\uFF08/g,'(').replace(/\uFF09/g,')');
c=c.replace(/[\uFF0D\u2212]/g,'-').replace(/\uFF0F/g,'/').replace(/\uFF0E/g,'.');
c=c.replace(/\uFF1A/g,':').replace(/\uFF0C/g,',');
return c.replace(/\s+/g,' ').trim();
}

function chineseNumber(c){
const e=String(c||'');
if(!e)return null;
if(/^[〇零一二三四五六七八九]+$/.test(e)){
let x='';
for(let index=0;index<e.length;index+=1)x+=String(o[e.charAt(index)]);
return Number(x);
}
const a=e.match(/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/);
if(a){
const N=a[1]?o[a[1]]:1;
const O=a[2]?o[a[2]]:0;
return N*10+O;
}
const y=o[e];
return typeof y==='number'?y:null;
}

function isValidCalendarDate(year,month,day){
if(!Number.isInteger(year)|| !Number.isInteger(month)|| !Number.isInteger(day))return false;
if(year<1000||year>9999||month<1||month>12||day<1||day>31)return false;
const r=new Date(Date.UTC(year,month-1,day));
return r.getUTCFullYear()===year&&r.getUTCMonth()+1===month&&r.getUTCDate()===day;
}

function splitDateAndTime(c){
const e=normalizeCharacters(c);
const a=e.match(/(?:^|[\sT])(\d{1,2}:\d{1,2}(?::\d{1,2})?(?:\.\d{1,3})?)\s*(.*)$/);
if(!a)return{datePart:e.trim(),timePart:'',tail:''};
return{
datePart:e.slice(0,a.index).trim(),
timePart:a[1],
tail:String(a[2]||'').trim()
};
}

function parseTimeParts(c){
const e=String(c||'').trim();
if(!e)return{hour:0,minute:0,second:0,hasTime:false};
const a=e.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
if(!a)return null;
const hour=Number(a[1]);
const minute=Number(a[2]);
const second=Number(a[3]||0);
if(hour>23||minute>59||second>59)return null;
return{hour,minute,second,hasTime:true};
}

function parseTimezoneOffsetMinutes(c){
const e=normalizeCharacters(c);
if(!e)return null;
if(/(?:^|[^A-Za-z])Z(?:$|[^A-Za-z])/.test(e)|| /\b(?:UTC|GMT)\b(?!\s*[+-])/i.test(e))return 0;
const a=e.match(/(?:GMT|UTC)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/i);
if(!a)return null;
const P=a[1]==='-'? -1:1;
const s=Number(a[2]);
const z=Number(a[3]||0);
if(!Number.isFinite(s)||s>14||z>59)return null;
return P*(s*60+z);
}

function stripWeekday(value){
let c=normalizeCharacters(value);
let t=true;
while(t){
t=false;
const u=c.split(' ')[0];
if(u&&J.test(u)){
c=c.slice(u.length).replace(/^[\s,]+/,'');
t=true;
}
}
return c;
}

function extractNumericDateParts(f){
const i=f.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
if(i){
return{
year:Number(i[1]),month:Number(i[2]),day:Number(i[3]),
compactTime:{hour:Number(i[4]),minute:Number(i[5]),second:Number(i[6])}
};
}
const k=f.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/);
if(k){
return{
year:Number(k[1]),month:Number(k[2]),day:Number(k[3]),
compactTime:{hour:Number(k[4]),minute:Number(k[5]),second:0}
};
}
let a=f.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
if(!a)a=f.match(/^(\d{4})\s+(\d{1,2})\s+(\d{1,2})$/);
if(a)return{year:Number(a[1]),month:Number(a[2]),day:Number(a[3])};
a=f.match(/^(\d{4})(\d{2})(\d{2})$/);
if(a)return{year:Number(a[1]),month:Number(a[2]),day:Number(a[3])};
return null;
}

function extractChineseDateParts(f){
const a=f.match(/^([〇零一二三四五六七八九]{2,4})年([一二三四五六七八九十]{1,3})月([一二三四五六七八九十]{1,3})日?$/);
if(!a)return null;
const year=chineseNumber(a[1]);
const month=chineseNumber(a[2]);
const day=chineseNumber(a[3]);
if(year==null||month==null||day==null)return null;
return{year,month,day};
}

function extractEnglishDateParts(f){
let a=f.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
if(a){
const month=w[String(a[1]).toLowerCase()];
if(month)return{year:Number(a[3]),month,day:Number(a[2])};
}
a=f.match(/^(\d{1,2})(?:st|nd|rd|th)?,?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/);
if(a){
const month=w[String(a[2]).toLowerCase()];
if(month)return{year:Number(a[3]),month,day:Number(a[1])};
}
return null;
}


function parseDateValue(value){
const A=stripWeekday(value);
if(!A)return null;
const p=splitDateAndTime(A);
const f=p.datePart;
const b=extractNumericDateParts(f)||extractChineseDateParts(f)||extractEnglishDateParts(f);
if(!b|| !isValidCalendarDate(b.year,b.month,b.day))return null;
const n=p.timePart?parseTimeParts(p.timePart):(b.compactTime?Object.assign({hasTime:true},b.compactTime):parseTimeParts(''));
if(n===null)return null;

const offsetMinutes=parseTimezoneOffsetMinutes(p.tail);
return{
year:b.year,
month:b.month,
day:b.day,
hour:n.hour,
minute:n.minute,
second:n.second,
hasTime:n.hasTime,
offsetMinutes
};
}


function normalizeDateLiteral(value){
const d=parseDateValue(value);
if(!d)return'';
return padDatePart(d.year,4)+'-'+padDatePart(d.month)+'-'+padDatePart(d.day);
}

function isValidUtcIso(value){
const c=String(value==null?'':value).trim();
const a=c.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?Z$/);
if(!a)return false;
return isValidCalendarDate(Number(a[1]),Number(a[2]),Number(a[3]))
&&Number(a[4])<=23&&Number(a[5])<=59&&Number(a[6]||0)<=59;
}


function normalizeDateTimeInstant(value){
const d=parseDateValue(value);
if(!d)return'';
const j=d.offsetMinutes==null?0:d.offsetMinutes;
const v=Date.UTC(d.year,d.month-1,d.day,d.hour,d.minute,d.second)-j*60000;
return new Date(v).toISOString().replace(/\.\d{3}Z$/,'Z');
}

function getSystemDateTimeParts(h,g){
if(!isValidUtcIso(h))return null;
const j=systemTimezoneOffset(g);
const l=new Date(Date.parse(h)+j*3600000);
return{
year:l.getUTCFullYear(),
month:l.getUTCMonth()+1,
day:l.getUTCDate(),
hour:l.getUTCHours(),
minute:l.getUTCMinutes(),
second:l.getUTCSeconds()
};
}

function formatDateTimeText(h,g){
const b=getSystemDateTimeParts(h,g);
if(!b)return'';
return padDatePart(b.year,4)+'-'+padDatePart(b.month)+'-'+padDatePart(b.day)
+' '+padDatePart(b.hour)+':'+padDatePart(b.minute);
}

function formatDateTimePickerDate(h,g){
const b=getSystemDateTimeParts(h,g);
if(!b)return'';
return padDatePart(b.year,4)+'-'+padDatePart(b.month)+'-'+padDatePart(b.day);
}

function formatDateTimePickerTime(h,g){
const b=getSystemDateTimeParts(h,g);
if(!b)return'';
return padDatePart(b.hour)+':'+padDatePart(b.minute);
}


function pickerToUtcIso(B,C,g){
const q=String(B==null?'':B).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
if(!q)return'';
const m=String(C==null?'':C).trim().match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
const year=Number(q[1]);
const month=Number(q[2]);
const day=Number(q[3]);
const hour=m?Number(m[1]):0;
const minute=m?Number(m[2]):0;
const second=m?Number(m[3]||0):0;
if(!isValidCalendarDate(year,month,day)||hour>23||minute>59||second>59)return'';
const v=Date.UTC(year,month-1,day,hour,minute,second)-systemTimezoneOffset(g)*3600000;
return new Date(v).toISOString().replace(/\.\d{3}Z$/,'Z');
}



function detectColumnDateType(Q){
const D=(Q||[]).filter((value)=>String(value==null?'':value).trim()!=='');
if(!D.length)return'';
let E=false;
for(const value of D){
const d=parseDateValue(value);
if(!d)return'';
if(d.hasTime||d.offsetMinutes!=null)E=true;
}
return E?'datetime':'date';
}


function extractDateParts(value){
const d=parseDateValue(value);
if(!d)return null;
return{
year:padDatePart(d.year,4),
month:padDatePart(d.month),
day:padDatePart(d.day)
};
}


function formatDateTextOnly(value){
const b=extractDateParts(value);
if(!b)return value;
return b.year+'.'+b.month+'.'+b.day;
}


function toDatePickerValue(value){
const b=extractDateParts(value);
if(!b)return'';
return b.year+'-'+b.month+'-'+b.day;
}

return{
parseDateValue,
normalizeDateLiteral,
normalizeDateTimeInstant,
isValidUtcIso,
getSystemDateTimeParts,
formatDateTimeText,
formatDateTimePickerDate,
formatDateTimePickerTime,
pickerToUtcIso,
detectColumnDateType,
extractDateParts,
formatDateTextOnly,
toDatePickerValue
};
}

module.exports={createHrProfileDate};
