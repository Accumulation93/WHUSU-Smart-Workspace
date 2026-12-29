const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../../../../locales/zh-CN/personnelPicker');
const _1=require('../../../../../locales/zh-CN/scoringExtension');
const _2=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const _3=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminUtils');
const{format:localeFormat}=require('../../../../../locales/runtime');
const _4=require('../../../../../utils/hrFieldMatching');
const _5=require('../../../../../utils/scoringScoreOptions');
const{getErrorText:getApiErrorText}=require('../../../../../../../../utils/api');
const{
normalizeDateLiteral,
normalizeDateTimeInstant,
detectColumnDateType
}=require('../../../../../utils/hrProfileDate');




const TAB_LIST=['activities','templates','rules','results','hrInfo','hrTemplates','departments','workGroups','assignmentNatures','identities','admins','settings','publications','auditTemplates','auditStamps','auditSubmissions','auditVerification'];
const TIMEZONE_OPTIONS=[
{value:-12,label:_3.copy_f9cadda36d},
{value:-11,label:_3.copy_4570b42d70},
{value:-10,label:_3.copy_757124dc6b},
{value:-9,label:_3.copy_7cd25c7e87},
{value:-8,label:_3.copy_55c5b5ff7b},
{value:-7,label:_3.copy_ec688c2a7c},
{value:-6,label:_3.copy_a0e4ae632c},
{value:-5,label:_3.copy_4462cb7b00},
{value:-4,label:_3.copy_72c79414ae},
{value:-3,label:_3.copy_cf2edf4e91},
{value:-2,label:_3.copy_657e432e78},
{value:-1,label:_3.copy_2952640fa0},
{value:0,label:_3.copy_609094214c},
{value:1,label:_3.copy_d13ebf61e8},
{value:2,label:_3.copy_2f4c345a3b},
{value:3,label:_3.copy_ab805e8327},
{value:4,label:_3.copy_484de22700},
{value:5,label:_3.copy_b0e703c2d3},
{value:6,label:_3.copy_467bc10285},
{value:7,label:_3.copy_e2418cf46c},
{value:8,label:_3.copy_05746fc036},
{value:9,label:_3.copy_5f0a93e6d5},
{value:10,label:_3.copy_9d0e9da601},
{value:11,label:_3.copy_04e6a36058},
{value:12,label:_3.copy_570fa0981d}
];
const RULE_SCOPE_OPTIONS=[
{value:'same_department_identity',label:_3.copy_e315078ee8},
{value:'same_department_all',label:_3.copy_2603ee59e5},
{value:'same_work_group_identity',label:_3.copy_f9444318ff},
{value:'same_work_group_all',label:_3.copy_12771a58c9},
{value:'identity_only',label:_3.copy_22676ecf45},
{value:'all_people',label:_3.copy_76d431a4dc}
];
const VIEW_SCOPE_OPTIONS=[
{value:'own_results',label:_3.copy_9a4a6e8793},
{value:'same_work_group_identity',label:_3.copy_3787c80077},
{value:'same_work_group_all',label:_3.copy_fd80cc149b},
{value:'same_department_identity',label:_3.copy_c70c40dae1},
{value:'same_department_all',label:_3.copy_8e7c345003},
{value:'all_people',label:_3.copy_1580e09c5c}
];
const VIEW_SCOPE_LABEL_MAP=VIEW_SCOPE_OPTIONS.reduce((map,_6)=>{map[_6.value]=_6.label;return map;},{});
const PROFILE_EDIT_MODE_OPTIONS=[
{value:'direct',label:_3.copy_bc64256f91},
{value:'audit',label:_3.copy_424e9fe3b4},
{value:'readonly',label:_3.copy_a1399ed0a2}
];
const PROFILE_FIELD_TYPE_OPTIONS=[
{value:'text',label:_3.copy_12e5c96d1e},
{value:'number',label:_3.copy_dfb6c2130f},
{value:'sequence',label:_3.copy_f942ac6f2a},
{value:'date',label:_3.copy_45d46b9df2},
{value:'datetime',label:_3.profileFieldTypeDatetime},
{value:'phone',label:_3.copy_8e0c2b3066},
{value:'email',label:_3.copy_138db9568c}
];
const NUMBER_RULE_OPTIONS=[
{value:'value_range',label:_3.copy_4588759d51},
{value:'length_range',label:_3.copy_97fbcb1897}
];

const RULE_SCOPE_LABEL_MAP=RULE_SCOPE_OPTIONS.reduce((map,_6)=>{
map[_6.value]=_6.label;
return map;
},{});

function toNumber(value,fallback=0){
const num=Number(value);
return Number.isFinite(num)?num:fallback;
}

const TEMPLATE_CSV_FIELDS=[
{key:'question',label:_3.questionContent,aliases:[_3.copy_12fc5f1a33,_3.copy_1af596e2ba,_3.copy_b66cf0dd1d,'question']},
{key:'scoreLabel',label:_3.copy_fd0da10351,aliases:[_3.copy_fd0da10351,_3.copy_28d0daa28f,'scoreLabel',_3.copy_1702a69e64,_3.copy_10b1158748]},
{key:'weight',label:_1.unknownRatio.template.questionWeight,aliases:[_1.unknownRatio.template.questionWeight,'weight','questionWeight']},
{key:'allowUnknown',label:_1.unknownRatio.template.allowUnknown,aliases:[_1.unknownRatio.template.allowUnknown,'allowUnknown']},
{key:'minValue',label:_3.copy_e24b33ba5f,aliases:[_3.copy_e24b33ba5f,_3.copy_c741409c82,'minValue','min',_3.copy_9a2cca25f2]},
{key:'startValue',label:_3.initialScore,aliases:[_3.copy_4366ed3bb6,_3.copy_ce2a519308,'startValue','start',_3.copy_62f0d4f3c1]},
{key:'maxValue',label:_3.copy_8ca6566932,aliases:[_3.copy_8ca6566932,_3.copy_fb031f3568,'maxValue','max',_3.copy_103f952a56]},
{key:'stepValue',label:_3.copy_4b62966880,aliases:[_3.copy_4b62966880,_1.scoreOptions.template.legacyColumnAlias,_3.copy_8c44208d45,'stepValue','step',_3.copy_13d5166c86]}
];

