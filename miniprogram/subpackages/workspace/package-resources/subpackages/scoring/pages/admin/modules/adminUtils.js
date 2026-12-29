const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../../../../locales/zh-CN/personnelPicker');
const _2=require('../../../../../locales/zh-CN/scoringExtension');
const _3=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const _4=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminUtils');
const{format:localeFormat}=require('../../../../../locales/runtime');
const _5=require('../../../../../utils/hrFieldMatching');
const _6=require('../../../../../utils/scoringScoreOptions');
const{getErrorText:getApiErrorText}=require('../../../../../../../../utils/api');
const{
normalizeDateLiteral,
normalizeDateTimeInstant,
detectColumnDateType
}=require('../../../../../utils/hrProfileDate');




const TAB_LIST=['activities','templates','rules','results','hrInfo','hrTemplates','departments','workGroups','assignmentNatures','identities','admins','settings','publications','auditTemplates','auditStamps','auditSubmissions','auditVerification'];
const TIMEZONE_OPTIONS=[
{value:-12,label:_4.copy_f9cadda36d},
{value:-11,label:_4.copy_4570b42d70},
{value:-10,label:_4.copy_757124dc6b},
{value:-9,label:_4.copy_7cd25c7e87},
{value:-8,label:_4.copy_55c5b5ff7b},
{value:-7,label:_4.copy_ec688c2a7c},
{value:-6,label:_4.copy_a0e4ae632c},
{value:-5,label:_4.copy_4462cb7b00},
{value:-4,label:_4.copy_72c79414ae},
{value:-3,label:_4.copy_cf2edf4e91},
{value:-2,label:_4.copy_657e432e78},
{value:-1,label:_4.copy_2952640fa0},
{value:0,label:_4.copy_609094214c},
{value:1,label:_4.copy_d13ebf61e8},
{value:2,label:_4.copy_2f4c345a3b},
{value:3,label:_4.copy_ab805e8327},
{value:4,label:_4.copy_484de22700},
{value:5,label:_4.copy_b0e703c2d3},
{value:6,label:_4.copy_467bc10285},
{value:7,label:_4.copy_e2418cf46c},
{value:8,label:_4.copy_05746fc036},
{value:9,label:_4.copy_5f0a93e6d5},
{value:10,label:_4.copy_9d0e9da601},
{value:11,label:_4.copy_04e6a36058},
{value:12,label:_4.copy_570fa0981d}
];
const RULE_SCOPE_OPTIONS=[
{value:'same_department_identity',label:_4.copy_e315078ee8},
{value:'same_department_all',label:_4.copy_2603ee59e5},
{value:'same_work_group_identity',label:_4.copy_f9444318ff},
{value:'same_work_group_all',label:_4.copy_12771a58c9},
{value:'identity_only',label:_4.copy_22676ecf45},
{value:'all_people',label:_4.copy_76d431a4dc}
];
const VIEW_SCOPE_OPTIONS=[
{value:'own_results',label:_4.copy_9a4a6e8793},
{value:'same_work_group_identity',label:_4.copy_3787c80077},
{value:'same_work_group_all',label:_4.copy_fd80cc149b},
{value:'same_department_identity',label:_4.copy_c70c40dae1},
{value:'same_department_all',label:_4.copy_8e7c345003},
{value:'all_people',label:_4.copy_1580e09c5c}
];
const VIEW_SCOPE_LABEL_MAP=VIEW_SCOPE_OPTIONS.reduce((map,_7)=>{map[_7.value]=_7.label;return map;},{});
const PROFILE_EDIT_MODE_OPTIONS=[
{value:'direct',label:_4.copy_bc64256f91},
{value:'audit',label:_4.copy_424e9fe3b4},
{value:'readonly',label:_4.copy_a1399ed0a2}
];
const PROFILE_FIELD_TYPE_OPTIONS=[
{value:'text',label:_4.copy_12e5c96d1e},
{value:'number',label:_4.copy_dfb6c2130f},
{value:'sequence',label:_4.copy_f942ac6f2a},
{value:'date',label:_4.copy_45d46b9df2},
{value:'datetime',label:_4.profileFieldTypeDatetime},
{value:'phone',label:_4.copy_8e0c2b3066},
{value:'email',label:_4.copy_138db9568c}
];
const NUMBER_RULE_OPTIONS=[
{value:'value_range',label:_4.copy_4588759d51},
{value:'length_range',label:_4.copy_97fbcb1897}
];

const RULE_SCOPE_LABEL_MAP=RULE_SCOPE_OPTIONS.reduce((map,_7)=>{
map[_7.value]=_7.label;
return map;
},{});

function toNumber(value,fallback=0){
const num=Number(value);
return Number.isFinite(num)?num:fallback;
}

const TEMPLATE_CSV_FIELDS=[
{key:'question',label:_4.questionContent,aliases:[_4.copy_12fc5f1a33,_4.copy_1af596e2ba,_4.copy_b66cf0dd1d,'question']},
{key:'scoreLabel',label:_4.copy_fd0da10351,aliases:[_4.copy_fd0da10351,_4.copy_28d0daa28f,'scoreLabel',_4.copy_1702a69e64,_4.copy_10b1158748]},
{key:'weight',label:_2.unknownRatio.template.questionWeight,aliases:[_2.unknownRatio.template.questionWeight,'weight','questionWeight']},
{key:'allowUnknown',label:_2.unknownRatio.template.allowUnknown,aliases:[_2.unknownRatio.template.allowUnknown,'allowUnknown']},
{key:'minValue',label:_4.copy_e24b33ba5f,aliases:[_4.copy_e24b33ba5f,_4.copy_c741409c82,'minValue','min',_4.copy_9a2cca25f2]},
{key:'startValue',label:_4.initialScore,aliases:[_4.copy_4366ed3bb6,_4.copy_ce2a519308,'startValue','start',_4.copy_62f0d4f3c1]},
{key:'maxValue',label:_4.copy_8ca6566932,aliases:[_4.copy_8ca6566932,_4.copy_fb031f3568,'maxValue','max',_4.copy_103f952a56]},
{key:'stepValue',label:_4.copy_4b62966880,aliases:[_4.copy_4b62966880,_2.scoreOptions.template.legacyColumnAlias,_4.copy_8c44208d45,'stepValue','step',_4.copy_13d5166c86]}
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


function getProgressColor(_8){
const t=clampNumber(toNumber(_8,0),0,100)/100;


let hue;
if(t<0.35)hue=(t/0.35)*30;// 0–35%  red → orange
else if(t<0.65)hue=30+((t-0.35)/0.30)*25;// 35–65% orange → yellow
else hue=55+((t-0.65)/0.35)*85;// 65–100% yellow → green


const sat=85+Math.sin(t*Math.PI)*10;


const _9=50+Math.sin(t*Math.PI)*8;

return`hsl(${Math.round(hue)}, ${Math.round(sat)}%, ${Math.round(_9)}%)`;
}

function buildProgressFillStyle(_8){
const _a=clampNumber(toNumber(_8,0),0,100);
const _b=getProgressColor(_a);
return`width: ${_a}%; background: linear-gradient(90deg, rgba(255,255,255,0.30), ${_b});`;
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
const _c=PROFILE_FIELD_TYPE_OPTIONS.find((_7)=>_7.value===type)||PROFILE_FIELD_TYPE_OPTIONS[0];
const numberRule=field.numberRule||NUMBER_RULE_OPTIONS[0].value;
const _d=NUMBER_RULE_OPTIONS.find((_7)=>_7.value===numberRule)||NUMBER_RULE_OPTIONS[0];
return{
id:field.id||createEmptyProfileField().id,
label:field.label||'',
type,
typeLabel:_c.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_c),
required:field.required===true,
minLength:field.minLength==null?'':String(field.minLength),
maxLength:field.maxLength==null?'':String(field.maxLength),
numberRule,
numberRuleLabel:_d.label,
numberRuleIndex:NUMBER_RULE_OPTIONS.indexOf(_d),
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
scoreSummaryText:_4.copy_e24b33ba5f+' 0',
scoreMode:'continuous'
};
}

