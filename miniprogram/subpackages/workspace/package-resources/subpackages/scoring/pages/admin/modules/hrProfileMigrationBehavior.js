const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/actionFeedback');
const _2=require('../../../../../../../../utils/orgSession');
const _3=require('../../../../../utils/hrValueValidation');
const _4=require('../../../../../locales/zh-CN/hrValueValidation');
const _5=require('../../../../../../../../locales/zh-CN/hrProfileMigration');
const{showShortToast,getErrorText}=require('./adminUtils');
const{formatDateTextOnly}=require('../../../../../utils/hrProfileDate');

function sameNameMatch(_6,_7){
const _8=String(_6.label||'').trim().toLowerCase();
if(!_8)return null;
const _9=(_7||[]).filter((_a)=>String(_a.label||'').trim().toLowerCase()===_8);
return _9.length===1?_9[0]:null;
}

function buildFieldPlan(_b,_7){
const _c=new Set();
return(_b||[]).map((_6)=>{
const _d=(_7||[]).filter((_a)=>_a.type==='text'||_a.type===_6.type||_6.type==='text');
const _e=sameNameMatch(_6,_d);
const _a=_e&& !_c.has(_e.id)?_e:null;
if(_a)_c.add(_a.id);
return{
sourceFieldId:_6.id,
label:_6.label,
typeLabel:_6.type,
action:_a?'copy':'skip',
targetTemplateFieldId:_a?_a.id:'',
targetOptions:_d.map((_f)=>({id:_f.id,displayLabel:_f.label})),
targetIndex:_a?_d.findIndex((_f)=>_f.id===_a.id):0,
conflictPolicy:'keep'
};
});
}

function formatFieldValue(_g){
const _h=_g&&_g.value==null?'':String(_g.value);
return formatDateTextOnly(_h);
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
if(!this.data.canRequestProfileMigration&& !this.data.canExecuteProfileMigration)return _1('forbidden');
const _i=_2.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationVisible:true,crossOrgMigrationLoading:true});
this.callCloud('getCrossOrgMigrationContext',{})
.then((_j)=>{
if(!_2.isRequestCurrent(this,_i))return;
if(_j.status!=='success')return showShortToast(_j.message||_5.failed);
this.setData({
crossOrgMigrationOrgs:_j.visibleOrgs||[],
crossOrgMigrationTargetOrgName:((_j.visibleOrgs||[]).find(org=>org.id===_j.targetOrgId)||{}).name||_2.getSnapshot().orgName||'',
crossOrgMigrationMembers:[],crossOrgMigrationSelectedMembers:[],
canDirectCrossOrgMigration:Boolean(_j.canDirect),
crossOrgMigrationSourceOrgId:'',
crossOrgMigrationSourceFields:[],
crossOrgMigrationTargetFields:[],
crossOrgMigrationFieldPlan:[],
crossOrgMigrationReport:null,
crossOrgMigrationConflicts:[],
crossOrgMigrationToken:''
});
})
.catch((error)=>{if(_2.isRequestCurrent(this,_i))showShortToast(getErrorText(error,_5.failed));})
.then(()=>{if(_2.isRequestCurrent(this,_i))this.setData({crossOrgMigrationLoading:false});});
},

closeCrossOrgMigration(){
_2.beginRequest(this,'crossOrgMigration');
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
const _k=Number(e.detail.value);
const org=(this.data.crossOrgMigrationOrgs||[])[_k]||{};
const sourceOrgId=org.id||'';
const _i=_2.beginRequest(this,'crossOrgMigration');
this.setData({
crossOrgMigrationSourceOrgId:sourceOrgId,
crossOrgMigrationSourceIndex:_k,
crossOrgMigrationSourceOrgName:org.name||'',
crossOrgMigrationLoading:true,
crossOrgMigrationMembers:[],crossOrgMigrationSelectedMembers:[],
crossOrgMigrationFieldPlan:[],crossOrgMigrationToken:'',
crossOrgMigrationReport:[],crossOrgMigrationConflicts:[]
});
this.callCloud('getCrossOrgMigrationContext',{sourceOrgId})
.then((_j)=>{
if(!_2.isRequestCurrent(this,_i))return;
if(_j.status!=='success')return showShortToast(_j.message||_5.failed);
const _l=buildFieldPlan(_j.sourceFields||[],_j.targetFields||[]);
this.setData({
crossOrgMigrationSourceFields:_j.sourceFields||[],
crossOrgMigrationMembers:(_j.members||[]).map(_f=>({id:_f.personId,personId:_f.personId,name:_f.name})),
crossOrgMigrationSelectedMembers:[],
crossOrgMigrationTargetFields:_j.targetFields||[],
crossOrgMigrationFieldPlan:_l,
crossOrgMigrationReport:null,
crossOrgMigrationConflicts:[],
crossOrgMigrationToken:''
});
if(!_l.length)showShortToast(_5.noSourceFields);
})
.catch((error)=>{if(_2.isRequestCurrent(this,_i))showShortToast(getErrorText(error,_5.failed));})
.then(()=>{if(_2.isRequestCurrent(this,_i))this.setData({crossOrgMigrationLoading:false});});
},

