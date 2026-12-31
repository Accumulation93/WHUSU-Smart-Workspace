const appToast=require('../../../../../../../../utils/appToast');
const _6=require('../../../../../utils/workGroupScope');
const B=require('../../../../../utils/actionFeedback');
const t=require('../../../../../locales/zh-CN/scoringExtension');
const d=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/publicationBehavior');
const{format:localeFormat}=require('../../../../../locales/runtime');


const U=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const{saveAndShareFile}=require('../../../../../utils/tableFile');
const s=require('../../../../../../../../utils/orgSession');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');
const _1a=require('./designationCandidateView');
const E=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _o=require('../../../../../../../../locales/zh-CN/home');
const _1b=_o.text;
const _p=require('../../../../../../../../locales/zh-CN/scoringPublication').awardSelection;
const F=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const M=require('../../../../../../../../utils/pickerList');
const _1c=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{publicationObjects,objectChoiceFilters}=require('../../../../../utils/scoringObjectChoices');
function publicationObjectFilters(options){
return objectChoiceFilters(options,_1c.department,t)||null;
}

const O=[{value:'all_objects',label:t.allObjects},{value:'object_groups',label:t.objectGroups},{value:'specific_objects',label:t.specifiedObjects}];
function isObject(k){return k.data.publicationTargetKind==='object';}
function objectMatches(n,row){return n.scopeType==='all_objects'||n.scopeType==='specific_objects'&&(n.objectIds||[]).indexOf(row.id)>=0||n.scopeType==='object_groups'&&(n.groupNames||[]).indexOf(row.groupName)>=0;}
function objectClause(l){
return{
objectIds:l.clauseScopeType==='specific_objects'?l.clauseObjectIds||[]:[],
groupNames:l.clauseScopeType==='object_groups'?l.clauseGroupNames||[]:[]
};
}
function draftSignature(k){
return{
published:!!k.data.publicationForm.isPublished,
view:JSON.stringify(k.data.pubViewRuleForm),
merit:JSON.stringify(k.data.pubMeritRuleForm)
};
}

function hasPublicationDraft(k){
const Y=k._publicationDraftSignature;
if(!Y)return false;
const _7=draftSignature(k);
return _7.published!==Y.published||_7.view!==Y.view||_7.merit!==Y.merit;
}


function currentPublication(k){
const l=k.data.publicationForm;
const _1d=s.getSnapshot();
const _1e=k._pageVisibilityGeneration;
const tab=k.data.activeTab;
return()=>k._pageVisible!==false&&k._pageVisibilityGeneration===_1e
&&k.data.activeTab===tab&&k.data.publicationForm===l&&s.isCurrent(_1d);
}
function confirmRuleDeletion(k,content,_1f,Z){
const o=currentPublication(k);
const activityId=k.data.publicationForm.activityId;
appToast.showModal({
title:Z?d.copy_1338b7f36a:d.copy_7f31eec657,
content,
success:async res=>{
if(!res.confirm|| !o()|| !requirePublicationWrite(k,'delete'))return;
try{
const h=await _1f();
if(!o())return;
if(h.status!=='success')throw createResultError(h);
const title=Z?localeFormat(d.copy_813300cf46,[h.count||Z]):d.copy_5398fec054;
appToast.showToast({title,icon:'success'});
}catch(error){
if(!o())return;
appToast.showToast({title:getErrorText(error,d.copy_076bb5d383),icon:'none'});
if(!Z)return;
}
await k.loadPublicationData(activityId);
}
});
}

async function generatePublicationRules(k,_8,_1g){
if((k.data.loadingMap||{})[_8]|| !requirePublicationWrite(k,'update'))return;
const{id,activityId}=k.data.publicationForm;
if(!id)return appToast.showToast({title:d.copy_477934f658,icon:'none'});
const o=currentPublication(k);
k.setLoading(_8,true);
try{
const h=await _1g(id);
if(!o())return;
if(h.status!=='success')throw createResultError(h);
const _0=[];
if(h.createdCount>0)_0.push(localeFormat(d.copy_d50cdab568,[h.createdCount]));
if(h.skippedCount>0)_0.push(localeFormat(d.copy_01ed9fb4f4,[h.skippedCount]));
appToast.showToast({title:_0.length?_0.join('，'):d.copy_2b3035d391,icon:'success'});
await k.loadPublicationData(activityId);
}catch(e){
if(o())appToast.showToast({title:getErrorText(e,d.copy_9662ceba48),icon:'none'});
}finally{k.setLoading(_8,false);}
}

function natureFields(k,l){
const q=l||{},N=k.data.publicationNatures||[],identities=k.data.identityList||[];
const p=q.natureIds||[],_9=q.clauseNatureIds||[];
return Object.assign({},q,{
natureIds:p,clauseNatureIds:_9,clauseObjectQuotaText:t.exactObjectQuota.replace('{count}',q.clauseQuotaLimit||0),
clauseObjectIds:q.clauseObjectIds||[],clauseGroupNames:q.clauseGroupNames||[],
clauseSelectedObjects:M(k.data.publicationObjectCandidates).filter(j=>(q.clauseObjectIds||[]).indexOf(j.id)>=0),
clauseGroupSummary:(q.clauseGroupNames||[]).length?U.objectGroupSummary(q.clauseGroupNames):t.chooseObjectGroups,
natureOptions:N.map(j=>Object.assign({},j,{selected:p.indexOf(j.id)>=0})),
clauseNatureOptions:N.map(j=>Object.assign({},j,{selected:_9.indexOf(j.id)>=0})),
applicableIdentities:identities.filter(j=>(j.natureIds||[]).some(id=>p.indexOf(id)>=0)),
clauseApplicableIdentities:identities.filter(j=>(j.natureIds||[]).some(id=>_9.indexOf(id)>=0))
});
}
function confirmNatureChange(_1h){
return new Promise(C=>appToast.showModal({title:F.legacyScopeChangeTitle,
content:F.legacyScopeChangeHelp(_1h),success:h=>C(Boolean(h.confirm)),fail:()=>C(false)}));
}
const _q=[
{value:'all_people',aliases:['all_people','identity_only'],label:E.meritScopeOrganization},
{value:'same_department_identity',aliases:['same_department_identity','same_department_all'],label:E.meritScopeDepartment},
{value:'same_work_group_identity',aliases:['same_work_group_identity','same_work_group_all'],label:E.meritScopeWorkGroup}
];
function meritScopeOptions(o){return _q.map(j=>({value:j.aliases.indexOf(o)>=0?o:j.value,label:j.label}));}
function scopeLabel(q,K){
const _r=O.find(j=>j.value===q);if(_r)return _r.label;
const _s=K?_q.find(j=>j.aliases.indexOf(q)>=0):U.VIEW_SCOPE_OPTIONS.find(j=>j.value===q);
return _s?_s.label:(K?E.meritScopeUnknown:_1b.publicationGroupUnknown);
}
function presentRules(v,K,N){
const natureLabel=ids=>ids?N.filter(_a=>ids.indexOf(_a.id)>=0).map(_a=>_a.name).join(' · ')
||F.mappingInvalid:F.legacyScope;
return(v||[]).map(row=>Object.assign({},row,{
natureLabel:natureLabel(row.natureIds),
clauses:(row.clauses||[]).map(n=>Object.assign({},n,{
natureLabel:natureLabel(n.natureIds),
scopeLabel:scopeLabel(n.scopeType,K),
targetIdentity:K||['same_department_identity','same_work_group_identity'].indexOf(n.scopeType)>=0?n.targetIdentity:''
}))
}));
}
function confirmReplaceRules(v,K){
return new Promise(C=>appToast.showModal({
title:K?E.applySelectedMeritRules:E.applySelectedViewRules,
content:[K?E.replaceMeritRuleClausesConfirm:E.replaceViewRuleClausesConfirm,...v.map(row=>[row.granteeDepartment,row.granteeIdentity].filter(Boolean).join(' · '))].join('\n'),
success:h=>C(Boolean(h.confirm)),fail:()=>C(false)
}));
}

