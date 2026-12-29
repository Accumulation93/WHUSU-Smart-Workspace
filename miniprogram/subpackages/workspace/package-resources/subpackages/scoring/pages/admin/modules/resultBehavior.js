const _0=require('../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../locales/zh-CN/scoringExtension');
const _2=require('../../../../../locales/zh-CN/objectiveScoring');
const _3=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');
const _4=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _5=require('./adminUtils');
const{emptyResultFilters,toNumber,clampNumber,formatScoreFixed3,buildProgressFillStyle,buildResultFilterOptions,getErrorText}=_5;
const{saveAndShareFile}=require('../../../../../utils/tableFile');
const _6=require('../../../../../../../../utils/orgSession');
const{namedGroups}=require('../../../../../utils/workGroupScope');
const{groupLabels}=require('../../../../../utils/workGroupLabels');
const _7=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');
const{formatAuditTime,formatAuditDetailTime}=require('../../../../../../../../utils/api');
const _8=require('../../../../../locales/zh-CN/scoreDashboard');
const{buildScoreDashboard,buildScoreComparisons,dashboardGradient,overviewRowsComplete,rankOverviewRows}=require('../../../../../utils/scoreDashboard');
const _9=require('../../../../../../../../locales/zh-CN/requestFeedback');


function scoreResultNotice(error,exporting=false){
if(!error)return'';
if(error.statusCode===403||error.status==='forbidden')return _9.forbidden;
if(error.statusCode===409&&error.status==='results_changed')return _8.resultChanged(exporting);
return'';
}

function invalidateResultDrill(_a){
_a.targetRecordLoadToken='';
_a.recordDetailLoadToken='';
_6.beginRequest(_a,'departmentScorers');
_6.beginRequest(_a,'scorerTargetPopup');
}

function showRevokeRefreshError(error,_b){
appToast.showModal({
title:_3.copy_d08849e510,
content:scoreResultNotice(error)||_b,
showCancel:false
});
}

function containsRevokedRecord(_a,_c){
return _a._revokedScoreIds&&_c.some(row=>_a._revokedScoreIds.has(row.recordId));
}

const isAllValue=(value)=> !value
||value===_3.copy_31d4595959
||value===_3.copy_68f7277730
||value===_3.copy_55780718f9
||value===_3.copy_f54076411e
||value===_3.copy_40fc2b38e6
||value===_3.copy_03a3d115c7;

function allWorkGroups(){
return{label:_3.copy_31d4595959,value:_3.copy_31d4595959,departmentName:''};
}


function resultGroupLabels(_a,_d){
if(!_d.some(row=>row.departmentName&&String(row.name||'').includes('·'))){
return _d.map(row=>row.name||'');
}
const _e=_a.buildWorkGroupFilterOptions(_3.copy_31d4595959).slice(1)
.map(row=>({name:row.label,departmentName:row.departmentName}));
return groupLabels(_d.concat(_e),_7.groupWithDepartment).slice(0,_d.length);
}

function departmentScorerRows(_a,_f,groupName){
const _g=resultGroupLabels(_a,_f.map(item=>item.scorerHistoricalAssignmentUnavailable
?{}:{name:item.workGroup,departmentName:item.department||groupName}));
return _f.map((item,index)=>{
const expectedCount=Math.max(0,Math.floor(toNumber(item.expectedCount,0)));
const submittedCount=Math.max(0,Math.floor(toNumber(item.submittedCount,0)));
const pendingCount=Math.max(expectedCount-submittedCount,0);
return{
...item,
expectedCount,
submittedCount,
pendingCount,
resultTags:item.scorerHistoricalAssignmentUnavailable?[]:roleTags({
identityCategoryName:item.identity,workGroupName:_g[index]
}),
detailText:item.scorerHistoricalAssignmentUnavailable?_3.historicalAssignmentUnavailable:_3.copy_2b4df49497,
completionText:`${submittedCount}/${expectedCount}`,
progressPercentText:`${expectedCount?Math.round((submittedCount/expectedCount)*100):100}%`,
progressFillStyle:buildProgressFillStyle(expectedCount?(submittedCount/expectedCount)*100:100),
statusText:pendingCount>0?_3.copy_8d112a0e5f:_3.copy_2220286f1c,
statusClass:pendingCount>0?'status-pending':'status-completed'
};
});
}


function resultDrillCurrent(_a,_h){
return _a._resultDrillVisit===_h&&_a._pageVisible!==false
&&_a.data.activeTab==='results'&&_a.data.currentActivityId===_h.activityId
&&_a._pageVisibilityGeneration===_h.generation&&_a._tabRun===_h.tabRun;
}

function revealResultDrill(_a){
if(typeof wx==='undefined'|| !wx.pageScrollTo|| !wx.nextTick|| !_a.createSelectorQuery)return;
const _h={activityId:_a.data.currentActivityId,generation:_a._pageVisibilityGeneration,tabRun:_a._tabRun};
_a._resultDrillVisit=_h;
positionResultDrill(_a,_h);
return _h;
}


function positionResultDrill(_a,_h,loaded=false){
if(!_h||(loaded&& !_h.needsRoom))return;
wx.nextTick(()=>{
if(!resultDrillCurrent(_a,_h)||_h.closing)return;
const _i=_a.createSelectorQuery();
_i.select('.result-drill-header').boundingClientRect();
_i.selectViewport().scrollOffset();
_i.exec(_j=>{
if(!resultDrillCurrent(_a,_h)||_h.closing|| !_j|| !_j[0]|| !_j[1])return;
const _k=_j[0],_l=Number(_j[1].scrollTop);
if(!Number.isFinite(_k.top)|| !Number.isFinite(_l))return;
const _m=Number(_a.data.navTopPx)||0;
const _n=wx.getWindowInfo&&wx.getWindowInfo()||{};
const _o=Math.min(_n.windowHeight,_n.safeArea&&_n.safeArea.bottom||_n.windowHeight);

const _p=Math.min(_n.windowHeight*0.44,_o-_m-(_k.bottom-_k.top));
if(loaded){
if(_l<_h.scrollTop-1||_l>=_h.destination-1)return;
_h.needsRoom=false;
}else{
_h.scrollTop=_l;
}
if(_k.top>=_m&&_k.bottom+_p<=_o)return;
_h.destination=Math.max(0,_k.top+_l-_m);
_h.needsRoom= !loaded&&_h.destination>_l&&
(_a.data.targetRecordLoading||_a.data.departmentScorerLoading);
wx.pageScrollTo({scrollTop:_h.destination,duration:0});
});
});
}

function returnFromResultDrill(_a){
const _h=_a._resultDrillVisit;
if(!_h)return;
_h.closing=true;
if(!resultDrillCurrent(_a,_h)|| !Number.isFinite(_h.scrollTop)){
_a._resultDrillVisit=null;
return;
}
wx.nextTick(()=>{
if(!resultDrillCurrent(_a,_h))return;
_a._resultDrillVisit=null;
wx.pageScrollTo({scrollTop:_h.scrollTop,duration:0});
});
}