function _csvEscapeField(value){
const s=String(value==null?'':value);
if(s.includes(',')||s.includes('"')||s.includes('\n')){
return'"'+s.replace(/"/g,'""')+'"';
}
return s;
}

function formatScoreFixed3(value){
return toNumber(value,0).toFixed(3);
}

function clampNumber(value,min,max){
return Math.max(min,Math.min(max,value));
}


function getProgressColor(_7){
const t=clampNumber(toNumber(_7,0),0,100)/100;


let hue;
if(t<0.35)hue=(t/0.35)*30;// 0–35%  red → orange
else if(t<0.65)hue=30+((t-0.35)/0.30)*25;// 35–65% orange → yellow
else hue=55+((t-0.65)/0.35)*85;// 65–100% yellow → green


const sat=85+Math.sin(t*Math.PI)*10;


const _8=50+Math.sin(t*Math.PI)*8;

return`hsl(${Math.round(hue)}, ${Math.round(sat)}%, ${Math.round(_8)}%)`;
}

function buildProgressFillStyle(_7){
const _9=clampNumber(toNumber(_7,0),0,100);
const _a=getProgressColor(_9);
return`width: ${_9}%; background: linear-gradient(90deg, rgba(255,255,255,0.30), ${_a});`;
}

function emptyRuleForm(useCriteria=false){
return{
id:'',
scorerSelection:useCriteria?'criteria':'conditions',scorerAssignmentIds:[],
...(useCriteria?{
scorerCriteria:{departmentIds:null,workGroupIds:null,identityIds:null,natureIds:null},
clauseTargetCriteria:{departmentIds:null,workGroupIds:null,identityIds:null,natureIds:null},
clauseTargetAssignmentIds:[]
}:{}),
scorerDepartmentId:'',
scorerDepartment:'',
scorerIdentityId:'',
scorerIdentity:'',
natureIds:[],
legacyNature:false,
allowSelfAssessment:true,
scorerUnknownRatioMaxPercent:'',
clauseScope:RULE_SCOPE_OPTIONS[0].value,
clauseScopeLabel:RULE_SCOPE_OPTIONS[0].label,
clauseObjectIds:[],clauseGroupNames:[],
clauseTargetIdentityId:'',
clauseTargetIdentity:'',
clauseNatureIds:[],
clauseRequireAllComplete:false,
clauseUnknownRatioMaxPercent:'',
clauseUnknownRatioSubsetPolicies:[],
clauseTemplateId:'',
clauseTemplateMode:'subjective',
clauseTemplateName:'',
clauseTemplateWeight:'1',
clauseTemplateOrder:'',
clauseCalculationMethod:'weighted_average',
clauseTrimHighCount:0,
clauseTrimLowCount:0,
clauseTemplateConfigEditingIndex:-1,
clauseEditingIndex:-1,
isRuleClauseEditorVisible:false,
isTemplateConfigEditorVisible:false,
clauseTemplateConfigs:[],
clauses:[]
};
}

function emptyHrForm(){
return{
id:'',
name:'',
studentId:'',
department:'',
identity:'',
workGroup:''
};
}

function createEmptyProfileField(){
return{
id:`profile_field_${Date.now()}_${Math.floor(Math.random()*1000)}`,
label:'',
type:PROFILE_FIELD_TYPE_OPTIONS[0].value,
typeLabel:PROFILE_FIELD_TYPE_OPTIONS[0].label,
typeIndex:0,
required:false,
minLength:'',
maxLength:'',
numberRule:NUMBER_RULE_OPTIONS[0].value,
numberRuleLabel:NUMBER_RULE_OPTIONS[0].label,
numberRuleIndex:0,
allowDecimal:true,
minDigits:'',
maxDigits:'',
minValue:'',
maxValue:'',
optionsText:'',
hint:''
};
}

function emptyHrProfileTemplateForm(){
return{
id:'',
name:'',
description:'',
editMode:PROFILE_EDIT_MODE_OPTIONS[0].value,
editModeLabel:PROFILE_EDIT_MODE_OPTIONS[0].label,
editModeIndex:0,
fields:[createEmptyProfileField()]
};
}

function normalizeHrProfileFieldForForm(field={}){
const type=field.type||PROFILE_FIELD_TYPE_OPTIONS[0].value;
const _b=PROFILE_FIELD_TYPE_OPTIONS.find((_6)=>_6.value===type)||PROFILE_FIELD_TYPE_OPTIONS[0];
const numberRule=field.numberRule||NUMBER_RULE_OPTIONS[0].value;
const _c=NUMBER_RULE_OPTIONS.find((_6)=>_6.value===numberRule)||NUMBER_RULE_OPTIONS[0];
return{
id:field.id||createEmptyProfileField().id,
label:field.label||'',
type,
typeLabel:_b.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_b),
required:field.required===true,
minLength:field.minLength==null?'':String(field.minLength),
maxLength:field.maxLength==null?'':String(field.maxLength),
numberRule,
numberRuleLabel:_c.label,
numberRuleIndex:NUMBER_RULE_OPTIONS.indexOf(_c),
allowDecimal:field.allowDecimal!==false,
minDigits:field.minDigits==null?'':String(field.minDigits),
maxDigits:field.maxDigits==null?'':String(field.maxDigits),
minValue:field.minValue==null?'':String(field.minValue),
maxValue:field.maxValue==null?'':String(field.maxValue),
optionsText:Array.isArray(field.options)?field.options.join('\n'):'',
hint:field.hint==null?'':String(field.hint)
};
}

function emptyAdminForm(){
return{
id:'',
name:'',
studentId:'',
adminLevel:'admin'
};
}

function emptyDepartmentForm(){
return{
id:'',
name:'',
description:''
};
}

function emptyWorkGroupForm(){
return{
id:'',
name:'',
departmentId:'',
departmentCode:'',
departmentName:'',
description:''
};
}

function emptyIdentityForm(){
return{
id:'',
name:'',
description:'',
natureIds:[]
};
}

function emptyActivityForm(){
return{
targetKind:'person',objects:[],visibility:{mode:'all',assignmentIds:[]},
id:'',
name:'',
description:'',
startDate:'',
endDate:''
};
}

function createEmptyQuestion(){
return{
question:'',
weight:'1',
allowUnknown:false,
scoreLabel:'',
minValue:'0',
startValue:'0',
maxValue:'10',
stepValue:'1',
scoreInput:'1',
scoreOptions:[],
scoreOptionsText:'',
scoreOptionsPreview:'',
scoreSummaryText:_3.copy_e24b33ba5f+' 0',
scoreMode:'continuous'
};
}

function normalizeTemplateQuestionForForm(question={}){
const scoreOptions=_5.storedScoreOptions(question.scoreOptions);
const scoreOptionsText=_5.formatScoreOptions(scoreOptions);
return{
question:question.question||'',
weight:String(question.weight==null?1:question.weight),
allowUnknown:question.allowUnknown===true,
scoreLabel:question.scoreLabel||'',
minValue:String(question.minValue==null?0:question.minValue),
startValue:String(question.startValue==null?0:question.startValue),
maxValue:String(question.maxValue==null?0:question.maxValue),
stepValue:String(question.stepValue==null?0.5:question.stepValue),
scoreInput:_5.formatScoreInput(question),
scoreOptions,
scoreOptionsText,
scoreOptionsPreview:scoreOptions.length?_1.scoreOptions.template.preview({scores:scoreOptionsText}):'',
scoreSummaryText:scoreOptions.length
?_1.scoreOptions.template.preview({scores:scoreOptionsText})
:_3.copy_e24b33ba5f+' '+String(question.minValue==null?0:question.minValue),
scoreMode:scoreOptions.length?'options':'continuous'
};
}

function applyTemplateQuestionScoreInput(question,_d){
const value=String(_d==null?'':_d);
const _e=_5.parseScoreStepInput(value);
question.scoreInput=value;
if(!_e.ok){
question.scoreOptions=[];
question.scoreOptionsText='';
question.scoreOptionsPreview='';
question.scoreSummaryText=_3.copy_e24b33ba5f+' '+question.minValue;
question.scoreMode='invalid';
return _e;
}
question.scoreMode=_e.mode;
question.scoreOptions=_e.scoreOptions;
question.scoreOptionsText=_5.formatScoreOptions(_e.scoreOptions);
question.scoreOptionsPreview=_e.scoreOptions.length
?_1.scoreOptions.template.preview({scores:question.scoreOptionsText}):'';
question.scoreSummaryText=_e.scoreOptions.length
?question.scoreOptionsPreview
:_3.copy_e24b33ba5f+' '+question.minValue;
if(_e.mode==='options'){
question.minValue=String(_e.minValue);
question.startValue=String(_e.startValue);
question.maxValue=String(_e.maxValue);
question.stepValue=String(_e.stepValue);
}else{
question.stepValue=String(_e.stepValue);
}
return _e;
}

function emptyTemplateForm(){
return{
id:'',
name:'',
description:'',
questions:[]
};
}

function createLocalInviteCode(){
const _f='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let _g='';
for(let i=0;i<6;i+=1){
_g+=_f[Math.floor(Math.random()*_f.length)];
}
return _g;
}

function templateModeFields(_h,_i,_j,low){
const _k=_h==='objective';
return{
mode:_k?'objective':'subjective',
calculationMethod:_k?'weighted_average':_i||'weighted_average',
trimHighCount:_k?0:Number(_j||0),
trimLowCount:_k?0:Number(low||0)
};
}

function templateDraftFields(form){
return templateModeFields(form.clauseTemplateMode,form.clauseCalculationMethod,form.clauseTrimHighCount,form.clauseTrimLowCount);
}

function createTemplateConfig(config={}){
return{
templateId:config.templateId||'',
templateName:config.templateName||'',
weight:config.weight==null?'1':String(config.weight),
sortOrder:config.sortOrder==null?'':String(config.sortOrder),
...templateModeFields(config.mode,config.calculationMethod,config.trimHighCount,config.trimLowCount)
};
}

