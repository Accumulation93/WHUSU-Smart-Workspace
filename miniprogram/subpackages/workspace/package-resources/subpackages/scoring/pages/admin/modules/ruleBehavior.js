const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/workGroupScope');
const{groupLabels}=require('../../../../../utils/workGroupLabels');
const _1=require('../../../../../utils/actionFeedback');
const _2=require('../../../../../locales/zh-CN/scoringExtension');
const ruleCommon=require('../../../../../../../../locales/zh-CN/common');
const _3=require('../../../../../locales/zh-CN/objectiveScoring');
const _4=[{value:'all_objects',label:_2.allObjects},{value:'object_groups',label:_2.objectGroups},{value:'specific_objects',label:_2.specifiedObjects}];
const _5=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _6=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const{RULE_SCOPE_OPTIONS,emptyRuleForm,emptyRuleFilters,buildRuleListItem,buildRuleFilterOptions,markSelectedRules,filterRuleList,normalizeRuleFilters,createSelectedRuleIdMap,getScopeLabel,buildRuleClausesForBatchApply,buildRuleClausesForSave,normalizeClauseForEdit,moveItem,refreshTemplateConfigSortOrder,buildScorerUnknownRatioPolicy}=_6;
const _7=require('../../../../../../../../utils/orgSession');
const{createResultError}=require('../../../../../../../../utils/api');
const{navigateToTrustedRoute}=require('../../../../../../../../utils/trustedNavigation');
const _8=require('../../../../../../../../locales/zh-CN/identityNatureRelations');

const _9=_2.participantScope;
const _a=require('../../../../../utils/pickerList');
const _b=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{objectChoiceFilters,sameDepartmentChoices}=require('../../../../../utils/scoringObjectChoices');
const _c=[
['natureIds','ruleNatureList',_9.nature,_9.sameNature],
['departmentIds','departmentList',_9.department,_9.sameDepartment],
['workGroupIds','ruleWorkGroups',_9.workGroup,_9.sameWorkGroup],
['identityIds','identityList',_9.identity,_9.sameIdentity]
];
const _d=[{value:'criteria',label:_9.conditions},{value:'assignments',label:_9.assignments}].concat(RULE_SCOPE_OPTIONS||[]);

function notifyRuleChange(_e){
if(typeof _e.invalidateScoreResultsCache==='function')_e.invalidateScoreResultsCache();
if(_e.data.embeddedWorkbench)_e.triggerEvent('ruleschanged');
}

function scorerCriteria(_f){
if(_f.scorerCriteria)return _f.scorerCriteria;
if(_f.scorerSelection==='criteria')return{};
if(_f.scorerSelection==='assignments')return emptyRuleForm(true).scorerCriteria;
return{
natureIds:_f.natureIds&&_f.natureIds.length?_f.natureIds:null,
departmentIds:_f.scorerDepartmentId?[_f.scorerDepartmentId]:null,
workGroupIds:null,identityIds:_f.scorerIdentityId?[_f.scorerIdentityId]:null
};
}


function displayClauseScope(_f){
return _f.clauseScope==='all_people'&&Array.isArray(_f.clauseNatureIds)&&_f.clauseNatureIds.length
?'criteria':_f.clauseScope;
}

function targetCriteria(_f){
if(_f.clauseScope==='criteria')return _f.clauseTargetCriteria||{};
const _g=_f.clauseScope&&_f.clauseScope.indexOf('same_work_group')===0;
const _h=_g||_f.clauseScope&&_f.clauseScope.indexOf('same_department')===0;
const _i=['same_department_identity','same_work_group_identity','identity_only'].includes(_f.clauseScope);
return{
natureIds:_f.clauseNatureIds&&_f.clauseNatureIds.length?_f.clauseNatureIds:null,
departmentIds:_h?'same':null,workGroupIds:_g?'same':null,
identityIds:_i?(_f.clauseTargetIdentityId?[_f.clauseTargetIdentityId]:[]):null
};
}

function criterionName(key,item){
if(!item)return _2.visibilityGroups.unavailableOption;
return key==='workGroupIds'?item.groupLabel||item.name:item.displayName||item.name;
}

function criterionOptions(_j,_k,key,ids){
const field=_c.find(_l=>_l[0]===key);
const _m=new Set(ids);
const options=[];
const _n=new Map(_a(_j.departmentList).map(row=>[row.id,row.name]));
for(const item of _a(_j[field[1]])){
const _o=_m.delete(item.id);
const _p=key==='workGroupIds'&& !_0.allowed(_k.departmentIds,item);
const _q=key==='identityIds'&&Array.isArray(_k.natureIds)
&&_k.natureIds.length>0&&item.natureIds&& !item.natureIds.some(id=>_k.natureIds.includes(id));
const removeOnly= !!(_p||_q);
if(!_o&&removeOnly)continue;
const _r={id:item.id,name:criterionName(key,item),removeOnly};
if(_p&&item.departmentId)_r.unavailableReason=_9.groupMismatch;
if(_q&&item.natureIds.length)_r.unavailableReason=_8.incompatible;
if(key==='workGroupIds'){
if(_r.name!==item.name)_r.originalName=item.name;
_r.departmentId=item.departmentId;
_r.departmentName=_n.get(item.departmentId)||item.departmentName||'';
}
options.push(_r);
}
for(const id of _m)options.push({id,name:_2.visibilityGroups.unavailableOption,removeOnly:true});
return options;
}

function criterionRows(_j,_k,target){
const modes=[_9.any,_9.specified];
if(target)modes.push(_9.same);
return _c.map(([key,list,label])=>{
const _m=_k[key];
const mode=_m===null?0:_m==='same'&&target?2:1;
const ids=Array.isArray(_m)?_m:[];
const _s=ids.length===1&&_a(_j[list]).find(item=>item.id===ids[0]);
const summary=mode!==1?'':ids.length===1?criterionName(key,_s):_b.selectedCount(ids.length);
const departmentName=key==='workGroupIds'&&_s?_s.departmentName||'':'';
return{key,label,modes,mode,summary,departmentName};
});
}

function applyRuleCriterion(_e,target,key,_t,_u){
const _f=_e.data.ruleForm;
const _v={...(target?targetCriteria(_f):scorerCriteria(_f)),[key]:_t};
if(key==='departmentIds'&&Array.isArray(_v.workGroupIds)){
const _w=_0.conflicts(_t,_v.workGroupIds,_a(_e.data.ruleWorkGroups));
_v.workGroupIds=_0.retain(_v.workGroupIds,_w);
}
const field=target?'ruleTargetRows':'ruleScorerRows';
const _x={..._u,[field]:criterionRows(_e.data,_v,target)};
_e.setData(target?{
'ruleForm.clauseScope':'criteria','ruleForm.clauseScopeLabel':_9.conditions,
ruleScopeDisplay:'criteria',ruleScopeDisplayLabel:_9.conditions,
'ruleForm.clauseTargetCriteria':_v,..._x
}:{'ruleForm.scorerSelection':'criteria','ruleForm.scorerCriteria':_v,..._x});
}

const _y={ruleObjectPicker:false,ruleCriterionTitle:'',ruleObjectOptions:[],ruleObjectValue:[],ruleObjectFilters:null};

function scopeError(_j,_k,target){
for(const[key,list]of _c){
const ids=_k&&_k[key];
if(_k&&(ids===null||target&&ids==='same'))continue;
if(!Array.isArray(ids)|| !ids.length)return _9.incomplete;
for(const id of ids){
const item=_a(_j[list]).find(row=>row.id===id);
if(!item)return _9.unavailable;
if(key==='workGroupIds'&&Array.isArray(_k.departmentIds)
&& !_k.departmentIds.includes(item.departmentId))return _9.groupMismatch;
if(key==='identityIds'&&Array.isArray(_k.natureIds)
&&item.natureIds&& !item.natureIds.some(_t=>_k.natureIds.includes(_t)))return _8.incompatible;
}
}
return'';
}

function assignmentError(_j,ids,_z){
if(!ids|| !ids.length)return _z;
return _j.rulesLoadedFor&&ids.some(id=> !_j.ruleAssignments.some(row=>row.assignmentId===id))?_9.unavailable:'';
}

function validateScopes(_j,_f,clauses){
let error='';
if(_f&&_f.scorerSelection==='criteria')error=scopeError(_j,_f.scorerCriteria,false);
if(_f&&_f.scorerSelection==='assignments')error=assignmentError(_j,_f.scorerAssignmentIds,_2.scorersRequired);
for(const clause of clauses){
if(error)break;
if(clause.scopeType==='criteria')error=scopeError(_j,clause.targetCriteria,true);
if(clause.scopeType==='assignments')error=assignmentError(_j,clause.targetAssignmentIds,_9.targetsRequired);
}
if(error)appToast.showToast({title:error,icon:'none'});
return!error;
}

