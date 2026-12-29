const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/workGroupScope');
const{groupLabels}=require('../../../../../utils/workGroupLabels');
const _2=require('../../../../../utils/actionFeedback');
const _3=require('../../../../../locales/zh-CN/scoringExtension');
const ruleCommon=require('../../../../../../../../locales/zh-CN/common');
const _4=require('../../../../../locales/zh-CN/objectiveScoring');
const _5=[{value:'all_objects',label:_3.allObjects},{value:'object_groups',label:_3.objectGroups},{value:'specific_objects',label:_3.specifiedObjects}];
const _6=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const{format:localeFormat}=require('../../../../../locales/runtime');


const _7=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const{RULE_SCOPE_OPTIONS,emptyRuleForm,emptyRuleFilters,buildRuleListItem,buildRuleFilterOptions,markSelectedRules,filterRuleList,normalizeRuleFilters,createSelectedRuleIdMap,getScopeLabel,buildRuleClausesForBatchApply,buildRuleClausesForSave,normalizeClauseForEdit,moveItem,refreshTemplateConfigSortOrder,buildScorerUnknownRatioPolicy}=_7;
const _8=require('../../../../../../../../utils/orgSession');
const{createResultError}=require('../../../../../../../../utils/api');
const{navigateToTrustedRoute}=require('../../../../../../../../utils/trustedNavigation');
const _9=require('../../../../../../../../locales/zh-CN/identityNatureRelations');

const _a=_3.participantScope;
const _b=require('../../../../../utils/pickerList');
const _c=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{objectChoiceFilters,sameDepartmentChoices}=require('../../../../../utils/scoringObjectChoices');
const _d=[
['natureIds','ruleNatureList',_a.nature,_a.sameNature],
['departmentIds','departmentList',_a.department,_a.sameDepartment],
['workGroupIds','ruleWorkGroups',_a.workGroup,_a.sameWorkGroup],
['identityIds','identityList',_a.identity,_a.sameIdentity]
];
const _e=[{value:'criteria',label:_a.conditions},{value:'assignments',label:_a.assignments}].concat(RULE_SCOPE_OPTIONS||[]);

function notifyRuleChange(_f){
if(typeof _f.invalidateScoreResultsCache==='function')_f.invalidateScoreResultsCache();
if(_f.data.embeddedWorkbench)_f.triggerEvent('ruleschanged');
}

function scorerCriteria(_g){
if(_g.scorerCriteria)return _g.scorerCriteria;
if(_g.scorerSelection==='criteria')return{};
if(_g.scorerSelection==='assignments')return emptyRuleForm(true).scorerCriteria;
return{
natureIds:_g.natureIds&&_g.natureIds.length?_g.natureIds:null,
departmentIds:_g.scorerDepartmentId?[_g.scorerDepartmentId]:null,
workGroupIds:null,identityIds:_g.scorerIdentityId?[_g.scorerIdentityId]:null
};
}


function displayClauseScope(_g){
return _g.clauseScope==='all_people'&&Array.isArray(_g.clauseNatureIds)&&_g.clauseNatureIds.length
?'criteria':_g.clauseScope;
}

function targetCriteria(_g){
if(_g.clauseScope==='criteria')return _g.clauseTargetCriteria||{};
const _h=_g.clauseScope&&_g.clauseScope.indexOf('same_work_group')===0;
const _i=_h||_g.clauseScope&&_g.clauseScope.indexOf('same_department')===0;
const _j=['same_department_identity','same_work_group_identity','identity_only'].includes(_g.clauseScope);
return{
natureIds:_g.clauseNatureIds&&_g.clauseNatureIds.length?_g.clauseNatureIds:null,
departmentIds:_i?'same':null,workGroupIds:_h?'same':null,
identityIds:_j?(_g.clauseTargetIdentityId?[_g.clauseTargetIdentityId]:[]):null
};
}

function criterionName(key,item){
if(!item)return _3.visibilityGroups.unavailableOption;
return key==='workGroupIds'?item.groupLabel||item.name:item.displayName||item.name;
}

function criterionOptions(_k,_l,key,ids){
const field=_d.find(_m=>_m[0]===key);
const _n=new Set(ids);
const options=[];
const _o=new Map(_b(_k.departmentList).map(row=>[row.id,row.name]));
for(const item of _b(_k[field[1]])){
const _p=_n.delete(item.id);
const _q=key==='workGroupIds'&& !_1.allowed(_l.departmentIds,item);
const _r=key==='identityIds'&&Array.isArray(_l.natureIds)
&&_l.natureIds.length>0&&item.natureIds&& !item.natureIds.some(id=>_l.natureIds.includes(id));
const removeOnly= !!(_q||_r);
if(!_p&&removeOnly)continue;
const _s={id:item.id,name:criterionName(key,item),removeOnly};
if(_q&&item.departmentId)_s.unavailableReason=_a.groupMismatch;
if(_r&&item.natureIds.length)_s.unavailableReason=_9.incompatible;
if(key==='workGroupIds'){
if(_s.name!==item.name)_s.originalName=item.name;
_s.departmentId=item.departmentId;
_s.departmentName=_o.get(item.departmentId)||item.departmentName||'';
}
options.push(_s);
}
for(const id of _n)options.push({id,name:_3.visibilityGroups.unavailableOption,removeOnly:true});
return options;
}

function criterionRows(_k,_l,target){
const modes=[_a.any,_a.specified];
if(target)modes.push(_a.same);
return _d.map(([key,list,label])=>{
const _n=_l[key];
const mode=_n===null?0:_n==='same'&&target?2:1;
const ids=Array.isArray(_n)?_n:[];
const _t=ids.length===1&&_b(_k[list]).find(item=>item.id===ids[0]);
const summary=mode!==1?'':ids.length===1?criterionName(key,_t):_c.selectedCount(ids.length);
const departmentName=key==='workGroupIds'&&_t?_t.departmentName||'':'';
return{key,label,modes,mode,summary,departmentName};
});
}

function applyRuleCriterion(_f,target,key,_u,_v){
const _g=_f.data.ruleForm;
const _w={...(target?targetCriteria(_g):scorerCriteria(_g)),[key]:_u};
if(key==='departmentIds'&&Array.isArray(_w.workGroupIds)){
const _x=_1.conflicts(_u,_w.workGroupIds,_b(_f.data.ruleWorkGroups));
_w.workGroupIds=_1.retain(_w.workGroupIds,_x);
}
const field=target?'ruleTargetRows':'ruleScorerRows';
const _y={..._v,[field]:criterionRows(_f.data,_w,target)};
_f.setData(target?{
'ruleForm.clauseScope':'criteria','ruleForm.clauseScopeLabel':_a.conditions,
ruleScopeDisplay:'criteria',ruleScopeDisplayLabel:_a.conditions,
'ruleForm.clauseTargetCriteria':_w,..._y
}:{'ruleForm.scorerSelection':'criteria','ruleForm.scorerCriteria':_w,..._y});
}

const _z={ruleObjectPicker:false,ruleCriterionTitle:'',ruleObjectOptions:[],ruleObjectValue:[],ruleObjectFilters:null};

function scopeError(_k,_l,target){
for(const[key,list]of _d){
const ids=_l&&_l[key];
if(_l&&(ids===null||target&&ids==='same'))continue;
if(!Array.isArray(ids)|| !ids.length)return _a.incomplete;
for(const id of ids){
const item=_b(_k[list]).find(row=>row.id===id);
if(!item)return _a.unavailable;
if(key==='workGroupIds'&&Array.isArray(_l.departmentIds)
&& !_l.departmentIds.includes(item.departmentId))return _a.groupMismatch;
if(key==='identityIds'&&Array.isArray(_l.natureIds)
&&item.natureIds&& !item.natureIds.some(_u=>_l.natureIds.includes(_u)))return _9.incompatible;
}
}
return'';
}

