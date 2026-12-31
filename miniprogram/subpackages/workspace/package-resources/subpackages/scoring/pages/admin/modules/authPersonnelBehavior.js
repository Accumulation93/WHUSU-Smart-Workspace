const f=require('../../../../../utils/actionFeedback');
const _1s=require('../../../../../../../../locales/zh-CN/requestFeedback');
const b=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const{callFunction,showShortToast,getErrorText,createResultError,formatAuditTime,formatAuditDetailTime}=require('../../../../../../../../utils/api');
const _1t=require('../../../../../../../../utils/authContext');
const d=require('../../../../../../../../utils/orgSession');
const appToast=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../../../../utils/dialogFocus');
const _q=require('../../../../../../../../utils/dateTime');
const{describeProfile}=require('../../../../../utils/hrProfileStatusView');
const _1u=require('../../../../../../../../locales/zh-CN/home').text;
const K=require('../../../../../../../../locales/zh-CN/authorization');
const j=K.unified;
const _f=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const{buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');

const _g=2000;

function splitPolicyDateTime(value){
return value?_q.splitSystemDateTime(value):{date:'',time:''};
}

function combinePolicyDateTime(_r,_1v){
return _r?_q.systemDateTimeToIsoUtc(_r,_1v||'00:00'):'';
}

function decorateClaim(a){
return Object.assign({},a,{
selected:false,
createdText:formatAuditTime(String(a.createdAt||''),a.createdAtReviewStatus),
expiresText:formatAuditTime(String(a.expiresAt||''),a.expiresAtReviewStatus)
});
}

function decorateAccount(a){
const L={
verified:b.copy_8e4abe3d58,
frozen:b.copy_ddaba44b59,
recovery_required:b.copy_16399ef078
};
return Object.assign({},a,{
selected:false,
statusLabel:L[a.accountStatus]||b.accountStateUnknown
});
}

function decorateGovernanceRow(a,g){
const w=Boolean(a&&a.auth);
const h=Object.assign({},a&&a.auth||{});
const _1w=typeof h.hasActiveBinding==='boolean'
?(h.hasActiveBinding?'bound':'unbound'):'unknown';
const _s=String(a&&a.wxBindStatus||_1w);
let accountState='unknown';
let accountStateText=b.accountStateUnknown;
let accountStateClass='unbound-chip';
if(h.status==='frozen'){
accountState='frozen';
accountStateText=b.copy_f6eb285e87;
accountStateClass='frozen-chip';
}else if(h.status==='recovery_required'){
accountState='recovery_required';
accountStateText=b.copy_16399ef078;
accountStateClass='activation-chip';
}else if(h.status==='verified'){
accountState='verified';
accountStateText=b.copy_8e4abe3d58;
accountStateClass='current-chip';
}else if(h.status==='pending_verification'&&a.accountId===''){
accountState='unbound';
accountStateText=b.accountNotCreated;
}else if(h.status==='pending_verification'&&typeof a.accountId==='string'&&a.accountId.trim()){
accountState='pending_verification';
accountStateText=b.accountPendingVerification;
accountStateClass='activation-chip';
}
const verificationText=h.hasActiveClaimCode||h.hasActiveInvite
?b.copy_ddd0a0c28a
:h.hasPendingClaim
?b.copy_2b6803bda1
:h.hasBindingHistory
?b.copy_4c36a79f14
:b.copy_202391487f;
const recoveryText=h.hasRecoveryCode
?b.copy_2e5c18ad5a
:a&&a.accountId
?b.copy_a2c1301ea7
:b.copy_2f9c8ba49c;
return Object.assign({},a,{

auth:w?h:null,
wxBindStatus:_s,
governanceAvailable:w,
selected:Boolean(g),
accountState,
accountStateText,
accountStateClass,
verificationText,
recoveryText,
showVerificationStatus:accountState==='unbound'||accountState==='pending_verification',
canIssueVerification:Boolean(w&&h.status==='pending_verification'
&&(h.hasPendingClaim|| !h.hasBindingHistory)),
canRevokeVerification:Boolean(w&&(h.hasActiveClaimCode||h.hasActiveInvite)),
canIssueRecovery:Boolean(w&&a&&a.accountId&&h.status!=='frozen'),
canRevokeRecovery:Boolean(w&&a&&a.accountId&&h.hasRecoveryCode&&h.status!=='frozen'),
canUnbindWechat:Boolean(w&&a&&a.personId&&(_s==='bound'||h.hasActiveBinding)),
canSelectForAuth:Boolean(w&&(
(h.hasPendingClaim|| !h.hasBindingHistory)
||(a&&a.accountId&&h.status!=='frozen')
))
});
}

function matchesKeyword(a,D){
if(!D)return true;
const _1x=[a.name,a.studentId,a.organizationName,
a.requestedOrganizationName,a.departmentName,a.identityName,
a.workGroupName].filter(Boolean).join(' ').toLowerCase();
return _1x.indexOf(D.toLowerCase())>=0;
}

function uniquePeople(rows){
const _t=new Set();
return(rows||[]).filter(function(a){
const id=String(a.personId||'');
if(!id||_t.has(id))return false;
_t.add(id);
return true;
});
}

function splitIntoBatches(ids,_u){
const rows=Array.from(new Set((ids||[]).map(String).filter(Boolean)));
const M=[];
for(let index=0;index<rows.length;index+=_u){
M.push(rows.slice(index,index+_u));
}
return M;
}

async function runBatchedAuthAction(options){
const assertCurrent=()=>{
if(options.isCurrent&& !options.isCurrent()){
const error=new Error('auth_batch_context_changed');
error.silent=true;
throw error;
}
};
const M=splitIntoBatches(options.ids,options.batchSize);
const results=[];
const completedIds=[];
const failures=[];
for(let index=0;index<M.length;index+=1){
assertCurrent();
if(options.isCurrent&& !options.isCurrent())break;
const x=M[index];
try{
const data=Object.assign({},options.extraData||{},{
action:options.action,
[options.idField]:x
});
const c=await callFunction({name:options.name,data});
assertCurrent();
if(c.status!=='success'){
const _v=['invalid_params','forbidden','permission_denied','auth_failed','not_found'].indexOf(c.code||c.status)!== -1;
failures.push({ids:x,state:_v?'rejected':'unknown'});
if(options.onOutcome)options.onOutcome(x,_v?'rejected':'unknown');
continue;
}
results.push(c);
const _1y=options.idField==='claimIds'?'claimId':options.idField==='personIds'?'personId':'accountId';
const _2=options.action.indexOf('issue')===0
?new Set((c.issued||[]).filter(a=>a.code||a.verificationCode).map(a=>String(a[_1y]||''))):null;
const _w=_2?x.filter(id=>_2.has(id)):x;
const _h=_2?x.filter(id=> !_2.has(id)):[];
completedIds.push.apply(completedIds,_w);
if(options.onOutcome)options.onOutcome(_w,'confirmed');
if(_h.length){
failures.push({ids:_h,state:'unknown'});
if(options.onOutcome)options.onOutcome(_h,'unknown');
}
}catch(error){
assertCurrent();
failures.push({ids:x,state:'unknown'});
if(options.onOutcome)options.onOutcome(x,'unknown');
}
}
return{results,completedIds,failures};
}

function flattenIssued(o){
return(o.results||[]).reduce(function(rows,c){
return rows.concat(c.issued||[]);
},[]);
}

/**
 * 生成（认证码 / 恢复码）展示弹窗的数据补丁。
 * 号码只在生成时展示一次，弹窗必须同时带上号码种类，
 * 标题、导出列名和导出文件名都按种类区分，避免恢复码被当成认证码。
 */
function issuedCodesDialogData(N,rows,_1z){
return Object.assign({
authIssuedCodes:rows,
authIssuedCodeKind:N==='recovery'?'recovery':'verification'
},_1z||{},{showAuthCodeDialog:rows.length>0});
}

function issuedCodeTexts(N){
const _3=N==='recovery';
return{
codeLabel:_3?b.credentialExportColumnRecoveryCode:b.credentialExportColumnVerificationCode,
fileName:_3?b.credentialExportFileRecovery:b.credentialExportFileVerification,
sheetName:_3?b.credentialExportSheetRecovery:b.credentialExportSheetVerification,
emptyText:_3?b.credentialExportEmptyRecovery:b.credentialExportEmptyVerification
};
}

function mapPolicy(v){
const q=v||{};
const _x=splitPolicyDateTime(q.claim_starts_at||q.claimStartsAt);
const _y=splitPolicyDateTime(q.claim_ends_at||q.claimEndsAt);
return{
initialClaimEnabled:Boolean(q.initial_claim_enabled!==undefined
?q.initial_claim_enabled:q.initialClaimEnabled),
allowRecoveryCode:Boolean(q.allow_recovery_code!==undefined
?q.allow_recovery_code:q.allowRecoveryCode),
allowPassphrase:Boolean(q.allow_passphrase!==undefined
?q.allow_passphrase:q.allowPassphrase),
claimStartsDate:_x.date,
claimStartsTime:_x.time,
claimEndsDate:_y.date,
claimEndsTime:_y.time
};
}

function freezeCredentialTargets(rows){
return Object.freeze((rows||[]).map(function(row){
const h=row&&row.auth||{};
return Object.freeze({
hrId:String(row&&row.id||''),
personId:String(row&&row.personId||''),
accountId:String(row&&row.accountId||''),
organizationId:String(row&&row.organizationId||''),
name:String(row&&row.name||b.copy_b04a71edad),
pendingClaimId:String(h.pendingClaimId||''),
hasActiveClaimCode:Boolean(h.hasActiveClaimCode),
hasActiveInvite:Boolean(h.hasActiveInvite)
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
behaviors:[require('../../../../../../../../utils/operationEvents').use('approveAuthRecovery clearAuthPolicyDate closeAuthCodeDialog closeAuthMemberConfirm closeAuthRecoveryDialog confirmAuthMemberAction exportAuthIssuedCodes issueHrMemberRecoveryCode issueHrMemberVerificationCode onAuthPolicySwitch onAuthPolicyValue onHrMemberCardTap openAuthRecoveryDialog requestAuthAccountFreeze requestHrWechatUnbind requestMemberDeviceRevoke requestMemberPassphraseClear retryAuthPolicy retryDetailHrSecurity revokeHrMemberRecoveryCode revokeHrMemberVerificationCode saveAuthPolicy saveDetailMemberPassphrase toggleAuthBatchOutcome toggleDetailPassphraseForm')],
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
authOutcomeCopy:{title:b.batchResultTitle,help:b.batchUnconfirmedHelp},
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
detailSecurityFailureText:b.copy_e58fa637eb,
detailSecurityRetryText:K.retry,
detailResetPassphraseText:K.capabilityNames['auth.accounts.resetPassphrase'],
saveMemberProfileText:j.saveMemberProfile,
memberPassphraseNoticeVisible:false,
memberPassphraseSession:0,
detailPassphraseError:'',
detailHrPassphraseInput:'',
showDetailPassphraseForm:false
},

methods:{
beginAuthBatchOperation(key){
this._authBatchRequest=d.beginRequest(this,'authBatchOutcome');
this.setData({authActionLoadingKey:key,authBatchOutcome:null});
return this._authBatchRequest;
},
runBatchedAuthAction(options){
const request=this._authBatchRequest||d.beginRequest(this,'authBatchOutcome');
const _20=(this._hrProfileRawRows||[]).concat(this._authPendingClaimsRaw||[],this._authEligiblePeopleRaw||[],this._authAccountsRaw||[]);
const _4=new Map();
_20.forEach(row=>{
[row.id,row.hrId,row.personId,row.accountId,row.claimId,row.auth&&row.auth.pendingClaimId].filter(Boolean).forEach(id=>_4.set(String(id),row.name||b.copy_6e1cafa10a));
});
return runBatchedAuthAction(Object.assign({},options,{isCurrent:()=>d.isRequestCurrent(this,request),onOutcome:(ids,state)=>{
if(!d.isRequestCurrent(this,request)|| !ids.length)return;
const O=this.data.authBatchOutcome||{rows:[]};
const L={confirmed:b.batchCompleted,rejected:b.batchRejected,unknown:b.batchUnconfirmed};
const rows=O.rows.concat(ids.map(id=>({key:options.idField+':'+id,name:_4.get(String(id))||b.copy_6e1cafa10a,state,label:L[state]})));
const counts=Object.keys(L).map(_i=>({key:_i,label:L[_i],count:rows.filter(row=>row.state===_i).length}));
this.setData({authBatchOutcome:{rows,counts,expanded:O.expanded===true,hasUnknown:rows.some(row=>row.state==='unknown')}});
}}));
},
toggleAuthBatchOutcome(){
if(this.data.authBatchOutcome)this.setData({'authBatchOutcome.expanded':!this.data.authBatchOutcome.expanded});
},
initializeAuthPersonnel(){
const P=[];
if(this.data.canManageAuthPolicy)P.push({key:'policy',label:b.copy_aef40f4a64});
const _21=_1t.getOrganizations();
const _z=d.getSnapshot();
const _j=_z.orgId||'';
const _10=_z.orgName||'';
const _5=this.data.isSuperAdmin
?[{id:'',name:b.copy_d337157f74}].concat(_21)
:[{id:_j,name:_10||b.copy_2b8b8bf904}];
const _11=P.some((a)=>a.key===this.data.activeAuthPersonnelTab)
?this.data.activeAuthPersonnelTab
:(P[0]?P[0].key:'');
const _12=_5.find((a)=>a.id===this.data.authScopeOrganizationId)
||_5.find((a)=>a.id===_j)
||_5[0]
||{id:_j,name:_10};
this.setData({
authPersonnelTabs:P,
activeAuthPersonnelTab:_11,
authScopeOptions:_5,
authScopeOrganizationId:_12.id||'',
authScopeOrganizationName:_12.name||'',
authPersonnelLoaded:{}
});
return _11;
},

async loadHrGovernanceRows(){
if(!this.data.canReadAuthGovernance)return new Map();
const request=d.beginRequest(this,'hrGovernanceRows');
const organizationId=d.getSnapshot().orgId||'';
const c=await callFunction({name:'listHrGovernance',data:{organizationId}});
if(!d.isRequestCurrent(this,request))return new Map();
if(c.status!=='success')throw createResultError(c,_1s.readFailed);
const g=new Set(this.data.selectedHrMemberIds||[]);
const rows=(c.rows||[]).map((a)=>decorateGovernanceRow(a,g.has(String(a.hrId||a.id||''))));
this._hrGovernanceRows=rows;
this._hrGovernanceByHrId=new Map(rows.map((a)=>[String(a.hrId||a.id||''),a]));
this._hrGovernanceRowsComplete=Array.isArray(c.rows)&& !c.hasMore&&this._hrGovernanceByHrId.size===rows.length
&&(!c.totals||c.totals.total===rows.length);
return this._hrGovernanceByHrId;
},

mergeHrGovernanceRows(_22,_13){
const g=new Set(this.data.selectedHrMemberIds||[]);
return(_22||[]).map((row)=>{
const _14=_13&&_13.get(String(row.id||''));
const _23=_14?Object.assign({},row,_14,{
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
const _15=decorateGovernanceRow(_23,g.has(String(row.id||'')));

_15.auditStatusText=describeProfile(row,_1u).statusText;
return this.applyHrGovernancePermissions(_15);
});
},

applyHrGovernancePermissions(row){
const current=row||{};
const _16=this.data.authorizationEnforced;
const t=current.accountOperations;
const _24=t&&t.read===false&& !Object.values(t).some(Boolean)
&& !current.personId&& !current.accountId&& !current.canGlobalAccountManage&& !current.canVerifyIdentity&& !current.canRecoverAccount;

const _17= !_16&&current.membershipStatus==='active';
const _18=this.data.canVerifyIdentity&&(_17||current.canVerifyIdentity===true);
const _19=this.data.canGlobalAccountManage&&(_17||current.canGlobalAccountManage===true);
const _1a=current.accountOperations?current.accountOperations.manageRecoveryCode===true
:_19&&(!_16||(this.data.canRecoverAccounts&&current.canRecoverAccount===true));
const _1b=current.membershipStatus!=='left'&&(current.accountOperations
?current.accountOperations.unbindWechat===true:_19);
const Q=Object.assign({},current,{
showAccountState:Boolean(current.governanceAvailable||(this.data.canReadAuthGovernance&& !_24)),
canIssueVerification:Boolean(_18&&current.canIssueVerification),
canRevokeVerification:Boolean(_18&&current.canRevokeVerification),
canIssueRecovery:Boolean(_1a&&current.canIssueRecovery),
canRevokeRecovery:Boolean(_1a&&current.canRevokeRecovery),
canUnbindWechat:Boolean(_1b&&current.canUnbindWechat),
wechatBindingText:_1b&&current.accountId
?current.wxBindStatus==='bound'?b.copy_171e9799a7
:current.wxBindStatus==='unbound'?b.copy_ba9b0425fd:b.bindingStatusUnknown
:''
});
const _25=Boolean(row&&row.membershipStatus!=='left'&&(
Q.canIssueVerification||Q.canRevokeVerification
||Q.canIssueRecovery||Q.canRevokeRecovery
));
return Object.assign(Q,{canSelectForAuth:_25});
},

canOperateHrAccount(m,_26){
const row=_26||this.data.detailHrGovernance;
const k=this.data.detailHrSecurity;
if(row&&row.accountOperations){
return row.accountOperations[m]===true&&(!k|| !k.accountOperations||k.accountOperations[m]===true);
}
return this.data.canGlobalAccountManage&&(m!=='approveRecovery'|| !this.data.authorizationEnforced||this.data.canRecoverAccounts);
},

canLoadHrAccountSecurity(row){
if(!row|| !row.personId)return false;
const t=row.accountOperations;
return t?['read','resetPassphrase','revokeSession'].some(m=>t[m]===true)
:this.data.canGlobalAccountManage;
},

buildHrMemberActionState(rows,_k){
const _1c=Array.isArray(rows)?rows:[];
const R=new Set(_1c
.filter((a)=>a.canSelectForAuth)
.map((a)=>String(a.id||''))
.filter(Boolean));
const g=Array.from(new Set((_k||this.data.selectedHrMemberIds||[])
.map(String)
.filter((id)=>R.has(id))));
const _27=new Set(g);
const _6=_1c.filter((a)=>_27.has(String(a.id||'')));
return{
selectedHrMemberIds:g,
hrMemberSelectionCount:g.length,
hrFilteredSelectableCount:R.size,
hrCanSelectAll:R.size>0&&g.length<R.size,
hrCanInvertSelection:R.size>0,
hrCanClearSelection:g.length>0,
hrCanIssueVerification:_6.some((a)=>a.canIssueVerification),
hrCanRevokeVerification:_6.some((a)=>a.canRevokeVerification),
hrCanIssueRecovery:_6.some((a)=>a.canIssueRecovery),
hrCanRevokeRecovery:_6.some((a)=>a.canRevokeRecovery)
};
},

getHrGovernanceRow(hrId){
const i=String(hrId||this.data.detailHrId||'');
if(!i)return null;
return(this._hrProfileRawRows||[]).find((a)=>String(a.id||'')===i)||null;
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
const g=new Set(this.data.selectedHrMemberIds||[]);
if(g.has(hrId))g.delete(hrId);else g.add(hrId);
this.refreshHrMemberSelection(Array.from(g));
},

selectAllFilteredHrMembers(){
const ids=(this._hrProfileFilteredRows||[])
.filter((a)=>a.canSelectForAuth)
.map((a)=>String(a.id||''))
.filter(Boolean);
this.refreshHrMemberSelection(ids);
},

invertFilteredHrMembers(){
const g=new Set(this.data.selectedHrMemberIds||[]);
const ids=(this._hrProfileFilteredRows||[])
.filter((a)=>a.canSelectForAuth)
.map((a)=>String(a.id||''))
.filter(Boolean)
.filter((id)=> !g.has(id));
this.refreshHrMemberSelection(ids);
},

clearHrMemberSelection(){
this.refreshHrMemberSelection([]);
},

refreshHrMemberSelection(_k){

const p=this.syncHrProfileSelection(this._hrProfileFilteredRows||[],_k);
const g=new Set(p.selectedHrMemberIds);
(this.data.hrProfileRows||[]).forEach((row,index)=>{
const _1d=g.has(String(row.id||''));
if(_1d!== !!row.selected)p['hrProfileRows['+index+'].selected']=_1d;
});
this.setData(p);
},

getSelectedHrGovernanceRows(){
const g=new Set(this.data.selectedHrMemberIds||[]);
return(this._hrProfileFilteredRows||[]).filter((a)=>g.has(String(a.id||'')));
},

patchHrGovernance(personId,patch,rowPatch){
this.patchHrGovernanceBatch([{personId,patch,rowPatch}]);
},

patchHrGovernanceBatch(_28,_29){
const S=new Map();
(_28||[]).forEach((_7)=>{
const personId=String(_7&&_7.personId||'');
if(!personId)return;
const O=S.get(personId)||{patch:{},rowPatch:{}};
S.set(personId,{
patch:Object.assign({},O.patch,_7.patch||{}),
rowPatch:Object.assign({},O.rowPatch,_7.rowPatch||{})
});
});
if(!S.size)return;
const apply=(row)=>{
const i=S.get(String(row.personId||''));
if(!i)return row;
return this.applyHrGovernancePermissions(decorateGovernanceRow(Object.assign({},row,i.rowPatch,{
auth:Object.assign({},row.auth||{},i.patch)
}),row.selected));
};
const _1e=new Map();
let _1f=false;
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(row=>{
const T=apply(row);
if(T!==row){
_1e.set(row.id,T);
if(row.accountState!==T.accountState||row.wxBindStatus!==T.wxBindStatus)_1f=true;
}
return T;
});
const p=Object.assign(this.buildHrGovernanceListUpdates(_1e,_1f),_29);
const U=this.data.detailHrGovernance;
const _8=U&&S.get(String(U.personId||''));
if(_8){
p.detailHrGovernance=apply(U);
p.detailHrGovernance.selected=p.selectedHrMemberIds.includes(String(U.id||''));
const k=this.data.detailHrSecurity;
if(_8.patch.activeSessionCount===0&&k&&k.personId===U.personId){
p['detailHrSecurity.sessions']=[];
p['detailHrSecurity.devices']=[];
if(_8.rowPatch.wxBindStatus)p['detailHrSecurity.bindingStatus']=_8.rowPatch.wxBindStatus;
}
}
this.setData(p);
},

async issueHrMemberVerificationCode(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((a)=>String(a.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.personId)return f('changed');
this.setData({authActionLoadingKey:'member-verify-'+hrId});
try{
let l;
if(row.auth&&row.auth.pendingClaimId){
const c=await callFunction({name:'admin/auth/claims',data:{
action:'issue_code',claimId:row.auth.pendingClaimId,
expiresInHours:this.data.verificationCodeHours
}});
if(c.status!=='success'|| !c.verificationCode)throw createResultError(c);
l={key:row.auth.pendingClaimId,personName:row.name,studentId:row.studentId,code:c.verificationCode};
this.patchHrGovernance(row.personId,{hasActiveClaimCode:true});
}else{
const c=await callFunction({name:'admin/auth/claims',data:{
action:'issue_invites',personIds:[row.personId],
organizationId:row.organizationId||d.getSnapshot().orgId||'',
expiresInHours:this.data.verificationCodeHours
}});
const a=c.status==='success'&&c.issued&&c.issued[0];
if(!a|| !a.code)throw createResultError(c);
l={key:a.inviteId||row.personId,personName:row.name,studentId:row.studentId,code:a.code};
this.patchHrGovernance(row.personId,{hasActiveInvite:true});
}
this.setData(issuedCodesDialogData('verification',[l]));
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async issueSelectedHrVerificationCodes(){
const rows=this.getSelectedHrGovernanceRows().filter((a)=>a.canIssueVerification);
if(this.data.authActionLoadingKey)return;
if(!rows.length)return f('changed');
const y=rows.filter((a)=>a.auth&&a.auth.pendingClaimId);
const z=rows.filter((a)=>a.personId&&a.auth&& !a.auth.pendingClaimId&& !a.auth.hasBindingHistory);
if(!y.length&& !z.length)return showShortToast(b.copy_0bc2266433);
const n=this.beginAuthBatchOperation('member-verify-batch');
try{
const l=[];
const r=[];
if(y.length){
const _4=new Map(y.map((a)=>[a.auth.pendingClaimId,a]));
const c=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_codes',idField:'claimIds',
ids:y.map((a)=>a.auth.pendingClaimId),batchSize:50,
failureMessage:b.copy_d7ceb7b422,
extraData:{expiresInHours:this.data.verificationCodeHours}
});
flattenIssued(c).forEach((a)=>{
const row=_4.get(a.claimId);
if(row){
l.push({key:a.claimId,personName:row.name,studentId:row.studentId,code:a.verificationCode});
r.push({personId:row.personId,patch:{hasActiveClaimCode:true}});
}
});
}
if(z.length){
const c=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_invites',idField:'personIds',
ids:z.map((a)=>a.personId),batchSize:100,
failureMessage:b.copy_d7ceb7b422,
extraData:{
organizationId:d.getSnapshot().orgId||'',
expiresInHours:this.data.verificationCodeHours
}
});
const _2a=new Map(z.map((a)=>[String(a.personId),a]));
flattenIssued(c).forEach((a)=>{
const row=_2a.get(String(a.personId));
if(row){
l.push({key:a.inviteId||a.personId,personName:row.name,studentId:row.studentId,code:a.code});
r.push({personId:row.personId,patch:{hasActiveInvite:true}});
}
});
}
if(!l.length)return f('unknown');
this.patchHrGovernanceBatch(r);
this.setData(issuedCodesDialogData('verification',l,{selectedHrMemberIds:[]}));
this.refreshHrMemberSelection();
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

_openCredentialRevokeConfirm(N,rows,u){
const V=N==='verification';
if((V&& !this.data.canVerifyIdentity)
||(!V&& !(u?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode'))))return f('forbidden');
const targets=freezeCredentialTargets(rows);
if(this.data.authActionLoadingKey)return;
if(!targets.length)return f('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:V?'verification-code-revoke':'recovery-code-revoke',
authMemberConfirmActionLabel:b.credentialRevokeAction,
authMemberConfirmTitle:V
?(u?b.verificationRevokeBatchTitle:b.verificationRevokeTitle)
:(u?b.recoveryRevokeBatchTitle:b.recoveryRevokeTitle),
authMemberConfirmMessage:V
?b.verificationRevokeMessage
:b.recoveryRevokeMessage,
authMemberConfirmPersonId:'',
authMemberConfirmHrId:'',
authMemberConfirmName:u
?b.selectedCredentialMembers(targets.length)
:targets[0].name,
authMemberConfirmFrozen:false,
authMemberConfirmDeviceRowKey:''
},{targets,isBatch:Boolean(u)});
},

revokeHrMemberVerificationCode(e){
if(!this.data.canVerifyIdentity)return f('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((a)=>String(a.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.personId|| !row.canRevokeVerification)return f('changed');
this._openCredentialRevokeConfirm('verification',[row],false);
},

async _revokeHrVerificationTargets(targets,u){
if(!this.data.canVerifyIdentity)return f('forbidden');
if(this.data.authActionLoadingKey)return;
if(!targets|| !targets.length)return f('changed');
const _l=u?'member-verify-revoke-batch':'member-verify-revoke-'+targets[0].hrId;
const n=this.beginAuthBatchOperation(_l);
try{
if(!u){
const i=targets[0];
const _1g=Boolean(i.pendingClaimId&&i.hasActiveClaimCode);
const c=await callFunction({name:'admin/auth/claims',data:_1g?{
action:'revoke_codes',claimIds:[i.pendingClaimId]
}:{
action:'revoke_invites',personIds:[i.personId],organizationId:i.organizationId||d.getSnapshot().orgId||''
}});
if(!d.isRequestCurrent(this,n))return;
if(c.status!=='success')throw createResultError(c);
this.patchHrGovernance(i.personId,_1g
?{hasActiveClaimCode:false}
:{hasActiveInvite:false});
showShortToast(b.copy_8832186f8b,'success');
return;
}
const y=targets.filter((a)=>a.pendingClaimId&&a.hasActiveClaimCode);
const z=targets.filter((a)=>a.personId&&a.hasActiveInvite);
const results=[];
const r=[];
if(y.length){
const c=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_codes',idField:'claimIds',
ids:y.map((a)=>a.pendingClaimId),batchSize:50,
failureMessage:b.copy_e9798c95c0
});
results.push(c);
const _2b=new Map(y.map((a)=>[String(a.pendingClaimId),a]));
c.completedIds.forEach((claimId)=>{
const i=_2b.get(String(claimId));
if(i)r.push({personId:i.personId,patch:{hasActiveClaimCode:false}});
});
}
if(z.length){
const c=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_invites',idField:'personIds',
ids:z.map((a)=>a.personId),batchSize:100,
failureMessage:b.copy_e9798c95c0,
extraData:{organizationId:d.getSnapshot().orgId||''}
});
results.push(c);
const _2c=new Map(z.map((a)=>[String(a.personId),a]));
c.completedIds.forEach((personId)=>{
const i=_2c.get(String(personId));
if(i)r.push({personId:i.personId,patch:{hasActiveInvite:false}});
});
}
this.patchHrGovernanceBatch(r);
const _1h=results.reduce((sum,c)=>sum+c.failures.length,0);
this.clearHrMemberSelection();
showShortToast(_1h?b.copy_e9798c95c0:b.copy_8832186f8b,_1h?'none':'success');
}catch(error){
showShortToast(getErrorText(error,b.copy_8351ecc192));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

revokeSelectedHrVerificationCodes(){
if(!this.data.canVerifyIdentity)return f('forbidden');
const rows=this.getSelectedHrGovernanceRows().filter((a)=>a.canRevokeVerification);
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(b.copy_f250d102a5);
this._openCredentialRevokeConfirm('verification',rows,true);
},

async issueHrMemberRecoveryCode(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((a)=>String(a.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !this.canOperateHrAccount('manageRecoveryCode',row)|| !row.accountId)return f('changed');
this.setData({authActionLoadingKey:'member-recovery-'+hrId});
try{
const c=await callFunction({name:'admin/auth/recoveries',data:{
action:'issue_codes',accountIds:[row.accountId],organizationId:row.organizationId||d.getSnapshot().orgId||''
}});
const a=c.status==='success'&&c.issued&&c.issued[0];
if(!a|| !a.code)throw createResultError(c);
this.patchHrGovernance(row.personId,{hasRecoveryCode:true});
this.setData(issuedCodesDialogData('recovery',[{
key:row.accountId,personName:row.name,studentId:a.studentId||row.studentId,code:a.code
}]));
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async changeSelectedHrRecoveryCodes(_2d){
if(!this.data.canGlobalAccountManage)return f('forbidden');
if(_2d)return this.revokeSelectedHrRecoveryCodes();
const rows=this.getSelectedHrGovernanceRows().filter((a)=>(
a.canIssueRecovery
));
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(b.copy_3947b0ede8);
const n=this.beginAuthBatchOperation('member-recovery-batch');
try{
const c=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'issue_codes',idField:'accountIds',
ids:rows.map((a)=>a.accountId),batchSize:100,
failureMessage:b.copy_e5392c8b50,
extraData:{organizationId:d.getSnapshot().orgId||''}
});
const _m=new Map(rows.map((a)=>[String(a.accountId),a]));
const r=[];
const l=flattenIssued(c).map((a)=>{
const row=_m.get(String(a.accountId));
if(row)r.push({personId:row.personId,patch:{hasRecoveryCode:true}});
return{
key:a.accountId,
personName:a.name||row&&row.name||b.copy_6e1cafa10a,
studentId:a.studentId||row&&row.studentId||'',
code:a.code
};
});
if(!l.length)return f('unknown');
this.setData(issuedCodesDialogData('recovery',l));
this.patchHrGovernanceBatch(r);
this.clearHrMemberSelection();
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

issueSelectedHrRecoveryCodes(){
return this.changeSelectedHrRecoveryCodes(false);
},

revokeSelectedHrRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return f('forbidden');
const rows=this.getSelectedHrGovernanceRows().filter((a)=>a.canRevokeRecovery);
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(b.copy_3947b0ede8);
this._openCredentialRevokeConfirm('recovery',rows,true);
},

revokeHrMemberRecoveryCode(e){
if(!this.canOperateHrAccount('manageRecoveryCode'))return f('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((a)=>String(a.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.accountId|| !row.canRevokeRecovery)return f('changed');
this._openCredentialRevokeConfirm('recovery',[row],false);
},

async _revokeHrRecoveryTargets(targets,u){
if(!(u?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode'))
|| !targets|| !targets.length)return f('changed');
if(this.data.authActionLoadingKey)return;
const _l=u?'member-recovery-revoke':'member-recovery-revoke-'+targets[0].hrId;
const n=this.beginAuthBatchOperation(_l);
try{
if(!u){
const i=targets[0];
const c=await callFunction({name:'admin/auth/recoveries',data:{
action:'revoke_codes',
accountIds:[i.accountId],
organizationId:i.organizationId||d.getSnapshot().orgId||''
}});
if(!d.isRequestCurrent(this,n))return;
if(c.status!=='success')throw createResultError(c);
this.patchHrGovernance(i.personId,{hasRecoveryCode:false});
showShortToast(b.copy_42e9898395,'success');
return;
}
const c=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'revoke_codes',idField:'accountIds',
ids:targets.map((a)=>a.accountId),batchSize:100,
failureMessage:b.copy_5254a703ec,
extraData:{organizationId:d.getSnapshot().orgId||''}
});
const _m=new Map(targets.map((a)=>[String(a.accountId),a]));
const r=[];
c.completedIds.forEach((id)=>{
const i=_m.get(String(id));
if(i)r.push({personId:i.personId,patch:{hasRecoveryCode:false}});
});
this.patchHrGovernanceBatch(r);
this.clearHrMemberSelection();
showShortToast(c.failures.length?b.copy_5254a703ec:b.copy_42e9898395,c.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,b.copy_8351ecc192));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

switchAuthPersonnelTab(e){
const key=String(e.currentTarget.dataset.key||'');
if(!key||key===this.data.activeAuthPersonnelTab)return;
this.setData({activeAuthPersonnelTab:key,authSearch:''});
this.loadAuthPersonnel();
},

onAuthScopeChange(e){
const _9=this.data.authScopeOptions[Number(e.detail.value||0)];
if(!_9||_9.id===this.data.authScopeOrganizationId)return;
this._authPendingClaimsRaw=[];
this._authEligiblePeopleRaw=[];
this._authRecoveryRequestsRaw=[];
this._authAccountsRaw=[];
this.setData({
authScopeOrganizationId:_9.id||'',
authScopeOrganizationName:_9.name||'',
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

applyAuthPersonnelFilter(D){
const _2e=new Set(this.data.selectedAuthClaimIds||[]);
const _2f=new Set(this.data.selectedAuthEligiblePersonIds||[]);
const _2g=new Set(this.data.selectedAuthAccountIds||[]);
this.setData({
authPendingClaims:(this._authPendingClaimsRaw||[]).filter((a)=>matchesKeyword(a,D))
.map((a)=>Object.assign({},a,{selected:_2e.has(a.id)})),
authEligiblePeople:(this._authEligiblePeopleRaw||[]).filter((a)=>matchesKeyword(a,D))
.map((a)=>Object.assign({},a,{selected:_2f.has(a.personId)})),
authRecoveryRequests:(this._authRecoveryRequestsRaw||[]).filter((a)=>matchesKeyword(a,D)),
authAccounts:(this._authAccountsRaw||[]).filter((a)=>matchesKeyword(a,D))
.map((a)=>Object.assign({},a,{selected:_2g.has(a.accountId)}))
});
},

async loadAuthPersonnel(_2h,_2i){
const tab=_2i||this.data.activeAuthPersonnelTab;
if(!tab||this.data.authPersonnelLoading)return;
if(!_2h&&this.data.authPersonnelLoaded[tab]){
this.applyAuthPersonnelFilter(this.data.authSearch);
return;
}
const request=d.beginRequest(this,'authPersonnel-'+tab);
this.setData({authPersonnelLoading:true});
try{
if(tab==='onboarding')await this.loadAuthOnboarding();
if(tab==='accounts')await this.loadAuthAccounts();
if(tab==='policy')await this.loadAuthPolicy();
if(!d.isRequestCurrent(this,request))return;
this.setData({
authPersonnelLoaded:Object.assign({},this.data.authPersonnelLoaded,{[tab]:true})
});
this.applyAuthPersonnelFilter(this.data.authSearch);
}catch(error){
if(!d.isRequestCurrent(this,request))return;
showShortToast(getErrorText(error,b.copy_e58fa637eb));
}finally{
if(d.isRequestCurrent(this,request))this.setData({authPersonnelLoading:false});
}
},

async loadAuthOnboarding(){
const organizationId=this.data.authScopeOrganizationId;
const W=await callFunction({name:'listHrGovernance',data:{organizationId}});
const results=await Promise.all([
callFunction({name:'admin/auth/claims',data:{
action:'list',limit:_g,organizationId
}})
]);
if(results[0].status!=='success'||W.status!=='success'){
throw createResultError(results[0],b.copy_e58fa637eb);
}
this._authPendingClaimsRaw=(results[0].list||[]).map(decorateClaim);
this._authEligiblePeopleRaw=uniquePeople((W.rows||[])
.filter((a)=>a.auth&& !a.auth.hasBindingHistory)
.map((a)=>Object.assign({},a,{
hasActiveInvite:Boolean(a.auth.hasActiveInvite),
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
const W=await callFunction({name:'listHrGovernance',data:{organizationId}});
const results=await Promise.all([
callFunction({name:'admin/auth/recoveries',data:{
action:'list',limit:_g,organizationId
}}),
callFunction({name:'admin/auth/accounts',data:{
action:'list',limit:_g,organizationId
}})
]);
if(results[0].status!=='success'||results[1].status!=='success'||W.status!=='success'){
throw createResultError(results.find(c=>c.status!=='success'),b.copy_e58fa637eb);
}
this._authRecoveryRequestsRaw=(results[0].list||[]).map(decorateClaim);
const _2j=new Map((results[1].list||[]).map((a)=>[String(a.personId||''),a]));
this._authAccountsRaw=(W.rows||[]).filter((a)=>a.accountId).map((a)=>{
const F=_2j.get(String(a.personId||''))||{};
const h=a.auth||{};
return decorateAccount(Object.assign({},F,a,{
accountId:a.accountId||F.accountId,
accountStatus:h.status||F.accountStatus,
hasRecoveryCode:Boolean(h.hasRecoveryCode),
activeSessionCount:Number(h.activeSessionCount||F.activeSessionCount||0),
hasPendingClaim:Boolean(h.hasPendingClaim||F.hasPendingClaim),
hasActiveInvite:Boolean(h.hasActiveInvite||F.hasActiveInvite)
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
const request=d.beginRequest(this,'authPolicyLoad');
this.setData({authPolicyLoading:true,authPolicyLoadFailed:false});
try{
const c=await callFunction({name:'admin/auth/policy',data:{action:'get'}});
if(!d.isRequestCurrent(this,request))return;
if(c.status!=='success')throw createResultError(c,b.copy_e58fa637eb);
this.setData({authPolicy:mapPolicy(c.policy),authPolicyLoadFailed:false});
}catch(error){
if(!d.isRequestCurrent(this,request))return;
this.setData({authPolicyLoadFailed:true});
throw error;
}finally{
if(d.isRequestCurrent(this,request))this.setData({authPolicyLoading:false});
}
},

retryAuthPolicy(){
this.loadAuthPolicy().catch(()=>{
showShortToast(b.copy_439c4fcf37);
});
},

toggleAuthClaimSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const g=new Set(this.data.selectedAuthClaimIds||[]);
if(g.has(id))g.delete(id);else g.add(id);
this.setData({selectedAuthClaimIds:Array.from(g)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

toggleAuthEligibleSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const g=new Set(this.data.selectedAuthEligiblePersonIds||[]);
if(g.has(id))g.delete(id);else g.add(id);
this.setData({selectedAuthEligiblePersonIds:Array.from(g)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

toggleAuthAccountSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const g=new Set(this.data.selectedAuthAccountIds||[]);
if(g.has(id))g.delete(id);else g.add(id);
this.setData({selectedAuthAccountIds:Array.from(g)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthClaims(){
this.setData({selectedAuthClaimIds:this.data.authPendingClaims.map((a)=>a.id)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthEligible(){
this.setData({selectedAuthEligiblePersonIds:this.data.authEligiblePeople.map((a)=>a.personId)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthAccounts(){
const _2k=this.data.authAccounts
.filter((a)=>a.accountStatus!=='frozen')
.map((a)=>a.accountId);
this.setData({selectedAuthAccountIds:_2k});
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
const _2l=String(e.currentTarget.dataset.name||'');
if(this.data.authActionLoadingKey)return;
if(!claimId)return f('changed');
const _1i=(this._authPendingClaimsRaw||[]).find((a)=>String(a.id||'')===claimId);
this.setData({authActionLoadingKey:'claim-'+claimId});
try{
const c=await callFunction({name:'admin/auth/claims',data:{
action:'issue_code',claimId,
expiresInHours:this.data.verificationCodeHours
}});
if(c.status!=='success'|| !c.verificationCode){
throw createResultError(c);
}
this._authPendingClaimsRaw=(this._authPendingClaimsRaw||[]).map((a)=>
a.id===claimId?Object.assign({},a,{hasActiveCode:true}):a);
this.setData(issuedCodesDialogData('verification',[{
key:claimId,
personName:_2l,
studentId:_1i?_1i.studentId:'',
code:c.verificationCode
}]));
this.applyAuthPersonnelFilter(this.data.authSearch);
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async issueSelectedAuthClaimCodes(){
const ids=this.data.selectedAuthClaimIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return f('changed');
const X={};
(this._authPendingClaimsRaw||[]).forEach((a)=>{X[a.id]=a;});
const n=this.beginAuthBatchOperation('claim-batch');
try{
const o=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_codes',idField:'claimIds',
ids,batchSize:50,failureMessage:b.copy_9662ceba48,
extraData:{expiresInHours:this.data.verificationCodeHours}
});
const l=flattenIssued(o).map((a)=>({
key:a.claimId,
personName:X[a.claimId]&&X[a.claimId].name||b.copy_87e91ac4b4,
studentId:X[a.claimId]?X[a.claimId].studentId:'',
code:a.verificationCode
}));
const g=new Set(l.map((a)=>a.key));
this._authPendingClaimsRaw=(this._authPendingClaimsRaw||[]).map((a)=>
g.has(a.id)?Object.assign({},a,{hasActiveCode:true}):a);
this.setData(issuedCodesDialogData('verification',l,{selectedAuthClaimIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(o.failures.length)showShortToast(b.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

async issueSelectedInitialCodes(){
const ids=this.data.selectedAuthEligiblePersonIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return f('changed');
const n=this.beginAuthBatchOperation('invite-batch');
try{
const o=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_invites',idField:'personIds',
ids,batchSize:100,failureMessage:b.copy_9662ceba48,
extraData:{
organizationId:this.data.authScopeOrganizationId,
expiresInHours:this.data.verificationCodeHours
}
});
const l=flattenIssued(o).map((a)=>({
key:a.inviteId||a.personId,
personId:a.personId,
personName:a.name,
studentId:a.studentId,
code:a.code
}));
const g=new Set(l.map((a)=>a.personId));
this._authEligiblePeopleRaw=(this._authEligiblePeopleRaw||[]).map((a)=>
g.has(a.personId)?Object.assign({},a,{hasActiveInvite:true}):a);
this.setData(issuedCodesDialogData('verification',l,{selectedAuthEligiblePersonIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(o.failures.length)showShortToast(b.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

async revokeSelectedInitialCodes(){
const ids=this.data.selectedAuthEligiblePersonIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return f('changed');
const n=this.beginAuthBatchOperation('invite-revoke');
try{
const o=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_invites',idField:'personIds',
ids,batchSize:100,failureMessage:b.copy_8351ecc192,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const g=new Set(o.completedIds);
this._authEligiblePeopleRaw=(this._authEligiblePeopleRaw||[]).map((a)=>
g.has(a.personId)?Object.assign({},a,{hasActiveInvite:false}):a);
this.setData({selectedAuthEligiblePersonIds:[]});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(o.failures.length?b.copy_fe17a0abf0:b.copy_4b5b472953,
o.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,b.copy_8351ecc192));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

openAuthRecoveryDialog(e){
if(!this.canOperateHrAccount('approveRecovery'))return f('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const A=(this._authRecoveryRequestsRaw||[]).find((a)=>a.id===id)
||(()=>{
const row=(this._hrProfileRawRows||[]).find((a)=>a.auth&&a.auth.pendingRecoveryId===id);
return row?Object.assign({},row,{id}):null;
})();
if(A)this._openMemberAccountDialog({showAuthRecoveryDialog:true,pendingAuthRecovery:A});
},

closeAuthRecoveryDialog(){
if(this.data.authActionLoadingKey)return;
this.setData({showAuthRecoveryDialog:false,pendingAuthRecovery:null});
},

retryDetailHrSecurity(){
const row=this.data.detailHrGovernance;
if(row&& !this.data.detailHrReadOnly)return this.loadDetailHrSecurity(row.personId);
},

async loadDetailHrSecurity(personId,_2m){
if(!this.canLoadHrAccountSecurity(this.data.detailHrGovernance))return;
if(!personId)return;
const _1j=String(personId);
const _2n=Number(_2m||this._hrPersonDetailRequestId||0);
const request=d.beginRequest(this,'hrAccountSecurity');
const current=()=>d.isRequestCurrent(this,request)
&&Number(this._hrPersonDetailRequestId||0)===_2n
&&String((this.data.detailHrGovernance||{}).personId||'')===_1j
&&this.data.showHrPersonDetail;
if(this.data.detailHrSecurityFailed)this.setData({detailHrSecurityFailed:false});
try{
const c=await callFunction({name:'admin/auth/security',data:{personId}});
if(!current())return;
const t=c&&c.accountOperations;
const _1k=t&&t.revokeSession===true&& !t.read&& !t.resetPassphrase
&&Array.isArray(c.sessions);
if(!c||c.status!=='success'||(!_1k&&typeof c.passphraseSet!=='boolean')){
this.setData({detailHrSecurity:null,detailHrSecurityFailed:true});
return;
}
const _1l=this.data.detailHrGovernance.auth||{};
const passphraseSet=_1k
?(t.revokePassphrase&&typeof _1l.hasPassphrase==='boolean'?_1l.hasPassphrase:null)
:c.passphraseSet;
const sessions=(c.sessions||[]).map(function(a){
return Object.assign({},a,{
lastSeenText:a.lastSeenAt
?formatAuditDetailTime(a.lastSeenAt,a.lastSeenAtReviewStatus)
:b.copy_cb56cac0f1
});
});

const _2o=Array.isArray(c.devices)&&c.devices.length
?c.devices
:sessions.map(function(a){
return Object.assign({},a,{
deviceKey:'',
sessionId:a.id,
sessionCount:1,
recognized:a.recognized!==false
});
});
const devices=_2o.map(function(a){
const sessionId=String(a.sessionId||'');
const deviceKey=String(a.deviceKey||'');
return Object.assign({},a,{
sessionId,
deviceKey,
_rowKey:deviceKey?'device:'+deviceKey:'session:'+sessionId,
lastSeenText:a.lastSeenAt
?formatAuditDetailTime(a.lastSeenAt,a.lastSeenAtReviewStatus)
:b.copy_cb56cac0f1
});
});
this.setData({
detailHrSecurity:{
personId:_1j,
account:c.account||null,
accountExists:Boolean(c.accountExists),
accountOperations:c.accountOperations||null,
bindingStatus:c.bindingStatus||'',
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
_1.stop(this);
if(typeof wx.hideKeyboard==='function'){
try{wx.hideKeyboard({});}catch(_){}
}
}else if(this._dialogFocus&&this._dialogFocus.body==='member')_1.stop(this);
},

toggleDetailPassphraseForm(){
if(this.data.authActionLoadingKey||this.data.savingDetailHr||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible
||this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.data.showDetailPassphraseForm&& !this.canOperateHrAccount('resetPassphrase'))return this.showMemberPassphraseNotice(j.passphraseForbidden);
this.setData({
showDetailPassphraseForm:!this.data.showDetailPassphraseForm,
memberPassphraseSession:this.data.memberPassphraseSession+1,
detailPassphraseError:'',
detailHrPassphraseInput:''
});
},

onDetailPassphraseInput(e){

const _1m=e.currentTarget&&e.currentTarget.dataset;
if(!_1m||Number(_1m.passphraseSession)!==this.data.memberPassphraseSession)return;
if(this.data.savingDetailHr||this.data.authActionLoadingKey|| !this.data.showDetailPassphraseForm
||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible||this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.canOperateHrAccount('resetPassphrase'))return this.rejectMemberPassphrase(j.passphraseForbidden);
this.setData({detailHrPassphraseInput:String(e.detail.value||''),detailPassphraseError:''});
},

showMemberPassphraseNotice(content,title=j.passphraseNotSaved){
if(this.data.memberPassphraseNoticeVisible)return;

const _2p=this._memberPassphraseNotice={};
this.setData({memberPassphraseNoticeVisible:true,memberPassphraseSession:this.data.memberPassphraseSession+1});
_1.stop(this);
appToast.showModal({title,content,showCancel:false,confirmText:j.passphraseDismiss}).then(()=>{
if(this._memberPassphraseNotice!==_2p)return;
this._memberPassphraseNotice=null;
this.setData({memberPassphraseNoticeVisible:false});
});
},

rejectMemberPassphrase(_n,keepDraft=false){
if(keepDraft){
this.setData({detailPassphraseError:_n});
}else{
this.setData({detailHrSecurity:null,detailHrPassphraseInput:'',showDetailPassphraseForm:false,detailPassphraseError:''});
}

if(_n)this.showMemberPassphraseNotice(_n);
else this.showMemberPassphraseNotice(j.passphraseUnknownHelp,j.passphraseResultUnknown);
if(!keepDraft)return this.retryDetailHrSecurity();
},

memberPassphraseIssue(){
const row=this.data.detailHrGovernance;
const k=this.data.detailHrSecurity;
if(!row|| !row.personId||this.data.detailHrReadOnly)return j.passphraseMemberUnavailable;
if(!this.canOperateHrAccount('resetPassphrase'))return j.passphraseForbidden;
if(!k||k.personId!==row.personId||typeof k.passphraseSet!=='boolean'){
return j.passphraseReadFailed;
}
return'';
},


_openMemberAccountDialog(E,options={}){
if(this._memberKeyboardWait||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible
||this.data.savingDetailHr||this.data.memberPassphraseNoticeVisible||this.data.authActionLoadingKey)return;
const hrId=this.data.detailHrId;
const personId=(this.data.detailHrGovernance||{}).personId;
const i=options.targets&&options.targets[0];
if(!options.isBatch&&(!this.data.showHrPersonDetail
||E.authMemberConfirmHrId&&E.authMemberConfirmHrId!==hrId
||E.authMemberConfirmPersonId&&E.authMemberConfirmPersonId!==personId
||i&&(i.hrId!==String(hrId||'')||i.personId!==String(personId||''))))return;
const request=d.beginRequest(this,'memberPassphraseConfirm');
const detailId=this._hrPersonDetailRequestId;
const _1n=this._memberKeyboardWait={};
const open=()=>{
if(this._memberKeyboardWait!==_1n)return;
cancelMemberKeyboardWait.call(this);
if(!d.isRequestCurrent(this,request)||detailId!==this._hrPersonDetailRequestId
||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible||this.data.authActionLoadingKey
||this.data.savingDetailHr||this.data.memberPassphraseNoticeVisible
||(!options.isBatch&&(!this.data.showHrPersonDetail||this.data.detailHrId!==hrId
||(this.data.detailHrGovernance||{}).personId!==personId)))return;
if(E.authMemberConfirmVisible)this._authMemberConfirmPayload=Object.freeze({
action:E.authMemberConfirmAction,detailId,request,hrId,personId,
isBatch:options.isBatch,targets:options.targets,expectedPassphraseSet:options.expectedPassphraseSet
});
this.setData(Object.assign({},E,{memberPassphraseSession:this.data.memberPassphraseSession+1}));
};
_1.stop(this);
if(typeof wx.hideKeyboard!=='function')return open();

_1n.timer=setTimeout(open,300);
try{wx.hideKeyboard({complete:open});}catch(_){open();}
},

saveDetailMemberPassphrase(){
if(this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.data.showHrPersonDetail||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible|| !this.data.showDetailPassphraseForm||this.data.savingDetailHr||this.data.authActionLoadingKey||this.data.authMemberConfirmVisible)return;
const Y=this.memberPassphraseIssue();
if(Y)return this.rejectMemberPassphrase(Y);
const row=this.data.detailHrGovernance;
const _a=this.data.detailHrSecurity.passphraseSet;
const value=this.data.detailHrPassphraseInput.trim();
if(!value)return this.rejectMemberPassphrase(j.passphraseEmpty,true);
const _1o=Array.from(value).length;
if(_1o<12||_1o>128)return this.rejectMemberPassphrase(j.passphraseLengthInvalid,true);
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'passphrase-save',
authMemberConfirmActionLabel:_a?j.resetPassphraseAction:K.save,
authMemberConfirmTitle:_a?K.capabilityNames['auth.accounts.resetPassphrase']:_f.copy_4a52a9d301,
authMemberConfirmMessage:_a?j.resetPassphraseConfirmation:j.setPassphraseConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||b.copy_b04a71edad)
},{expectedPassphraseSet:_a});
},

async submitDetailMemberPassphrase(personId,expectedPassphraseSet){
const value=this.data.detailHrPassphraseInput;
const row=this.data.detailHrGovernance;
if(!this.data.showHrPersonDetail|| !row||row.personId!==personId||this.data.authActionLoadingKey||this.data.savingDetailHr)return;
const Y=this.memberPassphraseIssue();
if(Y)return this.rejectMemberPassphrase(Y);
if(this.data.detailHrSecurity.passphraseSet!==expectedPassphraseSet){
return this.rejectMemberPassphrase(j.passphraseChangedHelp);
}
if(!value.trim())return this.rejectMemberPassphrase(j.passphraseEmpty,true);
this.setData({authActionLoadingKey:'member-passphrase-save'});
const detailId=this._hrPersonDetailRequestId;
const request=d.beginRequest(this,'memberPassphraseSave');
const current=()=>d.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId&&this.data.showHrPersonDetail
&&(this.data.detailHrGovernance||{}).personId===personId;
try{
const c=await callFunction({name:'admin/auth/security/passphrase',data:{personId,value,expectedPassphraseSet}});
if(!current())return;
if(!c||c.status!=='success'||c.passphraseSet!==true){
throw createResultError(c);
}
const patch={hasPassphrase:true};
if(c.accountInitialized)patch.status='verified';
this.patchHrGovernanceBatch([{personId,patch,rowPatch:{accountId:String(c.accountId||row.accountId||'')}}],{
showDetailPassphraseForm:false,
detailHrPassphraseInput:'',
'detailHrSecurity.accountExists':true,
'detailHrSecurity.passphraseSet':true
});
}catch(error){
if(!current()||error.statusCode===401||error.status==='org_context_required')return;
const G=error.code||error.status;
if(G==='passphrase_length_invalid')return this.rejectMemberPassphrase(j.passphraseLengthInvalid,true);
if(G==='weak_passphrase')return this.rejectMemberPassphrase(j.passphraseWeakHelp,true);
if(G==='method_disabled')return this.rejectMemberPassphrase(j.passphraseDisabledHelp);
if(G==='passphrase_status_changed')return this.rejectMemberPassphrase(j.passphraseChangedHelp);
if(G==='member_not_found')return this.rejectMemberPassphrase(j.passphraseMemberUnavailable);
if(error.statusCode===403||['permission_denied','forbidden','authorization_forbidden'].includes(G)){
return this.rejectMemberPassphrase(j.passphraseForbidden);
}
return this.rejectMemberPassphrase();
}finally{
if(d.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
}
await this.loadDetailHrSecurity(personId,detailId);
if(!current())return;
if(this.data.detailHrSecurityFailed){
return this.showMemberPassphraseNotice(j.passphraseSavedReadFailed,j.passphraseSaved);
}
showShortToast(b.copy_cd01c4669c,'success');
},

requestMemberDeviceRevoke(e){
if(!this.canOperateHrAccount('revokeSession'))return f('forbidden');
const H=String((e.currentTarget.dataset||{}).rowKey||'');
const k=this.data.detailHrSecurity;
const row=this.getHrGovernanceRow(this.data.detailHrId);
if(this.data.authActionLoadingKey)return;
if(!H|| !k|| !row)return f('changed');
const B=(k.devices||[]).find(function(a){return a._rowKey===H;});
if(!B)return f('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'device-revoke',
authMemberConfirmActionLabel:b.copy_c3f53dd501,
authMemberConfirmTitle:B.sessionId?b.endSessionTitle:b.signOutDeviceTitle,
authMemberConfirmMessage:(B.sessionId?b.endSessionBody:b.signOutDeviceBody)(String(B.deviceLabel||b.copy_e169da88b9)),
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||b.copy_b04a71edad),
authMemberConfirmDeviceRowKey:H,
authMemberConfirmFrozen:false
});
},

requestMemberPassphraseClear(){
if(!this.canOperateHrAccount('revokePassphrase'))return f('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
if(this.data.authActionLoadingKey)return;
const k=this.data.detailHrSecurity;
if(!row|| !k|| !row.personId||k.personId!==row.personId
||k.passphraseSet!==true)return f('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'passphrase-clear',
authMemberConfirmActionLabel:b.copy_5cde2d7c64,
authMemberConfirmTitle:b.copy_f8990cda8e,
authMemberConfirmMessage:j.revokePassphraseConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||b.copy_b04a71edad),
authMemberConfirmDeviceRowKey:'',
authMemberConfirmFrozen:false
});
},

async revokeMemberDevice(H){
if(!this.canOperateHrAccount('revokeSession'))return f('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
const personId=String(row&&row.personId||'');
const k=this.data.detailHrSecurity||{};
const B=(k.devices||[]).find(function(a){return a._rowKey===H;});
if(this.data.authActionLoadingKey)return;
if(!B|| !personId||k.personId!==personId)return f('changed');
const I=String(B.sessionId||'');
const request=d.beginRequest(this,'memberDeviceRevoke');
const detailId=this._hrPersonDetailRequestId;
const current=()=>d.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId
&&this.data.showHrPersonDetail&&(this.data.detailHrGovernance||{}).personId===personId;
this.setData({authActionLoadingKey:'member-device-revoke'});
try{
const c=await callFunction({
name:'admin/auth/security/sessions/revoke',
data:I
?{personId,sessionId:I}
:{personId,deviceKey:String(B.deviceKey||'')}
});
if(!current())return;
if(!c||c.status!=='success'){
throw createResultError(c);
}
const _2q=Math.max(Number(c.revokedCount||(I?1:0)),1);
const devices=(k.devices||[]).filter(function(a){return a._rowKey!==H;});
const _o={'detailHrSecurity.devices':devices};
if(I)_o['detailHrSecurity.sessions']=(k.sessions||[]).filter(a=>String(a.id)!==I);
const h=this.data.detailHrGovernance.auth||{};
if(typeof h.activeSessionCount==='number'){
_o['detailHrGovernance.auth.activeSessionCount']=Math.max(h.activeSessionCount-_2q,0);
}
this.setData(_o);
showShortToast(I?b.endSessionDone:b.signOutDeviceDone,'success');
}catch(error){
if(current())showShortToast(getErrorText(error,b.copy_bff49f783f));
}finally{
if(d.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
}
},

async clearMemberPassphrase(){
if(!this.canOperateHrAccount('revokePassphrase'))return f('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
const personId=String(row&&row.personId||'');
const detailId=this._hrPersonDetailRequestId;
if(this.data.authActionLoadingKey|| !this.data.showHrPersonDetail||this.data.savingDetailHr)return;
const request=d.beginRequest(this,'memberPassphraseClear');
const current=()=>d.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId&&this.data.showHrPersonDetail
&&(this.data.detailHrGovernance||{}).personId===personId;
if(!personId|| !current()|| !this.data.detailHrSecurity||this.data.detailHrSecurity.personId!==personId
||this.data.detailHrSecurity.passphraseSet!==true)return f('changed');
this.setData({authActionLoadingKey:'member-passphrase-clear'});
try{
const c=await callFunction({name:'admin/auth/security/passphrase/revoke',data:{personId}});
if(!current())return;
if(!c||c.status!=='success'){
throw createResultError(c);
}
this.patchHrGovernanceBatch([{personId,patch:{hasPassphrase:false}}],{'detailHrSecurity.passphraseSet':false});
showShortToast(b.copy_8986ce443d,'success');
}catch(error){
if(current())showShortToast(getErrorText(error,b.copy_bff49f783f));
}finally{
if(d.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
if(current())await this.loadDetailHrSecurity(personId,detailId);
}
},

requestAuthAccountFreeze(e){
if(!this.canOperateHrAccount('freeze'))return f('forbidden');
const personId=String(e.currentTarget.dataset.id||'');
const C=e.currentTarget.dataset.frozen===true
||e.currentTarget.dataset.frozen==='true';
if(this.data.authActionLoadingKey)return;
if(!personId)return f('changed');
const row=this.getHrGovernanceRow(e.currentTarget.dataset.hrId);
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'freeze',
authMemberConfirmActionLabel:C?_f.copy_b059d32042:b.copy_b88a1260e3,
authMemberConfirmTitle:C?_f.copy_b059d32042:b.copy_eb1ebe5d11,
authMemberConfirmMessage:C?j.unfreezeAccountConfirmation:j.freezeAccountConfirmation,
authMemberConfirmPersonId:personId,
authMemberConfirmHrId:String(e.currentTarget.dataset.hrId||''),
authMemberConfirmName:String(row&&row.name||b.copy_b04a71edad),
authMemberConfirmFrozen:C
});
},

requestHrWechatUnbind(e){
if(!this.canOperateHrAccount('unbindWechat'))return f('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||this.data.detailHrId||'');
const row=this.getHrGovernanceRow(hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.canUnbindWechat)return f('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'unbind',
authMemberConfirmActionLabel:b.copy_b86e259dd7,
authMemberConfirmTitle:b.copy_71962e6b30,
authMemberConfirmMessage:j.unbindWechatConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:hrId,
authMemberConfirmName:String(row.name||b.copy_b04a71edad),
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
const m=this.data.authMemberConfirmAction;
const personId=this.data.authMemberConfirmPersonId;
const hrId=this.data.authMemberConfirmHrId;
if(!m|| !this.data.authMemberConfirmVisible||this.data.authActionLoadingKey)return;
const s=this._authMemberConfirmPayload;
if(!s||s.action!==m||s.detailId!==this._hrPersonDetailRequestId
|| !d.isRequestCurrent(this,s.request)
||(!s.isBatch&&(!this.data.showHrPersonDetail||s.hrId!==this.data.detailHrId
||s.personId!==(this.data.detailHrGovernance||{}).personId)))return this.closeAuthMemberConfirm();
if(m==='verification-code-revoke'||m==='recovery-code-revoke'){
const _2r=m==='verification-code-revoke'?this.data.canVerifyIdentity
:s.isBatch?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode');
if(!_2r)return f('forbidden');
}
this._authMemberConfirmPayload=null;
this.setData({authMemberConfirmVisible:false});
if(m==='freeze'){
this.toggleAuthAccountFrozen({
currentTarget:{dataset:{id:personId,hrId,frozen:this.data.authMemberConfirmFrozen}}
});
}else if(m==='unbind'){
this.unbindHrWechat({currentTarget:{dataset:{hrId}}});
}else if(m==='device-revoke'){
this.revokeMemberDevice(this.data.authMemberConfirmDeviceRowKey);
}else if(m==='passphrase-save'||m==='passphrase-clear'){
if(m==='passphrase-clear')return this.clearMemberPassphrase();
return this.submitDetailMemberPassphrase(personId,s.expectedPassphraseSet);
}else if(m==='verification-code-revoke'){
this._revokeHrVerificationTargets(s.targets,s.isBatch);
}else if(m==='recovery-code-revoke'){
this._revokeHrRecoveryTargets(s.targets,s.isBatch);
}
},

async approveAuthRecovery(){
if(!this.canOperateHrAccount('approveRecovery'))return f('forbidden');
const A=this.data.pendingAuthRecovery;
if(this.data.authActionLoadingKey)return;
if(!A)return f('changed');
this.setData({authActionLoadingKey:'recovery-'+A.id});
try{
const c=await callFunction({name:'admin/auth/recoveries',data:{
action:'approve',recoveryRequestId:A.id
}});
if(c.status!=='success')throw createResultError(c);
this._authRecoveryRequestsRaw=(this._authRecoveryRequestsRaw||[])
.filter((a)=>a.id!==A.id);
this.patchHrGovernance(A.personId,{
pendingRecoveryId:'',
status:'verified',
hasActiveBinding:true,
activeSessionCount:0
},{wxBindStatus:'bound'});
this.setData({showAuthRecoveryDialog:false,pendingAuthRecovery:null});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(b.copy_dc71c071bc,'success');
}catch(error){
showShortToast(getErrorText(error,b.copy_0531ed9e78));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async toggleAuthAccountFrozen(e){
if(!this.canOperateHrAccount('freeze'))return f('forbidden');
const personId=String(e.currentTarget.dataset.id||'');
const C=e.currentTarget.dataset.frozen===true
||e.currentTarget.dataset.frozen==='true';
if(this.data.authActionLoadingKey)return;
if(!personId)return f('changed');
this.setData({authActionLoadingKey:'freeze-'+personId});
try{
const c=await callFunction({name:'admin/auth/accounts',data:{
action:C?'unfreeze':'freeze',personId
}});
if(c.status!=='success')throw createResultError(c);
const Z=c.accountStatus||(C?'verified':'frozen');
const _b=(this._authAccountsRaw||[]).findIndex((a)=>a.personId===personId);
const _c=_b>=0?this._authAccountsRaw[_b]:null;
const _d=_c?decorateAccount(Object.assign({},_c,{
accountStatus:Z
})):null;
if(_b>=0&&_d)this._authAccountsRaw[_b]=_d;
const _1p=(this.data.authAccounts||[]).findIndex((a)=>a.personId===personId);
const p={};
if(_1p>=0&&_d)p['authAccounts['+_1p+']']=_d;
if(Z==='frozen'){
p.selectedAuthAccountIds=(this.data.selectedAuthAccountIds||[])
.filter((_2s)=>_2s!==(_c&&_c.accountId));
}
const patch=Z==='frozen'
?{status:Z,activeSessionCount:0,pendingRecoveryId:''}
:{status:Z};
this.patchHrGovernanceBatch([{personId,patch}],p);
showShortToast(C?b.copy_5b583a7975:b.copy_4defd9babd,'success');
}catch(error){
showShortToast(getErrorText(error,b.copy_89be75a701));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async issueSelectedRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return f('forbidden');
const ids=this.data.selectedAuthAccountIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return f('changed');
const n=this.beginAuthBatchOperation('recovery-code');
try{
const o=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'issue_codes',idField:'accountIds',
ids,batchSize:100,failureMessage:b.copy_9662ceba48,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const _2t=new Map((this._authAccountsRaw||[]).map((a)=>[String(a.accountId||''),a]));
const l=flattenIssued(o).map((a)=>{
const _e=_2t.get(String(a.accountId||''));
return{
key:a.accountId,
personName:a.name||_e&&_e.name||b.copy_6e1cafa10a,
studentId:a.studentId||_e&&_e.studentId||'',
code:a.code
};
});
const g=new Set(l.map((a)=>a.key));
this._authAccountsRaw=(this._authAccountsRaw||[]).map((a)=>
g.has(a.accountId)?Object.assign({},a,{hasRecoveryCode:true}):a);
this.setData(issuedCodesDialogData('recovery',l,{selectedAuthAccountIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(o.failures.length)showShortToast(b.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,b.copy_9662ceba48));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

async revokeSelectedRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return f('forbidden');
const ids=this.data.selectedAuthAccountIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return f('changed');
const n=this.beginAuthBatchOperation('recovery-code-revoke');
try{
const o=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'revoke_codes',idField:'accountIds',
ids,batchSize:100,failureMessage:b.copy_8351ecc192,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const g=new Set(o.completedIds);
this._authAccountsRaw=(this._authAccountsRaw||[]).map((a)=>
g.has(a.accountId)?Object.assign({},a,{hasRecoveryCode:false}):a);
this.setData({selectedAuthAccountIds:[]});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(o.failures.length?b.copy_fe17a0abf0:b.copy_4b5b472953,
o.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,b.copy_8351ecc192));
}finally{
if(d.isRequestCurrent(this,n))this.setData({authActionLoadingKey:''});
}
},

/**
     * 导出本次生成的号码。
     * 号码只展示一次且不允许出现「复制不全」，因此统一导出为表格文件：
     * 每一行是姓名 / 学号 / 认证码（或恢复码），由表格文件保证完整可分发。
     */
exportAuthIssuedCodes(){
const rows=this.data.authIssuedCodes||[];
const J=issuedCodeTexts(this.data.authIssuedCodeKind);
if(!rows.length)return showShortToast(J.emptyText);
appToast.showActionSheet({
itemList:[b.credentialExportFormatExcel,b.credentialExportFormatCsv],
success:(res)=>{
this._exportAuthIssuedCodes(res.tapIndex===0?'excel':'csv',rows,J);
},
fail:()=>{}
});
},

async _exportAuthIssuedCodes(_2u,rows,J){
const headers=[
{key:'name',label:b.credentialExportColumnName},
{key:'studentId',label:b.credentialExportColumnStudentId},
{key:'code',label:J.codeLabel}
];
const _1q=rows.map((a)=>({
name:a.personName||'',
studentId:a.studentId||'',
code:a.code||''
}));
const _2v=String(this.data.authScopeOrganizationName||'').trim();
const _1r=_2v+J.fileName;
try{
if(_2u==='csv'){
await saveAndShareFile(buildCsv(headers,_1q),_1r,'csv');
return;
}
const c=await this.callCloud('buildTableFile',{
format:'excel',
headers,
rows:_1q,
sheetName:J.sheetName
});
if(!c||c.status!=='success'|| !c.fileBase64){
showShortToast(b.credentialExportFailed);
return;
}
await saveAndShareFile(c.fileBase64,_1r,c.extension||'xlsx');
}catch(error){
showShortToast(getErrorText(error,b.credentialExportFailed));
}
},

closeAuthCodeDialog(){
this.setData({showAuthCodeDialog:false,authIssuedCodes:[],authIssuedCodeKind:'verification'});
},

onAuthPolicySwitch(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return f('forbidden');
const _0=String(e.currentTarget.dataset.field||'');
if(!_0|| !this.data.authPolicy)return;
const authPolicy=Object.assign({},this.data.authPolicy,{[_0]:Boolean(e.detail.value)});
this.setData({authPolicy});
},

onAuthPolicyValue(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return f('forbidden');
const _0=String(e.currentTarget.dataset.field||'');
if(!_0|| !this.data.authPolicy)return;
const value=String(e.detail.value||'');
this.setData({authPolicy:Object.assign({},this.data.authPolicy,{[_0]:value})});
},

clearAuthPolicyDate(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return f('forbidden');
const _p=String(e.currentTarget.dataset.prefix||'');
if(!_p|| !this.data.authPolicy)return;
const authPolicy=Object.assign({},this.data.authPolicy);
authPolicy[_p+'Date']='';
authPolicy[_p+'Time']='';
this.setData({authPolicy});
},

async saveAuthPolicy(){
if(this.data.authActionLoadingKey)return;
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return f('forbidden');
const v=this.data.authPolicy;
if(!v)return f('unavailable');
const request=d.beginRequest(this,'authPolicySave');
this.setData({authActionLoadingKey:'policy-save'});
try{
const c=await callFunction({name:'admin/auth/policy',data:Object.assign({},v,{
claimStartsAt:combinePolicyDateTime(v.claimStartsDate,v.claimStartsTime),
claimEndsAt:combinePolicyDateTime(v.claimEndsDate,v.claimEndsTime)
})});
if(!d.isRequestCurrent(this,request))return;
if(c.status!=='success')throw createResultError(c);
this.setData({authPolicy:mapPolicy(c.policy||v)});
showShortToast(b.copy_0aacec2714,'success');
}catch(error){
if(!d.isRequestCurrent(this,request))return;
showShortToast(getErrorText(error,b.copy_215e3c57da));
}finally{
if(d.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
}
}
}
});