function filterPairs(row,_j){
if(row.scorerSelection==='conditions')return[[row.scorerDepartment,row.scorerIdentity]];
const _m=row.scorerSelection==='assignments'?new Set(row.scorerAssignmentIds):null;
const c=row.scorerCriteria;
const _10=new Map();
for(const task of _j.ruleAssignments||[]){
if(_m? !_m.has(task.assignmentId):!c
||(Array.isArray(c.natureIds)&& !c.natureIds.includes(task.assignmentNature))
||(Array.isArray(c.departmentIds)&& !c.departmentIds.includes(task.departmentId))
||(Array.isArray(c.identityIds)&& !c.identityIds.includes(task.identityCategoryId))
||(Array.isArray(c.workGroupIds)&& !c.workGroupIds.includes(task.workGroupId)))continue;
_10.set(task.departmentId+'/'+task.identityCategoryId,[task.department,task.identityCategory]);
}
return[..._10.values()];
}

function scopeSummary(_j,item,target){
const groups=[];
const _11=target?item.scopeType:item.scorerSelection;
if(_11==='assignments'){
const ids=target?item.targetAssignmentIds:item.scorerAssignmentIds;
const _12=(ids||[]).map(id=>(_j.ruleAssignments||[]).find(row=>row.assignmentId===id));
const _13=_12.slice(0,3).map(row=>row&&row.name||_2.unavailableAssignment);
return{text:_9.summary([_9.assignmentCount(_12.length),_9.values(_13)]),groups};
}
const _k=target?item.targetCriteria||targetCriteria({
clauseScope:item.scopeType,clauseNatureIds:item.natureIds,clauseTargetIdentityId:item.targetIdentityId
}):scorerCriteria(item);
const _14=[];
for(const[key,list,,same]of _c){
const _15=_k&&_k[key];
if(_15===null)continue;
if(_15==='same'){_14.push(same);continue;}
if(!Array.isArray(_15)|| !_15.length)return{text:_9.unavailable,groups:[]};
if(key==='workGroupIds'){
for(const id of _15){
const row=_a(_j[list]).find(_16=>_16.id===id);
groups.push({id,name:criterionName(key,row),departmentName:row&&row.departmentName||''});
}
continue;
}
_14.push(_9.values(_15.map(id=>{
const row=_a(_j[list]).find(_16=>_16.id===id);
return criterionName(key,row);
})));
}
return{text:_14.length||groups.length?_9.summary(_14):_9.all,groups};
}

function ruleObjectFilters(_12,_n){
return objectChoiceFilters(_a(_12),_b.department,_2,_a(_n))||null;
}

function scopeConfirmation(summary){
const _13=summary.groups.map(_g=>_g.departmentName
?_g.name+'（'+_g.departmentName+'）':_g.name);
return _9.summary([summary.text,_9.values(_13)].filter(Boolean));
}

function scorerFields(_f){
const _17=_f.scorerSelection||'conditions';
if(_17==='criteria')return{scopeVersion:2,scorerSelection:_17,scorerCriteria:_f.scorerCriteria};
if(_17==='assignments')return{
scopeVersion:2,scorerSelection:_17,scorerAssignmentIds:_f.scorerAssignmentIds||[],natureIds:null
};
return{scopeVersion:2,scorerSelection:_17,natureIds:_f.natureIds,
scorerDepartmentId:_f.scorerDepartmentId,scorerIdentityId:_f.scorerIdentityId};
}

function emptyTemplateDraft(){
return{
clauseTemplateId:'',clauseTemplateName:'',clauseTemplateMode:'subjective',
clauseTemplateWeight:'1',clauseTemplateOrder:'',clauseTemplateConfigEditingIndex:-1,
clauseCalculationMethod:'weighted_average',clauseTrimHighCount:0,clauseTrimLowCount:0
};
}

function revealInlineTemplateEditor(_e){
const{clauseTemplateInlineEditIndex:index,ruleForm}=_e.data;
revealScoringEditor(_e,'.template-config-inline-edit',null,(_18,_19)=>{

if(_e.data.clauseTemplateInlineEditIndex!==index||_e.data.ruleForm!==ruleForm)return false;
const _1a=wx.getWindowInfo&&(wx.getWindowInfo()||{}).windowHeight;
return!(_18.top>=_19&&_18.bottom<=_1a);
});
}

function includesSavedRules(_12,ids){
if(!ids|| !ids.length)return true;
const _1b=new Set((_12||[]).map(row=>row.id));
return ids.every(id=>_1b.has(id));
}

function canChangeRule(_e,_1c){
return!_e.data.authorizationEnforced
||(_e.data.actionCapabilities||{})['scoring.rules.'+_1c]===true;
}

function requireRuleSelection(_e){
const _j=_e.data;
if(_j.loadingMap&&_j.loadingMap.rules)return false;
const _1d=_j.authorizationEnforced?canChangeRule(_e,'update')
:_j.isSuperAdmin||(_j.user&&_j.user.permissions||{})['scoring.rules']===true;
if(!_1d)_1('forbidden');
return _1d;
}

