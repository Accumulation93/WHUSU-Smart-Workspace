const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/actionFeedback');
const auditSigningCopy=require('../../../../../locales/zh-CN/auditSigning');
const _2=require('../../../../../locales/zh-CN/auditConditions');
const _3=require('../../../../../../../../locales/zh-CN/authorization');
const _4=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _5=require('../../../../../../../../locales/zh-CN/common');
const{buildConditions,buildStarterConditions,savedAuditConditions,conditionNature}=require('../../../../../utils/auditConditionView');
const{groupAuditRounds,presentAuditStep}=require('./auditStepView');
const{inputFile}=require('../../../../../utils/fileIO');
const _6=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior');
/**
 * Audit Workflow Behavior — Admin-side audit management
 *
 * Tabs: auditTemplates | auditStamps | auditSubmissions | auditVerification
 */
const _7=require('./adminUtils');
const{formatAuditTime,createResultError}=require('../../../../../../../../utils/api');
const{openAuditFile}=require('../../../../../utils/filePreview');
const{
verificationCopy,
presentVerificationResponse,
buildMatchVerificationParams
}=require('../../../../../utils/auditVerification');
const _8=require('../../../../../../../../utils/orgSession');
const _9=require('../../../../../../../../utils/eventBus');
const governanceCopy=require('../../../../../locales/zh-CN/adminGovernance');
const _a=require('../../../../../locales/zh-CN/stampAuthorization');
const _b=require('../../../../../../../../locales/zh-CN/requestFeedback');
const _c=require('../../../../../../../../locales/zh-CN/home').text;
const{buildImageDataUrl,MAX_IMAGE_BYTES:MAX_STAMP_IMAGE_BYTES}=require('../../../../../utils/imageDataUrl');
const _d=require('../../../../../locales/zh-CN/scoringExtension');
const _e=require('../../../../../../../../locales/zh-CN/responseMessages');
const _f=require('../../../../../utils/workGroupScope');
const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');
const{showShortToast,getErrorText}=_7;

const _g={
pass:_6.copy_8e2f75159e,sign:_6.copy_49cbf30d6b,estamp:_6.copy_7e6630535d,
either:auditSigningCopy.either,both:_6.copy_a63d02480e
};

const _h={
approved:['done','check',_6.copy_2d8cba342c],
rejected:['rejected','cross',_6.copy_70d7f7f742],
active:['active','number',_6.copy_532a477356],
future:['pending','number',_6.copy_9baefe7c49],
unstarted:['pending','number',_6.copy_03c3f77e01],
stopped:['pending','number',auditSigningCopy.stopped]
};

function buildAuditProgress({submission,steps,events}){
const _i=[];
const _j=groupAuditRounds(submission,steps,events);
const _k=_j.length&&_j[_j.length-1].round;
for(const group of _j){
const{round}=group;
const _l=group.events.find(event=>event.eventType==='submit'||event.eventType==='resubmit');
if(_l){
const _m=_l.eventType==='resubmit';
_i.push({
_key:'lifecycle_start_'+round,type:'lifecycle',event:_l.eventType,
label:_m?_6.copy_aed5de2d69:_6.copy_c94eb77b73,
subLabel:_m?_6.roundLabel(round):'',
time:formatAuditTime(_l.createdAt,_l.createdAtReviewStatus),
iconName:_m?'edit':'file'
});
}


const _n=group.steps.sort((a,b)=>a.sortOrder-b.sortOrder);
for(const step of _n){
let{state}=presentAuditStep(submission,step,[],_k);
if(state==='future'){
if(!group.current)state='stopped';
else if(submission.status==='pending'||submission.status==='draft')state='unstarted';
}
const[tone,flowIcon,flowStatusLabel]=_h[state];
const conditionView=buildConditions(step,_2);
_i.push({
...step,_key:'step_'+step.id,type:'step',
flowNodeClass:'flow-node-'+tone,flowDotClass:'flow-dot-'+tone,flowTagClass:'flow-tag-'+tone,
flowIcon,flowStatusLabel,conditionView,approverDesc:conditionView.summary,
actionLabel:_g[step.actionType]||step.actionType||_g.pass,
processedAtText:step.processedAt?formatAuditTime(step.processedAt,step.processedAtReviewStatus):''
});
if(state==='active'){
const _o=_n.filter(_p=>_p.status==='pending'&&_p.sortOrder>step.sortOrder).length;
if(_o)_i.push({
_key:'separator_r'+round+'_remaining',type:'separator',label:_6.pendingSteps(_o)
});
}
}


for(const event of group.events){
if(event.eventType!=='withdraw')continue;
_i.push({
_key:'lifecycle_withdraw_'+event.id,type:'lifecycle',event:'withdraw',
label:_6.copy_0f438fa581,iconName:'chevron-right',
time:formatAuditTime(event.createdAt,event.createdAtReviewStatus)
});
}
}
return _i;
}

function canReadAuditList(_q,_r){
return _q.hasPermission!==false&&(!_q.authorizationEnforced||(_q.actionCapabilities||{})[_r]===true);
}

function auditReadDenied(error){
return error&&(error.statusCode===403||error.status==='forbidden'||error.status==='no_permission');
}

function clearDeniedStamps(_s,_t){
if(_s.data.stampGrantVisible)_s.closeStampGrants();
if(_s.data.stampForm.id)_s.startCreateStamp();
_s.setData({stamps:[],stampLoadError:_b.forbidden,'loadingMap.auditStamps':false});
if(_t&&_t.type==='tap')_1('forbidden');
if(typeof _t==='string')_0.showModal({title:_t,content:_b.forbidden,showCancel:false});
}

function clearDeniedSubmissions(_s,_u){
_s.setData({auditSubmissions:[],auditSubmissionDetail:null,auditSubmissionDetailVisible:false,
'loadingMap.auditSubmissions':false});
if(_u)_1('forbidden');
}


function fileSelection(_s,key){
const owner={};
const _v=_8.beginRequest(owner,'auditFile');
_s[key]=owner;
return()=>_s[key]===owner&&_8.isRequestCurrent(owner,_v);
}

function auditIds(_w){
return[...new Set(String(_w||'').split(',').map(id=>id.trim()).filter(Boolean))];
}

function auditGroupOptions(_q){
const _x=new Map((_q.departmentList||[]).map(item=>[String(item.id),item.name]));
return(_q.workGroupList||[]).filter(group=>group.departmentId&&_x.has(String(group.departmentId)))
.map(group=>({
id:String(group.id),name:group.name,deptId:String(group.departmentId),
departmentName:_x.get(String(group.departmentId))
}));
}

function auditNatureOptions(_q,ids){
const _y= !_q.authorizationEnforced||_q.auditTemplateDirectoryReady;
const _z=_y?(_q.auditNatureList||[]).slice():[];
const _10=new Set(_z.map(item=>item.id));
for(const id of ids||[]){
if(!_y&&_z.length)break;
if(!_10.has(id))_z.push({id,name:_y
?_d.visibilityGroups.unavailableOption:_2.approvalDimensionUnavailable});
}
return _z;
}

function selectedAuditGroups(_q,_w){
if(_q.authorizationEnforced&& !_q.auditTemplateDirectoryReady){
return auditIds(_w).slice(0,1).map(id=>({id,name:_2.approvalDimensionUnavailable}));
}
const _z=new Map(auditGroupOptions(_q).map(item=>[item.id,item]));
return auditIds(_w).map(id=>_z.get(id)||{id,name:_d.visibilityGroups.unavailableOption});
}


function auditDepartmentGroupPatch(_q,_11,ids,scopeChanged=false){
const _12=auditIds(_q[_11].specificWorkGroupId);
const _13=new Set(auditIds(_q[_11].specificDepartmentId));
if(!scopeChanged&&ids.length&&_13.size===ids.length&&ids.every(id=>_13.has(id)))return{};
const _14=auditGroupOptions(_q).map(item=>({id:item.id,departmentId:item.deptId}));
const _15=ids.length?_f.conflicts(ids,_12,_14):_14;
const _16=_f.retain(_12,_15);
const _17=selectedAuditGroups(_q,_16);
return{
[_11+'.selectedGroups']:_17,
[_11+'.specificWorkGroupId']:_16.join(','),
[_11+'.specificWorkGroupName']:_17.map(group=>group.name).join('、')
};
}

function auditScopePatch(_q,_11,_18,_19){
const _1a=_q[_11];
const _1b={[_11+'.'+_18]:_19};

if(_18!=='departmentScope'||_19!=='specific'||_1a.departmentScope===_19
||(_q.authorizationEnforced&& !_q.auditTemplateDirectoryReady)
||auditDepartmentIssue(_q,{..._1a,departmentScope:_19}))return _1b;
return{..._1b,...auditDepartmentGroupPatch(_q,_11,auditIds(_1a.specificDepartmentId),true)};
}


