const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/workGroupScope');
const _1=require('../../../../../utils/actionFeedback');
const _2=require('../../../../../locales/zh-CN/scoringExtension');
const _3=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/publicationBehavior');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _4=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const{saveAndShareFile}=require('../../../../../utils/tableFile');
const _5=require('../../../../../../../../utils/orgSession');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');
const _6=require('./designationCandidateView');
const _7=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _8=require('../../../../../../../../locales/zh-CN/home');
const _9=_8.text;
const _a=require('../../../../../../../../locales/zh-CN/scoringPublication').awardSelection;
const _b=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _c=require('../../../../../utils/pickerList');
const _d=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{publicationObjects,objectChoiceFilters}=require('../../../../../utils/scoringObjectChoices');
function publicationObjectFilters(options){
return objectChoiceFilters(options,_d.department,_2)||null;
}

const _e=[{value:'all_objects',label:_2.allObjects},{value:'object_groups',label:_2.objectGroups},{value:'specific_objects',label:_2.specifiedObjects}];
function isObject(_f){return _f.data.publicationTargetKind==='object';}
function objectMatches(_g,row){return _g.scopeType==='all_objects'||_g.scopeType==='specific_objects'&&(_g.objectIds||[]).indexOf(row.id)>=0||_g.scopeType==='object_groups'&&(_g.groupNames||[]).indexOf(row.groupName)>=0;}
function objectClause(_h){
return{
objectIds:_h.clauseScopeType==='specific_objects'?_h.clauseObjectIds||[]:[],
groupNames:_h.clauseScopeType==='object_groups'?_h.clauseGroupNames||[]:[]
};
}
function draftSignature(_f){
return{
published:!!_f.data.publicationForm.isPublished,
view:JSON.stringify(_f.data.pubViewRuleForm),
merit:JSON.stringify(_f.data.pubMeritRuleForm)
};
}

function hasPublicationDraft(_f){
const _i=_f._publicationDraftSignature;
if(!_i)return false;
const _j=draftSignature(_f);
return _j.published!==_i.published||_j.view!==_i.view||_j.merit!==_i.merit;
}


function currentPublication(_f){
const _h=_f.data.publicationForm;
const _k=_5.getSnapshot();
const _l=_f._pageVisibilityGeneration;
const tab=_f.data.activeTab;
return()=>_f._pageVisible!==false&&_f._pageVisibilityGeneration===_l
&&_f.data.activeTab===tab&&_f.data.publicationForm===_h&&_5.isCurrent(_k);
}
function confirmRuleDeletion(_f,content,_m,_n){
const _o=currentPublication(_f);
const activityId=_f.data.publicationForm.activityId;
appToast.showModal({
title:_n?_3.copy_1338b7f36a:_3.copy_7f31eec657,
content,
success:async res=>{
if(!res.confirm|| !_o()|| !requirePublicationWrite(_f,'delete'))return;
try{
const _p=await _m();
if(!_o())return;
if(_p.status!=='success')throw createResultError(_p);
const title=_n?localeFormat(_3.copy_813300cf46,[_p.count||_n]):_3.copy_5398fec054;
appToast.showToast({title,icon:'success'});
}catch(error){
if(!_o())return;
appToast.showToast({title:getErrorText(error,_3.copy_076bb5d383),icon:'none'});
if(!_n)return;
}
await _f.loadPublicationData(activityId);
}
});
}

async function generatePublicationRules(_f,_q,_r){
if((_f.data.loadingMap||{})[_q]|| !requirePublicationWrite(_f,'update'))return;
const{id,activityId}=_f.data.publicationForm;
if(!id)return appToast.showToast({title:_3.copy_477934f658,icon:'none'});
const _o=currentPublication(_f);
_f.setLoading(_q,true);
try{
const _p=await _r(id);
if(!_o())return;
if(_p.status!=='success')throw createResultError(_p);
const _s=[];
if(_p.createdCount>0)_s.push(localeFormat(_3.copy_d50cdab568,[_p.createdCount]));
if(_p.skippedCount>0)_s.push(localeFormat(_3.copy_01ed9fb4f4,[_p.skippedCount]));
appToast.showToast({title:_s.length?_s.join('，'):_3.copy_2b3035d391,icon:'success'});
await _f.loadPublicationData(activityId);
}catch(e){
if(_o())appToast.showToast({title:getErrorText(e,_3.copy_9662ceba48),icon:'none'});
}finally{_f.setLoading(_q,false);}
}

function natureFields(_f,_h){
const _t=_h||{},_u=_f.data.publicationNatures||[],identities=_f.data.identityList||[];
const _v=_t.natureIds||[],_w=_t.clauseNatureIds||[];
return Object.assign({},_t,{
natureIds:_v,clauseNatureIds:_w,clauseObjectQuotaText:_2.exactObjectQuota.replace('{count}',_t.clauseQuotaLimit||0),
clauseObjectIds:_t.clauseObjectIds||[],clauseGroupNames:_t.clauseGroupNames||[],
clauseSelectedObjects:_c(_f.data.publicationObjectCandidates).filter(_x=>(_t.clauseObjectIds||[]).indexOf(_x.id)>=0),
clauseGroupSummary:(_t.clauseGroupNames||[]).length?_4.objectGroupSummary(_t.clauseGroupNames):_2.chooseObjectGroups,
natureOptions:_u.map(_x=>Object.assign({},_x,{selected:_v.indexOf(_x.id)>=0})),
clauseNatureOptions:_u.map(_x=>Object.assign({},_x,{selected:_w.indexOf(_x.id)>=0})),
applicableIdentities:identities.filter(_x=>(_x.natureIds||[]).some(id=>_v.indexOf(id)>=0)),
clauseApplicableIdentities:identities.filter(_x=>(_x.natureIds||[]).some(id=>_w.indexOf(id)>=0))
});
}
function confirmNatureChange(_y){
return new Promise(_z=>appToast.showModal({title:_b.legacyScopeChangeTitle,
content:_b.legacyScopeChangeHelp(_y),success:_p=>_z(Boolean(_p.confirm)),fail:()=>_z(false)}));
}
const _10=[
{value:'all_people',aliases:['all_people','identity_only'],label:_7.meritScopeOrganization},
{value:'same_department_identity',aliases:['same_department_identity','same_department_all'],label:_7.meritScopeDepartment},
{value:'same_work_group_identity',aliases:['same_work_group_identity','same_work_group_all'],label:_7.meritScopeWorkGroup}
];
function meritScopeOptions(_o){return _10.map(_x=>({value:_x.aliases.indexOf(_o)>=0?_o:_x.value,label:_x.label}));}
function scopeLabel(_t,_11){
const _12=_e.find(_x=>_x.value===_t);if(_12)return _12.label;
const _13=_11?_10.find(_x=>_x.aliases.indexOf(_t)>=0):_4.VIEW_SCOPE_OPTIONS.find(_x=>_x.value===_t);
return _13?_13.label:(_11?_7.meritScopeUnknown:_9.publicationGroupUnknown);
}
function presentRules(_14,_11,_u){
const natureLabel=ids=>ids?_u.filter(_15=>ids.indexOf(_15.id)>=0).map(_15=>_15.name).join(' · ')
||_b.mappingInvalid:_b.legacyScope;
return(_14||[]).map(row=>Object.assign({},row,{
natureLabel:natureLabel(row.natureIds),
clauses:(row.clauses||[]).map(_g=>Object.assign({},_g,{
natureLabel:natureLabel(_g.natureIds),
scopeLabel:scopeLabel(_g.scopeType,_11),
targetIdentity:_11||['same_department_identity','same_work_group_identity'].indexOf(_g.scopeType)>=0?_g.targetIdentity:''
}))
}));
}
function confirmReplaceRules(_14,_11){
return new Promise(_z=>appToast.showModal({
title:_11?_7.applySelectedMeritRules:_7.applySelectedViewRules,
content:[_11?_7.replaceMeritRuleClausesConfirm:_7.replaceViewRuleClausesConfirm,..._14.map(row=>[row.granteeDepartment,row.granteeIdentity].filter(Boolean).join(' · '))].join('\n'),
success:_p=>_z(Boolean(_p.confirm)),fail:()=>_z(false)
}));
}