function colorBar(bar){
const _q=bar.offset==null?bar.percent:bar.offset+(Number(bar.value)<0?0:bar.percent);
const _r=dashboardGradient(_q);
return{...bar,fill:'linear-gradient(90deg, '+_r.start+', '+_r.end+')'};
}

function multipleRoles(_c){
if(!Array.isArray(_c))return false;
const _s=new Map();
return _c.some(row=>{
if(!row|| !row.personId|| !row.assignmentId)return false;
if(_s.has(row.personId))return _s.get(row.personId)!==row.assignmentId;
_s.set(row.personId,row.assignmentId);
return false;
});
}

module.exports=Behavior({
data:{
resultDashboard:null,
dashboardLabels:{
scorerTotal:_8.scorerTotal,scorerDone:_8.scorerDone,
targetTotal:_8.targetTotal,targetScored:_8.targetScored,
scoringCompleted:_8.scoringCompleted,multipleRoles:_8.multipleRoles,
dimension:_8.comparison.dimensionLabel,metric:_8.comparison.metricLabel
}
},
methods:{
prepareResultDashboard(_t,mode){
const _u={
mode,objectMode:this.data.resultTargetKind==='object',stats:_t.stats,
rows:_t.overviewRows,departments:_t.completionBoards&&_t.completionBoards.departments,
scorerRows:_t.scorerCompletionRows
};
const _v=buildScoreDashboard(_u,_8);
for(const panel of _v){
if(panel.percent!=null)panel.colors=dashboardGradient(panel.percent);
panel.bars=panel.bars.map(colorBar);
panel.bins=panel.bins.map(colorBar);
}
this._scoreComparisons=buildScoreComparisons(_u,_8);
if(this._scoreComparisons.length)_v.push(this.comparisonPanel());
this._resultDashboardPanels=_v;
if(!_v.length)return null;
const index=_v.findIndex(panel=>panel.key===this._resultDashboardKey)+1;
this._resultDashboardKey=index?_v[index-1].key:'';
const _w=['department','identity','workGroup','groupName','sourceType']
.some(field=> !isAllValue(this.data.resultFilters[field]));
return{
label:_8.label,index,panel:_v[index-1]||null,
scope:_w?_8.scope:'',
multiple:multipleRoles(mode==='completion'?_u.scorerRows:_u.rows),
options:[_8.tabs.summary,..._v.map(panel=>panel.label)]
};
},

comparisonPanel(){
const _d=this._scoreComparisons;
const dimension=Math.max(0,_d.findIndex(group=>group.key===this._comparisonDimension));
const group=_d[dimension];
const metric=Math.max(0,group.metrics.findIndex(chart=>chart.key===this._comparisonMetric));
const _x=group.metrics[metric];
const chart={..._x,rows:_x.rows.map(colorBar)};
this._comparisonDimension=group.key;
this._comparisonMetric=chart.key;
return{
key:'comparison',label:_8.tabs.comparison,dimension,metric,chart,
dimensions:_d.map(item=>item.label),metrics:group.metrics.map(item=>item.label)
};
},

onComparisonChange(_y){
const _z=this.data.resultDashboard;
if(!_z|| !_z.panel||_z.panel.key!=='comparison'||this.data.loadingMap.results)return;
const index=Number(_y.detail.value);
const field=_y.currentTarget.dataset.field;
if(!Number.isInteger(index)||index<0||index===_z.panel[field])return;
const _d=this._scoreComparisons;
if(field==='dimension'&&_d[index])this._comparisonDimension=_d[index].key;
else if(field==='metric'&&_d[_z.panel.dimension].metrics[index]){
this._comparisonMetric=_d[_z.panel.dimension].metrics[index].key;
}else return;
const _10=this.comparisonPanel();
this._resultDashboardPanels[_z.index-1]=_10;
this.setData({'resultDashboard.panel':_10});
},

onResultDashboardChange(_y){
const _z=this.data.resultDashboard;
const index=Number(_y.detail.value);
if(!_z|| !Number.isInteger(index)||index<0||index>=_z.options.length
||index===_z.index||this.data.loadingMap.results)return;
this._resultDashboardKey=index?this._resultDashboardPanels[index-1].key:'';
this.setData({
'resultDashboard.index':index,
'resultDashboard.panel':this._resultDashboardPanels[index-1]||null
});
},

updateObjectResultOptions(_t){
const _c=_t.overviewRows||[];
const options=_t.filterOptions||{};
const _11=this.data.resultFilters;
const _12=_t.activity&&_t.activity.targetKind||this.data.currentActivityTargetKind||'person';
const _13=_12==='object'&&_11.viewMode!=='completion';
this._personResultSortOptions=this._personResultSortOptions||this.data.resultSortOptions||[];
const _14=_13?this._personResultSortOptions.slice(0,2):this._personResultSortOptions;
const _d=buildResultFilterOptions(options.objectGroups||Array.from(new Set(_c.map(row=>row.groupName))));
const _15=(options.sourceTypes||Array.from(new Set(_c.map(row=>row.sourceType||'custom')))).filter(Boolean);
const _16={
resultSortOptions:_14,resultTargetKind:_12,
resultObjectGroupOptions:_d,
resultObjectSourceOptions:buildResultFilterOptions(_15),
resultObjectSourceLabels:buildResultFilterOptions(_15.map(_17=>_1.sourceTypes[_17]||_1.customObjects))
};
if(!_14.some(item=>item.value===_11.sortMode)){
_16['resultFilters.sortMode']='score_desc';
_16.resultSortLabel=_3.copy_60c630a885;
}

const _18=_13&&Array.isArray(options.objectGroups)&& !isAllValue(_11.groupName)&& !_d.includes(_11.groupName);
const _19=_13&&Array.isArray(options.sourceTypes)&& !isAllValue(_11.sourceType)&& !_15.includes(_11.sourceType);
if(_18)_16['resultFilters.groupName']=_3.copy_31d4595959;
if(_19)_16['resultFilters.sourceType']=_3.copy_31d4595959;
this.setData(_16);
return _18||_19;
},
invalidateScoreResultsCache(){
this._resultChoices=null;
this._scoreResultsLoadedKey='';
this._scoreResultsLoadedAt=0;
},

clearScoreResultsState(_1a,options={}){
this._resultDashboardKey='';
this._comparisonDimension=this._comparisonMetric='';
this._scoreComparisons=null;
this._resultDashboardPanels=null;
this._resultDrillVisit=null;
this._resultLoadSeq=Number(this._resultLoadSeq||0)+1;
this.resultLoadToken=this._resultLoadSeq;
this._scoreResultsLoadedKey='';
this._scoreResultsLoadedAt=0;
this._overviewVisibleCount=50;
this._overviewFilterSignature='';
if(!options.keepChoices)this._resultChoices=null;
if(this._pageVisible===false|| !options.keepFilters)this._revokedScoreIds=null;
this._currentScorerKey='';
invalidateResultDrill(this);
this.setData({
...(this.data.loadingMap?{'loadingMap.results':false}:{loadingMap:{results:false}}),
resultDashboard:null,
resultTargetKind:this.data.currentActivityTargetKind||'person',
...(options.keepChoices?{}:{
resultObjectGroupOptions:[_3.copy_31d4595959],
resultObjectSourceOptions:[_3.copy_31d4595959],
resultObjectSourceLabels:[_3.copy_31d4595959],
resultFilterOptions:{departments:[_3.copy_31d4595959],identities:[_3.copy_31d4595959],workGroups:[allWorkGroups()]}
}),
...(options.keepFilters?{}:{
'resultFilters.department':_3.copy_31d4595959,
'resultFilters.identity':_3.copy_31d4595959,
'resultFilters.workGroup':_3.copy_31d4595959,
'resultFilters.groupName':_3.copy_31d4595959,'resultFilters.sourceType':_3.copy_31d4595959
}),
scoreResultsRaw:{
overviewRows:[],calculationRows:[],detailRows:[],recordRows:[],scorerCompletionRows:[],
completionBoards:{departments:[],identities:[],workGroups:[]},
stats:{}
},
scoreResultsView:{
overviewRows:[],overviewVisibleRows:[],calculationRows:[],detailRows:[],recordRows:[],scorerCompletionRows:[],
completionBoards:{departments:[],identities:[],workGroups:[]}
},
resultPagination:{
overview:{page:0,pageSize:0,hasMore:true,total:0},
calculation:{page:0,pageSize:0,hasMore:true,total:0},
detail:{page:0,pageSize:0,hasMore:true,total:0},
completion:{page:0,pageSize:0,hasMore:true,total:0},
records:{page:0,pageSize:0,hasMore:true,total:0}
},
selectedResultTarget:null,
targetRecordRows:[],
targetRecordLoading:false,
targetRecordError:'',
targetRecordCountText:'',
recordDetailPopupVisible:false,
recordDetail:null,
expandedScoreLabelMap:{},
selectedCompletionDepartment:'',
departmentScorerRows:[],
departmentScorerLoading:false,
scorerTargetPopupVisible:false,
scorerTargetPopupTitle:'',
scorerTargetPopupLoading:false,
scorerTargetPopupRows:[],
...(_1a||{})
});
},

reloadScoreResults(){
this.resetCurrentResultRows();
this.loadScoreResults({nocache:true});
},

async loadScoreResults(options){
options=options||{};
const _1b=this.data.resultFilters.viewMode||'overview';
if(this.data.authorizationEnforced&& !(_1b==='completion'?this.data.canReadScoreTasks:this.data.canReadScoreResults))return;
const _1c=(this._resultLoadSeq||0)+1;
this._resultLoadSeq=_1c;
this.resultLoadToken=_1c;
const activityId=this.data.currentActivityId;
const _1d=_6.getSnapshot();
const _1e=this._pageVisibilityGeneration;
const _1f=JSON.stringify([_1d.orgId,_1d.contextId,activityId,_1b,_1e]);
if(this._resultChoices&&this._resultChoices.key!==_1f)this._resultChoices=null;
let _1g=false;
const _1h=this._tabRun;
const requestIsCurrent=()=>this.resultLoadToken===_1c
&&this._pageVisible!==false&&this._tabRun===_1h
&&this._pageVisibilityGeneration===_1e
&&this.data.currentActivityId===activityId
&&_6.isCurrent(_1d);
const reportFailure=error=>{
const _1i=scoreResultNotice(error);
if(options.afterRevoke){
const keepChoices=_1i!==_9.forbidden;
this.clearScoreResultsState(null,{keepFilters:keepChoices,keepChoices});
if(!error|| !error.silent)showRevokeRefreshError(error,_3.copy_c59ab1ce4a);
return;
}
if(!_1g||_1i)this.clearScoreResultsState();
if(error&&(error.silent||error.status==='activity_not_found'))return;
if(_1i|| !_1g){
appToast.showToast({title:_1i||getErrorText(error,_3.copy_c59ab1ce4a),icon:'none'});
}
};

if(!activityId){
this.clearScoreResultsState();
this.setLoading('results',false);
return;
}
const readRows=_11=>this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:_1b,
nocache:options.nocache===true,
filters:{
department:_11.department,identity:_11.identity,workGroup:_11.workGroup,
groupName:_11.groupName||_3.copy_31d4595959,sourceType:_11.sourceType||_3.copy_31d4595959
}
},{timeout:30000});

try{
let _1j;
const _11=this.data.resultFilters;

if(![_11.department,_11.identity,_11.workGroup].every(isAllValue)){

if(!this._resultChoices&&(
(!isAllValue(_11.department)&& !(this.data.departmentList||[]).length)
||(!isAllValue(_11.identity)&& !(this.data.identityList||[]).length)
||(!isAllValue(_11.workGroup)&& !(this.data.workGroupList||[]).length)
)){
this.setLoading('results',true);
_1j=await readRows(emptyResultFilters());
if(!requestIsCurrent())return;
if(!_1j||_1j.status!=='success')return reportFailure(_1j);
}
const _1k=this.resultPeopleOptions(_1j,_1f);
const _1l={};
if(!isAllValue(_11.department)&& !_1k.departments.includes(_11.department))_1l.department=_3.copy_31d4595959;
if(!isAllValue(_11.identity)&& !_1k.identities.includes(_11.identity))_1l.identity=_3.copy_31d4595959;
if(!isAllValue(_11.workGroup)&&(_1l.department||isAllValue(_11.department)
|| !_1k.workGroups.some(item=>item.departmentName===_11.department&&item.label===_11.workGroup))){
_1l.workGroup=_3.copy_31d4595959;
}
if(_1j||Object.keys(_1l).length){
if(_1l.department)_1k.workGroups=this.buildWorkGroupFilterOptions(_1l.department);
this.setData({resultFilters:{..._11,..._1l},resultFilterOptions:_1k});
}
}
const _1m=JSON.stringify([
_1e,
_1d.orgId||'',
_1d.contextId||'',
activityId||'',
_1b,
this.data.resultFilters.department||'',
this.data.resultFilters.identity||'',
this.data.resultFilters.workGroup||'',this.data.resultFilters.groupName||'',this.data.resultFilters.sourceType||''
]);
const _1n=this._scoreResultsLoadedKey===_1m;
const _1o=_1n
&&Date.now()-Number(this._scoreResultsLoadedAt||0)<60000;
if(options.reuseExisting===true&&_1o){
this.setData({resultFilterOptions:this.resultPeopleOptions()});
return;
}
_1g=options.reuseExisting===true&&_1n;
this.setLoading('results',!_1g);

if(_1b==='overview'||_1b==='completion'){
const _w=this.data.resultFilters;
const _1p=[_w.department,_w.identity,_w.workGroup,_w.groupName,_w.sourceType].every(isAllValue);
const _t=_1j&&_1p?_1j:await readRows(_w);
if(!requestIsCurrent())return;
if(!_t||_t.status!=='success')return reportFailure(_t);

if(this.updateObjectResultOptions(_t)){

return this.loadScoreResults({nocache:true,afterRevoke:options.afterRevoke});
}
this.setData({
'scoreResultsRaw.stats':_t.stats||{},
resultDashboard:this.prepareResultDashboard(_t,_1b),
...(_1b==='overview'?{
'scoreResultsRaw.overviewRows':_t.overviewRows||[],
'scoreResultsRaw.overviewComplete':overviewRowsComplete(_t)
}:{
'scoreResultsRaw.completionBoards':_t.completionBoards||{departments:[]},
'scoreResultsRaw.scorerCompletionRows':[]
}),
resultFilterOptions:this.resultPeopleOptions(_t,_1f)
});
this.applyScoreResultFilters();
this._scoreResultsLoadedKey=_1m;
this._scoreResultsLoadedAt=Date.now();
return _t;
}

const _1q={
overviewRows:[],
calculationRows:[],
detailRows:[],
recordRows:[],
scorerCompletionRows:[]
};

let offset=0;
let _1r=true;
let _1s=null;
let _1t=0;
const _1u=100;
while(_1r&&_1t<_1u){
const _t=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:_1b,
offset,
filters:{
department:this.data.resultFilters.department,
identity:this.data.resultFilters.identity,
workGroup:this.data.resultFilters.workGroup,
groupName:this.data.resultFilters.groupName||_3.copy_31d4595959,sourceType:this.data.resultFilters.sourceType||_3.copy_31d4595959
}
},{timeout:30000});

if(!requestIsCurrent()){
return;
}

if(_t.status!=='success')return reportFailure(_t);


if(this.updateObjectResultOptions(_t)){
this.resetCurrentResultRows();
return this.loadScoreResults({nocache:true});
}
_1s=_t;

const _1v={
overview:_t.overviewRows||[],
calculation:_t.calculationRows||[],
detail:_t.detailRows||[],
records:_t.recordRows||[],
completion:_t.scorerCompletionRows||[]
};

const _1w=_1v[_1b]||[];

if(_1b==='overview'){
_1q.overviewRows.push(..._1w);
}else if(_1b==='calculation'){
_1q.calculationRows.push(..._1w);
}else if(_1b==='detail'){
_1q.detailRows.push(..._1w);
}else if(_1b==='records'){
_1q.recordRows.push(..._1w);
}else if(_1b==='completion'){
_1q.scorerCompletionRows.push(..._1w);
}

const _1x={
'scoreResultsRaw.stats':_t.stats||{},
resultFilterOptions:this.resultPeopleOptions(_t,_1f)
};

if(_1b==='overview'){
_1x['scoreResultsRaw.overviewRows']=_1q.overviewRows;
}

if(_1b==='calculation'){
_1x['scoreResultsRaw.calculationRows']=_1q.calculationRows;
}

if(_1b==='detail'){
_1x['scoreResultsRaw.detailRows']=_1q.detailRows;
}

if(_1b==='records'){
_1x['scoreResultsRaw.recordRows']=_1q.recordRows;
}

if(_1b==='completion'){
_1x['scoreResultsRaw.scorerCompletionRows']=_1q.scorerCompletionRows;
_1x['scoreResultsRaw.completionBoards']=_t.completionBoards||{
departments:[]
};
}

this.setData(_1x);

this.applyScoreResultFilters();

_1r= !!(_t.pagination&&_t.pagination.hasMore);
const _1y=_t.pagination?Number(_t.pagination.nextOffset||0):0;

if(!_1w.length||_1y<=offset){
_1r=false;
}else{
offset=_1y;
}

_1t+=1;
}

this.setData({
resultPagination:{
...this.data.resultPagination,
[_1b]:{
page:1,
pageSize:_1s&&_1s.pagination?_1s.pagination.returnedCount||0:0,
hasMore:false,
total:_1s&&_1s.pagination?_1s.pagination.total||0:0
}
}
});
this._scoreResultsLoadedKey=_1m;
this._scoreResultsLoadedAt=Date.now();
}catch(error){
if(requestIsCurrent())reportFailure(error);
}finally{
if(this.resultLoadToken===_1c){
this.setLoading('results',false);
}
}
},