function canPublish(k,G){
if(k.data.publicationLoadFailed||k.data.loadingMap&&k.data.loadingMap.publications|| !s.isCurrent(k._publicationLoadedSession)||k._publicationLoadedActivity!==String((k.data.publicationForm||{}).activityId||''))return false;
if(k.data.authorizationEnforced){
return(k.data.actionCapabilities||{})['scoring.publications.'+G]===true
&&(G==='create'?k.data.publicationCanCreate===true:(k.data.publicationAccess||{})[G]===true);
}
return k.data.isSuperAdmin||(k.data.user&&k.data.user.permissions||{})[G==='delete'?'scoring.publications.delete':'scoring.publications']===true;
}

function requirePublicationWrite(k,G){
if(canPublish(k,G))return true;
if(k._pageVisible!==false&&s.isCurrent(k._publicationLoadedSession)
&& !(k.data.loadingMap||{}).publications){
const _1i=k.data.publicationLoadFailed||k._publicationLoadedActivity!==String((k.data.publicationForm||{}).activityId||'');
B(_1i?'changed':'forbidden');
}
return false;
}


function filteredPublicationRules(key,v,P){
const all=d.copy_31d4595959;
return{
[key+'Filters']:P,
[key+'ListView']:v.filter(row=>
(P.department===all||row.granteeDepartment===P.department)&&
(P.identity===all||row.granteeIdentity===P.identity)),
[key+'SelectedIds']:{},
[key+'AllSelected']:false
};
}

function publicationRuleState(key,v,z){
const all=d.copy_31d4595959;
const options=field=>[all,...Array.from(new Set(v.map(row=>row[field]).filter(Boolean)))
.sort((a,b)=>a.localeCompare(b,'zh-CN'))];
const departments=options('granteeDepartment');
const identities=options('granteeIdentity');
return{
[key+'List']:v,
[key+'FilterOptions']:{departments,identities},
...filteredPublicationRules(key,v,{
department:z&&departments.includes(z.department)?z.department:all,
identity:z&&identities.includes(z.identity)?z.identity:all
})
};
}

function changePublicationFilter(k,key,_t){
const field=_t.currentTarget.dataset.field;
const options=k.data[key+'FilterOptions'][field==='identity'?'identities':'departments'];
const q=options[Number(_t.detail.value)];
if(!q||k.data[key+'Filters'][field]===q)return;
k.setData(filteredPublicationRules(key,k.data[key+'List'],{...k.data[key+'Filters'],[field]:q}));
}

function selectPublicationRules(k,key,G,id){
const v=k.data[key+'ListView'];
if(!v.length||(!canPublish(k,'update')&& !canPublish(k,'delete')))return;
if(G==='one'&& !v.some(row=>row.id===id))return;
const z=k.data[key+'SelectedIds'];
const p={};
for(const row of v){
const _1j=G==='all'? !k.data[key+'AllSelected']
:(G==='reverse'||row.id===id)? !z[row.id]:z[row.id];
if(_1j)p[row.id]=true;
}
k.setData({[key+'SelectedIds']:p,[key+'AllSelected']:v.every(row=>p[row.id])});
}