function assignmentError(_k,ids,_10){
if(!ids|| !ids.length)return _10;
return _k.rulesLoadedFor&&ids.some(id=> !_k.ruleAssignments.some(row=>row.assignmentId===id))?_a.unavailable:'';
}

function validateScopes(_k,_g,clauses){
let error='';
if(_g&&_g.scorerSelection==='criteria')error=scopeError(_k,_g.scorerCriteria,false);
if(_g&&_g.scorerSelection==='assignments')error=assignmentError(_k,_g.scorerAssignmentIds,_3.scorersRequired);
for(const clause of clauses){
if(error)break;
if(clause.scopeType==='criteria')error=scopeError(_k,clause.targetCriteria,true);
if(clause.scopeType==='assignments')error=assignmentError(_k,clause.targetAssignmentIds,_a.targetsRequired);
}
if(error)_0.showToast({title:error,icon:'none'});
return!error;
}

function filterPairs(row,_k){
if(row.scorerSelection==='conditions')return[[row.scorerDepartment,row.scorerIdentity]];
const _n=row.scorerSelection==='assignments'?new Set(row.scorerAssignmentIds):null;
const c=row.scorerCriteria;
const _11=new Map();
for(const task of _k.ruleAssignments||[]){
if(_n? !_n.has(task.assignmentId):!c
||(Array.isArray(c.natureIds)&& !c.natureIds.includes(task.assignmentNature))
||(Array.isArray(c.departmentIds)&& !c.departmentIds.includes(task.departmentId))
||(Array.isArray(c.identityIds)&& !c.identityIds.includes(task.identityCategoryId))
||(Array.isArray(c.workGroupIds)&& !c.workGroupIds.includes(task.workGroupId)))continue;
_11.set(task.departmentId+'/'+task.identityCategoryId,[task.department,task.identityCategory]);
}
return[..._11.values()];
}

function scopeSummary(_k,item,target){
const groups=[];
const _12=target?item.scopeType:item.scorerSelection;
if(_12==='assignments'){
const ids=target?item.targetAssignmentIds:item.scorerAssignmentIds;
const _13=(ids||[]).map(id=>(_k.ruleAssignments||[]).find(row=>row.assignmentId===id));
const _14=_13.slice(0,3).map(row=>row&&row.name||_3.unavailableAssignment);
return{text:_a.summary([_a.assignmentCount(_13.length),_a.values(_14)]),groups};
}
const _l=target?item.targetCriteria||targetCriteria({
clauseScope:item.scopeType,clauseNatureIds:item.natureIds,clauseTargetIdentityId:item.targetIdentityId
}):scorerCriteria(item);
const _15=[];
for(const[key,list,,same]of _d){
const _16=_l&&_l[key];
if(_16===null)continue;
if(_16==='same'){_15.push(same);continue;}
if(!Array.isArray(_16)|| !_16.length)return{text:_a.unavailable,groups:[]};
if(key==='workGroupIds'){
for(const id of _16){
const row=_b(_k[list]).find(_17=>_17.id===id);
groups.push({id,name:criterionName(key,row),departmentName:row&&row.departmentName||''});
}
continue;
}
_15.push(_a.values(_16.map(id=>{
const row=_b(_k[list]).find(_17=>_17.id===id);
return criterionName(key,row);
})));
}
return{text:_15.length||groups.length?_a.summary(_15):_a.all,groups};
}

function ruleObjectFilters(_13,_o){
return objectChoiceFilters(_b(_13),_c.department,_3,_b(_o))||null;
}

function scopeConfirmation(summary){
const _14=summary.groups.map(_h=>_h.departmentName
?_h.name+'（'+_h.departmentName+'）':_h.name);
return _a.summary([summary.text,_a.values(_14)].filter(Boolean));
}

function scorerFields(_g){
const _18=_g.scorerSelection||'conditions';
if(_18==='criteria')return{scopeVersion:2,scorerSelection:_18,scorerCriteria:_g.scorerCriteria};
if(_18==='assignments')return{
scopeVersion:2,scorerSelection:_18,scorerAssignmentIds:_g.scorerAssignmentIds||[],natureIds:null
};
return{scopeVersion:2,scorerSelection:_18,natureIds:_g.natureIds,
scorerDepartmentId:_g.scorerDepartmentId,scorerIdentityId:_g.scorerIdentityId};
}

function emptyTemplateDraft(){
return{
clauseTemplateId:'',clauseTemplateName:'',clauseTemplateMode:'subjective',
clauseTemplateWeight:'1',clauseTemplateOrder:'',clauseTemplateConfigEditingIndex:-1,
clauseCalculationMethod:'weighted_average',clauseTrimHighCount:0,clauseTrimLowCount:0
};
}

function revealInlineTemplateEditor(_f){
const{clauseTemplateInlineEditIndex:index,ruleForm}=_f.data;
revealScoringEditor(_f,'.template-config-inline-edit',null,(_19,_1a)=>{

if(_f.data.clauseTemplateInlineEditIndex!==index||_f.data.ruleForm!==ruleForm)return false;
const _1b=wx.getWindowInfo&&(wx.getWindowInfo()||{}).windowHeight;
return!(_19.top>=_1a&&_19.bottom<=_1b);
});
}

function includesSavedRules(_13,ids){
if(!ids|| !ids.length)return true;
const _1c=new Set((_13||[]).map(row=>row.id));
return ids.every(id=>_1c.has(id));
}

function canChangeRule(_f,_1d){
return!_f.data.authorizationEnforced
||(_f.data.actionCapabilities||{})['scoring.rules.'+_1d]===true;
}

function requireRuleSelection(_f){
const _k=_f.data;
if(_k.loadingMap&&_k.loadingMap.rules)return false;
const _1e=_k.authorizationEnforced?canChangeRule(_f,'update')
:_k.isSuperAdmin||(_k.user&&_k.user.permissions||{})['scoring.rules']===true;
if(!_1e)_2('forbidden');
return _1e;
}

