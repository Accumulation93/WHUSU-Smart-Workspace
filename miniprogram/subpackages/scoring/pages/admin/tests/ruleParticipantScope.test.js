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

test('four filters and multiple groups survive editing and batch application',async()=>{
  const {page,writes}=setup();
  const change=(side,key,value,id)=>page.updateRuleCriterion(event({side,key,id},value));
  change('scorer','workGroupIds',1);
  change('scorer','workGroupIds',null,'g');
  change('scorer','workGroupIds',null,'h');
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
