const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/workGroupScope');
const _2=require('../../../../../utils/actionFeedback');
const _3=require('../../../../../locales/zh-CN/scoringExtension');
const _4=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/publicationBehavior');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _5=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const{saveAndShareFile}=require('../../../../../utils/tableFile');
const _6=require('../../../../../../../../utils/orgSession');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');
const _7=require('./designationCandidateView');
const _8=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _9=require('../../../../../../../../locales/zh-CN/home');
const _a=_9.text;
const _b=require('../../../../../../../../locales/zh-CN/scoringPublication').awardSelection;
const _c=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _d=require('../../../../../utils/pickerList');
const _e=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{publicationObjects,objectChoiceFilters}=require('../../../../../utils/scoringObjectChoices');
function publicationObjectFilters(options){
return objectChoiceFilters(options,_e.department,_3)||null;
}

const _f=[{value:'all_objects',label:_3.allObjects},{value:'object_groups',label:_3.objectGroups},{value:'specific_objects',label:_3.specifiedObjects}];
function isObject(_g){return _g.data.publicationTargetKind==='object';}
function objectMatches(_h,row){return _h.scopeType==='all_objects'||_h.scopeType==='specific_objects'&&(_h.objectIds||[]).indexOf(row.id)>=0||_h.scopeType==='object_groups'&&(_h.groupNames||[]).indexOf(row.groupName)>=0;}
function objectClause(_i){
return{
objectIds:_i.clauseScopeType==='specific_objects'?_i.clauseObjectIds||[]:[],
groupNames:_i.clauseScopeType==='object_groups'?_i.clauseGroupNames||[]:[]
};
}
function draftSignature(_g){
return{
published:!!_g.data.publicationForm.isPublished,
view:JSON.stringify(_g.data.pubViewRuleForm),
merit:JSON.stringify(_g.data.pubMeritRuleForm)
};
}

function hasPublicationDraft(_g){
const _j=_g._publicationDraftSignature;
if(!_j)return false;
const _k=draftSignature(_g);
return _k.published!==_j.published||_k.view!==_j.view||_k.merit!==_j.merit;
}


function currentPublication(_g){
const _i=_g.data.publicationForm;
const _l=_6.getSnapshot();
const _m=_g._pageVisibilityGeneration;
const tab=_g.data.activeTab;
return()=>_g._pageVisible!==false&&_g._pageVisibilityGeneration===_m
&&_g.data.activeTab===tab&&_g.data.publicationForm===_i&&_6.isCurrent(_l);
}
function confirmRuleDeletion(_g,content,_n,_o){
const _p=currentPublication(_g);
const activityId=_g.data.publicationForm.activityId;
_0.showModal({
title:_o?_4.copy_1338b7f36a:_4.copy_7f31eec657,
content,
success:async res=>{
if(!res.confirm|| !_p()|| !requirePublicationWrite(_g,'delete'))return;
try{
const _q=await _n();
if(!_p())return;
if(_q.status!=='success')throw createResultError(_q);
const title=_o?localeFormat(_4.copy_813300cf46,[_q.count||_o]):_4.copy_5398fec054;
_0.showToast({title,icon:'success'});
}catch(error){
if(!_p())return;
_0.showToast({title:getErrorText(error,_4.copy_076bb5d383),icon:'none'});
if(!_o)return;
}
await _g.loadPublicationData(activityId);
}
});
}

async function generatePublicationRules(_g,_r,_s){
if((_g.data.loadingMap||{})[_r]|| !requirePublicationWrite(_g,'update'))return;
const{id,activityId}=_g.data.publicationForm;
if(!id)return _0.showToast({title:_4.copy_477934f658,icon:'none'});
const _p=currentPublication(_g);
_g.setLoading(_r,true);
try{
const _q=await _s(id);
if(!_p())return;
if(_q.status!=='success')throw createResultError(_q);
const _t=[];
if(_q.createdCount>0)_t.push(localeFormat(_4.copy_d50cdab568,[_q.createdCount]));
if(_q.skippedCount>0)_t.push(localeFormat(_4.copy_01ed9fb4f4,[_q.skippedCount]));
_0.showToast({title:_t.length?_t.join('，'):_4.copy_2b3035d391,icon:'success'});
await _g.loadPublicationData(activityId);
}catch(e){
if(_p())_0.showToast({title:getErrorText(e,_4.copy_9662ceba48),icon:'none'});
}finally{_g.setLoading(_r,false);}
}

function natureFields(_g,_i){
const _u=_i||{},_v=_g.data.publicationNatures||[],identities=_g.data.identityList||[];
const _w=_u.natureIds||[],_x=_u.clauseNatureIds||[];
return Object.assign({},_u,{
natureIds:_w,clauseNatureIds:_x,clauseObjectQuotaText:_3.exactObjectQuota.replace('{count}',_u.clauseQuotaLimit||0),
clauseObjectIds:_u.clauseObjectIds||[],clauseGroupNames:_u.clauseGroupNames||[],
clauseSelectedObjects:_d(_g.data.publicationObjectCandidates).filter(_y=>(_u.clauseObjectIds||[]).indexOf(_y.id)>=0),
clauseGroupSummary:(_u.clauseGroupNames||[]).length?_5.objectGroupSummary(_u.clauseGroupNames):_3.chooseObjectGroups,
natureOptions:_v.map(_y=>Object.assign({},_y,{selected:_w.indexOf(_y.id)>=0})),
clauseNatureOptions:_v.map(_y=>Object.assign({},_y,{selected:_x.indexOf(_y.id)>=0})),
applicableIdentities:identities.filter(_y=>(_y.natureIds||[]).some(id=>_w.indexOf(id)>=0)),
clauseApplicableIdentities:identities.filter(_y=>(_y.natureIds||[]).some(id=>_x.indexOf(id)>=0))
});
}
function confirmNatureChange(_z){
return new Promise(_10=>_0.showModal({title:_c.legacyScopeChangeTitle,
content:_c.legacyScopeChangeHelp(_z),success:_q=>_10(Boolean(_q.confirm)),fail:()=>_10(false)}));
}
const _11=[
{value:'all_people',aliases:['all_people','identity_only'],label:_8.meritScopeOrganization},
{value:'same_department_identity',aliases:['same_department_identity','same_department_all'],label:_8.meritScopeDepartment},
{value:'same_work_group_identity',aliases:['same_work_group_identity','same_work_group_all'],label:_8.meritScopeWorkGroup}
];
function meritScopeOptions(_p){return _11.map(_y=>({value:_y.aliases.indexOf(_p)>=0?_p:_y.value,label:_y.label}));}
function scopeLabel(_u,_12){
const _13=_f.find(_y=>_y.value===_u);if(_13)return _13.label;
const _14=_12?_11.find(_y=>_y.aliases.indexOf(_u)>=0):_5.VIEW_SCOPE_OPTIONS.find(_y=>_y.value===_u);
return _14?_14.label:(_12?_8.meritScopeUnknown:_a.publicationGroupUnknown);
}
function presentRules(_15,_12,_v){
const natureLabel=ids=>ids?_v.filter(_16=>ids.indexOf(_16.id)>=0).map(_16=>_16.name).join(' · ')
||_c.mappingInvalid:_c.legacyScope;
return(_15||[]).map(row=>Object.assign({},row,{
natureLabel:natureLabel(row.natureIds),
clauses:(row.clauses||[]).map(_h=>Object.assign({},_h,{
natureLabel:natureLabel(_h.natureIds),
scopeLabel:scopeLabel(_h.scopeType,_12),
targetIdentity:_12||['same_department_identity','same_work_group_identity'].indexOf(_h.scopeType)>=0?_h.targetIdentity:''
}))
}));
}
function confirmReplaceRules(_15,_12){
return new Promise(_10=>_0.showModal({
title:_12?_8.applySelectedMeritRules:_8.applySelectedViewRules,
content:[_12?_8.replaceMeritRuleClausesConfirm:_8.replaceViewRuleClausesConfirm,..._15.map(row=>[row.granteeDepartment,row.granteeIdentity].filter(Boolean).join(' · '))].join('\n'),
success:_q=>_10(Boolean(_q.confirm)),fail:()=>_10(false)
}));
}

