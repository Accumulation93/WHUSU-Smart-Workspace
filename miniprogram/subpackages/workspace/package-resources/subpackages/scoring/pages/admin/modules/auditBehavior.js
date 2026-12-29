const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/actionFeedback');
const auditSigningCopy=require('../../../../../locales/zh-CN/auditSigning');
const _1=require('../../../../../locales/zh-CN/auditConditions');
const _2=require('../../../../../../../../locales/zh-CN/authorization');
const _3=require('../../../../../../../../locales/zh-CN/identityNatureRelations');
const _4=require('../../../../../../../../locales/zh-CN/common');
const{buildConditions,buildStarterConditions,savedAuditConditions,conditionNature}=require('../../../../../utils/auditConditionView');
const{groupAuditRounds,presentAuditStep}=require('./auditStepView');
const{inputFile}=require('../../../../../utils/fileIO');
const _5=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior');
/**
 * Audit Workflow Behavior — Admin-side audit management
 *
 * Tabs: auditTemplates | auditStamps | auditSubmissions | auditVerification
 */
const _6=require('./adminUtils');
const{formatAuditTime,createResultError}=require('../../../../../../../../utils/api');
const{openAuditFile}=require('../../../../../utils/filePreview');
const{
verificationCopy,
presentVerificationResponse,
buildMatchVerificationParams
}=require('../../../../../utils/auditVerification');
const _7=require('../../../../../../../../utils/orgSession');
const _8=require('../../../../../../../../utils/eventBus');
const governanceCopy=require('../../../../../locales/zh-CN/adminGovernance');
const _9=require('../../../../../locales/zh-CN/stampAuthorization');
const _a=require('../../../../../../../../locales/zh-CN/requestFeedback');
const _b=require('../../../../../../../../locales/zh-CN/home').text;
const{buildImageDataUrl,MAX_IMAGE_BYTES:MAX_STAMP_IMAGE_BYTES}=require('../../../../../utils/imageDataUrl');
const _c=require('../../../../../locales/zh-CN/scoringExtension');
const _d=require('../../../../../../../../locales/zh-CN/responseMessages');
const _e=require('../../../../../utils/workGroupScope');
const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');
const{showShortToast,getErrorText}=_6;

const _f={
pass:_5.copy_8e2f75159e,sign:_5.copy_49cbf30d6b,estamp:_5.copy_7e6630535d,
either:auditSigningCopy.either,both:_5.copy_a63d02480e
};

const _g={
approved:['done','check',_5.copy_2d8cba342c],
rejected:['rejected','cross',_5.copy_70d7f7f742],
active:['active','number',_5.copy_532a477356],
future:['pending','number',_5.copy_9baefe7c49],
unstarted:['pending','number',_5.copy_03c3f77e01],
stopped:['pending','number',auditSigningCopy.stopped]
};

function buildAuditProgress({submission,steps,events}){
const _h=[];
const _i=groupAuditRounds(submission,steps,events);
const _j=_i.length&&_i[_i.length-1].round;
for(const group of _i){
const{round}=group;
const _k=group.events.find(event=>event.eventType==='submit'||event.eventType==='resubmit');
if(_k){
const _l=_k.eventType==='resubmit';
_h.push({
_key:'lifecycle_start_'+round,type:'lifecycle',event:_k.eventType,
label:_l?_5.copy_aed5de2d69:_5.copy_c94eb77b73,
subLabel:_l?_5.roundLabel(round):'',
time:formatAuditTime(_k.createdAt,_k.createdAtReviewStatus),
iconName:_l?'edit':'file'
});
}


const _m=group.steps.sort((a,b)=>a.sortOrder-b.sortOrder);
for(const step of _m){
let{state}=presentAuditStep(submission,step,[],_j);
if(state==='future'){
if(!group.current)state='stopped';
else if(submission.status==='pending'||submission.status==='draft')state='unstarted';
}
const[tone,flowIcon,flowStatusLabel]=_g[state];
const conditionView=buildConditions(step,_1);
_h.push({
...step,_key:'step_'+step.id,type:'step',
flowNodeClass:'flow-node-'+tone,flowDotClass:'flow-dot-'+tone,flowTagClass:'flow-tag-'+tone,
flowIcon,flowStatusLabel,conditionView,approverDesc:conditionView.summary,
actionLabel:_f[step.actionType]||step.actionType||_f.pass,
processedAtText:step.processedAt?formatAuditTime(step.processedAt,step.processedAtReviewStatus):''
});
if(state==='active'){
const _n=_m.filter(_o=>_o.status==='pending'&&_o.sortOrder>step.sortOrder).length;
if(_n)_h.push({
_key:'separator_r'+round+'_remaining',type:'separator',label:_5.pendingSteps(_n)
});
}
}


for(const event of group.events){
if(event.eventType!=='withdraw')continue;
_h.push({
_key:'lifecycle_withdraw_'+event.id,type:'lifecycle',event:'withdraw',
label:_5.copy_0f438fa581,iconName:'chevron-right',
time:formatAuditTime(event.createdAt,event.createdAtReviewStatus)
});
}
}
return _h;
}

function canReadAuditList(_p,_q){
return _p.hasPermission!==false&&(!_p.authorizationEnforced||(_p.actionCapabilities||{})[_q]===true);
}

function auditReadDenied(error){
return error&&(error.statusCode===403||error.status==='forbidden'||error.status==='no_permission');
}

function clearDeniedStamps(_r,_s){
if(_r.data.stampGrantVisible)_r.closeStampGrants();
if(_r.data.stampForm.id)_r.startCreateStamp();
_r.setData({stamps:[],stampLoadError:_a.forbidden,'loadingMap.auditStamps':false});
if(_s&&_s.type==='tap')_0('forbidden');
if(typeof _s==='string')appToast.showModal({title:_s,content:_a.forbidden,showCancel:false});
}

function clearDeniedSubmissions(_r,_t){
_r.setData({auditSubmissions:[],auditSubmissionDetail:null,auditSubmissionDetailVisible:false,
'loadingMap.auditSubmissions':false});
if(_t)_0('forbidden');
}


function fileSelection(_r,key){
const owner={};
const _u=_7.beginRequest(owner,'auditFile');
_r[key]=owner;
return()=>_r[key]===owner&&_7.isRequestCurrent(owner,_u);
}

function auditIds(_v){
return[...new Set(String(_v||'').split(',').map(id=>id.trim()).filter(Boolean))];
}

function auditGroupOptions(_p){
const _w=new Map((_p.departmentList||[]).map(item=>[String(item.id),item.name]));
return(_p.workGroupList||[]).filter(group=>group.departmentId&&_w.has(String(group.departmentId)))
.map(group=>({
id:String(group.id),name:group.name,deptId:String(group.departmentId),
departmentName:_w.get(String(group.departmentId))
}));
}

function auditNatureOptions(_p,ids){
const _x= !_p.authorizationEnforced||_p.auditTemplateDirectoryReady;
const _y=_x?(_p.auditNatureList||[]).slice():[];
const _z=new Set(_y.map(item=>item.id));
for(const id of ids||[]){
if(!_x&&_y.length)break;
if(!_z.has(id))_y.push({id,name:_x
?_c.visibilityGroups.unavailableOption:_1.approvalDimensionUnavailable});
}
return _y;
}

function selectedAuditGroups(_p,_v){
if(_p.authorizationEnforced&& !_p.auditTemplateDirectoryReady){
return auditIds(_v).slice(0,1).map(id=>({id,name:_1.approvalDimensionUnavailable}));
}
const _y=new Map(auditGroupOptions(_p).map(item=>[item.id,item]));
return auditIds(_v).map(id=>_y.get(id)||{id,name:_c.visibilityGroups.unavailableOption});
}


function auditDepartmentGroupPatch(_p,_10,ids,scopeChanged=false){
const _11=auditIds(_p[_10].specificWorkGroupId);
const _12=new Set(auditIds(_p[_10].specificDepartmentId));
if(!scopeChanged&&ids.length&&_12.size===ids.length&&ids.every(id=>_12.has(id)))return{};
const _13=auditGroupOptions(_p).map(item=>({id:item.id,departmentId:item.deptId}));
const _14=ids.length?_e.conflicts(ids,_11,_13):_13;
const _15=_e.retain(_11,_14);
const _16=selectedAuditGroups(_p,_15);
return{
[_10+'.selectedGroups']:_16,
[_10+'.specificWorkGroupId']:_15.join(','),
[_10+'.specificWorkGroupName']:_16.map(group=>group.name).join('、')
};
}

function auditScopePatch(_p,_10,_17,_18){
const _19=_p[_10];
const _1a={[_10+'.'+_17]:_18};

if(_17!=='departmentScope'||_18!=='specific'||_19.departmentScope===_18
||(_p.authorizationEnforced&& !_p.auditTemplateDirectoryReady)
||auditDepartmentIssue(_p,{..._19,departmentScope:_18}))return _1a;
return{..._1a,...auditDepartmentGroupPatch(_p,_10,auditIds(_19.specificDepartmentId),true)};
}


