const appToast=require('../../../../../../../../utils/appToast');
const m=require('../../../../../utils/actionFeedback');
const f=require('../../../../../../../../utils/orgSession');
const G=require('../../../../../utils/hrValueValidation');
const H=require('../../../../../locales/zh-CN/hrValueValidation');
const d=require('../../../../../../../../locales/zh-CN/hrProfileMigration');
const v=require('../../../../../../../../locales/zh-CN/requestFeedback');
const{showShortToast,getErrorText,formatHrProfileValue}=require('./adminUtils');

function sameNameMatch(k,q){
const w=String(k.label||'').trim().toLowerCase();
if(!w)return null;
const x=(q||[]).filter((j)=>String(j.label||'').trim().toLowerCase()===w);
return x.length===1?x[0]:null;
}

function buildFieldPlan(I,q){
const y=new Set();
return(I||[]).map((k)=>{
const r=(q||[]).filter((j)=>j.type==='text'||j.type===k.type||k.type==='text');
const s=sameNameMatch(k,r);
const j=s&& !y.has(s.id)?s:null;
if(j)y.add(j.id);
return{
sourceFieldId:k.id,
label:k.label,
typeLabel:k.type,
action:j?'copy':'skip',
targetTemplateFieldId:j?j.id:'',
targetOptions:r.map((c)=>({id:c.id,displayLabel:c.label})),
targetIndex:j?r.findIndex((c)=>c.id===j.id):0,
conflictPolicy:'keep'
};
});
}

function detailPersonId(t){
const z=t.detailHrProfile||{};
if(z.personId)return z.personId;
const row=(t.hrProfileRows||[]).find(c=>c.id===t.detailHrId);
return row&&row.personId||'';
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('toggleOrgProfileGroup')],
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
if(!this.data.canRequestProfileMigration&& !this.data.canExecuteProfileMigration)return m('forbidden');
const g=f.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationVisible:true,crossOrgMigrationLoading:true});
this.callCloud('getCrossOrgMigrationContext',{})
.then((a)=>{
if(!f.isRequestCurrent(this,g))return;
if(a.status!=='success')return showShortToast(a.message||d.failed);
this.setData({
crossOrgMigrationOrgs:a.visibleOrgs||[],
crossOrgMigrationTargetOrgName:((a.visibleOrgs||[]).find(org=>org.id===a.targetOrgId)||{}).name||f.getSnapshot().orgName||'',
crossOrgMigrationMembers:[],crossOrgMigrationSelectedMembers:[],
canDirectCrossOrgMigration:Boolean(a.canDirect),
crossOrgMigrationSourceOrgId:'',
crossOrgMigrationSourceFields:[],
crossOrgMigrationTargetFields:[],
crossOrgMigrationFieldPlan:[],
crossOrgMigrationReport:null,
crossOrgMigrationConflicts:[],
crossOrgMigrationToken:''
});
})
.catch((error)=>{if(f.isRequestCurrent(this,g))showShortToast(getErrorText(error,d.failed));})
.then(()=>{if(f.isRequestCurrent(this,g))this.setData({crossOrgMigrationLoading:false});});
},

closeCrossOrgMigration(){
f.beginRequest(this,'crossOrgMigration');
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
const b=Number(e.detail.value);
const org=(this.data.crossOrgMigrationOrgs||[])[b]||{};
const sourceOrgId=org.id||'';
const g=f.beginRequest(this,'crossOrgMigration');
this.setData({
crossOrgMigrationSourceOrgId:sourceOrgId,
crossOrgMigrationSourceIndex:b,
crossOrgMigrationSourceOrgName:org.name||'',
crossOrgMigrationLoading:true,
crossOrgMigrationMembers:[],crossOrgMigrationSelectedMembers:[],
crossOrgMigrationFieldPlan:[],crossOrgMigrationToken:'',
crossOrgMigrationReport:[],crossOrgMigrationConflicts:[]
});
this.callCloud('getCrossOrgMigrationContext',{sourceOrgId})
.then((a)=>{
if(!f.isRequestCurrent(this,g))return;
if(a.status!=='success')return showShortToast(a.message||d.failed);
const h=buildFieldPlan(a.sourceFields||[],a.targetFields||[]);
this.setData({
crossOrgMigrationSourceFields:a.sourceFields||[],
crossOrgMigrationMembers:(a.members||[]).map(c=>({id:c.personId,personId:c.personId,name:c.name})),
crossOrgMigrationSelectedMembers:[],
crossOrgMigrationTargetFields:a.targetFields||[],
crossOrgMigrationFieldPlan:h,
crossOrgMigrationReport:null,
crossOrgMigrationConflicts:[],
crossOrgMigrationToken:''
});
if(!h.length)showShortToast(d.noSourceFields);
})
.catch((error)=>{if(f.isRequestCurrent(this,g))showShortToast(getErrorText(error,d.failed));})
.then(()=>{if(f.isRequestCurrent(this,g))this.setData({crossOrgMigrationLoading:false});});
},