function canPublish(_f,_16){
if(_f.data.publicationLoadFailed||_f.data.loadingMap&&_f.data.loadingMap.publications|| !_5.isCurrent(_f._publicationLoadedSession)||_f._publicationLoadedActivity!==String((_f.data.publicationForm||{}).activityId||''))return false;
if(_f.data.authorizationEnforced){
return(_f.data.actionCapabilities||{})['scoring.publications.'+_16]===true
&&(_16==='create'?_f.data.publicationCanCreate===true:(_f.data.publicationAccess||{})[_16]===true);
}
return _f.data.isSuperAdmin||(_f.data.user&&_f.data.user.permissions||{})[_16==='delete'?'scoring.publications.delete':'scoring.publications']===true;
}

function requirePublicationWrite(_f,_16){
if(canPublish(_f,_16))return true;
if(_f._pageVisible!==false&&_5.isCurrent(_f._publicationLoadedSession)
&& !(_f.data.loadingMap||{}).publications){
const _17=_f.data.publicationLoadFailed||_f._publicationLoadedActivity!==String((_f.data.publicationForm||{}).activityId||'');
_1(_17?'changed':'forbidden');
}
return false;
}


function filteredPublicationRules(key,_14,_18){
const all=_3.copy_31d4595959;
return{
[key+'Filters']:_18,
[key+'ListView']:_14.filter(row=>
(_18.department===all||row.granteeDepartment===_18.department)&&
(_18.identity===all||row.granteeIdentity===_18.identity)),
[key+'SelectedIds']:{},
[key+'AllSelected']:false
};
}

function publicationRuleState(key,_14,_19){
const all=_3.copy_31d4595959;
const options=field=>[all,...Array.from(new Set(_14.map(row=>row[field]).filter(Boolean)))
.sort((a,b)=>a.localeCompare(b,'zh-CN'))];
const departments=options('granteeDepartment');
const identities=options('granteeIdentity');
return{
[key+'List']:_14,
[key+'FilterOptions']:{departments,identities},
...filteredPublicationRules(key,_14,{
department:_19&&departments.includes(_19.department)?_19.department:all,
identity:_19&&identities.includes(_19.identity)?_19.identity:all
})
};
}

function changePublicationFilter(_f,key,_1a){
const field=_1a.currentTarget.dataset.field;
const options=_f.data[key+'FilterOptions'][field==='identity'?'identities':'departments'];
const _t=options[Number(_1a.detail.value)];
if(!_t||_f.data[key+'Filters'][field]===_t)return;
_f.setData(filteredPublicationRules(key,_f.data[key+'List'],{..._f.data[key+'Filters'],[field]:_t}));
}

function selectPublicationRules(_f,key,_16,id){
const _14=_f.data[key+'ListView'];
if(!_14.length||(!canPublish(_f,'update')&& !canPublish(_f,'delete')))return;
if(_16==='one'&& !_14.some(row=>row.id===id))return;
const _19=_f.data[key+'SelectedIds'];
const _v={};
for(const row of _14){
const _1b=_16==='all'? !_f.data[key+'AllSelected']
:(_16==='reverse'||row.id===id)? !_19[row.id]:_19[row.id];
if(_1b)_v[row.id]=true;
}
_f.setData({[key+'SelectedIds']:_v,[key+'AllSelected']:_14.every(row=>_v[row.id])});
}

function emptyMeritSummaryState(){
return{
meritSummaryGroups:[],
meritSummaryFilteredGroups:[],
meritSummaryDeptOptions:[_3.copy_31d4595959],
meritSummaryIdentOptions:[_3.copy_31d4595959],
meritSummaryWgOptions:[{label:_3.copy_31d4595959,departmentName:''}],
meritSummaryWgIndex:0,
meritSummaryFilterDept:_3.copy_31d4595959,
meritSummaryFilterIdent:_3.copy_31d4595959,
meritSummaryFilterWg:_3.copy_31d4595959,
meritSummaryLoading:false,
meritSummaryLoaded:false,
meritSummaryLoadFailed:false,
expandedMeritSummaryClauseId:''
};
}

