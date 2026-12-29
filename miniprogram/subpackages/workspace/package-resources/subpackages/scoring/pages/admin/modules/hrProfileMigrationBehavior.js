const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../../../../utils/orgSession');
const _2=require('../../../../../utils/hrValueValidation');
const _3=require('../../../../../locales/zh-CN/hrValueValidation');
const _4=require('../../../../../../../../locales/zh-CN/hrProfileMigration');
const{showShortToast,getErrorText}=require('./adminUtils');
const{formatDateTextOnly}=require('../../../../../utils/hrProfileDate');

function sameNameMatch(_5,_6){
const _7=String(_5.label||'').trim().toLowerCase();
if(!_7)return null;
const _8=(_6||[]).filter((_9)=>String(_9.label||'').trim().toLowerCase()===_7);
return _8.length===1?_8[0]:null;
}

function buildFieldPlan(_a,_6){
const _b=new Set();
return(_a||[]).map((_5)=>{
const _c=(_6||[]).filter((_9)=>_9.type==='text'||_9.type===_5.type||_5.type==='text');
const _d=sameNameMatch(_5,_c);
const _9=_d&& !_b.has(_d.id)?_d:null;
if(_9)_b.add(_9.id);
return{
sourceFieldId:_5.id,
label:_5.label,
typeLabel:_5.type,
action:_9?'copy':'skip',
targetTemplateFieldId:_9?_9.id:'',
targetOptions:_c.map((_e)=>({id:_e.id,displayLabel:_e.label})),
targetIndex:_9?_c.findIndex((_e)=>_e.id===_9.id):0,
conflictPolicy:'keep'
};
});
}

function formatFieldValue(_f){
const _g=_f&&_f.value==null?'':String(_f.value);
return formatDateTextOnly(_g);
}

