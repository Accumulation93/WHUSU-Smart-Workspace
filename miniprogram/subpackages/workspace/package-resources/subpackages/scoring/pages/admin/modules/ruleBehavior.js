const appToast=require('../../../../../../../../utils/appToast');
const _p=require('../../../../../utils/workGroupScope');
const{groupLabels}=require('../../../../../../../../utils/workGroupLabels');
const m=require('../../../../../utils/actionFeedback');
const n=require('../../../../../locales/zh-CN/scoringExtension');
const ruleCommon=require('../../../../../../../../locales/zh-CN/common');
const _9=require('../../../../../locales/zh-CN/objectiveScoring');
const _1z=[{value:'all_objects',label:n.allObjects},{value:'object_groups',label:n.objectGroups},{value:'specific_objects',label:n.specifiedObjects}];
const g=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const{format:localeFormat}=require('../../../../../locales/runtime');


const B=require('./adminUtils');
const{revealScoringEditor}=require('./editorNavigation');
const{RULE_SCOPE_OPTIONS,emptyRuleForm,emptyRuleFilters,buildRuleListItem,buildRuleFilterOptions,markSelectedRules,filterRuleList,normalizeRuleFilters,createSelectedRuleIdMap,getScopeLabel,buildRuleClausesForBatchApply,buildRuleClausesForSave,normalizeClauseForEdit,moveItem,refreshTemplateConfigSortOrder,buildScorerUnknownRatioPolicy}=B;
const j=require('../../../../../../../../utils/orgSession');
const{createResultError}=require('../../../../../../../../utils/api');
const{navigateToTrustedRoute}=require('../../../../../../../../utils/trustedNavigation');
const K=require('../../../../../../../../locales/zh-CN/identityNatureRelations');

const h=n.participantScope;
const p=require('../../../../../../../../utils/pickerList');
const _0=require('../../../../../../../../locales/zh-CN/personnelPicker');
const{objectChoiceFilters,sameDepartmentChoices}=require('../../../../../utils/scoringObjectChoices');
const _a=[
['natureIds','ruleNatureList',h.nature,h.sameNature],
['departmentIds','departmentList',h.department,h.sameDepartment],
['workGroupIds','ruleWorkGroups',h.workGroup,h.sameWorkGroup],
['identityIds','identityList',h.identity,h.sameIdentity]
];
const _20=[{value:'criteria',label:h.conditions},{value:'assignments',label:h.assignments}].concat(RULE_SCOPE_OPTIONS||[]);

function notifyRuleChange(q){
if(typeof q.invalidateScoreResultsCache==='function')q.invalidateScoreResultsCache();
if(q.data.embeddedWorkbench)q.triggerEvent('ruleschanged');
}

function scorerCriteria(d){
if(d.scorerCriteria)return d.scorerCriteria;
if(d.scorerSelection==='criteria')return{};
if(d.scorerSelection==='assignments')return emptyRuleForm(true).scorerCriteria;
return{
natureIds:d.natureIds&&d.natureIds.length?d.natureIds:null,
departmentIds:d.scorerDepartmentId?[d.scorerDepartmentId]:null,
workGroupIds:null,identityIds:d.scorerIdentityId?[d.scorerIdentityId]:null
};
}


function displayClauseScope(d){
return d.clauseScope==='all_people'&&Array.isArray(d.clauseNatureIds)&&d.clauseNatureIds.length
?'criteria':d.clauseScope;
}

function targetCriteria(d){
if(d.clauseScope==='criteria')return d.clauseTargetCriteria||{};
const P=d.clauseScope&&d.clauseScope.indexOf('same_work_group')===0;
const _q=P||d.clauseScope&&d.clauseScope.indexOf('same_department')===0;
const _21=['same_department_identity','same_work_group_identity','identity_only'].includes(d.clauseScope);
return{
natureIds:d.clauseNatureIds&&d.clauseNatureIds.length?d.clauseNatureIds:null,
departmentIds:_q?'same':null,workGroupIds:P?'same':null,
identityIds:_21?(d.clauseTargetIdentityId?[d.clauseTargetIdentityId]:[]):null
};
}

function criterionName(key,item){
if(!item)return n.visibilityGroups.unavailableOption;
return key==='workGroupIds'?item.groupLabel||item.name:item.displayName||item.name;
}

function criterionOptions(k,o,key,ids){
const field=_a.find(_22=>_22[0]===key);
const r=new Set(ids);
const options=[];
const E=new Map(p(k.departmentList).map(row=>[row.id,row.name]));
for(const item of p(k[field[1]])){
const _23=r.delete(item.id);
const _1a=key==='workGroupIds'&& !_p.allowed(o.departmentIds,item);
const _1b=key==='identityIds'&&Array.isArray(o.natureIds)
&&o.natureIds.length>0&&item.natureIds&& !item.natureIds.some(id=>o.natureIds.includes(id));
const removeOnly= !!(_1a||_1b);
if(!_23&&removeOnly)continue;
const t={id:item.id,name:criterionName(key,item),removeOnly};
if(_1a&&item.departmentId)t.unavailableReason=h.groupMismatch;
if(_1b&&item.natureIds.length)t.unavailableReason=K.incompatible;
if(key==='workGroupIds'){
if(t.name!==item.name)t.originalName=item.name;
t.departmentId=item.departmentId;
t.departmentName=E.get(item.departmentId)||item.departmentName||'';
}
options.push(t);
}
for(const id of r)options.push({id,name:n.visibilityGroups.unavailableOption,removeOnly:true});
return options;
}

function criterionRows(k,o,target){
const modes=[h.any,h.specified];
if(target)modes.push(h.same);
return _a.map(([key,list,label])=>{
const r=o[key];
const mode=r===null?0:r==='same'&&target?2:1;
const ids=Array.isArray(r)?r:[];
const _r=ids.length===1&&p(k[list]).find(item=>item.id===ids[0]);
const summary=mode!==1?'':ids.length===1?criterionName(key,_r):_0.selectedCount(ids.length);
const departmentName=key==='workGroupIds'&&_r?_r.departmentName||'':'';
return{key,label,modes,mode,summary,departmentName};
});
}

function applyRuleCriterion(q,target,key,u,_24){
const d=q.data.ruleForm;
const Q={...(target?targetCriteria(d):scorerCriteria(d)),[key]:u};
if(key==='departmentIds'&&Array.isArray(Q.workGroupIds)){
const _25=_p.conflicts(u,Q.workGroupIds,p(q.data.ruleWorkGroups));
Q.workGroupIds=_p.retain(Q.workGroupIds,_25);
}
const field=target?'ruleTargetRows':'ruleScorerRows';
const C={..._24,[field]:criterionRows(q.data,Q,target)};
q.setData(target?{
'ruleForm.clauseScope':'criteria','ruleForm.clauseScopeLabel':h.conditions,
ruleScopeDisplay:'criteria',ruleScopeDisplayLabel:h.conditions,
'ruleForm.clauseTargetCriteria':Q,...C
}:{'ruleForm.scorerSelection':'criteria','ruleForm.scorerCriteria':Q,...C});
}

const _b={ruleObjectPicker:false,ruleCriterionTitle:'',ruleObjectOptions:[],ruleObjectValue:[],ruleObjectFilters:null};

function scopeError(k,o,target){
for(const[key,list]of _a){
const ids=o&&o[key];
if(o&&(ids===null||target&&ids==='same'))continue;
if(!Array.isArray(ids)|| !ids.length)return h.incomplete;
for(const id of ids){
const item=p(k[list]).find(row=>row.id===id);
if(!item)return h.unavailable;
if(key==='workGroupIds'&&Array.isArray(o.departmentIds)
&& !o.departmentIds.includes(item.departmentId))return h.groupMismatch;
if(key==='identityIds'&&Array.isArray(o.natureIds)
&&item.natureIds&& !item.natureIds.some(u=>o.natureIds.includes(u)))return K.incompatible;
}
}
return'';
}

