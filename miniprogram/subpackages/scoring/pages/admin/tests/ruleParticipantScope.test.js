'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const utils = require('../modules/adminUtils');

test('standalone and embedded administration register the shared template components',()=>{
  const components = file => JSON.parse(fs.readFileSync(path.resolve(__dirname,file),'utf8')).usingComponents;
  const standalone = components('../../../../workspace/pages/admin/admin.json');
  const embedded = components('../adminWorkbench.json');
  assert.deepEqual(Object.keys(standalone).sort(),Object.keys(embedded).sort());
  for (const key of ['readonly-person-table','personnel-picker','unknown-ratio-rule-editor']) {
    assert.ok(standalone[key] && embedded[key]);
  }
});

function setup() {
  const filename = path.resolve(__dirname,'../modules/ruleBehavior.js');
  const writes = [], notices = [];
  const context = {module:{exports:{}},Behavior:value=>value,require(name) {
    if (name.endsWith('/orgSession')) return {beginRequest:()=>({}),isRequestCurrent:()=>true};
    if (name.endsWith('/appToast')) return {showLoading(){},hideLoading(){},showToast(o){notices.push(o.title);}};
    return require(path.resolve(path.dirname(filename),name));
  }};
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),context,{filename});
  const def = context.module.exports;
  const page = {
    ...def.methods,
    data:{
      ...JSON.parse(JSON.stringify(def.data)),loadingMap:{},currentActivityId:'a',rulesLoadedFor:'a',
      currentActivityTargetKind:'person',activityList:[{id:'a',name:'test'}],ruleForm:utils.emptyRuleForm(true),
      ruleList:[],selectedRuleIds:[],ruleFilters:utils.emptyRuleFilters(),
      ruleNatureList:[{id:'n',name:'n'}],departmentList:[{id:'d',name:'D'},{id:'e',name:'E'}],
      ruleWorkGroups:[{id:'g',name:'G',departmentId:'d'},{id:'h',name:'H',departmentId:'d'}],
      identityList:[{id:'i',name:'I',natureIds:['n']}],
      ruleAssignments:['a1','a2'].map((assignmentId,i)=>({assignmentId,personId:'p',name:'sample',
        departmentId:i?'e':'d',department:i?'E':'D',identityCategoryId:i?'j':'i',identityCategory:i?'J':'I',
        workGroupId:i?'h':'g',assignmentNature:'n'}))
    },
    setData(patch) {
      for (const [key,value] of Object.entries(patch)) {
        const fields=key.split('.');
        const field=fields.pop();
        fields.reduce((target,id)=>target[id],this.data)[field]=value;
      }
    },
    setLoading(key,value){this.data.loadingMap[key]=value;},
    async callCloud(name,body){writes.push({name,body:structuredClone(body)});return {status:'success',rule:{...body,id:'r'}};},
    async reloadRuleListAfterSave(rule){this.setRuleListState([rule],[]);},
    async loadRuleList(){return true;}
  };
  page.refreshRuleNatureChoices();
  return {page,writes,notices};
}

const event = (dataset,value) => ({currentTarget:{dataset},detail:{value}});
const template = {templateId:'t',weight:'1',sortOrder:'1',mode:'subjective'};

test('对象规则的未分组保留原始空字符串，同名组独立，取消或更换活动不会覆盖草稿', async () => {
  const {page,writes} = setup();
  const copy = require('../../../../../locales/zh-CN/scoringExtension');
  const pickerCopy = require('../../../../../locales/zh-CN/personnelPicker');
  page.data.currentActivityTargetKind = 'object';
  page.data.ruleObjects = [{id:'x',groupName:''},{id:'y',groupName:copy.noGroup},{id:'z',groupName:''}];
  page.openNewRuleClauseEditor();
  page.data.ruleForm.clauseScope = 'object_groups';
  page.openRuleObjectPicker();
  const options = page.data.ruleObjectOptions;
  assert.equal(options.length,2);
  assert.equal(options[0].name,copy.noGroup);
  assert.notEqual(options[0].id,options[1].id);
  page.confirmRuleObjectPicker({detail:{ids:[options[0].id]}});
  assert.equal(page.data.ruleGroupSummary,copy.noGroup);
  page.openRuleObjectPicker();
  page.closeRuleObjectPicker();
  assert.deepEqual(Array.from(page.data.ruleForm.clauseGroupNames),['']);
  page.openRuleObjectPicker();
  page.confirmRuleObjectPicker({detail:{ids:options.map(item=>item.id)}});
  assert.equal(page.data.ruleGroupSummary,pickerCopy.selectedCount(2));
  page.data.ruleForm.clauseTemplateConfigs = [template];
  await page.addRuleClause();
  await page.saveRuleCategory();
  assert.deepEqual(writes[0].body.clauses[0].groupNames,['',copy.noGroup]);
  page.editRule(event({id:'r'}));
  page.editRuleClause(event({index:0}));
  page.openRuleObjectPicker();
  assert.equal(page.data.ruleObjectValue.length,2);
  page.data.currentActivityId = 'another';
  page.confirmRuleObjectPicker({detail:{ids:[]}});
  assert.equal(page.data.ruleForm.clauseGroupNames.length,2);
  page.data.currentActivityId = 'a';
  page.openRuleObjectPicker();
  page.confirmRuleObjectPicker({detail:{ids:[]}});
  assert.equal(page.data.ruleForm.clauseGroupNames.length,0);
  assert.equal(page.data.ruleGroupSummary,copy.chooseObjectGroups);
  await page.addRuleClause();
  assert.equal(page.data.ruleForm.isRuleClauseEditorVisible,true);
});