function normalizeTemplateQuestionForForm(question={}){
const scoreOptions=_6.storedScoreOptions(question.scoreOptions);
const scoreOptionsText=_6.formatScoreOptions(scoreOptions);
return{
question:question.question||'',
weight:String(question.weight==null?1:question.weight),
allowUnknown:question.allowUnknown===true,
scoreLabel:question.scoreLabel||'',
minValue:String(question.minValue==null?0:question.minValue),
startValue:String(question.startValue==null?0:question.startValue),
maxValue:String(question.maxValue==null?0:question.maxValue),
stepValue:String(question.stepValue==null?0.5:question.stepValue),
scoreInput:_6.formatScoreInput(question),
scoreOptions,
scoreOptionsText,
scoreOptionsPreview:scoreOptions.length?_2.scoreOptions.template.preview({scores:scoreOptionsText}):'',
scoreSummaryText:scoreOptions.length
?_2.scoreOptions.template.preview({scores:scoreOptionsText})
:_4.copy_e24b33ba5f+' '+String(question.minValue==null?0:question.minValue),
scoreMode:scoreOptions.length?'options':'continuous'
};
}

function applyTemplateQuestionScoreInput(question,_e){
const value=String(_e==null?'':_e);
const _f=_6.parseScoreStepInput(value);
question.scoreInput=value;
if(!_f.ok){
question.scoreOptions=[];
question.scoreOptionsText='';
question.scoreOptionsPreview='';
question.scoreSummaryText=_4.copy_e24b33ba5f+' '+question.minValue;
question.scoreMode='invalid';
return _f;
}
question.scoreMode=_f.mode;
question.scoreOptions=_f.scoreOptions;
question.scoreOptionsText=_6.formatScoreOptions(_f.scoreOptions);
question.scoreOptionsPreview=_f.scoreOptions.length
?_2.scoreOptions.template.preview({scores:question.scoreOptionsText}):'';
question.scoreSummaryText=_f.scoreOptions.length
?question.scoreOptionsPreview
:_4.copy_e24b33ba5f+' '+question.minValue;
if(_f.mode==='options'){
question.minValue=String(_f.minValue);
question.startValue=String(_f.startValue);
question.maxValue=String(_f.maxValue);
question.stepValue=String(_f.stepValue);
}else{
question.stepValue=String(_f.stepValue);
}
return _f;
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
const _g='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let _h='';
for(let i=0;i<6;i+=1){
_h+=_g[Math.floor(Math.random()*_g.length)];
}
return _h;
}