module.exports=Behavior({
methods:{
onCrossOrgSourceChangeEvent(e){
this.onCrossOrgSourceChange({detail:{value:e.detail.index}});
},

onCrossOrgFieldActionEvent(e){
this.onCrossOrgFieldActionChange({
currentTarget:{dataset:{index:e.detail.index}},
detail:{value:e.detail.action}
});
},

onCrossOrgTargetEvent(e){
this.onCrossOrgTargetChange({
currentTarget:{dataset:{index:e.detail.index}},
detail:{value:e.detail.targetIndex}
});
},

onCrossOrgConflictEvent(e){
this.onCrossOrgConflictChange({
currentTarget:{dataset:{index:e.detail.index}},
detail:{value:e.detail.policy}
});
},

onCrossOrgBatchConflictEvent(e){
this.batchCrossOrgConflict({currentTarget:{dataset:{policy:e.detail.policy}}});
},

onCrossOrgApproveEvent(e){
this.reviewCrossOrgMigrationRequest({currentTarget:{dataset:{id:e.detail.id,action:'approve'}}});
},

onCrossOrgRejectEvent(e){
this.reviewCrossOrgMigrationRequest({currentTarget:{dataset:{id:e.detail.id,action:'reject'}}});
},

onCrossOrgCancelEvent(e){
this.cancelCrossOrgMigrationRequest({currentTarget:{dataset:{id:e.detail.id}}});
},

openCrossOrgMigration(){
if(!this.data.canRequestProfileMigration&& !this.data.canExecuteProfileMigration)return _0('forbidden');
const _h=_1.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationVisible:true,crossOrgMigrationLoading:true});
this.callCloud('getCrossOrgMigrationContext',{})
.then((_i)=>{
if(!_1.isRequestCurrent(this,_h))return;
if(_i.status!=='success')return showShortToast(_i.message||_4.failed);
this.setData({
crossOrgMigrationOrgs:_i.visibleOrgs||[],
crossOrgMigrationTargetOrgName:((_i.visibleOrgs||[]).find(org=>org.id===_i.targetOrgId)||{}).name||_1.getSnapshot().orgName||'',
crossOrgMigrationMembers:[],crossOrgMigrationSelectedMembers:[],
canDirectCrossOrgMigration:Boolean(_i.canDirect),
crossOrgMigrationSourceOrgId:'',
crossOrgMigrationSourceFields:[],
crossOrgMigrationTargetFields:[],
crossOrgMigrationFieldPlan:[],
crossOrgMigrationReport:null,
crossOrgMigrationConflicts:[],
crossOrgMigrationToken:''
});
})
.catch((error)=>{if(_1.isRequestCurrent(this,_h))showShortToast(getErrorText(error,_4.failed));})
.then(()=>{if(_1.isRequestCurrent(this,_h))this.setData({crossOrgMigrationLoading:false});});
},

closeCrossOrgMigration(){
_1.beginRequest(this,'crossOrgMigration');
this.setData({
crossOrgMigrationVisible:false,
crossOrgMigrationMembers:[],crossOrgMigrationSelectedMembers:[],
crossOrgMigrationLoading:false,crossOrgMigrationSubmitting:false,
crossOrgMigrationSourceOrgId:'',
crossOrgMigrationFieldPlan:[],
crossOrgMigrationReport:null,
crossOrgMigrationConflicts:[],
crossOrgMigrationToken:''
});
},

onCrossOrgSourceChange(e){
if(this.data.crossOrgMigrationSubmitting)return;
const _j=Number(e.detail.value);
const org=(this.data.crossOrgMigrationOrgs||[])[_j]||{};
const sourceOrgId=org.id||'';
const _h=_1.beginRequest(this,'crossOrgMigration');
this.setData({
crossOrgMigrationSourceOrgId:sourceOrgId,
crossOrgMigrationSourceIndex:_j,
crossOrgMigrationSourceOrgName:org.name||'',
crossOrgMigrationLoading:true,
crossOrgMigrationMembers:[],crossOrgMigrationSelectedMembers:[],
crossOrgMigrationFieldPlan:[],crossOrgMigrationToken:'',
crossOrgMigrationReport:[],crossOrgMigrationConflicts:[]
});
this.callCloud('getCrossOrgMigrationContext',{sourceOrgId})
.then((_i)=>{
if(!_1.isRequestCurrent(this,_h))return;
if(_i.status!=='success')return showShortToast(_i.message||_4.failed);
const _k=buildFieldPlan(_i.sourceFields||[],_i.targetFields||[]);
this.setData({
crossOrgMigrationSourceFields:_i.sourceFields||[],
crossOrgMigrationMembers:(_i.members||[]).map(_e=>({id:_e.personId,personId:_e.personId,name:_e.name})),
crossOrgMigrationSelectedMembers:[],
crossOrgMigrationTargetFields:_i.targetFields||[],
crossOrgMigrationFieldPlan:_k,
crossOrgMigrationReport:null,
crossOrgMigrationConflicts:[],
crossOrgMigrationToken:''
});
if(!_k.length)showShortToast(_4.noSourceFields);
})
.catch((error)=>{if(_1.isRequestCurrent(this,_h))showShortToast(getErrorText(error,_4.failed));})
.then(()=>{if(_1.isRequestCurrent(this,_h))this.setData({crossOrgMigrationLoading:false});});
},

resolveCrossOrgPersonIds(){
if(Array.isArray(this.data.crossOrgMigrationSelectedMembers))return this.data.crossOrgMigrationSelectedMembers.map(_e=>_e.personId).filter(Boolean);
const _l=new Set(this.data.selectedHrMemberIds||[]);
const _m=(this._hrProfileFilteredRows&&this._hrProfileFilteredRows.length)
?this._hrProfileFilteredRows
:(this.data.hrProfileRows||[]);
const ids=[];
_m.forEach((row)=>{
if(_l.has(row.id)&&row.personId)ids.push(row.personId);
});
return Array.from(new Set(ids));
},
onCrossOrgMembersChange(e){
this.setData({crossOrgMigrationSelectedMembers:e.detail.items||[],crossOrgMigrationToken:'',crossOrgMigrationReport:[],crossOrgMigrationConflicts:[]});
},

async previewCrossOrgMigration(){
if(this.data.crossOrgMigrationLoading||this.data.crossOrgMigrationSubmitting)return;
if(!this.data.canRequestProfileMigration&& !this.data.canExecuteProfileMigration)return _0('forbidden');
const sourceOrgId=this.data.crossOrgMigrationSourceOrgId;
if(!sourceOrgId)return showShortToast(_4.sourceOrgPlaceholder);
const personIds=this.resolveCrossOrgPersonIds();
if(!personIds.length)return showShortToast(_4.noMembers);
const fieldActions=(this.data.crossOrgMigrationFieldPlan||[]).map((_e)=>({
sourceFieldId:_e.sourceFieldId,
action:_e.action,
targetTemplateFieldId:_e.targetTemplateFieldId,
conflictPolicy:_e.conflictPolicy||'keep'
}));
const _h=_1.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationLoading:true,crossOrgMigrationToken:''});
try{
const _i=await this.callCloud('previewCrossOrgMigration',{sourceOrgId,personIds,fieldActions});
if(!_1.isRequestCurrent(this,_h))return;
if(_i.status!=='success'&&_i.status!=='mapping_blocked'){
return showShortToast(_i.message||_4.failed);
}
this.setData({
crossOrgMigrationToken:_i.status==='success'&& !(_i.blockers||[]).length?_i.switchToken||'':'',
crossOrgMigrationReport:_i.status==='mapping_blocked'
?(_i.blockers||[]).map((_e,_j)=>_2.detail(_e,_j,_3))
:[],
crossOrgMigrationConflicts:(_i.conflicts||[]).map((_e,_j)=>Object.assign({},_e,{_key:'c'+_j})),
crossOrgMigrationSummary:_i.summary||null
});
}catch(error){
if(_1.isRequestCurrent(this,_h))showShortToast(getErrorText(error,_4.failed));
}finally{
if(_1.isRequestCurrent(this,_h))this.setData({crossOrgMigrationLoading:false});
}
},