function expiredAuditPicker(_p,event){
const _1b=event&&event.currentTarget&&event.currentTarget.dataset;
return _1b&&_1b.auditOpen!=null&&Number(_1b.auditOpen)!==_p.auditPickerRevision;
}

function closeAuditChildren(_p,owner){
if(owner&&_p._auditConditionTarget!==owner)return{};
if(!_p.auditMultiPickerVisible&& !_p.auditAssignmentPickerVisible)return{};
return{
auditPickerRevision:_p.auditPickerRevision+1,
auditMultiPickerVisible:false,auditMultiPickerItems:[],auditMultiPickerValue:[],
auditMultiPickerFilters:[],auditMultiPickerDeptTabs:[],
auditAssignmentPickerVisible:false,auditAssignmentPickerOptions:[],
auditAssignmentPickerValue:[],auditAssignmentPickerHint:''
};
}

function auditDepartmentIssue(_p,_19){
if(_19.departmentScope!=='specific')return'';
const ids=auditIds(_19.specificDepartmentId);
if(!ids.length)return _d.work_group_department_required;
const _1c=new Set((_p.departmentList||[]).map(item=>String(item.id)));
return ids.every(id=>_1c.has(id))?'':_c.participantScope.unavailable;
}

function auditGroupIssue(_p,_19){
if(_19.conditionType!=='identity_scope')return'';
if(_19.workGroupScope!=='specific'&&_19.departmentScope!=='specific')return'';
if(_p.authorizationEnforced&& !_p.auditTemplateDirectoryReady)return _a.readFailed;
if(_19.departmentScope==='specific'&& !auditIds(_19.specificDepartmentId).length)return _5.copy_4c3b518dca;
const _1d=auditDepartmentIssue(_p,_19);
if(_1d||_19.workGroupScope!=='specific')return _1d;
const ids=new Set(auditIds(_19.specificWorkGroupId));
if(!ids.size)return _5.copy_4c3b518dca;
const _y=auditGroupOptions(_p);
const _1e=_y.filter(item=>ids.has(item.id));
if(_1e.length!==ids.size)return _c.participantScope.unavailable;
if(_19.departmentScope!=='specific')return'';
const _12=new Set(auditIds(_19.specificDepartmentId));
if(_1e.some(item=> !_12.has(item.deptId)))return _c.participantScope.groupMismatch;
const _1f=new Set(_1e.map(item=>item.deptId));
const _1g=_y.find(item=>_12.has(item.deptId)&& !_1f.has(item.deptId));
return _1g?_5.departmentWorkGroupRequired(_1g.departmentName):'';
}


function auditConditionIssue(_r,_19,_s,starter=false){
const _p=_r.data;
const _1h=_c.participantScope.unavailable;
if(_19.conditionType==='person'){
const _1i=new Set(auditIds(_19.personHrIds));
const ids=auditIds(_19.assignmentIds);
if(!_1i.size&& !ids.length)return starter?_5.starterRequired:_5.copy_e5d78a79f7;
if(!_1i.size|| !ids.length)return _1h;
const _y=_s||_r._auditAssignmentOptions();
const _1j=new Set(ids.map(id=>_y.get(id)).map(item=>item&&item.hrId));
return _1j.size===_1i.size&&[..._1j].every(id=>_1i.has(id))?'':_1h;
}
if(_19.conditionType!=='identity_scope')return'';
const _1d=auditGroupIssue(_p,_19);
if(_1d)return _1d;
const _1k=_19.natureIds;
if(_1k!=null&&Array.isArray(_p.auditNatureList)){
const _1c=new Set(_p.auditNatureList.map(item=>item.id));
if(!Array.isArray(_1k)||_1k.some(id=> !_1c.has(id)))return _1h;
}
if(_19.identityScope!=='specific')return'';
const ids=auditIds(_19.specificIdentityId);
if(!ids.length)return _5.copy_4c3b518dca;
const _1l=(_p.identityList||[]).filter(item=> !_1k|| !_1k.length
||(item.natureIds||[]).some(id=>_1k.includes(id)));
const _1c=new Set(_1l.map(item=>String(item.id)));
return ids.every(id=>_1c.has(id))?'':_1h;
}

function assignmentName(item){
return[item.name,item.assignmentLabel].filter(Boolean).join(' · ');
}

function assignmentRows(ids,_s){
return ids.map(id=>{
const item=_s.get(id);
return item?{key:id,name:item.name,tags:roleTags(item,item.name,'',_c.unavailableAssignment)}
:{key:id,name:_c.unavailableAssignment,tags:[]};
});
}

function editorNature(_r,_19,starter){
const _p=_r.data;
const _1m=starter?_p.auditTemplateForm.starterConditions[_p.auditStarterConditionEditingIndex]
:_p.auditTemplateStepForm.conditions[_p.auditStepConditionEditingIndex];
const _1n=savedAuditConditions(_p.auditFlowTemplates,_p.auditTemplateForm.id,starter);
const _1o=_19.conditionType==='person'?_r._auditAssignmentOptions():null;
return conditionNature(_19,_1m,_1n,_1o,_p.auditNatureList,_19.submitterNatures,_1);
}