resolveCrossOrgPersonIds(){
if(Array.isArray(this.data.crossOrgMigrationSelectedMembers))return this.data.crossOrgMigrationSelectedMembers.map(c=>c.personId).filter(Boolean);
const J=new Set(this.data.selectedHrMemberIds||[]);
const K=(this._hrProfileFilteredRows&&this._hrProfileFilteredRows.length)
?this._hrProfileFilteredRows
:(this.data.hrProfileRows||[]);
const ids=[];
K.forEach((row)=>{
if(J.has(row.id)&&row.personId)ids.push(row.personId);
});
return Array.from(new Set(ids));
},
onCrossOrgMembersChange(e){
this.setData({crossOrgMigrationSelectedMembers:e.detail.items||[],crossOrgMigrationToken:'',crossOrgMigrationReport:[],crossOrgMigrationConflicts:[]});
},

async previewCrossOrgMigration(){
if(this.data.crossOrgMigrationLoading||this.data.crossOrgMigrationSubmitting)return;
if(!this.data.canRequestProfileMigration&& !this.data.canExecuteProfileMigration)return m('forbidden');
const sourceOrgId=this.data.crossOrgMigrationSourceOrgId;
if(!sourceOrgId)return showShortToast(d.sourceOrgPlaceholder);
const personIds=this.resolveCrossOrgPersonIds();
if(!personIds.length)return showShortToast(d.noMembers);
const fieldActions=(this.data.crossOrgMigrationFieldPlan||[]).map((c)=>({
sourceFieldId:c.sourceFieldId,
action:c.action,
targetTemplateFieldId:c.targetTemplateFieldId,
conflictPolicy:c.conflictPolicy||'keep'
}));
const g=f.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationLoading:true,crossOrgMigrationToken:''});
try{
const a=await this.callCloud('previewCrossOrgMigration',{sourceOrgId,personIds,fieldActions});
if(!f.isRequestCurrent(this,g))return;
if(a.status!=='success'&&a.status!=='mapping_blocked'){
return showShortToast(a.message||d.failed);
}
this.setData({
crossOrgMigrationToken:a.status==='success'&& !(a.blockers||[]).length?a.switchToken||'':'',
crossOrgMigrationReport:a.status==='mapping_blocked'
?(a.blockers||[]).map((c,b)=>G.detail(c,b,H))
:[],
crossOrgMigrationConflicts:(a.conflicts||[]).map((c,b)=>Object.assign({},c,{_key:'c'+b})),
crossOrgMigrationSummary:a.summary||null
});
}catch(error){
if(f.isRequestCurrent(this,g))showShortToast(getErrorText(error,d.failed));
}finally{
if(f.isRequestCurrent(this,g))this.setData({crossOrgMigrationLoading:false});
}
},

closeCrossOrgMigrationReport(){
this.setData({crossOrgMigrationReport:[],crossOrgMigrationToken:''});
},

onCrossOrgFieldActionChange(e){
const b=Number(e.currentTarget.dataset.index);
const action=e.detail.value==='copy'?'copy':'skip';
const h=(this.data.crossOrgMigrationFieldPlan||[]).slice();
if(!h[b])return;
h[b]=Object.assign({},h[b],{
action,
targetTemplateFieldId:action==='copy'?h[b].targetTemplateFieldId:'',
conflictPolicy:action==='copy'?(h[b].conflictPolicy||'keep'):'keep'
});
this.setData({crossOrgMigrationFieldPlan:h,crossOrgMigrationToken:''});
},

