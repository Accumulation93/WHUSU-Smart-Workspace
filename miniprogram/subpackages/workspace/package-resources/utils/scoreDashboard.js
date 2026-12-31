'use strict';

const _b=require('../../../../utils/workGroupLabels');

function numeric(value){
if(typeof value==='number')return value;
return typeof value==='string'&&value.trim()?Number(value):NaN;
}

function count(value){
const L=numeric(value);
return Number.isSafeInteger(L)&&L>=0?L:NaN;
}

function percentage(value,total){
return Math.round(value*10000/total)/100;
}

function metric(label,value){
return{label,value:String(value)};
}

function bars(d,h,y,W){
return d.map((label,i)=>({
label,value:String(h[i]),percent:percentage(h[i],y),tone:W?W[i]:'count'
}));
}

function panel(c,key,headline,value,M){
return{
key,label:c.tabs[key],headline,value:String(value),percent:null,
metrics:[],caption:'',bars:[],bins:[],counts:[],empty:'',...M
};
}

function ratePanel(c,key,headline,d,done,total,caption,N){
const percent=percentage(done,total);
return panel(c,key,headline,percent+'%',{
percent,caption,bars:N,
metrics:[metric(d[0],done),metric(d[1],total),metric(d[2],total-done)]
});
}

function objectiveCounts(row){
if(!Array.isArray(row.objectiveItems))return null;
let done=0;
for(const item of row.objectiveItems){
if(!item)return null;
if(item.score===null)continue;
if(!Number.isFinite(numeric(item.score)))return null;
done++;
}
return[done,row.objectiveItems.length];
}

function receiptPanel(rows,c,objectMode,X){
let done=0;
let total=0;
let O=0;
const g=[0,0,0];
for(const row of rows){
const pair=X?objectiveCounts(row)
:[count(row.submittedScorerCount),count(row.expectedScorerCount)];
if(!pair|| !(pair[0]<=pair[1]))return null;
if(!pair[1])continue;
done+=pair[0];
total+=pair[1];
O++;
g[pair[0]===pair[1]?0:pair[0]?1:2]++;
}
if(!total)return null;
const caption=objectMode?c.receiptObjects:c.receiptPeople;
const Y=['complete','partial','missing'];
return X
?ratePanel(c,'objective',c.objectiveRate,[c.entered,c.required,c.unentered],
done,total,caption,bars([c.objectiveFull,c.objectivePartial,c.objectiveNone],g,O,Y))
:ratePanel(c,'progress',c.progressRate,[c.received,c.expected,c.pending],
done,total,caption,bars([c.full,c.partial,c.none],g,O,Y));
}



function scoreBins(e,c){
const P=e[0];
const z=e[e.length-1]-P;
const j=z?5:1;
const h=Array(j).fill(0);
for(const score of e){
const index=z?Math.min(j-1,Math.floor((score-P)*j/z)):0;
h[index]++;
}
const edge=i=>String((P*j+z*i)/(j*1000));
const d=h.map((_,i)=>c.scoreRange({
low:edge(i),high:edge(i+1),last:i===j-1
}));
return bars(d,h,Math.max(...h));
}

function scoreUnits(row){
if(row.hasFinalScore===false||(row.finalScore===null&&row.hasFinalScore!==true))return null;
const score=Math.round(numeric(row.finalScore)*1000);
return Number.isSafeInteger(score)?score:NaN;
}


function overviewRowsComplete(p){
if(!p|| !Array.isArray(p.overviewRows)|| !p.stats)return false;
const j=p.overviewRows.length;
const k=p.pagination||{};
return count(p.stats.totalMembers)===j&& !k.hasMore
&&(k.offset===undefined||count(k.offset)===0)
&&(k.nextOffset===undefined||count(k.nextOffset)===j)
&&(k.total===undefined||count(k.total)===j)
&&(k.returnedCount===undefined||count(k.returnedCount)===j);
}

function rankOverviewRows(rows,_c,complete=true){
const l=rows.map(row=>{
const score=numeric(row.finalScore);
const hasFinalScore=row.hasFinalScore!==false&&Number.isFinite(score);
return{...row,hasFinalScore,finalScore:hasFinalScore?score:null,displayRank:0};
});

l.sort((a,b)=>Number(b.hasFinalScore)-Number(a.hasFinalScore)||b.finalScore-a.finalScore);
if(complete)l.forEach((row,i)=>{if(row.hasFinalScore)row.displayRank=i+1;});
const field={name_asc:'name',department_asc:'department',workGroup_asc:'workGroup'}[_c];
if(field){
const compare=(a,b)=>String(a||'').localeCompare(String(b||''),'zh-CN');
l.sort((a,b)=>compare(a[field],b[field])||compare(a.name,b.name));
}
return l;
}

