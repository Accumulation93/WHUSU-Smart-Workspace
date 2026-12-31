'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const utils=require('../../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
function harness(file){
 const filename=path.resolve(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/modules',file+'.js');
 let current=true;const writes=[],reads=[];const context={module:{exports:{}},Behavior:value=>value,wx:{showToast(){},showModal:async()=>({confirm:true}),showLoading(){},hideLoading(){}},require(name){
   if (name.endsWith('/appToast')) return context.wx;
   if (name.endsWith('/actionFeedback')) return require('../../miniprogram/utils/actionFeedback');
   if(name.endsWith('/scoringExtension'))return require('../../shared/locales/zh-CN/scoringExtension');if(name.endsWith('/orgSession'))return {beginRequest:()=>({}),isRequestCurrent:()=>current,invalidateRequests(){}};return require(path.resolve(path.dirname(filename),name));}};
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),context,{filename});
 const page={...context.module.exports.methods,data:{...JSON.parse(JSON.stringify(context.module.exports.data)),loadingMap:{},activityForm:utils.emptyActivityForm(),ruleForm:utils.emptyRuleForm(),activityList:[{id:'a',name:'Activity',targetKind:'object'}],currentActivityId:'a',currentActivityTargetKind:'object',ruleNatureList:[],identityList:[],ruleAssignments:[],ruleObjects:[],ruleList:[],selectedRuleIds:[],ruleFilters:utils.emptyRuleFilters()},setData(patch){for(const [key,value] of Object.entries(patch)){const parts=key.replace(/\[(\d+)\]/g,'.$1').split('.');let target=this.data;for(const part of parts.slice(0,-1)){if(!target[part])target[part]={};target=target[part];}target[parts.at(-1)]=value;}},setLoading(key,value){this.data.loadingMap[key]=value;},async loadActivityList(){reads.push('activities');},async reloadRuleListAfterSave(row){reads.push(structuredClone(row));},async callCloud(name,body){writes.push({name,body:structuredClone(body)});return {status:'success',rule:body};}};
 return {page,writes,reads,context,invalidate(){current=false;}};
}
const config={templateId:'t',templateName:'Template',weight:'1',sortOrder:'1',calculationMethod:'weighted_average',trimHighCount:0,trimLowCount:0};
test('activity saves object source, visibility without any coordinates in one request then rereads',async()=>{
 const h=harness('activityBehavior');Object.assign(h.page.data.activityForm,{name:'Object activity',targetKind:'object',objects:[{name:'Venue',sourceType:'venue.resources',sourceId:'v',groupName:'Group',description:''}],visibility:{mode:'specified',assignmentIds:['assignment']},locationPolicy:{enabled:true,latitude:30.5,longitude:114.3,radiusMeters:200}});
 await h.page.saveActivity();assert.equal(h.writes.length,1);const payload=h.writes[0].body;assert.equal(h.writes[0].name,'saveScoreActivity');assert.equal(payload.objects[0].sourceId,'v');assert.deepEqual(payload.visibility.assignmentIds,['assignment']);assert.deepEqual(payload.locationPolicy,{enabled:false});assert.deepEqual(h.reads,['activities']);assert.equal(h.page.data.activityForm.targetKind,'person');
});
test('object rule uses assignment IDs and object IDs without requiring target identities',async()=>{
 const h=harness('ruleBehavior');Object.assign(h.page.data.ruleForm,{scorerSelection:'assignments',scorerAssignmentIds:['assignment'],clauses:[{scopeType:'specific_objects',objectIds:['o1'],groupNames:[],natureIds:null,targetIdentityId:'',targetIdentity:'',requireAllComplete:false,templateConfigs:[config]}]});
 await h.page.saveRuleCategory();assert.equal(h.writes.length,1);const payload=h.writes[0].body;assert.equal(payload.scorerSelection,'assignments');assert.deepEqual(payload.scorerAssignmentIds,['assignment']);assert.equal(payload.natureIds,null);assert.deepEqual(Array.from(payload.clauses[0].objectIds),['o1']);assert.equal(h.reads.length,1);
});
test('object rule clause keeps object/group selection through editor and rejects empty scope',()=>{
 const h=harness('ruleBehavior');h.page.data.ruleObjects=[{id:'o1',name:'One',groupName:'Group'}];h.page.openNewRuleClauseEditor();assert.equal(h.page.data.ruleForm.clauseScope,'all_objects');Object.assign(h.page.data.ruleForm,{clauseScope:'specific_objects',clauseObjectIds:[],clauseTemplateConfigs:[config]});let built=utils.buildRuleClausesForSave(h.page.data.ruleForm);assert.equal(built.ok,false);h.page.data.ruleForm.clauseObjectIds=['o1'];built=utils.buildRuleClausesForSave(h.page.data.ruleForm);assert.equal(built.ok,true);assert.deepEqual(built.clauses[0].objectIds,['o1']);assert.equal(built.clauses[0].natureIds,null);h.page.data.ruleForm.clauses=built.clauses;h.page.editRuleClause({currentTarget:{dataset:{index:0}}});assert.deepEqual(Array.from(h.page.data.ruleForm.clauseObjectIds),['o1']);
});
test('cancel visibility picker preserves prior IDs; confirmed empty visibility is valid',async()=>{
 const {page}=harness('activityBehavior');
 page.data.activityForm.visibility={mode:'specified',assignmentIds:['assignment']};
 page.callCloud=async()=>({status:'success',assignments:[{assignmentId:'assignment'}]});
 await page.openActivityVisibility();
 page.closeActivityVisibility();
 page.confirmActivityVisibility({detail:{items:[]}});
 assert.deepEqual(page.data.activityForm.visibility.assignmentIds,['assignment']);
 await page.openActivityVisibility();
 page.confirmActivityVisibility({detail:{items:[]}});
 assert.deepEqual(Array.from(page.data.activityForm.visibility.assignmentIds),[]);
});
test('source pagination collects all pages and deduplicates already selected systems',async()=>{
 const h=harness('activityBehavior');h.page.onActivityKind({detail:{value:1}});h.page.data.activitySourceTypes=[{value:'venue.resources'}];h.page.data.activityForm.objects=[{name:'One',sourceType:'venue.resources',sourceId:'v1'}];let count=0;h.page.callCloud=async(name,body)=>{count++;assert.equal(name,'getScoreObjectCandidates');return {status:'success',items:[{sourceType:'venue.resources',sourceId:count===1?'v1':'v2',name:'Venue'}],hasMore:count===1,nextAfter:count===1?'next':''};};await h.page.loadActivitySourceObjects({detail:{value:0}});assert.equal(count,2);assert.equal(h.page.data.activitySourceObjects.length,2);h.page.confirmActivitySourcePicker({detail:{ids:['v1','v2']}});assert.equal(h.page.data.activityForm.objects.length,2);assert.equal(h.page.data.activityForm.objects[1].sourceId,'v2');
});
test('failed source load never opens picker or erases current objects',async()=>{
 const {page}=harness('activityBehavior');
 page.onActivityKind({detail:{value:1}});
 page.data.activitySourceTypes=[{value:'venue.resources'}];
 page.data.activityForm.objects=[{id:'saved',name:'Saved'}];
 let requested=0;
 page.callCloud=async()=>{requested++;return {status:'forbidden'};};
 await page.loadActivitySourceObjects({detail:{value:0}});
 assert.equal(requested,1);
 assert.equal(page.data.activitySourcePicker,false);
 assert.equal(page.data.activityForm.objects.length,1);
 assert.equal(page.data.activitySourceLoading,false);
});