onCrossOrgTargetChange(e){
const b=Number(e.currentTarget.dataset.index);
const targetIndex=Number(e.detail.value);
const h=(this.data.crossOrgMigrationFieldPlan||[]).slice();
if(!h[b])return;
const A=h[b].targetOptions[targetIndex]||{};
h[b]=Object.assign({},h[b],{
targetIndex,
targetTemplateFieldId:A.id||'',
action:A.id?'copy':'skip'
});
this.setData({crossOrgMigrationFieldPlan:h,crossOrgMigrationToken:''});
},

onCrossOrgConflictChange(e){
const b=Number(e.currentTarget.dataset.index);
const o=e.detail.value==='overwrite'?'overwrite':'keep';
const n=(this.data.crossOrgMigrationConflicts||[]).slice();
if(!n[b])return;
n[b]=Object.assign({},n[b],{conflictPolicy:o});
this.setData({crossOrgMigrationConflicts:n,crossOrgMigrationToken:''});
},

batchCrossOrgConflict(e){
const o=e.currentTarget.dataset.policy==='overwrite'?'overwrite':'keep';
const n=(this.data.crossOrgMigrationConflicts||[]).map((c)=>Object.assign({},c,{conflictPolicy:o}));
this.setData({crossOrgMigrationConflicts:n,crossOrgMigrationToken:''});
},

buildCrossOrgFieldActions(){
return(this.data.crossOrgMigrationFieldPlan||[]).map((c)=>{
const B=(this.data.crossOrgMigrationConflicts||[])
.filter((u)=>u.sourceFieldId===c.sourceFieldId);
const o=B.length&&B.every((u)=>u.conflictPolicy==='overwrite')
?'overwrite':'keep';
return{
sourceFieldId:c.sourceFieldId,
action:c.action,
targetTemplateFieldId:c.targetTemplateFieldId,
conflictPolicy:o
};
});
},

async applyCrossOrgMigration(){
if(this.data.crossOrgMigrationLoading||this.data.crossOrgMigrationSubmitting)return;
if(this.data.canDirectCrossOrgMigration? !this.data.canExecuteProfileMigration:!this.data.canRequestProfileMigration)return m('forbidden');
const sourceOrgId=this.data.crossOrgMigrationSourceOrgId;
const personIds=this.resolveCrossOrgPersonIds();
if(!sourceOrgId|| !personIds.length)return showShortToast(d.noMembers);
if(!this.data.crossOrgMigrationToken||(this.data.crossOrgMigrationReport||[]).length)return showShortToast(d.failed);
const C=Boolean(this.data.canDirectCrossOrgMigration);
const L=C?'applyCrossOrgMigration':'submitCrossOrgMigrationRequest';
const g=f.beginRequest(this,'crossOrgMigration');
this.setData({crossOrgMigrationSubmitting:true});
try{
const a=await this.callCloud(L,{
sourceOrgId,
personIds,
fieldActions:this.buildCrossOrgFieldActions(),
switchToken:this.data.crossOrgMigrationToken
});
if(!f.isRequestCurrent(this,g))return;
if(a.status!=='success')return showShortToast(a.message||d.failed);
showShortToast(C?d.success:d.submitted,'success');
this.closeCrossOrgMigration();
this.loadCrossOrgMigrationRequests();
}catch(error){
if(f.isRequestCurrent(this,g))showShortToast(getErrorText(error,d.failed));
}finally{
if(f.isRequestCurrent(this,g))this.setData({crossOrgMigrationSubmitting:false});
}
},

async loadCrossOrgMigrationRequests(D){
if(this._pageVisible===false)return;
if(!this.data.canReadProfileMigration){
if(D)m('forbidden');
return;
}
const g=f.beginRequest(this,'crossOrgRequests');
try{
const a=await this.callCloud('listCrossOrgMigrationRequests',{});
if(this._pageVisible===false|| !f.isRequestCurrent(this,g))return;
if(a.status!=='success')throw a;
this.setData({
crossOrgMyRequests:a.myRequests||[],
crossOrgPendingRequests:a.pendingForMe||[]
});
}catch(error){
if(D&&this._pageVisible!==false&&f.isRequestCurrent(this,g)){
showShortToast(getErrorText(error,d.failed));
}
}
},

