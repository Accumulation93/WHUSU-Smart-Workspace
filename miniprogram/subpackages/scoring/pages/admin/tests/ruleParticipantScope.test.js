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
    if (name.endsWith('/orgSession')) return {beginRequest:()=>({}),isRequestCurrent:owner=>!owner._requestInvalidated};
    if (name.endsWith('/appToast')) return {showLoading(){},hideLoading(){},showToast(o){notices.push(o.title);},showModal(o){notices.push(o.content);}};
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
  page.realReload = def.methods.reloadRuleListAfterSave.bind(page);
  return {page,writes,notices,readRules:def.methods.loadRuleList.bind(page)};
}

const event = (dataset,value) => ({currentTarget:{dataset},detail:{value}});
const template = {templateId:'t',weight:'1',sortOrder:'1',mode:'subjective'};

async function readyCategory() {
  const state = setup();
  const {page} = state;
  page.openNewRuleClauseEditor();
  page.data.ruleForm.clauseTemplateConfigs = [template];
  await page.addRuleClause();
  assert.equal(page.data.ruleForm.clauses.length, 1);
  return state;
}

test('保存评分人类别时连续点击只提交一次，保存返回后新草稿仍在', async () => {
  const {page,writes} = await readyCategory();
  let release;
  const pending = new Promise(resolve => {release = resolve;});
  const save = page.callCloud;
  page.callCloud = async (name, body) => {
    const reply = await save(name,body);
    await pending;
    return reply;
  };
  const a = page.saveRuleCategory();
  const b = page.saveRuleCategory();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  page.startCreateRuleCategory();
  page.onAllowSelfAssessmentChange(event({}, false));
  release();
  await Promise.all([a,b]);
  assert.equal(page.data.loadingMap.saveRule, false);
  assert.equal(page.data.ruleForm.allowSelfAssessment, false);
  assert.equal(page.data.ruleForm.id || '', '');
  assert.equal(page.data.ruleList[0].id, 'r');
});

test('请求返回前修改评分规则，不能清空正在修改的草稿', async () => {
  const {page} = await readyCategory();
  const original = page.callCloud;
  page.callCloud = async (name,body) => {
    page.onAllowSelfAssessmentChange(event({}, false));
    return original(name,body);
  };
  await page.saveRuleCategory();
  assert.equal(page.data.ruleList[0].allowSelfAssessment,true);
  assert.equal(page.data.ruleForm.allowSelfAssessment,false);
  assert.equal(page.data.ruleForm.clauses.length,1);
});

test('读回评分规则时切换活动，旧响应不能把已保存的规则放进新活动', async () => {
  const {page} = await readyCategory();
  page.reloadRuleListAfterSave = page.realReload;
  page.wait = async () => {
    page.data.currentActivityId = 'b';
    page.data.ruleList = [];
    page.data.ruleForm = {...utils.emptyRuleForm(true), id:'other'};
  };
  await page.saveRuleCategory();
  assert.deepEqual(Array.from(page.data.ruleList),[]);
  assert.equal(page.data.ruleForm.id,'other');
});

test('规则已保存但三次读取均失败时，不把本地暂存行当作已刷新', async () => {
  const {page,notices,writes} = await readyCategory();
  page.reloadRuleListAfterSave = page.realReload;
  page.wait = async () => {};
  let reads = 0;
  page.loadRuleList = async () => { reads++; return false; };
  await page.saveRuleCategory();
  assert.equal(writes.length, 1);
  assert.equal(reads, 3);
  assert.equal(page.data.ruleList.length,1);
  assert.equal(notices.at(-1),require('../../../../../locales/zh-CN/objectiveScoring').saveRefreshFailed);
});

test('保存后读取异常也应按已保存处理，不能保留新建表单引导重复提交', async () => {
  const {page,writes,notices} = await readyCategory();
  page.reloadRuleListAfterSave = async () => { throw new Error('offline'); };
  await page.saveRuleCategory();
  assert.equal(page.data.loadingMap.saveRule, false);
  assert.equal(page.data.ruleForm.clauses.length, 0);
  assert.equal(writes.length, 1);
  assert.equal(notices.at(-1), require('../../../../../locales/zh-CN/objectiveScoring').saveRefreshFailed);
});

