const x=require('../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../utils/appToast');
const t=require('../../../../../locales/zh-CN/scoringExtension');
const _1g=require('../../../../../locales/zh-CN/objectiveScoring');
const d=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');
const _0=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _1h=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/score/score');
const{scoreRecordSummary}=require('../../../../../utils/scoreFillSummary');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _1i=require('./adminUtils');
const{emptyResultFilters,toNumber,clampNumber,formatScoreFixed3,buildProgressFillStyle,buildResultFilterOptions,getErrorText}=_1i;
const{saveAndShareFile}=require('../../../../../utils/tableFile');
const j=require('../../../../../../../../utils/orgSession');
const{namedGroups}=require('../../../../../utils/workGroupScope');
const{groupLabels}=require('../../../../../../../../utils/workGroupLabels');
const _1j=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');
const{formatAuditTime,formatAuditDetailTime}=require('../../../../../../../../utils/api');
const p=require('../../../../../locales/zh-CN/scoreDashboard');
const _8=require('../../../../../../../../utils/operationEvents');
const{buildScoreDashboard,buildScoreComparisons,dashboardGradient,overviewRowsComplete,rankOverviewRows}=require('../../../../../utils/scoreDashboard');
const _o=require('../../../../../../../../locales/zh-CN/requestFeedback');
const _1k=5000;


const _1l=[
'id','targetId','name','targetAssignmentId','assignmentId','targetHrId',
'department','identity','workGroupLabel','groupName','sourceTypeLabel',
'expectedScorerCount','submittedScorerCount','progressText','progressPercentText','progressFillStyle',
'displayRank','rankDisplay','rankTone','hasFinalScore','noFinalScoreReason','finalScoreDisplay'
];

function overviewCard(row){
const _p={};
for(const field of _1l){
if(row[field]!==undefined)_p[field]=row[field];
}
return _p;
}


function scoreResultNotice(error,exporting=false){
if(!error)return'';
if(error.statusCode===403||error.status==='forbidden')return _o.forbidden;
if(error.statusCode===409&&error.status==='results_changed')return p.resultChanged(exporting);
return'';
}

function invalidateResultDrill(f){
f.targetRecordLoadToken='';
f.recordDetailLoadToken='';
j.beginRequest(f,'departmentScorers');
j.beginRequest(f,'scorerTargetPopup');
}

function clearResultDrill(f){
invalidateResultDrill(f);
f._currentScorerKey='';
f._resultDrillVisit=null;
return{
selectedResultTarget:null,targetRecordRows:[],targetRecordLoading:false,
targetRecordError:'',targetRecordCountText:'',recordDetailPopupVisible:false,
recordDetail:null,expandedScoreLabelMap:{},selectedCompletionDepartment:'',
departmentScorerRows:[],departmentScorerLoading:false,scorerTargetPopupVisible:false,
scorerTargetPopupTitle:'',scorerTargetPopupLoading:false,scorerTargetPopupRows:[]
};
}

function emptyResultRows(f){
f._overview=null;
f._pendingOverview=null;
f._scoreResultsLoadedKey='';
f._scoreResultsLoadedAt=0;
f._scoreComparisons=null;
f._resultDashboardPanels=null;
return{
...clearResultDrill(f),
resultDashboard:null,resultOverviewTotal:0,resultOverviewRenderedCount:0,
scoreResultsRaw:{stats:{},calculationRows:[],detailRows:[],recordRows:[]},
scoreResultsView:{
overviewVisibleRows:[],calculationRows:[],detailRows:[],recordRows:[],
scorerCompletionRows:[],completionBoards:{departments:[]}
}
};
}


function resultScope(f,_1){
const z=f.data;
return JSON.stringify([
f._pageVisibilityGeneration,f._authorizationReadGeneration,f._bootstrapKey,
_1.orgId,_1.contextId,_1.role,_1.version,
z.authorizationEnforced,z.hasPermission,z.canReadScoreResults,z.canReadScoreTasks,
z.currentActivityId,z.currentActivityTargetKind,z.systemConfig.timezone,
z.resultFilters.viewMode
]);
}

function resultRequestKey(_1m,g){
return JSON.stringify([_1m,g.department,g.identity,g.workGroup,
g.groupName,g.sourceType]);
}

function currentOverview(f,k){
return k&&f._pageVisible!==false&&f.data.activeTab==='results'
&&f.data.hasPermission&&f.data.canReadScoreResults&&k.session.orgId
&&k.session.contextId&&j.isCurrent(k.session)
&&resultRequestKey(resultScope(f,k.session),f.data.resultFilters)===k.key;
}

function invalidateChangedOverview(f,error){
if(!error|| !(error.statusCode===403||error.status==='forbidden'||error.status==='results_changed'))return;

f._scoreResultsLoadedKey='';
f._scoreResultsLoadedAt=0;
f._resultChoices=null;
}

function showRevokeRefreshError(error,_9){
appToast.showModal({
title:d.copy_d08849e510,
content:scoreResultNotice(error)||_9,
showCancel:false
});
}

function containsRevokedRecord(f,i){
return f._revokedScoreIds&&i.some(row=>f._revokedScoreIds.has(row.recordId));
}

const isAllValue=(value)=> !value
||value===d.copy_31d4595959
||value===d.copy_68f7277730
||value===d.copy_55780718f9
||value===d.copy_f54076411e
||value===d.copy_40fc2b38e6
||value===d.copy_03a3d115c7;

function allWorkGroups(){
return{label:d.copy_31d4595959,value:d.copy_31d4595959,departmentName:''};
}


function resultGroupLabels(f,o){
if(!o.some(row=>row.departmentName&&String(row.name||'').includes('·'))){
return o.map(row=>row.name||'');
}
const _1n=f.buildWorkGroupFilterOptions(d.copy_31d4595959).slice(1)
.map(row=>({name:row.label,departmentName:row.departmentName}));
return groupLabels(o.concat(_1n),_1j.groupWithDepartment).slice(0,o.length);
}

function departmentScorerRows(f,S,groupName){
const E=resultGroupLabels(f,S.map(item=>item.scorerHistoricalAssignmentUnavailable
?{}:{name:item.workGroup,departmentName:item.department||groupName}));
return S.map((item,index)=>{
const expectedCount=Math.max(0,Math.floor(toNumber(item.expectedCount,0)));
const submittedCount=Math.max(0,Math.floor(toNumber(item.submittedCount,0)));
const pendingCount=Math.max(expectedCount-submittedCount,0);
return{
...item,
expectedCount,
submittedCount,
pendingCount,
resultTags:item.scorerHistoricalAssignmentUnavailable?[]:roleTags({
identityCategoryName:item.identity,workGroupName:E[index]
}),
detailText:item.scorerHistoricalAssignmentUnavailable?d.historicalAssignmentUnavailable:d.copy_2b4df49497,
completionText:`${submittedCount}/${expectedCount}`,
progressPercentText:`${expectedCount?Math.round((submittedCount/expectedCount)*100):100}%`,
progressFillStyle:buildProgressFillStyle(expectedCount?(submittedCount/expectedCount)*100:100),
statusText:pendingCount>0?d.copy_8d112a0e5f:d.copy_2220286f1c,
statusClass:pendingCount>0?'status-pending':'status-completed'
};
});
}


