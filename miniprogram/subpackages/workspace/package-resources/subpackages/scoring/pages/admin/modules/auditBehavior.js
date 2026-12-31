const appToast=require('../../../../../../../../utils/appToast');
const o=require('../../../../../utils/actionFeedback');
const auditSigningCopy=require('../../../../../locales/zh-CN/auditSigning');
const G=require('../../../../../locales/zh-CN/auditConditions');
const _i=require('../../../../../../../../locales/zh-CN/authorization');
const N=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _1l=require('../../../../../../../../locales/zh-CN/common');
const{buildConditions,buildStarterConditions,savedAuditConditions,conditionNature}=require('../../../../../utils/auditConditionView');
const{groupAuditRounds,presentAuditStep}=require('./auditStepView');
const{inputFile}=require('../../../../../utils/fileIO');
const f=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior');
/**
 * Audit Workflow Behavior — Admin-side audit management
 *
 * Tabs: auditTemplates | auditStamps | auditSubmissions | auditVerification
 */
const _1m=require('./adminUtils');
const{formatAuditTime,createResultError}=require('../../../../../../../../utils/api');
const{openAuditFile}=require('../../../../../utils/filePreview');
const{
verificationCopy,
presentVerificationResponse,
buildMatchVerificationParams
}=require('../../../../../utils/auditVerification');
const j=require('../../../../../../../../utils/orgSession');
const _1n=require('../../../../../../../../utils/eventBus');
const governanceCopy=require('../../../../../locales/zh-CN/adminGovernance');
const Q=require('../../../../../locales/zh-CN/stampAuthorization');
const D=require('../../../../../../../../locales/zh-CN/requestFeedback');
const _y=require('../../../../../../../../locales/zh-CN/home').text;
const{buildImageDataUrl,MAX_IMAGE_BYTES:MAX_STAMP_IMAGE_BYTES}=require('../../../../../utils/imageDataUrl');
const z=require('../../../../../locales/zh-CN/scoringExtension');
const _1o=require('../../../../../../../../locales/zh-CN/responseMessages');
const _z=require('../../../../../utils/workGroupScope');
const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');
const{showShortToast,getErrorText}=_1m;

const _10={
pass:f.copy_8e2f75159e,sign:f.copy_49cbf30d6b,estamp:f.copy_7e6630535d,
either:auditSigningCopy.either,both:f.copy_a63d02480e
};

const _1p={
approved:['done','check',f.copy_2d8cba342c],
rejected:['rejected','cross',f.copy_70d7f7f742],
active:['active','number',f.copy_532a477356],
future:['pending','number',f.copy_9baefe7c49],
unstarted:['pending','number',f.copy_03c3f77e01],
stopped:['pending','number',auditSigningCopy.stopped]
};

function buildAuditProgress({submission,steps,events}){
const _4=[];
const _b=groupAuditRounds(submission,steps,events);
const _1q=_b.length&&_b[_b.length-1].round;
for(const group of _b){
const{round}=group;
const _5=group.events.find(event=>event.eventType==='submit'||event.eventType==='resubmit');
if(_5){
const _j=_5.eventType==='resubmit';
_4.push({
_key:'lifecycle_start_'+round,type:'lifecycle',event:_5.eventType,
label:_j?f.copy_aed5de2d69:f.copy_c94eb77b73,
subLabel:_j?f.roundLabel(round):'',
time:formatAuditTime(_5.createdAt,_5.createdAtReviewStatus),
iconName:_j?'edit':'file'
});
}


const _11=group.steps.sort((a,b)=>a.sortOrder-b.sortOrder);
for(const step of _11){
let{state}=presentAuditStep(submission,step,[],_1q);
if(state==='future'){
if(!group.current)state='stopped';
else if(submission.status==='pending'||submission.status==='draft')state='unstarted';
}
const[tone,flowIcon,flowStatusLabel]=_1p[state];
const conditionView=buildConditions(step,G);
_4.push({
...step,_key:'step_'+step.id,type:'step',
flowNodeClass:'flow-node-'+tone,flowDotClass:'flow-dot-'+tone,flowTagClass:'flow-tag-'+tone,
flowIcon,flowStatusLabel,conditionView,approverDesc:conditionView.summary,
actionLabel:_10[step.actionType]||step.actionType||_10.pass,
processedAtText:step.processedAt?formatAuditTime(step.processedAt,step.processedAtReviewStatus):''
});
if(state==='active'){
const _12=_11.filter(Y=>Y.status==='pending'&&Y.sortOrder>step.sortOrder).length;
if(_12)_4.push({
_key:'separator_r'+round+'_remaining',type:'separator',label:f.pendingSteps(_12)
});
}
}


for(const event of group.events){
if(event.eventType!=='withdraw')continue;
_4.push({
_key:'lifecycle_withdraw_'+event.id,type:'lifecycle',event:'withdraw',
label:f.copy_0f438fa581,iconName:'chevron-right',
time:formatAuditTime(event.createdAt,event.createdAtReviewStatus)
});
}
}
return _4;
}

function canReadAuditList(h,_1r){
return h.hasPermission!==false&&(!h.authorizationEnforced||(h.actionCapabilities||{})[_1r]===true);
}

function auditReadDenied(error){
return error&&(error.statusCode===403||error.status==='forbidden'||error.status==='no_permission');
}

function clearDeniedStamps(C,A){
if(C.data.stampGrantVisible)C.closeStampGrants();
if(C.data.stampForm.id)C.startCreateStamp();
C.setData({stamps:[],stampLoadError:D.forbidden,'loadingMap.auditStamps':false});
if(A&&A.type==='tap')o('forbidden');
if(typeof A==='string')appToast.showModal({title:A,content:D.forbidden,showCancel:false});
}

function clearDeniedSubmissions(C,_6){
C.setData({auditSubmissions:[],auditSubmissionDetail:null,auditSubmissionDetailVisible:false,
'loadingMap.auditSubmissions':false});
if(_6)o('forbidden');
}


function fileSelection(C,key){
const owner={};
const k=j.beginRequest(owner,'auditFile');
C[key]=owner;
return()=>C[key]===owner&&j.isRequestCurrent(owner,k);
}

function auditIds(n){
return[...new Set(String(n||'').split(',').map(id=>id.trim()).filter(Boolean))];
}

function auditGroupOptions(h){
const H=new Map((h.departmentList||[]).map(item=>[String(item.id),item.name]));
return(h.workGroupList||[]).filter(group=>group.departmentId&&H.has(String(group.departmentId)))
.map(group=>({
id:String(group.id),name:group.name,deptId:String(group.departmentId),
departmentName:H.get(String(group.departmentId))
}));
}

function auditNatureOptions(h,ids){
const I= !h.authorizationEnforced||h.auditTemplateDirectoryReady;
const p=I?(h.auditNatureList||[]).slice():[];
const _1s=new Set(p.map(item=>item.id));
for(const id of ids||[]){
if(!I&&p.length)break;
if(!_1s.has(id))p.push({id,name:I
?z.visibilityGroups.unavailableOption:G.approvalDimensionUnavailable});
}
return p;
}

function selectedAuditGroups(h,n){
if(h.authorizationEnforced&& !h.auditTemplateDirectoryReady){
return auditIds(n).slice(0,1).map(id=>({id,name:G.approvalDimensionUnavailable}));
}
const p=new Map(auditGroupOptions(h).map(item=>[item.id,item]));
return auditIds(n).map(id=>p.get(id)||{id,name:z.visibilityGroups.unavailableOption});
}


function auditDepartmentGroupPatch(h,l,ids,scopeChanged=false){
const _13=auditIds(h[l].specificWorkGroupId);
const T=new Set(auditIds(h[l].specificDepartmentId));
if(!scopeChanged&&ids.length&&T.size===ids.length&&ids.every(id=>T.has(id)))return{};
const _14=auditGroupOptions(h).map(item=>({id:item.id,departmentId:item.deptId}));
const _7=ids.length?_z.conflicts(ids,_13,_14):_14;
const _8=_z.retain(_13,_7);
const _c=selectedAuditGroups(h,_8);
return{
[l+'.selectedGroups']:_c,
[l+'.specificWorkGroupId']:_8.join(','),
[l+'.specificWorkGroupName']:_c.map(group=>group.name).join('、')
};
}

function auditScopePatch(h,l,q,V){
const d=h[l];
const R={[l+'.'+q]:V};

if(q!=='departmentScope'||V!=='specific'||d.departmentScope===V
||(h.authorizationEnforced&& !h.auditTemplateDirectoryReady)
||auditDepartmentIssue(h,{...d,departmentScope:V}))return R;
return{...R,...auditDepartmentGroupPatch(h,l,auditIds(d.specificDepartmentId),true)};
}


function expiredAuditPicker(h,event){
const _k=event&&event.currentTarget&&event.currentTarget.dataset;
return _k&&_k.auditOpen!=null&&Number(_k.auditOpen)!==h.auditPickerRevision;
}

function closeAuditChildren(h,owner){
if(owner&&h._auditConditionTarget!==owner)return{};
if(!h.auditMultiPickerVisible&& !h.auditAssignmentPickerVisible)return{};
return{
auditPickerRevision:h.auditPickerRevision+1,
auditMultiPickerVisible:false,auditMultiPickerItems:[],auditMultiPickerValue:[],
auditMultiPickerFilters:[],auditMultiPickerDeptTabs:[],
auditAssignmentPickerVisible:false,auditAssignmentPickerOptions:[],
auditAssignmentPickerValue:[],auditAssignmentPickerHint:''
};
}

function auditDepartmentIssue(h,d){
if(d.departmentScope!=='specific')return'';
const ids=auditIds(d.specificDepartmentId);
if(!ids.length)return _1o.work_group_department_required;
const S=new Set((h.departmentList||[]).map(item=>String(item.id)));
return ids.every(id=>S.has(id))?'':z.participantScope.unavailable;
}