test('保存时工作台隐藏使请求失效，回到页面保留草稿且保存按钮恢复', async () => {
  const {page,writes,notices} = await readyCategory();
  const save = page.callCloud;
  page.callCloud = async (name,body) => {
    const response = await save(name,body);
    page._requestInvalidated = true;
    return response;
  };
  await page.saveRuleCategory();
  assert.equal(page.data.loadingMap.saveRule, false);
  assert.equal(page.data.ruleForm.clauses.length, 1);
  assert.equal(page.data.ruleList.length, 0);
  assert.equal(writes.length,1);
  assert.equal(notices.length,0);
});

test('全体成员切换为指定部门或同部门时，范围选择框立即显示按条件，取消不更新', async () => {
  for (const mode of [1, 2]) {
    const {page, writes} = setup();
    page.openNewRuleClauseEditor();
    const index = key => page.data.scopeOptions.findIndex(option => option.value === key);
    const change = () => page.updateRuleCriterion(event({side:'target',key:'departmentIds'}, mode));
    page.onClauseScopeChange(event({}, index('all_people')));
    const allLabel = page.data.scopeOptions[index('all_people')].label;
    if (mode === 1) {
      change();
      page.closeRuleObjectPicker();
      assert.equal(page.data.ruleScopeDisplay, 'all_people');
      assert.equal(page.data.ruleScopeDisplayLabel, allLabel);
    }
    change();
    if (mode === 1) page.confirmRuleObjectPicker({detail:{ids:['d']}});
    assert.equal(page.data.ruleScopeDisplay, 'criteria');
    assert.equal(page.data.ruleScopeDisplayLabel, page.data.scopeOptions[index('criteria')].label);
    page.data.ruleForm.clauseTemplateConfigs = [template];
    await page.saveRuleCategory();
    const clause = writes[0].body.clauses[0];
    assert.equal(clause.scopeType, 'criteria');
    assert.deepEqual(clause.targetCriteria.departmentIds, mode === 1 ? ['d'] : 'same');
  }
});

test('旧全员范围带工作性质时显示为按条件，回显不改存储，主动选择全体时解除限制', () => {
  const {page} = setup();
  const form = page.data.ruleForm;
  Object.assign(form, {clauseScope:'all_people',clauseNatureIds:['n']});
  const before = structuredClone(form);
  page.refreshRuleNatureChoices();
  const index = key => page.data.scopeOptions.findIndex(option => option.value === key);
  assert.equal(page.data.ruleScopeDisplay, 'criteria');
  assert.equal(page.data.ruleScopeDisplayLabel, page.data.scopeOptions[index('criteria')].label);
  assert.equal(page.data.ruleTargetRows[0].mode, 1);
  page.onClauseScopeChange(event({}, index('criteria')));
  assert.deepEqual(form, before);
  page.onClauseScopeChange(event({}, index('all_people')));
  assert.equal(page.data.ruleScopeDisplay, 'all_people');
  assert.equal(page.data.ruleScopeDisplayLabel, page.data.scopeOptions[index('all_people')].label);
  assert.equal(form.clauseNatureIds, null);
  assert.equal(page.data.ruleTargetRows[0].mode, 0);
});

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