module.exports=Behavior({
data:{ruleTemplateModes:['subjective','objective'],ruleCommon,ruleActivityUnknownRatioMaxPercent:'',ruleScorerSelectionOptions:[_a.conditions,_a.assignments],ruleWorkGroups:[],rulePickingTarget:false,ruleTargetPeople:[],ruleScorerRows:[],ruleTargetRows:[],ruleTargetSummaries:[],ruleScorerPicker:false,ruleObjectPicker:false,ruleCriterionTitle:'',ruleAssignments:[],ruleScorerOptions:[],ruleScorerValue:[],ruleScorerPeople:[],ruleObjectOptions:[],ruleObjectValue:[],ruleObjectNames:[],ruleGroupSummary:'',ruleObjects:[],ruleRelations:_9,ruleNatureList:[],ruleScorerNatureOptions:[],ruleTargetNatureOptions:[],ruleScorerIdentities:[],ruleTargetIdentities:[]},
methods:{
onRuleScorerSelection(e){
if(this.data.loadingMap.saveRule)return;
const _g=this.data.ruleForm;
const _1f=Number(e.detail.value)===1;
if(_1f===(_g.scorerSelection==='assignments'))return;
this.setData({'ruleForm.scorerSelection':_1f?'assignments':'criteria','ruleForm.scorerCriteria':scorerCriteria(_g)});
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
const _g=this.data.ruleForm,target=side==='target';
const row=(target?this.data.ruleTargetRows:this.data.ruleScorerRows).find(item=>item.key===key);
if(!row)return;
const _l=target?targetCriteria(_g):scorerCriteria(_g);
const ids=Array.isArray(_l[key])?_l[key].slice():[];
this._ruleCriterion={
key,target,activity:this.data.currentActivityId,rule:_g.id,index:_g.clauseEditingIndex,
request:_8.beginRequest(this,'ruleCriterion')
};
const options=criterionOptions(this.data,_l,key,ids);
const _o=_b(this.data.departmentList);
const _1g=key==='workGroupIds'&&target&&_l.departmentIds==='same'
&&_g.scorerSelection!=='assignments'
&&sameDepartmentChoices(options,_o,_b(scorerCriteria(_g).departmentIds),_c.department,_a.same);

const _1h=_b(_l.departmentIds);
const _1e=new Set(_1h.length?_1h:options.filter(item=> !item.removeOnly).map(item=>item.departmentId));
const filters=key==='workGroupIds'?[{
key:'departmentId',label:_c.department,
defaultId:_1h.length===1?_1h[0]:'',
options:_o.filter(_i=>_1e.has(_i.id)).map(({id,name})=>({id,name}))
}]:[];
this.setData({
ruleCriterionTitle:row.label,ruleObjectOptions:_1g?_1g.options:options,
ruleObjectFilters:_1g?_1g.filters:filters,
ruleObjectValue:ids,ruleObjectPicker:true
});
},
openRuleScorerPicker(e){
if(this.data.loadingMap.saveRule)return;
const target=e.currentTarget.dataset.side==='target';
const _n=target?this.data.ruleTargetPeople:this.data.ruleScorerPeople;
const _13=this.data.ruleAssignments;
this._rulePickerRequest=_8.beginRequest(this,'rulePeople');
this._rulePickerActivity=this.data.currentActivityId;
this.setData({ruleScorerPicker:true,rulePickingTarget:target,ruleScorerValue:_n,
ruleScorerOptions:_13});
},
closeRuleScorerPicker(){
this._rulePickerRequest=null;
this.setData({ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
},
confirmRuleScorerPicker(e){
if(!this._rulePickerRequest||this._rulePickerActivity!==this.data.currentActivityId
|| !_8.isRequestCurrent(this,this._rulePickerRequest))return this.closeRuleScorerPicker();
const field=this.data.rulePickingTarget?'clauseTargetAssignmentIds':'scorerAssignmentIds';
this._rulePickerRequest=null;
this.setData({['ruleForm.'+field]:(e.detail.items||[]).map(row=>row.assignmentId),
ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
this.refreshRuleNatureChoices();
},
openRuleObjectPicker(){
if(this.data.loadingMap.saveRule||this.data.ruleObjectPicker)return;
const _g=this.data.ruleForm;
const groups=_g.clauseScope==='object_groups';
const _1i=groups
?_7.objectGroupChoices(_b(this.data.ruleObjects).map(row=>row.groupName||''),_g.clauseGroupNames)
:{options:_b(this.data.ruleObjects),value:_b(_g.clauseObjectIds).slice()};
this._ruleCriterion={
scope:_g.clauseScope,activity:this.data.currentActivityId,rule:_g.id,index:_g.clauseEditingIndex,
request:_8.beginRequest(this,'ruleCriterion')
};
this.setData({ruleCriterionTitle:groups?_3.chooseObjectGroups:'',ruleObjectPicker:true,
ruleObjectOptions:_1i.options,ruleObjectValue:_1i.value,
ruleObjectFilters:groups?null:ruleObjectFilters(_1i.options,this.data.departmentList)});
},
closeRuleObjectPicker(){
const _1j=this._ruleCriterion;
this._ruleCriterion=null;
if(!_1j||_1j.scope)return this.setData(_z);
const field=_1j.target?'ruleTargetRows':'ruleScorerRows';
this.setData({..._z,[field]:this.data[field]});
},
confirmRuleObjectPicker(e){
const _1j=this._ruleCriterion;
if(!_1j)return;
const _g=this.data.ruleForm;
if(!this.data.ruleObjectPicker||_1j.activity!==this.data.currentActivityId||_1j.rule!==_g.id
||_1j.index!==_g.clauseEditingIndex|| !_8.isRequestCurrent(this,_1j.request)){
this.closeRuleObjectPicker();
return;
}
if(!e.detail|| !Array.isArray(e.detail.ids))return _2('changed');
const ids=[...new Set(e.detail.ids)];
if(_1j.scope){
if(_1j.scope!==_g.clauseScope||this.data.currentActivityTargetKind!=='object')return this.closeRuleObjectPicker();
const groups=_1j.scope==='object_groups';
const _16=groups?_7.objectGroupNames(_b(this.data.ruleObjectOptions),ids):ids;
if(!_16)return _2('changed');
this._ruleCriterion=null;
this.setData({..._z,[groups?'ruleForm.clauseGroupNames':'ruleForm.clauseObjectIds']:_16});
this.refreshRuleNatureChoices();
return;
}
const _1k=new Set(_b(this.data.ruleObjectOptions).map(item=>item.id));
if(ids.some(id=> !_1k.has(id))){
this.closeRuleObjectPicker();
_0.showToast({title:_a.unavailable,icon:'none'});
return;
}
this._ruleCriterion=null;
applyRuleCriterion(this,_1j.target,_1j.key,ids,_z);
},
refreshRuleNatureChoices(){
const _1l=this.data.ruleForm.natureIds||[],target=this.data.ruleForm.clauseNatureIds||[];
const _1m=this.data.identityList||[],_1n=this.data.ruleNatureList||[];
const _g=this.data.ruleForm;
const _1o=new Map((this.data.ruleAssignments||[]).map(row=>[row.assignmentId,row]));
const people=(ids)=>(ids||[]).map(id=>{
const row=_1o.get(id)||{assignmentId:id,name:_3.unavailableAssignment};
const _1p={assignmentLabel:row.assignmentLabel||'',assignmentNatureLabel:row.assignmentNatureLabel||row.assignmentNatureName||row.natureName||'',identityCategory:row.identityCategoryName||row.identityCategory||row.identity||'',department:row.departmentName||row.department||'',workGroup:row.workGroupName||row.workGroup||''};
const _1q=_1p.identityCategory||_1p.department||_1p.workGroup;
return Object.assign({},row,{positions:_1q?[_1p]:[],positionNotice:_1q?'':_3.unavailableAssignmentHelp});
});
const _1r={},_1s={};
for(const row of _b(this.data.ruleObjects)){
_1r[row.id]=row.name;
if(row.departmentName)_1s[row.id]=row.departmentName;
}
const ruleScopeDisplay=displayClauseScope(_g);
this.setData({
scopeOptions:this.data.currentActivityTargetKind==='object'?_5:_e,
ruleScopeDisplay,ruleScopeDisplayLabel:getScopeLabel(ruleScopeDisplay),
ruleScorerPeople:people(_g.scorerAssignmentIds),ruleTargetPeople:people(_g.clauseTargetAssignmentIds),
ruleScorerCount:_a.assignmentCount((_g.scorerAssignmentIds||[]).length),
ruleTargetCount:_a.assignmentCount((_g.clauseTargetAssignmentIds||[]).length),
ruleScorerRows:criterionRows(this.data,scorerCriteria(_g),false),
ruleTargetRows:criterionRows(this.data,targetCriteria(_g),true),
ruleTargetSummaries:(_g.clauses||[]).map(item=>scopeSummary(this.data,item,true)),
ruleObjectNameMap:_1r,ruleObjectDepartmentMap:_1s,
ruleObjectNames:_b(this.data.ruleForm.clauseObjectIds).map(id=>({
id,name:_1r[id]||_3.targetUnavailable,departmentName:_1s[id]||''
})),
ruleGroupSummary:_7.objectGroupSummary(_g.clauseGroupNames),
ruleNatureNameMap:_1n.reduce((_14,item)=>{_14[item.id]=item.name;return _14;},{}),
ruleScorerNatureOptions:(_1n||[]).map(item=>({...item,selected:_1l.indexOf(item.id)>=0})),
ruleTargetNatureOptions:(_1n||[]).map(item=>({...item,selected:target.indexOf(item.id)>=0})),
ruleScorerIdentities:(_1m||[]).filter(item=>(item.natureIds||[]).some(id=>_1l.indexOf(id)>=0)),
ruleTargetIdentities:(_1m||[]).filter(item=>(item.natureIds||[]).some(id=>target.indexOf(id)>=0))
});
},
async toggleRuleNature(e){
const _1t=_8.beginRequest(this,'ruleNatureSelection');
const _1u=JSON.stringify(this.data.ruleForm);
const target=e.currentTarget.dataset.target==='clause';
const field=target?'clauseNatureIds':'natureIds';
const _1v=target?'clauseTargetIdentityId':'scorerIdentityId';
const _1w=target?'clauseTargetIdentity':'scorerIdentity';
const _n=this.data.ruleForm[field]||[],id=e.currentTarget.dataset.id;
const _1x=_n.indexOf(id)>=0?_n.filter(_u=>_u!==id):_n.concat(id);
const _1y=(this.data.identityList||[]).find(item=>item.id===this.data.ruleForm[_1v]);
const _y={['ruleForm.'+field]:_1x};
if(_1y&& !(_1y.natureIds||[]).some(_u=>_1x.indexOf(_u)>=0)){
const _1z=await _0.showModal({
title:_9.incompatibleSelectionTitle,
content:[_9.incompatibleSelectionHelp,_1y.name].join('\n')
});
if(!_1z.confirm|| !_8.isRequestCurrent(this,_1t)||_1u!==JSON.stringify(this.data.ruleForm))return;
_y['ruleForm.'+_1v]='';_y['ruleForm.'+_1w]='';
}
this.setData(_y);
this.refreshRuleNatureChoices();
},
async confirmRuleNatureScope(_16){
const _1t=_8.beginRequest(this,'ruleNatureConfirmation');
const _1u=JSON.stringify(this.data.ruleForm);
const _1z=await _0.showModal({
title:_9.legacyScopeChangeTitle,
content:_9.legacyScopeChangeHelp((this.data.ruleNatureList||[]).filter(item=>_16.indexOf(item.id)>=0).map(item=>item.name))
});
return _1z.confirm&&_8.isRequestCurrent(this,_1t)&&_1u===JSON.stringify(this.data.ruleForm);
},
async validateRuleNatures(clauses){
const _g=this.data.ruleForm;
if(!validateScopes(this.data,_g,clauses))return false;
if((!_g.scorerSelection||_g.scorerSelection==='conditions')&&_g.legacyNature
&&_g.natureIds&&_g.natureIds.length&& !await this.confirmRuleNatureScope(_g.natureIds))return false;
if((!_g.scorerSelection||_g.scorerSelection==='conditions')&&Array.isArray(_g.natureIds)&& !_g.natureIds.length){
_0.showToast({title:_9.selectNatureRequired,icon:'none'});return false;
}
return true;
},
setRuleListState(ruleList=[],selectedRuleIds=this.data.selectedRuleIds,filters=this.data.ruleFilters){
const _20=ruleList===this.data.ruleList?ruleList:(ruleList||[]).map((item)=>{
const row=buildRuleListItem(item);
return{...row,filterPairs:filterPairs(row,this.data),scorerSummary:scopeSummary(this.data,row,false),
objectRuleCountText:_3.objectScopeRuleCount.replace('{count}',row.ruleCount||0)};
});
const _21=new Set(_20.map((item)=>item.id).filter(Boolean));
const _22=(selectedRuleIds||[])
.map((item)=>String(item||'').trim())
.filter((id,index,list)=>id&&_21.has(id)&&list.indexOf(id)===index);
const _23=buildRuleFilterOptions(_20);
const _24=normalizeRuleFilters(filters||emptyRuleFilters(),_23);
const current=this.data.ruleFilters||emptyRuleFilters();
const _25=current.department!==_24.department||current.identity!==_24.identity;
const selectedRuleIdMap=createSelectedRuleIdMap(_22);
const _26=markSelectedRules(_20,_22);
const ruleListView=markSelectedRules(filterRuleList(_20,_24),_22);
const visibleRuleAllSelected=ruleListView.length>0
&&ruleListView.every((item)=>selectedRuleIdMap[String(item.id||'')]);

this.setData({

...(_25?{ruleCategoryScrollTop:this.data.ruleCategoryScrollTop?0:0.1}:{}),
ruleList:_26,
ruleListView,
selectedRuleIds:_22,
selectedRuleIdMap,
visibleRuleAllSelected,
ruleFilters:_24,
ruleFiltersActive:_24.department!==_6.copy_31d4595959||_24.identity!==_6.copy_31d4595959,
ruleFilterOptions:_23
});
},

async loadRuleList(options={}){
const _1t=_8.beginRequest(this,'ruleList');
const activityId=this.data.currentActivityId;
this.setData({rulesLoadedFor:''});
const _27= !!options.silent;

if(!_27||this._visibleRuleLoad)this._visibleRuleLoad=_1t;
if(!_27)this.setLoading('rules',true);
try{
if(!this.data.currentActivityId){
this.setRuleListState([],[],emptyRuleFilters());
return;
}

const _1z=await this.callCloud('listRateRules',{
activityId:this.data.currentActivityId
});
if(!_8.isRequestCurrent(this,_1t)||this.data.currentActivityId!==activityId)return;
if(!_1z||(_1z.status&&_1z.status!=='success')|| !Array.isArray(_1z.rules)){
throw createResultError(_1z,_6.copy_58d149dfbb);
}
if(!includesSavedRules(_1z.rules,options.expectedIds))return false;
const _1k=_1z.configurationCandidates||{};
const _o=_b(_1k.departments);
const _28=new Map(_o.map(item=>[item.id,item.name]));
const groups=_b(_1k.workGroups).map(row=>({...row,departmentName:_28.get(row.departmentId)||row.departmentName||''}));
const _29=groupLabels(groups,_c.groupWithDepartment);
groups.forEach((row,index)=>{if(_29[index]!==row.name)row.groupLabel=_29[index];});
const _2a=new Map(groups.map(row=>[row.id,row]));
const _2b=_b(_1k.objects).map(row=>{
const _2c=row.sourceType==='hr.workGroups'&&_2a.get(row.sourceId);
return _2c&&_2c.departmentName
?{...row,departmentId:_2c.departmentId,departmentName:_2c.departmentName}:row;
});
const _2d=_1z.activityUnknownRatioPolicy;
this.setData({
rulesLoadedFor:activityId,ruleWorkGroups:groups,
departmentList:_o,identityList:_1k.identities||[],
ruleTemplateList:_1k.templates||[],
ruleNatureList:(_1z.configurationCandidates||{}).assignmentNatures||[],
ruleObjects:_2b,
ruleAssignments:(_1z.configurationCandidates||{}).assignments||[],
ruleActivityUnknownRatioMaxPercent:_2d
?String(_2d.maxPercent)
:''
});
this.refreshRuleNatureChoices();
this.setRuleListState(_1z.rules,this.data.selectedRuleIds,this.data.ruleFilters);
return true;
}catch(error){
if(!_8.isRequestCurrent(this,_1t)||(error&&error.silent))return;
if(!_27){
_0.showToast({
title:_6.copy_58d149dfbb,
icon:'none'
});
}
return false;
}finally{
if(this._visibleRuleLoad===_1t){
this._visibleRuleLoad=null;
this.setLoading('rules',false);
}
}
},


async reloadRuleListWithRetry(current,expectedIds){
for(const delay of[0,200,500]){
if(delay)await this.wait(delay);
if(!current())return null;
const _2e=await this.loadRuleList({silent:true,expectedIds});
if(!current())return null;
if(_2e===true)return true;
if(_2e==null&&this.data.rulesLoadedFor===this.data.currentActivityId
&&includesSavedRules(this.data.ruleList,expectedIds))return true;
}
return false;
},

upsertRuleListItem(_2f){
const item=buildRuleListItem(_2f);
if(!item.id&&(!item.scorerDepartment|| !item.scorerIdentity)){
return;
}

const selectedRuleIds=this.data.selectedRuleIds||[];
const _2g=[...(this.data.ruleList||[])];
const index=_2g.findIndex((current)=>(
(item.id&&String(current.id||'')===item.id)
||(!item.id&&item.scorerDepartment&&item.scorerIdentity&&
String(current.scorerDepartment||'')===item.scorerDepartment
&&String(current.scorerIdentity||'')===item.scorerIdentity
)
));
if(index>=0){
_2g[index]={
..._2g[index],
...item
};
}else{
_2g.push(item);
}

_2g.sort((a,b)=>{
if(a.scorerDepartment!==b.scorerDepartment){
return String(a.scorerDepartment||'').localeCompare(String(b.scorerDepartment||''),'zh-CN');
}
return String(a.scorerIdentity||'').localeCompare(String(b.scorerIdentity||''),'zh-CN');
});

this.setRuleListState(_2g,selectedRuleIds,this.data.ruleFilters);
},

async reloadRuleListAfterSave(_2h,current=()=>true){
if(!current())return null;

_8.beginRequest(this,'ruleList');
this.upsertRuleListItem(_2h);
const _2i=String((_2h&&_2h.id)||'').trim();
const _2j=String((_2h&&_2h.scorerDepartment)||'').trim();
const _2k=String((_2h&&_2h.scorerIdentity)||'').trim();
const _2l=[120,300,600];
for(let i=0;i<_2l.length;i+=1){
await this.wait(_2l[i]);
if(!current())return null;
const _2e=await this.loadRuleList({silent:true});
if(!current())return null;

if(_2e!==true)continue;
const _2m=(this.data.ruleList||[]).find((item)=>(
(_2i&&String(item.id||'')===_2i)
||(!_2i&&_2j&&_2k&&
String(item.scorerDepartment||'')===_2j
&&String(item.scorerIdentity||'')===_2k
)
));
if(_2m&&(_2m.clauses||[]).length)return true;
}
if(!current())return null;
this.upsertRuleListItem(_2h);
return false;
},

onRuleFieldInput(e){
const{field}=e.currentTarget.dataset;
const _u=e.detail.value.trim();
this.setData({
ruleForm:{
...this.data.ruleForm,
[field]:_u
}
});
},

onUnknownRatioRuleEditorUpdate(e){
if(this.data.loadingMap.saveRule)return;
const _2n=e.detail||{};
if(_2n.field==='clauseAll'){
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseUnknownRatioMaxPercent:String(_2n.value||'').trim()
}
});
return;
}
if(_2n.field==='scorerTotal'){
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerUnknownRatioMaxPercent:String(_2n.value||'').trim()
}
});
return;
}
if(_2n.field==='activityTotal'){
this.setData({
ruleActivityUnknownRatioMaxPercent:String(_2n.value||'').trim()
});
return;
}
if(_2n.field==='policies'&&Array.isArray(_2n.value)){
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseUnknownRatioSubsetPolicies:_2n.value
}
});
}
},