function resultDrillCurrent(f,h){
return f._resultDrillVisit===h&&f._pageVisible!==false
&&f.data.activeTab==='results'&&f.data.currentActivityId===h.activityId
&&f._pageVisibilityGeneration===h.generation&&f._tabRun===h.tabRun;
}

function revealResultDrill(f){
if(typeof wx==='undefined'|| !wx.pageScrollTo|| !wx.nextTick|| !f.createSelectorQuery)return;
const h={activityId:f.data.currentActivityId,generation:f._pageVisibilityGeneration,tabRun:f._tabRun};
f._resultDrillVisit=h;
positionResultDrill(f,h);
return h;
}


function positionResultDrill(f,h,loaded=false){
if(!h||(loaded&& !h.needsRoom))return;
wx.nextTick(()=>{
if(!resultDrillCurrent(f,h)||h.closing)return;
const _a=f.createSelectorQuery();
_a.select('.result-drill-header').boundingClientRect();
_a.selectViewport().scrollOffset();
_a.exec(T=>{
if(!resultDrillCurrent(f,h)||h.closing|| !T|| !T[0]|| !T[1])return;
const L=T[0],M=Number(T[1].scrollTop);
if(!Number.isFinite(L.top)|| !Number.isFinite(M))return;
const _b=Number(f.data.navTopPx)||0;
const U=wx.getWindowInfo&&wx.getWindowInfo()||{};
const _q=Math.min(U.windowHeight,U.safeArea&&U.safeArea.bottom||U.windowHeight);

const _1o=Math.min(U.windowHeight*0.44,_q-_b-(L.bottom-L.top));
if(loaded){
if(M<h.scrollTop-1||M>=h.destination-1)return;
h.needsRoom=false;
}else{
h.scrollTop=M;
}
if(L.top>=_b&&L.bottom+_1o<=_q)return;
h.destination=Math.max(0,L.top+M-_b);
h.needsRoom= !loaded&&h.destination>M&&
(f.data.targetRecordLoading||f.data.departmentScorerLoading);
wx.pageScrollTo({scrollTop:h.destination,duration:0});
});
});
}

function returnFromResultDrill(f){
const h=f._resultDrillVisit;
if(!h)return;
h.closing=true;
if(!resultDrillCurrent(f,h)|| !Number.isFinite(h.scrollTop)){
f._resultDrillVisit=null;
return;
}
wx.nextTick(()=>{
if(!resultDrillCurrent(f,h))return;
f._resultDrillVisit=null;
wx.pageScrollTo({scrollTop:h.scrollTop,duration:0});
});
}

function colorBar(bar){
const _1p=bar.offset==null?bar.percent:bar.offset+(Number(bar.value)<0?0:bar.percent);
const _r=dashboardGradient(_1p,bar.tone);
return{...bar,negative:Number(bar.value)<0,fill:'linear-gradient(90deg, '+_r.start+', '+_r.end+')'};
}