function expiredAuditPicker(_q,event){
const _1c=event&&event.currentTarget&&event.currentTarget.dataset;
return _1c&&_1c.auditOpen!=null&&Number(_1c.auditOpen)!==_q.auditPickerRevision;
}

function closeAuditChildren(_q,owner){
if(owner&&_q._auditConditionTarget!==owner)return{};
if(!_q.auditMultiPickerVisible&& !_q.auditAssignmentPickerVisible)return{};
return{
auditPickerRevision:_q.auditPickerRevision+1,
auditMultiPickerVisible:false,auditMultiPickerItems:[],auditMultiPickerValue:[],
auditMultiPickerFilters:[],auditMultiPickerDeptTabs:[],
auditAssignmentPickerVisible:false,auditAssignmentPickerOptions:[],
auditAssignmentPickerValue:[],auditAssignmentPickerHint:''
};
}

function auditDepartmentIssue(_q,_1a){
if(_1a.departmentScope!=='specific')return'';
const ids=auditIds(_1a.specificDepartmentId);
if(!ids.length)return _e.work_group_department_required;
const _1d=new Set((_q.departmentList||[]).map(item=>String(item.id)));
return ids.every(id=>_1d.has(id))?'':_d.participantScope.unavailable;
}

function auditGroupIssue(_q,_1a){
if(_1a.conditionType!=='identity_scope')return'';
if(_1a.workGroupScope!=='specific'&&_1a.departmentScope!=='specific')return'';
if(_q.authorizationEnforced&& !_q.auditTemplateDirectoryReady)return _b.readFailed;
if(_1a.departmentScope==='specific'&& !auditIds(_1a.specificDepartmentId).length)return _6.copy_4c3b518dca;
const _1e=auditDepartmentIssue(_q,_1a);
if(_1e||_1a.workGroupScope!=='specific')return _1e;
const ids=new Set(auditIds(_1a.specificWorkGroupId));
if(!ids.size)return _6.copy_4c3b518dca;
const _z=auditGroupOptions(_q);
const _1f=_z.filter(item=>ids.has(item.id));
if(_1f.length!==ids.size)return _d.participantScope.unavailable;
if(_1a.departmentScope!=='specific')return'';
const _13=new Set(auditIds(_1a.specificDepartmentId));
if(_1f.some(item=> !_13.has(item.deptId)))return _d.participantScope.groupMismatch;
const _1g=new Set(_1f.map(item=>item.deptId));
const _1h=_z.find(item=>_13.has(item.deptId)&& !_1g.has(item.deptId));
return _1h?_6.departmentWorkGroupRequired(_1h.departmentName):'';
}


function auditConditionIssue(_s,_1a,_t,starter=false){
const _q=_s.data;
const _1i=_d.participantScope.unavailable;
if(_1a.conditionType==='person'){
const _1j=new Set(auditIds(_1a.personHrIds));
const ids=auditIds(_1a.assignmentIds);
if(!_1j.size&& !ids.length)return starter?_6.starterRequired:_6.copy_e5d78a79f7;
if(!_1j.size|| !ids.length)return _1i;
const _z=_t||_s._auditAssignmentOptions();
const _1k=new Set(ids.map(id=>_z.get(id)).map(item=>item&&item.hrId));
return _1k.size===_1j.size&&[..._1k].every(id=>_1j.has(id))?'':_1i;
}
if(_1a.conditionType!=='identity_scope')return'';
const _1e=auditGroupIssue(_q,_1a);
if(_1e)return _1e;
const _1l=_1a.natureIds;
if(_1l!=null&&Array.isArray(_q.auditNatureList)){
const _1d=new Set(_q.auditNatureList.map(item=>item.id));
if(!Array.isArray(_1l)||_1l.some(id=> !_1d.has(id)))return _1i;
}
if(_1a.identityScope!=='specific')return'';
const ids=auditIds(_1a.specificIdentityId);
if(!ids.length)return _6.copy_4c3b518dca;
const _1m=(_q.identityList||[]).filter(item=> !_1l|| !_1l.length
||(item.natureIds||[]).some(id=>_1l.includes(id)));
const _1d=new Set(_1m.map(item=>String(item.id)));
return ids.every(id=>_1d.has(id))?'':_1i;
}

function assignmentName(item){
return[item.name,item.assignmentLabel].filter(Boolean).join(' · ');
}

function assignmentRows(ids,_t){
return ids.map(id=>{
const item=_t.get(id);
return item?{key:id,name:item.name,tags:roleTags(item,item.name,'',_d.unavailableAssignment)}
:{key:id,name:_d.unavailableAssignment,tags:[]};
});
}

function editorNature(_s,_1a,starter){
const _q=_s.data;
const _1n=starter?_q.auditTemplateForm.starterConditions[_q.auditStarterConditionEditingIndex]
:_q.auditTemplateStepForm.conditions[_q.auditStepConditionEditingIndex];
const _1o=savedAuditConditions(_q.auditFlowTemplates,_q.auditTemplateForm.id,starter);
const _1p=_1a.conditionType==='person'?_s._auditAssignmentOptions():null;
return conditionNature(_1a,_1n,_1o,_1p,_q.auditNatureList,_1a.submitterNatures,_2);
}

