const appToast=require('../../../../../../../../utils/appToast');
const _18=require('../../../../../utils/workGroupScope');
const n=require('../../../../../utils/actionFeedback');
const _4q=require('../../../../../../../../locales/zh-CN/requestFeedback');
const a=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
const _h=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _4r=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const _1v=require('../../../../../../../../locales/zh-CN/authorization').unified;
const _4s=require('../../../../../locales/zh-CN/stampAuthorization');
const t=require('../../../../../locales/zh-CN/hrTemplateSave');
const N=require('../../../../../locales/zh-CN/adminPersonnel');
const validationCopy=require('../../../../../locales/zh-CN/hrValueValidation');
const _p=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _2s=require('../../../../../locales/zh-CN/scoringExtension');
const _4t=require('../../../../../utils/hrValueValidation');
const _4u=require('../../../../../utils/hrTemplateValidationView');
const{describeProfile}=require('../../../../../utils/hrProfileStatusView');
const _2t=require('../../../../../../../../locales/zh-CN/workspaceInsights');
const{hasMemberGroups,memberInsights}=require('../../../../../utils/directoryInsights');
const{buildInsights}=require('../../../../../../../../utils/workspaceInsights');
const{text:homeCopy,format:homeFormat}=require('../../../../../../../../locales/zh-CN/home');
const{format:localeFormat}=require('../../../../../locales/runtime');