closeCrossOrgMigrationReport(){
this.setData({crossOrgMigrationReport:[],crossOrgMigrationToken:''});
},

onCrossOrgFieldActionChange(e){
const _j=Number(e.currentTarget.dataset.index);
const action=e.detail.value==='copy'?'copy':'skip';
const _k=(this.data.crossOrgMigrationFieldPlan||[]).slice();
if(!_k[_j])return;
_k[_j]=Object.assign({},_k[_j],{
action,
targetTemplateFieldId:action==='copy'?_k[_j].targetTemplateFieldId:'',
conflictPolicy:action==='copy'?(_k[_j].conflictPolicy||'keep'):'keep'
});
this.setData({crossOrgMigrationFieldPlan:_k,crossOrgMigrationToken:''});
},

onCrossOrgTargetChange(e){
const _j=Number(e.currentTarget.dataset.index);
const targetIndex=Number(e.detail.value);
const _k=(this.data.crossOrgMigrationFieldPlan||[]).slice();
if(!_k[_j])return;
const _n=_k[_j].targetOptions[targetIndex]||{};
_k[_j]=Object.assign({},_k[_j],{
targetIndex,
targetTemplateFieldId:_n.id||'',
action:_n.id?'copy':'skip'
});
this.setData({crossOrgMigrationFieldPlan:_k,crossOrgMigrationToken:''});
},

onCrossOrgConflictChange(e){
const _j=Number(e.currentTarget.dataset.index);
const _o=e.detail.value==='overwrite'?'overwrite':'keep';
const _p=(this.data.crossOrgMigrationConflicts||[]).slice();
if(!_p[_j])return;
_p[_j]=Object.assign({},_p[_j],{conflictPolicy:_o});
this.setData({crossOrgMigrationConflicts:_p,crossOrgMigrationToken:''});
},

batchCrossOrgConflict(e){
const _o=e.currentTarget.dataset.policy==='overwrite'?'overwrite':'keep';
const _p=(this.data.crossOrgMigrationConflicts||[]).map((_e)=>Object.assign({},_e,{conflictPolicy:_o}));
this.setData({crossOrgMigrationConflicts:_p,crossOrgMigrationToken:''});
},

buildCrossOrgFieldActions(){
return(this.data.crossOrgMigrationFieldPlan||[]).map((_e)=>{
const _q=(this.data.crossOrgMigrationConflicts||[])
.filter((_r)=>_r.sourceFieldId===_e.sourceFieldId);
const _o=_q.length&&_q.every((_r)=>_r.conflictPolicy==='overwrite')
?'overwrite':'keep';
return{
sourceFieldId:_e.sourceFieldId,
action:_e.action,
targetTemplateFieldId:_e.targetTemplateFieldId,
conflictPolicy:_o
};
});
},

async applyCrossOrgMigration(){
if(this.data.crossOrgMigrationLoading||this.data.crossOrgMigrationSubmitting)return;
if(this.data.canDirectCrossOrgMigration? !this.data.canExecuteProfileMigration:!this.data.canRequestProfileMigration)return _0('forbidden');
const sourceOrgId=this.data.crossOrgMigrationSourceOrgId;
const personIds=this.resolveCrossOrgPersonIds();
if(!sourceOrgId|| !personIds.length)return showShortToast(_4.noMembers);
if(!this.data.crossOrgMigrationToken||(this.data.crossOrgMigrationReport||[]).length)return showShortToast(_4.failed);
const _s=Boolean(this.data.canDirectCrossOrgMigration);
const _t=_s?'applyCrossOrgMigration':'submitCrossOrgMigrationRequest';
const _h=_1.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationSubmitting:true});
try{
const _i=await this.callCloud(_t,{
sourceOrgId,
personIds,
fieldActions:this.buildCrossOrgFieldActions(),
switchToken:this.data.crossOrgMigrationToken
});
if(!_1.isRequestCurrent(this,_h))return;
if(_i.status!=='success')return showShortToast(_i.message||_4.failed);
showShortToast(_s?_4.success:_4.submitted,'success');
this.closeCrossOrgMigration();
this.loadCrossOrgMigrationRequests();
}catch(error){
if(_1.isRequestCurrent(this,_h))showShortToast(getErrorText(error,_4.failed));
}finally{
if(_1.isRequestCurrent(this,_h))this.setData({crossOrgMigrationSubmitting:false});
}
},