test('activity component forwards original input datasets and saves through the existing behavior',async()=>{
 const filename=path.resolve(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/components/activityPanel/activityPanel.js');let component;
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),{Component:value=>{component=value;},require(name){
    if (name.endsWith('/operationEvents')) return require('../../miniprogram/utils/operationEvents');
   if(name.includes('/locales/zh-CN/'))return require(path.resolve(__dirname,'../../miniprogram/locales/zh-CN',name.split('/locales/zh-CN/')[1]));
   if(name.includes('/utils/hrProfileDate'))return require(path.resolve(__dirname,'../../miniprogram/utils/hrProfileDate'));
   return {};
 }},{filename});
 const h=harness('activityBehavior');let emitted;const view={triggerEvent(name,detail){assert.equal(name,'action');emitted=detail;}};
 component.methods.onActivityFieldInput.call(view,{currentTarget:{dataset:{field:'name'}},detail:{value:'New activity'}});
 h.page.onActivityPanelAction({detail:emitted});assert.equal(h.page.data.activityForm.name,'New activity');
 component.methods.saveActivity.call(view,{currentTarget:{dataset:{}},detail:{}});await h.page.onActivityPanelAction({detail:emitted});
 assert.equal(h.writes.length,1);assert.equal(h.writes[0].body.name,'New activity');assert.equal(h.reads.length,1);
 h.page.onActivityPanelAction({detail:{name:'deleteAllOrganizations',dataset:{}}});assert.equal(h.writes.length,1);
});
test('editing saved visibility resolves valid work roles without opening picker or changing IDs',async()=>{
 const h=harness('activityBehavior');h.page.data.activityList=[{id:'a',name:'Activity',visibility:{mode:'specified',assignmentIds:['valid','missing']}}];
 h.page.callCloud=async(name,body)=>{assert.equal(name,'getScoreActivityCandidates');assert.equal(body.activityId,'a');return {status:'success',assignments:[{assignmentId:'valid',name:'Known',department:'Department',identityCategory:'Member'}]};};
 await h.page.editActivity({currentTarget:{dataset:{index:0}}});assert.equal(h.page.data.activityVisiblePeople[0].name,'Known');assert.equal(h.page.data.activityVisiblePeople[0].department,'Department');assert.equal(h.page.data.activityVisiblePeople[1].assignmentId,'missing');assert.equal(h.page.data.activityVisibilityPicker,false);assert.deepEqual(Array.from(h.page.data.activityForm.visibility.assignmentIds),['valid','missing']);
});
test('failed visibility summary preserves unknown rows and saved selection',async()=>{
 const h=harness('activityBehavior');h.page.data.activityList=[{id:'a',name:'Activity',visibility:{mode:'specified',assignmentIds:['valid']}}];h.page.callCloud=async()=>{throw new Error('offline');};
 await h.page.editActivity({currentTarget:{dataset:{index:0}}});assert.equal(h.page.data.activityVisiblePeople[0].assignmentId,'valid');assert.deepEqual(Array.from(h.page.data.activityForm.visibility.assignmentIds),['valid']);assert.equal(h.page.data.activityVisibilityPicker,false);
});
test('late visibility summaries cannot overwrite another activity or a reset draft',async()=>{
 const h=harness('activityBehavior');h.page.data.activityList=[{id:'a',name:'Activity',visibility:{mode:'specified',assignmentIds:['valid']}}];let resolve;h.page.callCloud=()=>new Promise(done=>{resolve=done;});
 const pending=h.page.editActivity({currentTarget:{dataset:{index:0}}});h.page.resetActivityForm();resolve({status:'success',assignments:[{assignmentId:'valid',name:'Old result'}]});await pending;assert.equal(h.page.data.activityForm.id,'');assert.equal(h.page.data.activityVisiblePeople.length,0);assert.equal(h.page.data.activityCandidates.length,0);
 const pendingSession=h.page.editActivity({currentTarget:{dataset:{index:0}}});h.invalidate();resolve({status:'success',assignments:[{assignmentId:'valid',name:'Old session'}]});await pendingSession;assert.notEqual(h.page.data.activityVisiblePeople[0].name,'Old session');
});
test('activity and rule work role tables preserve real picker-normalized position fields',async()=>{
 const pickerModel=require('../../miniprogram/components/personnel-picker/personnelPickerModel');
 const raw={id:'assignment',assignmentId:'assignment',personId:'person',name:'Known',identity:'Member',identityCategory:'Member',department:'Department',workGroup:'Group'};
 const normalized=pickerModel.normalizeOptions([raw],'assignment');const activity=harness('activityBehavior');
 activity.page.data.activityForm.visibility={mode:'specified',assignmentIds:[]};
 activity.page.callCloud=async()=>({status:'success',assignments:[raw]});
 await activity.page.openActivityVisibility();
 activity.page.confirmActivityVisibility({detail:{items:normalized}});
 const position=activity.page.data.activityVisiblePeople[0].positions[0];assert.equal(position.identityCategory,'Member');assert.equal(position.department,'Department');assert.equal(position.workGroup,'Group');assert.deepEqual(Array.from(activity.page.data.activityForm.visibility.assignmentIds),['assignment']);
 const rule=harness('ruleBehavior');rule.page.data.ruleAssignments=[raw];rule.page.data.ruleForm.scorerAssignmentIds=['assignment','missing'];rule.page.refreshRuleNatureChoices();assert.equal(rule.page.data.ruleScorerPeople[0].positions[0].identityCategory,'Member');assert.equal(rule.page.data.ruleScorerPeople[1].positions.length,0);assert.ok(rule.page.data.ruleScorerPeople[1].positionNotice);assert.deepEqual(rule.page.data.ruleForm.scorerAssignmentIds,['assignment','missing']);
});
test('object rule summary uses approved count copy and person labels remain separate',()=>{
 const h=harness('ruleBehavior');h.page.setRuleListState([{id:'r',clauses:[{scopeType:'all_objects',templateConfigs:[config]}]}],[]);assert.equal(h.page.data.ruleList[0].objectRuleCountText,require('../../shared/locales/zh-CN/scoringExtension').objectScopeRuleCount.replace('{count}',1));
 const template=fs.readFileSync(path.resolve(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'),'utf8');assert.ok(template.includes("currentActivityTargetKind === 'object' ? scoringExtension.objectScopeTitle : localeCopy.copy_ec62916da5"));assert.ok(template.includes("currentActivityTargetKind === 'object' ? ruleCommon.actions.cancel : localeCopy.copy_6dd2900f2a"));assert.equal(template.includes('scoringExtension.objectScopeRuleCount.replace'),false);
});

test('template modes survive editing, inline save, clause save, batch apply and reload',async()=>{
 const h=harness('ruleBehavior');
 const page=h.page;
 Object.assign(page.data.ruleForm,{scorerSelection:'assignments',scorerAssignmentIds:['assignment'],clauseScope:'all_objects',
   clauseTemplateConfigs:[config],clauseUnknownRatioMaxPercent:'25'});
 page.openTemplateConfigEditor();
 assert.equal(page.data.ruleForm.clauseTemplateMode,'subjective');
 Object.assign(page.data.ruleForm,{clauseTemplateId:'other',clauseTemplateName:'Second',clauseTemplateWeight:'0.4',
   clauseCalculationMethod:'trim_extremes',clauseTrimHighCount:'1'});
 page.onTemplateModeChange({currentTarget:{dataset:{mode:'objective'}}});
 const direct=utils.buildRuleClausesForSave(page.data.ruleForm);
 assert.deepEqual(direct.clauses[0].templateConfigs.map(row=>row.mode),['subjective','objective']);
 assert.deepEqual(direct.clauses[0].unknownRatioPolicies[0].templateIds,['t']);
 page.saveClauseTemplateConfigInline();
 assert.equal(page.data.ruleForm.clauseTemplateMode,'subjective');
 assert.equal(page.data.ruleForm.clauseTemplateConfigs[1].trimHighCount,0);
 await page.addRuleClause();
 const batch=utils.buildRuleClausesForBatchApply(page.data.ruleForm);
 assert.equal(batch.clauses[0].templateConfigs[1].mode,'objective');
 await page.saveRuleCategory();
 assert.equal(h.writes[0].name,'saveRateRule');
 const saved=h.writes[0].body.clauses[0];
 assert.deepEqual(saved.templateConfigs.map(row=>row.mode),['subjective','objective']);
 assert.equal(saved.templateConfigs[1].weight,'0.4');
 assert.deepEqual(saved.unknownRatioPolicies[0].templateIds,['t']);
 const loaded=utils.normalizeClauseForEdit(h.reads[0].clauses[0]);
 page.data.ruleForm.clauseTemplateConfigs=loaded.templateConfigs;
 page.editClauseTemplateConfig({currentTarget:{dataset:{index:1}}});
 assert.equal(page.data.ruleForm.clauseTemplateMode,'objective');
 page.cancelClauseTemplateConfigInline();
 assert.equal(page.data.ruleForm.clauseTemplateMode,'subjective');
});

function confirmAfterRemovingUnavailable(options, value) {
 const file=path.resolve(__dirname,'../../miniprogram/components/personnel-picker/personnel-picker.js');
 let component;
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{
  Component(definition){component=definition;},clearTimeout,
  require(key){return key.endsWith('/dialogFocus')?{}:require(path.resolve(path.dirname(file),key));}
 },{filename:file});
 const events=[];
 const picker={
  ...component.methods,data:{...component.data,visible:true},
  properties:{options,value,selectionLevel:'assignment',multiple:true},
  setData(patch){Object.assign(this.data,patch);},
  triggerEvent(name,detail){if(name==='confirm')events.push(detail);}
 };
 picker._resetDraft();
 picker.confirmSelection();
 assert.equal(events.length,0);
 assert.equal(picker.data.hasUnavailable,true);
 assert.equal(picker.data.selectedExpanded,true);
 assert.deepEqual(Array.from(picker.data.filteredOptions,row=>row.selectionKey),['valid']);
 // 旧候选点击不能删除失效岗位。展开的已选卡使用 data-current 指明来源。
 picker.toggleOption({currentTarget:{dataset:{key:'missing'}}});
 assert.equal(picker.data.hasUnavailable,true);
 picker.toggleOption({currentTarget:{dataset:{key:'missing',current:true}}});
 picker.confirmSelection();
 assert.equal(events.length,1);
 assert.deepEqual(Array.from(events[0].items,row=>row.assignmentId),['valid']);
 return events[0];
}

for(const side of ['scorer','target']){
 test('重新打开规则岗位选择器时仍须处理已失效的岗位 '+side,()=>{
  const {page}=harness('ruleBehavior');
  const key=side==='target'?'clauseTargetAssignmentIds':'scorerAssignmentIds';
  page.data.ruleForm[key]=['valid','missing'];
  page.data.ruleAssignments=[{assignmentId:'valid',name:'A'}];
  page.refreshRuleNatureChoices();
  const event={currentTarget:{dataset:{side}}};
  page.openRuleScorerPicker(event);
  page.closeRuleScorerPicker();
  page.openRuleScorerPicker(event);
  const detail=confirmAfterRemovingUnavailable(page.data.ruleScorerOptions,page.data.ruleScorerValue);
  assert.deepEqual(Array.from(page.data.ruleForm[key]),['valid','missing']);
  page.confirmRuleScorerPicker({detail});
  assert.deepEqual(Array.from(page.data.ruleForm[key]),['valid']);
 });
}

test('重新打开活动可见范围时仍须处理已失效的岗位',async()=>{
 const {page}=harness('activityBehavior');
 page.data.activityForm.visibility={mode:'specified',assignmentIds:['valid','missing'],conditionGroups:[]};
 page.callCloud=async()=>({status:'success',assignments:[{assignmentId:'valid',name:'A'}]});
 await page.openActivityVisibility();
 page.closeActivityVisibility();
 await page.openActivityVisibility();
 const detail=confirmAfterRemovingUnavailable(page.data.activityCandidates,page.data.activityVisibilityValue);
 assert.deepEqual(Array.from(page.data.activityForm.visibility.assignmentIds),['valid','missing']);
 page.confirmActivityVisibility({detail});
 assert.deepEqual(Array.from(page.data.activityForm.visibility.assignmentIds),['valid']);
});
