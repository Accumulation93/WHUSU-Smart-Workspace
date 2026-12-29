const _0=require('../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../locales/zh-CN/scoringExtension');
const _2=require('../../../../../locales/zh-CN/objectiveScoring');
const _3=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');
const _4=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _5=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/score/score');
const{scoreRecordSummary}=require('../../../../../utils/scoreFillSummary');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _6=require('./adminUtils');
const{emptyResultFilters,toNumber,clampNumber,formatScoreFixed3,buildProgressFillStyle,buildResultFilterOptions,getErrorText}=_6;
const{saveAndShareFile}=require('../../../../../utils/tableFile');
const _7=require('../../../../../../../../utils/orgSession');
const{namedGroups}=require('../../../../../utils/workGroupScope');
const{groupLabels}=require('../../../../../utils/workGroupLabels');
const _8=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');
const{formatAuditTime,formatAuditDetailTime}=require('../../../../../../../../utils/api');
const _9=require('../../../../../locales/zh-CN/scoreDashboard');
const{buildScoreDashboard,buildScoreComparisons,dashboardGradient,overviewRowsComplete,rankOverviewRows}=require('../../../../../utils/scoreDashboard');
const _a=require('../../../../../../../../locales/zh-CN/requestFeedback');


function scoreResultNotice(error,exporting=false){
if(!error)return'';
if(error.statusCode===403||error.status==='forbidden')return _a.forbidden;
if(error.statusCode===409&&error.status==='results_changed')return _9.resultChanged(exporting);
return'';
}

function invalidateResultDrill(_b){
_b.targetRecordLoadToken='';
_b.recordDetailLoadToken='';
_7.beginRequest(_b,'departmentScorers');
_7.beginRequest(_b,'scorerTargetPopup');
}

function showRevokeRefreshError(error,_c){
appToast.showModal({
title:_3.copy_d08849e510,
content:scoreResultNotice(error)||_c,
showCancel:false
});
}