function multipleRoles(i){
if(!Array.isArray(i))return false;
const _c=new Map();
return i.some(row=>{
if(!row|| !row.personId|| !row.assignmentId)return false;
if(_c.has(row.personId))return _c.get(row.personId)!==row.assignmentId;
_c.set(row.personId,row.assignmentId);
return false;
});
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('closeDepartmentScorers closeScorerTargetPopup closeTargetScoreRecords exportScoreResultsUnified openScoreRecordDetail openScorerTargetPopup openScorerTargetRecordDetail openTargetScoreRecords reloadScoreResults retryTargetScoreRecords toggleDepartmentScorers')],
data:{
resultDashboard:null,
dashboardLabels:{
scorerTotal:p.scorerTotal,scorerDone:p.scorerDone,
targetTotal:p.targetTotal,targetScored:p.targetScored,
scoringCompleted:p.scoringCompleted,multipleRoles:p.multipleRoles,
dimension:p.comparison.dimensionLabel,metric:p.comparison.metricLabel
}
},
methods:{
prepareResultDashboard(c,mode){
const _2={
mode,objectMode:this.data.resultTargetKind==='object',stats:c.stats,
rows:mode==='overview'&&overviewRowsComplete(c)?c.overviewRows:[],
departments:c.completionBoards&&c.completionBoards.departments,
scorerRows:c.scorerCompletionRows
};
const A=buildScoreDashboard(_2,p,t.unknownRatio);
for(const panel of A){
if(panel.percent!=null)panel.colors=panel.key==='unknown'
?{start:'#60a5fa',end:'var(--ui-blue-700)'}:dashboardGradient(panel.percent);
panel.bars=panel.bars.map(colorBar);
panel.bins=panel.bins.map(colorBar);
}
this._scoreComparisons=buildScoreComparisons(_2,p);
if(this._scoreComparisons.length)A.push(this.comparisonPanel());
this._resultDashboardPanels=A;
const index=A.findIndex(panel=>panel.key===this._resultDashboardKey)+1;
this._resultDashboardKey=index?A[index-1].key:'';
if(!A.length)return null;
const B=['department','identity','workGroup','groupName','sourceType']
.some(field=> !isAllValue(this.data.resultFilters[field]));
return{
label:p.label,index,panel:A[index-1]||null,
scope:B?p.scope:'',
multiple:multipleRoles(mode==='completion'?_2.scorerRows:_2.rows),
options:[p.tabs.summary,...A.map(panel=>panel.label)]
};
},

comparisonPanel(){
const o=this._scoreComparisons;
const dimension=Math.max(0,o.findIndex(group=>group.key===this._comparisonDimension));
const group=o[dimension];
const metric=Math.max(0,group.metrics.findIndex(chart=>chart.key===this._comparisonMetric));
const y=group.metrics[metric];
const chart={...y,rows:y.rows.map(colorBar)};
this._comparisonDimension=group.key;
this._comparisonMetric=chart.key;
return{
key:'comparison',label:p.tabs.comparison,dimension,metric,chart,
dimensions:o.map(item=>item.label),metrics:group.metrics.map(item=>item.label)
};
},

onComparisonChange(_3){
const u=this.data.resultDashboard;
if(!u|| !u.panel||u.panel.key!=='comparison'||this.data.loadingMap.results)return;
const index=Number(_3.detail.value);
const field=_3.currentTarget.dataset.field;
if(!Number.isInteger(index)||index<0||index===u.panel[field])return;
const o=this._scoreComparisons;
if(field==='dimension'&&o[index])this._comparisonDimension=o[index].key;
else if(field==='metric'&&o[u.panel.dimension].metrics[index]){
this._comparisonMetric=o[u.panel.dimension].metrics[index].key;
}else return;
const _s=this.comparisonPanel();
this._resultDashboardPanels[u.index-1]=_s;
this.setData({'resultDashboard.panel':_s});
if(field==='dimension')_8.dashboard('dimension',this._comparisonDimension);
else _8.dashboard('metric',this._comparisonMetric);
},

onResultDashboardChange(_3){
const u=this.data.resultDashboard;
const index=Number(_3.detail.value);
if(!u|| !Number.isInteger(index)||index<0||index>=u.options.length
||index===u.index||this.data.loadingMap.results)return;
this._resultDashboardKey=index?this._resultDashboardPanels[index-1].key:'';
this.setData({
'resultDashboard.index':index,
'resultDashboard.panel':this._resultDashboardPanels[index-1]||null
});
_8.dashboard('panel',this._resultDashboardKey||'summary');
},

updateObjectResultOptions(c){
const i=c.overviewRows||[];
const options=c.filterOptions||{};
const g=this.data.resultFilters;
const _t=c.activity&&c.activity.targetKind||this.data.currentActivityTargetKind||'person';
const _d=_t==='object'&&g.viewMode!=='completion';
this._personResultSortOptions=this._personResultSortOptions||this.data.resultSortOptions||[];
const _u=_d?this._personResultSortOptions.slice(0,2):this._personResultSortOptions;
const o=buildResultFilterOptions(options.objectGroups||Array.from(new Set(i.map(row=>row.groupName))));
const _e=(options.sourceTypes||Array.from(new Set(i.map(row=>row.sourceType||'custom')))).filter(Boolean);
const m={
resultSortOptions:_u,resultTargetKind:_t,
resultObjectGroupOptions:o,
resultObjectSourceOptions:buildResultFilterOptions(_e),
resultObjectSourceLabels:buildResultFilterOptions(_e.map(_1q=>t.sourceTypes[_1q]||t.customObjects))
};
if(!_u.some(item=>item.value===g.sortMode)){
m['resultFilters.sortMode']='score_desc';
m.resultSortLabel=d.copy_60c630a885;
}

const _v=_d&&Array.isArray(options.objectGroups)&& !isAllValue(g.groupName)&& !o.includes(g.groupName);
const _w=_d&&Array.isArray(options.sourceTypes)&& !isAllValue(g.sourceType)&& !_e.includes(g.sourceType);
if(_v)m['resultFilters.groupName']=d.copy_31d4595959;
if(_w)m['resultFilters.sourceType']=d.copy_31d4595959;
this.setData(m);
return _v||_w;
},
invalidateScoreResultsCache(){
this._resultChoices=null;
this._scoreResultsLoadedKey='';
this._scoreResultsLoadedAt=0;
this._overview=null;
this._pendingOverview=null;
this._resultVersion=(this._resultVersion||0)+1;
},

clearScoreResultsState(_1r,options={}){
this._resultDashboardKey='';
this._comparisonDimension=this._comparisonMetric='';
this._resultLoadSeq=Number(this._resultLoadSeq||0)+1;
this.resultLoadToken=this._resultLoadSeq;
this._overviewVisibleCount=50;
this._overviewFilterSignature='';
if(!options.keepChoices)this._resultChoices=null;
if(this._pageVisible===false|| !options.keepFilters)this._revokedScoreIds=null;
this.setData({
...emptyResultRows(this),
...(this.data.loadingMap?{'loadingMap.results':false}:{loadingMap:{results:false}}),
resultTargetKind:this.data.currentActivityTargetKind||'person',
...(options.keepChoices?{}:{
resultObjectGroupOptions:[d.copy_31d4595959],
resultObjectSourceOptions:[d.copy_31d4595959],
resultObjectSourceLabels:[d.copy_31d4595959],
resultFilterOptions:{departments:[d.copy_31d4595959],identities:[d.copy_31d4595959],workGroups:[allWorkGroups()]}
}),
...(options.keepFilters?{}:{
'resultFilters.department':d.copy_31d4595959,
'resultFilters.identity':d.copy_31d4595959,
'resultFilters.workGroup':d.copy_31d4595959,
'resultFilters.groupName':d.copy_31d4595959,'resultFilters.sourceType':d.copy_31d4595959
}),
resultPagination:{
overview:{page:0,pageSize:0,hasMore:true,total:0},
calculation:{page:0,pageSize:0,hasMore:true,total:0},
detail:{page:0,pageSize:0,hasMore:true,total:0},
completion:{page:0,pageSize:0,hasMore:true,total:0},
records:{page:0,pageSize:0,hasMore:true,total:0}
},
...(_1r||{})
});
},

reloadScoreResults(){
this.resetCurrentResultRows();
this.loadScoreResults({nocache:true});
},

async loadScoreResults(options){
options=options||{};
const l=this.data.resultFilters.viewMode||'overview';
if(this.data.authorizationEnforced&& !(l==='completion'?this.data.canReadScoreTasks:this.data.canReadScoreResults))return;
const loadToken=(this._resultLoadSeq||0)+1;
this._resultLoadSeq=loadToken;
this.resultLoadToken=loadToken;
const activityId=this.data.currentActivityId;
const V=j.getSnapshot();
const _1s=this._resultVersion;
const startedAt=Date.now();
const F=resultScope(this,V);
if(this._resultChoices&&this._resultChoices.key!==F)this._resultChoices=null;
let W=false;
const _1t=this._tabRun;
const requestIsCurrent=()=>this.resultLoadToken===loadToken
&&this._pageVisible!==false&&this._tabRun===_1t
&&this._resultVersion===_1s&&resultScope(this,V)===F
&&j.isCurrent(V);
const reportFailure=error=>{
const _4=scoreResultNotice(error);

if(this._pendingOverview&&this._pendingOverview.sortChanged)W=false;
if(options.afterRevoke){
const keepChoices=_4!==_o.forbidden;
this.clearScoreResultsState(null,{keepFilters:keepChoices,keepChoices});
if(!error|| !error.silent)showRevokeRefreshError(error,d.copy_c59ab1ce4a);
return;
}
if(!W||_4)this.clearScoreResultsState();
if(error&&(error.silent||error.status==='activity_not_found'))return;
if(_4|| !W){
appToast.showToast({title:_4||getErrorText(error,d.copy_c59ab1ce4a),icon:'none'});
}
};

if(!activityId){
this.clearScoreResultsState();
this.setLoading('results',false);
return;
}
const readRows=g=>this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:l,
nocache:options.nocache===true,
filters:{
department:g.department,identity:g.identity,workGroup:g.workGroup,
groupName:g.groupName||d.copy_31d4595959,sourceType:g.sourceType||d.copy_31d4595959
}
},{timeout:30000});