onClauseScopeChange(e){
const _s=this.data.scopeOptions[Number(e.detail.value)];
const _g=this.data.ruleForm;
if(!_s||displayClauseScope(_g)===_s.value)return;
this.setData({
'ruleForm.clauseScope':_s.value,
'ruleForm.clauseScopeLabel':_s.label,
'ruleForm.clauseTargetCriteria':_g.clauseScope==='assignments'
?_g.clauseTargetCriteria||emptyRuleForm(true).clauseTargetCriteria:targetCriteria(_g),
'ruleForm.clauseTargetIdentityId':'','ruleForm.clauseTargetIdentity':'',
'ruleForm.clauseNatureIds':null
});
this.refreshRuleNatureChoices();
},

openScorerTaskPage(){
if(!this.data.currentActivityId){
_0.showToast({
title:_6.copy_4e36c10a9e,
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

onTemplateModeChange(_2o){
const mode=_2o.currentTarget.dataset.mode;
if(!['subjective','objective'].includes(mode)||this.data.loadingMap.saveRule||this.data.loadingMap.batchSaveRules)return;
if(!canChangeRule(this,this.data.ruleForm.id?'update':'create'))return _2('forbidden');
this.setData({'ruleForm.clauseTemplateMode':mode});
},

onCalculationMethodChange(e){
const _2p=['weighted_average','trim_extremes'];
const _2q=_2p[e.detail.value];
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseCalculationMethod:_2q
}
});
},

resetRuleClauseDraft(clauses,_2r){
const _2s=this.data.currentActivityTargetKind==='object';
this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,...emptyTemplateDraft(),clauses,
clauseNatureIds:null,clauseTargetCriteria:emptyRuleForm(true).clauseTargetCriteria,
clauseTargetAssignmentIds:[],clauseObjectIds:[],clauseGroupNames:[],
clauseScope:_2s?'all_objects':'criteria',
clauseScopeLabel:_2s?_3.allObjects:_a.conditions,
clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseRequireAllComplete:false,
clauseUnknownRatioMaxPercent:'',clauseUnknownRatioSubsetPolicies:[],
clauseEditingIndex:-1,clauseTemplateConfigs:[],
isRuleClauseEditorVisible:_2r,isTemplateConfigEditorVisible:false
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
const _2t=this.data.departmentList[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerDepartmentId:_2t.id||'',
scorerDepartment:_2t.name||''
}
});
},

