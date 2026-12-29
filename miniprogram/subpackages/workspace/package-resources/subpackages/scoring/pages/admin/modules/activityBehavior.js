const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../../../../locales/zh-CN/home').text;
const _1=require('../../../../../utils/pickerList');
const _2=require('../../../../../utils/workGroupScope');
const _3=require('../../../../../utils/actionFeedback');
const _4=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/activityBehavior');


const _5=require('../../../../../locales/zh-CN/scoringExtension');
const _6=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const _7=require('../../../../../../../../utils/orgSession');
const{createResultError}=require('../../../../../../../../utils/api');
const{emptyActivityForm}=_6;
const _8=require('../../../../../../../../locales/zh-CN/personnelPicker');


function resetActivityRules(_9){
_7.beginRequest(_9,'ruleList');

_7.beginRequest(_9,'ruleSave');
_7.beginRequest(_9,'saveRuleCategory');
_7.beginRequest(_9,'batchSaveRules');
_9._rulePickerRequest=null;
_9._ruleCriterion=null;
_9._scoringEditorNavigationRevision=(_9._scoringEditorNavigationRevision||0)+1;
const all=_8.all;
return{
'loadingMap.rules':false,
ruleForm:_6.emptyRuleForm(true),rulesLoadedFor:'',ruleActivityUnknownRatioMaxPercent:'',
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

function sourceOptions(_a,_b,_c){
const _d=_b.map(row=>({...row,id:row.sourceId}));
if(_a!=='hr.workGroups')return{activitySourceObjects:_d,activitySourceFilters:null};
const _e=_1((_c||{}).departments);
const _f=new Map(_e.map(_g=>[_g.id,_g.name]));
const _h=new Map(_1((_c||{}).workGroups).map(_g=>[_g.id,_g.departmentId]));
const _i=new Set();

for(const row of _d){
const _j=_h.get(row.sourceId);
if(!_f.has(_j))continue;
row.departmentId=_j;
row.departmentName=_f.get(_j);
_i.add(_j);
}
const _k=_e.filter(_g=>_i.has(_g.id));
return{
activitySourceObjects:_d,
activitySourceFilters:_k.length?[{key:'departmentId',label:_8.department,options:_k}]:[]
};
}

function visibilityPerson(row){
const _l={assignmentNatureLabel:row.assignmentNatureLabel||row.assignmentNatureName||row.natureName||'',identityCategory:row.identityCategoryName||row.identityCategory||row.identity||'',department:row.departmentName||row.department||'',workGroup:row.workGroupName||row.workGroup||''};
const _m=_l.identityCategory||_l.department||_l.workGroup;
return Object.assign({},row,{positions:_m?[_l]:[],positionNotice:_m?'':_5.unavailableAssignmentHelp});
}

function pickerIssue(_9,_n){
const _o=_9.data;
const _p=_o.activityForm;
if(_9._pageVisible===false||(_o.activeTab&&_o.activeTab!=='activities')
||(_o.loadingMap||{}).saveActivity)return'stale';
if(!_p||(_n?_p.targetKind!=='object':(_p.visibility||{}).mode!=='specified'))return'changed';
if(_o.authorizationEnforced&& !(_o.actionCapabilities||{})[_p.id?'scoring.activities.update':'scoring.activities.create'])return'forbidden';
return'';
}


function beginActivityPicker(_9,_n){
const _q=pickerIssue(_9,_n);
if(_q){
if(_q!=='stale')_3(_q);
return null;
}
if(_9._activityPicker)_9.setData(_9.activityPickerReset());
const _r=_7.beginRequest(_9,'activityPicker');
const _s=_9._activityDraftRevision;
const id=_9.data.activityForm.id;
const current=()=>_9._activityPicker===current&&_7.isRequestCurrent(_9,_r)
&&_s===_9._activityDraftRevision&& !pickerIssue(_9,_n)&&id===_9.data.activityForm.id;
_9._activityPicker=current;
return current;
}

module.exports=Behavior({
data:{activityObjectExpandedIndex:-1,scoringExtension:_5,activityKindOptions:[_5.person,_5.object],activityVisibilityOptions:[_5.visibilityAll,_5.visibilityRestricted],activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,activityVisibilityPicker:false,activityVisibilityValue:[],activitySourcePicker:false,activitySourceLoading:false,activitySourceTypes:[],activitySourceTypeIndex:0,activitySourceObjects:[],activitySourceFilters:null,activitySourceValue:[],activityCandidates:[],activityVisiblePeople:[]},
methods:{
onActivityPanelAction(e){
const value=e.detail||{};
const _t={currentTarget:{dataset:value.dataset||{}},detail:value.detail||{}};
switch(value.name){
case'onActivityFieldInput':return this.onActivityFieldInput(_t);
case'onActivityDateChange':return this.onActivityDateChange(_t);
case'onActivityKind':return this.onActivityKind(_t);
case'loadActivitySourceTypes':return this.loadActivitySourceTypes(_t);
case'loadActivitySourceObjects':return this.loadActivitySourceObjects(_t);
case'onActivityObjectInput':return this.onActivityObjectInput(_t);
case'removeActivityObject':return this.removeActivityObject(_t);
case'toggleActivityObjectEditor':return this.toggleActivityObjectEditor(_t);
case'addActivityObject':return this.addActivityObject(_t);
case'onActivityVisibilityMode':return this.onActivityVisibilityMode(_t);
case'openActivityVisibility':return this.openActivityVisibility(_t);
case'loadActivityVisibilityDictionaries':return this.loadActivityVisibilityDictionaries(_t);
case'addActivityVisibilityGroup':return this.addActivityVisibilityGroup(_t);
case'removeActivityVisibilityGroup':return this.removeActivityVisibilityGroup(_t);
case'toggleActivityVisibilityCondition':return this.toggleActivityVisibilityCondition(_t);
case'saveActivity':return this.saveActivity(_t);
case'startCreateActivity':return this.startCreateActivity(_t);
case'setCurrentActivity':return this.setCurrentActivity(_t);
case'editActivity':return this.editActivity(_t);
case'toggleActivityPause':return this.toggleActivityPause(_t);
case'deleteActivity':return this.deleteActivity(_t);
default:return;
}
},
async selectManagedActivity(e){
const id=e.detail.activityId;if(!id||id===this.data.currentActivityId||this.data.objectiveBusy||(this.data.loadingMap||{}).activities||(this.scoringOperationPending&&this.scoringOperationPending()))return;
const _u=this.data.activityList.find(row=>row.id===id);if(!_u)return;
const _v=this.data.currentActivityId;
const _w=this.data.ruleForm||{};
if(_w.id||_w.scorerDepartmentId||_w.isRuleClauseEditorVisible||(_w.scorerAssignmentIds||[]).length
||_w.allowSelfAssessment===false||_w.scorerUnknownRatioMaxPercent
||Object.values(_w.scorerCriteria||{}).some(value=>value!==null)||(_w.clauses||[]).length){
const _r=_7.beginRequest(this,'switchManagedActivity');
const _x=await new Promise(_y=>appToast.showModal({
title:_5.switchActivityTitle,content:_5.switchActivityConfirm,
success:_y,fail:()=>_y({confirm:false})
}));
if(!_x.confirm|| !_7.isRequestCurrent(this,_r)||this.data.currentActivityId!==_v
||this.data.ruleForm!==_w|| !this.data.activityList.includes(_u))return;
}
this.setData({
activityObjectExpandedIndex:-1,currentActivityId:id,currentActivityName:_u.name,
currentActivityTargetKind:_u.targetKind||'person',currentActivityObjects:_u.objects||[],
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
removeActivityObject(e){const index=Number(e.currentTarget.dataset.index),_p=this.data.activityForm;if((this.data.loadingMap||{}).saveActivity)return;appToast.showModal({title:_5.deleteObject,content:_5.objectDeleteConfirm,success:result=>{if(result.confirm&&this.data.activityForm===_p&& !(this.data.loadingMap||{}).saveActivity)this.setData({activityObjectExpandedIndex:this.data.activityObjectExpandedIndex===index?-1:this.data.activityObjectExpandedIndex>index?this.data.activityObjectExpandedIndex-1:this.data.activityObjectExpandedIndex,'activityForm.objects':_p.objects.filter((_,i)=>i!==index)});}});},
onActivityVisibilityMode(e){
if((this.data.loadingMap||{}).saveActivity)return;
const mode=Number(e.detail.value)===1?'specified':'all';
this.setData({...this.activityPickerReset(),'activityForm.visibility':{
assignmentIds:[],conditionGroups:[],...this.data.activityForm.visibility,mode
}});
if(mode==='specified')this.loadActivityVisibilityDictionaries();
},
async loadActivityVisibilityDictionaries(){
const _r=_7.beginRequest(this,'activityVisibilityDictionaries'),_s=this._activityDraftRevision;
this.setData({activityVisibilityLoading:true,activityVisibilityFailed:false});
try{
const result=await this.callCloud('getScoreActivityCandidates',{activityId:this.data.activityForm.id||undefined});
if(!_7.isRequestCurrent(this,_r)||_s!==this._activityDraftRevision)return;
if(result.status!=='success'||!result.dictionaries)throw new Error();
this.setData({activityVisibilityDictionaries:result.dictionaries,activityVisibilityLoading:false});
}catch(_){if(_7.isRequestCurrent(this,_r)&&_s===this._activityDraftRevision)this.setData({activityVisibilityLoading:false,activityVisibilityFailed:true});}
},
addActivityVisibilityGroup(){
if((this.data.loadingMap||{}).saveActivity)return;
const _z=(this.data.activityForm.visibility.conditionGroups||[]).concat({natureIds:[],departmentIds:[],identityCategoryIds:[],workGroupIds:[]});
this.setData({'activityForm.visibility.conditionGroups':_z});
this.loadActivityVisibilityDictionaries();
},
removeActivityVisibilityGroup(e){
if((this.data.loadingMap||{}).saveActivity)return;
this.setData({'activityForm.visibility.conditionGroups':(this.data.activityForm.visibility.conditionGroups||[]).filter((_,index)=>index!==Number(e.currentTarget.dataset.index))});
},
toggleActivityVisibilityCondition(e){
const editable=()=>{
const _o=this.data;
if(this._pageVisible===false||(_o.loadingMap||{}).saveActivity||_o.activityVisibilityLoading||_o.activityVisibilityFailed)return false;
if(!_o.activityForm|| !_o.activityForm.visibility||_o.activityForm.visibility.mode==='all')return false;
if(_o.authorizationEnforced)return!!(_o.actionCapabilities||{})[_o.activityForm.id?'scoring.activities.update':'scoring.activities.create'];
return _o.isSuperAdmin|| !!((_o.user||{}).permissions||{})['scoring.activities'];
};
if(!editable())return;
const{index,key,id}=e.currentTarget.dataset;
if(!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].includes(key))return;
const _10=this.data.activityForm.visibility;
const _n=_10.conditionGroups;
const _11=_1(_n);
const _12=_11[Number(index)];
if(!_12)return;
const _13=_1(_12[key]);
if(_12[key]!=null&& !Array.isArray(_12[key])&&Object.keys(_12[key]).length!==_13.length)return _3('changed');
const _c=this.data.activityVisibilityDictionaries||{};
const _14=_1(_c.workGroups);
const _15=_13.includes(id);
if(!_15){
const _16=key==='workGroupIds'?_14.find(_g=>_g.id===id):null;
if(key==='workGroupIds'&&(!_16|| !_2.allowed(_12.departmentIds,_16)))return _3('changed');
if(key==='departmentIds'&& !_1(_c.departments).some(_g=>_g.id===id))return _3('changed');
}
const _u=_15?_13.filter(value=>value!==id):_13.concat(id);
const commit=_17=>{
if(!editable()||this.data.activityForm.visibility!==_10||_10.conditionGroups!==_n||
this.data.activityVisibilityDictionaries!==_c)return;
const _z=_11.slice();
_z[Number(index)]={..._12,[key]:_u};
if(key==='departmentIds'&&_17!==_12.workGroupIds)_z[Number(index)].workGroupIds=_17;
this.setData({'activityForm.visibility.conditionGroups':_z});
};
if(key==='departmentIds'){
const _18=_2.scopeDirectory(_c);
return _2.reconcile(_u,_12.workGroupIds,_18.workGroups,commit,_18.departments);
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
if(current())appToast.showModal({title:_5.visibility,content:_5.visibilityLoadFailed,showCancel:false});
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
const _19=(result.types||[]).map(value=>({value,label:_5.sourceTypes[value]}));
this.setData({activitySourceTypes:_19,activitySourceTypeIndex:0});
if(!_19.length)appToast.showToast({title:_5.noSourceTypes,icon:'none'});
}catch(error){if(current())appToast.showModal({title:_5.systemObjects,content:_5.sourceLoadFailed,showCancel:false});}
finally{if(this._activityPicker===current){this._activityPicker=null;this.setData({activitySourceLoading:false});}}
},
async loadActivitySourceObjects(e){
if(this.data.activitySourceLoading)return;
const current=beginActivityPicker(this,true);
if(!current)return;
const index=Number(e.detail.value),_a=this.data.activitySourceTypes[index];
if(!_a){
this._activityPicker=null;
return _3('changed');
}
const id=this.data.activityForm.id;
this.setData({activitySourceLoading:true,activitySourceTypeIndex:index});
try{let after='',_b=[];do{const result=await this.callCloud('getScoreObjectCandidates',{activityId:id||undefined,sourceType:_a.value,after});
if(!current())return;
if(result.status!=='success'||(result.hasMore&&(!result.nextAfter||result.nextAfter===after)))throw new Error();
_b=_b.concat(result.items||[]);after=result.hasMore?result.nextAfter:'';
}while(after);
if(_a.value==='hr.workGroups'&&_b.length&& !(this.data.activityVisibilityDictionaries||{}).workGroups){
await this.loadActivityVisibilityDictionaries();
if(!current())return;
}
this.setData({...sourceOptions(_a.value,_b,this.data.activityVisibilityDictionaries),
activitySourceValue:[],activitySourcePicker:true});
}catch(error){if(current())appToast.showModal({title:_5.systemObjects,content:_5.sourceLoadFailed,showCancel:false});}
finally{if(this._activityPicker===current)this.setData({activitySourceLoading:false});}
},
closeActivitySourcePicker(){this.setData(this.activityPickerReset());},
confirmActivitySourcePicker(e){
if(!this.data.activitySourcePicker|| !this._activityPicker|| !this._activityPicker())return;
const _1a=this.data.activityForm.objects||[],ids=e.detail.ids||[];
const _1b=this.data.activitySourceObjects.filter(row=>ids.indexOf(row.id)>=0&&!_1a.some(old=>old.sourceType===row.sourceType&&old.sourceId===row.sourceId)).map(row=>({sourceType:row.sourceType,sourceId:row.sourceId,name:row.name,groupName:'',description:''}));
this.setData({...this.activityPickerReset(),activityObjectExpandedIndex:-1,'activityForm.objects':_1a.concat(_1b)});
},
async loadActivityList(){
const _r=_7.beginRequest(this,'adminActivities');
this.setLoading('activities',true);
try{
const{activeTab,canReadScoreTasks,canReadScoreResults}=this.data;
let purpose=['rules','results','templates'].includes(activeTab)?activeTab:'activities';

if(purpose==='results'&&canReadScoreTasks&& !canReadScoreResults)purpose='tasks';
const result=purpose==='activities'
?await this.callCloud('listScoreActivities',{})
:await this.callCloud('listAccessibleScoreActivities',{purpose});
if(!_7.isRequestCurrent(this,_r))return;
if(!result||result.status!=='success'|| !Array.isArray(result.list)){
const error=createResultError(result,_4.copy_8b63ce8619);
error.status=result&&result.status?result.status:'error';
throw error;
}
const _1c=this.data.currentActivityId
||(this.data.activityListNotice&&this._rulesBeforeDirectoryFailure);
const _1d=result.list.find(_g=>_g.id===_1c)||result.list.find(_g=>_g.isCurrent)||result.list[0]||{};

this._rulesBeforeDirectoryFailure='';
this.setData({
...(_1c&&_1c!==_1d.id?resetActivityRules(this):{}),
activityList:result.list,
activityListNotice:purpose==='activities'&& !result.list.length?_0.noActivity:'',
currentActivityId:_1d.id||'',defaultActivityId:result.currentActivityId||'',
currentActivityName:_1d.name||'',currentActivityTargetKind:_1d.targetKind||'person',currentActivityObjects:_1d.objects||[]
});

const _1e=_1c&&_1c!==_1d.id;
if((!_1d.id||_1e)&&typeof this.clearScoreResultsState==='function'){
this.clearScoreResultsState();
}
}catch(error){
if(!_7.isRequestCurrent(this,_r)||(error&&error.silent))return;
if(this.data.currentActivityId)this._rulesBeforeDirectoryFailure=this.data.currentActivityId;
this.setData({activityList:[],activityListNotice:_4.copy_8b63ce8619,currentActivityId:'',currentActivityName:''});
if(typeof this.clearScoreResultsState==='function')this.clearScoreResultsState();
appToast.showToast({
title:_4.copy_8b63ce8619,
icon:'none'
});
}finally{
if(_7.isRequestCurrent(this,_r))this.setLoading('activities',false);
}
},

onActivityFieldInput(e){
if((this.data.loadingMap||{}).saveActivity)return;
const{field}=e.currentTarget.dataset;
const _1f=e.detail.value;
const value=field==='description'?_1f:_1f.trim();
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
const _g=this.data.activityList[index];
if(!_g){
return _3('changed');
}

const _s=(this._activityDraftRevision||0)+1;
this._activityDraftRevision=_s;
this.setData({
...this.activityPickerReset(),activitySourceTypes:[],activitySourceTypeIndex:0,
activityObjectExpandedIndex:-1,activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,
activityForm:{
id:_g.id,
hadObjects:_g.targetKind==='object'&&(_g.objects||[]).length>0,
name:_g.name,
description:_g.description||'',
startDate:_g.startDate||'',
endDate:_g.endDate||'',
targetKind:_g.targetKind||'person',objects:JSON.parse(JSON.stringify(_g.objects||[])),visibility:JSON.parse(JSON.stringify(_g.visibility||{mode:'all',assignmentIds:[]}))
},
activeTab:'activities',activityVisiblePeople:((_g.visibility||{}).assignmentIds||[]).map(id=>visibilityPerson({assignmentId:id,name:_5.unavailableAssignment}))
});
revealScoringEditor(this,'#scoring-activity-editor','#scoring-activity-panel');
if((_g.visibility||{}).mode==='specified'||(_g.objects||[]).some(row=>row.sourceType==='hr.workGroups')){
this.loadActivityVisibilityDictionaries();
}
if(!((_g.visibility||{}).assignmentIds||[]).length)return;
const _r=_7.beginRequest(this,'activityVisibilitySummary');
try{
const result=await this.callCloud('getScoreActivityCandidates',{activityId:_g.id});
if(!_7.isRequestCurrent(this,_r)||this._activityDraftRevision!==_s||this.data.activityForm.id!==_g.id)return;
if(!result||result.status!=='success'|| !Array.isArray(result.assignments)){
return appToast.showModal({content:_5.visibilityLoadFailed,showCancel:false});
}
const ids=(this.data.activityForm.visibility||{}).assignmentIds||[];
const _1g=ids.map(id=>visibilityPerson(result.assignments.find(row=>row.assignmentId===id)||{assignmentId:id,name:_5.unavailableAssignment}));
this.setData({activityVisiblePeople:_1g});
}catch(error){

if(!_7.isRequestCurrent(this,_r)||this._activityDraftRevision!==_s
||this.data.activityForm.id!==_g.id||(error&&error.silent))return;
appToast.showModal({content:_5.visibilityLoadFailed,showCancel:false});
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
const _p=this.data.activityForm;
const targetKind=_p.targetKind||'person';
const _1h=_p.objects||[];
if(targetKind==='person'&&_p.id&&_1h.some(row=>row.id||row.objectId)){
appToast.showModal({title:_5.targetKind,content:_5.removeObjectsBeforePerson,showCancel:false});
return;
}
const _z=(_p.visibility||{}).conditionGroups||[];
const _1i=_z.findIndex(_12=>!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].some(key=>(_12[key]||[]).length));
if((_p.visibility||{}).mode==='specified'&&_1i>=0){appToast.showModal({title:_5.visibility,content:_5.visibilityGroups.emptyGroupError.replace('{index}',String(_1i+1)),showCancel:false});return;}
if(!_p.name){
appToast.showToast({
title:_4.copy_e394895492,
icon:'none'
});
return;
}

const _1j={request:_7.beginRequest(this,'activitySave'),id:_p.id,revision:this._activityDraftRevision};
this._activitySave=_1j;
this.setLoading('saveActivity',true);
try{
const{id,name,description,startDate,endDate}=_p;
const _1k={id,name,description,startDate,endDate,targetKind,
visibility:_p.visibility&&_p.visibility.mode==='specified'?_p.visibility:{mode:'all',assignmentIds:[],conditionGroups:[]},
locationPolicy:{enabled:false}};

if(targetKind==='object')_1k.objects=_1h;
else if(!id||_p.hadObjects)_1k.objects=[];
_1j.result=await this.callCloud('saveScoreActivity',_1k,{activityReceipt:_1j});
}catch(error){
_1j.failure=error&&error.silent?'cancelled'
:error&&(error.status==='forbidden'||error.statusCode===403)?'forbidden':'unknown';
}
if(this._activitySave!==_1j)return;
return this.finishActivitySave();
},

resumeActivitySave(){
const _1j=this._activitySave;
if(!_1j|| !this._pageVisible|| !this.data.hasPermission|| !_7.isCurrent(_1j.request.snapshot))return;
_1j.request=_7.beginRequest(this,'activitySave');
return this.finishActivitySave();
},
async finishActivitySave(){
const _1j=this._activitySave;
if(!_1j||(!_1j.failure&& !Object.prototype.hasOwnProperty.call(_1j,'result'))||this._pageVisible===false
|| !_7.isRequestCurrent(this,_1j.request))return;
this._activitySave=null;
this.setLoading('saveActivity',false);
if(_1j.revision!==this._activityDraftRevision||_1j.id!==this.data.activityForm.id)return;
const{result}=_1j;
const _i= !this.data.activeTab||this.data.activeTab==='activities';
if(result&&result.status==='success'){
this.resetActivityForm();
if(!_i)return;
await this.loadActivityList();
if(_7.isRequestCurrent(this,_1j.request)&&this._pageVisible!==false){
appToast.showToast({title:_4.copy_111cdb08d2,icon:'success'});
}
return;
}
if(!_i||_1j.failure==='cancelled')return;
if(_1j.failure)return _3(_1j.failure);
if(!result|| !result.status)return _3('unknown');
if(result.status==='scoring_activity_kind_locked'){
appToast.showModal({title:_5.targetKind,content:_5.errors.targetKindLocked,showCancel:false});
return;
}
appToast.showModal({content:result.message||_4.copy_215e3c57da,showCancel:false});
},

setCurrentActivity(e){
const{id}=e.currentTarget.dataset;
if(!id||id===this.data.defaultActivityId){
return;
}

appToast.showModal({
title:_4.copy_55a98e5fa5,
content:_4.copy_02d6607d13,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const result=await this.callCloud('setCurrentScoreActivity',{id});
if(result.status!=='success'){
appToast.showToast({
title:result.message||_4.copy_78ad9dc82c,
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
appToast.showToast({
title:_4.copy_78ad9dc82c,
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
appToast.showToast({title:result.message||_4.copy_0531ed9e78,icon:'none'});
return;
}
await this.loadActivityList();
appToast.showToast({title:result.message||_4.copy_2220286f1c,icon:'success'});
}catch(error){
appToast.showToast({title:_4.copy_0531ed9e78,icon:'none'});
}
},

deleteActivity(e){
const{id}=e.currentTarget.dataset;
appToast.showModal({
title:_4.copy_8dbc945bf2,
content:_4.copy_1d38f8a471,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const result=await this.callCloud('deleteScoreActivity',{id});
if(result.status!=='success'){
appToast.showToast({
title:result.message||_4.copy_076bb5d383,
icon:'none'
});
return;
}

await this.loadActivityList();
await this.loadRuleList();
if(this.data.activeTab==='results'){
await this.loadScoreResults();
}
appToast.showToast({
title:_4.copy_2e234dd2db,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_4.copy_076bb5d383,
icon:'none'
});
}
}
});
}
}
});