const P=require('./adminUtils');
const _19=require('./personnelViewModel');
const{buildSwitchSources}=require('./hrTemplateSwitchDraft');
const{PROFILE_EDIT_MODE_OPTIONS,PROFILE_FIELD_TYPE_OPTIONS,NUMBER_RULE_OPTIONS,emptyHrForm,emptyHrProfileTemplateForm,emptyHrProfileFilters,createEmptyProfileField,normalizeHrProfileFieldForForm,applyHrProfileFilters,buildCsvColumnMapping,refreshCsvMappingOptions,showShortToast,getErrorText,buildHrProfileFilterOptions,validateProfileField,buildFieldHint}=P;
const{chooseTableFile,buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');
const o=require('../../../../../../../../utils/orgSession');
const{createLocalError,createResultError}=require('../../../../../../../../utils/api');
const{formatListTime,formatDetailTime}=require('../../../../../../../../utils/dateTime');
const{
formatDateTextOnly,
normalizeDateTimeInstant,
toDatePickerValue,
formatDateTimeText,
formatDateTimePickerDate,
formatDateTimePickerTime,
pickerToUtcIso
}=require('../../../../../utils/hrProfileDate');
const _4v=require('../../../../../utils/hrFieldMatching');

const _1w=50;


const _4w=120;

const _2u=200;

const _2v=2;

const _4x=5;
const _4y=12;
const _2w=6;
const _4z={
phone:['手机号','手机号码','移动电话','联系电话','电话','phone','mobile'],
email:['邮箱','电子邮箱','电子邮件','email'],
datetime:['日期时间','时间戳','datetime'],
date:['出生日期','日期','date']
};
const _50=['数量','人数','金额','分数','工资','number','amount','count'];

const _51= /[号证卡码]/;

function emptyCorrection(){
return{personCorrectionVisible:false,personCorrectionPreview:null,
personCorrectionConfirmed:false,personCorrectionProfileValues:{}};
}

function emptyOrgProfiles(){
return{
personOrgProfiles:[],personOrgProfilesPersonId:'',personOrgProfilesLoading:false,
currentOrgName:'',orgProfileCurrentExpanded:true,otherOrgProfileGroups:[]
};
}

function emptyMemberProfiles(){
return{
...emptyOrgProfiles(),
detailHrMembershipStatus:'',detailHrReadOnly:false,
detailHrProfile:null,detailHrTemplate:null,detailHrValues:{},detailHrPendingValues:{}
};
}

function memberSaveError(c){
if(c&&c.code==='member_profile_form_changed')return N.memberProfileFormChanged;
return getErrorText(c,a.copy_215e3c57da);
}

function correctionCurrent(G,h){
return h&&G._correctionTarget===h&&G._pageVisible!==false
&&G.data.showHrPersonDetail&&G.data.detailHrId===h.hrId
&&G._hrPersonDetailRequestId===h.detailId
&&(h.request.snapshot.orgId||G.data.currentOrganizationId||'')===h.organizationId
&&o.isRequestCurrent(G,h.request);
}

function canCorrect(l){
return l.canGlobalAccountManage&& !l.detailHrReadOnly
&&(l.authorizationEnforced?l.detailCanManagePeople:l.canManageHrPeople);
}

function oldCorrectionEvent(l,e){
const V=e&&e.currentTarget&&e.currentTarget.dataset;
return e&&(!V||Number(V.correctionSession)!==l.personCorrectionSession);
}


function staleMemberField(_2x,_i){
const l=_2x.data;
return l.showHrPersonDetail===false||l.savingDetailHr||l.personCorrectionVisible||_2x._memberKeyboardWait
||l.authMemberConfirmVisible||l.showAuthRecoveryDialog||l.profileRejectVisible||l.memberPassphraseNoticeVisible
||Number(_i.currentTarget.dataset.memberSession||0)!==Number(l.memberPassphraseSession||0);
}


function buildProfileFieldTypeLabel(M){
if(!M)return'';
const A=PROFILE_FIELD_TYPE_OPTIONS.find((b)=>b.value===M);
return A?A.label:M;
}


function buildValidationErrorMeta(error,F){
const _1x=[];
if(error&&error.rowNumber)_1x.push(F.importRow(error.rowNumber));
if(error&&error.studentId)_1x.push(error.studentId);
return _1x.join(' · ');
}

function createPermanentDeletionClientRequestId(){
return[
'hr-delete',
Date.now().toString(36),
Math.random().toString(36).slice(2,12)
].join(':');
}

/** 选项一律按“一行一个”解析：忽略空行，保留填写顺序（与保存时的口径一致）。 */
function parseHrFieldOptions(value){
return String(value==null?'':value)
.split('\n')
.map((_52)=>_52.trim())
.filter(Boolean);
}

function findDuplicateHrFieldOptions(options){
const _q=new Set();
const _r=new Set();

(options||[]).forEach((A)=>{
if(_q.has(A))_r.add(A);
else _q.add(A);
});
return Array.from(_r);
}

/** 展开状态按字段编号记录：排序、删除后仍停在同一个字段上，也不会错位。 */
function buildHrFieldOptionsSummary(_53){
const optionsList=parseHrFieldOptions(_53);
if(optionsList.length<=_2v)return optionsList.join('、');
return localeFormat(t.fieldOptionsSummary,
[optionsList.slice(0,_2v).join('、'),optionsList.length]);
}

function decorateHrTemplateField(field,B,C,_1y){
const optionsList=parseHrFieldOptions(field.optionsText);
const _r=findDuplicateHrFieldOptions(optionsList);

const _2y=String(field.optionsText||'').split('\n').length;
const optionsRows=Math.min(_4y,
optionsList.length?_2y:Math.max(_2y,_4x));
const optionsExpanded=optionsList.length>_2w
&&(_1y||[]).indexOf(String(field.id))>=0;
const _2z=optionsExpanded?optionsList:optionsList.slice(0,_2w);
return Object.assign({},field,{
expanded:(B||[]).indexOf(String(field.id))>=0,
optionsList,
optionsCount:optionsList.length,
optionsRows,
optionsExpanded,
optionsHiddenCount:Math.max(0,optionsList.length-_2z.length),
optionsExpandText:localeFormat(t.fieldOptionsExpandAction,[optionsList.length]),
optionsViewList:_2z.map((text,_1z)=>({
index:_1z,
text,
first:_1z===0,
last:_1z===optionsList.length-1
})),
optionsSummary:buildHrFieldOptionsSummary(field.optionsText),
optionsCountText:localeFormat(t.fieldOptionsCount,[optionsList.length]),
optionsDuplicateText:_r.length
?localeFormat(t.fieldOptionsDuplicate,[_r.join('、')])
:'',
errorText:(C&&C[field.id])||''
});
}

function decorateHrTemplateFields(fields,B,C,_1y){
return(fields||[]).map((field)=>
decorateHrTemplateField(field,B,C,_1y));
}

/** 判断“有没有改过”只看真正会保存的内容，展开、拖动、错误提示不算改动。 */
function hrTemplateFormSignature(g){
const u=g||{};
return JSON.stringify({
name:String(u.name||''),
description:String(u.description||''),
editMode:String(u.editMode||''),
fields:(u.fields||[]).map((field)=>[
String(field.label||''),
String(field.type||''),
field.required===true,
String(field.minLength==null?'':field.minLength),
String(field.maxLength==null?'':field.maxLength),
String(field.numberRule||''),
field.allowDecimal!==false,
String(field.minDigits==null?'':field.minDigits),
String(field.maxDigits==null?'':field.maxDigits),
String(field.minValue==null?'':field.minValue),
String(field.maxValue==null?'':field.maxValue),
String(field.optionsText||''),
String(field.hint||'')
])
});
}

function isBlankNumberInput(value){
return value===''||value==null;
}

function isInvalidNumberInput(value){
return!isBlankNumberInput(value)&& !Number.isFinite(Number(value));
}

function orderedRangeInvalid(min,max){
if(isBlankNumberInput(min)||isBlankNumberInput(max))return false;
return Number(min)>Number(max);
}

function validateHrTemplateField(field,F){
if(!String(field.label||'').trim())return a.copy_b559e020b7;

if(Array.from(String(field.hint||'')).length>_2u){
return F.fieldHintTooLong(_2u);
}
if(field.type==='sequence'&& !parseHrFieldOptions(field.optionsText).length){
return F.fieldOptionsRequired;
}
if(field.type==='text'){
if(isInvalidNumberInput(field.minLength)||isInvalidNumberInput(field.maxLength))return F.fieldNumberInvalid;
if(orderedRangeInvalid(field.minLength,field.maxLength))return F.fieldLengthOrderInvalid;
}
if(field.type==='number'){
if(field.numberRule==='length_range'){
if(isInvalidNumberInput(field.minDigits)||isInvalidNumberInput(field.maxDigits))return F.fieldNumberInvalid;
if(orderedRangeInvalid(field.minDigits,field.maxDigits))return F.fieldDigitsOrderInvalid;
}else{
if(isInvalidNumberInput(field.minValue)||isInvalidNumberInput(field.maxValue))return F.fieldNumberInvalid;
if(orderedRangeInvalid(field.minValue,field.maxValue))return F.fieldValueOrderInvalid;
}
}
return'';
}

/** 保存前先在本地把问题指出来：哪个字段、哪里不对，并给出第一处的位置。 */
function validateHrTemplateForm(g,F){
const u=g||{};
const fields=u.fields||[];
const fieldErrors={};
if(!String(u.name||'').trim()){
return{message:a.copy_d03e81ea80,fieldErrors,firstFieldId:''};
}
if(!fields.length){
return{message:a.copy_b559e020b7,fieldErrors,firstFieldId:''};
}
let firstFieldId='';
const _q=new Set();
fields.forEach((field)=>{
const Q=String(field.label||'').trim();
let _j=validateHrTemplateField(field,F);
if(!_j&&Q&&_q.has(Q.toLowerCase())){
_j=localeFormat(F.fieldNameDuplicate,[Q]);
}
if(Q)_q.add(Q.toLowerCase());
if(!_j)return;
fieldErrors[field.id]=_j;
if(!firstFieldId)firstFieldId=String(field.id);
});
const count=Object.keys(fieldErrors).length;
return{
message:count?localeFormat(F.errorSummary,[count]):'',
fieldErrors,
firstFieldId,
count
};
}

function editModeHintFor(_30,F){
if(_30==='audit')return F.editModeHintAudit;
if(_30==='readonly')return F.editModeHintReadonly;
return F.editModeHintDirect;
}

/** 导入表格时按列名认类型；认不出再按整列内容判断，最后回落文本。 */
function matchHrFieldTypeKeywords(text,_31){
let _32='';
let _20=0;
Object.keys(_31).forEach((M)=>{
_31[M].forEach((keyword)=>{
const _33=_4v.scoreFieldLabels(text,keyword).score;
if(_33>_20){
_20=_33;
_32=M;
}
});
});
return _20>=0.7?_32:'';
}

function guessHrFieldType(Q,_5){
const text=String(Q||'').trim();
if(!text)return'text';
const _34=matchHrFieldTypeKeywords(text,_4z);
if(_34)return _34;

if(_51.test(text))return'text';
if(matchHrFieldTypeKeywords(text,{number:_50}))return'number';
const _35=(_5||[]).map((value)=>String(value==null?'':value).trim()).filter(Boolean);
if(_35.length&&_35.every((value)=> /^-?\d+(\.\d+)?$/.test(value)))return'number';
return'text';
}

function visibleMembershipStatus(value){
return value==='active'||value==='left'?value:'';
}

function membershipStatusText(value){
if(value==='active')return a.hrMembershipActive;
if(value==='left')return a.hrMembershipLeft;
return'';
}

function toHrProfileListRow(b){
return{
id:b.id,
name:b.name,
studentId:b.studentId,
wxBindStatus:b.wxBindStatus,
auditStatus:P.getHrProfileReviewStatus(b),
auditStatusText:b.auditStatusText,
assignmentCount:b.assignmentCount,
hasPending:b.hasPending,
selected:Boolean(b.selected),
personId:b.personId||'',
organizationId:b.organizationId||'',
accountId:b.accountId||'',
auth:b.auth||null,
governanceAvailable:Boolean(b.governanceAvailable),
showAccountState:Boolean(b.showAccountState),
accountState:b.accountState||'unknown',
accountStateText:b.accountStateText||_4r.accountStateUnknown,
accountStateClass:b.accountStateClass||'unbound-chip',
verificationText:b.verificationText||'',
recoveryText:b.recoveryText||'',
showVerificationStatus:Boolean(b.showVerificationStatus),
canIssueVerification:Boolean(b.canIssueVerification),
canRevokeVerification:Boolean(b.canRevokeVerification),
canIssueRecovery:Boolean(b.canIssueRecovery),
canRevokeRecovery:Boolean(b.canRevokeRecovery),
canUnbindWechat:Boolean(b.canUnbindWechat),
canSelectForAuth:Boolean(b.canSelectForAuth),
hasAssignments:b.assignmentCount===null?null:b.assignmentCount>0,
membershipStatus:visibleMembershipStatus(b.membershipStatus),
membershipStatusText:membershipStatusText(b.membershipStatus),
isFormer:b.membershipStatus==='left',
canEditMember:b.membershipStatus==='active'||(!b.membershipStatus&&b.canManagePeople===true),
joinedAtText:b.joinedAtText||'',
leftAtText:b.leftAtText||'',
selfSubmittedAtText:b.selfSubmittedAtText||'',
maintainedAtText:b.maintainedAtText||'',
maintainedByName:b.maintainedByName||'',
lastChangedAtText:b.lastChangedAtText||'',
isComplete:typeof b.isComplete==='boolean'?b.isComplete:null
};
}



function buildHrProfileResultSummary(visibleCount,_54){
const _1a=Math.max(0,Number(_54)||0);
const _3=Math.min(_1a,Math.max(0,Number(visibleCount)||0));
return _3<_1a
?localeFormat(a.hrDirectoryShownOfTotal,[_3,_1a])
:localeFormat(a.hrDirectoryTotalOnly,[_1a]);
}

function beginHrDirectoryLoad(G){
const request=o.beginRequest(G,'hrProfileAdmin');
G._hrDirectoryRequest=request;

G.setData({
loadingMap:{...G.data.loadingMap,profile:true},
hrDirectoryComplete:false,
hrDirectoryRetry:false,
hrInsightAvailable:false,
hrInsights:null,
hrDirectoryBoard:null
});
return request;
}

function canRetryHrDirectory(error){
if(!error)return true;
if(error.silent||error.statusCode===401||error.statusCode===403)return false;
const _36=['request_cancelled','unauthorized','need_login','auth_failed','session_expired',
'permission_denied','forbidden','authorization_forbidden','org_access_denied','org_context_required','invalid_role'];
return!_36.includes(error.status)&& !_36.includes(error.code);
}

function finishHrDirectoryLoad(G,request,W){
if(o.isRequestCurrent(G,request))G.setData({
loadingMap:{...G.data.loadingMap,profile:false},
hrDirectoryRetry:W
});
}

function buildHrDirectoryBoard(rows){
if(!rows.length)return null;
let active=0;
for(const row of rows){
if(!row.membershipStatusKnown)return null;
if(row.membershipStatus==='active')active++;
else if(row.membershipStatus!=='left')return null;
}
return{
title:N.directoryTotal,
value:rows.length,
items:[
{key:'active',label:_h.hrMembershipActive,value:active,tone:'blue'},
{key:'left',label:_h.hrMembershipLeft,value:rows.length-active,tone:'slate'}
]
};
}

function buildHrInsights(rows,q,_37){
if(!_37|| !hasMemberGroups(rows))return null;

const fields={assignmentNatures:'assignmentNature',departments:'departmentValue',
identities:'identityValue',workGroups:'workGroupValue'};
const active=Object.keys(fields).filter(key=>q[key]&&q[key].length);
return memberInsights(rows,_37,_2t,buildInsights,active.length?b=>{
const _55=P.normalizeAssignmentFilterTuple(b);
return active.every(key=>q[key].includes(_55[fields[key]]));
}:null);
}

function buildHrProfileRenderState(rows,X,visibleCount=_1w){
const u=Array.isArray(rows)?rows:[];
const _1b=Math.min(
u.length,
Math.max(0,Number(visibleCount)||_1w)
);
return{
hrProfileRows:u.slice(0,_1b).map(toHrProfileListRow),
hrDirectoryBoard:X?buildHrDirectoryBoard(u):null,
hrInsightAvailable:X&&hasMemberGroups(u),
hrProfileResultCount:u.length,
hrProfileResultSummary:buildHrProfileResultSummary(_1b,u.length),
hrProfileVisibleCount:_1b,
hrProfileHasMore:_1b<u.length
};
}

function decorateDirectoryRow(b){
const membershipStatus=visibleMembershipStatus(b.membershipStatus);
return Object.assign({},b,{

membershipStatusKnown:Boolean(membershipStatus),

...(!membershipStatus&& !b.accountOperations&&b.canGlobalAccountManage!==true
?{accountOperations:{}}:{}),
assignmentCount:P.getHrAssignmentCount(b),
membershipStatus,
membershipStatusText:membershipStatusText(membershipStatus),
joinedAtText:formatListTime(b.joinedAt,{reviewStatus:b.joinedAtReviewStatus}),
leftAtText:formatListTime(b.leftAt,{reviewStatus:b.leftAtReviewStatus}),

selfSubmittedAtText:formatListTime(b.selfSubmittedAt,{reviewStatus:b.selfSubmittedAtReviewStatus}),
maintainedAtText:formatListTime(b.maintainedAt,{reviewStatus:b.maintainedAtReviewStatus}),
maintainedByName:String(b.maintainedByName||''),
lastChangedAtText:formatListTime(b.lastChangedAt,{reviewStatus:b.lastChangedAtReviewStatus}),
assignments:(b.assignments||[]).map((H)=>Object.assign({},H,{
historical:membershipStatus==='left'||Boolean(H.historical)
}))
});
}

function buildGovernanceAssignments(b){
return Array.isArray(b&&b.assignments)
?b.assignments.filter((H)=>H&&H.assignmentId)
:[];
}

function buildProfileReviewHistory(_38){
const _56={
approve:a.hrReviewActionApproved,
reject:a.hrReviewActionRejected,
maintained:a.hrReviewActionMaintained
};
return(Array.isArray(_38)?_38:[]).map((b)=>({
id:String(b.id||''),
actionText:_56[b.action]||a.hrReviewActionUpdated,
reason:String(b.reason||''),
reviewerName:String(b.reviewerName||a.hrReviewUnknownReviewer),
createdAtText:formatDetailTime(b.createdAt,{reviewStatus:b.createdAtReviewStatus})
})).filter((b)=>b.id);
}

function assignmentTarget(l,organizationId,id){
const m=(l.personIdentityOrganizations||[]).find(row=>row.organizationId===organizationId);
if(!m|| !m.canEditAssignments)return null;
return id?(m.assignments||[]).find(row=>row.id===id):m;
}

function assignmentPickerIndex(l,_i){
const V=_i.currentTarget&&_i.currentTarget.dataset;
if(!l.membershipAssignmentFormVisible|| !V||Number(V.assignmentSession)!==l.assignmentPickerSession)return-1;
const value=_i.detail&&_i.detail.value;
return typeof value==='number'||(typeof value==='string'&&value.trim())?Number(value):-1;
}

function assignmentChoiceName(options,id,_57){
if(!id)return'';
const selected=options.find(row=>String(row.id)===String(id));
return selected&&selected.name||_57||_2s.visibilityGroups.unavailableOption;
}

function assignmentIdentityChoices(m,_21,_39){
const u=m&&m.dictionaries&&m.dictionaries.identities;
const options=Array.isArray(u)?u.filter(b=>(b.natureIds||[]).includes(_21)):[];
const index=options.findIndex(b=>b.id===_39);
let notice='';
if(!_21)notice=_p.chooseNatureFirst;
else if(!Array.isArray(u))notice=_p.loadFailed;
else if(!options.length)notice=_p.noMatchingIdentity;
else if(_39&&index<0)notice=_p.incompatible;
const placeholder=options.length?_h.copy_d1856227b6
:_21&&Array.isArray(u)?_p.noIdentities:notice;
return{options,index,notice,placeholder};
}

function assignmentGroupMoved(m,g){
if(!g.workGroupId|| !g.departmentId)return false;
const S=(m&&m.dictionaries||{}).workGroups||[];

return S.some(row=>String(row.id)===String(g.workGroupId)&&row.departmentId
&&String(row.departmentId)!==String(g.departmentId));
}

function assignmentWorkGroupChoices(m,_3a){
if(!_3a)return[];
const _s=m&&m.dictionaries||{};
const S=(_s.workGroups||[]).filter(row=>String(row.departmentId)===String(_3a));
const options=[{id:'',name:a.copy_fe59d1afcd}];
if(!S.length)return options;
return options.concat(_18.scopeDirectory({departments:_s.departments,workGroups:S}).workGroups);
}


function assignmentEditorChoices(l,m,g){
const _s=m&&m.dictionaries||{};
const _22=_s.departments||[];
const _t=_s.assignmentNatures||[];
const Y=assignmentIdentityChoices(m,g.assignmentKind,g.identityId);
const S=assignmentWorkGroupChoices(m,g.departmentId);
const index=(options,id)=>Math.max(0,options.findIndex(row=>String(row.id)===String(id)));
return{
assignmentPickerSession:Number(l.assignmentPickerSession||0)+1,
assignmentKindValues:_t.map(row=>row.id),
assignmentKindOptions:_t.map(row=>row.name),
assignmentDepartmentOptions:_22,assignmentDepartmentIndex:index(_22,g.departmentId),
assignmentIdentityOptions:Y.options,assignmentIdentityIndex:Math.max(0,Y.index),
assignmentWorkGroupOptions:S,assignmentWorkGroupIndex:index(S,g.workGroupId),
membershipAssignmentForm:{
...g,
assignmentKindIndex:_t.findIndex(row=>row.id===g.assignmentKind),
department:assignmentChoiceName(_22,g.departmentId,g.department||g.departmentName),
identity:assignmentChoiceName(Y.options,g.identityId,g.identity),
identityNotice:Y.notice,identityPlaceholder:Y.placeholder,
workGroup:assignmentChoiceName(S,g.workGroupId,g.workGroup||g.workGroupName),
workGroupNotice:(!g.id||g.writable.workGroup)&&assignmentGroupMoved(m,g)
?_2s.participantScope.groupMismatch:''
}
};
}

function assignmentFields(b,_58){
const fields=b.writableFields;
const allows=key=>Array.isArray(fields)?fields.includes('*')||fields.includes(key):!_58;
return{
nature:allows('assignmentNature'),
department:allows('departmentId'),
identity:allows('identityCategoryId'),
workGroup:allows('workGroupId')
};
}

function decorateFilterOptions(options,q){
const c={};
Object.keys(options||{}).forEach((key)=>{
const _5=Array.isArray(q[key])?q[key]:[];
const _a=key==='workGroups'?options[key].filter(b=>_18.allowed(q.departments,b)):options[key]||[];
c[key]=_a.map((b)=>Object.assign({},b,{
selected:_5.indexOf(b.value)>=0
}));
});
return c;
}

function applyDirectoryDepartmentFilter(q,options){
if(!q.workGroups.length)return;
const _a=new Set((options.workGroups||[]).filter(b=>_18.allowed(q.departments,b)).map(b=>b.value));
q.workGroups=q.workGroups.filter(id=>_a.has(id));
}


function currentDirectoryFilters(q,options){
const R={...emptyHrProfileFilters(),...q};
if(!options.searchFields.some(b=>b.value===R.searchField))R.searchField='all';
if(!options.sortModes.some(b=>b.value===R.sortMode))R.sortMode='name_asc';
for(const key of['membershipStatuses','assignmentNatures','departments','identities','accountStates','bindingStates','positionStates','profileStatuses','completenessStates']){
const _a=new Set((options[key]||[]).map(b=>b.value));
R[key]=R[key].filter(id=>_a.has(id));
}
applyDirectoryDepartmentFilter(R,options);
return R;
}

function buildActiveFilterChips(options,q){
const _3b=[];
Object.keys(options||{}).forEach((key)=>{
if(!Array.isArray(q[key])|| !q[key].length)return;
const _3c=options[key]||[];
const _23=key==='workGroups'?_18.scopeDirectory({
workGroups:_3c.map(b=>({...b,name:b.label}))
}).workGroups:_3c;
_23.forEach((b)=>{
if(q[key].indexOf(b.value)<0)return;
_3b.push({id:key+':'+b.value,category:key,value:b.value,
label:key==='workGroups'?b.name:b.label,departmentName:b.departmentName||''});
});
});
return _3b;
}

function deletionCategoryLabel(category){
const _59=String(category||'').replace(/([A-Z])/g,'_$1').toLowerCase();
const _5a={
scoring_records:a.hrDeletionBlockScoring,
scoring_designations:a.hrDeletionBlockScoringDesignation,
audit_submissions:a.hrDeletionBlockAuditSubmission,
audit_steps:a.hrDeletionBlockAuditStep,
audit_signatures:a.hrDeletionBlockSignature,
audit_events:a.hrDeletionBlockAuditEvent,
venue_bookings:a.hrDeletionBlockVenue,
profile_review_history:a.hrDeletionBlockProfileReview,
reviewed_profile_records:a.hrDeletionBlockReviewedProfile,
merged_person_history:a.hrDeletionBlockMergedHistory,
current_operator:a.hrDeletionBlockCurrentOperator,
last_effective_super_admin:a.hrDeletionBlockLastSuperAdmin,
legacy_hr_records:a.hrDeletionCleanupHr,
profile_records:a.hrDeletionCleanupProfile,
profile_values:a.hrDeletionCleanupProfileValues,
global_profile_values:a.hrDeletionCleanupGlobalProfile,
global_profile_values_restored:a.hrDeletionCleanupGlobalProfileRestored,
global_profile_history:a.hrDeletionCleanupGlobalProfileHistory,
signature_templates:a.hrDeletionCleanupSignatureTemplate,
stamp_assignment_grants:_4s.deletionCleanup,
notifications:a.hrDeletionCleanupNotification,
notification_outbox:a.hrDeletionCleanupNotificationOutbox,
audit_read_cursors:a.hrDeletionCleanupReadCursor,
read_cursors:a.hrDeletionCleanupReadCursor,
audit_verification_permissions:a.hrDeletionCleanupVerificationPermission,
verification_permissions:a.hrDeletionCleanupVerificationPermission,
admin_grants:a.hrDeletionCleanupAdminGrant,
admin_records:a.hrDeletionCleanupAdminRecord,
legacy_admin_records:a.hrDeletionCleanupAdminRecord,
admin_permission_audit_preserved:a.hrDeletionCleanupAdminAuditPreserved,
admin_permission_audit_redacted:a.hrDeletionCleanupAdminAuditRedacted,
admin_permission_overrides:a.hrDeletionCleanupAdminOverride,
admin_permission_override_issuers_redacted:a.hrDeletionCleanupAdminOverrideIssuer,
redacted_admin_permission_audit:a.hrDeletionCleanupAdminAuditRedacted,
redacted_admin_permission_override_issuers:a.hrDeletionCleanupAdminOverrideIssuer,
identity_invites:a.hrDeletionCleanupIdentityInvite,
identity_invites_for_member:a.hrDeletionCleanupIdentityInvite,
active_identity_invites_issued:a.hrDeletionCleanupIssuedIdentityInvite,
issued_identity_invites_revoked:a.hrDeletionCleanupIssuedIdentityInvite,
identity_tokens:a.hrDeletionCleanupIdentityToken,
identity_tokens_for_member_claims:a.hrDeletionCleanupIdentityToken,
active_identity_tokens_issued:a.hrDeletionCleanupIssuedIdentityToken,
issued_identity_tokens_revoked:a.hrDeletionCleanupIssuedIdentityToken,
identity_claims:a.hrDeletionCleanupIdentityClaim,
account_recovery_requests:a.hrDeletionCleanupRecoveryRequest,
recovery_requests:a.hrDeletionCleanupRecoveryRequest,
account_recovery_approvals:a.hrDeletionCleanupRecoveryApproval,
recovery_approvals_redacted:a.hrDeletionCleanupRecoveryApproval,
recovery_approver_references:a.hrDeletionCleanupRecoveryApproval,
auth_sessions:a.hrDeletionCleanupSession,
sessions:a.hrDeletionCleanupSession,
legacy_user_bindings:a.hrDeletionCleanupLegacyBinding,
accounts:a.hrDeletionCleanupAccount,
wechat_bindings:a.hrDeletionCleanupWechatBinding,
recovery_credentials:a.hrDeletionCleanupRecoveryCredential,
auth_audit_events_redacted:a.hrDeletionCleanupAuthAudit,
redacted_audit_events:a.hrDeletionCleanupAuthAudit,
assignments:a.hrDeletionCleanupAssignment,
memberships:a.hrDeletionCleanupMembership,
persons:a.hrDeletionCleanupPerson,
scoring_caches:a.hrDeletionCleanupCache,
legacy_auth_challenges:a.hrDeletionCleanupLegacyChallenge,
bootstrap_sessions:a.hrDeletionCleanupBootstrapSession,
auth_policy_references:a.hrDeletionCleanupAuthPolicy
};
return _5a[_59]||a.hrDeletionRelatedData;
}

function decorateDeletionImpact(rows){
return(rows||[]).filter((b)=>Number(b.count||0)>0).map((b,index)=>({
id:String(b.category||b.type||'impact')+':'+String(b.id||index),
label:deletionCategoryLabel(b.category),
count:Number(b.count||0)
}));
}

function decorateDeletionRules(rows){
const _5b={
step_condition:a.hrDeletionReferenceStepCondition,
approval_step:a.hrDeletionReferenceApprovalStep,
starter_condition:a.hrDeletionReferenceStarterCondition,
approver:a.hrDeletionReferenceVenueApprover
};
return(rows||[]).map((b,index)=>{
const typeLabel=b.type==='audit_template'
?a.hrDeletionAuditTemplate:a.hrDeletionVenueRule;
const _3d=b.stepName||(Number(b.stepOrder||0)>0
?localeFormat(a.hrDeletionStepOrder,[Number(b.stepOrder)]):'');
return{
id:[b.type||'rule',b.id||index,b.reference||'',_3d].join(':'),
label:b.name||typeLabel,
typeLabel,
referenceText:[_3d,_5b[b.reference]||''].filter(Boolean).join(' · '),
wouldDisable:Boolean(b.wouldDisable)
};
});
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('addPersonAdminIdentity addPersonSuperAdmin applyHrTemplateSwitchIgnoringInvalid approveDetailHrProfile cancelHrImportPreview cancelMembershipAssignmentEdit checkHrDictionaryIntegrity chooseTable clearHrProfileExportColumns closeCsvMappingDialog closeHrImportPreview closeHrPersonDetail closeHrProfileExport closeHrProfileTemplateSwitch closeHrTemplateSwitchBlock closeIdentityActionConfirm closePersonCorrection closeProfileRejectDialog closeValidationErrors confirmCsvMapping confirmHrImportSkipInvalid confirmHrProfileExport confirmHrTableImport confirmIdentityAction confirmPersonCorrection confirmProfileRejection deleteHr deleteHrProfileTemplate deleteMembershipAssignment downloadErrorTable duplicateHrProfileTemplate editHrProfileTemplate editMembershipAssignment onActiveHrProfileModeChange onCsvMappingTargetChange onDetailProfileFieldInput onHrProfileExportColumnChange onHrProfileExportFormatChange onHrTemplateSwitchActionChange onHrTemplateSwitchTargetChange onMembershipAssignmentDepartmentChange onMembershipAssignmentIdentityChange onMembershipAssignmentKindChange onMembershipAssignmentWorkGroupChange onPersonCorrectionConfirmChange openHrPersonDetail previewHrProfileTemplateSwitch previewPermanentHrDeletion reactivateHrMembership rejectDetailHrProfile removePersonAdminIdentity resetHrForm retryHrDirectory saveActiveHrProfileSettings saveHr saveHrPersonDetail saveMembershipAssignment selectAllHrProfileExportColumns startCreateHr startCreateHrProfileTemplate startCreateMembershipAssignment startHrProfileTemplateSwitch toggleAddEditForm toggleCsvSkipInvalid toggleHrTemplatePreview')],
observers:{
'hasPermission,isSuperAdmin,canBrowseHrInfo':function(_3e,_5c,_3f){

const l=this.data;
if(l.showHrPersonDetail&&l.loadingDetailHr&&(!_3e|| !_3f)){
this.closeHrPersonDetail();
return;
}
if(!_3e|| !_5c|| !_3f|| !l.showHrPersonDetail){
if(l.personOrgProfilesPersonId){
o.beginRequest(this,'hrPersonOrgProfiles');
this.setData(emptyOrgProfiles());
}
return;
}
if(!l.loadingDetailHr&&l.detailHrProfile&& !l.personOrgProfilesPersonId){
this.loadPersonOrgProfiles();
}
}
},
data:{
validationCopy,
hrInsightTitle:_2t.hr.title,
hrInsights:null,
hrTemplateCopy:t,
hrTemplatePreviewId:'',
hrTemplateExpandedFieldIds:[],
hrTemplateExpandedOptionsIds:[],
hrTemplateDirty:false,
hrTemplateErrorCount:0,
hrTemplateFormError:''
},
methods:{
onHrInsightChange(e){
const d=this.data;
if(!this._pageVisible|| !d.hasPermission||d.activeTab!=='hrInfo'||d.hrInfoMode!=='profiles'
||d.permissionNotice||d.loadingMap.profile|| !(d.canBrowseHrInfo||d.canReadAuthGovernance)
|| !d.hrDirectoryComplete|| !d.hrInsightAvailable
|| !o.isRequestCurrent(this,this._hrDirectoryRequest))return;
this.setData({hrInsights:buildHrInsights(this._hrProfileFilteredRows,d.hrProfileFilters,e.detail.value)});
},

async loadHrList(){
const request=o.beginRequest(this,'hrList');
this.setLoading('hr',true);
try{
const c=await this.callCloud('listHrInfo');
if(!o.isRequestCurrent(this,request))return;
this._hrListLoadFailed=c.status!=='success'|| !Array.isArray(c.list);


this._hrList=this._hrListLoadFailed?[]:c.list;
if(this.data.adminCandidatePickerVisible&& !this.data.authorizationEnforced)this.openAdminCandidatePicker();
}catch(error){
if(!o.isRequestCurrent(this,request))return;
this._hrListLoadFailed=true;
if(error&&error.silent)return;
appToast.showToast({
title:a.copy_838181f305,
icon:'none'
});
}finally{
if(o.isRequestCurrent(this,request))this.setLoading('hr',false);
}
},

async batchMaintainFromHrInfo(){
this.setLoading('batchMaintain',true);
try{
const c=await this.callCloud('batchMaintainFromHrInfo');

if(c.status!=='success'){
appToast.showToast({
title:c.message||a.integrityCheckFailed,
icon:'none'
});
return;
}

await this.loadDepartmentList();
await this.loadWorkGroupList();
await this.loadIdentityList();
this.updateHrFormOptions();

appToast.showToast({
title:a.integrityCheckCompleted,
icon:'success'
});
}catch(error){
appToast.showToast({
title:a.integrityCheckFailed,
icon:'none'
});
}finally{
this.setLoading('batchMaintain',false);
}
},

async reactivateHrMembership(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
if(this.data.reactivatingHrId)return;
if(!this.data.canManageHrPeople)return n('forbidden');
if(!hrId)return n('changed');
this.setData({reactivatingHrId:hrId});
try{
const c=await this.callCloud('reactivateHrMembership',{
hrId,
organizationId:o.getSnapshot().orgId||this.data.currentOrganizationId||''
});
if(!c||c.status!=='success'){
appToast.showToast({title:c&&c.message||a.membershipReactivateFailed,icon:'none'});
return;
}
if(this.data.showHrPersonDetail&&String(this.data.detailHrId||'')===hrId){
this.closeHrPersonDetail();
}
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
appToast.showToast({title:a.hrReactivatedNoPosition,icon:'success'});
}catch(error){
appToast.showToast({title:a.membershipReactivateFailed,icon:'none'});
}finally{
this.setData({reactivatingHrId:''});
}
},

async previewPermanentHrDeletion(e){
const scope=String(e&&e.currentTarget&&e.currentTarget.dataset.scope||'membership');
const v=this.data.detailHrGovernance||{};
if(this.data.hrPermanentDeletionLoading)return;
if(!this.data.canDeleteHrPeople||(scope==='person'&& !this.data.isSuperAdmin))return n('forbidden');
const h={
scope,
hrId:String(this.data.detailHrId||''),
personId:String(v.personId||''),
organizationId:String(o.getSnapshot().orgId||this.data.currentOrganizationId||''),
name:String(this.data.detailHrValues&&this.data.detailHrValues._name||v.name||''),
studentId:String(this.data.detailHrValues&&this.data.detailHrValues._studentId||v.studentId||'')
};
if(!h.hrId||(scope==='person'&& !h.personId))return;
const _1c=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this._hrPermanentDeletionPreviewSeq=_1c;
this._hrPermanentDeletionClientRequestId='';
this.setData({
hrPermanentDeletionLoading:true,
hrPermanentDeletionScope:scope,
hrPermanentDeletionTarget:null
});
try{
const c=await this.callCloud('previewHrMemberDeletion',{
scope,
hrId:h.hrId,
personId:h.personId,
organizationId:h.organizationId
});
if(this._hrPermanentDeletionPreviewSeq!==_1c
|| !this.data.showHrPersonDetail
||String(this.data.detailHrId||'')!==h.hrId)return;
if(!c||c.status!=='success'|| !c.preview){
appToast.showToast({title:c&&c.message||a.hrDeletionPreviewFailed,icon:'none'});
return;
}
const p=Object.assign({},c.preview,{
organizations:(c.preview.organizations||[]).map((b)=>Object.assign({},b,{
organizationNameText:b.organizationName||a.hrDeletionUnknownOrganization,
membershipStatusText:membershipStatusText(b.membershipStatus)
}))
});
this.setData({
hrPermanentDeletionVisible:true,
hrPermanentDeletionScope:scope,
hrPermanentDeletionTarget:h,
hrPermanentDeletionPreview:p,
hrPermanentDeletionResult:null,
hrPermanentDeletionBlockers:decorateDeletionImpact((p.blockers||[]).concat(p.safetyBlocks||[])),
hrPermanentDeletionCleanup:decorateDeletionImpact(p.cleanupImpact||[]),
hrPermanentDeletionRules:decorateDeletionRules(p.affectedRules||[]),
hrPermanentDeletionCleanupAccepted:false,
hrPermanentDeletionCanForce:Boolean(p.canForce),
hrPermanentDeletionForceAccepted:false,
hrPermanentDeletionConfirmation:''
});


this._hrPermanentDeletionClientRequestId=createPermanentDeletionClientRequestId();
}catch(error){
if(this._hrPermanentDeletionPreviewSeq!==_1c)return;
appToast.showToast({title:getErrorText(error,a.hrDeletionPreviewFailed),icon:'none'});
}finally{
if(this._hrPermanentDeletionPreviewSeq===_1c){
this.setData({hrPermanentDeletionLoading:false});
}
}
},

closePermanentHrDeletion(){
if(this.data.hrPermanentDeletionLoading)return;
this._hrPermanentDeletionPreviewSeq=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this._hrPermanentDeletionClientRequestId='';
const _5d=Boolean(this.data.hrPermanentDeletionResult);
this.setData({
hrPermanentDeletionVisible:false,
hrPermanentDeletionPreview:null,
hrPermanentDeletionTarget:null,
hrPermanentDeletionResult:null,
hrPermanentDeletionBlockers:[],
hrPermanentDeletionCleanup:[],
hrPermanentDeletionRules:[],
hrPermanentDeletionCleanupAccepted:false,
hrPermanentDeletionCanForce:false,
hrPermanentDeletionForceAccepted:false,
hrPermanentDeletionConfirmation:''
});
if(_5d&&this.data.showHrPersonDetail)this.closeHrPersonDetail();
},

onPermanentHrDeletionCleanupAcceptance(e){
this.setData({hrPermanentDeletionCleanupAccepted:Boolean(e.detail&&e.detail.accepted)});
},

onPermanentHrDeletionForceAcceptance(e){
this.setData({hrPermanentDeletionForceAccepted:Boolean(e.detail&&e.detail.accepted)});
},

onPermanentHrDeletionConfirmation(e){
this.setData({hrPermanentDeletionConfirmation:String(e.detail.value||'')});
},

async confirmPermanentHrDeletion(){
const p=this.data.hrPermanentDeletionPreview;
const h=this.data.hrPermanentDeletionTarget;
if(!p|| !h||this.data.hrPermanentDeletionLoading)return;


const _24= !p.eligible&&Boolean(this.data.hrPermanentDeletionCanForce);
if(!p.eligible&& !_24)return;
if(_24&& !this.data.hrPermanentDeletionForceAccepted)return;
const scope=h.scope;
const _3g=Array.isArray(this.data.hrPermanentDeletionCleanup)
&&this.data.hrPermanentDeletionCleanup.length>0;
if(_3g&& !this.data.hrPermanentDeletionCleanupAccepted)return;
if(scope==='person'&&this.data.hrPermanentDeletionConfirmation!==String(p.target&&p.target.studentId||'')){
appToast.showToast({title:a.hrDeletionStudentIdMismatch,icon:'none'});
return;
}
if(!this._hrPermanentDeletionClientRequestId){
this._hrPermanentDeletionClientRequestId=createPermanentDeletionClientRequestId();
}
this.setData({hrPermanentDeletionLoading:true});
try{
const c=await this.callCloud(
scope==='person'?'deletePersonPermanently':'deleteHrMembershipPermanently',
{
hrId:h.hrId,
personId:h.personId,
organizationId:h.organizationId,
expectedVersion:p.version,
clientRequestId:this._hrPermanentDeletionClientRequestId,
acceptCleanup:!_3g||this.data.hrPermanentDeletionCleanupAccepted,
force:_24,
confirmStudentId:scope==='person'?this.data.hrPermanentDeletionConfirmation:''
}
);
if(!c||c.status!=='success'){
appToast.showToast({title:c&&c.message||a.hrDeletionExecuteFailed,icon:'none'});
return;
}
const _u=c.result&&typeof c.result==='object'
?c.result:c;
const _5e=decorateDeletionImpact(Object.keys(_u.cleanupCounts||{}).map((category)=>({
category,
count:Number(_u.cleanupCounts[category]||0)
})));
const _3h=_u.affectedRules||[];
const _25=_u.disabledRules||[];
const _5f=new Set(_25.map((b)=>(
String(b.type||'')+':'+String(b.id||'')
)));
const _3i=_3h.map((b)=>Object.assign({},b,{
wouldDisable:_5f.has(String(b.type||'')+':'+String(b.id||''))
}));
_25.forEach((b)=>{
const key=String(b.type||'')+':'+String(b.id||'');
if(!_3h.some((_3j)=>(
String(_3j.type||'')+':'+String(_3j.id||'')===key
)))_3i.push(Object.assign({wouldDisable:true},b));
});
const affectedRules=decorateDeletionRules(_3i);
const disabledRules=decorateDeletionRules(_25.map((b)=>(
Object.assign({wouldDisable:true},b)
)));
this.setData({
hrPermanentDeletionLoading:false,
hrPermanentDeletionResult:{
forced:Boolean(_u.forced),
cleanup:_5e,
affectedRules,
disabledRules
}
});
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
}catch(error){
appToast.showToast({title:getErrorText(error,a.hrDeletionExecuteFailed),icon:'none'});
}finally{
this.setData({hrPermanentDeletionLoading:false});
}
},

checkHrDictionaryIntegrity(){
return this.batchMaintainFromHrInfo();
},

retryHrDirectory(){
const l=this.data;
if(!this._pageVisible|| !l.hasPermission||l.permissionNotice||l.activeTab!=='hrInfo'
||l.hrInfoMode!=='profiles'|| !l.hrDirectoryRetry||(l.hrProfileRows||[]).length
||l.loadingMap.profile||l.loadingMap.saveHr||l.savingDetailHr||l.authActionLoadingKey
||l.hrPermanentDeletionLoading||l.reactivatingHrId|| !o.isRequestCurrent(this,this._hrDirectoryRequest))return;
if(l.canBrowseHrInfo)return this.loadHrProfileAdminData();
if(l.canReadAuthGovernance)return this.loadHrGovernanceDirectory();
},

async loadHrProfileAdminData(){
const request=beginHrDirectoryLoad(this);
let W=false;
try{


const _5g=this.data.canReadAuthGovernance
?this.loadHrGovernanceRows().then((value)=>({ok:true,value}),(error)=>({ok:false,error}))
:Promise.resolve({ok:true,value:new Map()});
const c=await this.callCloud('listHrProfileAdminData');
if(!o.isRequestCurrent(this,request))return;
if(c.status!=='success'){
W=canRetryHrDirectory(c);
appToast.showToast({
title:getErrorText(c,a.copy_530e6c15c0),
icon:'none'
});
return;
}

const _v=await _5g;
if(!o.isRequestCurrent(this,request))return;
const _26=_v.ok?_v.value:new Map();
const _5h= !_v.ok
&& !(_v.error&&_v.error.silent);

const w=c.template||null;
const X=Array.isArray(c.rows)&& !c.hasMore
&&(!c.totals||c.totals.total===c.rows.length);
W= !X;
const _1d=this.mergeHrGovernanceRows(c.rows||[],_26).map(decorateDirectoryRow);
const hrProfileFields=w&&Array.isArray(w.fields)?w.fields:[];
const _w=buildHrProfileFilterOptions(_1d);
const q=currentDirectoryFilters(this.data.hrProfileFilters,_w);
const hrProfileFilterOptions=decorateFilterOptions(_w,q);
const _6=applyHrProfileFilters(_1d,q);
const Z=this.buildHrMemberActionState(_6);
const selected=new Set(Z.selectedHrMemberIds);
const _x=_6.map((b)=>Object.assign({},b,{
selected:selected.has(String(b.id||''))
}));

this._hrProfileRawRows=_1d.map((b)=>Object.assign({},b,{
selected:selected.has(String(b.id||''))
}));
this._hrProfileFilteredRows=_x;
this.setData(Object.assign({
hrProfileTemplateForm:w?{
description:w.description||'',
editMode:w.editMode||PROFILE_EDIT_MODE_OPTIONS[0].value,
editModeLabel:(PROFILE_EDIT_MODE_OPTIONS.find((b)=>b.value===(w.editMode||PROFILE_EDIT_MODE_OPTIONS[0].value))||PROFILE_EDIT_MODE_OPTIONS[0]).label,
fields:Array.isArray(w.fields)&&w.fields.length
?w.fields.map((b)=>normalizeHrProfileFieldForForm(b))
:[createEmptyProfileField()]
}:emptyHrProfileTemplateForm(),
hrProfileFields,
hrProfileFilters:q,
hrProfileFilterOptions,
hrProfileSearchFieldIndex:Math.max(0,_w.searchFields.findIndex((b)=>b.value===q.searchField)),
hrProfileSortIndex:Math.max(0,_w.sortModes.findIndex((b)=>b.value===q.sortMode)),
hrProfileActiveFilterChips:buildActiveFilterChips(_w,q),
hrGovernanceUnavailable:_5h,
hrDirectoryHasMembers:_1d.length>0,
hrDirectoryComplete:X
},Z,buildHrProfileRenderState(_x,X)));
}catch(error){
if(!o.isRequestCurrent(this,request)||(error&&error.silent))return;
W=canRetryHrDirectory(error);
appToast.showToast({
title:getErrorText(error,a.copy_530e6c15c0),
icon:'none'
});
}finally{
finishHrDirectoryLoad(this,request,W);
}
},

async loadHrGovernanceDirectory(){

const request=beginHrDirectoryLoad(this);
let W=false;
try{
const _26=await this.loadHrGovernanceRows();
if(!o.isRequestCurrent(this,request))return;
const X=this._hrGovernanceRowsComplete===true;
W= !X;
const rows=Array.from(_26.values()).map((b)=>{
const assignments=buildGovernanceAssignments(b);
return decorateDirectoryRow(this.applyHrGovernancePermissions(Object.assign({},b,{
id:b.hrId||b.id,
assignments,
departments:assignments.map((H)=>H.department).filter(Boolean),
identities:assignments.map((H)=>H.identityCategoryName).filter(Boolean),
workGroups:assignments.map((H)=>H.workGroup).filter(Boolean),
assignmentNatures:assignments.map((H)=>H.assignmentNature).filter(Boolean),
assignmentCount:P.getHrAssignmentCount(b),
isComplete:null,
reviewStatus:'',
auditStatus:'',
auditStatusText:'',
hasPending:false
})));
});
const _7=buildHrProfileFilterOptions(rows);
const q=currentDirectoryFilters(this.data.hrProfileFilters,_7);
const options=decorateFilterOptions(_7,q);
const _6=applyHrProfileFilters(rows,q);
const Z=this.buildHrMemberActionState(_6);
const selected=new Set(Z.selectedHrMemberIds);
const _x=_6.map((b)=>Object.assign({},b,{
selected:selected.has(String(b.id||''))
}));
this._hrProfileRawRows=rows.map((b)=>Object.assign({},b,{
selected:selected.has(String(b.id||''))
}));
this._hrProfileFilteredRows=_x;
this.setData(Object.assign({
hrProfileFields:[],
hrProfileFilters:q,
hrProfileFilterOptions:options,
hrProfileSearchFieldIndex:Math.max(0,_7.searchFields.findIndex((b)=>b.value===q.searchField)),
hrProfileSortIndex:Math.max(0,_7.sortModes.findIndex((b)=>b.value===q.sortMode)),
hrProfileActiveFilterChips:buildActiveFilterChips(_7,q),
hrGovernanceUnavailable:false,
hrDirectoryHasMembers:rows.length>0,
hrDirectoryComplete:X
},Z,buildHrProfileRenderState(_x,X)));
}catch(error){
if(!o.isRequestCurrent(this,request)||error&&error.silent)return;
W=canRetryHrDirectory(error);
appToast.showToast({title:getErrorText(error,_4q.readFailed),icon:'none'});
}finally{
finishHrDirectoryLoad(this,request,W);
}
},

async loadHrProfileTemplates(){
if(this.data.authorizationEnforced&&this.data.canSelectHrProfileTemplate&& !this.data.canReadHrProfileTemplates
&& !this.data.canCreateHrProfileTemplates&& !this.data.canUpdateHrProfileTemplates&& !this.data.canDeleteHrProfileTemplates)return;
if(!this.data.canReadHrProfileTemplates&& !this.data.canManageHrProfileTemplates&& !this.data.canSelectHrProfileTemplate
&& !this.data.isSuperAdmin&& !(this.data.user.permissions||{})['hr.profile_templates.manage.delete'])return;
const request=o.beginRequest(this,'hrTemplateCatalog');
this.setLoading('hrProfileTemplates',true);
try{
const c=await this.callCloud('listHrProfileTemplates');
if(this._pageVisible===false|| !o.isRequestCurrent(this,request))return;
if(c.status!=='success'){
showShortToast(a.copy_e52119b17e);
return;
}
const active=c.activeSnapshot||null;
if(active&&Array.isArray(active.fields)){
active.editModeHint=editModeHintFor(active.editMode,t);
active.fields=active.fields.map((field)=>{
const _k=PROFILE_FIELD_TYPE_OPTIONS.find((b)=>b.value===field.type);
let ruleText='';
if(field.type==='text'&&(field.minLength!=null||field.maxLength!=null)){
ruleText=localeFormat(a.copy_d631c78751,[field.minLength==null?a.copy_62676bc383:field.minLength,field.maxLength==null?a.copy_62676bc383:field.maxLength]);
}else if(field.type==='number'){
if(field.numberRule==='length_range'){
ruleText=localeFormat(a.copy_bfcf17946a,[field.minDigits==null?a.copy_62676bc383:field.minDigits,field.maxDigits==null?a.copy_62676bc383:field.maxDigits]);
}else if(field.minValue!=null||field.maxValue!=null){
ruleText=localeFormat(a.copy_9e71d66edf,[field.minValue==null?a.copy_62676bc383:field.minValue,field.maxValue==null?a.copy_62676bc383:field.maxValue]);
}
if(field.allowDecimal===false)ruleText=localeFormat(a.copy_d593ce302d,[ruleText?`${ruleText} · `:'']);
}else if(field.type==='sequence'){
ruleText=(field.options||[]).length
?buildHrFieldOptionsSummary(field.options.join('\n'))
:a.copy_266af79ece;
}
return Object.assign({},field,{
typeLabel:_k?_k.label:field.type,
ruleText
});
});
}
this.setData({
hrProfileTemplateList:(c.list||[]).map((w)=>Object.assign({},w,{

fields:(w.fields||[]).map((field)=>
decorateHrTemplateField(Object.assign({},field,normalizeHrProfileFieldForForm(field)),[],{},[]))
})),
activeHrProfileSnapshot:active,
canManageHrProfileTemplates:c.canManage===true,
canSelectHrProfileTemplate:c.canSelect===true
});
}catch(_){
if(this._pageVisible!==false&&o.isRequestCurrent(this,request))showShortToast(a.copy_e52119b17e);
}finally{
if(o.isRequestCurrent(this,request))this.setLoading('hrProfileTemplates',false);
}
},

startCreateHrProfileTemplate(){
if(this.data.authorizationEnforced&& !this.data.canCreateHrProfileTemplates)return n('forbidden');
if(this.data.showHrTemplateEditor||this.data.loadingMap.saveProfileTemplate)return;
const g=emptyHrProfileTemplateForm();
const B=g.fields.length?[String(g.fields[0].id)]:[];
this._hrTemplateFieldErrors={};
this.setData({
hrProfileTemplateForm:Object.assign({},g,{
editModeHint:editModeHintFor(g.editMode,t),
fields:decorateHrTemplateFields(g.fields,B,{},[])
}),
hrTemplatePreviewId:'',
hrTemplateExpandedFieldIds:B,
hrTemplateExpandedOptionsIds:[],
hrTemplateErrorCount:0,
hrTemplateFormError:'',
showHrTemplateEditor:true
},()=>{
this.markHrTemplateBaseline();
this.focusHrTemplateEditor(true);
});
},

/** 把编辑器顶部或指定字段滚到可见位置。 */
focusHrTemplateEditor(_5i,z){
if(this._pageVisible===false|| !this.data.showHrTemplateEditor)return;
const _3k=this.selectComponent('#hr-template-editor');
if(_3k)_3k.revealField(!_5i&&z?String(z):'');
},

/** 记录“打开时是什么样”，用来判断有没有未保存的修改。 */
markHrTemplateBaseline(){
this._hrTemplateBaseline=hrTemplateFormSignature(this.data.hrProfileTemplateForm);
this.setData({hrTemplateDirty:false});
},

/** 按本次提交的资料项标识定位，不从提示语猜测字段。 */
markHrTemplateServerError(_j,_3l){
const text=String(_j||'').trim();
const fields=this.data.hrProfileTemplateForm.fields||[];
if(!text|| !fields.length)return;
const _3m=_3l&&fields.find(field=>String(field.id)===_3l);
if(!_3m)return;
const z=String(_3m.id);
const C=Object.assign({},this._hrTemplateFieldErrors||{},{[z]:text});
const B=(this.data.hrTemplateExpandedFieldIds||[]).indexOf(z)>=0
?this.data.hrTemplateExpandedFieldIds
:(this.data.hrTemplateExpandedFieldIds||[]).concat(z);
this._hrTemplateFieldErrors=C;
this.setData({
hrTemplateExpandedFieldIds:B,
hrTemplateErrorCount:Object.keys(C).length,
hrTemplateFormError:text,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(fields,B,C,this.data.hrTemplateExpandedOptionsIds||[])
});
this.focusHrTemplateEditor(false,z);
},

/** 只在真正会保存的内容变化时提示“有未保存的修改”。 */
refreshHrTemplateDirty(){
const _3n=hrTemplateFormSignature(this.data.hrProfileTemplateForm)!==this._hrTemplateBaseline;
if(_3n!==this.data.hrTemplateDirty)this.setData({hrTemplateDirty:_3n});
},

/** 每次改动后重算字段派生信息（展开状态、选项摘要、行内提示）。 */
applyHrTemplateFields(fields,C,changes={},_5j){
const B=changes.hrTemplateExpandedFieldIds||this.data.hrTemplateExpandedFieldIds||[];
const _5k=changes.hrTemplateExpandedOptionsIds||this.data.hrTemplateExpandedOptionsIds||[];
const _27=C||this._hrTemplateFieldErrors||{};
this._hrTemplateFieldErrors=_27;
const _3o=decorateHrTemplateFields(fields,B,_27,_5k);
const g=Object.assign({},this.data.hrProfileTemplateForm,{fields});
this.setData(Object.assign({},changes,{
'hrProfileTemplateForm.fields':_3o,
hrTemplateExpandedOptionsIds:_3o.filter(field=>field.optionsExpanded).map(field=>String(field.id)),
hrTemplateErrorCount:Object.keys(_27).length,
hrTemplateDirty:hrTemplateFormSignature(g)!==this._hrTemplateBaseline
}),_5j);
},

editHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canUpdateHrProfileTemplates)return n('forbidden');
if(this.data.showHrTemplateEditor||this.data.loadingMap.saveProfileTemplate)return;
if(!this.data.canManageHrProfileTemplates)return n('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const w=(this.data.hrProfileTemplateList||[]).find((b)=>b.id===id);
if(!w)return;
const _1e=PROFILE_EDIT_MODE_OPTIONS.find((b)=>b.value===w.editMode)||PROFILE_EDIT_MODE_OPTIONS[0];
this._hrTemplateFieldErrors={};
this.setData({
hrProfileTemplateForm:{
id:w.id,
name:w.name||'',
description:w.description||'',
editMode:_1e.value,
editModeLabel:_1e.label,
editModeIndex:PROFILE_EDIT_MODE_OPTIONS.indexOf(_1e),
editModeHint:editModeHintFor(_1e.value,t),
fields:decorateHrTemplateFields(
(w.fields||[]).map((field)=>normalizeHrProfileFieldForForm(field)),[],{},[])
},
hrTemplatePreviewId:id,
hrTemplateExpandedFieldIds:[],
hrTemplateExpandedOptionsIds:[],
hrTemplateErrorCount:0,
hrTemplateFormError:'',
showHrTemplateEditor:true
},()=>{
this.markHrTemplateBaseline();
this.focusHrTemplateEditor();
});
},

cancelHrProfileTemplateEditor(){
if(this.data.loadingMap.saveProfileTemplate)return;
if(!this.data.hrTemplateDirty){
this.closeHrProfileTemplateEditor();
return;
}
const _1f=this.data.hrProfileTemplateForm;
appToast.showModal({
title:t.discardTitle,
content:t.discardMessage,
confirmText:t.discardAction,
cancelText:t.keepEditingAction,
confirmColor:'#ef4444',
success:(c)=>{
if(c.confirm&&this.data.hrProfileTemplateForm===_1f)this.closeHrProfileTemplateEditor();
}
});
},

closeHrProfileTemplateEditor(){
this._hrTemplateBaseline='';
this._hrTemplateFieldErrors={};
this.setData({
showHrTemplateEditor:false,
hrProfileTemplateForm:emptyHrProfileTemplateForm(),
hrTemplateExpandedFieldIds:[],
hrTemplateExpandedOptionsIds:[],
hrTemplateDirty:false,
hrTemplateErrorCount:0,
hrTemplateFormError:'',
hrFieldDragIndex:-1,
hrFieldDragInsertIndex:-1,
hrFieldDragGhostVisible:false
});
},

toggleHrTemplatePreview(e){
const id=String(e.currentTarget.dataset.id||'');
this.setData({hrTemplatePreviewId:this.data.hrTemplatePreviewId===id?'':id});
},

toggleHrTemplateFieldEditor(e){
const z=String(e.currentTarget.dataset.fieldId||'');
if(!z)return;
const current=this.data.hrTemplateExpandedFieldIds||[];
const _1g=current.indexOf(z)<0;
const B=_1g
?current.concat(z)
:current.filter((b)=>b!==z);
this.setData({
hrTemplateExpandedFieldIds:B,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],B,this._hrTemplateFieldErrors,this.data.hrTemplateExpandedOptionsIds||[])
},()=>{
if(_1g)this.focusHrTemplateEditor(false,z);
});
},