module.exports=Behavior({
data:{ruleTemplateModes:['subjective','objective'],ruleCommon,ruleActivityUnknownRatioMaxPercent:'',ruleScorerSelectionOptions:[_9.conditions,_9.assignments],ruleWorkGroups:[],rulePickingTarget:false,ruleTargetPeople:[],ruleScorerRows:[],ruleTargetRows:[],ruleTargetSummaries:[],ruleScorerPicker:false,ruleObjectPicker:false,ruleCriterionTitle:'',ruleAssignments:[],ruleScorerOptions:[],ruleScorerValue:[],ruleScorerPeople:[],ruleObjectOptions:[],ruleObjectValue:[],ruleObjectNames:[],ruleGroupSummary:'',ruleObjects:[],ruleRelations:_8,ruleNatureList:[],ruleScorerNatureOptions:[],ruleTargetNatureOptions:[],ruleScorerIdentities:[],ruleTargetIdentities:[]},
methods:{
onRuleScorerSelection(e){
if(this.data.loadingMap.saveRule)return;
const _f=this.data.ruleForm;
const _1e=Number(e.detail.value)===1;
if(_1e===(_f.scorerSelection==='assignments'))return;
this.setData({'ruleForm.scorerSelection':_1e?'assignments':'criteria','ruleForm.scorerCriteria':scorerCriteria(_f)});
this.refreshRuleNatureChoices();
},
updateRuleCriterion(e){
if(this.data.loadingMap.saveRule||this.data.ruleObjectPicker)return;
const{side,key}=e.currentTarget.dataset;
const target=side==='target';
const row=(target?this.data.ruleTargetRows:this.data.ruleScorerRows).find(item=>item.key===key);
if(!row)return;
const mode=Number(e.detail.value);
if(mode===1)return this.openRuleCriterion(e);
if(mode!==row.mode&&row.modes[mode])applyRuleCriterion(this,target,key,mode===2?'same':null,{});
},
openRuleCriterion(e){
if(this.data.loadingMap.saveRule||this.data.ruleObjectPicker)return;
const{key,side}=e.currentTarget.dataset;
const _f=this.data.ruleForm,target=side==='target';
const row=(target?this.data.ruleTargetRows:this.data.ruleScorerRows).find(item=>item.key===key);
if(!row)return;
const _k=target?targetCriteria(_f):scorerCriteria(_f);
const ids=Array.isArray(_k[key])?_k[key].slice():[];
this._ruleCriterion={
key,target,activity:this.data.currentActivityId,rule:_f.id,index:_f.clauseEditingIndex,
request:_7.beginRequest(this,'ruleCriterion')
};
const options=criterionOptions(this.data,_k,key,ids);
const _n=_a(this.data.departmentList);
const _1f=key==='workGroupIds'&&target&&_k.departmentIds==='same'
&&_f.scorerSelection!=='assignments'
&&sameDepartmentChoices(options,_n,_a(scorerCriteria(_f).departmentIds),_b.department,_9.same);

const _1g=_a(_k.departmentIds);
const _1d=new Set(_1g.length?_1g:options.filter(item=> !item.removeOnly).map(item=>item.departmentId));
const filters=key==='workGroupIds'?[{
key:'departmentId',label:_b.department,
defaultId:_1g.length===1?_1g[0]:'',
options:_n.filter(_h=>_1d.has(_h.id)).map(({id,name})=>({id,name}))
}]:[];
this.setData({
ruleCriterionTitle:row.label,ruleObjectOptions:_1f?_1f.options:options,
ruleObjectFilters:_1f?_1f.filters:filters,
ruleObjectValue:ids,ruleObjectPicker:true
});
},
openRuleScorerPicker(e){
if(this.data.loadingMap.saveRule)return;
const target=e.currentTarget.dataset.side==='target';
const _m=target?this.data.ruleTargetPeople:this.data.ruleScorerPeople;
const _12=this.data.ruleAssignments;
this._rulePickerRequest=_7.beginRequest(this,'rulePeople');
this._rulePickerActivity=this.data.currentActivityId;
this.setData({ruleScorerPicker:true,rulePickingTarget:target,ruleScorerValue:_m,
ruleScorerOptions:_12});
},
closeRuleScorerPicker(){
this._rulePickerRequest=null;
this.setData({ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
},
confirmRuleScorerPicker(e){
if(!this._rulePickerRequest||this._rulePickerActivity!==this.data.currentActivityId
|| !_7.isRequestCurrent(this,this._rulePickerRequest))return this.closeRuleScorerPicker();
const field=this.data.rulePickingTarget?'clauseTargetAssignmentIds':'scorerAssignmentIds';
this._rulePickerRequest=null;
this.setData({['ruleForm.'+field]:(e.detail.items||[]).map(row=>row.assignmentId),
ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
this.refreshRuleNatureChoices();
},
openRuleObjectPicker(){
if(this.data.loadingMap.saveRule||this.data.ruleObjectPicker)return;
const _f=this.data.ruleForm;
const groups=_f.clauseScope==='object_groups';
const _1h=groups
?_6.objectGroupChoices(_a(this.data.ruleObjects).map(row=>row.groupName||''),_f.clauseGroupNames)
:{options:_a(this.data.ruleObjects),value:_a(_f.clauseObjectIds).slice()};
this._ruleCriterion={
scope:_f.clauseScope,activity:this.data.currentActivityId,rule:_f.id,index:_f.clauseEditingIndex,
request:_7.beginRequest(this,'ruleCriterion')
};
this.setData({ruleCriterionTitle:groups?_2.chooseObjectGroups:'',ruleObjectPicker:true,
ruleObjectOptions:_1h.options,ruleObjectValue:_1h.value,
ruleObjectFilters:groups?null:ruleObjectFilters(_1h.options,this.data.departmentList)});
},
closeRuleObjectPicker(){
const _1i=this._ruleCriterion;
this._ruleCriterion=null;
if(!_1i||_1i.scope)return this.setData(_y);
const field=_1i.target?'ruleTargetRows':'ruleScorerRows';
this.setData({..._y,[field]:this.data[field]});
},
confirmRuleObjectPicker(e){
const _1i=this._ruleCriterion;
if(!_1i)return;
const _f=this.data.ruleForm;
if(!this.data.ruleObjectPicker||_1i.activity!==this.data.currentActivityId||_1i.rule!==_f.id
||_1i.index!==_f.clauseEditingIndex|| !_7.isRequestCurrent(this,_1i.request)){
this.closeRuleObjectPicker();
return;
}
if(!e.detail|| !Array.isArray(e.detail.ids))return _1('changed');
const ids=[...new Set(e.detail.ids)];
if(_1i.scope){
if(_1i.scope!==_f.clauseScope||this.data.currentActivityTargetKind!=='object')return this.closeRuleObjectPicker();
const groups=_1i.scope==='object_groups';
const _15=groups?_6.objectGroupNames(_a(this.data.ruleObjectOptions),ids):ids;
if(!_15)return _1('changed');
this._ruleCriterion=null;
this.setData({..._y,[groups?'ruleForm.clauseGroupNames':'ruleForm.clauseObjectIds']:_15});
this.refreshRuleNatureChoices();
return;
}
const _1j=new Set(_a(this.data.ruleObjectOptions).map(item=>item.id));
if(ids.some(id=> !_1j.has(id))){
this.closeRuleObjectPicker();
appToast.showToast({title:_9.unavailable,icon:'none'});
return;
}
this._ruleCriterion=null;
applyRuleCriterion(this,_1i.target,_1i.key,ids,_y);
},
refreshRuleNatureChoices(){
const _1k=this.data.ruleForm.natureIds||[],target=this.data.ruleForm.clauseNatureIds||[];
const _1l=this.data.identityList||[],_1m=this.data.ruleNatureList||[];
const _f=this.data.ruleForm;
const _1n=new Map((this.data.ruleAssignments||[]).map(row=>[row.assignmentId,row]));
const people=(ids)=>(ids||[]).map(id=>{
const row=_1n.get(id)||{assignmentId:id,name:_2.unavailableAssignment};
const _1o={assignmentLabel:row.assignmentLabel||'',assignmentNatureLabel:row.assignmentNatureLabel||row.assignmentNatureName||row.natureName||'',identityCategory:row.identityCategoryName||row.identityCategory||row.identity||'',department:row.departmentName||row.department||'',workGroup:row.workGroupName||row.workGroup||''};
const _1p=_1o.identityCategory||_1o.department||_1o.workGroup;
return Object.assign({},row,{positions:_1p?[_1o]:[],positionNotice:_1p?'':_2.unavailableAssignmentHelp});
});
const _1q={},_1r={};
for(const row of _a(this.data.ruleObjects)){
_1q[row.id]=row.name;
if(row.departmentName)_1r[row.id]=row.departmentName;
}
const ruleScopeDisplay=displayClauseScope(_f);
this.setData({
scopeOptions:this.data.currentActivityTargetKind==='object'?_4:_d,
ruleScopeDisplay,ruleScopeDisplayLabel:getScopeLabel(ruleScopeDisplay),
ruleScorerPeople:people(_f.scorerAssignmentIds),ruleTargetPeople:people(_f.clauseTargetAssignmentIds),
ruleScorerCount:_9.assignmentCount((_f.scorerAssignmentIds||[]).length),
ruleTargetCount:_9.assignmentCount((_f.clauseTargetAssignmentIds||[]).length),
ruleScorerRows:criterionRows(this.data,scorerCriteria(_f),false),
ruleTargetRows:criterionRows(this.data,targetCriteria(_f),true),
ruleTargetSummaries:(_f.clauses||[]).map(item=>scopeSummary(this.data,item,true)),
ruleObjectNameMap:_1q,ruleObjectDepartmentMap:_1r,
ruleObjectNames:_a(this.data.ruleForm.clauseObjectIds).map(id=>({
id,name:_1q[id]||_2.targetUnavailable,departmentName:_1r[id]||''
})),
ruleGroupSummary:_6.objectGroupSummary(_f.clauseGroupNames),
ruleNatureNameMap:_1m.reduce((_13,item)=>{_13[item.id]=item.name;return _13;},{}),
ruleScorerNatureOptions:(_1m||[]).map(item=>({...item,selected:_1k.indexOf(item.id)>=0})),
ruleTargetNatureOptions:(_1m||[]).map(item=>({...item,selected:target.indexOf(item.id)>=0})),
ruleScorerIdentities:(_1l||[]).filter(item=>(item.natureIds||[]).some(id=>_1k.indexOf(id)>=0)),
ruleTargetIdentities:(_1l||[]).filter(item=>(item.natureIds||[]).some(id=>target.indexOf(id)>=0))
});
},
async toggleRuleNature(e){
const _1s=_7.beginRequest(this,'ruleNatureSelection');
const _1t=JSON.stringify(this.data.ruleForm);
const target=e.currentTarget.dataset.target==='clause';
const field=target?'clauseNatureIds':'natureIds';
const _1u=target?'clauseTargetIdentityId':'scorerIdentityId';
const _1v=target?'clauseTargetIdentity':'scorerIdentity';
const _m=this.data.ruleForm[field]||[],id=e.currentTarget.dataset.id;
const _1w=_m.indexOf(id)>=0?_m.filter(_t=>_t!==id):_m.concat(id);
const _1x=(this.data.identityList||[]).find(item=>item.id===this.data.ruleForm[_1u]);
const _x={['ruleForm.'+field]:_1w};
if(_1x&& !(_1x.natureIds||[]).some(_t=>_1w.indexOf(_t)>=0)){
const _1y=await appToast.showModal({
title:_8.incompatibleSelectionTitle,
content:[_8.incompatibleSelectionHelp,_1x.name].join('\n')
});
if(!_1y.confirm|| !_7.isRequestCurrent(this,_1s)||_1t!==JSON.stringify(this.data.ruleForm))return;
_x['ruleForm.'+_1u]='';_x['ruleForm.'+_1v]='';
}
this.setData(_x);
this.refreshRuleNatureChoices();
},
async confirmRuleNatureScope(_15){
const _1s=_7.beginRequest(this,'ruleNatureConfirmation');
const _1t=JSON.stringify(this.data.ruleForm);
const _1y=await appToast.showModal({
title:_8.legacyScopeChangeTitle,
content:_8.legacyScopeChangeHelp((this.data.ruleNatureList||[]).filter(item=>_15.indexOf(item.id)>=0).map(item=>item.name))
});
return _1y.confirm&&_7.isRequestCurrent(this,_1s)&&_1t===JSON.stringify(this.data.ruleForm);
},
async validateRuleNatures(clauses){
const _f=this.data.ruleForm;
if(!validateScopes(this.data,_f,clauses))return false;
if((!_f.scorerSelection||_f.scorerSelection==='conditions')&&_f.legacyNature
&&_f.natureIds&&_f.natureIds.length&& !await this.confirmRuleNatureScope(_f.natureIds))return false;
if((!_f.scorerSelection||_f.scorerSelection==='conditions')&&Array.isArray(_f.natureIds)&& !_f.natureIds.length){
appToast.showToast({title:_8.selectNatureRequired,icon:'none'});return false;
}
return true;
},
setRuleListState(ruleList=[],selectedRuleIds=this.data.selectedRuleIds,filters=this.data.ruleFilters){
const _1z=ruleList===this.data.ruleList?ruleList:(ruleList||[]).map((item)=>{
const row=buildRuleListItem(item);
return{...row,filterPairs:filterPairs(row,this.data),scorerSummary:scopeSummary(this.data,row,false),
objectRuleCountText:_2.objectScopeRuleCount.replace('{count}',row.ruleCount||0)};
});
const _20=new Set(_1z.map((item)=>item.id).filter(Boolean));
const _21=(selectedRuleIds||[])
.map((item)=>String(item||'').trim())
.filter((id,index,list)=>id&&_20.has(id)&&list.indexOf(id)===index);
const _22=buildRuleFilterOptions(_1z);
const _23=normalizeRuleFilters(filters||emptyRuleFilters(),_22);
const current=this.data.ruleFilters||emptyRuleFilters();
const _24=current.department!==_23.department||current.identity!==_23.identity;
const selectedRuleIdMap=createSelectedRuleIdMap(_21);
const _25=markSelectedRules(_1z,_21);
const ruleListView=markSelectedRules(filterRuleList(_1z,_23),_21);
const visibleRuleAllSelected=ruleListView.length>0
&&ruleListView.every((item)=>selectedRuleIdMap[String(item.id||'')]);

this.setData({

...(_24?{ruleCategoryScrollTop:this.data.ruleCategoryScrollTop?0:0.1}:{}),
ruleList:_25,
ruleListView,
selectedRuleIds:_21,
selectedRuleIdMap,
visibleRuleAllSelected,
ruleFilters:_23,
ruleFiltersActive:_23.department!==_5.copy_31d4595959||_23.identity!==_5.copy_31d4595959,
ruleFilterOptions:_22
});
},

async loadRuleList(options={}){
const _1s=_7.beginRequest(this,'ruleList');
const activityId=this.data.currentActivityId;
this.setData({rulesLoadedFor:''});
const _26= !!options.silent;

if(!_26||this._visibleRuleLoad)this._visibleRuleLoad=_1s;
if(!_26)this.setLoading('rules',true);
try{
if(!this.data.currentActivityId){
this.setRuleListState([],[],emptyRuleFilters());
return;
}

const _1y=await this.callCloud('listRateRules',{
activityId:this.data.currentActivityId
});
if(!_7.isRequestCurrent(this,_1s)||this.data.currentActivityId!==activityId)return;
if(!_1y||(_1y.status&&_1y.status!=='success')|| !Array.isArray(_1y.rules)){
throw createResultError(_1y,_5.copy_58d149dfbb);
}
if(!includesSavedRules(_1y.rules,options.expectedIds))return false;
const _1j=_1y.configurationCandidates||{};
const _n=_a(_1j.departments);
const _27=new Map(_n.map(item=>[item.id,item.name]));
const groups=_a(_1j.workGroups).map(row=>({...row,departmentName:_27.get(row.departmentId)||row.departmentName||''}));
const _28=groupLabels(groups,_b.groupWithDepartment);
groups.forEach((row,index)=>{if(_28[index]!==row.name)row.groupLabel=_28[index];});
const _29=new Map(groups.map(row=>[row.id,row]));
const _2a=_a(_1j.objects).map(row=>{
const _2b=row.sourceType==='hr.workGroups'&&_29.get(row.sourceId);
return _2b&&_2b.departmentName
?{...row,departmentId:_2b.departmentId,departmentName:_2b.departmentName}:row;
});
const _2c=_1y.activityUnknownRatioPolicy;
this.setData({
rulesLoadedFor:activityId,ruleWorkGroups:groups,
departmentList:_n,identityList:_1j.identities||[],
ruleTemplateList:_1j.templates||[],
ruleNatureList:(_1y.configurationCandidates||{}).assignmentNatures||[],
ruleObjects:_2a,
ruleAssignments:(_1y.configurationCandidates||{}).assignments||[],
ruleActivityUnknownRatioMaxPercent:_2c
?String(_2c.maxPercent)
:''
});
this.refreshRuleNatureChoices();
this.setRuleListState(_1y.rules,this.data.selectedRuleIds,this.data.ruleFilters);
return true;
}catch(error){
if(!_7.isRequestCurrent(this,_1s)||(error&&error.silent))return;
if(!_26){
appToast.showToast({
title:_5.copy_58d149dfbb,
icon:'none'
});
}
return false;
}finally{
if(this._visibleRuleLoad===_1s){
this._visibleRuleLoad=null;
this.setLoading('rules',false);
}
}
},


async reloadRuleListWithRetry(current,expectedIds){
for(const delay of[0,200,500]){
if(delay)await this.wait(delay);
if(!current())return null;
const _2d=await this.loadRuleList({silent:true,expectedIds});
if(!current())return null;
if(_2d===true)return true;
if(_2d==null&&this.data.rulesLoadedFor===this.data.currentActivityId
&&includesSavedRules(this.data.ruleList,expectedIds))return true;
}
return false;
},

upsertRuleListItem(_2e){
const item=buildRuleListItem(_2e);
if(!item.id&&(!item.scorerDepartment|| !item.scorerIdentity)){
return;
}

const selectedRuleIds=this.data.selectedRuleIds||[];
const _2f=[...(this.data.ruleList||[])];
const index=_2f.findIndex((current)=>(
(item.id&&String(current.id||'')===item.id)
||(!item.id&&item.scorerDepartment&&item.scorerIdentity&&
String(current.scorerDepartment||'')===item.scorerDepartment
&&String(current.scorerIdentity||'')===item.scorerIdentity
)
));
if(index>=0){
_2f[index]={
..._2f[index],
...item
};
}else{
_2f.push(item);
}

_2f.sort((a,b)=>{
if(a.scorerDepartment!==b.scorerDepartment){
return String(a.scorerDepartment||'').localeCompare(String(b.scorerDepartment||''),'zh-CN');
}
return String(a.scorerIdentity||'').localeCompare(String(b.scorerIdentity||''),'zh-CN');
});

this.setRuleListState(_2f,selectedRuleIds,this.data.ruleFilters);
},

async reloadRuleListAfterSave(_2g,current=()=>true){
if(!current())return null;

_7.beginRequest(this,'ruleList');
this.upsertRuleListItem(_2g);
const _2h=String((_2g&&_2g.id)||'').trim();
const _2i=String((_2g&&_2g.scorerDepartment)||'').trim();
const _2j=String((_2g&&_2g.scorerIdentity)||'').trim();
const _2k=[120,300,600];
for(let i=0;i<_2k.length;i+=1){
await this.wait(_2k[i]);
if(!current())return null;
const _2d=await this.loadRuleList({silent:true});
if(!current())return null;

if(_2d!==true)continue;
const _2l=(this.data.ruleList||[]).find((item)=>(
(_2h&&String(item.id||'')===_2h)
||(!_2h&&_2i&&_2j&&
String(item.scorerDepartment||'')===_2i
&&String(item.scorerIdentity||'')===_2j
)
));
if(_2l&&(_2l.clauses||[]).length)return true;
}
if(!current())return null;
this.upsertRuleListItem(_2g);
return false;
},

onRuleFieldInput(e){
const{field}=e.currentTarget.dataset;
const _t=e.detail.value.trim();
this.setData({
ruleForm:{
...this.data.ruleForm,
[field]:_t
}
});
},

onUnknownRatioRuleEditorUpdate(e){
if(this.data.loadingMap.saveRule)return;
const _2m=e.detail||{};
if(_2m.field==='clauseAll'){
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseUnknownRatioMaxPercent:String(_2m.value||'').trim()
}
});
return;
}
if(_2m.field==='scorerTotal'){
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerUnknownRatioMaxPercent:String(_2m.value||'').trim()
}
});
return;
}
if(_2m.field==='activityTotal'){
this.setData({
ruleActivityUnknownRatioMaxPercent:String(_2m.value||'').trim()
});
return;
}
if(_2m.field==='policies'&&Array.isArray(_2m.value)){
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseUnknownRatioSubsetPolicies:_2m.value
}
});
}
},