onRuleScorerIdentityChange(e){
const index=Number(e.detail.value);
const _2u=this.data.ruleScorerIdentities[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerIdentityId:_2u.id||'',
scorerIdentity:_2u.name||''
}
});
},

onRuleTargetIdentityChange(e){
const index=Number(e.detail.value);
const _2u=this.data.ruleTargetIdentities[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseTargetIdentityId:_2u.id||'',
clauseTargetIdentity:_2u.name||''
}
});
},

onRuleFilterChange(e){
const{field}=e.currentTarget.dataset;
const _2v=field==='identity'?'identities':'departments';
const options=(this.data.ruleFilterOptions||{})[_2v]||[_6.copy_31d4595959];
const _u=options[Number(e.detail.value)]||_6.copy_31d4595959;
const _24={
...(this.data.ruleFilters||emptyRuleFilters()),
[field]:_u
};
this.setRuleListState(this.data.ruleList,this.data.selectedRuleIds,_24);
},

resetRuleFilters(){
this.setRuleListState(this.data.ruleList,this.data.selectedRuleIds,emptyRuleFilters());
},

toggleRuleSelection(e){
const{id}=e.currentTarget.dataset;
const _2w=String(id||'').trim();
if(!_2w|| !requireRuleSelection(this))return;
if(!this.data.ruleListView.some(row=>String(row.id)===_2w))return _2('changed');

const selectedRuleIds=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
if(selectedRuleIds.has(_2w)){
selectedRuleIds.delete(_2w);
}else{
selectedRuleIds.add(_2w);
}

const _2x=[...selectedRuleIds];
this.setRuleListState(this.data.ruleList,_2x,this.data.ruleFilters);
},

toggleSelectAllRules(){
if(!requireRuleSelection(this))return;
const _2y=(this.data.ruleListView||[]).map((item)=>item.id).filter(Boolean);
if(!_2y.length){
return;
}

const _2z=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
const _30=_2y.every((id)=>_2z.has(String(id)));
_2y.forEach((id)=>{
if(_30){
_2z.delete(String(id));
}else{
_2z.add(String(id));
}
});
this.setRuleListState(this.data.ruleList,[..._2z],this.data.ruleFilters);
},

reverseSelectVisibleRules(){
if(!requireRuleSelection(this))return;
const _2y=(this.data.ruleListView||[]).map((item)=>item.id).filter(Boolean);
if(!_2y.length){
return;
}

const _2z=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
_2y.forEach((id)=>{
const _31=String(id);
if(_2z.has(_31)){
_2z.delete(_31);
}else{
_2z.add(_31);
}
});
this.setRuleListState(this.data.ruleList,[..._2z],this.data.ruleFilters);
},