function normalizeClauseForEdit(clause={}){
const templateConfigs=Array.isArray(clause.templateConfigs)&&clause.templateConfigs.length
?clause.templateConfigs.map((_6)=>createTemplateConfig(_6))
:[];

return{
scopeType:clause.scopeType||RULE_SCOPE_OPTIONS[0].value,
...(clause.scopeType==='criteria'?{targetCriteria:clause.targetCriteria}:{}),
...(clause.scopeType==='assignments'?{targetAssignmentIds:(clause.targetAssignmentIds||[]).slice()}:{}),
scopeLabel:getScopeLabel(clause.scopeType||RULE_SCOPE_OPTIONS[0].value),
objectIds:Array.isArray(clause.objectIds)?clause.objectIds.slice():[],groupNames:Array.isArray(clause.groupNames)?clause.groupNames.slice():[],
targetIdentityId:String(clause.targetIdentityId||'').trim(),
natureIds:Array.isArray(clause.natureIds)?clause.natureIds.slice():null,
targetIdentity:String(clause.targetIdentity||'').trim(),
requireAllComplete:clause.requireAllComplete===true,
unknownRatioPolicies:Array.isArray(clause.unknownRatioPolicies)
?clause.unknownRatioPolicies.map(policy=>({
scopeType:policy.scopeType,
templateIds:Array.isArray(policy.templateIds)?policy.templateIds.slice():[],
maxPercent:Number(policy.maxPercent)
}))
:[],
templateConfigs
};
}

function moveItem(_l,_m,_n){
const _o=[..._l];
const[moved]=_o.splice(_m,1);
_o.splice(_n,0,moved);
return _o;
}

function refreshTemplateConfigSortOrder(templateConfigs=[]){
return templateConfigs.map((_6,_p)=>({
..._6,
sortOrder:String(_p+1)
}));
}


function objectGroupChoices(_q,selected){
const _r=new Set(_q);
const _s=[...new Set(selected||[])];
const options=[...new Set([..._r,..._s])].map(group=>({
id:'g:'+group,name:group||_1.noGroup,group,

removeOnly:!_r.has(group),keepOnConfirm:!_r.has(group),
extra:_r.has(group)?'':_1.visibilityGroups.unavailableOption
}));
return{options,value:_s.map(group=>'g:'+group)};
}

function objectGroupNames(options,ids){
if(!Array.isArray(ids))return null;
const _t=new Map(options.map(row=>[row.id,row.group]));
if(ids.some(id=> !_t.has(id)))return null;
return[...new Set(ids.map(id=>_t.get(id)))];
}

function objectGroupSummary(_q){
const values=[...new Set(_q||[])];
if(!values.length)return _1.chooseObjectGroups;
return values.length===1?values[0]||_1.noGroup:_0.selectedCount(values.length);
}

function getScopeLabel(value){
if(value==='criteria')return _1.participantScope.conditions;
if(value==='assignments')return _1.participantScope.assignments;
return({all_objects:_1.allObjects,object_groups:_1.objectGroups,specific_objects:_1.specifiedObjects})[value]||RULE_SCOPE_LABEL_MAP[value]||value||'';
}

function normalizeTemplateConfigsForSave(templateConfigs=[]){
return refreshTemplateConfigSortOrder((templateConfigs||[])
.map((_6)=>({
templateId:String(_6.templateId||'').trim(),
templateName:String(_6.templateName||'').trim(),
weight:String(_6.weight==null?'1':_6.weight).trim(),
sortOrder:String(_6.sortOrder||'').trim(),
...templateModeFields(_6.mode,_6.calculationMethod,_6.trimHighCount,_6.trimLowCount)
}))
.filter((_6)=>_6.templateId));
}

function buildPendingTemplateConfigForSave(form={}){
const templateId=String(form.clauseTemplateId||'').trim();
if(!templateId){
return{
status:'empty'
};
}

const _u=Number(form.clauseTemplateWeight);
if(!Number.isFinite(_u)||_u<=0){
return{
status:'invalid',
message:_1.templateWeightInvalid
};
}

const _v=Array.isArray(form.clauseTemplateConfigs)?form.clauseTemplateConfigs:[];
const _w=Number(form.clauseTemplateConfigEditingIndex);
const _x=_w>=0&&_v[_w]
?Number(_v[_w].sortOrder)||(_w+1)
:_v.length+1;

return{
status:'ready',
config:{
templateId,
templateName:String(form.clauseTemplateName||'').trim(),
weight:String(_u),
sortOrder:String(_x),
...templateDraftFields(form)
}
};
}


function templatePolicyPatch(form,_y){
const _r=new Set(_y.filter(row=>row.mode!=='objective').map(row=>row.templateId));
const _z=new Set((form.clauseTemplateConfigs||[])
.filter(row=>row.mode!=='objective'&& !_r.has(row.templateId)).map(row=>row.templateId));
if(!_z.size)return{};
if(!_r.size)return{clauseUnknownRatioMaxPercent:'',clauseUnknownRatioSubsetPolicies:[]};
const _10=[];
for(const policy of form.clauseUnknownRatioSubsetPolicies||[]){
const _11=policy.templateIds||[];
const templateIds=_11.filter(id=> !_z.has(id));
if(!_11.length||templateIds.length)_10.push({...policy,templateIds});
}
return{clauseUnknownRatioSubsetPolicies:_10};
}

function mergePendingTemplateConfig(form={}){
const templateConfigs=[...(form.clauseTemplateConfigs||[])];
const _12=buildPendingTemplateConfigForSave(form);
if(_12.status!=='ready'){
return{
ok:_12.status!=='invalid',
message:_12.message||'',
templateConfigs:normalizeTemplateConfigsForSave(templateConfigs)
};
}

const _w=Number(form.clauseTemplateConfigEditingIndex);
if(templateConfigs.some((_6,_p)=>_p!==_w
&&String(_6.templateId||'').trim()===_12.config.templateId)){
return{ok:false,message:_2.copy_6a36edd369};
}
if(_w>=0&&templateConfigs[_w]){
templateConfigs[_w]=_12.config;
}else{
templateConfigs.push(_12.config);
}

return{
ok:true,
message:'',
templateConfigs:normalizeTemplateConfigsForSave(templateConfigs)
};
}

function hasPendingRuleClauseDraft(form={}){
return Number(form.clauseEditingIndex)>=0
||String(form.clauseTargetIdentityId||'').trim()
||form.clauseRequireAllComplete===true
||String(form.clauseTemplateId||'').trim()
||(Array.isArray(form.clauseTemplateConfigs)&&form.clauseTemplateConfigs.length>0)
||(form.isRuleClauseEditorVisible&&String(form.clauseScope||RULE_SCOPE_OPTIONS[0].value)!==RULE_SCOPE_OPTIONS[0].value);
}