onClauseScopeChange(e){
const _r=this.data.scopeOptions[Number(e.detail.value)];
const _f=this.data.ruleForm;
if(!_r||displayClauseScope(_f)===_r.value)return;
this.setData({
'ruleForm.clauseScope':_r.value,
'ruleForm.clauseScopeLabel':_r.label,
'ruleForm.clauseTargetCriteria':_f.clauseScope==='assignments'
?_f.clauseTargetCriteria||emptyRuleForm(true).clauseTargetCriteria:targetCriteria(_f),
'ruleForm.clauseTargetIdentityId':'','ruleForm.clauseTargetIdentity':'',
'ruleForm.clauseNatureIds':null
});
this.refreshRuleNatureChoices();
},

openScorerTaskPage(){
if(!this.data.currentActivityId){
appToast.showToast({
title:_5.copy_4e36c10a9e,
icon:'none'
});
return;
}
navigateToTrustedRoute(`/subpackages/scoring/pages/scorerTasks/scorerTasks?activityId=${encodeURIComponent(this.data.currentActivityId)}&activityName=${encodeURIComponent(this.data.currentActivityName||'')}`);
},

onClauseRequireAllCompleteChange(e){
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseRequireAllComplete:!!e.detail.value
}
});
},

onAllowSelfAssessmentChange(e){
this.setData({
ruleForm:{
...this.data.ruleForm,
allowSelfAssessment:!!e.detail.value
}
});
},