async applyClausesToSelectedRules(){
const _32=this.data.loadingMap||{};
if(_32.saveRule||_32.batchSaveRules||_32.generateRules)return;
if(this._savingCategory&&_8.isRequestCurrent(this,this._savingCategory))return;
if(!canChangeRule(this,'update'))return _2('forbidden');
const _33=(this.data.ruleList||[]).filter((item)=>(this.data.selectedRuleIds||[]).includes(item.id));
const _34=buildRuleClausesForBatchApply(this.data.ruleForm);
const clauses=_34.clauses||[];
if(!validateScopes(this.data,null,clauses)
||_33.some(_2f=> !validateScopes(this.data,_2f,[])))return;
const _35=(this.data.activityList||[]).find((item)=>item.id===this.data.currentActivityId);

if(!this.data.currentActivityId|| !_35){
_0.showToast({
title:_6.copy_4e36c10a9e,
icon:'none'
});
return;
}

if(!_33.length){
_0.showToast({
title:_6.copy_78e3986a7f,
icon:'none'
});
return;
}

if(!_34.ok){
_0.showToast({
title:_34.message||_6.copy_30a324d851,
icon:'none'
});
return;
}
const _1t=_8.beginRequest(this,'batchSaveRules');
this._savingBatch=_1t;
const activityId=_35.id;
const current=()=>this.data.currentActivityId===activityId&&_8.isRequestCurrent(this,_1t);
let _36=false;
this.setLoading('batchSaveRules',true);
_0.showLoading({title:_6.copy_20c9187fe4,mask:true});
try{
const _37=_7.hasSubjectiveRuleClause(clauses);
const rules=_33.map((_2f)=>({
id:_2f.id,
...scorerFields(_2f),
activityId,
activityName:_35.name||'',
scorerUnknownRatioPolicy:_37?_2f.scorerUnknownRatioPolicy||null:null,
allowSelfAssessment:_2f.allowSelfAssessment!==false,
clauses,
mode:'replace'
}));
const _1z=await this.callRuleSaveWithRescore('batchSaveRateRules',{rules});
if(!current()||_1z===null)return;
if(!_1z|| !_1z.status)return _2('unknown');
if(_1z.status!=='success'){
return _0.showToast({title:_1z.message||_6.copy_78ad9dc82c,icon:'none'});
}
const ids=new Set(rules.map(_2f=>_2f.id));
if(_1z.count!==rules.length|| !Array.isArray(_1z.ids)||_1z.ids.length!==rules.length
|| !_1z.ids.every(id=>ids.delete(id)))return _2('unknown');
_36=true;
const _2e=await this.reloadRuleListWithRetry(current,_1z.ids);
if(!current())return;
if(_2e!==true)return _0.showModal({content:_4.saveRefreshFailed,showCancel:false});
_0.showToast({title:_6.copy_3bf6e80d99,icon:'success'});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_36)return _0.showModal({content:_4.saveRefreshFailed,showCancel:false});
_2('unknown');
}finally{
if(this._savingBatch===_1t){
this._savingBatch=null;
_0.hideLoading();
this.setLoading('batchSaveRules',false);
}
}
},