/**
     * 编辑器组件把每次操作按动作名回传，这里只做分发：
     * 具体处理仍是原来的方法，避免同一套逻辑在组件和页面里各写一遍。
     */
onHrTemplateEditorAction(e){
const s=e.detail||{};
const currentTarget={dataset:s};
const _b={currentTarget,detail:{value:s.value}};
switch(s.action){
case'template-input':return this.onHrProfileTemplateInput(_b);
case'edit-mode-change':return this.onHrProfileEditModeChange(_b);
case'field-input':return this.onHrProfileFieldInput(_b);
case'field-type-change':return this.onHrProfileFieldTypeChange(_b);
case'field-required-change':return this.onHrProfileFieldRequiredChange(_b);
case'number-rule-change':return this.onHrProfileNumberRuleChange(_b);
case'field-decimal-change':return this.onHrProfileFieldAllowDecimalChange(_b);
case'toggle-field':return this.toggleHrTemplateFieldEditor({currentTarget});
case'move-field':return this.moveHrProfileField({currentTarget});
case'remove-field':return this.removeHrProfileField({currentTarget});
case'remove-option':return this.removeHrProfileOption({currentTarget});
case'dedupe-options':return this.dedupeHrProfileOptions({currentTarget});
case'option-move':return this.moveHrProfileOption(s);
case'option-drop':return this.applyHrOptionDrop(s);
case'option-toggle-expand':return this.toggleHrProfileOptionsExpand(s);
case'add-field':return this.addHrProfileField();
case'import-fields':return this.importTableFields();
case'save':return this.saveHrProfileTemplate();
case'cancel':return this.cancelHrProfileTemplateEditor();
case'field-drop':return this.applyHrFieldDrop(s);
default:return undefined;
}
},

async duplicateHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canCreateHrProfileTemplates)return n('forbidden');
const id=String(e.currentTarget.dataset.id||'');
if(!id)return;
this.setLoading('duplicateHrProfileTemplate',true);
try{
const c=await this.callCloud('duplicateHrProfileTemplateDefinition',{id});
if(c.status!=='success')return showShortToast(a.copy_b433d31323);
await this.loadHrProfileTemplates();
showShortToast(a.copy_cc6172e63c,'success');
}catch(_){
showShortToast(a.copy_b433d31323);
}finally{
this.setLoading('duplicateHrProfileTemplate',false);
}
},

deleteHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canDeleteHrProfileTemplates)return n('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const w=(this.data.hrProfileTemplateList||[]).find((b)=>b.id===id);
if(!w)return;
appToast.showModal({
title:a.copy_f81d32f71f,
content:a.copy_6fae2b39f0,
confirmText:a.copy_7310bccaf5,
confirmColor:'#ef4444',
success:async(_28)=>{
if(!_28.confirm)return;
try{
const c=await this.callCloud('deleteHrProfileTemplateDefinition',{id});
if(c.status!=='success')return showShortToast(a.copy_076bb5d383);
await this.loadHrProfileTemplates();
showShortToast(a.copy_5398fec054,'success');
}catch(_){
showShortToast(a.copy_076bb5d383);
}
}
});
},

async startHrProfileTemplateSwitch(e){
if(!this.data.canSelectHrProfileTemplate)return n('forbidden');
const targetTemplateId=String(e.currentTarget.dataset.id||'');
if(!targetTemplateId)return;
const request=o.beginRequest(this,'hrTemplateSwitchContext');
this.setLoading('hrTemplateSwitch',true);
try{
const c=await this.callCloud('getHrProfileTemplateSwitchContext',{targetTemplateId});
if(this._pageVisible===false|| !o.isRequestCurrent(this,request))return;
if(c.status!=='success')return showShortToast(a.copy_e52119b17e);
const _5l=(c.targetTemplate&&c.targetTemplate.fields)||[];
const K=buildSwitchSources(c.sourceFields||[],_5l,
a.copy_e6b5e03497,(Q)=>localeFormat(a.copy_209c97537d,[Q]));
this.setData({
hrTemplateSwitchVisible:true,
hrTemplateSwitchTarget:Object.assign({},c.targetTemplate,{title:_h.applyTemplateTitle(c.targetTemplate.name)}),
hrTemplateSwitchSources:K,
hrTemplateSwitchToken:'',
hrTemplateSwitchSummary:null
});
}catch(_){
if(this._pageVisible!==false&&o.isRequestCurrent(this,request))showShortToast(a.copy_e52119b17e);
}finally{
if(o.isRequestCurrent(this,request))this.setLoading('hrTemplateSwitch',false);
}
},

closeHrProfileTemplateSwitch(){
o.beginRequest(this,'hrTemplateSwitchContext');
this.setData({
hrTemplateSwitchVisible:false,
hrTemplateSwitchTarget:null,
hrTemplateSwitchSources:[],
hrTemplateSwitchToken:'',
hrTemplateSwitchSummary:null,
hrTemplateSwitchBlockVisible:false,
hrTemplateSwitchBlockReport:null
});
},

closeHrTemplateSwitchBlock(){
this.setData({
hrTemplateSwitchBlockVisible:false,
hrTemplateSwitchBlockReport:null
});
},

onHrTemplateSwitchActionChange(e){
const index=Number(e.currentTarget.dataset.index);
const actionIndex=Number(e.detail.value);
const action=['hide','map','delete'][actionIndex]||'hide';
const K=[...(this.data.hrTemplateSwitchSources||[])];
if(!K[index])return;
const _3p=Number(K[index].recommendedIndex||0);
K[index]=Object.assign({},K[index],{
action,
actionIndex,
moveToNew:action==='map',
markForDelete:action==='delete',
targetTemplateFieldId:action==='map'?K[index].targetOptions[_3p].id:'',
targetIndex:action==='map'?_3p:0
});
this.setData({hrTemplateSwitchSources:K,hrTemplateSwitchToken:'',hrTemplateSwitchSummary:null});
},

onHrTemplateSwitchTargetChange(e){
const index=Number(e.currentTarget.dataset.index);
const targetIndex=Number(e.detail.value);
const K=[...(this.data.hrTemplateSwitchSources||[])];
if(!K[index])return;
const h=K[index].targetOptions[targetIndex]||K[index].targetOptions[0];
K[index]=Object.assign({},K[index],{
targetIndex,
targetTemplateFieldId:h.id||'',
moveToNew:Boolean(h.id),
markForDelete:false,
action:h.id?'map':'hide',
actionIndex:h.id?1:0
});
this.setData({hrTemplateSwitchSources:K,hrTemplateSwitchToken:'',hrTemplateSwitchSummary:null});
},

buildHrTemplateSwitchActions(){
return(this.data.hrTemplateSwitchSources||[]).map((u)=>{
const action=u.markForDelete?'delete':(u.moveToNew?'map':'hide');
return{
sourceSnapshotFieldId:u.id,
action,
targetTemplateFieldId:action==='map'?u.targetTemplateFieldId:''
};
});
},

async previewHrProfileTemplateSwitch(){
const h=this.data.hrTemplateSwitchTarget;
if(!h)return;
const _29=this.buildHrTemplateSwitchActions();
if(_29.some((action)=>action.action==='map'&& !action.targetTemplateFieldId)){
return showShortToast(a.copy_deff18cd29);
}
const _3q=_29
.filter((action)=>action.action==='map')
.map((action)=>action.targetTemplateFieldId);
if(new Set(_3q).size!==_3q.length){
return showShortToast(N.hrTemplateSwitchDuplicateTarget);
}
this.setLoading('previewHrTemplateSwitch',true);
try{
const c=await this.callCloud('previewHrProfileTemplateSwitch',{
targetTemplateId:h.id,
fieldActions:_29
});
if(c.status==='mapping_blocked'){
const _5m=new Map((this.data.hrTemplateSwitchSources||[]).map((u)=>[u.id,u]));
const rows=[];
(c.blockers||[]).forEach((_c)=>{
const u=_5m.get(_c.sourceSnapshotFieldId);
const h=u&&(u.targetOptions||[]).find((b)=>b.id===_c.targetTemplateFieldId);
const fieldLabel=u?u.label:_c.sourceSnapshotFieldId;
const targetLabel=h?h.displayLabel:_c.targetTemplateFieldId;
(_c.invalidItems||[]).forEach((b,_3r)=>{
rows.push(Object.assign(_4t.detail(Object.assign({},_c,b),_3r,validationCopy),{
key:`${_c.sourceSnapshotFieldId}:${_3r}`,
memberName:b.memberName||N.hrTemplateSwitchIncompatibleUnnamedMember,
fieldLabel,
targetLabel,
rawValue:b.rawValue||N.hrTemplateSwitchIncompatibleEmptyValue,
pendingText:b.isPending?N.hrTemplateSwitchIncompatiblePending:''
}));
});
});
this.setData({
hrTemplateSwitchToken:c.switchToken,
hrTemplateSwitchSummary:c.summary,
hrTemplateSwitchBlockVisible:true,
hrTemplateSwitchBlockReport:{
title:N.hrTemplateSwitchIncompatibleReportTitle,
intro:N.hrTemplateSwitchIncompatibleReportDetailIntro,
rows
}
});
return;
}
if(c.status!=='success')return showShortToast(c.message||a.copy_e58fa637eb);
this.setData({hrTemplateSwitchToken:c.switchToken,hrTemplateSwitchSummary:c.summary});
const _l=c.summary||{};
const _y=_l.hasDelete===true;
appToast.showModal({
title:_y?a.copy_97366c6f6d:a.copy_f6076cddc4,
content:localeFormat(a.copy_ea656e2ae7,[_l.mapValueCount||0,_l.hideValueCount||0,_l.deleteValueCount||0,_y?a.copy_0efc367eca:'']),
confirmText:_y?a.copy_27ee30d786:a.copy_a79c2f21ae,
confirmColor:_y?'#ef4444':'#2563eb',
success:(_28)=>{
if(_28.confirm)this.applyHrProfileTemplateSwitch(_y);
}
});
}catch(error){
showShortToast(getErrorText(error,'')||a.hrTemplateSwitchPreviewFailed);
}finally{
this.setLoading('previewHrTemplateSwitch',false);
}
},

async applyHrProfileTemplateSwitch(_5n,_5o){
const h=this.data.hrTemplateSwitchTarget;
if(!h|| !this.data.hrTemplateSwitchToken)return;
this.setLoading('applyHrTemplateSwitch',true);
try{
const c=await this.callCloud('applyHrProfileTemplateSwitch',{
targetTemplateId:h.id,
fieldActions:this.buildHrTemplateSwitchActions(),
switchToken:this.data.hrTemplateSwitchToken,
confirmDelete:_5n===true,
ignoreInvalid:_5o===true
});
if(c.status!=='success'){
showShortToast(c.status==='stale_switch'
?a.copy_7582cffe69
:(c.message||a.copy_c45d6ea9d1));
return;
}
this.closeHrProfileTemplateSwitch();
await Promise.all([this.loadHrProfileTemplates(),this.loadHrProfileAdminData()]);
showShortToast(a.copy_75349a79ee,'success');
}catch(error){
showShortToast(getErrorText(error,'')||a.copy_c45d6ea9d1);
}finally{
this.setLoading('applyHrTemplateSwitch',false);
}
},

async applyHrTemplateSwitchIgnoringInvalid(){
const _l=this.data.hrTemplateSwitchSummary||{};
await this.applyHrProfileTemplateSwitch(_l.hasDelete===true,true);
},

onActiveHrProfileSettingInput(e){
const field=String(e.currentTarget.dataset.field||'');
const active=Object.assign({},this.data.activeHrProfileSnapshot||{});
active[field]=e.detail.value;
this.setData({activeHrProfileSnapshot:active});
},

onActiveHrProfileModeChange(e){
const A=PROFILE_EDIT_MODE_OPTIONS[Number(e.detail.value)]||PROFILE_EDIT_MODE_OPTIONS[0];
this.setData({
'activeHrProfileSnapshot.editMode':A.value,
'activeHrProfileSnapshot.editModeHint':editModeHintFor(A.value,t)
});
},

async saveActiveHrProfileSettings(){
const active=this.data.activeHrProfileSnapshot;
if(!active)return n('unavailable');
this.setLoading('saveActiveHrProfileSettings',true);
try{
const c=await this.callCloud('saveOrgHrProfileTemplateSettings',{
description:active.description||'',
editMode:active.editMode||'direct'
});
if(c.status!=='success')return showShortToast(a.copy_215e3c57da);
await Promise.all([this.loadHrProfileTemplates(),this.loadHrProfileAdminData()]);
showShortToast(a.copy_0aacec2714,'success');
}catch(_){
showShortToast(a.copy_215e3c57da);
}finally{
this.setLoading('saveActiveHrProfileSettings',false);
}
},

syncHrProfileSelection(_6,_5p){
const Z=this.buildHrMemberActionState(_6,_5p);
const selected=new Set(Z.selectedHrMemberIds);
const syncSelected=b=>{
const _3s=selected.has(String(b.id||''));
return _3s=== !!b.selected?b:{...b,selected:_3s};
};
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(syncSelected);
this._hrProfileFilteredRows=_6.map(syncSelected);
return Z;
},

buildHrGovernanceListUpdates(_3t,_5q){
const q=this.data.hrProfileFilters||{};
const _2a=_5q&&(
(q.accountStates||[]).length||(q.bindingStates||[]).length
||(q.keyword&&['all','accountStatus'].includes(q.searchField||'all'))
);

const _5r=_2a
?applyHrProfileFilters(this._hrProfileRawRows,q)
:(this._hrProfileFilteredRows||[]).map(row=>_3t.get(row.id)||row);
const x=this.syncHrProfileSelection(_5r);
const rows=this._hrProfileFilteredRows;
if(_2a&&this.data.hrDirectoryComplete){
x.hrInsightAvailable=hasMemberGroups(rows);
if(this.data.hrInsights)x.hrInsights=buildHrInsights(rows,q,this.data.hrInsights.selection);
}
const _1h=this.data.hrProfileRows||[];
const _3=this.data.hrProfileHasMore?Math.min(_1h.length,rows.length):rows.length;
if(_3<_1h.length){

return Object.assign(x,buildHrProfileRenderState(rows,this.data.hrDirectoryComplete,_3));
}

if(this.data.hrDirectoryComplete){
const _z=buildHrDirectoryBoard(rows);
const _1i=this.data.hrDirectoryBoard;
if(_z&&_1i
?_z.value!==_1i.value||_z.items[0].value!==_1i.items[0].value
:_z!==_1i){
x.hrDirectoryBoard=_z;
}
}
if(_2a&&rows.length!==this.data.hrProfileResultCount){
x.hrProfileVisibleCount=_3;
x.hrProfileResultCount=rows.length;
x.hrProfileResultSummary=buildHrProfileResultSummary(_3,rows.length);
x.hrProfileHasMore=_3<rows.length;
}
for(let index=0;index<_3;index++){
const row=rows[index];
if(!_1h[index]||_1h[index].id!==row.id||_3t.has(row.id)){
x['hrProfileRows['+index+']']=toHrProfileListRow(row);
}
}
return x;
},

refreshHrProfileRows(D,_3u){


this._hrProfileLoadMoreAt=0;
const _3v=this._hrProfileRawRows||[];
const Z=this.syncHrProfileSelection(applyHrProfileFilters(_3v,D));

const x={...Z,...buildHrProfileRenderState(this._hrProfileFilteredRows,this.data.hrDirectoryComplete)};
if(this.data.hrInsights)x.hrInsights=x.hrInsightAvailable
?buildHrInsights(this._hrProfileFilteredRows,D,this.data.hrInsights.selection):null;
if(_3u){
Object.assign(x,_3u,{hrProfileFilters:D});
}else{
const _7=buildHrProfileFilterOptions(_3v);
x.hrProfileFilterOptions=decorateFilterOptions(_7,D);
x.hrProfileActiveFilterChips=buildActiveFilterChips(_7,D);
}
this.setData(x);
},

loadMoreHrProfileRows(){
const now=Date.now();
if(this._hrProfileLoadMoreAt&&now-this._hrProfileLoadMoreAt<_4w)return;
if(!this.data.hrProfileHasMore)return;
const rows=this._hrProfileFilteredRows||[];
const _1j=Math.max(0,Number(this.data.hrProfileVisibleCount)||0);
const end=Math.min(rows.length,_1j+_1w);
if(end<=_1j)return;
this._hrProfileLoadMoreAt=now;
const x={
hrProfileVisibleCount:end,
hrProfileResultCount:rows.length,
hrProfileResultSummary:buildHrProfileResultSummary(end,rows.length),
hrProfileHasMore:end<rows.length
};
rows.slice(_1j,end).map(toHrProfileListRow).forEach((row,index)=>{
x['hrProfileRows['+(_1j+index)+']']=row;
});
this.setData(x);
},

onHrProfileFilterGroupChange(e){
const s=e.detail||{};
const V=e.currentTarget&&e.currentTarget.dataset||{};
const field=String(s.field||V.field||'');
if(!field|| !Array.isArray(this.data.hrProfileFilters[field])|| !Array.isArray(s.value))return;
const _5=s.value.map(String);
const options=this.data.hrProfileFilterOptions[field];

if(Array.isArray(options)){
const _a=new Set(options.map(b=>b.value));
if(_5.some(value=> !_a.has(value)))return;
}
const D=Object.assign({},this.data.hrProfileFilters,{[field]:_5});
if(field==='departments')applyDirectoryDepartmentFilter(D,this.data.hrProfileFilterOptions);
this.setData({hrProfileFilters:D});
this.refreshHrProfileRows(D);
},

onHrProfileSearchFieldChange(e){
const options=this.data.hrProfileFilterOptions.searchFields||[];
const index=Number(e.detail.value)||0;
const D=Object.assign({},this.data.hrProfileFilters,{
searchField:options[index]&&options[index].value||'all'
});
this.refreshHrProfileRows(D,{hrProfileSearchFieldIndex:index});
},

onHrProfileSortChange(e){
const options=this.data.hrProfileFilterOptions.sortModes||[];
const index=Number(e.detail.value)||0;
const D=Object.assign({},this.data.hrProfileFilters,{
sortMode:options[index]&&options[index].value||'name_asc'
});
this.refreshHrProfileRows(D,{hrProfileSortIndex:index});
},

toggleHrProfileAdvancedFilters(){
this.setData({hrProfileAdvancedFiltersVisible:!this.data.hrProfileAdvancedFiltersVisible});
},

clearHrProfileFilterChip(e){
const s=e.detail||{};
const V=e.currentTarget&&e.currentTarget.dataset||{};
const category=String(s.category||V.category||'');
const value=String(s.value||V.value||'');
const current=this.data.hrProfileFilters[category];
if(!Array.isArray(current))return;
const D=Object.assign({},this.data.hrProfileFilters,{
[category]:current.filter((b)=>String(b)!==value)
});
if(category==='departments')applyDirectoryDepartmentFilter(D,this.data.hrProfileFilterOptions);
this.setData({hrProfileFilters:D});
this.refreshHrProfileRows(D);
},

onHrProfileKeywordInput(e){
if(!this._pageVisible|| !this.data.hasPermission||this.data.activeTab!=='hrInfo'||this.data.hrInfoMode!=='profiles')return;
const keyword=e.detail.value;
if(keyword===this.data.hrProfileFilters.keyword)return;

this.refreshHrProfileRows({...this.data.hrProfileFilters,keyword},{});
},

resetHrProfileFilters(){
const D=emptyHrProfileFilters();
this.setData({
hrProfileFilters:D,
hrProfileSearchFieldIndex:0,
hrProfileSortIndex:0
});
this.refreshHrProfileRows(D);
},

