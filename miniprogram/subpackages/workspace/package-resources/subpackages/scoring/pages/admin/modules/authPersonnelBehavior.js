const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const{callFunction,showShortToast,getErrorText,createResultError,formatAuditTime,formatAuditDetailTime}=require('../../../../../../../../utils/api');
const _2=require('../../../../../../../../utils/authContext');
const _3=require('../../../../../../../../utils/orgSession');
const appToast=require('../../../../../../../../utils/appToast');
const _4=require('../../../../../../../../utils/dialogFocus');
const _5=require('../../../../../../../../utils/dateTime');
const{describeProfile}=require('../../../../../utils/hrProfileStatusView');
const _6=require('../../../../../../../../locales/zh-CN/home').text;
const _7=require('../../../../../../../../locales/zh-CN/authorization');
const _8=_7.unified;
const _9=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const{buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');

const _a=2000;

function splitPolicyDateTime(value){
return value?_5.splitSystemDateTime(value):{date:'',time:''};
}

function combinePolicyDateTime(_b,_c){
return _b?_5.systemDateTimeToIsoUtc(_b,_c||'00:00'):'';
}

function decorateClaim(_d){
return Object.assign({},_d,{
selected:false,
createdText:formatAuditTime(String(_d.createdAt||''),_d.createdAtReviewStatus),
expiresText:formatAuditTime(String(_d.expiresAt||''),_d.expiresAtReviewStatus)
});
}

function decorateAccount(_d){
const _e={
verified:_1.copy_8e4abe3d58,
frozen:_1.copy_ddaba44b59,
recovery_required:_1.copy_16399ef078
};
return Object.assign({},_d,{
selected:false,
statusLabel:_e[_d.accountStatus]||_1.accountStateUnknown
});
}

function decorateGovernanceRow(_d,_f){
const _g=Boolean(_d&&_d.auth);
const auth=Object.assign({},_d&&_d.auth||{});
const _h=typeof auth.hasActiveBinding==='boolean'
?(auth.hasActiveBinding?'bound':'unbound'):'unknown';
const _i=String(_d&&_d.wxBindStatus||_h);
let accountState='unknown';
let accountStateText=_1.accountStateUnknown;
let accountStateClass='unbound-chip';
if(auth.status==='frozen'){
accountState='frozen';
accountStateText=_1.copy_f6eb285e87;
accountStateClass='frozen-chip';
}else if(auth.status==='recovery_required'){
accountState='recovery_required';
accountStateText=_1.copy_16399ef078;
accountStateClass='activation-chip';
}else if(auth.status==='verified'){
accountState='verified';
accountStateText=_1.copy_8e4abe3d58;
accountStateClass='current-chip';
}else if(_g&& !_d.accountId){
accountState='unbound';
accountStateText=_1.accountNotCreated;
}else if(auth.status==='pending_verification'){
accountState='pending_verification';
accountStateText=_1.accountPendingVerification;
accountStateClass='activation-chip';
}
const verificationText=auth.hasActiveClaimCode||auth.hasActiveInvite
?_1.copy_ddd0a0c28a
:auth.hasPendingClaim
?_1.copy_2b6803bda1
:auth.hasBindingHistory
?_1.copy_4c36a79f14
:_1.copy_202391487f;
const recoveryText=auth.hasRecoveryCode
?_1.copy_2e5c18ad5a
:_d&&_d.accountId
?_1.copy_a2c1301ea7
:_1.copy_2f9c8ba49c;
return Object.assign({},_d,{
auth,
wxBindStatus:_i,
governanceAvailable:_g,
selected:Boolean(_f),
accountState,
accountStateText,
accountStateClass,
verificationText,
recoveryText,
showVerificationStatus:accountState==='unbound'||accountState==='pending_verification',
canIssueVerification:Boolean(_g&&auth.status==='pending_verification'
&&(auth.hasPendingClaim|| !auth.hasBindingHistory)),
canRevokeVerification:Boolean(_g&&(auth.hasActiveClaimCode||auth.hasActiveInvite)),
canIssueRecovery:Boolean(_g&&_d&&_d.accountId&&auth.status!=='frozen'),
canRevokeRecovery:Boolean(_g&&_d&&_d.accountId&&auth.hasRecoveryCode&&auth.status!=='frozen'),
canUnbindWechat:Boolean(_g&&_d&&_d.personId&&(_i==='bound'||auth.hasActiveBinding)),
canSelectForAuth:Boolean(_g&&(
(auth.hasPendingClaim|| !auth.hasBindingHistory)
||(_d&&_d.accountId&&auth.status!=='frozen')
))
});
}

function matchesKeyword(_d,_j){
if(!_j)return true;
const _k=[_d.name,_d.studentId,_d.organizationName,
_d.requestedOrganizationName,_d.departmentName,_d.identityName,
_d.workGroupName].filter(Boolean).join(' ').toLowerCase();
return _k.indexOf(_j.toLowerCase())>=0;
}

function uniquePeople(rows){
const _l=new Set();
return(rows||[]).filter(function(_d){
const id=String(_d.personId||'');
if(!id||_l.has(id))return false;
_l.add(id);
return true;
});
}

function splitIntoBatches(ids,_m){
const rows=Array.from(new Set((ids||[]).map(String).filter(Boolean)));
const _n=[];
for(let index=0;index<rows.length;index+=_m){
_n.push(rows.slice(index,index+_m));
}
return _n;
}

async function runBatchedAuthAction(options){
const assertCurrent=()=>{
if(options.isCurrent&& !options.isCurrent()){
const error=new Error('auth_batch_context_changed');
error.silent=true;
throw error;
}
};
const _n=splitIntoBatches(options.ids,options.batchSize);
const results=[];
const completedIds=[];
const failures=[];
for(let index=0;index<_n.length;index+=1){
assertCurrent();
if(options.isCurrent&& !options.isCurrent())break;
const _o=_n[index];
try{
const data=Object.assign({},options.extraData||{},{
action:options.action,
[options.idField]:_o
});
const _p=await callFunction({name:options.name,data});
assertCurrent();
if(_p.status!=='success'){
const _q=['invalid_params','forbidden','permission_denied','auth_failed','not_found'].indexOf(_p.code||_p.status)!== -1;
failures.push({ids:_o,state:_q?'rejected':'unknown'});
if(options.onOutcome)options.onOutcome(_o,_q?'rejected':'unknown');
continue;
}
results.push(_p);
const _r=options.idField==='claimIds'?'claimId':options.idField==='personIds'?'personId':'accountId';
const _s=options.action.indexOf('issue')===0
?new Set((_p.issued||[]).filter(_d=>_d.code||_d.verificationCode).map(_d=>String(_d[_r]||''))):null;
const _t=_s?_o.filter(id=>_s.has(id)):_o;
const _u=_s?_o.filter(id=> !_s.has(id)):[];
completedIds.push.apply(completedIds,_t);
if(options.onOutcome)options.onOutcome(_t,'confirmed');
if(_u.length){
failures.push({ids:_u,state:'unknown'});
if(options.onOutcome)options.onOutcome(_u,'unknown');
}
}catch(error){
assertCurrent();
failures.push({ids:_o,state:'unknown'});
if(options.onOutcome)options.onOutcome(_o,'unknown');
}
}
return{results,completedIds,failures};
}

function flattenIssued(_v){
return(_v.results||[]).reduce(function(rows,_p){
return rows.concat(_p.issued||[]);
},[]);
}

/**
 * 生成（认证码 / 恢复码）展示弹窗的数据补丁。
 * 号码只在生成时展示一次，弹窗必须同时带上号码种类，
 * 标题、导出列名和导出文件名都按种类区分，避免恢复码被当成认证码。
 */
function issuedCodesDialogData(_w,rows,_x){
return Object.assign({
authIssuedCodes:rows,
authIssuedCodeKind:_w==='recovery'?'recovery':'verification'
},_x||{},{showAuthCodeDialog:rows.length>0});
}

function issuedCodeTexts(_w){
const _y=_w==='recovery';
return{
codeLabel:_y?_1.credentialExportColumnRecoveryCode:_1.credentialExportColumnVerificationCode,
fileName:_y?_1.credentialExportFileRecovery:_1.credentialExportFileVerification,
sheetName:_y?_1.credentialExportSheetRecovery:_1.credentialExportSheetVerification,
emptyText:_y?_1.credentialExportEmptyRecovery:_1.credentialExportEmptyVerification
};
}

function mapPolicy(_z){
const _10=_z||{};
const _11=splitPolicyDateTime(_10.claim_starts_at||_10.claimStartsAt);
const _12=splitPolicyDateTime(_10.claim_ends_at||_10.claimEndsAt);
return{
initialClaimEnabled:Boolean(_10.initial_claim_enabled!==undefined
?_10.initial_claim_enabled:_10.initialClaimEnabled),
allowRecoveryCode:Boolean(_10.allow_recovery_code!==undefined
?_10.allow_recovery_code:_10.allowRecoveryCode),
allowPassphrase:Boolean(_10.allow_passphrase!==undefined
?_10.allow_passphrase:_10.allowPassphrase),
claimStartsDate:_11.date,
claimStartsTime:_11.time,
claimEndsDate:_12.date,
claimEndsTime:_12.time
};
}

function freezeCredentialTargets(rows){
return Object.freeze((rows||[]).map(function(row){
const auth=row&&row.auth||{};
return Object.freeze({
hrId:String(row&&row.id||''),
personId:String(row&&row.personId||''),
accountId:String(row&&row.accountId||''),
organizationId:String(row&&row.organizationId||''),
name:String(row&&row.name||_1.copy_b04a71edad),
pendingClaimId:String(auth.pendingClaimId||''),
hasActiveClaimCode:Boolean(auth.hasActiveClaimCode),
hasActiveInvite:Boolean(auth.hasActiveInvite)
});
}));
}

function cancelMemberKeyboardWait(){
if(!this._memberKeyboardWait)return;
clearTimeout(this._memberKeyboardWait.timer);
this._memberKeyboardWait=null;
}

function leaveMemberPassphrase(){
cancelMemberKeyboardWait.call(this);
this._memberPassphraseNotice=null;
}

module.exports=Behavior({
lifetimes:{detached:leaveMemberPassphrase},
pageLifetimes:{
hide(){
leaveMemberPassphrase.call(this);
if(this.data.memberPassphraseNoticeVisible)this.setData({memberPassphraseNoticeVisible:false});
}
},
data:{
authPersonnelTabs:[],
activeAuthPersonnelTab:'',
authPersonnelLoading:false,
authPersonnelLoaded:{},
authActionLoadingKey:'',
authSearch:'',
authScopeOrganizationId:'',
authScopeOrganizationName:'',
authScopeOptions:[],
authPendingClaims:[],
authEligiblePeople:[],
authRecoveryRequests:[],
authAccounts:[],
authPendingClaimTotal:0,
authEligiblePeopleTotal:0,
authRecoveryRequestTotal:0,
authAccountTotal:0,
selectedAuthClaimIds:[],
selectedAuthEligiblePersonIds:[],
selectedAuthAccountIds:[],
selectedHrMemberIds:[],
hrMemberSelectionCount:0,
hrFilteredSelectableCount:0,
hrCanSelectAll:false,
hrCanInvertSelection:false,
hrCanClearSelection:false,
hrCanIssueVerification:false,
hrCanRevokeVerification:false,
hrCanIssueRecovery:false,
hrCanRevokeRecovery:false,
authPolicy:null,
authPolicyLoading:false,
authPolicyLoadFailed:false,
authBatchOutcome:null,
authOutcomeCopy:{title:_1.batchResultTitle,help:_1.batchUnconfirmedHelp},
authIssuedCodes:[],
authIssuedCodeKind:'verification',
showAuthCodeDialog:false,
showAuthRecoveryDialog:false,
pendingAuthRecovery:null,
authMemberConfirmVisible:false,
authMemberConfirmAction:'',
authMemberConfirmTitle:'',
authMemberConfirmMessage:'',
authMemberConfirmPersonId:'',
authMemberConfirmHrId:'',
authMemberConfirmName:'',
authMemberConfirmFrozen:false,
authMemberConfirmDeviceRowKey:'',
authMemberConfirmActionLabel:'',
detailHrSecurity:null,
detailHrSecurityFailed:false,
detailSecurityFailureText:_1.copy_e58fa637eb,
detailSecurityRetryText:_7.retry,
detailResetPassphraseText:_7.capabilityNames['auth.accounts.resetPassphrase'],
saveMemberProfileText:_8.saveMemberProfile,
memberPassphraseNoticeVisible:false,
memberPassphraseSession:0,
detailPassphraseError:'',
detailHrPassphraseInput:'',
showDetailPassphraseForm:false
},

methods:{
beginAuthBatchOperation(key){
this._authBatchRequest=_3.beginRequest(this,'authBatchOutcome');
this.setData({authActionLoadingKey:key,authBatchOutcome:null});
return this._authBatchRequest;
},
runBatchedAuthAction(options){
const request=this._authBatchRequest||_3.beginRequest(this,'authBatchOutcome');
const _13=(this._hrProfileRawRows||[]).concat(this._authPendingClaimsRaw||[],this._authEligiblePeopleRaw||[],this._authAccountsRaw||[]);
const _14=new Map();
_13.forEach(row=>{
[row.id,row.hrId,row.personId,row.accountId,row.claimId,row.auth&&row.auth.pendingClaimId].filter(Boolean).forEach(id=>_14.set(String(id),row.name||_1.copy_6e1cafa10a));
});
return runBatchedAuthAction(Object.assign({},options,{isCurrent:()=>_3.isRequestCurrent(this,request),onOutcome:(ids,state)=>{
if(!_3.isRequestCurrent(this,request)|| !ids.length)return;
const _15=this.data.authBatchOutcome||{rows:[]};
const _e={confirmed:_1.batchCompleted,rejected:_1.batchRejected,unknown:_1.batchUnconfirmed};
const rows=_15.rows.concat(ids.map(id=>({key:options.idField+':'+id,name:_14.get(String(id))||_1.copy_6e1cafa10a,state,label:_e[state]})));
const counts=Object.keys(_e).map(_16=>({key:_16,label:_e[_16],count:rows.filter(row=>row.state===_16).length}));
this.setData({authBatchOutcome:{rows,counts,expanded:_15.expanded===true,hasUnknown:rows.some(row=>row.state==='unknown')}});
}}));
},
toggleAuthBatchOutcome(){
if(this.data.authBatchOutcome)this.setData({'authBatchOutcome.expanded':!this.data.authBatchOutcome.expanded});
},
initializeAuthPersonnel(){
const _17=[];
if(this.data.canManageAuthPolicy)_17.push({key:'policy',label:_1.copy_aef40f4a64});
const _18=_2.getOrganizations();
const _19=_3.getSnapshot();
const _1a=_19.orgId||'';
const _1b=_19.orgName||'';
const _1c=this.data.isSuperAdmin
?[{id:'',name:_1.copy_d337157f74}].concat(_18)
:[{id:_1a,name:_1b||_1.copy_2b8b8bf904}];
const _1d=_17.some((_d)=>_d.key===this.data.activeAuthPersonnelTab)
?this.data.activeAuthPersonnelTab
:(_17[0]?_17[0].key:'');
const _1e=_1c.find((_d)=>_d.id===this.data.authScopeOrganizationId)
||_1c.find((_d)=>_d.id===_1a)
||_1c[0]
||{id:_1a,name:_1b};
this.setData({
authPersonnelTabs:_17,
activeAuthPersonnelTab:_1d,
authScopeOptions:_1c,
authScopeOrganizationId:_1e.id||'',
authScopeOrganizationName:_1e.name||'',
authPersonnelLoaded:{}
});
return _1d;
},

async loadHrGovernanceRows(){
if(!this.data.canReadAuthGovernance)return new Map();
const request=_3.beginRequest(this,'hrGovernanceRows');
const organizationId=_3.getSnapshot().orgId||'';
const _p=await callFunction({name:'listHrGovernance',data:{organizationId}});
if(!_3.isRequestCurrent(this,request))return new Map();
if(_p.status!=='success')throw createResultError(_p,_1.copy_e58fa637eb);
const _f=new Set(this.data.selectedHrMemberIds||[]);
const rows=(_p.rows||[]).map((_d)=>decorateGovernanceRow(_d,_f.has(String(_d.hrId||_d.id||''))));
this._hrGovernanceRows=rows;
this._hrGovernanceByHrId=new Map(rows.map((_d)=>[String(_d.hrId||_d.id||''),_d]));
return this._hrGovernanceByHrId;
},

mergeHrGovernanceRows(_1f,_1g){
const _f=new Set(this.data.selectedHrMemberIds||[]);
return(_1f||[]).map((row)=>{
const _1h=_1g&&_1g.get(String(row.id||''));
const _1i=_1h?Object.assign({},row,_1h,{
id:row.id,
hrId:row.id,
name:row.name,
studentId:row.studentId,
membershipId:row.membershipId,
membershipStatus:row.membershipStatus,
joinedAt:row.joinedAt,
leftAt:row.leftAt,
assignments:row.assignments,
assignmentNatures:row.assignmentNatures,
departments:row.departments,
identities:row.identities,
workGroups:row.workGroups,
assignmentCount:row.assignmentCount,
auditStatus:row.auditStatus,
reviewStatus:row.reviewStatus,
isComplete:row.isComplete
}):row;
const _1j=decorateGovernanceRow(_1i,_f.has(String(row.id||'')));

_1j.auditStatusText=describeProfile(row,_6).statusText;
return this.applyHrGovernancePermissions(_1j);
});
},

applyHrGovernancePermissions(row){
const current=row||{};
const _1k=this.data.authorizationEnforced;
const _1l=this.data.canVerifyIdentity&&(!_1k||current.canVerifyIdentity===true);
const _1m=this.data.canGlobalAccountManage&&(!_1k||current.canGlobalAccountManage===true);
const _1n=current.accountOperations?current.accountOperations.manageRecoveryCode===true
:_1m&&(!_1k||(this.data.canRecoverAccounts&&current.canRecoverAccount===true));
const _1o=current.membershipStatus!=='left'&&(current.accountOperations
?current.accountOperations.unbindWechat===true:_1m);
const _1p=Object.assign({},current,{
canIssueVerification:Boolean(_1l&&current.canIssueVerification),
canRevokeVerification:Boolean(_1l&&current.canRevokeVerification),
canIssueRecovery:Boolean(_1n&&current.canIssueRecovery),
canRevokeRecovery:Boolean(_1n&&current.canRevokeRecovery),
canUnbindWechat:Boolean(_1o&&current.canUnbindWechat),
wechatBindingText:_1o&&current.accountId
?current.wxBindStatus==='bound'?_1.copy_171e9799a7
:current.wxBindStatus==='unbound'?_1.copy_ba9b0425fd:_1.bindingStatusUnknown
:''
});
const _1q=Boolean(row&&row.membershipStatus!=='left'&&(
_1p.canIssueVerification||_1p.canRevokeVerification
||_1p.canIssueRecovery||_1p.canRevokeRecovery
));
return Object.assign(_1p,{canSelectForAuth:_1q});
},

canOperateHrAccount(_1r,_1s){
const row=_1s||this.data.detailHrGovernance;
const _1t=this.data.detailHrSecurity;
if(row&&row.accountOperations){
return row.accountOperations[_1r]===true&&(!_1t|| !_1t.accountOperations||_1t.accountOperations[_1r]===true);
}
return this.data.canGlobalAccountManage&&(_1r!=='approveRecovery'|| !this.data.authorizationEnforced||this.data.canRecoverAccounts);
},

canLoadHrAccountSecurity(row){
if(!row|| !row.personId)return false;
const _1u=row.accountOperations;
return _1u?['read','resetPassphrase','revokeSession'].some(_1r=>_1u[_1r]===true)
:this.data.canGlobalAccountManage;
},

buildHrMemberActionState(rows,_1v){
const _1w=Array.isArray(rows)?rows:[];
const _1x=new Set(_1w
.filter((_d)=>_d.canSelectForAuth)
.map((_d)=>String(_d.id||''))
.filter(Boolean));
const _f=Array.from(new Set((_1v||this.data.selectedHrMemberIds||[])
.map(String)
.filter((id)=>_1x.has(id))));
const _1y=new Set(_f);
const _1z=_1w.filter((_d)=>_1y.has(String(_d.id||'')));
return{
selectedHrMemberIds:_f,
hrMemberSelectionCount:_f.length,
hrFilteredSelectableCount:_1x.size,
hrCanSelectAll:_1x.size>0&&_f.length<_1x.size,
hrCanInvertSelection:_1x.size>0,
hrCanClearSelection:_f.length>0,
hrCanIssueVerification:_1z.some((_d)=>_d.canIssueVerification),
hrCanRevokeVerification:_1z.some((_d)=>_d.canRevokeVerification),
hrCanIssueRecovery:_1z.some((_d)=>_d.canIssueRecovery),
hrCanRevokeRecovery:_1z.some((_d)=>_d.canRevokeRecovery)
};
},

getHrGovernanceRow(hrId){
const _20=String(hrId||this.data.detailHrId||'');
if(!_20)return null;
return(this._hrProfileRawRows||[]).find((_d)=>String(_d.id||'')===_20)||null;
},

onHrMemberCardTap(e){
if(this.data.canVerifyIdentity||this.data.canGlobalAccountManage){
this.toggleHrMemberSelection(e);
}else{
this.openHrPersonDetail(e);
}
},

toggleHrMemberSelection(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
if(!hrId)return;
const row=this.getHrGovernanceRow(hrId);
if(!row|| !row.canSelectForAuth)return;
const _f=new Set(this.data.selectedHrMemberIds||[]);
if(_f.has(hrId))_f.delete(hrId);else _f.add(hrId);
this.setData({selectedHrMemberIds:Array.from(_f)});
this.refreshHrMemberSelection();
},

selectAllFilteredHrMembers(){
const ids=(this._hrProfileFilteredRows||[])
.filter((_d)=>_d.canSelectForAuth)
.map((_d)=>String(_d.id||''))
.filter(Boolean);
this.setData({selectedHrMemberIds:ids});
this.refreshHrMemberSelection();
},

invertFilteredHrMembers(){
const _f=new Set(this.data.selectedHrMemberIds||[]);
const ids=(this._hrProfileFilteredRows||[])
.filter((_d)=>_d.canSelectForAuth)
.map((_d)=>String(_d.id||''))
.filter(Boolean)
.filter((id)=> !_f.has(id));
this.setData({selectedHrMemberIds:ids});
this.refreshHrMemberSelection();
},

clearHrMemberSelection(){
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
},

refreshHrMemberSelection(){
const _21=this.buildHrMemberActionState(
this._hrProfileFilteredRows||[],
this.data.selectedHrMemberIds||[]
);
const _f=new Set(_21.selectedHrMemberIds);
const apply=(row)=>Object.assign({},row,{selected:_f.has(String(row.id||''))});
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(apply);
this._hrProfileFilteredRows=(this._hrProfileFilteredRows||[]).map(apply);
this.setData(Object.assign({},_21,{
hrProfileRows:(this.data.hrProfileRows||[]).map(apply)
}));
},

getSelectedHrGovernanceRows(){
const _f=new Set(this.data.selectedHrMemberIds||[]);
return(this._hrProfileFilteredRows||[]).filter((_d)=>_f.has(String(_d.id||'')));
},

patchHrGovernance(personId,patch,rowPatch){
this.patchHrGovernanceBatch([{personId,patch,rowPatch}]);
},

patchHrGovernanceBatch(_22,_23){
const _24=new Map();
(_22||[]).forEach((_25)=>{
const personId=String(_25&&_25.personId||'');
if(!personId)return;
const _15=_24.get(personId)||{patch:{},rowPatch:{}};
_24.set(personId,{
patch:Object.assign({},_15.patch,_25.patch||{}),
rowPatch:Object.assign({},_15.rowPatch,_25.rowPatch||{})
});
});
if(!_24.size)return;
const apply=(row)=>{
const _20=_24.get(String(row.personId||''));
if(!_20)return row;
return this.applyHrGovernancePermissions(decorateGovernanceRow(Object.assign({},row,_20.rowPatch,{
auth:Object.assign({},row.auth||{},_20.patch)
}),row.selected));
};
const _26=new Map();
let _27=false;
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(row=>{
const _28=apply(row);
if(_28!==row){
_26.set(row.id,_28);
if(row.accountState!==_28.accountState||row.wxBindStatus!==_28.wxBindStatus)_27=true;
}
return _28;
});
const _29=Object.assign(this.buildHrGovernanceListUpdates(_26,_27),_23);
const _2a=this.data.detailHrGovernance;
const _2b=_2a&&_24.get(String(_2a.personId||''));
if(_2b){
_29.detailHrGovernance=apply(_2a);
_29.detailHrGovernance.selected=_29.selectedHrMemberIds.includes(String(_2a.id||''));
const _1t=this.data.detailHrSecurity;
if(_2b.patch.activeSessionCount===0&&_1t&&_1t.personId===_2a.personId){
_29['detailHrSecurity.sessions']=[];
_29['detailHrSecurity.devices']=[];
if(_2b.rowPatch.wxBindStatus)_29['detailHrSecurity.bindingStatus']=_2b.rowPatch.wxBindStatus;
}
}
this.setData(_29);
},

async issueHrMemberVerificationCode(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_d)=>String(_d.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.personId)return _0('changed');
this.setData({authActionLoadingKey:'member-verify-'+hrId});
try{
let _2c;
if(row.auth&&row.auth.pendingClaimId){
const _p=await callFunction({name:'admin/auth/claims',data:{
action:'issue_code',claimId:row.auth.pendingClaimId,
expiresInHours:this.data.verificationCodeHours
}});
if(_p.status!=='success'|| !_p.verificationCode)throw createResultError(_p);
_2c={key:row.auth.pendingClaimId,personName:row.name,studentId:row.studentId,code:_p.verificationCode};
this.patchHrGovernance(row.personId,{hasActiveClaimCode:true});
}else{
const _p=await callFunction({name:'admin/auth/claims',data:{
action:'issue_invites',personIds:[row.personId],
organizationId:row.organizationId||_3.getSnapshot().orgId||'',
expiresInHours:this.data.verificationCodeHours
}});
const _d=_p.status==='success'&&_p.issued&&_p.issued[0];
if(!_d|| !_d.code)throw createResultError(_p);
_2c={key:_d.inviteId||row.personId,personName:row.name,studentId:row.studentId,code:_d.code};
this.patchHrGovernance(row.personId,{hasActiveInvite:true});
}
this.setData(issuedCodesDialogData('verification',[_2c]));
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async issueSelectedHrVerificationCodes(){
const rows=this.getSelectedHrGovernanceRows().filter((_d)=>_d.canIssueVerification);
if(this.data.authActionLoadingKey)return;
if(!rows.length)return _0('changed');
const _2d=rows.filter((_d)=>_d.auth&&_d.auth.pendingClaimId);
const _2e=rows.filter((_d)=>_d.personId&&_d.auth&& !_d.auth.pendingClaimId&& !_d.auth.hasBindingHistory);
if(!_2d.length&& !_2e.length)return showShortToast(_1.copy_0bc2266433);
const _2f=this.beginAuthBatchOperation('member-verify-batch');
try{
const _2c=[];
const _2g=[];
if(_2d.length){
const _14=new Map(_2d.map((_d)=>[_d.auth.pendingClaimId,_d]));
const _p=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_codes',idField:'claimIds',
ids:_2d.map((_d)=>_d.auth.pendingClaimId),batchSize:50,
failureMessage:_1.copy_d7ceb7b422,
extraData:{expiresInHours:this.data.verificationCodeHours}
});
flattenIssued(_p).forEach((_d)=>{
const row=_14.get(_d.claimId);
if(row){
_2c.push({key:_d.claimId,personName:row.name,studentId:row.studentId,code:_d.verificationCode});
_2g.push({personId:row.personId,patch:{hasActiveClaimCode:true}});
}
});
}
if(_2e.length){
const _p=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_invites',idField:'personIds',
ids:_2e.map((_d)=>_d.personId),batchSize:100,
failureMessage:_1.copy_d7ceb7b422,
extraData:{
organizationId:_3.getSnapshot().orgId||'',
expiresInHours:this.data.verificationCodeHours
}
});
const _2h=new Map(_2e.map((_d)=>[String(_d.personId),_d]));
flattenIssued(_p).forEach((_d)=>{
const row=_2h.get(String(_d.personId));
if(row){
_2c.push({key:_d.inviteId||_d.personId,personName:row.name,studentId:row.studentId,code:_d.code});
_2g.push({personId:row.personId,patch:{hasActiveInvite:true}});
}
});
}
if(!_2c.length)return _0('unknown');
this.patchHrGovernanceBatch(_2g);
this.setData(issuedCodesDialogData('verification',_2c,{selectedHrMemberIds:[]}));
this.refreshHrMemberSelection();
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

_openCredentialRevokeConfirm(_w,rows,_2i){
const _2j=_w==='verification';
if((_2j&& !this.data.canVerifyIdentity)
||(!_2j&& !(_2i?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode'))))return _0('forbidden');
const targets=freezeCredentialTargets(rows);
if(this.data.authActionLoadingKey)return;
if(!targets.length)return _0('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:_2j?'verification-code-revoke':'recovery-code-revoke',
authMemberConfirmActionLabel:_1.credentialRevokeAction,
authMemberConfirmTitle:_2j
?(_2i?_1.verificationRevokeBatchTitle:_1.verificationRevokeTitle)
:(_2i?_1.recoveryRevokeBatchTitle:_1.recoveryRevokeTitle),
authMemberConfirmMessage:_2j
?_1.verificationRevokeMessage
:_1.recoveryRevokeMessage,
authMemberConfirmPersonId:'',
authMemberConfirmHrId:'',
authMemberConfirmName:_2i
?_1.selectedCredentialMembers(targets.length)
:targets[0].name,
authMemberConfirmFrozen:false,
authMemberConfirmDeviceRowKey:''
},{targets,isBatch:Boolean(_2i)});
},

revokeHrMemberVerificationCode(e){
if(!this.data.canVerifyIdentity)return _0('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_d)=>String(_d.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.personId|| !row.canRevokeVerification)return _0('changed');
this._openCredentialRevokeConfirm('verification',[row],false);
},

async _revokeHrVerificationTargets(targets,_2i){
if(!this.data.canVerifyIdentity)return _0('forbidden');
if(this.data.authActionLoadingKey)return;
if(!targets|| !targets.length)return _0('changed');
const _2k=_2i?'member-verify-revoke-batch':'member-verify-revoke-'+targets[0].hrId;
const _2f=this.beginAuthBatchOperation(_2k);
try{
if(!_2i){
const _20=targets[0];
const _2l=Boolean(_20.pendingClaimId&&_20.hasActiveClaimCode);
const _p=await callFunction({name:'admin/auth/claims',data:_2l?{
action:'revoke_codes',claimIds:[_20.pendingClaimId]
}:{
action:'revoke_invites',personIds:[_20.personId],organizationId:_20.organizationId||_3.getSnapshot().orgId||''
}});
if(!_3.isRequestCurrent(this,_2f))return;
if(_p.status!=='success')throw createResultError(_p);
this.patchHrGovernance(_20.personId,_2l
?{hasActiveClaimCode:false}
:{hasActiveInvite:false});
showShortToast(_1.copy_8832186f8b,'success');
return;
}
const _2d=targets.filter((_d)=>_d.pendingClaimId&&_d.hasActiveClaimCode);
const _2e=targets.filter((_d)=>_d.personId&&_d.hasActiveInvite);
const results=[];
const _2g=[];
if(_2d.length){
const _p=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_codes',idField:'claimIds',
ids:_2d.map((_d)=>_d.pendingClaimId),batchSize:50,
failureMessage:_1.copy_e9798c95c0
});
results.push(_p);
const _2m=new Map(_2d.map((_d)=>[String(_d.pendingClaimId),_d]));
_p.completedIds.forEach((claimId)=>{
const _20=_2m.get(String(claimId));
if(_20)_2g.push({personId:_20.personId,patch:{hasActiveClaimCode:false}});
});
}
if(_2e.length){
const _p=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_invites',idField:'personIds',
ids:_2e.map((_d)=>_d.personId),batchSize:100,
failureMessage:_1.copy_e9798c95c0,
extraData:{organizationId:_3.getSnapshot().orgId||''}
});
results.push(_p);
const _2n=new Map(_2e.map((_d)=>[String(_d.personId),_d]));
_p.completedIds.forEach((personId)=>{
const _20=_2n.get(String(personId));
if(_20)_2g.push({personId:_20.personId,patch:{hasActiveInvite:false}});
});
}
this.patchHrGovernanceBatch(_2g);
const _2o=results.reduce((sum,_p)=>sum+_p.failures.length,0);
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
showShortToast(_2o?_1.copy_e9798c95c0:_1.copy_8832186f8b,_2o?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

revokeSelectedHrVerificationCodes(){
if(!this.data.canVerifyIdentity)return _0('forbidden');
const rows=this.getSelectedHrGovernanceRows().filter((_d)=>_d.canRevokeVerification);
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(_1.copy_f250d102a5);
this._openCredentialRevokeConfirm('verification',rows,true);
},

async issueHrMemberRecoveryCode(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_d)=>String(_d.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !this.canOperateHrAccount('manageRecoveryCode',row)|| !row.accountId)return _0('changed');
this.setData({authActionLoadingKey:'member-recovery-'+hrId});
try{
const _p=await callFunction({name:'admin/auth/recoveries',data:{
action:'issue_codes',accountIds:[row.accountId],organizationId:row.organizationId||_3.getSnapshot().orgId||''
}});
const _d=_p.status==='success'&&_p.issued&&_p.issued[0];
if(!_d|| !_d.code)throw createResultError(_p);
this.patchHrGovernance(row.personId,{hasRecoveryCode:true});
this.setData(issuedCodesDialogData('recovery',[{
key:row.accountId,personName:row.name,studentId:_d.studentId||row.studentId,code:_d.code
}]));
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async changeSelectedHrRecoveryCodes(_2p){
if(!this.data.canGlobalAccountManage)return _0('forbidden');
if(_2p)return this.revokeSelectedHrRecoveryCodes();
const rows=this.getSelectedHrGovernanceRows().filter((_d)=>(
_d.canIssueRecovery
));
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(_1.copy_3947b0ede8);
const _2f=this.beginAuthBatchOperation('member-recovery-batch');
try{
const _p=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'issue_codes',idField:'accountIds',
ids:rows.map((_d)=>_d.accountId),batchSize:100,
failureMessage:_1.copy_e5392c8b50,
extraData:{organizationId:_3.getSnapshot().orgId||''}
});
const _2q=new Map(rows.map((_d)=>[String(_d.accountId),_d]));
const _2g=[];
const _2c=flattenIssued(_p).map((_d)=>{
const row=_2q.get(String(_d.accountId));
if(row)_2g.push({personId:row.personId,patch:{hasRecoveryCode:true}});
return{
key:_d.accountId,
personName:_d.name||row&&row.name||_1.copy_6e1cafa10a,
studentId:_d.studentId||row&&row.studentId||'',
code:_d.code
};
});
if(!_2c.length)return _0('unknown');
this.setData(issuedCodesDialogData('recovery',_2c));
this.patchHrGovernanceBatch(_2g);
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

issueSelectedHrRecoveryCodes(){
return this.changeSelectedHrRecoveryCodes(false);
},

revokeSelectedHrRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return _0('forbidden');
const rows=this.getSelectedHrGovernanceRows().filter((_d)=>_d.canRevokeRecovery);
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(_1.copy_3947b0ede8);
this._openCredentialRevokeConfirm('recovery',rows,true);
},

revokeHrMemberRecoveryCode(e){
if(!this.canOperateHrAccount('manageRecoveryCode'))return _0('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_d)=>String(_d.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.accountId|| !row.canRevokeRecovery)return _0('changed');
this._openCredentialRevokeConfirm('recovery',[row],false);
},

async _revokeHrRecoveryTargets(targets,_2i){
if(!(_2i?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode'))
|| !targets|| !targets.length)return _0('changed');
if(this.data.authActionLoadingKey)return;
const _2k=_2i?'member-recovery-revoke':'member-recovery-revoke-'+targets[0].hrId;
const _2f=this.beginAuthBatchOperation(_2k);
try{
if(!_2i){
const _20=targets[0];
const _p=await callFunction({name:'admin/auth/recoveries',data:{
action:'revoke_codes',
accountIds:[_20.accountId],
organizationId:_20.organizationId||_3.getSnapshot().orgId||''
}});
if(!_3.isRequestCurrent(this,_2f))return;
if(_p.status!=='success')throw createResultError(_p);
this.patchHrGovernance(_20.personId,{hasRecoveryCode:false});
showShortToast(_1.copy_42e9898395,'success');
return;
}
const _p=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'revoke_codes',idField:'accountIds',
ids:targets.map((_d)=>_d.accountId),batchSize:100,
failureMessage:_1.copy_5254a703ec,
extraData:{organizationId:_3.getSnapshot().orgId||''}
});
const _2q=new Map(targets.map((_d)=>[String(_d.accountId),_d]));
const _2g=[];
_p.completedIds.forEach((id)=>{
const _20=_2q.get(String(id));
if(_20)_2g.push({personId:_20.personId,patch:{hasRecoveryCode:false}});
});
this.patchHrGovernanceBatch(_2g);
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
showShortToast(_p.failures.length?_1.copy_5254a703ec:_1.copy_42e9898395,_p.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

switchAuthPersonnelTab(e){
const key=String(e.currentTarget.dataset.key||'');
if(!key||key===this.data.activeAuthPersonnelTab)return;
this.setData({activeAuthPersonnelTab:key,authSearch:''});
this.loadAuthPersonnel();
},

onAuthScopeChange(e){
const _2r=this.data.authScopeOptions[Number(e.detail.value||0)];
if(!_2r||_2r.id===this.data.authScopeOrganizationId)return;
this._authPendingClaimsRaw=[];
this._authEligiblePeopleRaw=[];
this._authRecoveryRequestsRaw=[];
this._authAccountsRaw=[];
this.setData({
authScopeOrganizationId:_2r.id||'',
authScopeOrganizationName:_2r.name||'',
authPersonnelLoaded:{},
authSearch:'',
authPendingClaimTotal:0,
authEligiblePeopleTotal:0,
authRecoveryRequestTotal:0,
authAccountTotal:0,
selectedAuthClaimIds:[],
selectedAuthEligiblePersonIds:[],
selectedAuthAccountIds:[]
});
this.loadAuthPersonnel(true);
},

onAuthSearchInput(e){
const authSearch=String(e.detail.value||'').trim();
this.setData({authSearch});
this.applyAuthPersonnelFilter(authSearch);
},

clearAuthSearch(){
this.setData({authSearch:''});
this.applyAuthPersonnelFilter('');
},

applyAuthPersonnelFilter(_j){
const _2s=new Set(this.data.selectedAuthClaimIds||[]);
const _2t=new Set(this.data.selectedAuthEligiblePersonIds||[]);
const _2u=new Set(this.data.selectedAuthAccountIds||[]);
this.setData({
authPendingClaims:(this._authPendingClaimsRaw||[]).filter((_d)=>matchesKeyword(_d,_j))
.map((_d)=>Object.assign({},_d,{selected:_2s.has(_d.id)})),
authEligiblePeople:(this._authEligiblePeopleRaw||[]).filter((_d)=>matchesKeyword(_d,_j))
.map((_d)=>Object.assign({},_d,{selected:_2t.has(_d.personId)})),
authRecoveryRequests:(this._authRecoveryRequestsRaw||[]).filter((_d)=>matchesKeyword(_d,_j)),
authAccounts:(this._authAccountsRaw||[]).filter((_d)=>matchesKeyword(_d,_j))
.map((_d)=>Object.assign({},_d,{selected:_2u.has(_d.accountId)}))
});
},

async loadAuthPersonnel(_2v,_2w){
const tab=_2w||this.data.activeAuthPersonnelTab;
if(!tab||this.data.authPersonnelLoading)return;
if(!_2v&&this.data.authPersonnelLoaded[tab]){
this.applyAuthPersonnelFilter(this.data.authSearch);
return;
}
const request=_3.beginRequest(this,'authPersonnel-'+tab);
this.setData({authPersonnelLoading:true});
try{
if(tab==='onboarding')await this.loadAuthOnboarding();
if(tab==='accounts')await this.loadAuthAccounts();
if(tab==='policy')await this.loadAuthPolicy();
if(!_3.isRequestCurrent(this,request))return;
this.setData({
authPersonnelLoaded:Object.assign({},this.data.authPersonnelLoaded,{[tab]:true})
});
this.applyAuthPersonnelFilter(this.data.authSearch);
}catch(error){
if(!_3.isRequestCurrent(this,request))return;
showShortToast(getErrorText(error,_1.copy_e58fa637eb));
}finally{
if(_3.isRequestCurrent(this,request))this.setData({authPersonnelLoading:false});
}
},

async loadAuthOnboarding(){
const organizationId=this.data.authScopeOrganizationId;
const _2x=await callFunction({name:'listHrGovernance',data:{organizationId}});
const results=await Promise.all([
callFunction({name:'admin/auth/claims',data:{
action:'list',limit:_a,organizationId
}})
]);
if(results[0].status!=='success'||_2x.status!=='success'){
throw createResultError(results[0],_1.copy_e58fa637eb);
}
this._authPendingClaimsRaw=(results[0].list||[]).map(decorateClaim);
this._authEligiblePeopleRaw=uniquePeople((_2x.rows||[])
.filter((_d)=>_d.auth&& !_d.auth.hasBindingHistory)
.map((_d)=>Object.assign({},_d,{
hasActiveInvite:Boolean(_d.auth.hasActiveInvite),
selected:false
})));
this.setData({
authPendingClaimTotal:this._authPendingClaimsRaw.length,
authEligiblePeopleTotal:this._authEligiblePeopleRaw.length,
selectedAuthClaimIds:[],
selectedAuthEligiblePersonIds:[]
});
},

async loadAuthAccounts(){
const organizationId=this.data.authScopeOrganizationId;
const _2x=await callFunction({name:'listHrGovernance',data:{organizationId}});
const results=await Promise.all([
callFunction({name:'admin/auth/recoveries',data:{
action:'list',limit:_a,organizationId
}}),
callFunction({name:'admin/auth/accounts',data:{
action:'list',limit:_a,organizationId
}})
]);
if(results[0].status!=='success'||results[1].status!=='success'||_2x.status!=='success'){
throw createResultError(results.find(_p=>_p.status!=='success'),_1.copy_e58fa637eb);
}
this._authRecoveryRequestsRaw=(results[0].list||[]).map(decorateClaim);
const _2y=new Map((results[1].list||[]).map((_d)=>[String(_d.personId||''),_d]));
this._authAccountsRaw=(_2x.rows||[]).filter((_d)=>_d.accountId).map((_d)=>{
const _2z=_2y.get(String(_d.personId||''))||{};
const auth=_d.auth||{};
return decorateAccount(Object.assign({},_2z,_d,{
accountId:_d.accountId||_2z.accountId,
accountStatus:auth.status||_2z.accountStatus,
hasRecoveryCode:Boolean(auth.hasRecoveryCode),
activeSessionCount:Number(auth.activeSessionCount||_2z.activeSessionCount||0),
hasPendingClaim:Boolean(auth.hasPendingClaim||_2z.hasPendingClaim),
hasActiveInvite:Boolean(auth.hasActiveInvite||_2z.hasActiveInvite)
}));
});
this.setData({
authRecoveryRequestTotal:this._authRecoveryRequestsRaw.length,
authAccountTotal:this._authAccountsRaw.length,
selectedAuthAccountIds:[]
});
},

async loadAuthPolicy(){
if(this.data.authPolicyLoading)return;
const request=_3.beginRequest(this,'authPolicyLoad');
this.setData({authPolicyLoading:true,authPolicyLoadFailed:false});
try{
const _p=await callFunction({name:'admin/auth/policy',data:{action:'get'}});
if(!_3.isRequestCurrent(this,request))return;
if(_p.status!=='success')throw createResultError(_p,_1.copy_e58fa637eb);
this.setData({authPolicy:mapPolicy(_p.policy),authPolicyLoadFailed:false});
}catch(error){
if(!_3.isRequestCurrent(this,request))return;
this.setData({authPolicyLoadFailed:true});
throw error;
}finally{
if(_3.isRequestCurrent(this,request))this.setData({authPolicyLoading:false});
}
},

retryAuthPolicy(){
this.loadAuthPolicy().catch(()=>{
showShortToast(_1.copy_439c4fcf37);
});
},

toggleAuthClaimSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const _f=new Set(this.data.selectedAuthClaimIds||[]);
if(_f.has(id))_f.delete(id);else _f.add(id);
this.setData({selectedAuthClaimIds:Array.from(_f)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

toggleAuthEligibleSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const _f=new Set(this.data.selectedAuthEligiblePersonIds||[]);
if(_f.has(id))_f.delete(id);else _f.add(id);
this.setData({selectedAuthEligiblePersonIds:Array.from(_f)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

toggleAuthAccountSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const _f=new Set(this.data.selectedAuthAccountIds||[]);
if(_f.has(id))_f.delete(id);else _f.add(id);
this.setData({selectedAuthAccountIds:Array.from(_f)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthClaims(){
this.setData({selectedAuthClaimIds:this.data.authPendingClaims.map((_d)=>_d.id)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthEligible(){
this.setData({selectedAuthEligiblePersonIds:this.data.authEligiblePeople.map((_d)=>_d.personId)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthAccounts(){
const _30=this.data.authAccounts
.filter((_d)=>_d.accountStatus!=='frozen')
.map((_d)=>_d.accountId);
this.setData({selectedAuthAccountIds:_30});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

clearAuthSelection(){
this.setData({
selectedAuthClaimIds:[],
selectedAuthEligiblePersonIds:[],
selectedAuthAccountIds:[]
});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

async issueAuthClaimCode(e){
const claimId=String(e.currentTarget.dataset.id||'');
const _31=String(e.currentTarget.dataset.name||'');
if(this.data.authActionLoadingKey)return;
if(!claimId)return _0('changed');
const _32=(this._authPendingClaimsRaw||[]).find((_d)=>String(_d.id||'')===claimId);
this.setData({authActionLoadingKey:'claim-'+claimId});
try{
const _p=await callFunction({name:'admin/auth/claims',data:{
action:'issue_code',claimId,
expiresInHours:this.data.verificationCodeHours
}});
if(_p.status!=='success'|| !_p.verificationCode){
throw createResultError(_p);
}
this._authPendingClaimsRaw=(this._authPendingClaimsRaw||[]).map((_d)=>
_d.id===claimId?Object.assign({},_d,{hasActiveCode:true}):_d);
this.setData(issuedCodesDialogData('verification',[{
key:claimId,
personName:_31,
studentId:_32?_32.studentId:'',
code:_p.verificationCode
}]));
this.applyAuthPersonnelFilter(this.data.authSearch);
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async issueSelectedAuthClaimCodes(){
const ids=this.data.selectedAuthClaimIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _33={};
(this._authPendingClaimsRaw||[]).forEach((_d)=>{_33[_d.id]=_d;});
const _2f=this.beginAuthBatchOperation('claim-batch');
try{
const _v=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_codes',idField:'claimIds',
ids,batchSize:50,failureMessage:_1.copy_9662ceba48,
extraData:{expiresInHours:this.data.verificationCodeHours}
});
const _2c=flattenIssued(_v).map((_d)=>({
key:_d.claimId,
personName:_33[_d.claimId]&&_33[_d.claimId].name||_1.copy_87e91ac4b4,
studentId:_33[_d.claimId]?_33[_d.claimId].studentId:'',
code:_d.verificationCode
}));
const _f=new Set(_2c.map((_d)=>_d.key));
this._authPendingClaimsRaw=(this._authPendingClaimsRaw||[]).map((_d)=>
_f.has(_d.id)?Object.assign({},_d,{hasActiveCode:true}):_d);
this.setData(issuedCodesDialogData('verification',_2c,{selectedAuthClaimIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(_v.failures.length)showShortToast(_1.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

async issueSelectedInitialCodes(){
const ids=this.data.selectedAuthEligiblePersonIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _2f=this.beginAuthBatchOperation('invite-batch');
try{
const _v=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_invites',idField:'personIds',
ids,batchSize:100,failureMessage:_1.copy_9662ceba48,
extraData:{
organizationId:this.data.authScopeOrganizationId,
expiresInHours:this.data.verificationCodeHours
}
});
const _2c=flattenIssued(_v).map((_d)=>({
key:_d.inviteId||_d.personId,
personId:_d.personId,
personName:_d.name,
studentId:_d.studentId,
code:_d.code
}));
const _f=new Set(_2c.map((_d)=>_d.personId));
this._authEligiblePeopleRaw=(this._authEligiblePeopleRaw||[]).map((_d)=>
_f.has(_d.personId)?Object.assign({},_d,{hasActiveInvite:true}):_d);
this.setData(issuedCodesDialogData('verification',_2c,{selectedAuthEligiblePersonIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(_v.failures.length)showShortToast(_1.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

async revokeSelectedInitialCodes(){
const ids=this.data.selectedAuthEligiblePersonIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _2f=this.beginAuthBatchOperation('invite-revoke');
try{
const _v=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_invites',idField:'personIds',
ids,batchSize:100,failureMessage:_1.copy_8351ecc192,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const _f=new Set(_v.completedIds);
this._authEligiblePeopleRaw=(this._authEligiblePeopleRaw||[]).map((_d)=>
_f.has(_d.personId)?Object.assign({},_d,{hasActiveInvite:false}):_d);
this.setData({selectedAuthEligiblePersonIds:[]});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(_v.failures.length?_1.copy_fe17a0abf0:_1.copy_4b5b472953,
_v.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

openAuthRecoveryDialog(e){
if(!this.canOperateHrAccount('approveRecovery'))return _0('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const _34=(this._authRecoveryRequestsRaw||[]).find((_d)=>_d.id===id)
||(()=>{
const row=(this._hrProfileRawRows||[]).find((_d)=>_d.auth&&_d.auth.pendingRecoveryId===id);
return row?Object.assign({},row,{id}):null;
})();
if(_34)this._openMemberAccountDialog({showAuthRecoveryDialog:true,pendingAuthRecovery:_34});
},

closeAuthRecoveryDialog(){
if(this.data.authActionLoadingKey)return;
this.setData({showAuthRecoveryDialog:false,pendingAuthRecovery:null});
},

retryDetailHrSecurity(){
const row=this.data.detailHrGovernance;
if(row&& !this.data.detailHrReadOnly)return this.loadDetailHrSecurity(row.personId);
},

async loadDetailHrSecurity(personId,_35){
if(!this.canLoadHrAccountSecurity(this.data.detailHrGovernance))return;
if(!personId)return;
const _36=String(personId);
const _37=Number(_35||this._hrPersonDetailRequestId||0);
const request=_3.beginRequest(this,'hrAccountSecurity');
const current=()=>_3.isRequestCurrent(this,request)
&&Number(this._hrPersonDetailRequestId||0)===_37
&&String((this.data.detailHrGovernance||{}).personId||'')===_36
&&this.data.showHrPersonDetail;
if(this.data.detailHrSecurityFailed)this.setData({detailHrSecurityFailed:false});
try{
const _p=await callFunction({name:'admin/auth/security',data:{personId}});
if(!current())return;
const _1u=_p&&_p.accountOperations;
const _38=_1u&&_1u.revokeSession===true&& !_1u.read&& !_1u.resetPassphrase
&&Array.isArray(_p.sessions);
if(!_p||_p.status!=='success'||(!_38&&typeof _p.passphraseSet!=='boolean')){
this.setData({detailHrSecurity:null,detailHrSecurityFailed:true});
return;
}
const _39=this.data.detailHrGovernance.auth||{};
const passphraseSet=_38
?(_1u.revokePassphrase&&typeof _39.hasPassphrase==='boolean'?_39.hasPassphrase:null)
:_p.passphraseSet;
const sessions=(_p.sessions||[]).map(function(_d){
return Object.assign({},_d,{
lastSeenText:_d.lastSeenAt
?formatAuditDetailTime(_d.lastSeenAt,_d.lastSeenAtReviewStatus)
:_1.copy_cb56cac0f1
});
});

const _3a=Array.isArray(_p.devices)&&_p.devices.length
?_p.devices
:sessions.map(function(_d){
return Object.assign({},_d,{
deviceKey:'',
sessionId:_d.id,
sessionCount:1,
recognized:_d.recognized!==false
});
});
const devices=_3a.map(function(_d){
const sessionId=String(_d.sessionId||'');
const deviceKey=String(_d.deviceKey||'');
return Object.assign({},_d,{
sessionId,
deviceKey,
_rowKey:deviceKey?'device:'+deviceKey:'session:'+sessionId,
lastSeenText:_d.lastSeenAt
?formatAuditDetailTime(_d.lastSeenAt,_d.lastSeenAtReviewStatus)
:_1.copy_cb56cac0f1
});
});
this.setData({
detailHrSecurity:{
personId:_36,
account:_p.account||null,
accountExists:Boolean(_p.accountExists),
accountOperations:_p.accountOperations||null,
bindingStatus:_p.bindingStatus||'',
passphraseSet,
sessions,
devices
}
});
}catch(error){
if(current())this.setData({detailHrSecurity:null,detailHrSecurityFailed:true});
}
},

releaseMemberDetailInput(){
cancelMemberKeyboardWait.call(this);
if(this._dialogFocus&&this._dialogFocus.body==='profileReject'){
_4.stop(this);
if(typeof wx.hideKeyboard==='function'){
try{wx.hideKeyboard({});}catch(_){}
}
}else if(this._dialogFocus&&this._dialogFocus.body==='member')_4.stop(this);
},

toggleDetailPassphraseForm(){
if(this.data.authActionLoadingKey||this.data.savingDetailHr||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible
||this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.data.showDetailPassphraseForm&& !this.canOperateHrAccount('resetPassphrase'))return this.showMemberPassphraseNotice(_8.passphraseForbidden);
this.setData({
showDetailPassphraseForm:!this.data.showDetailPassphraseForm,
memberPassphraseSession:this.data.memberPassphraseSession+1,
detailPassphraseError:'',
detailHrPassphraseInput:''
});
},

onDetailPassphraseInput(e){

const _3b=e.currentTarget&&e.currentTarget.dataset;
if(!_3b||Number(_3b.passphraseSession)!==this.data.memberPassphraseSession)return;
if(this.data.savingDetailHr||this.data.authActionLoadingKey|| !this.data.showDetailPassphraseForm
||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible||this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.canOperateHrAccount('resetPassphrase'))return this.rejectMemberPassphrase(_8.passphraseForbidden);
this.setData({detailHrPassphraseInput:String(e.detail.value||''),detailPassphraseError:''});
},

showMemberPassphraseNotice(content,title=_8.passphraseNotSaved){
if(this.data.memberPassphraseNoticeVisible)return;

const _3c=this._memberPassphraseNotice={};
this.setData({memberPassphraseNoticeVisible:true,memberPassphraseSession:this.data.memberPassphraseSession+1});
_4.stop(this);
appToast.showModal({title,content,showCancel:false,confirmText:_8.passphraseDismiss}).then(()=>{
if(this._memberPassphraseNotice!==_3c)return;
this._memberPassphraseNotice=null;
this.setData({memberPassphraseNoticeVisible:false});
});
},

rejectMemberPassphrase(_3d,keepDraft=false){
if(keepDraft){
this.setData({detailPassphraseError:_3d});
}else{
this.setData({detailHrSecurity:null,detailHrPassphraseInput:'',showDetailPassphraseForm:false,detailPassphraseError:''});
}

if(_3d)this.showMemberPassphraseNotice(_3d);
else this.showMemberPassphraseNotice(_8.passphraseUnknownHelp,_8.passphraseResultUnknown);
if(!keepDraft)return this.retryDetailHrSecurity();
},

memberPassphraseIssue(){
const row=this.data.detailHrGovernance;
const _1t=this.data.detailHrSecurity;
if(!row|| !row.personId||this.data.detailHrReadOnly)return _8.passphraseMemberUnavailable;
if(!this.canOperateHrAccount('resetPassphrase'))return _8.passphraseForbidden;
if(!_1t||_1t.personId!==row.personId||typeof _1t.passphraseSet!=='boolean'){
return _8.passphraseReadFailed;
}
return'';
},


_openMemberAccountDialog(_3e,options={}){
if(this._memberKeyboardWait||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible
||this.data.savingDetailHr||this.data.memberPassphraseNoticeVisible||this.data.authActionLoadingKey)return;
const hrId=this.data.detailHrId;
const personId=(this.data.detailHrGovernance||{}).personId;
const _20=options.targets&&options.targets[0];
if(!options.isBatch&&(!this.data.showHrPersonDetail
||_3e.authMemberConfirmHrId&&_3e.authMemberConfirmHrId!==hrId
||_3e.authMemberConfirmPersonId&&_3e.authMemberConfirmPersonId!==personId
||_20&&(_20.hrId!==String(hrId||'')||_20.personId!==String(personId||''))))return;
const request=_3.beginRequest(this,'memberPassphraseConfirm');
const detailId=this._hrPersonDetailRequestId;
const _3f=this._memberKeyboardWait={};
const open=()=>{
if(this._memberKeyboardWait!==_3f)return;
cancelMemberKeyboardWait.call(this);
if(!_3.isRequestCurrent(this,request)||detailId!==this._hrPersonDetailRequestId
||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible||this.data.authActionLoadingKey
||this.data.savingDetailHr||this.data.memberPassphraseNoticeVisible
||(!options.isBatch&&(!this.data.showHrPersonDetail||this.data.detailHrId!==hrId
||(this.data.detailHrGovernance||{}).personId!==personId)))return;
if(_3e.authMemberConfirmVisible)this._authMemberConfirmPayload=Object.freeze({
action:_3e.authMemberConfirmAction,detailId,request,hrId,personId,
isBatch:options.isBatch,targets:options.targets,expectedPassphraseSet:options.expectedPassphraseSet
});
this.setData(Object.assign({},_3e,{memberPassphraseSession:this.data.memberPassphraseSession+1}));
};
_4.stop(this);
if(typeof wx.hideKeyboard!=='function')return open();

_3f.timer=setTimeout(open,300);
try{wx.hideKeyboard({complete:open});}catch(_){open();}
},

saveDetailMemberPassphrase(){
if(this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.data.showHrPersonDetail||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible|| !this.data.showDetailPassphraseForm||this.data.savingDetailHr||this.data.authActionLoadingKey||this.data.authMemberConfirmVisible)return;
const _3g=this.memberPassphraseIssue();
if(_3g)return this.rejectMemberPassphrase(_3g);
const row=this.data.detailHrGovernance;
const _3h=this.data.detailHrSecurity.passphraseSet;
const value=this.data.detailHrPassphraseInput.trim();
if(!value)return this.rejectMemberPassphrase(_8.passphraseEmpty,true);
const _3i=Array.from(value).length;
if(_3i<12||_3i>128)return this.rejectMemberPassphrase(_8.passphraseLengthInvalid,true);
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'passphrase-save',
authMemberConfirmActionLabel:_3h?_8.resetPassphraseAction:_7.save,
authMemberConfirmTitle:_3h?_7.capabilityNames['auth.accounts.resetPassphrase']:_9.copy_4a52a9d301,
authMemberConfirmMessage:_3h?_8.resetPassphraseConfirmation:_8.setPassphraseConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||_1.copy_b04a71edad)
},{expectedPassphraseSet:_3h});
},

async submitDetailMemberPassphrase(personId,expectedPassphraseSet){
const value=this.data.detailHrPassphraseInput;
const row=this.data.detailHrGovernance;
if(!this.data.showHrPersonDetail|| !row||row.personId!==personId||this.data.authActionLoadingKey||this.data.savingDetailHr)return;
const _3g=this.memberPassphraseIssue();
if(_3g)return this.rejectMemberPassphrase(_3g);
if(this.data.detailHrSecurity.passphraseSet!==expectedPassphraseSet){
return this.rejectMemberPassphrase(_8.passphraseChangedHelp);
}
if(!value.trim())return this.rejectMemberPassphrase(_8.passphraseEmpty,true);
this.setData({authActionLoadingKey:'member-passphrase-save'});
const detailId=this._hrPersonDetailRequestId;
const request=_3.beginRequest(this,'memberPassphraseSave');
const current=()=>_3.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId&&this.data.showHrPersonDetail
&&(this.data.detailHrGovernance||{}).personId===personId;
try{
const _p=await callFunction({name:'admin/auth/security/passphrase',data:{personId,value,expectedPassphraseSet}});
if(!current())return;
if(!_p||_p.status!=='success'||_p.passphraseSet!==true){
throw createResultError(_p);
}
const patch={hasPassphrase:true};
if(_p.accountInitialized)patch.status='verified';
this.patchHrGovernanceBatch([{personId,patch,rowPatch:{accountId:String(_p.accountId||row.accountId||'')}}],{
showDetailPassphraseForm:false,
detailHrPassphraseInput:'',
'detailHrSecurity.accountExists':true,
'detailHrSecurity.passphraseSet':true
});
}catch(error){
if(!current()||error.statusCode===401||error.status==='org_context_required')return;
const _3j=error.code||error.status;
if(_3j==='passphrase_length_invalid')return this.rejectMemberPassphrase(_8.passphraseLengthInvalid,true);
if(_3j==='weak_passphrase')return this.rejectMemberPassphrase(_8.passphraseWeakHelp,true);
if(_3j==='method_disabled')return this.rejectMemberPassphrase(_8.passphraseDisabledHelp);
if(_3j==='passphrase_status_changed')return this.rejectMemberPassphrase(_8.passphraseChangedHelp);
if(_3j==='member_not_found')return this.rejectMemberPassphrase(_8.passphraseMemberUnavailable);
if(error.statusCode===403||['permission_denied','forbidden','authorization_forbidden'].includes(_3j)){
return this.rejectMemberPassphrase(_8.passphraseForbidden);
}
return this.rejectMemberPassphrase();
}finally{
if(_3.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
}
await this.loadDetailHrSecurity(personId,detailId);
if(!current())return;
if(this.data.detailHrSecurityFailed){
return this.showMemberPassphraseNotice(_8.passphraseSavedReadFailed,_8.passphraseSaved);
}
showShortToast(_1.copy_cd01c4669c,'success');
},

requestMemberDeviceRevoke(e){
if(!this.canOperateHrAccount('revokeSession'))return _0('forbidden');
const _3k=String((e.currentTarget.dataset||{}).rowKey||'');
const _1t=this.data.detailHrSecurity;
const row=this.getHrGovernanceRow(this.data.detailHrId);
if(this.data.authActionLoadingKey)return;
if(!_3k|| !_1t|| !row)return _0('changed');
const _3l=(_1t.devices||[]).find(function(_d){return _d._rowKey===_3k;});
if(!_3l)return _0('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'device-revoke',
authMemberConfirmActionLabel:_1.copy_c3f53dd501,
authMemberConfirmTitle:_3l.sessionId?_1.endSessionTitle:_1.signOutDeviceTitle,
authMemberConfirmMessage:(_3l.sessionId?_1.endSessionBody:_1.signOutDeviceBody)(String(_3l.deviceLabel||_1.copy_e169da88b9)),
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||_1.copy_b04a71edad),
authMemberConfirmDeviceRowKey:_3k,
authMemberConfirmFrozen:false
});
},

requestMemberPassphraseClear(){
if(!this.canOperateHrAccount('revokePassphrase'))return _0('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
if(this.data.authActionLoadingKey)return;
const _1t=this.data.detailHrSecurity;
if(!row|| !_1t|| !row.personId||_1t.personId!==row.personId
||_1t.passphraseSet!==true)return _0('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'passphrase-clear',
authMemberConfirmActionLabel:_1.copy_5cde2d7c64,
authMemberConfirmTitle:_1.copy_f8990cda8e,
authMemberConfirmMessage:_8.revokePassphraseConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||_1.copy_b04a71edad),
authMemberConfirmDeviceRowKey:'',
authMemberConfirmFrozen:false
});
},

async revokeMemberDevice(_3k){
if(!this.canOperateHrAccount('revokeSession'))return _0('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
const personId=String(row&&row.personId||'');
const _1t=this.data.detailHrSecurity||{};
const _3l=(_1t.devices||[]).find(function(_d){return _d._rowKey===_3k;});
if(this.data.authActionLoadingKey)return;
if(!_3l|| !personId||_1t.personId!==personId)return _0('changed');
const _3m=String(_3l.sessionId||'');
const request=_3.beginRequest(this,'memberDeviceRevoke');
const detailId=this._hrPersonDetailRequestId;
const current=()=>_3.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId
&&this.data.showHrPersonDetail&&(this.data.detailHrGovernance||{}).personId===personId;
this.setData({authActionLoadingKey:'member-device-revoke'});
try{
const _p=await callFunction({
name:'admin/auth/security/sessions/revoke',
data:_3m
?{personId,sessionId:_3m}
:{personId,deviceKey:String(_3l.deviceKey||'')}
});
if(!current())return;
if(!_p||_p.status!=='success'){
throw createResultError(_p);
}
const _3n=Math.max(Number(_p.revokedCount||(_3m?1:0)),1);
const devices=(_1t.devices||[]).filter(function(_d){return _d._rowKey!==_3k;});
const _3o={'detailHrSecurity.devices':devices};
if(_3m)_3o['detailHrSecurity.sessions']=(_1t.sessions||[]).filter(_d=>String(_d.id)!==_3m);
const auth=this.data.detailHrGovernance.auth||{};
if(typeof auth.activeSessionCount==='number'){
_3o['detailHrGovernance.auth.activeSessionCount']=Math.max(auth.activeSessionCount-_3n,0);
}
this.setData(_3o);
showShortToast(_3m?_1.endSessionDone:_1.signOutDeviceDone,'success');
}catch(error){
if(current())showShortToast(getErrorText(error,_1.copy_bff49f783f));
}finally{
if(_3.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
}
},

async clearMemberPassphrase(){
if(!this.canOperateHrAccount('revokePassphrase'))return _0('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
const personId=String(row&&row.personId||'');
const detailId=this._hrPersonDetailRequestId;
if(this.data.authActionLoadingKey|| !this.data.showHrPersonDetail||this.data.savingDetailHr)return;
const request=_3.beginRequest(this,'memberPassphraseClear');
const current=()=>_3.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId&&this.data.showHrPersonDetail
&&(this.data.detailHrGovernance||{}).personId===personId;
if(!personId|| !current()|| !this.data.detailHrSecurity||this.data.detailHrSecurity.personId!==personId
||this.data.detailHrSecurity.passphraseSet!==true)return _0('changed');
this.setData({authActionLoadingKey:'member-passphrase-clear'});
try{
const _p=await callFunction({name:'admin/auth/security/passphrase/revoke',data:{personId}});
if(!current())return;
if(!_p||_p.status!=='success'){
throw createResultError(_p);
}
this.patchHrGovernanceBatch([{personId,patch:{hasPassphrase:false}}],{'detailHrSecurity.passphraseSet':false});
showShortToast(_1.copy_8986ce443d,'success');
}catch(error){
if(current())showShortToast(getErrorText(error,_1.copy_bff49f783f));
}finally{
if(_3.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
if(current())await this.loadDetailHrSecurity(personId,detailId);
}
},

requestAuthAccountFreeze(e){
if(!this.canOperateHrAccount('freeze'))return _0('forbidden');
const personId=String(e.currentTarget.dataset.id||'');
const _3p=e.currentTarget.dataset.frozen===true
||e.currentTarget.dataset.frozen==='true';
if(this.data.authActionLoadingKey)return;
if(!personId)return _0('changed');
const row=this.getHrGovernanceRow(e.currentTarget.dataset.hrId);
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'freeze',
authMemberConfirmActionLabel:_3p?_9.copy_b059d32042:_1.copy_b88a1260e3,
authMemberConfirmTitle:_3p?_9.copy_b059d32042:_1.copy_eb1ebe5d11,
authMemberConfirmMessage:_3p?_8.unfreezeAccountConfirmation:_8.freezeAccountConfirmation,
authMemberConfirmPersonId:personId,
authMemberConfirmHrId:String(e.currentTarget.dataset.hrId||''),
authMemberConfirmName:String(row&&row.name||_1.copy_b04a71edad),
authMemberConfirmFrozen:_3p
});
},

requestHrWechatUnbind(e){
if(!this.canOperateHrAccount('unbindWechat'))return _0('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||this.data.detailHrId||'');
const row=this.getHrGovernanceRow(hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.canUnbindWechat)return _0('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'unbind',
authMemberConfirmActionLabel:_1.copy_b86e259dd7,
authMemberConfirmTitle:_1.copy_71962e6b30,
authMemberConfirmMessage:_8.unbindWechatConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:hrId,
authMemberConfirmName:String(row.name||_1.copy_b04a71edad),
authMemberConfirmFrozen:false
});
},

closeAuthMemberConfirm(){
if(this.data.authActionLoadingKey)return;
this._authMemberConfirmPayload=null;
this.setData({
authMemberConfirmVisible:false,
authMemberConfirmAction:'',
authMemberConfirmActionLabel:'',
authMemberConfirmTitle:'',
authMemberConfirmMessage:'',
authMemberConfirmPersonId:'',
authMemberConfirmHrId:'',
authMemberConfirmName:'',
authMemberConfirmFrozen:false,
authMemberConfirmDeviceRowKey:''
});
},

confirmAuthMemberAction(){
const _1r=this.data.authMemberConfirmAction;
const personId=this.data.authMemberConfirmPersonId;
const hrId=this.data.authMemberConfirmHrId;
if(!_1r|| !this.data.authMemberConfirmVisible||this.data.authActionLoadingKey)return;
const _3q=this._authMemberConfirmPayload;
if(!_3q||_3q.action!==_1r||_3q.detailId!==this._hrPersonDetailRequestId
|| !_3.isRequestCurrent(this,_3q.request)
||(!_3q.isBatch&&(!this.data.showHrPersonDetail||_3q.hrId!==this.data.detailHrId
||_3q.personId!==(this.data.detailHrGovernance||{}).personId)))return this.closeAuthMemberConfirm();
if(_1r==='verification-code-revoke'||_1r==='recovery-code-revoke'){
const _3r=_1r==='verification-code-revoke'?this.data.canVerifyIdentity
:_3q.isBatch?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode');
if(!_3r)return _0('forbidden');
}
this._authMemberConfirmPayload=null;
this.setData({authMemberConfirmVisible:false});
if(_1r==='freeze'){
this.toggleAuthAccountFrozen({
currentTarget:{dataset:{id:personId,hrId,frozen:this.data.authMemberConfirmFrozen}}
});
}else if(_1r==='unbind'){
this.unbindHrWechat({currentTarget:{dataset:{hrId}}});
}else if(_1r==='device-revoke'){
this.revokeMemberDevice(this.data.authMemberConfirmDeviceRowKey);
}else if(_1r==='passphrase-save'||_1r==='passphrase-clear'){
if(_1r==='passphrase-clear')return this.clearMemberPassphrase();
return this.submitDetailMemberPassphrase(personId,_3q.expectedPassphraseSet);
}else if(_1r==='verification-code-revoke'){
this._revokeHrVerificationTargets(_3q.targets,_3q.isBatch);
}else if(_1r==='recovery-code-revoke'){
this._revokeHrRecoveryTargets(_3q.targets,_3q.isBatch);
}
},

async approveAuthRecovery(){
if(!this.canOperateHrAccount('approveRecovery'))return _0('forbidden');
const _34=this.data.pendingAuthRecovery;
if(this.data.authActionLoadingKey)return;
if(!_34)return _0('changed');
this.setData({authActionLoadingKey:'recovery-'+_34.id});
try{
const _p=await callFunction({name:'admin/auth/recoveries',data:{
action:'approve',recoveryRequestId:_34.id
}});
if(_p.status!=='success')throw createResultError(_p);
this._authRecoveryRequestsRaw=(this._authRecoveryRequestsRaw||[])
.filter((_d)=>_d.id!==_34.id);
this.patchHrGovernance(_34.personId,{
pendingRecoveryId:'',
status:'verified',
hasActiveBinding:true,
activeSessionCount:0
},{wxBindStatus:'bound'});
this.setData({showAuthRecoveryDialog:false,pendingAuthRecovery:null});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(_1.copy_dc71c071bc,'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_0531ed9e78));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async toggleAuthAccountFrozen(e){
if(!this.canOperateHrAccount('freeze'))return _0('forbidden');
const personId=String(e.currentTarget.dataset.id||'');
const _3p=e.currentTarget.dataset.frozen===true
||e.currentTarget.dataset.frozen==='true';
if(this.data.authActionLoadingKey)return;
if(!personId)return _0('changed');
this.setData({authActionLoadingKey:'freeze-'+personId});
try{
const _p=await callFunction({name:'admin/auth/accounts',data:{
action:_3p?'unfreeze':'freeze',personId
}});
if(_p.status!=='success')throw createResultError(_p);
const _3s=_p.accountStatus||(_3p?'verified':'frozen');
const _3t=(this._authAccountsRaw||[]).findIndex((_d)=>_d.personId===personId);
const _3u=_3t>=0?this._authAccountsRaw[_3t]:null;
const _3v=_3u?decorateAccount(Object.assign({},_3u,{
accountStatus:_3s
})):null;
if(_3t>=0&&_3v)this._authAccountsRaw[_3t]=_3v;
const _3w=(this.data.authAccounts||[]).findIndex((_d)=>_d.personId===personId);
const _29={};
if(_3w>=0&&_3v)_29['authAccounts['+_3w+']']=_3v;
if(_3s==='frozen'){
_29.selectedAuthAccountIds=(this.data.selectedAuthAccountIds||[])
.filter((_3x)=>_3x!==(_3u&&_3u.accountId));
}
const patch=_3s==='frozen'
?{status:_3s,activeSessionCount:0,pendingRecoveryId:''}
:{status:_3s};
this.patchHrGovernanceBatch([{personId,patch}],_29);
showShortToast(_3p?_1.copy_5b583a7975:_1.copy_4defd9babd,'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_89be75a701));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async issueSelectedRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return _0('forbidden');
const ids=this.data.selectedAuthAccountIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _2f=this.beginAuthBatchOperation('recovery-code');
try{
const _v=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'issue_codes',idField:'accountIds',
ids,batchSize:100,failureMessage:_1.copy_9662ceba48,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const _3y=new Map((this._authAccountsRaw||[]).map((_d)=>[String(_d.accountId||''),_d]));
const _2c=flattenIssued(_v).map((_d)=>{
const _3z=_3y.get(String(_d.accountId||''));
return{
key:_d.accountId,
personName:_d.name||_3z&&_3z.name||_1.copy_6e1cafa10a,
studentId:_d.studentId||_3z&&_3z.studentId||'',
code:_d.code
};
});
const _f=new Set(_2c.map((_d)=>_d.key));
this._authAccountsRaw=(this._authAccountsRaw||[]).map((_d)=>
_f.has(_d.accountId)?Object.assign({},_d,{hasRecoveryCode:true}):_d);
this.setData(issuedCodesDialogData('recovery',_2c,{selectedAuthAccountIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(_v.failures.length)showShortToast(_1.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

async revokeSelectedRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return _0('forbidden');
const ids=this.data.selectedAuthAccountIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _2f=this.beginAuthBatchOperation('recovery-code-revoke');
try{
const _v=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'revoke_codes',idField:'accountIds',
ids,batchSize:100,failureMessage:_1.copy_8351ecc192,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const _f=new Set(_v.completedIds);
this._authAccountsRaw=(this._authAccountsRaw||[]).map((_d)=>
_f.has(_d.accountId)?Object.assign({},_d,{hasRecoveryCode:false}):_d);
this.setData({selectedAuthAccountIds:[]});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(_v.failures.length?_1.copy_fe17a0abf0:_1.copy_4b5b472953,
_v.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2f))this.setData({authActionLoadingKey:''});
}
},

/**
     * 导出本次生成的号码。
     * 号码只展示一次且不允许出现「复制不全」，因此统一导出为表格文件：
     * 每一行是姓名 / 学号 / 认证码（或恢复码），由表格文件保证完整可分发。
     */
exportAuthIssuedCodes(){
const rows=this.data.authIssuedCodes||[];
const _40=issuedCodeTexts(this.data.authIssuedCodeKind);
if(!rows.length)return showShortToast(_40.emptyText);
appToast.showActionSheet({
itemList:[_1.credentialExportFormatExcel,_1.credentialExportFormatCsv],
success:(res)=>{
this._exportAuthIssuedCodes(res.tapIndex===0?'excel':'csv',rows,_40);
},
fail:()=>{}
});
},

async _exportAuthIssuedCodes(_41,rows,_40){
const headers=[
{key:'name',label:_1.credentialExportColumnName},
{key:'studentId',label:_1.credentialExportColumnStudentId},
{key:'code',label:_40.codeLabel}
];
const _42=rows.map((_d)=>({
name:_d.personName||'',
studentId:_d.studentId||'',
code:_d.code||''
}));
const _43=String(this.data.authScopeOrganizationName||'').trim();
const _44=_43+_40.fileName;
try{
if(_41==='csv'){
await saveAndShareFile(buildCsv(headers,_42),_44,'csv');
return;
}
const _p=await this.callCloud('buildTableFile',{
format:'excel',
headers,
rows:_42,
sheetName:_40.sheetName
});
if(!_p||_p.status!=='success'|| !_p.fileBase64){
showShortToast(_1.credentialExportFailed);
return;
}
await saveAndShareFile(_p.fileBase64,_44,_p.extension||'xlsx');
}catch(error){
showShortToast(getErrorText(error,_1.credentialExportFailed));
}
},

closeAuthCodeDialog(){
this.setData({showAuthCodeDialog:false,authIssuedCodes:[],authIssuedCodeKind:'verification'});
},

onAuthPolicySwitch(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _45=String(e.currentTarget.dataset.field||'');
if(!_45|| !this.data.authPolicy)return;
const authPolicy=Object.assign({},this.data.authPolicy,{[_45]:Boolean(e.detail.value)});
this.setData({authPolicy});
},

onAuthPolicyValue(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _45=String(e.currentTarget.dataset.field||'');
if(!_45|| !this.data.authPolicy)return;
const value=String(e.detail.value||'');
this.setData({authPolicy:Object.assign({},this.data.authPolicy,{[_45]:value})});
},

clearAuthPolicyDate(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _46=String(e.currentTarget.dataset.prefix||'');
if(!_46|| !this.data.authPolicy)return;
const authPolicy=Object.assign({},this.data.authPolicy);
authPolicy[_46+'Date']='';
authPolicy[_46+'Time']='';
this.setData({authPolicy});
},

async saveAuthPolicy(){
if(this.data.authActionLoadingKey)return;
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _z=this.data.authPolicy;
if(!_z)return _0('unavailable');
const request=_3.beginRequest(this,'authPolicySave');
this.setData({authActionLoadingKey:'policy-save'});
try{
const _p=await callFunction({name:'admin/auth/policy',data:Object.assign({},_z,{
claimStartsAt:combinePolicyDateTime(_z.claimStartsDate,_z.claimStartsTime),
claimEndsAt:combinePolicyDateTime(_z.claimEndsDate,_z.claimEndsTime)
})});
if(!_3.isRequestCurrent(this,request))return;
if(_p.status!=='success')throw createResultError(_p);
this.setData({authPolicy:mapPolicy(_p.policy||_z)});
showShortToast(_1.copy_0aacec2714,'success');
}catch(error){
if(!_3.isRequestCurrent(this,request))return;
showShortToast(getErrorText(error,_1.copy_215e3c57da));
}finally{
if(_3.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
}
}
}
});