test('评分和被评范围的部门联动按组 ID 求交集，指定空组不会退回不限',()=>{
  for (const side of ['scorer','target']) {
    const {page}=setup();
    const field=side==='scorer'?'scorerCriteria':'clauseTargetCriteria';
    page.data.ruleWorkGroups.push({id:'other',name:'G',departmentId:'e',departmentName:'E'});
    function select(key, ids) {
      page.openRuleCriterion(event({side,key}));
      page.confirmRuleObjectPicker({detail:{ids}});
    }
    select('workGroupIds',['g','other']);
    select('departmentIds',['d','e']);
    page.openRuleCriterion(event({side,key:'workGroupIds'}));
    assert.equal(page.data.ruleObjectFilters[0].defaultId,'');
    page.closeRuleObjectPicker();
    select('departmentIds',['e']);
    assert.deepEqual(Array.from(page.data.ruleForm[field].workGroupIds),['other']);
    page.openRuleCriterion(event({side,key:'workGroupIds'}));
    assert.equal(page.data.ruleObjectFilters[0].defaultId,'e');
    assert.deepEqual(Array.from(page.data.ruleObjectOptions,item=>item.id),['other']);
    page.closeRuleObjectPicker();
    select('departmentIds',['d']);
    assert.deepEqual(Array.from(page.data.ruleForm[field].workGroupIds),[]);
    select('workGroupIds',['g']);
    select('departmentIds',[]);
    assert.deepEqual(Array.from(page.data.ruleForm[field].workGroupIds),['g']);
  }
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

function mountObjectPicker(options, selected, filters) {
  const filename=path.resolve(__dirname,'../../../../../components/scoring-object-picker/scoring-object-picker.js');
  let component;
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),{
    Component(def){component=def;},
    require(name){return name.endsWith('dialogFocus')?{}:require(path.resolve(path.dirname(filename),name));}
  },{filename});
  const patches=[];
  const picker={
    ...component.methods,properties:{options,filters,criterion:true},data:{...component.data},triggerEvent(){},
    setData(patch){
      patches.push(patch);
      for(const [key,value] of Object.entries(patch)){
        const row=key.match(/^rows\[(\d+)\]\._selected$/);
        if(row)this.data.rows[row[1]]._selected=value;
        else this.data[key]=value;
      }
    }
  };
  component.observers['visible,value'].call(picker,true,selected);
  return {picker,patches};
}

test('与评分人同部门只预填组筛选，旧值、批量复用和跨部门选择不受影响', () => {
  const {page} = setup();
  page.data.departmentList.push({id:'f', name:'F'});
  page.data.ruleWorkGroups.push({id:'ge', name:'G', departmentId:'e'}, {id:'gf', name:'G', departmentId:'f'});
  const open = () => {
    page.openRuleCriterion(event({side:'target',key:'workGroupIds'}));
    const {ruleObjectOptions,ruleObjectValue,ruleObjectFilters} = page.data;
    return mountObjectPicker(ruleObjectOptions,ruleObjectValue,ruleObjectFilters).picker;
  };
  const choose = (side,key,ids) => {
    page.openRuleCriterion(event({side,key}));
    page.confirmRuleObjectPicker({detail:{ids}});
  };
  const visible = picker => Array.from(picker.data.rows, row => row.id);
  const filter = (picker,index) => picker.onPickerFilter(event({filter:picker.data.filterRows[0].key},index));
  const target = () => page.data.ruleForm.clauseTargetCriteria;
  choose('scorer','departmentIds',['d']);
  page.openNewRuleClauseEditor();
  choose('target','departmentIds',['e']);
  choose('target','workGroupIds',['ge']);
  page.updateRuleCriterion(event({side:'target',key:'departmentIds'},2));
  const first = open();
  assert.deepEqual(visible(first),['g','h']);
  assert.deepEqual(Array.from(first.data.selected),['ge']);
  filter(first,0);
  assert.deepEqual(visible(first),['g','h','ge','gf']);
  filter(first,first.data.filterRows[0].labels.indexOf('E'));
  assert.deepEqual(visible(first),['ge']);
  page.closeRuleObjectPicker();
  assert.equal(target().departmentIds,'same');
  assert.deepEqual(Array.from(target().workGroupIds),['ge']);
  choose('scorer','departmentIds',['d','e']);
  const combined = open();
  assert.deepEqual(visible(combined),['g','h','ge']);
  assert.deepEqual(Array.from(combined.data.selected),['ge']);
  filter(combined,0);
  assert.deepEqual(visible(combined),['g','h','ge','gf']);
  page.confirmRuleObjectPicker({detail:{ids:['ge','gf']}});
  assert.deepEqual(Array.from(target().workGroupIds),['ge','gf']);
  choose('scorer','departmentIds',['f']);
  const last = open();
  assert.deepEqual(visible(last),['gf']);
  assert.deepEqual(Array.from(last.data.selected),['ge','gf']);
  page.closeRuleObjectPicker();
  page.onRuleScorerSelection(event({},1));
  assert.deepEqual(visible(open()),['g','h','ge','gf']);
  page.closeRuleObjectPicker();
  assert.equal(target().departmentIds,'same');
  assert.deepEqual(Array.from(target().workGroupIds),['ge','gf']);
});