test('评分与被评的职能组按部门筛选，标题只写组名，其他条件不继承旧筛选',()=>{
  for (const side of ['scorer','target']) {
    const {page}=setup();
    page.data.ruleWorkGroups.push({id:'other',name:'G',displayName:'E · G',departmentId:'e',departmentName:'E'});
    page.openRuleCriterion(event({side,key:'workGroupIds'}));
    const groups=page.data.ruleObjectOptions;
    assert.deepEqual(Array.from(groups.filter(r=>r.name==='G'),r=>r.departmentName),['D','E']);
    assert.deepEqual(Array.from(page.data.ruleObjectFilters[0].options,r=>r.id),['d','e']);
    page.closeRuleObjectPicker();
    page.openRuleCriterion(event({side,key:'identityIds'}));assert.equal(page.data.ruleObjectFilters.length,0);
  }
});

test('失效及不匹配的旧选项只能移除，搜索全选不恢复旧项，单选只更新对应行',()=>{
  const {page}=setup();
  page.data.ruleForm.scorerCriteria = {departmentIds:['e'],workGroupIds:['g','missing'],natureIds:null,identityIds:null};
  page.data.ruleWorkGroups.push({id:'valid',name:'Valid',departmentId:'e'});
  page.openRuleCriterion(event({side:'scorer',key:'workGroupIds'}));
  const options=Array.from(page.data.ruleObjectOptions);
  assert.deepEqual(options.filter(row=>row.removeOnly).map(row=>row.id),['g','missing']);
  const filename=path.resolve(__dirname,'../../../../../components/scoring-object-picker/scoring-object-picker.js');
  let component;
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),{
    Component(def){component=def;},
    require(name){return name.endsWith('dialogFocus')?{}:require(path.resolve(path.dirname(filename),name));}
  },{filename});
  const patches=[];
  const picker={
    ...component.methods,properties:{options,criterion:true},data:{...component.data},triggerEvent(){},
    setData(patch){
      patches.push(patch);
      for(const [key,value] of Object.entries(patch)){
        const row=key.match(/^rows\[(\d+)\]\._selected$/);
        if(row)this.data.rows[row[1]]._selected=value;
        else this.data[key]=value;
      }
    }
  };
  component.observers['visible,value'].call(picker,true,['missing','g']);
  picker.toggle(event({id:'g'}));
  assert.equal(patches.at(-1).rows,undefined);
  assert.equal(patches.at(-1)['rows[0]._selected'],false);
  picker.toggle(event({id:'g'}));
  assert.deepEqual(Array.from(picker.data.selected),['missing']);
  picker.clear();
  picker.selectAll();
  assert.deepEqual(Array.from(picker.data.selected),['valid']);
  picker.search(event({},'no-result'));
  picker.selectAll();
  assert.deepEqual(Array.from(picker.data.selected),['valid']);
});

test('four filters and multiple groups survive editing and batch application',async()=>{
  const {page,writes}=setup();
  const change=(side,key,value)=>page.updateRuleCriterion(event({side,key},value));
  change('scorer','workGroupIds',1);
  assert.equal(page.data.ruleObjectPicker,true);
  page.confirmRuleObjectPicker({detail:{ids:['g','h']}});
  page.openNewRuleClauseEditor();
  for(const key of ['departmentIds','identityIds','workGroupIds','natureIds']) change('target',key,2);
  page.data.ruleForm.clauseTemplateConfigs=[template];
  await page.addRuleClause();
  await page.saveRuleCategory();
  assert.equal(writes.length,1);
  const form=writes[0].body;
  assert.equal(form.scopeVersion,2);
  assert.deepEqual(form.scorerCriteria,{workGroupIds:['g','h'],natureIds:null,departmentIds:null,identityIds:null});
  assert.equal(form.clauses.length,1);
  assert.deepEqual(form.clauses[0].targetCriteria,{workGroupIds:'same',natureIds:'same',departmentIds:'same',identityIds:'same'});
  page.editRule(event({id:'r'}));
  page.data.selectedRuleIds=['r'];
  await page.applyClausesToSelectedRules();
  assert.deepEqual(writes[1].body.rules[0].scorerCriteria,form.scorerCriteria);
  assert.deepEqual(writes[1].body.rules[0].clauses[0].targetCriteria,form.clauses[0].targetCriteria);
});

