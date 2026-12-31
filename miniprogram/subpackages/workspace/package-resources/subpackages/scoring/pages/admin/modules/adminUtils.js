const appToast=require('../../../../../../../../utils/appToast');
const _1w=require('../../../../../../../../locales/zh-CN/personnelPicker');
const f=require('../../../../../locales/zh-CN/scoringExtension');
const _1x=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const c=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminUtils');
const{format:localeFormat}=require('../../../../../locales/runtime');
const _p=require('../../../../../utils/hrFieldMatching');
const N=require('../../../../../utils/scoringScoreOptions');
const{getErrorText:getApiErrorText}=require('../../../../../../../../utils/api');
const{
formatDateTextOnly,
formatDateTimeText,
normalizeDateLiteral,
normalizeDateTimeInstant,
detectColumnDateType
}=require('../../../../../utils/hrProfileDate');




const TAB_LIST=['activities','templates','rules','results','hrInfo','hrTemplates','departments','workGroups','assignmentNatures','identities','admins','settings','publications','auditTemplates','auditStamps','auditSubmissions','auditVerification'];
const TIMEZONE_OPTIONS=[
{value:-12,label:c.copy_f9cadda36d},
{value:-11,label:c.copy_4570b42d70},
{value:-10,label:c.copy_757124dc6b},
{value:-9,label:c.copy_7cd25c7e87},
{value:-8,label:c.copy_55c5b5ff7b},
{value:-7,label:c.copy_ec688c2a7c},
{value:-6,label:c.copy_a0e4ae632c},
{value:-5,label:c.copy_4462cb7b00},
{value:-4,label:c.copy_72c79414ae},
{value:-3,label:c.copy_cf2edf4e91},
{value:-2,label:c.copy_657e432e78},
{value:-1,label:c.copy_2952640fa0},
{value:0,label:c.copy_609094214c},
{value:1,label:c.copy_d13ebf61e8},
{value:2,label:c.copy_2f4c345a3b},
{value:3,label:c.copy_ab805e8327},
{value:4,label:c.copy_484de22700},
{value:5,label:c.copy_b0e703c2d3},
{value:6,label:c.copy_467bc10285},
{value:7,label:c.copy_e2418cf46c},
{value:8,label:c.copy_05746fc036},
{value:9,label:c.copy_5f0a93e6d5},
{value:10,label:c.copy_9d0e9da601},
{value:11,label:c.copy_04e6a36058},
{value:12,label:c.copy_570fa0981d}
];
const RULE_SCOPE_OPTIONS=[
{value:'same_department_identity',label:c.copy_e315078ee8},
{value:'same_department_all',label:c.copy_2603ee59e5},
{value:'same_work_group_identity',label:c.copy_f9444318ff},
{value:'same_work_group_all',label:c.copy_12771a58c9},
{value:'identity_only',label:c.copy_22676ecf45},
{value:'all_people',label:c.copy_76d431a4dc}
];
const VIEW_SCOPE_OPTIONS=[
{value:'own_results',label:c.copy_9a4a6e8793},
{value:'same_work_group_identity',label:c.copy_3787c80077},
{value:'same_work_group_all',label:c.copy_fd80cc149b},
{value:'same_department_identity',label:c.copy_c70c40dae1},
{value:'same_department_all',label:c.copy_8e7c345003},
{value:'all_people',label:c.copy_1580e09c5c}
];
const VIEW_SCOPE_LABEL_MAP=VIEW_SCOPE_OPTIONS.reduce((map,d)=>{map[d.value]=d.label;return map;},{});
const PROFILE_EDIT_MODE_OPTIONS=[
{value:'direct',label:c.copy_bc64256f91},
{value:'audit',label:c.copy_424e9fe3b4},
{value:'readonly',label:c.copy_a1399ed0a2}
];
const PROFILE_FIELD_TYPE_OPTIONS=[
{value:'text',label:c.copy_12e5c96d1e},
{value:'number',label:c.copy_dfb6c2130f},
{value:'sequence',label:c.copy_f942ac6f2a},
{value:'date',label:c.copy_45d46b9df2},
{value:'datetime',label:c.profileFieldTypeDatetime},
{value:'phone',label:c.copy_8e0c2b3066},
{value:'email',label:c.copy_138db9568c}
];
const NUMBER_RULE_OPTIONS=[
{value:'value_range',label:c.copy_4588759d51},
{value:'length_range',label:c.copy_97fbcb1897}
];

const RULE_SCOPE_LABEL_MAP=RULE_SCOPE_OPTIONS.reduce((map,d)=>{
map[d.value]=d.label;
return map;
},{});

function toNumber(value,fallback=0){
const num=Number(value);
return Number.isFinite(num)?num:fallback;
}