module.exports=Behavior({
data:{
auditSigningCopy,
auditFeedbackCopy:_a,
auditListDenied:_b&&_b.noPermission,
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

_auditConditionDisplay(_19){
const _1p=this._auditResolveCondition(_19);
const _1q=this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady;
const display=name=>_1q&&name?_1.approvalDimensionUnavailable:name||'';
return{
specificDepartmentName:display(_1p._deptName),
specificIdentityName:display(_1p._identName),
specificWorkGroupName:_1p._wgName||'',
selectedGroups:selectedAuditGroups(this.data,_19.specificWorkGroupId),
assignmentRows:this._auditAssignmentRows(_19.assignmentIds),
assignmentNames:_1p.assignmentNames||'',
personHrNames:_1p.personHrNames||'',
natureOptions:auditNatureOptions(this.data,_19.natureIds)
};
},

_refreshAuditDirectoryViews(){
const _p=this.data;
const _1a={};
const resolve=cond=>this._auditResolveCondition(cond);
if(_p.auditFlowTemplates.length)_1a.auditFlowTemplates=this.presentAuditFlowTemplates(_p.auditFlowTemplates);
const _19=_p.auditTemplateForm;
if(_19.starterConditions.length)_1a['auditTemplateForm.starterConditions']=_19.starterConditions.map(resolve);
if(_19.steps.length)_1a['auditTemplateForm.steps']=_19.steps.map(step=>({
...step,conditions:step.conditions.map(resolve)
}));
if(_p.auditTemplateStepEditorVisible){
_1a['auditTemplateStepForm.conditions']=_p.auditTemplateStepForm.conditions.map(resolve);
}
for(const owner of['Step','Starter']){
const _10='audit'+owner+'Condition';
if(!_p[_10+'EditorVisible'])continue;
const _1r=_p[_10+'Form'];
_1a[_10+'Form']={..._1r,...this._auditConditionDisplay(_1r)};
}
if(Object.keys(_1a).length)this.setData(_1a);
},

async toggleAuditNature(e){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _0('unavailable');
const _10=e.currentTarget.dataset.target==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const _19=this.data[_10],id=e.currentTarget.dataset.id,_1r=_19.natureIds||[];
if(_19.conditionType==='submitter'){
if(!_19.chooseSubmitterNature|| !(this.data.auditNatureList||[]).some(item=>item.id===id))return;
const _1s=_19.submitterNatures||[];
const ids=_1s.includes(id)?_1s.filter(_v=>_v!==id):_1s.concat(id);
this.setData({[_10+'.submitterNatures']:ids,
[_10+'.submitterSelection']:ids.reduce((map,key)=>{map[key]=true;return map;},{})});
return;
}
const _o=_1r.includes(id)?_1r.filter(_v=>_v!==id):_1r.concat(id);
const _1e=String(_19.specificIdentityId||'').split(',').filter(Boolean);
const _14=(this.data.identityList||[]).filter(item=>_1e.includes(item.id)&& !(item.natureIds||[]).some(_v=>_o.includes(_v)));
if(_14.length){const _1t=await new Promise(resolve=>appToast.showModal({title:_3.incompatibleSelectionTitle,content:[_3.incompatibleSelectionHelp].concat(_14.map(item=>item.name)).join('\n'),confirmText:_3.clearIncompatibleSelection,cancelText:_4.actions.cancel,success:_1u=>resolve(_1u.confirm),fail:()=>resolve(false)}));if(!_1t||this.data[_10]!==_19)return;}
const _15=_1e.filter(_v=>!_14.some(item=>item.id===_v));
this.setData({[_10+'.natureOptions']:auditNatureOptions(this.data,_o),[_10+'.natureIds']:_o,[_10+'.natureSelection']:_o.reduce((_1u,_v)=>{_1u[_v]=true;return _1u;},{}),[_10+'.specificIdentityId']:_15.join(','),[_10+'.specificIdentityName']:_15.map(_v=>this._auditIdentityName(_v)).join('、')});
},
async _confirmAuditNature(_19){
if(!(_19.natureIds||[]).length){appToast.showModal({title:_3.nature,content:_3.selectNatureRequired,showCancel:false});return false;}
if(!_19.legacyNature)return true;
const _w=(this.data.auditNatureList||[]).filter(item=>_19.natureIds.includes(item.id)).map(item=>item.name);
return new Promise(resolve=>appToast.showModal({title:_3.legacyScopeChangeTitle,content:_3.legacyScopeChangeHelp(_w),confirmText:_3.confirmScopeChange,success:_1u=>resolve(_1u.confirm),fail:()=>resolve(false)}));
},
async loadAuditEditorData(event){
if(this.data.loadingMap.auditTemplateDirectory)return;
if(!this.data.authorizationEnforced|| !this.data.actionCapabilities['audit.templateCandidates.read']){
if(event)_0('forbidden');
return;
}
const _u=_7.beginRequest(this,'auditTemplateDirectory');
this.setLoading('auditTemplateDirectory',true);
if(this.data.auditMultiPickerVisible)this.closeAuditMultiPicker();
if(this.data.auditAssignmentPickerVisible)this.closeAuditAssignmentPicker();
this.setData({auditTemplateDirectoryReady:false,auditTemplateDirectoryError:''});
this._refreshAuditDirectoryViews();
try{
const _1u=await this.callCloud('getAuditTemplateEditorData',{});
if(!_7.isRequestCurrent(this,_u))return;
if(_1u.status!=='success'|| !_1u.data)throw createResultError(_1u,_a.readFailed);
this._hrList=_1u.data.people||[];
this.setData({departmentList:_1u.data.departments||[],identityList:_1u.data.identities||[],
workGroupList:_1u.data.workGroups||[],auditNatureList:_1u.data.natures||[],
auditTemplateDirectoryReady:true},()=>{
if(_7.isRequestCurrent(this,_u))this._refreshAuditDirectoryViews();
});
}catch(error){
if(_7.isRequestCurrent(this,_u)&& !(error&&error.silent)){
const _1v=getErrorText(error,_a.readFailed);
this.setData({auditTemplateDirectoryError:_1v});
showShortToast(_1v);
}
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('auditTemplateDirectory',false);
}
},




/** Derive display name from identityList by id — NEVER returns raw ID */
_auditIdentityName(id){
if(!id)return'';
const _1w=(this.data.identityList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1w?_1w.name:'';
},

/** Derive display name from hrList by id — NEVER returns raw ID */
_auditHrName(id){
if(!id)return'';
const _1w=(this._hrList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1w?_1w.name:'';
},

/** 指定人员条件按具体在职岗位选择，禁止退化为人员级授权。 */
_auditAssignmentRows(_v){
const ids=auditIds(_v);
if(!ids.length)return[];
const _1x=this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady;
return assignmentRows(ids,_1x?new Map():this._auditAssignmentOptions());
},

_auditAssignmentOptions(){
const _y=new Map();
for(const person of this._hrList||[]){
const hrId=String(person.id||'').trim();
if(!hrId)continue;
for(const job of person.assignments||[]){
const assignmentId=String(job.assignmentId||'').trim();
if(!assignmentId)continue;
_y.set(assignmentId,{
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
return _y;
},

/** Derive display name from departmentList by id — NEVER returns raw ID */
_auditDeptName(id){
if(!id)return'';
const _1w=(this.data.departmentList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1w?_1w.name:'';
},

/** Derive display name from workGroupList by id — NEVER returns raw ID */
_auditWgName(id){
if(!id)return'';
const _1w=(this.data.workGroupList||[]).find(function(item){
return String(item.id)===String(id);
});
return _1w?_1w.name:'';
},





presentAuditFlowTemplates(_1y){
return _1y.map(_1z=>Object.assign({},_1z,{
steps:(_1z.steps||[]).map(step=>Object.assign({},step,{
_approverIdentityName:this._auditIdentityName(step.approverIdentityId),
_approverHrName:this._auditHrName(step.approverHrId),
_resolvedConditions:(step.conditions||[]).map(_20=>this._auditResolveCondition(_20)),
_conditionSummary:this._auditConditionSummary(step.conditions&&step.conditions[0])
}))
}));
},

async loadAuditFlowTemplates(_21){
const _u=_7.beginRequest(this,'auditFlowTemplates');
if(!canReadAuditList(this.data,'audit.templates.read')){
if(typeof _21==='string')showShortToast(_21,'success');
return;
}
this.setLoading('auditTemplates',true);
try{
const res=await this.callCloud('listAuditFlowTemplates',{});
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.templates.read'))return;
if(res.status!=='success'|| !Array.isArray(res.templates))throw createResultError(res,_a.readFailed);
this.setData({auditFlowTemplates:this.presentAuditFlowTemplates(res.templates),auditTemplateLoadError:''});
}catch(error){
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.templates.read')||(error&&error.silent))return;
const _1v=getErrorText(error,_a.readFailed);
const _22=error&&(error.statusCode===403||error.status==='forbidden'||error.status==='no_permission');
if(_22&&this.data.auditTemplateForm.id)this.startCreateAuditTemplate();
this.setData({auditTemplateLoadError:_1v,...(_22?{auditFlowTemplates:[]}:{})});
if(typeof _21==='string')appToast.showModal({title:_21,content:_1v,showCancel:false});
else showShortToast(_1v);
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('auditTemplates',false);
}
},

onAuditTemplateFieldInput(e){
const _17=e.currentTarget.dataset.field;
const _v=e.detail.value;
this.setData({['auditTemplateForm.'+_17]:_v});
},

onAuditTemplateStepField(e){
const _17=e.currentTarget.dataset.field;
const _v=e.detail.value;
this.setData({['auditTemplateStepForm.'+_17]:_v});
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
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _0('unavailable');
const id=e.currentTarget.dataset.id;
const _1z=this.data.auditFlowTemplates.find(function(t){return t.id===id;});
if(!_1z)return _0('changed');
let _23=this;

let _24=(_1z.starterConditions||[]).map(function(c){return _23._auditResolveCondition(c);});
this.setData({
auditTemplateForm:{
id:_1z.id,
name:_1z.name,
description:_1z.description,
starterType:_1z.starterType||'conditions',
starterIdentityId:_1z.starterIdentityId||'',
starterIdentityName:this._auditIdentityName(_1z.starterIdentityId),
starterHrId:_1z.starterHrId||'',
starterHrName:this._auditHrName(_1z.starterHrId),
starterConditions:_24,
steps:(_1z.steps||[]).map(function(s){
return{
name:s.name||'',
conditions:(s.conditions||[]).map(function(c){return _23._auditResolveCondition(c);}),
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
const _25=(step.name||'').trim();
if(!_25){
showShortToast(_5.copy_1376e7cf03);
return;
}
if(!step.conditions|| !step.conditions.length){
showShortToast(_5.copy_b07e47ba3f);
return;
}

const steps=[...this.data.auditTemplateForm.steps];
const _26={
name:_25,
conditions:step.conditions.map(function(c){return Object.assign({},c);}),
actionType:step.actionType||'sign',
allowApproverDesignation:step.allowApproverDesignation===true
};

if(step.editingIndex>=0){
steps[step.editingIndex]=_26;
}else{
steps.push(_26);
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
const _27=cond.conditionType==='submitter'&&cond._draftNature?cond.natureIds:[];
const _28=cond.conditionType==='submitter'&&conditionNature(cond,cond,
savedAuditConditions(this.data.auditFlowTemplates,this.data.auditTemplateForm.id,false),
null,this.data.auditNatureList,_27,_1).choose;
this.setData({
auditStepConditionForm:{
chooseSubmitterNature:!!_28,submitterNatures:_27,
submitterSelection:_27.reduce((map,key)=>{map[key]=true;return map;},{}),
natureIds:cond.natureIds,natureSelection:(cond.natureIds||[]).reduce((_1u,id)=>{_1u[id]=true;return _1u;},{}),legacyNature:cond.natureIds==null,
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
const _29=conditionType==='submitter'
&&editorNature(this,{...this.data.auditStepConditionForm,conditionType},false).choose;
this.setData({'auditStepConditionForm.conditionType':conditionType,
'auditStepConditionForm.chooseSubmitterNature':!!_29});
},

onConditionScopeChange(e){
let _17=e.currentTarget.dataset.field;
let _2a=['all','specific','own'];
let scopeLabels=[_5.copy_31d4595959,_5.copy_2aad29e5cf,_5.copy_4b405169cb];
let idx=parseInt(e.detail.value);
this.setData(auditScopePatch(this.data,'auditStepConditionForm',_17,_2a[idx]||'all'));
},

async confirmStepCondition(){
let cond=this.data.auditStepConditionForm;
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _0('unavailable');
const _1d=auditConditionIssue(this,cond);
if(_1d)return showShortToast(_1d);
if(cond.conditionType==='identity_scope'){
if(!await this._confirmAuditNature(cond))return;
if(!this.data.auditStepConditionEditorVisible||this.data.auditStepConditionForm!==cond)return;
}
const _1p=editorNature(this,cond,false);
if(_1p.missing)return showShortToast(this.data.auditTemplateLoadError||_a.resourceUnavailable);
if(_1p.error)return showShortToast(_1p.error);
if(_1p.choose&& !_1p.natureIds)return showShortToast(_3.selectNatureRequired);
let _2b={conditionType:cond.conditionType,natureIds:_1p.natureIds};
if(_1p.choose||_1p.derived)_2b._draftNature=true;

if(cond.conditionType==='person'){
_2b.personHrIds=cond.personHrIds;
_2b.assignmentIds=cond.assignmentIds;
}else if(cond.conditionType==='identity_scope'){

_2b.departmentScope=cond.departmentScope;
_2b.specificDepartmentId=cond.departmentScope==='specific'?cond.specificDepartmentId:'';
if(_2b.specificDepartmentId){
let _2c=_2b.specificDepartmentId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2b._deptNames=_2c.map(function(did){return this._auditDeptName(did);}.bind(this)).filter(Boolean);
_2b._deptName=_2b._deptNames.join('、');
}else{_2b._deptNames=[];_2b._deptName='';}
_2b.workGroupScope=cond.workGroupScope;
_2b.specificWorkGroupId=cond.workGroupScope==='specific'?cond.specificWorkGroupId:'';
if(_2b.specificWorkGroupId){
let _2d=_2b.specificWorkGroupId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2b._wgNames=_2d.map(function(wid){return this._auditWgName(wid);}.bind(this)).filter(Boolean);
_2b._wgName=_2b._wgNames.join('、');
}else{_2b._wgNames=[];_2b._wgName='';}
_2b.identityScope=cond.identityScope;
_2b.specificIdentityId=cond.identityScope==='specific'?cond.specificIdentityId:'';
if(_2b.specificIdentityId){
let _2e=_2b.specificIdentityId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2b._identNames=_2e.map(function(iid){return this._auditIdentityName(iid);}.bind(this)).filter(Boolean);
_2b._identName=_2b._identNames.join('、');
}else{_2b._identNames=[];_2b._identName='';}
}

_2b=this._auditResolveCondition(_2b);
_2b._summary=_2b._approvalView.summary;

let _2f=[...this.data.auditTemplateStepForm.conditions];
if(this.data.auditStepConditionEditingIndex>=0){
_2f[this.data.auditStepConditionEditingIndex]=_2b;
}else{
_2f.push(_2b);
}

this.setData({
'auditTemplateStepForm.conditions':_2f,
auditStepConditionEditorVisible:false
});
},

removeStepCondition(e){
let index=parseInt(e.currentTarget.dataset.index);
let _2f=[...this.data.auditTemplateStepForm.conditions];
_2f.splice(index,1);
this.setData({'auditTemplateStepForm.conditions':_2f});
},


_auditConditionSummary(c){
if(!c)return _1.approverRangeUnavailable;
return this._auditResolveCondition(c)._approvalView.summary;
},

/**
     * Resolve ALL names in a condition from master lists into _d* fields.
     * Handles comma-separated IDs (multi-select).
     * Returns a new object suitable for WXML bubble rendering.
     */
_auditResolveCondition(c){
let r=Object.assign({},c);
const _x= !this.data.authorizationEnforced||this.data.auditTemplateDirectoryReady;
const _2g=_1.approvalDimensionUnavailable;
let _2h=false;
const dimensionNames=(_v,_2i)=>auditIds(_v).map(id=>{
const name=_x&&_2i(id);
if(name)return name;
_2h=true;
return _x?_c.visibilityGroups.unavailableOption:_2g;
});
if(c.conditionType==='person'){
const _1c=_x?this._auditAssignmentOptions():new Map();
const ids=auditIds(c.assignmentIds);

const _w=ids.map(id=>_1c.has(id)?assignmentName(_1c.get(id)):'');
r._assignmentNames=_w.filter(Boolean);
r._personNames=_w.map(name=>name||_c.unavailableAssignment);
if(!ids.length&&auditIds(c.personHrIds).length)r._personNames.push(_2g);
r.assignmentNames=r._personNames.join('、');
r.personHrNames=r.assignmentNames;
}else{
r._deptNames=c.departmentScope==='specific'
?dimensionNames(c.specificDepartmentId,id=>this._auditDeptName(id)):[];
r._deptName=r._deptNames.join('、');
r._natureLabels=[];
if(r.natureIds!=null){
const _1k=new Map((this.data.auditNatureList||[]).map(item=>[item.id,item.name]));
const ids=Array.isArray(r.natureIds)?r.natureIds:[];
_2h=_2h|| !_x|| !ids.length||ids.some(id=> !_1k.get(id));
r._natureLabels=ids.length?ids.map(id=>_x&&_1k.get(id)||_2g):[_2g];
}

r._groupRows=[];
r._wgNames=[];
if(c.workGroupScope==='specific'&&c.specificWorkGroupId){
const _16=new Map((this.data.workGroupList||[]).map(item=>[String(item.id),item]));
r._groupRows=auditIds(c.specificWorkGroupId).map(id=>{
const group=_x&&_16.get(id);
if(!group)return{name:_x?_c.visibilityGroups.unavailableOption:_2g,departmentName:''};
if(group.name)r._wgNames.push(group.name);
return{
name:group.name||_2g,
departmentName:this._auditDeptName(group.departmentId)||group.departmentName
||_2.dimensionLabel(_2.fieldLabels.departmentId,_2.permissionUnavailable)
};
});
}
r._wgName=r._wgNames.join('、');
r._identNames=c.identityScope==='specific'
?dimensionNames(c.specificIdentityId,id=>this._auditIdentityName(id)):[];
r._identName=r._identNames.join('、');
}
const countIds=_v=>String(_v||'').split(',').map(_v=>_v.trim()).filter(Boolean).length;
const _2j={conditionType:r.conditionType,personKind:r.assignmentIds?'assignment':'person',personNames:r._assignmentNames||[],
natureIds:r.natureIds,natureNames:r._natureLabels||[],
departmentScope:r.departmentScope,departmentNames:r._deptNames||[],
identityScope:r.identityScope,identityNames:r._identNames||[],
workGroupScope:r.workGroupScope,workGroupNames:r._wgNames||[]};
_2j.unresolved=r.conditionType==='person'? !countIds(r.assignmentIds)||_2j.personNames.length!==countIds(r.assignmentIds)
:[['department','specificDepartmentId'],['identity','specificIdentityId'],['workGroup','specificWorkGroupId']].some(([key,idKey])=>
r[key+'Scope']==='specific'&&(!countIds(r[idKey])||_2j[key+'Names'].length!==countIds(r[idKey])));
if(r.conditionType==='identity_scope'){

const _2a=[r.departmentScope,r.workGroupScope,r.identityScope];
r._directoryUnavailable= !_x&& !_2a.includes('own')
&&(_2a.includes('specific')||r.natureIds!=null);
if(_2h)_2j.unresolved=true;

_2j.workGroupNames=r._groupRows.map(group=>group.departmentName
?group.name+'（'+group.departmentName+'）':group.name);
}
r._fact=_2j;
r._approvalView=buildConditions({conditionFacts:[_2j]},_1);
r._starterView=buildStarterConditions({conditionFacts:[_2j]},_1,true);
return r;
},

openStepConditionPicker(e){
this._openAuditConditionPicker(e,'step');
},

openStarterConditionPicker(e){
this._openAuditConditionPicker(e,'starter');
},

_openAuditConditionPicker(e,owner){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _0('unavailable');
const{target,title}=e.currentTarget.dataset;
const _19=owner==='starter'?this.data.auditStarterConditionForm:this.data.auditStepConditionForm;
if(target==='personHrIds'){
const _s=this._auditAssignmentOptions();
const _1e=auditIds(_19.assignmentIds);
const _1h=_1e.filter(id=> !_s.has(id));
const _y=[..._s.values()];
for(const id of _1h){
_y.push({assignmentId:id,name:_c.unavailableAssignment});
}
this.setData({
auditPickerRevision:this.data.auditPickerRevision+1,
_auditConditionTarget:owner,
auditAssignmentPickerOptions:_y,
auditAssignmentPickerValue:_1e,
auditAssignmentPickerHint:_1h.length||(!_1e.length&&_19.personHrIds)
?_c.unavailableAssignmentHelp:'',
auditAssignmentPickerVisible:true
});
return;
}

let _2k;
const _2l=[];
if(target==='specificDepartmentId'){
_2k=this.data.departmentList||[];
}else if(target==='specificIdentityId'){
const _1k=new Set(_19.natureIds||[]);
if(!_1k.size)return showShortToast(_3.selectNatureRequired);
_2k=(this.data.identityList||[]).filter(item=>(item.natureIds||[]).some(id=>_1k.has(id)));
}else if(target==='specificWorkGroupId'){
const _1d=auditDepartmentIssue(this.data,_19);
if(_1d)return showShortToast(_1d);
const _12=_19.departmentScope==='specific'?auditIds(_19.specificDepartmentId):[];
const _2m=new Set(_12);
_2k=auditGroupOptions(this.data).filter(item=> !_2m.size||_2m.has(item.deptId));
const _2n=new Map();
if(_2m.size){
const _w=new Map(this.data.departmentList.map(item=>[String(item.id),item.name]));
for(const id of _12)_2n.set(id,_w.get(id));
}else{
for(const item of _2k)_2n.set(item.deptId,item.departmentName);
}
if(_2n.size)_2l.push({
key:'deptId',label:_c.participantScope.department,
options:Array.from(_2n,([id,name])=>({id,name})),
showCounts:!!_2m.size,
...(_2m.size===1?{defaultId:_12[0]}:{})
});
}else{
return _0('changed');
}

const _1e=auditIds(_19[target]);
const _y=target==='specificWorkGroupId'?_2k:_2k.map(item=>({
id:String(item.id),name:item.name,extra:item.extra||item.description||''
}));
const _1c=new Set(_y.map(item=>item.id));
for(const id of _1e){
if(!_1c.has(id))_y.push({id,name:_c.visibilityGroups.unavailableOption,removeOnly:true});
}
this.setData({
auditPickerRevision:this.data.auditPickerRevision+1,
_auditConditionTarget:owner,
auditMultiPickerTarget:target,
auditMultiPickerTitle:title||_5.copy_c47f370afa,
auditMultiPickerItems:_y,
auditMultiPickerValue:_1e,
auditMultiPickerFilters:_2l,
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
if(!this.data.auditAssignmentPickerVisible||(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady))return _0('unavailable');
if(!e.detail|| !Array.isArray(e.detail.keys))return _0('changed');
const ids=[...new Set(e.detail.keys)];
const _s=this._auditAssignmentOptions();
const _1e=ids.map(id=>_s.get(id));
if(_1e.some(item=> !item))return showShortToast(_c.participantScope.unavailable);
const _10=this.data._auditConditionTarget==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const _w=_1e.map(assignmentName).join('、');
this.setData({
[_10+'.assignmentIds']:ids.join(','),
[_10+'.personHrIds']:[...new Set(_1e.map(item=>item.hrId))].join(','),
[_10+'.assignmentRows']:assignmentRows(ids,_s),
[_10+'.assignmentNames']:_w,
[_10+'.personHrNames']:_w,
...closeAuditChildren(this.data)
});
},

closeAuditMultiPicker(e){
if(expiredAuditPicker(this.data,e))return;
this.setData(closeAuditChildren(this.data));
},

confirmAuditMultiPicker(e){
if(expiredAuditPicker(this.data,e))return;
if(!this.data.auditMultiPickerVisible||(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady))return _0('unavailable');
const target=this.data.auditMultiPickerTarget;
if(!e.detail|| !Array.isArray(e.detail.ids))return _0('changed');
const _1e=new Set(e.detail.ids);
if(!_1e.size&&target==='specificIdentityId')return showShortToast(_5.copy_4c3b518dca);
const _2k=new Map(this.data.auditMultiPickerItems.filter(item=> !item.removeOnly).map(item=>[item.id,item]));
const ids=[..._1e];
if(ids.some(id=> !_2k.has(id)))return showShortToast(_c.participantScope.unavailable);
const _10=this.data._auditConditionTarget==='starter'?'auditStarterConditionForm':'auditStepConditionForm';
const _19=this.data[_10];
const _2o={};
if(target==='specificWorkGroupId'){
const _1d=ids.length&&auditGroupIssue(this.data,{..._19,workGroupScope:'specific',specificWorkGroupId:ids.join(',')});
if(_1d)return showShortToast(_1d);
_2o[_10+'.selectedGroups']=ids.map(id=>_2k.get(id));
}else if(target==='specificDepartmentId'){
Object.assign(_2o,auditDepartmentGroupPatch(this.data,_10,ids));
}
this.setData({
[_10+'.'+target]:ids.join(','),
..._2o,
[_10+'.'+target.replace(/Id(s?)$/,'Name$1')]:ids.map(id=>_2k.get(id).name).join('、'),
...closeAuditChildren(this.data)
});
},


onStepConditionFieldClear(e){
let _17=e.currentTarget.dataset.field;
let _2p={};
_2p['auditStepConditionForm.'+_17]='';
if(_17==='specificDepartmentId'){
Object.assign(_2p,auditDepartmentGroupPatch(this.data,'auditStepConditionForm',[]));
}
if(_17==='specificWorkGroupId')_2p['auditStepConditionForm.selectedGroups']=[];
_2p['auditStepConditionForm.'+_17.replace(/Id(s?)$/,'Name$1')]='';
if(_17==='personHrIds'){
_2p['auditStepConditionForm.assignmentIds']='';
_2p['auditStepConditionForm.assignmentNames']='';
_2p['auditStepConditionForm.assignmentRows']=[];
}
this.setData(_2p);
},


_scopeLabel(_18){
if(_18==='all')return _5.copy_31d4595959;
if(_18==='own')return _5.copy_4b405169cb;
if(_18==='specific')return _5.copy_2aad29e5cf;
return _5.copy_31d4595959;
},





openStarterConditionEditor(e){
let index=e&&e.currentTarget?parseInt(e.currentTarget.dataset.index):-1;
if(index>=0&&this.data.auditTemplateForm.starterConditions[index]){
let c=this.data.auditTemplateForm.starterConditions[index];
this.setData({
auditStarterConditionForm:{
natureIds:c.natureIds,natureSelection:(c.natureIds||[]).reduce((_1u,id)=>{_1u[id]=true;return _1u;},{}),legacyNature:c.natureIds==null,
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
let _17=e.currentTarget.dataset.field;
let _2a=['all','specific'];// starter has no 'own' — starter IS the submitter
let idx=parseInt(e.detail.value);
this.setData(auditScopePatch(this.data,'auditStarterConditionForm',_17,_2a[idx]||'all'));
},

async confirmStarterCondition(){
let cond=this.data.auditStarterConditionForm;
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _0('unavailable');
const _1d=auditConditionIssue(this,cond,null,true);
if(_1d)return showShortToast(_1d);
if(cond.conditionType==='identity_scope'){
if(!await this._confirmAuditNature(cond))return;
if(!this.data.auditStarterConditionEditorVisible||this.data.auditStarterConditionForm!==cond)return;
}
const _1p=editorNature(this,cond,true);
if(_1p.missing)return showShortToast(this.data.auditTemplateLoadError||_a.resourceUnavailable);
if(_1p.error)return showShortToast(_1p.error);
let _2b={conditionType:cond.conditionType,natureIds:_1p.natureIds};
if(_1p.derived)_2b._draftNature=true;

if(cond.conditionType==='person'){
_2b.personHrIds=cond.personHrIds;
_2b.assignmentIds=cond.assignmentIds;
}else{
_2b.departmentScope=cond.departmentScope;
_2b.specificDepartmentId=cond.departmentScope==='specific'?cond.specificDepartmentId:'';
if(_2b.specificDepartmentId){
let _2c=_2b.specificDepartmentId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2b._deptNames=_2c.map(function(did){return this._auditDeptName(did);}.bind(this)).filter(Boolean);
_2b._deptName=_2b._deptNames.join('、');
}else{_2b._deptNames=[];_2b._deptName='';}
_2b.workGroupScope=cond.workGroupScope;
_2b.specificWorkGroupId=cond.workGroupScope==='specific'?cond.specificWorkGroupId:'';
if(_2b.specificWorkGroupId){
let _2d=_2b.specificWorkGroupId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2b._wgNames=_2d.map(function(wid){return this._auditWgName(wid);}.bind(this)).filter(Boolean);
_2b._wgName=_2b._wgNames.join('、');
}else{_2b._wgNames=[];_2b._wgName='';}
_2b.identityScope=cond.identityScope;
_2b.specificIdentityId=cond.identityScope==='specific'?cond.specificIdentityId:'';
if(_2b.specificIdentityId){
let _2e=_2b.specificIdentityId.split(',').map(function(s){return s.trim();}).filter(Boolean);
_2b._identNames=_2e.map(function(iid){return this._auditIdentityName(iid);}.bind(this)).filter(Boolean);
_2b._identName=_2b._identNames.join('、');
}else{_2b._identNames=[];_2b._identName='';}
}

let _2f=[...this.data.auditTemplateForm.starterConditions];
if(this.data.auditStarterConditionEditingIndex>=0){
_2f[this.data.auditStarterConditionEditingIndex]=this._auditResolveCondition(_2b);
}else{
_2f.push(this._auditResolveCondition(_2b));
}
this.setData({
'auditTemplateForm.starterConditions':_2f,
auditStarterConditionEditorVisible:false
});
},

removeStarterCondition(e){
let index=parseInt(e.currentTarget.dataset.index);
let _2f=[...this.data.auditTemplateForm.starterConditions];
_2f.splice(index,1);
this.setData({'auditTemplateForm.starterConditions':_2f});
},


onStarterConditionFieldClear(e){
let _17=e.currentTarget.dataset.field;
let _2p={};
_2p['auditStarterConditionForm.'+_17]='';
if(_17==='specificDepartmentId'){
Object.assign(_2p,auditDepartmentGroupPatch(this.data,'auditStarterConditionForm',[]));
}
if(_17==='specificWorkGroupId')_2p['auditStarterConditionForm.selectedGroups']=[];
_2p['auditStarterConditionForm.'+_17.replace(/Id(s?)$/,'Name$1')]='';
if(_17==='personHrIds'){
_2p['auditStarterConditionForm.assignmentIds']='';
_2p['auditStarterConditionForm.assignmentNames']='';
_2p['auditStarterConditionForm.assignmentRows']=[];
}
this.setData(_2p);
},


_auditStarterSummary(){
let _2q=this.data.auditTemplateForm.starterConditions;
if(!_2q|| !_2q.length)return _5.copy_44ce43b050;
return buildStarterConditions({conditionFacts:_2q.map(c=>this._auditResolveCondition(c)._fact)},_1,true).summary;
},

async saveAuditFlowTemplate(){
if(this.data.authorizationEnforced&& !this.data.auditTemplateDirectoryReady)return _0('unavailable');
const _19=this.data.auditTemplateForm;
if(!_19.name){showShortToast(_5.copy_cf05c2ba56);return;}
if(!_19.steps.length){showShortToast(_5.copy_6dc1d42f93);return;}

for(let i=0;i<_19.steps.length;i++){
if(!_19.steps[i].conditions|| !_19.steps[i].conditions.length){
showShortToast(_5.stepConditionRequired(i+1));
return;
}
}

const _2f=(_19.starterConditions||[]).slice();
const _2r=_2f.length;
for(const step of _19.steps)_2f.push(...step.conditions);
const _s=_2f.some(cond=>cond.conditionType==='person')?this._auditAssignmentOptions():null;
for(const[index,cond]of _2f.entries()){
if(cond.conditionType==='identity_scope'&&Array.isArray(cond.natureIds)&& !cond.natureIds.length){
return showShortToast(_3.selectNatureRequired);
}
const _1d=auditConditionIssue(this,cond,_s,index<_2r);
if(_1d)return showShortToast(_1d);
if(cond.conditionType==='person'&&(cond.natureIds||[]).length){
const _1n=savedAuditConditions(this.data.auditFlowTemplates,_19.id,index<_2r);
const _2s=conditionNature(cond,{...cond,_draftNature:false},_1n,_s,
this.data.auditNatureList,null,_1);
if(_2s.missing)return showShortToast(this.data.auditTemplateLoadError||_a.resourceUnavailable);
if(_2s.error)return showShortToast(_2s.error);
}
}

this.setLoading('saveAuditTemplate',true);
try{
let _2t=_19.steps.map(function(s){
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

let _2u=(_19.starterConditions||[]).map(function(c){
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
id:_19.id,
name:_19.name,
description:_19.description,
starterType:_19.starterType,
starterIdentityId:_19.starterIdentityId,
starterHrId:_19.starterHrId,
starterConditions:_2u,
steps:_2t
});
if(res.status==='success'){
this.startCreateAuditTemplate();
await this.loadAuditFlowTemplates(_19.id?_5.copy_c0182529aa:_5.copy_e06667ae8f);
}else{
showShortToast(res.message||_5.copy_215e3c57da);
}
}catch(e){
showShortToast(getErrorText(e,_5.copy_215e3c57da));
}finally{
this.setLoading('saveAuditTemplate',false);
}
},

async deleteAuditFlowTemplate(e){
const id=e.currentTarget.dataset.id;
const _23=this;
appToast.showModal({
title:_5.copy_7f31eec657,
content:_5.copy_e32406217a,
success:async function(_2v){
if(!_2v.confirm)return;
try{
const res=await _23.callCloud('deleteAuditFlowTemplate',{id:id});
if(res.status==='success'){
await _23.loadAuditFlowTemplates(_5.copy_efc8493bdc);
}else{
showShortToast(res.message||_5.copy_076bb5d383);
}
}catch(e){
showShortToast(getErrorText(e,_5.copy_076bb5d383));
}
}
});
},


toggleAuditTemplateExpand(e){
let id=e.currentTarget.dataset.id;
let _1r=this.data.auditExpandedTemplateId;
this.setData({auditExpandedTemplateId:_1r===id?'':id});
},





async loadStamps(_21){
const _u=_7.beginRequest(this,'auditStamps');
if(!canReadAuditList(this.data,'audit.stamps.read'))return clearDeniedStamps(this,_21);
this.setLoading('auditStamps',true);
try{
const res=await this.callCloud('listStamps',{});
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.stamps.read'))return;
if(res.status==='success'&&Array.isArray(res.stamps)){
this.setData({stamps:res.stamps.map(_2w=>Object.assign({},_2w,{
hasAssignedPeople:Array.isArray(_2w.assignedPeople),
assignedPeopleRows:(_2w.assignedPeople||[]).map(person=>({
name:person.name,assignmentId:person.assignmentId,
positionNotice:person.available===false?[person.assignmentLabel,_9.inactive].filter(Boolean).join(' · '):'',
positions:[{label:person.assignmentLabel}]
})),
authorizationText:Array.isArray(_2w.assignedPeople)?_9.count(_2w.assignedPeople.filter(person=>person.available).length):''
})),stampLoadError:''});
}else{
throw createResultError(res,_9.loadingFailed);
}
}catch(e){
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.stamps.read')||(e&&e.silent))return;
if(auditReadDenied(e))return clearDeniedStamps(this,_21);
const stampLoadError=getErrorText(e,_9.loadingFailed);
this.setData({stampLoadError});
if(typeof _21==='string')appToast.showModal({title:_21,content:stampLoadError,showCancel:false});
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('auditStamps',false);
}
},

startCreateStamp(){
this._stampFileOwner=null;
this._stampImageData='';
this.setData({stampImageReading:false,stampForm:{id:'',name:'',imageData:''},stampFormError:'',stampImagePreview:''});
},

editStamp(e){
const id=e.currentTarget.dataset.id;
const _2w=this.data.stamps.find(function(s){return s.id===id;});
if(!_2w)return;
this._stampFileOwner=null;
this._stampImageData=_2w.imageData||'';
this.setData({stampImageReading:false,stampForm:{id:_2w.id,name:_2w.name,imageData:''},stampFormError:'',stampImagePreview:_2w.imageData||''});
},

onStampFieldInput(e){
const _17=e.currentTarget.dataset.field;
this.setData({['stampForm.'+_17]:e.detail.value});
},

chooseStampImage(){
if(this.data.stampImageReading||(this.data.loadingMap&&this.data.loadingMap.saveStamp))return;
const _1r=fileSelection(this,'_stampFileOwner');
inputFile({type:'image',
count:1,

sizeType:['original'],
sourceType:['album','camera'],
success:(res)=>{
if(!_1r())return;
const _2x=res.tempFilePaths&&res.tempFilePaths[0];
if(!_2x)return;

const _2y=res.tempFiles&&res.tempFiles[0];
const _2z=_2y?Number(_2y.size):0;
if(_2z>MAX_STAMP_IMAGE_BYTES){
this.showStampImageError('too_large');
return;
}
this.setData({stampImageReading:true,stampFormError:''});
this.readStampImage(_2x,true,_1r);
}
});
},


readStampImage(_2x,_30,_1r){
const fail=()=>{if(_1r())this.showStampImageError('read_failed');};
const _y={
filePath:_2x,
encoding:'base64',
success:(_31)=>{
if(!_1r())return;
if(!_31|| !_31.data)return fail();
const _32=buildImageDataUrl(_31.data,{maxBytes:MAX_STAMP_IMAGE_BYTES});
if(_32.ok){

this._stampImageData=_32.dataUrl;
this.setData({stampImagePreview:_2x,stampFormError:'',stampImageReading:false});
return;
}
if(_32.reason==='too_large'){
this.showStampImageError('too_large');
return;
}

if(_30&&typeof wx.compressImage==='function'){
this.convertStampImage(_2x,_1r);
return;
}
this.showStampImageError('unsupported');
},
fail
};
try{wx.getFileSystemManager().readFile(_y);}catch(_){fail();}
},

convertStampImage(_2x,_1r){
const fail=()=>{if(_1r())this.showStampImageError('unsupported');};
const _y={
src:_2x,
quality:92,
success:(res)=>{
if(!_1r())return;
const _33=res&&res.tempFilePath;
if(!_33){
this.showStampImageError('unsupported');
return;
}
this.readStampImage(_33,false,_1r);
},
fail
};
try{wx.compressImage(_y);}catch(_){fail();}
},

showStampImageError(_34){
if(_34==='too_large'){
showShortToast(_9.imageTooLargeToast);
this.setData({stampFormError:_9.imageTooLarge,stampImageReading:false});
return;
}
if(_34==='read_failed'){
showShortToast(_9.imageReadFailedToast);
this.setData({stampFormError:_9.imageReadFailed,stampImageReading:false});
return;
}
showShortToast(_9.imageUnsupportedToast);
this.setData({stampFormError:_9.imageUnsupported,stampImageReading:false});
},

async saveStamp(){
if(this.data.loadingMap.saveStamp||this.data.stampImageReading)return;
const _19=this.data.stampForm;
if(this.data.authorizationEnforced&& !this.data.actionCapabilities[_19.id?'audit.stamps.update':'audit.stamps.create']){
return _0('forbidden');
}
if(_19.id&&this.data.stampLoadError)return _0('unavailable');
const _u=_7.beginRequest(this,'auditStampSave');
const imageData=this._stampImageData||'';
if(!_19.name){showShortToast(_5.copy_76f2662073);return;}
if(!imageData){showShortToast(_5.copy_9cf20101c9);return;}

this.setLoading('saveStamp',true);
try{
const res=await this.callCloud('saveStamp',{
id:_19.id,
name:_19.name,
imageData
});
if(!_7.isRequestCurrent(this,_u))return;
if(res.status==='success'){
this.startCreateStamp();
const title=_19.id?_5.copy_161855b67c:_5.copy_8e51c9c0df;
if(!canReadAuditList(this.data,'audit.stamps.read'))return showShortToast(title,'success');
await this.loadStamps(title);
if(!_7.isRequestCurrent(this,_u)||this.data.stampLoadError)return;
if(!_19.id&&res.id&&this.canEditStampGrants(this.data.stamps.find(_2w=>_2w.id===res.id))){
this.openStampGrants({currentTarget:{dataset:{id:res.id}}});
}
}else{
showShortToast(res.message||_5.copy_215e3c57da);
}
}catch(e){
if(!_7.isRequestCurrent(this,_u))return;
showShortToast(getErrorText(e,_5.copy_215e3c57da));
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('saveStamp',false);
}
},

async deleteStamp(e){
const id=e.currentTarget.dataset.id;
const _23=this;
appToast.showModal({
title:_5.copy_7f31eec657,
content:_5.copy_22a8323f15,
success:async function(_2v){
if(!_2v.confirm)return;
try{
const res=await _23.callCloud('deleteStamp',{id:id});
if(res.status==='success'){
await _23.loadStamps(_5.copy_a5d4679cf0);
}else{
showShortToast(res.message||_5.copy_076bb5d383);
}
}catch(e){
showShortToast(getErrorText(e,_5.copy_076bb5d383));
}
}
});
},





async deleteAuditSubmission(e){
if(this.data.deletingAuditSubmission)return;
if(!this.data.canDeleteAuditSubmissions)return _0('forbidden');
const id=e.currentTarget.dataset.id;
const _u=_7.beginRequest(this,'deleteAuditSubmission');
this.setData({deletingAuditSubmission:id});
try{
const _35=await this.callCloud('previewAuditSubmissionDeletion',{id});
if(!_7.isRequestCurrent(this,_u))return;
if(_35.status!=='success')throw createResultError(_35,governanceCopy.failed);
const _36=await new Promise(resolve=>appToast.showModal({title:governanceCopy.deleteTitle,
content:governanceCopy.deleteBody.replace('{0}',_35.record.title),
confirmText:governanceCopy.deleteConfirm,cancelText:governanceCopy.cancel,
success:resolve,fail:()=>resolve({confirm:false})}));
if(!_36.confirm|| !_7.isRequestCurrent(this,_u))return;
const _1u=await this.callCloud('deleteAuditSubmission',{id,revision:_35.record.revision});
if(!_7.isRequestCurrent(this,_u))return;
if(_1u.status!=='success')throw createResultError(_1u,governanceCopy.failed);
this.setData({auditSubmissions:this.data.auditSubmissions.filter(item=>item.id!==id)});
_8.emit('approval:done',{submissionId:id,deleted:true});
if(_1u.cleanupPending)appToast.showModal({title:governanceCopy.deleted,content:governanceCopy.cleanupPending,showCancel:false});
await this.loadAuditSubmissions();
}catch(error){
if(_7.isRequestCurrent(this,_u)&& !error.silent){
appToast.showModal({title:governanceCopy.deleteTitle,content:getErrorText(error,governanceCopy.failed),showCancel:false});
}
}finally{
if(_7.isRequestCurrent(this,_u))this.setData({deletingAuditSubmission:''});
}
},

async loadAuditSubmissions(_37){
const _u=_7.beginRequest(this,'auditSubmissions');
const _t=typeof _37==='string';
if(!canReadAuditList(this.data,'audit.submissions.read'))return clearDeniedSubmissions(this,_t);
this.setLoading('auditSubmissions',true);
try{
const status=_t?_37:this.data.auditSubmissionFilters.status||'';
const res=await this.callCloud('listAllAuditSubmissions',{
status,
limit:50,
offset:0
});
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.submissions.read'))return;
if(res.status!=='success'|| !Array.isArray(res.submissions))throw createResultError(res,_a.readFailed);
this.setData({auditSubmissionFilters:{status},auditSubmissions:res.submissions.map((item)=>Object.assign({},item,{
createdAtText:formatAuditTime(item.createdAt,item.createdAtReviewStatus)
}))});
}catch(e){
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.submissions.read')||(e&&e.silent))return;
if(auditReadDenied(e))return clearDeniedSubmissions(this,_t);
this.setData({auditSubmissions:[]});
showShortToast(getErrorText(e,_a.readFailed));
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('auditSubmissions',false);
}
},

onAuditSubmissionStatusFilter(e){
const _38=['','draft','pending','in_progress','rejected','approved','withdrawn'];
const idx=parseInt(e.detail.value);
return this.loadAuditSubmissions(_38[idx]||'');
},

async viewAuditProgress(e){
if(!canReadAuditList(this.data,'audit.submissions.read'))return _0('forbidden');
const _39=e.currentTarget.dataset.id;
const _u=_7.beginRequest(this,'auditProgress');
this.setLoading('auditProgress',true);
try{
const res=await this.callCloud('getAuditProgress',{submissionId:_39});
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.submissions.read'))return;
if(res.status==='success'){
this.setData({
auditSubmissionDetail:{...res,flowTimeline:buildAuditProgress(res)},
auditSubmissionDetailVisible:true
});
}else{
showShortToast(res.message||_5.copy_e52119b17e);
}
}catch(e){
if(!_7.isRequestCurrent(this,_u)|| !canReadAuditList(this.data,'audit.submissions.read')||(e&&e.silent))return;
showShortToast(getErrorText(e,_5.copy_e52119b17e));
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('auditProgress',false);
}
},

previewAuditFile(e){
const _3a=e.currentTarget.dataset.fileId;
const _3b=e.currentTarget.dataset.fileName||'';
if(!_3a)return;
openAuditFile({fileId:_3a,fileName:_3b});
},

closeAuditSubmissionDetail(){
this.setData({auditSubmissionDetailVisible:false});
},





async loadVerificationPermissions(_21){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.read']){
this.setData({verificationPermissions:[]});
return;
}
const _u=_7.beginRequest(this,'auditVerification');
this.setLoading('auditVerification',true);
try{
const res=await this.callCloud('listVerificationPermissions',{});
if(!_7.isRequestCurrent(this,_u))return;
if(res.status!=='success'|| !Array.isArray(res.permissions))throw createResultError(res,_a.readFailed);
this.setData({verificationPermissions:res.permissions});
}catch(e){
if(!_7.isRequestCurrent(this,_u)||(e&&e.silent))return;
this.setData({verificationPermissions:[]});
const _1v=getErrorText(e,_a.readFailed);
if(typeof _21==='string')appToast.showModal({title:_21,content:_1v,showCancel:false});
else showShortToast(_1v);
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('auditVerification',false);
}
},

onVerificationGrantHrInput(e){
this.setData({verificationGrantHrId:e.detail.value});
},

async grantVerificationPermission(){
if(this.data.authorizationEnforced)return _0('forbidden');
const hrId=this.data.verificationGrantHrId;
if(!hrId){showShortToast(_5.verificationGranteeRequired);return;}
try{
const res=await this.callCloud('saveVerificationPermission',{
granteeHrId:hrId,
action:'grant'
});
if(res.status==='success'){
this.setData({verificationGrantHrId:'',verificationGrantHrName:''});
await this.loadVerificationPermissions(_5.copy_31f5d1514b);
}else{
showShortToast(res.message||_5.copy_5a0e81ddd2);
}
}catch(e){
showShortToast(getErrorText(e,_5.copy_5a0e81ddd2));
}
},

async revokeVerificationPermission(e){
if(this.data.authorizationEnforced)return _0('forbidden');
const hrId=e.currentTarget.dataset.hrId;
const _23=this;
appToast.showModal({
title:_5.copy_d6c748ac95,
content:_5.copy_c73a8aa49d,
success:async function(_2v){
if(!_2v.confirm)return;
if(_23.data.authorizationEnforced)return _0('forbidden');
try{
const res=await _23.callCloud('saveVerificationPermission',{
granteeHrId:hrId,
action:'revoke'
});
if(res.status==='success'){
await _23.loadVerificationPermissions(_5.copy_c2eabcfd63);
}else{
showShortToast(res.message||_5.copy_8351ecc192);
}
}catch(e){
showShortToast(getErrorText(e,_5.copy_8351ecc192));
}
}
});
},

onVerificationInputNumber(e){
const verificationInputNumber=e.detail.value;
if(verificationInputNumber===this.data.verificationInputNumber)return;
_7.beginRequest(this,'auditVerificationChain');
this.setData({verificationInputNumber,verificationResult:null,'loadingMap.verifyChain':false});
},

onVerificationInputId(e){
this.setData({verificationInputId:e.detail.value});
},

chooseVerifyFile(){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return _0('forbidden');
if(this.data.verificationFileReading)return;
const _1r=fileSelection(this,'_verifyFileOwner');
inputFile({
count:1,
type:'all',
success:res=>{
if(!_1r())return;
const _3c=res.tempFiles&&res.tempFiles[0];
if(!_3c)return;
const _3d=_3c.size>10*1024*1024;
_7.beginRequest(this,'auditVerificationChain');
this._verificationFileBase64='';
this.setData({verificationFilePath:'',verificationFileName:'',verificationFileSize:0,verificationResult:null,
verificationFileReading:!_3d,'loadingMap.verifyChain':false});
if(_3d)return showShortToast(require('../../../../../locales/zh-CN/signingEvidence').fileTooLarge);
const fail=()=>{
if(!_1r())return;
this.setData({verificationFileReading:false});
showShortToast(_5.copy_03d69a9d28);
};
try{
wx.getFileSystemManager().readFile({
filePath:_3c.path,
encoding:'base64',
success:_1u=>{
if(!_1r())return;
if(!_1u||typeof _1u.data!=='string'|| !_1u.data)return fail();
this._verificationFileBase64=_1u.data;
this.setData({verificationFilePath:_3c.path,verificationFileName:_3c.name,
verificationFileSize:_3c.size,verificationFileReading:false});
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
_7.beginRequest(this,'auditVerificationChain');
this.setData({verificationMode,verificationResult:null,verificationFileReading:false,'loadingMap.verifyChain':false});
},

async verifySubmissionChain(){
if(this.data.verificationFileReading||this.data.loadingMap.verifyChain)return;
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return _0('forbidden');
const _u=_7.beginRequest(this,'auditVerificationChain');
const _3e={};
const _3f=this.data.verificationMode||'number';

if(_3f==='number'){
const _3g=this.data.verificationInputNumber;
if(!_3g){showShortToast(_5.copy_93eb240494);return;}
_3e.submissionNumber=_3g;
}else if(_3f==='file'){
const _3h=this._verificationFileBase64;
if(!_3h){showShortToast(_5.copy_cbf65b3559);return;}
_3e.fileBase64=_3h;
}

this.setData({verificationResult:null,'loadingMap.verifyChain':true});
try{
const res=await this.callCloud('verifySignatureChain',_3e);
if(!_7.isRequestCurrent(this,_u))return;
if(res.status==='success'){
this.setData({verificationResult:presentVerificationResponse(res)});
}else{
showShortToast(res.message||_5.copy_b791913c7a);
}
}catch(e){
if(!_7.isRequestCurrent(this,_u))return;
showShortToast(getErrorText(e,_5.copy_b791913c7a));
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('verifyChain',false);
}
},

async selectVerificationMatch(e){
if(this.data.authorizationEnforced&& !this.data.actionCapabilities['audit.verification.verify'])return _0('forbidden');
if(this.data.verificationFileReading||this.data.loadingMap.verifyChain)return;
const _39=e.detail&&e.detail.submissionId
?e.detail.submissionId
:e.currentTarget.dataset.submissionId;
const _3e=buildMatchVerificationParams(this.data.verificationResult,_39,this.data.verificationMode==='file'?this._verificationFileBase64:'');
if(!_3e||_3e.submissionId===String(this.data.verificationResult&&this.data.verificationResult.submissionId||''))return;
const _u=_7.beginRequest(this,'auditVerificationChain');
this.setLoading('verifyChain',true);
try{
const res=await this.callCloud('verifySignatureChain',_3e);
if(!_7.isRequestCurrent(this,_u))return;
if(res.status==='success'){
this.setData({verificationResult:presentVerificationResponse(res)});
}else{
if(res.status==='forbidden')this.setData({verificationResult:null});
showShortToast(res.message||_5.copy_b791913c7a);
}
}catch(error){
if(!_7.isRequestCurrent(this,_u))return;
if(error&&(error.status==='forbidden'||error.statusCode===403))this.setData({verificationResult:null});
showShortToast(getErrorText(error,_5.copy_b791913c7a));
}finally{
if(_7.isRequestCurrent(this,_u))this.setLoading('verifyChain',false);
}
},





async openAuditPersonnelPicker(e){
const target=e.currentTarget.dataset.target;
const _3i=e.currentTarget.dataset.label||_5.copy_f262abee38;
let _3j=this._hrList||[];
if(target==='grantHrId'){
if(this.data.authorizationEnforced)return _0('forbidden');
if(this.data.loadingMap.auditVerificationCandidates)return;
this.setLoading('auditVerificationCandidates',true);
try{
const _1u=await this.callCloud('listAuditVerificationCandidates',{});
if(this.data.authorizationEnforced)return _0('forbidden');
if(_1u.status!=='success')throw createResultError(_1u,_5.copy_b791913c7a);
_3j=_1u.candidates||[];
}catch(error){
if(!error.silent)showShortToast(getErrorText(error,_5.copy_b791913c7a));
return;
}finally{
this.setLoading('auditVerificationCandidates',false);
}
}
this._auditPersonnelSource=_3j;


let _3k='';
if(target==='starterHrId')_3k=this.data.auditTemplateForm.starterHrId;
else if(target==='stepHrId')_3k=this.data.auditTemplateStepForm.approverHrId;
else if(target==='grantHrId')_3k=this.data.verificationGrantHrId;

this.setData({
auditPersonnelPickerVisible:true,
auditPersonnelPickerTarget:target,
auditPersonnelPickerLabel:_3i,
auditPersonnelPickerSelectedId:String(_3k||''),
auditPersonnelPickerValue:_3k
?_3j.filter(function(item){return String(item.id)===String(_3k);})
:[],
auditPersonnelPickerOptions:_3j
});
},

closeAuditPersonnelPicker(){
this._auditPersonnelSource=[];
this.setData({auditPersonnelPickerVisible:false,auditPersonnelPickerOptions:[],auditPersonnelPickerValue:[]});
},

confirmSharedAuditPersonnelPicker(e){
const _3l=e.detail&&Array.isArray(e.detail.keys)?e.detail.keys:[];
const _2k=e.detail&&Array.isArray(e.detail.items)?e.detail.items:[];
const _1e=_2k[0]||{};
this.setData({auditPersonnelPickerSelectedId:_1e.hrId||_1e.id||_3l[0]||''},()=>this.confirmAuditPersonnelPicker());
},

confirmAuditPersonnelPicker(){
let _3k=this.data.auditPersonnelPickerSelectedId;
if(!_3k){
showShortToast(_5.copy_e0922834ac);
return;
}

let _3m=this._auditPersonnelSource||[];
let person=_3m.find(function(item){return String(item.id)===String(_3k);});
let hrId=String(_3k);
let _3n=person?person.name:_3k;

let target=this.data.auditPersonnelPickerTarget;
switch(target){
case'starterHrId':
this.setData({
'auditTemplateForm.starterHrId':hrId,
'auditTemplateForm.starterHrName':_3n
});
break;
case'stepHrId':
this.setData({
'auditTemplateStepForm.approverHrId':hrId,
'auditTemplateStepForm.approverHrName':_3n
});
break;
case'grantHrId':
this.setData({
verificationGrantHrId:hrId,
verificationGrantHrName:_3n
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