function assignmentError(k,ids,_26){
if(!ids|| !ids.length)return _26;
return k.rulesLoadedFor&&ids.some(id=> !k.ruleAssignments.some(row=>row.assignmentId===id))?h.unavailable:'';
}

function validateScopes(k,d,clauses){
let error='';
if(d&&d.scorerSelection==='criteria')error=scopeError(k,d.scorerCriteria,false);
if(d&&d.scorerSelection==='assignments')error=assignmentError(k,d.scorerAssignmentIds,n.scorersRequired);
for(const clause of clauses){
if(error)break;
if(clause.scopeType==='criteria')error=scopeError(k,clause.targetCriteria,true);
if(clause.scopeType==='assignments')error=assignmentError(k,clause.targetAssignmentIds,h.targetsRequired);
}
if(error)appToast.showToast({title:error,icon:'none'});
return!error;
}

function filterPairs(row,k){
if(row.scorerSelection==='conditions')return[[row.scorerDepartment,row.scorerIdentity]];
const r=row.scorerSelection==='assignments'?new Set(row.scorerAssignmentIds):null;
const c=row.scorerCriteria;
const _1c=new Map();
for(const task of k.ruleAssignments||[]){
if(r? !r.has(task.assignmentId):!c
||(Array.isArray(c.natureIds)&& !c.natureIds.includes(task.assignmentNature))
||(Array.isArray(c.departmentIds)&& !c.departmentIds.includes(task.departmentId))
||(Array.isArray(c.identityIds)&& !c.identityIds.includes(task.identityCategoryId))
||(Array.isArray(c.workGroupIds)&& !c.workGroupIds.includes(task.workGroupId)))continue;
_1c.set(task.departmentId+'/'+task.identityCategoryId,[task.department,task.identityCategory]);
}
return[..._1c.values()];
}

function scopeSummary(k,item,target){
const groups=[];
const _27=target?item.scopeType:item.scorerSelection;
if(_27==='assignments'){
const ids=target?item.targetAssignmentIds:item.scorerAssignmentIds;
const L=(ids||[]).map(id=>(k.ruleAssignments||[]).find(row=>row.assignmentId===id));
const V=L.slice(0,3).map(row=>row&&row.name||n.unavailableAssignment);
return{text:h.summary([h.assignmentCount(L.length),h.values(V)]),groups};
}
const o=target?item.targetCriteria||targetCriteria({
clauseScope:item.scopeType,clauseNatureIds:item.natureIds,clauseTargetIdentityId:item.targetIdentityId
}):scorerCriteria(item);
const _c=[];
for(const[key,list,,same]of _a){
const y=o&&o[key];
if(y===null)continue;
if(y==='same'){_c.push(same);continue;}
if(!Array.isArray(y)|| !y.length)return{text:h.unavailable,groups:[]};
if(key==='workGroupIds'){
for(const id of y){
const row=p(k[list]).find(_s=>_s.id===id);
groups.push({id,name:criterionName(key,row),departmentName:row&&row.departmentName||''});
}
continue;
}
_c.push(h.values(y.map(id=>{
const row=p(k[list]).find(_s=>_s.id===id);
return criterionName(key,row);
})));
}
return{text:_c.length||groups.length?h.summary(_c):h.all,groups};
}

function ruleObjectFilters(L,E){
return objectChoiceFilters(p(L),_0.department,n,p(E))||null;
}

function scopeConfirmation(summary){
const V=summary.groups.map(P=>P.departmentName
?P.name+'（'+P.departmentName+'）':P.name);
return h.summary([summary.text,h.values(V)].filter(Boolean));
}

function scorerFields(d){
const _1=d.scorerSelection||'conditions';
if(_1==='criteria')return{scopeVersion:2,scorerSelection:_1,scorerCriteria:d.scorerCriteria};
if(_1==='assignments')return{
scopeVersion:2,scorerSelection:_1,scorerAssignmentIds:d.scorerAssignmentIds||[],natureIds:null
};
return{scopeVersion:2,scorerSelection:_1,natureIds:d.natureIds,
scorerDepartmentId:d.scorerDepartmentId,scorerIdentityId:d.scorerIdentityId};
}

function emptyTemplateDraft(){
return{
clauseTemplateId:'',clauseTemplateName:'',clauseTemplateMode:'subjective',
clauseTemplateWeight:'1',clauseTemplateOrder:'',clauseTemplateConfigEditingIndex:-1,
clauseCalculationMethod:'weighted_average',clauseTrimHighCount:0,clauseTrimLowCount:0
};
}

function revealInlineTemplateEditor(q){
const{clauseTemplateInlineEditIndex:index,ruleForm}=q.data;
revealScoringEditor(q,'.template-config-inline-edit',null,(_1d,_28)=>{

if(q.data.clauseTemplateInlineEditIndex!==index||q.data.ruleForm!==ruleForm)return false;
const _29=wx.getWindowInfo&&(wx.getWindowInfo()||{}).windowHeight;
return!(_1d.top>=_28&&_1d.bottom<=_29);
});
}

function includesSavedRules(L,ids){
if(!ids|| !ids.length)return true;
const _2a=new Set((L||[]).map(row=>row.id));
return ids.every(id=>_2a.has(id));
}

function canChangeRule(q,_t){
return!q.data.authorizationEnforced
||(q.data.actionCapabilities||{})['scoring.rules.'+_t]===true;
}