resolveCrossOrgPersonIds(){
if(Array.isArray(this.data.crossOrgMigrationSelectedMembers))return this.data.crossOrgMigrationSelectedMembers.map(_f=>_f.personId).filter(Boolean);
const _m=new Set(this.data.selectedHrMemberIds||[]);
const _n=(this._hrProfileFilteredRows&&this._hrProfileFilteredRows.length)
?this._hrProfileFilteredRows
:(this.data.hrProfileRows||[]);
const ids=[];
_n.forEach((row)=>{
if(_m.has(row.id)&&row.personId)ids.push(row.personId);
});
return Array.from(new Set(ids));
},
onCrossOrgMembersChange(e){
this.setData({crossOrgMigrationSelectedMembers:e.detail.items||[],crossOrgMigrationToken:'',crossOrgMigrationReport:[],crossOrgMigrationConflicts:[]});
},

async previewCrossOrgMigration(){
if(this.data.crossOrgMigrationLoading||this.data.crossOrgMigrationSubmitting)return;
if(!this.data.canRequestProfileMigration&& !this.data.canExecuteProfileMigration)return _1('forbidden');
const sourceOrgId=this.data.crossOrgMigrationSourceOrgId;
if(!sourceOrgId)return showShortToast(_5.sourceOrgPlaceholder);
const personIds=this.resolveCrossOrgPersonIds();
if(!personIds.length)return showShortToast(_5.noMembers);
const fieldActions=(this.data.crossOrgMigrationFieldPlan||[]).map((_f)=>({
sourceFieldId:_f.sourceFieldId,
action:_f.action,
targetTemplateFieldId:_f.targetTemplateFieldId,
conflictPolicy:_f.conflictPolicy||'keep'
}));
const _i=_2.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationLoading:true,crossOrgMigrationToken:''});
try{
const _j=await this.callCloud('previewCrossOrgMigration',{sourceOrgId,personIds,fieldActions});
if(!_2.isRequestCurrent(this,_i))return;
if(_j.status!=='success'&&_j.status!=='mapping_blocked'){
return showShortToast(_j.message||_5.failed);
}
this.setData({
crossOrgMigrationToken:_j.status==='success'&& !(_j.blockers||[]).length?_j.switchToken||'':'',
crossOrgMigrationReport:_j.status==='mapping_blocked'
?(_j.blockers||[]).map((_f,_k)=>_3.detail(_f,_k,_4))
:[],
crossOrgMigrationConflicts:(_j.conflicts||[]).map((_f,_k)=>Object.assign({},_f,{_key:'c'+_k})),
crossOrgMigrationSummary:_j.summary||null
});
}catch(error){
if(_2.isRequestCurrent(this,_i))showShortToast(getErrorText(error,_5.failed));
}finally{
if(_2.isRequestCurrent(this,_i))this.setData({crossOrgMigrationLoading:false});
}
},

closeCrossOrgMigrationReport(){
this.setData({crossOrgMigrationReport:[],crossOrgMigrationToken:''});
},