onTemplateModeChange(_2n){
const mode=_2n.currentTarget.dataset.mode;
if(!['subjective','objective'].includes(mode)||this.data.loadingMap.saveRule||this.data.loadingMap.batchSaveRules)return;
if(!canChangeRule(this,this.data.ruleForm.id?'update':'create'))return _1('forbidden');
this.setData({'ruleForm.clauseTemplateMode':mode});
},

onCalculationMethodChange(e){
const _2o=['weighted_average','trim_extremes'];
const _2p=_2o[e.detail.value];
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseCalculationMethod:_2p
}
});
},

resetRuleClauseDraft(clauses,_2q){
const _2r=this.data.currentActivityTargetKind==='object';
this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,...emptyTemplateDraft(),clauses,
clauseNatureIds:null,clauseTargetCriteria:emptyRuleForm(true).clauseTargetCriteria,
clauseTargetAssignmentIds:[],clauseObjectIds:[],clauseGroupNames:[],
clauseScope:_2r?'all_objects':'criteria',
clauseScopeLabel:_2r?_2.allObjects:_9.conditions,
clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseRequireAllComplete:false,
clauseUnknownRatioMaxPercent:'',clauseUnknownRatioSubsetPolicies:[],
clauseEditingIndex:-1,clauseTemplateConfigs:[],
isRuleClauseEditorVisible:_2q,isTemplateConfigEditorVisible:false
}
});
this.refreshRuleNatureChoices();
},

openNewRuleClauseEditor(){
this.resetRuleClauseDraft(this.data.ruleForm.clauses,true);
revealScoringEditor(this,'#scoring-rule-clause-editor');
},

openTemplateConfigEditor(){
this.setData({
clauseTemplateInlineEditIndex:this.data.ruleForm.clauseTemplateConfigs.length,
ruleForm:{...this.data.ruleForm,...emptyTemplateDraft()}
});
revealInlineTemplateEditor(this);
},

startCreateRuleCategory(){
this._ruleEditorVersion=(this._ruleEditorVersion||0)+1;
this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:emptyRuleForm(true),
draggingClauseTemplateIndex:-1
});
this.refreshRuleNatureChoices();
revealScoringEditor(this,'#scoring-rule-editor');
},

onRuleScorerDepartmentChange(e){
const index=Number(e.detail.value);
const _2s=this.data.departmentList[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerDepartmentId:_2s.id||'',
scorerDepartment:_2s.name||''
}
});
},

onRuleScorerIdentityChange(e){
const index=Number(e.detail.value);
const _2t=this.data.ruleScorerIdentities[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerIdentityId:_2t.id||'',
scorerIdentity:_2t.name||''
}
});
},

onRuleTargetIdentityChange(e){
const index=Number(e.detail.value);
const _2t=this.data.ruleTargetIdentities[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseTargetIdentityId:_2t.id||'',
clauseTargetIdentity:_2t.name||''
}
});
},

onRuleFilterChange(e){
const{field}=e.currentTarget.dataset;
const _2u=field==='identity'?'identities':'departments';
const options=(this.data.ruleFilterOptions||{})[_2u]||[_5.copy_31d4595959];
const _t=options[Number(e.detail.value)]||_5.copy_31d4595959;
const _23={
...(this.data.ruleFilters||emptyRuleFilters()),
[field]:_t
};
this.setRuleListState(this.data.ruleList,this.data.selectedRuleIds,_23);
},

resetRuleFilters(){
this.setRuleListState(this.data.ruleList,this.data.selectedRuleIds,emptyRuleFilters());
},

toggleRuleSelection(e){
const{id}=e.currentTarget.dataset;
const _2v=String(id||'').trim();
if(!_2v|| !requireRuleSelection(this))return;
if(!this.data.ruleListView.some(row=>String(row.id)===_2v))return _1('changed');

const selectedRuleIds=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
if(selectedRuleIds.has(_2v)){
selectedRuleIds.delete(_2v);
}else{
selectedRuleIds.add(_2v);
}

const _2w=[...selectedRuleIds];
this.setRuleListState(this.data.ruleList,_2w,this.data.ruleFilters);
},

toggleSelectAllRules(){
if(!requireRuleSelection(this))return;
const _2x=(this.data.ruleListView||[]).map((item)=>item.id).filter(Boolean);
if(!_2x.length){
return;
}

const _2y=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
const _2z=_2x.every((id)=>_2y.has(String(id)));
_2x.forEach((id)=>{
if(_2z){
_2y.delete(String(id));
}else{
_2y.add(String(id));
}
});
this.setRuleListState(this.data.ruleList,[..._2y],this.data.ruleFilters);
},

reverseSelectVisibleRules(){
if(!requireRuleSelection(this))return;
const _2x=(this.data.ruleListView||[]).map((item)=>item.id).filter(Boolean);
if(!_2x.length){
return;
}

const _2y=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
_2x.forEach((id)=>{
const _30=String(id);
if(_2y.has(_30)){
_2y.delete(_30);
}else{
_2y.add(_30);
}
});
this.setRuleListState(this.data.ruleList,[..._2y],this.data.ruleFilters);
},