async openTargetScoreRecords(e){
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return _0('forbidden');
const targetId=String(e.currentTarget.dataset.targetId||'').trim();
const _1z=(this.data.scoreResultsView.overviewRows||[]).find((item)=>String(item.targetId||item.id)===targetId);
if(!_1z|| !this.data.currentActivityId){
return;
}

const _20=this.loadTargetScoreRecords(targetId,_1z);
const _h=revealResultDrill(this);
await _20;
if(this.data.targetRecordRows.length)positionResultDrill(this,_h,true);
},

retryTargetScoreRecords(){
const _1z=this.data.selectedResultTarget;
if(!_1z||this.data.targetRecordLoading|| !this.data.targetRecordError)return;
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return _0('forbidden');
const targetId=String(_1z.targetId||_1z.id||'');
if(targetId&&this.data.currentActivityId)return this.loadTargetScoreRecords(targetId,_1z);
},

async loadTargetScoreRecords(targetId,_1z,options={}){
const _21=_6.getSnapshot();
const activityId=this.data.currentActivityId;
const _22={};
this.targetRecordLoadToken=_22;
const current=()=>{
const _x=this.data.selectedResultTarget||{};
return this._pageVisible!==false&&this.targetRecordLoadToken===_22&&String(_x.targetId||_x.id||'')===targetId
&&_6.isCurrent(_21)&&this.data.currentActivityId===activityId;
};
const fail=error=>{
this.setData({
targetRecordLoading:false,targetRecordRows:[],targetRecordError:scoreResultNotice(error)||_3.copy_6af651c0a8
});
if(options.afterRevoke)showRevokeRefreshError(error,_3.copy_6af651c0a8);
};
this.setData({
selectedResultTarget:Object.assign({},_1z,{title:_4.targetScoresTitle(_1z.name)}),
targetRecordRows:[],
targetRecordError:'',
targetRecordCountText:'',
targetRecordLoading:true
});

try{
const _t=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'targetRecords',
targetId
});