function requireRuleSelection(q){
const k=q.data;
if(k.loadingMap&&k.loadingMap.rules)return false;
const _d=k.authorizationEnforced?canChangeRule(q,'update')
:k.isSuperAdmin||(k.user&&k.user.permissions||{})['scoring.rules']===true;
if(!_d)m('forbidden');
return _d;
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!addClauseTemplateConfig buildClauseTemplateListPatch callRuleSaveWithRescore cancelClauseTemplateConfigEdit closeRuleObjectPicker closeRuleScorerPicker confirmRuleNatureScope confirmRuleObjectPicker confirmRuleScorerPicker editRule generateDefaultRules generateRuleCategories generateRuleCategoriesSafe loadRuleList onRuleFieldInput onRuleFilterChange onRuleScorerDepartmentChange onRuleScorerIdentityChange onRuleTargetIdentityChange onUnknownRatioRuleEditorUpdate openScorerTaskPage refreshRuleNatureChoices reloadRuleListAfterSave reloadRuleListWithRetry resetRuleClauseDraft saveActivityUnknownRatioPolicy setRuleListState toggleRuleNature upsertRuleListItem validateRuleNatures')],
data:{ruleTemplateModes:['subjective','objective'],ruleCommon,ruleActivityUnknownRatioMaxPercent:'',ruleScorerSelectionOptions:[h.conditions,h.assignments],ruleWorkGroups:[],rulePickingTarget:false,ruleTargetPeople:[],ruleScorerRows:[],ruleTargetRows:[],ruleTargetSummaries:[],ruleScorerPicker:false,ruleObjectPicker:false,ruleCriterionTitle:'',ruleAssignments:[],ruleScorerOptions:[],ruleScorerValue:[],ruleScorerPeople:[],ruleObjectOptions:[],ruleObjectValue:[],ruleObjectNames:[],ruleGroupSummary:'',ruleObjects:[],ruleRelations:K,ruleNatureList:[],ruleScorerNatureOptions:[],ruleTargetNatureOptions:[],ruleScorerIdentities:[],ruleTargetIdentities:[]},
methods:{
onRuleScorerSelection(e){
if(this.data.loadingMap.saveRule)return;
const d=this.data.ruleForm;
const _1e=Number(e.detail.value)===1;
if(_1e===(d.scorerSelection==='assignments'))return;
this.setData({'ruleForm.scorerSelection':_1e?'assignments':'criteria','ruleForm.scorerCriteria':scorerCriteria(d)});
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
const d=this.data.ruleForm,target=side==='target';
const row=(target?this.data.ruleTargetRows:this.data.ruleScorerRows).find(item=>item.key===key);
if(!row)return;
const o=target?targetCriteria(d):scorerCriteria(d);
const ids=Array.isArray(o[key])?o[key].slice():[];
this._ruleCriterion={
key,target,activity:this.data.currentActivityId,rule:d.id,index:d.clauseEditingIndex,
request:j.beginRequest(this,'ruleCriterion')
};
const options=criterionOptions(this.data,o,key,ids);
const E=p(this.data.departmentList);
const _e=key==='workGroupIds'&&target&&o.departmentIds==='same'
&&d.scorerSelection!=='assignments'
&&sameDepartmentChoices(options,E,p(scorerCriteria(d).departmentIds),_0.department,h.same);

const _f=p(o.departmentIds);
const _d=new Set(_f.length?_f:options.filter(item=> !item.removeOnly).map(item=>item.departmentId));
const filters=key==='workGroupIds'?[{
key:'departmentId',label:_0.department,
defaultId:_f.length===1?_f[0]:'',
options:E.filter(_q=>_d.has(_q.id)).map(({id,name})=>({id,name}))
}]:[];
this.setData({
ruleCriterionTitle:row.label,ruleObjectOptions:_e?_e.options:options,
ruleObjectFilters:_e?_e.filters:filters,
ruleObjectValue:ids,ruleObjectPicker:true
});
},
openRuleScorerPicker(e){
if(this.data.loadingMap.saveRule)return;
const target=e.currentTarget.dataset.side==='target';
const r=target?this.data.ruleTargetPeople:this.data.ruleScorerPeople;
const L=this.data.ruleAssignments;
this._rulePickerRequest=j.beginRequest(this,'rulePeople');
this._rulePickerActivity=this.data.currentActivityId;
this.setData({ruleScorerPicker:true,rulePickingTarget:target,ruleScorerValue:r,
ruleScorerOptions:L});
},
closeRuleScorerPicker(){
this._rulePickerRequest=null;
this.setData({ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
},
confirmRuleScorerPicker(e){
if(!this._rulePickerRequest||this._rulePickerActivity!==this.data.currentActivityId
|| !j.isRequestCurrent(this,this._rulePickerRequest))return this.closeRuleScorerPicker();
const field=this.data.rulePickingTarget?'clauseTargetAssignmentIds':'scorerAssignmentIds';
this._rulePickerRequest=null;
this.setData({['ruleForm.'+field]:(e.detail.items||[]).map(row=>row.assignmentId),
ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
this.refreshRuleNatureChoices();
},
openRuleObjectPicker(){
if(this.data.loadingMap.saveRule||this.data.ruleObjectPicker)return;
const d=this.data.ruleForm;
const groups=d.clauseScope==='object_groups';
const _u=groups
?B.objectGroupChoices(p(this.data.ruleObjects).map(row=>row.groupName||''),d.clauseGroupNames)
:{options:p(this.data.ruleObjects),value:p(d.clauseObjectIds).slice()};
this._ruleCriterion={
scope:d.clauseScope,activity:this.data.currentActivityId,rule:d.id,index:d.clauseEditingIndex,
request:j.beginRequest(this,'ruleCriterion')
};
this.setData({ruleCriterionTitle:groups?n.chooseObjectGroups:'',ruleObjectPicker:true,
ruleObjectOptions:_u.options,ruleObjectValue:_u.value,
ruleObjectFilters:groups?null:ruleObjectFilters(_u.options,this.data.departmentList)});
},
closeRuleObjectPicker(){
const s=this._ruleCriterion;
this._ruleCriterion=null;
if(!s||s.scope)return this.setData(_b);
const field=s.target?'ruleTargetRows':'ruleScorerRows';
this.setData({..._b,[field]:this.data[field]});
},
confirmRuleObjectPicker(e){
const s=this._ruleCriterion;
if(!s)return;
const d=this.data.ruleForm;
if(!this.data.ruleObjectPicker||s.activity!==this.data.currentActivityId||s.rule!==d.id
||s.index!==d.clauseEditingIndex|| !j.isRequestCurrent(this,s.request)){
this.closeRuleObjectPicker();
return;
}
if(!e.detail|| !Array.isArray(e.detail.ids))return m('changed');
const ids=[...new Set(e.detail.ids)];
if(s.scope){
if(s.scope!==d.clauseScope||this.data.currentActivityTargetKind!=='object')return this.closeRuleObjectPicker();
const groups=s.scope==='object_groups';
const y=groups?B.objectGroupNames(p(this.data.ruleObjectOptions),ids):ids;
if(!y)return m('changed');
this._ruleCriterion=null;
this.setData({..._b,[groups?'ruleForm.clauseGroupNames':'ruleForm.clauseObjectIds']:y});
this.refreshRuleNatureChoices();
return;
}
const R=new Set(p(this.data.ruleObjectOptions).map(item=>item.id));
if(ids.some(id=> !R.has(id))){
this.closeRuleObjectPicker();
appToast.showToast({title:h.unavailable,icon:'none'});
return;
}
this._ruleCriterion=null;
applyRuleCriterion(this,s.target,s.key,ids,_b);
},
refreshRuleNatureChoices(){
const _1f=this.data.ruleForm.natureIds||[],target=this.data.ruleForm.clauseNatureIds||[];
const _1g=this.data.identityList||[],_v=this.data.ruleNatureList||[];
const d=this.data.ruleForm;
const _2b=new Map((this.data.ruleAssignments||[]).map(row=>[row.assignmentId,row]));
const people=(ids)=>(ids||[]).map(id=>{
const row=_2b.get(id)||{assignmentId:id,name:n.unavailableAssignment};
const _g={assignmentLabel:row.assignmentLabel||'',assignmentNatureLabel:row.assignmentNatureLabel||row.assignmentNatureName||row.natureName||'',identityCategory:row.identityCategoryName||row.identityCategory||row.identity||'',department:row.departmentName||row.department||'',workGroup:row.workGroupName||row.workGroup||''};
const _1h=_g.identityCategory||_g.department||_g.workGroup;
return Object.assign({},row,{positions:_1h?[_g]:[],positionNotice:_1h?'':n.unavailableAssignmentHelp});
});
const _w={},_x={};
for(const row of p(this.data.ruleObjects)){
_w[row.id]=row.name;
if(row.departmentName)_x[row.id]=row.departmentName;
}
const ruleScopeDisplay=displayClauseScope(d);
this.setData({
scopeOptions:this.data.currentActivityTargetKind==='object'?_1z:_20,
ruleScopeDisplay,ruleScopeDisplayLabel:getScopeLabel(ruleScopeDisplay),
ruleScorerPeople:people(d.scorerAssignmentIds),ruleTargetPeople:people(d.clauseTargetAssignmentIds),
ruleScorerCount:h.assignmentCount((d.scorerAssignmentIds||[]).length),
ruleTargetCount:h.assignmentCount((d.clauseTargetAssignmentIds||[]).length),
ruleScorerRows:criterionRows(this.data,scorerCriteria(d),false),
ruleTargetRows:criterionRows(this.data,targetCriteria(d),true),
ruleTargetSummaries:(d.clauses||[]).map(item=>scopeSummary(this.data,item,true)),
ruleObjectNameMap:_w,ruleObjectDepartmentMap:_x,
ruleObjectNames:p(this.data.ruleForm.clauseObjectIds).map(id=>({
id,name:_w[id]||n.targetUnavailable,departmentName:_x[id]||''
})),
ruleGroupSummary:B.objectGroupSummary(d.clauseGroupNames),
ruleNatureNameMap:_v.reduce((V,item)=>{V[item.id]=item.name;return V;},{}),
ruleScorerNatureOptions:(_v||[]).map(item=>({...item,selected:_1f.indexOf(item.id)>=0})),
ruleTargetNatureOptions:(_v||[]).map(item=>({...item,selected:target.indexOf(item.id)>=0})),
ruleScorerIdentities:(_1g||[]).filter(item=>(item.natureIds||[]).some(id=>_1f.indexOf(id)>=0)),
ruleTargetIdentities:(_1g||[]).filter(item=>(item.natureIds||[]).some(id=>target.indexOf(id)>=0))
});
},
async toggleRuleNature(e){
const l=j.beginRequest(this,'ruleNatureSelection');
const _y=JSON.stringify(this.data.ruleForm);
const target=e.currentTarget.dataset.target==='clause';
const field=target?'clauseNatureIds':'natureIds';
const _1i=target?'clauseTargetIdentityId':'scorerIdentityId';
const _2c=target?'clauseTargetIdentity':'scorerIdentity';
const r=this.data.ruleForm[field]||[],id=e.currentTarget.dataset.id;
const W=r.indexOf(id)>=0?r.filter(u=>u!==id):r.concat(id);
const _z=(this.data.identityList||[]).find(item=>item.id===this.data.ruleForm[_1i]);
const C={['ruleForm.'+field]:W};
if(_z&& !(_z.natureIds||[]).some(u=>W.indexOf(u)>=0)){
const f=await appToast.showModal({
title:K.incompatibleSelectionTitle,
content:[K.incompatibleSelectionHelp,_z.name].join('\n')
});
if(!f.confirm|| !j.isRequestCurrent(this,l)||_y!==JSON.stringify(this.data.ruleForm))return;
C['ruleForm.'+_1i]='';C['ruleForm.'+_2c]='';
}
this.setData(C);
this.refreshRuleNatureChoices();
},
async confirmRuleNatureScope(y){
const l=j.beginRequest(this,'ruleNatureConfirmation');
const _y=JSON.stringify(this.data.ruleForm);
const f=await appToast.showModal({
title:K.legacyScopeChangeTitle,
content:K.legacyScopeChangeHelp((this.data.ruleNatureList||[]).filter(item=>y.indexOf(item.id)>=0).map(item=>item.name))
});
return f.confirm&&j.isRequestCurrent(this,l)&&_y===JSON.stringify(this.data.ruleForm);
},
async validateRuleNatures(clauses){
const d=this.data.ruleForm;
if(!validateScopes(this.data,d,clauses))return false;
if((!d.scorerSelection||d.scorerSelection==='conditions')&&d.legacyNature
&&d.natureIds&&d.natureIds.length&& !await this.confirmRuleNatureScope(d.natureIds))return false;
if((!d.scorerSelection||d.scorerSelection==='conditions')&&Array.isArray(d.natureIds)&& !d.natureIds.length){
appToast.showToast({title:K.selectNatureRequired,icon:'none'});return false;
}
return true;
},
setRuleListState(ruleList=[],selectedRuleIds=this.data.selectedRuleIds,filters=this.data.ruleFilters){
const _h=ruleList===this.data.ruleList?ruleList:(ruleList||[]).map((item)=>{
const row=buildRuleListItem(item);
return{...row,filterPairs:filterPairs(row,this.data),scorerSummary:scopeSummary(this.data,row,false),
objectRuleCountText:n.objectScopeRuleCount.replace('{count}',row.ruleCount||0)};
});
const _2d=new Set(_h.map((item)=>item.id).filter(Boolean));
const _i=(selectedRuleIds||[])
.map((item)=>String(item||'').trim())
.filter((id,index,list)=>id&&_2d.has(id)&&list.indexOf(id)===index);
const _1j=buildRuleFilterOptions(_h);
const M=normalizeRuleFilters(filters||emptyRuleFilters(),_1j);
const current=this.data.ruleFilters||emptyRuleFilters();
const _2e=current.department!==M.department||current.identity!==M.identity;
const selectedRuleIdMap=createSelectedRuleIdMap(_i);
const _2f=markSelectedRules(_h,_i);
const ruleListView=markSelectedRules(filterRuleList(_h,M),_i);
const visibleRuleAllSelected=ruleListView.length>0
&&ruleListView.every((item)=>selectedRuleIdMap[String(item.id||'')]);

this.setData({

...(_2e?{ruleCategoryScrollTop:this.data.ruleCategoryScrollTop?0:0.1}:{}),
ruleList:_2f,
ruleListView,
selectedRuleIds:_i,
selectedRuleIdMap,
visibleRuleAllSelected,
ruleFilters:M,
ruleFiltersActive:M.department!==g.copy_31d4595959||M.identity!==g.copy_31d4595959,
ruleFilterOptions:_1j
});
},

async loadRuleList(options={}){
const l=j.beginRequest(this,'ruleList');
const activityId=this.data.currentActivityId;
this.setData({rulesLoadedFor:''});
const _10= !!options.silent;

if(!_10||this._visibleRuleLoad)this._visibleRuleLoad=l;
if(!_10)this.setLoading('rules',true);
try{
if(!this.data.currentActivityId){
this.setRuleListState([],[],emptyRuleFilters());
return;
}

const f=await this.callCloud('listRateRules',{
activityId:this.data.currentActivityId
});
if(!j.isRequestCurrent(this,l)||this.data.currentActivityId!==activityId)return;
if(!f||(f.status&&f.status!=='success')|| !Array.isArray(f.rules)){
throw createResultError(f,g.copy_58d149dfbb);
}
if(!includesSavedRules(f.rules,options.expectedIds))return false;
const R=f.configurationCandidates||{};
const E=p(R.departments);
const _2g=new Map(E.map(item=>[item.id,item.name]));
const groups=p(R.workGroups).map(row=>({...row,departmentName:_2g.get(row.departmentId)||row.departmentName||''}));
const _1k=groupLabels(groups,_0.groupWithDepartment);
groups.forEach((row,index)=>{if(_1k[index]!==row.name)row.groupLabel=_1k[index];});
const _2h=new Map(groups.map(row=>[row.id,row]));
const _2i=p(R.objects).map(row=>{
const _j=row.sourceType==='hr.workGroups'&&_2h.get(row.sourceId);
return _j&&_j.departmentName
?{...row,departmentId:_j.departmentId,departmentName:_j.departmentName}:row;
});
const _1l=f.activityUnknownRatioPolicy;
this.setData({
rulesLoadedFor:activityId,ruleWorkGroups:groups,
departmentList:E,identityList:R.identities||[],
ruleTemplateList:R.templates||[],
ruleNatureList:(f.configurationCandidates||{}).assignmentNatures||[],
ruleObjects:_2i,
ruleAssignments:(f.configurationCandidates||{}).assignments||[],
ruleActivityUnknownRatioMaxPercent:_1l
?String(_1l.maxPercent)
:''
});
this.refreshRuleNatureChoices();
this.setRuleListState(f.rules,this.data.selectedRuleIds,this.data.ruleFilters);
return true;
}catch(error){
if(!j.isRequestCurrent(this,l)||(error&&error.silent))return;
if(!_10){
appToast.showToast({
title:g.copy_58d149dfbb,
icon:'none'
});
}
return false;
}finally{
if(this._visibleRuleLoad===l){
this._visibleRuleLoad=null;
this.setLoading('rules',false);
}
}
},


async reloadRuleListWithRetry(current,expectedIds){
for(const delay of[0,200,500]){
if(delay)await this.wait(delay);
if(!current())return null;
const F=await this.loadRuleList({silent:true,expectedIds});
if(!current())return null;
if(F===true)return true;
if(F==null&&this.data.rulesLoadedFor===this.data.currentActivityId
&&includesSavedRules(this.data.ruleList,expectedIds))return true;
}
return false;
},

upsertRuleListItem(v){
const item=buildRuleListItem(v);
if(!item.id&&(!item.scorerDepartment|| !item.scorerIdentity)){
return;
}

const selectedRuleIds=this.data.selectedRuleIds||[];
const X=[...(this.data.ruleList||[])];
const index=X.findIndex((current)=>(
(item.id&&String(current.id||'')===item.id)
||(!item.id&&item.scorerDepartment&&item.scorerIdentity&&
String(current.scorerDepartment||'')===item.scorerDepartment
&&String(current.scorerIdentity||'')===item.scorerIdentity
)
));
if(index>=0){
X[index]={
...X[index],
...item
};
}else{
X.push(item);
}

X.sort((a,b)=>{
if(a.scorerDepartment!==b.scorerDepartment){
return String(a.scorerDepartment||'').localeCompare(String(b.scorerDepartment||''),'zh-CN');
}
return String(a.scorerIdentity||'').localeCompare(String(b.scorerIdentity||''),'zh-CN');
});

this.setRuleListState(X,selectedRuleIds,this.data.ruleFilters);
},

async reloadRuleListAfterSave(N,current=()=>true){
if(!current())return null;

j.beginRequest(this,'ruleList');
this.upsertRuleListItem(N);
const _11=String((N&&N.id)||'').trim();
const _1m=String((N&&N.scorerDepartment)||'').trim();
const _1n=String((N&&N.scorerIdentity)||'').trim();
const _1o=[120,300,600];
for(let i=0;i<_1o.length;i+=1){
await this.wait(_1o[i]);
if(!current())return null;
const F=await this.loadRuleList({silent:true});
if(!current())return null;

if(F!==true)continue;
const _1p=(this.data.ruleList||[]).find((item)=>(
(_11&&String(item.id||'')===_11)
||(!_11&&_1m&&_1n&&
String(item.scorerDepartment||'')===_1m
&&String(item.scorerIdentity||'')===_1n
)
));
if(_1p&&(_1p.clauses||[]).length)return true;
}
if(!current())return null;
this.upsertRuleListItem(N);
return false;
},

onRuleFieldInput(e){
const{field}=e.currentTarget.dataset;
const u=e.detail.value.trim();
this.setData({
ruleForm:{
...this.data.ruleForm,
[field]:u
}
});
},

onUnknownRatioRuleEditorUpdate(e){
if(this.data.loadingMap.saveRule)return;
const G=e.detail||{};
if(G.field==='clauseAll'){
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseUnknownRatioMaxPercent:String(G.value||'').trim()
}
});
return;
}
if(G.field==='scorerTotal'){
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerUnknownRatioMaxPercent:String(G.value||'').trim()
}
});
return;
}
if(G.field==='activityTotal'){
this.setData({
ruleActivityUnknownRatioMaxPercent:String(G.value||'').trim()
});
return;
}
if(G.field==='policies'&&Array.isArray(G.value)){
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseUnknownRatioSubsetPolicies:G.value
}
});
}
},