async applyClausesToSelectedRules(){
const _31=this.data.loadingMap||{};
if(_31.saveRule||_31.batchSaveRules||_31.generateRules)return;
if(this._savingCategory&&_7.isRequestCurrent(this,this._savingCategory))return;
if(!canChangeRule(this,'update'))return _1('forbidden');
const _32=(this.data.ruleList||[]).filter((item)=>(this.data.selectedRuleIds||[]).includes(item.id));
const _33=buildRuleClausesForBatchApply(this.data.ruleForm);
const clauses=_33.clauses||[];
if(!validateScopes(this.data,null,clauses)
||_32.some(_2e=> !validateScopes(this.data,_2e,[])))return;
const _34=(this.data.activityList||[]).find((item)=>item.id===this.data.currentActivityId);

if(!this.data.currentActivityId|| !_34){
appToast.showToast({
title:_5.copy_4e36c10a9e,
icon:'none'
});
return;
}

if(!_32.length){
appToast.showToast({
title:_5.copy_78e3986a7f,
icon:'none'
});
return;
}

if(!_33.ok){
appToast.showToast({
title:_33.message||_5.copy_30a324d851,
icon:'none'
});
return;
}
const _1s=_7.beginRequest(this,'batchSaveRules');
this._savingBatch=_1s;
const activityId=_34.id;
const current=()=>this.data.currentActivityId===activityId&&_7.isRequestCurrent(this,_1s);
let _35=false;
this.setLoading('batchSaveRules',true);
appToast.showLoading({title:_5.copy_20c9187fe4,mask:true});
try{
const _36=_6.hasSubjectiveRuleClause(clauses);
const rules=_32.map((_2e)=>({
id:_2e.id,
...scorerFields(_2e),
activityId,
activityName:_34.name||'',
scorerUnknownRatioPolicy:_36?_2e.scorerUnknownRatioPolicy||null:null,
allowSelfAssessment:_2e.allowSelfAssessment!==false,
clauses,
mode:'replace'
}));
const _1y=await this.callRuleSaveWithRescore('batchSaveRateRules',{rules});
if(!current()||_1y===null)return;
if(!_1y|| !_1y.status)return _1('unknown');
if(_1y.status!=='success'){
return appToast.showToast({title:_1y.message||_5.copy_78ad9dc82c,icon:'none'});
}
const ids=new Set(rules.map(_2e=>_2e.id));
if(_1y.count!==rules.length|| !Array.isArray(_1y.ids)||_1y.ids.length!==rules.length
|| !_1y.ids.every(id=>ids.delete(id)))return _1('unknown');
_35=true;
const _2d=await this.reloadRuleListWithRetry(current,_1y.ids);
if(!current())return;
if(_2d!==true)return appToast.showModal({content:_3.saveRefreshFailed,showCancel:false});
appToast.showToast({title:_5.copy_3bf6e80d99,icon:'success'});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_35)return appToast.showModal({content:_3.saveRefreshFailed,showCancel:false});
_1('unknown');
}finally{
if(this._savingBatch===_1s){
this._savingBatch=null;
appToast.hideLoading();
this.setLoading('batchSaveRules',false);
}
}
},

onRuleTemplateChange(e){
const index=Number(e.detail.value);
const _37=this.data.ruleTemplateList[index];
if(!_37){
return;
}

this.setData({
ruleForm:{
...this.data.ruleForm,
clauseTemplateId:_37.id,
clauseTemplateName:_37.name
}
});
},

addClauseTemplateConfig(){
const{
clauseTemplateId,
clauseTemplateName,
clauseTemplateWeight,
clauseTemplateConfigEditingIndex,
clauseTemplateConfigs
}=this.data.ruleForm;

if(!clauseTemplateId){
appToast.showToast({
title:_5.copy_0752b95158,
icon:'none'
});
return;
}

const _38=Number(clauseTemplateWeight);
if(!Number.isFinite(_38)||_38<=0){
appToast.showToast({
title:_2.templateWeightToast,
icon:'none'
});
return;
}

const _39=clauseTemplateConfigEditingIndex>=0&&clauseTemplateConfigs[clauseTemplateConfigEditingIndex]
?Number(clauseTemplateConfigs[clauseTemplateConfigEditingIndex].sortOrder)||(clauseTemplateConfigEditingIndex+1)
:clauseTemplateConfigs.length+1;

const _3a={
templateId:clauseTemplateId,
templateName:clauseTemplateName,
weight:String(_38),
sortOrder:String(_39),
..._6.templateDraftFields(this.data.ruleForm)
};

const _3b=clauseTemplateConfigs.some((item,index)=>(
index!==clauseTemplateConfigEditingIndex&&
item.templateId===_3a.templateId
));

if(_3b){
appToast.showToast({
title:_5.copy_6a36edd369,
icon:'none'
});
return;
}

const _3c=[...clauseTemplateConfigs];
if(clauseTemplateConfigEditingIndex>=0&&_3c[clauseTemplateConfigEditingIndex]){
_3c[clauseTemplateConfigEditingIndex]=_3a;
}else{
_3c.push(_3a);
}

_3c.sort((a,b)=>Number(a.sortOrder)-Number(b.sortOrder));
const _3d=refreshTemplateConfigSortOrder(_3c);

this.setData({
ruleForm:{
...this.data.ruleForm,
..._6.templatePolicyPatch(this.data.ruleForm,_3d),
clauseTemplateConfigs:_3d,
clauseTemplateId:'',
clauseTemplateMode:'subjective',
clauseTemplateName:'',
clauseTemplateWeight:'1',
clauseTemplateOrder:'',
clauseTemplateConfigEditingIndex:-1,
isTemplateConfigEditorVisible:false
}
});
},

editClauseTemplateConfig(e){
const index=Number(e.currentTarget.dataset.index);
const _3e=this.data.ruleForm.clauseTemplateConfigs[index];
if(!_3e){
return;
}

this.setData({
clauseTemplateInlineEditIndex:index,
ruleForm:{
...this.data.ruleForm,
clauseTemplateId:_3e.templateId||'',
clauseTemplateMode:_3e.mode==='objective'?'objective':'subjective',
clauseTemplateName:_3e.templateName||'',
clauseTemplateWeight:String(_3e.weight||'1'),
clauseTemplateOrder:String(_3e.sortOrder||''),
clauseCalculationMethod:_3e.calculationMethod||'weighted_average',
clauseTrimHighCount:Number(_3e.trimHighCount||0),
clauseTrimLowCount:Number(_3e.trimLowCount||0),
clauseTemplateConfigEditingIndex:index
}
});
revealInlineTemplateEditor(this);
},


buildClauseTemplateListPatch(_1w){
const _f=this.data.ruleForm;
const _3f=_f.clauseTemplateConfigs;
const _3g=_3f[_f.clauseTemplateConfigEditingIndex];
const index=_3g?_1w.indexOf(_3g):-1;
const _3h= !_3g&&this.data.clauseTemplateInlineEditIndex===_3f.length;
return{
clauseTemplateInlineEditIndex:_3h?_1w.length:index,
ruleForm:{
..._f,
...(_3g&&index<0?emptyTemplateDraft():{}),
clauseTemplateConfigs:refreshTemplateConfigSortOrder(_1w),
clauseTemplateConfigEditingIndex:index,
clauseTemplateOrder:index<0?'':String(index+1)
}
};
},

removeClauseTemplateConfig(e){
const index=Number(e.currentTarget.dataset.index);
const _3f=this.data.ruleForm.clauseTemplateConfigs;
if(!_3f[index])return;
const _x=this.buildClauseTemplateListPatch(_3f.filter((_,i)=>i!==index));
Object.assign(_x.ruleForm,_6.templatePolicyPatch(this.data.ruleForm,_x.ruleForm.clauseTemplateConfigs));
this.setData(_x);
},

moveClauseTemplateConfigUp(e){
const index=Number(e.currentTarget.dataset.index);
const _3f=this.data.ruleForm.clauseTemplateConfigs;
if(!_3f[index]||index<=0)return;
this.setData(this.buildClauseTemplateListPatch(moveItem(_3f,index,index-1)));
},

moveClauseTemplateConfigDown(e){
const index=Number(e.currentTarget.dataset.index);
const _3f=this.data.ruleForm.clauseTemplateConfigs;
if(!_3f[index]||index>=_3f.length-1)return;
this.setData(this.buildClauseTemplateListPatch(moveItem(_3f,index,index+1)));
},

saveClauseTemplateConfigInline(){
const{
clauseTemplateId,
clauseTemplateName,
clauseTemplateWeight,
clauseTemplateConfigs
}=this.data.ruleForm;
const _3i=this.data.clauseTemplateInlineEditIndex;

if(!clauseTemplateId){
appToast.showToast({title:_5.copy_0752b95158,icon:'none'});
return;
}

const _38=Number(clauseTemplateWeight);
if(!Number.isFinite(_38)||_38<=0){
appToast.showToast({title:_2.templateWeightToast,icon:'none'});
return;
}

const _3j=_3i>=clauseTemplateConfigs.length;
const _39=_3j
?clauseTemplateConfigs.length+1
:Number(clauseTemplateConfigs[_3i].sortOrder)||(_3i+1);

const _3a={
templateId:clauseTemplateId,
templateName:clauseTemplateName,
weight:String(_38),
sortOrder:String(_39),
..._6.templateDraftFields(this.data.ruleForm)
};

const _3b=clauseTemplateConfigs.some((item,idx)=>(
idx!==_3i&&item.templateId===_3a.templateId
));

if(_3b){
appToast.showToast({title:_5.copy_6a36edd369,icon:'none'});
return;
}

const _3c=[...clauseTemplateConfigs];
if(_3j){
_3c.push(_3a);
}else{
_3c[_3i]=_3a;
}

_3c.sort((a,b)=>Number(a.sortOrder)-Number(b.sortOrder));
const _3d=refreshTemplateConfigSortOrder(_3c);

this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,
..._6.templatePolicyPatch(this.data.ruleForm,_3d),
clauseTemplateConfigs:_3d,
clauseTemplateId:'',
clauseTemplateMode:'subjective',
clauseTemplateName:'',
clauseTemplateWeight:'1',
clauseTemplateOrder:'',
clauseTemplateConfigEditingIndex:-1
}
});
},