exportHrProfiles(){
const rows=this._hrProfileFilteredRows||this.data.hrProfileRows||[];
if(!rows.length){
showShortToast(a.copy_e59729af18);
return;
}

const fields=this.data.hrProfileFields||[];
const I=[
{key:'name',label:a.copy_3c946202ff,groupLabel:a.copy_142861823e,source:'name',checked:true},
{key:'studentId',label:a.copy_cbb853db1b,groupLabel:a.copy_142861823e,source:'studentId',checked:true},
{key:'membershipStatus',label:a.hrExportMembershipStatus,groupLabel:a.copy_142861823e,source:'membershipStatusText',checked:true},
{key:'joinedAt',label:a.hrExportJoinedAt,groupLabel:a.copy_142861823e,source:'joinedAtText',checked:true},
{key:'leftAt',label:a.hrExportLeftAt,groupLabel:a.copy_142861823e,source:'leftAtText',checked:true},
{key:'assignmentNature',label:a.hrAssignmentNature,groupLabel:a.copy_79a04f117c,source:'assignmentNatures',checked:true},
{key:'department',label:a.copy_cb8ac66b1a,groupLabel:a.copy_79a04f117c,source:'department',checked:true},
{key:'identity',label:a.copy_e69d9e7df1,groupLabel:a.copy_79a04f117c,source:'identity',checked:true},
{key:'workGroup',label:a.copy_6cc69fb176,groupLabel:a.copy_79a04f117c,source:'workGroup',checked:true},
{key:'wxBindStatus',label:a.copy_f93247534b,groupLabel:a.copy_142861823e,source:'wxBindStatus',checked:true},
{key:'auditStatus',label:a.copy_e3070392e0,groupLabel:a.copy_142861823e,source:'auditStatus',checked:true},
{key:'selfSubmittedAt',label:N.hrProfileSelfSubmittedAt,groupLabel:a.copy_142861823e,source:'selfSubmittedAtText',checked:true},
{key:'maintainedAt',label:N.hrProfileMaintainedAt,groupLabel:a.copy_142861823e,source:'maintainedAtText',checked:true},
{key:'maintainedBy',label:N.hrProfileMaintainedBy,groupLabel:a.copy_142861823e,source:'maintainedByName',checked:true},
{key:'lastChangedAt',label:N.hrProfileLastChangedAt,groupLabel:a.copy_142861823e,source:'lastChangedAtText',checked:true}
];
const _3w={};
for(let rowIndex=0;rowIndex<rows.length;rowIndex+=1){
const _d=rows[rowIndex].pendingValues||{};
for(let fieldIndex=0;fieldIndex<fields.length;fieldIndex+=1){
const z=fields[fieldIndex].id;
if(_d[z]!==undefined&&String(_d[z]).trim()){
_3w[z]=true;
}
}
}
for(let fieldIndex=0;fieldIndex<fields.length;fieldIndex+=1){
const field=fields[fieldIndex];
I.push({
key:'profile_'+fieldIndex,
label:field.label,
groupLabel:a.copy_9ec66981b8,
source:'profile',
fieldId:field.id,
fieldType:field.type,
checked:true
});
if(_3w[field.id]){
I.push({
key:'pending_'+fieldIndex,
label:field.label+a.copy_5951b5b0a2,
groupLabel:a.copy_ddb6dca5b6,
source:'pending',
fieldId:field.id,
fieldType:field.type,
checked:true
});
}
}

this.setData({
hrProfileExportVisible:true,
hrProfileExportColumns:I,
hrProfileExportSelectedCount:I.length,
hrProfileExportFormat:'xlsx'
});
},

closeHrProfileExport(){
this.setData({
hrProfileExportVisible:false,
hrProfileExportColumns:[],
hrProfileExportSelectedCount:0
});
},

onHrProfileExportColumnChange(e){
const _2b=e.detail.value||[];
const _3x={};
for(let index=0;index<_2b.length;index+=1){
_3x[_2b[index]]=true;
}
const I=(this.data.hrProfileExportColumns||[]).map((y)=>
Object.assign({},y,{checked:!!_3x[y.key]})
);
this.setData({
hrProfileExportColumns:I,
hrProfileExportSelectedCount:_2b.length
});
},

selectAllHrProfileExportColumns(){
const I=(this.data.hrProfileExportColumns||[]).map((y)=>
Object.assign({},y,{checked:true})
);
this.setData({
hrProfileExportColumns:I,
hrProfileExportSelectedCount:I.length
});
},

clearHrProfileExportColumns(){
const I=(this.data.hrProfileExportColumns||[]).map((y)=>
Object.assign({},y,{checked:false})
);
this.setData({
hrProfileExportColumns:I,
hrProfileExportSelectedCount:0
});
},

onHrProfileExportFormatChange(e){
const format=String(e.currentTarget.dataset.format||'');
if(format!=='xlsx'&&format!=='csv')return;
this.setData({hrProfileExportFormat:format});
},

confirmHrProfileExport(){
const I=(this.data.hrProfileExportColumns||[]).filter((y)=>y.checked);
if(!I.length){
showShortToast(a.copy_37795f5bde);
return;
}
const headers=I.map((y)=>({key:y.key,label:y.label}));
const rows=(this._hrProfileFilteredRows||this.data.hrProfileRows||[]).map((b)=>{
const _e={};
for(let index=0;index<I.length;index+=1){
const y=I[index];
const _5s=b.currentValues||{};
const _d=b.pendingValues||{};
if(y.source==='profile'){
const value=_5s[y.fieldId]||'';
_e[y.key]=y.fieldType==='datetime'?formatDateTimeText(value):value;
}else if(y.source==='pending'){
const value=_d[y.fieldId]||'';
_e[y.key]=y.fieldType==='datetime'?formatDateTimeText(value):value;
}else if(y.source==='wxBindStatus'){
const _5t={
bound:a.copy_171e9799a7,
pending_activation:a.copy_1ceaebed03,
unbound:a.copy_ba9b0425fd
};
_e[y.key]=_5t[b.wxBindStatus]||a.copy_1ceaebed03;
}else if(y.source==='auditStatus'){
_e[y.key]=b.auditStatusText||'';
}else if(y.source==='assignmentNatures'){
const _5u={staff:a.hrNatureStaff,liaison:a.hrNatureLiaison,other:a.hrNatureOther};
_e[y.key]=[...new Set((b.assignments||[]).map(H=>
H.assignmentNatureLabel||_5u[H.assignmentNature]||'').filter(Boolean))].join('、');
}else{
_e[y.key]=b[y.source]||'';
}
}
return _e;
});
this.exportHrProfileFile(headers,rows,this.data.hrProfileExportFormat||'xlsx');
},

async exportHrProfileFile(headers,rows,format){
const _5v=this.data.currentOrganizationName||a.copy_2b8b8bf904;
const _2c=_5v+a.copy_e39c036ae6;
this.setLoading('exportHrProfiles',true);
try{
const c=await this.callCloud('buildTableFile',{
format,
headers,
rows,
sheetName:a.copy_64dc3d4fff
});
if(!c||c.status!=='success'|| !c.fileBase64){
showShortToast((c&&c.message)||a.copy_2b61466286);
return;
}
this.setData({hrProfileExportVisible:false});
await saveAndShareFile(c.fileBase64,_2c,c.extension||format);
}catch(error){
showShortToast(a.copy_2b61466286);
}finally{
this.setLoading('exportHrProfiles',false);
}
},

async openHrPersonDetail(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const _5w=this.data.canReadAuthGovernance;
if(!hrId)return n('changed');
if(!this.data.canBrowseHrInfo&& !_5w)return n('forbidden');
const v=this.getHrGovernanceRow(hrId);
if(!this.data.canBrowseHrInfo&& !v)return n('changed');
const _f=Number(this._hrPersonDetailRequestId||0)+1;
this._hrPersonDetailRequestId=_f;
this._correctionTarget=null;
this._hrDetailScrollTop=0;
const _m=v&&v.accountOperations;
const _5x=_m&&_m.revokePassphrase===true&& !_m.read&& !_m.resetPassphrase&& !_m.revokeSession
&&v.membershipStatus!=='left'&&v.personId&&v.accountId
&&v.auth&&typeof v.auth.hasPassphrase==='boolean';
const _5y=_5x?{
personId:v.personId,accountOperations:_m,passphraseSet:v.auth.hasPassphrase,sessions:[],devices:[]
}:null;
if(this.data.membershipAssignmentFormVisible)o.beginRequest(this,'assignmentNature');
const _3y={
...emptyMemberProfiles(),
...emptyCorrection(),
showHrPersonDetail:true,detailHrId:hrId,detailHrGovernance:v,

membershipAssignmentFormVisible:false,membershipAssignmentForm:{},detailScrollTarget:'',
assignmentNatureEditing:false,assignmentNatureBusy:false,assignmentNatureName:'',
personIdentityOrganizations:[],globalAdminIdentities:[],canAddGlobalSuperAdmin:false,
dialogFieldScroll:{...this.data.dialogFieldScroll,member:0},
memberPassphraseSession:Number(this.data.memberPassphraseSession||0)+1,
savingDetailHr:false,detailWritableFieldIds:[],detailCanManagePeople:false,detailCanReviewProfiles:false,
detailHrSecurity:_5y,detailHrSecurityFailed:false,detailHrPassphraseInput:'',
showDetailPassphraseForm:false,detailPassphraseError:''
};

if(!this.data.canBrowseHrInfo){
const _3z=v.membershipStatus==='left';
this.setData({
..._3y,
detailHrProfile:{name:v.name||'',studentId:v.studentId||''},
detailHrValues:{_name:v.name||'',_studentId:v.studentId||''},
detailHrMembershipStatus:visibleMembershipStatus(v.membershipStatus),
detailHrReadOnly:_3z,
detailHrJoinedAtText:formatDetailTime(v.joinedAt,{reviewStatus:v.joinedAtReviewStatus}),
detailHrLeftAtText:formatDetailTime(v.leftAt,{reviewStatus:v.leftAtReviewStatus}),
detailHrHistoricalFields:[],
detailHrReviewHistory:[],
detailHrHasPending:false,
detailHrAuditStatus:'',
detailHrAuditStatusText:'',
loadingDetailHr:false
});
if(!_3z&&this.canLoadHrAccountSecurity(v)){
this.loadDetailHrSecurity(v.personId,_f);
}
return;
}

const request=o.beginRequest(this,'hrPersonDetail');
const obsolete=()=>this._hrPersonDetailRequestId!==_f
||String(this.data.detailHrId||'')!==hrId|| !this.data.showHrPersonDetail
||this._pageVisible===false|| !this.data.canBrowseHrInfo|| !o.isRequestCurrent(this,request);

this.setData({..._3y,loadingDetailHr:true});
const _10=[];
if(!this.data.authorizationEnforced&&(!this.data.departmentList|| !this.data.departmentList.length)){
_10.push(this._ensureDepartmentsLoaded());
}
if(!this.data.authorizationEnforced&&(!this.data.identityList|| !this.data.identityList.length)){
_10.push(this._ensureIdentitiesLoaded());
}
if(!this.data.authorizationEnforced&&(!this.data.workGroupList|| !this.data.workGroupList.length)){
_10.push(this._ensureWorkGroupsLoaded());
}
if(_10.length){
await Promise.all(_10);
}
if(obsolete())return;
if(v&&v.membershipStatus!=='left'&&this.canLoadHrAccountSecurity(v)){
this.loadDetailHrSecurity(v.personId,_f);
}
try{
const c=await this.callCloud('getHrPersonDetail',{hrId});
if(obsolete())return;
if(c.status!=='success'){
appToast.showToast({title:c.message||a.copy_e52119b17e,icon:'none'});
this.setData({showHrPersonDetail:false,loadingDetailHr:false});
return;
}
const J={};
const E=c.profile||{};
const membershipStatus=visibleMembershipStatus(c.membershipStatus||E.membershipStatus);
if(E.name)J._name=E.name;
if(E.studentId)J._studentId=E.studentId;
if(c.values){
Object.keys(c.values).forEach(k=>{J[k]=c.values[k];});
}
const detailHrTemplate=c.template?{
...c.template,
fields:Array.isArray(c.template.fields)
?c.template.fields.map((f)=>{
const field={
id:f.id||'',
writable:this.data.authorizationEnforced?(c.writableFieldIds||[]).includes(f.id):this.data.canManageHrPeople,
label:f.label||'',
type:f.type||'text',
required:f.required===true,
options:Array.isArray(f.options)?f.options:(typeof f.options==='string'?f.options.split('\n').filter(Boolean):[]),
minLength:f.minLength,
maxLength:f.maxLength,
numberRule:f.numberRule||'',
allowDecimal:f.allowDecimal!==false,
minDigits:f.minDigits,
maxDigits:f.maxDigits,
minValue:f.minValue,
maxValue:f.maxValue,

hint:String(f.hint||'')
};
field.hintText=buildFieldHint(field);
return field;
})
:[]
}:null;
const _d=c.pendingValues||{};
const fields=detailHrTemplate&&detailHrTemplate.fields||[];
const _40=new Map(fields.map(field=>[field.id,field.type]));
const _5z=_19.buildProfileComparisonRows(
fields,
J,
_d,
this.data.localeCopy.hrProfileNoValue
).map((row)=>Object.assign({},row,{
effectiveValue:P.formatHrProfileValue(_40.get(row.id),row.effectiveValue),
pendingValue:P.formatHrProfileValue(_40.get(row.id),row.pendingValue)
}));


const detailFieldValues={};
const detailFieldDates={};
const detailFieldDateTexts={};
const detailFieldDateTimes={};
if(detailHrTemplate&&detailHrTemplate.fields.length){
detailHrTemplate.fields.forEach((field)=>{
if(field.type==='sequence'){
const options=Array.isArray(field.options)?field.options:[];
const current=J[field.id]==null?'':String(J[field.id]);
let L=0;
for(let i=0;i<options.length;i+=1){
if(String(options[i])===current){L=i;break;}
}
detailFieldValues[field.id]=L;
}else if(field.type==='date'){
detailFieldDates[field.id]=toDatePickerValue(J[field.id]);
detailFieldDateTexts[field.id]=formatDateTextOnly(J[field.id]||'');
}else if(field.type==='datetime'){

const _g=normalizeDateTimeInstant(J[field.id]);
detailFieldDateTimes[field.id]={
date:formatDateTimePickerDate(_g),
time:formatDateTimePickerTime(_g),
text:formatDateTimeText(_g)
};
}
});
}
this.setData({
detailHrProfile:E,
detailWritableFieldIds:Array.isArray(c.writableFieldIds)?c.writableFieldIds:[],
detailCanManagePeople:this.data.authorizationEnforced?(c.writableFieldIds||[]).length>0:this.data.canManageHrPeople,
detailCanReviewProfiles:this.data.authorizationEnforced?c.canReviewProfiles===true:this.data.canReviewHrProfile,
detailHrMembershipStatus:membershipStatus,
detailHrReadOnly:membershipStatus==='left',
detailHrJoinedAtText:formatDetailTime(c.joinedAt||E.joinedAt,{
reviewStatus:c.joinedAt?c.joinedAtReviewStatus:E.joinedAtReviewStatus
}),
detailHrLeftAtText:formatDetailTime(c.leftAt||E.leftAt,{
reviewStatus:c.leftAt?c.leftAtReviewStatus:E.leftAtReviewStatus
}),
detailHrTemplate,
detailHrHistoricalFields:[],
detailHrReviewHistory:buildProfileReviewHistory(c.reviewHistory),
detailHrValues:J,
detailFieldValues,
detailFieldDates,
detailFieldDateTexts,
detailFieldDateTimes,
detailHrPendingValues:_d,
detailHrComparisonRows:_5z,
detailHrAuditStatus:P.getHrProfileReviewStatus(c),
detailHrAuditStatusText:describeProfile(c,homeCopy).statusText,
detailHrRejectionReason:c.rejectionReason||'',
detailHrSelfSubmittedText:formatDetailTime(c.selfSubmittedAt,{
reviewStatus:c.selfSubmittedAtReviewStatus
}),

detailHrMaintainedText:[
formatDetailTime(c.maintainedAt,{reviewStatus:c.maintainedAtReviewStatus}),
String(c.maintainedByName||'')
].filter(Boolean).join(' · '),
detailHrLastChangedText:formatDetailTime(c.lastChangedAt,{
reviewStatus:c.lastChangedAtReviewStatus
}),
detailHrHasPending:!!c.hasPending,
loadingDetailHr:false
});
if(this.data.isSuperAdmin)this.loadPersonOrgProfiles();
await this.loadPersonIdentities(hrId,_f);
}catch(err){
if(obsolete())return;
appToast.showToast({title:a.copy_94b36657df,icon:'none'});
this.setData({showHrPersonDetail:false,loadingDetailHr:false});
}
},

async loadPersonIdentities(hrId,_f){
const _2d=String(hrId||this.data.detailHrId||'');
const _60=Number(_f||this._hrPersonDetailRequestId||0);
if(!_2d|| !this.data.showHrPersonDetail)return;
const request=o.beginRequest(this,'hrPersonIdentities');
const current=()=>Number(this._hrPersonDetailRequestId||0)===_60
&&String(this.data.detailHrId||'')===_2d&&this.data.showHrPersonDetail
&&this._pageVisible!==false&&o.isRequestCurrent(this,request);
try{
const c=await this.callCloud('listPersonIdentities',{
hrId:_2d
});
if(!current())return;
if(c.status!=='success'){
appToast.showToast({title:c.message||a.copy_c24b3e04d9,icon:'none'});
return;
}
const _41=_19.normalizeAssignments(
c.organizations||[],this.data.localeCopy.hrNoPosition,
this.data.authorizationEnforced,c.person&&c.person.name
);
const g=this.data.membershipAssignmentForm;
const _23=this.data.membershipAssignmentFormVisible
?assignmentEditorChoices(this.data,_41.find(row=>row.organizationId===g.organizationId),g):{};
this.setData({
..._23,
personIdentityOrganizations:_41,
globalAdminIdentities:c.globalAdminIdentities||[],
identityManagementOrganizationId:c.managementOrganizationId||'',
canAddGlobalSuperAdmin:c.canAddGlobalSuperAdmin===true
});
}catch(error){
if(!current())return;
appToast.showToast({title:a.copy_c24b3e04d9,icon:'none'});
}
},

async loadMembershipAssignments(hrId){
return this.loadPersonIdentities(hrId);
},

startCreateMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const _n=Number(e&&e.currentTarget&&e.currentTarget.dataset.orgIndex);
const m=(this.data.personIdentityOrganizations||[])[Number.isFinite(_n)?_n:0];
if(!m|| !m.canEditAssignments|| !m.canAddAssignment)return n('changed');
if(this.data.savingDetailHr||this.data.assignmentNatureBusy)return;
this._assignmentReturnTop=this._hrDetailScrollTop||0;
this.setData({
membershipAssignmentFormVisible:true,
...assignmentEditorChoices(this.data,m,{
id:'',assignmentKind:'',departmentId:'',identityId:'',workGroupId:'',
organizationId:m.organizationId,hrId:m.hrId
})
},()=>{this._scrollHrDetailTo('hr-assignment-editor');this.loadAssignmentNaturePermission();});
},

editMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const _n=Number(e.currentTarget.dataset.orgIndex);
const _61=Number(e.currentTarget.dataset.assignmentIndex);
const m=(this.data.personIdentityOrganizations||[])[_n];
const b=m&&(m.assignments||[])[_61];
if(!m|| !m.canEditAssignments|| !b|| !b.canEdit)return n('changed');
if(this.data.savingDetailHr||this.data.assignmentNatureBusy)return;
this._assignmentReturnTop=this._hrDetailScrollTop||0;
this.setData({
membershipAssignmentFormVisible:true,
...assignmentEditorChoices(this.data,m,{
...b,writable:assignmentFields(b,this.data.authorizationEnforced),
identityId:b.identityCategoryId||b.identityId||'',
identity:b.identityCategoryName||b.identity||'',
organizationId:m.organizationId,hrId:m.hrId
})
},()=>{this._scrollHrDetailTo('hr-assignment-editor');this.loadAssignmentNaturePermission();});
},

async loadAssignmentNaturePermission(){
const request=o.beginRequest(this,'assignmentNature');
this.setData({assignmentNatureCanCreate:false,assignmentNatureEditing:false,assignmentNatureName:'',assignmentNatureSavedId:'',assignmentNatureBusy:false,assignmentNatureNotice:''});
if(String(this.data.membershipAssignmentForm.organizationId)!==o.getSnapshot().orgId)return;
const g=this.data.membershipAssignmentForm;
if(g.id&&(!g.writable.nature||(g.identityId&& !g.writable.identity)))return;
try{
const c=await this.callCloud('listAssignmentNatures',{});
if(o.isRequestCurrent(this,request)&&this.data.membershipAssignmentFormVisible)this.setData({assignmentNatureCanCreate:c.status==='success'&&c.canCreate===true});
}catch(_){}
},

editInlineAssignmentNature(){
if(!this.data.assignmentNatureCanCreate||this.data.assignmentNatureBusy)return;
this.setData({assignmentNatureEditing:!this.data.assignmentNatureEditing,assignmentNatureName:'',assignmentNatureNotice:'',assignmentNatureSavedId:''});
},