function scorePanel(rows,c,objectMode){
const e=[];
let sum=0;
for(const row of rows){
const score=scoreUnits(row);
if(score===null)continue;
if(!Number.isFinite(score))return null;
e.push(score);
sum+=score;
}
const n=e.length;
const counts=[metric(c.withScore,n),metric(c.withoutScore,rows.length-n)];
if(!n)return panel(c,'scores',c.mean,c.missing,{counts,empty:c.noScores});
e.sort((a,b)=>a-b);
const Q=Math.floor(n/2);
const _d=n%2?e[Q]:Math.round((e[Q-1]+e[Q])/2);
return panel(c,'scores',c.mean,Math.round(sum/n)/1000,{
metrics:[metric(c.max,e[n-1]/1000),metric(c.median,_d/1000),
metric(c.min,e[0]/1000)],
caption:objectMode?c.scoreObjects:c.scorePeople,
bins:scoreBins(e,c),counts
});
}

function subjectiveRecordCount(row){

return count(row.recordCount===undefined?row.submittedScorerCount:row.recordCount);
}

function recordPanel(rows,stats,c,objectMode){
let total=0;
let max=0;
const h=[0,0,0,0];
for(const row of rows){
const q=subjectiveRecordCount(row);
if(!Number.isFinite(q))return null;
total+=q;
max=Math.max(max,q);
h[q<2?q:q<5?2:3]++;
}
if(total!==count(stats.recordCount))return null;
const A=c.bands;
return panel(c,'records',c.recordTotal,total,{
metrics:[
metric(objectMode?c.recordMeanObjects:c.recordMeanPeople,Math.round(total*1000/rows.length)/1000),
metric(objectMode?c.recordMaxObjects:c.recordMaxPeople,max),
metric(objectMode?c.recordNoneObjects:c.recordNonePeople,h[0])
],
caption:objectMode?c.recordObjects:c.recordPeople,
bars:bars([A.none,A.one,A.few,A.many],h,rows.length)
});
}

function completionPanel(departments,c,r){
const s=[];
let done=0;
let total=0;
for(const row of departments){
const B=count(r?row.submittedTotal:row.completedCount);
const C=count(r?row.expectedTotal:row.memberCount);
if(!(B<=C))return null;
done+=B;
total+=C;
if(C>B)s.push({label:row.groupName,value:C-B});
}
if(!total)return null;
s.sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label,'zh-CN'));
const N=s.slice(0,4).map(row=>({
label:row.label,value:String(row.value),percent:percentage(row.value,s[0].value),tone:'count'
}));
const caption=r?c.taskDepartments:c.scorerDepartments;
return ratePanel(c,r?'tasks':'scorers',r?c.taskRate:c.scorerRate,
r?[c.taskDone,c.taskTotal,c.taskPending]:[c.scorerDone,c.scorerTotal,c.scorerPending],
done,total,s.length?caption(s.length):'',N);
}

function completeRows(m){
const{mode,stats,rows,departments}=m||{};
if(!stats|| !(count(stats.totalMembers)>0))return[];
if(mode==='completion'){
if(!Array.isArray(departments)||departments.some(row=> !row||typeof row.groupName!=='string'|| !row.groupName)
||departments.reduce((sum,row)=>sum+count(row.memberCount),0)!==count(stats.totalMembers)
||departments.reduce((sum,row)=>sum+count(row.completedCount),0)!==count(stats.completedMembers))return[];
return departments;
}
if(mode!=='overview'|| !Array.isArray(rows)||rows.length!==count(stats.totalMembers)
||rows.some(row=> !row))return[];
return rows;
}


function unknownBar(unknown,f,c){
const percent=f?percentage(unknown,f):null;
return{
unknownCount:unknown,unknownEligibleCount:f,
value:percent===null?c.missing:percent+'%',
progressPercent:percent
};
}