cancelClauseTemplateConfigInline(){
this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{...this.data.ruleForm,...emptyTemplateDraft()}
});
},

cancelClauseTemplateConfigEdit(){
this.cancelClauseTemplateConfigInline();
},

async addRuleClause(){
const{
clauseScope,
clauseEditingIndex,
clauseTemplateConfigs,
clauses
}=this.data.ruleForm;
if(clauseScope==='specific_objects'&&!(this.data.ruleForm.clauseObjectIds||[]).length){appToast.showToast({title:_2.objectsRequired,icon:'none'});return;}
if(clauseScope==='object_groups'&&!(this.data.ruleForm.clauseGroupNames||[]).length){appToast.showToast({title:_2.objectGroupsRequired,icon:'none'});return;}
if(!clauseTemplateConfigs.length&& !this.data.ruleForm.clauseTemplateId){
appToast.showToast({title:_5.copy_0752b95158,icon:'none'});
return;
}
const _3k=buildRuleClausesForSave({...this.data.ruleForm,clauses:[],clauseEditingIndex:-1});
if(!_3k.ok|| !_3k.clauses.length){
appToast.showToast({title:_3k.message||_5.copy_0752b95158,icon:'none'});
return;
}
const _3l=_3k.clauses[0];
if(!validateScopes(this.data,null,[_3l]))return;

const _3b=clauses.some((item,index)=>(
index!==clauseEditingIndex&&
item.scopeType===_3l.scopeType&&
JSON.stringify(item.targetCriteria)===JSON.stringify(_3l.targetCriteria)&&
JSON.stringify(item.targetAssignmentIds)===JSON.stringify(_3l.targetAssignmentIds)&&
JSON.stringify(item.natureIds)===JSON.stringify(_3l.natureIds)&&
item.targetIdentityId===_3l.targetIdentityId&&
JSON.stringify(item.objectIds||[])===JSON.stringify(_3l.objectIds)&&JSON.stringify(item.groupNames||[])===JSON.stringify(_3l.groupNames)&&
JSON.stringify(item.templateConfigs||[])===JSON.stringify(_3l.templateConfigs)
));

if(_3b){
appToast.showToast({
title:_5.copy_7aed7111ba,
icon:'none'
});
return;
}

const _3m=[...clauses];
if(clauseEditingIndex>=0&&_3m[clauseEditingIndex]){
_3m[clauseEditingIndex]=_3l;
}else{
_3m.push(_3l);
}

this.resetRuleClauseDraft(_3m,false);
},

removeRuleClause(e){
const index=Number(e.currentTarget.dataset.index);
const _f=this.data.ruleForm;
if(!_f.clauses[index])return;
const clauses=_f.clauses.filter((_,i)=>i!==index);
if(_f.clauseEditingIndex===index)return this.resetRuleClauseDraft(clauses,false);
const _3n=_f.clauseEditingIndex>index?_f.clauseEditingIndex-1:_f.clauseEditingIndex;
this.setData({ruleForm:{..._f,clauses,clauseEditingIndex:_3n}});
this.refreshRuleNatureChoices();
},

editRuleClause(e){
const index=Number(e.currentTarget.dataset.index);
const _3o=this.data.ruleForm.clauses[index];
if(!_3o){
return;
}
const _3p=normalizeClauseForEdit(_3o);
const _3q=_3p.unknownRatioPolicies||[];
const _3r=_3q.find(_3s=>_3s.scopeType==='clause_all');

this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,
clauseTargetCriteria:_3o.targetCriteria||emptyRuleForm(true).clauseTargetCriteria,
clauseTargetAssignmentIds:(_3o.targetAssignmentIds||[]).slice(),
clauseScope:_3o.scopeType||RULE_SCOPE_OPTIONS[0].value,
clauseNatureIds:_3o.natureIds||null,clauseObjectIds:(_3o.objectIds||[]).slice(),clauseGroupNames:(_3o.groupNames||[]).slice(),
clauseScopeLabel:getScopeLabel(_3o.scopeType),
clauseTargetIdentityId:_3o.targetIdentityId||'',
clauseTargetIdentity:_3o.targetIdentity||'',
clauseRequireAllComplete:_3o.requireAllComplete===true,
clauseUnknownRatioMaxPercent:_3r?String(_3r.maxPercent):'',
clauseUnknownRatioSubsetPolicies:_3q
.filter(_3s=>_3s.scopeType==='clause_templates')
.map(_3s=>({
maxPercent:String(_3s.maxPercent),
templateIds:(_3s.templateIds||[]).slice()
})),
clauseTemplateId:'',
clauseTemplateMode:'subjective',
clauseTemplateName:'',
clauseTemplateWeight:'1',
clauseTemplateOrder:'',
clauseTemplateConfigEditingIndex:-1,
clauseTemplateConfigs:refreshTemplateConfigSortOrder(_3p.templateConfigs),
clauseEditingIndex:index,
isRuleClauseEditorVisible:true,
isTemplateConfigEditorVisible:false
}
});
this.refreshRuleNatureChoices();
revealScoringEditor(this,'#scoring-rule-clause-editor');
},

cancelRuleClauseEdit(){
this.resetRuleClauseDraft(this.data.ruleForm.clauses,false);
},

editRule(e){
if(!canChangeRule(this,'update'))return _1('forbidden');
this._ruleEditorVersion=(this._ruleEditorVersion||0)+1;
const{id,index}=e.currentTarget.dataset;
const _2v=String(id||'').trim();
const target=_2v
?(this.data.ruleList||[]).find((item)=>String(item.id||'')===_2v)
:this.data.ruleList[Number(index)];
if(!target){
return;
}

this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
id:target.id,scorerSelection:target.scorerSelection||'conditions',scorerAssignmentIds:(target.scorerAssignmentIds||[]).slice(),
scorerCriteria:scorerCriteria(target),
natureIds:target.natureIds||null,
legacyNature:target.natureIds==null,
clauseNatureIds:null,clauseTargetCriteria:emptyRuleForm(true).clauseTargetCriteria,clauseTargetAssignmentIds:[],
scorerDepartmentId:target.scorerDepartmentId||'',
scorerDepartment:target.scorerDepartment||'',
scorerIdentityId:target.scorerIdentityId||'',
scorerIdentity:target.scorerIdentity||'',
allowSelfAssessment:target.allowSelfAssessment!==false,
scorerUnknownRatioMaxPercent:target.scorerUnknownRatioPolicy
?String(target.scorerUnknownRatioPolicy.maxPercent)
:'',
clauseScope:this.data.currentActivityTargetKind==='object'?'all_objects':'criteria',clauseObjectIds:[],clauseGroupNames:[],
clauseScopeLabel:this.data.currentActivityTargetKind==='object'?_2.allObjects:_9.conditions,
clauseTargetIdentity:'',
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
clauses:(target.clauses||[]).map((item)=>normalizeClauseForEdit(item))
},
activeTab:'rules'
});
this.refreshRuleNatureChoices();
revealScoringEditor(this,'#scoring-rule-editor');
},

async callRuleSaveWithRescore(name,_1s){
const _3t=_7.beginRequest(this,'ruleSave');
const activityId=this.data.currentActivityId;
const current=()=>this.data.currentActivityId===activityId&&_7.isRequestCurrent(this,_3t);
const _1c=name==='batchSaveRateRules'||_1s.id?'update':'create';
let _3u=_1s;
while(true){
const _1y=await this.callCloud(name,_3u);
if(!current())return null;
if(!_1y)return undefined;
if(_1y.status!=='rescore_required'){
if(_1y.status==='success')notifyRuleChange(this);
return _1y;
}
appToast.hideLoading();
const _3v=_1y.impact||{};
const _3w=await new Promise((_3x)=>{
appToast.showModal({
title:_2.rescoreRequiredTitle,
content:_2.rescoreRequiredBody(_3v),
confirmText:_2.rescoreRequiredConfirm,
cancelText:ruleCommon.actions.cancel,
success:(_3y)=>_3x(!!_3y.confirm),
fail:()=>_3x(false)
});
});
if(!_3w|| !current())return null;
if(!canChangeRule(this,_1c)){
_1('forbidden');
return null;
}
_3u={
..._1s,
confirmRescore:true,
rescoreToken:_3v.rescoreToken
};
}
},