onClauseScopeChange(e){
const t=this.data.scopeOptions[Number(e.detail.value)];
const d=this.data.ruleForm;
if(!t||displayClauseScope(d)===t.value)return;
this.setData({
'ruleForm.clauseScope':t.value,
'ruleForm.clauseScopeLabel':t.label,
'ruleForm.clauseTargetCriteria':d.clauseScope==='assignments'
?d.clauseTargetCriteria||emptyRuleForm(true).clauseTargetCriteria:targetCriteria(d),
'ruleForm.clauseTargetIdentityId':'','ruleForm.clauseTargetIdentity':'',
'ruleForm.clauseNatureIds':null
});
this.refreshRuleNatureChoices();
},

openScorerTaskPage(){
if(!this.data.currentActivityId){
appToast.showToast({
title:g.copy_4e36c10a9e,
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

onTemplateModeChange(_2j){
const mode=_2j.currentTarget.dataset.mode;
if(!['subjective','objective'].includes(mode)||this.data.loadingMap.saveRule||this.data.loadingMap.batchSaveRules)return;
if(!canChangeRule(this,this.data.ruleForm.id?'update':'create'))return m('forbidden');
this.setData({'ruleForm.clauseTemplateMode':mode});
},

onCalculationMethodChange(e){
const _2k=['weighted_average','trim_extremes'];
const _2l=_2k[e.detail.value];
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseCalculationMethod:_2l
}
});
},

resetRuleClauseDraft(clauses,_2m){
const _1q=this.data.currentActivityTargetKind==='object';
this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,...emptyTemplateDraft(),clauses,
clauseNatureIds:null,clauseTargetCriteria:emptyRuleForm(true).clauseTargetCriteria,
clauseTargetAssignmentIds:[],clauseObjectIds:[],clauseGroupNames:[],
clauseScope:_1q?'all_objects':'criteria',
clauseScopeLabel:_1q?n.allObjects:h.conditions,
clauseTargetIdentityId:'',clauseTargetIdentity:'',clauseRequireAllComplete:false,
clauseUnknownRatioMaxPercent:'',clauseUnknownRatioSubsetPolicies:[],
clauseEditingIndex:-1,clauseTemplateConfigs:[],
isRuleClauseEditorVisible:_2m,isTemplateConfigEditorVisible:false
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
const _1r=this.data.departmentList[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerDepartmentId:_1r.id||'',
scorerDepartment:_1r.name||''
}
});
},