function buildRuleClausesForSave(form={}){
const clauses=Array.isArray(form.clauses)
?form.clauses.map((_6)=>normalizeClauseForEdit(_6))
:[];
if(!hasPendingRuleClauseDraft(form)){
return{
ok:true,
clauses,
message:''
};
}

const _13=mergePendingTemplateConfig(form);
if(!_13.ok){
return{
ok:false,
clauses,
message:_13.message
};
}

const _14=String(form.clauseScope||RULE_SCOPE_OPTIONS[0].value);
const _15=_14==='criteria'||_14==='assignments';
const targetIdentityId=_15?'':String(form.clauseTargetIdentityId||'').trim();
const targetIdentity=_15?'':String(form.clauseTargetIdentity||'').trim();
if(_14==='assignments'&& !(form.clauseTargetAssignmentIds||[]).length)return{ok:false,clauses,message:_1.participantScope.targetsRequired};
if(!_15&& !['all_objects','object_groups','specific_objects'].includes(_14)&&_14!=='all_people'&&_14.indexOf('_all')=== -1&& !targetIdentityId){
return{
ok:false,
clauses,
message:_3.copy_7151fd51a0
};
}

if(_14==='specific_objects'&&!(form.clauseObjectIds||[]).length)return{ok:false,clauses,message:_1.objectsRequired};
if(_14==='object_groups'&&!(form.clauseGroupNames||[]).length)return{ok:false,clauses,message:_1.objectGroupsRequired};
const _16={
objectIds:_14==='specific_objects'?(form.clauseObjectIds||[]).slice():[],groupNames:_14==='object_groups'?(form.clauseGroupNames||[]).slice():[],
natureIds:_15||['all_objects','object_groups','specific_objects'].includes(_14)?null:(Array.isArray(form.clauseNatureIds)?form.clauseNatureIds.slice():null),
...(_14==='criteria'?{targetCriteria:form.clauseTargetCriteria}:{}),
...(_14==='assignments'?{targetAssignmentIds:form.clauseTargetAssignmentIds.slice()}:{}),
scopeType:_14,
scopeLabel:getScopeLabel(_14),
targetIdentityId,
targetIdentity,
requireAllComplete:form.clauseRequireAllComplete===true,
unknownRatioPolicies:[],
templateConfigs:_13.templateConfigs
};
const _17=_16.templateConfigs.filter(config=>config.mode!=='objective').map(config=>config.templateId).sort();
const _18={...form,...templatePolicyPatch(form,_16.templateConfigs)};
const _19=String(_18.clauseUnknownRatioMaxPercent==null?'':_18.clauseUnknownRatioMaxPercent).trim();
if(_19&&_17.length){
const _1a=Number(_19);
if(!/^\d+(\.\d{1,2})?$/.test(_19)
|| !Number.isFinite(_1a)||_1a<0||_1a>100){
return{ok:false,clauses,message:_1.unknownRatio.policy.validation.invalidPercent};
}
_16.unknownRatioPolicies.push({
scopeType:'clause_all',
templateIds:_17,
maxPercent:Math.round(_1a*100)/100
});
}
const _1b=new Set(_16.unknownRatioPolicies.map(policy=>policy.scopeType+'::'+policy.templateIds.slice().sort().join('|')));
for(const sourcePolicy of _17.length&&Array.isArray(_18.clauseUnknownRatioSubsetPolicies)?_18.clauseUnknownRatioSubsetPolicies:[]){
const _1c=String(sourcePolicy.maxPercent==null?'':sourcePolicy.maxPercent).trim();
const _1d=[...new Set(Array.isArray(sourcePolicy.templateIds)?sourcePolicy.templateIds:[])].sort();
if(!_1c&& !_1d.length)continue;
const _9=Number(_1c);
if(!_1c|| !/^\d+(\.\d{1,2})?$/.test(_1c)
|| !Number.isFinite(_9)||_9<0||_9>100){
return{ok:false,clauses,message:_1.unknownRatio.policy.validation.invalidPercent};
}
if(!_1d.length){
return{ok:false,clauses,message:_1.unknownRatio.policy.validation.templateRequired};
}
if(_1d.some(id=> !_17.includes(id))){
return{ok:false,clauses,message:_1.unknownRatio.policy.validation.removeTemplateBlocked};
}
const scopeType=_1d.length===_17.length?'clause_all':'clause_templates';
const key=scopeType+'::'+_1d.join('|');
if(_1b.has(key)){
return{ok:false,clauses,message:_1.unknownRatio.policy.validation.duplicate};
}
_1b.add(key);
_16.unknownRatioPolicies.push({
scopeType,
templateIds:_1d,
maxPercent:Math.round(_9*100)/100
});
}
const _w=Number(form.clauseEditingIndex);
if(_w>=0&&clauses[_w]){
clauses[_w]=_16;
}else{
const _1e=clauses.some((_6)=>(
_6.scopeType===_16.scopeType
&&JSON.stringify(_6.objectIds||[])===JSON.stringify(_16.objectIds)
&&JSON.stringify(_6.groupNames||[])===JSON.stringify(_16.groupNames)
&&_6.targetIdentityId===_16.targetIdentityId
&&JSON.stringify(_6.targetCriteria)===JSON.stringify(_16.targetCriteria)
&&JSON.stringify(_6.targetAssignmentIds)===JSON.stringify(_16.targetAssignmentIds)
&&JSON.stringify(_6.natureIds)===JSON.stringify(_16.natureIds)
&&_6.requireAllComplete===_16.requireAllComplete
&&JSON.stringify(_6.templateConfigs||[])===JSON.stringify(_16.templateConfigs)
));
if(!_1e){
clauses.push(_16);
}
}

return{
ok:true,
clauses,
message:''
};
}

function hasSubjectiveRuleClause(clauses){
return clauses.some(clause=>(clause.templateConfigs||[]).some(config=>config.mode!=='objective'));
}

function buildScorerUnknownRatioPolicy(_1f,clauses){
if(clauses&& !hasSubjectiveRuleClause(clauses))return{ok:true,policy:null};
const raw=String(_1f==null?'':_1f).trim();
if(!raw)return{ok:true,policy:null};
const _1g=Number(raw);
if(!/^\d+(\.\d{1,2})?$/.test(raw)
|| !Number.isFinite(_1g)||_1g<0||_1g>100){
return{ok:false,policy:null,message:_1.unknownRatio.policy.validation.invalidPercent};
}
return{ok:true,policy:{scopeType:'scorer_total',maxPercent:Math.round(_1g*100)/100}};
}

function buildRuleClausesForBatchApply(form={}){
const clauses=Array.isArray(form.clauses)
?form.clauses.map((_6)=>normalizeClauseForEdit(_6))
:[];
return{
ok:clauses.length>0,
clauses,
message:clauses.length?'':_3.copy_30a324d851
};
}

function buildRuleClauseText(clause={}){
const _1h=getScopeLabel(clause.scopeType)||_3.copy_f8d4dcaa31;
const _1i=clause.targetIdentity?_3.targetIdentitySummary(clause.targetIdentity):'';
const _1j=clause.requireAllComplete?_3.copy_a610bcb008:_3.copy_67c8d6955e;
const _1k=(clause.templateConfigs||[]).length
?(clause.templateConfigs||[])
.map((config)=>localeFormat(_3.copy_6a6e8afeff,[config.templateName||_3.copy_a3c996a525,config.weight,config.sortOrder]))
.join('、')
:_3.copy_52740940a5;
return[_1h,_1i,_1j,_1k].filter(Boolean).join('；');
}

function buildRuleListItem(rule={}){
const clauses=(rule.clauses||[]).map((_6)=>normalizeClauseForEdit(_6));
const unknownRatioSummaries=[];
if(rule.scorerUnknownRatioPolicy&&hasSubjectiveRuleClause(clauses)){
unknownRatioSummaries.push(_1.unknownRatio.policy.summary.scorerTotal({
maxPercent:rule.scorerUnknownRatioPolicy.maxPercent
}));
}
clauses.forEach((clause)=>{
(clause.unknownRatioPolicies||[]).forEach((policy)=>{
if(policy.scopeType==='clause_all'){
unknownRatioSummaries.push(_1.unknownRatio.policy.summary.clauseAll({
maxPercent:policy.maxPercent
}));
return;
}
const _1d=new Set(policy.templateIds||[]);
const templateNames=(clause.templateConfigs||[])
.filter((config)=>_1d.has(config.templateId))
.map((config)=>config.templateName||_3.copy_a3c996a525)
.join('、');
unknownRatioSummaries.push(_1.unknownRatio.policy.summary.partial({
templateNames,
maxPercent:policy.maxPercent
}));
});
});
return{
id:String(rule.id||'').trim(),
scorerSelection:rule.scorerSelection||'conditions',scorerAssignmentIds:(rule.scorerAssignmentIds||[]).slice(),
scorerCriteria:rule.scorerCriteria||null,
activityId:String(rule.activityId||'').trim(),
activityName:String(rule.activityName||'').trim(),
scorerDepartmentId:String(rule.scorerDepartmentId||'').trim(),
scorerDepartment:String(rule.scorerDepartment||'').trim(),
scorerIdentityId:String(rule.scorerIdentityId||'').trim(),
scorerIdentity:String(rule.scorerIdentity||'').trim(),
natureIds:Array.isArray(rule.natureIds)?rule.natureIds.slice():null,
allowSelfAssessment:rule.allowSelfAssessment!==false,
scorerUnknownRatioPolicy:rule.scorerUnknownRatioPolicy||null,
unknownRatioSummaries,
clauses,
ruleCount:clauses.length,
clausesText:clauses.length
?clauses.map((clause)=>buildRuleClauseText(clause)).join(' | ')
:_3.copy_06c9003301
};
}

