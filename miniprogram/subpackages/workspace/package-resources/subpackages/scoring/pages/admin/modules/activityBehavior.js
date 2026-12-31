const appToast=require('../../../../../../../../utils/appToast');
const Z=require('../../../../../../../../locales/zh-CN/home').text;
const v=require('../../../../../../../../utils/pickerList');
const D=require('../../../../../utils/workGroupScope');
const o=require('../../../../../utils/actionFeedback');
const j=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/activityBehavior');


const b=require('../../../../../locales/zh-CN/scoringExtension');
const I=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const d=require('../../../../../../../../utils/orgSession');
const{createResultError}=require('../../../../../../../../utils/api');
const{emptyActivityForm}=I;
const J=require('../../../../../../../../locales/zh-CN/personnelPicker');


function resetActivityRules(c){
d.beginRequest(c,'ruleList');

d.beginRequest(c,'ruleSave');
d.beginRequest(c,'saveRuleCategory');
d.beginRequest(c,'batchSaveRules');
c._rulePickerRequest=null;
c._ruleCriterion=null;
c._scoringEditorNavigationRevision=(c._scoringEditorNavigationRevision||0)+1;
const all=J.all;
return{
'loadingMap.rules':false,
ruleForm:I.emptyRuleForm(true),rulesLoadedFor:'',ruleActivityUnknownRatioMaxPercent:'',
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

function sourceOptions(w,x,r){
const E=x.map(row=>({...row,id:row.sourceId}));
if(w!=='hr.workGroups')return{activitySourceObjects:E,activitySourceFilters:null};
const K=v((r||{}).departments);
const L=new Map(K.map(a=>[a.id,a.name]));
const _0=new Map(v((r||{}).workGroups).map(a=>[a.id,a.departmentId]));
const y=new Set();

for(const row of E){
const A=_0.get(row.sourceId);
if(!L.has(A))continue;
row.departmentId=A;
row.departmentName=L.get(A);
y.add(A);
}
const M=K.filter(a=>y.has(a.id));
return{
activitySourceObjects:E,
activitySourceFilters:M.length?[{key:'departmentId',label:J.department,options:M}]:[]
};
}

function visibilityPerson(row){
const B={assignmentNatureLabel:row.assignmentNatureLabel||row.assignmentNatureName||row.natureName||'',identityCategory:row.identityCategoryName||row.identityCategory||row.identity||'',department:row.departmentName||row.department||'',workGroup:row.workGroupName||row.workGroup||''};
const N=B.identityCategory||B.department||B.workGroup;
return Object.assign({},row,{positions:N?[B]:[],positionNotice:N?'':b.unavailableAssignmentHelp});
}

function pickerIssue(c,s){
const k=c.data;
const h=k.activityForm;
if(c._pageVisible===false||(k.activeTab&&k.activeTab!=='activities')
||(k.loadingMap||{}).saveActivity)return'stale';
if(!h||(s?h.targetKind!=='object':(h.visibility||{}).mode!=='specified'))return'changed';
if(k.authorizationEnforced&& !(k.actionCapabilities||{})[h.id?'scoring.activities.update':'scoring.activities.create'])return'forbidden';
return'';
}


function beginActivityPicker(c,s){
const F=pickerIssue(c,s);
if(F){
if(F!=='stale')o(F);
return null;
}
if(c._activityPicker)c.setData(c.activityPickerReset());
const l=d.beginRequest(c,'activityPicker');
const p=c._activityDraftRevision;
const id=c.data.activityForm.id;
const current=()=>c._activityPicker===current&&d.isRequestCurrent(c,l)
&&p===c._activityDraftRevision&& !pickerIssue(c,s)&&id===c.data.activityForm.id;
c._activityPicker=current;
return current;
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!activityPickerReset closeActivitySourcePicker closeActivityVisibility confirmActivitySourcePicker confirmActivityVisibility finishActivitySave loadActivityList onActivityFieldInput onActivityObjectInput onActivityPanelAction resetActivityForm resumeActivitySave selectManagedActivity')],
data:{activityObjectExpandedIndex:-1,scoringExtension:b,activityKindOptions:[b.person,b.object],activityVisibilityOptions:[b.visibilityAll,b.visibilityRestricted],activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,activityVisibilityPicker:false,activityVisibilityValue:[],activitySourcePicker:false,activitySourceLoading:false,activitySourceTypes:[],activitySourceTypeIndex:0,activitySourceObjects:[],activitySourceFilters:null,activitySourceValue:[],activityCandidates:[],activityVisiblePeople:[]},
methods:{
onActivityPanelAction(e){
const value=e.detail||{};
const f={currentTarget:{dataset:value.dataset||{}},detail:value.detail||{}};
switch(value.name){
case'onActivityFieldInput':return this.onActivityFieldInput(f);
case'onActivityDateChange':return this.onActivityDateChange(f);
case'onActivityKind':return this.onActivityKind(f);
case'loadActivitySourceTypes':return this.loadActivitySourceTypes(f);
case'loadActivitySourceObjects':return this.loadActivitySourceObjects(f);
case'onActivityObjectInput':return this.onActivityObjectInput(f);
case'removeActivityObject':return this.removeActivityObject(f);
case'toggleActivityObjectEditor':return this.toggleActivityObjectEditor(f);
case'addActivityObject':return this.addActivityObject(f);
case'onActivityVisibilityMode':return this.onActivityVisibilityMode(f);
case'openActivityVisibility':return this.openActivityVisibility(f);
case'loadActivityVisibilityDictionaries':return this.loadActivityVisibilityDictionaries(f);
case'addActivityVisibilityGroup':return this.addActivityVisibilityGroup(f);
case'removeActivityVisibilityGroup':return this.removeActivityVisibilityGroup(f);
case'toggleActivityVisibilityCondition':return this.toggleActivityVisibilityCondition(f);
case'saveActivity':return this.saveActivity(f);
case'startCreateActivity':return this.startCreateActivity(f);
case'setCurrentActivity':return this.setCurrentActivity(f);
case'editActivity':return this.editActivity(f);
case'toggleActivityPause':return this.toggleActivityPause(f);
case'deleteActivity':return this.deleteActivity(f);
default:return;
}
},
async selectManagedActivity(e){
const id=e.detail.activityId;if(!id||id===this.data.currentActivityId||this.data.objectiveBusy||(this.data.loadingMap||{}).activities||(this.scoringOperationPending&&this.scoringOperationPending()))return;
const q=this.data.activityList.find(row=>row.id===id);if(!q)return;
const _1=this.data.currentActivityId;
const n=this.data.ruleForm||{};
if(n.id||n.scorerDepartmentId||n.isRuleClauseEditorVisible||(n.scorerAssignmentIds||[]).length
||n.allowSelfAssessment===false||n.scorerUnknownRatioMaxPercent
||Object.values(n.scorerCriteria||{}).some(value=>value!==null)||(n.clauses||[]).length){
const l=d.beginRequest(this,'switchManagedActivity');
const _2=await new Promise(O=>appToast.showModal({
title:b.switchActivityTitle,content:b.switchActivityConfirm,
success:O,fail:()=>O({confirm:false})
}));
if(!_2.confirm|| !d.isRequestCurrent(this,l)||this.data.currentActivityId!==_1
||this.data.ruleForm!==n|| !this.data.activityList.includes(q))return;
}
this.setData({
activityObjectExpandedIndex:-1,currentActivityId:id,currentActivityName:q.name,
currentActivityTargetKind:q.targetKind||'person',currentActivityObjects:q.objects||[],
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
removeActivityObject(e){const index=Number(e.currentTarget.dataset.index),h=this.data.activityForm;if((this.data.loadingMap||{}).saveActivity)return;appToast.showModal({title:b.deleteObject,content:b.objectDeleteConfirm,success:result=>{if(result.confirm&&this.data.activityForm===h&& !(this.data.loadingMap||{}).saveActivity)this.setData({activityObjectExpandedIndex:this.data.activityObjectExpandedIndex===index?-1:this.data.activityObjectExpandedIndex>index?this.data.activityObjectExpandedIndex-1:this.data.activityObjectExpandedIndex,'activityForm.objects':h.objects.filter((_,i)=>i!==index)});}});},
onActivityVisibilityMode(e){
if((this.data.loadingMap||{}).saveActivity)return;
const mode=Number(e.detail.value)===1?'specified':'all';
this.setData({...this.activityPickerReset(),'activityForm.visibility':{
assignmentIds:[],conditionGroups:[],...this.data.activityForm.visibility,mode
}});
if(mode==='specified')this.loadActivityVisibilityDictionaries();
},
async loadActivityVisibilityDictionaries(){
const l=d.beginRequest(this,'activityVisibilityDictionaries'),p=this._activityDraftRevision;
this.setData({activityVisibilityLoading:true,activityVisibilityFailed:false});
try{
const result=await this.callCloud('getScoreActivityCandidates',{activityId:this.data.activityForm.id||undefined});
if(!d.isRequestCurrent(this,l)||p!==this._activityDraftRevision)return;
if(result.status!=='success'||!result.dictionaries)throw new Error();
this.setData({activityVisibilityDictionaries:result.dictionaries,activityVisibilityLoading:false});
}catch(_){if(d.isRequestCurrent(this,l)&&p===this._activityDraftRevision)this.setData({activityVisibilityLoading:false,activityVisibilityFailed:true});}
},
addActivityVisibilityGroup(){
if((this.data.loadingMap||{}).saveActivity)return;
const t=(this.data.activityForm.visibility.conditionGroups||[]).concat({natureIds:[],departmentIds:[],identityCategoryIds:[],workGroupIds:[]});
this.setData({'activityForm.visibility.conditionGroups':t});
this.loadActivityVisibilityDictionaries();
},
removeActivityVisibilityGroup(e){
if((this.data.loadingMap||{}).saveActivity)return;
this.setData({'activityForm.visibility.conditionGroups':(this.data.activityForm.visibility.conditionGroups||[]).filter((_,index)=>index!==Number(e.currentTarget.dataset.index))});
},
toggleActivityVisibilityCondition(e){
const editable=()=>{
const k=this.data;
if(this._pageVisible===false||(k.loadingMap||{}).saveActivity||k.activityVisibilityLoading||k.activityVisibilityFailed)return false;
if(!k.activityForm|| !k.activityForm.visibility||k.activityForm.visibility.mode==='all')return false;
if(k.authorizationEnforced)return!!(k.actionCapabilities||{})[k.activityForm.id?'scoring.activities.update':'scoring.activities.create'];
return k.isSuperAdmin|| !!((k.user||{}).permissions||{})['scoring.activities'];
};
if(!editable())return;
const{index,key,id}=e.currentTarget.dataset;
if(!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].includes(key))return;
const G=this.data.activityForm.visibility;
const s=G.conditionGroups;
const P=v(s);
const m=P[Number(index)];
if(!m)return;
const C=v(m[key]);
if(m[key]!=null&& !Array.isArray(m[key])&&Object.keys(m[key]).length!==C.length)return o('changed');
const r=this.data.activityVisibilityDictionaries||{};
const _3=v(r.workGroups);
const Q=C.includes(id);
if(!Q){
const R=key==='workGroupIds'?_3.find(a=>a.id===id):null;
if(key==='workGroupIds'&&(!R|| !D.allowed(m.departmentIds,R)))return o('changed');
if(key==='departmentIds'&& !v(r.departments).some(a=>a.id===id))return o('changed');
}
const q=Q?C.filter(value=>value!==id):C.concat(id);
const commit=S=>{
if(!editable()||this.data.activityForm.visibility!==G||G.conditionGroups!==s||
this.data.activityVisibilityDictionaries!==r)return;
const t=P.slice();
t[Number(index)]={...m,[key]:q};
if(key==='departmentIds'&&S!==m.workGroupIds)t[Number(index)].workGroupIds=S;
this.setData({'activityForm.visibility.conditionGroups':t});
};
if(key==='departmentIds'){
const T=D.scopeDirectory(r);
return D.reconcile(q,m.workGroupIds,T.workGroups,commit,T.departments);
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
if(current())appToast.showModal({title:b.visibility,content:b.visibilityLoadFailed,showCancel:false});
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
const U=(result.types||[]).map(value=>({value,label:b.sourceTypes[value]}));
this.setData({activitySourceTypes:U,activitySourceTypeIndex:0});
if(!U.length)appToast.showToast({title:b.noSourceTypes,icon:'none'});
}catch(error){if(current())appToast.showModal({title:b.systemObjects,content:b.sourceLoadFailed,showCancel:false});}
finally{if(this._activityPicker===current){this._activityPicker=null;this.setData({activitySourceLoading:false});}}
},
async loadActivitySourceObjects(e){
if(this.data.activitySourceLoading)return;
const current=beginActivityPicker(this,true);
if(!current)return;
const index=Number(e.detail.value),w=this.data.activitySourceTypes[index];
if(!w){
this._activityPicker=null;
return o('changed');
}
const id=this.data.activityForm.id;
this.setData({activitySourceLoading:true,activitySourceTypeIndex:index});
try{let after='',x=[];do{const result=await this.callCloud('getScoreObjectCandidates',{activityId:id||undefined,sourceType:w.value,after});
if(!current())return;
if(result.status!=='success'||(result.hasMore&&(!result.nextAfter||result.nextAfter===after)))throw new Error();
x=x.concat(result.items||[]);after=result.hasMore?result.nextAfter:'';
}while(after);
if(w.value==='hr.workGroups'&&x.length&& !(this.data.activityVisibilityDictionaries||{}).workGroups){
await this.loadActivityVisibilityDictionaries();
if(!current())return;
}
this.setData({...sourceOptions(w.value,x,this.data.activityVisibilityDictionaries),
activitySourceValue:[],activitySourcePicker:true});
}catch(error){if(current())appToast.showModal({title:b.systemObjects,content:b.sourceLoadFailed,showCancel:false});}
finally{if(this._activityPicker===current)this.setData({activitySourceLoading:false});}
},
closeActivitySourcePicker(){this.setData(this.activityPickerReset());},
confirmActivitySourcePicker(e){
if(!this.data.activitySourcePicker|| !this._activityPicker|| !this._activityPicker())return;
const V=this.data.activityForm.objects||[],ids=e.detail.ids||[];
const _4=this.data.activitySourceObjects.filter(row=>ids.indexOf(row.id)>=0&&!V.some(old=>old.sourceType===row.sourceType&&old.sourceId===row.sourceId)).map(row=>({sourceType:row.sourceType,sourceId:row.sourceId,name:row.name,groupName:'',description:''}));
this.setData({...this.activityPickerReset(),activityObjectExpandedIndex:-1,'activityForm.objects':V.concat(_4)});
},
async loadActivityList(){
const l=d.beginRequest(this,'adminActivities');
this.setLoading('activities',true);
try{
const{activeTab,canReadScoreTasks,canReadScoreResults}=this.data;
let purpose=['rules','results','templates'].includes(activeTab)?activeTab:'activities';

if(purpose==='results'&&canReadScoreTasks&& !canReadScoreResults)purpose='tasks';
const result=purpose==='activities'
?await this.callCloud('listScoreActivities',{})
:await this.callCloud('listAccessibleScoreActivities',{purpose});
if(!d.isRequestCurrent(this,l))return;
if(!result||result.status!=='success'|| !Array.isArray(result.list)){
const error=createResultError(result,j.copy_8b63ce8619);
error.status=result&&result.status?result.status:'error';
throw error;
}
const z=this.data.currentActivityId
||(this.data.activityListNotice&&this._rulesBeforeDirectoryFailure);
const u=result.list.find(a=>a.id===z)||result.list.find(a=>a.isCurrent)||result.list[0]||{};

this._rulesBeforeDirectoryFailure='';
this.setData({
...(z&&z!==u.id?resetActivityRules(this):{}),
activityList:result.list,
activityListNotice:purpose==='activities'&& !result.list.length?Z.noActivity:'',
currentActivityId:u.id||'',defaultActivityId:result.currentActivityId||'',
currentActivityName:u.name||'',currentActivityTargetKind:u.targetKind||'person',currentActivityObjects:u.objects||[]
});

const _5=z&&z!==u.id;
if((!u.id||_5)&&typeof this.clearScoreResultsState==='function'){
this.clearScoreResultsState();
}
}catch(error){
if(!d.isRequestCurrent(this,l)||(error&&error.silent))return;
if(this.data.currentActivityId)this._rulesBeforeDirectoryFailure=this.data.currentActivityId;
this.setData({activityList:[],activityListNotice:j.copy_8b63ce8619,currentActivityId:'',currentActivityName:''});
if(typeof this.clearScoreResultsState==='function')this.clearScoreResultsState();
appToast.showToast({
title:j.copy_8b63ce8619,
icon:'none'
});
}finally{
if(d.isRequestCurrent(this,l))this.setLoading('activities',false);
}
},

onActivityFieldInput(e){
if((this.data.loadingMap||{}).saveActivity)return;
const{field}=e.currentTarget.dataset;
const W=e.detail.value;
const value=field==='description'?W:W.trim();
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
const a=this.data.activityList[index];
if(!a){
return o('changed');
}

const p=(this._activityDraftRevision||0)+1;
this._activityDraftRevision=p;
this.setData({
...this.activityPickerReset(),activitySourceTypes:[],activitySourceTypeIndex:0,
activityObjectExpandedIndex:-1,activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,
activityForm:{
id:a.id,
hadObjects:a.targetKind==='object'&&(a.objects||[]).length>0,
name:a.name,
description:a.description||'',
startDate:a.startDate||'',
endDate:a.endDate||'',
targetKind:a.targetKind||'person',objects:JSON.parse(JSON.stringify(a.objects||[])),visibility:JSON.parse(JSON.stringify(a.visibility||{mode:'all',assignmentIds:[]}))
},
activeTab:'activities',activityVisiblePeople:((a.visibility||{}).assignmentIds||[]).map(id=>visibilityPerson({assignmentId:id,name:b.unavailableAssignment}))
});
revealScoringEditor(this,'#scoring-activity-editor','#scoring-activity-panel');
if((a.visibility||{}).mode==='specified'||(a.objects||[]).some(row=>row.sourceType==='hr.workGroups')){
this.loadActivityVisibilityDictionaries();
}
if(!((a.visibility||{}).assignmentIds||[]).length)return;
const l=d.beginRequest(this,'activityVisibilitySummary');
try{
const result=await this.callCloud('getScoreActivityCandidates',{activityId:a.id});
if(!d.isRequestCurrent(this,l)||this._activityDraftRevision!==p||this.data.activityForm.id!==a.id)return;
if(!result||result.status!=='success'|| !Array.isArray(result.assignments)){
return appToast.showModal({content:b.visibilityLoadFailed,showCancel:false});
}
const ids=(this.data.activityForm.visibility||{}).assignmentIds||[];
const _6=ids.map(id=>visibilityPerson(result.assignments.find(row=>row.assignmentId===id)||{assignmentId:id,name:b.unavailableAssignment}));
this.setData({activityVisiblePeople:_6});
}catch(error){

if(!d.isRequestCurrent(this,l)||this._activityDraftRevision!==p
||this.data.activityForm.id!==a.id||(error&&error.silent))return;
appToast.showModal({content:b.visibilityLoadFailed,showCancel:false});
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
const h=this.data.activityForm;
const targetKind=h.targetKind||'person';
const X=h.objects||[];
if(targetKind==='person'&&h.id&&X.some(row=>row.id||row.objectId)){
appToast.showModal({title:b.targetKind,content:b.removeObjectsBeforePerson,showCancel:false});
return;
}
const t=(h.visibility||{}).conditionGroups||[];
const Y=t.findIndex(m=>!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].some(key=>(m[key]||[]).length));
if((h.visibility||{}).mode==='specified'&&Y>=0){appToast.showModal({title:b.visibility,content:b.visibilityGroups.emptyGroupError.replace('{index}',String(Y+1)),showCancel:false});return;}
if(!h.name){
appToast.showToast({
title:j.copy_e394895492,
icon:'none'
});
return;
}

const g={request:d.beginRequest(this,'activitySave'),id:h.id,revision:this._activityDraftRevision};
this._activitySave=g;
this.setLoading('saveActivity',true);
try{
const{id,name,description,startDate,endDate}=h;
const H={id,name,description,startDate,endDate,targetKind,
visibility:h.visibility&&h.visibility.mode==='specified'?h.visibility:{mode:'all',assignmentIds:[],conditionGroups:[]},
locationPolicy:{enabled:false}};

if(targetKind==='object')H.objects=X;
else if(!id||h.hadObjects)H.objects=[];
g.result=await this.callCloud('saveScoreActivity',H,{activityReceipt:g});
}catch(error){
g.failure=error&&error.silent?'cancelled'
:error&&(error.status==='forbidden'||error.statusCode===403)?'forbidden':'unknown';
}
if(this._activitySave!==g)return;
return this.finishActivitySave();
},

resumeActivitySave(){
const g=this._activitySave;
if(!g|| !this._pageVisible|| !this.data.hasPermission|| !d.isCurrent(g.request.snapshot))return;
g.request=d.beginRequest(this,'activitySave');
return this.finishActivitySave();
},
async finishActivitySave(){
const g=this._activitySave;
if(!g||(!g.failure&& !Object.prototype.hasOwnProperty.call(g,'result'))||this._pageVisible===false
|| !d.isRequestCurrent(this,g.request))return;
this._activitySave=null;
this.setLoading('saveActivity',false);
if(g.revision!==this._activityDraftRevision||g.id!==this.data.activityForm.id)return;
const{result}=g;
const y= !this.data.activeTab||this.data.activeTab==='activities';
if(result&&result.status==='success'){
this.resetActivityForm();
if(!y)return;
await this.loadActivityList();
if(d.isRequestCurrent(this,g.request)&&this._pageVisible!==false){
appToast.showToast({title:j.copy_111cdb08d2,icon:'success'});
}
return;
}
if(!y||g.failure==='cancelled')return;
if(g.failure)return o(g.failure);
if(!result|| !result.status)return o('unknown');
if(result.status==='scoring_activity_kind_locked'){
appToast.showModal({title:b.targetKind,content:b.errors.targetKindLocked,showCancel:false});
return;
}
appToast.showModal({content:result.message||j.copy_215e3c57da,showCancel:false});
},

setCurrentActivity(e){
const{id}=e.currentTarget.dataset;
if(!id||id===this.data.defaultActivityId){
return;
}

appToast.showModal({
title:j.copy_55a98e5fa5,
content:j.copy_02d6607d13,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const result=await this.callCloud('setCurrentScoreActivity',{id});
if(result.status!=='success'){
appToast.showToast({
title:result.message||j.copy_78ad9dc82c,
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
title:j.copy_78ad9dc82c,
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
appToast.showToast({title:result.message||j.copy_0531ed9e78,icon:'none'});
return;
}
await this.loadActivityList();
appToast.showToast({title:result.message||j.copy_2220286f1c,icon:'success'});
}catch(error){
appToast.showToast({title:j.copy_0531ed9e78,icon:'none'});
}
},

deleteActivity(e){
const{id}=e.currentTarget.dataset;
appToast.showModal({
title:j.copy_8dbc945bf2,
content:j.copy_1d38f8a471,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const result=await this.callCloud('deleteScoreActivity',{id});
if(result.status!=='success'){
appToast.showToast({
title:result.message||j.copy_076bb5d383,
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
title:j.copy_2e234dd2db,
icon:'success'
});
}catch(error){
appToast.showToast({
title:j.copy_076bb5d383,
icon:'none'
});
}
}
});
}
}
});