function auditGroupIssue(h,d){
if(d.conditionType!=='identity_scope')return'';
if(d.workGroupScope!=='specific'&&d.departmentScope!=='specific')return'';
if(h.authorizationEnforced&& !h.auditTemplateDirectoryReady)return D.readFailed;
if(d.departmentScope==='specific'&& !auditIds(d.specificDepartmentId).length)return f.copy_4c3b518dca;
const w=auditDepartmentIssue(h,d);
if(w||d.workGroupScope!=='specific')return w;
const ids=new Set(auditIds(d.specificWorkGroupId));
if(!ids.size)return f.copy_4c3b518dca;
const p=auditGroupOptions(h);
const u=p.filter(item=>ids.has(item.id));
if(u.length!==ids.size)return z.participantScope.unavailable;
if(d.departmentScope!=='specific')return'';
const T=new Set(auditIds(d.specificDepartmentId));
if(u.some(item=> !T.has(item.deptId)))return z.participantScope.groupMismatch;
const _1t=new Set(u.map(item=>item.deptId));
const _15=p.find(item=>T.has(item.deptId)&& !_1t.has(item.deptId));
return _15?f.departmentWorkGroupRequired(_15.departmentName):'';
}


function auditConditionIssue(C,d,A,starter=false){
const h=C.data;
const Z=z.participantScope.unavailable;
if(d.conditionType==='person'){
const _d=new Set(auditIds(d.personHrIds));
const ids=auditIds(d.assignmentIds);
if(!_d.size&& !ids.length)return starter?f.starterRequired:f.copy_e5d78a79f7;
if(!_d.size|| !ids.length)return Z;
const p=A||C._auditAssignmentOptions();
const _16=new Set(ids.map(id=>p.get(id)).map(item=>item&&item.hrId));
return _16.size===_d.size&&[..._16].every(id=>_d.has(id))?'':Z;
}
if(d.conditionType!=='identity_scope')return'';
const w=auditGroupIssue(h,d);
if(w)return w;
const J=d.natureIds;
if(J!=null&&Array.isArray(h.auditNatureList)){
const S=new Set(h.auditNatureList.map(item=>item.id));
if(!Array.isArray(J)||J.some(id=> !S.has(id)))return Z;
}
if(d.identityScope!=='specific')return'';
const ids=auditIds(d.specificIdentityId);
if(!ids.length)return f.copy_4c3b518dca;
const _1u=(h.identityList||[]).filter(item=> !J|| !J.length
||(item.natureIds||[]).some(id=>J.includes(id)));
const S=new Set(_1u.map(item=>String(item.id)));
return ids.every(id=>S.has(id))?'':Z;
}

function assignmentName(item){
return[item.name,item.assignmentLabel].filter(Boolean).join(' · ');
}

function assignmentRows(ids,A){
return ids.map(id=>{
const item=A.get(id);
return item?{key:id,name:item.name,tags:roleTags(item,item.name,'',z.unavailableAssignment)}
:{key:id,name:z.unavailableAssignment,tags:[]};
});
}