try{
let v;
const g=this.data.resultFilters;
this._pendingOverview=l==='overview'
?{session:V,key:resultRequestKey(F,g),current:requestIsCurrent}
:null;

if(![g.department,g.identity,g.workGroup].every(isAllValue)){

if(!this._resultChoices&&(
(!isAllValue(g.department)&& !(this.data.departmentList||[]).length)
||(!isAllValue(g.identity)&& !(this.data.identityList||[]).length)
||(!isAllValue(g.workGroup)&& !(this.data.workGroupList||[]).length)
)){
this.setLoading('results',true);
v=await readRows(emptyResultFilters());
if(!requestIsCurrent())return;
if(!v||v.status!=='success')return reportFailure(v);
if(v.activity&&v.activity.id&&v.activity.id!==activityId)return reportFailure();
}
const C=this.resultPeopleOptions(v,F);
const D={};
if(!isAllValue(g.department)&& !C.departments.includes(g.department))D.department=d.copy_31d4595959;
if(!isAllValue(g.identity)&& !C.identities.includes(g.identity))D.identity=d.copy_31d4595959;
if(!isAllValue(g.workGroup)&&(D.department||isAllValue(g.department)
|| !C.workGroups.some(item=>item.departmentName===g.department&&item.label===g.workGroup))){
D.workGroup=d.copy_31d4595959;
}
if(v||Object.keys(D).length){
if(D.department)C.workGroups=this.buildWorkGroupFilterOptions(D.department);
this.setData({resultFilters:{...this.data.resultFilters,...D},resultFilterOptions:C});
}
}
const key=resultRequestKey(F,this.data.resultFilters);
if(this._pendingOverview)this._pendingOverview.key=key;
const _x=this._scoreResultsLoadedKey===key
&&(l!=='overview'||(this._overview&&this._overview.complete&&j.isCurrent(this._overview.session)));
const age=Date.now()-Number(this._scoreResultsLoadedAt||0);
const _1u=_x
&&age>=0&&age<60000;
if(options.reuseExisting===true&&_1u&& !options.nocache){
this.setData({resultFilterOptions:this.resultPeopleOptions()});
return;
}
W=options.reuseExisting===true&&_x;
this.setLoading('results',!W);

if(l==='overview'||l==='completion'){
const B=this.data.resultFilters;
const _f=[B.department,B.identity,B.workGroup,B.groupName,B.sourceType].every(isAllValue);
const c=v&&_f?v:await readRows(B);
if(!requestIsCurrent())return;
if(!c||c.status!=='success')return reportFailure(c);
if(c.activity&&c.activity.id&&c.activity.id!==activityId)return reportFailure();

if(this.updateObjectResultOptions(c)){

return this.loadScoreResults({nocache:true,afterRevoke:options.afterRevoke});
}

const _y={...c.stats};
delete _y.unknownRatio;
this._overview=l==='overview'?{
session:V,key,startedAt,loadToken,complete:overviewRowsComplete(c),
raw:c.overviewRows||[],rows:[]
}:null;
this.applyScoreResultFilters({
'scoreResultsRaw.stats':_y,
resultDashboard:this.prepareResultDashboard(c,l),
resultFilterOptions:this.resultPeopleOptions(c,F)
},c.completionBoards);
this._scoreResultsLoadedKey=key;
this._scoreResultsLoadedAt=Date.now();
return c;
}

const N={
calculationRows:[],
detailRows:[],
recordRows:[]
};

let offset=0;
let _g=true;
let G=null;
let _z=0;
const _1v=100;
while(_g&&_z<_1v){
const c=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:l,
offset,
filters:{
department:this.data.resultFilters.department,
identity:this.data.resultFilters.identity,
workGroup:this.data.resultFilters.workGroup,
groupName:this.data.resultFilters.groupName||d.copy_31d4595959,sourceType:this.data.resultFilters.sourceType||d.copy_31d4595959
}
},{timeout:30000});

if(!requestIsCurrent()){
return;
}

if(c.status!=='success')return reportFailure(c);


if(this.updateObjectResultOptions(c)){
this.resetCurrentResultRows();
return this.loadScoreResults({nocache:true});
}
G=c;

const _1w={
calculation:c.calculationRows||[],
detail:c.detailRows||[],
records:c.recordRows||[]
};

const _5=_1w[l]||[];

if(l==='calculation'){
N.calculationRows.push(..._5);
}else if(l==='detail'){
N.detailRows.push(..._5);
}else if(l==='records'){
N.recordRows.push(..._5);
}

const _6={
'scoreResultsRaw.stats':c.stats||{},
resultFilterOptions:this.resultPeopleOptions(c,F)
};

if(l==='calculation'){
_6['scoreResultsRaw.calculationRows']=N.calculationRows;
}

if(l==='detail'){
_6['scoreResultsRaw.detailRows']=N.detailRows;
}

if(l==='records'){
_6['scoreResultsRaw.recordRows']=N.recordRows;
}

this.setData(_6);

this.applyScoreResultFilters();

_g= !!(c.pagination&&c.pagination.hasMore);
const _10=c.pagination?Number(c.pagination.nextOffset||0):0;

if(!_5.length||_10<=offset){
_g=false;
}else{
offset=_10;
}

_z+=1;
}

this.setData({
resultPagination:{
...this.data.resultPagination,
[l]:{
page:1,
pageSize:G&&G.pagination?G.pagination.returnedCount||0:0,
hasMore:false,
total:G&&G.pagination?G.pagination.total||0:0
}
}
});
this._scoreResultsLoadedKey=key;
this._scoreResultsLoadedAt=Date.now();
}catch(error){
if(requestIsCurrent())reportFailure(error);
}finally{
if(this.resultLoadToken===loadToken){
this._pendingOverview=null;
this.setLoading('results',false);
}
}
},

async openTargetScoreRecords(e){
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return x('forbidden');
if(this._overview&&this._overview.session&& !j.isCurrent(this._overview.session))return x('changed');
const targetId=String(e.currentTarget.dataset.targetId||'').trim();
const q=this._overview&&this._overview.rows.find((item)=>String(item.targetId||item.id)===targetId);
if(!q|| !this.data.currentActivityId){
return;
}

const O=this.loadTargetScoreRecords(targetId,q);
const h=revealResultDrill(this);
await O;
if(this.data.targetRecordRows.length)positionResultDrill(this,h,true);
},

retryTargetScoreRecords(){
const q=this.data.selectedResultTarget;
if(!q||this.data.targetRecordLoading|| !this.data.targetRecordError)return;
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return x('forbidden');
const targetId=String(q.targetId||q.id||'');
if(targetId&&this.data.currentActivityId)return this.loadTargetScoreRecords(targetId,q);
},

async loadTargetScoreRecords(targetId,q,options={}){
const _h=j.getSnapshot();
const activityId=this.data.currentActivityId;
const X={};
this.targetRecordLoadToken=X;
const current=()=>{
const y=this.data.selectedResultTarget||{};
return this._pageVisible!==false&&this.targetRecordLoadToken===X&&String(y.targetId||y.id||'')===targetId
&&j.isCurrent(_h)&&this.data.currentActivityId===activityId;
};
const fail=error=>{
invalidateChangedOverview(this,error);
this.setData({
targetRecordLoading:false,targetRecordRows:[],targetRecordError:scoreResultNotice(error)||d.copy_6af651c0a8
});
if(options.afterRevoke)showRevokeRefreshError(error,d.copy_6af651c0a8);
};
this.setData({
selectedResultTarget:Object.assign({},q,{title:_0.targetScoresTitle(q.name)}),
targetRecordRows:[],
targetRecordError:'',
targetRecordCountText:'',
targetRecordLoading:true
});

try{
const c=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'targetRecords',
targetId
});

if(!current())return;
if(!c||c.status!=='success'|| !Array.isArray(c.targetRecordRows)
||containsRevokedRecord(this,c.targetRecordRows))return fail(c);