onRuleScorerIdentityChange(e){
const index=Number(e.detail.value);
const _2=this.data.ruleScorerIdentities[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
scorerIdentityId:_2.id||'',
scorerIdentity:_2.name||''
}
});
},

onRuleTargetIdentityChange(e){
const index=Number(e.detail.value);
const _2=this.data.ruleTargetIdentities[index]||{};
this.setData({
ruleForm:{
...this.data.ruleForm,
clauseTargetIdentityId:_2.id||'',
clauseTargetIdentity:_2.name||''
}
});
},

onRuleFilterChange(e){
const{field}=e.currentTarget.dataset;
const _2n=field==='identity'?'identities':'departments';
const options=(this.data.ruleFilterOptions||{})[_2n]||[g.copy_31d4595959];
const u=options[Number(e.detail.value)]||g.copy_31d4595959;
const M={
...(this.data.ruleFilters||emptyRuleFilters()),
[field]:u
};
this.setRuleListState(this.data.ruleList,this.data.selectedRuleIds,M);
},

resetRuleFilters(){
this.setRuleListState(this.data.ruleList,this.data.selectedRuleIds,emptyRuleFilters());
},

toggleRuleSelection(e){
const{id}=e.currentTarget.dataset;
const O=String(id||'').trim();
if(!O|| !requireRuleSelection(this))return;
if(!this.data.ruleListView.some(row=>String(row.id)===O))return m('changed');

const selectedRuleIds=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
if(selectedRuleIds.has(O)){
selectedRuleIds.delete(O);
}else{
selectedRuleIds.add(O);
}

const _2o=[...selectedRuleIds];
this.setRuleListState(this.data.ruleList,_2o,this.data.ruleFilters);
},

toggleSelectAllRules(){
if(!requireRuleSelection(this))return;
const Y=(this.data.ruleListView||[]).map((item)=>item.id).filter(Boolean);
if(!Y.length){
return;
}

const H=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
const _2p=Y.every((id)=>H.has(String(id)));
Y.forEach((id)=>{
if(_2p){
H.delete(String(id));
}else{
H.add(String(id));
}
});
this.setRuleListState(this.data.ruleList,[...H],this.data.ruleFilters);
},