module.exports=Behavior({
data:{
auditSigningCopy,
auditFeedbackCopy:_b,
auditListDenied:_c&&_c.noPermission,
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

_auditConditionDisplay(_1a){
const _1q=this._auditResolveCondition(_1a);
const _1r=this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady;
const display=name=>_1r&&name?_2.approvalDimensionUnavailable:name||'';
return{
specificDepartmentName:display(_1q._deptName),
specificIdentityName:display(_1q._identName),
specificWorkGroupName:_1q._wgName||'',
selectedGroups:selectedAuditGroups(this.data,_1a.specificWorkGroupId),
assignmentRows:this._auditAssignmentRows(_1a.assignmentIds),
assignmentNames:_1q.assignmentNames||'',
personHrNames:_1q.personHrNames||'',
natureOptions:auditNatureOptions(this.data,_1a.natureIds)
};
},

_refreshAuditDirectoryViews(){
const _q=this.data;
const _1b={};
const resolve=cond=>this._auditResolveCondition(cond);
if(_q.auditFlowTemplates.length)_1b.auditFlowTemplates=this.presentAuditFlowTemplates(_q.auditFlowTemplates);
const _1a=_q.auditTemplateForm;
if(_1a.starterConditions.length)_1b['auditTemplateForm.starterConditions']=_1a.starterConditions.map(resolve);
if(_1a.steps.length)_1b['auditTemplateForm.steps']=_1a.steps.map(step=>({
...step,conditions:step.conditions.map(resolve)
}));
if(_q.auditTemplateStepEditorVisible){
_1b['auditTemplateStepForm.conditions']=_q.auditTemplateStepForm.conditions.map(resolve);
}
for(const owner of['Step','Starter']){
const _11='audit'+owner+'Condition';
if(!_q[_11+'EditorVisible'])continue;
const _1s=_q[_11+'Form'];
_1b[_11+'Form']={..._1s,...this._auditConditionDisplay(_1s)};
}
if(Object.keys(_1b).length)this.setData(_1b);
},

async toggleAuditNature(e){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _1('unavailable');
const _11=e.currentTarget.dataset.target==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const _1a=this.data[_11],id=e.currentTarget.dataset.id,_1s=_1a.natureIds||[];
if(_1a.conditionType==='submitter'){
if(!_1a.chooseSubmitterNature|| !(this.data.auditNatureList||[]).some(item=>item.id===id))return;
const _1t=_1a.submitterNatures||[];
const ids=_1t.includes(id)?_1t.filter(_w=>_w!==id):_1t.concat(id);
this.setData({[_11+'.submitterNatures']:ids,
[_11+'.submitterSelection']:ids.reduce((map,key)=>{map[key]=true;return map;},{})});
return;
}
const _p=_1s.includes(id)?_1s.filter(_w=>_w!==id):_1s.concat(id);
const _1f=String(_1a.specificIdentityId||'').split(',').filter(Boolean);
const _15=(this.data.identityList||[]).filter(item=>_1f.includes(item.id)&& !(item.natureIds||[]).some(_w=>_p.includes(_w)));
if(_15.length){const _1u=await new Promise(resolve=>_0.showModal({title:_4.incompatibleSelectionTitle,content:[_4.incompatibleSelectionHelp].concat(_15.map(item=>item.name)).join('\n'),confirmText:_4.clearIncompatibleSelection,cancelText:_5.actions.cancel,success:_1v=>resolve(_1v.confirm),fail:()=>resolve(false)}));if(!_1u||this.data[_11]!==_1a)return;}
const _16=_1f.filter(_w=>!_15.some(item=>item.id===_w));
this.setData({[_11+'.natureOptions']:auditNatureOptions(this.data,_p),[_11+'.natureIds']:_p,[_11+'.natureSelection']:_p.reduce((_1v,_w)=>{_1v[_w]=true;return _1v;},{}),[_11+'.specificIdentityId']:_16.join(','),[_11+'.specificIdentityName']:_16.map(_w=>this._auditIdentityName(_w)).join('、')});
},
async _confirmAuditNature(_1a){
if(!(_1a.natureIds||[]).length){_0.showModal({title:_4.nature,content:_4.selectNatureRequired,showCancel:false});return false;}
if(!_1a.legacyNature)return true;
const _x=(this.data.auditNatureList||[]).filter(item=>_1a.natureIds.includes(item.id)).map(item=>item.name);
return new Promise(resolve=>_0.showModal({title:_4.legacyScopeChangeTitle,content:_4.legacyScopeChangeHelp(_x),confirmText:_4.confirmScopeChange,success:_1v=>resolve(_1v.confirm),fail:()=>resolve(false)}));
},
async loadAuditEditorData(event){
if(this.data.loadingMap.auditTemplateDirectory)return;
if(!this.data.authorizationEnforced|| !this.data.actionCapabilities['audit.templateCandidates.read']){
if(event)_1('forbidden');
return;
}
const _v=_8.beginRequest(this,'auditTemplateDirectory');
this.setLoading('auditTemplateDirectory',true);
if(this.data.auditMultiPickerVisible)this.closeAuditMultiPicker();
if(this.data.auditAssignmentPickerVisible)this.closeAuditAssignmentPicker();
this.setData({auditTemplateDirectoryReady:false,auditTemplateDirectoryError:''});
this._refreshAuditDirectoryViews();
try{
const _1v=await this.callCloud('getAuditTemplateEditorData',{});
if(!_8.isRequestCurrent(this,_v))return;
if(_1v.status!=='success'|| !_1v.data)throw createResultError(_1v,_b.readFailed);
this._hrList=_1v.data.people||[];
this.setData({departmentList:_1v.data.departments||[],identityList:_1v.data.identities||[],
workGroupList:_1v.data.workGroups||[],auditNatureList:_1v.data.natures||[],
auditTemplateDirectoryReady:true},()=>{
if(_8.isRequestCurrent(this,_v))this._refreshAuditDirectoryViews();
});
}catch(error){
if(_8.isRequestCurrent(this,_v)&& !(error&&error.silent)){
const _1w=getErrorText(error,_b.readFailed);
this.setData({auditTemplateDirectoryError:_1w});
showShortToast(_1w);
}
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('auditTemplateDirectory',false);
}
},




/** Derive display name from identityList by id — NEVER returns raw ID */
_auditIdentityName(id){
if(!id)return'';
const _1x=(this.data.identityList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1x?_1x.name:'';
},

/** Derive display name from hrList by id — NEVER returns raw ID */
_auditHrName(id){
if(!id)return'';
const _1x=(this._hrList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1x?_1x.name:'';
},

/** 指定人员条件按具体在职岗位选择，禁止退化为人员级授权。 */
_auditAssignmentRows(_w){
const ids=auditIds(_w);
if(!ids.length)return[];
const _1y=this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady;
return assignmentRows(ids,_1y?new Map():this._auditAssignmentOptions());
},

_auditAssignmentOptions(){
const _z=new Map();
for(const person of this._hrList||[]){
const hrId=String(person.id||'').trim();
if(!hrId)continue;
for(const job of person.assignments||[]){
const assignmentId=String(job.assignmentId||'').trim();
if(!assignmentId)continue;
_z.set(assignmentId,{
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
return _z;
},

/** Derive display name from departmentList by id — NEVER returns raw ID */
_auditDeptName(id){
if(!id)return'';
const _1x=(this.data.departmentList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1x?_1x.name:'';
},

/** Derive display name from workGroupList by id — NEVER returns raw ID */
_auditWgName(id){
if(!id)return'';
const _1x=(this.data.workGroupList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1x?_1x.name:'';
},





presentAuditFlowTemplates(_1z){
return _1z.map(_20=>Object.assign({},_20,{
steps:(_20.steps||[]).map(step=>Object.assign({},step,{
_approverIdentityName:this._auditIdentityName(step.approverIdentityId),
_approverHrName:this._auditHrName(step.approverHrId),
_resolvedConditions:(step.conditions||[]).map(_21=>this._auditResolveCondition(_21)),
_conditionSummary:this._auditConditionSummary(step.conditions&&step.conditions[0])
}))
}));
},

async loadAuditFlowTemplates(_22){
const _v=_8.beginRequest(this,'auditFlowTemplates');
if(!canReadAuditList(this.data,'audit.templates.read')){
if(typeof _22==='string')showShortToast(_22,'success');
return;
}
this.setLoading('auditTemplates',true);
try{
const res=await this.callCloud('listAuditFlowTemplates',{});
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.templates.read'))return;
if(res.status!=='success'|| !Array.isArray(res.templates))throw createResultError(res,_b.readFailed);
this.setData({auditFlowTemplates:this.presentAuditFlowTemplates(res.templates),auditTemplateLoadError:''});
}catch(error){
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.templates.read')||(error&&error.silent))return;
const _1w=getErrorText(error,_b.readFailed);
const _23=error&&(error.statusCode===403||error.status==='forbidden'||error.status==='no_permission');
if(_23&&this.data.auditTemplateForm.id)this.startCreateAuditTemplate();
this.setData({auditTemplateLoadError:_1w,...(_23?{auditFlowTemplates:[]}:{})});
if(typeof _22==='string')_0.showModal({title:_22,content:_1w,showCancel:false});
else showShortToast(_1w);
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('auditTemplates',false);
}
},

onAuditTemplateFieldInput(e){
const _18=e.currentTarget.dataset.field;
const _w=e.detail.value;
this.setData({['auditTemplateForm.'+_18]:_w});
},

onAuditTemplateStepField(e){
const _18=e.currentTarget.dataset.field;
const _w=e.detail.value;
this.setData({['auditTemplateStepForm.'+_18]:_w});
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
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _1('unavailable');
const id=e.currentTarget.dataset.id;
const _20=this.data.auditFlowTemplates.find(function(t){return t.id===id;});
if(!_20)return _1('changed');
let _24=this;

let _25=(_20.starterConditions||[]).map(function(c){return _24._auditResolveCondition(c);});
this.setData({
auditTemplateForm:{
id:_20.id,
name:_20.name,
description:_20.description,
starterType:_20.starterType||'conditions',
starterIdentityId:_20.starterIdentityId||'',
starterIdentityName:this._auditIdentityName(_20.starterIdentityId),
starterHrId:_20.starterHrId||'',
starterHrName:this._auditHrName(_20.starterHrId),
starterConditions:_25,
steps:(_20.steps||[]).map(function(s){
return{
name:s.name||'',
conditions:(s.conditions||[]).map(function(c){return _24._auditResolveCondition(c);}),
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
const _26=(step.name||'').trim();
if(!_26){
showShortToast(_6.copy_1376e7cf03);
return;
}
if(!step.conditions|| !step.conditions.length){
showShortToast(_6.copy_b07e47ba3f);
return;
}

const steps=[...this.data.auditTemplateForm.steps];
const _27={
name:_26,
conditions:step.conditions.map(function(c){return Object.assign({},c);}),
actionType:step.actionType||'sign',
allowApproverDesignation:step.allowApproverDesignation===true
};

if(step.editingIndex>=0){
steps[step.editingIndex]=_27;
}else{
steps.push(_27);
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
const _28=cond.conditionType==='submitter'&&cond._draftNature?cond.natureIds:[];
const _29=cond.conditionType==='submitter'&&conditionNature(cond,cond,
savedAuditConditions(this.data.auditFlowTemplates,this.data.auditTemplateForm.id,false),
null,this.data.auditNatureList,_28,_2).choose;
this.setData({
auditStepConditionForm:{
chooseSubmitterNature:!!_29,submitterNatures:_28,
submitterSelection:_28.reduce((map,key)=>{map[key]=true;return map;},{}),
natureIds:cond.natureIds,natureSelection:(cond.natureIds||[]).reduce((_1v,id)=>{_1v[id]=true;return _1v;},{}),legacyNature:cond.natureIds==null,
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
const _2a=conditionType==='submitter'
&&editorNature(this,{...this.data.auditStepConditionForm,conditionType},false).choose;
this.setData({'auditStepConditionForm.conditionType':conditionType,
'auditStepConditionForm.chooseSubmitterNature':!!_2a});
},

onConditionScopeChange(e){
let _18=e.currentTarget.dataset.field;
let _2b=['all','specific','own'];
let scopeLabels=[_6.copy_31d4595959,_6.copy_2aad29e5cf,_6.copy_4b405169cb];
let idx=parseInt(e.detail.value);
this.setData(auditScopePatch(this.data,'auditStepConditionForm',_18,_2b[idx]||'all'));
},

async confirmStepCondition(){
let cond=this.data.auditStepConditionForm;
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _1('unavailable');
const _1e=auditConditionIssue(this,cond);
if(_1e)return showShortToast(_1e);
if(cond.conditionType==='identity_scope'){
if(!await this._confirmAuditNature(cond))return;
if(!this.data.auditStepConditionEditorVisible||this.data.auditStepConditionForm!==cond)return;
}
const _1q=editorNature(this,cond,false);
if(_1q.missing)return showShortToast(this.data.auditTemplateLoadError||_b.resourceUnavailable);
if(_1q.error)return showShortToast(_1q.error);
if(_1q.choose&& !_1q.natureIds)return showShortToast(_4.selectNatureRequired);
let _2c={conditionType:cond.conditionType,natureIds:_1q.natureIds};
if(_1q.choose||_1q.derived)_2c._draftNature=true;

if(cond.conditionType==='person'){
_2c.personHrIds=cond.personHrIds;
_2c.assignmentIds=cond.assignmentIds;
}else if(cond.conditionType==='identity_scope'){

_2c.departmentScope=cond.departmentScope;
_2c.specificDepartmentId=cond.departmentScope==='specific'?cond.specificDepartmentId:'';
if(_2c.specificDepartmentId){
let _2d=_2c.specificDepartmentId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2c._deptNames=_2d.map(function(did){return this._auditDeptName(did);}.bind(this)).filter(Boolean);
_2c._deptName=_2c._deptNames.join('、');
}else{_2c._deptNames=[];_2c._deptName='';}
_2c.workGroupScope=cond.workGroupScope;
_2c.specificWorkGroupId=cond.workGroupScope==='specific'?cond.specificWorkGroupId:'';
if(_2c.specificWorkGroupId){
let _2e=_2c.specificWorkGroupId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2c._wgNames=_2e.map(function(wid){return this._auditWgName(wid);}.bind(this)).filter(Boolean);
_2c._wgName=_2c._wgNames.join('、');
}else{_2c._wgNames=[];_2c._wgName='';}
_2c.identityScope=cond.identityScope;
_2c.specificIdentityId=cond.identityScope==='specific'?cond.specificIdentityId:'';
if(_2c.specificIdentityId){
let _2f=_2c.specificIdentityId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2c._identNames=_2f.map(function(iid){return this._auditIdentityName(iid);}.bind(this)).filter(Boolean);
_2c._identName=_2c._identNames.join('、');
}else{_2c._identNames=[];_2c._identName='';}
}

_2c=this._auditResolveCondition(_2c);
_2c._summary=_2c._approvalView.summary;

let _2g=[...this.data.auditTemplateStepForm.conditions];
if(this.data.auditStepConditionEditingIndex>=0){
_2g[this.data.auditStepConditionEditingIndex]=_2c;
}else{
_2g.push(_2c);
}

this.setData({
'auditTemplateStepForm.conditions':_2g,
auditStepConditionEditorVisible:false
});
},

removeStepCondition(e){
let index=parseInt(e.currentTarget.dataset.index);
let _2g=[...this.data.auditTemplateStepForm.conditions];
_2g.splice(index,1);
this.setData({'auditTemplateStepForm.conditions':_2g});
},


_auditConditionSummary(c){
if(!c)return _2.approverRangeUnavailable;
return this._auditResolveCondition(c)._approvalView.summary;
},

/**
     * Resolve ALL names in a condition from master lists into _d* fields.
     * Handles comma-separated IDs (multi-select).
     * Returns a new object suitable for WXML bubble rendering.
     */
_auditResolveCondition(c){
let r=Object.assign({},c);
const _y= !this.data.authorizationEnforced||this.data.auditTemplateDirectoryReady;
const _2h=_2.approvalDimensionUnavailable;
let _2i=false;
const dimensionNames=(_w,_2j)=>auditIds(_w).map(id=>{
const name=_y&&_2j(id);
if(name)return name;
_2i=true;
return _y?_d.visibilityGroups.unavailableOption:_2h;
});
if(c.conditionType==='person'){
const _1d=_y?this._auditAssignmentOptions():new Map();
const ids=auditIds(c.assignmentIds);

const _x=ids.map(id=>_1d.has(id)?assignmentName(_1d.get(id)):'');
r._assignmentNames=_x.filter(Boolean);
r._personNames=_x.map(name=>name||_d.unavailableAssignment);
if(!ids.length&&auditIds(c.personHrIds).length)r._personNames.push(_2h);
r.assignmentNames=r._personNames.join('、');
r.personHrNames=r.assignmentNames;
}else{
r._deptNames=c.departmentScope==='specific'
?dimensionNames(c.specificDepartmentId,id=>this._auditDeptName(id)):[];
r._deptName=r._deptNames.join('、');
r._natureLabels=[];
if(r.natureIds!=null){
const _1l=new Map((this.data.auditNatureList||[]).map(item=>[item.id,item.name]));
const ids=Array.isArray(r.natureIds)?r.natureIds:[];
_2i=_2i|| !_y|| !ids.length||ids.some(id=> !_1l.get(id));
r._natureLabels=ids.length?ids.map(id=>_y&&_1l.get(id)||_2h):[_2h];
}

r._groupRows=[];
r._wgNames=[];
if(c.workGroupScope==='specific'&&c.specificWorkGroupId){
const _17=new Map((this.data.workGroupList||[]).map(item=>[String(item.id),item]));
r._groupRows=auditIds(c.specificWorkGroupId).map(id=>{
const group=_y&&_17.get(id);
if(!group)return{name:_y?_d.visibilityGroups.unavailableOption:_2h,departmentName:''};
if(group.name)r._wgNames.push(group.name);
return{
name:group.name||_2h,
departmentName:this._auditDeptName(group.departmentId)||group.departmentName
||_3.dimensionLabel(_3.fieldLabels.departmentId,_3.permissionUnavailable)
};
});
}
r._wgName=r._wgNames.join('、');
r._identNames=c.identityScope==='specific'
?dimensionNames(c.specificIdentityId,id=>this._auditIdentityName(id)):[];
r._identName=r._identNames.join('、');
}
const countIds=_w=>String(_w||'').split(',').map(_w=>_w.trim()).filter(Boolean).length;
const _2k={conditionType:r.conditionType,personKind:r.assignmentIds?'assignment':'person',personNames:r._assignmentNames||[],
natureIds:r.natureIds,natureNames:r._natureLabels||[],
departmentScope:r.departmentScope,departmentNames:r._deptNames||[],
identityScope:r.identityScope,identityNames:r._identNames||[],
workGroupScope:r.workGroupScope,workGroupNames:r._wgNames||[]};
_2k.unresolved=r.conditionType==='person'? !countIds(r.assignmentIds)||_2k.personNames.length!==countIds(r.assignmentIds)
:[['department','specificDepartmentId'],['identity','specificIdentityId'],['workGroup','specificWorkGroupId']].some(([key,idKey])=>
r[key+'Scope']==='specific'&&(!countIds(r[idKey])||_2k[key+'Names'].length!==countIds(r[idKey])));
if(r.conditionType==='identity_scope'){

const _2b=[r.departmentScope,r.workGroupScope,r.identityScope];
r._directoryUnavailable= !_y&& !_2b.includes('own')
&&(_2b.includes('specific')||r.natureIds!=null);
if(_2i)_2k.unresolved=true;

_2k.workGroupNames=r._groupRows.map(group=>group.departmentName
?group.name+'（'+group.departmentName+'）':group.name);
}
r._fact=_2k;
r._approvalView=buildConditions({conditionFacts:[_2k]},_2);
r._starterView=buildStarterConditions({conditionFacts:[_2k]},_2,true);
return r;
},

openStepConditionPicker(e){
this._openAuditConditionPicker(e,'step');
},

openStarterConditionPicker(e){
this._openAuditConditionPicker(e,'starter');
},

_openAuditConditionPicker(e,owner){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _1('unavailable');
const{target,title}=e.currentTarget.dataset;
const _1a=owner==='starter'?this.data.auditStarterConditionForm:this.data.auditStepConditionForm;
if(target==='personHrIds'){
const _t=this._auditAssignmentOptions();
const _1f=auditIds(_1a.assignmentIds);
const _1i=_1f.filter(id=> !_t.has(id));
const _z=[..._t.values()];
for(const id of _1i){
_z.push({assignmentId:id,name:_d.unavailableAssignment});
}
this.setData({
auditPickerRevision:this.data.auditPickerRevision+1,
_auditConditionTarget:owner,
auditAssignmentPickerOptions:_z,
auditAssignmentPickerValue:_1f,
auditAssignmentPickerHint:_1i.length||(!_1f.length&&_1a.personHrIds)
?_d.unavailableAssignmentHelp:'',
auditAssignmentPickerVisible:true
});
return;
}

let _2l;
const _2m=[];
if(target==='specificDepartmentId'){
_2l=this.data.departmentList||[];
}else if(target==='specificIdentityId'){
const _1l=new Set(_1a.natureIds||[]);
if(!_1l.size)return showShortToast(_4.selectNatureRequired);
_2l=(this.data.identityList||[]).filter(item=>(item.natureIds||[]).some(id=>_1l.has(id)));
}else if(target==='specificWorkGroupId'){
const _1e=auditDepartmentIssue(this.data,_1a);
if(_1e)return showShortToast(_1e);
const _13=_1a.departmentScope==='specific'?auditIds(_1a.specificDepartmentId):[];
const _2n=new Set(_13);
_2l=auditGroupOptions(this.data).filter(item=> !_2n.size||_2n.has(item.deptId));
const _2o=new Map();
if(_2n.size){
const _x=new Map(this.data.departmentList.map(item=>[String(item.id),item.name]));
for(const id of _13)_2o.set(id,_x.get(id));
}else{
for(const item of _2l)_2o.set(item.deptId,item.departmentName);
}
if(_2o.size)_2m.push({
key:'deptId',label:_d.participantScope.department,
options:Array.from(_2o,([id,name])=>({id,name})),
showCounts:!!_2n.size,
...(_2n.size===1?{defaultId:_13[0]}:{})
});
}else{
return _1('changed');
}

const _1f=auditIds(_1a[target]);
const _z=target==='specificWorkGroupId'?_2l:_2l.map(item=>({
id:String(item.id),name:item.name,extra:item.extra||item.description||''
}));
const _1d=new Set(_z.map(item=>item.id));
for(const id of _1f){
if(!_1d.has(id))_z.push({id,name:_d.visibilityGroups.unavailableOption,removeOnly:true});
}
this.setData({
auditPickerRevision:this.data.auditPickerRevision+1,
_auditConditionTarget:owner,
auditMultiPickerTarget:target,
auditMultiPickerTitle:title||_6.copy_c47f370afa,
auditMultiPickerItems:_z,
auditMultiPickerValue:_1f,
auditMultiPickerFilters:_2m,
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
if(!this.data.auditAssignmentPickerVisible||(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady))return _1('unavailable');
if(!e.detail|| !Array.isArray(e.detail.keys))return _1('changed');
const ids=[...new Set(e.detail.keys)];
const _t=this._auditAssignmentOptions();
const _1f=ids.map(id=>_t.get(id));
if(_1f.some(item=> !item))return showShortToast(_d.participantScope.unavailable);
const _11=this.data._auditConditionTarget==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const _x=_1f.map(assignmentName).join('、');
this.setData({
[_11+'.assignmentIds']:ids.join(','),
[_11+'.personHrIds']:[...new Set(_1f.map(item=>item.hrId))].join(','),
[_11+'.assignmentRows']:assignmentRows(ids,_t),
[_11+'.assignmentNames']:_x,
[_11+'.personHrNames']:_x,
...closeAuditChildren(this.data)
});
},

closeAuditMultiPicker(e){
if(expiredAuditPicker(this.data,e))return;
this.setData(closeAuditChildren(this.data));
},

confirmAuditMultiPicker(e){
if(expiredAuditPicker(this.data,e))return;
if(!this.data.auditMultiPickerVisible||(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady))return _1('unavailable');
const target=this.data.auditMultiPickerTarget;
if(!e.detail|| !Array.isArray(e.detail.ids))return _1('changed');
const _1f=new Set(e.detail.ids);
if(!_1f.size&&target==='specificIdentityId')return showShortToast(_6.copy_4c3b518dca);
const _2l=new Map(this.data.auditMultiPickerItems.filter(item=> !item.removeOnly).map(item=>[item.id,item]));
const ids=[..._1f];
if(ids.some(id=> !_2l.has(id)))return showShortToast(_d.participantScope.unavailable);
const _11=this.data._auditConditionTarget==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const _1a=this.data[_11];
const _2p={};
if(target==='specificWorkGroupId'){
const _1e=ids.length&&auditGroupIssue(this.data,{..._1a,workGroupScope:'specific',specificWorkGroupId:ids.join(',')});
if(_1e)return showShortToast(_1e);
_2p[_11+'.selectedGroups']=ids.map(id=>_2l.get(id));
}else if(target==='specificDepartmentId'){
Object.assign(_2p,auditDepartmentGroupPatch(this.data,_11,ids));
}
this.setData({
[_11+'.'+target]:ids.join(','),
..._2p,
[_11+'.'+target.replace(/Id(s?)$/,'Name$1')]:ids.map(id=>_2l.get(id).name).join('、'),
...closeAuditChildren(this.data)
});
},


onStepConditionFieldClear(e){
let _18=e.currentTarget.dataset.field;
let _2q={};
_2q['auditStepConditionForm.'+_18]='';
if(_18==='specificDepartmentId'){
Object.assign(_2q,auditDepartmentGroupPatch(this.data,'auditStepConditionForm',[]));
}
if(_18==='specificWorkGroupId')_2q['auditStepConditionForm.selectedGroups']=[];
_2q['auditStepConditionForm.'+_18.replace(/Id(s?)$/,'Name$1')]='';
if(_18==='personHrIds'){
_2q['auditStepConditionForm.assignmentIds']='';
_2q['auditStepConditionForm.assignmentNames']='';
_2q['auditStepConditionForm.assignmentRows']=[];
}
this.setData(_2q);
},


_scopeLabel(_19){
if(_19==='all')return _6.copy_31d4595959;
if(_19==='own')return _6.copy_4b405169cb;
if(_19==='specific')return _6.copy_2aad29e5cf;
return _6.copy_31d4595959;
},





openStarterConditionEditor(e){
let index=e&&e.currentTarget?parseInt(e.currentTarget.dataset.index):-1;
if(index>=0&&this.data.auditTemplateForm.starterConditions[index]){
let c=this.data.auditTemplateForm.starterConditions[index];
this.setData({
auditStarterConditionForm:{
natureIds:c.natureIds,natureSelection:(c.natureIds||[]).reduce((_1v,id)=>{_1v[id]=true;return _1v;},{}),legacyNature:c.natureIds==null,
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
let _18=e.currentTarget.dataset.field;
let _2b=['all','specific'];// starter has no 'own' — starter IS the submitter
let idx=parseInt(e.detail.value);
this.setData(auditScopePatch(this.data,'auditStarterConditionForm',_18,_2b[idx]||'all'));
},

async confirmStarterCondition(){
let cond=this.data.auditStarterConditionForm;
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _1('unavailable');
const _1e=auditConditionIssue(this,cond,null,true);
if(_1e)return showShortToast(_1e);
if(cond.conditionType==='identity_scope'){
if(!await this._confirmAuditNature(cond))return;
if(!this.data.auditStarterConditionEditorVisible||this.data.auditStarterConditionForm!==cond)return;
}
const _1q=editorNature(this,cond,true);
if(_1q.missing)return showShortToast(this.data.auditTemplateLoadError||_b.resourceUnavailable);
if(_1q.error)return showShortToast(_1q.error);
let _2c={conditionType:cond.conditionType,natureIds:_1q.natureIds};
if(_1q.derived)_2c._draftNature=true;

if(cond.conditionType==='person'){
_2c.personHrIds=cond.personHrIds;
_2c.assignmentIds=cond.assignmentIds;
}else{
_2c.departmentScope=cond.departmentScope;
_2c.specificDepartmentId=cond.departmentScope==='specific'?cond.specificDepartmentId:'';
if(_2c.specificDepartmentId){
let _2d=_2c.specificDepartmentId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2c._deptNames=_2d.map(function(did){return this._auditDeptName(did);}.bind(this)).filter(Boolean);
_2c._deptName=_2c._deptNames.join('、');
}else{_2c._deptNames=[];_2c._deptName='';}
_2c.workGroupScope=cond.workGroupScope;
_2c.specificWorkGroupId=cond.workGroupScope==='specific'?cond.specificWorkGroupId:'';
if(_2c.specificWorkGroupId){
let _2e=_2c.specificWorkGroupId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2c._wgNames=_2e.map(function(wid){return this._auditWgName(wid);}.bind(this)).filter(Boolean);
_2c._wgName=_2c._wgNames.join('、');
}else{_2c._wgNames=[];_2c._wgName='';}
_2c.identityScope=cond.identityScope;
_2c.specificIdentityId=cond.identityScope==='specific'?cond.specificIdentityId:'';
if(_2c.specificIdentityId){
let _2f=_2c.specificIdentityId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2c._identNames=_2f.map(function(iid){return this._auditIdentityName(iid);}.bind(this)).filter(Boolean);
_2c._identName=_2c._identNames.join('、');
}else{_2c._identNames=[];_2c._identName='';}
}

let _2g=[...this.data.auditTemplateForm.starterConditions];
if(this.data.auditStarterConditionEditingIndex>=0){
_2g[this.data.auditStarterConditionEditingIndex]=this._auditResolveCondition(_2c);
}else{
_2g.push(this._auditResolveCondition(_2c));
}
this.setData({
'auditTemplateForm.starterConditions':_2g,
auditStarterConditionEditorVisible:false
});
},

removeStarterCondition(e){
let index=parseInt(e.currentTarget.dataset.index);
let _2g=[...this.data.auditTemplateForm.starterConditions];
_2g.splice(index,1);
this.setData({'auditTemplateForm.starterConditions':_2g});
},


onStarterConditionFieldClear(e){
let _18=e.currentTarget.dataset.field;
let _2q={};
_2q['auditStarterConditionForm.'+_18]='';
if(_18==='specificDepartmentId'){
Object.assign(_2q,auditDepartmentGroupPatch(this.data,'auditStarterConditionForm',[]));
}
if(_18==='specificWorkGroupId')_2q['auditStarterConditionForm.selectedGroups']=[];
_2q['auditStarterConditionForm.'+_18.replace(/Id(s?)$/,'Name$1')]='';
if(_18==='personHrIds'){
_2q['auditStarterConditionForm.assignmentIds']='';
_2q['auditStarterConditionForm.assignmentNames']='';
_2q['auditStarterConditionForm.assignmentRows']=[];
}
this.setData(_2q);
},


_auditStarterSummary(){
let _2r=this.data.auditTemplateForm.starterConditions;
if(!_2r|| !_2r.length)return _6.copy_44ce43b050;
return buildStarterConditions({conditionFacts:_2r.map(c=>this._auditResolveCondition(c)._fact)},_2,true).summary;
},

async saveAuditFlowTemplate(){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _1('unavailable');
const _1a=this.data.auditTemplateForm;
if(!_1a.name){showShortToast(_6.copy_cf05c2ba56);return;}
if(!_1a.steps.length){showShortToast(_6.copy_6dc1d42f93);return;}

for(let i=0;i<_1a.steps.length;i++){
if(!_1a.steps[i].conditions|| !_1a.steps[i].conditions.length){
showShortToast(_6.stepConditionRequired(i+1));
return;
}
}

const _2g=(_1a.starterConditions||[]).slice();
const _2s=_2g.length;
for(const step of _1a.steps)_2g.push(...step.conditions);
const _t=_2g.some(cond=>cond.conditionType==='person')?this._auditAssignmentOptions():null;
for(const[index,cond]of _2g.entries()){
if(cond.conditionType==='identity_scope'&&Array.isArray(cond.natureIds)&& !cond.natureIds.length){
return showShortToast(_4.selectNatureRequired);
}
const _1e=auditConditionIssue(this,cond,_t,index<_2s);
if(_1e)return showShortToast(_1e);
if(cond.conditionType==='person'&&(cond.natureIds||[]).length){
const _1o=savedAuditConditions(this.data.auditFlowTemplates,_1a.id,index<_2s);
const _2t=conditionNature(cond,{...cond,_draftNature:false},_1o,_t,
this.data.auditNatureList,null,_2);
if(_2t.missing)return showShortToast(this.data.auditTemplateLoadError||_b.resourceUnavailable);
if(_2t.error)return showShortToast(_2t.error);
}
}

this.setLoading('saveAuditTemplate',true);
try{
let _2u=_1a.steps.map(function(s){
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

let _2v=(_1a.starterConditions||[]).map(function(c){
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
id:_1a.id,
name:_1a.name,
description:_1a.description,
starterType:_1a.starterType,
starterIdentityId:_1a.starterIdentityId,
starterHrId:_1a.starterHrId,
starterConditions:_2v,
steps:_2u
});
if(res.status==='success'){
this.startCreateAuditTemplate();
await this.loadAuditFlowTemplates(_1a.id?_6.copy_c0182529aa:_6.copy_e06667ae8f);
}else{
showShortToast(res.message||_6.copy_215e3c57da);
}
}catch(e){
showShortToast(getErrorText(e,_6.copy_215e3c57da));
}finally{
this.setLoading('saveAuditTemplate',false);
}
},

async deleteAuditFlowTemplate(e){
const id=e.currentTarget.dataset.id;
const _24=this;
_0.showModal({
title:_6.copy_7f31eec657,
content:_6.copy_e32406217a,
success:async function(_2w){
if(!_2w.confirm)return;
try{
const res=await _24.callCloud('deleteAuditFlowTemplate',{id:id});
if(res.status==='success'){
await _24.loadAuditFlowTemplates(_6.copy_efc8493bdc);
}else{
showShortToast(res.message||_6.copy_076bb5d383);
}
}catch(e){
showShortToast(getErrorText(e,_6.copy_076bb5d383));
}
}
});
},


toggleAuditTemplateExpand(e){
let id=e.currentTarget.dataset.id;
let _1s=this.data.auditExpandedTemplateId;
this.setData({auditExpandedTemplateId:_1s===id?'':id});
},





async loadStamps(_22){
const _v=_8.beginRequest(this,'auditStamps');
if(!canReadAuditList(this.data,'audit.stamps.read'))return clearDeniedStamps(this,_22);
this.setLoading('auditStamps',true);
try{
const res=await this.callCloud('listStamps',{});
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.stamps.read'))return;
if(res.status==='success'&&Array.isArray(res.stamps)){
this.setData({stamps:res.stamps.map(_2x=>Object.assign({},_2x,{
hasAssignedPeople:Array.isArray(_2x.assignedPeople),
assignedPeopleRows:(_2x.assignedPeople||[]).map(person=>({
name:person.name,assignmentId:person.assignmentId,
positionNotice:person.available===false?[person.assignmentLabel,_a.inactive].filter(Boolean).join(' · '):'',
positions:[{label:person.assignmentLabel}]
})),
authorizationText:Array.isArray(_2x.assignedPeople)?_a.count(_2x.assignedPeople.filter(person=>person.available).length):''
})),stampLoadError:''});
}else{
throw createResultError(res,_a.loadingFailed);
}
}catch(e){
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.stamps.read')||(e&&e.silent))return;
if(auditReadDenied(e))return clearDeniedStamps(this,_22);
const stampLoadError=getErrorText(e,_a.loadingFailed);
this.setData({stampLoadError});
if(typeof _22==='string')_0.showModal({title:_22,content:stampLoadError,showCancel:false});
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('auditStamps',false);
}
},

startCreateStamp(){
this._stampFileOwner=null;
this._stampImageData='';
this.setData({stampImageReading:false,stampForm:{id:'',name:'',imageData:''},stampFormError:'',stampImagePreview:''});
},

editStamp(e){
const id=e.currentTarget.dataset.id;
const _2x=this.data.stamps.find(function(s){return s.id===id;});
if(!_2x)return;
this._stampFileOwner=null;
this._stampImageData=_2x.imageData||'';
this.setData({stampImageReading:false,stampForm:{id:_2x.id,name:_2x.name,imageData:''},stampFormError:'',stampImagePreview:_2x.imageData||''});
},

onStampFieldInput(e){
const _18=e.currentTarget.dataset.field;
this.setData({['stampForm.'+_18]:e.detail.value});
},

chooseStampImage(){
if(this.data.stampImageReading||(this.data.loadingMap&&this.data.loadingMap.saveStamp))return;
const _1s=fileSelection(this,'_stampFileOwner');
inputFile({type:'image',
count:1,

sizeType:['original'],
sourceType:['album','camera'],
success:(res)=>{
if(!_1s())return;
const _2y=res.tempFilePaths&&res.tempFilePaths[0];
if(!_2y)return;

const _2z=res.tempFiles&&res.tempFiles[0];
const _30=_2z?Number(_2z.size):0;
if(_30>MAX_STAMP_IMAGE_BYTES){
this.showStampImageError('too_large');
return;
}
this.setData({stampImageReading:true,stampFormError:''});
this.readStampImage(_2y,true,_1s);
}
});
},


readStampImage(_2y,_31,_1s){
const fail=()=>{if(_1s())this.showStampImageError('read_failed');};
const _z={
filePath:_2y,
encoding:'base64',
success:(_32)=>{
if(!_1s())return;
if(!_32|| !_32.data)return fail();
const _33=buildImageDataUrl(_32.data,{maxBytes:MAX_STAMP_IMAGE_BYTES});
if(_33.ok){

this._stampImageData=_33.dataUrl;
this.setData({stampImagePreview:_2y,stampFormError:'',stampImageReading:false});
return;
}
if(_33.reason==='too_large'){
this.showStampImageError('too_large');
return;
}

if(_31&&typeof wx.compressImage==='function'){
this.convertStampImage(_2y,_1s);
return;
}
this.showStampImageError('unsupported');
},
fail
};
try{wx.getFileSystemManager().readFile(_z);}catch(_){fail();}
},

convertStampImage(_2y,_1s){
const fail=()=>{if(_1s())this.showStampImageError('unsupported');};
const _z={
src:_2y,
quality:92,
success:(res)=>{
if(!_1s())return;
const _34=res&&res.tempFilePath;
if(!_34){
this.showStampImageError('unsupported');
return;
}
this.readStampImage(_34,false,_1s);
},
fail
};
try{wx.compressImage(_z);}catch(_){fail();}
},

showStampImageError(_35){
if(_35==='too_large'){
showShortToast(_a.imageTooLargeToast);
this.setData({stampFormError:_a.imageTooLarge,stampImageReading:false});
return;
}
if(_35==='read_failed'){
showShortToast(_a.imageReadFailedToast);
this.setData({stampFormError:_a.imageReadFailed,stampImageReading:false});
return;
}
showShortToast(_a.imageUnsupportedToast);
this.setData({stampFormError:_a.imageUnsupported,stampImageReading:false});
},

async saveStamp(){
if(this.data.loadingMap.saveStamp||this.data.stampImageReading)return;
const _1a=this.data.stampForm;
if(this.data.authorizationEnforced&& !this.data.actionCapabilities[_1a.id?'audit.stamps.update':'audit.stamps.create']){
return _1('forbidden');
}
if(_1a.id&&this.data.stampLoadError)return _1('unavailable');
const _v=_8.beginRequest(this,'auditStampSave');
const imageData=this._stampImageData||'';
if(!_1a.name){showShortToast(_6.copy_76f2662073);return;}
if(!imageData){showShortToast(_6.copy_9cf20101c9);return;}

this.setLoading('saveStamp',true);
try{
const res=await this.callCloud('saveStamp',{
id:_1a.id,
name:_1a.name,
imageData
});
if(!_8.isRequestCurrent(this,_v))return;
if(res.status==='success'){
this.startCreateStamp();
const title=_1a.id?_6.copy_161855b67c:_6.copy_8e51c9c0df;
if(!canReadAuditList(this.data,'audit.stamps.read'))return showShortToast(title,'success');
await this.loadStamps(title);
if(!_8.isRequestCurrent(this,_v)||this.data.stampLoadError)return;
if(!_1a.id&&res.id&&this.canEditStampGrants(this.data.stamps.find(_2x=>_2x.id===res.id))){
this.openStampGrants({currentTarget:{dataset:{id:res.id}}});
}
}else{
showShortToast(res.message||_6.copy_215e3c57da);
}
}catch(e){
if(!_8.isRequestCurrent(this,_v))return;
showShortToast(getErrorText(e,_6.copy_215e3c57da));
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('saveStamp',false);
}
},

async deleteStamp(e){
const id=e.currentTarget.dataset.id;
const _24=this;
_0.showModal({
title:_6.copy_7f31eec657,
content:_6.copy_22a8323f15,
success:async function(_2w){
if(!_2w.confirm)return;
try{
const res=await _24.callCloud('deleteStamp',{id:id});
if(res.status==='success'){
await _24.loadStamps(_6.copy_a5d4679cf0);
}else{
showShortToast(res.message||_6.copy_076bb5d383);
}
}catch(e){
showShortToast(getErrorText(e,_6.copy_076bb5d383));
}
}
});
},





async deleteAuditSubmission(e){
if(this.data.deletingAuditSubmission)return;
if(!this.data.canDeleteAuditSubmissions)return _1('forbidden');
const id=e.currentTarget.dataset.id;
const _v=_8.beginRequest(this,'deleteAuditSubmission');
this.setData({deletingAuditSubmission:id});
try{
const _36=await this.callCloud('previewAuditSubmissionDeletion',{id});
if(!_8.isRequestCurrent(this,_v))return;
if(_36.status!=='success')throw createResultError(_36,governanceCopy.failed);
const _37=await new Promise(resolve=>_0.showModal({title:governanceCopy.deleteTitle,
content:governanceCopy.deleteBody.replace('{0}',_36.record.title),
confirmText:governanceCopy.deleteConfirm,cancelText:governanceCopy.cancel,
success:resolve,fail:()=>resolve({confirm:false})}));
if(!_37.confirm|| !_8.isRequestCurrent(this,_v))return;
const _1v=await this.callCloud('deleteAuditSubmission',{id,revision:_36.record.revision});
if(!_8.isRequestCurrent(this,_v))return;
if(_1v.status!=='success')throw createResultError(_1v,governanceCopy.failed);
this.setData({auditSubmissions:this.data.auditSubmissions.filter(item=>item.id!==id)});
_9.emit('approval:done',{submissionId:id,deleted:true});
if(_1v.cleanupPending)_0.showModal({title:governanceCopy.deleted,content:governanceCopy.cleanupPending,showCancel:false});
await this.loadAuditSubmissions();
}catch(error){
if(_8.isRequestCurrent(this,_v)&& !error.silent){
_0.showModal({title:governanceCopy.deleteTitle,content:getErrorText(error,governanceCopy.failed),showCancel:false});
}
}finally{
if(_8.isRequestCurrent(this,_v))this.setData({deletingAuditSubmission:''});
}
},

async loadAuditSubmissions(_38){
const _v=_8.beginRequest(this,'auditSubmissions');
const _u=typeof _38==='string';
if(!canReadAuditList(this.data,'audit.submissions.read'))return clearDeniedSubmissions(this,_u);
this.setLoading('auditSubmissions',true);
try{
const status=_u?_38:this.data.auditSubmissionFilters.status||'';
const res=await this.callCloud('listAllAuditSubmissions',{
status,
limit:50,
offset:0
});
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.submissions.read'))return;
if(res.status!=='success'|| !Array.isArray(res.submissions))throw createResultError(res,_b.readFailed);
this.setData({auditSubmissionFilters:{status},auditSubmissions:res.submissions.map((item)=>Object.assign({},item,{
createdAtText:formatAuditTime(item.createdAt,item.createdAtReviewStatus)
}))});
}catch(e){
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.submissions.read')||(e&&e.silent))return;
if(auditReadDenied(e))return clearDeniedSubmissions(this,_u);
this.setData({auditSubmissions:[]});
showShortToast(getErrorText(e,_b.readFailed));
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('auditSubmissions',false);
}
},

onAuditSubmissionStatusFilter(e){
const _39=['','draft','pending','in_progress','rejected','approved','withdrawn'];
const idx=parseInt(e.detail.value);
return this.loadAuditSubmissions(_39[idx]||'');
},

async viewAuditProgress(e){
if(!canReadAuditList(this.data,'audit.submissions.read'))return _1('forbidden');
const _3a=e.currentTarget.dataset.id;
const _v=_8.beginRequest(this,'auditProgress');
this.setLoading('auditProgress',true);
try{
const res=await this.callCloud('getAuditProgress',{submissionId:_3a});
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.submissions.read'))return;
if(res.status==='success'){
this.setData({
auditSubmissionDetail:{...res,flowTimeline:buildAuditProgress(res)},
auditSubmissionDetailVisible:true
});
}else{
showShortToast(res.message||_6.copy_e52119b17e);
}
}catch(e){
if(!_8.isRequestCurrent(this,_v)|| !canReadAuditList(this.data,'audit.submissions.read')||(e&&e.silent))return;
showShortToast(getErrorText(e,_6.copy_e52119b17e));
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('auditProgress',false);
}
},

previewAuditFile(e){
const _3b=e.currentTarget.dataset.fileId;
const _3c=e.currentTarget.dataset.fileName||'';
if(!_3b)return;
openAuditFile({fileId:_3b,fileName:_3c});
},

closeAuditSubmissionDetail(){
this.setData({auditSubmissionDetailVisible:false});
},





async loadVerificationPermissions(_22){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.read']){
this.setData({verificationPermissions:[]});
return;
}
const _v=_8.beginRequest(this,'auditVerification');
this.setLoading('auditVerification',true);
try{
const res=await this.callCloud('listVerificationPermissions',{});
if(!_8.isRequestCurrent(this,_v))return;
if(res.status!=='success'|| !Array.isArray(res.permissions))throw createResultError(res,_b.readFailed);
this.setData({verificationPermissions:res.permissions});
}catch(e){
if(!_8.isRequestCurrent(this,_v)||(e&&e.silent))return;
this.setData({verificationPermissions:[]});
const _1w=getErrorText(e,_b.readFailed);
if(typeof _22==='string')_0.showModal({title:_22,content:_1w,showCancel:false});
else showShortToast(_1w);
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('auditVerification',false);
}
},

onVerificationGrantHrInput(e){
this.setData({verificationGrantHrId:e.detail.value});
},

async grantVerificationPermission(){
if(this.data.authorizationEnforced)return _1('forbidden');
const hrId=this.data.verificationGrantHrId;
if(!hrId){showShortToast(_6.verificationGranteeRequired);return;}
try{
const res=await this.callCloud('saveVerificationPermission',{
granteeHrId:hrId,
action:'grant'
});
if(res.status==='success'){
this.setData({verificationGrantHrId:'',verificationGrantHrName:''});
await this.loadVerificationPermissions(_6.copy_31f5d1514b);
}else{
showShortToast(res.message||_6.copy_5a0e81ddd2);
}
}catch(e){
showShortToast(getErrorText(e,_6.copy_5a0e81ddd2));
}
},

async revokeVerificationPermission(e){
if(this.data.authorizationEnforced)return _1('forbidden');
const hrId=e.currentTarget.dataset.hrId;
const _24=this;
_0.showModal({
title:_6.copy_d6c748ac95,
content:_6.copy_c73a8aa49d,
success:async function(_2w){
if(!_2w.confirm)return;
if(_24.data.authorizationEnforced)return _1('forbidden');
try{
const res=await _24.callCloud('saveVerificationPermission',{
granteeHrId:hrId,
action:'revoke'
});
if(res.status==='success'){
await _24.loadVerificationPermissions(_6.copy_c2eabcfd63);
}else{
showShortToast(res.message||_6.copy_8351ecc192);
}
}catch(e){
showShortToast(getErrorText(e,_6.copy_8351ecc192));
}
}
});
},

onVerificationInputNumber(e){
const verificationInputNumber=e.detail.value;
if(verificationInputNumber===this.data.verificationInputNumber)return;
_8.beginRequest(this,'auditVerificationChain');
this.setData({verificationInputNumber,verificationResult:null,'loadingMap.verifyChain':false});
},

onVerificationInputId(e){
this.setData({verificationInputId:e.detail.value});
},

chooseVerifyFile(){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return _1('forbidden');
if(this.data.verificationFileReading)return;
const _1s=fileSelection(this,'_verifyFileOwner');
inputFile({
count:1,
type:'all',
success:res=>{
if(!_1s())return;
const _3d=res.tempFiles&&res.tempFiles[0];
if(!_3d)return;
const _3e=_3d.size>10*1024*1024;
_8.beginRequest(this,'auditVerificationChain');
this._verificationFileBase64='';
this.setData({verificationFilePath:'',verificationFileName:'',verificationFileSize:0,verificationResult:null,
verificationFileReading:!_3e,'loadingMap.verifyChain':false});
if(_3e)return showShortToast(require('../../../../../locales/zh-CN/signingEvidence').fileTooLarge);
const fail=()=>{
if(!_1s())return;
this.setData({verificationFileReading:false});
showShortToast(_6.copy_03d69a9d28);
};
try{
wx.getFileSystemManager().readFile({
filePath:_3d.path,
encoding:'base64',
success:_1v=>{
if(!_1s())return;
if(!_1v||typeof _1v.data!=='string'|| !_1v.data)return fail();
this._verificationFileBase64=_1v.data;
this.setData({verificationFilePath:_3d.path,verificationFileName:_3d.name,
verificationFileSize:_3d.size,verificationFileReading:false});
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
_8.beginRequest(this,'auditVerificationChain');
this.setData({verificationMode,verificationResult:null,verificationFileReading:false,'loadingMap.verifyChain':false});
},

async verifySubmissionChain(){
if(this.data.verificationFileReading||this.data.loadingMap.verifyChain)return;
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return _1('forbidden');
const _v=_8.beginRequest(this,'auditVerificationChain');
const _3f={};
const _3g=this.data.verificationMode||'number';

if(_3g==='number'){
const _3h=this.data.verificationInputNumber;
if(!_3h){showShortToast(_6.copy_93eb240494);return;}
_3f.submissionNumber=_3h;
}else if(_3g==='file'){
const _3i=this._verificationFileBase64;
if(!_3i){showShortToast(_6.copy_cbf65b3559);return;}
_3f.fileBase64=_3i;
}

this.setData({verificationResult:null,'loadingMap.verifyChain':true});
try{
const res=await this.callCloud('verifySignatureChain',_3f);
if(!_8.isRequestCurrent(this,_v))return;
if(res.status==='success'){
this.setData({verificationResult:presentVerificationResponse(res)});
}else{
showShortToast(res.message||_6.copy_b791913c7a);
}
}catch(e){
if(!_8.isRequestCurrent(this,_v))return;
showShortToast(getErrorText(e,_6.copy_b791913c7a));
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('verifyChain',false);
}
},

async selectVerificationMatch(e){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return _1('forbidden');
if(this.data.verificationFileReading||this.data.loadingMap.verifyChain)return;
const _3a=e.detail&&e.detail.submissionId
?e.detail.submissionId
:e.currentTarget.dataset.submissionId;
const _3f=buildMatchVerificationParams(this.data.verificationResult,_3a,this.data.verificationMode==='file'?this._verificationFileBase64:'');
if(!_3f||_3f.submissionId===String(this.data.verificationResult&&this.data.verificationResult.submissionId||''))return;
const _v=_8.beginRequest(this,'auditVerificationChain');
this.setLoading('verifyChain',true);
try{
const res=await this.callCloud('verifySignatureChain',_3f);
if(!_8.isRequestCurrent(this,_v))return;
if(res.status==='success'){
this.setData({verificationResult:presentVerificationResponse(res)});
}else{
if(res.status==='forbidden')this.setData({verificationResult:null});
showShortToast(res.message||_6.copy_b791913c7a);
}
}catch(error){
if(!_8.isRequestCurrent(this,_v))return;
if(error&&(error.status==='forbidden'||error.statusCode===403))this.setData({verificationResult:null});
showShortToast(getErrorText(error,_6.copy_b791913c7a));
}finally{
if(_8.isRequestCurrent(this,_v))this.setLoading('verifyChain',false);
}
},





async openAuditPersonnelPicker(e){
const target=e.currentTarget.dataset.target;
const _3j=e.currentTarget.dataset.label||_6.copy_f262abee38;
let _3k=this._hrList||[];
if(target==='grantHrId'){
if(this.data.authorizationEnforced)return _1('forbidden');
if(this.data.loadingMap.auditVerificationCandidates)return;
this.setLoading('auditVerificationCandidates',true);
try{
const _1v=await this.callCloud('listAuditVerificationCandidates',{});
if(this.data.authorizationEnforced)return _1('forbidden');
if(_1v.status!=='success')throw createResultError(_1v,_6.copy_b791913c7a);
_3k=_1v.candidates||[];
}catch(error){
if(!error.silent)showShortToast(getErrorText(error,_6.copy_b791913c7a));
return;
}finally{
this.setLoading('auditVerificationCandidates',false);
}
}
this._auditPersonnelSource=_3k;


let _3l='';
if(target==='starterHrId')_3l=this.data.auditTemplateForm.starterHrId;
else if(target==='stepHrId')_3l=this.data.auditTemplateStepForm.approverHrId;
else if(target==='grantHrId')_3l=this.data.verificationGrantHrId;

this.setData({
auditPersonnelPickerVisible:true,
auditPersonnelPickerTarget:target,
auditPersonnelPickerLabel:_3j,
auditPersonnelPickerSelectedId:String(_3l||''),
auditPersonnelPickerValue:_3l
?_3k.filter(function(item){return String(item.id)===String(_3l);})
:[],
auditPersonnelPickerOptions:_3k
});
},

closeAuditPersonnelPicker(){
this._auditPersonnelSource=[];
this.setData({auditPersonnelPickerVisible:false,auditPersonnelPickerOptions:[],auditPersonnelPickerValue:[]});
},

confirmSharedAuditPersonnelPicker(e){
const _3m=e.detail&&Array.isArray(e.detail.keys)?e.detail.keys:[];
const _2l=e.detail&&Array.isArray(e.detail.items)?e.detail.items:[];
const _1f=_2l[0]||{};
this.setData({auditPersonnelPickerSelectedId:_1f.hrId||_1f.id||_3m[0]||''},()=>this.confirmAuditPersonnelPicker());
},

confirmAuditPersonnelPicker(){
let _3l=this.data.auditPersonnelPickerSelectedId;
if(!_3l){
showShortToast(_6.copy_e0922834ac);
return;
}

let _3n=this._auditPersonnelSource||[];
let person=_3n.find(function(item){return String(item.id)===String(_3l);});
let hrId=String(_3l);
let _3o=person?person.name:_3l;

let target=this.data.auditPersonnelPickerTarget;
switch(target){
case'starterHrId':
this.setData({
'auditTemplateForm.starterHrId':hrId,
'auditTemplateForm.starterHrName':_3o
});
break;
case'stepHrId':
this.setData({
'auditTemplateStepForm.approverHrId':hrId,
'auditTemplateStepForm.approverHrName':_3o
});
break;
case'grantHrId':
this.setData({
verificationGrantHrId:hrId,
verificationGrantHrName:_3o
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