function markSelectedRules(ruleList=[],selectedRuleIds=[]){
const _1l=new Set((selectedRuleIds||[]).map((_6)=>String(_6)));
return(ruleList||[]).map((_6)=>({
..._6,
isSelected:_1l.has(String(_6.id||''))
}));
}

function createSelectedRuleIdMap(selectedRuleIds=[]){
return(selectedRuleIds||[]).reduce((map,_6)=>{
const id=String(_6||'').trim();
if(id){
map[id]=true;
}
return map;
},{});
}

function emptyRuleFilters(){
return{
department:_3.copy_31d4595959,
identity:_3.copy_31d4595959
};
}

function buildRuleFilterOptions(ruleList=[]){
const _1m=[];
const _1n=[];
const _1o=new Set();
const _1p=new Set();

(ruleList||[]).forEach((_6)=>{
for(const[department,identity]of _6.filterPairs||[[_6.scorerDepartment,_6.scorerIdentity]]){
if(department&& !_1o.has(department)){
_1o.add(department);
_1m.push(department);
}
if(identity&& !_1p.has(identity)){
_1p.add(identity);
_1n.push(identity);
}
}
});

return{
departments:[_3.copy_31d4595959,..._1m.sort((a,b)=>a.localeCompare(b,'zh-CN'))],
identities:[_3.copy_31d4595959,..._1n.sort((a,b)=>a.localeCompare(b,'zh-CN'))]
};
}

function normalizeRuleFilters(filters={},filterOptions=buildRuleFilterOptions()){
const department=(filterOptions.departments||[]).includes(filters.department)?filters.department:_3.copy_31d4595959;
const identity=(filterOptions.identities||[]).includes(filters.identity)?filters.identity:_3.copy_31d4595959;
return{
department,
identity
};
}

function filterRuleList(ruleList=[],filters=emptyRuleFilters()){
return(ruleList||[]).filter((_6)=>{
const _1q=filters.department&&filters.department!==_3.copy_31d4595959;
const _1r=filters.identity&&filters.identity!==_3.copy_31d4595959;
if(!_1q&& !_1r)return true;
return(_6.filterPairs||[[_6.scorerDepartment,_6.scorerIdentity]]).some(([department,identity])=>
(!_1q||department===filters.department)&&(!_1r||identity===filters.identity));
});
}

function buildResultFilterOptions(values=[]){
return[_3.copy_31d4595959,...values.filter(Boolean)];
}

function showShortToast(title,icon='none'){
appToast.showToast({
title,
icon
});
}

function getErrorText(_1s,fallback){
return getApiErrorText(_1s,fallback);
}

const _1t=[
{value:'all',label:_3.hrSearchAllCore},
{value:'name',label:_3.hrSearchName},
{value:'studentId',label:_3.hrSearchStudentId},
{value:'assignmentNature',label:_3.hrAssignmentNature},
{value:'department',label:_3.hrSearchDepartment},
{value:'identity',label:_3.hrSearchIdentity},
{value:'workGroup',label:_3.hrSearchWorkGroup},
{value:'membershipStatus',label:_3.hrSearchMembershipStatus},
{value:'accountStatus',label:_3.hrSearchAccountStatus},
{value:'profileStatus',label:_3.hrSearchProfileStatus}
];

const _1u=[
{value:'name_asc',label:_3.hrSortNameAsc},
{value:'student_id_asc',label:_3.hrSortStudentIdAsc},
{value:'membership_status',label:_3.hrSortMembershipStatus},
{value:'assignment_count_desc',label:_3.hrSortAssignmentCount},
{value:'profile_status',label:_3.hrSortProfileStatus},
{value:'joined_at_desc',label:_3.hrSortJoinedAt},
{value:'left_at_desc',label:_3.hrSortLeftAt}
];
const HR_PROFILE_STATUS_OPTIONS=[
_3.hrProfilePending,
_3.hrProfileApproved,
_3.hrProfileRejected,
_3.hrProfileNone
];

function emptyHrProfileFilters(){
return{
searchField:'all',
keyword:'',
membershipStatuses:[],
positionStates:[],
assignmentNatures:[],
departments:[],
identities:[],
workGroups:[],
profileStatuses:[],
completenessStates:[],
accountStates:[],
bindingStates:[],
sortMode:'name_asc'
};
}

function hrDirectoryQueryOptions(rows){
const _1v=rows.some(row=>row.studentId);
return{
searchFields:_1v?_1t:_1t.filter(_6=>_6.value!=='studentId'),
sortModes:_1v?_1u:_1u.filter(_6=>_6.value!=='student_id_asc')
};
}

function emptyHrProfileFilterOptions(){
return{
...hrDirectoryQueryOptions([]),
membershipStatuses:[],
positionStates:[],
assignmentNatures:[],
departments:[],
identities:[],
workGroups:[],
profileStatuses:[],
completenessStates:[],
accountStates:[],
bindingStates:[]
};
}

function getHrProfileReviewStatus(_6){

if(_6.reviewStatus!==undefined)return _6.reviewStatus||'';
return _6.auditStatus==='none'?'':_6.auditStatus||'';
}

function getHrProfileStatusOrder(_1w){
if(_1w==='pending'){
return 0;
}
if(_1w==='none'){
return 1;
}
if(_1w==='approved'){
return 2;
}
return 3;
}

function normalizeAssignmentFilterTuple(_1x){
const _1y=_1x||{};
const department=String(_1y.department||_1y.departmentName||'');
const identity=String(_1y.identityCategoryName||_1y.identity||_1y.identityName||'');
const workGroup=String(_1y.workGroup||_1y.workGroupName||'');
const _1z=String(_1y.departmentId||'');
const _20=String(_1y.identityCategoryId||_1y.identityId||'');
const _21=String(_1y.workGroupId||'');
const departmentValue=_1z||(department?'legacy-department:'+department:'');
const identityValue=_20||(identity?'legacy-identity:'+identity:'');
const workGroupValue=_21||(workGroup
?'legacy-work-group:'+(_1z||department)+':'+workGroup
:'');
return{
assignmentNature:String(_1y.assignmentNature||_1y.assignmentKind||''),
assignmentNatureLabel:String(_1y.assignmentNatureLabel||''),
department,
departmentValue,
identity,
identityValue,
workGroup,
workGroupValue
};
}

function addFilterOption(_22,value,label){
if(!value|| !label||_22.has(value))return;
_22.set(value,{value,label});
}