onCrossOrgFieldActionChange(e){
const _k=Number(e.currentTarget.dataset.index);
const action=e.detail.value==='copy'?'copy':'skip';
const _l=(this.data.crossOrgMigrationFieldPlan||[]).slice();
if(!_l[_k])return;
_l[_k]=Object.assign({},_l[_k],{
action,
targetTemplateFieldId:action==='copy'?_l[_k].targetTemplateFieldId:'',
conflictPolicy:action==='copy'?(_l[_k].conflictPolicy||'keep'):'keep'
});
this.setData({crossOrgMigrationFieldPlan:_l,crossOrgMigrationToken:''});
},

onCrossOrgTargetChange(e){
const _k=Number(e.currentTarget.dataset.index);
const targetIndex=Number(e.detail.value);
const _l=(this.data.crossOrgMigrationFieldPlan||[]).slice();
if(!_l[_k])return;
const _o=_l[_k].targetOptions[targetIndex]||{};
_l[_k]=Object.assign({},_l[_k],{
targetIndex,
targetTemplateFieldId:_o.id||'',
action:_o.id?'copy':'skip'
});
this.setData({crossOrgMigrationFieldPlan:_l,crossOrgMigrationToken:''});
},

onCrossOrgConflictChange(e){
const _k=Number(e.currentTarget.dataset.index);
const _p=e.detail.value==='overwrite'?'overwrite':'keep';
const _q=(this.data.crossOrgMigrationConflicts||[]).slice();
if(!_q[_k])return;
_q[_k]=Object.assign({},_q[_k],{conflictPolicy:_p});
this.setData({crossOrgMigrationConflicts:_q,crossOrgMigrationToken:''});
},

batchCrossOrgConflict(e){
const _p=e.currentTarget.dataset.policy==='overwrite'?'overwrite':'keep';
const _q=(this.data.crossOrgMigrationConflicts||[]).map((_f)=>Object.assign({},_f,{conflictPolicy:_p}));
this.setData({crossOrgMigrationConflicts:_q,crossOrgMigrationToken:''});
},

buildCrossOrgFieldActions(){
return(this.data.crossOrgMigrationFieldPlan||[]).map((_f)=>{
const _r=(this.data.crossOrgMigrationConflicts||[])
.filter((_s)=>_s.sourceFieldId===_f.sourceFieldId);
const _p=_r.length&&_r.every((_s)=>_s.conflictPolicy==='overwrite')
?'overwrite':'keep';
return{
sourceFieldId:_f.sourceFieldId,
action:_f.action,
targetTemplateFieldId:_f.targetTemplateFieldId,
conflictPolicy:_p
};
});
},

async applyCrossOrgMigration(){
if(this.data.crossOrgMigrationLoading||this.data.crossOrgMigrationSubmitting)return;
if(this.data.canDirectCrossOrgMigration? !this.data.canExecuteProfileMigration:!this.data.canRequestProfileMigration)return _1('forbidden');
const sourceOrgId=this.data.crossOrgMigrationSourceOrgId;
const personIds=this.resolveCrossOrgPersonIds();
if(!sourceOrgId|| !personIds.length)return showShortToast(_5.noMembers);
if(!this.data.crossOrgMigrationToken||(this.data.crossOrgMigrationReport||[]).length)return showShortToast(_5.failed);
const _t=Boolean(this.data.canDirectCrossOrgMigration);
const _u=_t?'applyCrossOrgMigration':'submitCrossOrgMigrationRequest';
const _i=_2.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationSubmitting:true});
try{
const _j=await this.callCloud(_u,{
sourceOrgId,
personIds,
fieldActions:this.buildCrossOrgFieldActions(),
switchToken:this.data.crossOrgMigrationToken
});
if(!_2.isRequestCurrent(this,_i))return;
if(_j.status!=='success')return showShortToast(_j.message||_5.failed);
showShortToast(_t?_5.success:_5.submitted,'success');
this.closeCrossOrgMigration();
this.loadCrossOrgMigrationRequests();
}catch(error){
if(_2.isRequestCurrent(this,_i))showShortToast(getErrorText(error,_5.failed));
}finally{
if(_2.isRequestCurrent(this,_i))this.setData({crossOrgMigrationSubmitting:false});
}
},