const E=resultGroupLabels(this,c.targetRecordRows.map(item=>
item.scorerHistoricalAssignmentUnavailable?{}:{
name:item.scorerWorkGroup||item.workGroup,departmentName:item.scorerDepartment
}));
const _11=c.targetRecordRows.map((item,index)=>{
const H=item.status==='inactive'||item.excludedByRequireAll
?'inactive'
:item.status;
return{
...item,
submittedAtText:formatAuditTime(item.submittedAt,item.submittedAtReviewStatus),
status:H,
canViewDetail:(H==='completed'||H==='inactive')&& !!item.recordId,
departmentText:item.scorerHistoricalAssignmentUnavailable
?d.historicalAssignmentUnavailable
:(item.scorerDepartment||d.copy_0fe86822a1),
identityText:item.scorerHistoricalAssignmentUnavailable
?''
:(item.scorerIdentityCategory||item.scorerIdentity||d.copy_ad183b164d),
workGroupText:E[index]||'',
statusClass:H==='completed'
?'status-completed'
:(H==='inactive'?'status-inactive':'status-pending'),
scoreTagClass:H==='completed'
?'score-tag-completed'
:(H==='inactive'?'score-tag-inactive':'score-tag-pending')
};
});

this.setData({
targetRecordLoading:false,
targetRecordCountText:String(_11.length),
targetRecordRows:_11
});
return true;
}catch(error){
if(current())fail(error);
}
},

closeTargetScoreRecords(){
this.targetRecordLoadToken='';
this.setData({
selectedResultTarget:null,
targetRecordLoading:false,
targetRecordError:'',
targetRecordRows:[]
});
returnFromResultDrill(this);
},

async openScoreRecordDetail(e){
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return x('forbidden');
const recordId=String(e.currentTarget.dataset.recordId||'').trim();
if(!recordId|| !this.data.currentActivityId){
return;
}
if(this._revokedScoreIds&&this._revokedScoreIds.has(recordId))return x('changed');

const _h=j.getSnapshot();
const activityId=this.data.currentActivityId;

const X={};
this.recordDetailLoadToken=X;
const current=()=>this._pageVisible!==false&&this.recordDetailLoadToken===X&&this.data.recordDetailPopupVisible
&&j.isCurrent(_h)&&this.data.currentActivityId===activityId;
const showRecordDetailLoadError=error=>{
invalidateChangedOverview(this,error);
this.closeScoreRecordDetail();
appToast.showToast({title:scoreResultNotice(error)||d.copy_0dce54533e,icon:'none'});
};
this.setData({
recordDetailPopupVisible:true,
recordDetail:null
});
try{
const c=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'recordDetail',
recordId
});

if(!current())return;
const n=c&&c.status==='success'&&c.recordDetail;
if(!n||String(n.recordId||'')!==recordId|| !n.scorer|| !n.target
|| !Array.isArray(n.templates)|| !n.templates.length
||n.templates.some(s=> !s|| !Array.isArray(s.questions)|| !s.questions.length)){
return showRecordDetailLoadError(c);
}


const i=this.data.targetRecordRows||[];
const row=i.find(item=>item.recordId===recordId);
const _1x=row&&row.scorerName&&i.some(_12=>
_12.scorerKey!==row.scorerKey&&_12.scorerName===row.scorerName);
const recordDetail={
...n,
scorerRole:_1x?{department:row.departmentText,identity:row.identityText,workGroup:row.workGroupText}:null,
submittedAtText:formatAuditDetailTime(n.submittedAt,n.submittedAtReviewStatus),
templates:n.templates.map((s)=>({
...s,
...scoreRecordSummary(s,_1h,t.unknownRatio.fill.notScored),
questions:s.questions.map((I)=>({
...I,
expandKey:`${s.templateId}_${I.questionIndex}`,
hasScoreLabel:!!I.scoreLabel,
scoreLabelExpanded:false
}))
}))
};

this.setData({
recordDetail,
expandedScoreLabelMap:{}
});
}catch(error){
if(current())showRecordDetailLoadError(error);
}
},

closeScoreRecordDetail(){
this.recordDetailLoadToken='';
this.setData({
recordDetailPopupVisible:false,
recordDetail:null,
expandedScoreLabelMap:{}
});
},

toggleScoreLabel(e){
const n=e.detail||{};
const _7=e.currentTarget&&e.currentTarget.dataset||{};
const _13=Number(n.templateIndex===undefined?_7.templateIndex:n.templateIndex);
const _1y=Number(n.questionIndex===undefined?_7.questionIndex:n.questionIndex);
const recordDetail=this.data.recordDetail;
if(!recordDetail|| !recordDetail.templates|| !recordDetail.templates[_13]){
return;
}

const templates=recordDetail.templates.map((s,_1z)=>{
if(_1z!==_13){
return s;
}
return{
...s,
questions:(s.questions||[]).map((I,_20)=>{
if(_20!==_1y){
return I;
}
return{
...I,
scoreLabelExpanded:!I.scoreLabelExpanded
};
})
};
});

this.setData({
recordDetail:{
...recordDetail,
templates
}
});
},

resetCurrentResultRows(extra={}){
const l=(extra.resultFilters||this.data.resultFilters).viewMode||'overview';
this.setData({
...emptyResultRows(this),...extra,
resultPagination:{
...this.data.resultPagination,
[l]:{page:0,pageSize:0,hasMore:true,total:0}
}
});
},

resultPeopleOptions(c,key){
const g=this.data.resultFilters;
const _f=[g.department,g.identity,g.workGroup].every(isAllValue);

if(c&&(_f|| !this._resultChoices)){
const i=(g.viewMode==='completion'?c.scorerCompletionRows:c.overviewRows)||[];
const options=c.filterOptions||{};
const values=(names,field)=>Array.from(new Set((names||[]).concat(i.map(row=>row[field]))
.filter(J=>typeof J==='string'&& !isAllValue(J))));
this._resultChoices={
key,
departments:values(options.departments,'department'),
identities:values(options.identities,'identity'),
groups:namedGroups(i.filter(row=> !isAllValue(row.department)&& !isAllValue(row.workGroup)))
};
}
const C=this._resultChoices||{};
const names=(_i,_21)=>buildResultFilterOptions(_i&&_i.length?_i.map(item=>item.name):_21);
return{
departments:names(this.data.departmentList,C.departments),
identities:names(this.data.identityList,C.identities),
workGroups:this.buildWorkGroupFilterOptions()
};
},

buildWorkGroupFilterOptions(department=this.data.resultFilters.department){

const Y=this.data.departmentList||[];
const _22=new Map(Y.map(item=>[item.id||item._id,item.name]));
const _23=new Map(Y.map(item=>[item.code,item.name]));
const names=new Set(Y.map(item=>item.name));
const i=[];
if(!Y.length|| !(this.data.workGroupList||[]).length){
for(const group of(this._resultChoices||{}).groups||[]){
if(Y.length&& !names.has(group.departmentName))continue;
if(!isAllValue(department)&&group.departmentName!==department)continue;
i.push({department:group.departmentName,workGroup:group.label});
}
}
for(const item of this.data.workGroupList||[]){
const J=item.departmentId?_22.get(item.departmentId)
:item.departmentCode?_23.get(item.departmentCode):item.departmentName;
if(!names.has(J)||isAllValue(J)||isAllValue(item.name))continue;
if(!isAllValue(department)&&J!==department)continue;
i.push({department:J,workGroup:item.name});
}
return[allWorkGroups(),...namedGroups(i).map(({label,departmentName})=>({label,departmentName,value:label}))];
},