function canPublish(_g,_17){
if(_g.data.publicationLoadFailed||_g.data.loadingMap&&_g.data.loadingMap.publications|| !_6.isCurrent(_g._publicationLoadedSession)||_g._publicationLoadedActivity!==String((_g.data.publicationForm||{}).activityId||''))return false;
if(_g.data.authorizationEnforced){
return(_g.data.actionCapabilities||{})['scoring.publications.'+_17]===true
&&(_17==='create'?_g.data.publicationCanCreate===true:(_g.data.publicationAccess||{})[_17]===true);
}
return _g.data.isSuperAdmin||(_g.data.user&&_g.data.user.permissions||{})[_17==='delete'?'scoring.publications.delete':'scoring.publications']===true;
}

function requirePublicationWrite(_g,_17){
if(canPublish(_g,_17))return true;
if(_g._pageVisible!==false&&_6.isCurrent(_g._publicationLoadedSession)
&& !(_g.data.loadingMap||{}).publications){
const _18=_g.data.publicationLoadFailed||_g._publicationLoadedActivity!==String((_g.data.publicationForm||{}).activityId||'');
_2(_18?'changed':'forbidden');
}
return false;
}


function filteredPublicationRules(key,_15,_19){
const all=_4.copy_31d4595959;
return{
[key+'Filters']:_19,
[key+'ListView']:_15.filter(row=>
(_19.department===all||row.granteeDepartment===_19.department)&&
(_19.identity===all||row.granteeIdentity===_19.identity)),
[key+'SelectedIds']:{},
[key+'AllSelected']:false
};
}

function publicationRuleState(key,_15,_1a){
const all=_4.copy_31d4595959;
const options=field=>[all,...Array.from(new Set(_15.map(row=>row[field]).filter(Boolean)))
.sort((a,b)=>a.localeCompare(b,'zh-CN'))];
const departments=options('granteeDepartment');
const identities=options('granteeIdentity');
return{
[key+'List']:_15,
[key+'FilterOptions']:{departments,identities},
...filteredPublicationRules(key,_15,{
department:_1a&&departments.includes(_1a.department)?_1a.department:all,
identity:_1a&&identities.includes(_1a.identity)?_1a.identity:all
})
};
}

function changePublicationFilter(_g,key,_1b){
const field=_1b.currentTarget.dataset.field;
const options=_g.data[key+'FilterOptions'][field==='identity'?'identities':'departments'];
const _u=options[Number(_1b.detail.value)];
if(!_u||_g.data[key+'Filters'][field]===_u)return;
_g.setData(filteredPublicationRules(key,_g.data[key+'List'],{..._g.data[key+'Filters'],[field]:_u}));
}

function selectPublicationRules(_g,key,_17,id){
const _15=_g.data[key+'ListView'];
if(!_15.length||(!canPublish(_g,'update')&& !canPublish(_g,'delete')))return;
if(_17==='one'&& !_15.some(row=>row.id===id))return;
const _1a=_g.data[key+'SelectedIds'];
const _w={};
for(const row of _15){
const _1c=_17==='all'? !_g.data[key+'AllSelected']
:(_17==='reverse'||row.id===id)? !_1a[row.id]:_1a[row.id];
if(_1c)_w[row.id]=true;
}
_g.setData({[key+'SelectedIds']:_w,[key+'AllSelected']:_15.every(row=>_w[row.id])});
}

function emptyMeritSummaryState(){
return{
meritSummaryGroups:[],
meritSummaryFilteredGroups:[],
meritSummaryDeptOptions:[_4.copy_31d4595959],
meritSummaryIdentOptions:[_4.copy_31d4595959],
meritSummaryWgOptions:[{label:_4.copy_31d4595959,departmentName:''}],
meritSummaryWgIndex:0,
meritSummaryFilterDept:_4.copy_31d4595959,
meritSummaryFilterIdent:_4.copy_31d4595959,
meritSummaryFilterWg:_4.copy_31d4595959,
meritSummaryLoading:false,
meritSummaryLoaded:false,
meritSummaryLoadFailed:false,
expandedMeritSummaryClauseId:''
};
}

