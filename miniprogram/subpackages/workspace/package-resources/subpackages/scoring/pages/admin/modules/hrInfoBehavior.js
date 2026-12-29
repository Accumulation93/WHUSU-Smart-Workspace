const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/workGroupScope');
const _1=require('../../../../../utils/actionFeedback');
const _2=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
const _3=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const _4=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const _5=require('../../../../../../../../locales/zh-CN/authorization').unified;
const _6=require('../../../../../locales/zh-CN/stampAuthorization');
const _7=require('../../../../../locales/zh-CN/hrTemplateSave');
const _8=require('../../../../../locales/zh-CN/adminPersonnel');
const validationCopy=require('../../../../../locales/zh-CN/hrValueValidation');
const _9=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _a=require('../../../../../locales/zh-CN/scoringExtension');
const _b=require('../../../../../utils/hrValueValidation');
const _c=require('../../../../../utils/hrTemplateValidationView');
const{describeProfile}=require('../../../../../utils/hrProfileStatusView');
const{text:homeCopy,format:homeFormat}=require('../../../../../../../../locales/zh-CN/home');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _d=require('./adminUtils');
const _e=require('./personnelViewModel');
const{buildSwitchSources}=require('./hrTemplateSwitchDraft');
const{PROFILE_EDIT_MODE_OPTIONS,PROFILE_FIELD_TYPE_OPTIONS,NUMBER_RULE_OPTIONS,emptyHrForm,emptyHrProfileTemplateForm,emptyHrProfileFilters,createEmptyProfileField,normalizeHrProfileFieldForForm,applyHrProfileFilters,buildCsvColumnMapping,refreshCsvMappingOptions,showShortToast,getErrorText,buildHrProfileFilterOptions,validateProfileField,buildFieldHint}=_d;
const{chooseTableFile,buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');
const _f=require('../../../../../../../../utils/orgSession');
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
const _g=require('../../../../../utils/hrFieldMatching');

const _h=50;


const _i=120;

const _j=200;

const _k=2;

const _l=5;
const _m=12;
const _n=6;
const _o={
phone:['手机号','手机号码','移动电话','联系电话','电话','phone','mobile'],
email:['邮箱','电子邮箱','电子邮件','email'],
datetime:['日期时间','时间戳','datetime'],
date:['出生日期','日期','date']
};
const _p=['数量','人数','金额','分数','工资','number','amount','count'];

const _q= /[号证卡码]/;

function emptyCorrection(){
return{personCorrectionVisible:false,personCorrectionPreview:null,
personCorrectionConfirmed:false,personCorrectionProfileValues:{}};
}

function memberSaveError(_r){
if(_r&&_r.code==='member_profile_form_changed')return _8.memberProfileFormChanged;
return getErrorText(_r,_2.copy_215e3c57da);
}

function correctionCurrent(_s,_t){
return _t&&_s._correctionTarget===_t&&_s._pageVisible!==false
&&_s.data.showHrPersonDetail&&_s.data.detailHrId===_t.hrId
&&_s._hrPersonDetailRequestId===_t.detailId
&&(_t.request.snapshot.orgId||_s.data.currentOrganizationId||'')===_t.organizationId
&&_f.isRequestCurrent(_s,_t.request);
}

function canCorrect(_u){
return _u.canGlobalAccountManage&& !_u.detailHrReadOnly
&&(_u.authorizationEnforced?_u.detailCanManagePeople:_u.canManageHrPeople);
}

function oldCorrectionEvent(_u,e){
const _v=e&&e.currentTarget&&e.currentTarget.dataset;
return e&&(!_v||Number(_v.correctionSession)!==_u.personCorrectionSession);
}


function staleMemberField(_w,_x){
const _u=_w.data;
return _u.showHrPersonDetail===false||_u.savingDetailHr||_u.personCorrectionVisible||_w._memberKeyboardWait
||_u.authMemberConfirmVisible||_u.showAuthRecoveryDialog||_u.profileRejectVisible||_u.memberPassphraseNoticeVisible
||Number(_x.currentTarget.dataset.memberSession||0)!==Number(_u.memberPassphraseSession||0);
}


function buildProfileFieldTypeLabel(_y){
if(!_y)return'';
const _z=PROFILE_FIELD_TYPE_OPTIONS.find((_10)=>_10.value===_y);
return _z?_z.label:_y;
}


function buildValidationErrorMeta(error,_11){
const _12=[];
if(error&&error.rowNumber)_12.push(_11.importRow(error.rowNumber));
if(error&&error.studentId)_12.push(error.studentId);
return _12.join(' · ');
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
.map((_13)=>_13.trim())
.filter(Boolean);
}

function findDuplicateHrFieldOptions(options){
const _14=new Set();
const _15=new Set();

(options||[]).forEach((_z)=>{
if(_14.has(_z))_15.add(_z);
else _14.add(_z);
});
return Array.from(_15);
}

/** 展开状态按字段编号记录：排序、删除后仍停在同一个字段上，也不会错位。 */
function buildHrFieldOptionsSummary(_16){
const optionsList=parseHrFieldOptions(_16);
if(optionsList.length<=_k)return optionsList.join('、');
return localeFormat(_7.fieldOptionsSummary,
[optionsList.slice(0,_k).join('、'),optionsList.length]);
}

function decorateHrTemplateField(field,_17,_18,_19){
const optionsList=parseHrFieldOptions(field.optionsText);
const _15=findDuplicateHrFieldOptions(optionsList);

const _1a=String(field.optionsText||'').split('\n').length;
const optionsRows=Math.min(_m,
optionsList.length?_1a:Math.max(_1a,_l));
const optionsExpanded=optionsList.length>_n
&&(_19||[]).indexOf(String(field.id))>=0;
const _1b=optionsExpanded?optionsList:optionsList.slice(0,_n);
return Object.assign({},field,{
expanded:(_17||[]).indexOf(String(field.id))>=0,
optionsList,
optionsCount:optionsList.length,
optionsRows,
optionsExpanded,
optionsHiddenCount:Math.max(0,optionsList.length-_1b.length),
optionsExpandText:localeFormat(_7.fieldOptionsExpandAction,[optionsList.length]),
optionsViewList:_1b.map((text,_1c)=>({
index:_1c,
text,
first:_1c===0,
last:_1c===optionsList.length-1
})),
optionsSummary:buildHrFieldOptionsSummary(field.optionsText),
optionsCountText:localeFormat(_7.fieldOptionsCount,[optionsList.length]),
optionsDuplicateText:_15.length
?localeFormat(_7.fieldOptionsDuplicate,[_15.join('、')])
:'',
errorText:(_18&&_18[field.id])||''
});
}

function decorateHrTemplateFields(fields,_17,_18,_19){
return(fields||[]).map((field)=>
decorateHrTemplateField(field,_17,_18,_19));
}

/** 判断“有没有改过”只看真正会保存的内容，展开、拖动、错误提示不算改动。 */
function hrTemplateFormSignature(_1d){
const _1e=_1d||{};
return JSON.stringify({
name:String(_1e.name||''),
description:String(_1e.description||''),
editMode:String(_1e.editMode||''),
fields:(_1e.fields||[]).map((field)=>[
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

function validateHrTemplateField(field,_11){
if(!String(field.label||'').trim())return _2.copy_b559e020b7;

if(Array.from(String(field.hint||'')).length>_j){
return _11.fieldHintTooLong(_j);
}
if(field.type==='sequence'&& !parseHrFieldOptions(field.optionsText).length){
return _11.fieldOptionsRequired;
}
if(field.type==='text'){
if(isInvalidNumberInput(field.minLength)||isInvalidNumberInput(field.maxLength))return _11.fieldNumberInvalid;
if(orderedRangeInvalid(field.minLength,field.maxLength))return _11.fieldLengthOrderInvalid;
}
if(field.type==='number'){
if(field.numberRule==='length_range'){
if(isInvalidNumberInput(field.minDigits)||isInvalidNumberInput(field.maxDigits))return _11.fieldNumberInvalid;
if(orderedRangeInvalid(field.minDigits,field.maxDigits))return _11.fieldDigitsOrderInvalid;
}else{
if(isInvalidNumberInput(field.minValue)||isInvalidNumberInput(field.maxValue))return _11.fieldNumberInvalid;
if(orderedRangeInvalid(field.minValue,field.maxValue))return _11.fieldValueOrderInvalid;
}
}
return'';
}

/** 保存前先在本地把问题指出来：哪个字段、哪里不对，并给出第一处的位置。 */
function validateHrTemplateForm(_1d,_11){
const _1e=_1d||{};
const fields=_1e.fields||[];
const fieldErrors={};
if(!String(_1e.name||'').trim()){
return{message:_2.copy_d03e81ea80,fieldErrors,firstFieldId:''};
}
if(!fields.length){
return{message:_2.copy_b559e020b7,fieldErrors,firstFieldId:''};
}
let firstFieldId='';
const _14=new Set();
fields.forEach((field)=>{
const _1f=String(field.label||'').trim();
let _1g=validateHrTemplateField(field,_11);
if(!_1g&&_1f&&_14.has(_1f.toLowerCase())){
_1g=localeFormat(_11.fieldNameDuplicate,[_1f]);
}
if(_1f)_14.add(_1f.toLowerCase());
if(!_1g)return;
fieldErrors[field.id]=_1g;
if(!firstFieldId)firstFieldId=String(field.id);
});
const count=Object.keys(fieldErrors).length;
return{
message:count?localeFormat(_11.errorSummary,[count]):'',
fieldErrors,
firstFieldId,
count
};
}

function editModeHintFor(_1h,_11){
if(_1h==='audit')return _11.editModeHintAudit;
if(_1h==='readonly')return _11.editModeHintReadonly;
return _11.editModeHintDirect;
}

/** 导入表格时按列名认类型；认不出再按整列内容判断，最后回落文本。 */
function matchHrFieldTypeKeywords(text,_1i){
let _1j='';
let _1k=0;
Object.keys(_1i).forEach((_y)=>{
_1i[_y].forEach((keyword)=>{
const _1l=_g.scoreFieldLabels(text,keyword).score;
if(_1l>_1k){
_1k=_1l;
_1j=_y;
}
});
});
return _1k>=0.7?_1j:'';
}

function guessHrFieldType(_1f,_1m){
const text=String(_1f||'').trim();
if(!text)return'text';
const _1n=matchHrFieldTypeKeywords(text,_o);
if(_1n)return _1n;

if(_q.test(text))return'text';
if(matchHrFieldTypeKeywords(text,{number:_p}))return'number';
const _1o=(_1m||[]).map((value)=>String(value==null?'':value).trim()).filter(Boolean);
if(_1o.length&&_1o.every((value)=> /^-?\d+(\.\d+)?$/.test(value)))return'number';
return'text';
}

function toHrProfileListRow(_10){
return{
id:_10.id,
name:_10.name,
studentId:_10.studentId,
wxBindStatus:_10.wxBindStatus,
auditStatus:_d.getHrProfileReviewStatus(_10),
auditStatusText:_10.auditStatusText,
assignmentCount:_10.assignmentCount,
hasPending:_10.hasPending,
selected:Boolean(_10.selected),
personId:_10.personId||'',
organizationId:_10.organizationId||'',
accountId:_10.accountId||'',
auth:_10.auth||null,
governanceAvailable:Boolean(_10.governanceAvailable),
accountState:_10.accountState||'unknown',
accountStateText:_10.accountStateText||_4.accountStateUnknown,
accountStateClass:_10.accountStateClass||'unbound-chip',
verificationText:_10.verificationText||'',
recoveryText:_10.recoveryText||'',
showVerificationStatus:Boolean(_10.showVerificationStatus),
canIssueVerification:Boolean(_10.canIssueVerification),
canRevokeVerification:Boolean(_10.canRevokeVerification),
canIssueRecovery:Boolean(_10.canIssueRecovery),
canRevokeRecovery:Boolean(_10.canRevokeRecovery),
canUnbindWechat:Boolean(_10.canUnbindWechat),
canSelectForAuth:Boolean(_10.canSelectForAuth),
hasAssignments:Number(_10.assignmentCount||0)>0,
membershipStatus:_10.membershipStatus||'active',
membershipStatusText:_10.membershipStatusText||'',
isFormer:_10.membershipStatus==='left',
joinedAtText:_10.joinedAtText||'',
leftAtText:_10.leftAtText||'',
selfSubmittedAtText:_10.selfSubmittedAtText||'',
maintainedAtText:_10.maintainedAtText||'',
maintainedByName:_10.maintainedByName||'',
lastChangedAtText:_10.lastChangedAtText||'',
isComplete:Boolean(_10.isComplete)
};
}



function buildHrProfileResultSummary(visibleCount,_1p){
const _1q=Math.max(0,Number(_1p)||0);
const _1r=Math.min(_1q,Math.max(0,Number(visibleCount)||0));
return _1r<_1q
?localeFormat(_2.hrDirectoryShownOfTotal,[_1r,_1q])
:localeFormat(_2.hrDirectoryTotalOnly,[_1q]);
}

function buildHrProfileRenderState(rows,visibleCount=_h){
const _1e=Array.isArray(rows)?rows:[];
const _1s=Math.min(
_1e.length,
Math.max(0,Number(visibleCount)||_h)
);
return{
hrProfileRows:_1e.slice(0,_1s).map(toHrProfileListRow),
hrProfileResultCount:_1e.length,
hrProfileResultSummary:buildHrProfileResultSummary(_1s,_1e.length),
hrProfileVisibleCount:_1s,
hrProfileHasMore:_1s<_1e.length
};
}

function decorateDirectoryRow(_10){
const membershipStatus=_10.membershipStatus==='left'?'left':'active';
return Object.assign({},_10,{
membershipStatus,
membershipStatusText:membershipStatus==='left'?_2.hrMembershipLeft:_2.hrMembershipActive,
joinedAtText:formatListTime(_10.joinedAt,{reviewStatus:_10.joinedAtReviewStatus}),
leftAtText:formatListTime(_10.leftAt,{reviewStatus:_10.leftAtReviewStatus}),

selfSubmittedAtText:formatListTime(_10.selfSubmittedAt,{reviewStatus:_10.selfSubmittedAtReviewStatus}),
maintainedAtText:formatListTime(_10.maintainedAt,{reviewStatus:_10.maintainedAtReviewStatus}),
maintainedByName:String(_10.maintainedByName||''),
lastChangedAtText:formatListTime(_10.lastChangedAt,{reviewStatus:_10.lastChangedAtReviewStatus}),
assignments:(_10.assignments||[]).map((_1t)=>Object.assign({},_1t,{
historical:membershipStatus==='left'||Boolean(_1t.historical)
}))
});
}

function buildGovernanceAssignments(_10){
return Array.isArray(_10&&_10.assignments)
?_10.assignments.filter((_1t)=>_1t&&_1t.assignmentId)
:[];
}

function buildHistoricalProfileFields(fields){
return(Array.isArray(fields)?fields:[]).map((field)=>({
id:String(field.id||''),
label:String(field.label||''),
valueText:String(field.pendingValue||field.value||_2.hrProfileNoValue),
hasPendingValue:Boolean(field.pendingValue),
historical:true
})).filter((field)=>field.id&&field.label);
}


function formatProfileComparisonValue(_y,value){
if(_y==='date')return formatDateTextOnly(value);
if(_y==='datetime')return formatDateTimeText(normalizeDateTimeInstant(value))||value;
return value;
}

function buildProfileReviewHistory(_1u){
const _1v={
approve:_2.hrReviewActionApproved,
reject:_2.hrReviewActionRejected,
maintained:_2.hrReviewActionMaintained
};
return(Array.isArray(_1u)?_1u:[]).map((_10)=>({
id:String(_10.id||''),
actionText:_1v[_10.action]||_2.hrReviewActionUpdated,
reason:String(_10.reason||''),
reviewerName:String(_10.reviewerName||_2.hrReviewUnknownReviewer),
createdAtText:formatDetailTime(_10.createdAt,{reviewStatus:_10.createdAtReviewStatus})
})).filter((_10)=>_10.id);
}

function assignmentTarget(_u,organizationId,id){
const _1w=(_u.personIdentityOrganizations||[]).find(row=>row.organizationId===organizationId);
if(!_1w|| !_1w.canEditAssignments)return null;
return id?(_1w.assignments||[]).find(row=>row.id===id):_1w;
}

function assignmentPickerIndex(_u,_x){
const _v=_x.currentTarget&&_x.currentTarget.dataset;
if(!_u.membershipAssignmentFormVisible|| !_v||Number(_v.assignmentSession)!==_u.assignmentPickerSession)return-1;
const value=_x.detail&&_x.detail.value;
return typeof value==='number'||(typeof value==='string'&&value.trim())?Number(value):-1;
}

function assignmentChoiceName(options,id,_1x){
if(!id)return'';
const selected=options.find(row=>String(row.id)===String(id));
return selected&&selected.name||_1x||_a.visibilityGroups.unavailableOption;
}

function assignmentIdentityChoices(_1w,_1y,_1z){
const _1e=_1w&&_1w.dictionaries&&_1w.dictionaries.identities;
const options=Array.isArray(_1e)?_1e.filter(_10=>(_10.natureIds||[]).includes(_1y)):[];
const index=options.findIndex(_10=>_10.id===_1z);
let notice='';
if(!_1y)notice=_9.chooseNatureFirst;
else if(!Array.isArray(_1e))notice=_9.loadFailed;
else if(!options.length)notice=_9.noMatchingIdentity;
else if(_1z&&index<0)notice=_9.incompatible;
const placeholder=options.length?_3.copy_d1856227b6
:_1y&&Array.isArray(_1e)?_9.noIdentities:notice;
return{options,index,notice,placeholder};
}

function assignmentGroupMoved(_1w,_1d){
if(!_1d.workGroupId|| !_1d.departmentId)return false;
const _20=(_1w&&_1w.dictionaries||{}).workGroups||[];

return _20.some(row=>String(row.id)===String(_1d.workGroupId)&&row.departmentId
&&String(row.departmentId)!==String(_1d.departmentId));
}

function assignmentWorkGroupChoices(_1w,_21){
if(!_21)return[];
const _22=_1w&&_1w.dictionaries||{};
const _20=(_22.workGroups||[]).filter(row=>String(row.departmentId)===String(_21));
const options=[{id:'',name:_2.copy_fe59d1afcd}];
if(!_20.length)return options;
return options.concat(_0.scopeDirectory({departments:_22.departments,workGroups:_20}).workGroups);
}


function assignmentEditorChoices(_u,_1w,_1d){
const _22=_1w&&_1w.dictionaries||{};
const _23=_22.departments||[];
const _24=_22.assignmentNatures||[];
const _25=assignmentIdentityChoices(_1w,_1d.assignmentKind,_1d.identityId);
const _20=assignmentWorkGroupChoices(_1w,_1d.departmentId);
const index=(options,id)=>Math.max(0,options.findIndex(row=>String(row.id)===String(id)));
return{
assignmentPickerSession:Number(_u.assignmentPickerSession||0)+1,
assignmentKindValues:_24.map(row=>row.id),
assignmentKindOptions:_24.map(row=>row.name),
assignmentDepartmentOptions:_23,assignmentDepartmentIndex:index(_23,_1d.departmentId),
assignmentIdentityOptions:_25.options,assignmentIdentityIndex:Math.max(0,_25.index),
assignmentWorkGroupOptions:_20,assignmentWorkGroupIndex:index(_20,_1d.workGroupId),
membershipAssignmentForm:{
..._1d,
assignmentKindIndex:_24.findIndex(row=>row.id===_1d.assignmentKind),
department:assignmentChoiceName(_23,_1d.departmentId,_1d.department||_1d.departmentName),
identity:assignmentChoiceName(_25.options,_1d.identityId,_1d.identity),
identityNotice:_25.notice,identityPlaceholder:_25.placeholder,
workGroup:assignmentChoiceName(_20,_1d.workGroupId,_1d.workGroup||_1d.workGroupName),
workGroupNotice:(!_1d.id||_1d.writable.workGroup)&&assignmentGroupMoved(_1w,_1d)
?_a.participantScope.groupMismatch:''
}
};
}

function assignmentFields(_10,_26){
const fields=_10.writableFields;
const allows=key=>Array.isArray(fields)?fields.includes('*')||fields.includes(key):!_26;
return{
nature:allows('assignmentNature'),
department:allows('departmentId'),
identity:allows('identityCategoryId'),
workGroup:allows('workGroupId')
};
}

function decorateFilterOptions(options,_27){
const _r={};
Object.keys(options||{}).forEach((key)=>{
const _1m=Array.isArray(_27[key])?_27[key]:[];
const _28=key==='workGroups'?options[key].filter(_10=>_0.allowed(_27.departments,_10)):options[key]||[];
_r[key]=_28.map((_10)=>Object.assign({},_10,{
selected:_1m.indexOf(_10.value)>=0
}));
});
return _r;
}

function applyDirectoryDepartmentFilter(_27,options){
if(!_27.workGroups.length)return;
const _28=new Set((options.workGroups||[]).filter(_10=>_0.allowed(_27.departments,_10)).map(_10=>_10.value));
_27.workGroups=_27.workGroups.filter(id=>_28.has(id));
}


function currentDirectoryFilters(_27,options){
const _29={...emptyHrProfileFilters(),..._27};
if(!options.searchFields.some(_10=>_10.value===_29.searchField))_29.searchField='all';
if(!options.sortModes.some(_10=>_10.value===_29.sortMode))_29.sortMode='name_asc';
for(const key of['assignmentNatures','departments','identities','bindingStates']){
const _28=new Set((options[key]||[]).map(_10=>_10.value));
_29[key]=_29[key].filter(id=>_28.has(id));
}
applyDirectoryDepartmentFilter(_29,options);
return _29;
}

function buildActiveFilterChips(options,_27){
const _2a=[];
Object.keys(options||{}).forEach((key)=>{
if(!Array.isArray(_27[key])|| !_27[key].length)return;
const _2b=options[key]||[];
const _2c=key==='workGroups'?_0.scopeDirectory({
workGroups:_2b.map(_10=>({..._10,name:_10.label}))
}).workGroups:_2b;
_2c.forEach((_10)=>{
if(_27[key].indexOf(_10.value)<0)return;
_2a.push({id:key+':'+_10.value,category:key,value:_10.value,
label:key==='workGroups'?_10.name:_10.label,departmentName:_10.departmentName||''});
});
});
return _2a;
}

function deletionCategoryLabel(category){
const _2d=String(category||'').replace(/([A-Z])/g,'_$1').toLowerCase();
const _2e={
scoring_records:_2.hrDeletionBlockScoring,
scoring_designations:_2.hrDeletionBlockScoringDesignation,
audit_submissions:_2.hrDeletionBlockAuditSubmission,
audit_steps:_2.hrDeletionBlockAuditStep,
audit_signatures:_2.hrDeletionBlockSignature,
audit_events:_2.hrDeletionBlockAuditEvent,
venue_bookings:_2.hrDeletionBlockVenue,
profile_review_history:_2.hrDeletionBlockProfileReview,
reviewed_profile_records:_2.hrDeletionBlockReviewedProfile,
merged_person_history:_2.hrDeletionBlockMergedHistory,
current_operator:_2.hrDeletionBlockCurrentOperator,
last_effective_super_admin:_2.hrDeletionBlockLastSuperAdmin,
legacy_hr_records:_2.hrDeletionCleanupHr,
profile_records:_2.hrDeletionCleanupProfile,
profile_values:_2.hrDeletionCleanupProfileValues,
global_profile_values:_2.hrDeletionCleanupGlobalProfile,
global_profile_values_restored:_2.hrDeletionCleanupGlobalProfileRestored,
global_profile_history:_2.hrDeletionCleanupGlobalProfileHistory,
signature_templates:_2.hrDeletionCleanupSignatureTemplate,
stamp_assignment_grants:_6.deletionCleanup,
notifications:_2.hrDeletionCleanupNotification,
notification_outbox:_2.hrDeletionCleanupNotificationOutbox,
audit_read_cursors:_2.hrDeletionCleanupReadCursor,
read_cursors:_2.hrDeletionCleanupReadCursor,
audit_verification_permissions:_2.hrDeletionCleanupVerificationPermission,
verification_permissions:_2.hrDeletionCleanupVerificationPermission,
admin_grants:_2.hrDeletionCleanupAdminGrant,
admin_records:_2.hrDeletionCleanupAdminRecord,
legacy_admin_records:_2.hrDeletionCleanupAdminRecord,
admin_permission_audit_preserved:_2.hrDeletionCleanupAdminAuditPreserved,
admin_permission_audit_redacted:_2.hrDeletionCleanupAdminAuditRedacted,
admin_permission_overrides:_2.hrDeletionCleanupAdminOverride,
admin_permission_override_issuers_redacted:_2.hrDeletionCleanupAdminOverrideIssuer,
redacted_admin_permission_audit:_2.hrDeletionCleanupAdminAuditRedacted,
redacted_admin_permission_override_issuers:_2.hrDeletionCleanupAdminOverrideIssuer,
identity_invites:_2.hrDeletionCleanupIdentityInvite,
identity_invites_for_member:_2.hrDeletionCleanupIdentityInvite,
active_identity_invites_issued:_2.hrDeletionCleanupIssuedIdentityInvite,
issued_identity_invites_revoked:_2.hrDeletionCleanupIssuedIdentityInvite,
identity_tokens:_2.hrDeletionCleanupIdentityToken,
identity_tokens_for_member_claims:_2.hrDeletionCleanupIdentityToken,
active_identity_tokens_issued:_2.hrDeletionCleanupIssuedIdentityToken,
issued_identity_tokens_revoked:_2.hrDeletionCleanupIssuedIdentityToken,
identity_claims:_2.hrDeletionCleanupIdentityClaim,
account_recovery_requests:_2.hrDeletionCleanupRecoveryRequest,
recovery_requests:_2.hrDeletionCleanupRecoveryRequest,
account_recovery_approvals:_2.hrDeletionCleanupRecoveryApproval,
recovery_approvals_redacted:_2.hrDeletionCleanupRecoveryApproval,
recovery_approver_references:_2.hrDeletionCleanupRecoveryApproval,
auth_sessions:_2.hrDeletionCleanupSession,
sessions:_2.hrDeletionCleanupSession,
legacy_user_bindings:_2.hrDeletionCleanupLegacyBinding,
accounts:_2.hrDeletionCleanupAccount,
wechat_bindings:_2.hrDeletionCleanupWechatBinding,
recovery_credentials:_2.hrDeletionCleanupRecoveryCredential,
auth_audit_events_redacted:_2.hrDeletionCleanupAuthAudit,
redacted_audit_events:_2.hrDeletionCleanupAuthAudit,
assignments:_2.hrDeletionCleanupAssignment,
memberships:_2.hrDeletionCleanupMembership,
persons:_2.hrDeletionCleanupPerson,
scoring_caches:_2.hrDeletionCleanupCache,
legacy_auth_challenges:_2.hrDeletionCleanupLegacyChallenge,
bootstrap_sessions:_2.hrDeletionCleanupBootstrapSession,
auth_policy_references:_2.hrDeletionCleanupAuthPolicy
};
return _2e[_2d]||_2.hrDeletionRelatedData;
}

function decorateDeletionImpact(rows){
return(rows||[]).filter((_10)=>Number(_10.count||0)>0).map((_10,index)=>({
id:String(_10.category||_10.type||'impact')+':'+String(_10.id||index),
label:deletionCategoryLabel(_10.category),
count:Number(_10.count||0)
}));
}

function decorateDeletionRules(rows){
const _2f={
step_condition:_2.hrDeletionReferenceStepCondition,
approval_step:_2.hrDeletionReferenceApprovalStep,
starter_condition:_2.hrDeletionReferenceStarterCondition,
approver:_2.hrDeletionReferenceVenueApprover
};
return(rows||[]).map((_10,index)=>{
const typeLabel=_10.type==='audit_template'
?_2.hrDeletionAuditTemplate:_2.hrDeletionVenueRule;
const _2g=_10.stepName||(Number(_10.stepOrder||0)>0
?localeFormat(_2.hrDeletionStepOrder,[Number(_10.stepOrder)]):'');
return{
id:[_10.type||'rule',_10.id||index,_10.reference||'',_2g].join(':'),
label:_10.name||typeLabel,
typeLabel,
referenceText:[_2g,_2f[_10.reference]||''].filter(Boolean).join(' · '),
wouldDisable:Boolean(_10.wouldDisable)
};
});
}

module.exports=Behavior({
data:{
validationCopy,
hrTemplateCopy:_7,
hrTemplatePreviewId:'',
hrTemplateExpandedFieldIds:[],
hrTemplateExpandedOptionsIds:[],
hrTemplateDirty:false,
hrTemplateErrorCount:0,
hrTemplateFormError:''
},
methods:{
async loadHrList(){
const request=_f.beginRequest(this,'hrList');
this.setLoading('hr',true);
try{
const _r=await this.callCloud('listHrInfo');
if(!_f.isRequestCurrent(this,request))return;
const _2h=_r.list||[];


this._hrList=_2h;
if(this.data.adminCandidatePickerVisible&& !this.data.authorizationEnforced)this.openAdminCandidatePicker();
}catch(error){
if(!_f.isRequestCurrent(this,request)||(error&&error.silent))return;
appToast.showToast({
title:_2.copy_838181f305,
icon:'none'
});
}finally{
if(_f.isRequestCurrent(this,request))this.setLoading('hr',false);
}
},

async batchMaintainFromHrInfo(){
this.setLoading('batchMaintain',true);
try{
const _r=await this.callCloud('batchMaintainFromHrInfo');

if(_r.status!=='success'){
appToast.showToast({
title:_r.message||_2.integrityCheckFailed,
icon:'none'
});
return;
}

await this.loadDepartmentList();
await this.loadWorkGroupList();
await this.loadIdentityList();
this.updateHrFormOptions();

appToast.showToast({
title:_2.integrityCheckCompleted,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_2.integrityCheckFailed,
icon:'none'
});
}finally{
this.setLoading('batchMaintain',false);
}
},

async reactivateHrMembership(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
if(this.data.reactivatingHrId)return;
if(!this.data.canManageHrPeople)return _1('forbidden');
if(!hrId)return _1('changed');
this.setData({reactivatingHrId:hrId});
try{
const _r=await this.callCloud('reactivateHrMembership',{
hrId,
organizationId:_f.getSnapshot().orgId||this.data.currentOrganizationId||''
});
if(!_r||_r.status!=='success'){
appToast.showToast({title:_r&&_r.message||_2.membershipReactivateFailed,icon:'none'});
return;
}
if(this.data.showHrPersonDetail&&String(this.data.detailHrId||'')===hrId){
this.closeHrPersonDetail();
}
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
appToast.showToast({title:_2.hrReactivatedNoPosition,icon:'success'});
}catch(error){
appToast.showToast({title:_2.membershipReactivateFailed,icon:'none'});
}finally{
this.setData({reactivatingHrId:''});
}
},

async previewPermanentHrDeletion(e){
const scope=String(e&&e.currentTarget&&e.currentTarget.dataset.scope||'membership');
const _2i=this.data.detailHrGovernance||{};
if(this.data.hrPermanentDeletionLoading)return;
if(!this.data.canDeleteHrPeople||(scope==='person'&& !this.data.isSuperAdmin))return _1('forbidden');
const _t={
scope,
hrId:String(this.data.detailHrId||''),
personId:String(_2i.personId||''),
organizationId:String(_f.getSnapshot().orgId||this.data.currentOrganizationId||''),
name:String(this.data.detailHrValues&&this.data.detailHrValues._name||_2i.name||''),
studentId:String(this.data.detailHrValues&&this.data.detailHrValues._studentId||_2i.studentId||'')
};
if(!_t.hrId||(scope==='person'&& !_t.personId))return;
const _2j=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this._hrPermanentDeletionPreviewSeq=_2j;
this._hrPermanentDeletionClientRequestId='';
this.setData({
hrPermanentDeletionLoading:true,
hrPermanentDeletionScope:scope,
hrPermanentDeletionTarget:null
});
try{
const _r=await this.callCloud('previewHrMemberDeletion',{
scope,
hrId:_t.hrId,
personId:_t.personId,
organizationId:_t.organizationId
});
if(this._hrPermanentDeletionPreviewSeq!==_2j
|| !this.data.showHrPersonDetail
||String(this.data.detailHrId||'')!==_t.hrId)return;
if(!_r||_r.status!=='success'|| !_r.preview){
appToast.showToast({title:_r&&_r.message||_2.hrDeletionPreviewFailed,icon:'none'});
return;
}
const _2k=Object.assign({},_r.preview,{
organizations:(_r.preview.organizations||[]).map((_10)=>Object.assign({},_10,{
organizationNameText:_10.organizationName||_2.hrDeletionUnknownOrganization,
membershipStatusText:_10.membershipStatus==='left'
?_2.hrMembershipLeft:_2.hrMembershipActive
}))
});
this.setData({
hrPermanentDeletionVisible:true,
hrPermanentDeletionScope:scope,
hrPermanentDeletionTarget:_t,
hrPermanentDeletionPreview:_2k,
hrPermanentDeletionResult:null,
hrPermanentDeletionBlockers:decorateDeletionImpact((_2k.blockers||[]).concat(_2k.safetyBlocks||[])),
hrPermanentDeletionCleanup:decorateDeletionImpact(_2k.cleanupImpact||[]),
hrPermanentDeletionRules:decorateDeletionRules(_2k.affectedRules||[]),
hrPermanentDeletionCleanupAccepted:false,
hrPermanentDeletionCanForce:Boolean(_2k.canForce),
hrPermanentDeletionForceAccepted:false,
hrPermanentDeletionConfirmation:''
});


this._hrPermanentDeletionClientRequestId=createPermanentDeletionClientRequestId();
}catch(error){
if(this._hrPermanentDeletionPreviewSeq!==_2j)return;
appToast.showToast({title:getErrorText(error,_2.hrDeletionPreviewFailed),icon:'none'});
}finally{
if(this._hrPermanentDeletionPreviewSeq===_2j){
this.setData({hrPermanentDeletionLoading:false});
}
}
},

closePermanentHrDeletion(){
if(this.data.hrPermanentDeletionLoading)return;
this._hrPermanentDeletionPreviewSeq=Number(this._hrPermanentDeletionPreviewSeq||0)+1;
this._hrPermanentDeletionClientRequestId='';
const _2l=Boolean(this.data.hrPermanentDeletionResult);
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
if(_2l&&this.data.showHrPersonDetail)this.closeHrPersonDetail();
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
const _2k=this.data.hrPermanentDeletionPreview;
const _t=this.data.hrPermanentDeletionTarget;
if(!_2k|| !_t||this.data.hrPermanentDeletionLoading)return;


const _2m= !_2k.eligible&&Boolean(this.data.hrPermanentDeletionCanForce);
if(!_2k.eligible&& !_2m)return;
if(_2m&& !this.data.hrPermanentDeletionForceAccepted)return;
const scope=_t.scope;
const _2n=Array.isArray(this.data.hrPermanentDeletionCleanup)
&&this.data.hrPermanentDeletionCleanup.length>0;
if(_2n&& !this.data.hrPermanentDeletionCleanupAccepted)return;
if(scope==='person'&&this.data.hrPermanentDeletionConfirmation!==String(_2k.target&&_2k.target.studentId||'')){
appToast.showToast({title:_2.hrDeletionStudentIdMismatch,icon:'none'});
return;
}
if(!this._hrPermanentDeletionClientRequestId){
this._hrPermanentDeletionClientRequestId=createPermanentDeletionClientRequestId();
}
this.setData({hrPermanentDeletionLoading:true});
try{
const _r=await this.callCloud(
scope==='person'?'deletePersonPermanently':'deleteHrMembershipPermanently',
{
hrId:_t.hrId,
personId:_t.personId,
organizationId:_t.organizationId,
expectedVersion:_2k.version,
clientRequestId:this._hrPermanentDeletionClientRequestId,
acceptCleanup:!_2n||this.data.hrPermanentDeletionCleanupAccepted,
force:_2m,
confirmStudentId:scope==='person'?this.data.hrPermanentDeletionConfirmation:''
}
);
if(!_r||_r.status!=='success'){
appToast.showToast({title:_r&&_r.message||_2.hrDeletionExecuteFailed,icon:'none'});
return;
}
const _2o=_r.result&&typeof _r.result==='object'
?_r.result:_r;
const _2p=decorateDeletionImpact(Object.keys(_2o.cleanupCounts||{}).map((category)=>({
category,
count:Number(_2o.cleanupCounts[category]||0)
})));
const _2q=_2o.affectedRules||[];
const _2r=_2o.disabledRules||[];
const _2s=new Set(_2r.map((_10)=>(
String(_10.type||'')+':'+String(_10.id||'')
)));
const _2t=_2q.map((_10)=>Object.assign({},_10,{
wouldDisable:_2s.has(String(_10.type||'')+':'+String(_10.id||''))
}));
_2r.forEach((_10)=>{
const key=String(_10.type||'')+':'+String(_10.id||'');
if(!_2q.some((_2u)=>(
String(_2u.type||'')+':'+String(_2u.id||'')===key
)))_2t.push(Object.assign({wouldDisable:true},_10));
});
const affectedRules=decorateDeletionRules(_2t);
const disabledRules=decorateDeletionRules(_2r.map((_10)=>(
Object.assign({wouldDisable:true},_10)
)));
this.setData({
hrPermanentDeletionLoading:false,
hrPermanentDeletionResult:{
forced:Boolean(_2o.forced),
cleanup:_2p,
affectedRules,
disabledRules
}
});
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
}catch(error){
appToast.showToast({title:getErrorText(error,_2.hrDeletionExecuteFailed),icon:'none'});
}finally{
this.setData({hrPermanentDeletionLoading:false});
}
},

checkHrDictionaryIntegrity(){
return this.batchMaintainFromHrInfo();
},

async loadHrProfileAdminData(){
const request=_f.beginRequest(this,'hrProfileAdmin');
this.setLoading('profile',true);
try{


const _2v=this.data.canReadAuthGovernance
?this.loadHrGovernanceRows().then((value)=>({ok:true,value}),(error)=>({ok:false,error}))
:Promise.resolve({ok:true,value:new Map()});
const _r=await this.callCloud('listHrProfileAdminData');
if(!_f.isRequestCurrent(this,request))return;
if(_r.status!=='success'){
appToast.showToast({
title:_r.message||_2.copy_530e6c15c0,
icon:'none'
});
return;
}

const _2w=await _2v;
if(!_f.isRequestCurrent(this,request))return;
const _2x=_2w.ok?_2w.value:new Map();
const _2y= !_2w.ok
&& !(_2w.error&&_2w.error.silent);

const _2z=_r.template||null;
const _30=this.mergeHrGovernanceRows(_r.rows||[],_2x).map(decorateDirectoryRow);
const hrProfileFields=_2z&&Array.isArray(_2z.fields)?_2z.fields:[];
const _31=buildHrProfileFilterOptions(_30);
const _27=currentDirectoryFilters(this.data.hrProfileFilters,_31);
const hrProfileFilterOptions=decorateFilterOptions(_31,_27);
const _32=applyHrProfileFilters(_30,_27);
const _33=this.buildHrMemberActionState(_32);
const selected=new Set(_33.selectedHrMemberIds);
const _34=_32.map((_10)=>Object.assign({},_10,{
selected:selected.has(String(_10.id||''))
}));

this._hrProfileRawRows=_30.map((_10)=>Object.assign({},_10,{
selected:selected.has(String(_10.id||''))
}));
this._hrProfileFilteredRows=_34;
this.setData(Object.assign({
hrProfileTemplateForm:_2z?{
description:_2z.description||'',
editMode:_2z.editMode||PROFILE_EDIT_MODE_OPTIONS[0].value,
editModeLabel:(PROFILE_EDIT_MODE_OPTIONS.find((_10)=>_10.value===(_2z.editMode||PROFILE_EDIT_MODE_OPTIONS[0].value))||PROFILE_EDIT_MODE_OPTIONS[0]).label,
fields:Array.isArray(_2z.fields)&&_2z.fields.length
?_2z.fields.map((_10)=>normalizeHrProfileFieldForForm(_10))
:[createEmptyProfileField()]
}:emptyHrProfileTemplateForm(),
hrProfileFields,
hrProfileFilters:_27,
hrProfileFilterOptions,
hrProfileSearchFieldIndex:Math.max(0,_31.searchFields.findIndex((_10)=>_10.value===_27.searchField)),
hrProfileSortIndex:Math.max(0,_31.sortModes.findIndex((_10)=>_10.value===_27.sortMode)),
hrProfileActiveFilterChips:buildActiveFilterChips(_31,_27),
hrGovernanceUnavailable:_2y
},_33,buildHrProfileRenderState(_34)));
}catch(error){
if(!_f.isRequestCurrent(this,request)||(error&&error.silent))return;
appToast.showToast({
title:_2.copy_530e6c15c0,
icon:'none'
});
}finally{
if(_f.isRequestCurrent(this,request))this.setLoading('profile',false);
}
},

async loadHrGovernanceDirectory(){

const request=_f.beginRequest(this,'hrProfileAdmin');
this.setLoading('profile',true);
try{
const _2x=await this.loadHrGovernanceRows();
if(!_f.isRequestCurrent(this,request))return;
const rows=Array.from(_2x.values()).map((_10)=>{
const assignments=buildGovernanceAssignments(_10);
return decorateDirectoryRow(this.applyHrGovernancePermissions(Object.assign({},_10,{
id:_10.hrId||_10.id,
assignments,
departments:assignments.map((_1t)=>_1t.department).filter(Boolean),
identities:assignments.map((_1t)=>_1t.identityCategoryName).filter(Boolean),
workGroups:assignments.map((_1t)=>_1t.workGroup).filter(Boolean),
assignmentNatures:assignments.map((_1t)=>_1t.assignmentNature).filter(Boolean),
assignmentCount:assignments.length,
auditStatus:'',
auditStatusText:'',
hasPending:false
})));
});
const _35=buildHrProfileFilterOptions(rows);
const _27=currentDirectoryFilters(this.data.hrProfileFilters,_35);
const options=decorateFilterOptions(_35,_27);
const _32=applyHrProfileFilters(rows,_27);
const _33=this.buildHrMemberActionState(_32);
const selected=new Set(_33.selectedHrMemberIds);
const _34=_32.map((_10)=>Object.assign({},_10,{
selected:selected.has(String(_10.id||''))
}));
this._hrProfileRawRows=rows.map((_10)=>Object.assign({},_10,{
selected:selected.has(String(_10.id||''))
}));
this._hrProfileFilteredRows=_34;
this.setData(Object.assign({
hrProfileFields:[],
hrProfileFilters:_27,
hrProfileFilterOptions:options,
hrProfileSearchFieldIndex:Math.max(0,_35.searchFields.findIndex((_10)=>_10.value===_27.searchField)),
hrProfileSortIndex:Math.max(0,_35.sortModes.findIndex((_10)=>_10.value===_27.sortMode)),
hrProfileActiveFilterChips:buildActiveFilterChips(_35,_27),
hrGovernanceUnavailable:false
},_33,buildHrProfileRenderState(_34)));
}catch(error){
if(!_f.isRequestCurrent(this,request)||error&&error.silent)return;
appToast.showToast({title:_2.copy_e58fa637eb,icon:'none'});
}finally{
if(_f.isRequestCurrent(this,request))this.setLoading('profile',false);
}
},

async loadHrProfileTemplates(){
if(this.data.authorizationEnforced&&this.data.canSelectHrProfileTemplate&& !this.data.canReadHrProfileTemplates
&& !this.data.canCreateHrProfileTemplates&& !this.data.canUpdateHrProfileTemplates&& !this.data.canDeleteHrProfileTemplates)return;
if(!this.data.canReadHrProfileTemplates&& !this.data.canManageHrProfileTemplates&& !this.data.canSelectHrProfileTemplate
&& !this.data.isSuperAdmin&& !(this.data.user.permissions||{})['hr.profile_templates.manage.delete'])return;
const request=_f.beginRequest(this,'hrTemplateCatalog');
this.setLoading('hrProfileTemplates',true);
try{
const _r=await this.callCloud('listHrProfileTemplates');
if(this._pageVisible===false|| !_f.isRequestCurrent(this,request))return;
if(_r.status!=='success'){
showShortToast(_2.copy_e52119b17e);
return;
}
const _36=_r.activeSnapshot||null;
if(_36&&Array.isArray(_36.fields)){
_36.editModeHint=editModeHintFor(_36.editMode,_7);
_36.fields=_36.fields.map((field)=>{
const _37=PROFILE_FIELD_TYPE_OPTIONS.find((_10)=>_10.value===field.type);
let ruleText='';
if(field.type==='text'&&(field.minLength!=null||field.maxLength!=null)){
ruleText=localeFormat(_2.copy_d631c78751,[field.minLength==null?_2.copy_62676bc383:field.minLength,field.maxLength==null?_2.copy_62676bc383:field.maxLength]);
}else if(field.type==='number'){
if(field.numberRule==='length_range'){
ruleText=localeFormat(_2.copy_bfcf17946a,[field.minDigits==null?_2.copy_62676bc383:field.minDigits,field.maxDigits==null?_2.copy_62676bc383:field.maxDigits]);
}else if(field.minValue!=null||field.maxValue!=null){
ruleText=localeFormat(_2.copy_9e71d66edf,[field.minValue==null?_2.copy_62676bc383:field.minValue,field.maxValue==null?_2.copy_62676bc383:field.maxValue]);
}
if(field.allowDecimal===false)ruleText=localeFormat(_2.copy_d593ce302d,[ruleText?`${ruleText} · `:'']);
}else if(field.type==='sequence'){
ruleText=(field.options||[]).length
?buildHrFieldOptionsSummary(field.options.join('\n'))
:_2.copy_266af79ece;
}
return Object.assign({},field,{
typeLabel:_37?_37.label:field.type,
ruleText
});
});
}
this.setData({
hrProfileTemplateList:(_r.list||[]).map((_2z)=>Object.assign({},_2z,{

fields:(_2z.fields||[]).map((field)=>
decorateHrTemplateField(Object.assign({},field,normalizeHrProfileFieldForForm(field)),[],{},[]))
})),
activeHrProfileSnapshot:_36,
canManageHrProfileTemplates:_r.canManage===true,
canSelectHrProfileTemplate:_r.canSelect===true
});
}catch(_){
if(this._pageVisible!==false&&_f.isRequestCurrent(this,request))showShortToast(_2.copy_e52119b17e);
}finally{
if(_f.isRequestCurrent(this,request))this.setLoading('hrProfileTemplates',false);
}
},

startCreateHrProfileTemplate(){
if(this.data.authorizationEnforced&& !this.data.canCreateHrProfileTemplates)return _1('forbidden');
if(this.data.showHrTemplateEditor||this.data.loadingMap.saveProfileTemplate)return;
const _1d=emptyHrProfileTemplateForm();
const _17=_1d.fields.length?[String(_1d.fields[0].id)]:[];
this._hrTemplateFieldErrors={};
this.setData({
hrProfileTemplateForm:Object.assign({},_1d,{
editModeHint:editModeHintFor(_1d.editMode,_7),
fields:decorateHrTemplateFields(_1d.fields,_17,{},[])
}),
hrTemplatePreviewId:'',
hrTemplateExpandedFieldIds:_17,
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
focusHrTemplateEditor(_38,_39){
if(this._pageVisible===false|| !this.data.showHrTemplateEditor)return;
const _3a=this.selectComponent('#hr-template-editor');
if(_3a)_3a.revealField(!_38&&_39?String(_39):'');
},

/** 记录“打开时是什么样”，用来判断有没有未保存的修改。 */
markHrTemplateBaseline(){
this._hrTemplateBaseline=hrTemplateFormSignature(this.data.hrProfileTemplateForm);
this.setData({hrTemplateDirty:false});
},

/** 按本次提交的资料项标识定位，不从提示语猜测字段。 */
markHrTemplateServerError(_1g,_3b){
const text=String(_1g||'').trim();
const fields=this.data.hrProfileTemplateForm.fields||[];
if(!text|| !fields.length)return;
const _3c=_3b&&fields.find(field=>String(field.id)===_3b);
if(!_3c)return;
const _39=String(_3c.id);
const _18=Object.assign({},this._hrTemplateFieldErrors||{},{[_39]:text});
const _17=(this.data.hrTemplateExpandedFieldIds||[]).indexOf(_39)>=0
?this.data.hrTemplateExpandedFieldIds
:(this.data.hrTemplateExpandedFieldIds||[]).concat(_39);
this._hrTemplateFieldErrors=_18;
this.setData({
hrTemplateExpandedFieldIds:_17,
hrTemplateErrorCount:Object.keys(_18).length,
hrTemplateFormError:text,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(fields,_17,_18,this.data.hrTemplateExpandedOptionsIds||[])
});
this.focusHrTemplateEditor(false,_39);
},

/** 只在真正会保存的内容变化时提示“有未保存的修改”。 */
refreshHrTemplateDirty(){
const _3d=hrTemplateFormSignature(this.data.hrProfileTemplateForm)!==this._hrTemplateBaseline;
if(_3d!==this.data.hrTemplateDirty)this.setData({hrTemplateDirty:_3d});
},

/** 每次改动后重算字段派生信息（展开状态、选项摘要、行内提示）。 */
applyHrTemplateFields(fields,_18,changes={},_3e){
const _17=changes.hrTemplateExpandedFieldIds||this.data.hrTemplateExpandedFieldIds||[];
const _3f=changes.hrTemplateExpandedOptionsIds||this.data.hrTemplateExpandedOptionsIds||[];
const _3g=_18||this._hrTemplateFieldErrors||{};
this._hrTemplateFieldErrors=_3g;
const _3h=decorateHrTemplateFields(fields,_17,_3g,_3f);
const _1d=Object.assign({},this.data.hrProfileTemplateForm,{fields});
this.setData(Object.assign({},changes,{
'hrProfileTemplateForm.fields':_3h,
hrTemplateExpandedOptionsIds:_3h.filter(field=>field.optionsExpanded).map(field=>String(field.id)),
hrTemplateErrorCount:Object.keys(_3g).length,
hrTemplateDirty:hrTemplateFormSignature(_1d)!==this._hrTemplateBaseline
}),_3e);
},

editHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canUpdateHrProfileTemplates)return _1('forbidden');
if(this.data.showHrTemplateEditor||this.data.loadingMap.saveProfileTemplate)return;
if(!this.data.canManageHrProfileTemplates)return _1('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const _2z=(this.data.hrProfileTemplateList||[]).find((_10)=>_10.id===id);
if(!_2z)return;
const _3i=PROFILE_EDIT_MODE_OPTIONS.find((_10)=>_10.value===_2z.editMode)||PROFILE_EDIT_MODE_OPTIONS[0];
this._hrTemplateFieldErrors={};
this.setData({
hrProfileTemplateForm:{
id:_2z.id,
name:_2z.name||'',
description:_2z.description||'',
editMode:_3i.value,
editModeLabel:_3i.label,
editModeIndex:PROFILE_EDIT_MODE_OPTIONS.indexOf(_3i),
editModeHint:editModeHintFor(_3i.value,_7),
fields:decorateHrTemplateFields(
(_2z.fields||[]).map((field)=>normalizeHrProfileFieldForForm(field)),[],{},[])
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
const _3j=this.data.hrProfileTemplateForm;
appToast.showModal({
title:_7.discardTitle,
content:_7.discardMessage,
confirmText:_7.discardAction,
cancelText:_7.keepEditingAction,
confirmColor:'#ef4444',
success:(_r)=>{
if(_r.confirm&&this.data.hrProfileTemplateForm===_3j)this.closeHrProfileTemplateEditor();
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
const _39=String(e.currentTarget.dataset.fieldId||'');
if(!_39)return;
const current=this.data.hrTemplateExpandedFieldIds||[];
const _3k=current.indexOf(_39)<0;
const _17=_3k
?current.concat(_39)
:current.filter((_10)=>_10!==_39);
this.setData({
hrTemplateExpandedFieldIds:_17,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],_17,this._hrTemplateFieldErrors,this.data.hrTemplateExpandedOptionsIds||[])
},()=>{
if(_3k)this.focusHrTemplateEditor(false,_39);
});
},

/**
     * 编辑器组件把每次操作按动作名回传，这里只做分发：
     * 具体处理仍是原来的方法，避免同一套逻辑在组件和页面里各写一遍。
     */
onHrTemplateEditorAction(e){
const _3l=e.detail||{};
const currentTarget={dataset:_3l};
const _3m={currentTarget,detail:{value:_3l.value}};
switch(_3l.action){
case'template-input':return this.onHrProfileTemplateInput(_3m);
case'edit-mode-change':return this.onHrProfileEditModeChange(_3m);
case'field-input':return this.onHrProfileFieldInput(_3m);
case'field-type-change':return this.onHrProfileFieldTypeChange(_3m);
case'field-required-change':return this.onHrProfileFieldRequiredChange(_3m);
case'number-rule-change':return this.onHrProfileNumberRuleChange(_3m);
case'field-decimal-change':return this.onHrProfileFieldAllowDecimalChange(_3m);
case'toggle-field':return this.toggleHrTemplateFieldEditor({currentTarget});
case'move-field':return this.moveHrProfileField({currentTarget});
case'remove-field':return this.removeHrProfileField({currentTarget});
case'remove-option':return this.removeHrProfileOption({currentTarget});
case'dedupe-options':return this.dedupeHrProfileOptions({currentTarget});
case'option-move':return this.moveHrProfileOption(_3l);
case'option-drop':return this.applyHrOptionDrop(_3l);
case'option-toggle-expand':return this.toggleHrProfileOptionsExpand(_3l);
case'add-field':return this.addHrProfileField();
case'import-fields':return this.importTableFields();
case'save':return this.saveHrProfileTemplate();
case'cancel':return this.cancelHrProfileTemplateEditor();
case'field-drop':return this.applyHrFieldDrop(_3l);
default:return undefined;
}
},

async duplicateHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canCreateHrProfileTemplates)return _1('forbidden');
const id=String(e.currentTarget.dataset.id||'');
if(!id)return;
this.setLoading('duplicateHrProfileTemplate',true);
try{
const _r=await this.callCloud('duplicateHrProfileTemplateDefinition',{id});
if(_r.status!=='success')return showShortToast(_2.copy_b433d31323);
await this.loadHrProfileTemplates();
showShortToast(_2.copy_cc6172e63c,'success');
}catch(_){
showShortToast(_2.copy_b433d31323);
}finally{
this.setLoading('duplicateHrProfileTemplate',false);
}
},

deleteHrProfileTemplate(e){
if(this.data.authorizationEnforced&& !this.data.canDeleteHrProfileTemplates)return _1('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const _2z=(this.data.hrProfileTemplateList||[]).find((_10)=>_10.id===id);
if(!_2z)return;
appToast.showModal({
title:_2.copy_f81d32f71f,
content:_2.copy_6fae2b39f0,
confirmText:_2.copy_7310bccaf5,
confirmColor:'#ef4444',
success:async(_3n)=>{
if(!_3n.confirm)return;
try{
const _r=await this.callCloud('deleteHrProfileTemplateDefinition',{id});
if(_r.status!=='success')return showShortToast(_2.copy_076bb5d383);
await this.loadHrProfileTemplates();
showShortToast(_2.copy_5398fec054,'success');
}catch(_){
showShortToast(_2.copy_076bb5d383);
}
}
});
},

async startHrProfileTemplateSwitch(e){
if(!this.data.canSelectHrProfileTemplate)return _1('forbidden');
const targetTemplateId=String(e.currentTarget.dataset.id||'');
if(!targetTemplateId)return;
const request=_f.beginRequest(this,'hrTemplateSwitchContext');
this.setLoading('hrTemplateSwitch',true);
try{
const _r=await this.callCloud('getHrProfileTemplateSwitchContext',{targetTemplateId});
if(this._pageVisible===false|| !_f.isRequestCurrent(this,request))return;
if(_r.status!=='success')return showShortToast(_2.copy_e52119b17e);
const _3o=(_r.targetTemplate&&_r.targetTemplate.fields)||[];
const _3p=buildSwitchSources(_r.sourceFields||[],_3o,
_2.copy_e6b5e03497,(_1f)=>localeFormat(_2.copy_209c97537d,[_1f]));
this.setData({
hrTemplateSwitchVisible:true,
hrTemplateSwitchTarget:Object.assign({},_r.targetTemplate,{title:_3.applyTemplateTitle(_r.targetTemplate.name)}),
hrTemplateSwitchSources:_3p,
hrTemplateSwitchToken:'',
hrTemplateSwitchSummary:null
});
}catch(_){
if(this._pageVisible!==false&&_f.isRequestCurrent(this,request))showShortToast(_2.copy_e52119b17e);
}finally{
if(_f.isRequestCurrent(this,request))this.setLoading('hrTemplateSwitch',false);
}
},

closeHrProfileTemplateSwitch(){
_f.beginRequest(this,'hrTemplateSwitchContext');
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
const _3p=[...(this.data.hrTemplateSwitchSources||[])];
if(!_3p[index])return;
const _3q=Number(_3p[index].recommendedIndex||0);
_3p[index]=Object.assign({},_3p[index],{
action,
actionIndex,
moveToNew:action==='map',
markForDelete:action==='delete',
targetTemplateFieldId:action==='map'?_3p[index].targetOptions[_3q].id:'',
targetIndex:action==='map'?_3q:0
});
this.setData({hrTemplateSwitchSources:_3p,hrTemplateSwitchToken:'',hrTemplateSwitchSummary:null});
},

onHrTemplateSwitchTargetChange(e){
const index=Number(e.currentTarget.dataset.index);
const targetIndex=Number(e.detail.value);
const _3p=[...(this.data.hrTemplateSwitchSources||[])];
if(!_3p[index])return;
const _t=_3p[index].targetOptions[targetIndex]||_3p[index].targetOptions[0];
_3p[index]=Object.assign({},_3p[index],{
targetIndex,
targetTemplateFieldId:_t.id||'',
moveToNew:Boolean(_t.id),
markForDelete:false,
action:_t.id?'map':'hide',
actionIndex:_t.id?1:0
});
this.setData({hrTemplateSwitchSources:_3p,hrTemplateSwitchToken:'',hrTemplateSwitchSummary:null});
},

buildHrTemplateSwitchActions(){
return(this.data.hrTemplateSwitchSources||[]).map((_1e)=>{
const action=_1e.markForDelete?'delete':(_1e.moveToNew?'map':'hide');
return{
sourceSnapshotFieldId:_1e.id,
action,
targetTemplateFieldId:action==='map'?_1e.targetTemplateFieldId:''
};
});
},

async previewHrProfileTemplateSwitch(){
const _t=this.data.hrTemplateSwitchTarget;
if(!_t)return;
const _3r=this.buildHrTemplateSwitchActions();
if(_3r.some((action)=>action.action==='map'&& !action.targetTemplateFieldId)){
return showShortToast(_2.copy_deff18cd29);
}
const _3s=_3r
.filter((action)=>action.action==='map')
.map((action)=>action.targetTemplateFieldId);
if(new Set(_3s).size!==_3s.length){
return showShortToast(_8.hrTemplateSwitchDuplicateTarget);
}
this.setLoading('previewHrTemplateSwitch',true);
try{
const _r=await this.callCloud('previewHrProfileTemplateSwitch',{
targetTemplateId:_t.id,
fieldActions:_3r
});
if(_r.status==='mapping_blocked'){
const _3t=new Map((this.data.hrTemplateSwitchSources||[]).map((_1e)=>[_1e.id,_1e]));
const rows=[];
(_r.blockers||[]).forEach((_3u)=>{
const _1e=_3t.get(_3u.sourceSnapshotFieldId);
const _t=_1e&&(_1e.targetOptions||[]).find((_10)=>_10.id===_3u.targetTemplateFieldId);
const fieldLabel=_1e?_1e.label:_3u.sourceSnapshotFieldId;
const targetLabel=_t?_t.displayLabel:_3u.targetTemplateFieldId;
(_3u.invalidItems||[]).forEach((_10,_3v)=>{
rows.push(Object.assign(_b.detail(Object.assign({},_3u,_10),_3v,validationCopy),{
key:`${_3u.sourceSnapshotFieldId}:${_3v}`,
memberName:_10.memberName||_8.hrTemplateSwitchIncompatibleUnnamedMember,
fieldLabel,
targetLabel,
rawValue:_10.rawValue||_8.hrTemplateSwitchIncompatibleEmptyValue,
pendingText:_10.isPending?_8.hrTemplateSwitchIncompatiblePending:''
}));
});
});
this.setData({
hrTemplateSwitchToken:_r.switchToken,
hrTemplateSwitchSummary:_r.summary,
hrTemplateSwitchBlockVisible:true,
hrTemplateSwitchBlockReport:{
title:_8.hrTemplateSwitchIncompatibleReportTitle,
intro:_8.hrTemplateSwitchIncompatibleReportDetailIntro,
rows
}
});
return;
}
if(_r.status!=='success')return showShortToast(_r.message||_2.copy_e58fa637eb);
this.setData({hrTemplateSwitchToken:_r.switchToken,hrTemplateSwitchSummary:_r.summary});
const _3w=_r.summary||{};
const _3x=_3w.hasDelete===true;
appToast.showModal({
title:_3x?_2.copy_97366c6f6d:_2.copy_f6076cddc4,
content:localeFormat(_2.copy_ea656e2ae7,[_3w.mapValueCount||0,_3w.hideValueCount||0,_3w.deleteValueCount||0,_3x?_2.copy_0efc367eca:'']),
confirmText:_3x?_2.copy_27ee30d786:_2.copy_a79c2f21ae,
confirmColor:_3x?'#ef4444':'#2563eb',
success:(_3n)=>{
if(_3n.confirm)this.applyHrProfileTemplateSwitch(_3x);
}
});
}catch(error){
showShortToast(getErrorText(error,'')||_2.hrTemplateSwitchPreviewFailed);
}finally{
this.setLoading('previewHrTemplateSwitch',false);
}
},

async applyHrProfileTemplateSwitch(_3y,_3z){
const _t=this.data.hrTemplateSwitchTarget;
if(!_t|| !this.data.hrTemplateSwitchToken)return;
this.setLoading('applyHrTemplateSwitch',true);
try{
const _r=await this.callCloud('applyHrProfileTemplateSwitch',{
targetTemplateId:_t.id,
fieldActions:this.buildHrTemplateSwitchActions(),
switchToken:this.data.hrTemplateSwitchToken,
confirmDelete:_3y===true,
ignoreInvalid:_3z===true
});
if(_r.status!=='success'){
showShortToast(_r.status==='stale_switch'
?_2.copy_7582cffe69
:(_r.message||_2.copy_c45d6ea9d1));
return;
}
this.closeHrProfileTemplateSwitch();
await Promise.all([this.loadHrProfileTemplates(),this.loadHrProfileAdminData()]);
showShortToast(_2.copy_75349a79ee,'success');
}catch(error){
showShortToast(getErrorText(error,'')||_2.copy_c45d6ea9d1);
}finally{
this.setLoading('applyHrTemplateSwitch',false);
}
},

async applyHrTemplateSwitchIgnoringInvalid(){
const _3w=this.data.hrTemplateSwitchSummary||{};
await this.applyHrProfileTemplateSwitch(_3w.hasDelete===true,true);
},

onActiveHrProfileSettingInput(e){
const field=String(e.currentTarget.dataset.field||'');
const _36=Object.assign({},this.data.activeHrProfileSnapshot||{});
_36[field]=e.detail.value;
this.setData({activeHrProfileSnapshot:_36});
},

onActiveHrProfileModeChange(e){
const _z=PROFILE_EDIT_MODE_OPTIONS[Number(e.detail.value)]||PROFILE_EDIT_MODE_OPTIONS[0];
this.setData({
'activeHrProfileSnapshot.editMode':_z.value,
'activeHrProfileSnapshot.editModeHint':editModeHintFor(_z.value,_7)
});
},

async saveActiveHrProfileSettings(){
const _36=this.data.activeHrProfileSnapshot;
if(!_36)return _1('unavailable');
this.setLoading('saveActiveHrProfileSettings',true);
try{
const _r=await this.callCloud('saveOrgHrProfileTemplateSettings',{
description:_36.description||'',
editMode:_36.editMode||'direct'
});
if(_r.status!=='success')return showShortToast(_2.copy_215e3c57da);
await Promise.all([this.loadHrProfileTemplates(),this.loadHrProfileAdminData()]);
showShortToast(_2.copy_0aacec2714,'success');
}catch(_){
showShortToast(_2.copy_215e3c57da);
}finally{
this.setLoading('saveActiveHrProfileSettings',false);
}
},

syncHrProfileSelection(_32){
const _33=this.buildHrMemberActionState(_32);
const selected=new Set(_33.selectedHrMemberIds);
const syncSelected=_10=>{
const _40=selected.has(String(_10.id||''));
return _40=== !!_10.selected?_10:{..._10,selected:_40};
};
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(syncSelected);
this._hrProfileFilteredRows=_32.map(syncSelected);
return _33;
},

buildHrGovernanceListUpdates(_41,_42){
const _27=this.data.hrProfileFilters||{};
const _43=_42&&(
(_27.accountStates||[]).length||(_27.bindingStates||[]).length
||(_27.keyword&&['all','accountStatus'].includes(_27.searchField||'all'))
);

const _44=_43
?applyHrProfileFilters(this._hrProfileRawRows,_27)
:(this._hrProfileFilteredRows||[]).map(row=>_41.get(row.id)||row);
const _45=this.syncHrProfileSelection(_44);
const rows=this._hrProfileFilteredRows;
const _46=this.data.hrProfileRows||[];
const _1r=this.data.hrProfileHasMore?Math.min(_46.length,rows.length):rows.length;
if(_1r<_46.length){

return Object.assign(_45,buildHrProfileRenderState(rows,_1r));
}
if(_43&&rows.length!==this.data.hrProfileResultCount){
_45.hrProfileVisibleCount=_1r;
_45.hrProfileResultCount=rows.length;
_45.hrProfileResultSummary=buildHrProfileResultSummary(_1r,rows.length);
_45.hrProfileHasMore=_1r<rows.length;
}
for(let index=0;index<_1r;index++){
const row=rows[index];
if(!_46[index]||_46[index].id!==row.id||_41.has(row.id)){
_45['hrProfileRows['+index+']']=toHrProfileListRow(row);
}
}
return _45;
},

refreshHrProfileRows(_47,_48){


this._hrProfileLoadMoreAt=0;
const _49=this._hrProfileRawRows||[];
const _33=this.syncHrProfileSelection(applyHrProfileFilters(_49,_47));

const _45={..._33,...buildHrProfileRenderState(this._hrProfileFilteredRows)};
if(_48){
Object.assign(_45,_48,{hrProfileFilters:_47});
}else{
const _35=buildHrProfileFilterOptions(_49);
_45.hrProfileFilterOptions=decorateFilterOptions(_35,_47);
_45.hrProfileActiveFilterChips=buildActiveFilterChips(_35,_47);
}
this.setData(_45);
},

loadMoreHrProfileRows(){
const now=Date.now();
if(this._hrProfileLoadMoreAt&&now-this._hrProfileLoadMoreAt<_i)return;
if(!this.data.hrProfileHasMore)return;
const rows=this._hrProfileFilteredRows||[];
const _4a=Math.max(0,Number(this.data.hrProfileVisibleCount)||0);
const end=Math.min(rows.length,_4a+_h);
if(end<=_4a)return;
this._hrProfileLoadMoreAt=now;
const _45={
hrProfileVisibleCount:end,
hrProfileResultCount:rows.length,
hrProfileResultSummary:buildHrProfileResultSummary(end,rows.length),
hrProfileHasMore:end<rows.length
};
rows.slice(_4a,end).map(toHrProfileListRow).forEach((row,index)=>{
_45['hrProfileRows['+(_4a+index)+']']=row;
});
this.setData(_45);
},

onHrProfileFilterGroupChange(e){
const _3l=e.detail||{};
const _v=e.currentTarget&&e.currentTarget.dataset||{};
const field=String(_3l.field||_v.field||'');
if(!field|| !Array.isArray(this.data.hrProfileFilters[field])|| !Array.isArray(_3l.value))return;
const _1m=_3l.value.map(String);
const options=this.data.hrProfileFilterOptions[field];

if(Array.isArray(options)){
const _28=new Set(options.map(_10=>_10.value));
if(_1m.some(value=> !_28.has(value)))return;
}
const _47=Object.assign({},this.data.hrProfileFilters,{[field]:_1m});
if(field==='departments')applyDirectoryDepartmentFilter(_47,this.data.hrProfileFilterOptions);
this.setData({hrProfileFilters:_47});
this.refreshHrProfileRows(_47);
},

onHrProfileSearchFieldChange(e){
const options=this.data.hrProfileFilterOptions.searchFields||[];
const index=Number(e.detail.value)||0;
const _47=Object.assign({},this.data.hrProfileFilters,{
searchField:options[index]&&options[index].value||'all'
});
this.refreshHrProfileRows(_47,{hrProfileSearchFieldIndex:index});
},

onHrProfileSortChange(e){
const options=this.data.hrProfileFilterOptions.sortModes||[];
const index=Number(e.detail.value)||0;
const _47=Object.assign({},this.data.hrProfileFilters,{
sortMode:options[index]&&options[index].value||'name_asc'
});
this.refreshHrProfileRows(_47,{hrProfileSortIndex:index});
},

toggleHrProfileAdvancedFilters(){
this.setData({hrProfileAdvancedFiltersVisible:!this.data.hrProfileAdvancedFiltersVisible});
},

clearHrProfileFilterChip(e){
const _3l=e.detail||{};
const _v=e.currentTarget&&e.currentTarget.dataset||{};
const category=String(_3l.category||_v.category||'');
const value=String(_3l.value||_v.value||'');
const current=this.data.hrProfileFilters[category];
if(!Array.isArray(current))return;
const _47=Object.assign({},this.data.hrProfileFilters,{
[category]:current.filter((_10)=>String(_10)!==value)
});
if(category==='departments')applyDirectoryDepartmentFilter(_47,this.data.hrProfileFilterOptions);
this.setData({hrProfileFilters:_47});
this.refreshHrProfileRows(_47);
},

onHrProfileKeywordInput(e){
if(!this._pageVisible|| !this.data.hasPermission||this.data.activeTab!=='hrInfo'||this.data.hrInfoMode!=='profiles')return;
const keyword=e.detail.value;
if(keyword===this.data.hrProfileFilters.keyword)return;

this.refreshHrProfileRows({...this.data.hrProfileFilters,keyword},{});
},

resetHrProfileFilters(){
const _47=emptyHrProfileFilters();
this.setData({
hrProfileFilters:_47,
hrProfileSearchFieldIndex:0,
hrProfileSortIndex:0
});
this.refreshHrProfileRows(_47);
},

exportHrProfiles(){
const rows=this._hrProfileFilteredRows||this.data.hrProfileRows||[];
if(!rows.length){
showShortToast(_2.copy_e59729af18);
return;
}

const fields=this.data.hrProfileFields||[];
const _4b=[
{key:'name',label:_2.copy_3c946202ff,groupLabel:_2.copy_142861823e,source:'name',checked:true},
{key:'studentId',label:_2.copy_cbb853db1b,groupLabel:_2.copy_142861823e,source:'studentId',checked:true},
{key:'membershipStatus',label:_2.hrExportMembershipStatus,groupLabel:_2.copy_142861823e,source:'membershipStatusText',checked:true},
{key:'joinedAt',label:_2.hrExportJoinedAt,groupLabel:_2.copy_142861823e,source:'joinedAtText',checked:true},
{key:'leftAt',label:_2.hrExportLeftAt,groupLabel:_2.copy_142861823e,source:'leftAtText',checked:true},
{key:'assignmentNature',label:_2.hrAssignmentNature,groupLabel:_2.copy_79a04f117c,source:'assignmentNatures',checked:true},
{key:'department',label:_2.copy_cb8ac66b1a,groupLabel:_2.copy_79a04f117c,source:'department',checked:true},
{key:'identity',label:_2.copy_e69d9e7df1,groupLabel:_2.copy_79a04f117c,source:'identity',checked:true},
{key:'workGroup',label:_2.copy_6cc69fb176,groupLabel:_2.copy_79a04f117c,source:'workGroup',checked:true},
{key:'wxBindStatus',label:_2.copy_f93247534b,groupLabel:_2.copy_142861823e,source:'wxBindStatus',checked:true},
{key:'auditStatus',label:_2.copy_e3070392e0,groupLabel:_2.copy_142861823e,source:'auditStatus',checked:true},
{key:'selfSubmittedAt',label:_8.hrProfileSelfSubmittedAt,groupLabel:_2.copy_142861823e,source:'selfSubmittedAtText',checked:true},
{key:'maintainedAt',label:_8.hrProfileMaintainedAt,groupLabel:_2.copy_142861823e,source:'maintainedAtText',checked:true},
{key:'maintainedBy',label:_8.hrProfileMaintainedBy,groupLabel:_2.copy_142861823e,source:'maintainedByName',checked:true},
{key:'lastChangedAt',label:_8.hrProfileLastChangedAt,groupLabel:_2.copy_142861823e,source:'lastChangedAtText',checked:true}
];
const _4c={};
for(let rowIndex=0;rowIndex<rows.length;rowIndex+=1){
const _4d=rows[rowIndex].pendingValues||{};
for(let fieldIndex=0;fieldIndex<fields.length;fieldIndex+=1){
const _39=fields[fieldIndex].id;
if(_4d[_39]!==undefined&&String(_4d[_39]).trim()){
_4c[_39]=true;
}
}
}
for(let fieldIndex=0;fieldIndex<fields.length;fieldIndex+=1){
const field=fields[fieldIndex];
_4b.push({
key:'profile_'+fieldIndex,
label:field.label,
groupLabel:_2.copy_9ec66981b8,
source:'profile',
fieldId:field.id,
fieldType:field.type,
checked:true
});
if(_4c[field.id]){
_4b.push({
key:'pending_'+fieldIndex,
label:field.label+_2.copy_5951b5b0a2,
groupLabel:_2.copy_ddb6dca5b6,
source:'pending',
fieldId:field.id,
fieldType:field.type,
checked:true
});
}
}

this.setData({
hrProfileExportVisible:true,
hrProfileExportColumns:_4b,
hrProfileExportSelectedCount:_4b.length,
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
const _4e=e.detail.value||[];
const _4f={};
for(let index=0;index<_4e.length;index+=1){
_4f[_4e[index]]=true;
}
const _4b=(this.data.hrProfileExportColumns||[]).map((_4g)=>
Object.assign({},_4g,{checked:!!_4f[_4g.key]})
);
this.setData({
hrProfileExportColumns:_4b,
hrProfileExportSelectedCount:_4e.length
});
},

selectAllHrProfileExportColumns(){
const _4b=(this.data.hrProfileExportColumns||[]).map((_4g)=>
Object.assign({},_4g,{checked:true})
);
this.setData({
hrProfileExportColumns:_4b,
hrProfileExportSelectedCount:_4b.length
});
},

clearHrProfileExportColumns(){
const _4b=(this.data.hrProfileExportColumns||[]).map((_4g)=>
Object.assign({},_4g,{checked:false})
);
this.setData({
hrProfileExportColumns:_4b,
hrProfileExportSelectedCount:0
});
},

onHrProfileExportFormatChange(e){
const format=String(e.currentTarget.dataset.format||'');
if(format!=='xlsx'&&format!=='csv')return;
this.setData({hrProfileExportFormat:format});
},

confirmHrProfileExport(){
const _4b=(this.data.hrProfileExportColumns||[]).filter((_4g)=>_4g.checked);
if(!_4b.length){
showShortToast(_2.copy_37795f5bde);
return;
}
const headers=_4b.map((_4g)=>({key:_4g.key,label:_4g.label}));
const rows=(this._hrProfileFilteredRows||this.data.hrProfileRows||[]).map((_10)=>{
const _4h={};
for(let index=0;index<_4b.length;index+=1){
const _4g=_4b[index];
const _4i=_10.currentValues||{};
const _4d=_10.pendingValues||{};
if(_4g.source==='profile'){
const value=_4i[_4g.fieldId]||'';
_4h[_4g.key]=_4g.fieldType==='datetime'?formatDateTimeText(value):value;
}else if(_4g.source==='pending'){
const value=_4d[_4g.fieldId]||'';
_4h[_4g.key]=_4g.fieldType==='datetime'?formatDateTimeText(value):value;
}else if(_4g.source==='wxBindStatus'){
const _4j={
bound:_2.copy_171e9799a7,
pending_activation:_2.copy_1ceaebed03,
unbound:_2.copy_ba9b0425fd
};
_4h[_4g.key]=_4j[_10.wxBindStatus]||_2.copy_1ceaebed03;
}else if(_4g.source==='auditStatus'){
_4h[_4g.key]=_10.auditStatusText||'';
}else if(_4g.source==='assignmentNatures'){
const _4k={staff:_2.hrNatureStaff,liaison:_2.hrNatureLiaison,other:_2.hrNatureOther};
_4h[_4g.key]=[...new Set((_10.assignments||[]).map(_1t=>
_1t.assignmentNatureLabel||_4k[_1t.assignmentNature]||'').filter(Boolean))].join('、');
}else{
_4h[_4g.key]=_10[_4g.source]||'';
}
}
return _4h;
});
this.exportHrProfileFile(headers,rows,this.data.hrProfileExportFormat||'xlsx');
},

async exportHrProfileFile(headers,rows,format){
const _4l=this.data.currentOrganizationName||_2.copy_2b8b8bf904;
const _4m=_4l+_2.copy_e39c036ae6;
this.setLoading('exportHrProfiles',true);
try{
const _r=await this.callCloud('buildTableFile',{
format,
headers,
rows,
sheetName:_2.copy_64dc3d4fff
});
if(!_r||_r.status!=='success'|| !_r.fileBase64){
showShortToast((_r&&_r.message)||_2.copy_2b61466286);
return;
}
this.setData({hrProfileExportVisible:false});
await saveAndShareFile(_r.fileBase64,_4m,_r.extension||format);
}catch(error){
showShortToast(_2.copy_2b61466286);
}finally{
this.setLoading('exportHrProfiles',false);
}
},

async openHrPersonDetail(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const _4n=this.data.canReadAuthGovernance;
if(!hrId)return _1('changed');
if(!this.data.canBrowseHrInfo&& !_4n)return _1('forbidden');
const _4o=Number(this._hrPersonDetailRequestId||0)+1;
this._hrPersonDetailRequestId=_4o;
this._correctionTarget=null;
this._hrDetailScrollTop=0;
const _2i=this.getHrGovernanceRow(hrId);
const _4p=_2i&&_2i.accountOperations;
const _4q=_4p&&_4p.revokePassphrase===true&& !_4p.read&& !_4p.resetPassphrase&& !_4p.revokeSession
&&_2i.membershipStatus==='active'&&_2i.personId&&_2i.accountId
&&_2i.auth&&typeof _2i.auth.hasPassphrase==='boolean';
const _4r=_4q?{
personId:_2i.personId,accountOperations:_4p,passphraseSet:_2i.auth.hasPassphrase,sessions:[],devices:[]
}:null;
if(this.data.membershipAssignmentFormVisible)_f.beginRequest(this,'assignmentNature');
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
if(!_2i)return;
const _4s=_2i.membershipStatus==='left';
this.setData({
showHrPersonDetail:true,
detailHrId:hrId,
detailHrGovernance:_2i,
detailHrSecurity:_4r,
detailHrProfile:{name:_2i.name||'',studentId:_2i.studentId||''},
detailHrValues:{_name:_2i.name||'',_studentId:_2i.studentId||''},
detailHrMembershipStatus:_4s?'left':'active',
detailHrReadOnly:_4s,
detailHrJoinedAtText:formatDetailTime(_2i.joinedAt,{reviewStatus:_2i.joinedAtReviewStatus}),
detailHrLeftAtText:formatDetailTime(_2i.leftAt,{reviewStatus:_2i.leftAtReviewStatus}),
detailHrTemplate:null,
detailHrHistoricalFields:[],
detailHrReviewHistory:[],
detailHrHasPending:false,
detailHrAuditStatus:'',
detailHrAuditStatusText:'',
loadingDetailHr:false
});
if(!_4s&&this.canLoadHrAccountSecurity(_2i)){
this.loadDetailHrSecurity(_2i.personId,_4o);
}
return;
}


const _4t=[];
if(!this.data.authorizationEnforced&&(!this.data.departmentList|| !this.data.departmentList.length)){
_4t.push(this._ensureDepartmentsLoaded());
}
if(!this.data.authorizationEnforced&&(!this.data.identityList|| !this.data.identityList.length)){
_4t.push(this._ensureIdentitiesLoaded());
}
if(!this.data.authorizationEnforced&&(!this.data.workGroupList|| !this.data.workGroupList.length)){
_4t.push(this._ensureWorkGroupsLoaded());
}
if(_4t.length){
await Promise.all(_4t);
}
if(this._hrPersonDetailRequestId!==_4o)return;

this.setData({
showHrPersonDetail:true,
detailHrId:hrId,
detailHrGovernance:_2i,
detailHrSecurity:_4r,
loadingDetailHr:true
});
if(_2i&&_2i.membershipStatus!=='left'&&this.canLoadHrAccountSecurity(_2i)){
this.loadDetailHrSecurity(_2i.personId,_4o);
}
try{
const _r=await this.callCloud('getHrPersonDetail',{hrId});
if(this._hrPersonDetailRequestId!==_4o
||String(this.data.detailHrId||'')!==hrId
|| !this.data.showHrPersonDetail)return;
if(_r.status!=='success'){
appToast.showToast({title:_r.message||_2.copy_e52119b17e,icon:'none'});
this.setData({showHrPersonDetail:false,loadingDetailHr:false});
return;
}
const _4u={};
const _4v=_r.profile||{};
if(_4v.name)_4u._name=_4v.name;
if(_4v.studentId)_4u._studentId=_4v.studentId;
if(_r.values){
Object.keys(_r.values).forEach(k=>{_4u[k]=_r.values[k];});
}
const detailHrTemplate=_r.template?{
..._r.template,
fields:Array.isArray(_r.template.fields)
?_r.template.fields.map((f)=>{
const field={
id:f.id||'',
writable:this.data.authorizationEnforced?(_r.writableFieldIds||[]).includes(f.id):this.data.canManageHrPeople,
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
const _4d=_r.pendingValues||{};
const fields=detailHrTemplate&&detailHrTemplate.fields||[];
const _4w=new Map(fields.map(field=>[field.id,field.type]));
const _4x=_e.buildProfileComparisonRows(
fields,
_4u,
_4d,
this.data.localeCopy.hrProfileNoValue
).map((row)=>Object.assign({},row,{
effectiveValue:formatProfileComparisonValue(_4w.get(row.id),row.effectiveValue),
pendingValue:formatProfileComparisonValue(_4w.get(row.id),row.pendingValue)
}));


const detailFieldValues={};
const detailFieldDates={};
const detailFieldDateTexts={};
const detailFieldDateTimes={};
if(detailHrTemplate&&detailHrTemplate.fields.length){
detailHrTemplate.fields.forEach((field)=>{
if(field.type==='sequence'){
const options=Array.isArray(field.options)?field.options:[];
const current=_4u[field.id]==null?'':String(_4u[field.id]);
let _4y=0;
for(let i=0;i<options.length;i+=1){
if(String(options[i])===current){_4y=i;break;}
}
detailFieldValues[field.id]=_4y;
}else if(field.type==='date'){
detailFieldDates[field.id]=toDatePickerValue(_4u[field.id]);
detailFieldDateTexts[field.id]=formatDateTextOnly(_4u[field.id]||'');
}else if(field.type==='datetime'){

const _4z=normalizeDateTimeInstant(_4u[field.id]);
detailFieldDateTimes[field.id]={
date:formatDateTimePickerDate(_4z),
time:formatDateTimePickerTime(_4z),
text:formatDateTimeText(_4z)
};
}
});
}
this.setData({
detailHrProfile:_4v,
detailWritableFieldIds:Array.isArray(_r.writableFieldIds)?_r.writableFieldIds:[],
detailCanManagePeople:this.data.authorizationEnforced?(_r.writableFieldIds||[]).length>0:this.data.canManageHrPeople,
detailCanReviewProfiles:this.data.authorizationEnforced?_r.canReviewProfiles===true:this.data.canReviewHrProfile,
detailHrMembershipStatus:_r.membershipStatus||_4v.membershipStatus||'active',
detailHrReadOnly:(_r.membershipStatus||_4v.membershipStatus)==='left',
detailHrJoinedAtText:formatDetailTime(_r.joinedAt||_4v.joinedAt,{
reviewStatus:_r.joinedAt?_r.joinedAtReviewStatus:_4v.joinedAtReviewStatus
}),
detailHrLeftAtText:formatDetailTime(_r.leftAt||_4v.leftAt,{
reviewStatus:_r.leftAt?_r.leftAtReviewStatus:_4v.leftAtReviewStatus
}),
detailHrTemplate,
detailHrHistoricalFields:[],
detailHrReviewHistory:buildProfileReviewHistory(_r.reviewHistory),
detailHrValues:_4u,
detailFieldValues,
detailFieldDates,
detailFieldDateTexts,
detailFieldDateTimes,
detailHrPendingValues:_4d,
detailHrComparisonRows:_4x,
detailHrAuditStatus:_d.getHrProfileReviewStatus(_r),
detailHrAuditStatusText:describeProfile(_r,homeCopy).statusText,
detailHrRejectionReason:_r.rejectionReason||'',
detailHrSelfSubmittedText:formatDetailTime(_r.selfSubmittedAt,{
reviewStatus:_r.selfSubmittedAtReviewStatus
}),

detailHrMaintainedText:[
formatDetailTime(_r.maintainedAt,{reviewStatus:_r.maintainedAtReviewStatus}),
String(_r.maintainedByName||'')
].filter(Boolean).join(' · '),
detailHrLastChangedText:formatDetailTime(_r.lastChangedAt,{
reviewStatus:_r.lastChangedAtReviewStatus
}),
detailHrHasPending:!!_r.hasPending,
loadingDetailHr:false
});
let _50=_4v.personId||'';
if(!_50){
const rows=this.data.hrProfileRows||[];
for(let i=0;i<rows.length;i+=1){
if(rows[i].id===this.data.detailHrId){_50=rows[i].personId||'';break;}
}
}
if(this.data.isSuperAdmin&&_50)this.loadPersonOrgProfiles(_50);
await this.loadPersonIdentities(hrId,_4o);
}catch(err){
if(this._hrPersonDetailRequestId!==_4o
||String(this.data.detailHrId||'')!==hrId)return;
appToast.showToast({title:_2.copy_94b36657df,icon:'none'});
this.setData({showHrPersonDetail:false,loadingDetailHr:false});
}
},

async loadPersonIdentities(hrId,_4o){
const _51=String(hrId||this.data.detailHrId||'');
const _52=Number(_4o||this._hrPersonDetailRequestId||0);
if(!_51|| !this.data.showHrPersonDetail)return;
try{
const _r=await this.callCloud('listPersonIdentities',{
hrId:_51
});
if(Number(this._hrPersonDetailRequestId||0)!==_52
||String(this.data.detailHrId||'')!==_51
|| !this.data.showHrPersonDetail)return;
if(_r.status!=='success'){
appToast.showToast({title:_r.message||_2.copy_c24b3e04d9,icon:'none'});
return;
}
const _53=_e.normalizeAssignments(
_r.organizations||[],this.data.localeCopy.hrNoPosition,
this.data.authorizationEnforced,_r.person&&_r.person.name
);
const _1d=this.data.membershipAssignmentForm;
const _2c=this.data.membershipAssignmentFormVisible
?assignmentEditorChoices(this.data,_53.find(row=>row.organizationId===_1d.organizationId),_1d):{};
this.setData({
..._2c,
personIdentityOrganizations:_53,
globalAdminIdentities:_r.globalAdminIdentities||[],
identityManagementOrganizationId:_r.managementOrganizationId||'',
canAddGlobalSuperAdmin:_r.canAddGlobalSuperAdmin===true
});
}catch(error){
if(Number(this._hrPersonDetailRequestId||0)!==_52
||String(this.data.detailHrId||'')!==_51
|| !this.data.showHrPersonDetail)return;
appToast.showToast({title:_2.copy_c24b3e04d9,icon:'none'});
}
},

async loadMembershipAssignments(hrId){
return this.loadPersonIdentities(hrId);
},

startCreateMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const _54=Number(e&&e.currentTarget&&e.currentTarget.dataset.orgIndex);
const _1w=(this.data.personIdentityOrganizations||[])[Number.isFinite(_54)?_54:0];
if(!_1w|| !_1w.canEditAssignments|| !_1w.canAddAssignment)return _1('changed');
if(this.data.savingDetailHr||this.data.assignmentNatureBusy)return;
this._assignmentReturnTop=this._hrDetailScrollTop||0;
this.setData({
membershipAssignmentFormVisible:true,
...assignmentEditorChoices(this.data,_1w,{
id:'',assignmentKind:'',departmentId:'',identityId:'',workGroupId:'',
organizationId:_1w.organizationId,hrId:_1w.hrId
})
},()=>{this._scrollHrDetailTo('hr-assignment-editor');this.loadAssignmentNaturePermission();});
},

editMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const _54=Number(e.currentTarget.dataset.orgIndex);
const _55=Number(e.currentTarget.dataset.assignmentIndex);
const _1w=(this.data.personIdentityOrganizations||[])[_54];
const _10=_1w&&(_1w.assignments||[])[_55];
if(!_1w|| !_1w.canEditAssignments|| !_10|| !_10.canEdit)return _1('changed');
if(this.data.savingDetailHr||this.data.assignmentNatureBusy)return;
this._assignmentReturnTop=this._hrDetailScrollTop||0;
this.setData({
membershipAssignmentFormVisible:true,
...assignmentEditorChoices(this.data,_1w,{
..._10,writable:assignmentFields(_10,this.data.authorizationEnforced),
identityId:_10.identityCategoryId||_10.identityId||'',
identity:_10.identityCategoryName||_10.identity||'',
organizationId:_1w.organizationId,hrId:_1w.hrId
})
},()=>{this._scrollHrDetailTo('hr-assignment-editor');this.loadAssignmentNaturePermission();});
},

async loadAssignmentNaturePermission(){
const request=_f.beginRequest(this,'assignmentNature');
this.setData({assignmentNatureCanCreate:false,assignmentNatureEditing:false,assignmentNatureName:'',assignmentNatureSavedId:'',assignmentNatureBusy:false,assignmentNatureNotice:''});
if(String(this.data.membershipAssignmentForm.organizationId)!==_f.getSnapshot().orgId)return;
const _1d=this.data.membershipAssignmentForm;
if(_1d.id&&(!_1d.writable.nature||(_1d.identityId&& !_1d.writable.identity)))return;
try{
const _r=await this.callCloud('listAssignmentNatures',{});
if(_f.isRequestCurrent(this,request)&&this.data.membershipAssignmentFormVisible)this.setData({assignmentNatureCanCreate:_r.status==='success'&&_r.canCreate===true});
}catch(_){}
},

editInlineAssignmentNature(){
if(!this.data.assignmentNatureCanCreate||this.data.assignmentNatureBusy)return;
this.setData({assignmentNatureEditing:!this.data.assignmentNatureEditing,assignmentNatureName:'',assignmentNatureNotice:'',assignmentNatureSavedId:''});
},

inputInlineAssignmentNature(e){if(this.data.membershipAssignmentFormVisible&&this.data.assignmentNatureEditing&& !this.data.assignmentNatureBusy&& !this.data.assignmentNatureSavedId)this.setData({assignmentNatureName:e.detail.value});},

async saveInlineAssignmentNature(){
if(this.data.assignmentNatureBusy|| !this.data.membershipAssignmentFormVisible)return;
const _1d=this.data.membershipAssignmentForm;
if(String(_1d.organizationId)!==_f.getSnapshot().orgId)return;
if(!this.data.assignmentNatureCanCreate)return _1('forbidden');
if(!String(this.data.assignmentNatureName||'').trim())return _1('natureName');
const request=_f.beginRequest(this,'assignmentNature');
const current=()=>_f.isRequestCurrent(this,request)&&this.data.membershipAssignmentFormVisible;
this.setData({assignmentNatureBusy:true,assignmentNatureNotice:''});
try{
let id=this.data.assignmentNatureSavedId;
if(!id){
const _56=await this.callCloud('saveAssignmentNature',{name:this.data.assignmentNatureName.trim()});
if(!current())return;
if(_56.status!=='success'|| !_56.nature|| !_56.nature.id)throw _56;
id=_56.nature.id;
this.setData({assignmentNatureSavedId:id});
}
const _57=await this.callCloud('listPersonIdentities',{hrId:_1d.hrId||this.data.detailHrId});
if(!current())return;
if(_57.status!=='success')throw _57;
const _1w=(_57.organizations||[]).find(_10=>_10.organizationId===_1d.organizationId);
const _24=_1w&&_1w.dictionaries&&_1w.dictionaries.assignmentNatures||[];
const index=_24.findIndex(_10=>_10.id===id);
if(index<0)throw createLocalError(_8.chooseAssignmentNature);
this.setData({
...assignmentEditorChoices(this.data,_1w,{
...this.data.membershipAssignmentForm,assignmentKind:id,identityId:'',identity:''
}),
personIdentityOrganizations:(this.data.personIdentityOrganizations||[]).map(_10=>_10.organizationId===_1d.organizationId?Object.assign({},_10,{dictionaries:_1w.dictionaries}):_10),
assignmentNatureEditing:false,assignmentNatureSavedId:'',assignmentNatureName:''});
}catch(error){if(current())this.setData({assignmentNatureNotice:getErrorText(error,_2.copy_215e3c57da)});}
finally{if(current())this.setData({assignmentNatureBusy:false});}
},

onHrMemberBodyScroll(e){
this._hrDetailScrollTop=Math.max(0,Number(e.detail.scrollTop)||0);
},

cancelMembershipAssignmentEdit(){
if(this.data.assignmentNatureBusy|| !this.data.membershipAssignmentFormVisible)return;
_f.beginRequest(this,'assignmentNature');
const top=this._assignmentReturnTop||0;
const _58=this.data.dialogFieldScroll||{};
this.setData({
dialogFieldScroll:{..._58,member:_58.member===top?top+0.1:top},
membershipAssignmentFormVisible:false,
assignmentNatureEditing:false,assignmentNatureCanCreate:false,assignmentNatureSavedId:'',
membershipAssignmentForm:{},
assignmentDepartmentOptions:[],
assignmentIdentityOptions:[],
assignmentWorkGroupOptions:[],
detailScrollTarget:''
});
},

_scrollHrDetailTo(_t){
const _59=this.data.assignmentPickerSession;
this.setData({detailScrollTarget:''},()=>{
wx.nextTick(()=>{
if(this.data.membershipAssignmentFormVisible&&this.data.assignmentPickerSession===_59)this.setData({detailScrollTarget:_t});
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
const _1d=this.data.membershipAssignmentForm;
if(_1d.id&& !_1d.writable.nature)return _1('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _5a=(this.data.assignmentKindValues||[])[index];
if(!_5a||_5a===_1d.assignmentKind)return;
const _1w=(this.data.personIdentityOrganizations||[]).find(_10=>_10.organizationId===_1d.organizationId);
const{options,index:selected,notice,placeholder}=assignmentIdentityChoices(_1w,_5a,_1d.identityId);
if(_1d.id&&selected<0&&_1d.identityId&& !_1d.writable.identity)return _1('forbidden');
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
'membershipAssignmentForm.assignmentKindIndex':index,
'membershipAssignmentForm.assignmentKind':_5a,
'membershipAssignmentForm.identityId':selected<0?'':_1d.identityId,
'membershipAssignmentForm.identity':selected<0?'':_1d.identity,
assignmentIdentityOptions:options,assignmentIdentityIndex:Math.max(0,selected),
'membershipAssignmentForm.identityPlaceholder':placeholder,
'membershipAssignmentForm.identityNotice':notice
});
},

onMembershipAssignmentDepartmentChange(e){
if(this.data.detailHrReadOnly)return;
const _1d=this.data.membershipAssignmentForm;
if(_1d.id&& !_1d.writable.department)return _1('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _5b=(this.data.assignmentDepartmentOptions||[])[index];
if(!_5b||String(_5b.id)===String(_1d.departmentId))return;
const _1w=(this.data.personIdentityOrganizations||[]).find((_10)=>(
String(_10.organizationId)===String(this.data.membershipAssignmentForm.organizationId)
));
const _5c=assignmentWorkGroupChoices(_1w,_5b.id);
if(_1d.id&&_1d.workGroupId&& !_1d.writable.workGroup)return _1('forbidden');
this.setData({
assignmentDepartmentIndex:index,
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentWorkGroupIndex:0,
assignmentWorkGroupOptions:_5c,
'membershipAssignmentForm.departmentId':_5b.id||'',
'membershipAssignmentForm.department':_5b.name||'',
'membershipAssignmentForm.workGroupNotice':'',
'membershipAssignmentForm.workGroupId':'',
'membershipAssignmentForm.workGroup':''
});
},

onMembershipAssignmentIdentityChange(e){
if(this.data.detailHrReadOnly)return;
const _1d=this.data.membershipAssignmentForm;
if(_1d.id&& !_1d.writable.identity)return _1('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _25=(this.data.assignmentIdentityOptions||[])[index];
if(!_25||_25.id===_1d.identityId)return;
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentIdentityIndex:index,
'membershipAssignmentForm.identityNotice':'',
'membershipAssignmentForm.identityId':_25.id||'',
'membershipAssignmentForm.identity':_25.name||''
});
},

onMembershipAssignmentWorkGroupChange(e){
if(this.data.detailHrReadOnly)return;
const _1d=this.data.membershipAssignmentForm;
if(_1d.id&& !_1d.writable.workGroup)return _1('forbidden');
const index=assignmentPickerIndex(this.data,e);
const _5d=(this.data.assignmentWorkGroupOptions||[])[index];
if(!_5d|| !_1d.workGroupNotice&&_5d.id===_1d.workGroupId)return;
this.setData({
assignmentPickerSession:this.data.assignmentPickerSession+1,
assignmentWorkGroupIndex:index,
'membershipAssignmentForm.workGroupNotice':'',
'membershipAssignmentForm.workGroupId':_5d.id||'',
'membershipAssignmentForm.workGroup':_5d.name||''
});
},

async saveMembershipAssignment(){
if(this.data.detailHrReadOnly)return _1('unavailable');
if(!this.data.membershipAssignmentFormVisible||(this.data.loadingMap||{}).saveMembershipAssignment
||this.data.assignmentNatureBusy||this.data.assignmentNatureEditing)return;
const _1d=this.data.membershipAssignmentForm||{};
const _t=assignmentTarget(this.data,_1d.organizationId,_1d.id);
if(!_t|| !(_1d.id?_t.canEdit:_t.canAddAssignment))return _1('changed');
if(_1d.id){
const fields=assignmentFields(_t,this.data.authorizationEnforced);
if((!fields.nature&&_1d.assignmentKind!==_t.assignmentKind)
||(!fields.department&&_1d.departmentId!==_t.departmentId)
||(!fields.identity&&_1d.identityId!==(_t.identityCategoryId||_t.identityId||''))
||(!fields.workGroup&&(_1d.workGroupId||'')!==(_t.workGroupId||'')))return _1('forbidden');
}
const _1w=(this.data.personIdentityOrganizations||[]).find(row=>row.organizationId===_1d.organizationId);
if(!this.data.showHrPersonDetail|| !_1w
||String(_1w.hrId||this.data.detailHrId)!==String(_1d.hrId||this.data.detailHrId))return _1('changed');
if(assignmentGroupMoved(_1w,_1d)&&(!_1d.id||assignmentFields(_t,this.data.authorizationEnforced).workGroup))return _1('changed');
const _5e=assignmentIdentityChoices(_1w,_1d.assignmentKind,_1d.identityId).notice
||(!_1d.departmentId&& !_1d.identityId?_2.copy_2550a901e4
:!_1d.departmentId?_3.copy_eada426deb:!_1d.identityId?_3.copy_d1856227b6:'');
if(_5e){
appToast.showModal({content:_5e,showCancel:false});
return;
}
const _59=this.data.assignmentPickerSession;
const _5f=this._hrPersonDetailRequestId;
const hrId=this.data.detailHrId;
const sameDetail=()=>this.data.showHrPersonDetail&&this.data.detailHrId===hrId&&this._hrPersonDetailRequestId===_5f;
this.setLoading('saveMembershipAssignment',true);
try{
const _r=await this.callCloud('saveMembershipAssignment',{
id:_1d.id||'',
assignmentKind:_1d.assignmentKind||'',
departmentId:_1d.departmentId,
identityId:_1d.identityId,
workGroupId:_1d.workGroupId||'',
hrId:_1d.hrId||this.data.detailHrId,
organizationId:_1d.organizationId
});
if(_r.status!=='success'){
appToast.showToast({title:_r.message||_2.copy_215e3c57da,icon:'none'});
return;
}

if(sameDetail()){
if(this.data.membershipAssignmentFormVisible&&_59===this.data.assignmentPickerSession)this.cancelMembershipAssignmentEdit();
await this.loadPersonIdentities(hrId,_5f);
}
this.loadHrProfileAdminData();
appToast.showToast({title:_2.copy_735e0a8bcf,icon:'success'});
}catch(error){
appToast.showToast({title:_2.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('saveMembershipAssignment',false);
}
},

deleteMembershipAssignment(e){
if(this.data.detailHrReadOnly)return;
const id=String(e.currentTarget.dataset.id||'');
const organizationId=String(e.currentTarget.dataset.organizationId||'');
const _t=id&&assignmentTarget(this.data,organizationId,id);
if(!_t|| !_t.canDelete)return _1('changed');
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:_2.copy_bc04d9e2e3,
identityActionConfirmText:_2.copy_3e8d61586a,
identityActionConfirmAction:{type:'deleteAssignment',id,organizationId}
});
},

async addPersonAdminIdentity(e){
if(this.data.detailHrReadOnly)return;
const _54=Number(e.currentTarget.dataset.orgIndex);
const _1w=(this.data.personIdentityOrganizations||[])[_54];
if(!_1w|| !_1w.canAddAdmin)return _1('changed');
await this._savePersonAdminIdentity({
organizationId:_1w.organizationId,
hrId:_1w.hrId,
adminLevel:'admin'
});
},

addPersonSuperAdmin(){
if(this.data.detailHrReadOnly)return;
const _1w=(this.data.personIdentityOrganizations||[])[0];
if(!_1w|| !this.data.canAddGlobalSuperAdmin|| !this.data.identityManagementOrganizationId)return _1('forbidden');
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:_2.copy_8ca66f00b4,
identityActionConfirmText:_2.copy_6dbeb580ce,
identityActionConfirmAction:{
type:'addSuperAdmin',
organizationId:this.data.identityManagementOrganizationId,
hrId:_1w.hrId
}
});
},

removePersonAdminIdentity(e){
if(this.data.detailHrReadOnly)return;
const id=String(e.currentTarget.dataset.id||'');
const organizationId=String(e.currentTarget.dataset.organizationId||'');
const _5g=String(e.currentTarget.dataset.level||'admin');
if(!id)return;
this.setData({
identityActionConfirmVisible:true,
identityActionConfirmTitle:_5g==='super_admin'?_2.copy_564cc6648b:_2.copy_8da6e35182,
identityActionConfirmText:_2.copy_860f24df0a,
identityActionConfirmAction:{type:'deleteAdmin',id,organizationId}
});
},

async _savePersonAdminIdentity(_u){
if(this.data.detailHrReadOnly)return _1('unavailable');
this.setLoading('savePersonAdminIdentity',true);
try{
const _4v=this.data.detailHrProfile||{};
const _r=await this.callCloud('saveAdmin',{
organizationId:_u.organizationId,
hrId:_u.hrId,
name:_4v.name||'',
studentId:_4v.studentId||'',
adminLevel:_u.adminLevel
});
if(_r.status!=='success'){
appToast.showToast({title:_r.message||_2.copy_215e3c57da,icon:'none'});
return;
}
await this.loadPersonIdentities();
appToast.showToast({title:_2.copy_0a6ad98837,icon:'success'});
}catch(error){
appToast.showToast({title:_2.copy_215e3c57da,icon:'none'});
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
if(this.data.detailHrReadOnly)return _1('unavailable');
this.closeIdentityActionConfirm();
if(action.type==='deleteAssignment'){
const _t=action.id&&assignmentTarget(this.data,action.organizationId,action.id);
if(!_t|| !_t.canDelete)return _1('changed');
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
const _r=action.type==='deleteAssignment'
?await this.callCloud('deleteMembershipAssignment',{
id:action.id,
organizationId:action.organizationId
})
:await this.callCloud('deleteAdmin',{
id:action.id,
organizationId:action.organizationId
});
if(_r.status!=='success'){
appToast.showToast({title:_r.message||_2.copy_076bb5d383,icon:'none'});
return;
}
await this.loadPersonIdentities();
this.loadHrProfileAdminData();
appToast.showToast({title:_2.copy_5398fec054,icon:'success'});
}catch(error){
appToast.showToast({title:_2.copy_076bb5d383,icon:'none'});
}
},

closeHrPersonDetail(){
if(this.data.assignmentNatureBusy)return;
if(this.releaseMemberDetailInput)this.releaseMemberDetailInput();
_f.beginRequest(this,'assignmentNature');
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
if(!this.data.canGlobalAccountManage||this.data.detailHrReadOnly)return _1('forbidden');
if(staleMemberField(this,e))return;
const field=String(e.currentTarget.dataset.field||'');
this.setData({['detailHrValues.'+field]:e.detail.value});
},

onDetailProfileFieldInput(e){
if(staleMemberField(this,e))return;
if(this.data.detailHrReadOnly)return _1('unavailable');
const field=String(e.currentTarget.dataset.field||'');
const _5h=this.data.authorizationEnforced
?this.data.detailCanManagePeople&&(this.data.detailWritableFieldIds||[]).includes(field)
:this.data.canManageHrPeople;
if(!_5h)return _1('forbidden');
let value=e.detail.value;



const _2z=this.data.detailHrTemplate;
let _5i= -1;
let _5j=false;
let _5k=false;
if(_2z&&_2z.fields){
const _5l=_2z.fields.find(function(f){return String(f.id)===field;});
if(_5l&&_5l.type==='sequence'&&Array.isArray(_5l.options)){
const idx=Number(value);
if(!isNaN(idx)&&idx>=0&&idx<_5l.options.length){
value=_5l.options[idx];
_5i=idx;
}
}
if(_5l&&_5l.type==='date'){
_5j=true;
}
if(_5l&&_5l.type==='datetime'){
_5k=true;
}
}

const _45={['detailHrValues.'+field]:value};
if(_5i>=0){
_45['detailFieldValues.'+field]=_5i;
}
if(_5j){
_45['detailFieldDates.'+field]=toDatePickerValue(value);
_45['detailFieldDateTexts.'+field]=formatDateTextOnly(value);
}
if(_5k){

const _5m=String(e.currentTarget.dataset.part||'');
const current=this.data.detailFieldDateTimes&&this.data.detailFieldDateTimes[field]||{};
const _5n=_5m==='date'?value:(current.date||'');
const _5o=_5m==='time'?value:(current.time||'00:00');

if(current.date===_5n&&current.time===_5o)return;
const _4z=_5n?pickerToUtcIso(_5n,_5o||'00:00'):'';
_45['detailFieldDateTimes.'+field]={
date:_5n,
time:_5o||'00:00',
text:_4z?formatDateTimeText(_4z):''
};
_45['detailHrValues.'+field]=_4z||this.data.detailHrValues[field]||'';
}
this.setData(_45);
},

async saveHrPersonDetail(){
if(this.data.membershipAssignmentFormVisible||this.data.personCorrectionVisible||this.data.showHrPersonDetail===false)return;
if(this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible)return;
if(this.data.savingDetailHr||this.data.authActionLoadingKey||this.data.authMemberConfirmVisible)return;
if(this.data.detailHrReadOnly)return _1('unavailable');
if(!(this.data.authorizationEnforced?this.data.detailCanManagePeople:this.data.canManageHrPeople))return _1('forbidden');
if(this.data.showDetailPassphraseForm&&this.data.detailHrPassphraseInput){
return this.showMemberPassphraseNotice(_5.passphraseDraftHelp,_5.passphraseDraftTitle);
}
const _4u=this.data.detailHrValues||{};
const hrId=this.data.detailHrId;
if(!hrId)return _1('unavailable');

const name=(_4u._name||'').trim();
const studentId=(_4u._studentId||'').trim();

if(!this.data.authorizationEnforced&&(!name|| !studentId)){
appToast.showToast({title:_2.copy_e6f89839f1,icon:'none'});
return;
}

const profileValues={};
Object.keys(_4u).forEach(k=>{
if(!k.startsWith('_')&&(!this.data.authorizationEnforced||(this.data.detailWritableFieldIds||[]).includes(k))){
profileValues[k]=_4u[k];
}
});

const _2z=this.data.detailHrTemplate;
if(_2z&&Array.isArray(_2z.fields)){
for(let i=0;i<_2z.fields.length;i+=1){
const field=_2z.fields[i];
if(this.data.authorizationEnforced&& !(this.data.detailWritableFieldIds||[]).includes(field.id))continue;
const _5p=field.type==='datetime'&&(this.data.detailFieldDateTimes||{})[field.id];
if(_5p&&_5p.time&& !_5p.date){
appToast.showToast({title:homeFormat.missingProfileDate(field.label),icon:'none'});
return;
}
const _5q=validateProfileField(field,profileValues[field.id]);
if(_5q){
appToast.showToast({title:_5q,icon:'none'});
return;
}
}
}

if(_e.hasBasicIdentityChange(this.data.detailHrProfile,_4u)){
if(!this.data.canGlobalAccountManage)return _1('forbidden');
const request=_f.beginRequest(this,'hrPersonCorrection');
const organizationId=request.snapshot.orgId||this.data.currentOrganizationId||'';

const _t={request,organizationId,hrId,detailId:this._hrPersonDetailRequestId};
this._correctionTarget=_t;
this.setData({savingDetailHr:true});
try{
const _5r=await this.callCloud('previewPersonIdentityCorrection',{
hrId,organizationId,name,studentId
});
if(!correctionCurrent(this,_t))return;
if(!canCorrect(this.data))return _1('forbidden');
if(!_5r||_5r.status!=='success'|| !_5r.preview){
appToast.showToast({
title:_5r&&_5r.message||_2.personCorrectionPreviewFailed,
icon:'none'
});
return;
}
this.setData({
personCorrectionVisible:true,
personCorrectionSession:Number(this.data.personCorrectionSession||0)+1,
personCorrectionPreview:_e.decorateCorrectionPreview(_5r.preview,{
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
if(correctionCurrent(this,_t))appToast.showToast({title:_2.personCorrectionPreviewFailed,icon:'none'});
}finally{
if(correctionCurrent(this,_t)){
if(!this.data.personCorrectionVisible)this._correctionTarget=null;
this.setData({savingDetailHr:false});
}
}
return;
}

await this._saveHrPersonProfile(this.data.authorizationEnforced?{hrId,profileValues}:{hrId,name,studentId,profileValues});
},

async _saveHrPersonProfile(_5s){
const request=_f.beginRequest(this,'hrPersonProfileSave');
const _5f=this._hrPersonDetailRequestId;
const current=()=>_f.isRequestCurrent(this,request)&&this.data.showHrPersonDetail
&&this._hrPersonDetailRequestId===_5f&&this.data.detailHrId===_5s.hrId;
this.setData({savingDetailHr:true});
try{
const _r=await this.callCloud('saveHrPersonFull',_5s);
if(!current())return;
if(!_r||_r.status!=='success'){
appToast.showToast({title:memberSaveError(_r),icon:'none'});
return;
}
appToast.showToast({title:_5.memberProfileSaved,icon:'success'});
this.closeHrPersonDetail();
this.loadHrProfileAdminData();
this.loadHrList();
}catch(err){
if(current())appToast.showToast({title:memberSaveError(err),icon:'none'});
}finally{
if(current())this.setData({savingDetailHr:false});
}
},

async _saveCorrectionProfileBeforeMerge(_2k){
const _t=this._correctionTarget;
if(!correctionCurrent(this,_t))return false;
const profileValues=this.data.personCorrectionProfileValues||{};
if(!Object.keys(profileValues).length)return true;
const current=_2k&&_2k.current||{};
const _4v=this.data.detailHrProfile||{};
try{
const _r=await this.callCloud('saveHrPersonFull',{
hrId:_t.hrId,
name:current.name||_4v.name||'',
studentId:current.studentId||_4v.studentId||'',
profileValues
});
if(!correctionCurrent(this,_t))return false;
if(!_r||_r.status!=='success'){
appToast.showToast({title:memberSaveError(_r),icon:'none'});
return false;
}
return true;
}catch(error){
if(correctionCurrent(this,_t))appToast.showToast({title:memberSaveError(error),icon:'none'});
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
const _2k=this.data.personCorrectionPreview;
if(_2k&& !canCorrect(this.data))return _1('forbidden');
const _t=this._correctionTarget;
if(!this.data.personCorrectionVisible|| !correctionCurrent(this,_t))return;
if(!_2k|| !this.data.personCorrectionConfirmed||this.data.savingDetailHr){
if(!this.data.personCorrectionConfirmed){
appToast.showToast({title:this.data.localeCopy.hrCorrectionConfirmRequired,icon:'none'});
}
return;
}
this.setData({savingDetailHr:true});
try{
const{organizationId,hrId}=_t;
if(_2k.mergeRequired){
const _5t=await this._saveCorrectionProfileBeforeMerge(_2k);
if(!_5t)return;
if(!correctionCurrent(this,_t))return;
if(!canCorrect(this.data))return _1('forbidden');
const _5u=await this.callCloud('mergePersons',{
sourcePersonId:_2k.personId,
targetPersonId:_2k.conflictPerson&&_2k.conflictPerson.personId,
sourceVersion:_2k.version,
targetVersion:_2k.conflictPerson&&_2k.conflictPerson.version,
organizationId,
confirmed:true
});
if(!correctionCurrent(this,_t))return;
if(!_5u||_5u.status!=='success'){
appToast.showToast({title:_5u&&_5u.message||_2.personMergeFailed,icon:'none'});
return;
}
appToast.showToast({title:this.data.localeCopy.hrCorrectionMerged,icon:'success'});
this.closeHrPersonDetail();
this.loadHrList();
this.loadHrProfileAdminData();
return;
}
const _5v=await this.callCloud('applyPersonIdentityCorrection',{
hrId,organizationId,
name:_2k.proposed&&_2k.proposed.name,
studentId:_2k.proposed&&_2k.proposed.studentId,
version:_2k.version
});
if(!correctionCurrent(this,_t))return;
if(!_5v||_5v.status!=='success'){
appToast.showToast({title:_5v&&_5v.message||_2.personCorrectionApplyFailed,icon:'none'});
return;
}
const profileValues=this.data.personCorrectionProfileValues||{};
this.setData(emptyCorrection());
if(!canCorrect(this.data))return _1('forbidden');
await this._saveHrPersonProfile({
hrId,
name:_2k.proposed.name,
studentId:_2k.proposed.studentId,
profileValues
});
}catch(error){
if(correctionCurrent(this,_t))appToast.showToast({
title:_2k.mergeRequired?_2.personMergeFailed:_2.personCorrectionApplyFailed,
icon:'none'
});
}finally{
if(correctionCurrent(this,_t)){
if(!this.data.personCorrectionVisible)this._correctionTarget=null;
this.setData({savingDetailHr:false});
}
}
},

async approveDetailHrProfile(){
if(this._memberKeyboardWait||this.data.profileRejectVisible)return;
if(this.data.authorizationEnforced&& !this.data.detailCanReviewProfiles)return _1('forbidden');
if(!this.data.canReviewHrProfile)return _1('forbidden');
const _4v=this.data.detailHrProfile||{};
const studentId=_4v.studentId||'';
const hrId=String(this.data.detailHrId||'').trim();
if(!hrId&& !studentId)return;
try{
const _r=await this.callCloud('reviewHrProfileChange',{hrId,studentId,action:'approve'});
if(_r.status!=='success'){
appToast.showToast({title:_r.message||_2.copy_0531ed9e78,icon:'none'});
return;
}
appToast.showToast({title:_2.copy_ce171a2581,icon:'success'});
this.closeHrPersonDetail();
this.loadHrProfileAdminData();
}catch(err){
appToast.showToast({title:_2.copy_0531ed9e78,icon:'none'});
}
},

rejectDetailHrProfile(){
if(this.data.authorizationEnforced&& !this.data.detailCanReviewProfiles)return _1('forbidden');
const _4v=this.data.detailHrProfile||{};
const studentId=_4v.studentId||'';
const hrId=String(this.data.detailHrId||'').trim();
if(!hrId&& !studentId)return;
this.openProfileRejectDialog(studentId,hrId);
},

openProfileRejectDialog(studentId,hrId){
if(!this.data.canReviewHrProfile)return _1('forbidden');
if(this.data.profileRejectVisible||this.data.loadingMap.reviewHrProfile)return;
const fields={
profileRejectVisible:true,
profileRejectSession:Number(this.data.profileRejectSession||0)+1,
profileRejectHrId:String(hrId||'').trim(),
profileRejectStudentId:String(studentId||'').trim(),
profileRejectReason:''
};
if(this.data.showHrPersonDetail){
if(fields.profileRejectHrId!==this.data.detailHrId)return _1('changed');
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
&& !this.data.detailCanReviewProfiles))return _1('forbidden');
this.releaseMemberDetailInput();
const studentId=String(this.data.profileRejectStudentId||'').trim();
const hrId=String(this.data.profileRejectHrId||this.data.detailHrId||'').trim();
const reason=String(this.data.profileRejectReason||'').trim();
if((!hrId&& !studentId)|| !reason){
appToast.showToast({title:_2.rejectionReasonRequired,icon:'none'});
return;
}
this.setLoading('reviewHrProfile',true);
try{
const _r=await this.callCloud('reviewHrProfileChange',{hrId,studentId,action:'reject',reason});
if(_r.status!=='success'){
appToast.showToast({title:_r.message||_2.copy_0531ed9e78,icon:'none'});
return;
}
appToast.showToast({title:_2.copy_5d5af942c5,icon:'success'});
this.setData({profileRejectVisible:false,profileRejectHrId:'',profileRejectStudentId:'',profileRejectReason:''});
if(this.data.showHrPersonDetail)this.closeHrPersonDetail();
await this.loadHrProfileAdminData();
}catch(err){
appToast.showToast({title:_2.copy_0531ed9e78,icon:'none'});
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
const _z=PROFILE_EDIT_MODE_OPTIONS[Number(e.detail.value)]||PROFILE_EDIT_MODE_OPTIONS[0];
this.setData({
hrProfileTemplateForm:{
...this.data.hrProfileTemplateForm,
editMode:_z.value,
editModeLabel:_z.label,
editModeIndex:PROFILE_EDIT_MODE_OPTIONS.indexOf(_z),
editModeHint:editModeHintFor(_z.value,_7)
}
});
this.refreshHrTemplateDirty();
},

onHrProfileFieldTypeChange(e){
const index=Number(e.currentTarget.dataset.index);
const _z=PROFILE_FIELD_TYPE_OPTIONS[Number(e.detail.value)]||PROFILE_FIELD_TYPE_OPTIONS[0];
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
type:_z.value,
typeLabel:_z.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_z)
};

this.applyHrTemplateFields(fields);
},

onHrProfileNumberRuleChange(e){
const index=Number(e.currentTarget.dataset.index);
const _z=NUMBER_RULE_OPTIONS[Number(e.detail.value)]||NUMBER_RULE_OPTIONS[0];
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index]){
return;
}

fields[index]={
...fields[index],
numberRule:_z.value,
numberRuleLabel:_z.label,
numberRuleIndex:NUMBER_RULE_OPTIONS.indexOf(_z)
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
const _5w=createEmptyProfileField();
const fields=(this.data.hrProfileTemplateForm.fields||[]).concat(_5w);
const _17=(this.data.hrTemplateExpandedFieldIds||[]).concat(String(_5w.id));
this.applyHrTemplateFields(fields,null,{hrTemplateExpandedFieldIds:_17},()=>{
this.focusHrTemplateEditor(false,String(_5w.id));
});
},

/** 上移 / 下移：每次挪一格，保存顺序就是这里的先后顺序。 */
moveHrProfileField(e){
const index=Number(e.currentTarget.dataset.index);
const _5x=Number(e.currentTarget.dataset.dir);
const fields=this.data.hrProfileTemplateForm.fields||[];
if(Number.isNaN(index)|| !fields[index]||(_5x!== -1&&_5x!==1))return;
const _t=index+_5x;
if(_t<0||_t>=fields.length)return;
const _39=String(fields[index].id);
const _5y=_d.moveItem(fields,index,_t);
this.applyHrTemplateFields(_5y);
this.focusHrTemplateEditor(false,_39);
},

/** 拖动排序落位：组件只上报起止位置，真正的顺序与提示仍在页面里处理。 */
applyHrFieldDrop(_3l){
const _5z=Number(_3l&&_3l.fromIndex);
const _60=Number(_3l&&_3l.toIndex);
const fields=this.data.hrProfileTemplateForm.fields||[];
if(Number.isNaN(_5z)||Number.isNaN(_60)||_5z===_60)return;
if(_5z<0||_5z>=fields.length||_60<0||_60>=fields.length)return;
const _39=String(_3l&&_3l.fieldId||(fields[_5z]&&fields[_5z].id)||'');
this.applyHrTemplateFields(_d.moveItem(fields,_5z,_60));
this.focusHrTemplateEditor(false,_39);
},

/** 选项：从文本框里删掉某一条，其余顺序不变。 */
removeHrProfileOption(e){
const index=Number(e.currentTarget.dataset.index);
const _4y=Number(e.currentTarget.dataset.optionIndex);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
if(!fields[index])return;
const options=parseHrFieldOptions(fields[index].optionsText);
if(Number.isNaN(_4y)||_4y<0||_4y>=options.length)return;
options.splice(_4y,1);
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
moveHrProfileOption(_3l){
const index=Number(_3l&&_3l.index);
const _4y=Number(_3l&&_3l.optionIndex);
const dir=Number(_3l&&_3l.dir);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field||(dir!== -1&&dir!==1))return;
const options=parseHrFieldOptions(field.optionsText);
const _t=_4y+dir;
if(Number.isNaN(_4y)||_4y<0||_4y>=options.length)return;
if(_t<0||_t>=options.length)return;
fields[index]=Object.assign({},field,{
optionsText:_d.moveItem(options,_4y,_t).join('\n')
});
this.applyHrTemplateFields(fields);
},

/** 选项拖动落位：组件只上报字段位置与起止选项下标。 */
applyHrOptionDrop(_3l){
const index=Number(_3l&&_3l.index);
const _5z=Number(_3l&&_3l.fromIndex);
const _60=Number(_3l&&_3l.toIndex);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field||Number.isNaN(_5z)||Number.isNaN(_60)||_5z===_60)return;
const options=parseHrFieldOptions(field.optionsText);
if(_5z<0||_5z>=options.length||_60<0||_60>=options.length)return;
fields[index]=Object.assign({},field,{
optionsText:_d.moveItem(options,_5z,_60).join('\n')
});
this.applyHrTemplateFields(fields);
},

toggleHrProfileOptionsExpand(_3l){
const index=Number(_3l&&_3l.index);
const fields=[...(this.data.hrProfileTemplateForm.fields||[])];
const field=fields[index];
if(!field)return;
const _39=String(field.id);
const current=this.data.hrTemplateExpandedOptionsIds||[];
const _3k=current.indexOf(_39)<0;
this.applyHrTemplateFields(fields,null,{
hrTemplateExpandedOptionsIds:_3k
?current.concat(_39)
:current.filter((id)=>id!==_39)
});
},

importTableFields(){
this.setLoading('importTemplateFieldsCsv',true);
const _61=this;
chooseTableFile(_61.callCloud.bind(_61)).then(function(_62){
if(!_62){_61.setLoading('importTemplateFieldsCsv',false);return;}

const headers=_62.headers;
if(!headers.length){
appToast.showToast({title:_2.copy_b673ee708c,icon:'none'});
_61.setLoading('importTemplateFieldsCsv',false);
return;
}

const rows=_62.rows||[];
const _63={};
const _64=headers.map(function(_1f,_65){
const _66=rows.map(function(row){return row&&row[_65];});
const _y=guessHrFieldType(_1f,_66);
const _37=PROFILE_FIELD_TYPE_OPTIONS.find((_10)=>_10.value===_y)||PROFILE_FIELD_TYPE_OPTIONS[0];
if(_y!=='text')_63[_y]=Number(_63[_y]||0)+1;
return Object.assign({},createEmptyProfileField(),{
id:'profile_field_'+Date.now()+'_'+Math.floor(Math.random()*1000),
label:_1f,
type:_37.value,
typeLabel:_37.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_37)
});
});

const _67=Object.keys(_63);
const _68=_67.length
?localeFormat(_7.importDetectedSummary,[_67.map(function(_y){
return localeFormat(_7.importDetectedItem,[_63[_y],buildProfileFieldTypeLabel(_y)]);
}).join('、')])
:_7.importDetectedNone;

const _69=_61.data.hrProfileTemplateForm.fields||[];
const _6a=headers.length>5
?_2.firstColumns(headers.slice(0,5).join('、'))
:headers.join('、');

appToast.showModal({
title:_2.copy_d0fc81b30f,
content:[_2.templateColumnsPreview(headers.length),_6a,_68].join('\n'),
confirmText:_2.copy_50a212e945,
cancelText:_2.copy_01c502a089,
success:function(_6b){
const fields=_6b.confirm?_64:_69.concat(_64);
if(_6b.confirm)_61.setData({hrTemplateExpandedFieldIds:[]});
_61.applyHrTemplateFields(fields);
appToast.showToast({title:_2.templateColumnsRead(headers.length),icon:'success'});
_61.focusHrTemplateEditor(false,String(_64[0]&&_64[0].id||''));
}
});
_61.setLoading('importTemplateFieldsCsv',false);
}).catch(function(){
_61.setLoading('importTemplateFieldsCsv',false);
});
},

removeHrProfileField(e){
const index=Number(e.currentTarget.dataset.index);
const _3j=this.data.hrProfileTemplateForm;
const field=(_3j.fields||[])[index];
if(!field)return;
appToast.showModal({
title:_7.deleteFieldTitle,
content:localeFormat(_7.deleteFieldMessage,
[String(field.label||'').trim()||_7.unnamedField]),
confirmText:_7.deleteFieldAction,
confirmColor:'#ef4444',
success:(_r)=>{
if(!_r.confirm|| !this.data.showHrTemplateEditor||this.data.hrProfileTemplateForm!==_3j)return;
const current=[...(this.data.hrProfileTemplateForm.fields||[])];
const _6c=current[index];
if(!_6c||_6c.id!==field.id)return;
current.splice(index,1);
const _6d=current.length?current:[createEmptyProfileField()];
const _17=(this.data.hrTemplateExpandedFieldIds||[])
.filter((id)=>id!==String(_6c.id));
if(!current.length)_17.push(String(_6d[0].id));
const changes={hrTemplateExpandedFieldIds:_17};
const _18=Object.assign({},this._hrTemplateFieldErrors);
if(_18[_6c.id]){
delete _18[_6c.id];
const count=Object.keys(_18).length;
changes.hrTemplateFormError=count?localeFormat(_7.errorSummary,[count]):'';
}
this.applyHrTemplateFields(_6d,_18,changes);
}
});
},

cancelHrTemplateSaveContinuation(){
_f.beginRequest(this,'hrTemplateSave');
_f.beginRequest(this,'hrTemplateCatalog');
_f.beginRequest(this,'hrTemplateSwitchContext');
if(this._hrTemplateSaveRequest)appToast.hideLoading();
this._hrTemplateSaveRequest=null;
const _6e=this.data.loadingMap||{};
if(!_6e.saveProfileTemplate&& !_6e.hrProfileTemplates&& !_6e.hrTemplateSwitch)return;
this.setData({loadingMap:Object.assign({},this.data.loadingMap,{
saveProfileTemplate:false,
hrProfileTemplates:false,
hrTemplateSwitch:false
})});
},

async saveHrProfileTemplate(){
if(this.data.authorizationEnforced&& !(this.data.hrProfileTemplateForm.id?this.data.canUpdateHrProfileTemplates:this.data.canCreateHrProfileTemplates))return _1('forbidden');
if(this._hrTemplateSaveRequest&&_f.isRequestCurrent(this,this._hrTemplateSaveRequest))return;
const _1d=this.data.hrProfileTemplateForm||emptyHrProfileTemplateForm();
const _6f=String(_1d.name||'').trim();
const fields=(_1d.fields||[]).map((_10)=>({
id:_10.id,
label:String(_10.label||'').trim(),
type:_10.type,
required:_10.required===true,
minLength:_10.minLength===''?null:Number(_10.minLength),
maxLength:_10.maxLength===''?null:Number(_10.maxLength),
numberRule:_10.numberRule||NUMBER_RULE_OPTIONS[0].value,
allowDecimal:_10.allowDecimal!==false,
minDigits:_10.minDigits===''?null:Number(_10.minDigits),
maxDigits:_10.maxDigits===''?null:Number(_10.maxDigits),
minValue:_10.minValue===''?null:Number(_10.minValue),
maxValue:_10.maxValue===''?null:Number(_10.maxValue),
hint:String(_10.hint||'').trim(),
options:String(_10.optionsText||'')
.split('\n')
.map((_z)=>_z.trim())
.filter(Boolean)
}));


const _6g=validateHrTemplateForm(_1d,_7);
if(_6g.message){
this._hrTemplateFieldErrors=_6g.fieldErrors;
this.setData({
hrTemplateErrorCount:_6g.count||0,
hrTemplateFormError:_6g.message,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],
this.data.hrTemplateExpandedFieldIds||[],
_6g.fieldErrors,
this.data.hrTemplateExpandedOptionsIds||[]
)
});
if(_6g.firstFieldId){
const _17=(this.data.hrTemplateExpandedFieldIds||[]);
if(_17.indexOf(_6g.firstFieldId)<0){
const _6h=_17.concat(_6g.firstFieldId);
this.setData({
hrTemplateExpandedFieldIds:_6h,
'hrProfileTemplateForm.fields':decorateHrTemplateFields(
this.data.hrProfileTemplateForm.fields||[],_6h,_6g.fieldErrors,
this.data.hrTemplateExpandedOptionsIds||[])
});
}
this.focusHrTemplateEditor(false,_6g.firstFieldId);
}else{
this.focusHrTemplateEditor(true);
}
return;
}
this._hrTemplateFieldErrors={};
this.setData({hrTemplateErrorCount:0,hrTemplateFormError:''});

const request=_f.beginRequest(this,'hrTemplateSave');
this._hrTemplateSaveRequest=request;
const isCurrent=()=>this._pageVisible!==false&&_f.isRequestCurrent(this,request);
this.setLoading('saveProfileTemplate',true);
appToast.showLoading({
title:_2.copy_74e7385966,
mask:true
});
try{
const _r=await this.callCloud('saveHrProfileTemplateDefinition',{
id:String(_1d.id||''),
name:_6f,
description:String(_1d.description||'').trim(),
editMode:_1d.editMode,
fields
});

if(!isCurrent())return;
appToast.hideLoading();
if(!_r||_r.status!=='success'){
const _5e=_r&&_r.code==='hr_template_definition_invalid'
?_c.describe(_r.validationIssue,fields,_7):null;
const _6i=_5e?_5e.message:getErrorText(createResultError(_r),_7.failureMessage);
const _39=_5e&&_5e.fieldIndex>=0?String(fields[_5e.fieldIndex].id||''):'';
if(String(this.data.hrProfileTemplateForm.id||'')===String(_1d.id||''))this.markHrTemplateServerError(_6i,_39);
appToast.showModal({title:_7.failureTitle,
content:_6i,
showCancel:false});
return;
}

this.closeHrProfileTemplateEditor();
await this.loadHrProfileTemplates();
if(!isCurrent())return;
const _6j=String(_r.id||_1d.id||'');
const _6k=this.data.canSelectHrProfileTemplate===true&&Boolean(_6j);
appToast.showModal({
title:_7.savedTitle,
content:_6k?_7.applyQuestion:_7.savedOnly,
showCancel:_6k,
confirmText:_6k?_7.applyAction:undefined,
cancelText:_6k?_7.laterAction:undefined,
success:(_6l)=>{
if(!isCurrent()|| !_6k|| !_6l.confirm||this.data.canSelectHrProfileTemplate!==true)return;
this.startHrProfileTemplateSwitch({currentTarget:{dataset:{id:_6j}}});
}
});
}catch(error){
if(isCurrent()&& !(error&&error.silent)){
appToast.hideLoading();
appToast.showModal({title:_7.failureTitle,content:getErrorText(error,_7.failureMessage),showCancel:false});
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
title:_2.copy_6c43597611,
content:_2.copy_a10c814f32,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const _r=await this.callCloud('reviewHrProfileChange',{
hrId,
studentId,
action:'approve'
});
if(_r.status!=='success'){
appToast.showToast({
title:_r.message||_2.copy_ad2391977b,
icon:'none'
});
return;
}
await this.loadHrProfileAdminData();
appToast.showToast({
title:_2.copy_688794e754,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_2.copy_ad2391977b,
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
title:_2.copy_4f9250c03f,
icon:'none'
});
return;
}

this.setLoading('saveHr',true);
try{
const _r=await this.callCloud('saveHrInfo',{
name,
studentId
});

if(_r.status!=='success'){
appToast.showToast({
title:_r.message||_2.copy_215e3c57da,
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
await this.openHrPersonDetail({currentTarget:{dataset:{hrId:_r.id}}});
}catch(error){
appToast.showToast({
title:_2.copy_215e3c57da,
icon:'none'
});
}finally{
this.setLoading('saveHr',false);
}
},

deleteHr(e){
const{id}=e.currentTarget.dataset;
appToast.showModal({
title:_2.leaveOrganizationTitle,
content:_2.leaveOrganizationMessage,
confirmColor:'#ef4444',
success:async(res)=>{
if(!res.confirm){
return;
}
try{
const _r=await this.callCloud('deleteHrInfo',{id});
if(!_r||_r.status!=='success'){
appToast.showToast({title:_r&&_r.message||_2.copy_076bb5d383,icon:'none'});
return;
}
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
appToast.showToast({
title:_2.membershipLeft,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_2.copy_076bb5d383,
icon:'none'
});
}
}
});
},

async unbindHrWechat(e){
if(!this.canOperateHrAccount('unbindWechat'))return _1('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
if(!hrId)return;
const row=this.getHrGovernanceRow(hrId);
if(!row||this.data.authActionLoadingKey)return;
this.setData({authActionLoadingKey:'unbind-'+hrId});
try{
const _r=await this.callCloud('unbindHrWechat',{hrId});
if(_r.status!=='success'){
showShortToast(_r.message||_2.copy_32dc191e8f);
return;
}
const _6m={hasActiveBinding:false,activeSessionCount:0};
if(_r.accountStatus)_6m.status=_r.accountStatus;
this.patchHrGovernance(row.personId,_6m,{wxBindStatus:'unbound'});
showShortToast(_2.copy_52128a24e4,'success');
}catch(error){
showShortToast(_2.copy_32dc191e8f);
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
let _6n=this;
_6n._csvImportActive=true;

chooseTableFile(_6n.callCloud.bind(_6n)).then(function(_62){
if(!_62){_6n._csvImportActive=false;return;}

let headers=_62.headers;
let rows=_62.rows;
let _4m=_62.fileName;

let _6o=[headers];
for(let r=0;r<Math.min(rows.length,6);r++){
_6o.push(rows[r]);
}

let _6p=(_6n.data.hrProfileTemplateForm||{}).fields||[];
let _r=buildCsvColumnMapping(headers,_6o,_6p);

_6n.setData({
showCsvMappingDialog:true,
csvImportRows:_r.rows,
csvImportHeaders:headers,
csvImportDataRows:rows,
csvImportSheetName:_62.sheetName||'',
csvImportSourceType:_62.type||'',
csvImportFileName:_4m||'',
csvImportSamples:_6o
});
_6n._csvImportActive=false;
}).catch(function(err){
appToast.showToast({title:_2.copy_cc78fc735e,icon:'none'});
_6n._csvImportActive=false;
});
},

closeCsvMappingDialog(){
this._csvImportActive=false;
this.setData({showCsvMappingDialog:false,showHrImportPreview:false});
},

toggleCsvSkipInvalid(){
const _29= !this.data.csvImportSkipInvalid;
const _2k=this.data.hrImportPreview||null;
const _45={csvImportSkipInvalid:_29};
if(_2k){

_45['hrImportPreview.skipInvalid']=_29;
_45['hrImportPreview.canImport']=Number(_2k.invalidRows||0)===0||_29;
}
this.setData(_45);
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

buildValidationErrorCards(_6q){
let _6r=[];
let _6s={};
for(let i=0;i<_6q.length;i++){
let e=_6q[i];

let key=e.studentId?'sid:'+e.studentId:'row:'+(e.rowNumber||i);
if(!_6s[key]){
_6s[key]={
cardKey:key,
name:e.name||'',
studentId:e.studentId||'',
metaLabel:buildValidationErrorMeta(e,_2),
errors:[]
};
_6r.push(_6s[key]);
}
_6s[key].errors.push({
fieldName:e.fieldName,
fieldType:e.fieldType,
errorValue:e.errorValue,
errorReason:e.errorReason
});
}
return _6r;
},

downloadErrorTable(){
let _6n=this;
let _18=_6n.data.validationErrors||[];
if(!_18.length){
appToast.showToast({title:_2.copy_62e4cca082,icon:'none'});
return;
}
appToast.showActionSheet({
itemList:[_2.copy_7ffcbc33aa,_2.copy_5503123f4c],
success:function(res){
let format=res.tapIndex===0?'csv':'excel';
let headers=[
{key:'name',label:_2.copy_3c946202ff},
{key:'studentId',label:_2.copy_cbb853db1b},
{key:'fieldName',label:_2.copy_553705a0cd},
{key:'fieldType',label:_2.copy_0304ae11cd},
{key:'errorValue',label:_2.copy_5196fb52ef},
{key:'errorReason',label:_2.copy_4217b924a4}
];
let rows=_18.map(function(e){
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
_6n.callCloud('buildTableFile',{headers:headers,rows:rows,sheetName:_2.copy_bb51235352}).then(function(_r){
if(_r&&_r.status==='success'&&_r.fileBase64){
saveAndShareFile(_r.fileBase64,_2.copy_2ba036eb5f,'xlsx');
}else{
appToast.showToast({title:_2.copy_2b61466286,icon:'none'});
}
}).catch(function(){
appToast.showToast({title:_2.copy_2b61466286,icon:'none'});
});
}else{
saveAndShareFile(buildCsv(headers,rows),_2.copy_2ba036eb5f,'csv');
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
let _6t=rows[rowIndex]||{};
let _1m=_6t.mappingValues||[];
let _4y=Number(e.detail.value);
let _6u=_1m[_4y];
if(isNaN(rowIndex)||_6u===undefined)return;

rows[rowIndex]={
columnIndex:_6t.columnIndex,
columnKey:_6t.columnKey,
header:_6t.header,
target:_6u,
sampleValue:_6t.sampleValue
};
let _6p=(this.data.hrProfileTemplateForm||{}).fields||[];
this.setData({csvImportRows:refreshCsvMappingOptions(rows,_6p)});
},

buildHrTableImportPayload(){
let _6v=['name','studentId','department','identity','workGroup'];
let _6w={};
for(let i=0;i<_6v.length;i++)_6w[_6v[i]]=true;
let _6x={};
let _6y=[];
let _6z=this.data.csvImportRows||[];
for(let rowIndex=0;rowIndex<_6z.length;rowIndex++){
let _70=_6z[rowIndex];
if(!_70|| !_70.target||_70.target==='ignore')continue;
if(_6w[_70.target]){
_6x[_70.target]=_70.columnIndex;
}else{
_6y.push({
columnIndex:_70.columnIndex,
fieldId:_70.target
});
}
}
return{
headers:this.data.csvImportHeaders||[],
rows:this.data.csvImportDataRows||[],
basicMapping:_6x,
extensionMapping:_6y,
skipInvalid:!!this.data.csvImportSkipInvalid
};
},

flattenHrImportErrors(_71){
let _6q=[];
let _20=_71||[];
for(let groupIndex=0;groupIndex<_20.length;groupIndex++){
let _72=_20[groupIndex]||{};
let _18=_72.errors||[];
for(let errorIndex=0;errorIndex<_18.length;errorIndex++){
let error=_18[errorIndex]||{};
_6q.push({
rowNumber:_72.rowNumber||0,
name:_72.name||'',
studentId:_72.studentId||'',
fieldName:error.field||'',
fieldType:buildProfileFieldTypeLabel(error.fieldType),
errorValue:error.value||'',
errorReason:error.error||''
});
}
}
return _6q;
},

buildHrImportPreviewView(_2k){
let _u=_2k||{};
let _73=_u.ignoredColumns||[];
let _74=_u.mappings||[];
let _75=[];
for(let i=0;i<_74.length;i++){
let _10=_74[i]||{};
_75.push({
columnKey:'preview-column-'+_10.columnIndex,
header:_10.header||_2.copy_927e8200f7,
targetLabel:_10.targetLabel||_2.copy_6195ef12a0,
targetTypeLabel:_10.targetType==='extension'?_2.copy_9ec66981b8:_2.copy_6d61e35304
});
}
let _76=[];
for(let j=0;j<_73.length;j++){
_76.push({
columnKey:'ignored-column-'+_73[j].columnIndex,
header:_73[j].header||_2.copy_927e8200f7
});
}
let _77=Number(_u.invalidRows||0);
let _78= !!this.data.csvImportSkipInvalid;

let _79=this.buildValidationErrorCards(this.flattenHrImportErrors(_u.errors));
return{
fileName:this.data.csvImportFileName||_2.copy_6278f75572,
sheetName:this.data.csvImportSheetName||_2.copy_a62f5b5e20,
totalRows:Number(_u.totalRows||0),
validRows:Number(_u.validRows||0),
invalidRows:_77,
newRecords:Number(_u.newRecords||0),
updateRecords:Number(_u.updateRecords||0),
preservedEmptyFields:Number(_u.preservedEmptyFields||0),
mappings:_75,
ignoredColumns:_76,
newDepartments:_u.newDepartments||[],
newIdentities:_u.newIdentities||[],
newWorkGroups:_u.newWorkGroups||[],
errors:_u.errors||[],
errorCards:_79,
canImport:_77===0||_78,
skipInvalid:_78
};
},

async confirmCsvMapping(){
let _5s=this.buildHrTableImportPayload();
let _7a=['name','studentId','department','identity'];
let _7b={name:_2.copy_3c946202ff,studentId:_2.copy_cbb853db1b,department:_2.copy_62f8e70200,identity:_2.copy_474f638a6f};
let _7c=[];
for(let i=0;i<_7a.length;i++){
if(_5s.basicMapping[_7a[i]]===undefined){
_7c.push(_7b[_7a[i]]);
}
}
if(_7c.length){
appToast.showModal({
title:_2.copy_defcb9a40c,
content:_2.missingColumns(_7c.join('、')),
showCancel:false,
confirmText:_2.copy_b722908172
});
return;
}

this._csvImportActive=true;
this.setData({csvImportLoading:true});
try{
let _r=await this.callCloud('previewHrTableImport',_5s);
if(!_r||_r.status!=='success'){
appToast.showToast({title:(_r&&_r.message)||_2.copy_e58fa637eb,icon:'none'});
return;
}
this.setData({
showCsvMappingDialog:false,
showHrImportPreview:true,
hrImportPreview:this.buildHrImportPreviewView(_r.preview)
});
}catch(error){
appToast.showToast({title:_2.copy_e58fa637eb,icon:'none'});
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
let _2k=this.data.hrImportPreview||{};
if(!_2k.canImport){
appToast.showToast({title:_2.copy_2e92a9de4f,icon:'none'});
return;
}
this._csvImportActive=true;
this.setData({csvImportLoading:true});
appToast.showLoading({title:_2.copy_f39423b4c5,mask:true});
try{
let _r=await this.callCloud('importHrTable',this.buildHrTableImportPayload());
if(_r&&_r.status==='validation_errors'){
let _7d=this.flattenHrImportErrors(_r.errors);
this.setData({
showHrImportPreview:false,
showCsvMappingDialog:true,
showValidationErrors:true,
validationErrors:_7d,
validationErrorCards:this.buildValidationErrorCards(_7d),
validationErrorSummary:_2.importBlocked(_7d.length)
});
return;
}
if(!_r||_r.status!=='success'){
appToast.showToast({title:(_r&&_r.message)||_2.copy_0c9080582a,icon:'none'});
return;
}

let _7e=this.flattenHrImportErrors(_r.errors);
this.setData({
showHrImportPreview:false,
showCsvMappingDialog:false,
csvName:this.data.csvImportFileName||_2.copy_03e326cb9b
});
await Promise.all([this.loadDepartmentList(),this.loadIdentityList()]);
await this.loadWorkGroupList();
await Promise.all([this.loadHrList(),this.loadHrProfileAdminData()]);
this.updateHrFormOptions();

if(_7e.length){
this.setData({
showValidationErrors:true,
validationErrors:_7e,
validationErrorCards:this.buildValidationErrorCards(_7e),
validationErrorSummary:_2.importedRecordsWithIssues(Number(_r.count||0),_7e.length)
});
appToast.showToast({title:_2.copy_8c05f916f4,icon:'success'});
}else{
appToast.showToast({title:_2.importedRecords(Number(_r.count||0)),icon:'success'});
}
}catch(error){
appToast.showToast({title:_2.copy_0c9080582a,icon:'none'});
}finally{
appToast.hideLoading();
this._csvImportActive=false;
this.setData({csvImportLoading:false});
}
}
}
});