module.exports=Behavior({
data:{publicationTargetKind:'person',publicationObjectCandidates:[],publicationObjectGroups:[],publicationObjectPickerFilters:null,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationCopy:_3,publicationNatureCopy:_b,publicationNatures:[],publicationLoadFailed:false,meritScopeOptions:meritScopeOptions('all_people')},
methods:{
async togglePublicationNature(e){
const _1c=e.currentTarget.dataset.form,_g=e.currentTarget.dataset.clause==='true';
if(['pubViewRuleForm','pubMeritRuleForm'].indexOf(_1c)<0)return;
const _1d=this.data[_1c],key=_g?'clauseNatureIds':'natureIds',id=e.currentTarget.dataset.id;
if(!(this.data.publicationNatures||[]).some(_x=>_x.id===id))return;
const ids=(_1d[key]||[]).indexOf(id)>=0?_1d[key].filter(_t=>_t!==id):[...(_1d[key]||[]),id];
const field=_g?'clauseTargetIdentityId':'granteeIdentityId',_1e=_g?'clauseTargetIdentity':'granteeIdentity';
const _1f=Object.assign({},_1d,{[key]:ids});
const _v=(this.data.identityList||[]).find(_x=>_x.id===_1d[field]);
if(_v&& !(_v.natureIds||[]).some(_t=>ids.indexOf(_t)>=0)){
const _1g=_5.getSnapshot();
const _1h=await new Promise(_z=>appToast.showModal({title:_b.incompatibleSelectionTitle,
content:[_b.incompatibleSelectionHelp,_v.name].join('\n'),success:_p=>_z(Boolean(_p.confirm)),fail:()=>_z(false)}));
if(!_1h|| !_5.isCurrent(_1g)||this.data[_1c]!==_1d)return;
_1f[field]='';_1f[_1e]='';
}
this.setData({[_1c]:natureFields(this,_1f)});
},
async confirmPublicationNatures(_h){
const _1i=isObject(this)?[_h]:[_h].concat(_h.clauses||[]);
if(isObject(this)&&(_h.clauses||[]).some(_g=>_g.scopeType==='specific_objects'&& !(_g.objectIds||[]).length||_g.scopeType==='object_groups'&& !(_g.groupNames||[]).length)){appToast.showToast({title:_2.errors.invalidObjectScope,icon:'none'});return false;}
if(_1i.some(_x=> !Array.isArray(_x.natureIds)|| !_x.natureIds.length)){
appToast.showToast({title:_b.selectNatureRequired,icon:'none'});return false;
}
const _1g=_5.getSnapshot();
for(const entry of _1i.filter(_x=>_x.legacyNatureScope)){
if(!await confirmNatureChange((this.data.publicationNatures||[]).filter(_x=>entry.natureIds.indexOf(_x.id)>=0).map(_x=>_x.name)))return false;
if(!_5.isCurrent(_1g))return false;
}
return true;
},
async confirmPublicationBatchNatures(_h,_14){
if(!await this.confirmPublicationNatures(_h))return false;
if(_14.some(row=> !row.natureIds)){
return confirmNatureChange((this.data.publicationNatures||[]).filter(_x=>_h.natureIds.indexOf(_x.id)>=0).map(_x=>_x.name));
}
return true;
},
retryPublicationData(){
if(this.data.publicationCandidatesLoadFailed)return this.loadPublicationActivityOptions();
return this.loadPublicationData(this.data.publicationForm.activityId);
},
async loadPublicationActivityOptions(_1j){
const _1k=_5.beginRequest(this,'publicationActivityOptions');
this.setData({publicationsLoading:true,publicationCanCreate:false,publicationAccess:{},
publicationCandidatesLoadFailed:false,publicationLoadFailed:false});
try{
let options;
let _1l;
if(this.data.authorizationEnforced){
const _p=await this.callCloud('listScorePublicationActivities',{});
if(_p.status!=='success')throw createResultError(_p);
options=_p.list||[];
_1l=_p.currentActivityId;
}else{
await this.loadActivityList();
options=this.data.activityList;
_1l=this.data.currentActivityId;
}
if(!_5.isRequestCurrent(this,_1k))return;
const _19=String(this.data.publicationForm.activityId||'');
const _v=options.find(_1m=>_1m.id===_19)
||options.find(_1m=>_1m.id===_1l)||options[0];
const activityId=_v?_v.id:'';
const _1n=_1j&&_1j.activityId===activityId&&_19===activityId;
this.setData({
publicationActivityOptions:options,
publicationForm:{id:'',activityId,activityName:_v?_v.name:'',
isPublished:_1n?this.data.publicationForm.isPublished:false}
});
await this.loadPublicationData(activityId,_1n?_1j:undefined);
}catch(e){
if(_5.isRequestCurrent(this,_1k)){
this.setData({publicationCandidatesLoadFailed:true,publicationLoadFailed:true,
publicationActivityOptions:[],publicationExportOnly:false});
}
}finally{
if(_5.isRequestCurrent(this,_1k))this.setData({publicationsLoading:false});
}
},
async loadPublicationData(activityId,_1j){
const _1k=_5.beginRequest(this,'publicationData');
const _1o=String(activityId||'');
this.setData({publicationAccess:{},publicationCanCreate:false,publicationExportOnly:false,expandedPublicationRuleId:''});
const _1p=(this.data.publicationActivityOptions||[]).find(_1m=>_1m.id===_1o);
this.setData({publicationTargetKind:_1p&&_1p.targetKind||'person'});
if(!activityId||this.data.authorizationEnforced&&(!_1p|| !_1p.canOpen)){
const _1q= !!_1p&&_1p.canCreate===true;
const _1r= !!_1p&&_1p.canExport===true;
this._publicationLoadedActivity=_1o;
this._publicationLoadedSession=_5.getSnapshot();
this.setData({
publicationLoadFailed:false,
publicationCanCreate:_1q,
publicationExportOnly:_1r,
publicationAccess:{export:_1r},
publicationForm:{id:'',activityId:_1o,activityName:_1p?_1p.name:'',isPublished:false},
pubViewRuleList:[],
pubViewRuleListView:[],
pubMeritRuleList:[],
pubMeritRuleListView:[],
designationList:[],
publicationAssignmentCandidates:[],publicationObjectCandidates:[],publicationObjectGroups:[],
...emptyMeritSummaryState()
});
this._publicationDraftSignature=_1q?draftSignature(this):'';
return;
}
const _1s=this._publicationLoadedActivity===_1o&&_5.isCurrent(this._publicationLoadedSession);
let _1t=false;
let _1u;
if(!_1s)this.setData(Object.assign(emptyMeritSummaryState(),{pubViewRuleList:[],pubViewRuleListView:[],pubMeritRuleList:[],pubMeritRuleListView:[],designationList:[],publicationAssignmentCandidates:[]}));
this.setLoading('publications',true);
try{
const _p=await this.callCloud('getResultPublication',{activityId});
if(!_5.isRequestCurrent(this,_1k)
||String((this.data.publicationForm&&this.data.publicationForm.activityId)||'')!==_1o)return;
if(_p.status==='success'){
this._publicationLoadedActivity=_1o;
this._publicationLoadedSession=_5.getSnapshot();
const pub=_p.publication;
_1t= !!(pub&&pub.isPublished);
const _1v=this.data.publicationForm;
_1u=_1s&&pub&&pub.id===_1v.id&&this._publicationDraftSignature;
const _1w=this.data.authorizationEnforced?_p.access&&_p.access.update:this.data.canUpdatePublications;
const _1x=_1w&&(_1j?_1v.isPublished!==_1j.isPublished
:_1u&&_1v.isPublished!==_1u.published);
const _1y=_p.targetKind||_1p&&_1p.targetKind||'person';
const _1z=publicationObjects(_p,_c);
this.setData({publicationTargetKind:_1y,publicationObjectCandidates:_1z,publicationObjectGroups:[...new Set(_1z.map(_x=>_x.groupName).filter(Boolean))],viewScopeOptions:_1y==='object'?_e:_4.VIEW_SCOPE_OPTIONS,meritScopeOptions:_1y==='object'?_e:meritScopeOptions('all_people')});
if(_p.configurationCandidates)this.setData({departmentList:_p.configurationCandidates.departments||[],identityList:_p.configurationCandidates.identities||[],publicationNatures:_p.configurationCandidates.natures||[]});
const _u=this.data.publicationNatures||[];
const _20=presentRules(_p.viewRules,false,_u);
const _21=presentRules(_p.meritRules,true,_u);
this.setData({
publicationLoadFailed:false,
publicationAccess:this.data.authorizationEnforced?_p.access||{}:{
update:this.data.canUpdatePublications===true,delete:this.data.canDeletePublications===true,
export:this.data.canExportPublications===true
},
publicationForm:pub?{id:pub.id,activityId:pub.activityId,activityName:_1v.activityName,isPublished:_1x?_1v.isPublished:_1t}:{id:'',activityId,activityName:_1v.activityName,isPublished:false},
...publicationRuleState('pubViewRule',_20,_1s&&this.data.pubViewRuleFilters),
...publicationRuleState('pubMeritRule',_21,_1s&&this.data.pubMeritRuleFilters),
designationList:_p.meritListDesignations||[],
publicationAssignmentCandidates:_c(_p.assignmentCandidates)
});
this.setData({pubViewRuleForm:natureFields(this,this.data.pubViewRuleForm),pubMeritRuleForm:natureFields(this,this.data.pubMeritRuleForm)});
if(pub)await this.loadMeritListSummary(activityId);
}else{
this.setData({publicationLoadFailed:true});
}
}catch(e){
if(_5.isRequestCurrent(this,_1k)&& !(e&&e.silent)){
this.setData({publicationLoadFailed:true});
}
}
if(_5.isRequestCurrent(this,_1k)){
this.setLoading('publications',false);
const publicationId=this.data.publicationForm.id;
if(publicationId&&canPublish(this,'update')){
if(this.data.pubViewRuleForm.publicationId!==publicationId)this.startNewPubViewRule();
if(this.data.pubMeritRuleForm.publicationId!==publicationId)this.startNewPubMeritRule();
}

if(!this.data.publicationLoadFailed){
this._publicationDraftSignature={...(_1u||draftSignature(this)),published:_1t};
}
}
},



async loadMeritListSummary(_22){
const activityId=_22||this.data.publicationForm.activityId;
if(!activityId)return;
const _1k=_5.beginRequest(this,'meritListSummary');
this.setData({
meritSummaryLoading:true,
meritSummaryLoaded:false,
meritSummaryLoadFailed:false
});
try{
const _p=await this.callCloud('getMeritListSummary',{activityId});
if(!_5.isRequestCurrent(this,_1k)||this.data.publicationForm.activityId!==activityId)return;
if(_p.status==='success'){
const _23=(_p.groups||[]).map(_24=>({..._24,objectCountText:_2.objectCountValue.replace('{count}',(_24.members||[]).length),members:(_24.members||[]).map(_x=>({..._x,sourceTypeLabel:_2.sourceTypes[_x.sourceType]||_2.customObjects}))}));

const _25=new Set(),_26=new Set(),members=[];
_23.forEach(g=>{
g.members.forEach(m=>{
if(m.department)_25.add(m.department);
if(m.identity)_26.add(m.identity);
if(m.workGroup)members.push(m);
});
});
this.setData({
meritSummaryGroups:_23,
meritSummaryFilteredGroups:_23,
meritSummaryDeptOptions:[_3.copy_31d4595959,...Array.from(_25).sort((a,b)=>a.localeCompare(b,'zh-CN'))],
meritSummaryIdentOptions:[_3.copy_31d4595959,...Array.from(_26).sort((a,b)=>a.localeCompare(b,'zh-CN'))],
meritSummaryWgOptions:[{label:_3.copy_31d4595959,departmentName:''},..._0.namedGroups(members)],
meritSummaryWgIndex:0,
meritSummaryFilterDept:_3.copy_31d4595959,meritSummaryFilterIdent:_3.copy_31d4595959,meritSummaryFilterWg:_3.copy_31d4595959,
meritSummaryLoaded:true,
meritSummaryLoadFailed:false
});
}else{
this.setData({meritSummaryLoadFailed:true});
}
}catch(e){
if(_5.isRequestCurrent(this,_1k)&& !(e&&e.silent)){
this.setData({meritSummaryLoadFailed:true});
}
}finally{
if(_5.isRequestCurrent(this,_1k))this.setData({meritSummaryLoading:false});
}
},

applyMeritSummaryFilters(){
let _23=this.data.meritSummaryGroups||[];
const _27=this.data.meritSummaryFilterDept;
const _28=this.data.meritSummaryFilterIdent;
const _29=this.data.meritSummaryFilterWg;
const _2a=this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex].departmentName;
if(_27!==_3.copy_31d4595959||_28!==_3.copy_31d4595959||_29!==_3.copy_31d4595959){
_23=_23.map(g=>{
const members=g.members.filter(m=>
(_27===_3.copy_31d4595959||m.department===_27)&&
(_28===_3.copy_31d4595959||m.identity===_28)&&
(_29===_3.copy_31d4595959||m.workGroup===_29&&(m.department||'')===_2a)
);
return{...g,members,memberCount:members.length};
}).filter(g=>g.members.length>0);
}
this.setData({meritSummaryFilteredGroups:_23});
},

onMeritSummaryFilterChange(e){
const{field,department}=e.currentTarget.dataset;
if(field==='workGroup'&&department!==undefined&&department!==this.data.meritSummaryFilterDept)return;
const options=this.data[field==='department'?'meritSummaryDeptOptions':(field==='identity'?'meritSummaryIdentOptions':'meritSummaryWgOptions')];
const _t=options[Number(e.detail.value)]||_3.copy_31d4595959;
if(field==='department'){
const members=[];
this.data.meritSummaryGroups.forEach(_24=>_24.members.forEach(row=>members.push(row)));
const _v=this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex];
const _2b=_0.scopedFilter(_0.namedGroups(members),_t,_v,_3.copy_31d4595959);
this.setData({meritSummaryFilterDept:_t,meritSummaryWgOptions:_2b.options,
meritSummaryWgIndex:_2b.index,meritSummaryFilterWg:_2b.selected.label});
}else if(field==='identity')this.setData({meritSummaryFilterIdent:_t});
else if(_t.label)this.setData({meritSummaryFilterWg:_t.label,meritSummaryWgIndex:Number(e.detail.value)});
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
if(!activityId){appToast.showToast({title:_3.copy_c5ed87fa11,icon:'none'});return;}
const _2c=_5.getSnapshot();
this.setLoading('exportMeritSummary',true);
try{
const _p=await this.callCloud('exportMeritListSummary',{
activityId,
filterDepartment:this.data.meritSummaryFilterDept===_3.copy_31d4595959
?this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex].departmentName:this.data.meritSummaryFilterDept,
filterIdentity:this.data.meritSummaryFilterIdent===_3.copy_31d4595959?'':this.data.meritSummaryFilterIdent,
filterWorkGroup:this.data.meritSummaryFilterWg===_3.copy_31d4595959?'':this.data.meritSummaryFilterWg
});
if(!_5.isCurrent(_2c)||this.data.publicationForm.activityId!==activityId)return;
if(_p.status==='success'&&_p.rowCount===0&& !_p.fileContent){
appToast.showToast({title:_7.copy_79b5b44e28,icon:'none'});
}else if(_p.status==='success'&&_p.fileContent){
saveAndShareFile(_p.fileContent,_p.fileName||_3.copy_08f97574f4,_p.extension||'xlsx');
appToast.showToast({title:localeFormat(_3.copy_6b2200af27,[_p.rowCount||0]),icon:'success'});
}else{
appToast.showToast({title:getErrorText(createResultError(_p),_3.copy_2b61466286),icon:'none'});
}
}catch(e){
if(_5.isCurrent(_2c))appToast.showToast({title:getErrorText(e,_3.copy_2b61466286),icon:'none'});
}finally{this.setLoading('exportMeritSummary',false);}
},