inputInlineAssignmentNature(e){if(this.data.membershipAssignmentFormVisible&&this.data.assignmentNatureEditing&& !this.data.assignmentNatureBusy&& !this.data.assignmentNatureSavedId)this.setData({assignmentNatureName:e.detail.value});},

async saveInlineAssignmentNature(){
if(this.data.assignmentNatureBusy|| !this.data.membershipAssignmentFormVisible)return;
const g=this.data.membershipAssignmentForm;
if(String(g.organizationId)!==o.getSnapshot().orgId)return;
if(!this.data.assignmentNatureCanCreate)return n('forbidden');
if(!String(this.data.assignmentNatureName||'').trim())return n('natureName');
const request=o.beginRequest(this,'assignmentNature');
const current=()=>o.isRequestCurrent(this,request)&&this.data.membershipAssignmentFormVisible;
this.setData({assignmentNatureBusy:true,assignmentNatureNotice:''});
try{
let id=this.data.assignmentNatureSavedId;
if(!id){
const _11=await this.callCloud('saveAssignmentNature',{name:this.data.assignmentNatureName.trim()});
if(!current())return;
if(_11.status!=='success'|| !_11.nature|| !_11.nature.id)throw _11;
id=_11.nature.id;
this.setData({assignmentNatureSavedId:id});
}
const _2e=await this.callCloud('listPersonIdentities',{hrId:g.hrId||this.data.detailHrId});
if(!current())return;
if(_2e.status!=='success')throw _2e;
const m=(_2e.organizations||[]).find(b=>b.organizationId===g.organizationId);
const _t=m&&m.dictionaries&&m.dictionaries.assignmentNatures||[];
const index=_t.findIndex(b=>b.id===id);
if(index<0)throw createLocalError(N.chooseAssignmentNature);
this.setData({
...assignmentEditorChoices(this.data,m,{
...this.data.membershipAssignmentForm,assignmentKind:id,identityId:'',identity:''
}),
personIdentityOrganizations:(this.data.personIdentityOrganizations||[]).map(b=>b.organizationId===g.organizationId?Object.assign({},b,{dictionaries:m.dictionaries}):b),
assignmentNatureEditing:false,assignmentNatureSavedId:'',assignmentNatureName:''});
}catch(error){if(current())this.setData({assignmentNatureNotice:getErrorText(error,a.copy_215e3c57da)});}
finally{if(current())this.setData({assignmentNatureBusy:false});}
},

onHrMemberBodyScroll(e){
this._hrDetailScrollTop=Math.max(0,Number(e.detail.scrollTop)||0);
},

cancelMembershipAssignmentEdit(){
if(this.data.assignmentNatureBusy|| !this.data.membershipAssignmentFormVisible)return;
o.beginRequest(this,'assignmentNature');
const top=this._assignmentReturnTop||0;
const _42=this.data.dialogFieldScroll||{};
this.setData({
dialogFieldScroll:{..._42,member:_42.member===top?top+0.1:top},
membershipAssignmentFormVisible:false,
assignmentNatureEditing:false,assignmentNatureCanCreate:false,assignmentNatureSavedId:'',
membershipAssignmentForm:{},
assignmentDepartmentOptions:[],
assignmentIdentityOptions:[],
assignmentWorkGroupOptions:[],
detailScrollTarget:''
});
},

_scrollHrDetailTo(h){
const _2f=this.data.assignmentPickerSession;
this.setData({detailScrollTarget:''},()=>{
wx.nextTick(()=>{
if(this.data.membershipAssignmentFormVisible&&this.data.assignmentPickerSession===_2f)this.setData({detailScrollTarget:h});
});
});
},

onMembershipAssignmentInput(e){
if(this.data.detailHrReadOnly)return;
const field=String(e.currentTarget.dataset.field||'');
this.setData({['membershipAssignmentForm.'+field]:e.detail.value});
},

onMembershipAssignmentKindChange(e){
if(this.data.detailHrReadOnly)return;
const g=this.data.membershipAssignmentForm;
if(g.id&& !g.writable.nature)return n('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _1k=(this.data.assignmentKindValues||[])[index];
if(!_1k||_1k===g.assignmentKind)return;
const m=(this.data.personIdentityOrganizations||[]).find(b=>b.organizationId===g.organizationId);
const{options,index:selected,notice,placeholder}=assignmentIdentityChoices(m,_1k,g.identityId);
if(g.id&&selected<0&&g.identityId&& !g.writable.identity)return n('forbidden');
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
'membershipAssignmentForm.assignmentKindIndex':index,
'membershipAssignmentForm.assignmentKind':_1k,
'membershipAssignmentForm.identityId':selected<0?'':g.identityId,
'membershipAssignmentForm.identity':selected<0?'':g.identity,
assignmentIdentityOptions:options,assignmentIdentityIndex:Math.max(0,selected),
'membershipAssignmentForm.identityPlaceholder':placeholder,
'membershipAssignmentForm.identityNotice':notice
});
},

onMembershipAssignmentDepartmentChange(e){
if(this.data.detailHrReadOnly)return;
const g=this.data.membershipAssignmentForm;
if(g.id&& !g.writable.department)return n('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _12=(this.data.assignmentDepartmentOptions||[])[index];
if(!_12||String(_12.id)===String(g.departmentId))return;
const m=(this.data.personIdentityOrganizations||[]).find((b)=>(
String(b.organizationId)===String(this.data.membershipAssignmentForm.organizationId)
));
const _62=assignmentWorkGroupChoices(m,_12.id);
if(g.id&&g.workGroupId&& !g.writable.workGroup)return n('forbidden');
this.setData({
assignmentDepartmentIndex:index,
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentWorkGroupIndex:0,
assignmentWorkGroupOptions:_62,
'membershipAssignmentForm.departmentId':_12.id||'',
'membershipAssignmentForm.department':_12.name||'',
'membershipAssignmentForm.workGroupNotice':'',
'membershipAssignmentForm.workGroupId':'',
'membershipAssignmentForm.workGroup':''
});
},

onMembershipAssignmentIdentityChange(e){
if(this.data.detailHrReadOnly)return;
const g=this.data.membershipAssignmentForm;
if(g.id&& !g.writable.identity)return n('forbidden');
const index=assignmentPickerIndex(this.data,e);
const Y=(this.data.assignmentIdentityOptions||[])[index];
if(!Y||Y.id===g.identityId)return;
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentIdentityIndex:index,
'membershipAssignmentForm.identityNotice':'',
'membershipAssignmentForm.identityId':Y.id||'',
'membershipAssignmentForm.identity':Y.name||''
});
},

onMembershipAssignmentWorkGroupChange(e){
if(this.data.detailHrReadOnly)return;
const g=this.data.membershipAssignmentForm;
if(g.id&& !g.writable.workGroup)return n('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _1l=(this.data.assignmentWorkGroupOptions||[])[index];
if(!_1l|| !g.workGroupNotice&&_1l.id===g.workGroupId)return;
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentWorkGroupIndex:index,
'membershipAssignmentForm.workGroupNotice':'',
'membershipAssignmentForm.workGroupId':_1l.id||'',
'membershipAssignmentForm.workGroup':_1l.name||''
});
},

async saveMembershipAssignment(){
if(this.data.detailHrReadOnly)return n('unavailable');
if(!this.data.membershipAssignmentFormVisible||(this.data.loadingMap||{}).saveMembershipAssignment
||this.data.assignmentNatureBusy||this.data.assignmentNatureEditing)return;
const g=this.data.membershipAssignmentForm||{};
const h=assignmentTarget(this.data,g.organizationId,g.id);
if(!h|| !(g.id?h.canEdit:h.canAddAssignment))return n('changed');
if(g.id){
const fields=assignmentFields(h,this.data.authorizationEnforced);
if((!fields.nature&&g.assignmentKind!==h.assignmentKind)
||(!fields.department&&g.departmentId!==h.departmentId)
||(!fields.identity&&g.identityId!==(h.identityCategoryId||h.identityId||''))
||(!fields.workGroup&&(g.workGroupId||'')!==(h.workGroupId||'')))return n('forbidden');
}
const m=(this.data.personIdentityOrganizations||[]).find(row=>row.organizationId===g.organizationId);
if(!this.data.showHrPersonDetail|| !m
||String(m.hrId||this.data.detailHrId)!==String(g.hrId||this.data.detailHrId))return n('changed');
if(assignmentGroupMoved(m,g)&&(!g.id||assignmentFields(h,this.data.authorizationEnforced).workGroup))return n('changed');
const _8=assignmentIdentityChoices(m,g.assignmentKind,g.identityId).notice
||(!g.departmentId&& !g.identityId?a.copy_2550a901e4
:!g.departmentId?_h.copy_eada426deb:!g.identityId?_h.copy_d1856227b6:'');
if(_8){
appToast.showModal({content:_8,showCancel:false});
return;
}
const _2f=this.data.assignmentPickerSession;
const _1m=this._hrPersonDetailRequestId;
const hrId=this.data.detailHrId;
const sameDetail=()=>this.data.showHrPersonDetail&&this.data.detailHrId===hrId&&this._hrPersonDetailRequestId===_1m;
this.setLoading('saveMembershipAssignment',true);
try{
const c=await this.callCloud('saveMembershipAssignment',{
id:g.id||'',
assignmentKind:g.assignmentKind||'',
departmentId:g.departmentId,
identityId:g.identityId,
workGroupId:g.workGroupId||'',
hrId:g.hrId||this.data.detailHrId,
organizationId:g.organizationId
});
if(c.status!=='success'){
appToast.showToast({title:c.message||a.copy_215e3c57da,icon:'none'});
return;
}

if(sameDetail()){
if(this.data.membershipAssignmentFormVisible&&_2f===this.data.assignmentPickerSession)this.cancelMembershipAssignmentEdit();
await this.loadPersonIdentities(hrId,_1m);
}
this.loadHrProfileAdminData();
appToast.showToast({title:a.copy_735e0a8bcf,icon:'success'});
}catch(error){
appToast.showToast({title:a.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('saveMembershipAssignment',false);
}
},

deleteMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const id=String(e.currentTarget.dataset.id||'');
const organizationId=String(e.currentTarget.dataset.organizationId||'');
const h=id&&assignmentTarget(this.data,organizationId,id);
if(!h|| !h.canDelete)return n('changed');
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:a.copy_bc04d9e2e3,
identityActionConfirmText:a.copy_3e8d61586a,
identityActionConfirmAction:{type:'deleteAssignment',id,organizationId}
});
},

async addPersonAdminIdentity(e){
if(this.data.detailHrReadOnly)return;
const _n=Number(e.currentTarget.dataset.orgIndex);
const m=(this.data.personIdentityOrganizations||[])[_n];
if(!m|| !m.canAddAdmin)return n('changed');
await this._savePersonAdminIdentity({
organizationId:m.organizationId,
hrId:m.hrId,
adminLevel:'admin'
});
},

addPersonSuperAdmin(){
if(this.data.detailHrReadOnly)return;
const m=(this.data.personIdentityOrganizations||[])[0];
if(!m|| !this.data.canAddGlobalSuperAdmin|| !this.data.identityManagementOrganizationId)return n('forbidden');
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:a.copy_8ca66f00b4,
identityActionConfirmText:a.copy_6dbeb580ce,
identityActionConfirmAction:{
type:'addSuperAdmin',
organizationId:this.data.identityManagementOrganizationId,
hrId:m.hrId
}
});
},

removePersonAdminIdentity(e){
if(this.data.detailHrReadOnly)return;
const id=String(e.currentTarget.dataset.id||'');
const organizationId=String(e.currentTarget.dataset.organizationId||'');
const _63=String(e.currentTarget.dataset.level||'admin');
if(!id)return;
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:_63==='super_admin'?a.copy_564cc6648b:a.copy_8da6e35182,
identityActionConfirmText:a.copy_860f24df0a,
identityActionConfirmAction:{type:'deleteAdmin',id,organizationId}
});
},

