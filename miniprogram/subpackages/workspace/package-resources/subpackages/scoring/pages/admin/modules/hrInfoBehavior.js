const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/workGroupScope');
const _2=require('../../../../../utils/actionFeedback');
const _3=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
const _4=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _5=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const _6=require('../../../../../../../../locales/zh-CN/authorization').unified;
const _7=require('../../../../../locales/zh-CN/stampAuthorization');
const _8=require('../../../../../locales/zh-CN/hrTemplateSave');
const _9=require('../../../../../locales/zh-CN/adminPersonnel');
const validationCopy=require('../../../../../locales/zh-CN/hrValueValidation');
const _a=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _b=require('../../../../../locales/zh-CN/scoringExtension');
const _c=require('../../../../../utils/hrValueValidation');
const _d=require('../../../../../utils/hrTemplateValidationView');
const{describeProfile}=require('../../../../../utils/hrProfileStatusView');
const{text:homeCopy,format:homeFormat}=require('../../../../../../../../locales/zh-CN/home');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _e=require('./adminUtils');
const _f=require('./personnelViewModel');
const{buildSwitchSources}=require('./hrTemplateSwitchDraft');
const{PROFILE_EDIT_MODE_OPTIONS,PROFILE_FIELD_TYPE_OPTIONS,NUMBER_RULE_OPTIONS,emptyHrForm,emptyHrProfileTemplateForm,emptyHrProfileFilters,createEmptyProfileField,normalizeHrProfileFieldForForm,applyHrProfileFilters,buildCsvColumnMapping,refreshCsvMappingOptions,showShortToast,getErrorText,buildHrProfileFilterOptions,validateProfileField,buildFieldHint}=_e;
const{chooseTableFile,buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');
const _g=require('../../../../../../../../utils/orgSession');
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
const _h=require('../../../../../utils/hrFieldMatching');

const _i=50;


const _j=120;

const _k=200;

const _l=2;

const _m=5;
const _n=12;
const _o=6;
const _p={
phone:['手机号','手机号码','移动电话','联系电话','电话','phone','mobile'],
email:['邮箱','电子邮箱','电子邮件','email'],
datetime:['日期时间','时间戳','datetime'],
date:['出生日期','日期','date']
};
const _q=['数量','人数','金额','分数','工资','number','amount','count'];

const _r= /[号证卡码]/;

function emptyCorrection(){
return{personCorrectionVisible:false,personCorrectionPreview:null,
personCorrectionConfirmed:false,personCorrectionProfileValues:{}};
}

function memberSaveError(_s){
if(_s&&_s.code==='member_profile_form_changed')return _9.memberProfileFormChanged;
return getErrorText(_s,_3.copy_215e3c57da);
}

function correctionCurrent(_t,_u){
return _u&&_t._correctionTarget===_u&&_t._pageVisible!==false
&&_t.data.showHrPersonDetail&&_t.data.detailHrId===_u.hrId
&&_t._hrPersonDetailRequestId===_u.detailId
&&(_u.request.snapshot.orgId||_t.data.currentOrganizationId||'')===_u.organizationId
&&_g.isRequestCurrent(_t,_u.request);
}

function canCorrect(_v){
return _v.canGlobalAccountManage&& !_v.detailHrReadOnly
&&(_v.authorizationEnforced?_v.detailCanManagePeople:_v.canManageHrPeople);
}

function oldCorrectionEvent(_v,e){
const _w=e&&e.currentTarget&&e.currentTarget.dataset;
return e&&(!_w||Number(_w.correctionSession)!==_v.personCorrectionSession);
}


function staleMemberField(_x,_y){
const _v=_x.data;
return _v.showHrPersonDetail===false||_v.savingDetailHr||_v.personCorrectionVisible||_x._memberKeyboardWait
||_v.authMemberConfirmVisible||_v.showAuthRecoveryDialog||_v.profileRejectVisible||_v.memberPassphraseNoticeVisible
||Number(_y.currentTarget.dataset.memberSession||0)!==Number(_v.memberPassphraseSession||0);
}


function buildProfileFieldTypeLabel(_z){
if(!_z)return'';
const _10=PROFILE_FIELD_TYPE_OPTIONS.find((_11)=>_11.value===_z);
return _10?_10.label:_z;
}


function buildValidationErrorMeta(error,_12){
const _13=[];
if(error&&error.rowNumber)_13.push(_12.importRow(error.rowNumber));
if(error&&error.studentId)_13.push(error.studentId);
return _13.join(' · ');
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
.map((_14)=>_14.trim())
.filter(Boolean);
}

function findDuplicateHrFieldOptions(options){
const _15=new Set();
const _16=new Set();

(options||[]).forEach((_10)=>{
if(_15.has(_10))_16.add(_10);
else _15.add(_10);
});
return Array.from(_16);
}

/** 展开状态按字段编号记录：排序、删除后仍停在同一个字段上，也不会错位。 */
function buildHrFieldOptionsSummary(_17){
const optionsList=parseHrFieldOptions(_17);
if(optionsList.length<=_l)return optionsList.join('、');
return localeFormat(_8.fieldOptionsSummary,
[optionsList.slice(0,_l).join('、'),optionsList.length]);
}

function decorateHrTemplateField(field,_18,_19,_1a){
const optionsList=parseHrFieldOptions(field.optionsText);
const _16=findDuplicateHrFieldOptions(optionsList);

const _1b=String(field.optionsText||'').split('\n').length;
const optionsRows=Math.min(_n,
optionsList.length?_1b:Math.max(_1b,_m));
const optionsExpanded=optionsList.length>_o
&&(_1a||[]).indexOf(String(field.id))>=0;
const _1c=optionsExpanded?optionsList:optionsList.slice(0,_o);
return Object.assign({},field,{
expanded:(_18||[]).indexOf(String(field.id))>=0,
optionsList,
optionsCount:optionsList.length,
optionsRows,
optionsExpanded,
optionsHiddenCount:Math.max(0,optionsList.length-_1c.length),
optionsExpandText:localeFormat(_8.fieldOptionsExpandAction,[optionsList.length]),
optionsViewList:_1c.map((text,_1d)=>({
index:_1d,
text,
first:_1d===0,
last:_1d===optionsList.length-1
})),
optionsSummary:buildHrFieldOptionsSummary(field.optionsText),
optionsCountText:localeFormat(_8.fieldOptionsCount,[optionsList.length]),
optionsDuplicateText:_16.length
?localeFormat(_8.fieldOptionsDuplicate,[_16.join('、')])
:'',
errorText:(_19&&_19[field.id])||''
});
}

function decorateHrTemplateFields(fields,_18,_19,_1a){
return(fields||[]).map((field)=>
decorateHrTemplateField(field,_18,_19,_1a));
}

/** 判断“有没有改过”只看真正会保存的内容，展开、拖动、错误提示不算改动。 */
function hrTemplateFormSignature(_1e){
const _1f=_1e||{};
return JSON.stringify({
name:String(_1f.name||''),
description:String(_1f.description||''),
editMode:String(_1f.editMode||''),
fields:(_1f.fields||[]).map((field)=>[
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

function validateHrTemplateField(field,_12){
if(!String(field.label||'').trim())return _3.copy_b559e020b7;

if(Array.from(String(field.hint||'')).length>_k){
return _12.fieldHintTooLong(_k);
}
if(field.type==='sequence'&& !parseHrFieldOptions(field.optionsText).length){
return _12.fieldOptionsRequired;
}
if(field.type==='text'){
if(isInvalidNumberInput(field.minLength)||isInvalidNumberInput(field.maxLength))return _12.fieldNumberInvalid;
if(orderedRangeInvalid(field.minLength,field.maxLength))return _12.fieldLengthOrderInvalid;
}
if(field.type==='number'){
if(field.numberRule==='length_range'){
if(isInvalidNumberInput(field.minDigits)||isInvalidNumberInput(field.maxDigits))return _12.fieldNumberInvalid;
if(orderedRangeInvalid(field.minDigits,field.maxDigits))return _12.fieldDigitsOrderInvalid;
}else{
if(isInvalidNumberInput(field.minValue)||isInvalidNumberInput(field.maxValue))return _12.fieldNumberInvalid;
if(orderedRangeInvalid(field.minValue,field.maxValue))return _12.fieldValueOrderInvalid;
}
}
return'';
}

/** 保存前先在本地把问题指出来：哪个字段、哪里不对，并给出第一处的位置。 */
function validateHrTemplateForm(_1e,_12){
const _1f=_1e||{};
const fields=_1f.fields||[];
const fieldErrors={};
if(!String(_1f.name||'').trim()){
return{message:_3.copy_d03e81ea80,fieldErrors,firstFieldId:''};
}
if(!fields.length){
return{message:_3.copy_b559e020b7,fieldErrors,firstFieldId:''};
}
let firstFieldId='';
const _15=new Set();
fields.forEach((field)=>{
const _1g=String(field.label||'').trim();
let _1h=validateHrTemplateField(field,_12);
if(!_1h&&_1g&&_15.has(_1g.toLowerCase())){
_1h=localeFormat(_12.fieldNameDuplicate,[_1g]);
}
if(_1g)_15.add(_1g.toLowerCase());
if(!_1h)return;
fieldErrors[field.id]=_1h;
if(!firstFieldId)firstFieldId=String(field.id);
});
const count=Object.keys(fieldErrors).length;
return{
message:count?localeFormat(_12.errorSummary,[count]):'',
fieldErrors,
firstFieldId,
count
};
}

function editModeHintFor(_1i,_12){
if(_1i==='audit')return _12.editModeHintAudit;
if(_1i==='readonly')return _12.editModeHintReadonly;
return _12.editModeHintDirect;
}

/** 导入表格时按列名认类型；认不出再按整列内容判断，最后回落文本。 */
function matchHrFieldTypeKeywords(text,_1j){
let _1k='';
let _1l=0;
Object.keys(_1j).forEach((_z)=>{
_1j[_z].forEach((keyword)=>{
const _1m=_h.scoreFieldLabels(text,keyword).score;
if(_1m>_1l){
_1l=_1m;
_1k=_z;
}
});
});
return _1l>=0.7?_1k:'';
}

function guessHrFieldType(_1g,_1n){
const text=String(_1g||'').trim();
if(!text)return'text';
const _1o=matchHrFieldTypeKeywords(text,_p);
if(_1o)return _1o;

if(_r.test(text))return'text';
if(matchHrFieldTypeKeywords(text,{number:_q}))return'number';
const _1p=(_1n||[]).map((value)=>String(value==null?'':value).trim()).filter(Boolean);
if(_1p.length&&_1p.every((value)=> /^-?\d+(\.\d+)?$/.test(value)))return'number';
return'text';
}

function toHrProfileListRow(_11){
return{
id:_11.id,
name:_11.name,
studentId:_11.studentId,
wxBindStatus:_11.wxBindStatus,
auditStatus:_e.getHrProfileReviewStatus(_11),
auditStatusText:_11.auditStatusText,
assignmentCount:_11.assignmentCount,
hasPending:_11.hasPending,
selected:Boolean(_11.selected),
personId:_11.personId||'',
organizationId:_11.organizationId||'',
accountId:_11.accountId||'',
auth:_11.auth||null,
governanceAvailable:Boolean(_11.governanceAvailable),
accountState:_11.accountState||'unknown',
accountStateText:_11.accountStateText||_5.accountStateUnknown,
accountStateClass:_11.accountStateClass||'unbound-chip',
verificationText:_11.verificationText||'',
recoveryText:_11.recoveryText||'',
showVerificationStatus:Boolean(_11.showVerificationStatus),
canIssueVerification:Boolean(_11.canIssueVerification),
canRevokeVerification:Boolean(_11.canRevokeVerification),
canIssueRecovery:Boolean(_11.canIssueRecovery),
canRevokeRecovery:Boolean(_11.canRevokeRecovery),
canUnbindWechat:Boolean(_11.canUnbindWechat),
canSelectForAuth:Boolean(_11.canSelectForAuth),
hasAssignments:Number(_11.assignmentCount||0)>0,
membershipStatus:_11.membershipStatus||'active',
membershipStatusText:_11.membershipStatusText||'',
isFormer:_11.membershipStatus==='left',
joinedAtText:_11.joinedAtText||'',
leftAtText:_11.leftAtText||'',
selfSubmittedAtText:_11.selfSubmittedAtText||'',
maintainedAtText:_11.maintainedAtText||'',
maintainedByName:_11.maintainedByName||'',
lastChangedAtText:_11.lastChangedAtText||'',
isComplete:Boolean(_11.isComplete)
};
}



function buildHrProfileResultSummary(visibleCount,_1q){
const _1r=Math.max(0,Number(_1q)||0);
const _1s=Math.min(_1r,Math.max(0,Number(visibleCount)||0));
return _1s<_1r
?localeFormat(_3.hrDirectoryShownOfTotal,[_1s,_1r])
:localeFormat(_3.hrDirectoryTotalOnly,[_1r]);
}

function buildHrProfileRenderState(rows,visibleCount=_i){
const _1f=Array.isArray(rows)?rows:[];
const _1t=Math.min(
_1f.length,
Math.max(0,Number(visibleCount)||_i)
);
return{
hrProfileRows:_1f.slice(0,_1t).map(toHrProfileListRow),
hrProfileResultCount:_1f.length,
hrProfileResultSummary:buildHrProfileResultSummary(_1t,_1f.length),
hrProfileVisibleCount:_1t,
hrProfileHasMore:_1t<_1f.length
};
}

function decorateDirectoryRow(_11){
const membershipStatus=_11.membershipStatus==='left'?'left':'active';
return Object.assign({},_11,{
membershipStatus,
membershipStatusText:membershipStatus==='left'?_3.hrMembershipLeft:_3.hrMembershipActive,
joinedAtText:formatListTime(_11.joinedAt,{reviewStatus:_11.joinedAtReviewStatus}),
leftAtText:formatListTime(_11.leftAt,{reviewStatus:_11.leftAtReviewStatus}),

selfSubmittedAtText:formatListTime(_11.selfSubmittedAt,{reviewStatus:_11.selfSubmittedAtReviewStatus}),
maintainedAtText:formatListTime(_11.maintainedAt,{reviewStatus:_11.maintainedAtReviewStatus}),
maintainedByName:String(_11.maintainedByName||''),
lastChangedAtText:formatListTime(_11.lastChangedAt,{reviewStatus:_11.lastChangedAtReviewStatus}),
assignments:(_11.assignments||[]).map((_1u)=>Object.assign({},_1u,{
historical:membershipStatus==='left'||Boolean(_1u.historical)
}))
});
}

function buildGovernanceAssignments(_11){
return Array.isArray(_11&&_11.assignments)
?_11.assignments.filter((_1u)=>_1u&&_1u.assignmentId)
:[];
}

function buildHistoricalProfileFields(fields){
return(Array.isArray(fields)?fields:[]).map((field)=>({
id:String(field.id||''),
label:String(field.label||''),
valueText:String(field.pendingValue||field.value||_3.hrProfileNoValue),
hasPendingValue:Boolean(field.pendingValue),
historical:true
})).filter((field)=>field.id&&field.label);
}


function formatProfileComparisonValue(_z,value){
if(_z==='date')return formatDateTextOnly(value);
if(_z==='datetime')return formatDateTimeText(normalizeDateTimeInstant(value))||value;
return value;
}

function buildProfileReviewHistory(_1v){
const _1w={
approve:_3.hrReviewActionApproved,
reject:_3.hrReviewActionRejected,
maintained:_3.hrReviewActionMaintained
};
return(Array.isArray(_1v)?_1v:[]).map((_11)=>({
id:String(_11.id||''),
actionText:_1w[_11.action]||_3.hrReviewActionUpdated,
reason:String(_11.reason||''),
reviewerName:String(_11.reviewerName||_3.hrReviewUnknownReviewer),
createdAtText:formatDetailTime(_11.createdAt,{reviewStatus:_11.createdAtReviewStatus})
})).filter((_11)=>_11.id);
}

function assignmentTarget(_v,organizationId,id){
const _1x=(_v.personIdentityOrganizations||[]).find(row=>row.organizationId===organizationId);
if(!_1x|| !_1x.canEditAssignments)return null;
return id?(_1x.assignments||[]).find(row=>row.id===id):_1x;
}

function assignmentPickerIndex(_v,_y){
const _w=_y.currentTarget&&_y.currentTarget.dataset;
if(!_v.membershipAssignmentFormVisible|| !_w||Number(_w.assignmentSession)!==_v.assignmentPickerSession)return-1;
const value=_y.detail&&_y.detail.value;
return typeof value==='number'||(typeof value==='string'&&value.trim())?Number(value):-1;
}

function assignmentChoiceName(options,id,_1y){
if(!id)return'';
const selected=options.find(row=>String(row.id)===String(id));
return selected&&selected.name||_1y||_b.visibilityGroups.unavailableOption;
}

function assignmentIdentityChoices(_1x,_1z,_20){
const _1f=_1x&&_1x.dictionaries&&_1x.dictionaries.identities;
const options=Array.isArray(_1f)?_1f.filter(_11=>(_11.natureIds||[]).includes(_1z)):[];
const index=options.findIndex(_11=>_11.id===_20);
let notice='';
if(!_1z)notice=_a.chooseNatureFirst;
else if(!Array.isArray(_1f))notice=_a.loadFailed;
else if(!options.length)notice=_a.noMatchingIdentity;
else if(_20&&index<0)notice=_a.incompatible;
const placeholder=options.length?_4.copy_d1856227b6
:_1z&&Array.isArray(_1f)?_a.noIdentities:notice;
return{options,index,notice,placeholder};
}

function assignmentGroupMoved(_1x,_1e){
if(!_1e.workGroupId|| !_1e.departmentId)return false;
const _21=(_1x&&_1x.dictionaries||{}).workGroups||[];

return _21.some(row=>String(row.id)===String(_1e.workGroupId)&&row.departmentId
&&String(row.departmentId)!==String(_1e.departmentId));
}

function assignmentWorkGroupChoices(_1x,_22){
if(!_22)return[];
const _23=_1x&&_1x.dictionaries||{};
const _21=(_23.workGroups||[]).filter(row=>String(row.departmentId)===String(_22));
const options=[{id:'',name:_3.copy_fe59d1afcd}];
if(!_21.length)return options;
return options.concat(_1.scopeDirectory({departments:_23.departments,workGroups:_21}).workGroups);
}


function assignmentEditorChoices(_v,_1x,_1e){
const _23=_1x&&_1x.dictionaries||{};
const _24=_23.departments||[];
const _25=_23.assignmentNatures||[];
const _26=assignmentIdentityChoices(_1x,_1e.assignmentKind,_1e.identityId);
const _21=assignmentWorkGroupChoices(_1x,_1e.departmentId);
const index=(options,id)=>Math.max(0,options.findIndex(row=>String(row.id)===String(id)));
return{
assignmentPickerSession:Number(_v.assignmentPickerSession||0)+1,
assignmentKindValues:_25.map(row=>row.id),
assignmentKindOptions:_25.map(row=>row.name),
assignmentDepartmentOptions:_24,assignmentDepartmentIndex:index(_24,_1e.departmentId),
assignmentIdentityOptions:_26.options,assignmentIdentityIndex:Math.max(0,_26.index),
assignmentWorkGroupOptions:_21,assignmentWorkGroupIndex:index(_21,_1e.workGroupId),
membershipAssignmentForm:{
..._1e,
assignmentKindIndex:_25.findIndex(row=>row.id===_1e.assignmentKind),
department:assignmentChoiceName(_24,_1e.departmentId,_1e.department||_1e.departmentName),
identity:assignmentChoiceName(_26.options,_1e.identityId,_1e.identity),
identityNotice:_26.notice,identityPlaceholder:_26.placeholder,
workGroup:assignmentChoiceName(_21,_1e.workGroupId,_1e.workGroup||_1e.workGroupName),
workGroupNotice:(!_1e.id||_1e.writable.workGroup)&&assignmentGroupMoved(_1x,_1e)
?_b.participantScope.groupMismatch:''
}
};
}

function assignmentFields(_11,_27){
const fields=_11.writableFields;
const allows=key=>Array.isArray(fields)?fields.includes('*')||fields.includes(key):!_27;
return{
nature:allows('assignmentNature'),
department:allows('departmentId'),
identity:allows('identityCategoryId'),
workGroup:allows('workGroupId')
};
}

function decorateFilterOptions(options,_28){
const _s={};
Object.keys(options||{}).forEach((key)=>{
const _1n=Array.isArray(_28[key])?_28[key]:[];
const _29=key==='workGroups'?options[key].filter(_11=>_1.allowed(_28.departments,_11)):options[key]||[];
_s[key]=_29.map((_11)=>Object.assign({},_11,{
selected:_1n.indexOf(_11.value)>=0
}));
});
return _s;
}

function applyDirectoryDepartmentFilter(_28,options){
if(!_28.workGroups.length)return;
const _29=new Set((options.workGroups||[]).filter(_11=>_1.allowed(_28.departments,_11)).map(_11=>_11.value));
_28.workGroups=_28.workGroups.filter(id=>_29.has(id));
}


function currentDirectoryFilters(_28,options){
const _2a={...emptyHrProfileFilters(),..._28};
if(!options.searchFields.some(_11=>_11.value===_2a.searchField))_2a.searchField='all';
if(!options.sortModes.some(_11=>_11.value===_2a.sortMode))_2a.sortMode='name_asc';
for(const key of['assignmentNatures','departments','identities','bindingStates']){
const _29=new Set((options[key]||[]).map(_11=>_11.value));
_2a[key]=_2a[key].filter(id=>_29.has(id));
}
applyDirectoryDepartmentFilter(_2a,options);
return _2a;
}

function buildActiveFilterChips(options,_28){
const _2b=[];
Object.keys(options||{}).forEach((key)=>{
if(!Array.isArray(_28[key])|| !_28[key].length)return;
const _2c=options[key]||[];
const _2d=key==='workGroups'?_1.scopeDirectory({
workGroups:_2c.map(_11=>({..._11,name:_11.label}))
}).workGroups:_2c;
_2d.forEach((_11)=>{
if(_28[key].indexOf(_11.value)<0)return;
_2b.push({id:key+':'+_11.value,category:key,value:_11.value,
label:key==='workGroups'?_11.name:_11.label,departmentName:_11.departmentName||''});
});
});
return _2b;
}

function deletionCategoryLabel(category){
const _2e=String(category||'').replace(/([A-Z])/g,'_$1').toLowerCase();
const _2f={
scoring_records:_3.hrDeletionBlockScoring,
scoring_designations:_3.hrDeletionBlockScoringDesignation,
audit_submissions:_3.hrDeletionBlockAuditSubmission,
audit_steps:_3.hrDeletionBlockAuditStep,
audit_signatures:_3.hrDeletionBlockSignature,
audit_events:_3.hrDeletionBlockAuditEvent,
venue_bookings:_3.hrDeletionBlockVenue,
profile_review_history:_3.hrDeletionBlockProfileReview,
reviewed_profile_records:_3.hrDeletionBlockReviewedProfile,
merged_person_history:_3.hrDeletionBlockMergedHistory,
current_operator:_3.hrDeletionBlockCurrentOperator,
last_effective_super_admin:_3.hrDeletionBlockLastSuperAdmin,
legacy_hr_records:_3.hrDeletionCleanupHr,
profile_records:_3.hrDeletionCleanupProfile,
profile_values:_3.hrDeletionCleanupProfileValues,
global_profile_values:_3.hrDeletionCleanupGlobalProfile,
global_profile_values_restored:_3.hrDeletionCleanupGlobalProfileRestored,
global_profile_history:_3.hrDeletionCleanupGlobalProfileHistory,
signature_templates:_3.hrDeletionCleanupSignatureTemplate,
stamp_assignment_grants:_7.deletionCleanup,
notifications:_3.hrDeletionCleanupNotification,
notification_outbox:_3.hrDeletionCleanupNotificationOutbox,
audit_read_cursors:_3.hrDeletionCleanupReadCursor,
read_cursors:_3.hrDeletionCleanupReadCursor,
audit_verification_permissions:_3.hrDeletionCleanupVerificationPermission,
verification_permissions:_3.hrDeletionCleanupVerificationPermission,
admin_grants:_3.hrDeletionCleanupAdminGrant,
admin_records:_3.hrDeletionCleanupAdminRecord,
legacy_admin_records:_3.hrDeletionCleanupAdminRecord,
admin_permission_audit_preserved:_3.hrDeletionCleanupAdminAuditPreserved,
admin_permission_audit_redacted:_3.hrDeletionCleanupAdminAuditRedacted,
admin_permission_overrides:_3.hrDeletionCleanupAdminOverride,
admin_permission_override_issuers_redacted:_3.hrDeletionCleanupAdminOverrideIssuer,
redacted_admin_permission_audit:_3.hrDeletionCleanupAdminAuditRedacted,
redacted_admin_permission_override_issuers:_3.hrDeletionCleanupAdminOverrideIssuer,
identity_invites:_3.hrDeletionCleanupIdentityInvite,
identity_invites_for_member:_3.hrDeletionCleanupIdentityInvite,
active_identity_invites_issued:_3.hrDeletionCleanupIssuedIdentityInvite,
issued_identity_invites_revoked:_3.hrDeletionCleanupIssuedIdentityInvite,
identity_tokens:_3.hrDeletionCleanupIdentityToken,
identity_tokens_for_member_claims:_3.hrDeletionCleanupIdentityToken,
active_identity_tokens_issued:_3.hrDeletionCleanupIssuedIdentityToken,
issued_identity_tokens_revoked:_3.hrDeletionCleanupIssuedIdentityToken,
identity_claims:_3.hrDeletionCleanupIdentityClaim,
account_recovery_requests:_3.hrDeletionCleanupRecoveryRequest,
recovery_requests:_3.hrDeletionCleanupRecoveryRequest,
account_recovery_approvals:_3.hrDeletionCleanupRecoveryApproval,
recovery_approvals_redacted:_3.hrDeletionCleanupRecoveryApproval,
recovery_approver_references:_3.hrDeletionCleanupRecoveryApproval,
auth_sessions:_3.hrDeletionCleanupSession,
sessions:_3.hrDeletionCleanupSession,
legacy_user_bindings:_3.hrDeletionCleanupLegacyBinding,
accounts:_3.hrDeletionCleanupAccount,
wechat_bindings:_3.hrDeletionCleanupWechatBinding,
recovery_credentials:_3.hrDeletionCleanupRecoveryCredential,
auth_audit_events_redacted:_3.hrDeletionCleanupAuthAudit,
redacted_audit_events:_3.hrDeletionCleanupAuthAudit,
assignments:_3.hrDeletionCleanupAssignment,
memberships:_3.hrDeletionCleanupMembership,
persons:_3.hrDeletionCleanupPerson,
scoring_caches:_3.hrDeletionCleanupCache,
legacy_auth_challenges:_3.hrDeletionCleanupLegacyChallenge,
bootstrap_sessions:_3.hrDeletionCleanupBootstrapSession,
auth_policy_references:_3.hrDeletionCleanupAuthPolicy
};
return _2f[_2e]||_3.hrDeletionRelatedData;
}

function decorateDeletionImpact(rows){
return(rows||[]).filter((_11)=>Number(_11.count||0)>0).map((_11,index)=>({
id:String(_11.category||_11.type||'impact')+':'+String(_11.id||index),
label:deletionCategoryLabel(_11.category),
count:Number(_11.count||0)
}));
}

function decorateDeletionRules(rows){
const _2g={
step_condition:_3.hrDeletionReferenceStepCondition,
approval_step:_3.hrDeletionReferenceApprovalStep,
starter_condition:_3.hrDeletionReferenceStarterCondition,
approver:_3.hrDeletionReferenceVenueApprover
};
return(rows||[]).map((_11,index)=>{
const typeLabel=_11.type==='audit_template'
?_3.hrDeletionAuditTemplate:_3.hrDeletionVenueRule;
const _2h=_11.stepName||(Number(_11.stepOrder||0)>0
?localeFormat(_3.hrDeletionStepOrder,[Number(_11.stepOrder)]):'');
return{
id:[_11.type||'rule',_11.id||index,_11.reference||'',_2h].join(':'),
label:_11.name||typeLabel,
typeLabel,
referenceText:[_2h,_2g[_11.reference]||''].filter(Boolean).join(' · '),
wouldDisable:Boolean(_11.wouldDisable)
};
});
}

module.exports=Behavior({
data:{
validationCopy,
hrTemplateCopy:_8,
hrTemplatePreviewId:'',
hrTemplateExpandedFieldIds:[],
hrTemplateExpandedOptionsIds:[],
hrTemplateDirty:false,
hrTemplateErrorCount:0,
hrTemplateFormError:''
},
methods:{
async loadHrList(){
const request=_g.beginRequest(this,'hrList');
this.setLoading('hr',true);
try{
const _s=await this.callCloud('listHrInfo');
if(!_g.isRequestCurrent(this,request))return;
const _2i=_s.list||[];


this._hrList=_2i;
if(this.data.adminCandidatePickerVisible&& !this.data.authorizationEnforced)this.openAdminCandidatePicker();
}catch(error){
if(!_g.isRequestCurrent(this,request)||(error&&error.silent))return;
_0.showToast({
title:_3.copy_838181f305,
icon:'none'
});
}finally{
if(_g.isRequestCurrent(this,request))this.setLoading('hr',false);
}
},

async batchMaintainFromHrInfo(){
this.setLoading('batchMaintain',true);
try{
const _s=await this.callCloud('batchMaintainFromHrInfo');

if(_s.status!=='success'){
_0.showToast({
title:_s.message||_3.integrityCheckFailed,
icon:'none'
});
return;
}

await this.loadDepartmentList();
await this.loadWorkGroupList();
await this.loadIdentityList();
this.updateHrFormOptions();

_0.showToast({
title:_3.integrityCheckCompleted,
icon:'success'
});
}catch(error){
_0.showToast({
title:_3.integrityCheckFailed,
icon:'none'
});
}finally{
this.setLoading('batchMaintain',false);
}
},

async reactivateHrMembership(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
if(this.data.reactivatingHrId)return;
if(!this.data.canManageHrPeople)return _2('forbidden');
if(!hrId)return _2('changed');
this.setData({reactivatingHrId:hrId});
try{
const _s=await this.callCloud('reactivateHrMembership',{
hrId,
organizationId:_g.getSnapshot().orgId||this.data.currentOrganizationId||''
});
if(!_s||_s.status!=='success'){
_0.showToast({title:_s&&_s.message||_3.membershipReactivateFailed,icon:'none'});
return;
}
if(this.data.showHrPersonDetail&&String(this.data.detailHrId||'')===hrId){
this.closeHrPersonDetail();
}
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
_0.showToast({title:_3.hrReactivatedNoPosition,icon:'success'});
}catch(error){
_0.showToast({title:_3.membershipReactivateFailed,icon:'none'});
}finally{
this.setData({reactivatingHrId:''});
}
},

async previewPermanentHrDeletion(e){
const scope=String(e&&e.currentTarget&&e.currentTarget.dataset.scope||'membership');
const _2j=this.data.detailHrGovernance||{};
if(this.data.hrPermanentDeletionLoading)return;
if(!this.data.canDeleteHrPeople||(scope==='person'&& !this.data.isSuperAdmin))return _2('forbidden');
const _u={
scope,
hrId:String(this.data.detailHrId||''),
personId:String(_2j.personId||''),
organizationId:String(_g.getSnapshot().orgId||this.data.currentOrganizationId||''),
name:String(this.data.detailHrValues&&this.data.detailHrValues._name||_2j.name||''),
studentId:String(this.data.detailHrValues&&this.data.detailHrValues._studentId||_2j.studentId||'')
};
if(!_u.hrId||(scope==='person'&& !_u.personId))return;
const _2k=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this._hrPermanentDeletionPreviewSeq=_2k;
this._hrPermanentDeletionClientRequestId='';
this.setData({
hrPermanentDeletionLoading:true,
hrPermanentDeletionScope:scope,
hrPermanentDeletionTarget:null
});
try{
const _s=await this.callCloud('previewHrMemberDeletion',{
scope,
hrId:_u.hrId,
personId:_u.personId,
organizationId:_u.organizationId
});
if(this._hrPermanentDeletionPreviewSeq!==_2k
|| !this.data.showHrPersonDetail
||String(this.data.detailHrId||'')!==_u.hrId)return;
if(!_s||_s.status!=='success'|| !_s.preview){
_0.showToast({title:_s&&_s.message||_3.hrDeletionPreviewFailed,icon:'none'});
return;
}
const _2l=Object.assign({},_s.preview,{
organizations:(_s.preview.organizations||[]).map((_11)=>Object.assign({},_11,{
organizationNameText:_11.organizationName||_3.hrDeletionUnknownOrganization,
membershipStatusText:_11.membershipStatus==='left'
?_3.hrMembershipLeft:_3.hrMembershipActive
}))
});
this.setData({
hrPermanentDeletionVisible:true,
hrPermanentDeletionScope:scope,
hrPermanentDeletionTarget:_u,
hrPermanentDeletionPreview:_2l,
hrPermanentDeletionResult:null,
hrPermanentDeletionBlockers:decorateDeletionImpact((_2l.blockers||[]).concat(_2l.safetyBlocks||[])),
hrPermanentDeletionCleanup:decorateDeletionImpact(_2l.cleanupImpact||[]),
hrPermanentDeletionRules:decorateDeletionRules(_2l.affectedRules||[]),
hrPermanentDeletionCleanupAccepted:false,
hrPermanentDeletionCanForce:Boolean(_2l.canForce),
hrPermanentDeletionForceAccepted:false,
hrPermanentDeletionConfirmation:''
});


this._hrPermanentDeletionClientRequestId=createPermanentDeletionClientRequestId();
}catch(error){
if(this._hrPermanentDeletionPreviewSeq!==_2k)return;
_0.showToast({title:getErrorText(error,_3.hrDeletionPreviewFailed),icon:'none'});
}finally{
if(this._hrPermanentDeletionPreviewSeq===_2k){
this.setData({hrPermanentDeletionLoading:false});
}
}
},

closePermanentHrDeletion(){
if(this.data.hrPermanentDeletionLoading)return;
this._hrPermanentDeletionPreviewSeq=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this._hrPermanentDeletionClientRequestId='';
const _2m=Boolean(this.data.hrPermanentDeletionResult);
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
if(_2m&&this.data.showHrPersonDetail)this.closeHrPersonDetail();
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
const _2l=this.data.hrPermanentDeletionPreview;
const _u=this.data.hrPermanentDeletionTarget;
if(!_2l|| !_u||this.data.hrPermanentDeletionLoading)return;


const _2n= !_2l.eligible&&Boolean(this.data.hrPermanentDeletionCanForce);
if(!_2l.eligible&& !_2n)return;
if(_2n&& !this.data.hrPermanentDeletionForceAccepted)return;
const scope=_u.scope;
const _2o=Array.isArray(this.data.hrPermanentDeletionCleanup)
&&this.data.hrPermanentDeletionCleanup.length>0;
if(_2o&& !this.data.hrPermanentDeletionCleanupAccepted)return;
if(scope==='person'&&this.data.hrPermanentDeletionConfirmation!==String(_2l.target&&_2l.target.studentId||'')){
_0.showToast({title:_3.hrDeletionStudentIdMismatch,icon:'none'});
return;
}
if(!this._hrPermanentDeletionClientRequestId){
this._hrPermanentDeletionClientRequestId=createPermanentDeletionClientRequestId();
}
this.setData({hrPermanentDeletionLoading:true});
try{
const _s=await this.callCloud(
scope==='person'?'deletePersonPermanently':'deleteHrMembershipPermanently',
{
hrId:_u.hrId,
personId:_u.personId,
organizationId:_u.organizationId,
expectedVersion:_2l.version,
clientRequestId:this._hrPermanentDeletionClientRequestId,
acceptCleanup:!_2o||this.data.hrPermanentDeletionCleanupAccepted,
force:_2n,
confirmStudentId:scope==='person'?this.data.hrPermanentDeletionConfirmation:''
}
);
if(!_s||_s.status!=='success'){
_0.showToast({title:_s&&_s.message||_3.hrDeletionExecuteFailed,icon:'none'});
return;
}
const _2p=_s.result&&typeof _s.result==='object'
?_s.result:_s;
const _2q=decorateDeletionImpact(Object.keys(_2p.cleanupCounts||{}).map((category)=>({
category,
count:Number(_2p.cleanupCounts[category]||0)
})));
const _2r=_2p.affectedRules||[];
const _2s=_2p.disabledRules||[];
const _2t=new Set(_2s.map((_11)=>(
String(_11.type||'')+':'+String(_11.id||'')
)));
const _2u=_2r.map((_11)=>Object.assign({},_11,{
wouldDisable:_2t.has(String(_11.type||'')+':'+String(_11.id||''))
}));
_2s.forEach((_11)=>{
const key=String(_11.type||'')+':'+String(_11.id||'');
if(!_2r.some((_2v)=>(
String(_2v.type||'')+':'+String(_2v.id||'')===key
)))_2u.push(Object.assign({wouldDisable:true},_11));
});
const affectedRules=decorateDeletionRules(_2u);
const disabledRules=decorateDeletionRules(_2s.map((_11)=>(
Object.assign({wouldDisable:true},_11)
)));
this.setData({
hrPermanentDeletionLoading:false,
hrPermanentDeletionResult:{
forced:Boolean(_2p.forced),
cleanup:_2q,
affectedRules,
disabledRules
}
});
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
}catch(error){
_0.showToast({title:getErrorText(error,_3.hrDeletionExecuteFailed),icon:'none'});
}finally{
this.setData({hrPermanentDeletionLoading:false});
}
},

checkHrDictionaryIntegrity(){
return this.batchMaintainFromHrInfo();
},

async loadHrProfileAdminData(){
const request=_g.beginRequest(this,'hrProfileAdmin');
this.setLoading('profile',true);
try{


const _2w=this.data.canReadAuthGovernance
?this.loadHrGovernanceRows().then((value)=>({ok:true,value}),(error)=>({ok:false,error}))
:Promise.resolve({ok:true,value:new Map()});
const _s=await this.callCloud('listHrProfileAdminData');
if(!_g.isRequestCurrent(this,request))return;
if(_s.status!=='success'){
_0.showToast({
title:_s.message||_3.copy_530e6c15c0,
icon:'none'
});
return;
}

const _2x=await _2w;
if(!_g.isRequestCurrent(this,request))return;
const _2y=_2x.ok?_2x.value:new Map();
const _2z= !_2x.ok
&& !(_2x.error&&_2x.error.silent);

const _30=_s.template||null;
const _31=this.mergeHrGovernanceRows(_s.rows||[],_2y).map(decorateDirectoryRow);
const hrProfileFields=_30&&Array.isArray(_30.fields)?_30.fields:[];
const _32=buildHrProfileFilterOptions(_31);
const _28=currentDirectoryFilters(this.data.hrProfileFilters,_32);
const hrProfileFilterOptions=decorateFilterOptions(_32,_28);
const _33=applyHrProfileFilters(_31,_28);
const _34=this.buildHrMemberActionState(_33);
const selected=new Set(_34.selectedHrMemberIds);
const _35=_33.map((_11)=>Object.assign({},_11,{
selected:selected.has(String(_11.id||''))
}));

this._hrProfileRawRows=_31.map((_11)=>Object.assign({},_11,{
selected:selected.has(String(_11.id||''))
}));
this._hrProfileFilteredRows=_35;
this.setData(Object.assign({
hrProfileTemplateForm:_30?{
description:_30.description||'',
editMode:_30.editMode||PROFILE_EDIT_MODE_OPTIONS[0].value,
editModeLabel:(PROFILE_EDIT_MODE_OPTIONS.find((_11)=>_11.value===(_30.editMode||PROFILE_EDIT_MODE_OPTIONS[0].value))||PROFILE_EDIT_MODE_OPTIONS[0]).label,
fields:Array.isArray(_30.fields)&&_30.fields.length
?_30.fields.map((_11)=>normalizeHrProfileFieldForForm(_11))
:[createEmptyProfileField()]
}:emptyHrProfileTemplateForm(),
hrProfileFields,
hrProfileFilters:_28,
hrProfileFilterOptions,
hrProfileSearchFieldIndex:Math.max(0,_32.searchFields.findIndex((_11)=>_11.value===_28.searchField)),
hrProfileSortIndex:Math.max(0,_32.sortModes.findIndex((_11)=>_11.value===_28.sortMode)),
hrProfileActiveFilterChips:buildActiveFilterChips(_32,_28),
hrGovernanceUnavailable:_2z
},_34,buildHrProfileRenderState(_35)));
}catch(error){
if(!_g.isRequestCurrent(this,request)||(error&&error.silent))return;
_0.showToast({
title:_3.copy_530e6c15c0,
icon:'none'
});
}finally{
if(_g.isRequestCurrent(this,request))this.setLoading('profile',false);
}
},

async loadHrGovernanceDirectory(){

const request=_g.beginRequest(this,'hrProfileAdmin');
this.setLoading('profile',true);
try{
const _2y=await this.loadHrGovernanceRows();
if(!_g.isRequestCurrent(this,request))return;
const rows=Array.from(_2y.values()).map((_11)=>{
const assignments=buildGovernanceAssignments(_11);
return decorateDirectoryRow(this.applyHrGovernancePermissions(Object.assign({},_11,{
id:_11.hrId||_11.id,
assignments,
departments:assignments.map((_1u)=>_1u.department).filter(Boolean),
identities:assignments.map((_1u)=>_1u.identityCategoryName).filter(Boolean),
workGroups:assignments.map((_1u)=>_1u.workGroup).filter(Boolean),
assignmentNatures:assignments.map((_1u)=>_1u.assignmentNature).filter(Boolean),
assignmentCount:assignments.length,
auditStatus:'',
auditStatusText:'',
hasPending:false
})));
});
const _36=buildHrProfileFilterOptions(rows);
const _28=currentDirectoryFilters(this.data.hrProfileFilters,_36);
const options=decorateFilterOptions(_36,_28);
const _33=applyHrProfileFilters(rows,_28);
const _34=this.buildHrMemberActionState(_33);
const selected=new Set(_34.selectedHrMemberIds);
const _35=_33.map((_11)=>Object.assign({},_11,{
selected:selected.has(String(_11.id||''))
}));
this._hrProfileRawRows=rows.map((_11)=>Object.assign({},_11,{
selected:selected.has(String(_11.id||''))
}));
this._hrProfileFilteredRows=_35;
this.setData(Object.assign({
hrProfileFields:[],
hrProfileFilters:_28,
hrProfileFilterOptions:options,
hrProfileSearchFieldIndex:Math.max(0,_36.searchFields.findIndex((_11)=>_11.value===_28.searchField)),
hrProfileSortIndex:Math.max(0,_36.sortModes.findIndex((_11)=>_11.value===_28.sortMode)),
hrProfileActiveFilterChips:buildActiveFilterChips(_36,_28),
hrGovernanceUnavailable:false
},_34,buildHrProfileRenderState(_35)));
}catch(error){
if(!_g.isRequestCurrent(this,request)||error&&error.silent)return;
_0.showToast({title:_3.copy_e58fa637eb,icon:'none'});
}finally{
if(_g.isRequestCurrent(this,request))this.setLoading('profile',false);
}
},

async loadHrProfileTemplates(){
if(this.data.authorizationEnforced&&this.data.canSelectHrProfileTemplate&& !this.data.canReadHrProfileTemplates
&& !this.data.canCreateHrProfileTemplates&& !this.data.canUpdateHrProfileTemplates&& !this.data.canDeleteHrProfileTemplates)return;
if(!this.data.canReadHrProfileTemplates&& !this.data.canManageHrProfileTemplates&& !this.data.canSelectHrProfileTemplate
&& !this.data.isSuperAdmin&& !(this.data.user.permissions||{})['hr.profile_templates.manage.delete'])return;
const request=_g.beginRequest(this,'hrTemplateCatalog');
this.setLoading('hrProfileTemplates',true);
try{
const _s=await this.callCloud('listHrProfileTemplates');
if(this._pageVisible===false|| !_g.isRequestCurrent(this,request))return;
if(_s.status!=='success'){
showShortToast(_3.copy_e52119b17e);
return;
}
const _37=_s.activeSnapshot||null;
if(_37&&Array.isArray(_37.fields)){
_37.editModeHint=editModeHintFor(_37.editMode,_8);
_37.fields=_37.fields.map((field)=>{
const _38=PROFILE_FIELD_TYPE_OPTIONS.find((_11)=>_11.value===field.type);
let ruleText='';
if(field.type==='text'&&(field.minLength!=null||field.maxLength!=null)){
ruleText=localeFormat(_3.copy_d631c78751,[field.minLength==null?_3.copy_62676bc383:field.minLength,field.maxLength==null?_3.copy_62676bc383:field.maxLength]);
}else if(field.type==='number'){
if(field.numberRule==='length_range'){
ruleText=localeFormat(_3.copy_bfcf17946a,[field.minDigits==null?_3.copy_62676bc383:field.minDigits,field.maxDigits==null?_3.copy_62676bc383:field.maxDigits]);
}else if(field.minValue!=null||field.maxValue!=null){
ruleText=localeFormat(_3.copy_9e71d66edf,[field.minValue==null?_3.copy_62676bc383:field.minValue,field.maxValue==null?_3.copy_62676bc383:field.maxValue]);
}
if(field.allowDecimal===false)ruleText=localeFormat(_3.copy_d593ce302d,[ruleText?`${ruleText} · `:'']);
}else if(field.type==='sequence'){
ruleText=(field.options||[]).length
?buildHrFieldOptionsSummary(field.options.join('\n'))
:_3.copy_266af79ece;
}
return Object.assign({},field,{
typeLabel:_38?_38.label:field.type,
ruleText
});
});
}
this.setData({
hrProfileTemplateList:(_s.list||[]).map((_30)=>Object.assign({},_30,{

fields:(_30.fields||[]).map((field)=>
decorateHrTemplateField(Object.assign({},field,normalizeHrProfileFieldForForm(field)),[],{},[]))
})),
activeHrProfileSnapshot:_37,
canManageHrProfileTemplates:_s.canManage===true,
canSelectHrProfileTemplate:_s.canSelect===true
});
}catch(_){
if(this._pageVisible!==false&&_g.isRequestCurrent(this,request))showShortToast(_3.copy_e52119b17e);
}finally{
if(_g.isRequestCurrent(this,request))this.setLoading('hrProfileTemplates',false);
}
},

startCreateHrProfileTemplate(){
if(this.data.authorizationEnforced&& !this.data.canCreateHrProfileTemplates)return _2('forbidden');
if(this.data.showHrTemplateEditor||this.data.loadingMap.saveProfileTemplate)return;
const _1e=emptyHrProfileTemplateForm();
const _18=_1e.fields.length?[String(_1e.fields[0].id)]:[];
this._hrTemplateFieldErrors={};
this.setData({
hrProfileTemplateForm:Object.assign({},_1e,{
editModeHint:editModeHintFor(_1e.editMode,_8),
fields:decorateHrTemplateFields(_1e.fields,_18,{},[])
}),
hrTemplatePreviewId:'',
hrTemplateExpandedFieldIds:_18,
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
focusHrTemplateEditor(_39,_3a){
if(this._pageVisible===false|| !this.data.showHrTemplateEditor)return;
const _3b=this.selectComponent('#hr-template-editor');
if(_3b)_3b.revealField(!_39&&_3a?String(_3a):'');
},

/** 记录“打开时是什么样”，用来判断有没有未保存的修改。 */
markHrTemplateBaseline(){
this._hrTemplateBaseline=hrTemplateFormSignature(this.data.hrProfileTemplateForm);
this.setData({hrTemplateDirty:false});
},

/** 按本次提交的资料项标识定位，不从提示语猜测字段。 */
markHrTemplateServerError(_1h,_3c){
const text=String(_1h||'').trim();
const fields=this.data.hrProfileTemplateForm.fields||[];
if(!text|| !fields.length)return;
const _3d=_3c&&fields.find(field=>String(field.id)===_3c);
if(!_3d)return;
const _3a=String(_3d.id);
const _19=Object.assign({},this._hrTemplateFieldErrors||{},{[_3a]:text});
const _18=(this.data.hrTemplateExpandedFieldIds||[]).indexOf(_3a)>=0
?this.data.hrTemplateExpandedFieldIds
:(this.data.hrTemplateExpandedFieldIds||[]).concat(_3a);
this._hrTemplateFieldErrors=_19;
this.setData({
hrTemplateExpandedFieldIds:_18,
hrTemplateErrorCount:Object.keys(_19).length,
hrTemplateFormError:text,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(fields,_18,_19,this.data.hrTemplateExpandedOptionsIds||[])
});
this.focusHrTemplateEditor(false,_3a);
},

/** 只在真正会保存的内容变化时提示“有未保存的修改”。 */
refreshHrTemplateDirty(){
const _3e=hrTemplateFormSignature(this.data.hrProfileTemplateForm)!==this._hrTemplateBaseline;
if(_3e!==this.data.hrTemplateDirty)this.setData({hrTemplateDirty:_3e});
},

/** 每次改动后重算字段派生信息（展开状态、选项摘要、行内提示）。 */
applyHrTemplateFields(fields,_19,changes={},_3f){
const _18=changes.hrTemplateExpandedFieldIds||this.data.hrTemplateExpandedFieldIds||[];
const _3g=changes.hrTemplateExpandedOptionsIds||this.data.hrTemplateExpandedOptionsIds||[];
const _3h=_19||this._hrTemplateFieldErrors||{};
this._hrTemplateFieldErrors=_3h;
const _3i=decorateHrTemplateFields(fields,_18,_3h,_3g);
const _1e=Object.assign({},this.data.hrProfileTemplateForm,{fields});
this.setData(Object.assign({},changes,{
'hrProfileTemplateForm.fields':_3i,
hrTemplateExpandedOptionsIds:_3i.filter(field=>field.optionsExpanded).map(field=>String(field.id)),
hrTemplateErrorCount:Object.keys(_3h).length,
hrTemplateDirty:hrTemplateFormSignature(_1e)!==this._hrTemplateBaseline
}),_3f);
},

editHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canUpdateHrProfileTemplates)return _2('forbidden');
if(this.data.showHrTemplateEditor||this.data.loadingMap.saveProfileTemplate)return;
if(!this.data.canManageHrProfileTemplates)return _2('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const _30=(this.data.hrProfileTemplateList||[]).find((_11)=>_11.id===id);
if(!_30)return;
const _3j=PROFILE_EDIT_MODE_OPTIONS.find((_11)=>_11.value===_30.editMode)||PROFILE_EDIT_MODE_OPTIONS[0];
this._hrTemplateFieldErrors={};
this.setData({
hrProfileTemplateForm:{
id:_30.id,
name:_30.name||'',
description:_30.description||'',
editMode:_3j.value,
editModeLabel:_3j.label,
editModeIndex:PROFILE_EDIT_MODE_OPTIONS.indexOf(_3j),
editModeHint:editModeHintFor(_3j.value,_8),
fields:decorateHrTemplateFields(
(_30.fields||[]).map((field)=>normalizeHrProfileFieldForForm(field)),[],{},[])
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
const _3k=this.data.hrProfileTemplateForm;
_0.showModal({
title:_8.discardTitle,
content:_8.discardMessage,
confirmText:_8.discardAction,
cancelText:_8.keepEditingAction,
confirmColor:'#ef4444',
success:(_s)=>{
if(_s.confirm&&this.data.hrProfileTemplateForm===_3k)this.closeHrProfileTemplateEditor();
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
const _3a=String(e.currentTarget.dataset.fieldId||'');
if(!_3a)return;
const current=this.data.hrTemplateExpandedFieldIds||[];
const _3l=current.indexOf(_3a)<0;
const _18=_3l
?current.concat(_3a)
:current.filter((_11)=>_11!==_3a);
this.setData({
hrTemplateExpandedFieldIds:_18,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],_18,this._hrTemplateFieldErrors,this.data.hrTemplateExpandedOptionsIds||[])
},()=>{
if(_3l)this.focusHrTemplateEditor(false,_3a);
});
},

/**
     * 编辑器组件把每次操作按动作名回传，这里只做分发：
     * 具体处理仍是原来的方法，避免同一套逻辑在组件和页面里各写一遍。
     */
onHrTemplateEditorAction(e){
const _3m=e.detail||{};
const currentTarget={dataset:_3m};
const _3n={currentTarget,detail:{value:_3m.value}};
switch(_3m.action){
case'template-input':return this.onHrProfileTemplateInput(_3n);
case'edit-mode-change':return this.onHrProfileEditModeChange(_3n);
case'field-input':return this.onHrProfileFieldInput(_3n);
case'field-type-change':return this.onHrProfileFieldTypeChange(_3n);
case'field-required-change':return this.onHrProfileFieldRequiredChange(_3n);
case'number-rule-change':return this.onHrProfileNumberRuleChange(_3n);
case'field-decimal-change':return this.onHrProfileFieldAllowDecimalChange(_3n);
case'toggle-field':return this.toggleHrTemplateFieldEditor({currentTarget});
case'move-field':return this.moveHrProfileField({currentTarget});
case'remove-field':return this.removeHrProfileField({currentTarget});
case'remove-option':return this.removeHrProfileOption({currentTarget});
case'dedupe-options':return this.dedupeHrProfileOptions({currentTarget});
case'option-move':return this.moveHrProfileOption(_3m);
case'option-drop':return this.applyHrOptionDrop(_3m);
case'option-toggle-expand':return this.toggleHrProfileOptionsExpand(_3m);
case'add-field':return this.addHrProfileField();
case'import-fields':return this.importTableFields();
case'save':return this.saveHrProfileTemplate();
case'cancel':return this.cancelHrProfileTemplateEditor();
case'field-drop':return this.applyHrFieldDrop(_3m);
default:return undefined;
}
},

async duplicateHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canCreateHrProfileTemplates)return _2('forbidden');
const id=String(e.currentTarget.dataset.id||'');
if(!id)return;
this.setLoading('duplicateHrProfileTemplate',true);
try{
const _s=await this.callCloud('duplicateHrProfileTemplateDefinition',{id});
if(_s.status!=='success')return showShortToast(_3.copy_b433d31323);
await this.loadHrProfileTemplates();
showShortToast(_3.copy_cc6172e63c,'success');
}catch(_){
showShortToast(_3.copy_b433d31323);
}finally{
this.setLoading('duplicateHrProfileTemplate',false);
}
},

deleteHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canDeleteHrProfileTemplates)return _2('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const _30=(this.data.hrProfileTemplateList||[]).find((_11)=>_11.id===id);
if(!_30)return;
_0.showModal({
title:_3.copy_f81d32f71f,
content:_3.copy_6fae2b39f0,
confirmText:_3.copy_7310bccaf5,
confirmColor:'#ef4444',
success:async(_3o)=>{
if(!_3o.confirm)return;
try{
const _s=await this.callCloud('deleteHrProfileTemplateDefinition',{id});
if(_s.status!=='success')return showShortToast(_3.copy_076bb5d383);
await this.loadHrProfileTemplates();
showShortToast(_3.copy_5398fec054,'success');
}catch(_){
showShortToast(_3.copy_076bb5d383);
}
}
});
},

async startHrProfileTemplateSwitch(e){
if(!this.data.canSelectHrProfileTemplate)return _2('forbidden');
const targetTemplateId=String(e.currentTarget.dataset.id||'');
if(!targetTemplateId)return;
const request=_g.beginRequest(this,'hrTemplateSwitchContext');
this.setLoading('hrTemplateSwitch',true);
try{
const _s=await this.callCloud('getHrProfileTemplateSwitchContext',{targetTemplateId});
if(this._pageVisible===false|| !_g.isRequestCurrent(this,request))return;
if(_s.status!=='success')return showShortToast(_3.copy_e52119b17e);
const _3p=(_s.targetTemplate&&_s.targetTemplate.fields)||[];
const _3q=buildSwitchSources(_s.sourceFields||[],_3p,
_3.copy_e6b5e03497,(_1g)=>localeFormat(_3.copy_209c97537d,[_1g]));
this.setData({
hrTemplateSwitchVisible:true,
hrTemplateSwitchTarget:Object.assign({},_s.targetTemplate,{title:_4.applyTemplateTitle(_s.targetTemplate.name)}),
hrTemplateSwitchSources:_3q,
hrTemplateSwitchToken:'',
hrTemplateSwitchSummary:null
});
}catch(_){
if(this._pageVisible!==false&&_g.isRequestCurrent(this,request))showShortToast(_3.copy_e52119b17e);
}finally{
if(_g.isRequestCurrent(this,request))this.setLoading('hrTemplateSwitch',false);
}
},

closeHrProfileTemplateSwitch(){
_g.beginRequest(this,'hrTemplateSwitchContext');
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
const _3q=[...(this.data.hrTemplateSwitchSources||[])];
if(!_3q[index])return;
const _3r=Number(_3q[index].recommendedIndex||0);
_3q[index]=Object.assign({},_3q[index],{
action,
actionIndex,
moveToNew:action==='map',
markForDelete:action==='delete',
targetTemplateFieldId:action==='map'?_3q[index].targetOptions[_3r].id:'',
targetIndex:action==='map'?_3r:0
});
this.setData({hrTemplateSwitchSources:_3q,hrTemplateSwitchToken:'',hrTemplateSwitchSummary:null});
},

onHrTemplateSwitchTargetChange(e){
const index=Number(e.currentTarget.dataset.index);
const targetIndex=Number(e.detail.value);
const _3q=[...(this.data.hrTemplateSwitchSources||[])];
if(!_3q[index])return;
const _u=_3q[index].targetOptions[targetIndex]||_3q[index].targetOptions[0];
_3q[index]=Object.assign({},_3q[index],{
targetIndex,
targetTemplateFieldId:_u.id||'',
moveToNew:Boolean(_u.id),
markForDelete:false,
action:_u.id?'map':'hide',
actionIndex:_u.id?1:0
});
this.setData({hrTemplateSwitchSources:_3q,hrTemplateSwitchToken:'',hrTemplateSwitchSummary:null});
},

buildHrTemplateSwitchActions(){
return(this.data.hrTemplateSwitchSources||[]).map((_1f)=>{
const action=_1f.markForDelete?'delete':(_1f.moveToNew?'map':'hide');
return{
sourceSnapshotFieldId:_1f.id,
action,
targetTemplateFieldId:action==='map'?_1f.targetTemplateFieldId:''
};
});
},

async previewHrProfileTemplateSwitch(){
const _u=this.data.hrTemplateSwitchTarget;
if(!_u)return;
const _3s=this.buildHrTemplateSwitchActions();
if(_3s.some((action)=>action.action==='map'&& !action.targetTemplateFieldId)){
return showShortToast(_3.copy_deff18cd29);
}
const _3t=_3s
.filter((action)=>action.action==='map')
.map((action)=>action.targetTemplateFieldId);
if(new Set(_3t).size!==_3t.length){
return showShortToast(_9.hrTemplateSwitchDuplicateTarget);
}
this.setLoading('previewHrTemplateSwitch',true);
try{
const _s=await this.callCloud('previewHrProfileTemplateSwitch',{
targetTemplateId:_u.id,
fieldActions:_3s
});
if(_s.status==='mapping_blocked'){
const _3u=new Map((this.data.hrTemplateSwitchSources||[]).map((_1f)=>[_1f.id,_1f]));
const rows=[];
(_s.blockers||[]).forEach((_3v)=>{
const _1f=_3u.get(_3v.sourceSnapshotFieldId);
const _u=_1f&&(_1f.targetOptions||[]).find((_11)=>_11.id===_3v.targetTemplateFieldId);
const fieldLabel=_1f?_1f.label:_3v.sourceSnapshotFieldId;
const targetLabel=_u?_u.displayLabel:_3v.targetTemplateFieldId;
(_3v.invalidItems||[]).forEach((_11,_3w)=>{
rows.push(Object.assign(_c.detail(Object.assign({},_3v,_11),_3w,validationCopy),{
key:`${_3v.sourceSnapshotFieldId}:${_3w}`,
memberName:_11.memberName||_9.hrTemplateSwitchIncompatibleUnnamedMember,
fieldLabel,
targetLabel,
rawValue:_11.rawValue||_9.hrTemplateSwitchIncompatibleEmptyValue,
pendingText:_11.isPending?_9.hrTemplateSwitchIncompatiblePending:''
}));
});
});
this.setData({
hrTemplateSwitchToken:_s.switchToken,
hrTemplateSwitchSummary:_s.summary,
hrTemplateSwitchBlockVisible:true,
hrTemplateSwitchBlockReport:{
title:_9.hrTemplateSwitchIncompatibleReportTitle,
intro:_9.hrTemplateSwitchIncompatibleReportDetailIntro,
rows
}
});
return;
}
if(_s.status!=='success')return showShortToast(_s.message||_3.copy_e58fa637eb);
this.setData({hrTemplateSwitchToken:_s.switchToken,hrTemplateSwitchSummary:_s.summary});
const _3x=_s.summary||{};
const _3y=_3x.hasDelete===true;
_0.showModal({
title:_3y?_3.copy_97366c6f6d:_3.copy_f6076cddc4,
content:localeFormat(_3.copy_ea656e2ae7,[_3x.mapValueCount||0,_3x.hideValueCount||0,_3x.deleteValueCount||0,_3y?_3.copy_0efc367eca:'']),
confirmText:_3y?_3.copy_27ee30d786:_3.copy_a79c2f21ae,
confirmColor:_3y?'#ef4444':'#2563eb',
success:(_3o)=>{
if(_3o.confirm)this.applyHrProfileTemplateSwitch(_3y);
}
});
}catch(error){
showShortToast(getErrorText(error,'')||_3.hrTemplateSwitchPreviewFailed);
}finally{
this.setLoading('previewHrTemplateSwitch',false);
}
},

async applyHrProfileTemplateSwitch(_3z,_40){
const _u=this.data.hrTemplateSwitchTarget;
if(!_u|| !this.data.hrTemplateSwitchToken)return;
this.setLoading('applyHrTemplateSwitch',true);
try{
const _s=await this.callCloud('applyHrProfileTemplateSwitch',{
targetTemplateId:_u.id,
fieldActions:this.buildHrTemplateSwitchActions(),
switchToken:this.data.hrTemplateSwitchToken,
confirmDelete:_3z===true,
ignoreInvalid:_40===true
});
if(_s.status!=='success'){
showShortToast(_s.status==='stale_switch'
?_3.copy_7582cffe69
:(_s.message||_3.copy_c45d6ea9d1));
return;
}
this.closeHrProfileTemplateSwitch();
await Promise.all([this.loadHrProfileTemplates(),this.loadHrProfileAdminData()]);
showShortToast(_3.copy_75349a79ee,'success');
}catch(error){
showShortToast(getErrorText(error,'')||_3.copy_c45d6ea9d1);
}finally{
this.setLoading('applyHrTemplateSwitch',false);
}
},

async applyHrTemplateSwitchIgnoringInvalid(){
const _3x=this.data.hrTemplateSwitchSummary||{};
await this.applyHrProfileTemplateSwitch(_3x.hasDelete===true,true);
},

onActiveHrProfileSettingInput(e){
const field=String(e.currentTarget.dataset.field||'');
const _37=Object.assign({},this.data.activeHrProfileSnapshot||{});
_37[field]=e.detail.value;
this.setData({activeHrProfileSnapshot:_37});
},

onActiveHrProfileModeChange(e){
const _10=PROFILE_EDIT_MODE_OPTIONS[Number(e.detail.value)]||PROFILE_EDIT_MODE_OPTIONS[0];
this.setData({
'activeHrProfileSnapshot.editMode':_10.value,
'activeHrProfileSnapshot.editModeHint':editModeHintFor(_10.value,_8)
});
},

async saveActiveHrProfileSettings(){
const _37=this.data.activeHrProfileSnapshot;
if(!_37)return _2('unavailable');
this.setLoading('saveActiveHrProfileSettings',true);
try{
const _s=await this.callCloud('saveOrgHrProfileTemplateSettings',{
description:_37.description||'',
editMode:_37.editMode||'direct'
});
if(_s.status!=='success')return showShortToast(_3.copy_215e3c57da);
await Promise.all([this.loadHrProfileTemplates(),this.loadHrProfileAdminData()]);
showShortToast(_3.copy_0aacec2714,'success');
}catch(_){
showShortToast(_3.copy_215e3c57da);
}finally{
this.setLoading('saveActiveHrProfileSettings',false);
}
},

syncHrProfileSelection(_33){
const _34=this.buildHrMemberActionState(_33);
const selected=new Set(_34.selectedHrMemberIds);
const syncSelected=_11=>{
const _41=selected.has(String(_11.id||''));
return _41=== !!_11.selected?_11:{..._11,selected:_41};
};
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(syncSelected);
this._hrProfileFilteredRows=_33.map(syncSelected);
return _34;
},

buildHrGovernanceListUpdates(_42,_43){
const _28=this.data.hrProfileFilters||{};
const _44=_43&&(
(_28.accountStates||[]).length||(_28.bindingStates||[]).length
||(_28.keyword&&['all','accountStatus'].includes(_28.searchField||'all'))
);

const _45=_44
?applyHrProfileFilters(this._hrProfileRawRows,_28)
:(this._hrProfileFilteredRows||[]).map(row=>_42.get(row.id)||row);
const _46=this.syncHrProfileSelection(_45);
const rows=this._hrProfileFilteredRows;
const _47=this.data.hrProfileRows||[];
const _1s=this.data.hrProfileHasMore?Math.min(_47.length,rows.length):rows.length;
if(_1s<_47.length){

return Object.assign(_46,buildHrProfileRenderState(rows,_1s));
}
if(_44&&rows.length!==this.data.hrProfileResultCount){
_46.hrProfileVisibleCount=_1s;
_46.hrProfileResultCount=rows.length;
_46.hrProfileResultSummary=buildHrProfileResultSummary(_1s,rows.length);
_46.hrProfileHasMore=_1s<rows.length;
}
for(let index=0;index<_1s;index++){
const row=rows[index];
if(!_47[index]||_47[index].id!==row.id||_42.has(row.id)){
_46['hrProfileRows['+index+']']=toHrProfileListRow(row);
}
}
return _46;
},

refreshHrProfileRows(_48,_49){


this._hrProfileLoadMoreAt=0;
const _4a=this._hrProfileRawRows||[];
const _34=this.syncHrProfileSelection(applyHrProfileFilters(_4a,_48));

const _46={..._34,...buildHrProfileRenderState(this._hrProfileFilteredRows)};
if(_49){
Object.assign(_46,_49,{hrProfileFilters:_48});
}else{
const _36=buildHrProfileFilterOptions(_4a);
_46.hrProfileFilterOptions=decorateFilterOptions(_36,_48);
_46.hrProfileActiveFilterChips=buildActiveFilterChips(_36,_48);
}
this.setData(_46);
},

loadMoreHrProfileRows(){
const now=Date.now();
if(this._hrProfileLoadMoreAt&&now-this._hrProfileLoadMoreAt<_j)return;
if(!this.data.hrProfileHasMore)return;
const rows=this._hrProfileFilteredRows||[];
const _4b=Math.max(0,Number(this.data.hrProfileVisibleCount)||0);
const end=Math.min(rows.length,_4b+_i);
if(end<=_4b)return;
this._hrProfileLoadMoreAt=now;
const _46={
hrProfileVisibleCount:end,
hrProfileResultCount:rows.length,
hrProfileResultSummary:buildHrProfileResultSummary(end,rows.length),
hrProfileHasMore:end<rows.length
};
rows.slice(_4b,end).map(toHrProfileListRow).forEach((row,index)=>{
_46['hrProfileRows['+(_4b+index)+']']=row;
});
this.setData(_46);
},

onHrProfileFilterGroupChange(e){
const _3m=e.detail||{};
const _w=e.currentTarget&&e.currentTarget.dataset||{};
const field=String(_3m.field||_w.field||'');
if(!field|| !Array.isArray(this.data.hrProfileFilters[field])|| !Array.isArray(_3m.value))return;
const _1n=_3m.value.map(String);
const options=this.data.hrProfileFilterOptions[field];

if(Array.isArray(options)){
const _29=new Set(options.map(_11=>_11.value));
if(_1n.some(value=> !_29.has(value)))return;
}
const _48=Object.assign({},this.data.hrProfileFilters,{[field]:_1n});
if(field==='departments')applyDirectoryDepartmentFilter(_48,this.data.hrProfileFilterOptions);
this.setData({hrProfileFilters:_48});
this.refreshHrProfileRows(_48);
},

onHrProfileSearchFieldChange(e){
const options=this.data.hrProfileFilterOptions.searchFields||[];
const index=Number(e.detail.value)||0;
const _48=Object.assign({},this.data.hrProfileFilters,{
searchField:options[index]&&options[index].value||'all'
});
this.refreshHrProfileRows(_48,{hrProfileSearchFieldIndex:index});
},

onHrProfileSortChange(e){
const options=this.data.hrProfileFilterOptions.sortModes||[];
const index=Number(e.detail.value)||0;
const _48=Object.assign({},this.data.hrProfileFilters,{
sortMode:options[index]&&options[index].value||'name_asc'
});
this.refreshHrProfileRows(_48,{hrProfileSortIndex:index});
},

toggleHrProfileAdvancedFilters(){
this.setData({hrProfileAdvancedFiltersVisible:!this.data.hrProfileAdvancedFiltersVisible});
},

clearHrProfileFilterChip(e){
const _3m=e.detail||{};
const _w=e.currentTarget&&e.currentTarget.dataset||{};
const category=String(_3m.category||_w.category||'');
const value=String(_3m.value||_w.value||'');
const current=this.data.hrProfileFilters[category];
if(!Array.isArray(current))return;
const _48=Object.assign({},this.data.hrProfileFilters,{
[category]:current.filter((_11)=>String(_11)!==value)
});
if(category==='departments')applyDirectoryDepartmentFilter(_48,this.data.hrProfileFilterOptions);
this.setData({hrProfileFilters:_48});
this.refreshHrProfileRows(_48);
},

onHrProfileKeywordInput(e){
if(!this._pageVisible|| !this.data.hasPermission||this.data.activeTab!=='hrInfo'||this.data.hrInfoMode!=='profiles')return;
const keyword=e.detail.value;
if(keyword===this.data.hrProfileFilters.keyword)return;

this.refreshHrProfileRows({...this.data.hrProfileFilters,keyword},{});
},

resetHrProfileFilters(){
const _48=emptyHrProfileFilters();
this.setData({
hrProfileFilters:_48,
hrProfileSearchFieldIndex:0,
hrProfileSortIndex:0
});
this.refreshHrProfileRows(_48);
},

exportHrProfiles(){
const rows=this._hrProfileFilteredRows||this.data.hrProfileRows||[];
if(!rows.length){
showShortToast(_3.copy_e59729af18);
return;
}

const fields=this.data.hrProfileFields||[];
const _4c=[
{key:'name',label:_3.copy_3c946202ff,groupLabel:_3.copy_142861823e,source:'name',checked:true},
{key:'studentId',label:_3.copy_cbb853db1b,groupLabel:_3.copy_142861823e,source:'studentId',checked:true},
{key:'membershipStatus',label:_3.hrExportMembershipStatus,groupLabel:_3.copy_142861823e,source:'membershipStatusText',checked:true},
{key:'joinedAt',label:_3.hrExportJoinedAt,groupLabel:_3.copy_142861823e,source:'joinedAtText',checked:true},
{key:'leftAt',label:_3.hrExportLeftAt,groupLabel:_3.copy_142861823e,source:'leftAtText',checked:true},
{key:'assignmentNature',label:_3.hrAssignmentNature,groupLabel:_3.copy_79a04f117c,source:'assignmentNatures',checked:true},
{key:'department',label:_3.copy_cb8ac66b1a,groupLabel:_3.copy_79a04f117c,source:'department',checked:true},
{key:'identity',label:_3.copy_e69d9e7df1,groupLabel:_3.copy_79a04f117c,source:'identity',checked:true},
{key:'workGroup',label:_3.copy_6cc69fb176,groupLabel:_3.copy_79a04f117c,source:'workGroup',checked:true},
{key:'wxBindStatus',label:_3.copy_f93247534b,groupLabel:_3.copy_142861823e,source:'wxBindStatus',checked:true},
{key:'auditStatus',label:_3.copy_e3070392e0,groupLabel:_3.copy_142861823e,source:'auditStatus',checked:true},
{key:'selfSubmittedAt',label:_9.hrProfileSelfSubmittedAt,groupLabel:_3.copy_142861823e,source:'selfSubmittedAtText',checked:true},
{key:'maintainedAt',label:_9.hrProfileMaintainedAt,groupLabel:_3.copy_142861823e,source:'maintainedAtText',checked:true},
{key:'maintainedBy',label:_9.hrProfileMaintainedBy,groupLabel:_3.copy_142861823e,source:'maintainedByName',checked:true},
{key:'lastChangedAt',label:_9.hrProfileLastChangedAt,groupLabel:_3.copy_142861823e,source:'lastChangedAtText',checked:true}
];
const _4d={};
for(let rowIndex=0;rowIndex<rows.length;rowIndex+=1){
const _4e=rows[rowIndex].pendingValues||{};
for(let fieldIndex=0;fieldIndex<fields.length;fieldIndex+=1){
const _3a=fields[fieldIndex].id;
if(_4e[_3a]!==undefined&&String(_4e[_3a]).trim()){
_4d[_3a]=true;
}
}
}
for(let fieldIndex=0;fieldIndex<fields.length;fieldIndex+=1){
const field=fields[fieldIndex];
_4c.push({
key:'profile_'+fieldIndex,
label:field.label,
groupLabel:_3.copy_9ec66981b8,
source:'profile',
fieldId:field.id,
fieldType:field.type,
checked:true
});
if(_4d[field.id]){
_4c.push({
key:'pending_'+fieldIndex,
label:field.label+_3.copy_5951b5b0a2,
groupLabel:_3.copy_ddb6dca5b6,
source:'pending',
fieldId:field.id,
fieldType:field.type,
checked:true
});
}
}

this.setData({
hrProfileExportVisible:true,
hrProfileExportColumns:_4c,
hrProfileExportSelectedCount:_4c.length,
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
const _4f=e.detail.value||[];
const _4g={};
for(let index=0;index<_4f.length;index+=1){
_4g[_4f[index]]=true;
}
const _4c=(this.data.hrProfileExportColumns||[]).map((_4h)=>
Object.assign({},_4h,{checked:!!_4g[_4h.key]})
);
this.setData({
hrProfileExportColumns:_4c,
hrProfileExportSelectedCount:_4f.length
});
},

selectAllHrProfileExportColumns(){
const _4c=(this.data.hrProfileExportColumns||[]).map((_4h)=>
Object.assign({},_4h,{checked:true})
);
this.setData({
hrProfileExportColumns:_4c,
hrProfileExportSelectedCount:_4c.length
});
},

clearHrProfileExportColumns(){
const _4c=(this.data.hrProfileExportColumns||[]).map((_4h)=>
Object.assign({},_4h,{checked:false})
);
this.setData({
hrProfileExportColumns:_4c,
hrProfileExportSelectedCount:0
});
},

onHrProfileExportFormatChange(e){
const format=String(e.currentTarget.dataset.format||'');
if(format!=='xlsx'&&format!=='csv')return;
this.setData({hrProfileExportFormat:format});
},

confirmHrProfileExport(){
const _4c=(this.data.hrProfileExportColumns||[]).filter((_4h)=>_4h.checked);
if(!_4c.length){
showShortToast(_3.copy_37795f5bde);
return;
}
const headers=_4c.map((_4h)=>({key:_4h.key,label:_4h.label}));
const rows=(this._hrProfileFilteredRows||this.data.hrProfileRows||[]).map((_11)=>{
const _4i={};
for(let index=0;index<_4c.length;index+=1){
const _4h=_4c[index];
const _4j=_11.currentValues||{};
const _4e=_11.pendingValues||{};
if(_4h.source==='profile'){
const value=_4j[_4h.fieldId]||'';
_4i[_4h.key]=_4h.fieldType==='datetime'?formatDateTimeText(value):value;
}else if(_4h.source==='pending'){
const value=_4e[_4h.fieldId]||'';
_4i[_4h.key]=_4h.fieldType==='datetime'?formatDateTimeText(value):value;
}else if(_4h.source==='wxBindStatus'){
const _4k={
bound:_3.copy_171e9799a7,
pending_activation:_3.copy_1ceaebed03,
unbound:_3.copy_ba9b0425fd
};
_4i[_4h.key]=_4k[_11.wxBindStatus]||_3.copy_1ceaebed03;
}else if(_4h.source==='auditStatus'){
_4i[_4h.key]=_11.auditStatusText||'';
}else if(_4h.source==='assignmentNatures'){
const _4l={staff:_3.hrNatureStaff,liaison:_3.hrNatureLiaison,other:_3.hrNatureOther};
_4i[_4h.key]=[...new Set((_11.assignments||[]).map(_1u=>
_1u.assignmentNatureLabel||_4l[_1u.assignmentNature]||'').filter(Boolean))].join('、');
}else{
_4i[_4h.key]=_11[_4h.source]||'';
}
}
return _4i;
});
this.exportHrProfileFile(headers,rows,this.data.hrProfileExportFormat||'xlsx');
},

async exportHrProfileFile(headers,rows,format){
const _4m=this.data.currentOrganizationName||_3.copy_2b8b8bf904;
const _4n=_4m+_3.copy_e39c036ae6;
this.setLoading('exportHrProfiles',true);
try{
const _s=await this.callCloud('buildTableFile',{
format,
headers,
rows,
sheetName:_3.copy_64dc3d4fff
});
if(!_s||_s.status!=='success'|| !_s.fileBase64){
showShortToast((_s&&_s.message)||_3.copy_2b61466286);
return;
}
this.setData({hrProfileExportVisible:false});
await saveAndShareFile(_s.fileBase64,_4n,_s.extension||format);
}catch(error){
showShortToast(_3.copy_2b61466286);
}finally{
this.setLoading('exportHrProfiles',false);
}
},

async openHrPersonDetail(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const _4o=this.data.canReadAuthGovernance;
if(!hrId)return _2('changed');
if(!this.data.canBrowseHrInfo&& !_4o)return _2('forbidden');
const _4p=Number(this._hrPersonDetailRequestId||0)+1;
this._hrPersonDetailRequestId=_4p;
this._correctionTarget=null;
this._hrDetailScrollTop=0;
const _2j=this.getHrGovernanceRow(hrId);
const _4q=_2j&&_2j.accountOperations;
const _4r=_4q&&_4q.revokePassphrase===true&& !_4q.read&& !_4q.resetPassphrase&& !_4q.revokeSession
&&_2j.membershipStatus==='active'&&_2j.personId&&_2j.accountId
&&_2j.auth&&typeof _2j.auth.hasPassphrase==='boolean';
const _4s=_4r?{
personId:_2j.personId,accountOperations:_4q,passphraseSet:_2j.auth.hasPassphrase,sessions:[],devices:[]
}:null;
if(this.data.membershipAssignmentFormVisible)_g.beginRequest(this,'assignmentNature');
this.setData({
...emptyCorrection(),

membershipAssignmentFormVisible:false,membershipAssignmentForm:{},detailScrollTarget:'',
assignmentNatureEditing:false,assignmentNatureBusy:false,assignmentNatureName:'',
personIdentityOrganizations:[],globalAdminIdentities:[],canAddGlobalSuperAdmin:false,
dialogFieldScroll:{...this.data.dialogFieldScroll,member:0},
memberPassphraseSession:Number(this.data.memberPassphraseSession||0)+1,
savingDetailHr:false,detailWritableFieldIds:[],detailCanManagePeople:false,detailCanReviewProfiles:false,
detailHrSecurity:null,detailHrSecurityFailed:false,detailHrPassphraseInput:'',
showDetailPassphraseForm:false,detailPassphraseError:''
});

if(!this.data.canBrowseHrInfo){
if(!_2j)return;
const _4t=_2j.membershipStatus==='left';
this.setData({
showHrPersonDetail:true,
detailHrId:hrId,
detailHrGovernance:_2j,
detailHrSecurity:_4s,
detailHrProfile:{name:_2j.name||'',studentId:_2j.studentId||''},
detailHrValues:{_name:_2j.name||'',_studentId:_2j.studentId||''},
detailHrMembershipStatus:_4t?'left':'active',
detailHrReadOnly:_4t,
detailHrJoinedAtText:formatDetailTime(_2j.joinedAt,{reviewStatus:_2j.joinedAtReviewStatus}),
detailHrLeftAtText:formatDetailTime(_2j.leftAt,{reviewStatus:_2j.leftAtReviewStatus}),
detailHrTemplate:null,
detailHrHistoricalFields:[],
detailHrReviewHistory:[],
detailHrHasPending:false,
detailHrAuditStatus:'',
detailHrAuditStatusText:'',
loadingDetailHr:false
});
if(!_4t&&this.canLoadHrAccountSecurity(_2j)){
this.loadDetailHrSecurity(_2j.personId,_4p);
}
return;
}


const _4u=[];
if(!this.data.authorizationEnforced&&(!this.data.departmentList|| !this.data.departmentList.length)){
_4u.push(this._ensureDepartmentsLoaded());
}
if(!this.data.authorizationEnforced&&(!this.data.identityList|| !this.data.identityList.length)){
_4u.push(this._ensureIdentitiesLoaded());
}
if(!this.data.authorizationEnforced&&(!this.data.workGroupList|| !this.data.workGroupList.length)){
_4u.push(this._ensureWorkGroupsLoaded());
}
if(_4u.length){
await Promise.all(_4u);
}
if(this._hrPersonDetailRequestId!==_4p)return;

this.setData({
showHrPersonDetail:true,
detailHrId:hrId,
detailHrGovernance:_2j,
detailHrSecurity:_4s,
loadingDetailHr:true
});
if(_2j&&_2j.membershipStatus!=='left'&&this.canLoadHrAccountSecurity(_2j)){
this.loadDetailHrSecurity(_2j.personId,_4p);
}
try{
const _s=await this.callCloud('getHrPersonDetail',{hrId});
if(this._hrPersonDetailRequestId!==_4p
||String(this.data.detailHrId||'')!==hrId
|| !this.data.showHrPersonDetail)return;
if(_s.status!=='success'){
_0.showToast({title:_s.message||_3.copy_e52119b17e,icon:'none'});
this.setData({showHrPersonDetail:false,loadingDetailHr:false});
return;
}
const _4v={};
const _4w=_s.profile||{};
if(_4w.name)_4v._name=_4w.name;
if(_4w.studentId)_4v._studentId=_4w.studentId;
if(_s.values){
Object.keys(_s.values).forEach(k=>{_4v[k]=_s.values[k];});
}
const detailHrTemplate=_s.template?{
..._s.template,
fields:Array.isArray(_s.template.fields)
?_s.template.fields.map((f)=>{
const field={
id:f.id||'',
writable:this.data.authorizationEnforced?(_s.writableFieldIds||[]).includes(f.id):this.data.canManageHrPeople,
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
const _4e=_s.pendingValues||{};
const fields=detailHrTemplate&&detailHrTemplate.fields||[];
const _4x=new Map(fields.map(field=>[field.id,field.type]));
const _4y=_f.buildProfileComparisonRows(
fields,
_4v,
_4e,
this.data.localeCopy.hrProfileNoValue
).map((row)=>Object.assign({},row,{
effectiveValue:formatProfileComparisonValue(_4x.get(row.id),row.effectiveValue),
pendingValue:formatProfileComparisonValue(_4x.get(row.id),row.pendingValue)
}));


const detailFieldValues={};
const detailFieldDates={};
const detailFieldDateTexts={};
const detailFieldDateTimes={};
if(detailHrTemplate&&detailHrTemplate.fields.length){
detailHrTemplate.fields.forEach((field)=>{
if(field.type==='sequence'){
const options=Array.isArray(field.options)?field.options:[];
const current=_4v[field.id]==null?'':String(_4v[field.id]);
let _4z=0;
for(let i=0;i<options.length;i+=1){
if(String(options[i])===current){_4z=i;break;}
}
detailFieldValues[field.id]=_4z;
}else if(field.type==='date'){
detailFieldDates[field.id]=toDatePickerValue(_4v[field.id]);
detailFieldDateTexts[field.id]=formatDateTextOnly(_4v[field.id]||'');
}else if(field.type==='datetime'){

const _50=normalizeDateTimeInstant(_4v[field.id]);
detailFieldDateTimes[field.id]={
date:formatDateTimePickerDate(_50),
time:formatDateTimePickerTime(_50),
text:formatDateTimeText(_50)
};
}
});
}
this.setData({
detailHrProfile:_4w,
detailWritableFieldIds:Array.isArray(_s.writableFieldIds)?_s.writableFieldIds:[],
detailCanManagePeople:this.data.authorizationEnforced?(_s.writableFieldIds||[]).length>0:this.data.canManageHrPeople,
detailCanReviewProfiles:this.data.authorizationEnforced?_s.canReviewProfiles===true:this.data.canReviewHrProfile,
detailHrMembershipStatus:_s.membershipStatus||_4w.membershipStatus||'active',
detailHrReadOnly:(_s.membershipStatus||_4w.membershipStatus)==='left',
detailHrJoinedAtText:formatDetailTime(_s.joinedAt||_4w.joinedAt,{
reviewStatus:_s.joinedAt?_s.joinedAtReviewStatus:_4w.joinedAtReviewStatus
}),
detailHrLeftAtText:formatDetailTime(_s.leftAt||_4w.leftAt,{
reviewStatus:_s.leftAt?_s.leftAtReviewStatus:_4w.leftAtReviewStatus
}),
detailHrTemplate,
detailHrHistoricalFields:[],
detailHrReviewHistory:buildProfileReviewHistory(_s.reviewHistory),
detailHrValues:_4v,
detailFieldValues,
detailFieldDates,
detailFieldDateTexts,
detailFieldDateTimes,
detailHrPendingValues:_4e,
detailHrComparisonRows:_4y,
detailHrAuditStatus:_e.getHrProfileReviewStatus(_s),
detailHrAuditStatusText:describeProfile(_s,homeCopy).statusText,
detailHrRejectionReason:_s.rejectionReason||'',
detailHrSelfSubmittedText:formatDetailTime(_s.selfSubmittedAt,{
reviewStatus:_s.selfSubmittedAtReviewStatus
}),

detailHrMaintainedText:[
formatDetailTime(_s.maintainedAt,{reviewStatus:_s.maintainedAtReviewStatus}),
String(_s.maintainedByName||'')
].filter(Boolean).join(' · '),
detailHrLastChangedText:formatDetailTime(_s.lastChangedAt,{
reviewStatus:_s.lastChangedAtReviewStatus
}),
detailHrHasPending:!!_s.hasPending,
loadingDetailHr:false
});
let _51=_4w.personId||'';
if(!_51){
const rows=this.data.hrProfileRows||[];
for(let i=0;i<rows.length;i+=1){
if(rows[i].id===this.data.detailHrId){_51=rows[i].personId||'';break;}
}
}
if(this.data.isSuperAdmin&&_51)this.loadPersonOrgProfiles(_51);
await this.loadPersonIdentities(hrId,_4p);
}catch(err){
if(this._hrPersonDetailRequestId!==_4p
||String(this.data.detailHrId||'')!==hrId)return;
_0.showToast({title:_3.copy_94b36657df,icon:'none'});
this.setData({showHrPersonDetail:false,loadingDetailHr:false});
}
},

async loadPersonIdentities(hrId,_4p){
const _52=String(hrId||this.data.detailHrId||'');
const _53=Number(_4p||this._hrPersonDetailRequestId||0);
if(!_52|| !this.data.showHrPersonDetail)return;
try{
const _s=await this.callCloud('listPersonIdentities',{
hrId:_52
});
if(Number(this._hrPersonDetailRequestId||0)!==_53
||String(this.data.detailHrId||'')!==_52
|| !this.data.showHrPersonDetail)return;
if(_s.status!=='success'){
_0.showToast({title:_s.message||_3.copy_c24b3e04d9,icon:'none'});
return;
}
const _54=_f.normalizeAssignments(
_s.organizations||[],this.data.localeCopy.hrNoPosition,
this.data.authorizationEnforced,_s.person&&_s.person.name
);
const _1e=this.data.membershipAssignmentForm;
const _2d=this.data.membershipAssignmentFormVisible
?assignmentEditorChoices(this.data,_54.find(row=>row.organizationId===_1e.organizationId),_1e):{};
this.setData({
..._2d,
personIdentityOrganizations:_54,
globalAdminIdentities:_s.globalAdminIdentities||[],
identityManagementOrganizationId:_s.managementOrganizationId||'',
canAddGlobalSuperAdmin:_s.canAddGlobalSuperAdmin===true
});
}catch(error){
if(Number(this._hrPersonDetailRequestId||0)!==_53
||String(this.data.detailHrId||'')!==_52
|| !this.data.showHrPersonDetail)return;
_0.showToast({title:_3.copy_c24b3e04d9,icon:'none'});
}
},

async loadMembershipAssignments(hrId){
return this.loadPersonIdentities(hrId);
},

startCreateMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const _55=Number(e&&e.currentTarget&&e.currentTarget.dataset.orgIndex);
const _1x=(this.data.personIdentityOrganizations||[])[Number.isFinite(_55)?_55:0];
if(!_1x|| !_1x.canEditAssignments|| !_1x.canAddAssignment)return _2('changed');
if(this.data.savingDetailHr||this.data.assignmentNatureBusy)return;
this._assignmentReturnTop=this._hrDetailScrollTop||0;
this.setData({
membershipAssignmentFormVisible:true,
...assignmentEditorChoices(this.data,_1x,{
id:'',assignmentKind:'',departmentId:'',identityId:'',workGroupId:'',
organizationId:_1x.organizationId,hrId:_1x.hrId
})
},()=>{this._scrollHrDetailTo('hr-assignment-editor');this.loadAssignmentNaturePermission();});
},

editMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const _55=Number(e.currentTarget.dataset.orgIndex);
const _56=Number(e.currentTarget.dataset.assignmentIndex);
const _1x=(this.data.personIdentityOrganizations||[])[_55];
const _11=_1x&&(_1x.assignments||[])[_56];
if(!_1x|| !_1x.canEditAssignments|| !_11|| !_11.canEdit)return _2('changed');
if(this.data.savingDetailHr||this.data.assignmentNatureBusy)return;
this._assignmentReturnTop=this._hrDetailScrollTop||0;
this.setData({
membershipAssignmentFormVisible:true,
...assignmentEditorChoices(this.data,_1x,{
..._11,writable:assignmentFields(_11,this.data.authorizationEnforced),
identityId:_11.identityCategoryId||_11.identityId||'',
identity:_11.identityCategoryName||_11.identity||'',
organizationId:_1x.organizationId,hrId:_1x.hrId
})
},()=>{this._scrollHrDetailTo('hr-assignment-editor');this.loadAssignmentNaturePermission();});
},

async loadAssignmentNaturePermission(){
const request=_g.beginRequest(this,'assignmentNature');
this.setData({assignmentNatureCanCreate:false,assignmentNatureEditing:false,assignmentNatureName:'',assignmentNatureSavedId:'',assignmentNatureBusy:false,assignmentNatureNotice:''});
if(String(this.data.membershipAssignmentForm.organizationId)!==_g.getSnapshot().orgId)return;
const _1e=this.data.membershipAssignmentForm;
if(_1e.id&&(!_1e.writable.nature||(_1e.identityId&& !_1e.writable.identity)))return;
try{
const _s=await this.callCloud('listAssignmentNatures',{});
if(_g.isRequestCurrent(this,request)&&this.data.membershipAssignmentFormVisible)this.setData({assignmentNatureCanCreate:_s.status==='success'&&_s.canCreate===true});
}catch(_){}
},

editInlineAssignmentNature(){
if(!this.data.assignmentNatureCanCreate||this.data.assignmentNatureBusy)return;
this.setData({assignmentNatureEditing:!this.data.assignmentNatureEditing,assignmentNatureName:'',assignmentNatureNotice:'',assignmentNatureSavedId:''});
},

inputInlineAssignmentNature(e){if(this.data.membershipAssignmentFormVisible&&this.data.assignmentNatureEditing&& !this.data.assignmentNatureBusy&& !this.data.assignmentNatureSavedId)this.setData({assignmentNatureName:e.detail.value});},

async saveInlineAssignmentNature(){
if(this.data.assignmentNatureBusy|| !this.data.membershipAssignmentFormVisible)return;
const _1e=this.data.membershipAssignmentForm;
if(String(_1e.organizationId)!==_g.getSnapshot().orgId)return;
if(!this.data.assignmentNatureCanCreate)return _2('forbidden');
if(!String(this.data.assignmentNatureName||'').trim())return _2('natureName');
const request=_g.beginRequest(this,'assignmentNature');
const current=()=>_g.isRequestCurrent(this,request)&&this.data.membershipAssignmentFormVisible;
this.setData({assignmentNatureBusy:true,assignmentNatureNotice:''});
try{
let id=this.data.assignmentNatureSavedId;
if(!id){
const _57=await this.callCloud('saveAssignmentNature',{name:this.data.assignmentNatureName.trim()});
if(!current())return;
if(_57.status!=='success'|| !_57.nature|| !_57.nature.id)throw _57;
id=_57.nature.id;
this.setData({assignmentNatureSavedId:id});
}
const _58=await this.callCloud('listPersonIdentities',{hrId:_1e.hrId||this.data.detailHrId});
if(!current())return;
if(_58.status!=='success')throw _58;
const _1x=(_58.organizations||[]).find(_11=>_11.organizationId===_1e.organizationId);
const _25=_1x&&_1x.dictionaries&&_1x.dictionaries.assignmentNatures||[];
const index=_25.findIndex(_11=>_11.id===id);
if(index<0)throw createLocalError(_9.chooseAssignmentNature);
this.setData({
...assignmentEditorChoices(this.data,_1x,{
...this.data.membershipAssignmentForm,assignmentKind:id,identityId:'',identity:''
}),
personIdentityOrganizations:(this.data.personIdentityOrganizations||[]).map(_11=>_11.organizationId===_1e.organizationId?Object.assign({},_11,{dictionaries:_1x.dictionaries}):_11),
assignmentNatureEditing:false,assignmentNatureSavedId:'',assignmentNatureName:''});
}catch(error){if(current())this.setData({assignmentNatureNotice:getErrorText(error,_3.copy_215e3c57da)});}
finally{if(current())this.setData({assignmentNatureBusy:false});}
},

onHrMemberBodyScroll(e){
this._hrDetailScrollTop=Math.max(0,Number(e.detail.scrollTop)||0);
},

cancelMembershipAssignmentEdit(){
if(this.data.assignmentNatureBusy|| !this.data.membershipAssignmentFormVisible)return;
_g.beginRequest(this,'assignmentNature');
const top=this._assignmentReturnTop||0;
const _59=this.data.dialogFieldScroll||{};
this.setData({
dialogFieldScroll:{..._59,member:_59.member===top?top+0.1:top},
membershipAssignmentFormVisible:false,
assignmentNatureEditing:false,assignmentNatureCanCreate:false,assignmentNatureSavedId:'',
membershipAssignmentForm:{},
assignmentDepartmentOptions:[],
assignmentIdentityOptions:[],
assignmentWorkGroupOptions:[],
detailScrollTarget:''
});
},

_scrollHrDetailTo(_u){
const _5a=this.data.assignmentPickerSession;
this.setData({detailScrollTarget:''},()=>{
wx.nextTick(()=>{
if(this.data.membershipAssignmentFormVisible&&this.data.assignmentPickerSession===_5a)this.setData({detailScrollTarget:_u});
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
const _1e=this.data.membershipAssignmentForm;
if(_1e.id&& !_1e.writable.nature)return _2('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _5b=(this.data.assignmentKindValues||[])[index];
if(!_5b||_5b===_1e.assignmentKind)return;
const _1x=(this.data.personIdentityOrganizations||[]).find(_11=>_11.organizationId===_1e.organizationId);
const{options,index:selected,notice,placeholder}=assignmentIdentityChoices(_1x,_5b,_1e.identityId);
if(_1e.id&&selected<0&&_1e.identityId&& !_1e.writable.identity)return _2('forbidden');
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
'membershipAssignmentForm.assignmentKindIndex':index,
'membershipAssignmentForm.assignmentKind':_5b,
'membershipAssignmentForm.identityId':selected<0?'':_1e.identityId,
'membershipAssignmentForm.identity':selected<0?'':_1e.identity,
assignmentIdentityOptions:options,assignmentIdentityIndex:Math.max(0,selected),
'membershipAssignmentForm.identityPlaceholder':placeholder,
'membershipAssignmentForm.identityNotice':notice
});
},

onMembershipAssignmentDepartmentChange(e){
if(this.data.detailHrReadOnly)return;
const _1e=this.data.membershipAssignmentForm;
if(_1e.id&& !_1e.writable.department)return _2('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _5c=(this.data.assignmentDepartmentOptions||[])[index];
if(!_5c||String(_5c.id)===String(_1e.departmentId))return;
const _1x=(this.data.personIdentityOrganizations||[]).find((_11)=>(
String(_11.organizationId)===String(this.data.membershipAssignmentForm.organizationId)
));
const _5d=assignmentWorkGroupChoices(_1x,_5c.id);
if(_1e.id&&_1e.workGroupId&& !_1e.writable.workGroup)return _2('forbidden');
this.setData({
assignmentDepartmentIndex:index,
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentWorkGroupIndex:0,
assignmentWorkGroupOptions:_5d,
'membershipAssignmentForm.departmentId':_5c.id||'',
'membershipAssignmentForm.department':_5c.name||'',
'membershipAssignmentForm.workGroupNotice':'',
'membershipAssignmentForm.workGroupId':'',
'membershipAssignmentForm.workGroup':''
});
},

onMembershipAssignmentIdentityChange(e){
if(this.data.detailHrReadOnly)return;
const _1e=this.data.membershipAssignmentForm;
if(_1e.id&& !_1e.writable.identity)return _2('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _26=(this.data.assignmentIdentityOptions||[])[index];
if(!_26||_26.id===_1e.identityId)return;
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentIdentityIndex:index,
'membershipAssignmentForm.identityNotice':'',
'membershipAssignmentForm.identityId':_26.id||'',
'membershipAssignmentForm.identity':_26.name||''
});
},

onMembershipAssignmentWorkGroupChange(e){
if(this.data.detailHrReadOnly)return;
const _1e=this.data.membershipAssignmentForm;
if(_1e.id&& !_1e.writable.workGroup)return _2('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _5e=(this.data.assignmentWorkGroupOptions||[])[index];
if(!_5e|| !_1e.workGroupNotice&&_5e.id===_1e.workGroupId)return;
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentWorkGroupIndex:index,
'membershipAssignmentForm.workGroupNotice':'',
'membershipAssignmentForm.workGroupId':_5e.id||'',
'membershipAssignmentForm.workGroup':_5e.name||''
});
},

async saveMembershipAssignment(){
if(this.data.detailHrReadOnly)return _2('unavailable');
if(!this.data.membershipAssignmentFormVisible||(this.data.loadingMap||{}).saveMembershipAssignment
||this.data.assignmentNatureBusy||this.data.assignmentNatureEditing)return;
const _1e=this.data.membershipAssignmentForm||{};
const _u=assignmentTarget(this.data,_1e.organizationId,_1e.id);
if(!_u|| !(_1e.id?_u.canEdit:_u.canAddAssignment))return _2('changed');
if(_1e.id){
const fields=assignmentFields(_u,this.data.authorizationEnforced);
if((!fields.nature&&_1e.assignmentKind!==_u.assignmentKind)
||(!fields.department&&_1e.departmentId!==_u.departmentId)
||(!fields.identity&&_1e.identityId!==(_u.identityCategoryId||_u.identityId||''))
||(!fields.workGroup&&(_1e.workGroupId||'')!==(_u.workGroupId||'')))return _2('forbidden');
}
const _1x=(this.data.personIdentityOrganizations||[]).find(row=>row.organizationId===_1e.organizationId);
if(!this.data.showHrPersonDetail|| !_1x
||String(_1x.hrId||this.data.detailHrId)!==String(_1e.hrId||this.data.detailHrId))return _2('changed');
if(assignmentGroupMoved(_1x,_1e)&&(!_1e.id||assignmentFields(_u,this.data.authorizationEnforced).workGroup))return _2('changed');
const _5f=assignmentIdentityChoices(_1x,_1e.assignmentKind,_1e.identityId).notice
||(!_1e.departmentId&& !_1e.identityId?_3.copy_2550a901e4
:!_1e.departmentId?_4.copy_eada426deb:!_1e.identityId?_4.copy_d1856227b6:'');
if(_5f){
_0.showModal({content:_5f,showCancel:false});
return;
}
const _5a=this.data.assignmentPickerSession;
const _5g=this._hrPersonDetailRequestId;
const hrId=this.data.detailHrId;
const sameDetail=()=>this.data.showHrPersonDetail&&this.data.detailHrId===hrId&&this._hrPersonDetailRequestId===_5g;
this.setLoading('saveMembershipAssignment',true);
try{
const _s=await this.callCloud('saveMembershipAssignment',{
id:_1e.id||'',
assignmentKind:_1e.assignmentKind||'',
departmentId:_1e.departmentId,
identityId:_1e.identityId,
workGroupId:_1e.workGroupId||'',
hrId:_1e.hrId||this.data.detailHrId,
organizationId:_1e.organizationId
});
if(_s.status!=='success'){
_0.showToast({title:_s.message||_3.copy_215e3c57da,icon:'none'});
return;
}

if(sameDetail()){
if(this.data.membershipAssignmentFormVisible&&_5a===this.data.assignmentPickerSession)this.cancelMembershipAssignmentEdit();
await this.loadPersonIdentities(hrId,_5g);
}
this.loadHrProfileAdminData();
_0.showToast({title:_3.copy_735e0a8bcf,icon:'success'});
}catch(error){
_0.showToast({title:_3.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('saveMembershipAssignment',false);
}
},

deleteMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const id=String(e.currentTarget.dataset.id||'');
const organizationId=String(e.currentTarget.dataset.organizationId||'');
const _u=id&&assignmentTarget(this.data,organizationId,id);
if(!_u|| !_u.canDelete)return _2('changed');
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:_3.copy_bc04d9e2e3,
identityActionConfirmText:_3.copy_3e8d61586a,
identityActionConfirmAction:{type:'deleteAssignment',id,organizationId}
});
},

async addPersonAdminIdentity(e){
if(this.data.detailHrReadOnly)return;
const _55=Number(e.currentTarget.dataset.orgIndex);
const _1x=(this.data.personIdentityOrganizations||[])[_55];
if(!_1x|| !_1x.canAddAdmin)return _2('changed');
await this._savePersonAdminIdentity({
organizationId:_1x.organizationId,
hrId:_1x.hrId,
adminLevel:'admin'
});
},

addPersonSuperAdmin(){
if(this.data.detailHrReadOnly)return;
const _1x=(this.data.personIdentityOrganizations||[])[0];
if(!_1x|| !this.data.canAddGlobalSuperAdmin|| !this.data.identityManagementOrganizationId)return _2('forbidden');
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:_3.copy_8ca66f00b4,
identityActionConfirmText:_3.copy_6dbeb580ce,
identityActionConfirmAction:{
type:'addSuperAdmin',
organizationId:this.data.identityManagementOrganizationId,
hrId:_1x.hrId
}
});
},

removePersonAdminIdentity(e){
if(this.data.detailHrReadOnly)return;
const id=String(e.currentTarget.dataset.id||'');
const organizationId=String(e.currentTarget.dataset.organizationId||'');
const _5h=String(e.currentTarget.dataset.level||'admin');
if(!id)return;
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:_5h==='super_admin'?_3.copy_564cc6648b:_3.copy_8da6e35182,
identityActionConfirmText:_3.copy_860f24df0a,
identityActionConfirmAction:{type:'deleteAdmin',id,organizationId}
});
},

async _savePersonAdminIdentity(_v){
if(this.data.detailHrReadOnly)return _2('unavailable');
this.setLoading('savePersonAdminIdentity',true);
try{
const _4w=this.data.detailHrProfile||{};
const _s=await this.callCloud('saveAdmin',{
organizationId:_v.organizationId,
hrId:_v.hrId,
name:_4w.name||'',
studentId:_4w.studentId||'',
adminLevel:_v.adminLevel
});
if(_s.status!=='success'){
_0.showToast({title:_s.message||_3.copy_215e3c57da,icon:'none'});
return;
}
await this.loadPersonIdentities();
_0.showToast({title:_3.copy_0a6ad98837,icon:'success'});
}catch(error){
_0.showToast({title:_3.copy_215e3c57da,icon:'none'});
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
if(this.data.detailHrReadOnly)return _2('unavailable');
this.closeIdentityActionConfirm();
if(action.type==='deleteAssignment'){
const _u=action.id&&assignmentTarget(this.data,action.organizationId,action.id);
if(!_u|| !_u.canDelete)return _2('changed');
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
const _s=action.type==='deleteAssignment'
?await this.callCloud('deleteMembershipAssignment',{
id:action.id,
organizationId:action.organizationId
})
:await this.callCloud('deleteAdmin',{
id:action.id,
organizationId:action.organizationId
});
if(_s.status!=='success'){
_0.showToast({title:_s.message||_3.copy_076bb5d383,icon:'none'});
return;
}
await this.loadPersonIdentities();
this.loadHrProfileAdminData();
_0.showToast({title:_3.copy_5398fec054,icon:'success'});
}catch(error){
_0.showToast({title:_3.copy_076bb5d383,icon:'none'});
}
},

closeHrPersonDetail(){
if(this.data.assignmentNatureBusy)return;
if(this.releaseMemberDetailInput)this.releaseMemberDetailInput();
_g.beginRequest(this,'assignmentNature');
this._hrPersonDetailRequestId=Number(this._hrPersonDetailRequestId||0)+1;
this._correctionTarget=null;
this._hrPermanentDeletionPreviewSeq=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this.setData({
showHrPersonDetail:false,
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
detailHrMembershipStatus:'active',
detailHrReadOnly:false,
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
if(!this.data.canGlobalAccountManage||this.data.detailHrReadOnly)return _2('forbidden');
if(staleMemberField(this,e))return;
const field=String(e.currentTarget.dataset.field||'');
this.setData({['detailHrValues.'+field]:e.detail.value});
},

onDetailProfileFieldInput(e){
if(staleMemberField(this,e))return;
if(this.data.detailHrReadOnly)return _2('unavailable');
const field=String(e.currentTarget.dataset.field||'');
const _5i=this.data.authorizationEnforced
?this.data.detailCanManagePeople&&(this.data.detailWritableFieldIds||[]).includes(field)
:this.data.canManageHrPeople;
if(!_5i)return _2('forbidden');
let value=e.detail.value;



const _30=this.data.detailHrTemplate;
let _5j= -1;
let _5k=false;
let _5l=false;
if(_30&&_30.fields){
const _5m=_30.fields.find(function(f){return String(f.id)===field;});
if(_5m&&_5m.type==='sequence'&&Array.isArray(_5m.options)){
const idx=Number(value);
if(!isNaN(idx)&&idx>=0&&idx<_5m.options.length){
value=_5m.options[idx];
_5j=idx;
}
}
if(_5m&&_5m.type==='date'){
_5k=true;
}
if(_5m&&_5m.type==='datetime'){
_5l=true;
}
}

const _46={['detailHrValues.'+field]:value};
if(_5j>=0){
_46['detailFieldValues.'+field]=_5j;
}
if(_5k){
_46['detailFieldDates.'+field]=toDatePickerValue(value);
_46['detailFieldDateTexts.'+field]=formatDateTextOnly(value);
}
if(_5l){

const _5n=String(e.currentTarget.dataset.part||'');
const current=this.data.detailFieldDateTimes&&this.data.detailFieldDateTimes[field]||{};
const _5o=_5n==='date'?value:(current.date||'');
const _5p=_5n==='time'?value:(current.time||'00:00');

if(current.date===_5o&&current.time===_5p)return;
const _50=_5o?pickerToUtcIso(_5o,_5p||'00:00'):'';
_46['detailFieldDateTimes.'+field]={
date:_5o,
time:_5p||'00:00',
text:_50?formatDateTimeText(_50):''
};
_46['detailHrValues.'+field]=_50||this.data.detailHrValues[field]||'';
}
this.setData(_46);
},

async saveHrPersonDetail(){
if(this.data.membershipAssignmentFormVisible||this.data.personCorrectionVisible||this.data.showHrPersonDetail===false)return;
if(this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible)return;
if(this.data.savingDetailHr||this.data.authActionLoadingKey||this.data.authMemberConfirmVisible)return;
if(this.data.detailHrReadOnly)return _2('unavailable');
if(!(this.data.authorizationEnforced?this.data.detailCanManagePeople:this.data.canManageHrPeople))return _2('forbidden');
if(this.data.showDetailPassphraseForm&&this.data.detailHrPassphraseInput){
return this.showMemberPassphraseNotice(_6.passphraseDraftHelp,_6.passphraseDraftTitle);
}
const _4v=this.data.detailHrValues||{};
const hrId=this.data.detailHrId;
if(!hrId)return _2('unavailable');

const name=(_4v._name||'').trim();
const studentId=(_4v._studentId||'').trim();

if(!this.data.authorizationEnforced&&(!name|| !studentId)){
_0.showToast({title:_3.copy_e6f89839f1,icon:'none'});
return;
}

const profileValues={};
Object.keys(_4v).forEach(k=>{
if(!k.startsWith('_')&&(!this.data.authorizationEnforced||(this.data.detailWritableFieldIds||[]).includes(k))){
profileValues[k]=_4v[k];
}
});

const _30=this.data.detailHrTemplate;
if(_30&&Array.isArray(_30.fields)){
for(let i=0;i<_30.fields.length;i+=1){
const field=_30.fields[i];
if(this.data.authorizationEnforced&& !(this.data.detailWritableFieldIds||[]).includes(field.id))continue;
const _5q=field.type==='datetime'&&(this.data.detailFieldDateTimes||{})[field.id];
if(_5q&&_5q.time&& !_5q.date){
_0.showToast({title:homeFormat.missingProfileDate(field.label),icon:'none'});
return;
}
const _5r=validateProfileField(field,profileValues[field.id]);
if(_5r){
_0.showToast({title:_5r,icon:'none'});
return;
}
}
}

if(_f.hasBasicIdentityChange(this.data.detailHrProfile,_4v)){
if(!this.data.canGlobalAccountManage)return _2('forbidden');
const request=_g.beginRequest(this,'hrPersonCorrection');
const organizationId=request.snapshot.orgId||this.data.currentOrganizationId||'';

const _u={request,organizationId,hrId,detailId:this._hrPersonDetailRequestId};
this._correctionTarget=_u;
this.setData({savingDetailHr:true});
try{
const _5s=await this.callCloud('previewPersonIdentityCorrection',{
hrId,organizationId,name,studentId
});
if(!correctionCurrent(this,_u))return;
if(!canCorrect(this.data))return _2('forbidden');
if(!_5s||_5s.status!=='success'|| !_5s.preview){
_0.showToast({
title:_5s&&_5s.message||_3.personCorrectionPreviewFailed,
icon:'none'
});
return;
}
this.setData({
personCorrectionVisible:true,
personCorrectionSession:Number(this.data.personCorrectionSession||0)+1,
personCorrectionPreview:_f.decorateCorrectionPreview(_5s.preview,{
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
if(correctionCurrent(this,_u))_0.showToast({title:_3.personCorrectionPreviewFailed,icon:'none'});
}finally{
if(correctionCurrent(this,_u)){
if(!this.data.personCorrectionVisible)this._correctionTarget=null;
this.setData({savingDetailHr:false});
}
}
return;
}

await this._saveHrPersonProfile(this.data.authorizationEnforced?{hrId,profileValues}:{hrId,name,studentId,profileValues});
},

async _saveHrPersonProfile(_5t){
const request=_g.beginRequest(this,'hrPersonProfileSave');
const _5g=this._hrPersonDetailRequestId;
const current=()=>_g.isRequestCurrent(this,request)&&this.data.showHrPersonDetail
&&this._hrPersonDetailRequestId===_5g&&this.data.detailHrId===_5t.hrId;
this.setData({savingDetailHr:true});
try{
const _s=await this.callCloud('saveHrPersonFull',_5t);
if(!current())return;
if(!_s||_s.status!=='success'){
_0.showToast({title:memberSaveError(_s),icon:'none'});
return;
}
_0.showToast({title:_6.memberProfileSaved,icon:'success'});
this.closeHrPersonDetail();
this.loadHrProfileAdminData();
this.loadHrList();
}catch(err){
if(current())_0.showToast({title:memberSaveError(err),icon:'none'});
}finally{
if(current())this.setData({savingDetailHr:false});
}
},

async _saveCorrectionProfileBeforeMerge(_2l){
const _u=this._correctionTarget;
if(!correctionCurrent(this,_u))return false;
const profileValues=this.data.personCorrectionProfileValues||{};
if(!Object.keys(profileValues).length)return true;
const current=_2l&&_2l.current||{};
const _4w=this.data.detailHrProfile||{};
try{
const _s=await this.callCloud('saveHrPersonFull',{
hrId:_u.hrId,
name:current.name||_4w.name||'',
studentId:current.studentId||_4w.studentId||'',
profileValues
});
if(!correctionCurrent(this,_u))return false;
if(!_s||_s.status!=='success'){
_0.showToast({title:memberSaveError(_s),icon:'none'});
return false;
}
return true;
}catch(error){
if(correctionCurrent(this,_u))_0.showToast({title:memberSaveError(error),icon:'none'});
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
const _2l=this.data.personCorrectionPreview;
if(_2l&& !canCorrect(this.data))return _2('forbidden');
const _u=this._correctionTarget;
if(!this.data.personCorrectionVisible|| !correctionCurrent(this,_u))return;
if(!_2l|| !this.data.personCorrectionConfirmed||this.data.savingDetailHr){
if(!this.data.personCorrectionConfirmed){
_0.showToast({title:this.data.localeCopy.hrCorrectionConfirmRequired,icon:'none'});
}
return;
}
this.setData({savingDetailHr:true});
try{
const{organizationId,hrId}=_u;
if(_2l.mergeRequired){
const _5u=await this._saveCorrectionProfileBeforeMerge(_2l);
if(!_5u)return;
if(!correctionCurrent(this,_u))return;
if(!canCorrect(this.data))return _2('forbidden');
const _5v=await this.callCloud('mergePersons',{
sourcePersonId:_2l.personId,
targetPersonId:_2l.conflictPerson&&_2l.conflictPerson.personId,
sourceVersion:_2l.version,
targetVersion:_2l.conflictPerson&&_2l.conflictPerson.version,
organizationId,
confirmed:true
});
if(!correctionCurrent(this,_u))return;
if(!_5v||_5v.status!=='success'){
_0.showToast({title:_5v&&_5v.message||_3.personMergeFailed,icon:'none'});
return;
}
_0.showToast({title:this.data.localeCopy.hrCorrectionMerged,icon:'success'});
this.closeHrPersonDetail();
this.loadHrList();
this.loadHrProfileAdminData();
return;
}
const _5w=await this.callCloud('applyPersonIdentityCorrection',{
hrId,organizationId,
name:_2l.proposed&&_2l.proposed.name,
studentId:_2l.proposed&&_2l.proposed.studentId,
version:_2l.version
});
if(!correctionCurrent(this,_u))return;
if(!_5w||_5w.status!=='success'){
_0.showToast({title:_5w&&_5w.message||_3.personCorrectionApplyFailed,icon:'none'});
return;
}
const profileValues=this.data.personCorrectionProfileValues||{};
this.setData(emptyCorrection());
if(!canCorrect(this.data))return _2('forbidden');
await this._saveHrPersonProfile({
hrId,
name:_2l.proposed.name,
studentId:_2l.proposed.studentId,
profileValues
});
}catch(error){
if(correctionCurrent(this,_u))_0.showToast({
title:_2l.mergeRequired?_3.personMergeFailed:_3.personCorrectionApplyFailed,
icon:'none'
});
}finally{
if(correctionCurrent(this,_u)){
if(!this.data.personCorrectionVisible)this._correctionTarget=null;
this.setData({savingDetailHr:false});
}
}
},

async approveDetailHrProfile(){
if(this._memberKeyboardWait||this.data.profileRejectVisible)return;
if(this.data.authorizationEnforced&& !this.data.detailCanReviewProfiles)return _2('forbidden');
if(!this.data.canReviewHrProfile)return _2('forbidden');
const _4w=this.data.detailHrProfile||{};
const studentId=_4w.studentId||'';
const hrId=String(this.data.detailHrId||'').trim();
if(!hrId&& !studentId)return;
try{
const _s=await this.callCloud('reviewHrProfileChange',{hrId,studentId,action:'approve'});
if(_s.status!=='success'){
_0.showToast({title:_s.message||_3.copy_0531ed9e78,icon:'none'});
return;
}
_0.showToast({title:_3.copy_ce171a2581,icon:'success'});
this.closeHrPersonDetail();
this.loadHrProfileAdminData();
}catch(err){
_0.showToast({title:_3.copy_0531ed9e78,icon:'none'});
}
},

rejectDetailHrProfile(){
if(this.data.authorizationEnforced&& !this.data.detailCanReviewProfiles)return _2('forbidden');
const _4w=this.data.detailHrProfile||{};
const studentId=_4w.studentId||'';
const hrId=String(this.data.detailHrId||'').trim();
if(!hrId&& !studentId)return;
this.openProfileRejectDialog(studentId,hrId);
},

openProfileRejectDialog(studentId,hrId){
if(!this.data.canReviewHrProfile)return _2('forbidden');
if(this.data.profileRejectVisible||this.data.loadingMap.reviewHrProfile)return;
const fields={
profileRejectVisible:true,
profileRejectSession:Number(this.data.profileRejectSession||0)+1,
profileRejectHrId:String(hrId||'').trim(),
profileRejectStudentId:String(studentId||'').trim(),
profileRejectReason:''
};
if(this.data.showHrPersonDetail){
if(fields.profileRejectHrId!==this.data.detailHrId)return _2('changed');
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
&& !this.data.detailCanReviewProfiles))return _2('forbidden');
this.releaseMemberDetailInput();
const studentId=String(this.data.profileRejectStudentId||'').trim();
const hrId=String(this.data.profileRejectHrId||this.data.detailHrId||'').trim();
const reason=String(this.data.profileRejectReason||'').trim();
if((!hrId&& !studentId)|| !reason){
_0.showToast({title:_3.rejectionReasonRequired,icon:'none'});
return;
}
this.setLoading('reviewHrProfile',true);
try{
const _s=await this.callCloud('reviewHrProfileChange',{hrId,studentId,action:'reject',reason});
if(_s.status!=='success'){
_0.showToast({title:_s.message||_3.copy_0531ed9e78,icon:'none'});
return;
}
_0.showToast({title:_3.copy_5d5af942c5,icon:'success'});
this.setData({profileRejectVisible:false,profileRejectHrId:'',profileRejectStudentId:'',profileRejectReason:''});
if(this.data.showHrPersonDetail)this.closeHrPersonDetail();
await this.loadHrProfileAdminData();
}catch(err){
_0.showToast({title:_3.copy_0531ed9e78,icon:'none'});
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
const _10=PROFILE_EDIT_MODE_OPTIONS[Number(e.detail.value)]||PROFILE_EDIT_MODE_OPTIONS[0];
this.setData({
hrProfileTemplateForm:{
...this.data.hrProfileTemplateForm,
editMode:_10.value,
editModeLabel:_10.label,
editModeIndex:PROFILE_EDIT_MODE_OPTIONS.indexOf(_10),
editModeHint:editModeHintFor(_10.value,_8)
}
});
this.refreshHrTemplateDirty();
},

onHrProfileFieldTypeChange(e){
const index=Number(e.currentTarget.dataset.index);
const _10=PROFILE_FIELD_TYPE_OPTIONS[Number(e.detail.value)]||PROFILE_FIELD_TYPE_OPTIONS[0];
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
type:_10.value,
typeLabel:_10.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_10)
};

this.applyHrTemplateFields(fields);
},

onHrProfileNumberRuleChange(e){
const index=Number(e.currentTarget.dataset.index);
const _10=NUMBER_RULE_OPTIONS[Number(e.detail.value)]||NUMBER_RULE_OPTIONS[0];
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
numberRule:_10.value,
numberRuleLabel:_10.label,
numberRuleIndex:NUMBER_RULE_OPTIONS.indexOf(_10)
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
const _5x=createEmptyProfileField();
const fields=(this.data.hrProfileTemplateForm.fields||[]).concat(_5x);
const _18=(this.data.hrTemplateExpandedFieldIds||[]).concat(String(_5x.id));
this.applyHrTemplateFields(fields,null,{hrTemplateExpandedFieldIds:_18},()=>{
this.focusHrTemplateEditor(false,String(_5x.id));
});
},

/** 上移 / 下移：每次挪一格，保存顺序就是这里的先后顺序。 */
moveHrProfileField(e){
const index=Number(e.currentTarget.dataset.index);
const _5y=Number(e.currentTarget.dataset.dir);
const fields=this.data.hrProfileTemplateForm.fields||[];
if(Number.isNaN(index)|| !fields[index]||(_5y!== -1&&_5y!==1))return;
const _u=index+_5y;
if(_u<0||_u>=fields.length)return;
const _3a=String(fields[index].id);
const _5z=_e.moveItem(fields,index,_u);
this.applyHrTemplateFields(_5z);
this.focusHrTemplateEditor(false,_3a);
},

/** 拖动排序落位：组件只上报起止位置，真正的顺序与提示仍在页面里处理。 */
applyHrFieldDrop(_3m){
const _60=Number(_3m&&_3m.fromIndex);
const _61=Number(_3m&&_3m.toIndex);
const fields=this.data.hrProfileTemplateForm.fields||[];
if(Number.isNaN(_60)||Number.isNaN(_61)||_60===_61)return;
if(_60<0||_60>=fields.length||_61<0||_61>=fields.length)return;
const _3a=String(_3m&&_3m.fieldId||(fields[_60]&&fields[_60].id)||'');
this.applyHrTemplateFields(_e.moveItem(fields,_60,_61));
this.focusHrTemplateEditor(false,_3a);
},

/** 选项：从文本框里删掉某一条，其余顺序不变。 */
removeHrProfileOption(e){
const index=Number(e.currentTarget.dataset.index);
const _4z=Number(e.currentTarget.dataset.optionIndex);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index])return;
const options=parseHrFieldOptions(fields[index].optionsText);
if(Number.isNaN(_4z)||_4z<0||_4z>=options.length)return;
options.splice(_4z,1);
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
moveHrProfileOption(_3m){
const index=Number(_3m&&_3m.index);
const _4z=Number(_3m&&_3m.optionIndex);
const dir=Number(_3m&&_3m.dir);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field||(dir!== -1&&dir!==1))return;
const options=parseHrFieldOptions(field.optionsText);
const _u=_4z+dir;
if(Number.isNaN(_4z)||_4z<0||_4z>=options.length)return;
if(_u<0||_u>=options.length)return;
fields[index]=Object.assign({},field,{
optionsText:_e.moveItem(options,_4z,_u).join('\n')
});
this.applyHrTemplateFields(fields);
},

/** 选项拖动落位：组件只上报字段位置与起止选项下标。 */
applyHrOptionDrop(_3m){
const index=Number(_3m&&_3m.index);
const _60=Number(_3m&&_3m.fromIndex);
const _61=Number(_3m&&_3m.toIndex);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field||Number.isNaN(_60)||Number.isNaN(_61)||_60===_61)return;
const options=parseHrFieldOptions(field.optionsText);
if(_60<0||_60>=options.length||_61<0||_61>=options.length)return;
fields[index]=Object.assign({},field,{
optionsText:_e.moveItem(options,_60,_61).join('\n')
});
this.applyHrTemplateFields(fields);
},

toggleHrProfileOptionsExpand(_3m){
const index=Number(_3m&&_3m.index);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field)return;
const _3a=String(field.id);
const current=this.data.hrTemplateExpandedOptionsIds||[];
const _3l=current.indexOf(_3a)<0;
this.applyHrTemplateFields(fields,null,{
hrTemplateExpandedOptionsIds:_3l
?current.concat(_3a)
:current.filter((id)=>id!==_3a)
});
},

importTableFields(){
this.setLoading('importTemplateFieldsCsv',true);
const _62=this;
chooseTableFile(_62.callCloud.bind(_62)).then(function(_63){
if(!_63){_62.setLoading('importTemplateFieldsCsv',false);return;}

const headers=_63.headers;
if(!headers.length){
_0.showToast({title:_3.copy_b673ee708c,icon:'none'});
_62.setLoading('importTemplateFieldsCsv',false);
return;
}

const rows=_63.rows||[];
const _64={};
const _65=headers.map(function(_1g,_66){
const _67=rows.map(function(row){return row&&row[_66];});
const _z=guessHrFieldType(_1g,_67);
const _38=PROFILE_FIELD_TYPE_OPTIONS.find((_11)=>_11.value===_z)||PROFILE_FIELD_TYPE_OPTIONS[0];
if(_z!=='text')_64[_z]=Number(_64[_z]||0)+1;
return Object.assign({},createEmptyProfileField(),{
id:'profile_field_'+Date.now()+'_'+Math.floor(Math.random()*1000),
label:_1g,
type:_38.value,
typeLabel:_38.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_38)
});
});

const _68=Object.keys(_64);
const _69=_68.length
?localeFormat(_8.importDetectedSummary,[_68.map(function(_z){
return localeFormat(_8.importDetectedItem,[_64[_z],buildProfileFieldTypeLabel(_z)]);
}).join('、')])
:_8.importDetectedNone;

const _6a=_62.data.hrProfileTemplateForm.fields||[];
const _6b=headers.length>5
?_3.firstColumns(headers.slice(0,5).join('、'))
:headers.join('、');

_0.showModal({
title:_3.copy_d0fc81b30f,
content:[_3.templateColumnsPreview(headers.length),_6b,_69].join('\n'),
confirmText:_3.copy_50a212e945,
cancelText:_3.copy_01c502a089,
success:function(_6c){
const fields=_6c.confirm?_65:_6a.concat(_65);
if(_6c.confirm)_62.setData({hrTemplateExpandedFieldIds:[]});
_62.applyHrTemplateFields(fields);
_0.showToast({title:_3.templateColumnsRead(headers.length),icon:'success'});
_62.focusHrTemplateEditor(false,String(_65[0]&&_65[0].id||''));
}
});
_62.setLoading('importTemplateFieldsCsv',false);
}).catch(function(){
_62.setLoading('importTemplateFieldsCsv',false);
});
},

removeHrProfileField(e){
const index=Number(e.currentTarget.dataset.index);
const _3k=this.data.hrProfileTemplateForm;
const field=(_3k.fields||[])[index];
if(!field)return;
_0.showModal({
title:_8.deleteFieldTitle,
content:localeFormat(_8.deleteFieldMessage,
[String(field.label||'').trim()||_8.unnamedField]),
confirmText:_8.deleteFieldAction,
confirmColor:'#ef4444',
success:(_s)=>{
if(!_s.confirm|| !this.data.showHrTemplateEditor||this.data.hrProfileTemplateForm!==_3k)return;
const current=[...(this.data.hrProfileTemplateForm.fields||[])];
const _6d=current[index];
if(!_6d||_6d.id!==field.id)return;
current.splice(index,1);
const _6e=current.length?current:[createEmptyProfileField()];
const _18=(this.data.hrTemplateExpandedFieldIds||[])
.filter((id)=>id!==String(_6d.id));
if(!current.length)_18.push(String(_6e[0].id));
const changes={hrTemplateExpandedFieldIds:_18};
const _19=Object.assign({},this._hrTemplateFieldErrors);
if(_19[_6d.id]){
delete _19[_6d.id];
const count=Object.keys(_19).length;
changes.hrTemplateFormError=count?localeFormat(_8.errorSummary,[count]):'';
}
this.applyHrTemplateFields(_6e,_19,changes);
}
});
},

cancelHrTemplateSaveContinuation(){
_g.beginRequest(this,'hrTemplateSave');
_g.beginRequest(this,'hrTemplateCatalog');
_g.beginRequest(this,'hrTemplateSwitchContext');
if(this._hrTemplateSaveRequest)_0.hideLoading();
this._hrTemplateSaveRequest=null;
const _6f=this.data.loadingMap||{};
if(!_6f.saveProfileTemplate&& !_6f.hrProfileTemplates&& !_6f.hrTemplateSwitch)return;
this.setData({loadingMap:Object.assign({},this.data.loadingMap,{
saveProfileTemplate:false,
hrProfileTemplates:false,
hrTemplateSwitch:false
})});
},

async saveHrProfileTemplate(){
if(this.data.authorizationEnforced&& !(this.data.hrProfileTemplateForm.id?this.data.canUpdateHrProfileTemplates:this.data.canCreateHrProfileTemplates))return _2('forbidden');
if(this._hrTemplateSaveRequest&&_g.isRequestCurrent(this,this._hrTemplateSaveRequest))return;
const _1e=this.data.hrProfileTemplateForm||emptyHrProfileTemplateForm();
const _6g=String(_1e.name||'').trim();
const fields=(_1e.fields||[]).map((_11)=>({
id:_11.id,
label:String(_11.label||'').trim(),
type:_11.type,
required:_11.required===true,
minLength:_11.minLength===''?null:Number(_11.minLength),
maxLength:_11.maxLength===''?null:Number(_11.maxLength),
numberRule:_11.numberRule||NUMBER_RULE_OPTIONS[0].value,
allowDecimal:_11.allowDecimal!==false,
minDigits:_11.minDigits===''?null:Number(_11.minDigits),
maxDigits:_11.maxDigits===''?null:Number(_11.maxDigits),
minValue:_11.minValue===''?null:Number(_11.minValue),
maxValue:_11.maxValue===''?null:Number(_11.maxValue),
hint:String(_11.hint||'').trim(),
options:String(_11.optionsText||'')
.split('\n')
.map((_10)=>_10.trim())
.filter(Boolean)
}));


const _6h=validateHrTemplateForm(_1e,_8);
if(_6h.message){
this._hrTemplateFieldErrors=_6h.fieldErrors;
this.setData({
hrTemplateErrorCount:_6h.count||0,
hrTemplateFormError:_6h.message,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],
this.data.hrTemplateExpandedFieldIds||[],
_6h.fieldErrors,
this.data.hrTemplateExpandedOptionsIds||[]
)
});
if(_6h.firstFieldId){
const _18=(this.data.hrTemplateExpandedFieldIds||[]);
if(_18.indexOf(_6h.firstFieldId)<0){
const _6i=_18.concat(_6h.firstFieldId);
this.setData({
hrTemplateExpandedFieldIds:_6i,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],_6i,_6h.fieldErrors,
this.data.hrTemplateExpandedOptionsIds||[])
});
}
this.focusHrTemplateEditor(false,_6h.firstFieldId);
}else{
this.focusHrTemplateEditor(true);
}
return;
}
this._hrTemplateFieldErrors={};
this.setData({hrTemplateErrorCount:0,hrTemplateFormError:''});

const request=_g.beginRequest(this,'hrTemplateSave');
this._hrTemplateSaveRequest=request;
const isCurrent=()=>this._pageVisible!==false&&_g.isRequestCurrent(this,request);
this.setLoading('saveProfileTemplate',true);
_0.showLoading({
title:_3.copy_74e7385966,
mask:true
});
try{
const _s=await this.callCloud('saveHrProfileTemplateDefinition',{
id:String(_1e.id||''),
name:_6g,
description:String(_1e.description||'').trim(),
editMode:_1e.editMode,
fields
});

if(!isCurrent())return;
_0.hideLoading();
if(!_s||_s.status!=='success'){
const _5f=_s&&_s.code==='hr_template_definition_invalid'
?_d.describe(_s.validationIssue,fields,_8):null;
const _6j=_5f?_5f.message:getErrorText(createResultError(_s),_8.failureMessage);
const _3a=_5f&&_5f.fieldIndex>=0?String(fields[_5f.fieldIndex].id||''):'';
if(String(this.data.hrProfileTemplateForm.id||'')===String(_1e.id||''))this.markHrTemplateServerError(_6j,_3a);
_0.showModal({title:_8.failureTitle,
content:_6j,
showCancel:false});
return;
}

this.closeHrProfileTemplateEditor();
await this.loadHrProfileTemplates();
if(!isCurrent())return;
const _6k=String(_s.id||_1e.id||'');
const _6l=this.data.canSelectHrProfileTemplate===true&&Boolean(_6k);
_0.showModal({
title:_8.savedTitle,
content:_6l?_8.applyQuestion:_8.savedOnly,
showCancel:_6l,
confirmText:_6l?_8.applyAction:undefined,
cancelText:_6l?_8.laterAction:undefined,
success:(_6m)=>{
if(!isCurrent()|| !_6l|| !_6m.confirm||this.data.canSelectHrProfileTemplate!==true)return;
this.startHrProfileTemplateSwitch({currentTarget:{dataset:{id:_6k}}});
}
});
}catch(error){
if(isCurrent()&& !(error&&error.silent)){
_0.hideLoading();
_0.showModal({title:_8.failureTitle,content:getErrorText(error,_8.failureMessage),showCancel:false});
}
}finally{
if(this._hrTemplateSaveRequest===request){
this._hrTemplateSaveRequest=null;
if(isCurrent()){_0.hideLoading();this.setLoading('saveProfileTemplate',false);}
}
}
},

approveHrProfileChange(e){
const hrId=String(e.currentTarget.dataset.hrId||e.currentTarget.dataset.id||'').trim();
const studentId=String(e.currentTarget.dataset.studentId||'').trim();
if(!hrId&& !studentId){
return;
}

_0.showModal({
title:_3.copy_6c43597611,
content:_3.copy_a10c814f32,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const _s=await this.callCloud('reviewHrProfileChange',{
hrId,
studentId,
action:'approve'
});
if(_s.status!=='success'){
_0.showToast({
title:_s.message||_3.copy_ad2391977b,
icon:'none'
});
return;
}
await this.loadHrProfileAdminData();
_0.showToast({
title:_3.copy_688794e754,
icon:'success'
});
}catch(error){
_0.showToast({
title:_3.copy_ad2391977b,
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
_0.showToast({
title:_3.copy_4f9250c03f,
icon:'none'
});
return;
}

this.setLoading('saveHr',true);
try{
const _s=await this.callCloud('saveHrInfo',{
name,
studentId
});

if(_s.status!=='success'){
_0.showToast({
title:_s.message||_3.copy_215e3c57da,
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
await this.openHrPersonDetail({currentTarget:{dataset:{hrId:_s.id}}});
}catch(error){
_0.showToast({
title:_3.copy_215e3c57da,
icon:'none'
});
}finally{
this.setLoading('saveHr',false);
}
},

deleteHr(e){
const{id}=e.currentTarget.dataset;
_0.showModal({
title:_3.leaveOrganizationTitle,
content:_3.leaveOrganizationMessage,
confirmColor:'#ef4444',
success:async(res)=>{
if(!res.confirm){
return;
}
try{
const _s=await this.callCloud('deleteHrInfo',{id});
if(!_s||_s.status!=='success'){
_0.showToast({title:_s&&_s.message||_3.copy_076bb5d383,icon:'none'});
return;
}
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
_0.showToast({
title:_3.membershipLeft,
icon:'success'
});
}catch(error){
_0.showToast({
title:_3.copy_076bb5d383,
icon:'none'
});
}
}
});
},

async unbindHrWechat(e){
if(!this.canOperateHrAccount('unbindWechat'))return _2('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
if(!hrId)return;
const row=this.getHrGovernanceRow(hrId);
if(!row||this.data.authActionLoadingKey)return;
this.setData({authActionLoadingKey:'unbind-'+hrId});
try{
const _s=await this.callCloud('unbindHrWechat',{hrId});
if(_s.status!=='success'){
showShortToast(_s.message||_3.copy_32dc191e8f);
return;
}
const _6n={hasActiveBinding:false,activeSessionCount:0};
if(_s.accountStatus)_6n.status=_s.accountStatus;
this.patchHrGovernance(row.personId,_6n,{wxBindStatus:'unbound'});
showShortToast(_3.copy_52128a24e4,'success');
}catch(error){
showShortToast(_3.copy_32dc191e8f);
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
let _6o=this;
_6o._csvImportActive=true;

chooseTableFile(_6o.callCloud.bind(_6o)).then(function(_63){
if(!_63){_6o._csvImportActive=false;return;}

let headers=_63.headers;
let rows=_63.rows;
let _4n=_63.fileName;

let _6p=[headers];
for(let r=0;r<Math.min(rows.length,6);r++){
_6p.push(rows[r]);
}

let _6q=(_6o.data.hrProfileTemplateForm||{}).fields||[];
let _s=buildCsvColumnMapping(headers,_6p,_6q);

_6o.setData({
showCsvMappingDialog:true,
csvImportRows:_s.rows,
csvImportHeaders:headers,
csvImportDataRows:rows,
csvImportSheetName:_63.sheetName||'',
csvImportSourceType:_63.type||'',
csvImportFileName:_4n||'',
csvImportSamples:_6p
});
_6o._csvImportActive=false;
}).catch(function(err){
_0.showToast({title:_3.copy_cc78fc735e,icon:'none'});
_6o._csvImportActive=false;
});
},

closeCsvMappingDialog(){
this._csvImportActive=false;
this.setData({showCsvMappingDialog:false,showHrImportPreview:false});
},

toggleCsvSkipInvalid(){
const _2a= !this.data.csvImportSkipInvalid;
const _2l=this.data.hrImportPreview||null;
const _46={csvImportSkipInvalid:_2a};
if(_2l){

_46['hrImportPreview.skipInvalid']=_2a;
_46['hrImportPreview.canImport']=Number(_2l.invalidRows||0)===0||_2a;
}
this.setData(_46);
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

buildValidationErrorCards(_6r){
let _6s=[];
let _6t={};
for(let i=0;i<_6r.length;i++){
let e=_6r[i];

let key=e.studentId?'sid:'+e.studentId:'row:'+(e.rowNumber||i);
if(!_6t[key]){
_6t[key]={
cardKey:key,
name:e.name||'',
studentId:e.studentId||'',
metaLabel:buildValidationErrorMeta(e,_3),
errors:[]
};
_6s.push(_6t[key]);
}
_6t[key].errors.push({
fieldName:e.fieldName,
fieldType:e.fieldType,
errorValue:e.errorValue,
errorReason:e.errorReason
});
}
return _6s;
},

downloadErrorTable(){
let _6o=this;
let _19=_6o.data.validationErrors||[];
if(!_19.length){
_0.showToast({title:_3.copy_62e4cca082,icon:'none'});
return;
}
_0.showActionSheet({
itemList:[_3.copy_7ffcbc33aa,_3.copy_5503123f4c],
success:function(res){
let format=res.tapIndex===0?'csv':'excel';
let headers=[
{key:'name',label:_3.copy_3c946202ff},
{key:'studentId',label:_3.copy_cbb853db1b},
{key:'fieldName',label:_3.copy_553705a0cd},
{key:'fieldType',label:_3.copy_0304ae11cd},
{key:'errorValue',label:_3.copy_5196fb52ef},
{key:'errorReason',label:_3.copy_4217b924a4}
];
let rows=_19.map(function(e){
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
_6o.callCloud('buildTableFile',{headers:headers,rows:rows,sheetName:_3.copy_bb51235352}).then(function(_s){
if(_s&&_s.status==='success'&&_s.fileBase64){
saveAndShareFile(_s.fileBase64,_3.copy_2ba036eb5f,'xlsx');
}else{
_0.showToast({title:_3.copy_2b61466286,icon:'none'});
}
}).catch(function(){
_0.showToast({title:_3.copy_2b61466286,icon:'none'});
});
}else{
saveAndShareFile(buildCsv(headers,rows),_3.copy_2ba036eb5f,'csv');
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
let _6u=rows[rowIndex]||{};
let _1n=_6u.mappingValues||[];
let _4z=Number(e.detail.value);
let _6v=_1n[_4z];
if(isNaN(rowIndex)||_6v===undefined)return;

rows[rowIndex]={
columnIndex:_6u.columnIndex,
columnKey:_6u.columnKey,
header:_6u.header,
target:_6v,
sampleValue:_6u.sampleValue
};
let _6q=(this.data.hrProfileTemplateForm||{}).fields||[];
this.setData({csvImportRows:refreshCsvMappingOptions(rows,_6q)});
},

buildHrTableImportPayload(){
let _6w=['name','studentId','department','identity','workGroup'];
let _6x={};
for(let i=0;i<_6w.length;i++)_6x[_6w[i]]=true;
let _6y={};
let _6z=[];
let _70=this.data.csvImportRows||[];
for(let rowIndex=0;rowIndex<_70.length;rowIndex++){
let _71=_70[rowIndex];
if(!_71|| !_71.target||_71.target==='ignore')continue;
if(_6x[_71.target]){
_6y[_71.target]=_71.columnIndex;
}else{
_6z.push({
columnIndex:_71.columnIndex,
fieldId:_71.target
});
}
}
return{
headers:this.data.csvImportHeaders||[],
rows:this.data.csvImportDataRows||[],
basicMapping:_6y,
extensionMapping:_6z,
skipInvalid:!!this.data.csvImportSkipInvalid
};
},

flattenHrImportErrors(_72){
let _6r=[];
let _21=_72||[];
for(let groupIndex=0;groupIndex<_21.length;groupIndex++){
let _73=_21[groupIndex]||{};
let _19=_73.errors||[];
for(let errorIndex=0;errorIndex<_19.length;errorIndex++){
let error=_19[errorIndex]||{};
_6r.push({
rowNumber:_73.rowNumber||0,
name:_73.name||'',
studentId:_73.studentId||'',
fieldName:error.field||'',
fieldType:buildProfileFieldTypeLabel(error.fieldType),
errorValue:error.value||'',
errorReason:error.error||''
});
}
}
return _6r;
},

buildHrImportPreviewView(_2l){
let _v=_2l||{};
let _74=_v.ignoredColumns||[];
let _75=_v.mappings||[];
let _76=[];
for(let i=0;i<_75.length;i++){
let _11=_75[i]||{};
_76.push({
columnKey:'preview-column-'+_11.columnIndex,
header:_11.header||_3.copy_927e8200f7,
targetLabel:_11.targetLabel||_3.copy_6195ef12a0,
targetTypeLabel:_11.targetType==='extension'?_3.copy_9ec66981b8:_3.copy_6d61e35304
});
}
let _77=[];
for(let j=0;j<_74.length;j++){
_77.push({
columnKey:'ignored-column-'+_74[j].columnIndex,
header:_74[j].header||_3.copy_927e8200f7
});
}
let _78=Number(_v.invalidRows||0);
let _79= !!this.data.csvImportSkipInvalid;

let _7a=this.buildValidationErrorCards(this.flattenHrImportErrors(_v.errors));
return{
fileName:this.data.csvImportFileName||_3.copy_6278f75572,
sheetName:this.data.csvImportSheetName||_3.copy_a62f5b5e20,
totalRows:Number(_v.totalRows||0),
validRows:Number(_v.validRows||0),
invalidRows:_78,
newRecords:Number(_v.newRecords||0),
updateRecords:Number(_v.updateRecords||0),
preservedEmptyFields:Number(_v.preservedEmptyFields||0),
mappings:_76,
ignoredColumns:_77,
newDepartments:_v.newDepartments||[],
newIdentities:_v.newIdentities||[],
newWorkGroups:_v.newWorkGroups||[],
errors:_v.errors||[],
errorCards:_7a,
canImport:_78===0||_79,
skipInvalid:_79
};
},

async confirmCsvMapping(){
let _5t=this.buildHrTableImportPayload();
let _7b=['name','studentId','department','identity'];
let _7c={name:_3.copy_3c946202ff,studentId:_3.copy_cbb853db1b,department:_3.copy_62f8e70200,identity:_3.copy_474f638a6f};
let _7d=[];
for(let i=0;i<_7b.length;i++){
if(_5t.basicMapping[_7b[i]]===undefined){
_7d.push(_7c[_7b[i]]);
}
}
if(_7d.length){
_0.showModal({
title:_3.copy_defcb9a40c,
content:_3.missingColumns(_7d.join('、')),
showCancel:false,
confirmText:_3.copy_b722908172
});
return;
}

this._csvImportActive=true;
this.setData({csvImportLoading:true});
try{
let _s=await this.callCloud('previewHrTableImport',_5t);
if(!_s||_s.status!=='success'){
_0.showToast({title:(_s&&_s.message)||_3.copy_e58fa637eb,icon:'none'});
return;
}
this.setData({
showCsvMappingDialog:false,
showHrImportPreview:true,
hrImportPreview:this.buildHrImportPreviewView(_s.preview)
});
}catch(error){
_0.showToast({title:_3.copy_e58fa637eb,icon:'none'});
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
let _2l=this.data.hrImportPreview||{};
if(!_2l.canImport){
_0.showToast({title:_3.copy_2e92a9de4f,icon:'none'});
return;
}
this._csvImportActive=true;
this.setData({csvImportLoading:true});
_0.showLoading({title:_3.copy_f39423b4c5,mask:true});
try{
let _s=await this.callCloud('importHrTable',this.buildHrTableImportPayload());
if(_s&&_s.status==='validation_errors'){
let _7e=this.flattenHrImportErrors(_s.errors);
this.setData({
showHrImportPreview:false,
showCsvMappingDialog:true,
showValidationErrors:true,
validationErrors:_7e,
validationErrorCards:this.buildValidationErrorCards(_7e),
validationErrorSummary:_3.importBlocked(_7e.length)
});
return;
}
if(!_s||_s.status!=='success'){
_0.showToast({title:(_s&&_s.message)||_3.copy_0c9080582a,icon:'none'});
return;
}

let _7f=this.flattenHrImportErrors(_s.errors);
this.setData({
showHrImportPreview:false,
showCsvMappingDialog:false,
csvName:this.data.csvImportFileName||_3.copy_03e326cb9b
});
await Promise.all([this.loadDepartmentList(),this.loadIdentityList()]);
await this.loadWorkGroupList();
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
this.updateHrFormOptions();

if(_7f.length){
this.setData({
showValidationErrors:true,
validationErrors:_7f,
validationErrorCards:this.buildValidationErrorCards(_7f),
validationErrorSummary:_3.importedRecordsWithIssues(Number(_s.count||0),_7f.length)
});
_0.showToast({title:_3.copy_8c05f916f4,icon:'success'});
}else{
_0.showToast({title:_3.importedRecords(Number(_s.count||0)),icon:'success'});
}
}catch(error){
_0.showToast({title:_3.copy_0c9080582a,icon:'none'});
}finally{
_0.hideLoading();
this._csvImportActive=false;
this.setData({csvImportLoading:false});
}
}
}
});