function buildHrProfileFilterOptions(rows=[]){
const _23=new Map();
const _24={staff:_3.hrNatureStaff,liaison:_3.hrNatureLiaison,other:_3.hrNatureOther};
const _1m=new Map();
const _1n=new Map();
const _25=new Map();

rows.forEach((_6)=>{
const _26=Array.isArray(_6.assignments)?_6.assignments:[];
_26.forEach((_1x)=>{
const _27=normalizeAssignmentFilterTuple(_1x);
addFilterOption(_23,_27.assignmentNature,_27.assignmentNatureLabel||_24[_27.assignmentNature]);
addFilterOption(_1m,_27.departmentValue,_27.department);
addFilterOption(_1n,_27.identityValue,_27.identity);
if(_27.workGroupValue&&_27.workGroup&& !_25.has(_27.workGroupValue)){
_25.set(_27.workGroupValue,{
value:_27.workGroupValue,label:_27.workGroup,departmentName:_27.department,departmentId:_27.departmentValue
});
}
});
});

const option=(value,label)=>({value,label});
const sortOptions=(_22)=>Array.from(_22.values()).sort((a,b)=>(
String(a.label).localeCompare(String(b.label),'zh-CN')||String(a.value).localeCompare(String(b.value))
));
return{
...hrDirectoryQueryOptions(rows),
membershipStatuses:[option('active',_3.hrMembershipActive),option('left',_3.hrMembershipLeft)],
positionStates:[option('with_position',_3.hrWithPosition),option('without_position',_3.hrWithoutPosition)],
assignmentNatures:sortOptions(_23),
departments:sortOptions(_1m),
identities:sortOptions(_1n),
workGroups:sortOptions(_25),
profileStatuses:[
option('pending',_3.hrProfilePending),option('approved',_3.hrProfileApproved),
option('rejected',_3.hrProfileRejected),option('none',_3.hrProfileNone)
],
completenessStates:[option('complete',_3.hrProfileComplete),option('incomplete',_3.hrProfileIncomplete)],
accountStates:[
option('verified',_3.hrAccountActive),
option('pending_verification',_3.hrAccountPendingVerification),
option('recovery_required',_3.hrAccountRecoveryRequired),
option('frozen',_3.hrAccountFrozen),
option('unbound',_3.hrAccountUnbound),
option('unknown',_3.hrAccountUnknown)
],
bindingStates:rows.some(row=>row.wxBindStatus==='bound'||row.wxBindStatus==='unbound')
?[option('bound',_3.hrBindingBound),option('unbound',_3.hrBindingUnbound)]
:[]
};
}

function applyHrProfileFilters(rows=[],filters=emptyHrProfileFilters()){
const _28=String(filters.keyword||'').trim().toLowerCase();
const field=filters.searchField||'all';
const matches=value=>String(value||'').toLowerCase().includes(_28);
const selected=(key)=>Array.isArray(filters[key])?filters[key]:[];
const includesSelected=(key,value)=> !selected(key).length||selected(key).includes(value);
const _29={staff:_3.hrNatureStaff,liaison:_3.hrNatureLiaison,other:_3.hrNatureOther};
const _2a=selected('assignmentNatures').length||selected('departments').length
||selected('identities').length||selected('workGroups').length;
const matchesAssignment=_27=>includesSelected('assignmentNatures',_27.assignmentNature)
&&includesSelected('departments',_27.departmentValue)
&&includesSelected('identities',_27.identityValue)
&&includesSelected('workGroups',_27.workGroupValue);
const _2b=(rows||[]).filter((_6)=>{
if(!includesSelected('membershipStatuses',_6.membershipStatus||'active'))return false;
if(!includesSelected('positionStates',Number(_6.assignmentCount||0)>0?'with_position':'without_position'))return false;
if(!includesSelected('profileStatuses',getHrProfileReviewStatus(_6)))return false;
if(!includesSelected('completenessStates',_6.isComplete?'complete':'incomplete'))return false;
if(!includesSelected('accountStates',_6.accountState||'unbound'))return false;
if(!includesSelected('bindingStates',_6.wxBindStatus))return false;
const _26=Array.isArray(_6.assignments)?_6.assignments:[];
const _2c=_2a
?_26.map(normalizeAssignmentFilterTuple).filter(matchesAssignment)
:_26;
if(_2a&& !_2c.length)return false;
if(!_28)return true;
if(field==='name'||field==='studentId')return matches(_6[field]);
if(field==='membershipStatus')return matches(_6.membershipStatusText);
if(field==='accountStatus')return matches(_6.accountStateText);
if(field==='profileStatus')return matches(_6.auditStatusText);

const _2d=_2c.map(_1x=>{
const _27=_2a?_1x:normalizeAssignmentFilterTuple(_1x);
const _2e=_27.assignmentNatureLabel||_29[_27.assignmentNature]||'';
if(field==='assignmentNature')return _2e;
if(field==='department'||field==='identity'||field==='workGroup')return _27[field];
return[_2e,_27.department,_27.identity,_27.workGroup].filter(Boolean).join(' ');
}).join(' ');
return field==='all'
?matches([_6.name,_6.studentId,_2d,_6.membershipStatusText,_6.accountStateText,_6.auditStatusText].join(' '))
:matches(_2d);
});
const dateValue=(value)=>value?new Date(value).getTime()||0:0;
return _2b.sort((a,b)=>{
const _h=filters.sortMode||'name_asc';
if(_h==='student_id_asc')return String(a.studentId||'').localeCompare(String(b.studentId||''),'zh-CN');
if(_h==='membership_status')return String(a.membershipStatus||'').localeCompare(String(b.membershipStatus||''))||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_h==='assignment_count_desc')return Number(b.assignmentCount||0)-Number(a.assignmentCount||0)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_h==='profile_status')return getHrProfileStatusOrder(getHrProfileReviewStatus(a))-getHrProfileStatusOrder(getHrProfileReviewStatus(b))||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_h==='joined_at_desc')return dateValue(b.joinedAt)-dateValue(a.joinedAt)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_h==='left_at_desc')return dateValue(b.leftAt)-dateValue(a.leftAt)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
return String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
});
}

function emptyResultFilters(){
return{
department:_3.copy_31d4595959,
identity:_3.copy_31d4595959,
workGroup:_3.copy_31d4595959,
viewMode:'overview',
sortMode:'score_desc'
};
}

function isValidDateString(value){
return Boolean(normalizeDateLiteral(value));
}

function isValidDateTimeValue(value){
return Boolean(normalizeDateTimeInstant(value));
}

function getNumericLength(value){
return String(value||'').replace(/^[+-]/,'').replace('.','').length;
}

function getProfileFieldTypeLabel(type){
if(type==='number'){
return _3.copy_dfb6c2130f;
}
if(type==='sequence'){
return _3.copy_5f0b7c7728;
}
if(type==='date'){
return _3.copy_45d46b9df2;
}
if(type==='phone'){
return _3.copy_8e0c2b3066;
}
if(type==='email'){
return _3.copy_138db9568c;
}
return _3.copy_7dd268a8b6;
}

function buildFieldHint(field={}){
if(field.type==='text'&&((field.minLength!=null&&field.minLength!=='')||(field.maxLength!=null&&field.maxLength!==''))){
const _2f=[];
if(field.minLength!=null&&field.minLength!==''){
_2f.push(localeFormat(_3.copy_3f8754b30b,[field.minLength]));
}
if(field.maxLength!=null&&field.maxLength!==''){
_2f.push(localeFormat(_3.copy_451c378411,[field.maxLength]));
}
return localeFormat(_3.copy_4be5ecab0a,[_2f.join('，')]);
}

if(field.type==='number'){
const _2g=field.allowDecimal===false?_3.copy_a3dea6ada5:_3.copy_ad3542efbf;
if(field.numberRule==='length_range'&&((field.minDigits!=null&&field.minDigits!=='')||(field.maxDigits!=null&&field.maxDigits!==''))){
const _2f=[];
if(field.minDigits!=null&&field.minDigits!==''){
_2f.push(localeFormat(_3.copy_3f8754b30b,[field.minDigits]));
}
if(field.maxDigits!=null&&field.maxDigits!==''){
_2f.push(localeFormat(_3.copy_451c378411,[field.maxDigits]));
}
return localeFormat(_3.copy_d55da089ba,[_2f.join('，'),_2g]);
}
if((field.minValue!=null&&field.minValue!=='')||(field.maxValue!=null&&field.maxValue!=='')){
const _2f=[];
if(field.minValue!=null&&field.minValue!==''){
_2f.push(localeFormat(_3.copy_82f906c927,[field.minValue]));
}
if(field.maxValue!=null&&field.maxValue!==''){
_2f.push(localeFormat(_3.copy_5a2de860a6,[field.maxValue]));
}
return localeFormat(_3.copy_62b07016a8,[_2f.join('，'),_2g]);
}
return _2g;
}

if(field.type==='date'){
return _3.copy_fd57aa07b7;
}

if(field.type==='datetime'){
return _3.profileFieldHintDatetime;
}

if(field.type==='phone'){
return _3.copy_388528b146;
}

if(field.type==='email'){
return _3.copy_4dbdb20d7c;
}

return'';
}