const TEMPLATE_CSV_FIELDS=[
{key:'question',label:c.questionContent,aliases:[c.copy_12fc5f1a33,c.copy_1af596e2ba,c.copy_b66cf0dd1d,'question']},
{key:'scoreLabel',label:c.copy_fd0da10351,aliases:[c.copy_fd0da10351,c.copy_28d0daa28f,'scoreLabel',c.copy_1702a69e64,c.copy_10b1158748]},
{key:'weight',label:f.unknownRatio.template.questionWeight,aliases:[f.unknownRatio.template.questionWeight,'weight','questionWeight']},
{key:'allowUnknown',label:f.unknownRatio.template.allowUnknown,aliases:[f.unknownRatio.template.allowUnknown,'allowUnknown']},
{key:'minValue',label:c.copy_e24b33ba5f,aliases:[c.copy_e24b33ba5f,c.copy_c741409c82,'minValue','min',c.copy_9a2cca25f2]},
{key:'startValue',label:c.initialScore,aliases:[c.copy_4366ed3bb6,c.copy_ce2a519308,'startValue','start',c.copy_62f0d4f3c1]},
{key:'maxValue',label:c.copy_8ca6566932,aliases:[c.copy_8ca6566932,c.copy_fb031f3568,'maxValue','max',c.copy_103f952a56]},
{key:'stepValue',label:c.copy_4b62966880,aliases:[c.copy_4b62966880,f.scoreOptions.template.legacyColumnAlias,c.copy_8c44208d45,'stepValue','step',c.copy_13d5166c86]}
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


function getProgressColor(_a){
const t=clampNumber(toNumber(_a,0),0,100)/100;


let hue;
if(t<0.35)hue=(t/0.35)*30;// 0–35%  red → orange
else if(t<0.65)hue=30+((t-0.35)/0.30)*25;// 35–65% orange → yellow
else hue=55+((t-0.65)/0.35)*85;// 65–100% yellow → green


const sat=85+Math.sin(t*Math.PI)*10;


const _1y=50+Math.sin(t*Math.PI)*8;

return`hsl(${Math.round(hue)}, ${Math.round(sat)}%, ${Math.round(_1y)}%)`;
}

function buildProgressFillStyle(_a){
const B=clampNumber(toNumber(_a,0),0,100);
const _1z=getProgressColor(B);
return`width: ${B}%; background: linear-gradient(90deg, rgba(255,255,255,0.30), ${_1z});`;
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
const _q=PROFILE_FIELD_TYPE_OPTIONS.find((d)=>d.value===type)||PROFILE_FIELD_TYPE_OPTIONS[0];
const numberRule=field.numberRule||NUMBER_RULE_OPTIONS[0].value;
const _r=NUMBER_RULE_OPTIONS.find((d)=>d.value===numberRule)||NUMBER_RULE_OPTIONS[0];
return{
id:field.id||createEmptyProfileField().id,
label:field.label||'',
type,
typeLabel:_q.label,
typeIndex:PROFILE_FIELD_TYPE_OPTIONS.indexOf(_q),
required:field.required===true,
minLength:field.minLength==null?'':String(field.minLength),
maxLength:field.maxLength==null?'':String(field.maxLength),
numberRule,
numberRuleLabel:_r.label,
numberRuleIndex:NUMBER_RULE_OPTIONS.indexOf(_r),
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
scoreSummaryText:c.copy_e24b33ba5f+' 0',
scoreMode:'continuous'
};
}

function normalizeTemplateQuestionForForm(question={}){
const scoreOptions=N.storedScoreOptions(question.scoreOptions);
const scoreOptionsText=N.formatScoreOptions(scoreOptions);
return{
question:question.question||'',
weight:String(question.weight==null?1:question.weight),
allowUnknown:question.allowUnknown===true,
scoreLabel:question.scoreLabel||'',
minValue:String(question.minValue==null?0:question.minValue),
startValue:String(question.startValue==null?0:question.startValue),
maxValue:String(question.maxValue==null?0:question.maxValue),
stepValue:String(question.stepValue==null?0.5:question.stepValue),
scoreInput:N.formatScoreInput(question),
scoreOptions,
scoreOptionsText,
scoreOptionsPreview:scoreOptions.length?f.scoreOptions.template.preview({scores:scoreOptionsText}):'',
scoreSummaryText:scoreOptions.length
?f.scoreOptions.template.preview({scores:scoreOptionsText})
:c.copy_e24b33ba5f+' '+String(question.minValue==null?0:question.minValue),
scoreMode:scoreOptions.length?'options':'continuous'
};
}

function applyTemplateQuestionScoreInput(question,X){
const value=String(X==null?'':X);
const p=N.parseScoreStepInput(value);
question.scoreInput=value;
if(!p.ok){
question.scoreOptions=[];
question.scoreOptionsText='';
question.scoreOptionsPreview='';
question.scoreSummaryText=c.copy_e24b33ba5f+' '+question.minValue;
question.scoreMode='invalid';
return p;
}
question.scoreMode=p.mode;
question.scoreOptions=p.scoreOptions;
question.scoreOptionsText=N.formatScoreOptions(p.scoreOptions);
question.scoreOptionsPreview=p.scoreOptions.length
?f.scoreOptions.template.preview({scores:question.scoreOptionsText}):'';
question.scoreSummaryText=p.scoreOptions.length
?question.scoreOptionsPreview
:c.copy_e24b33ba5f+' '+question.minValue;
if(p.mode==='options'){
question.minValue=String(p.minValue);
question.startValue=String(p.startValue);
question.maxValue=String(p.maxValue);
question.stepValue=String(p.stepValue);
}else{
question.stepValue=String(p.stepValue);
}
return p;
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
const _s='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let _t='';
for(let i=0;i<6;i+=1){
_t+=_s[Math.floor(Math.random()*_s.length)];
}
return _t;
}

function templateModeFields(z,_20,_21,low){
const Y=z==='objective';
return{
mode:Y?'objective':'subjective',
calculationMethod:Y?'weighted_average':_20||'weighted_average',
trimHighCount:Y?0:Number(_21||0),
trimLowCount:Y?0:Number(low||0)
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
?clause.templateConfigs.map((d)=>createTemplateConfig(d))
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

function moveItem(_22,_23,_24){
const _b=[..._22];
const[moved]=_b.splice(_23,1);
_b.splice(_24,0,moved);
return _b;
}

function refreshTemplateConfigSortOrder(templateConfigs=[]){
return templateConfigs.map((d,_c)=>({
...d,
sortOrder:String(_c+1)
}));
}


function objectGroupChoices(_d,selected){
const C=new Set(_d);
const _u=[...new Set(selected||[])];
const options=[...new Set([...C,..._u])].map(group=>({
id:'g:'+group,name:group||f.noGroup,group,

removeOnly:!C.has(group),keepOnConfirm:!C.has(group),
extra:C.has(group)?'':f.visibilityGroups.unavailableOption
}));
return{options,value:_u.map(group=>'g:'+group)};
}

function objectGroupNames(options,ids){
if(!Array.isArray(ids))return null;
const _v=new Map(options.map(row=>[row.id,row.group]));
if(ids.some(id=> !_v.has(id)))return null;
return[...new Set(ids.map(id=>_v.get(id)))];
}

function objectGroupSummary(_d){
const values=[...new Set(_d||[])];
if(!values.length)return f.chooseObjectGroups;
return values.length===1?values[0]||f.noGroup:_1w.selectedCount(values.length);
}

function getScopeLabel(value){
if(value==='criteria')return f.participantScope.conditions;
if(value==='assignments')return f.participantScope.assignments;
return({all_objects:f.allObjects,object_groups:f.objectGroups,specific_objects:f.specifiedObjects})[value]||RULE_SCOPE_LABEL_MAP[value]||value||'';
}

function normalizeTemplateConfigsForSave(templateConfigs=[]){
return refreshTemplateConfigSortOrder((templateConfigs||[])
.map((d)=>({
templateId:String(d.templateId||'').trim(),
templateName:String(d.templateName||'').trim(),
weight:String(d.weight==null?'1':d.weight).trim(),
sortOrder:String(d.sortOrder||'').trim(),
...templateModeFields(d.mode,d.calculationMethod,d.trimHighCount,d.trimLowCount)
}))
.filter((d)=>d.templateId));
}

function buildPendingTemplateConfigForSave(form={}){
const templateId=String(form.clauseTemplateId||'').trim();
if(!templateId){
return{
status:'empty'
};
}

const _e=Number(form.clauseTemplateWeight);
if(!Number.isFinite(_e)||_e<=0){
return{
status:'invalid',
message:f.templateWeightInvalid
};
}

const _f=Array.isArray(form.clauseTemplateConfigs)?form.clauseTemplateConfigs:[];
const u=Number(form.clauseTemplateConfigEditingIndex);
const _25=u>=0&&_f[u]
?Number(_f[u].sortOrder)||(u+1)
:_f.length+1;

return{
status:'ready',
config:{
templateId,
templateName:String(form.clauseTemplateName||'').trim(),
weight:String(_e),
sortOrder:String(_25),
...templateDraftFields(form)
}
};
}


function templatePolicyPatch(form,_26){
const C=new Set(_26.filter(row=>row.mode!=='objective').map(row=>row.templateId));
const _w=new Set((form.clauseTemplateConfigs||[])
.filter(row=>row.mode!=='objective'&& !C.has(row.templateId)).map(row=>row.templateId));
if(!_w.size)return{};
if(!C.size)return{clauseUnknownRatioMaxPercent:'',clauseUnknownRatioSubsetPolicies:[]};
const _x=[];
for(const policy of form.clauseUnknownRatioSubsetPolicies||[]){
const _y=policy.templateIds||[];
const templateIds=_y.filter(id=> !_w.has(id));
if(!_y.length||templateIds.length)_x.push({...policy,templateIds});
}
return{clauseUnknownRatioSubsetPolicies:_x};
}

function mergePendingTemplateConfig(form={}){
const templateConfigs=[...(form.clauseTemplateConfigs||[])];
const G=buildPendingTemplateConfigForSave(form);
if(G.status!=='ready'){
return{
ok:G.status!=='invalid',
message:G.message||'',
templateConfigs:normalizeTemplateConfigsForSave(templateConfigs)
};
}

const u=Number(form.clauseTemplateConfigEditingIndex);
if(templateConfigs.some((d,_c)=>_c!==u
&&String(d.templateId||'').trim()===G.config.templateId)){
return{ok:false,message:_1x.copy_6a36edd369};
}
if(u>=0&&templateConfigs[u]){
templateConfigs[u]=G.config;
}else{
templateConfigs.push(G.config);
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
?form.clauses.map((d)=>normalizeClauseForEdit(d))
:[];
if(!hasPendingRuleClauseDraft(form)){
return{
ok:true,
clauses,
message:''
};
}

const _g=mergePendingTemplateConfig(form);
if(!_g.ok){
return{
ok:false,
clauses,
message:_g.message
};
}

const n=String(form.clauseScope||RULE_SCOPE_OPTIONS[0].value);
const Z=n==='criteria'||n==='assignments';
const targetIdentityId=Z?'':String(form.clauseTargetIdentityId||'').trim();
const targetIdentity=Z?'':String(form.clauseTargetIdentity||'').trim();
if(n==='assignments'&& !(form.clauseTargetAssignmentIds||[]).length)return{ok:false,clauses,message:f.participantScope.targetsRequired};
if(!Z&& !['all_objects','object_groups','specific_objects'].includes(n)&&n!=='all_people'&&n.indexOf('_all')=== -1&& !targetIdentityId){
return{
ok:false,
clauses,
message:c.copy_7151fd51a0
};
}

if(n==='specific_objects'&&!(form.clauseObjectIds||[]).length)return{ok:false,clauses,message:f.objectsRequired};
if(n==='object_groups'&&!(form.clauseGroupNames||[]).length)return{ok:false,clauses,message:f.objectGroupsRequired};
const m={
objectIds:n==='specific_objects'?(form.clauseObjectIds||[]).slice():[],groupNames:n==='object_groups'?(form.clauseGroupNames||[]).slice():[],
natureIds:Z||['all_objects','object_groups','specific_objects'].includes(n)?null:(Array.isArray(form.clauseNatureIds)?form.clauseNatureIds.slice():null),
...(n==='criteria'?{targetCriteria:form.clauseTargetCriteria}:{}),
...(n==='assignments'?{targetAssignmentIds:form.clauseTargetAssignmentIds.slice()}:{}),
scopeType:n,
scopeLabel:getScopeLabel(n),
targetIdentityId,
targetIdentity,
requireAllComplete:form.clauseRequireAllComplete===true,
unknownRatioPolicies:[],
templateConfigs:_g.templateConfigs
};
const O=m.templateConfigs.filter(config=>config.mode!=='objective').map(config=>config.templateId).sort();
const _0={...form,...templatePolicyPatch(form,m.templateConfigs)};
const _h=String(_0.clauseUnknownRatioMaxPercent==null?'':_0.clauseUnknownRatioMaxPercent).trim();
if(_h&&O.length){
const _1=Number(_h);
if(!/^\d+(\.\d{1,2})?$/.test(_h)
|| !Number.isFinite(_1)||_1<0||_1>100){
return{ok:false,clauses,message:f.unknownRatio.policy.validation.invalidPercent};
}
m.unknownRatioPolicies.push({
scopeType:'clause_all',
templateIds:O,
maxPercent:Math.round(_1*100)/100
});
}
const _z=new Set(m.unknownRatioPolicies.map(policy=>policy.scopeType+'::'+policy.templateIds.slice().sort().join('|')));
for(const sourcePolicy of O.length&&Array.isArray(_0.clauseUnknownRatioSubsetPolicies)?_0.clauseUnknownRatioSubsetPolicies:[]){
const _2=String(sourcePolicy.maxPercent==null?'':sourcePolicy.maxPercent).trim();
const A=[...new Set(Array.isArray(sourcePolicy.templateIds)?sourcePolicy.templateIds:[])].sort();
if(!_2&& !A.length)continue;
const B=Number(_2);
if(!_2|| !/^\d+(\.\d{1,2})?$/.test(_2)
|| !Number.isFinite(B)||B<0||B>100){
return{ok:false,clauses,message:f.unknownRatio.policy.validation.invalidPercent};
}
if(!A.length){
return{ok:false,clauses,message:f.unknownRatio.policy.validation.templateRequired};
}
if(A.some(id=> !O.includes(id))){
return{ok:false,clauses,message:f.unknownRatio.policy.validation.removeTemplateBlocked};
}
const scopeType=A.length===O.length?'clause_all':'clause_templates';
const key=scopeType+'::'+A.join('|');
if(_z.has(key)){
return{ok:false,clauses,message:f.unknownRatio.policy.validation.duplicate};
}
_z.add(key);
m.unknownRatioPolicies.push({
scopeType,
templateIds:A,
maxPercent:Math.round(B*100)/100
});
}
const u=Number(form.clauseEditingIndex);
if(u>=0&&clauses[u]){
clauses[u]=m;
}else{
const _27=clauses.some((d)=>(
d.scopeType===m.scopeType
&&JSON.stringify(d.objectIds||[])===JSON.stringify(m.objectIds)
&&JSON.stringify(d.groupNames||[])===JSON.stringify(m.groupNames)
&&d.targetIdentityId===m.targetIdentityId
&&JSON.stringify(d.targetCriteria)===JSON.stringify(m.targetCriteria)
&&JSON.stringify(d.targetAssignmentIds)===JSON.stringify(m.targetAssignmentIds)
&&JSON.stringify(d.natureIds)===JSON.stringify(m.natureIds)
&&d.requireAllComplete===m.requireAllComplete
&&JSON.stringify(d.templateConfigs||[])===JSON.stringify(m.templateConfigs)
));
if(!_27){
clauses.push(m);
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

function buildScorerUnknownRatioPolicy(_10,clauses){
if(clauses&& !hasSubjectiveRuleClause(clauses))return{ok:true,policy:null};
const raw=String(_10==null?'':_10).trim();
if(!raw)return{ok:true,policy:null};
const _3=Number(raw);
if(!/^\d+(\.\d{1,2})?$/.test(raw)
|| !Number.isFinite(_3)||_3<0||_3>100){
return{ok:false,policy:null,message:f.unknownRatio.policy.validation.invalidPercent};
}
return{ok:true,policy:{scopeType:'scorer_total',maxPercent:Math.round(_3*100)/100}};
}

function buildRuleClausesForBatchApply(form={}){
const clauses=Array.isArray(form.clauses)
?form.clauses.map((d)=>normalizeClauseForEdit(d))
:[];
return{
ok:clauses.length>0,
clauses,
message:clauses.length?'':c.copy_30a324d851
};
}

function buildRuleClauseText(clause={}){
const _28=getScopeLabel(clause.scopeType)||c.copy_f8d4dcaa31;
const _29=clause.targetIdentity?c.targetIdentitySummary(clause.targetIdentity):'';
const _2a=clause.requireAllComplete?c.copy_a610bcb008:c.copy_67c8d6955e;
const _2b=(clause.templateConfigs||[]).length
?(clause.templateConfigs||[])
.map((config)=>localeFormat(c.copy_6a6e8afeff,[config.templateName||c.copy_a3c996a525,config.weight,config.sortOrder]))
.join('、')
:c.copy_52740940a5;
return[_28,_29,_2a,_2b].filter(Boolean).join('；');
}

function buildRuleListItem(rule={}){
const clauses=(rule.clauses||[]).map((d)=>normalizeClauseForEdit(d));
const unknownRatioSummaries=[];
if(rule.scorerUnknownRatioPolicy&&hasSubjectiveRuleClause(clauses)){
unknownRatioSummaries.push(f.unknownRatio.policy.summary.scorerTotal({
maxPercent:rule.scorerUnknownRatioPolicy.maxPercent
}));
}
clauses.forEach((clause)=>{
(clause.unknownRatioPolicies||[]).forEach((policy)=>{
if(policy.scopeType==='clause_all'){
unknownRatioSummaries.push(f.unknownRatio.policy.summary.clauseAll({
maxPercent:policy.maxPercent
}));
return;
}
const A=new Set(policy.templateIds||[]);
const templateNames=(clause.templateConfigs||[])
.filter((config)=>A.has(config.templateId))
.map((config)=>config.templateName||c.copy_a3c996a525)
.join('、');
unknownRatioSummaries.push(f.unknownRatio.policy.summary.partial({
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
:c.copy_06c9003301
};
}

function markSelectedRules(ruleList=[],selectedRuleIds=[]){
const _2c=new Set((selectedRuleIds||[]).map((d)=>String(d)));
return(ruleList||[]).map((d)=>({
...d,
isSelected:_2c.has(String(d.id||''))
}));
}

function createSelectedRuleIdMap(selectedRuleIds=[]){
return(selectedRuleIds||[]).reduce((map,d)=>{
const id=String(d||'').trim();
if(id){
map[id]=true;
}
return map;
},{});
}

function emptyRuleFilters(){
return{
department:c.copy_31d4595959,
identity:c.copy_31d4595959
};
}

function buildRuleFilterOptions(ruleList=[]){
const P=[];
const Q=[];
const _11=new Set();
const _12=new Set();

(ruleList||[]).forEach((d)=>{
for(const[department,identity]of d.filterPairs||[[d.scorerDepartment,d.scorerIdentity]]){
if(department&& !_11.has(department)){
_11.add(department);
P.push(department);
}
if(identity&& !_12.has(identity)){
_12.add(identity);
Q.push(identity);
}
}
});

return{
departments:[c.copy_31d4595959,...P.sort((a,b)=>a.localeCompare(b,'zh-CN'))],
identities:[c.copy_31d4595959,...Q.sort((a,b)=>a.localeCompare(b,'zh-CN'))]
};
}

function normalizeRuleFilters(filters={},filterOptions=buildRuleFilterOptions()){
const department=(filterOptions.departments||[]).includes(filters.department)?filters.department:c.copy_31d4595959;
const identity=(filterOptions.identities||[]).includes(filters.identity)?filters.identity:c.copy_31d4595959;
return{
department,
identity
};
}

function filterRuleList(ruleList=[],filters=emptyRuleFilters()){
return(ruleList||[]).filter((d)=>{
const _13=filters.department&&filters.department!==c.copy_31d4595959;
const _14=filters.identity&&filters.identity!==c.copy_31d4595959;
if(!_13&& !_14)return true;
return(d.filterPairs||[[d.scorerDepartment,d.scorerIdentity]]).some(([department,identity])=>
(!_13||department===filters.department)&&(!_14||identity===filters.identity));
});
}

function buildResultFilterOptions(values=[]){
return[c.copy_31d4595959,...values.filter(Boolean)];
}

function showShortToast(title,icon='none'){
appToast.showToast({
title,
icon
});
}

function getErrorText(_2d,fallback){
return getApiErrorText(_2d,fallback);
}

const _2e=[
{value:'all',label:c.hrSearchAllCore},
{value:'name',label:c.hrSearchName},
{value:'studentId',label:c.hrSearchStudentId},
{value:'assignmentNature',label:c.hrAssignmentNature},
{value:'department',label:c.hrSearchDepartment},
{value:'identity',label:c.hrSearchIdentity},
{value:'workGroup',label:c.hrSearchWorkGroup},
{value:'membershipStatus',label:c.hrSearchMembershipStatus},
{value:'accountStatus',label:c.hrSearchAccountStatus},
{value:'profileStatus',label:c.hrSearchProfileStatus}
];

const _2f=[
{value:'name_asc',label:c.hrSortNameAsc},
{value:'student_id_asc',label:c.hrSortStudentIdAsc},
{value:'membership_status',label:c.hrSortMembershipStatus},
{value:'assignment_count_desc',label:c.hrSortAssignmentCount},
{value:'profile_status',label:c.hrSortProfileStatus},
{value:'joined_at_desc',label:c.hrSortJoinedAt},
{value:'left_at_desc',label:c.hrSortLeftAt}
];
const HR_PROFILE_STATUS_OPTIONS=[
c.hrProfilePending,
c.hrProfileApproved,
c.hrProfileRejected,
c.hrProfileNone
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


function getHrAssignmentCount(row){
const y=row.assignmentCount;
if(y===undefined&&Array.isArray(row.assignments))return row.assignments.length;
if(typeof y==='string'&& /^\d+$/.test(y))return Number(y);
return Number.isInteger(y)&&y>=0?y:null;
}

function hrDirectoryQueryOptions(rows,_4,R,S,_5){
const _15=rows.some(row=>row.studentId);
const _2g=rows.some(row=>Array.isArray(row.assignments)&&row.assignments.length);
return{
searchFields:_2e.filter(d=>{
if(d.value==='studentId')return _15;
if(d.value==='membershipStatus')return S;
if(d.value==='accountStatus')return _5;
if(d.value==='profileStatus')return R;
if(['assignmentNature','department','identity','workGroup'].includes(d.value))return _2g;
return true;
}),
sortModes:_2f.filter(d=>{
if(d.value==='student_id_asc')return _15;
if(d.value==='membership_status')return S;
if(d.value==='assignment_count_desc')return _4;
if(d.value==='profile_status')return R;
return true;
})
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

function getHrProfileReviewStatus(d){

if(d.reviewStatus!==undefined)return d.reviewStatus||'';
return d.auditStatus==='none'?'':d.auditStatus||'';
}


function formatHrProfileValue(type,raw){
const value=raw==null?'':String(raw);
if(type==='date')return formatDateTextOnly(value);
if(type==='datetime')return formatDateTimeText(normalizeDateTimeInstant(value))||value;
return value;
}

function getHrProfileStatusOrder(_i){
if(_i==='pending'){
return 0;
}
if(_i==='none'){
return 1;
}
if(_i==='approved'){
return 2;
}
return 3;
}

function normalizeAssignmentFilterTuple(H){
const l=H||{};
const department=String(l.department||l.departmentName||'');
const identity=String(l.identityCategoryName||l.identity||l.identityName||'');
const workGroup=String(l.workGroup||l.workGroupName||'');
const _16=String(l.departmentId||'');
const _2h=String(l.identityCategoryId||l.identityId||'');
const _2i=String(l.workGroupId||'');
const departmentValue=_16||(department?'legacy-department:'+department:'');
const identityValue=_2h||(identity?'legacy-identity:'+identity:'');
const workGroupValue=_2i||(workGroup
?'legacy-work-group:'+(_16||department)+':'+workGroup
:'');
return{
assignmentNature:String(l.assignmentNature||l.assignmentKind||''),
assignmentNatureLabel:String(l.assignmentNatureLabel||''),
department,
departmentValue,
identity,
identityValue,
workGroup,
workGroupValue
};
}

function addFilterOption(_6,value,label){
if(!value|| !label||_6.has(value))return;
_6.set(value,{value,label});
}

function buildHrProfileFilterOptions(rows=[]){
const _4=rows.length>0&&rows.every(row=>getHrAssignmentCount(row)!==null);
const S=rows.some(row=>row.membershipStatus==='active'||row.membershipStatus==='left');
const _5=rows.some(row=>row.showAccountState!==false&&row.accountState);
const R=rows.length>0&&rows.every(row=>['pending','approved','rejected','none'].includes(getHrProfileReviewStatus(row)));
const _2j=rows.length>0&&rows.every(row=>typeof row.isComplete==='boolean');
const _17=new Map();
const _2k={staff:c.hrNatureStaff,liaison:c.hrNatureLiaison,other:c.hrNatureOther};
const P=new Map();
const Q=new Map();
const _j=new Map();

rows.forEach((d)=>{
const _7=Array.isArray(d.assignments)?d.assignments:[];
_7.forEach((H)=>{
const g=normalizeAssignmentFilterTuple(H);
addFilterOption(_17,g.assignmentNature,g.assignmentNatureLabel||_2k[g.assignmentNature]);
addFilterOption(P,g.departmentValue,g.department);
addFilterOption(Q,g.identityValue,g.identity);
if(g.workGroupValue&&g.workGroup&& !_j.has(g.workGroupValue)){
_j.set(g.workGroupValue,{
value:g.workGroupValue,label:g.workGroup,departmentName:g.department,departmentId:g.departmentValue
});
}
});
});

const option=(value,label)=>({value,label});
const sortOptions=(_6)=>Array.from(_6.values()).sort((a,b)=>(
String(a.label).localeCompare(String(b.label),'zh-CN')||String(a.value).localeCompare(String(b.value))
));
return{
...hrDirectoryQueryOptions(rows,_4,R,S,_5),
membershipStatuses:S?[option('active',c.hrMembershipActive),option('left',c.hrMembershipLeft)]:[],
positionStates:_4?[option('with_position',c.hrWithPosition),option('without_position',c.hrWithoutPosition)]:[],
assignmentNatures:sortOptions(_17),
departments:sortOptions(P),
identities:sortOptions(Q),
workGroups:sortOptions(_j),
profileStatuses:R?[
option('pending',c.hrProfilePending),option('approved',c.hrProfileApproved),
option('rejected',c.hrProfileRejected),option('none',c.hrProfileNone)
]:[],
completenessStates:_2j?[option('complete',c.hrProfileComplete),option('incomplete',c.hrProfileIncomplete)]:[],
accountStates:_5?[
option('verified',c.hrAccountActive),
option('pending_verification',c.hrAccountPendingVerification),
option('recovery_required',c.hrAccountRecoveryRequired),
option('frozen',c.hrAccountFrozen),
option('unbound',c.hrAccountUnbound),
option('unknown',c.hrAccountUnknown)
]:[],
bindingStates:rows.some(row=>row.wxBindStatus==='bound'||row.wxBindStatus==='unbound')
?[option('bound',c.hrBindingBound),option('unbound',c.hrBindingUnbound)]
:[]
};
}

function applyHrProfileFilters(rows=[],filters=emptyHrProfileFilters()){
const _18=String(filters.keyword||'').trim().toLowerCase();
const field=filters.searchField||'all';
const matches=value=>String(value||'').toLowerCase().includes(_18);
const selected=(key)=>Array.isArray(filters[key])?filters[key]:[];
const includesSelected=(key,value)=> !selected(key).length||selected(key).includes(value);
const _2l={staff:c.hrNatureStaff,liaison:c.hrNatureLiaison,other:c.hrNatureOther};
const _k=selected('assignmentNatures').length||selected('departments').length
||selected('identities').length||selected('workGroups').length;
const matchesAssignment=g=>includesSelected('assignmentNatures',g.assignmentNature)
&&includesSelected('departments',g.departmentValue)
&&includesSelected('identities',g.identityValue)
&&includesSelected('workGroups',g.workGroupValue);
const _2m=(rows||[]).filter((d)=>{
if(!includesSelected('membershipStatuses',d.membershipStatus))return false;
if(selected('positionStates').length){
const y=getHrAssignmentCount(d);
if(y===null|| !includesSelected('positionStates',y>0?'with_position':'without_position'))return false;
}
if(!includesSelected('profileStatuses',getHrProfileReviewStatus(d)))return false;
if(selected('completenessStates').length&&(typeof d.isComplete!=='boolean'
|| !includesSelected('completenessStates',d.isComplete?'complete':'incomplete')))return false;
if(!includesSelected('accountStates',d.showAccountState===false?'':d.accountState))return false;
if(!includesSelected('bindingStates',d.wxBindStatus))return false;
const _7=Array.isArray(d.assignments)?d.assignments:[];
const _19=_k
?_7.map(normalizeAssignmentFilterTuple).filter(matchesAssignment)
:_7;
if(_k&& !_19.length)return false;
if(!_18)return true;
if(field==='name'||field==='studentId')return matches(d[field]);
if(field==='membershipStatus')return matches(d.membershipStatusText);
const _1a=d.showAccountState===false?'':d.accountStateText;
if(field==='accountStatus')return matches(_1a);
if(field==='profileStatus')return matches(d.auditStatusText);

const _1b=_19.map(H=>{
const g=_k?H:normalizeAssignmentFilterTuple(H);
const _1c=g.assignmentNatureLabel||_2l[g.assignmentNature]||'';
if(field==='assignmentNature')return _1c;
if(field==='department'||field==='identity'||field==='workGroup')return g[field];
return[_1c,g.department,g.identity,g.workGroup].filter(Boolean).join(' ');
}).join(' ');
return field==='all'
?matches([d.name,d.studentId,_1b,d.membershipStatusText,_1a,d.auditStatusText].join(' '))
:matches(_1b);
});
const dateValue=(value)=>value?new Date(value).getTime()||0:0;
return _2m.sort((a,b)=>{
const z=filters.sortMode||'name_asc';
if(z==='student_id_asc')return String(a.studentId||'').localeCompare(String(b.studentId||''),'zh-CN');
if(z==='membership_status')return String(a.membershipStatus||'').localeCompare(String(b.membershipStatus||''))||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(z==='assignment_count_desc')return Number(b.assignmentCount||0)-Number(a.assignmentCount||0)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(z==='profile_status')return getHrProfileStatusOrder(getHrProfileReviewStatus(a))-getHrProfileStatusOrder(getHrProfileReviewStatus(b))||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(z==='joined_at_desc')return dateValue(b.joinedAt)-dateValue(a.joinedAt)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
if(z==='left_at_desc')return dateValue(b.leftAt)-dateValue(a.leftAt)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
return String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
});
}

function emptyResultFilters(){
return{
department:c.copy_31d4595959,
identity:c.copy_31d4595959,
workGroup:c.copy_31d4595959,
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
return c.copy_dfb6c2130f;
}
if(type==='sequence'){
return c.copy_5f0b7c7728;
}
if(type==='date'){
return c.copy_45d46b9df2;
}
if(type==='phone'){
return c.copy_8e0c2b3066;
}
if(type==='email'){
return c.copy_138db9568c;
}
return c.copy_7dd268a8b6;
}

function buildFieldHint(field={}){
if(field.type==='text'&&((field.minLength!=null&&field.minLength!=='')||(field.maxLength!=null&&field.maxLength!==''))){
const o=[];
if(field.minLength!=null&&field.minLength!==''){
o.push(localeFormat(c.copy_3f8754b30b,[field.minLength]));
}
if(field.maxLength!=null&&field.maxLength!==''){
o.push(localeFormat(c.copy_451c378411,[field.maxLength]));
}
return localeFormat(c.copy_4be5ecab0a,[o.join('，')]);
}

if(field.type==='number'){
const _l=field.allowDecimal===false?c.copy_a3dea6ada5:c.copy_ad3542efbf;
if(field.numberRule==='length_range'&&((field.minDigits!=null&&field.minDigits!=='')||(field.maxDigits!=null&&field.maxDigits!==''))){
const o=[];
if(field.minDigits!=null&&field.minDigits!==''){
o.push(localeFormat(c.copy_3f8754b30b,[field.minDigits]));
}
if(field.maxDigits!=null&&field.maxDigits!==''){
o.push(localeFormat(c.copy_451c378411,[field.maxDigits]));
}
return localeFormat(c.copy_d55da089ba,[o.join('，'),_l]);
}
if((field.minValue!=null&&field.minValue!=='')||(field.maxValue!=null&&field.maxValue!=='')){
const o=[];
if(field.minValue!=null&&field.minValue!==''){
o.push(localeFormat(c.copy_82f906c927,[field.minValue]));
}
if(field.maxValue!=null&&field.maxValue!==''){
o.push(localeFormat(c.copy_5a2de860a6,[field.maxValue]));
}
return localeFormat(c.copy_62b07016a8,[o.join('，'),_l]);
}
return _l;
}

if(field.type==='date'){
return c.copy_fd57aa07b7;
}

if(field.type==='datetime'){
return c.profileFieldHintDatetime;
}

if(field.type==='phone'){
return c.copy_388528b146;
}

if(field.type==='email'){
return c.copy_4dbdb20d7c;
}

return'';
}

function validateProfileField(field={},X){
const value=normalizeEmptyValue(X);

if(!value){
return'';
}

if(field.type==='text'){
const _1d=Array.from(value).length;
if(field.minLength!=null&&field.minLength!==''&&_1d<field.minLength){
return localeFormat(c.copy_245abb6cb3,[field.label,field.minLength]);
}
if(field.maxLength!=null&&field.maxLength!==''&&_1d>field.maxLength){
return localeFormat(c.copy_0d42479c01,[field.label,field.maxLength]);
}
}

if(field.type==='number'){
if(field.allowDecimal===false&& !/^[+-]?\d+$/.test(value)){
return localeFormat(c.copy_8d49f37a37,[field.label]);
}
const _m=Number(value);
if(!Number.isFinite(_m)){
return localeFormat(c.copy_952bf81d5f,[field.label]);
}
if(field.numberRule==='length_range'){
const _1e=getNumericLength(value);
if(field.minDigits!=null&&field.minDigits!==''&&_1e<field.minDigits){
return localeFormat(c.copy_8d415deaa0,[field.label,field.minDigits]);
}
if(field.maxDigits!=null&&field.maxDigits!==''&&_1e>field.maxDigits){
return localeFormat(c.copy_8ce15854f9,[field.label,field.maxDigits]);
}
}else{
if(field.minValue!=null&&field.minValue!==''&&_m<field.minValue){
return localeFormat(c.copy_2c1cbd4cee,[field.label,field.minValue]);
}
if(field.maxValue!=null&&field.maxValue!==''&&_m>field.maxValue){
return localeFormat(c.copy_3f2df8f2ed,[field.label,field.maxValue]);
}
}
}

if(field.type==='sequence'&&Array.isArray(field.options)&&field.options.length&&field.options.indexOf(value)=== -1){
return localeFormat(c.copy_8a0bd4d5b9,[field.label]);
}

if(field.type==='date'&& !isValidDateString(value)){
return localeFormat(c.copy_993602ff18,[field.label]);
}

if(field.type==='datetime'&& !isValidDateTimeValue(value)){
return localeFormat(c.copy_993602ff18,[field.label]);
}

if(field.type==='phone'&& !/^1[3-9]\d{9}$/.test(value)){
return localeFormat(c.copy_9973008adb,[field.label]);
}

if(field.type==='email'&& !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)){
return localeFormat(c.copy_9973008adb,[field.label]);
}

return'';
}

function tryParseDateValue(value){
const _1f=normalizeDateLiteral(value);
if(!_1f)return null;
const o=_1f.split('-').map((d)=>Number(d));
return{year:o[0],month:o[1],day:o[2]};
}

function detectFieldTypeFromValues(values){
let _8=(values||[]).filter(function(v){return String(v||'').trim()!=='';});
if(!_8.length)return'text';

let _1g=true;
let _1h=true;
let _1i=true;
let _1j=true;

const _1k=detectColumnDateType(_8);
if(_1k)return _1k;

for(let i=0;i<_8.length;i++){
let v=String(_8[i]).trim();
if(!tryParseDateValue(v))_1g=false;
if(!/^1[3-9]\d{9}$/.test(v))_1h=false;
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))_1i=false;
if(!isFinite(Number(v))||v==='')_1j=false;
}

if(_1g)return'date';
if(_1h)return'phone';
if(_1i)return'email';
if(_1j)return'number';
return'text';
}

let _2n=['null','NULL','Null',c.copy_54e953f1bb,c.copy_da3d159c7a,'N/A','NA','n/a','na','-','—','none','None','/','\\'];

function normalizeEmptyValue(value){
let v=String(value==null?'':value).trim();
if(!v)return'';
if(_2n.indexOf(v)!== -1)return'';
return v;
}

function getFieldTypeDisplayName(e){
let ft=(e&&e.type)||'text';
let option=PROFILE_FIELD_TYPE_OPTIONS.find(function(d){return d.value===ft;});
return option?option.label:c.copy_12e5c96d1e;
}

function getFieldTypeLabelForTarget(k,w){
if(!k||k==='ignore')return'—';
if(k==='name'||k==='studentId'||k==='department'
||k==='identity'||k==='workGroup'){
return c.copy_12e5c96d1e;
}
let x=w||[];
for(let i=0;i<x.length;i++){
if(x[i].id===k)return getFieldTypeDisplayName(x[i]);
}
return c.copy_12e5c96d1e;
}

function validateCsvValueAgainstField(value,e){
let v=normalizeEmptyValue(value);
let D=(e&&e.type)||'text';
let q=getFieldTypeDisplayName(e);
const I=String(e&&e.label||q);

if(!v)return{ok:true};

if(D==='text'){
if(e.minLength&&v.length<Number(e.minLength)){
return{ok:false,reason:localeFormat(c.copy_245abb6cb3,[I,e.minLength]),fieldType:q};
}
if(e.maxLength&&v.length>Number(e.maxLength)){
return{ok:false,reason:localeFormat(c.copy_0d42479c01,[I,e.maxLength]),fieldType:q};
}
return{ok:true};
}

if(D==='number'){
if(e.allowDecimal===false&& !/^[+-]?\d+$/.test(v)){
return{ok:false,reason:c.copy_007b4d4286,fieldType:q};
}
let num=Number(v);
if(!isFinite(num))return{ok:false,reason:c.copy_d208f302ad,fieldType:q};
if(e.numberRule==='length_range'){
let _1l=String(v).replace(/^[+-]/,'').replace('.','').length;
if(e.minDigits&&_1l<Number(e.minDigits)){
return{ok:false,reason:localeFormat(c.copy_8d415deaa0,[I,e.minDigits]),fieldType:q};
}
if(e.maxDigits&&_1l>Number(e.maxDigits)){
return{ok:false,reason:localeFormat(c.copy_8ce15854f9,[I,e.maxDigits]),fieldType:q};
}
}else{
if(e.minValue!==''&&e.minValue!=null&&num<Number(e.minValue)){
return{ok:false,reason:localeFormat(c.copy_2c1cbd4cee,[I,e.minValue]),fieldType:q};
}
if(e.maxValue!==''&&e.maxValue!=null&&num>Number(e.maxValue)){
return{ok:false,reason:localeFormat(c.copy_3f2df8f2ed,[I,e.maxValue]),fieldType:q};
}
}
return{ok:true};
}

if(D==='sequence'){
let _9=[];
if(Array.isArray(e.options)){
_9=e.options;
}else if(e.optionsText){
_9=String(e.optionsText).split(/[\n,]/).map(function(s){return s.trim();}).filter(function(s){return s;});
}
if(_9.length&&_9.indexOf(v)=== -1){
return{ok:false,reason:c.copy_821b3229b0,fieldType:q};
}
return{ok:true};
}

if(D==='date'){
if(!normalizeDateLiteral(v))return{ok:false,reason:c.copy_a1eb0bc51c,fieldType:q};
return{ok:true};
}

if(D==='datetime'){
if(!normalizeDateTimeInstant(v))return{ok:false,reason:c.copy_a1eb0bc51c,fieldType:q};
return{ok:true};
}

if(D==='phone'){
if(!/^1[3-9]\d{9}$/.test(v))return{ok:false,reason:c.copy_332cb0e0e9,fieldType:q};
return{ok:true};
}

if(D==='email'){
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return{ok:false,reason:c.copy_0ce7e15a71,fieldType:q};
return{ok:true};
}

return{ok:true};
}

function jaccardCharSimilarity(a,b){
return _p.jaccardCharSimilarity(a,b);
}

function autoMapCsvColumn(_2o,w){
let h=String(_2o||'').trim().toLowerCase();
if(!h)return'ignore';
let _2p=0.4;

let _2q=[
{target:'name',aliases:[c.copy_3c946202ff,'name']},
{target:'studentId',aliases:[c.copy_cbb853db1b,'studentid','student id']},
{target:'department',aliases:[c.copy_027e560285,c.copy_62f8e70200,c.copy_bc011e4e3b,c.copy_a98e7f3519,'department']},
{target:'identity',aliases:[c.copy_51b18db06b,c.copy_474f638a6f,'identity']},
{target:'workGroup',aliases:[c.copy_6e82088dd6,c.copy_be736f763d,c.copy_7b66955494,'workgroup','work group']}
];

function scoreCandidates(_1m,l){
let E=null;
for(let i=0;i<_1m.length;i++){
let J=_1m[i];
let _1n=J.aliases||[J.label||''];
for(let j=0;j<_1n.length;j++){
let _1o=String(_1n[j]||'').trim().toLowerCase();
if(!_1o)continue;
const T=_p.scoreFieldLabels(h,_1o).score;
if(T>=_2p){
if(!E||T>E.score){
E={target:J.target||J.id,score:T,source:l};
}else if(T===E.score&&l==='ext'&&E.source==='basic'){
E={target:J.target||J.id,score:T,source:l};
}
}
}
}
return E;
}

let U=scoreCandidates(_2q,'basic');

let _1p=[];
let x=w||[];
for(let i=0;i<x.length;i++){
_1p.push({target:x[i].id,aliases:[x[i].label]});
}
let K=scoreCandidates(_1p,'ext');

let L=null;
if(U&&K){
if(K.score>U.score){
L=K;
}else if(U.score>K.score){
L=U;
}else{
L=K;
}
}else{
L=U||K;
}

return L?L.target:'ignore';
}

function buildCsvMappingOptions(w){
let F=[c.copy_d7f0ba5c5a,c.copy_3c946202ff,c.copy_cbb853db1b,c.copy_62f8e70200,c.copy_474f638a6f,c.copy_41b3f85916];
let values=['ignore','name','studentId','department','identity','workGroup'];
let x=w||[];
for(let i=0;i<x.length;i++){
F.push('→ '+x[i].label+c.copy_06bb0a0ac7);
values.push(x[i].id);
}
return{labels:F,values:values};
}

function getOptionIndex(values,k){
for(let i=0;i<values.length;i++){
if(values[i]===k)return i;
}
return 0;
}

function refreshCsvMappingOptions(rows,w){
let _n=buildCsvMappingOptions(w);
let M={};
let V=rows||[];
for(let i=0;i<V.length;i++){
let k=V[i]&&V[i].target;
if(k&&k!=='ignore')M[k]=i;
}

let _1q=[];
for(let rowIndex=0;rowIndex<V.length;rowIndex++){
let W=V[rowIndex]||{};
let F=[];
let values=[];
for(let optionIndex=0;optionIndex<_n.values.length;optionIndex++){
let value=_n.values[optionIndex];
if(value!=='ignore'&&M[value]!==undefined&&M[value]!==rowIndex){
continue;
}
F.push(_n.labels[optionIndex]);
values.push(value);
}
let k=W.target||'ignore';
if(values.indexOf(k)=== -1)k='ignore';
let _1r=getOptionIndex(values,k);
_1q.push({
columnIndex:W.columnIndex,
columnKey:W.columnKey,
header:W.header,
target:k,
fieldTypeLabel:getFieldTypeLabelForTarget(k,w),
sampleValue:W.sampleValue,
mappingLabels:F,
mappingValues:values,
optionIndex:_1r,
optionLabel:F[_1r]||F[0]||c.copy_e19cf95e29
});
}
return _1q;
}

function buildCsvColumnMapping(_1s,_1t,w){
let _1u=buildCsvMappingOptions(w);
let rows=[];
let M={};

for(let i=0;i<_1s.length;i++){
let _1v=_1s[i];
let _o=[];

for(let r=1;r<Math.min(_1t.length,6);r++){
let dr=_1t[r]||[];
_o.push(dr[i]||'');
}

let k=autoMapCsvColumn(_1v,w);
if(k!=='ignore'&&M[k]!==undefined)k='ignore';
if(k!=='ignore')M[k]=i;

rows.push({
columnIndex:i,
columnKey:'column-'+i,
header:_1v,
target:k,
sampleValue:_o.length>0?String(_o[0]||'').trim():''
});
}
return{
rows:refreshCsvMappingOptions(rows,w),
labels:_1u.labels,
values:_1u.values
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
getHrAssignmentCount,
formatHrProfileValue,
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