onRuleTemplateChange(e){
const index=Number(e.detail.value);
const _38=this.data.ruleTemplateList[index];
if(!_38){
return;
}

this.setData({
ruleForm:{
...this.data.ruleForm,
clauseTemplateId:_38.id,
clauseTemplateName:_38.name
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
_0.showToast({
title:_6.copy_0752b95158,
icon:'none'
});
return;
}

const _39=Number(clauseTemplateWeight);
if(!Number.isFinite(_39)||_39<=0){
_0.showToast({
title:_3.templateWeightToast,
icon:'none'
});
return;
}

const _3a=clauseTemplateConfigEditingIndex>=0&&clauseTemplateConfigs[clauseTemplateConfigEditingIndex]
?Number(clauseTemplateConfigs[clauseTemplateConfigEditingIndex].sortOrder)||(clauseTemplateConfigEditingIndex+1)
:clauseTemplateConfigs.length+1;

const _3b={
templateId:clauseTemplateId,
templateName:clauseTemplateName,
weight:String(_39),
sortOrder:String(_3a),
..._7.templateDraftFields(this.data.ruleForm)
};

const _3c=clauseTemplateConfigs.some((item,index)=>(
index!==clauseTemplateConfigEditingIndex&&
item.templateId===_3b.templateId
));

if(_3c){
_0.showToast({
title:_6.copy_6a36edd369,
icon:'none'
});
return;
}

const _3d=[...clauseTemplateConfigs];
if(clauseTemplateConfigEditingIndex>=0&&_3d[clauseTemplateConfigEditingIndex]){
_3d[clauseTemplateConfigEditingIndex]=_3b;
}else{
_3d.push(_3b);
}

_3d.sort((a,b)=>Number(a.sortOrder)-Number(b.sortOrder));
const _3e=refreshTemplateConfigSortOrder(_3d);

this.setData({
ruleForm:{
...this.data.ruleForm,
..._7.templatePolicyPatch(this.data.ruleForm,_3e),
clauseTemplateConfigs:_3e,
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
const _3f=this.data.ruleForm.clauseTemplateConfigs[index];
if(!_3f){
return;
}

this.setData({
clauseTemplateInlineEditIndex:index,
ruleForm:{
...this.data.ruleForm,
clauseTemplateId:_3f.templateId||'',
clauseTemplateMode:_3f.mode==='objective'?'objective':'subjective',
clauseTemplateName:_3f.templateName||'',
clauseTemplateWeight:String(_3f.weight||'1'),
clauseTemplateOrder:String(_3f.sortOrder||''),
clauseCalculationMethod:_3f.calculationMethod||'weighted_average',
clauseTrimHighCount:Number(_3f.trimHighCount||0),
clauseTrimLowCount:Number(_3f.trimLowCount||0),
clauseTemplateConfigEditingIndex:index
}
});
revealInlineTemplateEditor(this);
},


buildClauseTemplateListPatch(_1x){
const _g=this.data.ruleForm;
const _3g=_g.clauseTemplateConfigs;
const _3h=_3g[_g.clauseTemplateConfigEditingIndex];
const index=_3h?_1x.indexOf(_3h):-1;
const _3i= !_3h&&this.data.clauseTemplateInlineEditIndex===_3g.length;
return{
clauseTemplateInlineEditIndex:_3i?_1x.length:index,
ruleForm:{
..._g,
...(_3h&&index<0?emptyTemplateDraft():{}),
clauseTemplateConfigs:refreshTemplateConfigSortOrder(_1x),
clauseTemplateConfigEditingIndex:index,
clauseTemplateOrder:index<0?'':String(index+1)
}
};
},

removeClauseTemplateConfig(e){
const index=Number(e.currentTarget.dataset.index);
const _3g=this.data.ruleForm.clauseTemplateConfigs;
if(!_3g[index])return;
const _y=this.buildClauseTemplateListPatch(_3g.filter((_,i)=>i!==index));
Object.assign(_y.ruleForm,_7.templatePolicyPatch(this.data.ruleForm,_y.ruleForm.clauseTemplateConfigs));
this.setData(_y);
},

moveClauseTemplateConfigUp(e){
const index=Number(e.currentTarget.dataset.index);
const _3g=this.data.ruleForm.clauseTemplateConfigs;
if(!_3g[index]||index<=0)return;
this.setData(this.buildClauseTemplateListPatch(moveItem(_3g,index,index-1)));
},

moveClauseTemplateConfigDown(e){
const index=Number(e.currentTarget.dataset.index);
const _3g=this.data.ruleForm.clauseTemplateConfigs;
if(!_3g[index]||index>=_3g.length-1)return;
this.setData(this.buildClauseTemplateListPatch(moveItem(_3g,index,index+1)));
},

saveClauseTemplateConfigInline(){
const{
clauseTemplateId,
clauseTemplateName,
clauseTemplateWeight,
clauseTemplateConfigs
}=this.data.ruleForm;
const _3j=this.data.clauseTemplateInlineEditIndex;

if(!clauseTemplateId){
_0.showToast({title:_6.copy_0752b95158,icon:'none'});
return;
}

const _39=Number(clauseTemplateWeight);
if(!Number.isFinite(_39)||_39<=0){
_0.showToast({title:_3.templateWeightToast,icon:'none'});
return;
}

const _3k=_3j>=clauseTemplateConfigs.length;
const _3a=_3k
?clauseTemplateConfigs.length+1
:Number(clauseTemplateConfigs[_3j].sortOrder)||(_3j+1);

const _3b={
templateId:clauseTemplateId,
templateName:clauseTemplateName,
weight:String(_39),
sortOrder:String(_3a),
..._7.templateDraftFields(this.data.ruleForm)
};

const _3c=clauseTemplateConfigs.some((item,idx)=>(
idx!==_3j&&item.templateId===_3b.templateId
));

if(_3c){
_0.showToast({title:_6.copy_6a36edd369,icon:'none'});
return;
}

const _3d=[...clauseTemplateConfigs];
if(_3k){
_3d.push(_3b);
}else{
_3d[_3j]=_3b;
}

_3d.sort((a,b)=>Number(a.sortOrder)-Number(b.sortOrder));
const _3e=refreshTemplateConfigSortOrder(_3d);

this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,
..._7.templatePolicyPatch(this.data.ruleForm,_3e),
clauseTemplateConfigs:_3e,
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
if(clauseScope==='specific_objects'&&!(this.data.ruleForm.clauseObjectIds||[]).length){_0.showToast({title:_3.objectsRequired,icon:'none'});return;}
if(clauseScope==='object_groups'&&!(this.data.ruleForm.clauseGroupNames||[]).length){_0.showToast({title:_3.objectGroupsRequired,icon:'none'});return;}
if(!clauseTemplateConfigs.length&& !this.data.ruleForm.clauseTemplateId){
_0.showToast({title:_6.copy_0752b95158,icon:'none'});
return;
}
const _3l=buildRuleClausesForSave({...this.data.ruleForm,clauses:[],clauseEditingIndex:-1});
if(!_3l.ok|| !_3l.clauses.length){
_0.showToast({title:_3l.message||_6.copy_0752b95158,icon:'none'});
return;
}
const _3m=_3l.clauses[0];
if(!validateScopes(this.data,null,[_3m]))return;

const _3c=clauses.some((item,index)=>(
index!==clauseEditingIndex&&
item.scopeType===_3m.scopeType&&
JSON.stringify(item.targetCriteria)===JSON.stringify(_3m.targetCriteria)&&
JSON.stringify(item.targetAssignmentIds)===JSON.stringify(_3m.targetAssignmentIds)&&
JSON.stringify(item.natureIds)===JSON.stringify(_3m.natureIds)&&
item.targetIdentityId===_3m.targetIdentityId&&
JSON.stringify(item.objectIds||[])===JSON.stringify(_3m.objectIds)&&JSON.stringify(item.groupNames||[])===JSON.stringify(_3m.groupNames)&&
JSON.stringify(item.templateConfigs||[])===JSON.stringify(_3m.templateConfigs)
));

if(_3c){
_0.showToast({
title:_6.copy_7aed7111ba,
icon:'none'
});
return;
}

const _3n=[...clauses];
if(clauseEditingIndex>=0&&_3n[clauseEditingIndex]){
_3n[clauseEditingIndex]=_3m;
}else{
_3n.push(_3m);
}

this.resetRuleClauseDraft(_3n,false);
},

removeRuleClause(e){
const index=Number(e.currentTarget.dataset.index);
const _g=this.data.ruleForm;
if(!_g.clauses[index])return;
const clauses=_g.clauses.filter((_,i)=>i!==index);
if(_g.clauseEditingIndex===index)return this.resetRuleClauseDraft(clauses,false);
const _3o=_g.clauseEditingIndex>index?_g.clauseEditingIndex-1:_g.clauseEditingIndex;
this.setData({ruleForm:{..._g,clauses,clauseEditingIndex:_3o}});
this.refreshRuleNatureChoices();
},

editRuleClause(e){
const index=Number(e.currentTarget.dataset.index);
const _3p=this.data.ruleForm.clauses[index];
if(!_3p){
return;
}
const _3q=normalizeClauseForEdit(_3p);
const _3r=_3q.unknownRatioPolicies||[];
const _3s=_3r.find(_3t=>_3t.scopeType==='clause_all');

this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,
clauseTargetCriteria:_3p.targetCriteria||emptyRuleForm(true).clauseTargetCriteria,
clauseTargetAssignmentIds:(_3p.targetAssignmentIds||[]).slice(),
clauseScope:_3p.scopeType||RULE_SCOPE_OPTIONS[0].value,
clauseNatureIds:_3p.natureIds||null,clauseObjectIds:(_3p.objectIds||[]).slice(),clauseGroupNames:(_3p.groupNames||[]).slice(),
clauseScopeLabel:getScopeLabel(_3p.scopeType),
clauseTargetIdentityId:_3p.targetIdentityId||'',
clauseTargetIdentity:_3p.targetIdentity||'',
clauseRequireAllComplete:_3p.requireAllComplete===true,
clauseUnknownRatioMaxPercent:_3s?String(_3s.maxPercent):'',
clauseUnknownRatioSubsetPolicies:_3r
.filter(_3t=>_3t.scopeType==='clause_templates')
.map(_3t=>({
maxPercent:String(_3t.maxPercent),
templateIds:(_3t.templateIds||[]).slice()
})),
clauseTemplateId:'',
clauseTemplateMode:'subjective',
clauseTemplateName:'',
clauseTemplateWeight:'1',
clauseTemplateOrder:'',
clauseTemplateConfigEditingIndex:-1,
clauseTemplateConfigs:refreshTemplateConfigSortOrder(_3q.templateConfigs),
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
if(!canChangeRule(this,'update'))return _2('forbidden');
this._ruleEditorVersion=(this._ruleEditorVersion||0)+1;
const{id,index}=e.currentTarget.dataset;
const _2w=String(id||'').trim();
const target=_2w
?(this.data.ruleList||[]).find((item)=>String(item.id||'')===_2w)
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
clauseScopeLabel:this.data.currentActivityTargetKind==='object'?_3.allObjects:_a.conditions,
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

async callRuleSaveWithRescore(name,_1t){
const _3u=_8.beginRequest(this,'ruleSave');
const activityId=this.data.currentActivityId;
const current=()=>this.data.currentActivityId===activityId&&_8.isRequestCurrent(this,_3u);
const _1d=name==='batchSaveRateRules'||_1t.id?'update':'create';
let _3v=_1t;
while(true){
const _1z=await this.callCloud(name,_3v);
if(!current())return null;
if(!_1z)return undefined;
if(_1z.status!=='rescore_required'){
if(_1z.status==='success')notifyRuleChange(this);
return _1z;
}
_0.hideLoading();
const _3w=_1z.impact||{};
const _3x=await new Promise((_3y)=>{
_0.showModal({
title:_3.rescoreRequiredTitle,
content:_3.rescoreRequiredBody(_3w),
confirmText:_3.rescoreRequiredConfirm,
cancelText:ruleCommon.actions.cancel,
success:(_3z)=>_3y(!!_3z.confirm),
fail:()=>_3y(false)
});
});
if(!_3x|| !current())return null;
if(!canChangeRule(this,_1d)){
_2('forbidden');
return null;
}
_3v={
..._1t,
confirmRescore:true,
rescoreToken:_3w.rescoreToken
};
}
},

async saveRuleCategory(){
if(!canChangeRule(this,this.data.ruleForm.id?'update':'create'))return _2('forbidden');
const _32=this.data.loadingMap||{};
if(_32.saveRule||_32.batchSaveRules||_32.generateRules||this.data.ruleScorerPicker||this.data.ruleObjectPicker)return;
if(this._savingCategory&&_8.isRequestCurrent(this,this._savingCategory))return;


const _1t=_8.beginRequest(this,'saveRuleCategory');
this._savingCategory=_1t;
const activityId=this.data.currentActivityId;
const _40=JSON.stringify(this.data.ruleForm);
const _41=this._ruleEditorVersion;
const current=()=>this.data.currentActivityId===activityId&&_8.isRequestCurrent(this,_1t);
const sameDraft=()=>this._ruleEditorVersion===_41&&JSON.stringify(this.data.ruleForm)===_40;
let _42=false;
let _36=false;
try{
const{id,scorerDepartmentId,scorerIdentityId}=this.data.ruleForm;
const _34=buildRuleClausesForSave(this.data.ruleForm);
const clauses=_34.clauses||[];
if(!await this.validateRuleNatures(clauses)|| !current())return;
if(!sameDraft())return _2('changed');
const _35=(this.data.activityList||[]).find((item)=>item.id===this.data.currentActivityId);
if(!this.data.currentActivityId|| !_35){
_0.showToast({
title:_6.copy_4e36c10a9e,
icon:'none'
});
return;
}

if((!this.data.ruleForm.scorerSelection||this.data.ruleForm.scorerSelection==='conditions')&&(!scorerDepartmentId|| !scorerIdentityId)){
_0.showToast({
title:_6.copy_f6ace868f2,
icon:'none'
});
return;
}

if(!_34.ok){
_0.showToast({
title:_34.message||_6.copy_b9e48da987,
icon:'none'
});
return;
}
const _43=buildScorerUnknownRatioPolicy(
this.data.ruleForm.scorerUnknownRatioMaxPercent,clauses);
if(!_43.ok){
_0.showToast({title:_43.message,icon:'none'});
return;
}
if(!canChangeRule(this,id?'update':'create'))return _2('forbidden');
const _3v={
id,
...scorerFields(this.data.ruleForm),
activityId,
activityName:_35.name||'',
allowSelfAssessment:this.data.ruleForm.allowSelfAssessment,
scorerUnknownRatioPolicy:_43.policy,
clauses
};
this.setLoading('saveRule',true);
_42=true;
const _1z=await this.callRuleSaveWithRescore('saveRateRule',_3v);
if(!current()||_1z===null)return;
if(!_1z|| !_1z.status)return _2('unknown');
if(_1z.status!=='success'){
return _0.showToast({title:_1z.message||_6.copy_215e3c57da,icon:'none'});
}
_36=true;
const _44=_1z.rule||{..._3v,id:_1z.id||id};
let _45;
try{
_45=await this.reloadRuleListAfterSave(_44,current);
}catch(error){
_45=false;
}
if(!current())return;

if(sameDraft()&& !this.data.ruleObjectPicker&& !this.data.ruleScorerPicker){
this.setData({clauseTemplateInlineEditIndex:-1,ruleForm:emptyRuleForm(true)});
this.refreshRuleNatureChoices();
}else if(!id&&_44.id&&_41===this._ruleEditorVersion&& !this.data.ruleForm.id){

this.setData({'ruleForm.id':_44.id});
}
if(_45===false)return _0.showModal({content:_4.saveRefreshFailed,showCancel:false});
_0.showToast({title:_6.copy_d2758f01a6,icon:'success'});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_36)return _0.showModal({content:_4.saveRefreshFailed,showCancel:false});
_2(_42?'unknown':'changed');
}finally{
if(this._savingCategory===_1t){
this._savingCategory=null;

if(_42)this.setLoading('saveRule',false);
}
}
},

async saveActivityUnknownRatioPolicy(){
if(this.data.loadingMap.saveActivityUnknownRatioPolicy)return;
if(!canChangeRule(this,'update')&& !canChangeRule(this,'create'))return _2('forbidden');
if(!this.data.currentActivityId)return _2('changed');
const _46=buildScorerUnknownRatioPolicy(this.data.ruleActivityUnknownRatioMaxPercent);
if(!_46.ok){
_0.showToast({title:_46.message,icon:'none'});
return;
}
this.setLoading('saveActivityUnknownRatioPolicy',true);
try{
const _1z=await this.callCloud('saveActivityUnknownRatioPolicy',{
activityId:this.data.currentActivityId,
maxPercent:_46.policy?_46.policy.maxPercent:null
});
if(_1z.status!=='success'){
_0.showToast({title:_1z.message||_6.copy_215e3c57da,icon:'none'});
return;
}
const _3t=_1z.policy||null;
this.setData({
ruleActivityUnknownRatioMaxPercent:_3t?String(_3t.maxPercent):''
});
if(typeof this.invalidateScoreResultsCache==='function'){
this.invalidateScoreResultsCache();
}
_0.showToast({title:_6.copy_d2758f01a6,icon:'success'});
}catch(error){
_0.showToast({title:_6.copy_215e3c57da,icon:'none'});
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
if(!canChangeRule(this,'create'))return _2('forbidden');
const _32=this.data.loadingMap||{};
if(_32.saveRule||_32.batchSaveRules||_32.generateRules)return;
const activityId=this.data.currentActivityId;
if(!activityId)return _0.showToast({title:_6.copy_4e36c10a9e,icon:'none'});
const _1t=_8.beginRequest(this,'generateRules');
const current=()=>_8.isRequestCurrent(this,_1t)&&this.data.currentActivityId===activityId;
this.setLoading('generateRules',true);
_0.showLoading({title:_6.copy_bb6f1ef281,mask:true});
let _47='';
try{
const _1z=await this.callCloud('generateRateTargetRules',{activityId});
if(!current())return;
if(!_1z||_1z.status!=='success'){
if(!_1z|| !_1z.status)return _2('unknown');
return _0.showModal({content:_1z.message||_6.copy_9662ceba48,showCancel:false});
}
_47=_1z.createdCount==null?_6.copy_7ca6a5ec8a
:localeFormat(_6.copy_2143a01760,[_1z.createdCount]);
notifyRuleChange(this);
const _2e=await this.reloadRuleListWithRetry(current);
if(!current()||_2e==null)return;
if(_2e)_0.showToast({title:_47,icon:'success'});
else _0.showModal({title:_47,content:_6.copy_58d149dfbb,showCancel:false});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_47)_0.showModal({title:_47,content:_6.copy_58d149dfbb,showCancel:false});
else _2('unknown');
}finally{
if(_8.isRequestCurrent(this,_1t)){
_0.hideLoading();
this.setLoading('generateRules',false);
}
}
},

async saveRule(){
return this.saveRuleCategory();
},

deleteRule(e){
if(!canChangeRule(this,'delete'))return _2('forbidden');
const{id}=e.currentTarget.dataset;
const _1t=_8.beginRequest(this,'deleteRuleConfirmation');
const row=(this.data.ruleList||[]).find(_2f=>_2f.id===id);
_0.showModal({
title:_6.copy_492761e445,
content:[row&&scopeConfirmation(row.scorerSummary),_6.copy_06219d4706].filter(Boolean).join('\n'),
success:async(res)=>{
if(!res.confirm|| !_8.isRequestCurrent(this,_1t))return;
if(!canChangeRule(this,'delete'))return _2('forbidden');
try{
const _48=await this.callCloud('deleteRateRule',{id});
if(!_8.isRequestCurrent(this,_1t))return;
if(!_48||_48.status!=='success'){
_0.showToast({title:_48&&_48.message||_6.copy_076bb5d383,icon:'none'});
return;
}
notifyRuleChange(this);
await this.loadRuleList();
_0.showToast({
title:_6.copy_5398fec054,
icon:'success'
});
}catch(error){
_0.showToast({
title:_6.copy_076bb5d383,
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