function validateProfileField(field={},_d){
const value=normalizeEmptyValue(_d);

if(!value){
return'';
}

if(field.type==='text'){
const _2h=Array.from(value).length;
if(field.minLength!=null&&field.minLength!==''&&_2h<field.minLength){
return localeFormat(_3.copy_245abb6cb3,[field.label,field.minLength]);
}
if(field.maxLength!=null&&field.maxLength!==''&&_2h>field.maxLength){
return localeFormat(_3.copy_0d42479c01,[field.label,field.maxLength]);
}
}

if(field.type==='number'){
if(field.allowDecimal===false&& !/^[+-]?\d+$/.test(value)){
return localeFormat(_3.copy_8d49f37a37,[field.label]);
}
const _2i=Number(value);
if(!Number.isFinite(_2i)){
return localeFormat(_3.copy_952bf81d5f,[field.label]);
}
if(field.numberRule==='length_range'){
const _2j=getNumericLength(value);
if(field.minDigits!=null&&field.minDigits!==''&&_2j<field.minDigits){
return localeFormat(_3.copy_8d415deaa0,[field.label,field.minDigits]);
}
if(field.maxDigits!=null&&field.maxDigits!==''&&_2j>field.maxDigits){
return localeFormat(_3.copy_8ce15854f9,[field.label,field.maxDigits]);
}
}else{
if(field.minValue!=null&&field.minValue!==''&&_2i<field.minValue){
return localeFormat(_3.copy_2c1cbd4cee,[field.label,field.minValue]);
}
if(field.maxValue!=null&&field.maxValue!==''&&_2i>field.maxValue){
return localeFormat(_3.copy_3f2df8f2ed,[field.label,field.maxValue]);
}
}
}

if(field.type==='sequence'&&Array.isArray(field.options)&&field.options.length&&field.options.indexOf(value)=== -1){
return localeFormat(_3.copy_8a0bd4d5b9,[field.label]);
}

if(field.type==='date'&& !isValidDateString(value)){
return localeFormat(_3.copy_993602ff18,[field.label]);
}

if(field.type==='datetime'&& !isValidDateTimeValue(value)){
return localeFormat(_3.copy_993602ff18,[field.label]);
}

if(field.type==='phone'&& !/^1[3-9]\d{9}$/.test(value)){
return localeFormat(_3.copy_9973008adb,[field.label]);
}

if(field.type==='email'&& !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)){
return localeFormat(_3.copy_9973008adb,[field.label]);
}

return'';
}

function tryParseDateValue(value){
const _2k=normalizeDateLiteral(value);
if(!_2k)return null;
const _2f=_2k.split('-').map((_6)=>Number(_6));
return{year:_2f[0],month:_2f[1],day:_2f[2]};
}

function detectFieldTypeFromValues(values){
let _2l=(values||[]).filter(function(v){return String(v||'').trim()!=='';});
if(!_2l.length)return'text';

let _2m=true;
let _2n=true;
let _2o=true;
let _2p=true;

const _2q=detectColumnDateType(_2l);
if(_2q)return _2q;

for(let i=0;i<_2l.length;i++){
let v=String(_2l[i]).trim();
if(!tryParseDateValue(v))_2m=false;
if(!/^1[3-9]\d{9}$/.test(v))_2n=false;
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))_2o=false;
if(!isFinite(Number(v))||v==='')_2p=false;
}

if(_2m)return'date';
if(_2n)return'phone';
if(_2o)return'email';
if(_2p)return'number';
return'text';
}

let _2r=['null','NULL','Null',_3.copy_54e953f1bb,_3.copy_da3d159c7a,'N/A','NA','n/a','na','-','—','none','None','/','\\'];

function normalizeEmptyValue(value){
let v=String(value==null?'':value).trim();
if(!v)return'';
if(_2r.indexOf(v)!== -1)return'';
return v;
}

function getFieldTypeDisplayName(_2s){
let ft=(_2s&&_2s.type)||'text';
let option=PROFILE_FIELD_TYPE_OPTIONS.find(function(_6){return _6.value===ft;});
return option?option.label:_3.copy_12e5c96d1e;
}

function getFieldTypeLabelForTarget(_2t,_2u){
if(!_2t||_2t==='ignore')return'—';
if(_2t==='name'||_2t==='studentId'||_2t==='department'
||_2t==='identity'||_2t==='workGroup'){
return _3.copy_12e5c96d1e;
}
let _2v=_2u||[];
for(let i=0;i<_2v.length;i++){
if(_2v[i].id===_2t)return getFieldTypeDisplayName(_2v[i]);
}
return _3.copy_12e5c96d1e;
}

function validateCsvValueAgainstField(value,_2s){
let v=normalizeEmptyValue(value);
let _2w=(_2s&&_2s.type)||'text';
let _2x=getFieldTypeDisplayName(_2s);
const _2y=String(_2s&&_2s.label||_2x);

if(!v)return{ok:true};

if(_2w==='text'){
if(_2s.minLength&&v.length<Number(_2s.minLength)){
return{ok:false,reason:localeFormat(_3.copy_245abb6cb3,[_2y,_2s.minLength]),fieldType:_2x};
}
if(_2s.maxLength&&v.length>Number(_2s.maxLength)){
return{ok:false,reason:localeFormat(_3.copy_0d42479c01,[_2y,_2s.maxLength]),fieldType:_2x};
}
return{ok:true};
}

if(_2w==='number'){
if(_2s.allowDecimal===false&& !/^[+-]?\d+$/.test(v)){
return{ok:false,reason:_3.copy_007b4d4286,fieldType:_2x};
}
let num=Number(v);
if(!isFinite(num))return{ok:false,reason:_3.copy_d208f302ad,fieldType:_2x};
if(_2s.numberRule==='length_range'){
let _2z=String(v).replace(/^[+-]/,'').replace('.','').length;
if(_2s.minDigits&&_2z<Number(_2s.minDigits)){
return{ok:false,reason:localeFormat(_3.copy_8d415deaa0,[_2y,_2s.minDigits]),fieldType:_2x};
}
if(_2s.maxDigits&&_2z>Number(_2s.maxDigits)){
return{ok:false,reason:localeFormat(_3.copy_8ce15854f9,[_2y,_2s.maxDigits]),fieldType:_2x};
}
}else{
if(_2s.minValue!==''&&_2s.minValue!=null&&num<Number(_2s.minValue)){
return{ok:false,reason:localeFormat(_3.copy_2c1cbd4cee,[_2y,_2s.minValue]),fieldType:_2x};
}
if(_2s.maxValue!==''&&_2s.maxValue!=null&&num>Number(_2s.maxValue)){
return{ok:false,reason:localeFormat(_3.copy_3f2df8f2ed,[_2y,_2s.maxValue]),fieldType:_2x};
}
}
return{ok:true};
}

if(_2w==='sequence'){
let _30=[];
if(Array.isArray(_2s.options)){
_30=_2s.options;
}else if(_2s.optionsText){
_30=String(_2s.optionsText).split(/[\n,]/).map(function(s){return s.trim();}).filter(function(s){return s;});
}
if(_30.length&&_30.indexOf(v)=== -1){
return{ok:false,reason:_3.copy_821b3229b0,fieldType:_2x};
}
return{ok:true};
}

if(_2w==='date'){
if(!normalizeDateLiteral(v))return{ok:false,reason:_3.copy_a1eb0bc51c,fieldType:_2x};
return{ok:true};
}

if(_2w==='datetime'){
if(!normalizeDateTimeInstant(v))return{ok:false,reason:_3.copy_a1eb0bc51c,fieldType:_2x};
return{ok:true};
}

if(_2w==='phone'){
if(!/^1[3-9]\d{9}$/.test(v))return{ok:false,reason:_3.copy_332cb0e0e9,fieldType:_2x};
return{ok:true};
}

if(_2w==='email'){
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return{ok:false,reason:_3.copy_0ce7e15a71,fieldType:_2x};
return{ok:true};
}

return{ok:true};
}