test('all criterion pickers isolate drafts, reopen selections, cancel without changing same or unrestricted',()=>{
  const {page}=setup();
  page.openNewRuleClauseEditor();
  for(const side of ['scorer','target']) {
    const target=side==='target';
    const criteria=()=>page.data.ruleForm[target?'clauseTargetCriteria':'scorerCriteria'];
    for(const [key,id] of [['departmentIds','d'],['workGroupIds','g'],['identityIds','i'],['natureIds','n']]) {
      const origin=event({side,key},1);
      if(target) page.updateRuleCriterion(event({side,key},2));
      page.updateRuleCriterion(origin);
      assert.equal(page.data.ruleObjectPicker,true);
      assert.ok(page.data.ruleObjectOptions.some(item=>item.id===id));
      page.closeRuleObjectPicker();
      assert.equal(criteria()[key],target?'same':null);
      page.updateRuleCriterion(origin);
      page.confirmRuleObjectPicker({detail:{ids:[id]}});
      const summary=page.data[target?'ruleTargetRows':'ruleScorerRows'].find(row=>row.key===key);
      assert.equal(summary.mode,1);
      assert.ok(summary.summary);
      assert.equal(summary.options,undefined);
      page.openRuleCriterion(origin);
      assert.deepEqual(Array.from(page.data.ruleObjectValue),[id]);
      page.closeRuleObjectPicker();
      assert.deepEqual(Array.from(criteria()[key]),[id]);
    }
  }
});

test('clearing preserves specified mode and an outdated popup cannot write after changing activity',async()=>{
  const {page,writes,notices}=setup();
  const origin=event({side:'scorer',key:'workGroupIds'},1);
  page.updateRuleCriterion(origin);
  page.confirmRuleObjectPicker({detail:{ids:[]}});
  assert.equal(page.data.ruleScorerRows[2].mode,1);
  assert.equal(page.data.ruleForm.scorerCriteria.workGroupIds.length,0);
  await page.saveRuleCategory();
  assert.equal(writes.length,0);
  assert.ok(notices[0]);
  page.openRuleCriterion(origin);
  page.data.currentActivityId='other';
  page.confirmRuleObjectPicker({detail:{ids:['g']}});
  assert.equal(page.data.ruleObjectPicker,false);
  assert.equal(page.data.ruleForm.scorerCriteria.workGroupIds.length,0);
});

test('assignment selection keeps work roles distinct, cancel preserves, clear blocks save',async()=>{
  const {page,writes,notices}=setup();
  const pick=(side,items)=>{
    page.openRuleScorerPicker(event({side}));
    page.confirmRuleScorerPicker({detail:{items}});
  };
  page.onRuleScorerSelection(event({},1));
  pick('scorer',page.data.ruleAssignments);
  page.openNewRuleClauseEditor();
  page.onClauseScopeChange(event({},1));
  page.data.ruleForm.clauseTemplateConfigs=[template];
  pick('target',[page.data.ruleAssignments[1]]);
  page.openRuleScorerPicker(event({side:'target'}));
  page.closeRuleScorerPicker();
  assert.deepEqual(Array.from(page.data.ruleForm.clauseTargetAssignmentIds),['a2']);
  pick('target',[]);
  await page.saveRuleCategory();
  assert.equal(writes.length,0);
  assert.ok(notices[0]);
  pick('target',[page.data.ruleAssignments[1]]);
  await page.saveRuleCategory();
  assert.deepEqual(writes[0].body.scorerAssignmentIds,['a1','a2']);
  assert.deepEqual(writes[0].body.clauses[0].targetAssignmentIds,['a2']);
  assert.equal(utils.filterRuleList(page.data.ruleList,{department:'D',identity:'J'}).length,0);
  assert.equal(utils.filterRuleList(page.data.ruleList,{department:'E',identity:'J'}).length,1);
});

test('invalid or empty constraints never widen to unrestricted',async()=>{
  const {page,writes,notices}=setup();
  for (const workGroupIds of [[],['missing'],['g']]) {
    Object.assign(page.data.ruleForm.scorerCriteria,{departmentIds:['e'],workGroupIds});
    await page.saveRuleCategory();
  }
  assert.equal(writes.length,0);
  assert.equal(notices.length,3);
});

test('unchanged legacy scopes preserve null natures, restricted identity and disabled self-assessment',async()=>{
  const {page,writes}=setup();
  const original={id:'r',scorerSelection:'conditions',scorerDepartmentId:'d',scorerIdentityId:'i',
    natureIds:null,allowSelfAssessment:false,clauses:[{scopeType:'same_work_group_identity',
      targetIdentityId:'i',natureIds:null,templateConfigs:[template]}]};
  page.setRuleListState([original],[]);
  page.editRule(event({id:'r'}));
  page.editRuleClause(event({index:0}));
  await page.saveRuleCategory();
  const form=writes[0].body;
  assert.equal(form.scorerSelection,'conditions');
  assert.equal(form.allowSelfAssessment,false);
  assert.equal(form.natureIds,null);
  assert.equal(form.clauses[0].scopeType,'same_work_group_identity');
  assert.equal(form.clauses[0].targetIdentityId,'i');
  assert.equal(form.clauses[0].natureIds,null);
});