async saveRuleCategory(){
if(!canChangeRule(this,this.data.ruleForm.id?'update':'create'))return _1('forbidden');
const _31=this.data.loadingMap||{};
if(_31.saveRule||_31.batchSaveRules||_31.generateRules||this.data.ruleScorerPicker||this.data.ruleObjectPicker)return;
if(this._savingCategory&&_7.isRequestCurrent(this,this._savingCategory))return;


const _1s=_7.beginRequest(this,'saveRuleCategory');
this._savingCategory=_1s;
const activityId=this.data.currentActivityId;
const _3z=JSON.stringify(this.data.ruleForm);
const _40=this._ruleEditorVersion;
const current=()=>this.data.currentActivityId===activityId&&_7.isRequestCurrent(this,_1s);
const sameDraft=()=>this._ruleEditorVersion===_40&&JSON.stringify(this.data.ruleForm)===_3z;
let _41=false;
let _35=false;
try{
const{id,scorerDepartmentId,scorerIdentityId}=this.data.ruleForm;
const _33=buildRuleClausesForSave(this.data.ruleForm);
const clauses=_33.clauses||[];
if(!await this.validateRuleNatures(clauses)|| !current())return;
if(!sameDraft())return _1('changed');
const _34=(this.data.activityList||[]).find((item)=>item.id===this.data.currentActivityId);
if(!this.data.currentActivityId|| !_34){
appToast.showToast({
title:_5.copy_4e36c10a9e,
icon:'none'
});
return;
}

if((!this.data.ruleForm.scorerSelection||this.data.ruleForm.scorerSelection==='conditions')&&(!scorerDepartmentId|| !scorerIdentityId)){
appToast.showToast({
title:_5.copy_f6ace868f2,
icon:'none'
});
return;
}

if(!_33.ok){
appToast.showToast({
title:_33.message||_5.copy_b9e48da987,
icon:'none'
});
return;
}
const _42=buildScorerUnknownRatioPolicy(
this.data.ruleForm.scorerUnknownRatioMaxPercent,clauses);
if(!_42.ok){
appToast.showToast({title:_42.message,icon:'none'});
return;
}
if(!canChangeRule(this,id?'update':'create'))return _1('forbidden');
const _3u={
id,
...scorerFields(this.data.ruleForm),
activityId,
activityName:_34.name||'',
allowSelfAssessment:this.data.ruleForm.allowSelfAssessment,
scorerUnknownRatioPolicy:_42.policy,
clauses
};
this.setLoading('saveRule',true);
_41=true;
const _1y=await this.callRuleSaveWithRescore('saveRateRule',_3u);
if(!current()||_1y===null)return;
if(!_1y|| !_1y.status)return _1('unknown');
if(_1y.status!=='success'){
return appToast.showToast({title:_1y.message||_5.copy_215e3c57da,icon:'none'});
}
_35=true;
const _43=_1y.rule||{..._3u,id:_1y.id||id};
let _44;
try{
_44=await this.reloadRuleListAfterSave(_43,current);
}catch(error){
_44=false;
}
if(!current())return;

if(sameDraft()&& !this.data.ruleObjectPicker&& !this.data.ruleScorerPicker){
this.setData({clauseTemplateInlineEditIndex:-1,ruleForm:emptyRuleForm(true)});
this.refreshRuleNatureChoices();
}else if(!id&&_43.id&&_40===this._ruleEditorVersion&& !this.data.ruleForm.id){

this.setData({'ruleForm.id':_43.id});
}
if(_44===false)return appToast.showModal({content:_3.saveRefreshFailed,showCancel:false});
appToast.showToast({title:_5.copy_d2758f01a6,icon:'success'});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_35)return appToast.showModal({content:_3.saveRefreshFailed,showCancel:false});
_1(_41?'unknown':'changed');
}finally{
if(this._savingCategory===_1s){
this._savingCategory=null;

if(_41)this.setLoading('saveRule',false);
}
}
},

async saveActivityUnknownRatioPolicy(){
if(this.data.loadingMap.saveActivityUnknownRatioPolicy)return;
if(!canChangeRule(this,'update')&& !canChangeRule(this,'create'))return _1('forbidden');
if(!this.data.currentActivityId)return _1('changed');
const _45=buildScorerUnknownRatioPolicy(this.data.ruleActivityUnknownRatioMaxPercent);
if(!_45.ok){
appToast.showToast({title:_45.message,icon:'none'});
return;
}
this.setLoading('saveActivityUnknownRatioPolicy',true);
try{
const _1y=await this.callCloud('saveActivityUnknownRatioPolicy',{
activityId:this.data.currentActivityId,
maxPercent:_45.policy?_45.policy.maxPercent:null
});
if(_1y.status!=='success'){
appToast.showToast({title:_1y.message||_5.copy_215e3c57da,icon:'none'});
return;
}
const _3s=_1y.policy||null;
this.setData({
ruleActivityUnknownRatioMaxPercent:_3s?String(_3s.maxPercent):''
});
if(typeof this.invalidateScoreResultsCache==='function'){
this.invalidateScoreResultsCache();
}
appToast.showToast({title:_5.copy_d2758f01a6,icon:'success'});
}catch(error){
appToast.showToast({title:_5.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('saveActivityUnknownRatioPolicy',false);
}
},

generateRuleCategories(){
return this.generateRuleCategoriesFinal();
},

generateRuleCategoriesSafe(){
return this.generateRuleCategoriesFinal();
},

async generateRuleCategoriesFinal(){
if(!canChangeRule(this,'create'))return _1('forbidden');
const _31=this.data.loadingMap||{};
if(_31.saveRule||_31.batchSaveRules||_31.generateRules)return;
const activityId=this.data.currentActivityId;
if(!activityId)return appToast.showToast({title:_5.copy_4e36c10a9e,icon:'none'});
const _1s=_7.beginRequest(this,'generateRules');
const current=()=>_7.isRequestCurrent(this,_1s)&&this.data.currentActivityId===activityId;
this.setLoading('generateRules',true);
appToast.showLoading({title:_5.copy_bb6f1ef281,mask:true});
let _46='';
try{
const _1y=await this.callCloud('generateRateTargetRules',{activityId});
if(!current())return;
if(!_1y||_1y.status!=='success'){
if(!_1y|| !_1y.status)return _1('unknown');
return appToast.showModal({content:_1y.message||_5.copy_9662ceba48,showCancel:false});
}
_46=_1y.createdCount==null?_5.copy_7ca6a5ec8a
:localeFormat(_5.copy_2143a01760,[_1y.createdCount]);
notifyRuleChange(this);
const _2d=await this.reloadRuleListWithRetry(current);
if(!current()||_2d==null)return;
if(_2d)appToast.showToast({title:_46,icon:'success'});
else appToast.showModal({title:_46,content:_5.copy_58d149dfbb,showCancel:false});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_46)appToast.showModal({title:_46,content:_5.copy_58d149dfbb,showCancel:false});
else _1('unknown');
}finally{
if(_7.isRequestCurrent(this,_1s)){
appToast.hideLoading();
this.setLoading('generateRules',false);
}
}
},

async saveRule(){
return this.saveRuleCategory();
},

deleteRule(e){
if(!canChangeRule(this,'delete'))return _1('forbidden');
const{id}=e.currentTarget.dataset;
const _1s=_7.beginRequest(this,'deleteRuleConfirmation');
const row=(this.data.ruleList||[]).find(_2e=>_2e.id===id);
appToast.showModal({
title:_5.copy_492761e445,
content:[row&&scopeConfirmation(row.scorerSummary),_5.copy_06219d4706].filter(Boolean).join('\n'),
success:async(res)=>{
if(!res.confirm|| !_7.isRequestCurrent(this,_1s))return;
if(!canChangeRule(this,'delete'))return _1('forbidden');
try{
const _47=await this.callCloud('deleteRateRule',{id});
if(!_7.isRequestCurrent(this,_1s))return;
if(!_47||_47.status!=='success'){
appToast.showToast({title:_47&&_47.message||_5.copy_076bb5d383,icon:'none'});
return;
}
notifyRuleChange(this);
await this.loadRuleList();
appToast.showToast({
title:_5.copy_5398fec054,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_5.copy_076bb5d383,
icon:'none'
});
}
}
});
},

generateDefaultRules(){
return this.generateRuleCategoriesFinal();
}
}
});