function unknownPanel(u,c,v){
if(!u)return null;
const R=['record','scorer_category','all_scorers'];
const D=new Map();
const details=[];
let E=0;

for(const group of Array.isArray(u.templates)?u.templates:[]){
const id=String(group&&group.templateId||'').trim();
if(!id)continue;
const[unknown,f]=pair(group.unknownCount,group.unknownEligibleCount);
if(!Number.isFinite(unknown))return null;
if(!f)continue;
if(!D.has(id))D.set(id,{
id,name:String(group.templateName||'').trim(),unknown:0,eligible:0,violations:0,limits:new Map()
});
const row=D.get(id);
row.unknown+=unknown;
row.eligible+=f;
row.violations+=count(group.recordsAboveRecordLimit)||0;
for(const scope of Array.isArray(group.scopes)?group.scopes:[]){
if(!scope|| !R.includes(scope.scopeType))continue;
const limit=numeric(scope.maxPercent);
if(limit>=0&&limit<=100)row.limits.set(scope.scopeType+':'+limit,{type:scope.scopeType,limit});
}
}


for(const policy of Array.isArray(u.policies)?u.policies:[]){
if(!policy)continue;
const Z=policy.scopeType==='scorer_activity_total';
const S=count(Z||policy.scopeType==='scorer_total'
?policy.violatingScorerCount:policy.recordsAboveLimit)||0;
E+=S;
if(!Z)continue;
const[unknown,f]=pair(policy.unknownCount,policy.unknownEligibleCount);
const limit=numeric(policy.maxPercent);
if(!Number.isFinite(unknown)|| !(limit>=0&&limit<=100))continue;
const _0=count(policy.scorerCount);
details.push({
key:'activity:'+(policy.policyId||details.length),activity:true,name:c.unknownActivity,
...unknownBar(unknown,f,c),sampleWarning:S>0,
limits:[v.policy.summary.scorerActivityTotal({maxPercent:limit})],
sample:_0>0?c.comparison.ratioSample(S,_0):''
});
}
let total=0;
let f=0;
const T=Array.from(D.values()).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
for(const[index,row]of T.entries()){
E+=row.violations;
total+=row.unknown;
f+=row.eligible;
const _e=Array.from(row.limits.values()).sort((a,b)=>
a.limit-b.limit||R.indexOf(a.type)-R.indexOf(b.type));
details.push({
key:'template:'+row.id,name:row.name,position:index+1,
...unknownBar(row.unknown,row.eligible,c),
limits:_e.map(item=>c.unknownLimit(v.scopes[item.type],item.limit))
});
}
if(!details.length)return null;
const d=v.results;
const percent=f?percentage(total,f):null;
const metrics=f?[metric(d.unknownCount,total),metric(d.eligibleCount,f)]:[];
if(E)metrics.push({...metric(d.violationLabel,E),warning:true});

const F=T.length===1?details.pop():null;
return panel(c,'unknown',F?F.name:c.unknownTemplateTotal,percent===null?c.missing:percent+'%',{
percent,metrics,details,templateCount:T.length,limits:F?F.limits:[]
});
}

function buildScoreDashboard(m,c,v){
const rows=completeRows(m);
if(!rows.length)return[];
const{mode,objectMode,stats}=m;
if(mode==='completion'){
return[completionPanel(rows,c,false),completionPanel(rows,c,true)].filter(Boolean);
}
const w=[receiptPanel(rows,c,objectMode,false),scorePanel(rows,c,objectMode)];
if(w[0]||count(stats.recordCount)>0)w.push(recordPanel(rows,stats,c,objectMode));
w.push(receiptPanel(rows,c,objectMode,true));
w.push(unknownPanel(stats.unknownRatio,c,v));
return w.filter(Boolean);
}

function compareGroups(g,key,label,c,objectMode){
const U=key==='mean';
const x= !U&&key!=='records';
let low=0,G=x?100:0,_1=0;
const rows=[];
for(const group of g){
const[sum,n]=group[key];
if(!Number.isFinite(sum+n))return null;
let value=null,sample='';
if(n){
_1++;
value=x?percentage(sum,n):U?Math.round(sum/n)/1000:sum;
sample=x?c.comparison.ratioSample(sum,n)
:U?c.comparison.meanSample(n,objectMode):c.comparison.recordSample(n,objectMode);
low=Math.min(low,value);
G=Math.max(G,value);
}
rows.push({key:group.key,label:group.label,subtitle:group.subtitle,value,sample});
}
if(_1<2)return null;
rows.sort((a,b)=>(a.value==null)-(b.value==null)||b.value-a.value
||a.label.localeCompare(b.label,'zh-CN')||a.subtitle.localeCompare(b.subtitle,'zh-CN'));
const zero=percentage(0-low,G-low||1);
for(const row of rows){
const end=percentage((row.value||0)-low,G-low||1);
row.offset=Math.min(zero,end);
if(!x)row.tone='count';
row.percent=Math.round(Math.abs(end-zero)*100)/100;
row.value=row.value==null?c.missing:String(row.value)+(x?'%':'');
}
return{key,label,zero,rows};
}

function pair(done,total){
const n=count(total);
const value=count(done);
return[value<=n?value:NaN,n];
}