reverseSelectVisibleRules(){
if(!requireRuleSelection(this))return;
const Y=(this.data.ruleListView||[]).map((item)=>item.id).filter(Boolean);
if(!Y.length){
return;
}

const H=new Set((this.data.selectedRuleIds||[]).map((item)=>String(item)));
Y.forEach((id)=>{
const _12=String(id);
if(H.has(_12)){
H.delete(_12);
}else{
H.add(_12);
}
});
this.setRuleListState(this.data.ruleList,[...H],this.data.ruleFilters);
},

async applyClausesToSelectedRules(){
const z=this.data.loadingMap||{};
if(z.saveRule||z.batchSaveRules||z.generateRules)return;
if(this._savingCategory&&j.isRequestCurrent(this,this._savingCategory))return;
if(!canChangeRule(this,'update'))return m('forbidden');
const _13=(this.data.ruleList||[]).filter((item)=>(this.data.selectedRuleIds||[]).includes(item.id));
const S=buildRuleClausesForBatchApply(this.data.ruleForm);
const clauses=S.clauses||[];
if(!validateScopes(this.data,null,clauses)
||_13.some(v=> !validateScopes(this.data,v,[])))return;
const Z=(this.data.activityList||[]).find((item)=>item.id===this.data.currentActivityId);

if(!this.data.currentActivityId|| !Z){
appToast.showToast({
title:g.copy_4e36c10a9e,
icon:'none'
});
return;
}

if(!_13.length){
appToast.showToast({
title:g.copy_78e3986a7f,
icon:'none'
});
return;
}

if(!S.ok){
appToast.showToast({
title:S.message||g.copy_30a324d851,
icon:'none'
});
return;
}
const l=j.beginRequest(this,'batchSaveRules');
this._savingBatch=l;
const activityId=Z.id;
const current=()=>this.data.currentActivityId===activityId&&j.isRequestCurrent(this,l);
let _3=false;
this.setLoading('batchSaveRules',true);
appToast.showLoading({title:g.copy_20c9187fe4,mask:true});
try{
const _2q=B.hasSubjectiveRuleClause(clauses);
const rules=_13.map((v)=>({
id:v.id,
...scorerFields(v),
activityId,
activityName:Z.name||'',
scorerUnknownRatioPolicy:_2q?v.scorerUnknownRatioPolicy||null:null,
allowSelfAssessment:v.allowSelfAssessment!==false,
clauses,
mode:'replace'
}));
const f=await this.callRuleSaveWithRescore('batchSaveRateRules',{rules});
if(!current()||f===null)return;
if(!f|| !f.status)return m('unknown');
if(f.status!=='success'){
return appToast.showToast({title:f.message||g.copy_78ad9dc82c,icon:'none'});
}
const ids=new Set(rules.map(v=>v.id));
if(f.count!==rules.length|| !Array.isArray(f.ids)||f.ids.length!==rules.length
|| !f.ids.every(id=>ids.delete(id)))return m('unknown');
_3=true;
const F=await this.reloadRuleListWithRetry(current,f.ids);
if(!current())return;
if(F!==true)return appToast.showModal({content:_9.saveRefreshFailed,showCancel:false});
appToast.showToast({title:g.copy_3bf6e80d99,icon:'success'});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_3)return appToast.showModal({content:_9.saveRefreshFailed,showCancel:false});
m('unknown');
}finally{
if(this._savingBatch===l){
this._savingBatch=null;
appToast.hideLoading();
this.setLoading('batchSaveRules',false);
}
}
},