function jaccardCharSimilarity(a,b){
return _4.jaccardCharSimilarity(a,b);
}

function autoMapCsvColumn(_31,_2u){
let h=String(_31||'').trim().toLowerCase();
if(!h)return'ignore';
let _32=0.4;

let _33=[
{target:'name',aliases:[_3.copy_3c946202ff,'name']},
{target:'studentId',aliases:[_3.copy_cbb853db1b,'studentid','student id']},
{target:'department',aliases:[_3.copy_027e560285,_3.copy_62f8e70200,_3.copy_bc011e4e3b,_3.copy_a98e7f3519,'department']},
{target:'identity',aliases:[_3.copy_51b18db06b,_3.copy_474f638a6f,'identity']},
{target:'workGroup',aliases:[_3.copy_6e82088dd6,_3.copy_be736f763d,_3.copy_7b66955494,'workgroup','work group']}
];

function scoreCandidates(_34,_1y){
let _35=null;
for(let i=0;i<_34.length;i++){
let _36=_34[i];
let _37=_36.aliases||[_36.label||''];
for(let j=0;j<_37.length;j++){
let _38=String(_37[j]||'').trim().toLowerCase();
if(!_38)continue;
const _39=_4.scoreFieldLabels(h,_38).score;
if(_39>=_32){
if(!_35||_39>_35.score){
_35={target:_36.target||_36.id,score:_39,source:_1y};
}else if(_39===_35.score&&_1y==='ext'&&_35.source==='basic'){
_35={target:_36.target||_36.id,score:_39,source:_1y};
}
}
}
}
return _35;
}

let _3a=scoreCandidates(_33,'basic');

let _3b=[];
let _2v=_2u||[];
for(let i=0;i<_2v.length;i++){
_3b.push({target:_2v[i].id,aliases:[_2v[i].label]});
}
let _3c=scoreCandidates(_3b,'ext');

let _3d=null;
if(_3a&&_3c){
if(_3c.score>_3a.score){
_3d=_3c;
}else if(_3a.score>_3c.score){
_3d=_3a;
}else{
_3d=_3c;
}
}else{
_3d=_3a||_3c;
}

return _3d?_3d.target:'ignore';
}

function buildCsvMappingOptions(_2u){
let _3e=[_3.copy_d7f0ba5c5a,_3.copy_3c946202ff,_3.copy_cbb853db1b,_3.copy_62f8e70200,_3.copy_474f638a6f,_3.copy_41b3f85916];
let values=['ignore','name','studentId','department','identity','workGroup'];
let _2v=_2u||[];
for(let i=0;i<_2v.length;i++){
_3e.push('→ '+_2v[i].label+_3.copy_06bb0a0ac7);
values.push(_2v[i].id);
}
return{labels:_3e,values:values};
}

function getOptionIndex(values,_2t){
for(let i=0;i<values.length;i++){
if(values[i]===_2t)return i;
}
return 0;
}

function refreshCsvMappingOptions(rows,_2u){
let _3f=buildCsvMappingOptions(_2u);
let _3g={};
let _3h=rows||[];
for(let i=0;i<_3h.length;i++){
let _2t=_3h[i]&&_3h[i].target;
if(_2t&&_2t!=='ignore')_3g[_2t]=i;
}

let _3i=[];
for(let rowIndex=0;rowIndex<_3h.length;rowIndex++){
let _3j=_3h[rowIndex]||{};
let _3e=[];
let values=[];
for(let optionIndex=0;optionIndex<_3f.values.length;optionIndex++){
let value=_3f.values[optionIndex];
if(value!=='ignore'&&_3g[value]!==undefined&&_3g[value]!==rowIndex){
continue;
}
_3e.push(_3f.labels[optionIndex]);
values.push(value);
}
let _2t=_3j.target||'ignore';
if(values.indexOf(_2t)=== -1)_2t='ignore';
let _3k=getOptionIndex(values,_2t);
_3i.push({
columnIndex:_3j.columnIndex,
columnKey:_3j.columnKey,
header:_3j.header,
target:_2t,
fieldTypeLabel:getFieldTypeLabelForTarget(_2t,_2u),
sampleValue:_3j.sampleValue,
mappingLabels:_3e,
mappingValues:values,
optionIndex:_3k,
optionLabel:_3e[_3k]||_3e[0]||_3.copy_e19cf95e29
});
}
return _3i;
}

function buildCsvColumnMapping(_3l,_3m,_2u){
let _3n=buildCsvMappingOptions(_2u);
let rows=[];
let _3g={};

for(let i=0;i<_3l.length;i++){
let _3o=_3l[i];
let _3p=[];

for(let r=1;r<Math.min(_3m.length,6);r++){
let dr=_3m[r]||[];
_3p.push(dr[i]||'');
}

let _2t=autoMapCsvColumn(_3o,_2u);
if(_2t!=='ignore'&&_3g[_2t]!==undefined)_2t='ignore';
if(_2t!=='ignore')_3g[_2t]=i;

rows.push({
columnIndex:i,
columnKey:'column-'+i,
header:_3o,
target:_2t,
sampleValue:_3p.length>0?String(_3p[0]||'').trim():''
});
}
return{
rows:refreshCsvMappingOptions(rows,_2u),
labels:_3n.labels,
values:_3n.values
};
}


module.exports={
objectGroupChoices,objectGroupNames,objectGroupSummary,
TAB_LIST,
TIMEZONE_OPTIONS,
RULE_SCOPE_OPTIONS,
VIEW_SCOPE_OPTIONS,
VIEW_SCOPE_LABEL_MAP,
PROFILE_EDIT_MODE_OPTIONS,
PROFILE_FIELD_TYPE_OPTIONS,
NUMBER_RULE_OPTIONS,
RULE_SCOPE_LABEL_MAP,
toNumber,
TEMPLATE_CSV_FIELDS,
_csvEscapeField,
formatScoreFixed3,
clampNumber,
getProgressColor,
buildProgressFillStyle,
emptyRuleForm,
emptyHrForm,
createEmptyProfileField,
emptyHrProfileTemplateForm,
normalizeHrProfileFieldForForm,
emptyAdminForm,
emptyDepartmentForm,
emptyWorkGroupForm,
emptyIdentityForm,
emptyActivityForm,
createEmptyQuestion,
normalizeTemplateQuestionForForm,
applyTemplateQuestionScoreInput,
emptyTemplateForm,
createLocalInviteCode,
createTemplateConfig,
templateDraftFields,
normalizeClauseForEdit,
moveItem,
refreshTemplateConfigSortOrder,
getScopeLabel,
normalizeTemplateConfigsForSave,
buildPendingTemplateConfigForSave,
templatePolicyPatch,
mergePendingTemplateConfig,
hasPendingRuleClauseDraft,
buildRuleClausesForSave,
buildRuleClausesForBatchApply,
hasSubjectiveRuleClause,
buildScorerUnknownRatioPolicy,
buildRuleClauseText,
buildRuleListItem,
markSelectedRules,
createSelectedRuleIdMap,
emptyRuleFilters,
buildRuleFilterOptions,
normalizeRuleFilters,
filterRuleList,
buildResultFilterOptions,
showShortToast,
getErrorText,
HR_PROFILE_STATUS_OPTIONS,
emptyHrProfileFilters,
emptyHrProfileFilterOptions,
getHrProfileReviewStatus,
getHrProfileStatusOrder,
buildHrProfileFilterOptions,
applyHrProfileFilters,
normalizeAssignmentFilterTuple,
emptyResultFilters,
isValidDateString,
getNumericLength,
getProfileFieldTypeLabel,
buildFieldHint,
validateProfileField,
tryParseDateValue,
detectColumnDateType,
detectFieldTypeFromValues,
normalizeEmptyValue,
getFieldTypeDisplayName,
getFieldTypeLabelForTarget,
validateCsvValueAgainstField,
jaccardCharSimilarity,
autoMapCsvColumn,
buildCsvMappingOptions,
getOptionIndex,
refreshCsvMappingOptions,
buildCsvColumnMapping
};