applyScoreResultFilters(extra={},_14){
const g=extra.resultFilters||this.data.resultFilters||emptyResultFilters();
const _15=JSON.stringify([this.data.currentActivityId,g]);
if(this._overviewFilterSignature&&this._overviewFilterSignature!==_15){
this._overviewVisibleCount=50;
}
this._overviewFilterSignature=_15;
if(!Number.isInteger(this._overviewVisibleCount)||this._overviewVisibleCount<50){
this._overviewVisibleCount=50;
}
const matches=(row)=>{
if(this.data.resultTargetKind==='object'&&g.viewMode!=='completion')return(isAllValue(g.groupName)||row.groupName===g.groupName)&&(isAllValue(g.sourceType)||(row.sourceType||'custom')===g.sourceType);
if(!isAllValue(g.department)&&row.department!==g.department){
return false;
}
if(!isAllValue(g.identity)&&row.identity!==g.identity){
return false;
}
if(!isAllValue(g.workGroup)&&(row.workGroup||'')!==g.workGroup){
return false;
}
return true;
};

const sortRows=(i,_16)=>{
const _17=[...i];
const _j=g.sortMode;
_17.sort((a,b)=>{
if(_j==='name_asc'){
return String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
if(_j==='department_asc'){
const _24=String(a.department||'').localeCompare(String(b.department||''),'zh-CN');
return _24||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
if(_j==='workGroup_asc'){
const _25=String(a.workGroup||'').localeCompare(String(b.workGroup||''),'zh-CN');
return _25||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
return Number(b[_16]||0)-Number(a[_16]||0);
});
return _17;
};

const k=g.viewMode==='overview'&&this._overview;
const _18=k?rankOverviewRows(k.raw.filter(matches),g.sortMode,k.complete):[];
const E=this.data.resultTargetKind==='object'?[]:resultGroupLabels(this,
_18.map(row=>({name:row.workGroup,departmentName:row.department})));
const _k=_18.map((row,index)=>{
const Z=Math.max(0,Math.floor(toNumber(row.expectedScorerCount,0)));
const _19=Math.max(0,Math.floor(toNumber(row.submittedScorerCount,0)));
const _1a=Z?Math.min(Z,_19):_19;
const _26=Z?(_1a/Z)*100:100;
const P=clampNumber(_26,0,100);
const{hasFinalScore,displayRank:rank}=row;
let noFinalScoreReason='';
if(!hasFinalScore&&(row.objectiveItems||[]).some(item=>item.score==null)){
noFinalScoreReason=_1g.missingResult;
}else if(!hasFinalScore&&row.finalScoreStatus==='evaluations_incomplete'){
noFinalScoreReason=t.unknownRatio.results.evaluationsIncomplete({
evaluationCount:Math.max(1,Math.floor(Number(row.missingComponentCount)||1))
});
}
return{
...row,
workGroupLabel:E[index]||'',
targetKind:row.targetKind||this.data.resultTargetKind,
sourceTypeLabel:t.sourceTypes[row.sourceType]||t.customObjects,
hasFinalScore,
noFinalScoreReason,
finalScoreDisplay:hasFinalScore
?formatScoreFixed3(row.finalScore)
:t.unknownRatio.results.noFinalScore,
rankDisplay:rank
?(rank===1?_0.rankMedalGold:(rank===2?_0.rankMedalSilver:(rank===3?_0.rankMedalBronze:rank)))
:'—',
rankTone:rank===1?'gold':(rank===2?'silver':(rank===3?'bronze':'normal')),
progressText:`${_1a}/${Z}`,
progressPercentText:`${Math.round(P)}%`,
progressFillStyle:buildProgressFillStyle(P)
};
});
if(k)k.rows=_k;
const raw=this.data.scoreResultsRaw;
const calculationRows=g.viewMode==='calculation'?sortRows((raw.calculationRows||[]).filter(matches),'contributionScore'):[];
const detailRows=g.viewMode==='detail'?sortRows((raw.detailRows||[]).filter(matches),'weightedScore'):[];
const recordRows=g.viewMode==='records'?sortRows((raw.recordRows||[]).filter(matches),'submittedAt'):[];
const _27=g.viewMode==='completion'&&_14&&_14.departments||[];
const _28=_27.map((item)=>{
const P=item.memberCount
?clampNumber((item.completedCount/item.memberCount)*100,0,100)
:100;
return{
...item,
completionRate:Number(P.toFixed(2)),
completionText:`${item.completedCount}/${item.memberCount}`,
progressPercentText:`${Math.round(P)}%`,
progressFillStyle:buildProgressFillStyle(P),
scorerRows:undefined
};
}).sort((a,b)=>{
const _1b=Number(b.completionRate||0)-Number(a.completionRate||0);
if(_1b!==0)return _1b;
return String(a.groupName||'').localeCompare(String(b.groupName||''),'zh-CN');
});
const overviewVisibleRows=_k.slice(0,this._overviewVisibleCount).map(overviewCard);

this.setData({
...extra,
resultOverviewTotal:_k.length,
resultOverviewRenderedCount:overviewVisibleRows.length,
scoreResultsView:{
linkBatch:k&&k.loadToken||0,
overviewVisibleRows,
calculationRows,
detailRows,
recordRows,
scorerCompletionRows:[],
completionBoards:{
departments:_28
}
}
});
},

loadMoreOverviewRows(){
if(!currentOverview(this,this._overview)||this._pendingOverview)return;
const i=this._overview.rows;
const _l=this.data.scoreResultsView.overviewVisibleRows||[];
if(_l.length>=i.length)return;
this._overviewVisibleCount=Math.min(i.length,_l.length+50);
const m={resultOverviewRenderedCount:this._overviewVisibleCount};
for(let index=_l.length;index<this._overviewVisibleCount;index++){
m[`scoreResultsView.overviewVisibleRows[${index}]`]=overviewCard(i[index]);
}
this.setData(m);
},

async toggleDepartmentScorers(e){
const{groupName}=e.currentTarget.dataset;
if(!groupName|| !this.data.currentActivityId)return;

if(this.data.selectedCompletionDepartment===groupName){
this.closeDepartmentScorers();
return;
}

const activityId=this.data.currentActivityId;
const w=j.beginRequest(this,'departmentScorers');
const current=()=>this.data.selectedCompletionDepartment===groupName
&&this.data.currentActivityId===activityId&&j.isRequestCurrent(this,w);

this.setData({
selectedCompletionDepartment:groupName,
departmentScorerLoading:true,
departmentScorerRows:[]
});
const h=revealResultDrill(this);

try{
const c=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'completion',
departmentName:groupName,
filters:{
department:this.data.resultFilters.department,
identity:this.data.resultFilters.identity,
workGroup:this.data.resultFilters.workGroup,
groupName:this.data.resultFilters.groupName||d.copy_31d4595959,sourceType:this.data.resultFilters.sourceType||d.copy_31d4595959
}
});

if(!current())return;

if(c.status!=='success'){
appToast.showToast({title:scoreResultNotice(c)||d.copy_e52119b17e,icon:'none'});
this.setData({departmentScorerLoading:false});
return;
}

const i=departmentScorerRows(this,c.scorerCompletionRows||[],groupName);

this.setData({
departmentScorerRows:i,
departmentScorerLoading:false
});
if(i.length)positionResultDrill(this,h,true);
}catch(error){
if(!current())return;
appToast.showToast({title:scoreResultNotice(error)||d.copy_5b26233f5a,icon:'none'});
this.setData({departmentScorerLoading:false});
}
},

closeDepartmentScorers(){
j.beginRequest(this,'departmentScorers');
if(this.data.scorerTargetPopupVisible)this.closeScorerTargetPopup();
this.setData({
selectedCompletionDepartment:'',
departmentScorerLoading:false,
departmentScorerRows:[]
});
returnFromResultDrill(this);
},

openScorerTargetPopup(e){
return this.loadScorerTargets(e.currentTarget.dataset.scorerKey);
},

async loadScorerTargets(scorerKey,afterRevoke=false){
if(!scorerKey|| !this.data.currentActivityId)return;

const activityId=this.data.currentActivityId;
this._currentScorerKey=scorerKey;
const w=j.beginRequest(this,'scorerTargetPopup');
const current=()=>this.data.scorerTargetPopupVisible
&&this.data.currentActivityId===activityId&&j.isRequestCurrent(this,w);

const _1c=(this.data.departmentScorerRows||[]).find((item)=>item.scorerKey===scorerKey);
const _29=_1c?_1c.scorerName:scorerKey;
const fail=(error,_9)=>{
if(!current())return;
this.closeScorerTargetPopup();
if(afterRevoke)showRevokeRefreshError(error,d.copy_e52119b17e);
else appToast.showToast({title:scoreResultNotice(error)||_9,icon:'none'});
};

this.setData({
scorerTargetPopupVisible:true,
scorerTargetPopupTitle:localeFormat(d.copy_abb0a3f46c,[_29]),
scorerTargetPopupLoading:true,
scorerTargetPopupRows:[]
});

try{
const c=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'scorerTargets',
scorerKey
});

if(!current())return;

if(!c||c.status!=='success'|| !Array.isArray(c.scorerTargetRows)
||containsRevokedRecord(this,c.scorerTargetRows)){
return fail(c,d.copy_e52119b17e);
}

const _1d=c.scorerTargetRows||[];
const E=this.data.resultTargetKind==='object'?[]:resultGroupLabels(this,
_1d.map(item=>item.targetHistoricalAssignmentUnavailable
?{}:{name:item.targetWorkGroup,departmentName:item.targetDepartment}));
const i=_1d.map((item,index)=>({
...item,
resultTags:this.data.resultTargetKind==='object'||item.targetHistoricalAssignmentUnavailable?[]:roleTags({
departmentName:item.targetDepartment,identityCategoryName:item.targetIdentityCategory||item.targetIdentity,
workGroupName:item.targetWorkGroup
}).map(tag=>tag.kind==='workGroup'?{...tag,text:E[index]}:tag),
detailText:this.data.resultTargetKind==='object'?[item.targetGroupName||item.groupName,t.sourceTypes[item.targetSourceType||item.sourceType]||t.customObjects].filter(Boolean).join(' / '):item.targetHistoricalAssignmentUnavailable
?d.historicalAssignmentUnavailable
:d.copy_2b4df49497
}));

this.setData({
scorerTargetPopupRows:i,
scorerTargetPopupLoading:false
});
return true;
}catch(error){
fail(error,d.copy_f6a9d3621a);
}
},