function verifiedScorers(details,departments){
if(!Array.isArray(details)|| !details.length)return null;
const _2=new Map(departments.map(row=>[row.groupName,
[count(row.memberCount),count(row.completedCount),count(row.expectedTotal),count(row.submittedTotal)]]));
const _3=new Set();
const rows=[];
for(const row of details){
const totals=row&&_2.get(row.department);
if(!totals|| !row.scorerKey||_3.has(row.scorerKey))return null;
_3.add(row.scorerKey);
const[done,total]=pair(row.submittedCount,row.expectedCount);
if(!total|| !Number.isFinite(done))return null;
const _4=done===total?1:0;
totals[0]--;
totals[1]-=_4;
totals[2]-=total;
totals[3]-=done;
rows.push({...row,groupName:row.department,memberCount:1,completedCount:_4,
expectedTotal:total,submittedTotal:done});
}
for(const totals of _2.values())if(totals.some(n=>n!==0))return null;
return rows;
}

function buildScoreComparisons(m,c){
const V=completeRows(m);
if(!V.length)return[];
const{mode,objectMode,stats}=m;
const o=mode==='completion';
const details=o&&verifiedScorers(m.scorerRows,V);
const rows=details||V;
if(rows.length<2)return[];
const M=o&& !details?['department']
:objectMode&& !o?['groupName']:['department','workGroup','identity'];
const d=o?{scorers:c.scorerRate,tasks:c.taskRate}
:{mean:c.mean,progress:c.progressRate,records:c.recordTotal,objective:c.objectiveRate};
const H=rows.map(row=>{
if(o)return{
scorers:pair(row.completedCount,row.memberCount),tasks:pair(row.submittedTotal,row.expectedTotal)
};
const score=scoreUnits(row);
const progress=pair(row.submittedScorerCount,row.expectedScorerCount);
return{
mean:score===null?[0,0]:[score,1],progress,records:[subjectiveRecordCount(row),1],
objective:objectiveCounts(row)||[NaN,NaN]
};
});
if(!o&&(H.reduce((sum,item)=>sum+item.records[0],0)!==count(stats.recordCount)
||(!count(stats.recordCount)&& !H.some(item=>item.progress[1]>0))))delete d.records;
const metrics=Object.keys(d);
const _5=[];
for(const field of M){
const g=new Map();
const I=field==='workGroup';
rows.forEach((row,i)=>{
const _6=o&&field==='department';
const J=String(_6?row.groupName:row[field]||'').trim();
const subtitle=I?String(row.department||'').trim():'';
if(!J||(I&& !subtitle))return;
const id=JSON.stringify([I&&(row.departmentId||subtitle),_6?J:row[field+'Id']||J]);
if(!g.has(id)){
const group={key:String(g.size),label:J,subtitle};
for(const key of metrics)group[key]=[0,0];
g.set(id,group);
}
const group=g.get(id);
for(const key of metrics){
group[key][0]+=H[i][key][0];
group[key][1]+=H[i][key][1];
}
});
if(g.size<2)continue;
const l=Array.from(g.values());
if(I){
const _f=new Set(l.map(group=>JSON.stringify([group.subtitle,group.label])));
for(const group of l){
const _7=_b.shortGroupName(group.label,group.subtitle);
if(!_f.has(JSON.stringify([group.subtitle,_7])))group.label=_7;
}
}
const _8=metrics.map(key=>compareGroups(l,key,d[key],c,objectMode)).filter(Boolean);
if(_8.length)_5.push({key:field,label:c.comparison[field],metrics:_8});
}
return _5;
}


function dashboardGradient(percent,K){

if(K==='complete')return{start:'hsl(152, 62%, 70%)',end:'hsl(152, 77%, 36%)'};
if(K==='partial')return{start:'hsl(216, 90%, 76%)',end:'hsl(216, 90%, 54%)'};
if(K==='missing')return{start:'hsl(28, 94%, 75%)',end:'hsl(28, 90%, 50%)'};
const t=Math.max(0,Math.min(100,Number(percent)||0))/100;
if(K==='count'){
const _9='hsl(216, 90%, ';
return{start:_9+Math.round(84-20*t)+'%)',end:_9+Math.round(69-23*t)+'%)'};
}
const hue=Math.round(t<0.35?t/0.35*30
:t<0.65?30+(t-0.35)/0.30*25:55+(t-0.65)/0.35*85);
const _a=Math.sin(t*Math.PI);
const y='hsl('+hue+', '+Math.round(85+_a*10)+'%, ';
return{start:y+'78%)',end:y+Math.round(50+_a*8)+'%)'};
}

module.exports={buildScoreDashboard,buildScoreComparisons,dashboardGradient,overviewRowsComplete,rankOverviewRows};