if(!current())return;
if(!_t||_t.status!=='success'|| !Array.isArray(_t.targetRecordRows)
||containsRevokedRecord(this,_t.targetRecordRows))return fail(_t);

const _g=resultGroupLabels(this,_t.targetRecordRows.map(item=>
item.scorerHistoricalAssignmentUnavailable?{}:{
name:item.scorerWorkGroup||item.workGroup,departmentName:item.scorerDepartment
}));
const _23=_t.targetRecordRows.map((item,index)=>{
const _24=item.status==='inactive'||item.excludedByRequireAll
?'inactive'
:item.status;
return{
...item,
submittedAtText:formatAuditTime(item.submittedAt,item.submittedAtReviewStatus),
status:_24,
canViewDetail:(_24==='completed'||_24==='inactive')&& !!item.recordId,
departmentText:item.scorerHistoricalAssignmentUnavailable
?_3.historicalAssignmentUnavailable
:(item.scorerDepartment||_3.copy_0fe86822a1),
identityText:item.scorerHistoricalAssignmentUnavailable
?''
:(item.scorerIdentityCategory||item.scorerIdentity||_3.copy_ad183b164d),
workGroupText:_g[index]||'',
statusClass:_24==='completed'
?'status-completed'
:(_24==='inactive'?'status-inactive':'status-pending'),
scoreTagClass:_24==='completed'
?'score-tag-completed'
:(_24==='inactive'?'score-tag-inactive':'score-tag-pending')
};
});