function containsRevokedRecord(_b,_d){
return _b._revokedScoreIds&&_d.some(row=>_b._revokedScoreIds.has(row.recordId));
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


function resultGroupLabels(_b,_e){
if(!_e.some(row=>row.departmentName&&String(row.name||'').includes('·'))){
return _e.map(row=>row.name||'');
}
const _f=_b.buildWorkGroupFilterOptions(_3.copy_31d4595959).slice(1)
.map(row=>({name:row.label,departmentName:row.departmentName}));
return groupLabels(_e.concat(_f),_8.groupWithDepartment).slice(0,_e.length);
}

function departmentScorerRows(_b,_g,groupName){
const _h=resultGroupLabels(_b,_g.map(item=>item.scorerHistoricalAssignmentUnavailable
?{}:{name:item.workGroup,departmentName:item.department||groupName}));
return _g.map((item,index)=>{
const expectedCount=Math.max(0,Math.floor(toNumber(item.expectedCount,0)));
const submittedCount=Math.max(0,Math.floor(toNumber(item.submittedCount,0)));
const pendingCount=Math.max(expectedCount-submittedCount,0);
return{
...item,
expectedCount,
submittedCount,
pendingCount,
resultTags:item.scorerHistoricalAssignmentUnavailable?[]:roleTags({
identityCategoryName:item.identity,workGroupName:_h[index]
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


function resultDrillCurrent(_b,_i){
return _b._resultDrillVisit===_i&&_b._pageVisible!==false
&&_b.data.activeTab==='results'&&_b.data.currentActivityId===_i.activityId
&&_b._pageVisibilityGeneration===_i.generation&&_b._tabRun===_i.tabRun;
}

function revealResultDrill(_b){
if(typeof wx==='undefined'|| !wx.pageScrollTo|| !wx.nextTick|| !_b.createSelectorQuery)return;
const _i={activityId:_b.data.currentActivityId,generation:_b._pageVisibilityGeneration,tabRun:_b._tabRun};
_b._resultDrillVisit=_i;
positionResultDrill(_b,_i);
return _i;
}


function positionResultDrill(_b,_i,loaded=false){
if(!_i||(loaded&& !_i.needsRoom))return;
wx.nextTick(()=>{
if(!resultDrillCurrent(_b,_i)||_i.closing)return;
const _j=_b.createSelectorQuery();
_j.select('.result-drill-header').boundingClientRect();
_j.selectViewport().scrollOffset();
_j.exec(_k=>{
if(!resultDrillCurrent(_b,_i)||_i.closing|| !_k|| !_k[0]|| !_k[1])return;
const _l=_k[0],_m=Number(_k[1].scrollTop);
if(!Number.isFinite(_l.top)|| !Number.isFinite(_m))return;
const _n=Number(_b.data.navTopPx)||0;
const _o=wx.getWindowInfo&&wx.getWindowInfo()||{};
const _p=Math.min(_o.windowHeight,_o.safeArea&&_o.safeArea.bottom||_o.windowHeight);

const _q=Math.min(_o.windowHeight*0.44,_p-_n-(_l.bottom-_l.top));
if(loaded){
if(_m<_i.scrollTop-1||_m>=_i.destination-1)return;
_i.needsRoom=false;
}else{
_i.scrollTop=_m;
}
if(_l.top>=_n&&_l.bottom+_q<=_p)return;
_i.destination=Math.max(0,_l.top+_m-_n);
_i.needsRoom= !loaded&&_i.destination>_m&&
(_b.data.targetRecordLoading||_b.data.departmentScorerLoading);
wx.pageScrollTo({scrollTop:_i.destination,duration:0});
});
});
}

function returnFromResultDrill(_b){
const _i=_b._resultDrillVisit;
if(!_i)return;
_i.closing=true;
if(!resultDrillCurrent(_b,_i)|| !Number.isFinite(_i.scrollTop)){
_b._resultDrillVisit=null;
return;
}
wx.nextTick(()=>{
if(!resultDrillCurrent(_b,_i))return;
_b._resultDrillVisit=null;
wx.pageScrollTo({scrollTop:_i.scrollTop,duration:0});
});
}

function colorBar(bar){
const _r=bar.offset==null?bar.percent:bar.offset+(Number(bar.value)<0?0:bar.percent);
const _s=dashboardGradient(_r);
return{...bar,fill:'linear-gradient(90deg, '+_s.start+', '+_s.end+')'};
}

function multipleRoles(_d){
if(!Array.isArray(_d))return false;
const _t=new Map();
return _d.some(row=>{
if(!row|| !row.personId|| !row.assignmentId)return false;
if(_t.has(row.personId))return _t.get(row.personId)!==row.assignmentId;
_t.set(row.personId,row.assignmentId);
return false;
});
}

module.exports=Behavior({
data:{
resultDashboard:null,
dashboardLabels:{
scorerTotal:_9.scorerTotal,scorerDone:_9.scorerDone,
targetTotal:_9.targetTotal,targetScored:_9.targetScored,
scoringCompleted:_9.scoringCompleted,multipleRoles:_9.multipleRoles,
dimension:_9.comparison.dimensionLabel,metric:_9.comparison.metricLabel
}
},
methods:{
prepareResultDashboard(_u,mode){
const _v={
mode,objectMode:this.data.resultTargetKind==='object',stats:_u.stats,
rows:_u.overviewRows,departments:_u.completionBoards&&_u.completionBoards.departments,
scorerRows:_u.scorerCompletionRows
};
const _w=buildScoreDashboard(_v,_9);
for(const panel of _w){
if(panel.percent!=null)panel.colors=dashboardGradient(panel.percent);
panel.bars=panel.bars.map(colorBar);
panel.bins=panel.bins.map(colorBar);
}
this._scoreComparisons=buildScoreComparisons(_v,_9);
if(this._scoreComparisons.length)_w.push(this.comparisonPanel());
this._resultDashboardPanels=_w;
if(!_w.length)return null;
const index=_w.findIndex(panel=>panel.key===this._resultDashboardKey)+1;
this._resultDashboardKey=index?_w[index-1].key:'';
const _x=['department','identity','workGroup','groupName','sourceType']
.some(field=> !isAllValue(this.data.resultFilters[field]));
return{
label:_9.label,index,panel:_w[index-1]||null,
scope:_x?_9.scope:'',
multiple:multipleRoles(mode==='completion'?_v.scorerRows:_v.rows),
options:[_9.tabs.summary,..._w.map(panel=>panel.label)]
};
},

comparisonPanel(){
const _e=this._scoreComparisons;
const dimension=Math.max(0,_e.findIndex(group=>group.key===this._comparisonDimension));
const group=_e[dimension];
const metric=Math.max(0,group.metrics.findIndex(chart=>chart.key===this._comparisonMetric));
const _y=group.metrics[metric];
const chart={..._y,rows:_y.rows.map(colorBar)};
this._comparisonDimension=group.key;
this._comparisonMetric=chart.key;
return{
key:'comparison',label:_9.tabs.comparison,dimension,metric,chart,
dimensions:_e.map(item=>item.label),metrics:group.metrics.map(item=>item.label)
};
},

onComparisonChange(_z){
const _10=this.data.resultDashboard;
if(!_10|| !_10.panel||_10.panel.key!=='comparison'||this.data.loadingMap.results)return;
const index=Number(_z.detail.value);
const field=_z.currentTarget.dataset.field;
if(!Number.isInteger(index)||index<0||index===_10.panel[field])return;
const _e=this._scoreComparisons;
if(field==='dimension'&&_e[index])this._comparisonDimension=_e[index].key;
else if(field==='metric'&&_e[_10.panel.dimension].metrics[index]){
this._comparisonMetric=_e[_10.panel.dimension].metrics[index].key;
}else return;
const _11=this.comparisonPanel();
this._resultDashboardPanels[_10.index-1]=_11;
this.setData({'resultDashboard.panel':_11});
},

onResultDashboardChange(_z){
const _10=this.data.resultDashboard;
const index=Number(_z.detail.value);
if(!_10|| !Number.isInteger(index)||index<0||index>=_10.options.length
||index===_10.index||this.data.loadingMap.results)return;
this._resultDashboardKey=index?this._resultDashboardPanels[index-1].key:'';
this.setData({
'resultDashboard.index':index,
'resultDashboard.panel':this._resultDashboardPanels[index-1]||null
});
},

updateObjectResultOptions(_u){
const _d=_u.overviewRows||[];
const options=_u.filterOptions||{};
const _12=this.data.resultFilters;
const _13=_u.activity&&_u.activity.targetKind||this.data.currentActivityTargetKind||'person';
const _14=_13==='object'&&_12.viewMode!=='completion';
this._personResultSortOptions=this._personResultSortOptions||this.data.resultSortOptions||[];
const _15=_14?this._personResultSortOptions.slice(0,2):this._personResultSortOptions;
const _e=buildResultFilterOptions(options.objectGroups||Array.from(new Set(_d.map(row=>row.groupName))));
const _16=(options.sourceTypes||Array.from(new Set(_d.map(row=>row.sourceType||'custom')))).filter(Boolean);
const _17={
resultSortOptions:_15,resultTargetKind:_13,
resultObjectGroupOptions:_e,
resultObjectSourceOptions:buildResultFilterOptions(_16),
resultObjectSourceLabels:buildResultFilterOptions(_16.map(_18=>_1.sourceTypes[_18]||_1.customObjects))
};
if(!_15.some(item=>item.value===_12.sortMode)){
_17['resultFilters.sortMode']='score_desc';
_17.resultSortLabel=_3.copy_60c630a885;
}

const _19=_14&&Array.isArray(options.objectGroups)&& !isAllValue(_12.groupName)&& !_e.includes(_12.groupName);
const _1a=_14&&Array.isArray(options.sourceTypes)&& !isAllValue(_12.sourceType)&& !_16.includes(_12.sourceType);
if(_19)_17['resultFilters.groupName']=_3.copy_31d4595959;
if(_1a)_17['resultFilters.sourceType']=_3.copy_31d4595959;
this.setData(_17);
return _19||_1a;
},
invalidateScoreResultsCache(){
this._resultChoices=null;
this._scoreResultsLoadedKey='';
this._scoreResultsLoadedAt=0;
},

clearScoreResultsState(_1b,options={}){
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
...(_1b||{})
});
},

reloadScoreResults(){
this.resetCurrentResultRows();
this.loadScoreResults({nocache:true});
},

async loadScoreResults(options){
options=options||{};
const _1c=this.data.resultFilters.viewMode||'overview';
if(this.data.authorizationEnforced&& !(_1c==='completion'?this.data.canReadScoreTasks:this.data.canReadScoreResults))return;
const _1d=(this._resultLoadSeq||0)+1;
this._resultLoadSeq=_1d;
this.resultLoadToken=_1d;
const activityId=this.data.currentActivityId;
const _1e=_7.getSnapshot();
const _1f=this._pageVisibilityGeneration;
const _1g=JSON.stringify([_1e.orgId,_1e.contextId,activityId,_1c,_1f]);
if(this._resultChoices&&this._resultChoices.key!==_1g)this._resultChoices=null;
let _1h=false;
const _1i=this._tabRun;
const requestIsCurrent=()=>this.resultLoadToken===_1d
&&this._pageVisible!==false&&this._tabRun===_1i
&&this._pageVisibilityGeneration===_1f
&&this.data.currentActivityId===activityId
&&_7.isCurrent(_1e);
const reportFailure=error=>{
const _1j=scoreResultNotice(error);
if(options.afterRevoke){
const keepChoices=_1j!==_a.forbidden;
this.clearScoreResultsState(null,{keepFilters:keepChoices,keepChoices});
if(!error|| !error.silent)showRevokeRefreshError(error,_3.copy_c59ab1ce4a);
return;
}
if(!_1h||_1j)this.clearScoreResultsState();
if(error&&(error.silent||error.status==='activity_not_found'))return;
if(_1j|| !_1h){
appToast.showToast({title:_1j||getErrorText(error,_3.copy_c59ab1ce4a),icon:'none'});
}
};

if(!activityId){
this.clearScoreResultsState();
this.setLoading('results',false);
return;
}
const readRows=_12=>this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:_1c,
nocache:options.nocache===true,
filters:{
department:_12.department,identity:_12.identity,workGroup:_12.workGroup,
groupName:_12.groupName||_3.copy_31d4595959,sourceType:_12.sourceType||_3.copy_31d4595959
}
},{timeout:30000});

try{
let _1k;
const _12=this.data.resultFilters;

if(![_12.department,_12.identity,_12.workGroup].every(isAllValue)){

if(!this._resultChoices&&(
(!isAllValue(_12.department)&& !(this.data.departmentList||[]).length)
||(!isAllValue(_12.identity)&& !(this.data.identityList||[]).length)
||(!isAllValue(_12.workGroup)&& !(this.data.workGroupList||[]).length)
)){
this.setLoading('results',true);
_1k=await readRows(emptyResultFilters());
if(!requestIsCurrent())return;
if(!_1k||_1k.status!=='success')return reportFailure(_1k);
}
const _1l=this.resultPeopleOptions(_1k,_1g);
const _1m={};
if(!isAllValue(_12.department)&& !_1l.departments.includes(_12.department))_1m.department=_3.copy_31d4595959;
if(!isAllValue(_12.identity)&& !_1l.identities.includes(_12.identity))_1m.identity=_3.copy_31d4595959;
if(!isAllValue(_12.workGroup)&&(_1m.department||isAllValue(_12.department)
|| !_1l.workGroups.some(item=>item.departmentName===_12.department&&item.label===_12.workGroup))){
_1m.workGroup=_3.copy_31d4595959;
}
if(_1k||Object.keys(_1m).length){
if(_1m.department)_1l.workGroups=this.buildWorkGroupFilterOptions(_1m.department);
this.setData({resultFilters:{..._12,..._1m},resultFilterOptions:_1l});
}
}
const _1n=JSON.stringify([
_1f,
_1e.orgId||'',
_1e.contextId||'',
activityId||'',
_1c,
this.data.resultFilters.department||'',
this.data.resultFilters.identity||'',
this.data.resultFilters.workGroup||'',this.data.resultFilters.groupName||'',this.data.resultFilters.sourceType||''
]);
const _1o=this._scoreResultsLoadedKey===_1n;
const _1p=_1o
&&Date.now()-Number(this._scoreResultsLoadedAt||0)<60000;
if(options.reuseExisting===true&&_1p){
this.setData({resultFilterOptions:this.resultPeopleOptions()});
return;
}
_1h=options.reuseExisting===true&&_1o;
this.setLoading('results',!_1h);

if(_1c==='overview'||_1c==='completion'){
const _x=this.data.resultFilters;
const _1q=[_x.department,_x.identity,_x.workGroup,_x.groupName,_x.sourceType].every(isAllValue);
const _u=_1k&&_1q?_1k:await readRows(_x);
if(!requestIsCurrent())return;
if(!_u||_u.status!=='success')return reportFailure(_u);

if(this.updateObjectResultOptions(_u)){

return this.loadScoreResults({nocache:true,afterRevoke:options.afterRevoke});
}
this.setData({
'scoreResultsRaw.stats':_u.stats||{},
resultDashboard:this.prepareResultDashboard(_u,_1c),
...(_1c==='overview'?{
'scoreResultsRaw.overviewRows':_u.overviewRows||[],
'scoreResultsRaw.overviewComplete':overviewRowsComplete(_u)
}:{
'scoreResultsRaw.completionBoards':_u.completionBoards||{departments:[]},
'scoreResultsRaw.scorerCompletionRows':[]
}),
resultFilterOptions:this.resultPeopleOptions(_u,_1g)
});
this.applyScoreResultFilters();
this._scoreResultsLoadedKey=_1n;
this._scoreResultsLoadedAt=Date.now();
return _u;
}

const _1r={
overviewRows:[],
calculationRows:[],
detailRows:[],
recordRows:[],
scorerCompletionRows:[]
};

let offset=0;
let _1s=true;
let _1t=null;
let _1u=0;
const _1v=100;
while(_1s&&_1u<_1v){
const _u=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:_1c,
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

if(_u.status!=='success')return reportFailure(_u);


if(this.updateObjectResultOptions(_u)){
this.resetCurrentResultRows();
return this.loadScoreResults({nocache:true});
}
_1t=_u;

const _1w={
overview:_u.overviewRows||[],
calculation:_u.calculationRows||[],
detail:_u.detailRows||[],
records:_u.recordRows||[],
completion:_u.scorerCompletionRows||[]
};

const _1x=_1w[_1c]||[];

if(_1c==='overview'){
_1r.overviewRows.push(..._1x);
}else if(_1c==='calculation'){
_1r.calculationRows.push(..._1x);
}else if(_1c==='detail'){
_1r.detailRows.push(..._1x);
}else if(_1c==='records'){
_1r.recordRows.push(..._1x);
}else if(_1c==='completion'){
_1r.scorerCompletionRows.push(..._1x);
}

const _1y={
'scoreResultsRaw.stats':_u.stats||{},
resultFilterOptions:this.resultPeopleOptions(_u,_1g)
};

if(_1c==='overview'){
_1y['scoreResultsRaw.overviewRows']=_1r.overviewRows;
}

if(_1c==='calculation'){
_1y['scoreResultsRaw.calculationRows']=_1r.calculationRows;
}

if(_1c==='detail'){
_1y['scoreResultsRaw.detailRows']=_1r.detailRows;
}

if(_1c==='records'){
_1y['scoreResultsRaw.recordRows']=_1r.recordRows;
}

if(_1c==='completion'){
_1y['scoreResultsRaw.scorerCompletionRows']=_1r.scorerCompletionRows;
_1y['scoreResultsRaw.completionBoards']=_u.completionBoards||{
departments:[]
};
}

this.setData(_1y);

this.applyScoreResultFilters();

_1s= !!(_u.pagination&&_u.pagination.hasMore);
const _1z=_u.pagination?Number(_u.pagination.nextOffset||0):0;

if(!_1x.length||_1z<=offset){
_1s=false;
}else{
offset=_1z;
}

_1u+=1;
}

this.setData({
resultPagination:{
...this.data.resultPagination,
[_1c]:{
page:1,
pageSize:_1t&&_1t.pagination?_1t.pagination.returnedCount||0:0,
hasMore:false,
total:_1t&&_1t.pagination?_1t.pagination.total||0:0
}
}
});
this._scoreResultsLoadedKey=_1n;
this._scoreResultsLoadedAt=Date.now();
}catch(error){
if(requestIsCurrent())reportFailure(error);
}finally{
if(this.resultLoadToken===_1d){
this.setLoading('results',false);
}
}
},

async openTargetScoreRecords(e){
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return _0('forbidden');
const targetId=String(e.currentTarget.dataset.targetId||'').trim();
const _20=(this.data.scoreResultsView.overviewRows||[]).find((item)=>String(item.targetId||item.id)===targetId);
if(!_20|| !this.data.currentActivityId){
return;
}

const _21=this.loadTargetScoreRecords(targetId,_20);
const _i=revealResultDrill(this);
await _21;
if(this.data.targetRecordRows.length)positionResultDrill(this,_i,true);
},

retryTargetScoreRecords(){
const _20=this.data.selectedResultTarget;
if(!_20||this.data.targetRecordLoading|| !this.data.targetRecordError)return;
if(this.data.authorizationEnforced&& !this.data.canReadScoreResults)return _0('forbidden');
const targetId=String(_20.targetId||_20.id||'');
if(targetId&&this.data.currentActivityId)return this.loadTargetScoreRecords(targetId,_20);
},

async loadTargetScoreRecords(targetId,_20,options={}){
const _22=_7.getSnapshot();
const activityId=this.data.currentActivityId;
const _23={};
this.targetRecordLoadToken=_23;
const current=()=>{
const _y=this.data.selectedResultTarget||{};
return this._pageVisible!==false&&this.targetRecordLoadToken===_23&&String(_y.targetId||_y.id||'')===targetId
&&_7.isCurrent(_22)&&this.data.currentActivityId===activityId;
};
const fail=error=>{
this.setData({
targetRecordLoading:false,targetRecordRows:[],targetRecordError:scoreResultNotice(error)||_3.copy_6af651c0a8
});
if(options.afterRevoke)showRevokeRefreshError(error,_3.copy_6af651c0a8);
};
this.setData({
selectedResultTarget:Object.assign({},_20,{title:_4.targetScoresTitle(_20.name)}),
targetRecordRows:[],
targetRecordError:'',
targetRecordCountText:'',
targetRecordLoading:true
});

try{
const _u=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'targetRecords',
targetId
});

if(!current())return;
if(!_u||_u.status!=='success'|| !Array.isArray(_u.targetRecordRows)
||containsRevokedRecord(this,_u.targetRecordRows))return fail(_u);

const _h=resultGroupLabels(this,_u.targetRecordRows.map(item=>
item.scorerHistoricalAssignmentUnavailable?{}:{
name:item.scorerWorkGroup||item.workGroup,departmentName:item.scorerDepartment
}));
const _24=_u.targetRecordRows.map((item,index)=>{
const _25=item.status==='inactive'||item.excludedByRequireAll
?'inactive'
:item.status;
return{
...item,
submittedAtText:formatAuditTime(item.submittedAt,item.submittedAtReviewStatus),
status:_25,
canViewDetail:(_25==='completed'||_25==='inactive')&& !!item.recordId,
departmentText:item.scorerHistoricalAssignmentUnavailable
?_3.historicalAssignmentUnavailable
:(item.scorerDepartment||_3.copy_0fe86822a1),
identityText:item.scorerHistoricalAssignmentUnavailable
?''
:(item.scorerIdentityCategory||item.scorerIdentity||_3.copy_ad183b164d),
workGroupText:_h[index]||'',
statusClass:_25==='completed'
?'status-completed'
:(_25==='inactive'?'status-inactive':'status-pending'),
scoreTagClass:_25==='completed'
?'score-tag-completed'
:(_25==='inactive'?'score-tag-inactive':'score-tag-pending')
};
});

this.setData({
targetRecordLoading:false,
targetRecordCountText:String(_24.length),
targetRecordRows:_24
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

const _22=_7.getSnapshot();
const activityId=this.data.currentActivityId;

const _23={};
this.recordDetailLoadToken=_23;
const current=()=>this._pageVisible!==false&&this.recordDetailLoadToken===_23&&this.data.recordDetailPopupVisible
&&_7.isCurrent(_22)&&this.data.currentActivityId===activityId;
const showRecordDetailLoadError=error=>{
this.closeScoreRecordDetail();
appToast.showToast({title:scoreResultNotice(error)||_3.copy_0dce54533e,icon:'none'});
};
this.setData({
recordDetailPopupVisible:true,
recordDetail:null
});
try{
const _u=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'recordDetail',
recordId
});

if(!current())return;
const _26=_u&&_u.status==='success'&&_u.recordDetail;
if(!_26||String(_26.recordId||'')!==recordId|| !_26.scorer|| !_26.target
|| !Array.isArray(_26.templates)|| !_26.templates.length
||_26.templates.some(_27=> !_27|| !Array.isArray(_27.questions)|| !_27.questions.length)){
return showRecordDetailLoadError(_u);
}


const _d=this.data.targetRecordRows||[];
const row=_d.find(item=>item.recordId===recordId);
const _28=row&&row.scorerName&&_d.some(_29=>
_29.scorerKey!==row.scorerKey&&_29.scorerName===row.scorerName);
const recordDetail={
..._26,
scorerRole:_28?{department:row.departmentText,identity:row.identityText,workGroup:row.workGroupText}:null,
submittedAtText:formatAuditDetailTime(_26.submittedAt,_26.submittedAtReviewStatus),
templates:_26.templates.map((_27)=>({
..._27,
...scoreRecordSummary(_27,_5,_1.unknownRatio.fill.notScored),
questions:_27.questions.map((_2a)=>({
..._2a,
expandKey:`${_27.templateId}_${_2a.questionIndex}`,
hasScoreLabel:!!_2a.scoreLabel,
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
const _26=e.detail||{};
const _2b=e.currentTarget&&e.currentTarget.dataset||{};
const _2c=Number(_26.templateIndex===undefined?_2b.templateIndex:_26.templateIndex);
const _2d=Number(_26.questionIndex===undefined?_2b.questionIndex:_26.questionIndex);
const recordDetail=this.data.recordDetail;
if(!recordDetail|| !recordDetail.templates|| !recordDetail.templates[_2c]){
return;
}

const templates=recordDetail.templates.map((_27,_2e)=>{
if(_2e!==_2c){
return _27;
}
return{
..._27,
questions:(_27.questions||[]).map((_2a,_2f)=>{
if(_2f!==_2d){
return _2a;
}
return{
..._2a,
scoreLabelExpanded:!_2a.scoreLabelExpanded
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
const _1c=this.data.resultFilters.viewMode||'overview';

const _2g={
...this.data.scoreResultsRaw,
stats:{}
};

if(_1c==='overview'){
_2g.overviewRows=[];
}else if(_1c==='calculation'){
_2g.calculationRows=[];
}else if(_1c==='detail'){
_2g.detailRows=[];
}else if(_1c==='records'){
_2g.recordRows=[];
}else if(_1c==='completion'){
_2g.scorerCompletionRows=[];
_2g.completionBoards={
departments:[],
identities:[],
workGroups:[]
};
}

this.setData({
scoreResultsRaw:_2g,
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
[_1c]:{
page:0,
pageSize:0,
hasMore:true,
total:0
}
}
});
},

resultPeopleOptions(_u,key){
const _12=this.data.resultFilters;
const _1q=[_12.department,_12.identity,_12.workGroup].every(isAllValue);

if(_u&&(_1q|| !this._resultChoices)){
const _d=(_12.viewMode==='completion'?_u.scorerCompletionRows:_u.overviewRows)||[];
const options=_u.filterOptions||{};
const values=(names,field)=>Array.from(new Set((names||[]).concat(_d.map(row=>row[field]))
.filter(_2h=>typeof _2h==='string'&& !isAllValue(_2h))));
this._resultChoices={
key,
departments:values(options.departments,'department'),
identities:values(options.identities,'identity'),
groups:namedGroups(_d.filter(row=> !isAllValue(row.department)&& !isAllValue(row.workGroup)))
};
}
const _1l=this._resultChoices||{};
const names=(_2i,_2j)=>buildResultFilterOptions(_2i&&_2i.length?_2i.map(item=>item.name):_2j);
return{
departments:names(this.data.departmentList,_1l.departments),
identities:names(this.data.identityList,_1l.identities),
workGroups:this.buildWorkGroupFilterOptions()
};
},

buildWorkGroupFilterOptions(department=this.data.resultFilters.department){

const _2k=this.data.departmentList||[];
const _2l=new Map(_2k.map(item=>[item.id||item._id,item.name]));
const _2m=new Map(_2k.map(item=>[item.code,item.name]));
const names=new Set(_2k.map(item=>item.name));
const _d=[];
if(!_2k.length|| !(this.data.workGroupList||[]).length){
for(const group of(this._resultChoices||{}).groups||[]){
if(_2k.length&& !names.has(group.departmentName))continue;
if(!isAllValue(department)&&group.departmentName!==department)continue;
_d.push({department:group.departmentName,workGroup:group.label});
}
}
for(const item of this.data.workGroupList||[]){
const _2h=item.departmentId?_2l.get(item.departmentId)
:item.departmentCode?_2m.get(item.departmentCode):item.departmentName;
if(!names.has(_2h)||isAllValue(_2h)||isAllValue(item.name))continue;
if(!isAllValue(department)&&_2h!==department)continue;
_d.push({department:_2h,workGroup:item.name});
}
return[allWorkGroups(),...namedGroups(_d).map(({label,departmentName})=>({label,departmentName,value:label}))];
},

applyScoreResultFilters(){
const _12=this.data.resultFilters||emptyResultFilters();
const _2n=JSON.stringify([this.data.currentActivityId,_12]);
if(this._overviewFilterSignature&&this._overviewFilterSignature!==_2n){
this._overviewVisibleCount=50;
}
this._overviewFilterSignature=_2n;
if(!Number.isInteger(this._overviewVisibleCount)||this._overviewVisibleCount<50){
this._overviewVisibleCount=50;
}
const matches=(row)=>{
if(this.data.resultTargetKind==='object'&&_12.viewMode!=='completion')return(isAllValue(_12.groupName)||row.groupName===_12.groupName)&&(isAllValue(_12.sourceType)||(row.sourceType||'custom')===_12.sourceType);
if(!isAllValue(_12.department)&&row.department!==_12.department){
return false;
}
if(!isAllValue(_12.identity)&&row.identity!==_12.identity){
return false;
}
if(!isAllValue(_12.workGroup)&&(row.workGroup||'')!==_12.workGroup){
return false;
}
return true;
};

const sortRows=(_d,_2o)=>{
const _2p=[..._d];
const _2q=_12.sortMode;
_2p.sort((a,b)=>{
if(_2q==='name_asc'){
return String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
if(_2q==='department_asc'){
const _2r=String(a.department||'').localeCompare(String(b.department||''),'zh-CN');
return _2r||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
if(_2q==='workGroup_asc'){
const _2s=String(a.workGroup||'').localeCompare(String(b.workGroup||''),'zh-CN');
return _2s||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
}
return Number(b[_2o]||0)-Number(a[_2o]||0);
});
return _2p;
};

const raw=this.data.scoreResultsRaw;
const _2t=rankOverviewRows((raw.overviewRows||[]).filter(matches),_12.sortMode,raw.overviewComplete);
const _h=this.data.resultTargetKind==='object'?[]:resultGroupLabels(this,
_2t.map(row=>({name:row.workGroup,departmentName:row.department})));
const overviewRows=_2t.map((row,index)=>{
const _2u=Math.max(0,Math.floor(toNumber(row.expectedScorerCount,0)));
const _2v=Math.max(0,Math.floor(toNumber(row.submittedScorerCount,0)));
const _2w=_2u?Math.min(_2u,_2v):_2v;
const _2x=_2u?(_2w/_2u)*100:100;
const _2y=clampNumber(_2x,0,100);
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
workGroupLabel:_h[index]||'',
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
progressText:`${_2w}/${_2u}`,
progressPercentText:`${Math.round(_2y)}%`,
progressFillStyle:buildProgressFillStyle(_2y)
};
});
const calculationRows=sortRows((this.data.scoreResultsRaw.calculationRows||[]).filter(matches),'contributionScore');
const detailRows=sortRows((this.data.scoreResultsRaw.detailRows||[]).filter(matches),'weightedScore');
const recordRows=sortRows((this.data.scoreResultsRaw.recordRows||[]).filter(matches),'submittedAt');
const _2z=(this.data.scoreResultsRaw.completionBoards||{}).departments||[];
const _30=_2z.map((item)=>{
const _2y=item.memberCount
?clampNumber((item.completedCount/item.memberCount)*100,0,100)
:100;
return{
...item,
completionRate:Number(_2y.toFixed(2)),
completionText:`${item.completedCount}/${item.memberCount}`,
progressPercentText:`${Math.round(_2y)}%`,
progressFillStyle:buildProgressFillStyle(_2y),
scorerRows:undefined
};
}).sort((a,b)=>{
const _31=Number(b.completionRate||0)-Number(a.completionRate||0);
if(_31!==0)return _31;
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
departments:_30
}
}
});
},

loadMoreOverviewRows(){
const _d=this.data.scoreResultsView.overviewRows||[];
const _32=this.data.scoreResultsView.overviewVisibleRows||[];
if(_32.length>=_d.length)return;
this._overviewVisibleCount=Math.min(_d.length,_32.length+50);
this.setData({
resultOverviewRenderedCount:this._overviewVisibleCount,
'scoreResultsView.overviewVisibleRows':_d.slice(0,this._overviewVisibleCount)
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
const _33=_7.beginRequest(this,'departmentScorers');
const current=()=>this.data.selectedCompletionDepartment===groupName
&&this.data.currentActivityId===activityId&&_7.isRequestCurrent(this,_33);

this.setData({
selectedCompletionDepartment:groupName,
departmentScorerLoading:true,
departmentScorerRows:[]
});
const _i=revealResultDrill(this);

try{
const _u=await this.callCloud('getScoreResults',{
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

if(_u.status!=='success'){
appToast.showToast({title:scoreResultNotice(_u)||_3.copy_e52119b17e,icon:'none'});
this.setData({departmentScorerLoading:false});
return;
}

const _d=departmentScorerRows(this,_u.scorerCompletionRows||[],groupName);

this.setData({
departmentScorerRows:_d,
departmentScorerLoading:false
});
if(_d.length)positionResultDrill(this,_i,true);
}catch(error){
if(!current())return;
appToast.showToast({title:scoreResultNotice(error)||_3.copy_5b26233f5a,icon:'none'});
this.setData({departmentScorerLoading:false});
}
},

closeDepartmentScorers(){
_7.beginRequest(this,'departmentScorers');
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
const _33=_7.beginRequest(this,'scorerTargetPopup');
const current=()=>this.data.scorerTargetPopupVisible
&&this.data.currentActivityId===activityId&&_7.isRequestCurrent(this,_33);

const _34=(this.data.departmentScorerRows||[]).find((item)=>item.scorerKey===scorerKey);
const _35=_34?_34.scorerName:scorerKey;
const fail=(error,_c)=>{
if(!current())return;
this.closeScorerTargetPopup();
if(afterRevoke)showRevokeRefreshError(error,_3.copy_e52119b17e);
else appToast.showToast({title:scoreResultNotice(error)||_c,icon:'none'});
};

this.setData({
scorerTargetPopupVisible:true,
scorerTargetPopupTitle:localeFormat(_3.copy_abb0a3f46c,[_35]),
scorerTargetPopupLoading:true,
scorerTargetPopupRows:[]
});

try{
const _u=await this.callCloud('getScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
dataType:'scorerTargets',
scorerKey
});

if(!current())return;

if(!_u||_u.status!=='success'|| !Array.isArray(_u.scorerTargetRows)
||containsRevokedRecord(this,_u.scorerTargetRows)){
return fail(_u,_3.copy_e52119b17e);
}

const _36=_u.scorerTargetRows||[];
const _h=this.data.resultTargetKind==='object'?[]:resultGroupLabels(this,
_36.map(item=>item.targetHistoricalAssignmentUnavailable
?{}:{name:item.targetWorkGroup,departmentName:item.targetDepartment}));
const _d=_36.map((item,index)=>({
...item,
resultTags:this.data.resultTargetKind==='object'||item.targetHistoricalAssignmentUnavailable?[]:roleTags({
departmentName:item.targetDepartment,identityCategoryName:item.targetIdentityCategory||item.targetIdentity,
workGroupName:item.targetWorkGroup
}).map(tag=>tag.kind==='workGroup'?{...tag,text:_h[index]}:tag),
detailText:this.data.resultTargetKind==='object'?[item.targetGroupName||item.groupName,_1.sourceTypes[item.targetSourceType||item.sourceType]||_1.customObjects].filter(Boolean).join(' / '):item.targetHistoricalAssignmentUnavailable
?_3.historicalAssignmentUnavailable
:_3.copy_2b4df49497
}));

this.setData({
scorerTargetPopupRows:_d,
scorerTargetPopupLoading:false
});
return true;
}catch(error){
fail(error,_3.copy_f6a9d3621a);
}
},

closeScorerTargetPopup(){
_7.beginRequest(this,'scorerTargetPopup');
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
const _37={
groupName:this.data.resultObjectGroupOptions,sourceType:this.data.resultObjectSourceOptions,
department:this.data.resultFilterOptions.departments,
identity:this.data.resultFilterOptions.identities,
workGroup:this.data.resultFilterOptions.workGroups,
viewMode:(this.data.resultViewOptions||[]).map((item)=>item.label),
sortMode:(this.data.resultSortOptions||[]).map((item)=>item.label)
};
const _38=_37[field]||[];
const _39=_38[Number(value)]||_3.copy_31d4595959;

let _3a=_39;
if(field==='workGroup'){
const department=e.currentTarget.dataset.department;
if(department!==undefined&&department!==this.data.resultFilters.department)return;
const current=this.buildWorkGroupFilterOptions()[Number(value)];
if(!current||current.label!==_39.label||current.departmentName!==_39.departmentName){
return _0('changed');
}
_3a=_39.label;
}
if(field==='viewMode'){
_3a=(this.data.resultViewOptions[Number(value)]||{}).value||'overview';
this.setData({
resultViewLabel:(this.data.resultViewOptions[Number(value)]||{}).label||_3.copy_a6f7e5f124
});
}
if(field==='sortMode'){
_3a=(this.data.resultSortOptions[Number(value)]||{}).value||'score_desc';
this.setData({
resultSortLabel:(this.data.resultSortOptions[Number(value)]||{}).label||_3.copy_60c630a885
});
}

const _3b={
...this.data.resultFilters,
[field]:_3a
};

if(field==='viewMode'&&this.data.resultTargetKind==='object'){

if(_3a==='completion'){
_3b.groupName=_3b.sourceType=_3.copy_31d4595959;
}else{
_3b.department=_3b.identity=_3b.workGroup=_3.copy_31d4595959;
}
}
if(field==='department'&&_3a!==this.data.resultFilters.department){
_3b.workGroup=_3.copy_31d4595959;
}
if(field==='workGroup'&&_39.departmentName){
_3b.department=_39.departmentName;
}

const _3c=_3b.viewMode==='overview'
&&Object.keys(_3b).some(key=>_3b[key]!==this.data.resultFilters[key]);
this.setData({
...(_3c?{resultOverviewScrollTop:this.data.resultOverviewScrollTop?0:0.1}:{}),
resultFilters:_3b,
'resultFilterOptions.workGroups':this.buildWorkGroupFilterOptions(_3b.department)
});
if(field==='viewMode')this._resultDashboardKey='';
this.resetCurrentResultRows();
this.loadScoreResults({append:false});
},

exportScoreResultsUnified(e){
const _3d=e.currentTarget.dataset.report;
if(!this.data.currentActivityId){
appToast.showToast({title:_3.copy_4e36c10a9e,icon:'none'});
return;
}

const _33=_7.beginRequest(this,'scoreResultsExportChoice');
const activityId=this.data.currentActivityId;
appToast.showActionSheet({
itemList:[_3.copy_7ffcbc33aa,_3.copy_5503123f4c],
success:res=>{
if(!_7.isRequestCurrent(this,_33)||this.data.currentActivityId!==activityId)return;
const format=res.tapIndex===0?'csv':'excel';
this._doExportScoreResults(_3d,format);
}
});
},

async _doExportScoreResults(_3d,format){
if(this.data.authorizationEnforced&& !(_3d==='completion'?this.data.canExportScoreTasks:this.data.canExportScoreResults))return _0('forbidden');
const _33=_7.beginRequest(this,'scoreResultsExport:'+_3d);
const activityId=this.data.currentActivityId;
const current=()=>_7.isRequestCurrent(this,_33)&&this.data.currentActivityId===activityId;
this.setLoading('export_'+_3d,true);
try{
const _u=await this.callCloud('exportScoreResults',{
activityId,
timezone:this.data.systemConfig.timezone,
reportType:_3d,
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
if(_u.status==='too_large'){
appToast.showModal({
content:_1.exportTooLarge({
rowCount:Math.max(0,Math.floor(Number(_u.rowCount)||0)),
maxAllowed:Math.max(0,Math.floor(Number(_u.maxAllowed)||0))
}),
showCancel:false
});
return;
}
if(_u.status!=='success'|| !_u.fileContent|| !_u.fileName){
appToast.showToast({title:scoreResultNotice(_u,true)||_3.copy_2b61466286,icon:'none'});
return;
}

saveAndShareFile(_u.fileContent,_u.fileName,_u.extension||'csv');
}catch(error){
if(!current()||(error&&error.silent))return;
appToast.showToast({title:scoreResultNotice(error,true)||_3.copy_2b61466286,icon:'none'});
}finally{
if(_7.isRequestCurrent(this,_33))this.setLoading('export_'+_3d,false);
}
},

async refreshRevokedScore(id){
const _y=this.data.selectedResultTarget;
const targetId=_y&&String(_y.targetId||_y.id);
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
const _u=await this.loadScoreResults({nocache:true,afterRevoke:true});
if(!_u)return;
const _3e=this.data.selectedResultTarget;
if(targetId&&_3e&&String(_3e.targetId||_3e.id)===targetId){
const _20=this.data.scoreResultsView.overviewRows.find(row=>String(row.targetId||row.id)===targetId);
if(!_20)this.closeTargetScoreRecords();
else return this.loadTargetScoreRecords(targetId,_20,{afterRevoke:true});
}
if(department&&this.data.selectedCompletionDepartment===department){

const _3f=this.data.scoreResultsView.completionBoards.departments.find(row=>row.groupName===department);
const _g=(_u.scorerCompletionRows||[]).filter(row=>String(row.department||'').trim()===department);
if(!_3f||_g.length<_3f.memberCount){
this.closeDepartmentScorers();
if(_3f){
showRevokeRefreshError(null,_3.copy_5b26233f5a);
return;
}
return true;
}
const _d=departmentScorerRows(this,_g,department).sort((a,b)=>
b.pendingCount-a.pendingCount||String(a.scorerName).localeCompare(String(b.scorerName),'zh-CN'));
this.setData({departmentScorerRows:_d,departmentScorerLoading:false});
if(scorerKey&&this.data.scorerTargetPopupVisible&&this._currentScorerKey===scorerKey){
if(_d.some(row=>row.scorerKey===scorerKey))return this.loadScorerTargets(scorerKey,true);
this.closeScorerTargetPopup();
}
}
return true;
},

async revokeScoreRecord(e){
const _26=e.detail||{};
const _2b=e.currentTarget&&e.currentTarget.dataset||{};
const id=String(_26.id||_2b.id||'').trim();
const key='revoke_'+id;
if(!id||(this.data.loadingMap||{})[key])return;
if(!this.data.canRevokeScoreRecords)return _0('forbidden');
const activityId=this.data.currentActivityId;
const _33=_7.beginRequest(this,'scoreRecordRevoke');
const current=()=>this._pageVisible!==false&&this.data.activeTab==='results'
&&this.data.currentActivityId===activityId&&_7.isRequestCurrent(this,_33);
const viewing=()=>this.data.recordDetailPopupVisible&&this.data.recordDetail
&&this.data.recordDetail.recordId===id;
if(!current()|| !viewing())return;
this.setLoading(key,true);
let _3g=false;
try{
const _3h=await new Promise((_3i)=>{
appToast.showModal({
title:_3.copy_a000713b84,
content:_3.copy_7647264e2a,
confirmText:_3.copy_d6c748ac95,
cancelText:_3.copy_4b213fd88a,
success:(res)=>_3i(!!res.confirm),
fail:()=>_3i(false)
});
});
if(!_3h|| !current()|| !viewing())return;
if(!this.data.canRevokeScoreRecords)return _0('forbidden');
const _u=await this.callCloud('revokeScoreRecord',{recordId:id});
if(!current())return;
if(_u.status!=='success'){
appToast.showToast({title:_u.message||_3.copy_8351ecc192,icon:'none'});
return;
}
_3g=true;
const _3j=await this.refreshRevokedScore(id);
if(current()&&_3j)appToast.showToast({title:_3.copy_d08849e510,icon:'success'});
}catch(error){
if(!current()||error.silent)return;
if(_3g){
this.clearScoreResultsState(null,{keepFilters:true});
showRevokeRefreshError(error,_3.copy_c59ab1ce4a);
}else appToast.showToast({title:_3.copy_8351ecc192,icon:'none'});
}finally{
this.setLoading(key,false);
}
}
}
});