function templateModeFields(_i,_j,_k,low){
const _l=_i==='objective';
return{
mode:_l?'objective':'subjective',
calculationMethod:_l?'weighted_average':_j||'weighted_average',
trimHighCount:_l?0:Number(_k||0),
trimLowCount:_l?0:Number(low||0)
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
?clause.templateConfigs.map((_7)=>createTemplateConfig(_7))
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

function moveItem(_m,_n,_o){
const _p=[..._m];
const[moved]=_p.splice(_n,1);
_p.splice(_o,0,moved);
return _p;
}

function refreshTemplateConfigSortOrder(templateConfigs=[]){
return templateConfigs.map((_7,_q)=>({
..._7,
sortOrder:String(_q+1)
}));
}


function objectGroupChoices(_r,selected){
const _s=new Set(_r);
const _t=[...new Set(selected||[])];
const options=[...new Set([..._s,..._t])].map(group=>({
id:'g:'+group,name:group||_2.noGroup,group,

removeOnly:!_s.has(group),keepOnConfirm:!_s.has(group),
extra:_s.has(group)?'':_2.visibilityGroups.unavailableOption
}));
return{options,value:_t.map(group=>'g:'+group)};
}

function objectGroupNames(options,ids){
if(!Array.isArray(ids))return null;
const _u=new Map(options.map(row=>[row.id,row.group]));
if(ids.some(id=> !_u.has(id)))return null;
return[...new Set(ids.map(id=>_u.get(id)))];
}

function objectGroupSummary(_r){
const values=[...new Set(_r||[])];
if(!values.length)return _2.chooseObjectGroups;
return values.length===1?values[0]||_2.noGroup:_1.selectedCount(values.length);
}

function getScopeLabel(value){
if(value==='criteria')return _2.participantScope.conditions;
if(value==='assignments')return _2.participantScope.assignments;
return({all_objects:_2.allObjects,object_groups:_2.objectGroups,specific_objects:_2.specifiedObjects})[value]||RULE_SCOPE_LABEL_MAP[value]||value||'';
}

function normalizeTemplateConfigsForSave(templateConfigs=[]){
return refreshTemplateConfigSortOrder((templateConfigs||[])
.map((_7)=>({
templateId:String(_7.templateId||'').trim(),
templateName:String(_7.templateName||'').trim(),
weight:String(_7.weight==null?'1':_7.weight).trim(),
sortOrder:String(_7.sortOrder||'').trim(),
...templateModeFields(_7.mode,_7.calculationMethod,_7.trimHighCount,_7.trimLowCount)
}))
.filter((_7)=>_7.templateId));
}

function buildPendingTemplateConfigForSave(form={}){
const templateId=String(form.clauseTemplateId||'').trim();
if(!templateId){
return{
status:'empty'
};
}

const _v=Number(form.clauseTemplateWeight);
if(!Number.isFinite(_v)||_v<=0){
return{
status:'invalid',
message:_2.templateWeightInvalid
};
}

const _w=Array.isArray(form.clauseTemplateConfigs)?form.clauseTemplateConfigs:[];
const _x=Number(form.clauseTemplateConfigEditingIndex);
const _y=_x>=0&&_w[_x]
?Number(_w[_x].sortOrder)||(_x+1)
:_w.length+1;

return{
status:'ready',
config:{
templateId,
templateName:String(form.clauseTemplateName||'').trim(),
weight:String(_v),
sortOrder:String(_y),
...templateDraftFields(form)
}
};
}


function templatePolicyPatch(form,_z){
const _s=new Set(_z.filter(row=>row.mode!=='objective').map(row=>row.templateId));
const _10=new Set((form.clauseTemplateConfigs||[])
.filter(row=>row.mode!=='objective'&& !_s.has(row.templateId)).map(row=>row.templateId));
if(!_10.size)return{};
if(!_s.size)return{clauseUnknownRatioMaxPercent:'',clauseUnknownRatioSubsetPolicies:[]};
const _11=[];
for(const policy of form.clauseUnknownRatioSubsetPolicies||[]){
const _12=policy.templateIds||[];
const templateIds=_12.filter(id=> !_10.has(id));
if(!_12.length||templateIds.length)_11.push({...policy,templateIds});
}
return{clauseUnknownRatioSubsetPolicies:_11};
}

function mergePendingTemplateConfig(form={}){
const templateConfigs=[...(form.clauseTemplateConfigs||[])];
const _13=buildPendingTemplateConfigForSave(form);
if(_13.status!=='ready'){
return{
ok:_13.status!=='invalid',
message:_13.message||'',
templateConfigs:normalizeTemplateConfigsForSave(templateConfigs)
};
}

const _x=Number(form.clauseTemplateConfigEditingIndex);
if(templateConfigs.some((_7,_q)=>_q!==_x
&&String(_7.templateId||'').trim()===_13.config.templateId)){
return{ok:false,message:_3.copy_6a36edd369};
}
if(_x>=0&&templateConfigs[_x]){
templateConfigs[_x]=_13.config;
}else{
templateConfigs.push(_13.config);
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
?form.clauses.map((_7)=>normalizeClauseForEdit(_7))
:[];
if(!hasPendingRuleClauseDraft(form)){
return{
ok:true,
clauses,
message:''
};
}

const _14=mergePendingTemplateConfig(form);
if(!_14.ok){
return{
ok:false,
clauses,
message:_14.message
};
}

const _15=String(form.clauseScope||RULE_SCOPE_OPTIONS[0].value);
const _16=_15==='criteria'||_15==='assignments';
const targetIdentityId=_16?'':String(form.clauseTargetIdentityId||'').trim();
const targetIdentity=_16?'':String(form.clauseTargetIdentity||'').trim();
if(_15==='assignments'&& !(form.clauseTargetAssignmentIds||[]).length)return{ok:false,clauses,message:_2.participantScope.targetsRequired};
if(!_16&& !['all_objects','object_groups','specific_objects'].includes(_15)&&_15!=='all_people'&&_15.indexOf('_all')=== -1&& !targetIdentityId){
return{
ok:false,
clauses,
message:_4.copy_7151fd51a0
};
}

if(_15==='specific_objects'&&!(form.clauseObjectIds||[]).length)return{ok:false,clauses,message:_2.objectsRequired};
if(_15==='object_groups'&&!(form.clauseGroupNames||[]).length)return{ok:false,clauses,message:_2.objectGroupsRequired};
const _17={
objectIds:_15==='specific_objects'?(form.clauseObjectIds||[]).slice():[],groupNames:_15==='object_groups'?(form.clauseGroupNames||[]).slice():[],
natureIds:_16||['all_objects','object_groups','specific_objects'].includes(_15)?null:(Array.isArray(form.clauseNatureIds)?form.clauseNatureIds.slice():null),
...(_15==='criteria'?{targetCriteria:form.clauseTargetCriteria}:{}),
...(_15==='assignments'?{targetAssignmentIds:form.clauseTargetAssignmentIds.slice()}:{}),
scopeType:_15,
scopeLabel:getScopeLabel(_15),
targetIdentityId,
targetIdentity,
requireAllComplete:form.clauseRequireAllComplete===true,
unknownRatioPolicies:[],
templateConfigs:_14.templateConfigs
};
const _18=_17.templateConfigs.filter(config=>config.mode!=='objective').map(config=>config.templateId).sort();
const _19={...form,...templatePolicyPatch(form,_17.templateConfigs)};
const _1a=String(_19.clauseUnknownRatioMaxPercent==null?'':_19.clauseUnknownRatioMaxPercent).trim();
if(_1a&&_18.length){
const _1b=Number(_1a);
if(!/^\d+(\.\d{1,2})?$/.test(_1a)
|| !Number.isFinite(_1b)||_1b<0||_1b>100){
return{ok:false,clauses,message:_2.unknownRatio.policy.validation.invalidPercent};
}
_17.unknownRatioPolicies.push({
scopeType:'clause_all',
templateIds:_18,
maxPercent:Math.round(_1b*100)/100
});
}
const _1c=new Set(_17.unknownRatioPolicies.map(policy=>policy.scopeType+'::'+policy.templateIds.slice().sort().join('|')));
for(const sourcePolicy of _18.length&&Array.isArray(_19.clauseUnknownRatioSubsetPolicies)?_19.clauseUnknownRatioSubsetPolicies:[]){
const _1d=String(sourcePolicy.maxPercent==null?'':sourcePolicy.maxPercent).trim();
const _1e=[...new Set(Array.isArray(sourcePolicy.templateIds)?sourcePolicy.templateIds:[])].sort();
if(!_1d&& !_1e.length)continue;
const _a=Number(_1d);
if(!_1d|| !/^\d+(\.\d{1,2})?$/.test(_1d)
|| !Number.isFinite(_a)||_a<0||_a>100){
return{ok:false,clauses,message:_2.unknownRatio.policy.validation.invalidPercent};
}
if(!_1e.length){
return{ok:false,clauses,message:_2.unknownRatio.policy.validation.templateRequired};
}
if(_1e.some(id=> !_18.includes(id))){
return{ok:false,clauses,message:_2.unknownRatio.policy.validation.removeTemplateBlocked};
}
const scopeType=_1e.length===_18.length?'clause_all':'clause_templates';
const key=scopeType+'::'+_1e.join('|');
if(_1c.has(key)){
return{ok:false,clauses,message:_2.unknownRatio.policy.validation.duplicate};
}
_1c.add(key);
_17.unknownRatioPolicies.push({
scopeType,
templateIds:_1e,
maxPercent:Math.round(_a*100)/100
});
}
const _x=Number(form.clauseEditingIndex);
if(_x>=0&&clauses[_x]){
clauses[_x]=_17;
}else{
const _1f=clauses.some((_7)=>(
_7.scopeType===_17.scopeType
&&JSON.stringify(_7.objectIds||[])===JSON.stringify(_17.objectIds)
&&JSON.stringify(_7.groupNames||[])===JSON.stringify(_17.groupNames)
&&_7.targetIdentityId===_17.targetIdentityId
&&JSON.stringify(_7.targetCriteria)===JSON.stringify(_17.targetCriteria)
&&JSON.stringify(_7.targetAssignmentIds)===JSON.stringify(_17.targetAssignmentIds)
&&JSON.stringify(_7.natureIds)===JSON.stringify(_17.natureIds)
&&_7.requireAllComplete===_17.requireAllComplete
&&JSON.stringify(_7.templateConfigs||[])===JSON.stringify(_17.templateConfigs)
));
if(!_1f){
clauses.push(_17);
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

function buildScorerUnknownRatioPolicy(_1g,clauses){
if(clauses&& !hasSubjectiveRuleClause(clauses))return{ok:true,policy:null};
const raw=String(_1g==null?'':_1g).trim();
if(!raw)return{ok:true,policy:null};
const _1h=Number(raw);
if(!/^\d+(\.\d{1,2})?$/.test(raw)
|| !Number.isFinite(_1h)||_1h<0||_1h>100){
return{ok:false,policy:null,message:_2.unknownRatio.policy.validation.invalidPercent};
}
return{ok:true,policy:{scopeType:'scorer_total',maxPercent:Math.round(_1h*100)/100}};
}

function buildRuleClausesForBatchApply(form={}){
const clauses=Array.isArray(form.clauses)
?form.clauses.map((_7)=>normalizeClauseForEdit(_7))
:[];
return{
ok:clauses.length>0,
clauses,
message:clauses.length?'':_4.copy_30a324d851
};
}

function buildRuleClauseText(clause={}){
const _1i=getScopeLabel(clause.scopeType)||_4.copy_f8d4dcaa31;
const _1j=clause.targetIdentity?_4.targetIdentitySummary(clause.targetIdentity):'';
const _1k=clause.requireAllComplete?_4.copy_a610bcb008:_4.copy_67c8d6955e;
const _1l=(clause.templateConfigs||[]).length
?(clause.templateConfigs||[])
.map((config)=>localeFormat(_4.copy_6a6e8afeff,[config.templateName||_4.copy_a3c996a525,config.weight,config.sortOrder]))
.join('、')
:_4.copy_52740940a5;
return[_1i,_1j,_1k,_1l].filter(Boolean).join('；');
}

function buildRuleListItem(rule={}){
const clauses=(rule.clauses||[]).map((_7)=>normalizeClauseForEdit(_7));
const unknownRatioSummaries=[];
if(rule.scorerUnknownRatioPolicy&&hasSubjectiveRuleClause(clauses)){
unknownRatioSummaries.push(_2.unknownRatio.policy.summary.scorerTotal({
maxPercent:rule.scorerUnknownRatioPolicy.maxPercent
}));
}
clauses.forEach((clause)=>{
(clause.unknownRatioPolicies||[]).forEach((policy)=>{
if(policy.scopeType==='clause_all'){
unknownRatioSummaries.push(_2.unknownRatio.policy.summary.clauseAll({
maxPercent:policy.maxPercent
}));
return;
}
const _1e=new Set(policy.templateIds||[]);
const templateNames=(clause.templateConfigs||[])
.filter((config)=>_1e.has(config.templateId))
.map((config)=>config.templateName||_4.copy_a3c996a525)
.join('、');
unknownRatioSummaries.push(_2.unknownRatio.policy.summary.partial({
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
:_4.copy_06c9003301
};
}

function markSelectedRules(ruleList=[],selectedRuleIds=[]){
const _1m=new Set((selectedRuleIds||[]).map((_7)=>String(_7)));
return(ruleList||[]).map((_7)=>({
..._7,
isSelected:_1m.has(String(_7.id||''))
}));
}

function createSelectedRuleIdMap(selectedRuleIds=[]){
return(selectedRuleIds||[]).reduce((map,_7)=>{
const id=String(_7||'').trim();
if(id){
map[id]=true;
}
return map;
},{});
}

function emptyRuleFilters(){
return{
department:_4.copy_31d4595959,
identity:_4.copy_31d4595959
};
}

function buildRuleFilterOptions(ruleList=[]){
const _1n=[];
const _1o=[];
const _1p=new Set();
const _1q=new Set();

(ruleList||[]).forEach((_7)=>{
for(const[department,identity]of _7.filterPairs||[[_7.scorerDepartment,_7.scorerIdentity]]){
if(department&& !_1p.has(department)){
_1p.add(department);
_1n.push(department);
}
if(identity&& !_1q.has(identity)){
_1q.add(identity);
_1o.push(identity);
}
}
});

return{
departments:[_4.copy_31d4595959,..._1n.sort((a,b)=>a.localeCompare(b,'zh-CN'))],
identities:[_4.copy_31d4595959,..._1o.sort((a,b)=>a.localeCompare(b,'zh-CN'))]
};
}

function normalizeRuleFilters(filters={},filterOptions=buildRuleFilterOptions()){
const department=(filterOptions.departments||[]).includes(filters.department)?filters.department:_4.copy_31d4595959;
const identity=(filterOptions.identities||[]).includes(filters.identity)?filters.identity:_4.copy_31d4595959;
return{
department,
identity
};
}

function filterRuleList(ruleList=[],filters=emptyRuleFilters()){
return(ruleList||[]).filter((_7)=>{
const _1r=filters.department&&filters.department!==_4.copy_31d4595959;
const _1s=filters.identity&&filters.identity!==_4.copy_31d4595959;
if(!_1r&& !_1s)return true;
return(_7.filterPairs||[[_7.scorerDepartment,_7.scorerIdentity]]).some(([department,identity])=>
(!_1r||department===filters.department)&&(!_1s||identity===filters.identity));
});
}

function buildResultFilterOptions(values=[]){
return[_4.copy_31d4595959,...values.filter(Boolean)];
}

function showShortToast(title,icon='none'){
_0.showToast({
title,
icon
});
}

function getErrorText(_1t,fallback){
return getApiErrorText(_1t,fallback);
}

const _1u=[
{value:'all',label:_4.hrSearchAllCore},
{value:'name',label:_4.hrSearchName},
{value:'studentId',label:_4.hrSearchStudentId},
{value:'assignmentNature',label:_4.hrAssignmentNature},
{value:'department',label:_4.hrSearchDepartment},
{value:'identity',label:_4.hrSearchIdentity},
{value:'workGroup',label:_4.hrSearchWorkGroup},
{value:'membershipStatus',label:_4.hrSearchMembershipStatus},
{value:'accountStatus',label:_4.hrSearchAccountStatus},
{value:'profileStatus',label:_4.hrSearchProfileStatus}
];

const _1v=[
{value:'name_asc',label:_4.hrSortNameAsc},
{value:'student_id_asc',label:_4.hrSortStudentIdAsc},
{value:'membership_status',label:_4.hrSortMembershipStatus},
{value:'assignment_count_desc',label:_4.hrSortAssignmentCount},
{value:'profile_status',label:_4.hrSortProfileStatus},
{value:'joined_at_desc',label:_4.hrSortJoinedAt},
{value:'left_at_desc',label:_4.hrSortLeftAt}
];
const HR_PROFILE_STATUS_OPTIONS=[
_4.hrProfilePending,
_4.hrProfileApproved,
_4.hrProfileRejected,
_4.hrProfileNone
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
const _1w=rows.some(row=>row.studentId);
return{
searchFields:_1w?_1u:_1u.filter(_7=>_7.value!=='studentId'),
sortModes:_1w?_1v:_1v.filter(_7=>_7.value!=='student_id_asc')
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

function getHrProfileReviewStatus(_7){

if(_7.reviewStatus!==undefined)return _7.reviewStatus||'';
return _7.auditStatus==='none'?'':_7.auditStatus||'';
}

function getHrProfileStatusOrder(_1x){
if(_1x==='pending'){
return 0;
}
if(_1x==='none'){
return 1;
}
if(_1x==='approved'){
return 2;
}
return 3;
}

function normalizeAssignmentFilterTuple(_1y){
const _1z=_1y||{};
const department=String(_1z.department||_1z.departmentName||'');
const identity=String(_1z.identityCategoryName||_1z.identity||_1z.identityName||'');
const workGroup=String(_1z.workGroup||_1z.workGroupName||'');
const _20=String(_1z.departmentId||'');
const _21=String(_1z.identityCategoryId||_1z.identityId||'');
const _22=String(_1z.workGroupId||'');
const departmentValue=_20||(department?'legacy-department:'+department:'');
const identityValue=_21||(identity?'legacy-identity:'+identity:'');
const workGroupValue=_22||(workGroup
?'legacy-work-group:'+(_20||department)+':'+workGroup
:'');
return{
assignmentNature:String(_1z.assignmentNature||_1z.assignmentKind||''),
assignmentNatureLabel:String(_1z.assignmentNatureLabel||''),
department,
departmentValue,
identity,
identityValue,
workGroup,
workGroupValue
};
}

function addFilterOption(_23,value,label){
if(!value|| !label||_23.has(value))return;
_23.set(value,{value,label});
}

function buildHrProfileFilterOptions(rows=[]){
const _24=new Map();
const _25={staff:_4.hrNatureStaff,liaison:_4.hrNatureLiaison,other:_4.hrNatureOther};
const _1n=new Map();
const _1o=new Map();
const _26=new Map();

rows.forEach((_7)=>{
const _27=Array.isArray(_7.assignments)?_7.assignments:[];
_27.forEach((_1y)=>{
const _28=normalizeAssignmentFilterTuple(_1y);
addFilterOption(_24,_28.assignmentNature,_28.assignmentNatureLabel||_25[_28.assignmentNature]);
addFilterOption(_1n,_28.departmentValue,_28.department);
addFilterOption(_1o,_28.identityValue,_28.identity);
if(_28.workGroupValue&&_28.workGroup&& !_26.has(_28.workGroupValue)){
_26.set(_28.workGroupValue,{
value:_28.workGroupValue,label:_28.workGroup,departmentName:_28.department,departmentId:_28.departmentValue
});
}
});
});

const option=(value,label)=>({value,label});
const sortOptions=(_23)=>Array.from(_23.values()).sort((a,b)=>(
String(a.label).localeCompare(String(b.label),'zh-CN')||String(a.value).localeCompare(String(b.value))
));
return{
...hrDirectoryQueryOptions(rows),
membershipStatuses:[option('active',_4.hrMembershipActive),option('left',_4.hrMembershipLeft)],
positionStates:[option('with_position',_4.hrWithPosition),option('without_position',_4.hrWithoutPosition)],
assignmentNatures:sortOptions(_24),
departments:sortOptions(_1n),
identities:sortOptions(_1o),
workGroups:sortOptions(_26),
profileStatuses:[
option('pending',_4.hrProfilePending),option('approved',_4.hrProfileApproved),
option('rejected',_4.hrProfileRejected),option('none',_4.hrProfileNone)
],
completenessStates:[option('complete',_4.hrProfileComplete),option('incomplete',_4.hrProfileIncomplete)],
accountStates:[
option('verified',_4.hrAccountActive),
option('pending_verification',_4.hrAccountPendingVerification),
option('recovery_required',_4.hrAccountRecoveryRequired),
option('frozen',_4.hrAccountFrozen),
option('unbound',_4.hrAccountUnbound),
option('unknown',_4.hrAccountUnknown)
],
bindingStates:rows.some(row=>row.wxBindStatus==='bound'||row.wxBindStatus==='unbound')
?[option('bound',_4.hrBindingBound),option('unbound',_4.hrBindingUnbound)]
:[]
};
}

function applyHrProfileFilters(rows=[],filters=emptyHrProfileFilters()){
const _29=String(filters.keyword||'').trim().toLowerCase();
const field=filters.searchField||'all';
const matches=value=>String(value||'').toLowerCase().includes(_29);
const selected=(key)=>Array.isArray(filters[key])?filters[key]:[];
const includesSelected=(key,value)=> !selected(key).length||selected(key).includes(value);
const _2a={staff:_4.hrNatureStaff,liaison:_4.hrNatureLiaison,other:_4.hrNatureOther};
const _2b=selected('assignmentNatures').length||selected('departments').length
||selected('identities').length||selected('workGroups').length;
const matchesAssignment=_28=>includesSelected('assignmentNatures',_28.assignmentNature)
&&includesSelected('departments',_28.departmentValue)
&&includesSelected('identities',_28.identityValue)
&&includesSelected('workGroups',_28.workGroupValue);
const _2c=(rows||[]).filter((_7)=>{
if(!includesSelected('membershipStatuses',_7.membershipStatus||'active'))return false;
if(!includesSelected('positionStates',Number(_7.assignmentCount||0)>0?'with_position':'without_position'))return false;
if(!includesSelected('profileStatuses',getHrProfileReviewStatus(_7)))return false;
if(!includesSelected('completenessStates',_7.isComplete?'complete':'incomplete'))return false;
if(!includesSelected('accountStates',_7.accountState||'unbound'))return false;
if(!includesSelected('bindingStates',_7.wxBindStatus))return false;
const _27=Array.isArray(_7.assignments)?_7.assignments:[];
const _2d=_2b
?_27.map(normalizeAssignmentFilterTuple).filter(matchesAssignment)
:_27;
if(_2b&& !_2d.length)return false;
if(!_29)return true;
if(field==='name'||field==='studentId')return matches(_7[field]);
if(field==='membershipStatus')return matches(_7.membershipStatusText);
if(field==='accountStatus')return matches(_7.accountStateText);
if(field==='profileStatus')return matches(_7.auditStatusText);

const _2e=_2d.map(_1y=>{
const _28=_2b?_1y:normalizeAssignmentFilterTuple(_1y);
const _2f=_28.assignmentNatureLabel||_2a[_28.assignmentNature]||'';
if(field==='assignmentNature')return _2f;
if(field==='department'||field==='identity'||field==='workGroup')return _28[field];
return[_2f,_28.department,_28.identity,_28.workGroup].filter(Boolean).join(' ');
}).join(' ');
return field==='all'
?matches([_7.name,_7.studentId,_2e,_7.membershipStatusText,_7.accountStateText,_7.auditStatusText].join(' '))
:matches(_2e);
});
const dateValue=(value)=>value?new Date(value).getTime()||0:0;
return _2c.sort((a,b)=>{
const _i=filters.sortMode||'name_asc';
if(_i==='student_id_asc')return String(a.studentId||'').localeCompare(String(b.studentId||''),'zh-CN');
if(_i==='membership_status')return String(a.membershipStatus||'').localeCompare(String(b.membershipStatus||''))||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_i==='assignment_count_desc')return Number(b.assignmentCount||0)-Number(a.assignmentCount||0)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_i==='profile_status')return getHrProfileStatusOrder(getHrProfileReviewStatus(a))-getHrProfileStatusOrder(getHrProfileReviewStatus(b))||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_i==='joined_at_desc')return dateValue(b.joinedAt)-dateValue(a.joinedAt)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(_i==='left_at_desc')return dateValue(b.leftAt)-dateValue(a.leftAt)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
return String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
});
}

function emptyResultFilters(){
return{
department:_4.copy_31d4595959,
identity:_4.copy_31d4595959,
workGroup:_4.copy_31d4595959,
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
return _4.copy_dfb6c2130f;
}
if(type==='sequence'){
return _4.copy_5f0b7c7728;
}
if(type==='date'){
return _4.copy_45d46b9df2;
}
if(type==='phone'){
return _4.copy_8e0c2b3066;
}
if(type==='email'){
return _4.copy_138db9568c;
}
return _4.copy_7dd268a8b6;
}

function buildFieldHint(field={}){
if(field.type==='text'&&((field.minLength!=null&&field.minLength!=='')||(field.maxLength!=null&&field.maxLength!==''))){
const _2g=[];
if(field.minLength!=null&&field.minLength!==''){
_2g.push(localeFormat(_4.copy_3f8754b30b,[field.minLength]));
}
if(field.maxLength!=null&&field.maxLength!==''){
_2g.push(localeFormat(_4.copy_451c378411,[field.maxLength]));
}
return localeFormat(_4.copy_4be5ecab0a,[_2g.join('，')]);
}

if(field.type==='number'){
const _2h=field.allowDecimal===false?_4.copy_a3dea6ada5:_4.copy_ad3542efbf;
if(field.numberRule==='length_range'&&((field.minDigits!=null&&field.minDigits!=='')||(field.maxDigits!=null&&field.maxDigits!==''))){
const _2g=[];
if(field.minDigits!=null&&field.minDigits!==''){
_2g.push(localeFormat(_4.copy_3f8754b30b,[field.minDigits]));
}
if(field.maxDigits!=null&&field.maxDigits!==''){
_2g.push(localeFormat(_4.copy_451c378411,[field.maxDigits]));
}
return localeFormat(_4.copy_d55da089ba,[_2g.join('，'),_2h]);
}
if((field.minValue!=null&&field.minValue!=='')||(field.maxValue!=null&&field.maxValue!=='')){
const _2g=[];
if(field.minValue!=null&&field.minValue!==''){
_2g.push(localeFormat(_4.copy_82f906c927,[field.minValue]));
}
if(field.maxValue!=null&&field.maxValue!==''){
_2g.push(localeFormat(_4.copy_5a2de860a6,[field.maxValue]));
}
return localeFormat(_4.copy_62b07016a8,[_2g.join('，'),_2h]);
}
return _2h;
}

if(field.type==='date'){
return _4.copy_fd57aa07b7;
}

if(field.type==='datetime'){
return _4.profileFieldHintDatetime;
}

if(field.type==='phone'){
return _4.copy_388528b146;
}

if(field.type==='email'){
return _4.copy_4dbdb20d7c;
}

return'';
}

function validateProfileField(field={},_e){
const value=normalizeEmptyValue(_e);

if(!value){
return'';
}

if(field.type==='text'){
const _2i=Array.from(value).length;
if(field.minLength!=null&&field.minLength!==''&&_2i<field.minLength){
return localeFormat(_4.copy_245abb6cb3,[field.label,field.minLength]);
}
if(field.maxLength!=null&&field.maxLength!==''&&_2i>field.maxLength){
return localeFormat(_4.copy_0d42479c01,[field.label,field.maxLength]);
}
}

if(field.type==='number'){
if(field.allowDecimal===false&& !/^[+-]?\d+$/.test(value)){
return localeFormat(_4.copy_8d49f37a37,[field.label]);
}
const _2j=Number(value);
if(!Number.isFinite(_2j)){
return localeFormat(_4.copy_952bf81d5f,[field.label]);
}
if(field.numberRule==='length_range'){
const _2k=getNumericLength(value);
if(field.minDigits!=null&&field.minDigits!==''&&_2k<field.minDigits){
return localeFormat(_4.copy_8d415deaa0,[field.label,field.minDigits]);
}
if(field.maxDigits!=null&&field.maxDigits!==''&&_2k>field.maxDigits){
return localeFormat(_4.copy_8ce15854f9,[field.label,field.maxDigits]);
}
}else{
if(field.minValue!=null&&field.minValue!==''&&_2j<field.minValue){
return localeFormat(_4.copy_2c1cbd4cee,[field.label,field.minValue]);
}
if(field.maxValue!=null&&field.maxValue!==''&&_2j>field.maxValue){
return localeFormat(_4.copy_3f2df8f2ed,[field.label,field.maxValue]);
}
}
}

if(field.type==='sequence'&&Array.isArray(field.options)&&field.options.length&&field.options.indexOf(value)=== -1){
return localeFormat(_4.copy_8a0bd4d5b9,[field.label]);
}

if(field.type==='date'&& !isValidDateString(value)){
return localeFormat(_4.copy_993602ff18,[field.label]);
}

if(field.type==='datetime'&& !isValidDateTimeValue(value)){
return localeFormat(_4.copy_993602ff18,[field.label]);
}

if(field.type==='phone'&& !/^1[3-9]\d{9}$/.test(value)){
return localeFormat(_4.copy_9973008adb,[field.label]);
}

if(field.type==='email'&& !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)){
return localeFormat(_4.copy_9973008adb,[field.label]);
}

return'';
}

function tryParseDateValue(value){
const _2l=normalizeDateLiteral(value);
if(!_2l)return null;
const _2g=_2l.split('-').map((_7)=>Number(_7));
return{year:_2g[0],month:_2g[1],day:_2g[2]};
}

function detectFieldTypeFromValues(values){
let _2m=(values||[]).filter(function(v){return String(v||'').trim()!=='';});
if(!_2m.length)return'text';

let _2n=true;
let _2o=true;
let _2p=true;
let _2q=true;

const _2r=detectColumnDateType(_2m);
if(_2r)return _2r;

for(let i=0;i<_2m.length;i++){
let v=String(_2m[i]).trim();
if(!tryParseDateValue(v))_2n=false;
if(!/^1[3-9]\d{9}$/.test(v))_2o=false;
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))_2p=false;
if(!isFinite(Number(v))||v==='')_2q=false;
}

if(_2n)return'date';
if(_2o)return'phone';
if(_2p)return'email';
if(_2q)return'number';
return'text';
}

let _2s=['null','NULL','Null',_4.copy_54e953f1bb,_4.copy_da3d159c7a,'N/A','NA','n/a','na','-','—','none','None','/','\\'];

function normalizeEmptyValue(value){
let v=String(value==null?'':value).trim();
if(!v)return'';
if(_2s.indexOf(v)!== -1)return'';
return v;
}

function getFieldTypeDisplayName(_2t){
let ft=(_2t&&_2t.type)||'text';
let option=PROFILE_FIELD_TYPE_OPTIONS.find(function(_7){return _7.value===ft;});
return option?option.label:_4.copy_12e5c96d1e;
}

function getFieldTypeLabelForTarget(_2u,_2v){
if(!_2u||_2u==='ignore')return'—';
if(_2u==='name'||_2u==='studentId'||_2u==='department'
||_2u==='identity'||_2u==='workGroup'){
return _4.copy_12e5c96d1e;
}
let _2w=_2v||[];
for(let i=0;i<_2w.length;i++){
if(_2w[i].id===_2u)return getFieldTypeDisplayName(_2w[i]);
}
return _4.copy_12e5c96d1e;
}

function validateCsvValueAgainstField(value,_2t){
let v=normalizeEmptyValue(value);
let _2x=(_2t&&_2t.type)||'text';
let _2y=getFieldTypeDisplayName(_2t);
const _2z=String(_2t&&_2t.label||_2y);

if(!v)return{ok:true};

if(_2x==='text'){
if(_2t.minLength&&v.length<Number(_2t.minLength)){
return{ok:false,reason:localeFormat(_4.copy_245abb6cb3,[_2z,_2t.minLength]),fieldType:_2y};
}
if(_2t.maxLength&&v.length>Number(_2t.maxLength)){
return{ok:false,reason:localeFormat(_4.copy_0d42479c01,[_2z,_2t.maxLength]),fieldType:_2y};
}
return{ok:true};
}

if(_2x==='number'){
if(_2t.allowDecimal===false&& !/^[+-]?\d+$/.test(v)){
return{ok:false,reason:_4.copy_007b4d4286,fieldType:_2y};
}
let num=Number(v);
if(!isFinite(num))return{ok:false,reason:_4.copy_d208f302ad,fieldType:_2y};
if(_2t.numberRule==='length_range'){
let _30=String(v).replace(/^[+-]/,'').replace('.','').length;
if(_2t.minDigits&&_30<Number(_2t.minDigits)){
return{ok:false,reason:localeFormat(_4.copy_8d415deaa0,[_2z,_2t.minDigits]),fieldType:_2y};
}
if(_2t.maxDigits&&_30>Number(_2t.maxDigits)){
return{ok:false,reason:localeFormat(_4.copy_8ce15854f9,[_2z,_2t.maxDigits]),fieldType:_2y};
}
}else{
if(_2t.minValue!==''&&_2t.minValue!=null&&num<Number(_2t.minValue)){
return{ok:false,reason:localeFormat(_4.copy_2c1cbd4cee,[_2z,_2t.minValue]),fieldType:_2y};
}
if(_2t.maxValue!==''&&_2t.maxValue!=null&&num>Number(_2t.maxValue)){
return{ok:false,reason:localeFormat(_4.copy_3f2df8f2ed,[_2z,_2t.maxValue]),fieldType:_2y};
}
}
return{ok:true};
}

if(_2x==='sequence'){
let _31=[];
if(Array.isArray(_2t.options)){
_31=_2t.options;
}else if(_2t.optionsText){
_31=String(_2t.optionsText).split(/[\n,]/).map(function(s){return s.trim();}).filter(function(s){return s;});
}
if(_31.length&&_31.indexOf(v)=== -1){
return{ok:false,reason:_4.copy_821b3229b0,fieldType:_2y};
}
return{ok:true};
}

if(_2x==='date'){
if(!normalizeDateLiteral(v))return{ok:false,reason:_4.copy_a1eb0bc51c,fieldType:_2y};
return{ok:true};
}

if(_2x==='datetime'){
if(!normalizeDateTimeInstant(v))return{ok:false,reason:_4.copy_a1eb0bc51c,fieldType:_2y};
return{ok:true};
}

if(_2x==='phone'){
if(!/^1[3-9]\d{9}$/.test(v))return{ok:false,reason:_4.copy_332cb0e0e9,fieldType:_2y};
return{ok:true};
}

if(_2x==='email'){
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return{ok:false,reason:_4.copy_0ce7e15a71,fieldType:_2y};
return{ok:true};
}

return{ok:true};
}

function jaccardCharSimilarity(a,b){
return _5.jaccardCharSimilarity(a,b);
}

function autoMapCsvColumn(_32,_2v){
let h=String(_32||'').trim().toLowerCase();
if(!h)return'ignore';
let _33=0.4;

let _34=[
{target:'name',aliases:[_4.copy_3c946202ff,'name']},
{target:'studentId',aliases:[_4.copy_cbb853db1b,'studentid','student id']},
{target:'department',aliases:[_4.copy_027e560285,_4.copy_62f8e70200,_4.copy_bc011e4e3b,_4.copy_a98e7f3519,'department']},
{target:'identity',aliases:[_4.copy_51b18db06b,_4.copy_474f638a6f,'identity']},
{target:'workGroup',aliases:[_4.copy_6e82088dd6,_4.copy_be736f763d,_4.copy_7b66955494,'workgroup','work group']}
];

function scoreCandidates(_35,_1z){
let _36=null;
for(let i=0;i<_35.length;i++){
let _37=_35[i];
let _38=_37.aliases||[_37.label||''];
for(let j=0;j<_38.length;j++){
let _39=String(_38[j]||'').trim().toLowerCase();
if(!_39)continue;
const _3a=_5.scoreFieldLabels(h,_39).score;
if(_3a>=_33){
if(!_36||_3a>_36.score){
_36={target:_37.target||_37.id,score:_3a,source:_1z};
}else if(_3a===_36.score&&_1z==='ext'&&_36.source==='basic'){
_36={target:_37.target||_37.id,score:_3a,source:_1z};
}
}
}
}
return _36;
}

let _3b=scoreCandidates(_34,'basic');

let _3c=[];
let _2w=_2v||[];
for(let i=0;i<_2w.length;i++){
_3c.push({target:_2w[i].id,aliases:[_2w[i].label]});
}
let _3d=scoreCandidates(_3c,'ext');

let _3e=null;
if(_3b&&_3d){
if(_3d.score>_3b.score){
_3e=_3d;
}else if(_3b.score>_3d.score){
_3e=_3b;
}else{
_3e=_3d;
}
}else{
_3e=_3b||_3d;
}

return _3e?_3e.target:'ignore';
}

function buildCsvMappingOptions(_2v){
let _3f=[_4.copy_d7f0ba5c5a,_4.copy_3c946202ff,_4.copy_cbb853db1b,_4.copy_62f8e70200,_4.copy_474f638a6f,_4.copy_41b3f85916];
let values=['ignore','name','studentId','department','identity','workGroup'];
let _2w=_2v||[];
for(let i=0;i<_2w.length;i++){
_3f.push('→ '+_2w[i].label+_4.copy_06bb0a0ac7);
values.push(_2w[i].id);
}
return{labels:_3f,values:values};
}

function getOptionIndex(values,_2u){
for(let i=0;i<values.length;i++){
if(values[i]===_2u)return i;
}
return 0;
}

function refreshCsvMappingOptions(rows,_2v){
let _3g=buildCsvMappingOptions(_2v);
let _3h={};
let _3i=rows||[];
for(let i=0;i<_3i.length;i++){
let _2u=_3i[i]&&_3i[i].target;
if(_2u&&_2u!=='ignore')_3h[_2u]=i;
}

let _3j=[];
for(let rowIndex=0;rowIndex<_3i.length;rowIndex++){
let _3k=_3i[rowIndex]||{};
let _3f=[];
let values=[];
for(let optionIndex=0;optionIndex<_3g.values.length;optionIndex++){
let value=_3g.values[optionIndex];
if(value!=='ignore'&&_3h[value]!==undefined&&_3h[value]!==rowIndex){
continue;
}
_3f.push(_3g.labels[optionIndex]);
values.push(value);
}
let _2u=_3k.target||'ignore';
if(values.indexOf(_2u)=== -1)_2u='ignore';
let _3l=getOptionIndex(values,_2u);
_3j.push({
columnIndex:_3k.columnIndex,
columnKey:_3k.columnKey,
header:_3k.header,
target:_2u,
fieldTypeLabel:getFieldTypeLabelForTarget(_2u,_2v),
sampleValue:_3k.sampleValue,
mappingLabels:_3f,
mappingValues:values,
optionIndex:_3l,
optionLabel:_3f[_3l]||_3f[0]||_4.copy_e19cf95e29
});
}
return _3j;
}

function buildCsvColumnMapping(_3m,_3n,_2v){
let _3o=buildCsvMappingOptions(_2v);
let rows=[];
let _3h={};

for(let i=0;i<_3m.length;i++){
let _3p=_3m[i];
let _3q=[];

for(let r=1;r<Math.min(_3n.length,6);r++){
let dr=_3n[r]||[];
_3q.push(dr[i]||'');
}

let _2u=autoMapCsvColumn(_3p,_2v);
if(_2u!=='ignore'&&_3h[_2u]!==undefined)_2u='ignore';
if(_2u!=='ignore')_3h[_2u]=i;

rows.push({
columnIndex:i,
columnKey:'column-'+i,
header:_3p,
target:_2u,
sampleValue:_3q.length>0?String(_3q[0]||'').trim():''
});
}
return{
rows:refreshCsvMappingOptions(rows,_2v),
labels:_3o.labels,
values:_3o.values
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