function emptyMeritSummaryState(){
return{
meritSummaryGroups:[],
meritSummaryFilteredGroups:[],
meritSummaryDeptOptions:[d.copy_31d4595959],
meritSummaryIdentOptions:[d.copy_31d4595959],
meritSummaryWgOptions:[{label:d.copy_31d4595959,departmentName:''}],
meritSummaryWgIndex:0,
meritSummaryFilterDept:d.copy_31d4595959,
meritSummaryFilterIdent:d.copy_31d4595959,
meritSummaryFilterWg:d.copy_31d4595959,
meritSummaryLoading:false,
meritSummaryLoaded:false,
meritSummaryLoadFailed:false,
expandedMeritSummaryClauseId:''
};
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!applyMeritSummaryFilters applyPubBatchFilter buildPubScorerCategoryList closeDesignationPicker confirmPublicationBatchNatures confirmPublicationNatures confirmPublicationObjectPicker confirmSharedDesignationPicker getGradeBandColor loadMeritListSummary loadPublicationActivityOptions loadPublicationData onClauseGradeBandInput onMeritSummaryFilterChange onPubBatchFilterChange onPubMeritClauseQuotaInput onPubMeritRuleFilterChange onPubViewRuleFilterChange reverseSelectBatch saveDesignations toggleBatchSelection togglePublicationRuleDetails toggleSelectAllBatch validatePublicationObjectClause')],
data:{publicationTargetKind:'person',publicationObjectCandidates:[],publicationObjectGroups:[],publicationObjectPickerFilters:null,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationCopy:d,publicationNatureCopy:F,publicationNatures:[],publicationLoadFailed:false,meritScopeOptions:meritScopeOptions('all_people')},
methods:{
async togglePublicationNature(e){
const H=e.currentTarget.dataset.form,n=e.currentTarget.dataset.clause==='true';
if(['pubViewRuleForm','pubMeritRuleForm'].indexOf(H)<0)return;
const Q=this.data[H],key=n?'clauseNatureIds':'natureIds',id=e.currentTarget.dataset.id;
if(!(this.data.publicationNatures||[]).some(j=>j.id===id))return;
const ids=(Q[key]||[]).indexOf(id)>=0?Q[key].filter(q=>q!==id):[...(Q[key]||[]),id];
const field=n?'clauseTargetIdentityId':'granteeIdentityId',_1k=n?'clauseTargetIdentity':'granteeIdentity';
const _b=Object.assign({},Q,{[key]:ids});
const p=(this.data.identityList||[]).find(j=>j.id===Q[field]);
if(p&& !(p.natureIds||[]).some(q=>ids.indexOf(q)>=0)){
const _c=s.getSnapshot();
const _d=await new Promise(C=>appToast.showModal({title:F.incompatibleSelectionTitle,
content:[F.incompatibleSelectionHelp,p.name].join('\n'),success:h=>C(Boolean(h.confirm)),fail:()=>C(false)}));
if(!_d|| !s.isCurrent(_c)||this.data[H]!==Q)return;
_b[field]='';_b[_1k]='';
}
this.setData({[H]:natureFields(this,_b)});
},
async confirmPublicationNatures(l){
const _u=isObject(this)?[l]:[l].concat(l.clauses||[]);
if(isObject(this)&&(l.clauses||[]).some(n=>n.scopeType==='specific_objects'&& !(n.objectIds||[]).length||n.scopeType==='object_groups'&& !(n.groupNames||[]).length)){appToast.showToast({title:t.errors.invalidObjectScope,icon:'none'});return false;}
if(_u.some(j=> !Array.isArray(j.natureIds)|| !j.natureIds.length)){
appToast.showToast({title:F.selectNatureRequired,icon:'none'});return false;
}
const _c=s.getSnapshot();
for(const entry of _u.filter(j=>j.legacyNatureScope)){
if(!await confirmNatureChange((this.data.publicationNatures||[]).filter(j=>entry.natureIds.indexOf(j.id)>=0).map(j=>j.name)))return false;
if(!s.isCurrent(_c))return false;
}
return true;
},
async confirmPublicationBatchNatures(l,v){
if(!await this.confirmPublicationNatures(l))return false;
if(v.some(row=> !row.natureIds)){
return confirmNatureChange((this.data.publicationNatures||[]).filter(j=>l.natureIds.indexOf(j.id)>=0).map(j=>j.name));
}
return true;
},
retryPublicationData(){
if(this.data.publicationCandidatesLoadFailed)return this.loadPublicationActivityOptions();
return this.loadPublicationData(this.data.publicationForm.activityId);
},
async loadPublicationActivityOptions(w){
const D=s.beginRequest(this,'publicationActivityOptions');
this.setData({publicationsLoading:true,publicationCanCreate:false,publicationAccess:{},
publicationCandidatesLoadFailed:false,publicationLoadFailed:false});
try{
let options;
let _e;
if(this.data.authorizationEnforced){
const h=await this.callCloud('listScorePublicationActivities',{});
if(h.status!=='success')throw createResultError(h);
options=h.list||[];
_e=h.currentActivityId;
}else{
await this.loadActivityList();
options=this.data.activityList;
_e=this.data.currentActivityId;
}
if(!s.isRequestCurrent(this,D))return;
const z=String(this.data.publicationForm.activityId||'');
const p=options.find(I=>I.id===z)
||options.find(I=>I.id===_e)||options[0];
const activityId=p?p.id:'';
const _v=w&&w.activityId===activityId&&z===activityId;
this.setData({
publicationActivityOptions:options,
publicationForm:{id:'',activityId,activityName:p?p.name:'',
isPublished:_v?this.data.publicationForm.isPublished:false}
});
await this.loadPublicationData(activityId,_v?w:undefined);
}catch(e){
if(s.isRequestCurrent(this,D)){
this.setData({publicationCandidatesLoadFailed:true,publicationLoadFailed:true,
publicationActivityOptions:[],publicationExportOnly:false});
}
}finally{
if(s.isRequestCurrent(this,D))this.setData({publicationsLoading:false});
}
},
async loadPublicationData(activityId,w){
const D=s.beginRequest(this,'publicationData');
const R=String(activityId||'');
this.setData({publicationAccess:{},publicationCanCreate:false,publicationExportOnly:false,expandedPublicationRuleId:''});
const A=(this.data.publicationActivityOptions||[]).find(I=>I.id===R);
this.setData({publicationTargetKind:A&&A.targetKind||'person'});
if(!activityId||this.data.authorizationEnforced&&(!A|| !A.canOpen)){
const _w= !!A&&A.canCreate===true;
const _x= !!A&&A.canExport===true;
this._publicationLoadedActivity=R;
this._publicationLoadedSession=s.getSnapshot();
this.setData({
publicationLoadFailed:false,
publicationCanCreate:_w,
publicationExportOnly:_x,
publicationAccess:{export:_x},
publicationForm:{id:'',activityId:R,activityName:A?A.name:'',isPublished:false},
pubViewRuleList:[],
pubViewRuleListView:[],
pubMeritRuleList:[],
pubMeritRuleListView:[],
designationList:[],
publicationAssignmentCandidates:[],publicationObjectCandidates:[],publicationObjectGroups:[],
...emptyMeritSummaryState()
});
this._publicationDraftSignature=_w?draftSignature(this):'';
return;
}
const _1=this._publicationLoadedActivity===R&&s.isCurrent(this._publicationLoadedSession);
let _f=false;
let _2;
if(!_1)this.setData(Object.assign(emptyMeritSummaryState(),{pubViewRuleList:[],pubViewRuleListView:[],pubMeritRuleList:[],pubMeritRuleListView:[],designationList:[],publicationAssignmentCandidates:[]}));
this.setLoading('publications',true);
try{
const h=await this.callCloud('getResultPublication',{activityId});
if(!s.isRequestCurrent(this,D)
||String((this.data.publicationForm&&this.data.publicationForm.activityId)||'')!==R)return;
if(h.status==='success'){
this._publicationLoadedActivity=R;
this._publicationLoadedSession=s.getSnapshot();
const pub=h.publication;
_f= !!(pub&&pub.isPublished);
const S=this.data.publicationForm;
_2=_1&&pub&&pub.id===S.id&&this._publicationDraftSignature;
const _1l=this.data.authorizationEnforced?h.access&&h.access.update:this.data.canUpdatePublications;
const _1m=_1l&&(w?S.isPublished!==w.isPublished
:_2&&S.isPublished!==_2.published);
const _g=h.targetKind||A&&A.targetKind||'person';
const _y=publicationObjects(h,M);
this.setData({publicationTargetKind:_g,publicationObjectCandidates:_y,publicationObjectGroups:[...new Set(_y.map(j=>j.groupName).filter(Boolean))],viewScopeOptions:_g==='object'?O:U.VIEW_SCOPE_OPTIONS,meritScopeOptions:_g==='object'?O:meritScopeOptions('all_people')});
if(h.configurationCandidates)this.setData({departmentList:h.configurationCandidates.departments||[],identityList:h.configurationCandidates.identities||[],publicationNatures:h.configurationCandidates.natures||[]});
const N=this.data.publicationNatures||[];
const _1n=presentRules(h.viewRules,false,N);
const _1o=presentRules(h.meritRules,true,N);
this.setData({
publicationLoadFailed:false,
publicationAccess:this.data.authorizationEnforced?h.access||{}:{
update:this.data.canUpdatePublications===true,delete:this.data.canDeletePublications===true,
export:this.data.canExportPublications===true
},
publicationForm:pub?{id:pub.id,activityId:pub.activityId,activityName:S.activityName,isPublished:_1m?S.isPublished:_f}:{id:'',activityId,activityName:S.activityName,isPublished:false},
...publicationRuleState('pubViewRule',_1n,_1&&this.data.pubViewRuleFilters),
...publicationRuleState('pubMeritRule',_1o,_1&&this.data.pubMeritRuleFilters),
designationList:h.meritListDesignations||[],
publicationAssignmentCandidates:M(h.assignmentCandidates)
});
this.setData({pubViewRuleForm:natureFields(this,this.data.pubViewRuleForm),pubMeritRuleForm:natureFields(this,this.data.pubMeritRuleForm)});
if(pub)await this.loadMeritListSummary(activityId);
}else{
this.setData({publicationLoadFailed:true});
}
}catch(e){
if(s.isRequestCurrent(this,D)&& !(e&&e.silent)){
this.setData({publicationLoadFailed:true});
}
}
if(s.isRequestCurrent(this,D)){
this.setLoading('publications',false);
const publicationId=this.data.publicationForm.id;
if(publicationId&&canPublish(this,'update')){
if(this.data.pubViewRuleForm.publicationId!==publicationId)this.startNewPubViewRule();
if(this.data.pubMeritRuleForm.publicationId!==publicationId)this.startNewPubMeritRule();
}

if(!this.data.publicationLoadFailed){
this._publicationDraftSignature={...(_2||draftSignature(this)),published:_f};
}
}
},



async loadMeritListSummary(_1p){
const activityId=_1p||this.data.publicationForm.activityId;
if(!activityId)return;
const D=s.beginRequest(this,'meritListSummary');
this.setData({
meritSummaryLoading:true,
meritSummaryLoaded:false,
meritSummaryLoadFailed:false
});
try{
const h=await this.callCloud('getMeritListSummary',{activityId});
if(!s.isRequestCurrent(this,D)||this.data.publicationForm.activityId!==activityId)return;
if(h.status==='success'){
const x=(h.groups||[]).map(V=>({...V,objectCountText:t.objectCountValue.replace('{count}',(V.members||[]).length),members:(V.members||[]).map(j=>({...j,sourceTypeLabel:t.sourceTypes[j.sourceType]||t.customObjects}))}));

const _z=new Set(),_10=new Set(),members=[];
x.forEach(g=>{
g.members.forEach(m=>{
if(m.department)_z.add(m.department);
if(m.identity)_10.add(m.identity);
if(m.workGroup)members.push(m);
});
});
this.setData({
meritSummaryGroups:x,
meritSummaryFilteredGroups:x,
meritSummaryDeptOptions:[d.copy_31d4595959,...Array.from(_z).sort((a,b)=>a.localeCompare(b,'zh-CN'))],
meritSummaryIdentOptions:[d.copy_31d4595959,...Array.from(_10).sort((a,b)=>a.localeCompare(b,'zh-CN'))],
meritSummaryWgOptions:[{label:d.copy_31d4595959,departmentName:''},..._6.namedGroups(members)],
meritSummaryWgIndex:0,
meritSummaryFilterDept:d.copy_31d4595959,meritSummaryFilterIdent:d.copy_31d4595959,meritSummaryFilterWg:d.copy_31d4595959,
meritSummaryLoaded:true,
meritSummaryLoadFailed:false
});
}else{
this.setData({meritSummaryLoadFailed:true});
}
}catch(e){
if(s.isRequestCurrent(this,D)&& !(e&&e.silent)){
this.setData({meritSummaryLoadFailed:true});
}
}finally{
if(s.isRequestCurrent(this,D))this.setData({meritSummaryLoading:false});
}
},

applyMeritSummaryFilters(){
let x=this.data.meritSummaryGroups||[];
const _h=this.data.meritSummaryFilterDept;
const _i=this.data.meritSummaryFilterIdent;
const _j=this.data.meritSummaryFilterWg;
const _1q=this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex].departmentName;
if(_h!==d.copy_31d4595959||_i!==d.copy_31d4595959||_j!==d.copy_31d4595959){
x=x.map(g=>{
const members=g.members.filter(m=>
(_h===d.copy_31d4595959||m.department===_h)&&
(_i===d.copy_31d4595959||m.identity===_i)&&
(_j===d.copy_31d4595959||m.workGroup===_j&&(m.department||'')===_1q)
);
return{...g,members,memberCount:members.length};
}).filter(g=>g.members.length>0);
}
this.setData({meritSummaryFilteredGroups:x});
},

onMeritSummaryFilterChange(e){
const{field,department}=e.currentTarget.dataset;
if(field==='workGroup'&&department!==undefined&&department!==this.data.meritSummaryFilterDept)return;
const options=this.data[field==='department'?'meritSummaryDeptOptions':(field==='identity'?'meritSummaryIdentOptions':'meritSummaryWgOptions')];
const q=options[Number(e.detail.value)]||d.copy_31d4595959;
if(field==='department'){
const members=[];
this.data.meritSummaryGroups.forEach(V=>V.members.forEach(row=>members.push(row)));
const p=this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex];
const _k=_6.scopedFilter(_6.namedGroups(members),q,p,d.copy_31d4595959);
this.setData({meritSummaryFilterDept:q,meritSummaryWgOptions:_k.options,
meritSummaryWgIndex:_k.index,meritSummaryFilterWg:_k.selected.label});
}else if(field==='identity')this.setData({meritSummaryFilterIdent:q});
else if(q.label)this.setData({meritSummaryFilterWg:q.label,meritSummaryWgIndex:Number(e.detail.value)});
this.applyMeritSummaryFilters();
},