async _savePersonAdminIdentity(l){
if(this.data.detailHrReadOnly)return n('unavailable');
this.setLoading('savePersonAdminIdentity',true);
try{
const E=this.data.detailHrProfile||{};
const c=await this.callCloud('saveAdmin',{
organizationId:l.organizationId,
hrId:l.hrId,
name:E.name||'',
studentId:E.studentId||'',
adminLevel:l.adminLevel
});
if(c.status!=='success'){
appToast.showToast({title:c.message||a.copy_215e3c57da,icon:'none'});
return;
}
await this.loadPersonIdentities();
appToast.showToast({title:a.copy_0a6ad98837,icon:'success'});
}catch(error){
appToast.showToast({title:a.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('savePersonAdminIdentity',false);
}
},

closeIdentityActionConfirm(){
this.setData({
identityActionConfirmVisible:false,
identityActionConfirmAction:null
});
},

async confirmIdentityAction(){
const action=this.data.identityActionConfirmAction;
if(!action)return;
if(this.data.detailHrReadOnly)return n('unavailable');
this.closeIdentityActionConfirm();
if(action.type==='deleteAssignment'){
const h=action.id&&assignmentTarget(this.data,action.organizationId,action.id);
if(!h|| !h.canDelete)return n('changed');
}
if(action.type==='addSuperAdmin'){
await this._savePersonAdminIdentity({
organizationId:action.organizationId,
hrId:action.hrId,
adminLevel:'super_admin'
});
return;
}
try{
const c=action.type==='deleteAssignment'
?await this.callCloud('deleteMembershipAssignment',{
id:action.id,
organizationId:action.organizationId
})
:await this.callCloud('deleteAdmin',{
id:action.id,
organizationId:action.organizationId
});
if(c.status!=='success'){
appToast.showToast({title:c.message||a.copy_076bb5d383,icon:'none'});
return;
}
await this.loadPersonIdentities();
this.loadHrProfileAdminData();
appToast.showToast({title:a.copy_5398fec054,icon:'success'});
}catch(error){
appToast.showToast({title:a.copy_076bb5d383,icon:'none'});
}
},

closeHrPersonDetail(){
if(this.data.assignmentNatureBusy)return;
if(this.releaseMemberDetailInput)this.releaseMemberDetailInput();
o.beginRequest(this,'assignmentNature');
this._hrPersonDetailRequestId=Number(this._hrPersonDetailRequestId||0)+1;
this._correctionTarget=null;
this._hrPermanentDeletionPreviewSeq=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this.setData({
...emptyMemberProfiles(),
showHrPersonDetail:false,
loadingDetailHr:false,
detailHrId:'',
detailHrGovernance:null,
detailHrSecurity:null,
detailHrPassphraseInput:'',
showDetailPassphraseForm:false,
detailWorkGroupOptions:[],
detailDepartmentValue:0,
detailIdentityValue:0,
detailWorkGroupValue:0,
detailFieldValues:{},
detailFieldDates:{},
detailFieldDateTexts:{},
detailFieldDateTimes:{},
membershipAssignmentList:[],
personIdentityOrganizations:[],
globalAdminIdentities:[],
identityManagementOrganizationId:'',
canAddGlobalSuperAdmin:false,
membershipAssignmentFormVisible:false,
membershipAssignmentForm:{},
assignmentDepartmentOptions:[],
assignmentIdentityOptions:[],
detailScrollTarget:'',
detailHrComparisonRows:[],
detailHrHistoricalFields:[],
detailHrReviewHistory:[],
detailHrJoinedAtText:'',
detailHrLeftAtText:'',
hrPermanentDeletionVisible:false,
hrPermanentDeletionPreview:null,
hrPermanentDeletionTarget:null,
hrPermanentDeletionResult:null,
hrPermanentDeletionCleanupAccepted:false,
hrPermanentDeletionConfirmation:'',
hrPermanentDeletionLoading:false,
profileRejectVisible:false,
profileRejectHrId:'',
profileRejectStudentId:'',
profileRejectReason:'',
savingDetailHr:false,
...emptyCorrection()
});
},

onDetailBasicFieldInput(e){
if(!this.data.canGlobalAccountManage||this.data.detailHrReadOnly)return n('forbidden');
if(staleMemberField(this,e))return;
const field=String(e.currentTarget.dataset.field||'');
this.setData({['detailHrValues.'+field]:e.detail.value});
},

onDetailProfileFieldInput(e){
if(staleMemberField(this,e))return;
if(this.data.detailHrReadOnly)return n('unavailable');
const field=String(e.currentTarget.dataset.field||'');
const _64=this.data.authorizationEnforced
?this.data.detailCanManagePeople&&(this.data.detailWritableFieldIds||[]).includes(field)
:this.data.canManageHrPeople;
if(!_64)return n('forbidden');
let value=e.detail.value;



const w=this.data.detailHrTemplate;
let _2g= -1;
let _43=false;
let _44=false;
if(w&&w.fields){
const _4=w.fields.find(function(f){return String(f.id)===field;});
if(_4&&_4.type==='sequence'&&Array.isArray(_4.options)){
const idx=Number(value);
if(!isNaN(idx)&&idx>=0&&idx<_4.options.length){
value=_4.options[idx];
_2g=idx;
}
}
if(_4&&_4.type==='date'){
_43=true;
}
if(_4&&_4.type==='datetime'){
_44=true;
}
}

const x={['detailHrValues.'+field]:value};
if(_2g>=0){
x['detailFieldValues.'+field]=_2g;
}
if(_43){
x['detailFieldDates.'+field]=toDatePickerValue(value);
x['detailFieldDateTexts.'+field]=formatDateTextOnly(value);
}
if(_44){

const _45=String(e.currentTarget.dataset.part||'');
const current=this.data.detailFieldDateTimes&&this.data.detailFieldDateTimes[field]||{};
const _1n=_45==='date'?value:(current.date||'');
const _2h=_45==='time'?value:(current.time||'00:00');

if(current.date===_1n&&current.time===_2h)return;
const _g=_1n?pickerToUtcIso(_1n,_2h||'00:00'):'';
x['detailFieldDateTimes.'+field]={
date:_1n,
time:_2h||'00:00',
text:_g?formatDateTimeText(_g):''
};
x['detailHrValues.'+field]=_g||this.data.detailHrValues[field]||'';
}
this.setData(x);
},

async saveHrPersonDetail(){
if(this.data.membershipAssignmentFormVisible||this.data.personCorrectionVisible||this.data.showHrPersonDetail===false)return;
if(this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible)return;
if(this.data.savingDetailHr||this.data.authActionLoadingKey||this.data.authMemberConfirmVisible)return;
if(this.data.detailHrReadOnly)return n('unavailable');
if(!(this.data.authorizationEnforced?this.data.detailCanManagePeople:this.data.canManageHrPeople))return n('forbidden');
if(this.data.showDetailPassphraseForm&&this.data.detailHrPassphraseInput){
return this.showMemberPassphraseNotice(_1v.passphraseDraftHelp,_1v.passphraseDraftTitle);
}
const J=this.data.detailHrValues||{};
const hrId=this.data.detailHrId;
if(!hrId)return n('unavailable');

const name=(J._name||'').trim();
const studentId=(J._studentId||'').trim();

if(!this.data.authorizationEnforced&&(!name|| !studentId)){
appToast.showToast({title:a.copy_e6f89839f1,icon:'none'});
return;
}

const profileValues={};
Object.keys(J).forEach(k=>{
if(!k.startsWith('_')&&(!this.data.authorizationEnforced||(this.data.detailWritableFieldIds||[]).includes(k))){
profileValues[k]=J[k];
}
});

const w=this.data.detailHrTemplate;
if(w&&Array.isArray(w.fields)){
for(let i=0;i<w.fields.length;i+=1){
const field=w.fields[i];
if(this.data.authorizationEnforced&& !(this.data.detailWritableFieldIds||[]).includes(field.id))continue;
const _2i=field.type==='datetime'&&(this.data.detailFieldDateTimes||{})[field.id];
if(_2i&&_2i.time&& !_2i.date){
appToast.showToast({title:homeFormat.missingProfileDate(field.label),icon:'none'});
return;
}
const _46=validateProfileField(field,profileValues[field.id]);
if(_46){
appToast.showToast({title:_46,icon:'none'});
return;
}
}
}

if(_19.hasBasicIdentityChange(this.data.detailHrProfile,J)){
if(!this.data.canGlobalAccountManage)return n('forbidden');
const request=o.beginRequest(this,'hrPersonCorrection');
const organizationId=request.snapshot.orgId||this.data.currentOrganizationId||'';

const h={request,organizationId,hrId,detailId:this._hrPersonDetailRequestId};
this._correctionTarget=h;
this.setData({savingDetailHr:true});
try{
const _o=await this.callCloud('previewPersonIdentityCorrection',{
hrId,organizationId,name,studentId
});
if(!correctionCurrent(this,h))return;
if(!canCorrect(this.data))return n('forbidden');
if(!_o||_o.status!=='success'|| !_o.preview){
appToast.showToast({
title:_o&&_o.message||a.personCorrectionPreviewFailed,
icon:'none'
});
return;
}
this.setData({
personCorrectionVisible:true,
personCorrectionSession:Number(this.data.personCorrectionSession||0)+1,
personCorrectionPreview:_19.decorateCorrectionPreview(_o.preview,{
active:this.data.localeCopy.hrMembershipActive,
left:this.data.localeCopy.hrMembershipLeft,
merged:this.data.localeCopy.hrMembershipMerged,
account:{
verified:this.data.localeCopy.hrAccountVerified,
frozen:this.data.localeCopy.hrAccountFrozen,
recovery_required:this.data.localeCopy.hrAccountRecoveryRequired,
unbound:this.data.localeCopy.hrAccountUnbound
}
}),
personCorrectionConfirmed:false,
personCorrectionProfileValues:profileValues
});
}catch(error){
if(correctionCurrent(this,h))appToast.showToast({title:a.personCorrectionPreviewFailed,icon:'none'});
}finally{
if(correctionCurrent(this,h)){
if(!this.data.personCorrectionVisible)this._correctionTarget=null;
this.setData({savingDetailHr:false});
}
}
return;
}

await this._saveHrPersonProfile(this.data.authorizationEnforced?{hrId,profileValues}:{hrId,name,studentId,profileValues});
},

async _saveHrPersonProfile(_13){
const request=o.beginRequest(this,'hrPersonProfileSave');
const _1m=this._hrPersonDetailRequestId;
const current=()=>o.isRequestCurrent(this,request)&&this.data.showHrPersonDetail
&&this._hrPersonDetailRequestId===_1m&&this.data.detailHrId===_13.hrId;
this.setData({savingDetailHr:true});
try{
const c=await this.callCloud('saveHrPersonFull',_13);
if(!current())return;
if(!c||c.status!=='success'){
appToast.showToast({title:memberSaveError(c),icon:'none'});
return;
}
appToast.showToast({title:_1v.memberProfileSaved,icon:'success'});
this.closeHrPersonDetail();
this.loadHrProfileAdminData();
this.loadHrList();
}catch(err){
if(current())appToast.showToast({title:memberSaveError(err),icon:'none'});
}finally{
if(current())this.setData({savingDetailHr:false});
}
},

async _saveCorrectionProfileBeforeMerge(p){
const h=this._correctionTarget;
if(!correctionCurrent(this,h))return false;
const profileValues=this.data.personCorrectionProfileValues||{};
if(!Object.keys(profileValues).length)return true;
const current=p&&p.current||{};
const E=this.data.detailHrProfile||{};
try{
const c=await this.callCloud('saveHrPersonFull',{
hrId:h.hrId,
name:current.name||E.name||'',
studentId:current.studentId||E.studentId||'',
profileValues
});
if(!correctionCurrent(this,h))return false;
if(!c||c.status!=='success'){
appToast.showToast({title:memberSaveError(c),icon:'none'});
return false;
}
return true;
}catch(error){
if(correctionCurrent(this,h))appToast.showToast({title:memberSaveError(error),icon:'none'});
return false;
}
},

closePersonCorrection(e){
if(oldCorrectionEvent(this.data,e)||this.data.savingDetailHr)return;
this._correctionTarget=null;
this.setData(emptyCorrection());
},

onPersonCorrectionConfirmChange(e){
if(oldCorrectionEvent(this.data,e)|| !this.data.personCorrectionVisible||this.data.savingDetailHr)return;
this.setData({personCorrectionConfirmed:Array.isArray(e.detail.value)&&e.detail.value.length>0});
},

async confirmPersonCorrection(e){
if(oldCorrectionEvent(this.data,e))return;
const p=this.data.personCorrectionPreview;
if(p&& !canCorrect(this.data))return n('forbidden');
const h=this._correctionTarget;
if(!this.data.personCorrectionVisible|| !correctionCurrent(this,h))return;
if(!p|| !this.data.personCorrectionConfirmed||this.data.savingDetailHr){
if(!this.data.personCorrectionConfirmed){
appToast.showToast({title:this.data.localeCopy.hrCorrectionConfirmRequired,icon:'none'});
}
return;
}
this.setData({savingDetailHr:true});
try{
const{organizationId,hrId}=h;
if(p.mergeRequired){
const _65=await this._saveCorrectionProfileBeforeMerge(p);
if(!_65)return;
if(!correctionCurrent(this,h))return;
if(!canCorrect(this.data))return n('forbidden');
const _1o=await this.callCloud('mergePersons',{
sourcePersonId:p.personId,
targetPersonId:p.conflictPerson&&p.conflictPerson.personId,
sourceVersion:p.version,
targetVersion:p.conflictPerson&&p.conflictPerson.version,
organizationId,
confirmed:true
});
if(!correctionCurrent(this,h))return;
if(!_1o||_1o.status!=='success'){
appToast.showToast({title:_1o&&_1o.message||a.personMergeFailed,icon:'none'});
return;
}
appToast.showToast({title:this.data.localeCopy.hrCorrectionMerged,icon:'success'});
this.closeHrPersonDetail();
this.loadHrList();
this.loadHrProfileAdminData();
return;
}
const _1p=await this.callCloud('applyPersonIdentityCorrection',{
hrId,organizationId,
name:p.proposed&&p.proposed.name,
studentId:p.proposed&&p.proposed.studentId,
version:p.version
});
if(!correctionCurrent(this,h))return;
if(!_1p||_1p.status!=='success'){
appToast.showToast({title:_1p&&_1p.message||a.personCorrectionApplyFailed,icon:'none'});
return;
}
const profileValues=this.data.personCorrectionProfileValues||{};
this.setData(emptyCorrection());
if(!canCorrect(this.data))return n('forbidden');
await this._saveHrPersonProfile({
hrId,
name:p.proposed.name,
studentId:p.proposed.studentId,
profileValues
});
}catch(error){
if(correctionCurrent(this,h))appToast.showToast({
title:p.mergeRequired?a.personMergeFailed:a.personCorrectionApplyFailed,
icon:'none'
});
}finally{
if(correctionCurrent(this,h)){
if(!this.data.personCorrectionVisible)this._correctionTarget=null;
this.setData({savingDetailHr:false});
}
}
},

async approveDetailHrProfile(){
if(this._memberKeyboardWait||this.data.profileRejectVisible)return;
if(this.data.authorizationEnforced&& !this.data.detailCanReviewProfiles)return n('forbidden');
if(!this.data.canReviewHrProfile)return n('forbidden');
const E=this.data.detailHrProfile||{};
const studentId=E.studentId||'';
const hrId=String(this.data.detailHrId||'').trim();
if(!hrId&& !studentId)return;
try{
const c=await this.callCloud('reviewHrProfileChange',{hrId,studentId,action:'approve'});
if(c.status!=='success'){
appToast.showToast({title:c.message||a.copy_0531ed9e78,icon:'none'});
return;
}
appToast.showToast({title:a.copy_ce171a2581,icon:'success'});
this.closeHrPersonDetail();
this.loadHrProfileAdminData();
}catch(err){
appToast.showToast({title:a.copy_0531ed9e78,icon:'none'});
}
},

rejectDetailHrProfile(){
if(this.data.authorizationEnforced&& !this.data.detailCanReviewProfiles)return n('forbidden');
const E=this.data.detailHrProfile||{};
const studentId=E.studentId||'';
const hrId=String(this.data.detailHrId||'').trim();
if(!hrId&& !studentId)return;
this.openProfileRejectDialog(studentId,hrId);
},

openProfileRejectDialog(studentId,hrId){
if(!this.data.canReviewHrProfile)return n('forbidden');
if(this.data.profileRejectVisible||this.data.loadingMap.reviewHrProfile)return;
const fields={
profileRejectVisible:true,
profileRejectSession:Number(this.data.profileRejectSession||0)+1,
profileRejectHrId:String(hrId||'').trim(),
profileRejectStudentId:String(studentId||'').trim(),
profileRejectReason:''
};
if(this.data.showHrPersonDetail){
if(fields.profileRejectHrId!==this.data.detailHrId)return n('changed');
return this._openMemberAccountDialog(fields);
}
this.setData(fields);
},

closeProfileRejectDialog(){
if(this.data.loadingMap.reviewHrProfile)return;
this.releaseMemberDetailInput();
this.setData({profileRejectVisible:false,profileRejectHrId:'',profileRejectStudentId:'',profileRejectReason:''});
},

onProfileRejectReasonInput(e){
if(!this.data.profileRejectVisible||this.data.loadingMap.reviewHrProfile
||Number(e.currentTarget.dataset.rejectSession)!==this.data.profileRejectSession)return;
this.setData({profileRejectReason:e.detail.value});
},

async confirmProfileRejection(){
if(!this.data.profileRejectVisible||this.data.loadingMap.reviewHrProfile)return;
if(!this.data.canReviewHrProfile||(this.data.showHrPersonDetail&&this.data.authorizationEnforced
&& !this.data.detailCanReviewProfiles))return n('forbidden');
this.releaseMemberDetailInput();
const studentId=String(this.data.profileRejectStudentId||'').trim();
const hrId=String(this.data.profileRejectHrId||this.data.detailHrId||'').trim();
const reason=String(this.data.profileRejectReason||'').trim();
if((!hrId&& !studentId)|| !reason){
appToast.showToast({title:a.rejectionReasonRequired,icon:'none'});
return;
}
this.setLoading('reviewHrProfile',true);
try{
const c=await this.callCloud('reviewHrProfileChange',{hrId,studentId,action:'reject',reason});
if(c.status!=='success'){
appToast.showToast({title:c.message||a.copy_0531ed9e78,icon:'none'});
return;
}
appToast.showToast({title:a.copy_5d5af942c5,icon:'success'});
this.setData({profileRejectVisible:false,profileRejectHrId:'',profileRejectStudentId:'',profileRejectReason:''});
if(this.data.showHrPersonDetail)this.closeHrPersonDetail();
await this.loadHrProfileAdminData();
}catch(err){
appToast.showToast({title:a.copy_0531ed9e78,icon:'none'});
}finally{
this.setLoading('reviewHrProfile',false);
}
},

toggleAddEditForm(){
this.setData({showAddEditForm:!this.data.showAddEditForm});
},

toggleTemplateConfig(){
this.setData({showTemplateConfig:!this.data.showTemplateConfig});
},

onHrProfileTemplateInput(e){
const{field}=e.currentTarget.dataset;
const value=e.detail.value;
this.setData({
hrProfileTemplateForm:{
...this.data.hrProfileTemplateForm,
[field]:value
}
});
this.refreshHrTemplateDirty();
},

onHrProfileFieldInput(e){
const index=Number(e.currentTarget.dataset.index);
const field=String(e.currentTarget.dataset.field||'');
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
[field]:e.detail.value
};

this.applyHrTemplateFields(fields);
},

onHrProfileFieldRequiredChange(e){
const index=Number(e.currentTarget.dataset.index);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
required:!!e.detail.value
};

this.applyHrTemplateFields(fields);
},

onHrProfileEditModeChange(e){
const A=PROFILE_EDIT_MODE_OPTIONS[Number(e.detail.value)]||PROFILE_EDIT_MODE_OPTIONS[0];
this.setData({
hrProfileTemplateForm:{
...this.data.hrProfileTemplateForm,
editMode:A.value,
editModeLabel:A.label,
editModeIndex:PROFILE_EDIT_MODE_OPTIONS.indexOf(A),
editModeHint:editModeHintFor(A.value,t)
}
});
this.refreshHrTemplateDirty();
},

onHrProfileFieldTypeChange(e){
const index=Number(e.currentTarget.dataset.index);
const A=PROFILE_FIELD_TYPE_OPTIONS[Number(e.detail.value)]||PROFILE_FIELD_TYPE_OPTIONS[0];
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
type:A.value,
typeLabel:A.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(A)
};

this.applyHrTemplateFields(fields);
},

onHrProfileNumberRuleChange(e){
const index=Number(e.currentTarget.dataset.index);
const A=NUMBER_RULE_OPTIONS[Number(e.detail.value)]||NUMBER_RULE_OPTIONS[0];
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
numberRule:A.value,
numberRuleLabel:A.label,
numberRuleIndex:NUMBER_RULE_OPTIONS.indexOf(A)
};

this.applyHrTemplateFields(fields);
},

onHrProfileFieldAllowDecimalChange(e){
const index=Number(e.currentTarget.dataset.index);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
allowDecimal:!!e.detail.value
};

this.applyHrTemplateFields(fields);
},

addHrProfileField(){
const _2j=createEmptyProfileField();
const fields=(this.data.hrProfileTemplateForm.fields||[]).concat(_2j);
const B=(this.data.hrTemplateExpandedFieldIds||[]).concat(String(_2j.id));
this.applyHrTemplateFields(fields,null,{hrTemplateExpandedFieldIds:B},()=>{
this.focusHrTemplateEditor(false,String(_2j.id));
});
},

/** 上移 / 下移：每次挪一格，保存顺序就是这里的先后顺序。 */
moveHrProfileField(e){
const index=Number(e.currentTarget.dataset.index);
const _2k=Number(e.currentTarget.dataset.dir);
const fields=this.data.hrProfileTemplateForm.fields||[];
if(Number.isNaN(index)|| !fields[index]||(_2k!== -1&&_2k!==1))return;
const h=index+_2k;
if(h<0||h>=fields.length)return;
const z=String(fields[index].id);
const _66=P.moveItem(fields,index,h);
this.applyHrTemplateFields(_66);
this.focusHrTemplateEditor(false,z);
},

/** 拖动排序落位：组件只上报起止位置，真正的顺序与提示仍在页面里处理。 */
applyHrFieldDrop(s){
const O=Number(s&&s.fromIndex);
const T=Number(s&&s.toIndex);
const fields=this.data.hrProfileTemplateForm.fields||[];
if(Number.isNaN(O)||Number.isNaN(T)||O===T)return;
if(O<0||O>=fields.length||T<0||T>=fields.length)return;
const z=String(s&&s.fieldId||(fields[O]&&fields[O].id)||'');
this.applyHrTemplateFields(P.moveItem(fields,O,T));
this.focusHrTemplateEditor(false,z);
},

/** 选项：从文本框里删掉某一条，其余顺序不变。 */
removeHrProfileOption(e){
const index=Number(e.currentTarget.dataset.index);
const L=Number(e.currentTarget.dataset.optionIndex);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index])return;
const options=parseHrFieldOptions(fields[index].optionsText);
if(Number.isNaN(L)||L<0||L>=options.length)return;
options.splice(L,1);
fields[index]=Object.assign({},fields[index],{optionsText:options.join('\n')});
this.applyHrTemplateFields(fields);
},

/** 一键清掉重复选项，保留第一次出现的位置。 */
dedupeHrProfileOptions(e){
const index=Number(e.currentTarget.dataset.index);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index])return;
const options=Array.from(new Set(parseHrFieldOptions(fields[index].optionsText)));
fields[index]=Object.assign({},fields[index],{optionsText:options.join('\n')});
this.applyHrTemplateFields(fields);
},

/** 选项上移 / 下移：只改文本框里的行顺序，成员端下拉顺序随之变化。 */
moveHrProfileOption(s){
const index=Number(s&&s.index);
const L=Number(s&&s.optionIndex);
const dir=Number(s&&s.dir);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field||(dir!== -1&&dir!==1))return;
const options=parseHrFieldOptions(field.optionsText);
const h=L+dir;
if(Number.isNaN(L)||L<0||L>=options.length)return;
if(h<0||h>=options.length)return;
fields[index]=Object.assign({},field,{
optionsText:P.moveItem(options,L,h).join('\n')
});
this.applyHrTemplateFields(fields);
},

/** 选项拖动落位：组件只上报字段位置与起止选项下标。 */
applyHrOptionDrop(s){
const index=Number(s&&s.index);
const O=Number(s&&s.fromIndex);
const T=Number(s&&s.toIndex);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field||Number.isNaN(O)||Number.isNaN(T)||O===T)return;
const options=parseHrFieldOptions(field.optionsText);
if(O<0||O>=options.length||T<0||T>=options.length)return;
fields[index]=Object.assign({},field,{
optionsText:P.moveItem(options,O,T).join('\n')
});
this.applyHrTemplateFields(fields);
},

toggleHrProfileOptionsExpand(s){
const index=Number(s&&s.index);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field)return;
const z=String(field.id);
const current=this.data.hrTemplateExpandedOptionsIds||[];
const _1g=current.indexOf(z)<0;
this.applyHrTemplateFields(fields,null,{
hrTemplateExpandedOptionsIds:_1g
?current.concat(z)
:current.filter((id)=>id!==z)
});
},

importTableFields(){
this.setLoading('importTemplateFieldsCsv',true);
const _0=this;
chooseTableFile(_0.callCloud.bind(_0)).then(function(_1){
if(!_1){_0.setLoading('importTemplateFieldsCsv',false);return;}

const headers=_1.headers;
if(!headers.length){
appToast.showToast({title:a.copy_b673ee708c,icon:'none'});
_0.setLoading('importTemplateFieldsCsv',false);
return;
}

const rows=_1.rows||[];
const _1q={};
const _1r=headers.map(function(Q,_67){
const _68=rows.map(function(row){return row&&row[_67];});
const M=guessHrFieldType(Q,_68);
const _k=PROFILE_FIELD_TYPE_OPTIONS.find((b)=>b.value===M)||PROFILE_FIELD_TYPE_OPTIONS[0];
if(M!=='text')_1q[M]=Number(_1q[M]||0)+1;
return Object.assign({},createEmptyProfileField(),{
id:'profile_field_'+Date.now()+'_'+Math.floor(Math.random()*1000),
label:Q,
type:_k.value,
typeLabel:_k.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_k)
});
});

const _47=Object.keys(_1q);
const _69=_47.length
?localeFormat(t.importDetectedSummary,[_47.map(function(M){
return localeFormat(t.importDetectedItem,[_1q[M],buildProfileFieldTypeLabel(M)]);
}).join('、')])
:t.importDetectedNone;

const _6a=_0.data.hrProfileTemplateForm.fields||[];
const _6b=headers.length>5
?a.firstColumns(headers.slice(0,5).join('、'))
:headers.join('、');

appToast.showModal({
title:a.copy_d0fc81b30f,
content:[a.templateColumnsPreview(headers.length),_6b,_69].join('\n'),
confirmText:a.copy_50a212e945,
cancelText:a.copy_01c502a089,
success:function(_48){
const fields=_48.confirm?_1r:_6a.concat(_1r);
if(_48.confirm)_0.setData({hrTemplateExpandedFieldIds:[]});
_0.applyHrTemplateFields(fields);
appToast.showToast({title:a.templateColumnsRead(headers.length),icon:'success'});
_0.focusHrTemplateEditor(false,String(_1r[0]&&_1r[0].id||''));
}
});
_0.setLoading('importTemplateFieldsCsv',false);
}).catch(function(){
_0.setLoading('importTemplateFieldsCsv',false);
});
},

removeHrProfileField(e){
const index=Number(e.currentTarget.dataset.index);
const _1f=this.data.hrProfileTemplateForm;
const field=(_1f.fields||[])[index];
if(!field)return;
appToast.showModal({
title:t.deleteFieldTitle,
content:localeFormat(t.deleteFieldMessage,
[String(field.label||'').trim()||t.unnamedField]),
confirmText:t.deleteFieldAction,
confirmColor:'#ef4444',
success:(c)=>{
if(!c.confirm|| !this.data.showHrTemplateEditor||this.data.hrProfileTemplateForm!==_1f)return;
const current=[...(this.data.hrProfileTemplateForm.fields||[])];
const _14=current[index];
if(!_14||_14.id!==field.id)return;
current.splice(index,1);
const _49=current.length?current:[createEmptyProfileField()];
const B=(this.data.hrTemplateExpandedFieldIds||[])
.filter((id)=>id!==String(_14.id));
if(!current.length)B.push(String(_49[0].id));
const changes={hrTemplateExpandedFieldIds:B};
const C=Object.assign({},this._hrTemplateFieldErrors);
if(C[_14.id]){
delete C[_14.id];
const count=Object.keys(C).length;
changes.hrTemplateFormError=count?localeFormat(t.errorSummary,[count]):'';
}
this.applyHrTemplateFields(_49,C,changes);
}
});
},

