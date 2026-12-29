const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const{callFunction,showShortToast,getErrorText,createResultError,formatAuditTime,formatAuditDetailTime}=require('../../../../../../../../utils/api');
const _2=require('../../../../../../../../utils/authContext');
const _3=require('../../../../../../../../utils/orgSession');
const _4=require('../../../../../../../../utils/appToast');
const _5=require('../../../../../../../../utils/dialogFocus');
const _6=require('../../../../../../../../utils/dateTime');
const{describeProfile}=require('../../../../../utils/hrProfileStatusView');
const _7=require('../../../../../../../../locales/zh-CN/home').text;
const _8=require('../../../../../../../../locales/zh-CN/authorization');
const _9=_8.unified;
const _a=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const{buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');

const _b=2000;

function splitPolicyDateTime(value){
return value?_6.splitSystemDateTime(value):{date:'',time:''};
}

function combinePolicyDateTime(_c,_d){
return _c?_6.systemDateTimeToIsoUtc(_c,_d||'00:00'):'';
}

function decorateClaim(_e){
return Object.assign({},_e,{
selected:false,
createdText:formatAuditTime(String(_e.createdAt||''),_e.createdAtReviewStatus),
expiresText:formatAuditTime(String(_e.expiresAt||''),_e.expiresAtReviewStatus)
});
}

function decorateAccount(_e){
const _f={
verified:_1.copy_8e4abe3d58,
frozen:_1.copy_ddaba44b59,
recovery_required:_1.copy_16399ef078
};
return Object.assign({},_e,{
selected:false,
statusLabel:_f[_e.accountStatus]||_1.accountStateUnknown
});
}

function decorateGovernanceRow(_e,_g){
const _h=Boolean(_e&&_e.auth);
const auth=Object.assign({},_e&&_e.auth||{});
const _i=typeof auth.hasActiveBinding==='boolean'
?(auth.hasActiveBinding?'bound':'unbound'):'unknown';
const _j=String(_e&&_e.wxBindStatus||_i);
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
}else if(_h&& !_e.accountId){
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
:_e&&_e.accountId
?_1.copy_a2c1301ea7
:_1.copy_2f9c8ba49c;
return Object.assign({},_e,{
auth,
wxBindStatus:_j,
governanceAvailable:_h,
selected:Boolean(_g),
accountState,
accountStateText,
accountStateClass,
verificationText,
recoveryText,
showVerificationStatus:accountState==='unbound'||accountState==='pending_verification',
canIssueVerification:Boolean(_h&&auth.status==='pending_verification'
&&(auth.hasPendingClaim|| !auth.hasBindingHistory)),
canRevokeVerification:Boolean(_h&&(auth.hasActiveClaimCode||auth.hasActiveInvite)),
canIssueRecovery:Boolean(_h&&_e&&_e.accountId&&auth.status!=='frozen'),
canRevokeRecovery:Boolean(_h&&_e&&_e.accountId&&auth.hasRecoveryCode&&auth.status!=='frozen'),
canUnbindWechat:Boolean(_h&&_e&&_e.personId&&(_j==='bound'||auth.hasActiveBinding)),
canSelectForAuth:Boolean(_h&&(
(auth.hasPendingClaim|| !auth.hasBindingHistory)
||(_e&&_e.accountId&&auth.status!=='frozen')
))
});
}

function matchesKeyword(_e,_k){
if(!_k)return true;
const _l=[_e.name,_e.studentId,_e.organizationName,
_e.requestedOrganizationName,_e.departmentName,_e.identityName,
_e.workGroupName].filter(Boolean).join(' ').toLowerCase();
return _l.indexOf(_k.toLowerCase())>=0;
}

function uniquePeople(rows){
const _m=new Set();
return(rows||[]).filter(function(_e){
const id=String(_e.personId||'');
if(!id||_m.has(id))return false;
_m.add(id);
return true;
});
}

function splitIntoBatches(ids,_n){
const rows=Array.from(new Set((ids||[]).map(String).filter(Boolean)));
const _o=[];
for(let index=0;index<rows.length;index+=_n){
_o.push(rows.slice(index,index+_n));
}
return _o;
}

async function runBatchedAuthAction(options){
const assertCurrent=()=>{
if(options.isCurrent&& !options.isCurrent()){
const error=new Error('auth_batch_context_changed');
error.silent=true;
throw error;
}
};
const _o=splitIntoBatches(options.ids,options.batchSize);
const results=[];
const completedIds=[];
const failures=[];
for(let index=0;index<_o.length;index+=1){
assertCurrent();
if(options.isCurrent&& !options.isCurrent())break;
const _p=_o[index];
try{
const data=Object.assign({},options.extraData||{},{
action:options.action,
[options.idField]:_p
});
const _q=await callFunction({name:options.name,data});
assertCurrent();
if(_q.status!=='success'){
const _r=['invalid_params','forbidden','permission_denied','auth_failed','not_found'].indexOf(_q.code||_q.status)!== -1;
failures.push({ids:_p,state:_r?'rejected':'unknown'});
if(options.onOutcome)options.onOutcome(_p,_r?'rejected':'unknown');
continue;
}
results.push(_q);
const _s=options.idField==='claimIds'?'claimId':options.idField==='personIds'?'personId':'accountId';
const _t=options.action.indexOf('issue')===0
?new Set((_q.issued||[]).filter(_e=>_e.code||_e.verificationCode).map(_e=>String(_e[_s]||''))):null;
const _u=_t?_p.filter(id=>_t.has(id)):_p;
const _v=_t?_p.filter(id=> !_t.has(id)):[];
completedIds.push.apply(completedIds,_u);
if(options.onOutcome)options.onOutcome(_u,'confirmed');
if(_v.length){
failures.push({ids:_v,state:'unknown'});
if(options.onOutcome)options.onOutcome(_v,'unknown');
}
}catch(error){
assertCurrent();
failures.push({ids:_p,state:'unknown'});
if(options.onOutcome)options.onOutcome(_p,'unknown');
}
}
return{results,completedIds,failures};
}

function flattenIssued(_w){
return(_w.results||[]).reduce(function(rows,_q){
return rows.concat(_q.issued||[]);
},[]);
}

/**
 * 生成（认证码 / 恢复码）展示弹窗的数据补丁。
 * 号码只在生成时展示一次，弹窗必须同时带上号码种类，
 * 标题、导出列名和导出文件名都按种类区分，避免恢复码被当成认证码。
 */
function issuedCodesDialogData(_x,rows,_y){
return Object.assign({
authIssuedCodes:rows,
authIssuedCodeKind:_x==='recovery'?'recovery':'verification'
},_y||{},{showAuthCodeDialog:rows.length>0});
}

function issuedCodeTexts(_x){
const _z=_x==='recovery';
return{
codeLabel:_z?_1.credentialExportColumnRecoveryCode:_1.credentialExportColumnVerificationCode,
fileName:_z?_1.credentialExportFileRecovery:_1.credentialExportFileVerification,
sheetName:_z?_1.credentialExportSheetRecovery:_1.credentialExportSheetVerification,
emptyText:_z?_1.credentialExportEmptyRecovery:_1.credentialExportEmptyVerification
};
}

function mapPolicy(_10){
const _11=_10||{};
const _12=splitPolicyDateTime(_11.claim_starts_at||_11.claimStartsAt);
const _13=splitPolicyDateTime(_11.claim_ends_at||_11.claimEndsAt);
return{
initialClaimEnabled:Boolean(_11.initial_claim_enabled!==undefined
?_11.initial_claim_enabled:_11.initialClaimEnabled),
allowRecoveryCode:Boolean(_11.allow_recovery_code!==undefined
?_11.allow_recovery_code:_11.allowRecoveryCode),
allowPassphrase:Boolean(_11.allow_passphrase!==undefined
?_11.allow_passphrase:_11.allowPassphrase),
claimStartsDate:_12.date,
claimStartsTime:_12.time,
claimEndsDate:_13.date,
claimEndsTime:_13.time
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
detailSecurityRetryText:_8.retry,
detailResetPassphraseText:_8.capabilityNames['auth.accounts.resetPassphrase'],
saveMemberProfileText:_9.saveMemberProfile,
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
const _14=(this._hrProfileRawRows||[]).concat(this._authPendingClaimsRaw||[],this._authEligiblePeopleRaw||[],this._authAccountsRaw||[]);
const _15=new Map();
_14.forEach(row=>{
[row.id,row.hrId,row.personId,row.accountId,row.claimId,row.auth&&row.auth.pendingClaimId].filter(Boolean).forEach(id=>_15.set(String(id),row.name||_1.copy_6e1cafa10a));
});
return runBatchedAuthAction(Object.assign({},options,{isCurrent:()=>_3.isRequestCurrent(this,request),onOutcome:(ids,state)=>{
if(!_3.isRequestCurrent(this,request)|| !ids.length)return;
const _16=this.data.authBatchOutcome||{rows:[]};
const _f={confirmed:_1.batchCompleted,rejected:_1.batchRejected,unknown:_1.batchUnconfirmed};
const rows=_16.rows.concat(ids.map(id=>({key:options.idField+':'+id,name:_15.get(String(id))||_1.copy_6e1cafa10a,state,label:_f[state]})));
const counts=Object.keys(_f).map(_17=>({key:_17,label:_f[_17],count:rows.filter(row=>row.state===_17).length}));
this.setData({authBatchOutcome:{rows,counts,expanded:_16.expanded===true,hasUnknown:rows.some(row=>row.state==='unknown')}});
}}));
},
toggleAuthBatchOutcome(){
if(this.data.authBatchOutcome)this.setData({'authBatchOutcome.expanded':!this.data.authBatchOutcome.expanded});
},
initializeAuthPersonnel(){
const _18=[];
if(this.data.canManageAuthPolicy)_18.push({key:'policy',label:_1.copy_aef40f4a64});
const _19=_2.getOrganizations();
const _1a=_3.getSnapshot();
const _1b=_1a.orgId||'';
const _1c=_1a.orgName||'';
const _1d=this.data.isSuperAdmin
?[{id:'',name:_1.copy_d337157f74}].concat(_19)
:[{id:_1b,name:_1c||_1.copy_2b8b8bf904}];
const _1e=_18.some((_e)=>_e.key===this.data.activeAuthPersonnelTab)
?this.data.activeAuthPersonnelTab
:(_18[0]?_18[0].key:'');
const _1f=_1d.find((_e)=>_e.id===this.data.authScopeOrganizationId)
||_1d.find((_e)=>_e.id===_1b)
||_1d[0]
||{id:_1b,name:_1c};
this.setData({
authPersonnelTabs:_18,
activeAuthPersonnelTab:_1e,
authScopeOptions:_1d,
authScopeOrganizationId:_1f.id||'',
authScopeOrganizationName:_1f.name||'',
authPersonnelLoaded:{}
});
return _1e;
},

async loadHrGovernanceRows(){
if(!this.data.canReadAuthGovernance)return new Map();
const request=_3.beginRequest(this,'hrGovernanceRows');
const organizationId=_3.getSnapshot().orgId||'';
const _q=await callFunction({name:'listHrGovernance',data:{organizationId}});
if(!_3.isRequestCurrent(this,request))return new Map();
if(_q.status!=='success')throw createResultError(_q,_1.copy_e58fa637eb);
const _g=new Set(this.data.selectedHrMemberIds||[]);
const rows=(_q.rows||[]).map((_e)=>decorateGovernanceRow(_e,_g.has(String(_e.hrId||_e.id||''))));
this._hrGovernanceRows=rows;
this._hrGovernanceByHrId=new Map(rows.map((_e)=>[String(_e.hrId||_e.id||''),_e]));
return this._hrGovernanceByHrId;
},

mergeHrGovernanceRows(_1g,_1h){
const _g=new Set(this.data.selectedHrMemberIds||[]);
return(_1g||[]).map((row)=>{
const _1i=_1h&&_1h.get(String(row.id||''));
const _1j=_1i?Object.assign({},row,_1i,{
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
const _1k=decorateGovernanceRow(_1j,_g.has(String(row.id||'')));

_1k.auditStatusText=describeProfile(row,_7).statusText;
return this.applyHrGovernancePermissions(_1k);
});
},

applyHrGovernancePermissions(row){
const current=row||{};
const _1l=this.data.authorizationEnforced;
const _1m=this.data.canVerifyIdentity&&(!_1l||current.canVerifyIdentity===true);
const _1n=this.data.canGlobalAccountManage&&(!_1l||current.canGlobalAccountManage===true);
const _1o=current.accountOperations?current.accountOperations.manageRecoveryCode===true
:_1n&&(!_1l||(this.data.canRecoverAccounts&&current.canRecoverAccount===true));
const _1p=current.membershipStatus!=='left'&&(current.accountOperations
?current.accountOperations.unbindWechat===true:_1n);
const _1q=Object.assign({},current,{
canIssueVerification:Boolean(_1m&&current.canIssueVerification),
canRevokeVerification:Boolean(_1m&&current.canRevokeVerification),
canIssueRecovery:Boolean(_1o&&current.canIssueRecovery),
canRevokeRecovery:Boolean(_1o&&current.canRevokeRecovery),
canUnbindWechat:Boolean(_1p&&current.canUnbindWechat),
wechatBindingText:_1p&&current.accountId
?current.wxBindStatus==='bound'?_1.copy_171e9799a7
:current.wxBindStatus==='unbound'?_1.copy_ba9b0425fd:_1.bindingStatusUnknown
:''
});
const _1r=Boolean(row&&row.membershipStatus!=='left'&&(
_1q.canIssueVerification||_1q.canRevokeVerification
||_1q.canIssueRecovery||_1q.canRevokeRecovery
));
return Object.assign(_1q,{canSelectForAuth:_1r});
},

canOperateHrAccount(_1s,_1t){
const row=_1t||this.data.detailHrGovernance;
const _1u=this.data.detailHrSecurity;
if(row&&row.accountOperations){
return row.accountOperations[_1s]===true&&(!_1u|| !_1u.accountOperations||_1u.accountOperations[_1s]===true);
}
return this.data.canGlobalAccountManage&&(_1s!=='approveRecovery'|| !this.data.authorizationEnforced||this.data.canRecoverAccounts);
},

canLoadHrAccountSecurity(row){
if(!row|| !row.personId)return false;
const _1v=row.accountOperations;
return _1v?['read','resetPassphrase','revokeSession'].some(_1s=>_1v[_1s]===true)
:this.data.canGlobalAccountManage;
},

buildHrMemberActionState(rows,_1w){
const _1x=Array.isArray(rows)?rows:[];
const _1y=new Set(_1x
.filter((_e)=>_e.canSelectForAuth)
.map((_e)=>String(_e.id||''))
.filter(Boolean));
const _g=Array.from(new Set((_1w||this.data.selectedHrMemberIds||[])
.map(String)
.filter((id)=>_1y.has(id))));
const _1z=new Set(_g);
const _20=_1x.filter((_e)=>_1z.has(String(_e.id||'')));
return{
selectedHrMemberIds:_g,
hrMemberSelectionCount:_g.length,
hrFilteredSelectableCount:_1y.size,
hrCanSelectAll:_1y.size>0&&_g.length<_1y.size,
hrCanInvertSelection:_1y.size>0,
hrCanClearSelection:_g.length>0,
hrCanIssueVerification:_20.some((_e)=>_e.canIssueVerification),
hrCanRevokeVerification:_20.some((_e)=>_e.canRevokeVerification),
hrCanIssueRecovery:_20.some((_e)=>_e.canIssueRecovery),
hrCanRevokeRecovery:_20.some((_e)=>_e.canRevokeRecovery)
};
},

getHrGovernanceRow(hrId){
const _21=String(hrId||this.data.detailHrId||'');
if(!_21)return null;
return(this._hrProfileRawRows||[]).find((_e)=>String(_e.id||'')===_21)||null;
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
const _g=new Set(this.data.selectedHrMemberIds||[]);
if(_g.has(hrId))_g.delete(hrId);else _g.add(hrId);
this.setData({selectedHrMemberIds:Array.from(_g)});
this.refreshHrMemberSelection();
},

selectAllFilteredHrMembers(){
const ids=(this._hrProfileFilteredRows||[])
.filter((_e)=>_e.canSelectForAuth)
.map((_e)=>String(_e.id||''))
.filter(Boolean);
this.setData({selectedHrMemberIds:ids});
this.refreshHrMemberSelection();
},

invertFilteredHrMembers(){
const _g=new Set(this.data.selectedHrMemberIds||[]);
const ids=(this._hrProfileFilteredRows||[])
.filter((_e)=>_e.canSelectForAuth)
.map((_e)=>String(_e.id||''))
.filter(Boolean)
.filter((id)=> !_g.has(id));
this.setData({selectedHrMemberIds:ids});
this.refreshHrMemberSelection();
},

clearHrMemberSelection(){
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
},

refreshHrMemberSelection(){
const _22=this.buildHrMemberActionState(
this._hrProfileFilteredRows||[],
this.data.selectedHrMemberIds||[]
);
const _g=new Set(_22.selectedHrMemberIds);
const apply=(row)=>Object.assign({},row,{selected:_g.has(String(row.id||''))});
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(apply);
this._hrProfileFilteredRows=(this._hrProfileFilteredRows||[]).map(apply);
this.setData(Object.assign({},_22,{
hrProfileRows:(this.data.hrProfileRows||[]).map(apply)
}));
},

getSelectedHrGovernanceRows(){
const _g=new Set(this.data.selectedHrMemberIds||[]);
return(this._hrProfileFilteredRows||[]).filter((_e)=>_g.has(String(_e.id||'')));
},

patchHrGovernance(personId,patch,rowPatch){
this.patchHrGovernanceBatch([{personId,patch,rowPatch}]);
},

patchHrGovernanceBatch(_23,_24){
const _25=new Map();
(_23||[]).forEach((_26)=>{
const personId=String(_26&&_26.personId||'');
if(!personId)return;
const _16=_25.get(personId)||{patch:{},rowPatch:{}};
_25.set(personId,{
patch:Object.assign({},_16.patch,_26.patch||{}),
rowPatch:Object.assign({},_16.rowPatch,_26.rowPatch||{})
});
});
if(!_25.size)return;
const apply=(row)=>{
const _21=_25.get(String(row.personId||''));
if(!_21)return row;
return this.applyHrGovernancePermissions(decorateGovernanceRow(Object.assign({},row,_21.rowPatch,{
auth:Object.assign({},row.auth||{},_21.patch)
}),row.selected));
};
const _27=new Map();
let _28=false;
this._hrProfileRawRows=(this._hrProfileRawRows||[]).map(row=>{
const _29=apply(row);
if(_29!==row){
_27.set(row.id,_29);
if(row.accountState!==_29.accountState||row.wxBindStatus!==_29.wxBindStatus)_28=true;
}
return _29;
});
const _2a=Object.assign(this.buildHrGovernanceListUpdates(_27,_28),_24);
const _2b=this.data.detailHrGovernance;
const _2c=_2b&&_25.get(String(_2b.personId||''));
if(_2c){
_2a.detailHrGovernance=apply(_2b);
_2a.detailHrGovernance.selected=_2a.selectedHrMemberIds.includes(String(_2b.id||''));
const _1u=this.data.detailHrSecurity;
if(_2c.patch.activeSessionCount===0&&_1u&&_1u.personId===_2b.personId){
_2a['detailHrSecurity.sessions']=[];
_2a['detailHrSecurity.devices']=[];
if(_2c.rowPatch.wxBindStatus)_2a['detailHrSecurity.bindingStatus']=_2c.rowPatch.wxBindStatus;
}
}
this.setData(_2a);
},

async issueHrMemberVerificationCode(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_e)=>String(_e.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.personId)return _0('changed');
this.setData({authActionLoadingKey:'member-verify-'+hrId});
try{
let _2d;
if(row.auth&&row.auth.pendingClaimId){
const _q=await callFunction({name:'admin/auth/claims',data:{
action:'issue_code',claimId:row.auth.pendingClaimId,
expiresInHours:this.data.verificationCodeHours
}});
if(_q.status!=='success'|| !_q.verificationCode)throw createResultError(_q);
_2d={key:row.auth.pendingClaimId,personName:row.name,studentId:row.studentId,code:_q.verificationCode};
this.patchHrGovernance(row.personId,{hasActiveClaimCode:true});
}else{
const _q=await callFunction({name:'admin/auth/claims',data:{
action:'issue_invites',personIds:[row.personId],
organizationId:row.organizationId||_3.getSnapshot().orgId||'',
expiresInHours:this.data.verificationCodeHours
}});
const _e=_q.status==='success'&&_q.issued&&_q.issued[0];
if(!_e|| !_e.code)throw createResultError(_q);
_2d={key:_e.inviteId||row.personId,personName:row.name,studentId:row.studentId,code:_e.code};
this.patchHrGovernance(row.personId,{hasActiveInvite:true});
}
this.setData(issuedCodesDialogData('verification',[_2d]));
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async issueSelectedHrVerificationCodes(){
const rows=this.getSelectedHrGovernanceRows().filter((_e)=>_e.canIssueVerification);
if(this.data.authActionLoadingKey)return;
if(!rows.length)return _0('changed');
const _2e=rows.filter((_e)=>_e.auth&&_e.auth.pendingClaimId);
const _2f=rows.filter((_e)=>_e.personId&&_e.auth&& !_e.auth.pendingClaimId&& !_e.auth.hasBindingHistory);
if(!_2e.length&& !_2f.length)return showShortToast(_1.copy_0bc2266433);
const _2g=this.beginAuthBatchOperation('member-verify-batch');
try{
const _2d=[];
const _2h=[];
if(_2e.length){
const _15=new Map(_2e.map((_e)=>[_e.auth.pendingClaimId,_e]));
const _q=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_codes',idField:'claimIds',
ids:_2e.map((_e)=>_e.auth.pendingClaimId),batchSize:50,
failureMessage:_1.copy_d7ceb7b422,
extraData:{expiresInHours:this.data.verificationCodeHours}
});
flattenIssued(_q).forEach((_e)=>{
const row=_15.get(_e.claimId);
if(row){
_2d.push({key:_e.claimId,personName:row.name,studentId:row.studentId,code:_e.verificationCode});
_2h.push({personId:row.personId,patch:{hasActiveClaimCode:true}});
}
});
}
if(_2f.length){
const _q=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_invites',idField:'personIds',
ids:_2f.map((_e)=>_e.personId),batchSize:100,
failureMessage:_1.copy_d7ceb7b422,
extraData:{
organizationId:_3.getSnapshot().orgId||'',
expiresInHours:this.data.verificationCodeHours
}
});
const _2i=new Map(_2f.map((_e)=>[String(_e.personId),_e]));
flattenIssued(_q).forEach((_e)=>{
const row=_2i.get(String(_e.personId));
if(row){
_2d.push({key:_e.inviteId||_e.personId,personName:row.name,studentId:row.studentId,code:_e.code});
_2h.push({personId:row.personId,patch:{hasActiveInvite:true}});
}
});
}
if(!_2d.length)return _0('unknown');
this.patchHrGovernanceBatch(_2h);
this.setData(issuedCodesDialogData('verification',_2d,{selectedHrMemberIds:[]}));
this.refreshHrMemberSelection();
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

_openCredentialRevokeConfirm(_x,rows,_2j){
const _2k=_x==='verification';
if((_2k&& !this.data.canVerifyIdentity)
||(!_2k&& !(_2j?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode'))))return _0('forbidden');
const targets=freezeCredentialTargets(rows);
if(this.data.authActionLoadingKey)return;
if(!targets.length)return _0('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:_2k?'verification-code-revoke':'recovery-code-revoke',
authMemberConfirmActionLabel:_1.credentialRevokeAction,
authMemberConfirmTitle:_2k
?(_2j?_1.verificationRevokeBatchTitle:_1.verificationRevokeTitle)
:(_2j?_1.recoveryRevokeBatchTitle:_1.recoveryRevokeTitle),
authMemberConfirmMessage:_2k
?_1.verificationRevokeMessage
:_1.recoveryRevokeMessage,
authMemberConfirmPersonId:'',
authMemberConfirmHrId:'',
authMemberConfirmName:_2j
?_1.selectedCredentialMembers(targets.length)
:targets[0].name,
authMemberConfirmFrozen:false,
authMemberConfirmDeviceRowKey:''
},{targets,isBatch:Boolean(_2j)});
},

revokeHrMemberVerificationCode(e){
if(!this.data.canVerifyIdentity)return _0('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_e)=>String(_e.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.personId|| !row.canRevokeVerification)return _0('changed');
this._openCredentialRevokeConfirm('verification',[row],false);
},

async _revokeHrVerificationTargets(targets,_2j){
if(!this.data.canVerifyIdentity)return _0('forbidden');
if(this.data.authActionLoadingKey)return;
if(!targets|| !targets.length)return _0('changed');
const _2l=_2j?'member-verify-revoke-batch':'member-verify-revoke-'+targets[0].hrId;
const _2g=this.beginAuthBatchOperation(_2l);
try{
if(!_2j){
const _21=targets[0];
const _2m=Boolean(_21.pendingClaimId&&_21.hasActiveClaimCode);
const _q=await callFunction({name:'admin/auth/claims',data:_2m?{
action:'revoke_codes',claimIds:[_21.pendingClaimId]
}:{
action:'revoke_invites',personIds:[_21.personId],organizationId:_21.organizationId||_3.getSnapshot().orgId||''
}});
if(!_3.isRequestCurrent(this,_2g))return;
if(_q.status!=='success')throw createResultError(_q);
this.patchHrGovernance(_21.personId,_2m
?{hasActiveClaimCode:false}
:{hasActiveInvite:false});
showShortToast(_1.copy_8832186f8b,'success');
return;
}
const _2e=targets.filter((_e)=>_e.pendingClaimId&&_e.hasActiveClaimCode);
const _2f=targets.filter((_e)=>_e.personId&&_e.hasActiveInvite);
const results=[];
const _2h=[];
if(_2e.length){
const _q=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_codes',idField:'claimIds',
ids:_2e.map((_e)=>_e.pendingClaimId),batchSize:50,
failureMessage:_1.copy_e9798c95c0
});
results.push(_q);
const _2n=new Map(_2e.map((_e)=>[String(_e.pendingClaimId),_e]));
_q.completedIds.forEach((claimId)=>{
const _21=_2n.get(String(claimId));
if(_21)_2h.push({personId:_21.personId,patch:{hasActiveClaimCode:false}});
});
}
if(_2f.length){
const _q=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_invites',idField:'personIds',
ids:_2f.map((_e)=>_e.personId),batchSize:100,
failureMessage:_1.copy_e9798c95c0,
extraData:{organizationId:_3.getSnapshot().orgId||''}
});
results.push(_q);
const _2o=new Map(_2f.map((_e)=>[String(_e.personId),_e]));
_q.completedIds.forEach((personId)=>{
const _21=_2o.get(String(personId));
if(_21)_2h.push({personId:_21.personId,patch:{hasActiveInvite:false}});
});
}
this.patchHrGovernanceBatch(_2h);
const _2p=results.reduce((sum,_q)=>sum+_q.failures.length,0);
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
showShortToast(_2p?_1.copy_e9798c95c0:_1.copy_8832186f8b,_2p?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

revokeSelectedHrVerificationCodes(){
if(!this.data.canVerifyIdentity)return _0('forbidden');
const rows=this.getSelectedHrGovernanceRows().filter((_e)=>_e.canRevokeVerification);
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(_1.copy_f250d102a5);
this._openCredentialRevokeConfirm('verification',rows,true);
},

async issueHrMemberRecoveryCode(e){
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_e)=>String(_e.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !this.canOperateHrAccount('manageRecoveryCode',row)|| !row.accountId)return _0('changed');
this.setData({authActionLoadingKey:'member-recovery-'+hrId});
try{
const _q=await callFunction({name:'admin/auth/recoveries',data:{
action:'issue_codes',accountIds:[row.accountId],organizationId:row.organizationId||_3.getSnapshot().orgId||''
}});
const _e=_q.status==='success'&&_q.issued&&_q.issued[0];
if(!_e|| !_e.code)throw createResultError(_q);
this.patchHrGovernance(row.personId,{hasRecoveryCode:true});
this.setData(issuedCodesDialogData('recovery',[{
key:row.accountId,personName:row.name,studentId:_e.studentId||row.studentId,code:_e.code
}]));
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
this.setData({authActionLoadingKey:''});
}
},

async changeSelectedHrRecoveryCodes(_2q){
if(!this.data.canGlobalAccountManage)return _0('forbidden');
if(_2q)return this.revokeSelectedHrRecoveryCodes();
const rows=this.getSelectedHrGovernanceRows().filter((_e)=>(
_e.canIssueRecovery
));
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(_1.copy_3947b0ede8);
const _2g=this.beginAuthBatchOperation('member-recovery-batch');
try{
const _q=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'issue_codes',idField:'accountIds',
ids:rows.map((_e)=>_e.accountId),batchSize:100,
failureMessage:_1.copy_e5392c8b50,
extraData:{organizationId:_3.getSnapshot().orgId||''}
});
const _2r=new Map(rows.map((_e)=>[String(_e.accountId),_e]));
const _2h=[];
const _2d=flattenIssued(_q).map((_e)=>{
const row=_2r.get(String(_e.accountId));
if(row)_2h.push({personId:row.personId,patch:{hasRecoveryCode:true}});
return{
key:_e.accountId,
personName:_e.name||row&&row.name||_1.copy_6e1cafa10a,
studentId:_e.studentId||row&&row.studentId||'',
code:_e.code
};
});
if(!_2d.length)return _0('unknown');
this.setData(issuedCodesDialogData('recovery',_2d));
this.patchHrGovernanceBatch(_2h);
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

issueSelectedHrRecoveryCodes(){
return this.changeSelectedHrRecoveryCodes(false);
},

revokeSelectedHrRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return _0('forbidden');
const rows=this.getSelectedHrGovernanceRows().filter((_e)=>_e.canRevokeRecovery);
if(!rows.length||this.data.authActionLoadingKey)return showShortToast(_1.copy_3947b0ede8);
this._openCredentialRevokeConfirm('recovery',rows,true);
},

revokeHrMemberRecoveryCode(e){
if(!this.canOperateHrAccount('manageRecoveryCode'))return _0('forbidden');
const hrId=String(e.currentTarget.dataset.hrId||'');
const row=(this._hrProfileRawRows||[]).find((_e)=>String(_e.id||'')===hrId);
if(this.data.authActionLoadingKey)return;
if(!row|| !row.accountId|| !row.canRevokeRecovery)return _0('changed');
this._openCredentialRevokeConfirm('recovery',[row],false);
},

async _revokeHrRecoveryTargets(targets,_2j){
if(!(_2j?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode'))
|| !targets|| !targets.length)return _0('changed');
if(this.data.authActionLoadingKey)return;
const _2l=_2j?'member-recovery-revoke':'member-recovery-revoke-'+targets[0].hrId;
const _2g=this.beginAuthBatchOperation(_2l);
try{
if(!_2j){
const _21=targets[0];
const _q=await callFunction({name:'admin/auth/recoveries',data:{
action:'revoke_codes',
accountIds:[_21.accountId],
organizationId:_21.organizationId||_3.getSnapshot().orgId||''
}});
if(!_3.isRequestCurrent(this,_2g))return;
if(_q.status!=='success')throw createResultError(_q);
this.patchHrGovernance(_21.personId,{hasRecoveryCode:false});
showShortToast(_1.copy_42e9898395,'success');
return;
}
const _q=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'revoke_codes',idField:'accountIds',
ids:targets.map((_e)=>_e.accountId),batchSize:100,
failureMessage:_1.copy_5254a703ec,
extraData:{organizationId:_3.getSnapshot().orgId||''}
});
const _2r=new Map(targets.map((_e)=>[String(_e.accountId),_e]));
const _2h=[];
_q.completedIds.forEach((id)=>{
const _21=_2r.get(String(id));
if(_21)_2h.push({personId:_21.personId,patch:{hasRecoveryCode:false}});
});
this.patchHrGovernanceBatch(_2h);
this.setData({selectedHrMemberIds:[]});
this.refreshHrMemberSelection();
showShortToast(_q.failures.length?_1.copy_5254a703ec:_1.copy_42e9898395,_q.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

switchAuthPersonnelTab(e){
const key=String(e.currentTarget.dataset.key||'');
if(!key||key===this.data.activeAuthPersonnelTab)return;
this.setData({activeAuthPersonnelTab:key,authSearch:''});
this.loadAuthPersonnel();
},

onAuthScopeChange(e){
const _2s=this.data.authScopeOptions[Number(e.detail.value||0)];
if(!_2s||_2s.id===this.data.authScopeOrganizationId)return;
this._authPendingClaimsRaw=[];
this._authEligiblePeopleRaw=[];
this._authRecoveryRequestsRaw=[];
this._authAccountsRaw=[];
this.setData({
authScopeOrganizationId:_2s.id||'',
authScopeOrganizationName:_2s.name||'',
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

applyAuthPersonnelFilter(_k){
const _2t=new Set(this.data.selectedAuthClaimIds||[]);
const _2u=new Set(this.data.selectedAuthEligiblePersonIds||[]);
const _2v=new Set(this.data.selectedAuthAccountIds||[]);
this.setData({
authPendingClaims:(this._authPendingClaimsRaw||[]).filter((_e)=>matchesKeyword(_e,_k))
.map((_e)=>Object.assign({},_e,{selected:_2t.has(_e.id)})),
authEligiblePeople:(this._authEligiblePeopleRaw||[]).filter((_e)=>matchesKeyword(_e,_k))
.map((_e)=>Object.assign({},_e,{selected:_2u.has(_e.personId)})),
authRecoveryRequests:(this._authRecoveryRequestsRaw||[]).filter((_e)=>matchesKeyword(_e,_k)),
authAccounts:(this._authAccountsRaw||[]).filter((_e)=>matchesKeyword(_e,_k))
.map((_e)=>Object.assign({},_e,{selected:_2v.has(_e.accountId)}))
});
},

async loadAuthPersonnel(_2w,_2x){
const tab=_2x||this.data.activeAuthPersonnelTab;
if(!tab||this.data.authPersonnelLoading)return;
if(!_2w&&this.data.authPersonnelLoaded[tab]){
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
const _2y=await callFunction({name:'listHrGovernance',data:{organizationId}});
const results=await Promise.all([
callFunction({name:'admin/auth/claims',data:{
action:'list',limit:_b,organizationId
}})
]);
if(results[0].status!=='success'||_2y.status!=='success'){
throw createResultError(results[0],_1.copy_e58fa637eb);
}
this._authPendingClaimsRaw=(results[0].list||[]).map(decorateClaim);
this._authEligiblePeopleRaw=uniquePeople((_2y.rows||[])
.filter((_e)=>_e.auth&& !_e.auth.hasBindingHistory)
.map((_e)=>Object.assign({},_e,{
hasActiveInvite:Boolean(_e.auth.hasActiveInvite),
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
const _2y=await callFunction({name:'listHrGovernance',data:{organizationId}});
const results=await Promise.all([
callFunction({name:'admin/auth/recoveries',data:{
action:'list',limit:_b,organizationId
}}),
callFunction({name:'admin/auth/accounts',data:{
action:'list',limit:_b,organizationId
}})
]);
if(results[0].status!=='success'||results[1].status!=='success'||_2y.status!=='success'){
throw createResultError(results.find(_q=>_q.status!=='success'),_1.copy_e58fa637eb);
}
this._authRecoveryRequestsRaw=(results[0].list||[]).map(decorateClaim);
const _2z=new Map((results[1].list||[]).map((_e)=>[String(_e.personId||''),_e]));
this._authAccountsRaw=(_2y.rows||[]).filter((_e)=>_e.accountId).map((_e)=>{
const _30=_2z.get(String(_e.personId||''))||{};
const auth=_e.auth||{};
return decorateAccount(Object.assign({},_30,_e,{
accountId:_e.accountId||_30.accountId,
accountStatus:auth.status||_30.accountStatus,
hasRecoveryCode:Boolean(auth.hasRecoveryCode),
activeSessionCount:Number(auth.activeSessionCount||_30.activeSessionCount||0),
hasPendingClaim:Boolean(auth.hasPendingClaim||_30.hasPendingClaim),
hasActiveInvite:Boolean(auth.hasActiveInvite||_30.hasActiveInvite)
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
const _q=await callFunction({name:'admin/auth/policy',data:{action:'get'}});
if(!_3.isRequestCurrent(this,request))return;
if(_q.status!=='success')throw createResultError(_q,_1.copy_e58fa637eb);
this.setData({authPolicy:mapPolicy(_q.policy),authPolicyLoadFailed:false});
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
const _g=new Set(this.data.selectedAuthClaimIds||[]);
if(_g.has(id))_g.delete(id);else _g.add(id);
this.setData({selectedAuthClaimIds:Array.from(_g)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

toggleAuthEligibleSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const _g=new Set(this.data.selectedAuthEligiblePersonIds||[]);
if(_g.has(id))_g.delete(id);else _g.add(id);
this.setData({selectedAuthEligiblePersonIds:Array.from(_g)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

toggleAuthAccountSelection(e){
const id=String(e.currentTarget.dataset.id||'');
const _g=new Set(this.data.selectedAuthAccountIds||[]);
if(_g.has(id))_g.delete(id);else _g.add(id);
this.setData({selectedAuthAccountIds:Array.from(_g)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthClaims(){
this.setData({selectedAuthClaimIds:this.data.authPendingClaims.map((_e)=>_e.id)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthEligible(){
this.setData({selectedAuthEligiblePersonIds:this.data.authEligiblePeople.map((_e)=>_e.personId)});
this.applyAuthPersonnelFilter(this.data.authSearch);
},

selectAllVisibleAuthAccounts(){
const _31=this.data.authAccounts
.filter((_e)=>_e.accountStatus!=='frozen')
.map((_e)=>_e.accountId);
this.setData({selectedAuthAccountIds:_31});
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
const _32=String(e.currentTarget.dataset.name||'');
if(this.data.authActionLoadingKey)return;
if(!claimId)return _0('changed');
const _33=(this._authPendingClaimsRaw||[]).find((_e)=>String(_e.id||'')===claimId);
this.setData({authActionLoadingKey:'claim-'+claimId});
try{
const _q=await callFunction({name:'admin/auth/claims',data:{
action:'issue_code',claimId,
expiresInHours:this.data.verificationCodeHours
}});
if(_q.status!=='success'|| !_q.verificationCode){
throw createResultError(_q);
}
this._authPendingClaimsRaw=(this._authPendingClaimsRaw||[]).map((_e)=>
_e.id===claimId?Object.assign({},_e,{hasActiveCode:true}):_e);
this.setData(issuedCodesDialogData('verification',[{
key:claimId,
personName:_32,
studentId:_33?_33.studentId:'',
code:_q.verificationCode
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
const _34={};
(this._authPendingClaimsRaw||[]).forEach((_e)=>{_34[_e.id]=_e;});
const _2g=this.beginAuthBatchOperation('claim-batch');
try{
const _w=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_codes',idField:'claimIds',
ids,batchSize:50,failureMessage:_1.copy_9662ceba48,
extraData:{expiresInHours:this.data.verificationCodeHours}
});
const _2d=flattenIssued(_w).map((_e)=>({
key:_e.claimId,
personName:_34[_e.claimId]&&_34[_e.claimId].name||_1.copy_87e91ac4b4,
studentId:_34[_e.claimId]?_34[_e.claimId].studentId:'',
code:_e.verificationCode
}));
const _g=new Set(_2d.map((_e)=>_e.key));
this._authPendingClaimsRaw=(this._authPendingClaimsRaw||[]).map((_e)=>
_g.has(_e.id)?Object.assign({},_e,{hasActiveCode:true}):_e);
this.setData(issuedCodesDialogData('verification',_2d,{selectedAuthClaimIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(_w.failures.length)showShortToast(_1.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

async issueSelectedInitialCodes(){
const ids=this.data.selectedAuthEligiblePersonIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _2g=this.beginAuthBatchOperation('invite-batch');
try{
const _w=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'issue_invites',idField:'personIds',
ids,batchSize:100,failureMessage:_1.copy_9662ceba48,
extraData:{
organizationId:this.data.authScopeOrganizationId,
expiresInHours:this.data.verificationCodeHours
}
});
const _2d=flattenIssued(_w).map((_e)=>({
key:_e.inviteId||_e.personId,
personId:_e.personId,
personName:_e.name,
studentId:_e.studentId,
code:_e.code
}));
const _g=new Set(_2d.map((_e)=>_e.personId));
this._authEligiblePeopleRaw=(this._authEligiblePeopleRaw||[]).map((_e)=>
_g.has(_e.personId)?Object.assign({},_e,{hasActiveInvite:true}):_e);
this.setData(issuedCodesDialogData('verification',_2d,{selectedAuthEligiblePersonIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(_w.failures.length)showShortToast(_1.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

async revokeSelectedInitialCodes(){
const ids=this.data.selectedAuthEligiblePersonIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _2g=this.beginAuthBatchOperation('invite-revoke');
try{
const _w=await this.runBatchedAuthAction({
name:'admin/auth/claims',action:'revoke_invites',idField:'personIds',
ids,batchSize:100,failureMessage:_1.copy_8351ecc192,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const _g=new Set(_w.completedIds);
this._authEligiblePeopleRaw=(this._authEligiblePeopleRaw||[]).map((_e)=>
_g.has(_e.personId)?Object.assign({},_e,{hasActiveInvite:false}):_e);
this.setData({selectedAuthEligiblePersonIds:[]});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(_w.failures.length?_1.copy_fe17a0abf0:_1.copy_4b5b472953,
_w.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

openAuthRecoveryDialog(e){
if(!this.canOperateHrAccount('approveRecovery'))return _0('forbidden');
const id=String(e.currentTarget.dataset.id||'');
const _35=(this._authRecoveryRequestsRaw||[]).find((_e)=>_e.id===id)
||(()=>{
const row=(this._hrProfileRawRows||[]).find((_e)=>_e.auth&&_e.auth.pendingRecoveryId===id);
return row?Object.assign({},row,{id}):null;
})();
if(_35)this._openMemberAccountDialog({showAuthRecoveryDialog:true,pendingAuthRecovery:_35});
},

closeAuthRecoveryDialog(){
if(this.data.authActionLoadingKey)return;
this.setData({showAuthRecoveryDialog:false,pendingAuthRecovery:null});
},

retryDetailHrSecurity(){
const row=this.data.detailHrGovernance;
if(row&& !this.data.detailHrReadOnly)return this.loadDetailHrSecurity(row.personId);
},

async loadDetailHrSecurity(personId,_36){
if(!this.canLoadHrAccountSecurity(this.data.detailHrGovernance))return;
if(!personId)return;
const _37=String(personId);
const _38=Number(_36||this._hrPersonDetailRequestId||0);
const request=_3.beginRequest(this,'hrAccountSecurity');
const current=()=>_3.isRequestCurrent(this,request)
&&Number(this._hrPersonDetailRequestId||0)===_38
&&String((this.data.detailHrGovernance||{}).personId||'')===_37
&&this.data.showHrPersonDetail;
if(this.data.detailHrSecurityFailed)this.setData({detailHrSecurityFailed:false});
try{
const _q=await callFunction({name:'admin/auth/security',data:{personId}});
if(!current())return;
const _1v=_q&&_q.accountOperations;
const _39=_1v&&_1v.revokeSession===true&& !_1v.read&& !_1v.resetPassphrase
&&Array.isArray(_q.sessions);
if(!_q||_q.status!=='success'||(!_39&&typeof _q.passphraseSet!=='boolean')){
this.setData({detailHrSecurity:null,detailHrSecurityFailed:true});
return;
}
const _3a=this.data.detailHrGovernance.auth||{};
const passphraseSet=_39
?(_1v.revokePassphrase&&typeof _3a.hasPassphrase==='boolean'?_3a.hasPassphrase:null)
:_q.passphraseSet;
const sessions=(_q.sessions||[]).map(function(_e){
return Object.assign({},_e,{
lastSeenText:_e.lastSeenAt
?formatAuditDetailTime(_e.lastSeenAt,_e.lastSeenAtReviewStatus)
:_1.copy_cb56cac0f1
});
});

const _3b=Array.isArray(_q.devices)&&_q.devices.length
?_q.devices
:sessions.map(function(_e){
return Object.assign({},_e,{
deviceKey:'',
sessionId:_e.id,
sessionCount:1,
recognized:_e.recognized!==false
});
});
const devices=_3b.map(function(_e){
const sessionId=String(_e.sessionId||'');
const deviceKey=String(_e.deviceKey||'');
return Object.assign({},_e,{
sessionId,
deviceKey,
_rowKey:deviceKey?'device:'+deviceKey:'session:'+sessionId,
lastSeenText:_e.lastSeenAt
?formatAuditDetailTime(_e.lastSeenAt,_e.lastSeenAtReviewStatus)
:_1.copy_cb56cac0f1
});
});
this.setData({
detailHrSecurity:{
personId:_37,
account:_q.account||null,
accountExists:Boolean(_q.accountExists),
accountOperations:_q.accountOperations||null,
bindingStatus:_q.bindingStatus||'',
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
_5.stop(this);
if(typeof wx.hideKeyboard==='function'){
try{wx.hideKeyboard({});}catch(_){}
}
}else if(this._dialogFocus&&this._dialogFocus.body==='member')_5.stop(this);
},

toggleDetailPassphraseForm(){
if(this.data.authActionLoadingKey||this.data.savingDetailHr||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible
||this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.data.showDetailPassphraseForm&& !this.canOperateHrAccount('resetPassphrase'))return this.showMemberPassphraseNotice(_9.passphraseForbidden);
this.setData({
showDetailPassphraseForm:!this.data.showDetailPassphraseForm,
memberPassphraseSession:this.data.memberPassphraseSession+1,
detailPassphraseError:'',
detailHrPassphraseInput:''
});
},

onDetailPassphraseInput(e){

const _3c=e.currentTarget&&e.currentTarget.dataset;
if(!_3c||Number(_3c.passphraseSession)!==this.data.memberPassphraseSession)return;
if(this.data.savingDetailHr||this.data.authActionLoadingKey|| !this.data.showDetailPassphraseForm
||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible||this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.canOperateHrAccount('resetPassphrase'))return this.rejectMemberPassphrase(_9.passphraseForbidden);
this.setData({detailHrPassphraseInput:String(e.detail.value||''),detailPassphraseError:''});
},

showMemberPassphraseNotice(content,title=_9.passphraseNotSaved){
if(this.data.memberPassphraseNoticeVisible)return;

const _3d=this._memberPassphraseNotice={};
this.setData({memberPassphraseNoticeVisible:true,memberPassphraseSession:this.data.memberPassphraseSession+1});
_5.stop(this);
_4.showModal({title,content,showCancel:false,confirmText:_9.passphraseDismiss}).then(()=>{
if(this._memberPassphraseNotice!==_3d)return;
this._memberPassphraseNotice=null;
this.setData({memberPassphraseNoticeVisible:false});
});
},

rejectMemberPassphrase(_3e,keepDraft=false){
if(keepDraft){
this.setData({detailPassphraseError:_3e});
}else{
this.setData({detailHrSecurity:null,detailHrPassphraseInput:'',showDetailPassphraseForm:false,detailPassphraseError:''});
}

if(_3e)this.showMemberPassphraseNotice(_3e);
else this.showMemberPassphraseNotice(_9.passphraseUnknownHelp,_9.passphraseResultUnknown);
if(!keepDraft)return this.retryDetailHrSecurity();
},

memberPassphraseIssue(){
const row=this.data.detailHrGovernance;
const _1u=this.data.detailHrSecurity;
if(!row|| !row.personId||this.data.detailHrReadOnly)return _9.passphraseMemberUnavailable;
if(!this.canOperateHrAccount('resetPassphrase'))return _9.passphraseForbidden;
if(!_1u||_1u.personId!==row.personId||typeof _1u.passphraseSet!=='boolean'){
return _9.passphraseReadFailed;
}
return'';
},


_openMemberAccountDialog(_3f,options={}){
if(this._memberKeyboardWait||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible
||this.data.savingDetailHr||this.data.memberPassphraseNoticeVisible||this.data.authActionLoadingKey)return;
const hrId=this.data.detailHrId;
const personId=(this.data.detailHrGovernance||{}).personId;
const _21=options.targets&&options.targets[0];
if(!options.isBatch&&(!this.data.showHrPersonDetail
||_3f.authMemberConfirmHrId&&_3f.authMemberConfirmHrId!==hrId
||_3f.authMemberConfirmPersonId&&_3f.authMemberConfirmPersonId!==personId
||_21&&(_21.hrId!==String(hrId||'')||_21.personId!==String(personId||''))))return;
const request=_3.beginRequest(this,'memberPassphraseConfirm');
const detailId=this._hrPersonDetailRequestId;
const _3g=this._memberKeyboardWait={};
const open=()=>{
if(this._memberKeyboardWait!==_3g)return;
cancelMemberKeyboardWait.call(this);
if(!_3.isRequestCurrent(this,request)||detailId!==this._hrPersonDetailRequestId
||this.data.authMemberConfirmVisible||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible||this.data.authActionLoadingKey
||this.data.savingDetailHr||this.data.memberPassphraseNoticeVisible
||(!options.isBatch&&(!this.data.showHrPersonDetail||this.data.detailHrId!==hrId
||(this.data.detailHrGovernance||{}).personId!==personId)))return;
if(_3f.authMemberConfirmVisible)this._authMemberConfirmPayload=Object.freeze({
action:_3f.authMemberConfirmAction,detailId,request,hrId,personId,
isBatch:options.isBatch,targets:options.targets,expectedPassphraseSet:options.expectedPassphraseSet
});
this.setData(Object.assign({},_3f,{memberPassphraseSession:this.data.memberPassphraseSession+1}));
};
_5.stop(this);
if(typeof wx.hideKeyboard!=='function')return open();

_3g.timer=setTimeout(open,300);
try{wx.hideKeyboard({complete:open});}catch(_){open();}
},

saveDetailMemberPassphrase(){
if(this._memberKeyboardWait||this.data.memberPassphraseNoticeVisible)return;
if(!this.data.showHrPersonDetail||this.data.showAuthRecoveryDialog||this.data.profileRejectVisible|| !this.data.showDetailPassphraseForm||this.data.savingDetailHr||this.data.authActionLoadingKey||this.data.authMemberConfirmVisible)return;
const _3h=this.memberPassphraseIssue();
if(_3h)return this.rejectMemberPassphrase(_3h);
const row=this.data.detailHrGovernance;
const _3i=this.data.detailHrSecurity.passphraseSet;
const value=this.data.detailHrPassphraseInput.trim();
if(!value)return this.rejectMemberPassphrase(_9.passphraseEmpty,true);
const _3j=Array.from(value).length;
if(_3j<12||_3j>128)return this.rejectMemberPassphrase(_9.passphraseLengthInvalid,true);
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'passphrase-save',
authMemberConfirmActionLabel:_3i?_9.resetPassphraseAction:_8.save,
authMemberConfirmTitle:_3i?_8.capabilityNames['auth.accounts.resetPassphrase']:_a.copy_4a52a9d301,
authMemberConfirmMessage:_3i?_9.resetPassphraseConfirmation:_9.setPassphraseConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||_1.copy_b04a71edad)
},{expectedPassphraseSet:_3i});
},

async submitDetailMemberPassphrase(personId,expectedPassphraseSet){
const value=this.data.detailHrPassphraseInput;
const row=this.data.detailHrGovernance;
if(!this.data.showHrPersonDetail|| !row||row.personId!==personId||this.data.authActionLoadingKey||this.data.savingDetailHr)return;
const _3h=this.memberPassphraseIssue();
if(_3h)return this.rejectMemberPassphrase(_3h);
if(this.data.detailHrSecurity.passphraseSet!==expectedPassphraseSet){
return this.rejectMemberPassphrase(_9.passphraseChangedHelp);
}
if(!value.trim())return this.rejectMemberPassphrase(_9.passphraseEmpty,true);
this.setData({authActionLoadingKey:'member-passphrase-save'});
const detailId=this._hrPersonDetailRequestId;
const request=_3.beginRequest(this,'memberPassphraseSave');
const current=()=>_3.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId&&this.data.showHrPersonDetail
&&(this.data.detailHrGovernance||{}).personId===personId;
try{
const _q=await callFunction({name:'admin/auth/security/passphrase',data:{personId,value,expectedPassphraseSet}});
if(!current())return;
if(!_q||_q.status!=='success'||_q.passphraseSet!==true){
throw createResultError(_q);
}
const patch={hasPassphrase:true};
if(_q.accountInitialized)patch.status='verified';
this.patchHrGovernanceBatch([{personId,patch,rowPatch:{accountId:String(_q.accountId||row.accountId||'')}}],{
showDetailPassphraseForm:false,
detailHrPassphraseInput:'',
'detailHrSecurity.accountExists':true,
'detailHrSecurity.passphraseSet':true
});
}catch(error){
if(!current()||error.statusCode===401||error.status==='org_context_required')return;
const _3k=error.code||error.status;
if(_3k==='passphrase_length_invalid')return this.rejectMemberPassphrase(_9.passphraseLengthInvalid,true);
if(_3k==='weak_passphrase')return this.rejectMemberPassphrase(_9.passphraseWeakHelp,true);
if(_3k==='method_disabled')return this.rejectMemberPassphrase(_9.passphraseDisabledHelp);
if(_3k==='passphrase_status_changed')return this.rejectMemberPassphrase(_9.passphraseChangedHelp);
if(_3k==='member_not_found')return this.rejectMemberPassphrase(_9.passphraseMemberUnavailable);
if(error.statusCode===403||['permission_denied','forbidden','authorization_forbidden'].includes(_3k)){
return this.rejectMemberPassphrase(_9.passphraseForbidden);
}
return this.rejectMemberPassphrase();
}finally{
if(_3.isRequestCurrent(this,request))this.setData({authActionLoadingKey:''});
}
await this.loadDetailHrSecurity(personId,detailId);
if(!current())return;
if(this.data.detailHrSecurityFailed){
return this.showMemberPassphraseNotice(_9.passphraseSavedReadFailed,_9.passphraseSaved);
}
showShortToast(_1.copy_cd01c4669c,'success');
},

requestMemberDeviceRevoke(e){
if(!this.canOperateHrAccount('revokeSession'))return _0('forbidden');
const _3l=String((e.currentTarget.dataset||{}).rowKey||'');
const _1u=this.data.detailHrSecurity;
const row=this.getHrGovernanceRow(this.data.detailHrId);
if(this.data.authActionLoadingKey)return;
if(!_3l|| !_1u|| !row)return _0('changed');
const _3m=(_1u.devices||[]).find(function(_e){return _e._rowKey===_3l;});
if(!_3m)return _0('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'device-revoke',
authMemberConfirmActionLabel:_1.copy_c3f53dd501,
authMemberConfirmTitle:_3m.sessionId?_1.endSessionTitle:_1.signOutDeviceTitle,
authMemberConfirmMessage:(_3m.sessionId?_1.endSessionBody:_1.signOutDeviceBody)(String(_3m.deviceLabel||_1.copy_e169da88b9)),
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||_1.copy_b04a71edad),
authMemberConfirmDeviceRowKey:_3l,
authMemberConfirmFrozen:false
});
},

requestMemberPassphraseClear(){
if(!this.canOperateHrAccount('revokePassphrase'))return _0('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
if(this.data.authActionLoadingKey)return;
const _1u=this.data.detailHrSecurity;
if(!row|| !_1u|| !row.personId||_1u.personId!==row.personId
||_1u.passphraseSet!==true)return _0('changed');
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'passphrase-clear',
authMemberConfirmActionLabel:_1.copy_5cde2d7c64,
authMemberConfirmTitle:_1.copy_f8990cda8e,
authMemberConfirmMessage:_9.revokePassphraseConfirmation,
authMemberConfirmPersonId:String(row.personId||''),
authMemberConfirmHrId:String(this.data.detailHrId||''),
authMemberConfirmName:String(row.name||_1.copy_b04a71edad),
authMemberConfirmDeviceRowKey:'',
authMemberConfirmFrozen:false
});
},

async revokeMemberDevice(_3l){
if(!this.canOperateHrAccount('revokeSession'))return _0('forbidden');
const row=this.getHrGovernanceRow(this.data.detailHrId);
const personId=String(row&&row.personId||'');
const _1u=this.data.detailHrSecurity||{};
const _3m=(_1u.devices||[]).find(function(_e){return _e._rowKey===_3l;});
if(this.data.authActionLoadingKey)return;
if(!_3m|| !personId||_1u.personId!==personId)return _0('changed');
const _3n=String(_3m.sessionId||'');
const request=_3.beginRequest(this,'memberDeviceRevoke');
const detailId=this._hrPersonDetailRequestId;
const current=()=>_3.isRequestCurrent(this,request)&&this._hrPersonDetailRequestId===detailId
&&this.data.showHrPersonDetail&&(this.data.detailHrGovernance||{}).personId===personId;
this.setData({authActionLoadingKey:'member-device-revoke'});
try{
const _q=await callFunction({
name:'admin/auth/security/sessions/revoke',
data:_3n
?{personId,sessionId:_3n}
:{personId,deviceKey:String(_3m.deviceKey||'')}
});
if(!current())return;
if(!_q||_q.status!=='success'){
throw createResultError(_q);
}
const _3o=Math.max(Number(_q.revokedCount||(_3n?1:0)),1);
const devices=(_1u.devices||[]).filter(function(_e){return _e._rowKey!==_3l;});
const _3p={'detailHrSecurity.devices':devices};
if(_3n)_3p['detailHrSecurity.sessions']=(_1u.sessions||[]).filter(_e=>String(_e.id)!==_3n);
const auth=this.data.detailHrGovernance.auth||{};
if(typeof auth.activeSessionCount==='number'){
_3p['detailHrGovernance.auth.activeSessionCount']=Math.max(auth.activeSessionCount-_3o,0);
}
this.setData(_3p);
showShortToast(_3n?_1.endSessionDone:_1.signOutDeviceDone,'success');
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
const _q=await callFunction({name:'admin/auth/security/passphrase/revoke',data:{personId}});
if(!current())return;
if(!_q||_q.status!=='success'){
throw createResultError(_q);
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
const _3q=e.currentTarget.dataset.frozen===true
||e.currentTarget.dataset.frozen==='true';
if(this.data.authActionLoadingKey)return;
if(!personId)return _0('changed');
const row=this.getHrGovernanceRow(e.currentTarget.dataset.hrId);
this._openMemberAccountDialog({
authMemberConfirmVisible:true,
authMemberConfirmAction:'freeze',
authMemberConfirmActionLabel:_3q?_a.copy_b059d32042:_1.copy_b88a1260e3,
authMemberConfirmTitle:_3q?_a.copy_b059d32042:_1.copy_eb1ebe5d11,
authMemberConfirmMessage:_3q?_9.unfreezeAccountConfirmation:_9.freezeAccountConfirmation,
authMemberConfirmPersonId:personId,
authMemberConfirmHrId:String(e.currentTarget.dataset.hrId||''),
authMemberConfirmName:String(row&&row.name||_1.copy_b04a71edad),
authMemberConfirmFrozen:_3q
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
authMemberConfirmMessage:_9.unbindWechatConfirmation,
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
const _1s=this.data.authMemberConfirmAction;
const personId=this.data.authMemberConfirmPersonId;
const hrId=this.data.authMemberConfirmHrId;
if(!_1s|| !this.data.authMemberConfirmVisible||this.data.authActionLoadingKey)return;
const _3r=this._authMemberConfirmPayload;
if(!_3r||_3r.action!==_1s||_3r.detailId!==this._hrPersonDetailRequestId
|| !_3.isRequestCurrent(this,_3r.request)
||(!_3r.isBatch&&(!this.data.showHrPersonDetail||_3r.hrId!==this.data.detailHrId
||_3r.personId!==(this.data.detailHrGovernance||{}).personId)))return this.closeAuthMemberConfirm();
if(_1s==='verification-code-revoke'||_1s==='recovery-code-revoke'){
const _3s=_1s==='verification-code-revoke'?this.data.canVerifyIdentity
:_3r.isBatch?this.data.canGlobalAccountManage:this.canOperateHrAccount('manageRecoveryCode');
if(!_3s)return _0('forbidden');
}
this._authMemberConfirmPayload=null;
this.setData({authMemberConfirmVisible:false});
if(_1s==='freeze'){
this.toggleAuthAccountFrozen({
currentTarget:{dataset:{id:personId,hrId,frozen:this.data.authMemberConfirmFrozen}}
});
}else if(_1s==='unbind'){
this.unbindHrWechat({currentTarget:{dataset:{hrId}}});
}else if(_1s==='device-revoke'){
this.revokeMemberDevice(this.data.authMemberConfirmDeviceRowKey);
}else if(_1s==='passphrase-save'||_1s==='passphrase-clear'){
if(_1s==='passphrase-clear')return this.clearMemberPassphrase();
return this.submitDetailMemberPassphrase(personId,_3r.expectedPassphraseSet);
}else if(_1s==='verification-code-revoke'){
this._revokeHrVerificationTargets(_3r.targets,_3r.isBatch);
}else if(_1s==='recovery-code-revoke'){
this._revokeHrRecoveryTargets(_3r.targets,_3r.isBatch);
}
},

async approveAuthRecovery(){
if(!this.canOperateHrAccount('approveRecovery'))return _0('forbidden');
const _35=this.data.pendingAuthRecovery;
if(this.data.authActionLoadingKey)return;
if(!_35)return _0('changed');
this.setData({authActionLoadingKey:'recovery-'+_35.id});
try{
const _q=await callFunction({name:'admin/auth/recoveries',data:{
action:'approve',recoveryRequestId:_35.id
}});
if(_q.status!=='success')throw createResultError(_q);
this._authRecoveryRequestsRaw=(this._authRecoveryRequestsRaw||[])
.filter((_e)=>_e.id!==_35.id);
this.patchHrGovernance(_35.personId,{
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
const _3q=e.currentTarget.dataset.frozen===true
||e.currentTarget.dataset.frozen==='true';
if(this.data.authActionLoadingKey)return;
if(!personId)return _0('changed');
this.setData({authActionLoadingKey:'freeze-'+personId});
try{
const _q=await callFunction({name:'admin/auth/accounts',data:{
action:_3q?'unfreeze':'freeze',personId
}});
if(_q.status!=='success')throw createResultError(_q);
const _3t=_q.accountStatus||(_3q?'verified':'frozen');
const _3u=(this._authAccountsRaw||[]).findIndex((_e)=>_e.personId===personId);
const _3v=_3u>=0?this._authAccountsRaw[_3u]:null;
const _3w=_3v?decorateAccount(Object.assign({},_3v,{
accountStatus:_3t
})):null;
if(_3u>=0&&_3w)this._authAccountsRaw[_3u]=_3w;
const _3x=(this.data.authAccounts||[]).findIndex((_e)=>_e.personId===personId);
const _2a={};
if(_3x>=0&&_3w)_2a['authAccounts['+_3x+']']=_3w;
if(_3t==='frozen'){
_2a.selectedAuthAccountIds=(this.data.selectedAuthAccountIds||[])
.filter((_3y)=>_3y!==(_3v&&_3v.accountId));
}
const patch=_3t==='frozen'
?{status:_3t,activeSessionCount:0,pendingRecoveryId:''}
:{status:_3t};
this.patchHrGovernanceBatch([{personId,patch}],_2a);
showShortToast(_3q?_1.copy_5b583a7975:_1.copy_4defd9babd,'success');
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
const _2g=this.beginAuthBatchOperation('recovery-code');
try{
const _w=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'issue_codes',idField:'accountIds',
ids,batchSize:100,failureMessage:_1.copy_9662ceba48,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const _3z=new Map((this._authAccountsRaw||[]).map((_e)=>[String(_e.accountId||''),_e]));
const _2d=flattenIssued(_w).map((_e)=>{
const _40=_3z.get(String(_e.accountId||''));
return{
key:_e.accountId,
personName:_e.name||_40&&_40.name||_1.copy_6e1cafa10a,
studentId:_e.studentId||_40&&_40.studentId||'',
code:_e.code
};
});
const _g=new Set(_2d.map((_e)=>_e.key));
this._authAccountsRaw=(this._authAccountsRaw||[]).map((_e)=>
_g.has(_e.accountId)?Object.assign({},_e,{hasRecoveryCode:true}):_e);
this.setData(issuedCodesDialogData('recovery',_2d,{selectedAuthAccountIds:[]}));
this.applyAuthPersonnelFilter(this.data.authSearch);
if(_w.failures.length)showShortToast(_1.copy_35ca909941);
}catch(error){
showShortToast(getErrorText(error,_1.copy_9662ceba48));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

async revokeSelectedRecoveryCodes(){
if(!this.data.canGlobalAccountManage)return _0('forbidden');
const ids=this.data.selectedAuthAccountIds||[];
if(this.data.authActionLoadingKey)return;
if(!ids.length)return _0('changed');
const _2g=this.beginAuthBatchOperation('recovery-code-revoke');
try{
const _w=await this.runBatchedAuthAction({
name:'admin/auth/recoveries',action:'revoke_codes',idField:'accountIds',
ids,batchSize:100,failureMessage:_1.copy_8351ecc192,
extraData:{organizationId:this.data.authScopeOrganizationId}
});
const _g=new Set(_w.completedIds);
this._authAccountsRaw=(this._authAccountsRaw||[]).map((_e)=>
_g.has(_e.accountId)?Object.assign({},_e,{hasRecoveryCode:false}):_e);
this.setData({selectedAuthAccountIds:[]});
this.applyAuthPersonnelFilter(this.data.authSearch);
showShortToast(_w.failures.length?_1.copy_fe17a0abf0:_1.copy_4b5b472953,
_w.failures.length?'none':'success');
}catch(error){
showShortToast(getErrorText(error,_1.copy_8351ecc192));
}finally{
if(_3.isRequestCurrent(this,_2g))this.setData({authActionLoadingKey:''});
}
},

/**
     * 导出本次生成的号码。
     * 号码只展示一次且不允许出现「复制不全」，因此统一导出为表格文件：
     * 每一行是姓名 / 学号 / 认证码（或恢复码），由表格文件保证完整可分发。
     */
exportAuthIssuedCodes(){
const rows=this.data.authIssuedCodes||[];
const _41=issuedCodeTexts(this.data.authIssuedCodeKind);
if(!rows.length)return showShortToast(_41.emptyText);
_4.showActionSheet({
itemList:[_1.credentialExportFormatExcel,_1.credentialExportFormatCsv],
success:(res)=>{
this._exportAuthIssuedCodes(res.tapIndex===0?'excel':'csv',rows,_41);
},
fail:()=>{}
});
},

async _exportAuthIssuedCodes(_42,rows,_41){
const headers=[
{key:'name',label:_1.credentialExportColumnName},
{key:'studentId',label:_1.credentialExportColumnStudentId},
{key:'code',label:_41.codeLabel}
];
const _43=rows.map((_e)=>({
name:_e.personName||'',
studentId:_e.studentId||'',
code:_e.code||''
}));
const _44=String(this.data.authScopeOrganizationName||'').trim();
const _45=_44+_41.fileName;
try{
if(_42==='csv'){
await saveAndShareFile(buildCsv(headers,_43),_45,'csv');
return;
}
const _q=await this.callCloud('buildTableFile',{
format:'excel',
headers,
rows:_43,
sheetName:_41.sheetName
});
if(!_q||_q.status!=='success'|| !_q.fileBase64){
showShortToast(_1.credentialExportFailed);
return;
}
await saveAndShareFile(_q.fileBase64,_45,_q.extension||'xlsx');
}catch(error){
showShortToast(getErrorText(error,_1.credentialExportFailed));
}
},

closeAuthCodeDialog(){
this.setData({showAuthCodeDialog:false,authIssuedCodes:[],authIssuedCodeKind:'verification'});
},

onAuthPolicySwitch(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _46=String(e.currentTarget.dataset.field||'');
if(!_46|| !this.data.authPolicy)return;
const authPolicy=Object.assign({},this.data.authPolicy,{[_46]:Boolean(e.detail.value)});
this.setData({authPolicy});
},

onAuthPolicyValue(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _46=String(e.currentTarget.dataset.field||'');
if(!_46|| !this.data.authPolicy)return;
const value=String(e.detail.value||'');
this.setData({authPolicy:Object.assign({},this.data.authPolicy,{[_46]:value})});
},

clearAuthPolicyDate(e){
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _47=String(e.currentTarget.dataset.prefix||'');
if(!_47|| !this.data.authPolicy)return;
const authPolicy=Object.assign({},this.data.authPolicy);
authPolicy[_47+'Date']='';
authPolicy[_47+'Time']='';
this.setData({authPolicy});
},

async saveAuthPolicy(){
if(this.data.authActionLoadingKey)return;
if(this.data.authorizationEnforced&& !this.data.canEditAuthPolicy)return _0('forbidden');
const _10=this.data.authPolicy;
if(!_10)return _0('unavailable');
const request=_3.beginRequest(this,'authPolicySave');
this.setData({authActionLoadingKey:'policy-save'});
try{
const _q=await callFunction({name:'admin/auth/policy',data:Object.assign({},_10,{
claimStartsAt:combinePolicyDateTime(_10.claimStartsDate,_10.claimStartsTime),
claimEndsAt:combinePolicyDateTime(_10.claimEndsDate,_10.claimEndsTime)
})});
if(!_3.isRequestCurrent(this,request))return;
if(_q.status!=='success')throw createResultError(_q);
this.setData({authPolicy:mapPolicy(_q.policy||_10)});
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