async loadCrossOrgMigrationRequests(_u){
if(this._pageVisible===false)return;
if(!this.data.canReadProfileMigration){
if(_u)_0('forbidden');
return;
}
const _h=_1.beginRequest(this,'crossOrgRequests');
try{
const _i=await this.callCloud('listCrossOrgMigrationRequests',{});
if(this._pageVisible===false|| !_1.isRequestCurrent(this,_h))return;
if(_i.status!=='success')throw _i;
this.setData({
crossOrgMyRequests:_i.myRequests||[],
crossOrgPendingRequests:_i.pendingForMe||[]
});
}catch(error){
if(_u&&this._pageVisible!==false&&_1.isRequestCurrent(this,_h)){
showShortToast(getErrorText(error,_4.failed));
}
}
},

async reviewCrossOrgMigrationRequest(e){
if(!this.data.canApproveProfileMigration)return _0('forbidden');
const id=e.currentTarget.dataset.id;
const action=e.currentTarget.dataset.action;
if(action==='reject'){
const _v=this;
appToast.showModal({
title:_4.reject,
editable:true,
placeholderText:_4.rejectReasonPlaceholder,
success(res){
const reason=String(res.content||'').trim();
if(!res.confirm)return;
if(!reason)return showShortToast(_4.rejectReasonPlaceholder);
_v.submitCrossOrgReview(id,'reject',reason);
}
});
return;
}
this.submitCrossOrgReview(id,'approve','');
},

async submitCrossOrgReview(id,action,reason){
if(!this.data.canApproveProfileMigration)return _0('forbidden');
try{
const _i=await this.callCloud('reviewCrossOrgMigrationRequest',{id,action,reason});
if(_i.status!=='success')return showShortToast(_i.message||_4.failed);
showShortToast(_4.reviewed,'success');
this.loadCrossOrgMigrationRequests();
}catch(error){
showShortToast(getErrorText(error,_4.failed));
}
},

async cancelCrossOrgMigrationRequest(e){
if(!this.data.canRequestProfileMigration)return _0('forbidden');
const id=e.currentTarget.dataset.id;
try{
const _i=await this.callCloud('cancelCrossOrgMigrationRequest',{id});
if(_i.status!=='success')return showShortToast(_i.message||_4.failed);
showShortToast(_4.cancelled,'success');
this.loadCrossOrgMigrationRequests();
}catch(error){
showShortToast(getErrorText(error,_4.failed));
}
},

async loadPersonOrgProfiles(personId){
if(!personId)return;
this.setData({personOrgProfilesLoading:true,personOrgProfiles:[],personOrgProfilesPersonId:personId});
try{
const _i=await this.callCloud('getPersonOrgProfiles',{personId});
if(_i.status!=='success')return;
const _w=(_i.groups||[]).map((_x)=>Object.assign({},_x,{
fields:(_x.fields||[]).map((_f)=>Object.assign({},_f,{
value:formatFieldValue(_f)
}))
}));
const _y=_w.filter((_x)=>_x.isCurrent)[0]||null;
this.setData({
personOrgProfiles:_w,
currentOrgName:_y?_y.orgName:'',
orgProfileCurrentExpanded:true,
otherOrgProfileGroups:_w.filter((_x)=> !_x.isCurrent).map((_x)=>Object.assign({},_x,{
expanded:false
}))
});
}catch(_){
}finally{
this.setData({personOrgProfilesLoading:false});
}
},

toggleOrgProfileGroup(e){
if(e.currentTarget.dataset.org==='current'){
this.setData({orgProfileCurrentExpanded:!this.data.orgProfileCurrentExpanded});
return;
}
const _j=Number(e.currentTarget.dataset.index);
const _w=(this.data.otherOrgProfileGroups||[]).slice();
if(!_w[_j])return;
_w[_j]=Object.assign({},_w[_j],{expanded:!_w[_j].expanded});
this.setData({otherOrgProfileGroups:_w});
},

openPersonOrgProfiles(){
let personId='';
const _z=this.data.detailHrProfile||{};
if(_z.personId)personId=_z.personId;
if(!personId){
const _m=this.data.hrProfileRows||[];
const row=_m.find((_e)=>_e.id===this.data.detailHrId);
if(row&&row.personId)personId=row.personId;
}
if(!personId)return showShortToast(_4.failed);
this.loadPersonOrgProfiles(personId);
},

togglePersonOrgProfile(e){
const _j=Number(e.currentTarget.dataset.index);
const _w=(this.data.personOrgProfiles||[]).slice();
if(!_w[_j])return;
_w[_j]=Object.assign({},_w[_j],{expanded:!_w[_j].expanded});
this.setData({personOrgProfiles:_w});
}
}
});