toggleMeritSummaryGroup(e){
const clauseId=e.currentTarget.dataset.clauseId||'';
this.setData({expandedMeritSummaryClauseId:this.data.expandedMeritSummaryClauseId===clauseId?'':clauseId});
},

togglePublicationRuleDetails(e){
const id=e.currentTarget.dataset.id;
this.setData({expandedPublicationRuleId:this.data.expandedPublicationRuleId===id?'':id});
},

async exportMeritListSummary(){
if(!requirePublicationWrite(this,'export'))return;
const activityId=this.data.publicationForm.activityId;
if(!activityId){appToast.showToast({title:d.copy_c5ed87fa11,icon:'none'});return;}
const _11=s.getSnapshot();
this.setLoading('exportMeritSummary',true);
try{
const h=await this.callCloud('exportMeritListSummary',{
activityId,
filterDepartment:this.data.meritSummaryFilterDept===d.copy_31d4595959
?this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex].departmentName:this.data.meritSummaryFilterDept,
filterIdentity:this.data.meritSummaryFilterIdent===d.copy_31d4595959?'':this.data.meritSummaryFilterIdent,
filterWorkGroup:this.data.meritSummaryFilterWg===d.copy_31d4595959?'':this.data.meritSummaryFilterWg
});
if(!s.isCurrent(_11)||this.data.publicationForm.activityId!==activityId)return;
if(h.status==='success'&&h.rowCount===0&& !h.fileContent){
appToast.showToast({title:E.copy_79b5b44e28,icon:'none'});
}else if(h.status==='success'&&h.fileContent){
saveAndShareFile(h.fileContent,h.fileName||d.copy_08f97574f4,h.extension||'xlsx');
appToast.showToast({title:localeFormat(d.copy_6b2200af27,[h.rowCount||0]),icon:'success'});
}else{
appToast.showToast({title:getErrorText(createResultError(h),d.copy_2b61466286),icon:'none'});
}
}catch(e){
if(s.isCurrent(_11))appToast.showToast({title:getErrorText(e,d.copy_2b61466286),icon:'none'});
}finally{this.setLoading('exportMeritSummary',false);}
},



toggleGradeBandExpand(e){
const _12=parseInt(e.currentTarget.dataset.index,10);
this.setData({expandedGradeBandIndex:this.data.expandedGradeBandIndex===_12? -1:_12});
},

getGradeBandColor(_3){
const map=this.data.gradeBandColorMap||{};
if(map[_3])return map[_3];

const _13=['#8b5cf6','#ec4899','#06b6d4','#f97316','#84cc16','#6366f1'];
let _4=0;
for(let i=0;i<_3.length;i++)_4=((_4<<5)-_4)+_3.charCodeAt(i);
return _13[Math.abs(_4)%_13.length];
},



async onPublicationActivityChange(e){
const idx=parseInt(e.detail.value,10);
const I=this.data.publicationActivityOptions[idx];
if(I&&I.id!==this.data.publicationForm.activityId){
const o=currentPublication(this);
if(hasPublicationDraft(this)){
const _d=await new Promise(C=>appToast.showModal({title:t.switchActivityTitle,content:t.switchActivityConfirm,confirmText:t.confirmSwitch,cancelText:t.cancelSwitch,success:h=>C(!!h.confirm),fail:()=>C(false)}));
if(!_d|| !o())return;
}
const activityId=I.id||'';

this.setData({
showDesignationPicker:false,publicationObjectPickerMode:'',
pubViewRuleForm:{clauses:[]},pubMeritRuleForm:{clauses:[]},
publicationForm:{id:'',activityId,activityName:I.name||'',isPublished:false},
pubViewRuleList:[],
pubViewRuleListView:[],
pubMeritRuleList:[],
pubMeritRuleListView:[],
designationList:[],
publicationAssignmentCandidates:[],publicationObjectCandidates:[],publicationObjectGroups:[],
...emptyMeritSummaryState()
});

await this.loadPublicationData(activityId);
}
},

onPublicationToggle(e){this.setData({'publicationForm.isPublished':!!e.detail.value});},