async reviewCrossOrgMigrationRequest(e){
if(!this.data.canApproveProfileMigration)return m('forbidden');
const id=e.currentTarget.dataset.id;
const action=e.currentTarget.dataset.action;
if(action==='reject'){
const M=this;
appToast.showModal({
title:d.reject,
editable:true,
placeholderText:d.rejectReasonPlaceholder,
success(res){
const reason=String(res.content||'').trim();
if(!res.confirm)return;
if(!reason)return showShortToast(d.rejectReasonPlaceholder);
M.submitCrossOrgReview(id,'reject',reason);
}
});
return;
}
this.submitCrossOrgReview(id,'approve','');
},

async submitCrossOrgReview(id,action,reason){
if(!this.data.canApproveProfileMigration)return m('forbidden');
try{
const a=await this.callCloud('reviewCrossOrgMigrationRequest',{id,action,reason});
if(a.status!=='success')return showShortToast(a.message||d.failed);
showShortToast(d.reviewed,'success');
this.loadCrossOrgMigrationRequests();
}catch(error){
showShortToast(getErrorText(error,d.failed));
}
},

async cancelCrossOrgMigrationRequest(e){
if(!this.data.canRequestProfileMigration)return m('forbidden');
const id=e.currentTarget.dataset.id;
try{
const a=await this.callCloud('cancelCrossOrgMigrationRequest',{id});
if(a.status!=='success')return showShortToast(a.message||d.failed);
showShortToast(d.cancelled,'success');
this.loadCrossOrgMigrationRequests();
}catch(error){
showShortToast(getErrorText(error,d.failed));
}
},

async loadPersonOrgProfiles(personId=detailPersonId(this.data)){
const E=this.data.detailHrId;
const N=this._hrPersonDetailRequestId;
const sameDetail=()=>this._pageVisible!==false&&this.data.hasPermission!==false
&&this.data.showHrPersonDetail&& !this.data.loadingDetailHr
&&this.data.isSuperAdmin&&this.data.canBrowseHrInfo&&this._hrPersonDetailRequestId===N
&&this.data.detailHrId===E&&detailPersonId(this.data)===personId;
if(!E|| !personId|| !sameDetail())return;
const g=f.beginRequest(this,'hrPersonOrgProfiles');
const current=()=>sameDetail()&&f.isRequestCurrent(this,g);
this.setData({personOrgProfilesLoading:true,personOrgProfilesPersonId:personId});
try{
const a=await this.callCloud('getPersonOrgProfiles',{personId});
if(!current())return;
if(!a||a.status!=='success'||a.personId!==personId|| !Array.isArray(a.groups))throw a;
const i=a.groups.map((l)=>Object.assign({},l,{
fields:(l.fields||[]).map((p)=>Object.assign({},p,{
value:formatHrProfileValue(p.type,p.value),
pendingValue:formatHrProfileValue(p.type,p.pendingValue)
}))
}));
const F=i.find(l=>l.isCurrent);
this.setData({
personOrgProfilesLoading:false,
personOrgProfiles:i,
currentOrgName:F?F.orgName:'',
otherOrgProfileGroups:i.filter((l)=> !l.isCurrent).map((l)=>Object.assign({},l,{
expanded:false
}))
});
}catch(error){
if(!current())return;
this.setData({personOrgProfilesLoading:false});
if(error&&error.silent)return;
appToast.showModal({
title:d.orgProfilesTitle,content:v.partialRead,confirmText:v.retryAction,
success:O=>{
if(O.confirm&&current())this.loadPersonOrgProfiles(personId);
}
});
}
},

toggleOrgProfileGroup(e){
if(e.currentTarget.dataset.org==='current'){
this.setData({orgProfileCurrentExpanded:!this.data.orgProfileCurrentExpanded});
return;
}
const b=Number(e.currentTarget.dataset.index);
const i=(this.data.otherOrgProfileGroups||[]).slice();
if(!i[b])return;
i[b]=Object.assign({},i[b],{expanded:!i[b].expanded});
this.setData({otherOrgProfileGroups:i});
},

openPersonOrgProfiles(){
const personId=detailPersonId(this.data);
if(!personId)return showShortToast(d.failed);
return this.loadPersonOrgProfiles(personId);
},

togglePersonOrgProfile(e){
const b=Number(e.currentTarget.dataset.index);
const i=(this.data.personOrgProfiles||[]).slice();
if(!i[b])return;
i[b]=Object.assign({},i[b],{expanded:!i[b].expanded});
this.setData({personOrgProfiles:i});
}
}
});
