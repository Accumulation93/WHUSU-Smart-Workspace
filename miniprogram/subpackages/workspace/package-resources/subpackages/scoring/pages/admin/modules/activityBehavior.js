const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../../../../locales/zh-CN/home').text;
const _2=require('../../../../../utils/pickerList');
const _3=require('../../../../../utils/workGroupScope');
const _4=require('../../../../../utils/actionFeedback');
const _5=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/activityBehavior');


const _6=require('../../../../../locales/zh-CN/scoringExtension');
const _7=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const _8=require('../../../../../../../../utils/orgSession');
const{createResultError}=require('../../../../../../../../utils/api');
const{emptyActivityForm}=_7;
const _9=require('../../../../../../../../locales/zh-CN/personnelPicker');


function resetActivityRules(_a){
_8.beginRequest(_a,'ruleList');

_8.beginRequest(_a,'ruleSave');
_8.beginRequest(_a,'saveRuleCategory');
_8.beginRequest(_a,'batchSaveRules');
_a._rulePickerRequest=null;
_a._ruleCriterion=null;
_a._scoringEditorNavigationRevision=(_a._scoringEditorNavigationRevision||0)+1;
const all=_9.all;
return{
'loadingMap.rules':false,
ruleForm:_7.emptyRuleForm(true),rulesLoadedFor:'',ruleActivityUnknownRatioMaxPercent:'',
ruleList:[],ruleListView:[],selectedRuleIds:[],selectedRuleIdMap:{},visibleRuleAllSelected:false,
ruleFilters:{department:all,identity:all},ruleFilterOptions:{departments:[all],identities:[all]},
objectiveReady:false,objectiveCategories:[],objectiveByRule:{},
ruleScorerPicker:false,rulePickingTarget:false,ruleScorerOptions:[],ruleScorerValue:[],
ruleObjectPicker:false,ruleObjectOptions:[],ruleObjectValue:[],ruleObjectFilters:null,ruleCriterionTitle:'',
ruleTemplateList:[],ruleWorkGroups:[],ruleNatureList:[],ruleAssignments:[],ruleObjects:[],
ruleNatureNameMap:{},ruleScorerNatureOptions:[],ruleTargetNatureOptions:[],
ruleScorerIdentities:[],ruleTargetIdentities:[],ruleScorerCount:'',ruleTargetCount:'',
ruleObjectNames:[],ruleObjectNameMap:{},ruleObjectDepartmentMap:{},ruleGroupSummary:'',
ruleTargetPeople:[],ruleScorerPeople:[],ruleScorerRows:[],ruleTargetRows:[],ruleTargetSummaries:[],
clauseTemplateInlineEditIndex:-1,templateConfigScrollTop:0
};
}

function sourceOptions(_b,_c,_d){
const _e=_c.map(row=>({...row,id:row.sourceId}));
if(_b!=='hr.workGroups')return{activitySourceObjects:_e,activitySourceFilters:null};
const _f=_2((_d||{}).departments);
const _g=new Map(_f.map(_h=>[_h.id,_h.name]));
const _i=new Map(_2((_d||{}).workGroups).map(_h=>[_h.id,_h.departmentId]));
const _j=new Set();

for(const row of _e){
const _k=_i.get(row.sourceId);
if(!_g.has(_k))continue;
row.departmentId=_k;
row.departmentName=_g.get(_k);
_j.add(_k);
}
const _l=_f.filter(_h=>_j.has(_h.id));
return{
activitySourceObjects:_e,
activitySourceFilters:_l.length?[{key:'departmentId',label:_9.department,options:_l}]:[]
};
}

function visibilityPerson(row){
const _m={assignmentNatureLabel:row.assignmentNatureLabel||row.assignmentNatureName||row.natureName||'',identityCategory:row.identityCategoryName||row.identityCategory||row.identity||'',department:row.departmentName||row.department||'',workGroup:row.workGroupName||row.workGroup||''};
const _n=_m.identityCategory||_m.department||_m.workGroup;
return Object.assign({},row,{positions:_n?[_m]:[],positionNotice:_n?'':_6.unavailableAssignmentHelp});
}