closeScorerTargetPopup(){
j.beginRequest(this,'scorerTargetPopup');
this._currentScorerKey='';
this.setData({
scorerTargetPopupVisible:false,
scorerTargetPopupTitle:'',
scorerTargetPopupLoading:false,
scorerTargetPopupRows:[]
});
},

openScorerTargetRecordDetail(e){
const recordId=String(e.currentTarget.dataset.recordId||'').trim();
if(!recordId|| !this.data.scorerTargetPopupVisible||this.data.scorerTargetPopupLoading
|| !this.data.scorerTargetPopupRows.some(row=>row.recordId===recordId))return;
return this.openScoreRecordDetail(e);
},

onResultFilterChange(e){
if(this._pageVisible===false||(this.data.activeTab&&this.data.activeTab!=='results'))return;
const{field}=e.currentTarget.dataset;
const{value}=e.detail;
const _2a={
groupName:this.data.resultObjectGroupOptions,sourceType:this.data.resultObjectSourceOptions,
department:this.data.resultFilterOptions.departments,
identity:this.data.resultFilterOptions.identities,
workGroup:this.data.resultFilterOptions.workGroups,
viewMode:(this.data.resultViewOptions||[]).map((item)=>item.label),
sortMode:(this.data.resultSortOptions||[]).map((item)=>item.label)
};
const _2b=_2a[field]||[];
const Q=_2b[Number(value)]||d.copy_31d4595959;

const m={};
let R=Q;
if(field==='workGroup'){
const department=e.currentTarget.dataset.department;
if(department!==undefined&&department!==this.data.resultFilters.department)return;
const current=this.buildWorkGroupFilterOptions()[Number(value)];
if(!current||current.label!==Q.label||current.departmentName!==Q.departmentName){
return x('changed');
}
R=Q.label;
}
if(field==='viewMode'){
R=(this.data.resultViewOptions[Number(value)]||{}).value||'overview';
m.resultViewLabel=(this.data.resultViewOptions[Number(value)]||{}).label||d.copy_a6f7e5f124;
}
if(field==='sortMode'){
if(this.data.resultFilters.viewMode==='completion')return;
R=(this.data.resultSortOptions[Number(value)]||{}).value||'score_desc';
m.resultSortLabel=(this.data.resultSortOptions[Number(value)]||{}).label||d.copy_60c630a885;
}

const r={
...this.data.resultFilters,
[field]:R
};

if(field==='viewMode'&&this.data.resultTargetKind==='object'){

if(R==='completion'){
r.groupName=r.sourceType=d.copy_31d4595959;
}else{
r.department=r.identity=r.workGroup=d.copy_31d4595959;
}
}
if(field==='department'&&R!==this.data.resultFilters.department){
r.workGroup=d.copy_31d4595959;
}
if(field==='workGroup'&&Q.departmentName){
r.department=Q.departmentName;
}

const _2c=r.viewMode==='overview'
&&Object.keys(r).some(key=>r[key]!==this.data.resultFilters[key]);
m.resultFilters=r;
if(_2c)m.resultOverviewScrollTop=this.data.resultOverviewScrollTop?0:0.1;
if(field==='sortMode'&&r.viewMode==='overview'){

const O=this._pendingOverview;
if(currentOverview(this,O)&&O.current()){
O.sortChanged=true;
m['loadingMap.results']=true;
this.setData({...clearResultDrill(this),...m});
return;
}

const k=this._overview;
const age=k&&Date.now()-k.startedAt;
if(!O&&currentOverview(this,k)&&k.complete&&age>=0&&age<_1k
&&this._scoreResultsLoadedKey===k.key&&this._scoreResultsLoadedAt>=k.startedAt){
this.applyScoreResultFilters({...clearResultDrill(this),...m});
return;
}
}
m['resultFilterOptions.workGroups']=this.buildWorkGroupFilterOptions(r.department);
if(field==='viewMode')this._resultDashboardKey='';
this.resetCurrentResultRows(m);
this.loadScoreResults({append:false});
},