this.setData({
targetRecordLoading:false,
targetRecordCountText:String(_23.length),
targetRecordRows:_23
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
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return _0('forbidden');
const recordId=String(e.currentTarget.dataset.recordId||'').trim();
if(!recordId|| !this.data.currentActivityId){
return;
}
if(this._revokedScoreIds&&this._revokedScoreIds.has(recordId))return _0('changed');

const _21=_6.getSnapshot();
const activityId=this.data.currentActivityId;

const _22={};
this.recordDetailLoadToken=_22;
const current=()=>this._pageVisible!==false&&this.recordDetailLoadToken===_22&&this.data.recordDetailPopupVisible
&&_6.isCurrent(_21)&&this.data.currentActivityId===activityId;
const showRecordDetailLoadError=error=>{
this.closeScoreRecordDetail();
appToast.showToast({title:scoreResultNotice(error)||_3.copy_0dce54533e,icon:'none'});
};
this.setData({
recordDetailPopupVisible:true,
recordDetail:null
});
try{
const _t=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'recordDetail',
recordId
});

if(!current())return;
const _25=_t&&_t.status==='success'&&_t.recordDetail;
if(!_25||String(_25.recordId||'')!==recordId|| !_25.scorer|| !_25.target
|| !Array.isArray(_25.templates)|| !_25.templates.length
||_25.templates.some(_26=> !_26|| !Array.isArray(_26.questions)|| !_26.questions.length)){
return showRecordDetailLoadError(_t);
}


const _c=this.data.targetRecordRows||[];
const row=_c.find(item=>item.recordId===recordId);
const _27=row&&row.scorerName&&_c.some(_28=>
_28.scorerKey!==row.scorerKey&&_28.scorerName===row.scorerName);
const recordDetail={
..._25,
scorerRole:_27?{department:row.departmentText,identity:row.identityText,workGroup:row.workGroupText}:null,
submittedAtText:formatAuditDetailTime(_25.submittedAt,_25.submittedAtReviewStatus),
templates:_25.templates.map((_26)=>({
..._26,
allUnknown:_26.unknownCount===_26.questions.length
&&_26.questions.every(_29=>_29.isUnknown===true),
questions:_26.questions.map((_29)=>({
..._29,
expandKey:`${_26.templateId}_${_29.questionIndex}`,
hasScoreLabel:!!_29.scoreLabel,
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
const _25=e.detail||{};
const _2a=e.currentTarget&&e.currentTarget.dataset||{};
const _2b=Number(_25.templateIndex===undefined?_2a.templateIndex:_25.templateIndex);
const _2c=Number(_25.questionIndex===undefined?_2a.questionIndex:_25.questionIndex);
const recordDetail=this.data.recordDetail;
if(!recordDetail|| !recordDetail.templates|| !recordDetail.templates[_2b]){
return;
}

const templates=recordDetail.templates.map((_26,_2d)=>{
if(_2d!==_2b){
return _26;
}
return{
..._26,
questions:(_26.questions||[]).map((_29,_2e)=>{
if(_2e!==_2c){
return _29;
}
return{
..._29,
scoreLabelExpanded:!_29.scoreLabelExpanded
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

resetCurrentResultRows(){

this._scoreResultsLoadedKey='';
this._scoreResultsLoadedAt=0;
this._currentScorerKey='';
invalidateResultDrill(this);
this._scoreComparisons=null;
this._resultDashboardPanels=null;
this._resultDrillVisit=null;
const _1b=this.data.resultFilters.viewMode||'overview';

const _2f={
...this.data.scoreResultsRaw,
stats:{}
};

if(_1b==='overview'){
_2f.overviewRows=[];
}else if(_1b==='calculation'){
_2f.calculationRows=[];
}else if(_1b==='detail'){
_2f.detailRows=[];
}else if(_1b==='records'){
_2f.recordRows=[];
}else if(_1b==='completion'){
_2f.scorerCompletionRows=[];
_2f.completionBoards={
departments:[],
identities:[],
workGroups:[]
};
}

this.setData({
scoreResultsRaw:_2f,
resultDashboard:null,
selectedResultTarget:null,
targetRecordLoading:false,
targetRecordError:'',
targetRecordRows:[],
recordDetailPopupVisible:false,
recordDetail:null,
expandedScoreLabelMap:{},
selectedCompletionDepartment:'',
departmentScorerRows:[],
departmentScorerLoading:false,
scorerTargetPopupVisible:false,
scorerTargetPopupTitle:'',
scorerTargetPopupLoading:false,
scorerTargetPopupRows:[],
resultPagination:{
...this.data.resultPagination,
[_1b]:{
page:0,
pageSize:0,
hasMore:true,
total:0
}
}
});
},

resultPeopleOptions(_t,key){
const _11=this.data.resultFilters;
const _1p=[_11.department,_11.identity,_11.workGroup].every(isAllValue);

if(_t&&(_1p|| !this._resultChoices)){
const _c=(_11.viewMode==='completion'?_t.scorerCompletionRows:_t.overviewRows)||[];
const options=_t.filterOptions||{};
const values=(names,field)=>Array.from(new Set((names||[]).concat(_c.map(row=>row[field]))
.filter(_2g=>typeof _2g==='string'&& !isAllValue(_2g))));
this._resultChoices={
key,
departments:values(options.departments,'department'),
identities:values(options.identities,'identity'),
groups:namedGroups(_c.filter(row=> !isAllValue(row.department)&& !isAllValue(row.workGroup)))
};
}
const _1k=this._resultChoices||{};
const names=(_2h,_2i)=>buildResultFilterOptions(_2h&&_2h.length?_2h.map(item=>item.name):_2i);
return{
departments:names(this.data.departmentList,_1k.departments),
identities:names(this.data.identityList,_1k.identities),
workGroups:this.buildWorkGroupFilterOptions()
};
},

buildWorkGroupFilterOptions(department=this.data.resultFilters.department){

const _2j=this.data.departmentList||[];
const _2k=new Map(_2j.map(item=>[item.id||item._id,item.name]));
const _2l=new Map(_2j.map(item=>[item.code,item.name]));
const names=new Set(_2j.map(item=>item.name));
const _c=[];
if(!_2j.length|| !(this.data.workGroupList||[]).length){
for(const group of(this._resultChoices||{}).groups||[]){
if(_2j.length&& !names.has(group.departmentName))continue;
if(!isAllValue(department)&&group.departmentName!==department)continue;
_c.push({department:group.departmentName,workGroup:group.label});
}
}
for(const item of this.data.workGroupList||[]){
const _2g=item.departmentId?_2k.get(item.departmentId)
:item.departmentCode?_2l.get(item.departmentCode):item.departmentName;
if(!names.has(_2g)||isAllValue(_2g)||isAllValue(item.name))continue;
if(!isAllValue(department)&&_2g!==department)continue;
_c.push({department:_2g,workGroup:item.name});
}
return[allWorkGroups(),...namedGroups(_c).map(({label,departmentName})=>({label,departmentName,value:label}))];
},

applyScoreResultFilters(){
const _11=this.data.resultFilters||emptyResultFilters();
const _2m=JSON.stringify([this.data.currentActivityId,_11]);
if(this._overviewFilterSignature&&this._overviewFilterSignature!==_2m){
this._overviewVisibleCount=50;
}
this._overviewFilterSignature=_2m;
if(!Number.isInteger(this._overviewVisibleCount)||this._overviewVisibleCount<50){
this._overviewVisibleCount=50;
}
const matches=(row)=>{
if(this.data.resultTargetKind==='object'&&_11.viewMode!=='completion')return(isAllValue(_11.groupName)||row.groupName===_11.groupName)&&(isAllValue(_11.sourceType)||(row.sourceType||'custom')===_11.sourceType);
if(!isAllValue(_11.department)&&row.department!==_11.department){
return false;
}
if(!isAllValue(_11.identity)&&row.identity!==_11.identity){
return false;
}
if(!isAllValue(_11.workGroup)&&(row.workGroup||'')!==_11.workGroup){
return false;
}
return true;
};

const sortRows=(_c,_2n)=>{
const _2o=[..._c];
const _2p=_11.sortMode;
_2o.sort((a,b)=>{
if(_2p==='name_asc'){
return String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
if(_2p==='department_asc'){
const _2q=String(a.department||'').localeCompare(String(b.department||''),'zh-CN');
return _2q||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
if(_2p==='workGroup_asc'){
const _2r=String(a.workGroup||'').localeCompare(String(b.workGroup||''),'zh-CN');
return _2r||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
return Number(b[_2n]||0)-Number(a[_2n]||0);
});
return _2o;
};

const raw=this.data.scoreResultsRaw;
const _2s=rankOverviewRows((raw.overviewRows||[]).filter(matches),_11.sortMode,raw.overviewComplete);
const _g=this.data.resultTargetKind==='object'?[]:resultGroupLabels(this,
_2s.map(row=>({name:row.workGroup,departmentName:row.department})));
const overviewRows=_2s.map((row,index)=>{
const _2t=Math.max(0,Math.floor(toNumber(row.expectedScorerCount,0)));
const _2u=Math.max(0,Math.floor(toNumber(row.submittedScorerCount,0)));
const _2v=_2t?Math.min(_2t,_2u):_2u;
const _2w=_2t?(_2v/_2t)*100:100;
const _2x=clampNumber(_2w,0,100);
const{hasFinalScore,displayRank:rank}=row;
let noFinalScoreReason='';
if(!hasFinalScore&&(row.objectiveItems||[]).some(item=>item.score==null)){
noFinalScoreReason=_2.missingResult;
}else if(!hasFinalScore&&row.finalScoreStatus==='evaluations_incomplete'){
noFinalScoreReason=_1.unknownRatio.results.evaluationsIncomplete({
evaluationCount:Math.max(1,Math.floor(Number(row.missingComponentCount)||1))
});
}
return{
...row,
workGroupLabel:_g[index]||'',
targetKind:row.targetKind||this.data.resultTargetKind,
sourceTypeLabel:_1.sourceTypes[row.sourceType]||_1.customObjects,
hasFinalScore,
noFinalScoreReason,
finalScoreDisplay:hasFinalScore
?formatScoreFixed3(row.finalScore)
:_1.unknownRatio.results.noFinalScore,
rankDisplay:rank
?(rank===1?_4.rankMedalGold:(rank===2?_4.rankMedalSilver:(rank===3?_4.rankMedalBronze:rank)))
:'—',
rankTone:rank===1?'gold':(rank===2?'silver':(rank===3?'bronze':'normal')),
progressText:`${_2v}/${_2t}`,
progressPercentText:`${Math.round(_2x)}%`,
progressFillStyle:buildProgressFillStyle(_2x)
};
});
const calculationRows=sortRows((this.data.scoreResultsRaw.calculationRows||[]).filter(matches),'contributionScore');
const detailRows=sortRows((this.data.scoreResultsRaw.detailRows||[]).filter(matches),'weightedScore');
const recordRows=sortRows((this.data.scoreResultsRaw.recordRows||[]).filter(matches),'submittedAt');
const _2y=(this.data.scoreResultsRaw.completionBoards||{}).departments||[];
const _2z=_2y.map((item)=>{
const _2x=item.memberCount
?clampNumber((item.completedCount/item.memberCount)*100,0,100)
:100;
return{
...item,
completionRate:Number(_2x.toFixed(2)),
completionText:`${item.completedCount}/${item.memberCount}`,
progressPercentText:`${Math.round(_2x)}%`,
progressFillStyle:buildProgressFillStyle(_2x),
scorerRows:undefined
};
}).sort((a,b)=>{
const _30=Number(b.completionRate||0)-Number(a.completionRate||0);
if(_30!==0)return _30;
return String(a.groupName||'').localeCompare(String(b.groupName||''),'zh-CN');
});
const overviewVisibleRows=overviewRows.slice(0,this._overviewVisibleCount);

this.setData({
resultOverviewTotal:overviewRows.length,
resultOverviewRenderedCount:overviewVisibleRows.length,
scoreResultsView:{
overviewRows,overviewVisibleRows,
calculationRows,
detailRows,
recordRows,
scorerCompletionRows:[],
completionBoards:{
departments:_2z
}
}
});
},

loadMoreOverviewRows(){
const _c=this.data.scoreResultsView.overviewRows||[];
const _31=this.data.scoreResultsView.overviewVisibleRows||[];
if(_31.length>=_c.length)return;
this._overviewVisibleCount=Math.min(_c.length,_31.length+50);
this.setData({
resultOverviewRenderedCount:this._overviewVisibleCount,
'scoreResultsView.overviewVisibleRows':_c.slice(0,this._overviewVisibleCount)
});
},

async toggleDepartmentScorers(e){
const{groupName}=e.currentTarget.dataset;
if(!groupName|| !this.data.currentActivityId)return;

if(this.data.selectedCompletionDepartment===groupName){
this.closeDepartmentScorers();
return;
}

const activityId=this.data.currentActivityId;
const _32=_6.beginRequest(this,'departmentScorers');
const current=()=>this.data.selectedCompletionDepartment===groupName
&&this.data.currentActivityId===activityId&&_6.isRequestCurrent(this,_32);

this.setData({
selectedCompletionDepartment:groupName,
departmentScorerLoading:true,
departmentScorerRows:[]
});
const _h=revealResultDrill(this);

try{
const _t=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'completion',
departmentName:groupName,
filters:{
department:this.data.resultFilters.department,
identity:this.data.resultFilters.identity,
workGroup:this.data.resultFilters.workGroup,
groupName:this.data.resultFilters.groupName||_3.copy_31d4595959,sourceType:this.data.resultFilters.sourceType||_3.copy_31d4595959
}
});

if(!current())return;

if(_t.status!=='success'){
appToast.showToast({title:scoreResultNotice(_t)||_3.copy_e52119b17e,icon:'none'});
this.setData({departmentScorerLoading:false});
return;
}

const _c=departmentScorerRows(this,_t.scorerCompletionRows||[],groupName);

this.setData({
departmentScorerRows:_c,
departmentScorerLoading:false
});
if(_c.length)positionResultDrill(this,_h,true);
}catch(error){
if(!current())return;
appToast.showToast({title:scoreResultNotice(error)||_3.copy_5b26233f5a,icon:'none'});
this.setData({departmentScorerLoading:false});
}
},

closeDepartmentScorers(){
_6.beginRequest(this,'departmentScorers');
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
const _32=_6.beginRequest(this,'scorerTargetPopup');
const current=()=>this.data.scorerTargetPopupVisible
&&this.data.currentActivityId===activityId&&_6.isRequestCurrent(this,_32);

const _33=(this.data.departmentScorerRows||[]).find((item)=>item.scorerKey===scorerKey);
const _34=_33?_33.scorerName:scorerKey;
const fail=(error,_b)=>{
if(!current())return;
this.closeScorerTargetPopup();
if(afterRevoke)showRevokeRefreshError(error,_3.copy_e52119b17e);
else appToast.showToast({title:scoreResultNotice(error)||_b,icon:'none'});
};

this.setData({
scorerTargetPopupVisible:true,
scorerTargetPopupTitle:localeFormat(_3.copy_abb0a3f46c,[_34]),
scorerTargetPopupLoading:true,
scorerTargetPopupRows:[]
});

try{
const _t=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'scorerTargets',
scorerKey
});

if(!current())return;

if(!_t||_t.status!=='success'|| !Array.isArray(_t.scorerTargetRows)
||containsRevokedRecord(this,_t.scorerTargetRows)){
return fail(_t,_3.copy_e52119b17e);
}

const _35=_t.scorerTargetRows||[];
const _g=this.data.resultTargetKind==='object'?[]:resultGroupLabels(this,
_35.map(item=>item.targetHistoricalAssignmentUnavailable
?{}:{name:item.targetWorkGroup,departmentName:item.targetDepartment}));
const _c=_35.map((item,index)=>({
...item,
resultTags:this.data.resultTargetKind==='object'||item.targetHistoricalAssignmentUnavailable?[]:roleTags({
departmentName:item.targetDepartment,identityCategoryName:item.targetIdentityCategory||item.targetIdentity,
workGroupName:item.targetWorkGroup
}).map(tag=>tag.kind==='workGroup'?{...tag,text:_g[index]}:tag),
detailText:this.data.resultTargetKind==='object'?[item.targetGroupName||item.groupName,_1.sourceTypes[item.targetSourceType||item.sourceType]||_1.customObjects].filter(Boolean).join(' / '):item.targetHistoricalAssignmentUnavailable
?_3.historicalAssignmentUnavailable
:_3.copy_2b4df49497
}));

this.setData({
scorerTargetPopupRows:_c,
scorerTargetPopupLoading:false
});
return true;
}catch(error){
fail(error,_3.copy_f6a9d3621a);
}
},

closeScorerTargetPopup(){
_6.beginRequest(this,'scorerTargetPopup');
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
const{field}=e.currentTarget.dataset;
const{value}=e.detail;
const _36={
groupName:this.data.resultObjectGroupOptions,sourceType:this.data.resultObjectSourceOptions,
department:this.data.resultFilterOptions.departments,
identity:this.data.resultFilterOptions.identities,
workGroup:this.data.resultFilterOptions.workGroups,
viewMode:(this.data.resultViewOptions||[]).map((item)=>item.label),
sortMode:(this.data.resultSortOptions||[]).map((item)=>item.label)
};
const _37=_36[field]||[];
const _38=_37[Number(value)]||_3.copy_31d4595959;

let _39=_38;
if(field==='workGroup'){
const department=e.currentTarget.dataset.department;
if(department!==undefined&&department!==this.data.resultFilters.department)return;
const current=this.buildWorkGroupFilterOptions()[Number(value)];
if(!current||current.label!==_38.label||current.departmentName!==_38.departmentName){
return _0('changed');
}
_39=_38.label;
}
if(field==='viewMode'){
_39=(this.data.resultViewOptions[Number(value)]||{}).value||'overview';
this.setData({
resultViewLabel:(this.data.resultViewOptions[Number(value)]||{}).label||_3.copy_a6f7e5f124
});
}
if(field==='sortMode'){
_39=(this.data.resultSortOptions[Number(value)]||{}).value||'score_desc';
this.setData({
resultSortLabel:(this.data.resultSortOptions[Number(value)]||{}).label||_3.copy_60c630a885
});
}

const _3a={
...this.data.resultFilters,
[field]:_39
};

if(field==='viewMode'&&this.data.resultTargetKind==='object'){

if(_39==='completion'){
_3a.groupName=_3a.sourceType=_3.copy_31d4595959;
}else{
_3a.department=_3a.identity=_3a.workGroup=_3.copy_31d4595959;
}
}
if(field==='department'&&_39!==this.data.resultFilters.department){
_3a.workGroup=_3.copy_31d4595959;
}
if(field==='workGroup'&&_38.departmentName){
_3a.department=_38.departmentName;
}

const _3b=_3a.viewMode==='overview'
&&Object.keys(_3a).some(key=>_3a[key]!==this.data.resultFilters[key]);
this.setData({
...(_3b?{resultOverviewScrollTop:this.data.resultOverviewScrollTop?0:0.1}:{}),
resultFilters:_3a,
'resultFilterOptions.workGroups':this.buildWorkGroupFilterOptions(_3a.department)
});
if(field==='viewMode')this._resultDashboardKey='';
this.resetCurrentResultRows();
this.loadScoreResults({append:false});
},

exportScoreResultsUnified(e){
const _3c=e.currentTarget.dataset.report;
if(!this.data.currentActivityId){
appToast.showToast({title:_3.copy_4e36c10a9e,icon:'none'});
return;
}

const _32=_6.beginRequest(this,'scoreResultsExportChoice');
const activityId=this.data.currentActivityId;
appToast.showActionSheet({
itemList:[_3.copy_7ffcbc33aa,_3.copy_5503123f4c],
success:res=>{
if(!_6.isRequestCurrent(this,_32)||this.data.currentActivityId!==activityId)return;
const format=res.tapIndex===0?'csv':'excel';
this._doExportScoreResults(_3c,format);
}
});
},

async _doExportScoreResults(_3c,format){
if(this.data.authorizationEnforced&& !(_3c==='completion'?this.data.canExportScoreTasks:this.data.canExportScoreResults))return _0('forbidden');
const _32=_6.beginRequest(this,'scoreResultsExport:'+_3c);
const activityId=this.data.currentActivityId;
const current=()=>_6.isRequestCurrent(this,_32)&&this.data.currentActivityId===activityId;
this.setLoading('export_'+_3c,true);
try{
const _t=await this.callCloud('exportScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
reportType:_3c,
format,
exportEncoding:format==='csv'?'csv-utf8-bom':'xlsx-numeric',
filters:{
department:this.data.resultFilters.department,
identity:this.data.resultFilters.identity,
workGroup:this.data.resultFilters.workGroup,
groupName:this.data.resultFilters.groupName||_3.copy_31d4595959,sourceType:this.data.resultFilters.sourceType||_3.copy_31d4595959
}
});

if(!current())return;
if(_t.status==='too_large'){
appToast.showModal({
content:_1.exportTooLarge({
rowCount:Math.max(0,Math.floor(Number(_t.rowCount)||0)),
maxAllowed:Math.max(0,Math.floor(Number(_t.maxAllowed)||0))
}),
showCancel:false
});
return;
}
if(_t.status!=='success'|| !_t.fileContent|| !_t.fileName){
appToast.showToast({title:scoreResultNotice(_t,true)||_3.copy_2b61466286,icon:'none'});
return;
}

saveAndShareFile(_t.fileContent,_t.fileName,_t.extension||'csv');
}catch(error){
if(!current()||(error&&error.silent))return;
appToast.showToast({title:scoreResultNotice(error,true)||_3.copy_2b61466286,icon:'none'});
}finally{
if(_6.isRequestCurrent(this,_32))this.setLoading('export_'+_3c,false);
}
},

async refreshRevokedScore(id){
const _x=this.data.selectedResultTarget;
const targetId=_x&&String(_x.targetId||_x.id);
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
const _t=await this.loadScoreResults({nocache:true,afterRevoke:true});
if(!_t)return;
const _3d=this.data.selectedResultTarget;
if(targetId&&_3d&&String(_3d.targetId||_3d.id)===targetId){
const _1z=this.data.scoreResultsView.overviewRows.find(row=>String(row.targetId||row.id)===targetId);
if(!_1z)this.closeTargetScoreRecords();
else return this.loadTargetScoreRecords(targetId,_1z,{afterRevoke:true});
}
if(department&&this.data.selectedCompletionDepartment===department){

const _3e=this.data.scoreResultsView.completionBoards.departments.find(row=>row.groupName===department);
const _f=(_t.scorerCompletionRows||[]).filter(row=>String(row.department||'').trim()===department);
if(!_3e||_f.length<_3e.memberCount){
this.closeDepartmentScorers();
if(_3e){
showRevokeRefreshError(null,_3.copy_5b26233f5a);
return;
}
return true;
}
const _c=departmentScorerRows(this,_f,department).sort((a,b)=>
b.pendingCount-a.pendingCount||String(a.scorerName).localeCompare(String(b.scorerName),'zh-CN'));
this.setData({departmentScorerRows:_c,departmentScorerLoading:false});
if(scorerKey&&this.data.scorerTargetPopupVisible&&this._currentScorerKey===scorerKey){
if(_c.some(row=>row.scorerKey===scorerKey))return this.loadScorerTargets(scorerKey,true);
this.closeScorerTargetPopup();
}
}
return true;
},

async revokeScoreRecord(e){
const _25=e.detail||{};
const _2a=e.currentTarget&&e.currentTarget.dataset||{};
const id=String(_25.id||_2a.id||'').trim();
const key='revoke_'+id;
if(!id||(this.data.loadingMap||{})[key])return;
if(!this.data.canRevokeScoreRecords)return _0('forbidden');
const activityId=this.data.currentActivityId;
const _32=_6.beginRequest(this,'scoreRecordRevoke');
const current=()=>this._pageVisible!==false&&this.data.activeTab==='results'
&&this.data.currentActivityId===activityId&&_6.isRequestCurrent(this,_32);
const viewing=()=>this.data.recordDetailPopupVisible&&this.data.recordDetail
&&this.data.recordDetail.recordId===id;
if(!current()|| !viewing())return;
this.setLoading(key,true);
let _3f=false;
try{
const _3g=await new Promise((_3h)=>{
appToast.showModal({
title:_3.copy_a000713b84,
content:_3.copy_7647264e2a,
confirmText:_3.copy_d6c748ac95,
cancelText:_3.copy_4b213fd88a,
success:(res)=>_3h(!!res.confirm),
fail:()=>_3h(false)
});
});
if(!_3g|| !current()|| !viewing())return;
if(!this.data.canRevokeScoreRecords)return _0('forbidden');
const _t=await this.callCloud('revokeScoreRecord',{recordId:id});
if(!current())return;
if(_t.status!=='success'){
appToast.showToast({title:_t.message||_3.copy_8351ecc192,icon:'none'});
return;
}
_3f=true;
const _3i=await this.refreshRevokedScore(id);
if(current()&&_3i)appToast.showToast({title:_3.copy_d08849e510,icon:'success'});
}catch(error){
if(!current()||error.silent)return;
if(_3f){
this.clearScoreResultsState(null,{keepFilters:true});
showRevokeRefreshError(error,_3.copy_c59ab1ce4a);
}else appToast.showToast({title:_3.copy_8351ecc192,icon:'none'});
}finally{
this.setLoading(key,false);
}
}
}
});