for (const side of ['scorer','target']) {
  test('无职能组的已选部门仍可筛选，单选预填，旧组仅允许移除 ' + side, () => {
    const {page}=setup();
    const chooseDepartments = ids => {
      page.openRuleCriterion(event({side,key:'departmentIds'}));
      page.confirmRuleObjectPicker({detail:{ids}});
    };
    const open = () => {
      page.openRuleCriterion(event({side,key:'workGroupIds'}));
      const {ruleObjectOptions,ruleObjectValue,ruleObjectFilters}=page.data;
      return mountObjectPicker(ruleObjectOptions,ruleObjectValue,ruleObjectFilters).picker;
    };
    chooseDepartments(['d','e']);
    const multiple=open();
    assert.deepEqual(Array.from(multiple.data.filterRows[0].labels).slice(1),['D','E']);
    assert.equal(multiple.data.filterRows[0].index,0);
    page.closeRuleObjectPicker();
    chooseDepartments(['e']);
    const empty=open();
    assert.equal(empty.data.filterRows[0].index,1);
    assert.equal(empty.data.filterRows[0].labels[1],'E');
    assert.equal(empty.data.rows.length,0);
    page.closeRuleObjectPicker();
    const criteria=page.data.ruleForm[side==='scorer'?'scorerCriteria':'clauseTargetCriteria'];
    criteria.workGroupIds=['g'];
    const stale=open();
    assert.equal(stale.data.rows.length,0);
    assert.equal(stale.data.hasUnavailable,true);
    assert.equal(stale.data.selectedItems[0].selectionKey,'g');
    stale.toggleOption(event({key:'g',current:true}));
    stale.selectAll();
    assert.equal(stale.data.selected.length,0);
    assert.equal(stale.data.hasUnavailable,false);
    page.closeRuleObjectPicker();
    assert.deepEqual(criteria.workGroupIds,['g']);
    criteria.departmentIds=['e','outside'];
    const partial=open();
    assert.deepEqual(Array.from(partial.data.filterRows[0].labels).slice(1),['E']);
    assert.equal(partial.data.filterRows[0].index,0);
  });
}