async loadCrossOrgMigrationRequests(_v){
if(this._pageVisible===false)return;
if(!this.data.canReadProfileMigration){
if(_v)_1('forbidden');
return;
}
const _i=_2.beginRequest(this,'crossOrgRequests');
try{
const _j=await this.callCloud('listCrossOrgMigrationRequests',{});
if(this._pageVisible===false|| !_2.isRequestCurrent(this,_i))return;
if(_j.status!=='success')throw _j;
this.setData({
crossOrgMyRequests:_j.myRequests||[],
crossOrgPendingRequests:_j.pendingForMe||[]
});
}catch(error){
if(_v&&this._pageVisible!==false&&_2.isRequestCurrent(this,_i)){
showShortToast(getErrorText(error,_5.failed));
}
}
},

async reviewCrossOrgMigrationRequest(e){
if(!this.data.canApproveProfileMigration)return _1('forbidden');
const id=e.currentTarget.dataset.id;
const action=e.currentTarget.dataset.action;
if(action==='reject'){
const _w=this;
_0.showModal({
title:_5.reject,
editable:true,
placeholderText:_5.rejectReasonPlaceholder,
success(res){
const reason=String(res.content||'').trim();
if(!res.confirm)return;
if(!reason)return showShortToast(_5.rejectReasonPlaceholder);
_w.submitCrossOrgReview(id,'reject',reason);
}
});
return;
}
this.submitCrossOrgReview(id,'approve','');
},

async submitCrossOrgReview(id,action,reason){
if(!this.data.canApproveProfileMigration)return _1('forbidden');
try{
const _j=await this.callCloud('reviewCrossOrgMigrationRequest',{id,action,reason});
if(_j.status!=='success')return showShortToast(_j.message||_5.failed);
showShortToast(_5.reviewed,'success');
this.loadCrossOrgMigrationRequests();
}catch(error){
showShortToast(getErrorText(error,_5.failed));
}
},

async cancelCrossOrgMigrationRequest(e){
if(!this.data.canRequestProfileMigration)return _1('forbidden');
const id=e.currentTarget.dataset.id;
try{
const _j=await this.callCloud('cancelCrossOrgMigrationRequest',{id});
if(_j.status!=='success')return showShortToast(_j.message||_5.failed);
showShortToast(_5.cancelled,'success');
this.loadCrossOrgMigrationRequests();
}catch(error){
showShortToast(getErrorText(error,_5.failed));
}
},

async loadPersonOrgProfiles(personId){
if(!personId)return;
this.setData({personOrgProfilesLoading:true,personOrgProfiles:[],personOrgProfilesPersonId:personId});
try{
const _j=await this.callCloud('getPersonOrgProfiles',{personId});
if(_j.status!=='success')return;
const _x=(_j.groups||[]).map((_y)=>Object.assign({},_y,{
fields:(_y.fields||[]).map((_g)=>Object.assign({},_g,{
value:formatFieldValue(_g)
}))
}));
const _z=_x.filter((_y)=>_y.isCurrent)[0]||null;
this.setData({
personOrgProfiles:_x,
currentOrgName:_z?_z.orgName:'',
orgProfileCurrentExpanded:true,
otherOrgProfileGroups:_x.filter((_y)=> !_y.isCurrent).map((_y)=>Object.assign({},_y,{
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
const _k=Number(e.currentTarget.dataset.index);
const _x=(this.data.otherOrgProfileGroups||[]).slice();
if(!_x[_k])return;
_x[_k]=Object.assign({},_x[_k],{expanded:!_x[_k].expanded});
this.setData({otherOrgProfileGroups:_x});
},

openPersonOrgProfiles(){
let personId='';
const _10=this.data.detailHrProfile||{};
if(_10.personId)personId=_10.personId;
if(!personId){
const _n=this.data.hrProfileRows||[];
const row=_n.find((_f)=>_f.id===this.data.detailHrId);
if(row&&row.personId)personId=row.personId;
}
if(!personId)return showShortToast(_5.failed);
this.loadPersonOrgProfiles(personId);
},

togglePersonOrgProfile(e){
const _k=Number(e.currentTarget.dataset.index);
const _x=(this.data.personOrgProfiles||[]).slice();
if(!_x[_k])return;
_x[_k]=Object.assign({},_x[_k],{expanded:!_x[_k].expanded});
this.setData({personOrgProfiles:_x});
}
}
});