function editorNature(C,d,starter){
const h=C.data;
const _1v=starter?h.auditTemplateForm.starterConditions[h.auditStarterConditionEditingIndex]
:h.auditTemplateStepForm.conditions[h.auditStepConditionEditingIndex];
const _l=savedAuditConditions(h.auditFlowTemplates,h.auditTemplateForm.id,starter);
const _1w=d.conditionType==='person'?C._auditAssignmentOptions():null;
return conditionNature(d,_1v,_l,_1w,h.auditNatureList,d.submitterNatures,G);
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!_auditAssignmentOptions _auditAssignmentRows _auditConditionDisplay _auditConditionSummary _auditDeptName _auditHrName _auditIdentityName _auditResolveCondition _auditStarterSummary _auditWgName _confirmAuditNature _openAuditConditionPicker _refreshAuditDirectoryViews _scopeLabel closeAuditAssignmentPicker closeAuditMultiPicker closeAuditPersonnelPicker confirmAuditAssignmentPicker confirmAuditMultiPicker confirmAuditPersonnelPicker confirmSharedAuditPersonnelPicker convertStampImage loadAuditSubmissions loadVerificationPermissions onAuditSubmissionStatusFilter onAuditTemplateFieldInput onAuditTemplateStepField onStampFieldInput onStarterTypeChange onVerificationGrantHrInput onVerificationInputId onVerificationInputNumber presentAuditFlowTemplates readStampImage selectVerificationMatch showStampImageError')],
data:{
auditSigningCopy,
auditFeedbackCopy:D,
auditListDenied:_y&&_y.noPermission,
governanceCopy,
canDeleteAuditSubmissions:false,
deletingAuditSubmission:'',
verificationCopy,

auditFlowTemplates:[],
auditTemplateLoadError:'',
auditTemplateDirectoryReady:false,
auditTemplateDirectoryError:'',
auditTemplateForm:{
id:'',
name:'',
description:'',
starterType:'self',
starterIdentityId:'',
starterIdentityName:'',
starterHrId:'',
starterHrName:'',
starterConditions:[],// multi-condition starter OR-ed
steps:[]
},
auditTemplateStepForm:{
name:'',
conditions:[],// 指定人员条件同时保存 personHrIds 与 assignmentIds
actionType:'sign',
allowApproverDesignation:false,
editingIndex:-1
},
auditTemplateStepEditorVisible:false,


auditStepConditionEditorVisible:false,
auditStepConditionForm:{
conditionType:'identity_scope',// 'identity_scope' | 'person'

departmentScope:'all',specificDepartmentId:'',specificDepartmentName:'',
workGroupScope:'all',specificWorkGroupId:'',specificWorkGroupName:'',
identityScope:'all',specificIdentityId:'',specificIdentityName:'',

personHrIds:'',personHrNames:'',assignmentIds:'',assignmentNames:'',assignmentRows:[]
},
auditStepConditionEditingIndex:-1,// -1 = new, >=0 = editing existing
_auditConditionTarget:'step',// 'step' | 'starter' — which conditions array is being edited


auditStarterConditionEditorVisible:false,
auditStarterConditionForm:{
conditionType:'identity_scope',
departmentScope:'all',specificDepartmentId:'',specificDepartmentName:'',
workGroupScope:'all',specificWorkGroupId:'',specificWorkGroupName:'',
identityScope:'all',specificIdentityId:'',specificIdentityName:'',
personHrIds:'',personHrNames:'',assignmentIds:'',assignmentNames:'',assignmentRows:[]
},
auditStarterConditionEditingIndex:-1,

auditPickerRevision:0,
auditAssignmentPickerVisible:false,
auditAssignmentPickerOptions:[],
auditAssignmentPickerValue:[],
auditAssignmentPickerHint:'',
auditMultiPickerVisible:false,
auditMultiPickerTarget:'',
auditMultiPickerTitle:'',
auditMultiPickerItems:[],
auditMultiPickerValue:[],
auditMultiPickerFilters:[],
auditMultiPickerDeptTabs:[],


stamps:[],
stampForm:{id:'',name:'',imageData:''},
stampFormError:'',

stampImagePreview:'',
stampImageReading:false,


auditSubmissions:[],
auditSubmissionFilters:{status:''},
auditSubmissionDetail:null,
auditSubmissionDetailVisible:false,


verificationPermissions:[],
verificationGrantHrId:'',
verificationGrantHrName:'',
verificationResult:null,
verificationMode:'number',// 'number' | 'file'
verificationInputNumber:'',
verificationInputId:'',
verificationFileName:'',
verificationFilePath:'',
verificationFileReading:false,
verificationFileSize:0,


auditPersonnelPickerVisible:false,
auditPersonnelPickerOptions:[],
auditPersonnelPickerValue:[],
auditPersonnelPickerTarget:'',
auditPersonnelPickerLabel:'',
auditPersonnelPickerSelectedId:'',


auditExpandedTemplateId:'',
},

methods:{

_auditConditionDisplay(d){
const x=this._auditResolveCondition(d);
const _1x=this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady;
const display=name=>_1x&&name?G.approvalDimensionUnavailable:name||'';
return{
specificDepartmentName:display(x._deptName),
specificIdentityName:display(x._identName),
specificWorkGroupName:x._wgName||'',
selectedGroups:selectedAuditGroups(this.data,d.specificWorkGroupId),
assignmentRows:this._auditAssignmentRows(d.assignmentIds),
assignmentNames:x.assignmentNames||'',
personHrNames:x.personHrNames||'',
natureOptions:auditNatureOptions(this.data,d.natureIds)
};
},

_refreshAuditDirectoryViews(){
const h=this.data;
const R={};
const resolve=cond=>this._auditResolveCondition(cond);
if(h.auditFlowTemplates.length)R.auditFlowTemplates=this.presentAuditFlowTemplates(h.auditFlowTemplates);
const d=h.auditTemplateForm;
if(d.starterConditions.length)R['auditTemplateForm.starterConditions']=d.starterConditions.map(resolve);
if(d.steps.length)R['auditTemplateForm.steps']=d.steps.map(step=>({
...step,conditions:step.conditions.map(resolve)
}));
if(h.auditTemplateStepEditorVisible){
R['auditTemplateStepForm.conditions']=h.auditTemplateStepForm.conditions.map(resolve);
}
for(const owner of['Step','Starter']){
const l='audit'+owner+'Condition';
if(!h[l+'EditorVisible'])continue;
const v=h[l+'Form'];
R[l+'Form']={...v,...this._auditConditionDisplay(v)};
}
if(Object.keys(R).length)this.setData(R);
},

async toggleAuditNature(e){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return o('unavailable');
const l=e.currentTarget.dataset.target==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const d=this.data[l],id=e.currentTarget.dataset.id,v=d.natureIds||[];
if(d.conditionType==='submitter'){
if(!d.chooseSubmitterNature|| !(this.data.auditNatureList||[]).some(item=>item.id===id))return;
const _m=d.submitterNatures||[];
const ids=_m.includes(id)?_m.filter(n=>n!==id):_m.concat(id);
this.setData({[l+'.submitterNatures']:ids,
[l+'.submitterSelection']:ids.reduce((map,key)=>{map[key]=true;return map;},{})});
return;
}
const Y=v.includes(id)?v.filter(n=>n!==id):v.concat(id);
const u=String(d.specificIdentityId||'').split(',').filter(Boolean);
const _7=(this.data.identityList||[]).filter(item=>u.includes(item.id)&& !(item.natureIds||[]).some(n=>Y.includes(n)));
if(_7.length){const _1y=await new Promise(resolve=>appToast.showModal({title:N.incompatibleSelectionTitle,content:[N.incompatibleSelectionHelp].concat(_7.map(item=>item.name)).join('\n'),confirmText:N.clearIncompatibleSelection,cancelText:_1l.actions.cancel,success:m=>resolve(m.confirm),fail:()=>resolve(false)}));if(!_1y||this.data[l]!==d)return;}
const _8=u.filter(n=>!_7.some(item=>item.id===n));
this.setData({[l+'.natureOptions']:auditNatureOptions(this.data,Y),[l+'.natureIds']:Y,[l+'.natureSelection']:Y.reduce((m,n)=>{m[n]=true;return m;},{}),[l+'.specificIdentityId']:_8.join(','),[l+'.specificIdentityName']:_8.map(n=>this._auditIdentityName(n)).join('、')});
},
async _confirmAuditNature(d){
if(!(d.natureIds||[]).length){appToast.showModal({title:N.nature,content:N.selectNatureRequired,showCancel:false});return false;}
if(!d.legacyNature)return true;
const H=(this.data.auditNatureList||[]).filter(item=>d.natureIds.includes(item.id)).map(item=>item.name);
return new Promise(resolve=>appToast.showModal({title:N.legacyScopeChangeTitle,content:N.legacyScopeChangeHelp(H),confirmText:N.confirmScopeChange,success:m=>resolve(m.confirm),fail:()=>resolve(false)}));
},
async loadAuditEditorData(event){
if(this.data.loadingMap.auditTemplateDirectory)return;
if(!this.data.authorizationEnforced|| !this.data.actionCapabilities['audit.templateCandidates.read']){
if(event)o('forbidden');
return;
}
const k=j.beginRequest(this,'auditTemplateDirectory');
this.setLoading('auditTemplateDirectory',true);
if(this.data.auditMultiPickerVisible)this.closeAuditMultiPicker();
if(this.data.auditAssignmentPickerVisible)this.closeAuditAssignmentPicker();
this.setData({auditTemplateDirectoryReady:false,auditTemplateDirectoryError:''});
this._refreshAuditDirectoryViews();
try{
const m=await this.callCloud('getAuditTemplateEditorData',{});
if(!j.isRequestCurrent(this,k))return;
if(m.status!=='success'|| !m.data)throw createResultError(m,D.readFailed);
this._hrList=m.data.people||[];
this.setData({departmentList:m.data.departments||[],identityList:m.data.identities||[],
workGroupList:m.data.workGroups||[],auditNatureList:m.data.natures||[],
auditTemplateDirectoryReady:true},()=>{
if(j.isRequestCurrent(this,k))this._refreshAuditDirectoryViews();
});
}catch(error){
if(j.isRequestCurrent(this,k)&& !(error&&error.silent)){
const U=getErrorText(error,D.readFailed);
this.setData({auditTemplateDirectoryError:U});
showShortToast(U);
}
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('auditTemplateDirectory',false);
}
},




/** Derive display name from identityList by id — NEVER returns raw ID */
_auditIdentityName(id){
if(!id)return'';
const O=(this.data.identityList||[]).find(function(item){
return String(item.id)===String(id);
});
return O?O.name:'';
},

/** Derive display name from hrList by id — NEVER returns raw ID */
_auditHrName(id){
if(!id)return'';
const O=(this._hrList||[]).find(function(item){
return String(item.id)===String(id);
});
return O?O.name:'';
},

/** 指定人员条件按具体在职岗位选择，禁止退化为人员级授权。 */
_auditAssignmentRows(n){
const ids=auditIds(n);
if(!ids.length)return[];
const _1z=this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady;
return assignmentRows(ids,_1z?new Map():this._auditAssignmentOptions());
},

_auditAssignmentOptions(){
const p=new Map();
for(const person of this._hrList||[]){
const hrId=String(person.id||'').trim();
if(!hrId)continue;
for(const job of person.assignments||[]){
const assignmentId=String(job.assignmentId||'').trim();
if(!assignmentId)continue;
p.set(assignmentId,{
hrId,assignmentId,name:person.name||'',
assignmentLabel:job.assignmentLabel||'',assignmentNature:job.assignmentNature||'',
assignmentNatureLabel:job.assignmentNatureName||job.assignmentNatureLabel||'',
departmentId:job.departmentId||'',workGroupId:job.workGroupId||'',
departmentName:job.department||job.departmentName||'',
workGroupName:job.workGroup||job.workGroupName||'',
identityCategoryName:job.identity||job.identityCategoryName||''
});
}
}
return p;
},

/** Derive display name from departmentList by id — NEVER returns raw ID */
_auditDeptName(id){
if(!id)return'';
const O=(this.data.departmentList||[]).find(function(item){
return String(item.id)===String(id);
});
return O?O.name:'';
},

/** Derive display name from workGroupList by id — NEVER returns raw ID */
_auditWgName(id){
if(!id)return'';
const O=(this.data.workGroupList||[]).find(function(item){
return String(item.id)===String(id);
});
return O?O.name:'';
},





presentAuditFlowTemplates(_20){
return _20.map(E=>Object.assign({},E,{
steps:(E.steps||[]).map(step=>Object.assign({},step,{
_approverIdentityName:this._auditIdentityName(step.approverIdentityId),
_approverHrName:this._auditHrName(step.approverHrId),
_resolvedConditions:(step.conditions||[]).map(_21=>this._auditResolveCondition(_21)),
_conditionSummary:this._auditConditionSummary(step.conditions&&step.conditions[0])
}))
}));
},

async loadAuditFlowTemplates(K){
const k=j.beginRequest(this,'auditFlowTemplates');
if(!canReadAuditList(this.data,'audit.templates.read')){
if(typeof K==='string')showShortToast(K,'success');
return;
}
this.setLoading('auditTemplates',true);
try{
const res=await this.callCloud('listAuditFlowTemplates',{});
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.templates.read'))return;
if(res.status!=='success'|| !Array.isArray(res.templates))throw createResultError(res,D.readFailed);
this.setData({auditFlowTemplates:this.presentAuditFlowTemplates(res.templates),auditTemplateLoadError:''});
}catch(error){
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.templates.read')||(error&&error.silent))return;
const U=getErrorText(error,D.readFailed);
const _17=error&&(error.statusCode===403||error.status==='forbidden'||error.status==='no_permission');
if(_17&&this.data.auditTemplateForm.id)this.startCreateAuditTemplate();
this.setData({auditTemplateLoadError:U,...(_17?{auditFlowTemplates:[]}:{})});
if(typeof K==='string')appToast.showModal({title:K,content:U,showCancel:false});
else showShortToast(U);
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('auditTemplates',false);
}
},

onAuditTemplateFieldInput(e){
const q=e.currentTarget.dataset.field;
const n=e.detail.value;
this.setData({['auditTemplateForm.'+q]:n});
},

onAuditTemplateStepField(e){
const q=e.currentTarget.dataset.field;
const n=e.detail.value;
this.setData({['auditTemplateStepForm.'+q]:n});
},

startCreateAuditTemplate(){
this.setData({
auditTemplateForm:{
id:'',name:'',description:'',
starterType:'conditions',
starterIdentityId:'',starterIdentityName:'',
starterHrId:'',starterHrName:'',
starterConditions:[],
steps:[]
},
auditTemplateStepForm:{
name:'',
conditions:[],
actionType:'sign',
allowApproverDesignation:false,
editingIndex:-1
},
auditTemplateStepEditorVisible:false,
auditStepConditionEditorVisible:false,
auditStarterConditionEditorVisible:false,
...closeAuditChildren(this.data)
});
},

editAuditTemplate(e){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return o('unavailable');
const id=e.currentTarget.dataset.id;
const E=this.data.auditFlowTemplates.find(function(t){return t.id===id;});
if(!E)return o('changed');
let L=this;

let _22=(E.starterConditions||[]).map(function(c){return L._auditResolveCondition(c);});
this.setData({
auditTemplateForm:{
id:E.id,
name:E.name,
description:E.description,
starterType:E.starterType||'conditions',
starterIdentityId:E.starterIdentityId||'',
starterIdentityName:this._auditIdentityName(E.starterIdentityId),
starterHrId:E.starterHrId||'',
starterHrName:this._auditHrName(E.starterHrId),
starterConditions:_22,
steps:(E.steps||[]).map(function(s){
return{
name:s.name||'',
conditions:(s.conditions||[]).map(function(c){return L._auditResolveCondition(c);}),
actionType:s.actionType||'sign',
allowApproverDesignation:s.allowApproverDesignation===true
};
})
},
auditTemplateStepEditorVisible:false,
auditStepConditionEditorVisible:false,
auditStarterConditionEditorVisible:false,
...closeAuditChildren(this.data)
});
},


onStarterTypeChange(e){
this.setData({'auditTemplateForm.starterType':['self','identity','specific_person'][e.detail.value]||'self'});
},





openAuditTemplateStepEditor(e){
const index=e&&e.currentTarget?parseInt(e.currentTarget.dataset.index):-1;
if(index>=0&&this.data.auditTemplateForm.steps[index]){
const step=this.data.auditTemplateForm.steps[index];
this.setData({
auditTemplateStepForm:{
name:step.name||'',
conditions:(step.conditions||[]).map(function(c){return Object.assign({},c);}),
actionType:step.actionType||'sign',
allowApproverDesignation:step.allowApproverDesignation===true,
editingIndex:index
},
auditTemplateStepEditorVisible:true,
auditStepConditionEditorVisible:false
});
}else{
this.setData({
auditTemplateStepForm:{
name:'',
conditions:[],
actionType:'sign',
allowApproverDesignation:false,
editingIndex:-1
},
auditTemplateStepEditorVisible:true,
auditStepConditionEditorVisible:false
});
}
},

closeAuditTemplateStepEditor(){
this.setData({
auditTemplateStepEditorVisible:false,auditStepConditionEditorVisible:false,
...closeAuditChildren(this.data,'step')
});
},

onStepActionTypeChange(e){
this.setData({'auditTemplateStepForm.actionType':['pass','sign','estamp','both','either'][e.detail.value]||'sign'});
},

onStepApproverDesignationChange(e){
this.setData({
'auditTemplateStepForm.allowApproverDesignation':e.currentTarget.dataset.enabled===true
||e.currentTarget.dataset.enabled==='true'
});
},

confirmAuditTemplateStep(){
if(this.data.auditStepConditionEditorVisible)return;
const step=this.data.auditTemplateStepForm;
const _18=(step.name||'').trim();
if(!_18){
showShortToast(f.copy_1376e7cf03);
return;
}
if(!step.conditions|| !step.conditions.length){
showShortToast(f.copy_b07e47ba3f);
return;
}

const steps=[...this.data.auditTemplateForm.steps];
const _19={
name:_18,
conditions:step.conditions.map(function(c){return Object.assign({},c);}),
actionType:step.actionType||'sign',
allowApproverDesignation:step.allowApproverDesignation===true
};

if(step.editingIndex>=0){
steps[step.editingIndex]=_19;
}else{
steps.push(_19);
}

this.setData({
'auditTemplateForm.steps':steps,
auditTemplateStepEditorVisible:false
});
},

removeAuditTemplateStep(e){
const index=parseInt(e.currentTarget.dataset.index);
const steps=[...this.data.auditTemplateForm.steps];
steps.splice(index,1);
this.setData({'auditTemplateForm.steps':steps});
},



openStepConditionEditor(e){
const index=e&&e.currentTarget?parseInt(e.currentTarget.dataset.index):-1;
if(index>=0&&this.data.auditTemplateStepForm.conditions[index]){
const cond=this.data.auditTemplateStepForm.conditions[index];
const _n=cond.conditionType==='submitter'&&cond._draftNature?cond.natureIds:[];
const _23=cond.conditionType==='submitter'&&conditionNature(cond,cond,
savedAuditConditions(this.data.auditFlowTemplates,this.data.auditTemplateForm.id,false),
null,this.data.auditNatureList,_n,G).choose;
this.setData({
auditStepConditionForm:{
chooseSubmitterNature:!!_23,submitterNatures:_n,
submitterSelection:_n.reduce((map,key)=>{map[key]=true;return map;},{}),
natureIds:cond.natureIds,natureSelection:(cond.natureIds||[]).reduce((m,id)=>{m[id]=true;return m;},{}),legacyNature:cond.natureIds==null,
conditionType:cond.conditionType||'identity_scope',
departmentScope:cond.departmentScope||'all',
specificDepartmentId:cond.specificDepartmentId||'',
workGroupScope:cond.workGroupScope||'all',
specificWorkGroupId:cond.specificWorkGroupId||'',
identityScope:cond.identityScope||'all',
specificIdentityId:cond.specificIdentityId||'',
personHrIds:cond.personHrIds||'',
assignmentIds:cond.assignmentIds||'',
...this._auditConditionDisplay(cond)
},
auditStepConditionEditingIndex:index,
auditStepConditionEditorVisible:true,
_auditConditionTarget:'step'
});
}else{
this.setData({
auditStepConditionForm:{
natureIds:[],natureSelection:{},natureOptions:auditNatureOptions(this.data,[]),legacyNature:false,
conditionType:'identity_scope',
departmentScope:'all',specificDepartmentId:'',specificDepartmentName:'',
workGroupScope:'all',specificWorkGroupId:'',specificWorkGroupName:'',
identityScope:'all',specificIdentityId:'',specificIdentityName:'',
personHrIds:'',personHrNames:'',assignmentIds:'',assignmentNames:'',assignmentRows:[]
},
auditStepConditionEditingIndex:-1,
auditStepConditionEditorVisible:true,
_auditConditionTarget:'step'
});
}
},

closeStepConditionEditor(){
this.setData({auditStepConditionEditorVisible:false,...closeAuditChildren(this.data,'step')});
},

onConditionTypeChange(e){
const conditionType=['identity_scope','person','submitter'][e.detail.value]||'identity_scope';
const _24=conditionType==='submitter'
&&editorNature(this,{...this.data.auditStepConditionForm,conditionType},false).choose;
this.setData({'auditStepConditionForm.conditionType':conditionType,
'auditStepConditionForm.chooseSubmitterNature':!!_24});
},

onConditionScopeChange(e){
let q=e.currentTarget.dataset.field;
let _1=['all','specific','own'];
let scopeLabels=[f.copy_31d4595959,f.copy_2aad29e5cf,f.copy_4b405169cb];
let idx=parseInt(e.detail.value);
this.setData(auditScopePatch(this.data,'auditStepConditionForm',q,_1[idx]||'all'));
},

async confirmStepCondition(){
let cond=this.data.auditStepConditionForm;
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return o('unavailable');
const w=auditConditionIssue(this,cond);
if(w)return showShortToast(w);
if(cond.conditionType==='identity_scope'){
if(!await this._confirmAuditNature(cond))return;
if(!this.data.auditStepConditionEditorVisible||this.data.auditStepConditionForm!==cond)return;
}
const x=editorNature(this,cond,false);
if(x.missing)return showShortToast(this.data.auditTemplateLoadError||D.resourceUnavailable);
if(x.error)return showShortToast(x.error);
if(x.choose&& !x.natureIds)return showShortToast(N.selectNatureRequired);
let g={conditionType:cond.conditionType,natureIds:x.natureIds};
if(x.choose||x.derived)g._draftNature=true;

if(cond.conditionType==='person'){
g.personHrIds=cond.personHrIds;
g.assignmentIds=cond.assignmentIds;
}else if(cond.conditionType==='identity_scope'){

g.departmentScope=cond.departmentScope;
g.specificDepartmentId=cond.departmentScope==='specific'?cond.specificDepartmentId:'';
if(g.specificDepartmentId){
let _o=g.specificDepartmentId.split(',').map(function(s){return s.trim();}).filter(Boolean);
g._deptNames=_o.map(function(did){return this._auditDeptName(did);}.bind(this)).filter(Boolean);
g._deptName=g._deptNames.join('、');
}else{g._deptNames=[];g._deptName='';}
g.workGroupScope=cond.workGroupScope;
g.specificWorkGroupId=cond.workGroupScope==='specific'?cond.specificWorkGroupId:'';
if(g.specificWorkGroupId){
let _p=g.specificWorkGroupId.split(',').map(function(s){return s.trim();}).filter(Boolean);
g._wgNames=_p.map(function(wid){return this._auditWgName(wid);}.bind(this)).filter(Boolean);
g._wgName=g._wgNames.join('、');
}else{g._wgNames=[];g._wgName='';}
g.identityScope=cond.identityScope;
g.specificIdentityId=cond.identityScope==='specific'?cond.specificIdentityId:'';
if(g.specificIdentityId){
let _q=g.specificIdentityId.split(',').map(function(s){return s.trim();}).filter(Boolean);
g._identNames=_q.map(function(iid){return this._auditIdentityName(iid);}.bind(this)).filter(Boolean);
g._identName=g._identNames.join('、');
}else{g._identNames=[];g._identName='';}
}

g=this._auditResolveCondition(g);
g._summary=g._approvalView.summary;

let y=[...this.data.auditTemplateStepForm.conditions];
if(this.data.auditStepConditionEditingIndex>=0){
y[this.data.auditStepConditionEditingIndex]=g;
}else{
y.push(g);
}

this.setData({
'auditTemplateStepForm.conditions':y,
auditStepConditionEditorVisible:false
});
},

removeStepCondition(e){
let index=parseInt(e.currentTarget.dataset.index);
let y=[...this.data.auditTemplateStepForm.conditions];
y.splice(index,1);
this.setData({'auditTemplateStepForm.conditions':y});
},


_auditConditionSummary(c){
if(!c)return G.approverRangeUnavailable;
return this._auditResolveCondition(c)._approvalView.summary;
},

/**
     * Resolve ALL names in a condition from master lists into _d* fields.
     * Handles comma-separated IDs (multi-select).
     * Returns a new object suitable for WXML bubble rendering.
     */
_auditResolveCondition(c){
let r=Object.assign({},c);
const I= !this.data.authorizationEnforced||this.data.auditTemplateDirectoryReady;
const _2=G.approvalDimensionUnavailable;
let _e=false;
const dimensionNames=(n,_25)=>auditIds(n).map(id=>{
const name=I&&_25(id);
if(name)return name;
_e=true;
return I?z.visibilityGroups.unavailableOption:_2;
});
if(c.conditionType==='person'){
const S=I?this._auditAssignmentOptions():new Map();
const ids=auditIds(c.assignmentIds);

const H=ids.map(id=>S.has(id)?assignmentName(S.get(id)):'');
r._assignmentNames=H.filter(Boolean);
r._personNames=H.map(name=>name||z.unavailableAssignment);
if(!ids.length&&auditIds(c.personHrIds).length)r._personNames.push(_2);
r.assignmentNames=r._personNames.join('、');
r.personHrNames=r.assignmentNames;
}else{
r._deptNames=c.departmentScope==='specific'
?dimensionNames(c.specificDepartmentId,id=>this._auditDeptName(id)):[];
r._deptName=r._deptNames.join('、');
r._natureLabels=[];
if(r.natureIds!=null){
const J=new Map((this.data.auditNatureList||[]).map(item=>[item.id,item.name]));
const ids=Array.isArray(r.natureIds)?r.natureIds:[];
_e=_e|| !I|| !ids.length||ids.some(id=> !J.get(id));
r._natureLabels=ids.length?ids.map(id=>I&&J.get(id)||_2):[_2];
}

r._groupRows=[];
r._wgNames=[];
if(c.workGroupScope==='specific'&&c.specificWorkGroupId){
const _c=new Map((this.data.workGroupList||[]).map(item=>[String(item.id),item]));
r._groupRows=auditIds(c.specificWorkGroupId).map(id=>{
const group=I&&_c.get(id);
if(!group)return{name:I?z.visibilityGroups.unavailableOption:_2,departmentName:''};
if(group.name)r._wgNames.push(group.name);
return{
name:group.name||_2,
departmentName:this._auditDeptName(group.departmentId)||group.departmentName
||_i.dimensionLabel(_i.fieldLabels.departmentId,_i.permissionUnavailable)
};
});
}
r._wgName=r._wgNames.join('、');
r._identNames=c.identityScope==='specific'
?dimensionNames(c.specificIdentityId,id=>this._auditIdentityName(id)):[];
r._identName=r._identNames.join('、');
}
const countIds=n=>String(n||'').split(',').map(n=>n.trim()).filter(Boolean).length;
const W={conditionType:r.conditionType,personKind:r.assignmentIds?'assignment':'person',personNames:r._assignmentNames||[],
natureIds:r.natureIds,natureNames:r._natureLabels||[],
departmentScope:r.departmentScope,departmentNames:r._deptNames||[],
identityScope:r.identityScope,identityNames:r._identNames||[],
workGroupScope:r.workGroupScope,workGroupNames:r._wgNames||[]};
W.unresolved=r.conditionType==='person'? !countIds(r.assignmentIds)||W.personNames.length!==countIds(r.assignmentIds)
:[['department','specificDepartmentId'],['identity','specificIdentityId'],['workGroup','specificWorkGroupId']].some(([key,idKey])=>
r[key+'Scope']==='specific'&&(!countIds(r[idKey])||W[key+'Names'].length!==countIds(r[idKey])));
if(r.conditionType==='identity_scope'){

const _1=[r.departmentScope,r.workGroupScope,r.identityScope];
r._directoryUnavailable= !I&& !_1.includes('own')
&&(_1.includes('specific')||r.natureIds!=null);
if(_e)W.unresolved=true;

W.workGroupNames=r._groupRows.map(group=>group.departmentName
?group.name+'（'+group.departmentName+'）':group.name);
}
r._fact=W;
r._approvalView=buildConditions({conditionFacts:[W]},G);
r._starterView=buildStarterConditions({conditionFacts:[W]},G,true);
return r;
},

openStepConditionPicker(e){
this._openAuditConditionPicker(e,'step');
},

openStarterConditionPicker(e){
this._openAuditConditionPicker(e,'starter');
},

_openAuditConditionPicker(e,owner){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return o('unavailable');
const{target,title}=e.currentTarget.dataset;
const d=owner==='starter'?this.data.auditStarterConditionForm:this.data.auditStepConditionForm;
if(target==='personHrIds'){
const A=this._auditAssignmentOptions();
const u=auditIds(d.assignmentIds);
const Z=u.filter(id=> !A.has(id));
const p=[...A.values()];
for(const id of Z){
p.push({assignmentId:id,name:z.unavailableAssignment});
}
this.setData({
auditPickerRevision:this.data.auditPickerRevision+1,
_auditConditionTarget:owner,
auditAssignmentPickerOptions:p,
auditAssignmentPickerValue:u,
auditAssignmentPickerHint:Z.length||(!u.length&&d.personHrIds)
?z.unavailableAssignmentHelp:'',
auditAssignmentPickerVisible:true
});
return;
}

let M;
const _1a=[];
if(target==='specificDepartmentId'){
M=this.data.departmentList||[];
}else if(target==='specificIdentityId'){
const J=new Set(d.natureIds||[]);
if(!J.size)return showShortToast(N.selectNatureRequired);
M=(this.data.identityList||[]).filter(item=>(item.natureIds||[]).some(id=>J.has(id)));
}else if(target==='specificWorkGroupId'){
const w=auditDepartmentIssue(this.data,d);
if(w)return showShortToast(w);
const T=d.departmentScope==='specific'?auditIds(d.specificDepartmentId):[];
const _9=new Set(T);
M=auditGroupOptions(this.data).filter(item=> !_9.size||_9.has(item.deptId));
const _f=new Map();
if(_9.size){
const H=new Map(this.data.departmentList.map(item=>[String(item.id),item.name]));
for(const id of T)_f.set(id,H.get(id));
}else{
for(const item of M)_f.set(item.deptId,item.departmentName);
}
if(_f.size)_1a.push({
key:'deptId',label:z.participantScope.department,
options:Array.from(_f,([id,name])=>({id,name})),
showCounts:!!_9.size,
...(_9.size===1?{defaultId:T[0]}:{})
});
}else{
return o('changed');
}

const u=auditIds(d[target]);
const p=target==='specificWorkGroupId'?M:M.map(item=>({
id:String(item.id),name:item.name,extra:item.extra||item.description||''
}));
const S=new Set(p.map(item=>item.id));
for(const id of u){
if(!S.has(id))p.push({id,name:z.visibilityGroups.unavailableOption,removeOnly:true});
}
this.setData({
auditPickerRevision:this.data.auditPickerRevision+1,
_auditConditionTarget:owner,
auditMultiPickerTarget:target,
auditMultiPickerTitle:title||f.copy_c47f370afa,
auditMultiPickerItems:p,
auditMultiPickerValue:u,
auditMultiPickerFilters:_1a,
auditMultiPickerDeptTabs:[],
auditMultiPickerVisible:true
});
},

closeAuditAssignmentPicker(e){
if(expiredAuditPicker(this.data,e))return;
this.setData(closeAuditChildren(this.data));
},

confirmAuditAssignmentPicker(e){
if(expiredAuditPicker(this.data,e))return;
if(!this.data.auditAssignmentPickerVisible||(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady))return o('unavailable');
if(!e.detail|| !Array.isArray(e.detail.keys))return o('changed');
const ids=[...new Set(e.detail.keys)];
const A=this._auditAssignmentOptions();
const u=ids.map(id=>A.get(id));
if(u.some(item=> !item))return showShortToast(z.participantScope.unavailable);
const l=this.data._auditConditionTarget==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const H=u.map(assignmentName).join('、');
this.setData({
[l+'.assignmentIds']:ids.join(','),
[l+'.personHrIds']:[...new Set(u.map(item=>item.hrId))].join(','),
[l+'.assignmentRows']:assignmentRows(ids,A),
[l+'.assignmentNames']:H,
[l+'.personHrNames']:H,
...closeAuditChildren(this.data)
});
},

closeAuditMultiPicker(e){
if(expiredAuditPicker(this.data,e))return;
this.setData(closeAuditChildren(this.data));
},

confirmAuditMultiPicker(e){
if(expiredAuditPicker(this.data,e))return;
if(!this.data.auditMultiPickerVisible||(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady))return o('unavailable');
const target=this.data.auditMultiPickerTarget;
if(!e.detail|| !Array.isArray(e.detail.ids))return o('changed');
const u=new Set(e.detail.ids);
if(!u.size&&target==='specificIdentityId')return showShortToast(f.copy_4c3b518dca);
const M=new Map(this.data.auditMultiPickerItems.filter(item=> !item.removeOnly).map(item=>[item.id,item]));
const ids=[...u];
if(ids.some(id=> !M.has(id)))return showShortToast(z.participantScope.unavailable);
const l=this.data._auditConditionTarget==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const d=this.data[l];
const _r={};
if(target==='specificWorkGroupId'){
const w=ids.length&&auditGroupIssue(this.data,{...d,workGroupScope:'specific',specificWorkGroupId:ids.join(',')});
if(w)return showShortToast(w);
_r[l+'.selectedGroups']=ids.map(id=>M.get(id));
}else if(target==='specificDepartmentId'){
Object.assign(_r,auditDepartmentGroupPatch(this.data,l,ids));
}
this.setData({
[l+'.'+target]:ids.join(','),
..._r,
[l+'.'+target.replace(/Id(s?)$/,'Name$1')]:ids.map(id=>M.get(id).name).join('、'),
...closeAuditChildren(this.data)
});
},


onStepConditionFieldClear(e){
let q=e.currentTarget.dataset.field;
let B={};
B['auditStepConditionForm.'+q]='';
if(q==='specificDepartmentId'){
Object.assign(B,auditDepartmentGroupPatch(this.data,'auditStepConditionForm',[]));
}
if(q==='specificWorkGroupId')B['auditStepConditionForm.selectedGroups']=[];
B['auditStepConditionForm.'+q.replace(/Id(s?)$/,'Name$1')]='';
if(q==='personHrIds'){
B['auditStepConditionForm.assignmentIds']='';
B['auditStepConditionForm.assignmentNames']='';
B['auditStepConditionForm.assignmentRows']=[];
}
this.setData(B);
},


_scopeLabel(V){
if(V==='all')return f.copy_31d4595959;
if(V==='own')return f.copy_4b405169cb;
if(V==='specific')return f.copy_2aad29e5cf;
return f.copy_31d4595959;
},





openStarterConditionEditor(e){
let index=e&&e.currentTarget?parseInt(e.currentTarget.dataset.index):-1;
if(index>=0&&this.data.auditTemplateForm.starterConditions[index]){
let c=this.data.auditTemplateForm.starterConditions[index];
this.setData({
auditStarterConditionForm:{
natureIds:c.natureIds,natureSelection:(c.natureIds||[]).reduce((m,id)=>{m[id]=true;return m;},{}),legacyNature:c.natureIds==null,
conditionType:c.conditionType||'identity_scope',
departmentScope:c.departmentScope||'all',
specificDepartmentId:c.specificDepartmentId||'',
workGroupScope:c.workGroupScope||'all',
specificWorkGroupId:c.specificWorkGroupId||'',
identityScope:c.identityScope||'all',
specificIdentityId:c.specificIdentityId||'',
personHrIds:c.personHrIds||'',
assignmentIds:c.assignmentIds||'',
...this._auditConditionDisplay(c)
},
auditStarterConditionEditingIndex:index,
auditStarterConditionEditorVisible:true
});
}else{
this.setData({
auditStarterConditionForm:{
natureIds:[],natureSelection:{},natureOptions:auditNatureOptions(this.data,[]),legacyNature:false,
conditionType:'identity_scope',
departmentScope:'all',specificDepartmentId:'',specificDepartmentName:'',
workGroupScope:'all',specificWorkGroupId:'',specificWorkGroupName:'',
identityScope:'all',specificIdentityId:'',specificIdentityName:'',
personHrIds:'',personHrNames:'',assignmentIds:'',assignmentNames:'',assignmentRows:[]
},
auditStarterConditionEditingIndex:-1,
auditStarterConditionEditorVisible:true
});
}
this.setData({_auditConditionTarget:'starter'});
},

closeStarterConditionEditor(){
this.setData({auditStarterConditionEditorVisible:false,...closeAuditChildren(this.data,'starter')});
},

onStarterConditionTypeChange(e){
this.setData({'auditStarterConditionForm.conditionType':['identity_scope','person'][e.detail.value]||'identity_scope'});
},

onStarterConditionScopeChange(e){
let q=e.currentTarget.dataset.field;
let _1=['all','specific'];// starter has no 'own' — starter IS the submitter
let idx=parseInt(e.detail.value);
this.setData(auditScopePatch(this.data,'auditStarterConditionForm',q,_1[idx]||'all'));
},

async confirmStarterCondition(){
let cond=this.data.auditStarterConditionForm;
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return o('unavailable');
const w=auditConditionIssue(this,cond,null,true);
if(w)return showShortToast(w);
if(cond.conditionType==='identity_scope'){
if(!await this._confirmAuditNature(cond))return;
if(!this.data.auditStarterConditionEditorVisible||this.data.auditStarterConditionForm!==cond)return;
}
const x=editorNature(this,cond,true);
if(x.missing)return showShortToast(this.data.auditTemplateLoadError||D.resourceUnavailable);
if(x.error)return showShortToast(x.error);
let g={conditionType:cond.conditionType,natureIds:x.natureIds};
if(x.derived)g._draftNature=true;

if(cond.conditionType==='person'){
g.personHrIds=cond.personHrIds;
g.assignmentIds=cond.assignmentIds;
}else{
g.departmentScope=cond.departmentScope;
g.specificDepartmentId=cond.departmentScope==='specific'?cond.specificDepartmentId:'';
if(g.specificDepartmentId){
let _o=g.specificDepartmentId.split(',').map(function(s){return s.trim();}).filter(Boolean);
g._deptNames=_o.map(function(did){return this._auditDeptName(did);}.bind(this)).filter(Boolean);
g._deptName=g._deptNames.join('、');
}else{g._deptNames=[];g._deptName='';}
g.workGroupScope=cond.workGroupScope;
g.specificWorkGroupId=cond.workGroupScope==='specific'?cond.specificWorkGroupId:'';
if(g.specificWorkGroupId){
let _p=g.specificWorkGroupId.split(',').map(function(s){return s.trim();}).filter(Boolean);
g._wgNames=_p.map(function(wid){return this._auditWgName(wid);}.bind(this)).filter(Boolean);
g._wgName=g._wgNames.join('、');
}else{g._wgNames=[];g._wgName='';}
g.identityScope=cond.identityScope;
g.specificIdentityId=cond.identityScope==='specific'?cond.specificIdentityId:'';
if(g.specificIdentityId){
let _q=g.specificIdentityId.split(',').map(function(s){return s.trim();}).filter(Boolean);
g._identNames=_q.map(function(iid){return this._auditIdentityName(iid);}.bind(this)).filter(Boolean);
g._identName=g._identNames.join('、');
}else{g._identNames=[];g._identName='';}
}

let y=[...this.data.auditTemplateForm.starterConditions];
if(this.data.auditStarterConditionEditingIndex>=0){
y[this.data.auditStarterConditionEditingIndex]=this._auditResolveCondition(g);
}else{
y.push(this._auditResolveCondition(g));
}
this.setData({
'auditTemplateForm.starterConditions':y,
auditStarterConditionEditorVisible:false
});
},

removeStarterCondition(e){
let index=parseInt(e.currentTarget.dataset.index);
let y=[...this.data.auditTemplateForm.starterConditions];
y.splice(index,1);
this.setData({'auditTemplateForm.starterConditions':y});
},


onStarterConditionFieldClear(e){
let q=e.currentTarget.dataset.field;
let B={};
B['auditStarterConditionForm.'+q]='';
if(q==='specificDepartmentId'){
Object.assign(B,auditDepartmentGroupPatch(this.data,'auditStarterConditionForm',[]));
}
if(q==='specificWorkGroupId')B['auditStarterConditionForm.selectedGroups']=[];
B['auditStarterConditionForm.'+q.replace(/Id(s?)$/,'Name$1')]='';
if(q==='personHrIds'){
B['auditStarterConditionForm.assignmentIds']='';
B['auditStarterConditionForm.assignmentNames']='';
B['auditStarterConditionForm.assignmentRows']=[];
}
this.setData(B);
},


_auditStarterSummary(){
let _s=this.data.auditTemplateForm.starterConditions;
if(!_s|| !_s.length)return f.copy_44ce43b050;
return buildStarterConditions({conditionFacts:_s.map(c=>this._auditResolveCondition(c)._fact)},G,true).summary;
},

async saveAuditFlowTemplate(){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return o('unavailable');
const d=this.data.auditTemplateForm;
if(!d.name){showShortToast(f.copy_cf05c2ba56);return;}
if(!d.steps.length){showShortToast(f.copy_6dc1d42f93);return;}

for(let i=0;i<d.steps.length;i++){
if(!d.steps[i].conditions|| !d.steps[i].conditions.length){
showShortToast(f.stepConditionRequired(i+1));
return;
}
}

const y=(d.starterConditions||[]).slice();
const _1b=y.length;
for(const step of d.steps)y.push(...step.conditions);
const A=y.some(cond=>cond.conditionType==='person')?this._auditAssignmentOptions():null;
for(const[index,cond]of y.entries()){
if(cond.conditionType==='identity_scope'&&Array.isArray(cond.natureIds)&& !cond.natureIds.length){
return showShortToast(N.selectNatureRequired);
}
const w=auditConditionIssue(this,cond,A,index<_1b);
if(w)return showShortToast(w);
if(cond.conditionType==='person'&&(cond.natureIds||[]).length){
const _l=savedAuditConditions(this.data.auditFlowTemplates,d.id,index<_1b);
const _t=conditionNature(cond,{...cond,_draftNature:false},_l,A,
this.data.auditNatureList,null,G);
if(_t.missing)return showShortToast(this.data.auditTemplateLoadError||D.resourceUnavailable);
if(_t.error)return showShortToast(_t.error);
}
}

this.setLoading('saveAuditTemplate',true);
try{
let _26=d.steps.map(function(s){
return{
name:s.name||'',
conditions:s.conditions.map(function(c){
let cond={conditionType:c.conditionType,natureIds:c.natureIds};
if(c.conditionType==='submitter')return cond;
if(c.conditionType==='person'){
cond.personHrIds=c.personHrIds;
cond.assignmentIds=c.assignmentIds;
}else{
cond.departmentScope=c.departmentScope||'all';
cond.specificDepartmentId=c.specificDepartmentId||'';
cond.workGroupScope=c.workGroupScope||'all';
cond.specificWorkGroupId=c.specificWorkGroupId||'';
cond.identityScope=c.identityScope||'all';
cond.specificIdentityId=c.specificIdentityId||'';
}
return cond;
}),
actionType:s.actionType||'sign',
allowApproverDesignation:s.allowApproverDesignation===true
};
});

let _27=(d.starterConditions||[]).map(function(c){
let cond={conditionType:c.conditionType,natureIds:c.natureIds};
if(c.conditionType==='person'){
cond.personHrIds=c.personHrIds;
cond.assignmentIds=c.assignmentIds;
}else{
cond.departmentScope=c.departmentScope||'all';
cond.specificDepartmentId=c.specificDepartmentId||'';
cond.workGroupScope=c.workGroupScope||'all';
cond.specificWorkGroupId=c.specificWorkGroupId||'';
cond.identityScope=c.identityScope||'all';
cond.specificIdentityId=c.specificIdentityId||'';
}
return cond;
});

const res=await this.callCloud('saveAuditFlowTemplate',{
id:d.id,
name:d.name,
description:d.description,
starterType:d.starterType,
starterIdentityId:d.starterIdentityId,
starterHrId:d.starterHrId,
starterConditions:_27,
steps:_26
});
if(res.status==='success'){
this.startCreateAuditTemplate();
await this.loadAuditFlowTemplates(d.id?f.copy_c0182529aa:f.copy_e06667ae8f);
}else{
showShortToast(res.message||f.copy_215e3c57da);
}
}catch(e){
showShortToast(getErrorText(e,f.copy_215e3c57da));
}finally{
this.setLoading('saveAuditTemplate',false);
}
},

async deleteAuditFlowTemplate(e){
const id=e.currentTarget.dataset.id;
const L=this;
appToast.showModal({
title:f.copy_7f31eec657,
content:f.copy_e32406217a,
success:async function(_a){
if(!_a.confirm)return;
try{
const res=await L.callCloud('deleteAuditFlowTemplate',{id:id});
if(res.status==='success'){
await L.loadAuditFlowTemplates(f.copy_efc8493bdc);
}else{
showShortToast(res.message||f.copy_076bb5d383);
}
}catch(e){
showShortToast(getErrorText(e,f.copy_076bb5d383));
}
}
});
},


toggleAuditTemplateExpand(e){
let id=e.currentTarget.dataset.id;
let v=this.data.auditExpandedTemplateId;
this.setData({auditExpandedTemplateId:v===id?'':id});
},





async loadStamps(K){
const k=j.beginRequest(this,'auditStamps');
if(!canReadAuditList(this.data,'audit.stamps.read'))return clearDeniedStamps(this,K);
this.setLoading('auditStamps',true);
try{
const res=await this.callCloud('listStamps',{});
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.stamps.read'))return;
if(res.status==='success'&&Array.isArray(res.stamps)){
this.setData({stamps:res.stamps.map(F=>Object.assign({},F,{
hasAssignedPeople:Array.isArray(F.assignedPeople),
assignedPeopleRows:(F.assignedPeople||[]).map(person=>({
name:person.name,assignmentId:person.assignmentId,
positionNotice:person.available===false?[person.assignmentLabel,Q.inactive].filter(Boolean).join(' · '):'',
positions:[{label:person.assignmentLabel}]
})),
authorizationText:Array.isArray(F.assignedPeople)?Q.count(F.assignedPeople.filter(person=>person.available).length):''
})),stampLoadError:''});
}else{
throw createResultError(res,Q.loadingFailed);
}
}catch(e){
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.stamps.read')||(e&&e.silent))return;
if(auditReadDenied(e))return clearDeniedStamps(this,K);
const stampLoadError=getErrorText(e,Q.loadingFailed);
this.setData({stampLoadError});
if(typeof K==='string')appToast.showModal({title:K,content:stampLoadError,showCancel:false});
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('auditStamps',false);
}
},

startCreateStamp(){
this._stampFileOwner=null;
this._stampImageData='';
this.setData({stampImageReading:false,stampForm:{id:'',name:'',imageData:''},stampFormError:'',stampImagePreview:''});
},

editStamp(e){
const id=e.currentTarget.dataset.id;
const F=this.data.stamps.find(function(s){return s.id===id;});
if(!F)return;
this._stampFileOwner=null;
this._stampImageData=F.imageData||'';
this.setData({stampImageReading:false,stampForm:{id:F.id,name:F.name,imageData:''},stampFormError:'',stampImagePreview:F.imageData||''});
},

onStampFieldInput(e){
const q=e.currentTarget.dataset.field;
this.setData({['stampForm.'+q]:e.detail.value});
},

chooseStampImage(){
if(this.data.stampImageReading||(this.data.loadingMap&&this.data.loadingMap.saveStamp))return;
const v=fileSelection(this,'_stampFileOwner');
inputFile({type:'image',
count:1,

sizeType:['original'],
sourceType:['album','camera'],
success:(res)=>{
if(!v())return;
const X=res.tempFilePaths&&res.tempFilePaths[0];
if(!X)return;

const _1c=res.tempFiles&&res.tempFiles[0];
const _28=_1c?Number(_1c.size):0;
if(_28>MAX_STAMP_IMAGE_BYTES){
this.showStampImageError('too_large');
return;
}
this.setData({stampImageReading:true,stampFormError:''});
this.readStampImage(X,true,v);
}
});
},


readStampImage(X,_29,v){
const fail=()=>{if(v())this.showStampImageError('read_failed');};
const p={
filePath:X,
encoding:'base64',
success:(_u)=>{
if(!v())return;
if(!_u|| !_u.data)return fail();
const _v=buildImageDataUrl(_u.data,{maxBytes:MAX_STAMP_IMAGE_BYTES});
if(_v.ok){

this._stampImageData=_v.dataUrl;
this.setData({stampImagePreview:X,stampFormError:'',stampImageReading:false});
return;
}
if(_v.reason==='too_large'){
this.showStampImageError('too_large');
return;
}

if(_29&&typeof wx.compressImage==='function'){
this.convertStampImage(X,v);
return;
}
this.showStampImageError('unsupported');
},
fail
};
try{wx.getFileSystemManager().readFile(p);}catch(_){fail();}
},

convertStampImage(X,v){
const fail=()=>{if(v())this.showStampImageError('unsupported');};
const p={
src:X,
quality:92,
success:(res)=>{
if(!v())return;
const _1d=res&&res.tempFilePath;
if(!_1d){
this.showStampImageError('unsupported');
return;
}
this.readStampImage(_1d,false,v);
},
fail
};
try{wx.compressImage(p);}catch(_){fail();}
},

showStampImageError(_1e){
if(_1e==='too_large'){
showShortToast(Q.imageTooLargeToast);
this.setData({stampFormError:Q.imageTooLarge,stampImageReading:false});
return;
}
if(_1e==='read_failed'){
showShortToast(Q.imageReadFailedToast);
this.setData({stampFormError:Q.imageReadFailed,stampImageReading:false});
return;
}
showShortToast(Q.imageUnsupportedToast);
this.setData({stampFormError:Q.imageUnsupported,stampImageReading:false});
},

async saveStamp(){
if(this.data.loadingMap.saveStamp||this.data.stampImageReading)return;
const d=this.data.stampForm;
if(this.data.authorizationEnforced&& !this.data.actionCapabilities[d.id?'audit.stamps.update':'audit.stamps.create']){
return o('forbidden');
}
if(d.id&&this.data.stampLoadError)return o('unavailable');
const k=j.beginRequest(this,'auditStampSave');
const imageData=this._stampImageData||'';
if(!d.name){showShortToast(f.copy_76f2662073);return;}
if(!imageData){showShortToast(f.copy_9cf20101c9);return;}

this.setLoading('saveStamp',true);
try{
const res=await this.callCloud('saveStamp',{
id:d.id,
name:d.name,
imageData
});
if(!j.isRequestCurrent(this,k))return;
if(res.status==='success'){
this.startCreateStamp();
const title=d.id?f.copy_161855b67c:f.copy_8e51c9c0df;
if(!canReadAuditList(this.data,'audit.stamps.read'))return showShortToast(title,'success');
await this.loadStamps(title);
if(!j.isRequestCurrent(this,k)||this.data.stampLoadError)return;
if(!d.id&&res.id&&this.canEditStampGrants(this.data.stamps.find(F=>F.id===res.id))){
this.openStampGrants({currentTarget:{dataset:{id:res.id}}});
}
}else{
showShortToast(res.message||f.copy_215e3c57da);
}
}catch(e){
if(!j.isRequestCurrent(this,k))return;
showShortToast(getErrorText(e,f.copy_215e3c57da));
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('saveStamp',false);
}
},

async deleteStamp(e){
const id=e.currentTarget.dataset.id;
const L=this;
appToast.showModal({
title:f.copy_7f31eec657,
content:f.copy_22a8323f15,
success:async function(_a){
if(!_a.confirm)return;
try{
const res=await L.callCloud('deleteStamp',{id:id});
if(res.status==='success'){
await L.loadStamps(f.copy_a5d4679cf0);
}else{
showShortToast(res.message||f.copy_076bb5d383);
}
}catch(e){
showShortToast(getErrorText(e,f.copy_076bb5d383));
}
}
});
},





async deleteAuditSubmission(e){
if(this.data.deletingAuditSubmission)return;
if(!this.data.canDeleteAuditSubmissions)return o('forbidden');
const id=e.currentTarget.dataset.id;
const k=j.beginRequest(this,'deleteAuditSubmission');
this.setData({deletingAuditSubmission:id});
try{
const _g=await this.callCloud('previewAuditSubmissionDeletion',{id});
if(!j.isRequestCurrent(this,k))return;
if(_g.status!=='success')throw createResultError(_g,governanceCopy.failed);
const _2a=await new Promise(resolve=>appToast.showModal({title:governanceCopy.deleteTitle,
content:governanceCopy.deleteBody.replace('{0}',_g.record.title),
confirmText:governanceCopy.deleteConfirm,cancelText:governanceCopy.cancel,
success:resolve,fail:()=>resolve({confirm:false})}));
if(!_2a.confirm|| !j.isRequestCurrent(this,k))return;
const m=await this.callCloud('deleteAuditSubmission',{id,revision:_g.record.revision});
if(!j.isRequestCurrent(this,k))return;
if(m.status!=='success')throw createResultError(m,governanceCopy.failed);
this.setData({auditSubmissions:this.data.auditSubmissions.filter(item=>item.id!==id)});
_1n.emit('approval:done',{submissionId:id,deleted:true});
if(m.cleanupPending)appToast.showModal({title:governanceCopy.deleted,content:governanceCopy.cleanupPending,showCancel:false});
await this.loadAuditSubmissions();
}catch(error){
if(j.isRequestCurrent(this,k)&& !error.silent){
appToast.showModal({title:governanceCopy.deleteTitle,content:getErrorText(error,governanceCopy.failed),showCancel:false});
}
}finally{
if(j.isRequestCurrent(this,k))this.setData({deletingAuditSubmission:''});
}
},

async loadAuditSubmissions(_1f){
const k=j.beginRequest(this,'auditSubmissions');
const _6=typeof _1f==='string';
if(!canReadAuditList(this.data,'audit.submissions.read'))return clearDeniedSubmissions(this,_6);
this.setLoading('auditSubmissions',true);
try{
const status=_6?_1f:this.data.auditSubmissionFilters.status||'';
const res=await this.callCloud('listAllAuditSubmissions',{
status,
limit:50,
offset:0
});
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.submissions.read'))return;
if(res.status!=='success'|| !Array.isArray(res.submissions))throw createResultError(res,D.readFailed);
this.setData({auditSubmissionFilters:{status},auditSubmissions:res.submissions.map((item)=>Object.assign({},item,{
createdAtText:formatAuditTime(item.createdAt,item.createdAtReviewStatus)
}))});
}catch(e){
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.submissions.read')||(e&&e.silent))return;
if(auditReadDenied(e))return clearDeniedSubmissions(this,_6);
this.setData({auditSubmissions:[]});
showShortToast(getErrorText(e,D.readFailed));
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('auditSubmissions',false);
}
},

onAuditSubmissionStatusFilter(e){
const _2b=['','draft','pending','in_progress','rejected','approved','withdrawn'];
const idx=parseInt(e.detail.value);
return this.loadAuditSubmissions(_2b[idx]||'');
},

async viewAuditProgress(e){
if(!canReadAuditList(this.data,'audit.submissions.read'))return o('forbidden');
const _w=e.currentTarget.dataset.id;
const k=j.beginRequest(this,'auditProgress');
this.setLoading('auditProgress',true);
try{
const res=await this.callCloud('getAuditProgress',{submissionId:_w});
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.submissions.read'))return;
if(res.status==='success'){
this.setData({
auditSubmissionDetail:{...res,flowTimeline:buildAuditProgress(res)},
auditSubmissionDetailVisible:true
});
}else{
showShortToast(res.message||f.copy_e52119b17e);
}
}catch(e){
if(!j.isRequestCurrent(this,k)|| !canReadAuditList(this.data,'audit.submissions.read')||(e&&e.silent))return;
showShortToast(getErrorText(e,f.copy_e52119b17e));
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('auditProgress',false);
}
},

previewAuditFile(e){
const _1g=e.currentTarget.dataset.fileId;
const _2c=e.currentTarget.dataset.fileName||'';
if(!_1g)return;
openAuditFile({fileId:_1g,fileName:_2c});
},

closeAuditSubmissionDetail(){
this.setData({auditSubmissionDetailVisible:false});
},





async loadVerificationPermissions(K){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.read']){
this.setData({verificationPermissions:[]});
return;
}
const k=j.beginRequest(this,'auditVerification');
this.setLoading('auditVerification',true);
try{
const res=await this.callCloud('listVerificationPermissions',{});
if(!j.isRequestCurrent(this,k))return;
if(res.status!=='success'|| !Array.isArray(res.permissions))throw createResultError(res,D.readFailed);
this.setData({verificationPermissions:res.permissions});
}catch(e){
if(!j.isRequestCurrent(this,k)||(e&&e.silent))return;
this.setData({verificationPermissions:[]});
const U=getErrorText(e,D.readFailed);
if(typeof K==='string')appToast.showModal({title:K,content:U,showCancel:false});
else showShortToast(U);
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('auditVerification',false);
}
},

onVerificationGrantHrInput(e){
this.setData({verificationGrantHrId:e.detail.value});
},

async grantVerificationPermission(){
if(this.data.authorizationEnforced)return o('forbidden');
const hrId=this.data.verificationGrantHrId;
if(!hrId){showShortToast(f.verificationGranteeRequired);return;}
try{
const res=await this.callCloud('saveVerificationPermission',{
granteeHrId:hrId,
action:'grant'
});
if(res.status==='success'){
this.setData({verificationGrantHrId:'',verificationGrantHrName:''});
await this.loadVerificationPermissions(f.copy_31f5d1514b);
}else{
showShortToast(res.message||f.copy_5a0e81ddd2);
}
}catch(e){
showShortToast(getErrorText(e,f.copy_5a0e81ddd2));
}
},

async revokeVerificationPermission(e){
if(this.data.authorizationEnforced)return o('forbidden');
const hrId=e.currentTarget.dataset.hrId;
const L=this;
appToast.showModal({
title:f.copy_d6c748ac95,
content:f.copy_c73a8aa49d,
success:async function(_a){
if(!_a.confirm)return;
if(L.data.authorizationEnforced)return o('forbidden');
try{
const res=await L.callCloud('saveVerificationPermission',{
granteeHrId:hrId,
action:'revoke'
});
if(res.status==='success'){
await L.loadVerificationPermissions(f.copy_c2eabcfd63);
}else{
showShortToast(res.message||f.copy_8351ecc192);
}
}catch(e){
showShortToast(getErrorText(e,f.copy_8351ecc192));
}
}
});
},

onVerificationInputNumber(e){
const verificationInputNumber=e.detail.value;
if(verificationInputNumber===this.data.verificationInputNumber)return;
j.beginRequest(this,'auditVerificationChain');
this.setData({verificationInputNumber,verificationResult:null,'loadingMap.verifyChain':false});
},

onVerificationInputId(e){
this.setData({verificationInputId:e.detail.value});
},

chooseVerifyFile(){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return o('forbidden');
if(this.data.verificationFileReading)return;
const v=fileSelection(this,'_verifyFileOwner');
inputFile({
count:1,
type:'all',
success:res=>{
if(!v())return;
const _3=res.tempFiles&&res.tempFiles[0];
if(!_3)return;
const _1h=_3.size>10*1024*1024;
j.beginRequest(this,'auditVerificationChain');
this._verificationFileBase64='';
this.setData({verificationFilePath:'',verificationFileName:'',verificationFileSize:0,verificationResult:null,
verificationFileReading:!_1h,'loadingMap.verifyChain':false});
if(_1h)return showShortToast(require('../../../../../locales/zh-CN/signingEvidence').fileTooLarge);
const fail=()=>{
if(!v())return;
this.setData({verificationFileReading:false});
showShortToast(f.copy_03d69a9d28);
};
try{
wx.getFileSystemManager().readFile({
filePath:_3.path,
encoding:'base64',
success:m=>{
if(!v())return;
if(!m||typeof m.data!=='string'|| !m.data)return fail();
this._verificationFileBase64=m.data;
this.setData({verificationFilePath:_3.path,verificationFileName:_3.name,
verificationFileSize:_3.size,verificationFileReading:false});
},
fail
});
}catch(_){fail();}
}
});
},

onVerificationModeChange(e){
const verificationMode=['number','file'][e.detail.value]||'number';
if(verificationMode===this.data.verificationMode)return;
this._verifyFileOwner=null;
j.beginRequest(this,'auditVerificationChain');
this.setData({verificationMode,verificationResult:null,verificationFileReading:false,'loadingMap.verifyChain':false});
},

async verifySubmissionChain(){
if(this.data.verificationFileReading||this.data.loadingMap.verifyChain)return;
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return o('forbidden');
const k=j.beginRequest(this,'auditVerificationChain');
const _0={};
const _1i=this.data.verificationMode||'number';

if(_1i==='number'){
const _1j=this.data.verificationInputNumber;
if(!_1j){showShortToast(f.copy_93eb240494);return;}
_0.submissionNumber=_1j;
}else if(_1i==='file'){
const _1k=this._verificationFileBase64;
if(!_1k){showShortToast(f.copy_cbf65b3559);return;}
_0.fileBase64=_1k;
}

this.setData({verificationResult:null,'loadingMap.verifyChain':true});
try{
const res=await this.callCloud('verifySignatureChain',_0);
if(!j.isRequestCurrent(this,k))return;
if(res.status==='success'){
this.setData({verificationResult:presentVerificationResponse(res)});
}else{
showShortToast(res.message||f.copy_b791913c7a);
}
}catch(e){
if(!j.isRequestCurrent(this,k))return;
showShortToast(getErrorText(e,f.copy_b791913c7a));
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('verifyChain',false);
}
},

async selectVerificationMatch(e){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return o('forbidden');
if(this.data.verificationFileReading||this.data.loadingMap.verifyChain)return;
const _w=e.detail&&e.detail.submissionId
?e.detail.submissionId
:e.currentTarget.dataset.submissionId;
const _0=buildMatchVerificationParams(this.data.verificationResult,_w,this.data.verificationMode==='file'?this._verificationFileBase64:'');
if(!_0||_0.submissionId===String(this.data.verificationResult&&this.data.verificationResult.submissionId||''))return;
const k=j.beginRequest(this,'auditVerificationChain');
this.setLoading('verifyChain',true);
try{
const res=await this.callCloud('verifySignatureChain',_0);
if(!j.isRequestCurrent(this,k))return;
if(res.status==='success'){
this.setData({verificationResult:presentVerificationResponse(res)});
}else{
if(res.status==='forbidden')this.setData({verificationResult:null});
showShortToast(res.message||f.copy_b791913c7a);
}
}catch(error){
if(!j.isRequestCurrent(this,k))return;
if(error&&(error.status==='forbidden'||error.statusCode===403))this.setData({verificationResult:null});
showShortToast(getErrorText(error,f.copy_b791913c7a));
}finally{
if(j.isRequestCurrent(this,k))this.setLoading('verifyChain',false);
}
},





async openAuditPersonnelPicker(e){
const target=e.currentTarget.dataset.target;
const _2d=e.currentTarget.dataset.label||f.copy_f262abee38;
let _h=this._hrList||[];
if(target==='grantHrId'){
if(this.data.authorizationEnforced)return o('forbidden');
if(this.data.loadingMap.auditVerificationCandidates)return;
this.setLoading('auditVerificationCandidates',true);
try{
const m=await this.callCloud('listAuditVerificationCandidates',{});
if(this.data.authorizationEnforced)return o('forbidden');
if(m.status!=='success')throw createResultError(m,f.copy_b791913c7a);
_h=m.candidates||[];
}catch(error){
if(!error.silent)showShortToast(getErrorText(error,f.copy_b791913c7a));
return;
}finally{
this.setLoading('auditVerificationCandidates',false);
}
}
this._auditPersonnelSource=_h;


let P='';
if(target==='starterHrId')P=this.data.auditTemplateForm.starterHrId;
else if(target==='stepHrId')P=this.data.auditTemplateStepForm.approverHrId;
else if(target==='grantHrId')P=this.data.verificationGrantHrId;

this.setData({
auditPersonnelPickerVisible:true,
auditPersonnelPickerTarget:target,
auditPersonnelPickerLabel:_2d,
auditPersonnelPickerSelectedId:String(P||''),
auditPersonnelPickerValue:P
?_h.filter(function(item){return String(item.id)===String(P);})
:[],
auditPersonnelPickerOptions:_h
});
},

closeAuditPersonnelPicker(){
this._auditPersonnelSource=[];
this.setData({auditPersonnelPickerVisible:false,auditPersonnelPickerOptions:[],auditPersonnelPickerValue:[]});
},

confirmSharedAuditPersonnelPicker(e){
const _2e=e.detail&&Array.isArray(e.detail.keys)?e.detail.keys:[];
const M=e.detail&&Array.isArray(e.detail.items)?e.detail.items:[];
const u=M[0]||{};
this.setData({auditPersonnelPickerSelectedId:u.hrId||u.id||_2e[0]||''},()=>this.confirmAuditPersonnelPicker());
},

confirmAuditPersonnelPicker(){
let P=this.data.auditPersonnelPickerSelectedId;
if(!P){
showShortToast(f.copy_e0922834ac);
return;
}

let _2f=this._auditPersonnelSource||[];
let person=_2f.find(function(item){return String(item.id)===String(P);});
let hrId=String(P);
let _x=person?person.name:P;

let target=this.data.auditPersonnelPickerTarget;
switch(target){
case'starterHrId':
this.setData({
'auditTemplateForm.starterHrId':hrId,
'auditTemplateForm.starterHrName':_x
});
break;
case'stepHrId':
this.setData({
'auditTemplateStepForm.approverHrId':hrId,
'auditTemplateStepForm.approverHrName':_x
});
break;
case'grantHrId':
this.setData({
verificationGrantHrId:hrId,
verificationGrantHrName:_x
});
break;
}

this.closeAuditPersonnelPicker();
},

clearAuditPersonnel(e){
let target=e.currentTarget.dataset.target;
switch(target){
case'starterHrId':
this.setData({
'auditTemplateForm.starterHrId':'',
'auditTemplateForm.starterHrName':''
});
break;
case'stepHrId':
this.setData({
'auditTemplateStepForm.approverHrId':'',
'auditTemplateStepForm.approverHrName':''
});
break;
case'grantHrId':
this.setData({
verificationGrantHrId:'',
verificationGrantHrName:''
});
break;
}
},


}
});