onRuleTemplateChange(e){
const index=Number(e.detail.value);
const _14=this.data.ruleTemplateList[index];
if(!_14){
return;
}

this.setData({
ruleForm:{
...this.data.ruleForm,
clauseTemplateId:_14.id,
clauseTemplateName:_14.name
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
title:g.copy_0752b95158,
icon:'none'
});
return;
}

const T=Number(clauseTemplateWeight);
if(!Number.isFinite(T)||T<=0){
appToast.showToast({
title:n.templateWeightToast,
icon:'none'
});
return;
}

const _15=clauseTemplateConfigEditingIndex>=0&&clauseTemplateConfigs[clauseTemplateConfigEditingIndex]
?Number(clauseTemplateConfigs[clauseTemplateConfigEditingIndex].sortOrder)||(clauseTemplateConfigEditingIndex+1)
:clauseTemplateConfigs.length+1;

const U={
templateId:clauseTemplateId,
templateName:clauseTemplateName,
weight:String(T),
sortOrder:String(_15),
...B.templateDraftFields(this.data.ruleForm)
};

const _4=clauseTemplateConfigs.some((item,index)=>(
index!==clauseTemplateConfigEditingIndex&&
item.templateId===U.templateId
));

if(_4){
appToast.showToast({
title:g.copy_6a36edd369,
icon:'none'
});
return;
}

const D=[...clauseTemplateConfigs];
if(clauseTemplateConfigEditingIndex>=0&&D[clauseTemplateConfigEditingIndex]){
D[clauseTemplateConfigEditingIndex]=U;
}else{
D.push(U);
}

D.sort((a,b)=>Number(a.sortOrder)-Number(b.sortOrder));
const _5=refreshTemplateConfigSortOrder(D);

this.setData({
ruleForm:{
...this.data.ruleForm,
...B.templatePolicyPatch(this.data.ruleForm,_5),
clauseTemplateConfigs:_5,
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
const I=this.data.ruleForm.clauseTemplateConfigs[index];
if(!I){
return;
}

this.setData({
clauseTemplateInlineEditIndex:index,
ruleForm:{
...this.data.ruleForm,
clauseTemplateId:I.templateId||'',
clauseTemplateMode:I.mode==='objective'?'objective':'subjective',
clauseTemplateName:I.templateName||'',
clauseTemplateWeight:String(I.weight||'1'),
clauseTemplateOrder:String(I.sortOrder||''),
clauseCalculationMethod:I.calculationMethod||'weighted_average',
clauseTrimHighCount:Number(I.trimHighCount||0),
clauseTrimLowCount:Number(I.trimLowCount||0),
clauseTemplateConfigEditingIndex:index
}
});
revealInlineTemplateEditor(this);
},


buildClauseTemplateListPatch(W){
const d=this.data.ruleForm;
const w=d.clauseTemplateConfigs;
const _k=w[d.clauseTemplateConfigEditingIndex];
const index=_k?W.indexOf(_k):-1;
const _2r= !_k&&this.data.clauseTemplateInlineEditIndex===w.length;
return{
clauseTemplateInlineEditIndex:_2r?W.length:index,
ruleForm:{
...d,
...(_k&&index<0?emptyTemplateDraft():{}),
clauseTemplateConfigs:refreshTemplateConfigSortOrder(W),
clauseTemplateConfigEditingIndex:index,
clauseTemplateOrder:index<0?'':String(index+1)
}
};
},

removeClauseTemplateConfig(e){
const index=Number(e.currentTarget.dataset.index);
const w=this.data.ruleForm.clauseTemplateConfigs;
if(!w[index])return;
const C=this.buildClauseTemplateListPatch(w.filter((_,i)=>i!==index));
Object.assign(C.ruleForm,B.templatePolicyPatch(this.data.ruleForm,C.ruleForm.clauseTemplateConfigs));
this.setData(C);
},

moveClauseTemplateConfigUp(e){
const index=Number(e.currentTarget.dataset.index);
const w=this.data.ruleForm.clauseTemplateConfigs;
if(!w[index]||index<=0)return;
this.setData(this.buildClauseTemplateListPatch(moveItem(w,index,index-1)));
},

moveClauseTemplateConfigDown(e){
const index=Number(e.currentTarget.dataset.index);
const w=this.data.ruleForm.clauseTemplateConfigs;
if(!w[index]||index>=w.length-1)return;
this.setData(this.buildClauseTemplateListPatch(moveItem(w,index,index+1)));
},

saveClauseTemplateConfigInline(){
const{
clauseTemplateId,
clauseTemplateName,
clauseTemplateWeight,
clauseTemplateConfigs
}=this.data.ruleForm;
const _6=this.data.clauseTemplateInlineEditIndex;

if(!clauseTemplateId){
appToast.showToast({title:g.copy_0752b95158,icon:'none'});
return;
}

const T=Number(clauseTemplateWeight);
if(!Number.isFinite(T)||T<=0){
appToast.showToast({title:n.templateWeightToast,icon:'none'});
return;
}

const _1s=_6>=clauseTemplateConfigs.length;
const _15=_1s
?clauseTemplateConfigs.length+1
:Number(clauseTemplateConfigs[_6].sortOrder)||(_6+1);

const U={
templateId:clauseTemplateId,
templateName:clauseTemplateName,
weight:String(T),
sortOrder:String(_15),
...B.templateDraftFields(this.data.ruleForm)
};

const _4=clauseTemplateConfigs.some((item,idx)=>(
idx!==_6&&item.templateId===U.templateId
));

if(_4){
appToast.showToast({title:g.copy_6a36edd369,icon:'none'});
return;
}

const D=[...clauseTemplateConfigs];
if(_1s){
D.push(U);
}else{
D[_6]=U;
}

D.sort((a,b)=>Number(a.sortOrder)-Number(b.sortOrder));
const _5=refreshTemplateConfigSortOrder(D);

this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,
...B.templatePolicyPatch(this.data.ruleForm,_5),
clauseTemplateConfigs:_5,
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
if(clauseScope==='specific_objects'&&!(this.data.ruleForm.clauseObjectIds||[]).length){appToast.showToast({title:n.objectsRequired,icon:'none'});return;}
if(clauseScope==='object_groups'&&!(this.data.ruleForm.clauseGroupNames||[]).length){appToast.showToast({title:n.objectGroupsRequired,icon:'none'});return;}
if(!clauseTemplateConfigs.length&& !this.data.ruleForm.clauseTemplateId){
appToast.showToast({title:g.copy_0752b95158,icon:'none'});
return;
}
const _l=buildRuleClausesForSave({...this.data.ruleForm,clauses:[],clauseEditingIndex:-1});
if(!_l.ok|| !_l.clauses.length){
appToast.showToast({title:_l.message||g.copy_0752b95158,icon:'none'});
return;
}
const A=_l.clauses[0];
if(!validateScopes(this.data,null,[A]))return;

const _4=clauses.some((item,index)=>(
index!==clauseEditingIndex&&
item.scopeType===A.scopeType&&
JSON.stringify(item.targetCriteria)===JSON.stringify(A.targetCriteria)&&
JSON.stringify(item.targetAssignmentIds)===JSON.stringify(A.targetAssignmentIds)&&
JSON.stringify(item.natureIds)===JSON.stringify(A.natureIds)&&
item.targetIdentityId===A.targetIdentityId&&
JSON.stringify(item.objectIds||[])===JSON.stringify(A.objectIds)&&JSON.stringify(item.groupNames||[])===JSON.stringify(A.groupNames)&&
JSON.stringify(item.templateConfigs||[])===JSON.stringify(A.templateConfigs)
));

if(_4){
appToast.showToast({
title:g.copy_7aed7111ba,
icon:'none'
});
return;
}

const _m=[...clauses];
if(clauseEditingIndex>=0&&_m[clauseEditingIndex]){
_m[clauseEditingIndex]=A;
}else{
_m.push(A);
}

this.resetRuleClauseDraft(_m,false);
},

removeRuleClause(e){
const index=Number(e.currentTarget.dataset.index);
const d=this.data.ruleForm;
if(!d.clauses[index])return;
const clauses=d.clauses.filter((_,i)=>i!==index);
if(d.clauseEditingIndex===index)return this.resetRuleClauseDraft(clauses,false);
const _2s=d.clauseEditingIndex>index?d.clauseEditingIndex-1:d.clauseEditingIndex;
this.setData({ruleForm:{...d,clauses,clauseEditingIndex:_2s}});
this.refreshRuleNatureChoices();
},

editRuleClause(e){
const index=Number(e.currentTarget.dataset.index);
const x=this.data.ruleForm.clauses[index];
if(!x){
return;
}
const _1t=normalizeClauseForEdit(x);
const _1u=_1t.unknownRatioPolicies||[];
const _1v=_1u.find(J=>J.scopeType==='clause_all');

this.setData({
clauseTemplateInlineEditIndex:-1,
ruleForm:{
...this.data.ruleForm,
clauseTargetCriteria:x.targetCriteria||emptyRuleForm(true).clauseTargetCriteria,
clauseTargetAssignmentIds:(x.targetAssignmentIds||[]).slice(),
clauseScope:x.scopeType||RULE_SCOPE_OPTIONS[0].value,
clauseNatureIds:x.natureIds||null,clauseObjectIds:(x.objectIds||[]).slice(),clauseGroupNames:(x.groupNames||[]).slice(),
clauseScopeLabel:getScopeLabel(x.scopeType),
clauseTargetIdentityId:x.targetIdentityId||'',
clauseTargetIdentity:x.targetIdentity||'',
clauseRequireAllComplete:x.requireAllComplete===true,
clauseUnknownRatioMaxPercent:_1v?String(_1v.maxPercent):'',
clauseUnknownRatioSubsetPolicies:_1u
.filter(J=>J.scopeType==='clause_templates')
.map(J=>({
maxPercent:String(J.maxPercent),
templateIds:(J.templateIds||[]).slice()
})),
clauseTemplateId:'',
clauseTemplateMode:'subjective',
clauseTemplateName:'',
clauseTemplateWeight:'1',
clauseTemplateOrder:'',
clauseTemplateConfigEditingIndex:-1,
clauseTemplateConfigs:refreshTemplateConfigSortOrder(_1t.templateConfigs),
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
if(!canChangeRule(this,'update'))return m('forbidden');
this._ruleEditorVersion=(this._ruleEditorVersion||0)+1;
const{id,index}=e.currentTarget.dataset;
const O=String(id||'').trim();
const target=O
?(this.data.ruleList||[]).find((item)=>String(item.id||'')===O)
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
clauseScopeLabel:this.data.currentActivityTargetKind==='object'?n.allObjects:h.conditions,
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

async callRuleSaveWithRescore(name,l){
const _2t=j.beginRequest(this,'ruleSave');
const activityId=this.data.currentActivityId;
const current=()=>this.data.currentActivityId===activityId&&j.isRequestCurrent(this,_2t);
const _t=name==='batchSaveRateRules'||l.id?'update':'create';
let _7=l;
while(true){
const f=await this.callCloud(name,_7);
if(!current())return null;
if(!f)return undefined;
if(f.status!=='rescore_required'){
if(f.status==='success')notifyRuleChange(this);
return f;
}
appToast.hideLoading();
const _1w=f.impact||{};
const _2u=await new Promise((_1x)=>{
appToast.showModal({
title:n.rescoreRequiredTitle,
content:n.rescoreRequiredBody(_1w),
confirmText:n.rescoreRequiredConfirm,
cancelText:ruleCommon.actions.cancel,
success:(_2v)=>_1x(!!_2v.confirm),
fail:()=>_1x(false)
});
});
if(!_2u|| !current())return null;
if(!canChangeRule(this,_t)){
m('forbidden');
return null;
}
_7={
...l,
confirmRescore:true,
rescoreToken:_1w.rescoreToken
};
}
},

async saveRuleCategory(){
if(!canChangeRule(this,this.data.ruleForm.id?'update':'create'))return m('forbidden');
const z=this.data.loadingMap||{};
if(z.saveRule||z.batchSaveRules||z.generateRules||this.data.ruleScorerPicker||this.data.ruleObjectPicker)return;
if(this._savingCategory&&j.isRequestCurrent(this,this._savingCategory))return;


const l=j.beginRequest(this,'saveRuleCategory');
this._savingCategory=l;
const activityId=this.data.currentActivityId;
const _2w=JSON.stringify(this.data.ruleForm);
const _1y=this._ruleEditorVersion;
const current=()=>this.data.currentActivityId===activityId&&j.isRequestCurrent(this,l);
const sameDraft=()=>this._ruleEditorVersion===_1y&&JSON.stringify(this.data.ruleForm)===_2w;
let _16=false;
let _3=false;
try{
const{id,scorerDepartmentId,scorerIdentityId}=this.data.ruleForm;
const S=buildRuleClausesForSave(this.data.ruleForm);
const clauses=S.clauses||[];
if(!await this.validateRuleNatures(clauses)|| !current())return;
if(!sameDraft())return m('changed');
const Z=(this.data.activityList||[]).find((item)=>item.id===this.data.currentActivityId);
if(!this.data.currentActivityId|| !Z){
appToast.showToast({
title:g.copy_4e36c10a9e,
icon:'none'
});
return;
}

if((!this.data.ruleForm.scorerSelection||this.data.ruleForm.scorerSelection==='conditions')&&(!scorerDepartmentId|| !scorerIdentityId)){
appToast.showToast({
title:g.copy_f6ace868f2,
icon:'none'
});
return;
}

if(!S.ok){
appToast.showToast({
title:S.message||g.copy_b9e48da987,
icon:'none'
});
return;
}
const _17=buildScorerUnknownRatioPolicy(
this.data.ruleForm.scorerUnknownRatioMaxPercent,clauses);
if(!_17.ok){
appToast.showToast({title:_17.message,icon:'none'});
return;
}
if(!canChangeRule(this,id?'update':'create'))return m('forbidden');
const _7={
id,
...scorerFields(this.data.ruleForm),
activityId,
activityName:Z.name||'',
allowSelfAssessment:this.data.ruleForm.allowSelfAssessment,
scorerUnknownRatioPolicy:_17.policy,
clauses
};
this.setLoading('saveRule',true);
_16=true;
const f=await this.callRuleSaveWithRescore('saveRateRule',_7);
if(!current()||f===null)return;
if(!f|| !f.status)return m('unknown');
if(f.status!=='success'){
return appToast.showToast({title:f.message||g.copy_215e3c57da,icon:'none'});
}
_3=true;
const _18=f.rule||{..._7,id:f.id||id};
let _19;
try{
_19=await this.reloadRuleListAfterSave(_18,current);
}catch(error){
_19=false;
}
if(!current())return;

if(sameDraft()&& !this.data.ruleObjectPicker&& !this.data.ruleScorerPicker){
this.setData({clauseTemplateInlineEditIndex:-1,ruleForm:emptyRuleForm(true)});
this.refreshRuleNatureChoices();
}else if(!id&&_18.id&&_1y===this._ruleEditorVersion&& !this.data.ruleForm.id){

this.setData({'ruleForm.id':_18.id});
}
if(_19===false)return appToast.showModal({content:_9.saveRefreshFailed,showCancel:false});
appToast.showToast({title:g.copy_d2758f01a6,icon:'success'});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_3)return appToast.showModal({content:_9.saveRefreshFailed,showCancel:false});
m(_16?'unknown':'changed');
}finally{
if(this._savingCategory===l){
this._savingCategory=null;

if(_16)this.setLoading('saveRule',false);
}
}
},

async saveActivityUnknownRatioPolicy(){
if(this.data.loadingMap.saveActivityUnknownRatioPolicy)return;
if(!canChangeRule(this,'update')&& !canChangeRule(this,'create'))return m('forbidden');
if(!this.data.currentActivityId)return m('changed');
const _n=buildScorerUnknownRatioPolicy(this.data.ruleActivityUnknownRatioMaxPercent);
if(!_n.ok){
appToast.showToast({title:_n.message,icon:'none'});
return;
}
this.setLoading('saveActivityUnknownRatioPolicy',true);
try{
const f=await this.callCloud('saveActivityUnknownRatioPolicy',{
activityId:this.data.currentActivityId,
maxPercent:_n.policy?_n.policy.maxPercent:null
});
if(f.status!=='success'){
appToast.showToast({title:f.message||g.copy_215e3c57da,icon:'none'});
return;
}
const J=f.policy||null;
this.setData({
ruleActivityUnknownRatioMaxPercent:J?String(J.maxPercent):''
});
if(typeof this.invalidateScoreResultsCache==='function'){
this.invalidateScoreResultsCache();
}
appToast.showToast({title:g.copy_d2758f01a6,icon:'success'});
}catch(error){
appToast.showToast({title:g.copy_215e3c57da,icon:'none'});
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
if(!canChangeRule(this,'create'))return m('forbidden');
const z=this.data.loadingMap||{};
if(z.saveRule||z.batchSaveRules||z.generateRules)return;
const activityId=this.data.currentActivityId;
if(!activityId)return appToast.showToast({title:g.copy_4e36c10a9e,icon:'none'});
const l=j.beginRequest(this,'generateRules');
const current=()=>j.isRequestCurrent(this,l)&&this.data.currentActivityId===activityId;
this.setLoading('generateRules',true);
appToast.showLoading({title:g.copy_bb6f1ef281,mask:true});
let _8='';
try{
const f=await this.callCloud('generateRateTargetRules',{activityId});
if(!current())return;
if(!f||f.status!=='success'){
if(!f|| !f.status)return m('unknown');
return appToast.showModal({content:f.message||g.copy_9662ceba48,showCancel:false});
}
_8=f.createdCount==null?g.copy_7ca6a5ec8a
:localeFormat(g.copy_2143a01760,[f.createdCount]);
notifyRuleChange(this);
const F=await this.reloadRuleListWithRetry(current);
if(!current()||F==null)return;
if(F)appToast.showToast({title:_8,icon:'success'});
else appToast.showModal({title:_8,content:g.copy_58d149dfbb,showCancel:false});
}catch(error){
if(!current()||(error&&error.silent))return;
if(_8)appToast.showModal({title:_8,content:g.copy_58d149dfbb,showCancel:false});
else m('unknown');
}finally{
if(j.isRequestCurrent(this,l)){
appToast.hideLoading();
this.setLoading('generateRules',false);
}
}
},

async saveRule(){
return this.saveRuleCategory();
},

deleteRule(e){
if(!canChangeRule(this,'delete'))return m('forbidden');
const{id}=e.currentTarget.dataset;
const l=j.beginRequest(this,'deleteRuleConfirmation');
const row=(this.data.ruleList||[]).find(v=>v.id===id);
appToast.showModal({
title:g.copy_492761e445,
content:[row&&scopeConfirmation(row.scorerSummary),g.copy_06219d4706].filter(Boolean).join('\n'),
success:async(res)=>{
if(!res.confirm|| !j.isRequestCurrent(this,l))return;
if(!canChangeRule(this,'delete'))return m('forbidden');
try{
const _o=await this.callCloud('deleteRateRule',{id});
if(!j.isRequestCurrent(this,l))return;
if(!_o||_o.status!=='success'){
appToast.showToast({title:_o&&_o.message||g.copy_076bb5d383,icon:'none'});
return;
}
notifyRuleChange(this);
await this.loadRuleList();
appToast.showToast({
title:g.copy_5398fec054,
icon:'success'
});
}catch(error){
appToast.showToast({
title:g.copy_076bb5d383,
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