toggleGradeBandExpand(e){
const _2d=parseInt(e.currentTarget.dataset.index,10);
this.setData({expandedGradeBandIndex:this.data.expandedGradeBandIndex===_2d? -1:_2d});
},

getGradeBandColor(_2e){
const map=this.data.gradeBandColorMap||{};
if(map[_2e])return map[_2e];

const _2f=['#8b5cf6','#ec4899','#06b6d4','#f97316','#84cc16','#6366f1'];
let _2g=0;
for(let i=0;i<_2e.length;i++)_2g=((_2g<<5)-_2g)+_2e.charCodeAt(i);
return _2f[Math.abs(_2g)%_2f.length];
},



async onPublicationActivityChange(e){
const idx=parseInt(e.detail.value,10);
const _1m=this.data.publicationActivityOptions[idx];
if(_1m&&_1m.id!==this.data.publicationForm.activityId){
const _o=currentPublication(this);
if(hasPublicationDraft(this)){
const _1h=await new Promise(_z=>appToast.showModal({title:_2.switchActivityTitle,content:_2.switchActivityConfirm,confirmText:_2.confirmSwitch,cancelText:_2.cancelSwitch,success:_p=>_z(!!_p.confirm),fail:()=>_z(false)}));
if(!_1h|| !_o())return;
}
const activityId=_1m.id||'';

this.setData({
showDesignationPicker:false,publicationObjectPickerMode:'',
pubViewRuleForm:{clauses:[]},pubMeritRuleForm:{clauses:[]},
publicationForm:{id:'',activityId,activityName:_1m.name||'',isPublished:false},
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
const _h=this.data.publicationForm;
if(!_h.activityId){appToast.showToast({title:_3.copy_21368b3e76,icon:'none'});return;}
const _o=currentPublication(this);
const _1j={activityId:_h.activityId,isPublished:_h.isPublished};
this.setLoading('savePublication',true);
try{
const _p=await this.callCloud('saveResultPublication',_1j);
if(!_o())return;
if(_p.status==='success'){
appToast.showToast({title:_3.copy_0aacec2714,icon:'success'});
if(this.data.authorizationEnforced&& !_h.id)await this.loadPublicationActivityOptions(_1j);
else await this.loadPublicationData(_h.activityId,_1j);
}else{appToast.showToast({title:getErrorText(createResultError(_p),_3.copy_215e3c57da),icon:'none'});}
}catch(e){
if(_o())appToast.showToast({title:getErrorText(e,_3.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePublication',false);}
},

onPubViewRuleFilterChange(e){changePublicationFilter(this,'pubViewRule',e);},
onPubMeritRuleFilterChange(e){changePublicationFilter(this,'pubMeritRule',e);},



startNewPubViewRule(){
if(!requirePublicationWrite(this,'update'))return;
if(!this.data.publicationForm.id)return _1('changed');
this.setData({pubViewRuleForm:natureFields(this,{id:'',publicationId:this.data.publicationForm.id||'',granteeDepartmentId:'',granteeDepartment:'',granteeIdentityId:'',granteeIdentity:'',isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?_2.allObjects:_3.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[],clauses:[]})});
revealScoringEditor(this,'#scoring-view-rule-editor');
},

editPubViewRule(e){
if(!requirePublicationWrite(this,'update'))return;
const id=e.currentTarget.dataset.id;
const rule=this.data.pubViewRuleList.find(r=>r.id===id);
if(!rule)return;
this.setData({pubViewRuleForm:natureFields(this,{id:rule.id,natureIds:rule.natureIds||[],legacyNatureScope:!rule.natureIds,publicationId:rule.publicationId,granteeDepartmentId:rule.granteeDepartmentId,granteeDepartment:rule.granteeDepartment,granteeIdentityId:rule.granteeIdentityId,granteeIdentity:rule.granteeIdentity,isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?_2.allObjects:_3.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[],clauses:(rule.clauses||[]).map(c=>({...c,natureIds:c.natureIds||[],legacyNatureScope:!c.natureIds,scopeLabel:c.scopeLabel||'',targetIdentityId:c.targetIdentityId||'',targetIdentity:c.targetIdentity||'',displayMode:c.displayMode||'score',gradeBands:(c.gradeBands||[]).map(gb=>({minScore:gb.minScore,maxScore:gb.maxScore,gradeName:gb.gradeName}))}))})});
revealScoringEditor(this,'#scoring-view-rule-editor');
},

async savePubViewRule(){
if((this.data.loadingMap||{}).savePubViewRule|| !requirePublicationWrite(this,'update'))return;
const _o=currentPublication(this);
const f=this.data.pubViewRuleForm;
if(!await this.confirmPublicationNatures(f)|| !_o()||this.data.pubViewRuleForm!==f
||(this.data.loadingMap||{}).savePubViewRule|| !requirePublicationWrite(this,'update'))return;
if(!f.granteeDepartmentId|| !f.granteeIdentityId){appToast.showToast({title:_3.viewerScopeRequired,icon:'none'});return;}
if(!f.publicationId||f.publicationId!==this.data.publicationForm.id){appToast.showToast({title:_3.copy_0dff72de43,icon:'none'});return;}
const _1j=JSON.stringify(f);
this.setLoading('savePubViewRule',true);
try{
const _p=await this.callCloud('savePubViewRule',{id:f.id,natureIds:f.natureIds,publicationId:f.publicationId,granteeDepartmentId:f.granteeDepartmentId,granteeIdentityId:f.granteeIdentityId,clauses:f.clauses.map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,displayMode:c.displayMode||'score',gradeBands:c.displayMode==='grade'?(c.gradeBands||[]):[]}))});
if(!_o())return;
if(_p.status!=='success')throw createResultError(_p);
appToast.showToast({title:_3.copy_0aacec2714,icon:'success'});
if(this.data.pubViewRuleForm===f&&JSON.stringify(f)===_1j)this.startNewPubViewRule();
else if(this.data.pubViewRuleForm===f&& !f.id&&_p.id)this.setData({'pubViewRuleForm.id':_p.id});
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_o())appToast.showToast({title:getErrorText(e,_3.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePubViewRule',false);}
},

async deletePubViewRule(e){
if(!requirePublicationWrite(this,'delete'))return;
const ruleId=e.currentTarget.dataset.id;
if(!ruleId)return;
confirmRuleDeletion(this,_3.copy_1c746ef3fb,()=>this.callCloud('deletePubViewRule',{ruleId}));
},



openPubViewClauseEditor(){this.setData({pubViewRuleForm:natureFields(this,Object.assign({},this.data.pubViewRuleForm,{isClauseEditorVisible:true,clauseNatureIds:[],clauseLegacyNatureScope:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?_2.allObjects:_3.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[]}))});revealScoringEditor(this,'#scoring-view-clause-editor');},

cancelPubViewClauseEdit(){this.setData({'pubViewRuleForm.isClauseEditorVisible':false,'pubViewRuleForm.clauseEditingIndex':-1});},

onPubViewClauseScopeChange(e){const _2h=this.data.viewScopeOptions[parseInt(e.detail.value,10)];if(_2h)this.setData({'pubViewRuleForm.clauseScopeType':_2h.value,'pubViewRuleForm.clauseScopeLabel':_2h.label});},

onPubViewClauseTargetIdentChange(e){const ident=this.data.pubViewRuleForm.clauseApplicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubViewRuleForm.clauseTargetIdentityId':ident.id,'pubViewRuleForm.clauseTargetIdentity':ident.name});},



onPubViewClauseDisplayModeChange(e){
const _2i=this.data.displayModeOptions[parseInt(e.detail.value,10)];
if(_2i)this.setData({'pubViewRuleForm.clauseDisplayMode':_2i.value});
},

onClauseGradeBandInput(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const field=e.currentTarget.dataset.field;

const _t=e.detail.value;
const _2j=[...this.data.pubViewRuleForm.clauseGradeBands];
if(_2j[idx]){
_2j[idx]={..._2j[idx],[field]:_t};
this.setData({'pubViewRuleForm.clauseGradeBands':_2j});
}
},

addClauseGradeBand(){
const _2j=[...this.data.pubViewRuleForm.clauseGradeBands];
_2j.push({minScore:0,maxScore:100,gradeName:''});
this.setData({'pubViewRuleForm.clauseGradeBands':_2j});
},

removeClauseGradeBand(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const _2j=[...this.data.pubViewRuleForm.clauseGradeBands];
_2j.splice(idx,1);
this.setData({'pubViewRuleForm.clauseGradeBands':_2j});
},

generateClauseDefaultGradeBands(){
this.setData({'pubViewRuleForm.clauseGradeBands':[
{minScore:0,maxScore:59.99,gradeName:_3.copy_c5b6490a3f},
{minScore:60,maxScore:69.99,gradeName:_3.copy_6de197a041},
{minScore:70,maxScore:79.99,gradeName:_3.copy_644ca4567e},
{minScore:80,maxScore:89.99,gradeName:_3.copy_4f5ffea945},
{minScore:90,maxScore:100,gradeName:_3.copy_56cbab8f45}
]});
},

addPubViewClause(){
const f=this.data.pubViewRuleForm;
if(!isObject(this)&& !(f.clauseNatureIds||[]).length){appToast.showToast({title:_b.selectNatureRequired,icon:'none'});return;}
if(isObject(this)&& !this.validatePublicationObjectClause(f))return;
const _g={...objectClause(f),natureIds:isObject(this)?null:f.clauseNatureIds.slice(),legacyNatureScope:f.clauseLegacyNatureScope,scopeType:f.clauseScopeType,scopeLabel:f.clauseScopeLabel,targetIdentityId:f.clauseTargetIdentityId,targetIdentity:f.clauseTargetIdentity,displayMode:f.clauseDisplayMode||'score',gradeBands:f.clauseDisplayMode==='grade'?(f.clauseGradeBands||[]).map(gb=>({...gb})):[]};
const _2k=[...f.clauses];
if(f.clauseEditingIndex>=0){_2k[f.clauseEditingIndex]=_g;}else{_2k.push(_g);}
this.setData({'pubViewRuleForm.clauses':_2k,'pubViewRuleForm.isClauseEditorVisible':false,'pubViewRuleForm.clauseEditingIndex':-1});
},

editPubViewClause(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const c=this.data.pubViewRuleForm.clauses[idx];
if(!c)return;
this.setData({pubViewRuleForm:natureFields(this,Object.assign({},this.data.pubViewRuleForm,{isClauseEditorVisible:true,clauseNatureIds:c.natureIds||[],clauseLegacyNatureScope:c.legacyNatureScope,clauseEditingIndex:idx,clauseObjectIds:c.objectIds||[],clauseGroupNames:c.groupNames||[],clauseScopeType:c.scopeType,clauseScopeLabel:c.scopeLabel||'',clauseTargetIdentityId:c.targetIdentityId||'',clauseTargetIdentity:c.targetIdentity||'',clauseDisplayMode:c.displayMode||'score',clauseGradeBands:(c.gradeBands||[]).map(gb=>({minScore:gb.minScore,maxScore:gb.maxScore,gradeName:gb.gradeName}))}))});
revealScoringEditor(this,'#scoring-view-clause-editor');
},

removePubViewClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const _2k=[...this.data.pubViewRuleForm.clauses];_2k.splice(idx,1);this.setData({'pubViewRuleForm.clauses':_2k});},

onPubViewRuleDeptChange(e){const dept=this.data.departmentList[parseInt(e.detail.value,10)];if(dept)this.setData({'pubViewRuleForm.granteeDepartmentId':dept.id,'pubViewRuleForm.granteeDepartment':dept.name});},

onPubViewRuleIdentChange(e){const ident=this.data.pubViewRuleForm.applicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubViewRuleForm.granteeIdentityId':ident.id,'pubViewRuleForm.granteeIdentity':ident.name});},


togglePubViewRuleSelection(e){selectPublicationRules(this,'pubViewRule','one',e.currentTarget.dataset.id);},
toggleSelectAllPubViewRules(){selectPublicationRules(this,'pubViewRule','all');},
reverseSelectPubViewRules(){selectPublicationRules(this,'pubViewRule','reverse');},

async batchDeletePubViewRules(){
if(!requirePublicationWrite(this,'delete'))return;
const ids=Object.keys(this.data.pubViewRuleSelectedIds).filter(id=>this.data.pubViewRuleSelectedIds[id]);
if(!ids.length){appToast.showToast({title:_3.copy_fe25ffc934,icon:'none'});return;}
confirmRuleDeletion(this,localeFormat(_3.copy_80406a7947,[ids.length]),
()=>this.callCloud('batchDeletePubViewRules',{ruleIds:ids}),ids.length);
},



startNewPubMeritRule(){
if(!requirePublicationWrite(this,'update'))return;
if(!this.data.publicationForm.id)return _1('changed');
this.setData({pubMeritRuleForm:natureFields(this,{id:'',publicationId:this.data.publicationForm.id||'',granteeDepartmentId:'',granteeDepartment:'',granteeIdentityId:'',granteeIdentity:'',isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?_2.allObjects:_3.copy_9a2854d17d,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false,clauses:[]})});
revealScoringEditor(this,'#scoring-merit-rule-editor');
},

editPubMeritRule(e){
if(!requirePublicationWrite(this,'update'))return;
const id=e.currentTarget.dataset.id;
const rule=this.data.pubMeritRuleList.find(r=>r.id===id);
if(!rule)return;
this.setData({pubMeritRuleForm:natureFields(this,{id:rule.id,natureIds:rule.natureIds||[],legacyNatureScope:!rule.natureIds,publicationId:rule.publicationId,granteeDepartmentId:rule.granteeDepartmentId,granteeDepartment:rule.granteeDepartment,granteeIdentityId:rule.granteeIdentityId,granteeIdentity:rule.granteeIdentity,isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?_2.allObjects:_3.copy_9a2854d17d,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false,clauses:(rule.clauses||[]).map(c=>({...c,natureIds:c.natureIds||[],legacyNatureScope:!c.natureIds}))})});
revealScoringEditor(this,'#scoring-merit-rule-editor');
},

async savePubMeritRule(){
if((this.data.loadingMap||{}).savePubMeritRule|| !requirePublicationWrite(this,'update'))return;
const _o=currentPublication(this);
const f=this.data.pubMeritRuleForm;
if(!await this.confirmPublicationNatures(f)|| !_o()||this.data.pubMeritRuleForm!==f
||(this.data.loadingMap||{}).savePubMeritRule|| !requirePublicationWrite(this,'update'))return;
if(!f.granteeDepartmentId|| !f.granteeIdentityId){appToast.showToast({title:_3.meritDesignatorScopeRequired,icon:'none'});return;}
if(!f.publicationId||f.publicationId!==this.data.publicationForm.id){appToast.showToast({title:_3.copy_0dff72de43,icon:'none'});return;}
const _1j=JSON.stringify(f);
this.setLoading('savePubMeritRule',true);
try{
const _p=await this.callCloud('savePubMeritRule',{id:f.id,natureIds:f.natureIds,publicationId:f.publicationId,granteeDepartmentId:f.granteeDepartmentId,granteeIdentityId:f.granteeIdentityId,clauses:f.clauses.map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,quotaLimit:c.quotaLimit,requireExactQuota:c.requireExactQuota}))});
if(!_o())return;
if(_p.status!=='success')throw createResultError(_p);
appToast.showToast({title:_3.copy_0aacec2714,icon:'success'});
if(this.data.pubMeritRuleForm===f&&JSON.stringify(f)===_1j)this.startNewPubMeritRule();
else if(this.data.pubMeritRuleForm===f&& !f.id&&_p.id)this.setData({'pubMeritRuleForm.id':_p.id});
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_o())appToast.showToast({title:getErrorText(e,_3.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePubMeritRule',false);}
},

async deletePubMeritRule(e){
if(!requirePublicationWrite(this,'delete'))return;
const ruleId=e.currentTarget.dataset.id;
if(!ruleId)return;
confirmRuleDeletion(this,_3.copy_323c50bf75,()=>this.callCloud('deletePubMeritRule',{ruleId}));
},



openPubMeritClauseEditor(){this.setData({meritScopeOptions:isObject(this)?_e:meritScopeOptions('all_people'),pubMeritRuleForm:natureFields(this,Object.assign({},this.data.pubMeritRuleForm,{isClauseEditorVisible:true,clauseNatureIds:[],clauseLegacyNatureScope:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?_2.allObjects:_7.meritScopeOrganization,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false}))});revealScoringEditor(this,'#scoring-merit-clause-editor');},

cancelPubMeritClauseEdit(){this.setData({'pubMeritRuleForm.isClauseEditorVisible':false,'pubMeritRuleForm.clauseEditingIndex':-1});},

onPubMeritClauseScopeChange(e){const _2h=this.data.meritScopeOptions[parseInt(e.detail.value,10)];if(_2h)this.setData({'pubMeritRuleForm.clauseScopeType':_2h.value,'pubMeritRuleForm.clauseScopeLabel':_2h.label,meritScopeOptions:isObject(this)?_e:meritScopeOptions(_2h.value)});},

onPubMeritClauseTargetIdentChange(e){const ident=this.data.pubMeritRuleForm.clauseApplicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubMeritRuleForm.clauseTargetIdentityId':ident.id,'pubMeritRuleForm.clauseTargetIdentity':ident.name});},

onPubMeritClauseQuotaInput(e){const _2l=Math.max(0,parseInt(e.detail.value,10)||0);this.setData({'pubMeritRuleForm.clauseQuotaLimit':_2l,'pubMeritRuleForm.clauseObjectQuotaText':_2.exactObjectQuota.replace('{count}',_2l)});},

onPubMeritClauseExactToggle(e){this.setData({'pubMeritRuleForm.clauseRequireExactQuota':!!e.detail.value});},

addPubMeritClause(){
const f=this.data.pubMeritRuleForm;
if(!isObject(this)&& !(f.clauseNatureIds||[]).length){appToast.showToast({title:_b.selectNatureRequired,icon:'none'});return;}
if(!isObject(this)&& !f.clauseTargetIdentityId){appToast.showToast({title:_3.copy_5ece2c09c8,icon:'none'});return;}
if(isObject(this)&& !this.validatePublicationObjectClause(f))return;
const _g={...objectClause(f),natureIds:isObject(this)?null:f.clauseNatureIds.slice(),legacyNatureScope:f.clauseLegacyNatureScope,scopeType:f.clauseScopeType,scopeLabel:f.clauseScopeLabel,targetIdentityId:f.clauseTargetIdentityId,targetIdentity:f.clauseTargetIdentity,quotaLimit:f.clauseQuotaLimit,requireExactQuota:f.clauseRequireExactQuota};
const _2k=[...f.clauses];
if(f.clauseEditingIndex>=0){_2k[f.clauseEditingIndex]=_g;}else{_2k.push(_g);}
this.setData({'pubMeritRuleForm.clauses':_2k,'pubMeritRuleForm.isClauseEditorVisible':false,'pubMeritRuleForm.clauseEditingIndex':-1});
},

editPubMeritClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const c=this.data.pubMeritRuleForm.clauses[idx];if(!c)return;this.setData({meritScopeOptions:isObject(this)?_e:meritScopeOptions(c.scopeType),pubMeritRuleForm:natureFields(this,Object.assign({},this.data.pubMeritRuleForm,{isClauseEditorVisible:true,clauseNatureIds:c.natureIds||[],clauseLegacyNatureScope:c.legacyNatureScope,clauseEditingIndex:idx,clauseObjectIds:c.objectIds||[],clauseGroupNames:c.groupNames||[],clauseScopeType:c.scopeType,clauseScopeLabel:scopeLabel(c.scopeType,true),clauseTargetIdentityId:c.targetIdentityId,clauseTargetIdentity:c.targetIdentity,clauseQuotaLimit:c.quotaLimit||0,clauseRequireExactQuota:c.requireExactQuota||false}))});revealScoringEditor(this,'#scoring-merit-clause-editor');},

removePubMeritClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const _2k=[...this.data.pubMeritRuleForm.clauses];_2k.splice(idx,1);this.setData({'pubMeritRuleForm.clauses':_2k});},

onPubMeritRuleDeptChange(e){const dept=this.data.departmentList[parseInt(e.detail.value,10)];if(dept)this.setData({'pubMeritRuleForm.granteeDepartmentId':dept.id,'pubMeritRuleForm.granteeDepartment':dept.name});},

onPubMeritRuleIdentChange(e){const ident=this.data.pubMeritRuleForm.applicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubMeritRuleForm.granteeIdentityId':ident.id,'pubMeritRuleForm.granteeIdentity':ident.name});},


togglePubMeritRuleSelection(e){selectPublicationRules(this,'pubMeritRule','one',e.currentTarget.dataset.id);},
toggleSelectAllPubMeritRules(){selectPublicationRules(this,'pubMeritRule','all');},
reverseSelectPubMeritRules(){selectPublicationRules(this,'pubMeritRule','reverse');},

async batchDeletePubMeritRules(){
if(!requirePublicationWrite(this,'delete'))return;
const ids=Object.keys(this.data.pubMeritRuleSelectedIds).filter(id=>this.data.pubMeritRuleSelectedIds[id]);
if(!ids.length){appToast.showToast({title:_3.copy_fe25ffc934,icon:'none'});return;}
confirmRuleDeletion(this,localeFormat(_3.copy_80406a7947,[ids.length]),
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
if(!clauseId|| !pubId){appToast.showToast({title:_3.copy_157f5cd8f8,icon:'none'});return;}

if(pubId!==this.data.publicationForm.id)return _1('changed');
const _2m={activityId:this.data.publicationForm.activityId,clauseId,pubId,ready:false};
this._publicationPicker=_2m;
this.setData({
showDesignationPicker:true,designationPickerClauseId:clauseId,designationPickerPubId:pubId,
publicationObjectPickerMode:'designation',publicationObjectPickerFilters:null,publicationObjectPickerOptions:[],publicationObjectPickerValue:[],
designationPickerHrList:[],designationPickerSelectedList:[],designationPickerQuota:''
});
try{
await this.loadPublicationData(_2m.activityId);
if(this._publicationPicker!==_2m|| !this.data.showDesignationPicker)return;
const _2n=this.data.publicationAssignmentCandidates||[];
if(this.data.publicationForm.id!==pubId||this.data.publicationForm.activityId!==_2m.activityId
||this.data.publicationLoadFailed|| !canPublish(this,'update')){
this.closeDesignationPicker();
return _1('changed');
}
const _2o=[];
for(const rule of this.data.pubMeritRuleList){
for(const c of(rule.clauses||[])){
_2o.push({
...c,
granteeNatureIds:rule.natureIds,
granteeDepartmentId:rule.granteeDepartmentId,
granteeIdentityId:rule.granteeIdentityId
});
}
}
const _g=_2o.find(c=>c.id===clauseId);
if(!_g){appToast.showToast({title:_3.copy_02e1583d4a,icon:'none'});this.closeDesignationPicker();return;}

_2m.limit=Number(_g.quotaLimit)||0;
const designationPickerQuota=_2m.limit
?(isObject(this)?_2.maximumObjectQuota.replace('{count}',_2m.limit):_8.format.maximumQuota(_2m.limit))
:'';

if(isObject(this)){
_2m.ready=true;
const options=_c(this.data.publicationObjectCandidates).filter(_x=>_x.isAvailable!==false&&objectMatches(_g,_x));
this.setData({designationPickerQuota,publicationObjectPickerOptions:options,
publicationObjectPickerFilters:publicationObjectFilters(options),publicationObjectPickerValue:(this.data.designationList||[]).filter(_x=>_x.clauseId===clauseId).map(_x=>_x.targetObjectId||_x.objectId)});
return;
}
const _2p=_g.granteeDepartmentId||'';
const granteeIdentityId=_g.granteeIdentityId||'';
const scopeType=_g.scopeType||'all_people';
const targetIdentityId=_g.targetIdentityId||'';

const _2q=(this.data.designationList||[]).filter(_x=>_x.clauseId===clauseId)
.map(_x=>_x.targetAssignmentId||_x.assignmentId).filter(Boolean);
const _2r=_6.filterCandidatesForClause(_2n,{
natureIds:_g.natureIds,
granteeNatureIds:_g.granteeNatureIds,
scopeType,
granteeDepartmentId:_2p,
granteeIdentityId,
targetIdentityId
});
_2m.ready=true;
this.setData({
designationPickerQuota,designationPickerHrList:_2r,
designationPickerSelectedList:_2q
});
}catch(_){
if(this._publicationPicker!==_2m)return;
this.closeDesignationPicker();
appToast.showToast({title:_3.copy_e52119b17e,icon:'none'});
}
},

closeDesignationPicker(){
if((this.data.loadingMap||{}).saveDesignations)return;
this._publicationPicker=null;
this.setData({showDesignationPicker:false,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationObjectPickerFilters:null});
},

validatePublicationObjectClause(_h){
if(_h.clauseScopeType==='specific_objects'&& !(_h.clauseObjectIds||[]).length||_h.clauseScopeType==='object_groups'&& !(_h.clauseGroupNames||[]).length){appToast.showToast({title:_2.errors.invalidObjectScope,icon:'none'});return false;}
return true;
},
openPublicationObjectPicker(e){
const _1c=e.currentTarget.dataset.form,_h=this.data[_1c];
if(!_h|| !isObject(this)||this.data.showDesignationPicker|| !requirePublicationWrite(this,'update'))return;
const _23=_h.clauseScopeType==='object_groups';
const _2s=_23
?_4.objectGroupChoices((this.data.publicationObjectGroups||[]).filter(Boolean),_h.clauseGroupNames)
:{options:_c(this.data.publicationObjectCandidates),value:_c(_h.clauseObjectIds).slice()};
this._publicationPicker={activity:this._publicationLoadedActivity,id:_h.id,index:_h.clauseEditingIndex,scope:_h.clauseScopeType};
this.setData({showDesignationPicker:true,publicationObjectPickerMode:_23?'groups':'clause',
publicationObjectPickerFilters:_23?null:publicationObjectFilters(_2s.options),
publicationObjectPickerForm:_1c,publicationObjectPickerOptions:_2s.options,publicationObjectPickerValue:_2s.value});
},
confirmPublicationObjectPicker(e){
if(!e.detail|| !Array.isArray(e.detail.ids))return _1('changed');
const ids=[...new Set(e.detail.ids)];
const _2i=this.data.publicationObjectPickerMode;
if(_2i==='designation'){
if(!isObject(this))return _1('changed');
return this.saveDesignations(ids);
}
const _1c=this.data.publicationObjectPickerForm,_h=this.data[_1c],_2t=this._publicationPicker;
if(!_2t|| !this.data.showDesignationPicker)return;
if(!_h|| !isObject(this)||_2t.activity!==this._publicationLoadedActivity||_2t.id!==_h.id
||_2t.index!==_h.clauseEditingIndex||_2t.scope!==_h.clauseScopeType|| !requirePublicationWrite(this,'update')){
return this.closeDesignationPicker();
}
const _23=_2i==='groups';
const _2u=_23?_4.objectGroupNames(this.data.publicationObjectPickerOptions,ids):ids;
if(!_2u)return _1('changed');
this._publicationPicker=null;
this.setData({[_1c]:natureFields(this,{..._h,[_23?'clauseGroupNames':'clauseObjectIds']:_2u}),
showDesignationPicker:false,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationObjectPickerFilters:null});
},

confirmSharedDesignationPicker(e){
if(isObject(this)||this.data.publicationObjectPickerMode!=='designation')return;
if(!e.detail|| !Array.isArray(e.detail.keys))return _1('changed');
return this.saveDesignations([...new Set(e.detail.keys)]);
},

async saveDesignations(_2v){
const _2m=this._publicationPicker;
if(!_2m|| !_2m.ready|| !this.data.showDesignationPicker||this.data.publicationObjectPickerMode!=='designation'
||(this.data.loadingMap||{}).saveDesignations|| !Array.isArray(_2v)|| !requirePublicationWrite(this,'update'))return;
const{clauseId,pubId,activityId}=_2m;
if(pubId!==this.data.publicationForm.id||activityId!==this.data.publicationForm.activityId)return _1('changed');
const _2w=new Set(isObject(this)?_c(this.data.publicationObjectPickerOptions).map(row=>row.id)
:this.data.designationPickerHrList.map(row=>row.assignmentId));
if(_2v.some(id=> !id|| !_2w.has(id)))return _1('changed');
if(_2m.limit&&_2v.length>_2m.limit){
const _2x=isObject(this)?_2.objectAwardSelection:_a;
return appToast.showToast({title:_2x.selectFewer.replace('{extra}',_2v.length-_2m.limit),icon:'none'});
}
const _o=currentPublication(this);
this.setLoading('saveDesignations',true);
try{
const _p=await this.callCloud('saveMeritListDesignations',{clauseId,publicationId:pubId,...(isObject(this)?{designationObjectIds:_2v}:{designationAssignmentIds:_2v})});
if(!_o()||this._publicationPicker!==_2m||this.data.publicationForm.id!==pubId)return;
if(_p.status==='success'){
const _2x=isObject(this)?_2.objectAwardSelection:_a;
appToast.showToast({title:_2x.saveSuccess,icon:'success'});
this.setLoading('saveDesignations',false);
this.closeDesignationPicker();
await this.loadPublicationData(activityId);
}else{
appToast.showToast({title:getErrorText(createResultError(_p),_3.copy_215e3c57da),icon:'none'});
}
}catch(e){
if(_o()&&this._publicationPicker===_2m&& !e.silent)appToast.showToast({title:getErrorText(e,_3.copy_215e3c57da),icon:'none'});
}finally{
if(this._publicationPicker===_2m)this.setLoading('saveDesignations',false);
}
},


buildPubScorerCategoryList(){
if(!this.data.departmentList.length|| !this.data.identityList.length)return;
const _2y=[];const _2z=new Set();
for(const dept of this.data.departmentList){for(const ident of this.data.identityList){const key=dept.id+'::'+ident.id;if(_2z.has(key))continue;_2z.add(key);_2y.push({key,departmentId:dept.id,department:dept.name,identityId:ident.id,identity:ident.name});}};
const _30=new Set();const _31=new Set();
_2y.forEach(_x=>{_30.add(_x.department);_31.add(_x.identity);});
this.setData({pubBatchList:_2y,pubBatchFilteredList:_2y,pubBatchFilterOptions:{departments:[_3.copy_31d4595959,...Array.from(_30).sort((a,b)=>a.localeCompare(b,'zh-CN'))],identities:[_3.copy_31d4595959,...Array.from(_31).sort((a,b)=>a.localeCompare(b,'zh-CN'))]}});
},

onPubBatchFilterChange(e){/* kept for compatibility */},

applyPubBatchFilter(_18){/* kept for compatibility */},

toggleBatchSelection(e){/* kept for compatibility */},

toggleSelectAllBatch(){/* kept for compatibility */},

reverseSelectBatch(){/* kept for compatibility */},



async batchSavePubViewRules(){
if(!requirePublicationWrite(this,'update'))return;
if(this.data.pubBatchRunning){appToast.showToast({title:_3.copy_f7dbdfa4c2,icon:'none'});return;}
const pubId=this.data.publicationForm.id;
if(!pubId){appToast.showToast({title:_3.copy_0dff72de43,icon:'none'});return;}
const _h=this.data.pubViewRuleForm;
const _32=(_h.clauses||[]).map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,displayMode:c.displayMode||'score',gradeBands:c.displayMode==='grade'?(c.gradeBands||[]):[]}));
const _v=(this.data.pubViewRuleList||[]).filter(_x=>this.data.pubViewRuleSelectedIds[_x.id]);
if(!_v.length){appToast.showToast({title:_3.copy_78e3986a7f,icon:'none'});return;}
const _o=currentPublication(this);
if(!await confirmReplaceRules(_v,false)|| !_o()||this.data.publicationForm.id!==pubId||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
if(!await this.confirmPublicationBatchNatures(_h,_v)|| !_o()||this.data.pubViewRuleForm!==_h||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
this.setData({pubBatchRunning:true});
this.setLoading('batchSavePubViewRules',true);
try{
const rules=_v.map(_x=>({
id:_x.id,
natureIds:_x.natureIds||_h.natureIds,
publicationId:pubId,
granteeDepartmentId:_x.granteeDepartmentId,
granteeIdentityId:_x.granteeIdentityId,
clauses:_32
}));
const _p=await this.callCloud('batchSavePubViewRules',{rules});
if(!_o())return;
if(_p.status==='success'){
appToast.showToast({title:localeFormat(_3.copy_9d5c7b0e2b,[_p.count||_v.length]),icon:'success'});
}else{
appToast.showToast({title:getErrorText(createResultError(_p),_3.copy_0531ed9e78),icon:'none'});
}
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_o())appToast.showToast({title:getErrorText(e,_3.copy_0531ed9e78),icon:'none'});
}finally{
this.setLoading('batchSavePubViewRules',false);
this.setData({pubBatchRunning:false});
}
},



async batchSavePubMeritRules(){
if(!requirePublicationWrite(this,'update'))return;
if(this.data.pubBatchRunning){appToast.showToast({title:_3.copy_f7dbdfa4c2,icon:'none'});return;}
const pubId=this.data.publicationForm.id;
if(!pubId){appToast.showToast({title:_3.copy_0dff72de43,icon:'none'});return;}
const _h=this.data.pubMeritRuleForm;
const _32=(_h.clauses||[]).map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,quotaLimit:c.quotaLimit||0,requireExactQuota:c.requireExactQuota||false}));
const _v=(this.data.pubMeritRuleList||[]).filter(_x=>this.data.pubMeritRuleSelectedIds[_x.id]);
if(!_v.length){appToast.showToast({title:_3.copy_78e3986a7f,icon:'none'});return;}
const _o=currentPublication(this);
if(!await confirmReplaceRules(_v,true)|| !_o()||this.data.publicationForm.id!==pubId||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
if(!await this.confirmPublicationBatchNatures(_h,_v)|| !_o()||this.data.pubMeritRuleForm!==_h||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
this.setData({pubBatchRunning:true});
this.setLoading('batchSavePubMeritRules',true);
try{
const rules=_v.map(_x=>({
id:_x.id,
natureIds:_x.natureIds||_h.natureIds,
publicationId:pubId,
granteeDepartmentId:_x.granteeDepartmentId,
granteeIdentityId:_x.granteeIdentityId,
clauses:_32
}));
const _p=await this.callCloud('batchSavePubMeritRules',{rules});
if(!_o())return;
if(_p.status==='success'){
appToast.showToast({title:localeFormat(_3.copy_9d5c7b0e2b,[_p.count||_v.length]),icon:'success'});
}else{
appToast.showToast({title:getErrorText(createResultError(_p),_3.copy_0531ed9e78),icon:'none'});
}
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_o())appToast.showToast({title:getErrorText(e,_3.copy_0531ed9e78),icon:'none'});
}finally{
this.setLoading('batchSavePubMeritRules',false);
this.setData({pubBatchRunning:false});
}
}
}
});