exportScoreResultsUnified(e){
const K=e.currentTarget.dataset.report;
if(!this.data.currentActivityId){
appToast.showToast({title:d.copy_4e36c10a9e,icon:'none'});
return;
}

const w=j.beginRequest(this,'scoreResultsExportChoice');
const activityId=this.data.currentActivityId;
appToast.showActionSheet({
itemList:[d.copy_7ffcbc33aa,d.copy_5503123f4c],
success:res=>{
if(!j.isRequestCurrent(this,w)||this.data.currentActivityId!==activityId)return;
const format=res.tapIndex===0?'csv':'excel';
this._doExportScoreResults(K,format);
}
});
},

async _doExportScoreResults(K,format){
if(this.data.authorizationEnforced&& !(K==='completion'?this.data.canExportScoreTasks:this.data.canExportScoreResults))return x('forbidden');
const w=j.beginRequest(this,'scoreResultsExport:'+K);
const activityId=this.data.currentActivityId;
const current=()=>j.isRequestCurrent(this,w)&&this.data.currentActivityId===activityId;
this.setLoading('export_'+K,true);
try{
const c=await this.callCloud('exportScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
reportType:K,
format,
exportEncoding:format==='csv'?'csv-utf8-bom':'xlsx-numeric',
filters:{
department:this.data.resultFilters.department,
identity:this.data.resultFilters.identity,
workGroup:this.data.resultFilters.workGroup,
groupName:this.data.resultFilters.groupName||d.copy_31d4595959,sourceType:this.data.resultFilters.sourceType||d.copy_31d4595959
}
});

if(!current())return;
if(c.status==='too_large'){
appToast.showModal({
content:t.exportTooLarge({
rowCount:Math.max(0,Math.floor(Number(c.rowCount)||0)),
maxAllowed:Math.max(0,Math.floor(Number(c.maxAllowed)||0))
}),
showCancel:false
});
return;
}
if(c.status!=='success'|| !c.fileContent|| !c.fileName){
invalidateChangedOverview(this,c);
appToast.showToast({title:scoreResultNotice(c,true)||d.copy_2b61466286,icon:'none'});
return;
}

saveAndShareFile(c.fileContent,c.fileName,c.extension||'csv');
}catch(error){
if(!current()||(error&&error.silent))return;
invalidateChangedOverview(this,error);
appToast.showToast({title:scoreResultNotice(error,true)||d.copy_2b61466286,icon:'none'});
}finally{
if(j.isRequestCurrent(this,w))this.setLoading('export_'+K,false);
}
},

async refreshRevokedScore(id){
const y=this.data.selectedResultTarget;
const targetId=y&&String(y.targetId||y.id);
const department=this.data.selectedCompletionDepartment;
const scorerKey=this.data.scorerTargetPopupVisible&&this._currentScorerKey;
if(!this._revokedScoreIds)this._revokedScoreIds=new Set();
this._revokedScoreIds.add(id);
invalidateResultDrill(this);
this._scoreResultsLoadedKey='';
this._scoreResultsLoadedAt=0;
this.setData({
recordDetailPopupVisible:false,recordDetail:null,expandedScoreLabelMap:{},
resultDashboard:null,'scoreResultsRaw.stats':{},
targetRecordRows:[],targetRecordCountText:'',targetRecordLoading:!!targetId,
departmentScorerRows:[],departmentScorerLoading:!!department,
scorerTargetPopupRows:[],scorerTargetPopupLoading:!!scorerKey
});
const c=await this.loadScoreResults({nocache:true,afterRevoke:true});
if(!c)return;
const _m=this.data.selectedResultTarget;
if(targetId&&_m&&String(_m.targetId||_m.id)===targetId){
const q=this._overview&&this._overview.rows.find(row=>String(row.targetId||row.id)===targetId);
if(!q)this.closeTargetScoreRecords();
else return this.loadTargetScoreRecords(targetId,q,{afterRevoke:true});
}
if(department&&this.data.selectedCompletionDepartment===department){

const _n=this.data.scoreResultsView.completionBoards.departments.find(row=>row.groupName===department);
const S=(c.scorerCompletionRows||[]).filter(row=>String(row.department||'').trim()===department);
if(!_n||S.length<_n.memberCount){
this.closeDepartmentScorers();
if(_n){
showRevokeRefreshError(null,d.copy_5b26233f5a);
return;
}
return true;
}
const i=departmentScorerRows(this,S,department).sort((a,b)=>
b.pendingCount-a.pendingCount||String(a.scorerName).localeCompare(String(b.scorerName),'zh-CN'));
this.setData({departmentScorerRows:i,departmentScorerLoading:false});
if(scorerKey&&this.data.scorerTargetPopupVisible&&this._currentScorerKey===scorerKey){
if(i.some(row=>row.scorerKey===scorerKey))return this.loadScorerTargets(scorerKey,true);
this.closeScorerTargetPopup();
}
}
return true;
},

async revokeScoreRecord(e){
const n=e.detail||{};
const _7=e.currentTarget&&e.currentTarget.dataset||{};
const id=String(n.id||_7.id||'').trim();
const key='revoke_'+id;
if(!id||(this.data.loadingMap||{})[key])return;
if(!this.data.canRevokeScoreRecords)return x('forbidden');
const activityId=this.data.currentActivityId;
const w=j.beginRequest(this,'scoreRecordRevoke');
const current=()=>this._pageVisible!==false&&this.data.activeTab==='results'
&&this.data.currentActivityId===activityId&&j.isRequestCurrent(this,w);
const viewing=()=>this.data.recordDetailPopupVisible&&this.data.recordDetail
&&this.data.recordDetail.recordId===id;
if(!current()|| !viewing())return;
this.setLoading(key,true);
let _1e=false;
try{
const _2d=await new Promise((_1f)=>{
appToast.showModal({
title:d.copy_a000713b84,
content:d.copy_7647264e2a,
confirmText:d.copy_d6c748ac95,
cancelText:d.copy_4b213fd88a,
success:(res)=>_1f(!!res.confirm),
fail:()=>_1f(false)
});
});
if(!_2d|| !current()|| !viewing())return;
if(!this.data.canRevokeScoreRecords)return x('forbidden');
this._scoreResultsLoadedKey='';
this._scoreResultsLoadedAt=0;
const c=await this.callCloud('revokeScoreRecord',{recordId:id});
if(!current())return;
if(c.status!=='success'){
appToast.showToast({title:c.message||d.copy_8351ecc192,icon:'none'});
return;
}
_1e=true;
const _2e=await this.refreshRevokedScore(id);
if(current()&&_2e)appToast.showToast({title:d.copy_d08849e510,icon:'success'});
}catch(error){
if(!current()||error.silent)return;
if(_1e){
this.clearScoreResultsState(null,{keepFilters:true});
showRevokeRefreshError(error,d.copy_c59ab1ce4a);
}else appToast.showToast({title:d.copy_8351ecc192,icon:'none'});
}finally{
this.setLoading(key,false);
}
}
}
});