function pickerIssue(_a,_o){
const _p=_a.data;
const _q=_p.activityForm;
if(_a._pageVisible===false||(_p.activeTab&&_p.activeTab!=='activities')
||(_p.loadingMap||{}).saveActivity)return'stale';
if(!_q||(_o?_q.targetKind!=='object':(_q.visibility||{}).mode!=='specified'))return'changed';
if(_p.authorizationEnforced&& !(_p.actionCapabilities||{})[_q.id?'scoring.activities.update':'scoring.activities.create'])return'forbidden';
return'';
}


function beginActivityPicker(_a,_o){
const _r=pickerIssue(_a,_o);
if(_r){
if(_r!=='stale')_4(_r);
return null;
}
if(_a._activityPicker)_a.setData(_a.activityPickerReset());
const _s=_8.beginRequest(_a,'activityPicker');
const _t=_a._activityDraftRevision;
const id=_a.data.activityForm.id;
const current=()=>_a._activityPicker===current&&_8.isRequestCurrent(_a,_s)
&&_t===_a._activityDraftRevision&& !pickerIssue(_a,_o)&&id===_a.data.activityForm.id;
_a._activityPicker=current;
return current;
}

module.exports=Behavior({
data:{activityObjectExpandedIndex:-1,scoringExtension:_6,activityKindOptions:[_6.person,_6.object],activityVisibilityOptions:[_6.visibilityAll,_6.visibilityRestricted],activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,activityVisibilityPicker:false,activityVisibilityValue:[],activitySourcePicker:false,activitySourceLoading:false,activitySourceTypes:[],activitySourceTypeIndex:0,activitySourceObjects:[],activitySourceFilters:null,activitySourceValue:[],activityCandidates:[],activityVisiblePeople:[]},
methods:{
onActivityPanelAction(e){
const value=e.detail||{};
const _u={currentTarget:{dataset:value.dataset||{}},detail:value.detail||{}};
switch(value.name){
case'onActivityFieldInput':return this.onActivityFieldInput(_u);
case'onActivityDateChange':return this.onActivityDateChange(_u);
case'onActivityKind':return this.onActivityKind(_u);
case'loadActivitySourceTypes':return this.loadActivitySourceTypes(_u);
case'loadActivitySourceObjects':return this.loadActivitySourceObjects(_u);
case'onActivityObjectInput':return this.onActivityObjectInput(_u);
case'removeActivityObject':return this.removeActivityObject(_u);
case'toggleActivityObjectEditor':return this.toggleActivityObjectEditor(_u);
case'addActivityObject':return this.addActivityObject(_u);
case'onActivityVisibilityMode':return this.onActivityVisibilityMode(_u);
case'openActivityVisibility':return this.openActivityVisibility(_u);
case'loadActivityVisibilityDictionaries':return this.loadActivityVisibilityDictionaries(_u);
case'addActivityVisibilityGroup':return this.addActivityVisibilityGroup(_u);
case'removeActivityVisibilityGroup':return this.removeActivityVisibilityGroup(_u);
case'toggleActivityVisibilityCondition':return this.toggleActivityVisibilityCondition(_u);
case'saveActivity':return this.saveActivity(_u);
case'startCreateActivity':return this.startCreateActivity(_u);
case'setCurrentActivity':return this.setCurrentActivity(_u);
case'editActivity':return this.editActivity(_u);
case'toggleActivityPause':return this.toggleActivityPause(_u);
case'deleteActivity':return this.deleteActivity(_u);
default:return;
}
},
async selectManagedActivity(e){
const id=e.detail.activityId;if(!id||id===this.data.currentActivityId||this.data.objectiveBusy||(this.data.loadingMap||{}).activities||(this.scoringOperationPending&&this.scoringOperationPending()))return;
const _v=this.data.activityList.find(row=>row.id===id);if(!_v)return;
const _w=this.data.currentActivityId;
const _x=this.data.ruleForm||{};
if(_x.id||_x.scorerDepartmentId||_x.isRuleClauseEditorVisible||(_x.scorerAssignmentIds||[]).length
||_x.allowSelfAssessment===false||_x.scorerUnknownRatioMaxPercent
||Object.values(_x.scorerCriteria||{}).some(value=>value!==null)||(_x.clauses||[]).length){
const _s=_8.beginRequest(this,'switchManagedActivity');
const _y=await new Promise(_z=>_0.showModal({
title:_6.switchActivityTitle,content:_6.switchActivityConfirm,
success:_z,fail:()=>_z({confirm:false})
}));
if(!_y.confirm|| !_8.isRequestCurrent(this,_s)||this.data.currentActivityId!==_w
||this.data.ruleForm!==_x|| !this.data.activityList.includes(_v))return;
}
this.setData({
activityObjectExpandedIndex:-1,currentActivityId:id,currentActivityName:_v.name,
currentActivityTargetKind:_v.targetKind||'person',currentActivityObjects:_v.objects||[],
...resetActivityRules(this)
});
if(typeof this.clearScoreResultsState==='function')this.clearScoreResultsState();
if(this.data.activeTab==='rules')await this.loadRuleList();
if(this.data.activeTab==='results')await this.loadScoreResults();
},
activityPickerReset(){
this._activityPicker=null;
return{
activityVisibilityPicker:false,activityVisibilityValue:[],activityCandidates:[],
activitySourcePicker:false,activitySourceValue:[],activitySourceObjects:[],activitySourceFilters:null,
activitySourceLoading:false
};
},
onActivityKind(e){
if((this.data.loadingMap||{}).saveActivity)return;
this.setData({...this.activityPickerReset(),'activityForm.targetKind':Number(e.detail.value)===1?'object':'person'});
},
addActivityObject(){if(!(this.data.loadingMap||{}).saveActivity)this.setData({activityObjectExpandedIndex:(this.data.activityForm.objects||[]).length,'activityForm.objects':(this.data.activityForm.objects||[]).concat({name:'',description:'',groupName:''})});},
toggleActivityObjectEditor(e){if((this.data.loadingMap||{}).saveActivity)return;const index=Number(e.currentTarget.dataset.index);if(!(this.data.activityForm.objects||[])[index])return;this.setData({activityObjectExpandedIndex:this.data.activityObjectExpandedIndex===index?-1:index});},
onActivityObjectInput(e){const{index,field}=e.currentTarget.dataset;if(!['name','description','groupName'].includes(field)||(this.data.loadingMap||{}).saveActivity)return;this.setData({['activityForm.objects['+Number(index)+'].'+field]:e.detail.value});},
removeActivityObject(e){const index=Number(e.currentTarget.dataset.index),_q=this.data.activityForm;if((this.data.loadingMap||{}).saveActivity)return;_0.showModal({title:_6.deleteObject,content:_6.objectDeleteConfirm,success:result=>{if(result.confirm&&this.data.activityForm===_q&& !(this.data.loadingMap||{}).saveActivity)this.setData({activityObjectExpandedIndex:this.data.activityObjectExpandedIndex===index?-1:this.data.activityObjectExpandedIndex>index?this.data.activityObjectExpandedIndex-1:this.data.activityObjectExpandedIndex,'activityForm.objects':_q.objects.filter((_,i)=>i!==index)});}});},
onActivityVisibilityMode(e){
if((this.data.loadingMap||{}).saveActivity)return;
const mode=Number(e.detail.value)===1?'specified':'all';
this.setData({...this.activityPickerReset(),'activityForm.visibility':{
assignmentIds:[],conditionGroups:[],...this.data.activityForm.visibility,mode
}});
if(mode==='specified')this.loadActivityVisibilityDictionaries();
},
async loadActivityVisibilityDictionaries(){
const _s=_8.beginRequest(this,'activityVisibilityDictionaries'),_t=this._activityDraftRevision;
this.setData({activityVisibilityLoading:true,activityVisibilityFailed:false});
try{
const result=await this.callCloud('getScoreActivityCandidates',{activityId:this.data.activityForm.id||undefined});
if(!_8.isRequestCurrent(this,_s)||_t!==this._activityDraftRevision)return;
if(result.status!=='success'||!result.dictionaries)throw new Error();
this.setData({activityVisibilityDictionaries:result.dictionaries,activityVisibilityLoading:false});
}catch(_){if(_8.isRequestCurrent(this,_s)&&_t===this._activityDraftRevision)this.setData({activityVisibilityLoading:false,activityVisibilityFailed:true});}
},
addActivityVisibilityGroup(){
if((this.data.loadingMap||{}).saveActivity)return;
const _10=(this.data.activityForm.visibility.conditionGroups||[]).concat({natureIds:[],departmentIds:[],identityCategoryIds:[],workGroupIds:[]});
this.setData({'activityForm.visibility.conditionGroups':_10});
this.loadActivityVisibilityDictionaries();
},
removeActivityVisibilityGroup(e){
if((this.data.loadingMap||{}).saveActivity)return;
this.setData({'activityForm.visibility.conditionGroups':(this.data.activityForm.visibility.conditionGroups||[]).filter((_,index)=>index!==Number(e.currentTarget.dataset.index))});
},
toggleActivityVisibilityCondition(e){
const editable=()=>{
const _p=this.data;
if(this._pageVisible===false||(_p.loadingMap||{}).saveActivity||_p.activityVisibilityLoading||_p.activityVisibilityFailed)return false;
if(!_p.activityForm|| !_p.activityForm.visibility||_p.activityForm.visibility.mode==='all')return false;
if(_p.authorizationEnforced)return!!(_p.actionCapabilities||{})[_p.activityForm.id?'scoring.activities.update':'scoring.activities.create'];
return _p.isSuperAdmin|| !!((_p.user||{}).permissions||{})['scoring.activities'];
};
if(!editable())return;
const{index,key,id}=e.currentTarget.dataset;
if(!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].includes(key))return;
const _11=this.data.activityForm.visibility;
const _o=_11.conditionGroups;
const _12=_2(_o);
const _13=_12[Number(index)];
if(!_13)return;
const _14=_2(_13[key]);
if(_13[key]!=null&& !Array.isArray(_13[key])&&Object.keys(_13[key]).length!==_14.length)return _4('changed');
const _d=this.data.activityVisibilityDictionaries||{};
const _15=_2(_d.workGroups);
const _16=_14.includes(id);
if(!_16){
const _17=key==='workGroupIds'?_15.find(_h=>_h.id===id):null;
if(key==='workGroupIds'&&(!_17|| !_3.allowed(_13.departmentIds,_17)))return _4('changed');
if(key==='departmentIds'&& !_2(_d.departments).some(_h=>_h.id===id))return _4('changed');
}
const _v=_16?_14.filter(value=>value!==id):_14.concat(id);
const commit=_18=>{
if(!editable()||this.data.activityForm.visibility!==_11||_11.conditionGroups!==_o||
this.data.activityVisibilityDictionaries!==_d)return;
const _10=_12.slice();
_10[Number(index)]={..._13,[key]:_v};
if(key==='departmentIds'&&_18!==_13.workGroupIds)_10[Number(index)].workGroupIds=_18;
this.setData({'activityForm.visibility.conditionGroups':_10});
};
if(key==='departmentIds'){
const _19=_3.scopeDirectory(_d);
return _3.reconcile(_v,_13.workGroupIds,_19.workGroups,commit,_19.departments);
}
commit();
},
async openActivityVisibility(){
const current=beginActivityPicker(this,false);
if(!current)return;
const id=this.data.activityForm.id;
try{
const result=await this.callCloud('getScoreActivityCandidates',{activityId:id||undefined});
if(!current())return;
if(!result||result.status!=='success'|| !Array.isArray(result.assignments))throw new Error();
this.setData({
activityCandidates:result.assignments,
activityVisibilityValue:(this.data.activityForm.visibility.assignmentIds||[]).slice(),
activityVisibilityPicker:true
});
}catch(error){
if(current())_0.showModal({title:_6.visibility,content:_6.visibilityLoadFailed,showCancel:false});
}
},
closeActivityVisibility(){this.setData(this.activityPickerReset());},
confirmActivityVisibility(e){
if(!this.data.activityVisibilityPicker|| !this._activityPicker|| !this._activityPicker())return;
this.setData({
...this.activityPickerReset(),
'activityForm.visibility':{...this.data.activityForm.visibility,assignmentIds:e.detail.items.map(row=>row.assignmentId)},
activityVisiblePeople:e.detail.items.map(visibilityPerson)
});
},
async loadActivitySourceTypes(){
if(this.data.activitySourceLoading)return;
const current=beginActivityPicker(this,true);
if(!current)return;
const id=this.data.activityForm.id;
this.setData({activitySourceLoading:true});
try{const result=await this.callCloud('getScoreObjectCandidates',{activityId:id||undefined});
if(!current())return;
if(result.status!=='success')throw new Error();
const _1a=(result.types||[]).map(value=>({value,label:_6.sourceTypes[value]}));
this.setData({activitySourceTypes:_1a,activitySourceTypeIndex:0});
if(!_1a.length)_0.showToast({title:_6.noSourceTypes,icon:'none'});
}catch(error){if(current())_0.showModal({title:_6.systemObjects,content:_6.sourceLoadFailed,showCancel:false});}
finally{if(this._activityPicker===current){this._activityPicker=null;this.setData({activitySourceLoading:false});}}
},
async loadActivitySourceObjects(e){
if(this.data.activitySourceLoading)return;
const current=beginActivityPicker(this,true);
if(!current)return;
const index=Number(e.detail.value),_b=this.data.activitySourceTypes[index];
if(!_b){
this._activityPicker=null;
return _4('changed');
}
const id=this.data.activityForm.id;
this.setData({activitySourceLoading:true,activitySourceTypeIndex:index});
try{let after='',_c=[];do{const result=await this.callCloud('getScoreObjectCandidates',{activityId:id||undefined,sourceType:_b.value,after});
if(!current())return;
if(result.status!=='success'||(result.hasMore&&(!result.nextAfter||result.nextAfter===after)))throw new Error();
_c=_c.concat(result.items||[]);after=result.hasMore?result.nextAfter:'';
}while(after);
if(_b.value==='hr.workGroups'&&_c.length&& !(this.data.activityVisibilityDictionaries||{}).workGroups){
await this.loadActivityVisibilityDictionaries();
if(!current())return;
}
this.setData({...sourceOptions(_b.value,_c,this.data.activityVisibilityDictionaries),
activitySourceValue:[],activitySourcePicker:true});
}catch(error){if(current())_0.showModal({title:_6.systemObjects,content:_6.sourceLoadFailed,showCancel:false});}
finally{if(this._activityPicker===current)this.setData({activitySourceLoading:false});}
},
closeActivitySourcePicker(){this.setData(this.activityPickerReset());},
confirmActivitySourcePicker(e){
if(!this.data.activitySourcePicker|| !this._activityPicker|| !this._activityPicker())return;
const _1b=this.data.activityForm.objects||[],ids=e.detail.ids||[];
const _1c=this.data.activitySourceObjects.filter(row=>ids.indexOf(row.id)>=0&&!_1b.some(old=>old.sourceType===row.sourceType&&old.sourceId===row.sourceId)).map(row=>({sourceType:row.sourceType,sourceId:row.sourceId,name:row.name,groupName:'',description:''}));
this.setData({...this.activityPickerReset(),activityObjectExpandedIndex:-1,'activityForm.objects':_1b.concat(_1c)});
},
async loadActivityList(){
const _s=_8.beginRequest(this,'adminActivities');
this.setLoading('activities',true);
try{
const{activeTab,canReadScoreTasks,canReadScoreResults}=this.data;
let purpose=['rules','results','templates'].includes(activeTab)?activeTab:'activities';

if(purpose==='results'&&canReadScoreTasks&& !canReadScoreResults)purpose='tasks';
const result=purpose==='activities'
?await this.callCloud('listScoreActivities',{})
:await this.callCloud('listAccessibleScoreActivities',{purpose});
if(!_8.isRequestCurrent(this,_s))return;
if(!result||result.status!=='success'|| !Array.isArray(result.list)){
const error=createResultError(result,_5.copy_8b63ce8619);
error.status=result&&result.status?result.status:'error';
throw error;
}
const _1d=this.data.currentActivityId
||(this.data.activityListNotice&&this._rulesBeforeDirectoryFailure);
const _1e=result.list.find(_h=>_h.id===_1d)||result.list.find(_h=>_h.isCurrent)||result.list[0]||{};

this._rulesBeforeDirectoryFailure='';
this.setData({
...(_1d&&_1d!==_1e.id?resetActivityRules(this):{}),
activityList:result.list,
activityListNotice:purpose==='activities'&& !result.list.length?_1.noActivity:'',
currentActivityId:_1e.id||'',defaultActivityId:result.currentActivityId||'',
currentActivityName:_1e.name||'',currentActivityTargetKind:_1e.targetKind||'person',currentActivityObjects:_1e.objects||[]
});

const _1f=_1d&&_1d!==_1e.id;
if((!_1e.id||_1f)&&typeof this.clearScoreResultsState==='function'){
this.clearScoreResultsState();
}
}catch(error){
if(!_8.isRequestCurrent(this,_s)||(error&&error.silent))return;
if(this.data.currentActivityId)this._rulesBeforeDirectoryFailure=this.data.currentActivityId;
this.setData({activityList:[],activityListNotice:_5.copy_8b63ce8619,currentActivityId:'',currentActivityName:''});
if(typeof this.clearScoreResultsState==='function')this.clearScoreResultsState();
_0.showToast({
title:_5.copy_8b63ce8619,
icon:'none'
});
}finally{
if(_8.isRequestCurrent(this,_s))this.setLoading('activities',false);
}
},

onActivityFieldInput(e){
if((this.data.loadingMap||{}).saveActivity)return;
const{field}=e.currentTarget.dataset;
const _1g=e.detail.value;
const value=field==='description'?_1g:_1g.trim();
this.setData({
activityForm:{
...this.data.activityForm,
[field]:value
}
});
},

onActivityDateChange(e){
if((this.data.loadingMap||{}).saveActivity)return;
const{field}=e.currentTarget.dataset;
const value=e.detail.value;
this.setData({
activityForm:{
...this.data.activityForm,
[field]:value
}
});
},

resetActivityForm(){
this._activityDraftRevision=(this._activityDraftRevision||0)+1;
this.setData({
...this.activityPickerReset(),activitySourceTypes:[],activitySourceTypeIndex:0,
activityObjectExpandedIndex:-1,activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,activityForm:emptyActivityForm(),activityVisiblePeople:[]
});
},

async editActivity(e){
const index=Number(e.currentTarget.dataset.index);
if((this.data.loadingMap||{}).saveActivity)return;
const _h=this.data.activityList[index];
if(!_h){
return _4('changed');
}

const _t=(this._activityDraftRevision||0)+1;
this._activityDraftRevision=_t;
this.setData({
...this.activityPickerReset(),activitySourceTypes:[],activitySourceTypeIndex:0,
activityObjectExpandedIndex:-1,activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,
activityForm:{
id:_h.id,
hadObjects:_h.targetKind==='object'&&(_h.objects||[]).length>0,
name:_h.name,
description:_h.description||'',
startDate:_h.startDate||'',
endDate:_h.endDate||'',
targetKind:_h.targetKind||'person',objects:JSON.parse(JSON.stringify(_h.objects||[])),visibility:JSON.parse(JSON.stringify(_h.visibility||{mode:'all',assignmentIds:[]}))
},
activeTab:'activities',activityVisiblePeople:((_h.visibility||{}).assignmentIds||[]).map(id=>visibilityPerson({assignmentId:id,name:_6.unavailableAssignment}))
});
revealScoringEditor(this,'#scoring-activity-editor','#scoring-activity-panel');
if((_h.visibility||{}).mode==='specified'||(_h.objects||[]).some(row=>row.sourceType==='hr.workGroups')){
this.loadActivityVisibilityDictionaries();
}
if(!((_h.visibility||{}).assignmentIds||[]).length)return;
const _s=_8.beginRequest(this,'activityVisibilitySummary');
try{
const result=await this.callCloud('getScoreActivityCandidates',{activityId:_h.id});
if(!_8.isRequestCurrent(this,_s)||this._activityDraftRevision!==_t||this.data.activityForm.id!==_h.id)return;
if(!result||result.status!=='success'|| !Array.isArray(result.assignments)){
return _0.showModal({content:_6.visibilityLoadFailed,showCancel:false});
}
const ids=(this.data.activityForm.visibility||{}).assignmentIds||[];
const _1h=ids.map(id=>visibilityPerson(result.assignments.find(row=>row.assignmentId===id)||{assignmentId:id,name:_6.unavailableAssignment}));
this.setData({activityVisiblePeople:_1h});
}catch(error){

if(!_8.isRequestCurrent(this,_s)||this._activityDraftRevision!==_t
||this.data.activityForm.id!==_h.id||(error&&error.silent))return;
_0.showModal({content:_6.visibilityLoadFailed,showCancel:false});
}
},

startCreateActivity(){
if((this.data.loadingMap||{}).saveActivity)return;
this.resetActivityForm();
this.setData({activeTab:'activities'});
revealScoringEditor(this,'#scoring-activity-editor','#scoring-activity-panel');
},

async saveActivity(){
if(this._pageVisible===false||this.data.activitySourceLoading||(this.data.loadingMap||{}).saveActivity
||this.data.activitySourcePicker||this.data.activityVisibilityPicker)return;
if(this._activityPicker)this.setData(this.activityPickerReset());
const _q=this.data.activityForm;
const targetKind=_q.targetKind||'person';
const _1i=_q.objects||[];
if(targetKind==='person'&&_q.id&&_1i.some(row=>row.id||row.objectId)){
_0.showModal({title:_6.targetKind,content:_6.removeObjectsBeforePerson,showCancel:false});
return;
}
const _10=(_q.visibility||{}).conditionGroups||[];
const _1j=_10.findIndex(_13=>!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].some(key=>(_13[key]||[]).length));
if((_q.visibility||{}).mode==='specified'&&_1j>=0){_0.showModal({title:_6.visibility,content:_6.visibilityGroups.emptyGroupError.replace('{index}',String(_1j+1)),showCancel:false});return;}
if(!_q.name){
_0.showToast({
title:_5.copy_e394895492,
icon:'none'
});
return;
}

const _1k={request:_8.beginRequest(this,'activitySave'),id:_q.id,revision:this._activityDraftRevision};
this._activitySave=_1k;
this.setLoading('saveActivity',true);
try{
const{id,name,description,startDate,endDate}=_q;
const _1l={id,name,description,startDate,endDate,targetKind,
visibility:_q.visibility&&_q.visibility.mode==='specified'?_q.visibility:{mode:'all',assignmentIds:[],conditionGroups:[]},
locationPolicy:{enabled:false}};

if(targetKind==='object')_1l.objects=_1i;
else if(!id||_q.hadObjects)_1l.objects=[];
_1k.result=await this.callCloud('saveScoreActivity',_1l,{activityReceipt:_1k});
}catch(error){
_1k.failure=error&&error.silent?'cancelled'
:error&&(error.status==='forbidden'||error.statusCode===403)?'forbidden':'unknown';
}
if(this._activitySave!==_1k)return;
return this.finishActivitySave();
},

resumeActivitySave(){
const _1k=this._activitySave;
if(!_1k|| !this._pageVisible|| !this.data.hasPermission|| !_8.isCurrent(_1k.request.snapshot))return;
_1k.request=_8.beginRequest(this,'activitySave');
return this.finishActivitySave();
},
async finishActivitySave(){
const _1k=this._activitySave;
if(!_1k||(!_1k.failure&& !Object.prototype.hasOwnProperty.call(_1k,'result'))||this._pageVisible===false
|| !_8.isRequestCurrent(this,_1k.request))return;
this._activitySave=null;
this.setLoading('saveActivity',false);
if(_1k.revision!==this._activityDraftRevision||_1k.id!==this.data.activityForm.id)return;
const{result}=_1k;
const _j= !this.data.activeTab||this.data.activeTab==='activities';
if(result&&result.status==='success'){
this.resetActivityForm();
if(!_j)return;
await this.loadActivityList();
if(_8.isRequestCurrent(this,_1k.request)&&this._pageVisible!==false){
_0.showToast({title:_5.copy_111cdb08d2,icon:'success'});
}
return;
}
if(!_j||_1k.failure==='cancelled')return;
if(_1k.failure)return _4(_1k.failure);
if(!result|| !result.status)return _4('unknown');
if(result.status==='scoring_activity_kind_locked'){
_0.showModal({title:_6.targetKind,content:_6.errors.targetKindLocked,showCancel:false});
return;
}
_0.showModal({content:result.message||_5.copy_215e3c57da,showCancel:false});
},

setCurrentActivity(e){
const{id}=e.currentTarget.dataset;
if(!id||id===this.data.defaultActivityId){
return;
}

_0.showModal({
title:_5.copy_55a98e5fa5,
content:_5.copy_02d6607d13,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const result=await this.callCloud('setCurrentScoreActivity',{id});
if(result.status!=='success'){
_0.showToast({
title:result.message||_5.copy_78ad9dc82c,
icon:'none'
});
return;
}

await this.loadActivityList();
await this.loadRuleList();
if(this.data.activeTab==='results'){
await this.loadScoreResults();
}
}catch(error){
_0.showToast({
title:_5.copy_78ad9dc82c,
icon:'none'
});
}
}
});
},

async toggleActivityPause(e){
const{id}=e.currentTarget.dataset;
if(!id)return;

try{
const result=await this.callCloud('toggleActivityPause',{id});
if(result.status!=='success'){
_0.showToast({title:result.message||_5.copy_0531ed9e78,icon:'none'});
return;
}
await this.loadActivityList();
_0.showToast({title:result.message||_5.copy_2220286f1c,icon:'success'});
}catch(error){
_0.showToast({title:_5.copy_0531ed9e78,icon:'none'});
}
},

deleteActivity(e){
const{id}=e.currentTarget.dataset;
_0.showModal({
title:_5.copy_8dbc945bf2,
content:_5.copy_1d38f8a471,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const result=await this.callCloud('deleteScoreActivity',{id});
if(result.status!=='success'){
_0.showToast({
title:result.message||_5.copy_076bb5d383,
icon:'none'
});
return;
}

await this.loadActivityList();
await this.loadRuleList();
if(this.data.activeTab==='results'){
await this.loadScoreResults();
}
_0.showToast({
title:_5.copy_2e234dd2db,
icon:'success'
});
}catch(error){
_0.showToast({
title:_5.copy_076bb5d383,
icon:'none'
});
}
}
});
}
}
});