cancelHrTemplateSaveContinuation(){
o.beginRequest(this,'hrTemplateSave');
o.beginRequest(this,'hrTemplateCatalog');
o.beginRequest(this,'hrTemplateSwitchContext');
if(this._hrTemplateSaveRequest)appToast.hideLoading();
this._hrTemplateSaveRequest=null;
const _2l=this.data.loadingMap||{};
if(!_2l.saveProfileTemplate&& !_2l.hrProfileTemplates&& !_2l.hrTemplateSwitch)return;
this.setData({loadingMap:Object.assign({},this.data.loadingMap,{
saveProfileTemplate:false,
hrProfileTemplates:false,
hrTemplateSwitch:false
})});
},

async saveHrProfileTemplate(){
if(this.data.authorizationEnforced&& !(this.data.hrProfileTemplateForm.id?this.data.canUpdateHrProfileTemplates:this.data.canCreateHrProfileTemplates))return n('forbidden');
if(this._hrTemplateSaveRequest&&o.isRequestCurrent(this,this._hrTemplateSaveRequest))return;
const g=this.data.hrProfileTemplateForm||emptyHrProfileTemplateForm();
const _6c=String(g.name||'').trim();
const fields=(g.fields||[]).map((b)=>({
id:b.id,
label:String(b.label||'').trim(),
type:b.type,
required:b.required===true,
minLength:b.minLength===''?null:Number(b.minLength),
maxLength:b.maxLength===''?null:Number(b.maxLength),
numberRule:b.numberRule||NUMBER_RULE_OPTIONS[0].value,
allowDecimal:b.allowDecimal!==false,
minDigits:b.minDigits===''?null:Number(b.minDigits),
maxDigits:b.maxDigits===''?null:Number(b.maxDigits),
minValue:b.minValue===''?null:Number(b.minValue),
maxValue:b.maxValue===''?null:Number(b.maxValue),
hint:String(b.hint||'').trim(),
options:String(b.optionsText||'')
.split('\n')
.map((A)=>A.trim())
.filter(Boolean)
}));


const _2=validateHrTemplateForm(g,t);
if(_2.message){
this._hrTemplateFieldErrors=_2.fieldErrors;
this.setData({
hrTemplateErrorCount:_2.count||0,
hrTemplateFormError:_2.message,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],
this.data.hrTemplateExpandedFieldIds||[],
_2.fieldErrors,
this.data.hrTemplateExpandedOptionsIds||[]
)
});
if(_2.firstFieldId){
const B=(this.data.hrTemplateExpandedFieldIds||[]);
if(B.indexOf(_2.firstFieldId)<0){
const _4a=B.concat(_2.firstFieldId);
this.setData({
hrTemplateExpandedFieldIds:_4a,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],_4a,_2.fieldErrors,
this.data.hrTemplateExpandedOptionsIds||[])
});
}
this.focusHrTemplateEditor(false,_2.firstFieldId);
}else{
this.focusHrTemplateEditor(true);
}
return;
}
this._hrTemplateFieldErrors={};
this.setData({hrTemplateErrorCount:0,hrTemplateFormError:''});

const request=o.beginRequest(this,'hrTemplateSave');
this._hrTemplateSaveRequest=request;
const isCurrent=()=>this._pageVisible!==false&&o.isRequestCurrent(this,request);
this.setLoading('saveProfileTemplate',true);
appToast.showLoading({
title:a.copy_74e7385966,
mask:true
});
try{
const c=await this.callCloud('saveHrProfileTemplateDefinition',{
id:String(g.id||''),
name:_6c,
description:String(g.description||'').trim(),
editMode:g.editMode,
fields
});

if(!isCurrent())return;
appToast.hideLoading();
if(!c||c.status!=='success'){
const _8=c&&c.code==='hr_template_definition_invalid'
?_4u.describe(c.validationIssue,fields,t):null;
const _4b=_8?_8.message:getErrorText(createResultError(c),t.failureMessage);
const z=_8&&_8.fieldIndex>=0?String(fields[_8.fieldIndex].id||''):'';
if(String(this.data.hrProfileTemplateForm.id||'')===String(g.id||''))this.markHrTemplateServerError(_4b,z);
appToast.showModal({title:t.failureTitle,
content:_4b,
showCancel:false});
return;
}

this.closeHrProfileTemplateEditor();
await this.loadHrProfileTemplates();
if(!isCurrent())return;
const _4c=String(c.id||g.id||'');
const _15=this.data.canSelectHrProfileTemplate===true&&Boolean(_4c);
appToast.showModal({
title:t.savedTitle,
content:_15?t.applyQuestion:t.savedOnly,
showCancel:_15,
confirmText:_15?t.applyAction:undefined,
cancelText:_15?t.laterAction:undefined,
success:(_6d)=>{
if(!isCurrent()|| !_15|| !_6d.confirm||this.data.canSelectHrProfileTemplate!==true)return;
this.startHrProfileTemplateSwitch({currentTarget:{dataset:{id:_4c}}});
}
});
}catch(error){
if(isCurrent()&& !(error&&error.silent)){
appToast.hideLoading();
appToast.showModal({title:t.failureTitle,content:getErrorText(error,t.failureMessage),showCancel:false});
}
}finally{
if(this._hrTemplateSaveRequest===request){
this._hrTemplateSaveRequest=null;
if(isCurrent()){appToast.hideLoading();this.setLoading('saveProfileTemplate',false);}
}
}
},

approveHrProfileChange(e){
const hrId=String(e.currentTarget.dataset.hrId||e.currentTarget.dataset.id||'').trim();
const studentId=String(e.currentTarget.dataset.studentId||'').trim();
if(!hrId&& !studentId){
return;
}

appToast.showModal({
title:a.copy_6c43597611,
content:a.copy_a10c814f32,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const c=await this.callCloud('reviewHrProfileChange',{
hrId,
studentId,
action:'approve'
});
if(c.status!=='success'){
appToast.showToast({
title:c.message||a.copy_ad2391977b,
icon:'none'
});
return;
}
await this.loadHrProfileAdminData();
appToast.showToast({
title:a.copy_688794e754,
icon:'success'
});
}catch(error){
appToast.showToast({
title:a.copy_ad2391977b,
icon:'none'
});
}
}
});
},

rejectHrProfileChange(e){
const hrId=String(e.currentTarget.dataset.hrId||e.currentTarget.dataset.id||'').trim();
const studentId=String(e.currentTarget.dataset.studentId||'').trim();
if(hrId||studentId)this.openProfileRejectDialog(studentId,hrId);
},

onHrFieldInput(e){
const{field}=e.currentTarget.dataset;
const value=e.detail.value.trim();
this.setData({
hrForm:{
...this.data.hrForm,
[field]:value
}
});
},

resetHrForm(){
this.setData({
hrForm:emptyHrForm()
});
},

startCreateHr(){
this.resetHrForm();
this.setData({showAddEditForm:true});
},

async saveHr(){
const{name,studentId}=this.data.hrForm;

if(!name|| !studentId){
appToast.showToast({
title:a.copy_4f9250c03f,
icon:'none'
});
return;
}

this.setLoading('saveHr',true);
try{
const c=await this.callCloud('saveHrInfo',{
name,
studentId
});

if(c.status!=='success'){
appToast.showToast({
title:c.message||a.copy_215e3c57da,
icon:'none'
});
return;
}

await this.loadHrList();
await this.loadHrProfileAdminData();
this.setData({
hrForm:emptyHrForm(),
showAddEditForm:false
});
await this.openHrPersonDetail({currentTarget:{dataset:{hrId:c.id}}});
}catch(error){
appToast.showToast({
title:a.copy_215e3c57da,
icon:'none'
});
}finally{
this.setLoading('saveHr',false);
}
},

deleteHr(e){
const{id}=e.currentTarget.dataset;
const active=()=>this.data.canManageHrPeople&&(this.getHrGovernanceRow(id)||{}).membershipStatus==='active';
if(!active())return n('unavailable');
appToast.showModal({
title:a.leaveOrganizationTitle,
content:a.leaveOrganizationMessage,
confirmColor:'#ef4444',
success:async(res)=>{
if(!res.confirm){
return;
}
if(!active())return n('unavailable');
try{
const c=await this.callCloud('deleteHrInfo',{id});
if(!c||c.status!=='success'){
appToast.showToast({title:c&&c.message||a.copy_076bb5d383,icon:'none'});
return;
}
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
appToast.showToast({
title:a.membershipLeft,
icon:'success'
});
}catch(error){
appToast.showToast({
title:a.copy_076bb5d383,
icon:'none'
});
}
}
});
},

async unbindHrWechat(e){
if(!this.canOperateHrAccount('unbindWechat'))return n('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
if(!hrId)return;
const row=this.getHrGovernanceRow(hrId);
if(!row||this.data.authActionLoadingKey)return;
this.setData({authActionLoadingKey:'unbind-'+hrId});
try{
const c=await this.callCloud('unbindHrWechat',{hrId});
if(c.status!=='success'){
showShortToast(c.message||a.copy_32dc191e8f);
return;
}
const _4d={hasActiveBinding:false,activeSessionCount:0};
if(c.accountStatus)_4d.status=c.accountStatus;
this.patchHrGovernance(row.personId,_4d,{wxBindStatus:'unbound'});
showShortToast(a.copy_52128a24e4,'success');
}catch(error){
showShortToast(a.copy_32dc191e8f);
}finally{
this.setData({authActionLoadingKey:''});
}
},

chooseTable(){

this._bootstrapComplete=false;
this._bootstrapKey='';
wx.navigateTo({url:'/subpackages/scoring/pages/hrImport/hrImport'});
},

chooseLegacyTable(){
let U=this;
U._csvImportActive=true;

chooseTableFile(U.callCloud.bind(U)).then(function(_1){
if(!_1){U._csvImportActive=false;return;}

let headers=_1.headers;
let rows=_1.rows;
let _2c=_1.fileName;

let _2m=[headers];
for(let r=0;r<Math.min(rows.length,6);r++){
_2m.push(rows[r]);
}

let _2n=(U.data.hrProfileTemplateForm||{}).fields||[];
let c=buildCsvColumnMapping(headers,_2m,_2n);

U.setData({
showCsvMappingDialog:true,
csvImportRows:c.rows,
csvImportHeaders:headers,
csvImportDataRows:rows,
csvImportSheetName:_1.sheetName||'',
csvImportSourceType:_1.type||'',
csvImportFileName:_2c||'',
csvImportSamples:_2m
});
U._csvImportActive=false;
}).catch(function(err){
appToast.showToast({title:a.copy_cc78fc735e,icon:'none'});
U._csvImportActive=false;
});
},

closeCsvMappingDialog(){
this._csvImportActive=false;
this.setData({showCsvMappingDialog:false,showHrImportPreview:false});
},

toggleCsvSkipInvalid(){
const R= !this.data.csvImportSkipInvalid;
const p=this.data.hrImportPreview||null;
const x={csvImportSkipInvalid:R};
if(p){

x['hrImportPreview.skipInvalid']=R;
x['hrImportPreview.canImport']=Number(p.invalidRows||0)===0||R;
}
this.setData(x);
},


confirmHrImportSkipInvalid(){
this.setData({
csvImportSkipInvalid:true,
'hrImportPreview.skipInvalid':true,
'hrImportPreview.canImport':true,
showValidationErrors:false
});
this.confirmHrTableImport();
},

buildValidationErrorCards(_16){
let _4e=[];
let _1s={};
for(let i=0;i<_16.length;i++){
let e=_16[i];

let key=e.studentId?'sid:'+e.studentId:'row:'+(e.rowNumber||i);
if(!_1s[key]){
_1s[key]={
cardKey:key,
name:e.name||'',
studentId:e.studentId||'',
metaLabel:buildValidationErrorMeta(e,a),
errors:[]
};
_4e.push(_1s[key]);
}
_1s[key].errors.push({
fieldName:e.fieldName,
fieldType:e.fieldType,
errorValue:e.errorValue,
errorReason:e.errorReason
});
}
return _4e;
},

downloadErrorTable(){
let U=this;
let C=U.data.validationErrors||[];
if(!C.length){
appToast.showToast({title:a.copy_62e4cca082,icon:'none'});
return;
}
appToast.showActionSheet({
itemList:[a.copy_7ffcbc33aa,a.copy_5503123f4c],
success:function(res){
let format=res.tapIndex===0?'csv':'excel';
let headers=[
{key:'name',label:a.copy_3c946202ff},
{key:'studentId',label:a.copy_cbb853db1b},
{key:'fieldName',label:a.copy_553705a0cd},
{key:'fieldType',label:a.copy_0304ae11cd},
{key:'errorValue',label:a.copy_5196fb52ef},
{key:'errorReason',label:a.copy_4217b924a4}
];
let rows=C.map(function(e){
return{
name:e.name||'',
studentId:e.studentId||'',
fieldName:e.fieldName||'',
fieldType:e.fieldType||'',
errorValue:e.errorValue||'',
errorReason:e.errorReason||''
};
});
if(format==='excel'){
U.callCloud('buildTableFile',{headers:headers,rows:rows,sheetName:a.copy_bb51235352}).then(function(c){
if(c&&c.status==='success'&&c.fileBase64){
saveAndShareFile(c.fileBase64,a.copy_2ba036eb5f,'xlsx');
}else{
appToast.showToast({title:a.copy_2b61466286,icon:'none'});
}
}).catch(function(){
appToast.showToast({title:a.copy_2b61466286,icon:'none'});
});
}else{
saveAndShareFile(buildCsv(headers,rows),a.copy_2ba036eb5f,'csv');
}
}
});
},

closeValidationErrors(){
this.setData({showValidationErrors:false});
},

onCsvMappingTargetChange(e){
let rowIndex=Number(e.currentTarget.dataset.index);
let rows=this.data.csvImportRows.slice();
let _17=rows[rowIndex]||{};
let _5=_17.mappingValues||[];
let L=Number(e.detail.value);
let _4f=_5[L];
if(isNaN(rowIndex)||_4f===undefined)return;

rows[rowIndex]={
columnIndex:_17.columnIndex,
columnKey:_17.columnKey,
header:_17.header,
target:_4f,
sampleValue:_17.sampleValue
};
let _2n=(this.data.hrProfileTemplateForm||{}).fields||[];
this.setData({csvImportRows:refreshCsvMappingOptions(rows,_2n)});
},

buildHrTableImportPayload(){
let _4g=['name','studentId','department','identity','workGroup'];
let _4h={};
for(let i=0;i<_4g.length;i++)_4h[_4g[i]]=true;
let _4i={};
let _4j=[];
let _4k=this.data.csvImportRows||[];
for(let rowIndex=0;rowIndex<_4k.length;rowIndex++){
let _9=_4k[rowIndex];
if(!_9|| !_9.target||_9.target==='ignore')continue;
if(_4h[_9.target]){
_4i[_9.target]=_9.columnIndex;
}else{
_4j.push({
columnIndex:_9.columnIndex,
fieldId:_9.target
});
}
}
return{
headers:this.data.csvImportHeaders||[],
rows:this.data.csvImportDataRows||[],
basicMapping:_4i,
extensionMapping:_4j,
skipInvalid:!!this.data.csvImportSkipInvalid
};
},

flattenHrImportErrors(_6e){
let _16=[];
let S=_6e||[];
for(let groupIndex=0;groupIndex<S.length;groupIndex++){
let _1t=S[groupIndex]||{};
let C=_1t.errors||[];
for(let errorIndex=0;errorIndex<C.length;errorIndex++){
let error=C[errorIndex]||{};
_16.push({
rowNumber:_1t.rowNumber||0,
name:_1t.name||'',
studentId:_1t.studentId||'',
fieldName:error.field||'',
fieldType:buildProfileFieldTypeLabel(error.fieldType),
errorValue:error.value||'',
errorReason:error.error||''
});
}
}
return _16;
},

buildHrImportPreviewView(p){
let l=p||{};
let _2o=l.ignoredColumns||[];
let _4l=l.mappings||[];
let _4m=[];
for(let i=0;i<_4l.length;i++){
let b=_4l[i]||{};
_4m.push({
columnKey:'preview-column-'+b.columnIndex,
header:b.header||a.copy_927e8200f7,
targetLabel:b.targetLabel||a.copy_6195ef12a0,
targetTypeLabel:b.targetType==='extension'?a.copy_9ec66981b8:a.copy_6d61e35304
});
}
let _4n=[];
for(let j=0;j<_2o.length;j++){
_4n.push({
columnKey:'ignored-column-'+_2o[j].columnIndex,
header:_2o[j].header||a.copy_927e8200f7
});
}
let _4o=Number(l.invalidRows||0);
let _4p= !!this.data.csvImportSkipInvalid;

let _6f=this.buildValidationErrorCards(this.flattenHrImportErrors(l.errors));
return{
fileName:this.data.csvImportFileName||a.copy_6278f75572,
sheetName:this.data.csvImportSheetName||a.copy_a62f5b5e20,
totalRows:Number(l.totalRows||0),
validRows:Number(l.validRows||0),
invalidRows:_4o,
newRecords:Number(l.newRecords||0),
updateRecords:Number(l.updateRecords||0),
preservedEmptyFields:Number(l.preservedEmptyFields||0),
mappings:_4m,
ignoredColumns:_4n,
newDepartments:l.newDepartments||[],
newIdentities:l.newIdentities||[],
newWorkGroups:l.newWorkGroups||[],
errors:l.errors||[],
errorCards:_6f,
canImport:_4o===0||_4p,
skipInvalid:_4p
};
},

async confirmCsvMapping(){
let _13=this.buildHrTableImportPayload();
let _2p=['name','studentId','department','identity'];
let _6g={name:a.copy_3c946202ff,studentId:a.copy_cbb853db1b,department:a.copy_62f8e70200,identity:a.copy_474f638a6f};
let _2q=[];
for(let i=0;i<_2p.length;i++){
if(_13.basicMapping[_2p[i]]===undefined){
_2q.push(_6g[_2p[i]]);
}
}
if(_2q.length){
appToast.showModal({
title:a.copy_defcb9a40c,
content:a.missingColumns(_2q.join('、')),
showCancel:false,
confirmText:a.copy_b722908172
});
return;
}

this._csvImportActive=true;
this.setData({csvImportLoading:true});
try{
let c=await this.callCloud('previewHrTableImport',_13);
if(!c||c.status!=='success'){
appToast.showToast({title:(c&&c.message)||a.copy_e58fa637eb,icon:'none'});
return;
}
this.setData({
showCsvMappingDialog:false,
showHrImportPreview:true,
hrImportPreview:this.buildHrImportPreviewView(c.preview)
});
}catch(error){
appToast.showToast({title:a.copy_e58fa637eb,icon:'none'});
}finally{
this._csvImportActive=false;
this.setData({csvImportLoading:false});
}
},

cancelHrImportPreview(){
this._csvImportActive=false;
this.setData({showHrImportPreview:false,showCsvMappingDialog:true});
},

closeHrImportPreview(){
this.cancelHrImportPreview();
},

async confirmHrTableImport(){
let p=this.data.hrImportPreview||{};
if(!p.canImport){
appToast.showToast({title:a.copy_2e92a9de4f,icon:'none'});
return;
}
this._csvImportActive=true;
this.setData({csvImportLoading:true});
appToast.showLoading({title:a.copy_f39423b4c5,mask:true});
try{
let c=await this.callCloud('importHrTable',this.buildHrTableImportPayload());
if(c&&c.status==='validation_errors'){
let _2r=this.flattenHrImportErrors(c.errors);
this.setData({
showHrImportPreview:false,
showCsvMappingDialog:true,
showValidationErrors:true,
validationErrors:_2r,
validationErrorCards:this.buildValidationErrorCards(_2r),
validationErrorSummary:a.importBlocked(_2r.length)
});
return;
}
if(!c||c.status!=='success'){
appToast.showToast({title:(c&&c.message)||a.copy_0c9080582a,icon:'none'});
return;
}

let _1u=this.flattenHrImportErrors(c.errors);
this.setData({
showHrImportPreview:false,
showCsvMappingDialog:false,
csvName:this.data.csvImportFileName||a.copy_03e326cb9b
});
await Promise.all([this.loadDepartmentList(),this.loadIdentityList()]);
await this.loadWorkGroupList();
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
this.updateHrFormOptions();

if(_1u.length){
this.setData({
showValidationErrors:true,
validationErrors:_1u,
validationErrorCards:this.buildValidationErrorCards(_1u),
validationErrorSummary:a.importedRecordsWithIssues(Number(c.count||0),_1u.length)
});
appToast.showToast({title:a.copy_8c05f916f4,icon:'success'});
}else{
appToast.showToast({title:a.importedRecords(Number(c.count||0)),icon:'success'});
}
}catch(error){
appToast.showToast({title:a.copy_0c9080582a,icon:'none'});
}finally{
appToast.hideLoading();
this._csvImportActive=false;
this.setData({csvImportLoading:false});
}
}
}
});