test('失效及不匹配的旧选项只能移除，搜索全选不恢复旧项，单选只更新对应行',()=>{
  const {page}=setup();
  page.data.ruleForm.scorerCriteria = {departmentIds:['e'],workGroupIds:['g','missing'],natureIds:null,identityIds:null};
  page.data.ruleWorkGroups.push({id:'valid',name:'Valid',departmentId:'e'});
  page.openRuleCriterion(event({side:'scorer',key:'workGroupIds'}));
  const options=Array.from(page.data.ruleObjectOptions);
  assert.deepEqual(options.filter(row=>row.removeOnly).map(row=>row.id),['g','missing']);
  const {picker,patches}=mountObjectPicker(options,['missing','g']);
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
  page.data.ruleAssignments[1].assignmentLabel = 'E · H · J · Leader';
  pick('scorer',page.data.ruleAssignments);
  assert.equal(page.data.ruleScorerPeople[1].positions[0].assignmentLabel, 'E · H · J · Leader');
  page.openNewRuleClauseEditor();
  page.onClauseScopeChange(event({},1));
  page.data.ruleForm.clauseTemplateConfigs=[template];
  pick('target',[page.data.ruleAssignments[1]]);
  assert.equal(page.data.ruleTargetPeople[0].positions[0].assignmentLabel, 'E · H · J · Leader');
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

test('同名职能组在评分人卡片、被评范围和删除确认中保持各自部门',()=>{
  const {page,writes,notices}=setup();
  page.data.ruleWorkGroups = [
    {id:'g',name:'Media',departmentId:'d',departmentName:'D'},
    {id:'h',name:'Media',departmentId:'e',departmentName:'E'}
  ];
  const criteria = ids => ({natureIds:null,identityIds:null,departmentIds:null,workGroupIds:ids});
  const rows=['g','h'].map(id=>({id,scorerSelection:'criteria',scorerCriteria:criteria([id])}));
  page.setRuleListState(rows,[]);
  page.data.ruleForm.clauses=[
    {scopeType:'criteria',targetCriteria:criteria(['h','g'])},
    {scopeType:'criteria',targetCriteria:criteria(['missing'])}
  ];
  page.refreshRuleNatureChoices();
  for (const [index,row] of page.data.ruleListView.entries()) {
    const summary=row.scorerSummary;
    assert.equal(summary.text,'');
    assert.equal(summary.groups[0].name,'Media');
    assert.equal(summary.groups[0].departmentName,index ? 'E' : 'D');
    page.deleteRule(event({id:row.id}));
  }
  const [both,missing]=page.data.ruleTargetSummaries;
  assert.equal(both.text,'');
  assert.equal(both.groups.map(group=>group.departmentName).join(','),'E,D');
  const extension=require('../../../../../locales/zh-CN/scoringExtension');
  assert.equal(missing.groups[0].name,extension.visibilityGroups.unavailableOption);
  assert.equal(missing.groups[0].departmentName,'');
  assert.deepEqual(notices.map(content=>content.split('\n')[0]),['Media（D）','Media（E）']);
  assert.equal(writes.length,0);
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

test('规则的部门组名仅用于显示和搜索，选择同名组仍按原编号确认', async () => {
  const {page,readRules}=setup();
  const picker=require('../../../../../locales/zh-CN/personnelPicker');
  page.callCloud=async()=>({status:'success',rules:[],configurationCandidates:{
    departments:[{id:'d',name:'D'},{id:'e',name:'E'}],
    workGroups:[
      {id:'g1',departmentId:'d',name:'D · M'},
      {id:'g2',departmentId:'d',name:'M'},
      {id:'g3',departmentId:'e',name:'E · M · T'}
    ]
  }});
  assert.equal(await readRules({silent:true}),true);
  page.data.ruleForm.scorerCriteria={departmentIds:null,workGroupIds:['g1'],identityIds:null,natureIds:null};
  page.data.ruleForm.scorerSelection='criteria';
  page.data.ruleScorerRows=[{key:'workGroupIds'}];
  page.openRuleCriterion(event({side:'scorer',key:'workGroupIds'}));
  const label=picker.groupWithDepartment('M','');
  assert.deepEqual(Array.from(page.data.ruleObjectOptions,row=>row.name),[label,'M','M · T']);
  assert.equal(page.data.ruleObjectOptions[0].originalName,'D · M');
  assert.equal(page.data.ruleWorkGroups[0].name,'D · M');
  page.confirmRuleObjectPicker({detail:{ids:['g1']}});
  assert.deepEqual(Array.from(page.data.ruleForm.scorerCriteria.workGroupIds),['g1']);
  const group=page.data.ruleScorerRows.find(row=>row.key==='workGroupIds');
  assert.equal(group.summary,label);
  assert.equal(group.departmentName,'D');
});

test('规则对象只用授权字典中来源 ID 还原部门，微信数字键、同名组、取消与自定义分组互不影响', async () => {
  const {page,readRules}=setup();
  const byIndex=rows=>Object.assign({},rows);
  const departments=[{id:'d',name:'D'},{id:'e',name:'E'},{id:'f',name:'F'}];
  const workGroups=departments.map(row=>({id:'g'+row.id,departmentId:row.id,name:'M'}));
  const objects=[
    {id:'a',sourceType:'hr.workGroups',sourceId:'gd',name:'M',groupName:'X'},
    {id:'b',sourceType:'hr.workGroups',sourceId:'ge',name:'M',groupName:'Y'},
    {id:'c',sourceType:'custom',sourceId:'ge',name:'C',groupName:'X'},
    {id:'z',sourceType:'hr.workGroups',sourceId:'removed',name:'M',groupName:''}
  ];
  page.data.currentActivityTargetKind='object';
  page.callCloud=async name=>{
    assert.equal(name,'listRateRules');
    return {status:'success',rules:[],configurationCandidates:{
      departments:byIndex(departments),workGroups:byIndex(workGroups),objects:byIndex(objects)
    }};
  };
  assert.equal(await readRules({silent:true}),true);
  page.data.departmentList=byIndex(page.data.departmentList);
  page.data.ruleObjects=byIndex(page.data.ruleObjects);
  page.data.ruleWorkGroups=byIndex(page.data.ruleWorkGroups);
  page.data.ruleForm.clauseScope='specific_objects';
  page.data.ruleForm.clauseObjectIds=['a'];
  page.openRuleObjectPicker();
  assert.deepEqual(Array.from(page.data.ruleObjectOptions,row=>row.departmentName || ''),['D','E','','']);
  assert.deepEqual(Array.from(page.data.ruleObjectFilters,row=>row.key),['departmentId','groupName']);
  assert.deepEqual(Array.from(page.data.ruleObjectFilters[0].options,row=>row.id),['d','e']);
  assert.deepEqual(Array.from(page.data.ruleObjectFilters[1].options,row=>row.id),['X','Y']);
  page.closeRuleObjectPicker();
  page.openRuleObjectPicker();
  assert.deepEqual(Array.from(page.data.ruleObjectValue),['a']);
  page.confirmRuleObjectPicker({detail:{ids:['a','b']}});
  assert.deepEqual(Array.from(page.data.ruleForm.clauseObjectIds),['a','b']);
  assert.deepEqual(Array.from(page.data.ruleObjectNames,row=>[row.name,row.departmentName]),[['M','D'],['M','E']]);
  assert.equal(page.data.ruleObjectDepartmentMap.b,'E');
  assert.equal(page.data.ruleObjectDepartmentMap.c,undefined);
  page.data.ruleForm.clauseScope='object_groups';
  page.openRuleObjectPicker();
  assert.equal(page.data.ruleObjectFilters,null);
  assert.equal(page.data.ruleObjectOptions.length,3);
});

test('修改模板的评分方式或更换模板后，局部上限仅保留仍在范围内的主观模板', async () => {
  for (const inline of [true, false]) {
    for (const change of ['mode', 'template']) {
      const {page,writes} = setup();
      page.openNewRuleClauseEditor();
      page.data.ruleTemplateList = [{id:'d', name:'D'}];
      const policies = [{templateIds:['a','b'], maxPercent:'15'}, {templateIds:['a'], maxPercent:'20'}];
      Object.assign(page.data.ruleForm, {
        clauseTemplateConfigs: ['a','b','c'].map((templateId, i) => ({...template, templateId, sortOrder:String(i+1)})),
        clauseUnknownRatioMaxPercent:'30', clauseUnknownRatioSubsetPolicies:policies
      });
      page.editClauseTemplateConfig(event({index:0}));
      if (change === 'mode') page.onTemplateModeChange(event({mode:'objective'}));
      else page.onRuleTemplateChange(event({},0));
      if (inline) {
        page.saveClauseTemplateConfigInline();
        assert.deepEqual(structuredClone(page.data.ruleForm.clauseUnknownRatioSubsetPolicies),
          [{templateIds:['b'], maxPercent:'15'}]);
      }
      await page.addRuleClause();
      assert.equal(page.data.ruleForm.clauses.length,1);
      await page.saveRuleCategory();
      assert.equal(writes.length,1);
      const saved = writes[0].body.clauses[0];
      assert.deepEqual(saved.unknownRatioPolicies, [
        {scopeType:'clause_all',templateIds:change === 'mode' ? ['b','c'] : ['b','c','d'],maxPercent:30},
        {scopeType:'clause_templates',templateIds:['b'],maxPercent:15}
      ]);
      assert.equal(saved.templateConfigs[0].mode,change === 'mode' ? 'objective' : 'subjective');
      assert.deepEqual(structuredClone(page.data.ruleList[0].clauses[0].unknownRatioPolicies),saved.unknownRatioPolicies);
      assert.deepEqual(policies[0].templateIds,['a','b']);
    }
  }
});

test('删除或改为客观后无主观模板时，旧上限不再应用到之后新增的模板', () => {
  for (const remove of [true,false]) {
    const {page} = setup();
    Object.assign(page.data.ruleForm, {
      clauseTemplateConfigs:[template], clauseUnknownRatioMaxPercent:'15',
      clauseUnknownRatioSubsetPolicies:[{templateIds:['t'],maxPercent:'20'}], scorerUnknownRatioMaxPercent:'25'
    });
    if (remove) page.removeClauseTemplateConfig(event({index:0}));
    else {
      page.editClauseTemplateConfig(event({index:0}));
      page.onTemplateModeChange(event({mode:'objective'}));
      page.saveClauseTemplateConfigInline();
    }
    const form = page.data.ruleForm;
    assert.equal(form.clauseUnknownRatioMaxPercent,'');
    assert.equal(form.clauseUnknownRatioSubsetPolicies.length,0);
    assert.equal(form.scorerUnknownRatioMaxPercent,'25');
    page.openTemplateConfigEditor();
    page.data.ruleTemplateList = [{id:'b',name:'B'}];
    page.onRuleTemplateChange(event({},0));
    page.saveClauseTemplateConfigInline();
    assert.equal(utils.buildRuleClausesForSave({...page.data.ruleForm,clauseScope:'all_people'}).clauses[0].unknownRatioPolicies.length,0);
  }
});

test('未确认的替换和取消不清除上限，未关联的失效选择仍需明确处理', () => {
  const {page} = setup();
  Object.assign(page.data.ruleForm, {
    clauseScope:'all_people', clauseTemplateConfigs:[template,{...template,templateId:'b'}],
    clauseUnknownRatioSubsetPolicies:[{templateIds:['t'],maxPercent:'15'},{templateIds:['missing'],maxPercent:'30'}]
  });
  page.editClauseTemplateConfig(event({index:0}));
  page.onTemplateModeChange(event({mode:'objective'}));
  page.cancelClauseTemplateConfigInline();
  assert.deepEqual(structuredClone(page.data.ruleForm.clauseUnknownRatioSubsetPolicies[0].templateIds),['t']);
  page.editClauseTemplateConfig(event({index:0}));
  page.onTemplateModeChange(event({mode:'objective'}));
  assert.equal(utils.buildRuleClausesForSave(page.data.ruleForm).ok,false);
  page.saveClauseTemplateConfigInline();
  assert.deepEqual(structuredClone(page.data.ruleForm.clauseUnknownRatioSubsetPolicies),
    [{templateIds:['missing'],maxPercent:'30'}]);
});

test('行内新增或更换为重复模板后，直接保存被评范围和类别均保留草稿并拒绝写入', async () => {
  for (const add of [true,false]) {
    const {page,writes,notices} = setup();
    page.openNewRuleClauseEditor();
    page.data.ruleForm.clauseTemplateConfigs = [template,{...template,templateId:'b',sortOrder:'2'}];
    page.data.ruleTemplateList = [{id:'b',name:'B'}];
    if (add) page.openTemplateConfigEditor();
    else page.editClauseTemplateConfig(event({index:0}));
    page.onRuleTemplateChange(event({},0));
    const draft = structuredClone(page.data.ruleForm);
    page.saveClauseTemplateConfigInline();
    assert.ok(notices[0]);
    await page.addRuleClause();
    await page.saveRuleCategory();
    assert.equal(writes.length,0);
    assert.deepEqual(notices,[notices[0],notices[0],notices[0]]);
    assert.deepEqual(structuredClone(page.data.ruleForm),draft);
    page.data.ruleTemplateList = [{id:'c',name:'C'}];
    page.onRuleTemplateChange(event({},0));
    await page.saveRuleCategory();
    assert.equal(writes.length,1);
    assert.deepEqual(writes[0].body.clauses[0].templateConfigs.map(row=>row.templateId),
      add ? ['t','b','c'] : ['c','b']);
  }
});