async savePublication(){
if((this.data.loadingMap||{}).savePublication|| !requirePublicationWrite(this,this.data.publicationForm.id?'update':'create'))return;
const l=this.data.publicationForm;
if(!l.activityId){appToast.showToast({title:d.copy_21368b3e76,icon:'none'});return;}
const o=currentPublication(this);
const w={activityId:l.activityId,isPublished:l.isPublished};
this.setLoading('savePublication',true);
try{
const h=await this.callCloud('saveResultPublication',w);
if(!o())return;
if(h.status==='success'){
appToast.showToast({title:d.copy_0aacec2714,icon:'success'});
if(this.data.authorizationEnforced&& !l.id)await this.loadPublicationActivityOptions(w);
else await this.loadPublicationData(l.activityId,w);
}else{appToast.showToast({title:getErrorText(createResultError(h),d.copy_215e3c57da),icon:'none'});}
}catch(e){
if(o())appToast.showToast({title:getErrorText(e,d.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePublication',false);}
},

onPubViewRuleFilterChange(e){changePublicationFilter(this,'pubViewRule',e);},
onPubMeritRuleFilterChange(e){changePublicationFilter(this,'pubMeritRule',e);},



startNewPubViewRule(){
if(!requirePublicationWrite(this,'update'))return;
if(!this.data.publicationForm.id)return B('changed');
this.setData({pubViewRuleForm:natureFields(this,{id:'',publicationId:this.data.publicationForm.id||'',granteeDepartmentId:'',granteeDepartment:'',granteeIdentityId:'',granteeIdentity:'',isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?t.allObjects:d.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[],clauses:[]})});
revealScoringEditor(this,'#scoring-view-rule-editor');
},

editPubViewRule(e){
if(!requirePublicationWrite(this,'update'))return;
const id=e.currentTarget.dataset.id;
const rule=this.data.pubViewRuleList.find(r=>r.id===id);
if(!rule)return;
this.setData({pubViewRuleForm:natureFields(this,{id:rule.id,natureIds:rule.natureIds||[],legacyNatureScope:!rule.natureIds,publicationId:rule.publicationId,granteeDepartmentId:rule.granteeDepartmentId,granteeDepartment:rule.granteeDepartment,granteeIdentityId:rule.granteeIdentityId,granteeIdentity:rule.granteeIdentity,isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?t.allObjects:d.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[],clauses:(rule.clauses||[]).map(c=>({...c,natureIds:c.natureIds||[],legacyNatureScope:!c.natureIds,scopeLabel:c.scopeLabel||'',targetIdentityId:c.targetIdentityId||'',targetIdentity:c.targetIdentity||'',displayMode:c.displayMode||'score',gradeBands:(c.gradeBands||[]).map(gb=>({minScore:gb.minScore,maxScore:gb.maxScore,gradeName:gb.gradeName}))}))})});
revealScoringEditor(this,'#scoring-view-rule-editor');
},

async savePubViewRule(){
if((this.data.loadingMap||{}).savePubViewRule|| !requirePublicationWrite(this,'update'))return;
const o=currentPublication(this);
const f=this.data.pubViewRuleForm;
if(!await this.confirmPublicationNatures(f)|| !o()||this.data.pubViewRuleForm!==f
||(this.data.loadingMap||{}).savePubViewRule|| !requirePublicationWrite(this,'update'))return;
if(!f.granteeDepartmentId|| !f.granteeIdentityId){appToast.showToast({title:d.viewerScopeRequired,icon:'none'});return;}
if(!f.publicationId||f.publicationId!==this.data.publicationForm.id){appToast.showToast({title:d.copy_0dff72de43,icon:'none'});return;}
const w=JSON.stringify(f);
this.setLoading('savePubViewRule',true);
try{
const h=await this.callCloud('savePubViewRule',{id:f.id,natureIds:f.natureIds,publicationId:f.publicationId,granteeDepartmentId:f.granteeDepartmentId,granteeIdentityId:f.granteeIdentityId,clauses:f.clauses.map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,displayMode:c.displayMode||'score',gradeBands:c.displayMode==='grade'?(c.gradeBands||[]):[]}))});
if(!o())return;
if(h.status!=='success')throw createResultError(h);
appToast.showToast({title:d.copy_0aacec2714,icon:'success'});
if(this.data.pubViewRuleForm===f&&JSON.stringify(f)===w)this.startNewPubViewRule();
else if(this.data.pubViewRuleForm===f&& !f.id&&h.id)this.setData({'pubViewRuleForm.id':h.id});
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(o())appToast.showToast({title:getErrorText(e,d.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePubViewRule',false);}
},

async deletePubViewRule(e){
if(!requirePublicationWrite(this,'delete'))return;
const ruleId=e.currentTarget.dataset.id;
if(!ruleId)return;
confirmRuleDeletion(this,d.copy_1c746ef3fb,()=>this.callCloud('deletePubViewRule',{ruleId}));
},



openPubViewClauseEditor(){this.setData({pubViewRuleForm:natureFields(this,Object.assign({},this.data.pubViewRuleForm,{isClauseEditorVisible:true,clauseNatureIds:[],clauseLegacyNatureScope:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?t.allObjects:d.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[]}))});revealScoringEditor(this,'#scoring-view-clause-editor');},

cancelPubViewClauseEdit(){this.setData({'pubViewRuleForm.isClauseEditorVisible':false,'pubViewRuleForm.clauseEditingIndex':-1});},

onPubViewClauseScopeChange(e){const L=this.data.viewScopeOptions[parseInt(e.detail.value,10)];if(L)this.setData({'pubViewRuleForm.clauseScopeType':L.value,'pubViewRuleForm.clauseScopeLabel':L.label});},

onPubViewClauseTargetIdentChange(e){const ident=this.data.pubViewRuleForm.clauseApplicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubViewRuleForm.clauseTargetIdentityId':ident.id,'pubViewRuleForm.clauseTargetIdentity':ident.name});},



onPubViewClauseDisplayModeChange(e){
const W=this.data.displayModeOptions[parseInt(e.detail.value,10)];
if(W)this.setData({'pubViewRuleForm.clauseDisplayMode':W.value});
},

onClauseGradeBandInput(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const field=e.currentTarget.dataset.field;

const q=e.detail.value;
const J=[...this.data.pubViewRuleForm.clauseGradeBands];
if(J[idx]){
J[idx]={...J[idx],[field]:q};
this.setData({'pubViewRuleForm.clauseGradeBands':J});
}
},

addClauseGradeBand(){
const J=[...this.data.pubViewRuleForm.clauseGradeBands];
J.push({minScore:0,maxScore:100,gradeName:''});
this.setData({'pubViewRuleForm.clauseGradeBands':J});
},

removeClauseGradeBand(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const J=[...this.data.pubViewRuleForm.clauseGradeBands];
J.splice(idx,1);
this.setData({'pubViewRuleForm.clauseGradeBands':J});
},

generateClauseDefaultGradeBands(){
this.setData({'pubViewRuleForm.clauseGradeBands':[
{minScore:0,maxScore:59.99,gradeName:d.copy_c5b6490a3f},
{minScore:60,maxScore:69.99,gradeName:d.copy_6de197a041},
{minScore:70,maxScore:79.99,gradeName:d.copy_644ca4567e},
{minScore:80,maxScore:89.99,gradeName:d.copy_4f5ffea945},
{minScore:90,maxScore:100,gradeName:d.copy_56cbab8f45}
]});
},

addPubViewClause(){
const f=this.data.pubViewRuleForm;
if(!isObject(this)&& !(f.clauseNatureIds||[]).length){appToast.showToast({title:F.selectNatureRequired,icon:'none'});return;}
if(isObject(this)&& !this.validatePublicationObjectClause(f))return;
const n={...objectClause(f),natureIds:isObject(this)?null:f.clauseNatureIds.slice(),legacyNatureScope:f.clauseLegacyNatureScope,scopeType:f.clauseScopeType,scopeLabel:f.clauseScopeLabel,targetIdentityId:f.clauseTargetIdentityId,targetIdentity:f.clauseTargetIdentity,displayMode:f.clauseDisplayMode||'score',gradeBands:f.clauseDisplayMode==='grade'?(f.clauseGradeBands||[]).map(gb=>({...gb})):[]};
const y=[...f.clauses];
if(f.clauseEditingIndex>=0){y[f.clauseEditingIndex]=n;}else{y.push(n);}
this.setData({'pubViewRuleForm.clauses':y,'pubViewRuleForm.isClauseEditorVisible':false,'pubViewRuleForm.clauseEditingIndex':-1});
},

editPubViewClause(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const c=this.data.pubViewRuleForm.clauses[idx];
if(!c)return;
this.setData({pubViewRuleForm:natureFields(this,Object.assign({},this.data.pubViewRuleForm,{isClauseEditorVisible:true,clauseNatureIds:c.natureIds||[],clauseLegacyNatureScope:c.legacyNatureScope,clauseEditingIndex:idx,clauseObjectIds:c.objectIds||[],clauseGroupNames:c.groupNames||[],clauseScopeType:c.scopeType,clauseScopeLabel:c.scopeLabel||'',clauseTargetIdentityId:c.targetIdentityId||'',clauseTargetIdentity:c.targetIdentity||'',clauseDisplayMode:c.displayMode||'score',clauseGradeBands:(c.gradeBands||[]).map(gb=>({minScore:gb.minScore,maxScore:gb.maxScore,gradeName:gb.gradeName}))}))});
revealScoringEditor(this,'#scoring-view-clause-editor');
},

removePubViewClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const y=[...this.data.pubViewRuleForm.clauses];y.splice(idx,1);this.setData({'pubViewRuleForm.clauses':y});},

onPubViewRuleDeptChange(e){const dept=this.data.departmentList[parseInt(e.detail.value,10)];if(dept)this.setData({'pubViewRuleForm.granteeDepartmentId':dept.id,'pubViewRuleForm.granteeDepartment':dept.name});},

onPubViewRuleIdentChange(e){const ident=this.data.pubViewRuleForm.applicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubViewRuleForm.granteeIdentityId':ident.id,'pubViewRuleForm.granteeIdentity':ident.name});},


togglePubViewRuleSelection(e){selectPublicationRules(this,'pubViewRule','one',e.currentTarget.dataset.id);},
toggleSelectAllPubViewRules(){selectPublicationRules(this,'pubViewRule','all');},
reverseSelectPubViewRules(){selectPublicationRules(this,'pubViewRule','reverse');},

async batchDeletePubViewRules(){
if(!requirePublicationWrite(this,'delete'))return;
const ids=Object.keys(this.data.pubViewRuleSelectedIds).filter(id=>this.data.pubViewRuleSelectedIds[id]);
if(!ids.length){appToast.showToast({title:d.copy_fe25ffc934,icon:'none'});return;}
confirmRuleDeletion(this,localeFormat(d.copy_80406a7947,[ids.length]),
()=>this.callCloud('batchDeletePubViewRules',{ruleIds:ids}),ids.length);
},



startNewPubMeritRule(){
if(!requirePublicationWrite(this,'update'))return;
if(!this.data.publicationForm.id)return B('changed');
this.setData({pubMeritRuleForm:natureFields(this,{id:'',publicationId:this.data.publicationForm.id||'',granteeDepartmentId:'',granteeDepartment:'',granteeIdentityId:'',granteeIdentity:'',isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?t.allObjects:d.copy_9a2854d17d,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false,clauses:[]})});
revealScoringEditor(this,'#scoring-merit-rule-editor');
},

editPubMeritRule(e){
if(!requirePublicationWrite(this,'update'))return;
const id=e.currentTarget.dataset.id;
const rule=this.data.pubMeritRuleList.find(r=>r.id===id);
if(!rule)return;
this.setData({pubMeritRuleForm:natureFields(this,{id:rule.id,natureIds:rule.natureIds||[],legacyNatureScope:!rule.natureIds,publicationId:rule.publicationId,granteeDepartmentId:rule.granteeDepartmentId,granteeDepartment:rule.granteeDepartment,granteeIdentityId:rule.granteeIdentityId,granteeIdentity:rule.granteeIdentity,isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?t.allObjects:d.copy_9a2854d17d,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false,clauses:(rule.clauses||[]).map(c=>({...c,natureIds:c.natureIds||[],legacyNatureScope:!c.natureIds}))})});
revealScoringEditor(this,'#scoring-merit-rule-editor');
},

async savePubMeritRule(){
if((this.data.loadingMap||{}).savePubMeritRule|| !requirePublicationWrite(this,'update'))return;
const o=currentPublication(this);
const f=this.data.pubMeritRuleForm;
if(!await this.confirmPublicationNatures(f)|| !o()||this.data.pubMeritRuleForm!==f
||(this.data.loadingMap||{}).savePubMeritRule|| !requirePublicationWrite(this,'update'))return;
if(!f.granteeDepartmentId|| !f.granteeIdentityId){appToast.showToast({title:d.meritDesignatorScopeRequired,icon:'none'});return;}
if(!f.publicationId||f.publicationId!==this.data.publicationForm.id){appToast.showToast({title:d.copy_0dff72de43,icon:'none'});return;}
const w=JSON.stringify(f);
this.setLoading('savePubMeritRule',true);
try{
const h=await this.callCloud('savePubMeritRule',{id:f.id,natureIds:f.natureIds,publicationId:f.publicationId,granteeDepartmentId:f.granteeDepartmentId,granteeIdentityId:f.granteeIdentityId,clauses:f.clauses.map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,quotaLimit:c.quotaLimit,requireExactQuota:c.requireExactQuota}))});
if(!o())return;
if(h.status!=='success')throw createResultError(h);
appToast.showToast({title:d.copy_0aacec2714,icon:'success'});
if(this.data.pubMeritRuleForm===f&&JSON.stringify(f)===w)this.startNewPubMeritRule();
else if(this.data.pubMeritRuleForm===f&& !f.id&&h.id)this.setData({'pubMeritRuleForm.id':h.id});
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(o())appToast.showToast({title:getErrorText(e,d.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePubMeritRule',false);}
},

async deletePubMeritRule(e){
if(!requirePublicationWrite(this,'delete'))return;
const ruleId=e.currentTarget.dataset.id;
if(!ruleId)return;
confirmRuleDeletion(this,d.copy_323c50bf75,()=>this.callCloud('deletePubMeritRule',{ruleId}));
},



openPubMeritClauseEditor(){this.setData({meritScopeOptions:isObject(this)?O:meritScopeOptions('all_people'),pubMeritRuleForm:natureFields(this,Object.assign({},this.data.pubMeritRuleForm,{isClauseEditorVisible:true,clauseNatureIds:[],clauseLegacyNatureScope:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?t.allObjects:E.meritScopeOrganization,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false}))});revealScoringEditor(this,'#scoring-merit-clause-editor');},

cancelPubMeritClauseEdit(){this.setData({'pubMeritRuleForm.isClauseEditorVisible':false,'pubMeritRuleForm.clauseEditingIndex':-1});},

onPubMeritClauseScopeChange(e){const L=this.data.meritScopeOptions[parseInt(e.detail.value,10)];if(L)this.setData({'pubMeritRuleForm.clauseScopeType':L.value,'pubMeritRuleForm.clauseScopeLabel':L.label,meritScopeOptions:isObject(this)?O:meritScopeOptions(L.value)});},

onPubMeritClauseTargetIdentChange(e){const ident=this.data.pubMeritRuleForm.clauseApplicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubMeritRuleForm.clauseTargetIdentityId':ident.id,'pubMeritRuleForm.clauseTargetIdentity':ident.name});},

onPubMeritClauseQuotaInput(e){const _14=Math.max(0,parseInt(e.detail.value,10)||0);this.setData({'pubMeritRuleForm.clauseQuotaLimit':_14,'pubMeritRuleForm.clauseObjectQuotaText':t.exactObjectQuota.replace('{count}',_14)});},

onPubMeritClauseExactToggle(e){this.setData({'pubMeritRuleForm.clauseRequireExactQuota':!!e.detail.value});},

addPubMeritClause(){
const f=this.data.pubMeritRuleForm;
if(!isObject(this)&& !(f.clauseNatureIds||[]).length){appToast.showToast({title:F.selectNatureRequired,icon:'none'});return;}
if(!isObject(this)&& !f.clauseTargetIdentityId){appToast.showToast({title:d.copy_5ece2c09c8,icon:'none'});return;}
if(isObject(this)&& !this.validatePublicationObjectClause(f))return;
const n={...objectClause(f),natureIds:isObject(this)?null:f.clauseNatureIds.slice(),legacyNatureScope:f.clauseLegacyNatureScope,scopeType:f.clauseScopeType,scopeLabel:f.clauseScopeLabel,targetIdentityId:f.clauseTargetIdentityId,targetIdentity:f.clauseTargetIdentity,quotaLimit:f.clauseQuotaLimit,requireExactQuota:f.clauseRequireExactQuota};
const y=[...f.clauses];
if(f.clauseEditingIndex>=0){y[f.clauseEditingIndex]=n;}else{y.push(n);}
this.setData({'pubMeritRuleForm.clauses':y,'pubMeritRuleForm.isClauseEditorVisible':false,'pubMeritRuleForm.clauseEditingIndex':-1});
},

editPubMeritClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const c=this.data.pubMeritRuleForm.clauses[idx];if(!c)return;this.setData({meritScopeOptions:isObject(this)?O:meritScopeOptions(c.scopeType),pubMeritRuleForm:natureFields(this,Object.assign({},this.data.pubMeritRuleForm,{isClauseEditorVisible:true,clauseNatureIds:c.natureIds||[],clauseLegacyNatureScope:c.legacyNatureScope,clauseEditingIndex:idx,clauseObjectIds:c.objectIds||[],clauseGroupNames:c.groupNames||[],clauseScopeType:c.scopeType,clauseScopeLabel:scopeLabel(c.scopeType,true),clauseTargetIdentityId:c.targetIdentityId,clauseTargetIdentity:c.targetIdentity,clauseQuotaLimit:c.quotaLimit||0,clauseRequireExactQuota:c.requireExactQuota||false}))});revealScoringEditor(this,'#scoring-merit-clause-editor');},

removePubMeritClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const y=[...this.data.pubMeritRuleForm.clauses];y.splice(idx,1);this.setData({'pubMeritRuleForm.clauses':y});},

onPubMeritRuleDeptChange(e){const dept=this.data.departmentList[parseInt(e.detail.value,10)];if(dept)this.setData({'pubMeritRuleForm.granteeDepartmentId':dept.id,'pubMeritRuleForm.granteeDepartment':dept.name});},

onPubMeritRuleIdentChange(e){const ident=this.data.pubMeritRuleForm.applicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubMeritRuleForm.granteeIdentityId':ident.id,'pubMeritRuleForm.granteeIdentity':ident.name});},


togglePubMeritRuleSelection(e){selectPublicationRules(this,'pubMeritRule','one',e.currentTarget.dataset.id);},
toggleSelectAllPubMeritRules(){selectPublicationRules(this,'pubMeritRule','all');},
reverseSelectPubMeritRules(){selectPublicationRules(this,'pubMeritRule','reverse');},

async batchDeletePubMeritRules(){
if(!requirePublicationWrite(this,'delete'))return;
const ids=Object.keys(this.data.pubMeritRuleSelectedIds).filter(id=>this.data.pubMeritRuleSelectedIds[id]);
if(!ids.length){appToast.showToast({title:d.copy_fe25ffc934,icon:'none'});return;}
confirmRuleDeletion(this,localeFormat(d.copy_80406a7947,[ids.length]),
()=>this.callCloud('batchDeletePubMeritRules',{ruleIds:ids}),ids.length);
},



async generatePubViewRules(){
return generatePublicationRules(this,'generatePubViewRules',
publicationId=>this.callCloud('generatePubViewRules',{publicationId}));
},

async generatePubMeritRules(){
return generatePublicationRules(this,'generatePubMeritRules',
publicationId=>this.callCloud('generatePubMeritRules',{publicationId}));
},



async openDesignationPicker(e){
if(this.data.showDesignationPicker|| !requirePublicationWrite(this,'update'))return;
const ds=e.currentTarget.dataset;
const clauseId=ds.clauseId;const pubId=ds.pubId;
if(!clauseId|| !pubId){appToast.showToast({title:d.copy_157f5cd8f8,icon:'none'});return;}

if(pubId!==this.data.publicationForm.id)return B('changed');
const u={activityId:this.data.publicationForm.activityId,clauseId,pubId,ready:false};
this._publicationPicker=u;
this.setData({
showDesignationPicker:true,designationPickerClauseId:clauseId,designationPickerPubId:pubId,
publicationObjectPickerMode:'designation',publicationObjectPickerFilters:null,publicationObjectPickerOptions:[],publicationObjectPickerValue:[],
designationPickerHrList:[],designationPickerSelectedList:[],designationPickerQuota:''
});
try{
await this.loadPublicationData(u.activityId);
if(this._publicationPicker!==u|| !this.data.showDesignationPicker)return;
const _1r=this.data.publicationAssignmentCandidates||[];
if(this.data.publicationForm.id!==pubId||this.data.publicationForm.activityId!==u.activityId
||this.data.publicationLoadFailed|| !canPublish(this,'update')){
this.closeDesignationPicker();
return B('changed');
}
const _15=[];
for(const rule of this.data.pubMeritRuleList){
for(const c of(rule.clauses||[])){
_15.push({
...c,
granteeNatureIds:rule.natureIds,
granteeDepartmentId:rule.granteeDepartmentId,
granteeIdentityId:rule.granteeIdentityId
});
}
}
const n=_15.find(c=>c.id===clauseId);
if(!n){appToast.showToast({title:d.copy_02e1583d4a,icon:'none'});this.closeDesignationPicker();return;}

u.limit=Number(n.quotaLimit)||0;
const designationPickerQuota=u.limit
?(isObject(this)?t.maximumObjectQuota.replace('{count}',u.limit):_o.format.maximumQuota(u.limit))
:'';

if(isObject(this)){
u.ready=true;
const options=M(this.data.publicationObjectCandidates).filter(j=>j.isAvailable!==false&&objectMatches(n,j));
this.setData({designationPickerQuota,publicationObjectPickerOptions:options,
publicationObjectPickerFilters:publicationObjectFilters(options),publicationObjectPickerValue:(this.data.designationList||[]).filter(j=>j.clauseId===clauseId).map(j=>j.targetObjectId||j.objectId)});
return;
}
const _1s=n.granteeDepartmentId||'';
const granteeIdentityId=n.granteeIdentityId||'';
const scopeType=n.scopeType||'all_people';
const targetIdentityId=n.targetIdentityId||'';

const _1t=(this.data.designationList||[]).filter(j=>j.clauseId===clauseId)
.map(j=>j.targetAssignmentId||j.assignmentId).filter(Boolean);
const _1u=_1a.filterCandidatesForClause(_1r,{
natureIds:n.natureIds,
granteeNatureIds:n.granteeNatureIds,
scopeType,
granteeDepartmentId:_1s,
granteeIdentityId,
targetIdentityId
});
u.ready=true;
this.setData({
designationPickerQuota,designationPickerHrList:_1u,
designationPickerSelectedList:_1t
});
}catch(_){
if(this._publicationPicker!==u)return;
this.closeDesignationPicker();
appToast.showToast({title:d.copy_e52119b17e,icon:'none'});
}
},

closeDesignationPicker(){
if((this.data.loadingMap||{}).saveDesignations)return;
this._publicationPicker=null;
this.setData({showDesignationPicker:false,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationObjectPickerFilters:null});
},

validatePublicationObjectClause(l){
if(l.clauseScopeType==='specific_objects'&& !(l.clauseObjectIds||[]).length||l.clauseScopeType==='object_groups'&& !(l.clauseGroupNames||[]).length){appToast.showToast({title:t.errors.invalidObjectScope,icon:'none'});return false;}
return true;
},
openPublicationObjectPicker(e){
const H=e.currentTarget.dataset.form,l=this.data[H];
if(!l|| !isObject(this)||this.data.showDesignationPicker|| !requirePublicationWrite(this,'update'))return;
const x=l.clauseScopeType==='object_groups';
const _l=x
?U.objectGroupChoices((this.data.publicationObjectGroups||[]).filter(Boolean),l.clauseGroupNames)
:{options:M(this.data.publicationObjectCandidates),value:M(l.clauseObjectIds).slice()};
this._publicationPicker={activity:this._publicationLoadedActivity,id:l.id,index:l.clauseEditingIndex,scope:l.clauseScopeType};
this.setData({showDesignationPicker:true,publicationObjectPickerMode:x?'groups':'clause',
publicationObjectPickerFilters:x?null:publicationObjectFilters(_l.options),
publicationObjectPickerForm:H,publicationObjectPickerOptions:_l.options,publicationObjectPickerValue:_l.value});
},
confirmPublicationObjectPicker(e){
if(!e.detail|| !Array.isArray(e.detail.ids))return B('changed');
const ids=[...new Set(e.detail.ids)];
const W=this.data.publicationObjectPickerMode;
if(W==='designation'){
if(!isObject(this))return B('changed');
return this.saveDesignations(ids);
}
const H=this.data.publicationObjectPickerForm,l=this.data[H],X=this._publicationPicker;
if(!X|| !this.data.showDesignationPicker)return;
if(!l|| !isObject(this)||X.activity!==this._publicationLoadedActivity||X.id!==l.id
||X.index!==l.clauseEditingIndex||X.scope!==l.clauseScopeType|| !requirePublicationWrite(this,'update')){
return this.closeDesignationPicker();
}
const x=W==='groups';
const _16=x?U.objectGroupNames(this.data.publicationObjectPickerOptions,ids):ids;
if(!_16)return B('changed');
this._publicationPicker=null;
this.setData({[H]:natureFields(this,{...l,[x?'clauseGroupNames':'clauseObjectIds']:_16}),
showDesignationPicker:false,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationObjectPickerFilters:null});
},

confirmSharedDesignationPicker(e){
if(isObject(this)||this.data.publicationObjectPickerMode!=='designation')return;
if(!e.detail|| !Array.isArray(e.detail.keys))return B('changed');
return this.saveDesignations([...new Set(e.detail.keys)]);
},

async saveDesignations(T){
const u=this._publicationPicker;
if(!u|| !u.ready|| !this.data.showDesignationPicker||this.data.publicationObjectPickerMode!=='designation'
||(this.data.loadingMap||{}).saveDesignations|| !Array.isArray(T)|| !requirePublicationWrite(this,'update'))return;
const{clauseId,pubId,activityId}=u;
if(pubId!==this.data.publicationForm.id||activityId!==this.data.publicationForm.activityId)return B('changed');
const _1v=new Set(isObject(this)?M(this.data.publicationObjectPickerOptions).map(row=>row.id)
:this.data.designationPickerHrList.map(row=>row.assignmentId));
if(T.some(id=> !id|| !_1v.has(id)))return B('changed');
if(u.limit&&T.length>u.limit){
const _m=isObject(this)?t.objectAwardSelection:_p;
return appToast.showToast({title:_m.selectFewer.replace('{extra}',T.length-u.limit),icon:'none'});
}
const o=currentPublication(this);
this.setLoading('saveDesignations',true);
try{
const h=await this.callCloud('saveMeritListDesignations',{clauseId,publicationId:pubId,...(isObject(this)?{designationObjectIds:T}:{designationAssignmentIds:T})});
if(!o()||this._publicationPicker!==u||this.data.publicationForm.id!==pubId)return;
if(h.status==='success'){
const _m=isObject(this)?t.objectAwardSelection:_p;
appToast.showToast({title:_m.saveSuccess,icon:'success'});
this.setLoading('saveDesignations',false);
this.closeDesignationPicker();
await this.loadPublicationData(activityId);
}else{
appToast.showToast({title:getErrorText(createResultError(h),d.copy_215e3c57da),icon:'none'});
}
}catch(e){
if(o()&&this._publicationPicker===u&& !e.silent)appToast.showToast({title:getErrorText(e,d.copy_215e3c57da),icon:'none'});
}finally{
if(this._publicationPicker===u)this.setLoading('saveDesignations',false);
}
},


buildPubScorerCategoryList(){
if(!this.data.departmentList.length|| !this.data.identityList.length)return;
const _5=[];const _17=new Set();
for(const dept of this.data.departmentList){for(const ident of this.data.identityList){const key=dept.id+'::'+ident.id;if(_17.has(key))continue;_17.add(key);_5.push({key,departmentId:dept.id,department:dept.name,identityId:ident.id,identity:ident.name});}};
const _18=new Set();const _19=new Set();
_5.forEach(j=>{_18.add(j.department);_19.add(j.identity);});
this.setData({pubBatchList:_5,pubBatchFilteredList:_5,pubBatchFilterOptions:{departments:[d.copy_31d4595959,...Array.from(_18).sort((a,b)=>a.localeCompare(b,'zh-CN'))],identities:[d.copy_31d4595959,...Array.from(_19).sort((a,b)=>a.localeCompare(b,'zh-CN'))]}});
},

onPubBatchFilterChange(e){/* kept for compatibility */},

applyPubBatchFilter(P){/* kept for compatibility */},

toggleBatchSelection(e){/* kept for compatibility */},

toggleSelectAllBatch(){/* kept for compatibility */},

reverseSelectBatch(){/* kept for compatibility */},



async batchSavePubViewRules(){
if(!requirePublicationWrite(this,'update'))return;
if(this.data.pubBatchRunning){appToast.showToast({title:d.copy_f7dbdfa4c2,icon:'none'});return;}
const pubId=this.data.publicationForm.id;
if(!pubId){appToast.showToast({title:d.copy_0dff72de43,icon:'none'});return;}
const l=this.data.pubViewRuleForm;
const _n=(l.clauses||[]).map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,displayMode:c.displayMode||'score',gradeBands:c.displayMode==='grade'?(c.gradeBands||[]):[]}));
const p=(this.data.pubViewRuleList||[]).filter(j=>this.data.pubViewRuleSelectedIds[j.id]);
if(!p.length){appToast.showToast({title:d.copy_78e3986a7f,icon:'none'});return;}
const o=currentPublication(this);
if(!await confirmReplaceRules(p,false)|| !o()||this.data.publicationForm.id!==pubId||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
if(!await this.confirmPublicationBatchNatures(l,p)|| !o()||this.data.pubViewRuleForm!==l||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
this.setData({pubBatchRunning:true});
this.setLoading('batchSavePubViewRules',true);
try{
const rules=p.map(j=>({
id:j.id,
natureIds:j.natureIds||l.natureIds,
publicationId:pubId,
granteeDepartmentId:j.granteeDepartmentId,
granteeIdentityId:j.granteeIdentityId,
clauses:_n
}));
const h=await this.callCloud('batchSavePubViewRules',{rules});
if(!o())return;
if(h.status==='success'){
appToast.showToast({title:localeFormat(d.copy_9d5c7b0e2b,[h.count||p.length]),icon:'success'});
}else{
appToast.showToast({title:getErrorText(createResultError(h),d.copy_0531ed9e78),icon:'none'});
}
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(o())appToast.showToast({title:getErrorText(e,d.copy_0531ed9e78),icon:'none'});
}finally{
this.setLoading('batchSavePubViewRules',false);
this.setData({pubBatchRunning:false});
}
},



async batchSavePubMeritRules(){
if(!requirePublicationWrite(this,'update'))return;
if(this.data.pubBatchRunning){appToast.showToast({title:d.copy_f7dbdfa4c2,icon:'none'});return;}
const pubId=this.data.publicationForm.id;
if(!pubId){appToast.showToast({title:d.copy_0dff72de43,icon:'none'});return;}
const l=this.data.pubMeritRuleForm;
const _n=(l.clauses||[]).map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,quotaLimit:c.quotaLimit||0,requireExactQuota:c.requireExactQuota||false}));
const p=(this.data.pubMeritRuleList||[]).filter(j=>this.data.pubMeritRuleSelectedIds[j.id]);
if(!p.length){appToast.showToast({title:d.copy_78e3986a7f,icon:'none'});return;}
const o=currentPublication(this);
if(!await confirmReplaceRules(p,true)|| !o()||this.data.publicationForm.id!==pubId||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
if(!await this.confirmPublicationBatchNatures(l,p)|| !o()||this.data.pubMeritRuleForm!==l||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
this.setData({pubBatchRunning:true});
this.setLoading('batchSavePubMeritRules',true);
try{
const rules=p.map(j=>({
id:j.id,
natureIds:j.natureIds||l.natureIds,
publicationId:pubId,
granteeDepartmentId:j.granteeDepartmentId,
granteeIdentityId:j.granteeIdentityId,
clauses:_n
}));
const h=await this.callCloud('batchSavePubMeritRules',{rules});
if(!o())return;
if(h.status==='success'){
appToast.showToast({title:localeFormat(d.copy_9d5c7b0e2b,[h.count||p.length]),icon:'success'});
}else{
appToast.showToast({title:getErrorText(createResultError(h),d.copy_0531ed9e78),icon:'none'});
}
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(o())appToast.showToast({title:getErrorText(e,d.copy_0531ed9e78),icon:'none'});
}finally{
this.setLoading('batchSavePubMeritRules',false);
this.setData({pubBatchRunning:false});
}
}
}
});