module.exports=Behavior({
data:{publicationTargetKind:'person',publicationObjectCandidates:[],publicationObjectGroups:[],publicationObjectPickerFilters:null,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationCopy:_4,publicationNatureCopy:_c,publicationNatures:[],publicationLoadFailed:false,meritScopeOptions:meritScopeOptions('all_people')},
methods:{
async togglePublicationNature(e){
const _1d=e.currentTarget.dataset.form,_h=e.currentTarget.dataset.clause==='true';
if(['pubViewRuleForm','pubMeritRuleForm'].indexOf(_1d)<0)return;
const _1e=this.data[_1d],key=_h?'clauseNatureIds':'natureIds',id=e.currentTarget.dataset.id;
if(!(this.data.publicationNatures||[]).some(_y=>_y.id===id))return;
const ids=(_1e[key]||[]).indexOf(id)>=0?_1e[key].filter(_u=>_u!==id):[...(_1e[key]||[]),id];
const field=_h?'clauseTargetIdentityId':'granteeIdentityId',_1f=_h?'clauseTargetIdentity':'granteeIdentity';
const _1g=Object.assign({},_1e,{[key]:ids});
const _w=(this.data.identityList||[]).find(_y=>_y.id===_1e[field]);
if(_w&& !(_w.natureIds||[]).some(_u=>ids.indexOf(_u)>=0)){
const _1h=_6.getSnapshot();
const _1i=await new Promise(_10=>_0.showModal({title:_c.incompatibleSelectionTitle,
content:[_c.incompatibleSelectionHelp,_w.name].join('\n'),success:_q=>_10(Boolean(_q.confirm)),fail:()=>_10(false)}));
if(!_1i|| !_6.isCurrent(_1h)||this.data[_1d]!==_1e)return;
_1g[field]='';_1g[_1f]='';
}
this.setData({[_1d]:natureFields(this,_1g)});
},
async confirmPublicationNatures(_i){
const _1j=isObject(this)?[_i]:[_i].concat(_i.clauses||[]);
if(isObject(this)&&(_i.clauses||[]).some(_h=>_h.scopeType==='specific_objects'&& !(_h.objectIds||[]).length||_h.scopeType==='object_groups'&& !(_h.groupNames||[]).length)){_0.showToast({title:_3.errors.invalidObjectScope,icon:'none'});return false;}
if(_1j.some(_y=> !Array.isArray(_y.natureIds)|| !_y.natureIds.length)){
_0.showToast({title:_c.selectNatureRequired,icon:'none'});return false;
}
const _1h=_6.getSnapshot();
for(const entry of _1j.filter(_y=>_y.legacyNatureScope)){
if(!await confirmNatureChange((this.data.publicationNatures||[]).filter(_y=>entry.natureIds.indexOf(_y.id)>=0).map(_y=>_y.name)))return false;
if(!_6.isCurrent(_1h))return false;
}
return true;
},
async confirmPublicationBatchNatures(_i,_15){
if(!await this.confirmPublicationNatures(_i))return false;
if(_15.some(row=> !row.natureIds)){
return confirmNatureChange((this.data.publicationNatures||[]).filter(_y=>_i.natureIds.indexOf(_y.id)>=0).map(_y=>_y.name));
}
return true;
},
retryPublicationData(){
if(this.data.publicationCandidatesLoadFailed)return this.loadPublicationActivityOptions();
return this.loadPublicationData(this.data.publicationForm.activityId);
},
async loadPublicationActivityOptions(_1k){
const _1l=_6.beginRequest(this,'publicationActivityOptions');
this.setData({publicationsLoading:true,publicationCanCreate:false,publicationAccess:{},
publicationCandidatesLoadFailed:false,publicationLoadFailed:false});
try{
let options;
let _1m;
if(this.data.authorizationEnforced){
const _q=await this.callCloud('listScorePublicationActivities',{});
if(_q.status!=='success')throw createResultError(_q);
options=_q.list||[];
_1m=_q.currentActivityId;
}else{
await this.loadActivityList();
options=this.data.activityList;
_1m=this.data.currentActivityId;
}
if(!_6.isRequestCurrent(this,_1l))return;
const _1a=String(this.data.publicationForm.activityId||'');
const _w=options.find(_1n=>_1n.id===_1a)
||options.find(_1n=>_1n.id===_1m)||options[0];
const activityId=_w?_w.id:'';
const _1o=_1k&&_1k.activityId===activityId&&_1a===activityId;
this.setData({
publicationActivityOptions:options,
publicationForm:{id:'',activityId,activityName:_w?_w.name:'',
isPublished:_1o?this.data.publicationForm.isPublished:false}
});
await this.loadPublicationData(activityId,_1o?_1k:undefined);
}catch(e){
if(_6.isRequestCurrent(this,_1l)){
this.setData({publicationCandidatesLoadFailed:true,publicationLoadFailed:true,
publicationActivityOptions:[],publicationExportOnly:false});
}
}finally{
if(_6.isRequestCurrent(this,_1l))this.setData({publicationsLoading:false});
}
},
async loadPublicationData(activityId,_1k){
const _1l=_6.beginRequest(this,'publicationData');
const _1p=String(activityId||'');
this.setData({publicationAccess:{},publicationCanCreate:false,publicationExportOnly:false,expandedPublicationRuleId:''});
const _1q=(this.data.publicationActivityOptions||[]).find(_1n=>_1n.id===_1p);
this.setData({publicationTargetKind:_1q&&_1q.targetKind||'person'});
if(!activityId||this.data.authorizationEnforced&&(!_1q|| !_1q.canOpen)){
const _1r= !!_1q&&_1q.canCreate===true;
const _1s= !!_1q&&_1q.canExport===true;
this._publicationLoadedActivity=_1p;
this._publicationLoadedSession=_6.getSnapshot();
this.setData({
publicationLoadFailed:false,
publicationCanCreate:_1r,
publicationExportOnly:_1s,
publicationAccess:{export:_1s},
publicationForm:{id:'',activityId:_1p,activityName:_1q?_1q.name:'',isPublished:false},
pubViewRuleList:[],
pubViewRuleListView:[],
pubMeritRuleList:[],
pubMeritRuleListView:[],
designationList:[],
publicationAssignmentCandidates:[],publicationObjectCandidates:[],publicationObjectGroups:[],
...emptyMeritSummaryState()
});
this._publicationDraftSignature=_1r?draftSignature(this):'';
return;
}
const _1t=this._publicationLoadedActivity===_1p&&_6.isCurrent(this._publicationLoadedSession);
let _1u=false;
let _1v;
if(!_1t)this.setData(Object.assign(emptyMeritSummaryState(),{pubViewRuleList:[],pubViewRuleListView:[],pubMeritRuleList:[],pubMeritRuleListView:[],designationList:[],publicationAssignmentCandidates:[]}));
this.setLoading('publications',true);
try{
const _q=await this.callCloud('getResultPublication',{activityId});
if(!_6.isRequestCurrent(this,_1l)
||String((this.data.publicationForm&&this.data.publicationForm.activityId)||'')!==_1p)return;
if(_q.status==='success'){
this._publicationLoadedActivity=_1p;
this._publicationLoadedSession=_6.getSnapshot();
const pub=_q.publication;
_1u= !!(pub&&pub.isPublished);
const _1w=this.data.publicationForm;
_1v=_1t&&pub&&pub.id===_1w.id&&this._publicationDraftSignature;
const _1x=this.data.authorizationEnforced?_q.access&&_q.access.update:this.data.canUpdatePublications;
const _1y=_1x&&(_1k?_1w.isPublished!==_1k.isPublished
:_1v&&_1w.isPublished!==_1v.published);
const _1z=_q.targetKind||_1q&&_1q.targetKind||'person';
const _20=publicationObjects(_q,_d);
this.setData({publicationTargetKind:_1z,publicationObjectCandidates:_20,publicationObjectGroups:[...new Set(_20.map(_y=>_y.groupName).filter(Boolean))],viewScopeOptions:_1z==='object'?_f:_5.VIEW_SCOPE_OPTIONS,meritScopeOptions:_1z==='object'?_f:meritScopeOptions('all_people')});
if(_q.configurationCandidates)this.setData({departmentList:_q.configurationCandidates.departments||[],identityList:_q.configurationCandidates.identities||[],publicationNatures:_q.configurationCandidates.natures||[]});
const _v=this.data.publicationNatures||[];
const _21=presentRules(_q.viewRules,false,_v);
const _22=presentRules(_q.meritRules,true,_v);
this.setData({
publicationLoadFailed:false,
publicationAccess:this.data.authorizationEnforced?_q.access||{}:{
update:this.data.canUpdatePublications===true,delete:this.data.canDeletePublications===true,
export:this.data.canExportPublications===true
},
publicationForm:pub?{id:pub.id,activityId:pub.activityId,activityName:_1w.activityName,isPublished:_1y?_1w.isPublished:_1u}:{id:'',activityId,activityName:_1w.activityName,isPublished:false},
...publicationRuleState('pubViewRule',_21,_1t&&this.data.pubViewRuleFilters),
...publicationRuleState('pubMeritRule',_22,_1t&&this.data.pubMeritRuleFilters),
designationList:_q.meritListDesignations||[],
publicationAssignmentCandidates:_d(_q.assignmentCandidates)
});
this.setData({pubViewRuleForm:natureFields(this,this.data.pubViewRuleForm),pubMeritRuleForm:natureFields(this,this.data.pubMeritRuleForm)});
if(pub)await this.loadMeritListSummary(activityId);
}else{
this.setData({publicationLoadFailed:true});
}
}catch(e){
if(_6.isRequestCurrent(this,_1l)&& !(e&&e.silent)){
this.setData({publicationLoadFailed:true});
}
}
if(_6.isRequestCurrent(this,_1l)){
this.setLoading('publications',false);
const publicationId=this.data.publicationForm.id;
if(publicationId&&canPublish(this,'update')){
if(this.data.pubViewRuleForm.publicationId!==publicationId)this.startNewPubViewRule();
if(this.data.pubMeritRuleForm.publicationId!==publicationId)this.startNewPubMeritRule();
}

if(!this.data.publicationLoadFailed){
this._publicationDraftSignature={...(_1v||draftSignature(this)),published:_1u};
}
}
},



async loadMeritListSummary(_23){
const activityId=_23||this.data.publicationForm.activityId;
if(!activityId)return;
const _1l=_6.beginRequest(this,'meritListSummary');
this.setData({
meritSummaryLoading:true,
meritSummaryLoaded:false,
meritSummaryLoadFailed:false
});
try{
const _q=await this.callCloud('getMeritListSummary',{activityId});
if(!_6.isRequestCurrent(this,_1l)||this.data.publicationForm.activityId!==activityId)return;
if(_q.status==='success'){
const _24=(_q.groups||[]).map(_25=>({..._25,objectCountText:_3.objectCountValue.replace('{count}',(_25.members||[]).length),members:(_25.members||[]).map(_y=>({..._y,sourceTypeLabel:_3.sourceTypes[_y.sourceType]||_3.customObjects}))}));

const _26=new Set(),_27=new Set(),members=[];
_24.forEach(g=>{
g.members.forEach(m=>{
if(m.department)_26.add(m.department);
if(m.identity)_27.add(m.identity);
if(m.workGroup)members.push(m);
});
});
this.setData({
meritSummaryGroups:_24,
meritSummaryFilteredGroups:_24,
meritSummaryDeptOptions:[_4.copy_31d4595959,...Array.from(_26).sort((a,b)=>a.localeCompare(b,'zh-CN'))],
meritSummaryIdentOptions:[_4.copy_31d4595959,...Array.from(_27).sort((a,b)=>a.localeCompare(b,'zh-CN'))],
meritSummaryWgOptions:[{label:_4.copy_31d4595959,departmentName:''},..._1.namedGroups(members)],
meritSummaryWgIndex:0,
meritSummaryFilterDept:_4.copy_31d4595959,meritSummaryFilterIdent:_4.copy_31d4595959,meritSummaryFilterWg:_4.copy_31d4595959,
meritSummaryLoaded:true,
meritSummaryLoadFailed:false
});
}else{
this.setData({meritSummaryLoadFailed:true});
}
}catch(e){
if(_6.isRequestCurrent(this,_1l)&& !(e&&e.silent)){
this.setData({meritSummaryLoadFailed:true});
}
}finally{
if(_6.isRequestCurrent(this,_1l))this.setData({meritSummaryLoading:false});
}
},

applyMeritSummaryFilters(){
let _24=this.data.meritSummaryGroups||[];
const _28=this.data.meritSummaryFilterDept;
const _29=this.data.meritSummaryFilterIdent;
const _2a=this.data.meritSummaryFilterWg;
const _2b=this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex].departmentName;
if(_28!==_4.copy_31d4595959||_29!==_4.copy_31d4595959||_2a!==_4.copy_31d4595959){
_24=_24.map(g=>{
const members=g.members.filter(m=>
(_28===_4.copy_31d4595959||m.department===_28)&&
(_29===_4.copy_31d4595959||m.identity===_29)&&
(_2a===_4.copy_31d4595959||m.workGroup===_2a&&(m.department||'')===_2b)
);
return{...g,members,memberCount:members.length};
}).filter(g=>g.members.length>0);
}
this.setData({meritSummaryFilteredGroups:_24});
},

onMeritSummaryFilterChange(e){
const{field,department}=e.currentTarget.dataset;
if(field==='workGroup'&&department!==undefined&&department!==this.data.meritSummaryFilterDept)return;
const options=this.data[field==='department'?'meritSummaryDeptOptions':(field==='identity'?'meritSummaryIdentOptions':'meritSummaryWgOptions')];
const _u=options[Number(e.detail.value)]||_4.copy_31d4595959;
if(field==='department'){
const members=[];
this.data.meritSummaryGroups.forEach(_25=>_25.members.forEach(row=>members.push(row)));
const _w=this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex];
const _2c=_1.scopedFilter(_1.namedGroups(members),_u,_w,_4.copy_31d4595959);
this.setData({meritSummaryFilterDept:_u,meritSummaryWgOptions:_2c.options,
meritSummaryWgIndex:_2c.index,meritSummaryFilterWg:_2c.selected.label});
}else if(field==='identity')this.setData({meritSummaryFilterIdent:_u});
else if(_u.label)this.setData({meritSummaryFilterWg:_u.label,meritSummaryWgIndex:Number(e.detail.value)});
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
if(!activityId){_0.showToast({title:_4.copy_c5ed87fa11,icon:'none'});return;}
const _2d=_6.getSnapshot();
this.setLoading('exportMeritSummary',true);
try{
const _q=await this.callCloud('exportMeritListSummary',{
activityId,
filterDepartment:this.data.meritSummaryFilterDept===_4.copy_31d4595959
?this.data.meritSummaryWgOptions[this.data.meritSummaryWgIndex].departmentName:this.data.meritSummaryFilterDept,
filterIdentity:this.data.meritSummaryFilterIdent===_4.copy_31d4595959?'':this.data.meritSummaryFilterIdent,
filterWorkGroup:this.data.meritSummaryFilterWg===_4.copy_31d4595959?'':this.data.meritSummaryFilterWg
});
if(!_6.isCurrent(_2d)||this.data.publicationForm.activityId!==activityId)return;
if(_q.status==='success'&&_q.rowCount===0&& !_q.fileContent){
_0.showToast({title:_8.copy_79b5b44e28,icon:'none'});
}else if(_q.status==='success'&&_q.fileContent){
saveAndShareFile(_q.fileContent,_q.fileName||_4.copy_08f97574f4,_q.extension||'xlsx');
_0.showToast({title:localeFormat(_4.copy_6b2200af27,[_q.rowCount||0]),icon:'success'});
}else{
_0.showToast({title:getErrorText(createResultError(_q),_4.copy_2b61466286),icon:'none'});
}
}catch(e){
if(_6.isCurrent(_2d))_0.showToast({title:getErrorText(e,_4.copy_2b61466286),icon:'none'});
}finally{this.setLoading('exportMeritSummary',false);}
},



toggleGradeBandExpand(e){
const _2e=parseInt(e.currentTarget.dataset.index,10);
this.setData({expandedGradeBandIndex:this.data.expandedGradeBandIndex===_2e? -1:_2e});
},

getGradeBandColor(_2f){
const map=this.data.gradeBandColorMap||{};
if(map[_2f])return map[_2f];

const _2g=['#8b5cf6','#ec4899','#06b6d4','#f97316','#84cc16','#6366f1'];
let _2h=0;
for(let i=0;i<_2f.length;i++)_2h=((_2h<<5)-_2h)+_2f.charCodeAt(i);
return _2g[Math.abs(_2h)%_2g.length];
},



async onPublicationActivityChange(e){
const idx=parseInt(e.detail.value,10);
const _1n=this.data.publicationActivityOptions[idx];
if(_1n&&_1n.id!==this.data.publicationForm.activityId){
const _p=currentPublication(this);
if(hasPublicationDraft(this)){
const _1i=await new Promise(_10=>_0.showModal({title:_3.switchActivityTitle,content:_3.switchActivityConfirm,confirmText:_3.confirmSwitch,cancelText:_3.cancelSwitch,success:_q=>_10(!!_q.confirm),fail:()=>_10(false)}));
if(!_1i|| !_p())return;
}
const activityId=_1n.id||'';

this.setData({
showDesignationPicker:false,publicationObjectPickerMode:'',
pubViewRuleForm:{clauses:[]},pubMeritRuleForm:{clauses:[]},
publicationForm:{id:'',activityId,activityName:_1n.name||'',isPublished:false},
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
const _i=this.data.publicationForm;
if(!_i.activityId){_0.showToast({title:_4.copy_21368b3e76,icon:'none'});return;}
const _p=currentPublication(this);
const _1k={activityId:_i.activityId,isPublished:_i.isPublished};
this.setLoading('savePublication',true);
try{
const _q=await this.callCloud('saveResultPublication',_1k);
if(!_p())return;
if(_q.status==='success'){
_0.showToast({title:_4.copy_0aacec2714,icon:'success'});
if(this.data.authorizationEnforced&& !_i.id)await this.loadPublicationActivityOptions(_1k);
else await this.loadPublicationData(_i.activityId,_1k);
}else{_0.showToast({title:getErrorText(createResultError(_q),_4.copy_215e3c57da),icon:'none'});}
}catch(e){
if(_p())_0.showToast({title:getErrorText(e,_4.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePublication',false);}
},

onPubViewRuleFilterChange(e){changePublicationFilter(this,'pubViewRule',e);},
onPubMeritRuleFilterChange(e){changePublicationFilter(this,'pubMeritRule',e);},



startNewPubViewRule(){
if(!requirePublicationWrite(this,'update'))return;
if(!this.data.publicationForm.id)return _2('changed');
this.setData({pubViewRuleForm:natureFields(this,{id:'',publicationId:this.data.publicationForm.id||'',granteeDepartmentId:'',granteeDepartment:'',granteeIdentityId:'',granteeIdentity:'',isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?_3.allObjects:_4.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[],clauses:[]})});
revealScoringEditor(this,'#scoring-view-rule-editor');
},

editPubViewRule(e){
if(!requirePublicationWrite(this,'update'))return;
const id=e.currentTarget.dataset.id;
const rule=this.data.pubViewRuleList.find(r=>r.id===id);
if(!rule)return;
this.setData({pubViewRuleForm:natureFields(this,{id:rule.id,natureIds:rule.natureIds||[],legacyNatureScope:!rule.natureIds,publicationId:rule.publicationId,granteeDepartmentId:rule.granteeDepartmentId,granteeDepartment:rule.granteeDepartment,granteeIdentityId:rule.granteeIdentityId,granteeIdentity:rule.granteeIdentity,isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?_3.allObjects:_4.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[],clauses:(rule.clauses||[]).map(c=>({...c,natureIds:c.natureIds||[],legacyNatureScope:!c.natureIds,scopeLabel:c.scopeLabel||'',targetIdentityId:c.targetIdentityId||'',targetIdentity:c.targetIdentity||'',displayMode:c.displayMode||'score',gradeBands:(c.gradeBands||[]).map(gb=>({minScore:gb.minScore,maxScore:gb.maxScore,gradeName:gb.gradeName}))}))})});
revealScoringEditor(this,'#scoring-view-rule-editor');
},

async savePubViewRule(){
if((this.data.loadingMap||{}).savePubViewRule|| !requirePublicationWrite(this,'update'))return;
const _p=currentPublication(this);
const f=this.data.pubViewRuleForm;
if(!await this.confirmPublicationNatures(f)|| !_p()||this.data.pubViewRuleForm!==f
||(this.data.loadingMap||{}).savePubViewRule|| !requirePublicationWrite(this,'update'))return;
if(!f.granteeDepartmentId|| !f.granteeIdentityId){_0.showToast({title:_4.viewerScopeRequired,icon:'none'});return;}
if(!f.publicationId||f.publicationId!==this.data.publicationForm.id){_0.showToast({title:_4.copy_0dff72de43,icon:'none'});return;}
const _1k=JSON.stringify(f);
this.setLoading('savePubViewRule',true);
try{
const _q=await this.callCloud('savePubViewRule',{id:f.id,natureIds:f.natureIds,publicationId:f.publicationId,granteeDepartmentId:f.granteeDepartmentId,granteeIdentityId:f.granteeIdentityId,clauses:f.clauses.map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,displayMode:c.displayMode||'score',gradeBands:c.displayMode==='grade'?(c.gradeBands||[]):[]}))});
if(!_p())return;
if(_q.status!=='success')throw createResultError(_q);
_0.showToast({title:_4.copy_0aacec2714,icon:'success'});
if(this.data.pubViewRuleForm===f&&JSON.stringify(f)===_1k)this.startNewPubViewRule();
else if(this.data.pubViewRuleForm===f&& !f.id&&_q.id)this.setData({'pubViewRuleForm.id':_q.id});
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_p())_0.showToast({title:getErrorText(e,_4.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePubViewRule',false);}
},

async deletePubViewRule(e){
if(!requirePublicationWrite(this,'delete'))return;
const ruleId=e.currentTarget.dataset.id;
if(!ruleId)return;
confirmRuleDeletion(this,_4.copy_1c746ef3fb,()=>this.callCloud('deletePubViewRule',{ruleId}));
},



openPubViewClauseEditor(){this.setData({pubViewRuleForm:natureFields(this,Object.assign({},this.data.pubViewRuleForm,{isClauseEditorVisible:true,clauseNatureIds:[],clauseLegacyNatureScope:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'own_results',clauseScopeLabel:isObject(this)?_3.allObjects:_4.copy_9a4a6e8793,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseDisplayMode:'score',clauseGradeBands:[]}))});revealScoringEditor(this,'#scoring-view-clause-editor');},

cancelPubViewClauseEdit(){this.setData({'pubViewRuleForm.isClauseEditorVisible':false,'pubViewRuleForm.clauseEditingIndex':-1});},

onPubViewClauseScopeChange(e){const _2i=this.data.viewScopeOptions[parseInt(e.detail.value,10)];if(_2i)this.setData({'pubViewRuleForm.clauseScopeType':_2i.value,'pubViewRuleForm.clauseScopeLabel':_2i.label});},

onPubViewClauseTargetIdentChange(e){const ident=this.data.pubViewRuleForm.clauseApplicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubViewRuleForm.clauseTargetIdentityId':ident.id,'pubViewRuleForm.clauseTargetIdentity':ident.name});},



onPubViewClauseDisplayModeChange(e){
const _2j=this.data.displayModeOptions[parseInt(e.detail.value,10)];
if(_2j)this.setData({'pubViewRuleForm.clauseDisplayMode':_2j.value});
},

onClauseGradeBandInput(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const field=e.currentTarget.dataset.field;

const _u=e.detail.value;
const _2k=[...this.data.pubViewRuleForm.clauseGradeBands];
if(_2k[idx]){
_2k[idx]={..._2k[idx],[field]:_u};
this.setData({'pubViewRuleForm.clauseGradeBands':_2k});
}
},

addClauseGradeBand(){
const _2k=[...this.data.pubViewRuleForm.clauseGradeBands];
_2k.push({minScore:0,maxScore:100,gradeName:''});
this.setData({'pubViewRuleForm.clauseGradeBands':_2k});
},

removeClauseGradeBand(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const _2k=[...this.data.pubViewRuleForm.clauseGradeBands];
_2k.splice(idx,1);
this.setData({'pubViewRuleForm.clauseGradeBands':_2k});
},

generateClauseDefaultGradeBands(){
this.setData({'pubViewRuleForm.clauseGradeBands':[
{minScore:0,maxScore:59.99,gradeName:_4.copy_c5b6490a3f},
{minScore:60,maxScore:69.99,gradeName:_4.copy_6de197a041},
{minScore:70,maxScore:79.99,gradeName:_4.copy_644ca4567e},
{minScore:80,maxScore:89.99,gradeName:_4.copy_4f5ffea945},
{minScore:90,maxScore:100,gradeName:_4.copy_56cbab8f45}
]});
},

addPubViewClause(){
const f=this.data.pubViewRuleForm;
if(!isObject(this)&& !(f.clauseNatureIds||[]).length){_0.showToast({title:_c.selectNatureRequired,icon:'none'});return;}
if(isObject(this)&& !this.validatePublicationObjectClause(f))return;
const _h={...objectClause(f),natureIds:isObject(this)?null:f.clauseNatureIds.slice(),legacyNatureScope:f.clauseLegacyNatureScope,scopeType:f.clauseScopeType,scopeLabel:f.clauseScopeLabel,targetIdentityId:f.clauseTargetIdentityId,targetIdentity:f.clauseTargetIdentity,displayMode:f.clauseDisplayMode||'score',gradeBands:f.clauseDisplayMode==='grade'?(f.clauseGradeBands||[]).map(gb=>({...gb})):[]};
const _2l=[...f.clauses];
if(f.clauseEditingIndex>=0){_2l[f.clauseEditingIndex]=_h;}else{_2l.push(_h);}
this.setData({'pubViewRuleForm.clauses':_2l,'pubViewRuleForm.isClauseEditorVisible':false,'pubViewRuleForm.clauseEditingIndex':-1});
},

editPubViewClause(e){
const idx=parseInt(e.currentTarget.dataset.index,10);
const c=this.data.pubViewRuleForm.clauses[idx];
if(!c)return;
this.setData({pubViewRuleForm:natureFields(this,Object.assign({},this.data.pubViewRuleForm,{isClauseEditorVisible:true,clauseNatureIds:c.natureIds||[],clauseLegacyNatureScope:c.legacyNatureScope,clauseEditingIndex:idx,clauseObjectIds:c.objectIds||[],clauseGroupNames:c.groupNames||[],clauseScopeType:c.scopeType,clauseScopeLabel:c.scopeLabel||'',clauseTargetIdentityId:c.targetIdentityId||'',clauseTargetIdentity:c.targetIdentity||'',clauseDisplayMode:c.displayMode||'score',clauseGradeBands:(c.gradeBands||[]).map(gb=>({minScore:gb.minScore,maxScore:gb.maxScore,gradeName:gb.gradeName}))}))});
revealScoringEditor(this,'#scoring-view-clause-editor');
},

removePubViewClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const _2l=[...this.data.pubViewRuleForm.clauses];_2l.splice(idx,1);this.setData({'pubViewRuleForm.clauses':_2l});},

onPubViewRuleDeptChange(e){const dept=this.data.departmentList[parseInt(e.detail.value,10)];if(dept)this.setData({'pubViewRuleForm.granteeDepartmentId':dept.id,'pubViewRuleForm.granteeDepartment':dept.name});},

onPubViewRuleIdentChange(e){const ident=this.data.pubViewRuleForm.applicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubViewRuleForm.granteeIdentityId':ident.id,'pubViewRuleForm.granteeIdentity':ident.name});},


togglePubViewRuleSelection(e){selectPublicationRules(this,'pubViewRule','one',e.currentTarget.dataset.id);},
toggleSelectAllPubViewRules(){selectPublicationRules(this,'pubViewRule','all');},
reverseSelectPubViewRules(){selectPublicationRules(this,'pubViewRule','reverse');},

async batchDeletePubViewRules(){
if(!requirePublicationWrite(this,'delete'))return;
const ids=Object.keys(this.data.pubViewRuleSelectedIds).filter(id=>this.data.pubViewRuleSelectedIds[id]);
if(!ids.length){_0.showToast({title:_4.copy_fe25ffc934,icon:'none'});return;}
confirmRuleDeletion(this,localeFormat(_4.copy_80406a7947,[ids.length]),
()=>this.callCloud('batchDeletePubViewRules',{ruleIds:ids}),ids.length);
},



startNewPubMeritRule(){
if(!requirePublicationWrite(this,'update'))return;
if(!this.data.publicationForm.id)return _2('changed');
this.setData({pubMeritRuleForm:natureFields(this,{id:'',publicationId:this.data.publicationForm.id||'',granteeDepartmentId:'',granteeDepartment:'',granteeIdentityId:'',granteeIdentity:'',isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?_3.allObjects:_4.copy_9a2854d17d,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false,clauses:[]})});
revealScoringEditor(this,'#scoring-merit-rule-editor');
},

editPubMeritRule(e){
if(!requirePublicationWrite(this,'update'))return;
const id=e.currentTarget.dataset.id;
const rule=this.data.pubMeritRuleList.find(r=>r.id===id);
if(!rule)return;
this.setData({pubMeritRuleForm:natureFields(this,{id:rule.id,natureIds:rule.natureIds||[],legacyNatureScope:!rule.natureIds,publicationId:rule.publicationId,granteeDepartmentId:rule.granteeDepartmentId,granteeDepartment:rule.granteeDepartment,granteeIdentityId:rule.granteeIdentityId,granteeIdentity:rule.granteeIdentity,isClauseEditorVisible:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?_3.allObjects:_4.copy_9a2854d17d,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false,clauses:(rule.clauses||[]).map(c=>({...c,natureIds:c.natureIds||[],legacyNatureScope:!c.natureIds}))})});
revealScoringEditor(this,'#scoring-merit-rule-editor');
},

async savePubMeritRule(){
if((this.data.loadingMap||{}).savePubMeritRule|| !requirePublicationWrite(this,'update'))return;
const _p=currentPublication(this);
const f=this.data.pubMeritRuleForm;
if(!await this.confirmPublicationNatures(f)|| !_p()||this.data.pubMeritRuleForm!==f
||(this.data.loadingMap||{}).savePubMeritRule|| !requirePublicationWrite(this,'update'))return;
if(!f.granteeDepartmentId|| !f.granteeIdentityId){_0.showToast({title:_4.meritDesignatorScopeRequired,icon:'none'});return;}
if(!f.publicationId||f.publicationId!==this.data.publicationForm.id){_0.showToast({title:_4.copy_0dff72de43,icon:'none'});return;}
const _1k=JSON.stringify(f);
this.setLoading('savePubMeritRule',true);
try{
const _q=await this.callCloud('savePubMeritRule',{id:f.id,natureIds:f.natureIds,publicationId:f.publicationId,granteeDepartmentId:f.granteeDepartmentId,granteeIdentityId:f.granteeIdentityId,clauses:f.clauses.map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,quotaLimit:c.quotaLimit,requireExactQuota:c.requireExactQuota}))});
if(!_p())return;
if(_q.status!=='success')throw createResultError(_q);
_0.showToast({title:_4.copy_0aacec2714,icon:'success'});
if(this.data.pubMeritRuleForm===f&&JSON.stringify(f)===_1k)this.startNewPubMeritRule();
else if(this.data.pubMeritRuleForm===f&& !f.id&&_q.id)this.setData({'pubMeritRuleForm.id':_q.id});
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_p())_0.showToast({title:getErrorText(e,_4.copy_215e3c57da),icon:'none'});
}finally{this.setLoading('savePubMeritRule',false);}
},

async deletePubMeritRule(e){
if(!requirePublicationWrite(this,'delete'))return;
const ruleId=e.currentTarget.dataset.id;
if(!ruleId)return;
confirmRuleDeletion(this,_4.copy_323c50bf75,()=>this.callCloud('deletePubMeritRule',{ruleId}));
},



openPubMeritClauseEditor(){this.setData({meritScopeOptions:isObject(this)?_f:meritScopeOptions('all_people'),pubMeritRuleForm:natureFields(this,Object.assign({},this.data.pubMeritRuleForm,{isClauseEditorVisible:true,clauseNatureIds:[],clauseLegacyNatureScope:false,clauseEditingIndex:-1,clauseScopeType:isObject(this)?'all_objects':'all_people',clauseScopeLabel:isObject(this)?_3.allObjects:_8.meritScopeOrganization,clauseObjectIds:[],clauseGroupNames:[],clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseQuotaLimit:0,clauseRequireExactQuota:false}))});revealScoringEditor(this,'#scoring-merit-clause-editor');},

cancelPubMeritClauseEdit(){this.setData({'pubMeritRuleForm.isClauseEditorVisible':false,'pubMeritRuleForm.clauseEditingIndex':-1});},

onPubMeritClauseScopeChange(e){const _2i=this.data.meritScopeOptions[parseInt(e.detail.value,10)];if(_2i)this.setData({'pubMeritRuleForm.clauseScopeType':_2i.value,'pubMeritRuleForm.clauseScopeLabel':_2i.label,meritScopeOptions:isObject(this)?_f:meritScopeOptions(_2i.value)});},

onPubMeritClauseTargetIdentChange(e){const ident=this.data.pubMeritRuleForm.clauseApplicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubMeritRuleForm.clauseTargetIdentityId':ident.id,'pubMeritRuleForm.clauseTargetIdentity':ident.name});},

onPubMeritClauseQuotaInput(e){const _2m=Math.max(0,parseInt(e.detail.value,10)||0);this.setData({'pubMeritRuleForm.clauseQuotaLimit':_2m,'pubMeritRuleForm.clauseObjectQuotaText':_3.exactObjectQuota.replace('{count}',_2m)});},

onPubMeritClauseExactToggle(e){this.setData({'pubMeritRuleForm.clauseRequireExactQuota':!!e.detail.value});},

addPubMeritClause(){
const f=this.data.pubMeritRuleForm;
if(!isObject(this)&& !(f.clauseNatureIds||[]).length){_0.showToast({title:_c.selectNatureRequired,icon:'none'});return;}
if(!isObject(this)&& !f.clauseTargetIdentityId){_0.showToast({title:_4.copy_5ece2c09c8,icon:'none'});return;}
if(isObject(this)&& !this.validatePublicationObjectClause(f))return;
const _h={...objectClause(f),natureIds:isObject(this)?null:f.clauseNatureIds.slice(),legacyNatureScope:f.clauseLegacyNatureScope,scopeType:f.clauseScopeType,scopeLabel:f.clauseScopeLabel,targetIdentityId:f.clauseTargetIdentityId,targetIdentity:f.clauseTargetIdentity,quotaLimit:f.clauseQuotaLimit,requireExactQuota:f.clauseRequireExactQuota};
const _2l=[...f.clauses];
if(f.clauseEditingIndex>=0){_2l[f.clauseEditingIndex]=_h;}else{_2l.push(_h);}
this.setData({'pubMeritRuleForm.clauses':_2l,'pubMeritRuleForm.isClauseEditorVisible':false,'pubMeritRuleForm.clauseEditingIndex':-1});
},

editPubMeritClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const c=this.data.pubMeritRuleForm.clauses[idx];if(!c)return;this.setData({meritScopeOptions:isObject(this)?_f:meritScopeOptions(c.scopeType),pubMeritRuleForm:natureFields(this,Object.assign({},this.data.pubMeritRuleForm,{isClauseEditorVisible:true,clauseNatureIds:c.natureIds||[],clauseLegacyNatureScope:c.legacyNatureScope,clauseEditingIndex:idx,clauseObjectIds:c.objectIds||[],clauseGroupNames:c.groupNames||[],clauseScopeType:c.scopeType,clauseScopeLabel:scopeLabel(c.scopeType,true),clauseTargetIdentityId:c.targetIdentityId,clauseTargetIdentity:c.targetIdentity,clauseQuotaLimit:c.quotaLimit||0,clauseRequireExactQuota:c.requireExactQuota||false}))});revealScoringEditor(this,'#scoring-merit-clause-editor');},

removePubMeritClause(e){const idx=parseInt(e.currentTarget.dataset.index,10);const _2l=[...this.data.pubMeritRuleForm.clauses];_2l.splice(idx,1);this.setData({'pubMeritRuleForm.clauses':_2l});},

onPubMeritRuleDeptChange(e){const dept=this.data.departmentList[parseInt(e.detail.value,10)];if(dept)this.setData({'pubMeritRuleForm.granteeDepartmentId':dept.id,'pubMeritRuleForm.granteeDepartment':dept.name});},

onPubMeritRuleIdentChange(e){const ident=this.data.pubMeritRuleForm.applicableIdentities[parseInt(e.detail.value,10)];if(ident)this.setData({'pubMeritRuleForm.granteeIdentityId':ident.id,'pubMeritRuleForm.granteeIdentity':ident.name});},


togglePubMeritRuleSelection(e){selectPublicationRules(this,'pubMeritRule','one',e.currentTarget.dataset.id);},
toggleSelectAllPubMeritRules(){selectPublicationRules(this,'pubMeritRule','all');},
reverseSelectPubMeritRules(){selectPublicationRules(this,'pubMeritRule','reverse');},

async batchDeletePubMeritRules(){
if(!requirePublicationWrite(this,'delete'))return;
const ids=Object.keys(this.data.pubMeritRuleSelectedIds).filter(id=>this.data.pubMeritRuleSelectedIds[id]);
if(!ids.length){_0.showToast({title:_4.copy_fe25ffc934,icon:'none'});return;}
confirmRuleDeletion(this,localeFormat(_4.copy_80406a7947,[ids.length]),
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
if(!clauseId|| !pubId){_0.showToast({title:_4.copy_157f5cd8f8,icon:'none'});return;}

if(pubId!==this.data.publicationForm.id)return _2('changed');
const _2n={activityId:this.data.publicationForm.activityId,clauseId,pubId,ready:false};
this._publicationPicker=_2n;
this.setData({
showDesignationPicker:true,designationPickerClauseId:clauseId,designationPickerPubId:pubId,
publicationObjectPickerMode:'designation',publicationObjectPickerFilters:null,publicationObjectPickerOptions:[],publicationObjectPickerValue:[],
designationPickerHrList:[],designationPickerSelectedList:[],designationPickerQuota:''
});
try{
await this.loadPublicationData(_2n.activityId);
if(this._publicationPicker!==_2n|| !this.data.showDesignationPicker)return;
const _2o=this.data.publicationAssignmentCandidates||[];
if(this.data.publicationForm.id!==pubId||this.data.publicationForm.activityId!==_2n.activityId
||this.data.publicationLoadFailed|| !canPublish(this,'update')){
this.closeDesignationPicker();
return _2('changed');
}
const _2p=[];
for(const rule of this.data.pubMeritRuleList){
for(const c of(rule.clauses||[])){
_2p.push({
...c,
granteeNatureIds:rule.natureIds,
granteeDepartmentId:rule.granteeDepartmentId,
granteeIdentityId:rule.granteeIdentityId
});
}
}
const _h=_2p.find(c=>c.id===clauseId);
if(!_h){_0.showToast({title:_4.copy_02e1583d4a,icon:'none'});this.closeDesignationPicker();return;}

_2n.limit=Number(_h.quotaLimit)||0;
const designationPickerQuota=_2n.limit
?(isObject(this)?_3.maximumObjectQuota.replace('{count}',_2n.limit):_9.format.maximumQuota(_2n.limit))
:'';

if(isObject(this)){
_2n.ready=true;
const options=_d(this.data.publicationObjectCandidates).filter(_y=>_y.isAvailable!==false&&objectMatches(_h,_y));
this.setData({designationPickerQuota,publicationObjectPickerOptions:options,
publicationObjectPickerFilters:publicationObjectFilters(options),publicationObjectPickerValue:(this.data.designationList||[]).filter(_y=>_y.clauseId===clauseId).map(_y=>_y.targetObjectId||_y.objectId)});
return;
}
const _2q=_h.granteeDepartmentId||'';
const granteeIdentityId=_h.granteeIdentityId||'';
const scopeType=_h.scopeType||'all_people';
const targetIdentityId=_h.targetIdentityId||'';

const _2r=(this.data.designationList||[]).filter(_y=>_y.clauseId===clauseId)
.map(_y=>_y.targetAssignmentId||_y.assignmentId).filter(Boolean);
const _2s=_7.filterCandidatesForClause(_2o,{
natureIds:_h.natureIds,
granteeNatureIds:_h.granteeNatureIds,
scopeType,
granteeDepartmentId:_2q,
granteeIdentityId,
targetIdentityId
});
_2n.ready=true;
this.setData({
designationPickerQuota,designationPickerHrList:_2s,
designationPickerSelectedList:_2r
});
}catch(_){
if(this._publicationPicker!==_2n)return;
this.closeDesignationPicker();
_0.showToast({title:_4.copy_e52119b17e,icon:'none'});
}
},

closeDesignationPicker(){
if((this.data.loadingMap||{}).saveDesignations)return;
this._publicationPicker=null;
this.setData({showDesignationPicker:false,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationObjectPickerFilters:null});
},

validatePublicationObjectClause(_i){
if(_i.clauseScopeType==='specific_objects'&& !(_i.clauseObjectIds||[]).length||_i.clauseScopeType==='object_groups'&& !(_i.clauseGroupNames||[]).length){_0.showToast({title:_3.errors.invalidObjectScope,icon:'none'});return false;}
return true;
},
openPublicationObjectPicker(e){
const _1d=e.currentTarget.dataset.form,_i=this.data[_1d];
if(!_i|| !isObject(this)||this.data.showDesignationPicker|| !requirePublicationWrite(this,'update'))return;
const _24=_i.clauseScopeType==='object_groups';
const _2t=_24
?_5.objectGroupChoices((this.data.publicationObjectGroups||[]).filter(Boolean),_i.clauseGroupNames)
:{options:_d(this.data.publicationObjectCandidates),value:_d(_i.clauseObjectIds).slice()};
this._publicationPicker={activity:this._publicationLoadedActivity,id:_i.id,index:_i.clauseEditingIndex,scope:_i.clauseScopeType};
this.setData({showDesignationPicker:true,publicationObjectPickerMode:_24?'groups':'clause',
publicationObjectPickerFilters:_24?null:publicationObjectFilters(_2t.options),
publicationObjectPickerForm:_1d,publicationObjectPickerOptions:_2t.options,publicationObjectPickerValue:_2t.value});
},
confirmPublicationObjectPicker(e){
if(!e.detail|| !Array.isArray(e.detail.ids))return _2('changed');
const ids=[...new Set(e.detail.ids)];
const _2j=this.data.publicationObjectPickerMode;
if(_2j==='designation'){
if(!isObject(this))return _2('changed');
return this.saveDesignations(ids);
}
const _1d=this.data.publicationObjectPickerForm,_i=this.data[_1d],_2u=this._publicationPicker;
if(!_2u|| !this.data.showDesignationPicker)return;
if(!_i|| !isObject(this)||_2u.activity!==this._publicationLoadedActivity||_2u.id!==_i.id
||_2u.index!==_i.clauseEditingIndex||_2u.scope!==_i.clauseScopeType|| !requirePublicationWrite(this,'update')){
return this.closeDesignationPicker();
}
const _24=_2j==='groups';
const _2v=_24?_5.objectGroupNames(this.data.publicationObjectPickerOptions,ids):ids;
if(!_2v)return _2('changed');
this._publicationPicker=null;
this.setData({[_1d]:natureFields(this,{..._i,[_24?'clauseGroupNames':'clauseObjectIds']:_2v}),
showDesignationPicker:false,publicationObjectPickerMode:'',publicationObjectPickerOptions:[],publicationObjectPickerValue:[],publicationObjectPickerFilters:null});
},

confirmSharedDesignationPicker(e){
if(isObject(this)||this.data.publicationObjectPickerMode!=='designation')return;
if(!e.detail|| !Array.isArray(e.detail.keys))return _2('changed');
return this.saveDesignations([...new Set(e.detail.keys)]);
},

async saveDesignations(_2w){
const _2n=this._publicationPicker;
if(!_2n|| !_2n.ready|| !this.data.showDesignationPicker||this.data.publicationObjectPickerMode!=='designation'
||(this.data.loadingMap||{}).saveDesignations|| !Array.isArray(_2w)|| !requirePublicationWrite(this,'update'))return;
const{clauseId,pubId,activityId}=_2n;
if(pubId!==this.data.publicationForm.id||activityId!==this.data.publicationForm.activityId)return _2('changed');
const _2x=new Set(isObject(this)?_d(this.data.publicationObjectPickerOptions).map(row=>row.id)
:this.data.designationPickerHrList.map(row=>row.assignmentId));
if(_2w.some(id=> !id|| !_2x.has(id)))return _2('changed');
if(_2n.limit&&_2w.length>_2n.limit){
const _2y=isObject(this)?_3.objectAwardSelection:_b;
return _0.showToast({title:_2y.selectFewer.replace('{extra}',_2w.length-_2n.limit),icon:'none'});
}
const _p=currentPublication(this);
this.setLoading('saveDesignations',true);
try{
const _q=await this.callCloud('saveMeritListDesignations',{clauseId,publicationId:pubId,...(isObject(this)?{designationObjectIds:_2w}:{designationAssignmentIds:_2w})});
if(!_p()||this._publicationPicker!==_2n||this.data.publicationForm.id!==pubId)return;
if(_q.status==='success'){
const _2y=isObject(this)?_3.objectAwardSelection:_b;
_0.showToast({title:_2y.saveSuccess,icon:'success'});
this.setLoading('saveDesignations',false);
this.closeDesignationPicker();
await this.loadPublicationData(activityId);
}else{
_0.showToast({title:getErrorText(createResultError(_q),_4.copy_215e3c57da),icon:'none'});
}
}catch(e){
if(_p()&&this._publicationPicker===_2n&& !e.silent)_0.showToast({title:getErrorText(e,_4.copy_215e3c57da),icon:'none'});
}finally{
if(this._publicationPicker===_2n)this.setLoading('saveDesignations',false);
}
},


buildPubScorerCategoryList(){
if(!this.data.departmentList.length|| !this.data.identityList.length)return;
const _2z=[];const _30=new Set();
for(const dept of this.data.departmentList){for(const ident of this.data.identityList){const key=dept.id+'::'+ident.id;if(_30.has(key))continue;_30.add(key);_2z.push({key,departmentId:dept.id,department:dept.name,identityId:ident.id,identity:ident.name});}};
const _31=new Set();const _32=new Set();
_2z.forEach(_y=>{_31.add(_y.department);_32.add(_y.identity);});
this.setData({pubBatchList:_2z,pubBatchFilteredList:_2z,pubBatchFilterOptions:{departments:[_4.copy_31d4595959,...Array.from(_31).sort((a,b)=>a.localeCompare(b,'zh-CN'))],identities:[_4.copy_31d4595959,...Array.from(_32).sort((a,b)=>a.localeCompare(b,'zh-CN'))]}});
},

onPubBatchFilterChange(e){/* kept for compatibility */},

applyPubBatchFilter(_19){/* kept for compatibility */},

toggleBatchSelection(e){/* kept for compatibility */},

toggleSelectAllBatch(){/* kept for compatibility */},

reverseSelectBatch(){/* kept for compatibility */},



async batchSavePubViewRules(){
if(!requirePublicationWrite(this,'update'))return;
if(this.data.pubBatchRunning){_0.showToast({title:_4.copy_f7dbdfa4c2,icon:'none'});return;}
const pubId=this.data.publicationForm.id;
if(!pubId){_0.showToast({title:_4.copy_0dff72de43,icon:'none'});return;}
const _i=this.data.pubViewRuleForm;
const _33=(_i.clauses||[]).map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,displayMode:c.displayMode||'score',gradeBands:c.displayMode==='grade'?(c.gradeBands||[]):[]}));
const _w=(this.data.pubViewRuleList||[]).filter(_y=>this.data.pubViewRuleSelectedIds[_y.id]);
if(!_w.length){_0.showToast({title:_4.copy_78e3986a7f,icon:'none'});return;}
const _p=currentPublication(this);
if(!await confirmReplaceRules(_w,false)|| !_p()||this.data.publicationForm.id!==pubId||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
if(!await this.confirmPublicationBatchNatures(_i,_w)|| !_p()||this.data.pubViewRuleForm!==_i||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
this.setData({pubBatchRunning:true});
this.setLoading('batchSavePubViewRules',true);
try{
const rules=_w.map(_y=>({
id:_y.id,
natureIds:_y.natureIds||_i.natureIds,
publicationId:pubId,
granteeDepartmentId:_y.granteeDepartmentId,
granteeIdentityId:_y.granteeIdentityId,
clauses:_33
}));
const _q=await this.callCloud('batchSavePubViewRules',{rules});
if(!_p())return;
if(_q.status==='success'){
_0.showToast({title:localeFormat(_4.copy_9d5c7b0e2b,[_q.count||_w.length]),icon:'success'});
}else{
_0.showToast({title:getErrorText(createResultError(_q),_4.copy_0531ed9e78),icon:'none'});
}
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_p())_0.showToast({title:getErrorText(e,_4.copy_0531ed9e78),icon:'none'});
}finally{
this.setLoading('batchSavePubViewRules',false);
this.setData({pubBatchRunning:false});
}
},



async batchSavePubMeritRules(){
if(!requirePublicationWrite(this,'update'))return;
if(this.data.pubBatchRunning){_0.showToast({title:_4.copy_f7dbdfa4c2,icon:'none'});return;}
const pubId=this.data.publicationForm.id;
if(!pubId){_0.showToast({title:_4.copy_0dff72de43,icon:'none'});return;}
const _i=this.data.pubMeritRuleForm;
const _33=(_i.clauses||[]).map(c=>({objectIds:c.objectIds||[],groupNames:c.groupNames||[],natureIds:c.natureIds,scopeType:c.scopeType,targetIdentityId:c.targetIdentityId,quotaLimit:c.quotaLimit||0,requireExactQuota:c.requireExactQuota||false}));
const _w=(this.data.pubMeritRuleList||[]).filter(_y=>this.data.pubMeritRuleSelectedIds[_y.id]);
if(!_w.length){_0.showToast({title:_4.copy_78e3986a7f,icon:'none'});return;}
const _p=currentPublication(this);
if(!await confirmReplaceRules(_w,true)|| !_p()||this.data.publicationForm.id!==pubId||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
if(!await this.confirmPublicationBatchNatures(_i,_w)|| !_p()||this.data.pubMeritRuleForm!==_i||this.data.pubBatchRunning|| !requirePublicationWrite(this,'update'))return;
this.setData({pubBatchRunning:true});
this.setLoading('batchSavePubMeritRules',true);
try{
const rules=_w.map(_y=>({
id:_y.id,
natureIds:_y.natureIds||_i.natureIds,
publicationId:pubId,
granteeDepartmentId:_y.granteeDepartmentId,
granteeIdentityId:_y.granteeIdentityId,
clauses:_33
}));
const _q=await this.callCloud('batchSavePubMeritRules',{rules});
if(!_p())return;
if(_q.status==='success'){
_0.showToast({title:localeFormat(_4.copy_9d5c7b0e2b,[_q.count||_w.length]),icon:'success'});
}else{
_0.showToast({title:getErrorText(createResultError(_q),_4.copy_0531ed9e78),icon:'none'});
}
await this.loadPublicationData(this.data.publicationForm.activityId);
}catch(e){
if(_p())_0.showToast({title:getErrorText(e,_4.copy_0531ed9e78),icon:'none'});
}finally{
this.setLoading('batchSavePubMeritRules',false);
this.setData({pubBatchRunning:false});
}
}
}
});
