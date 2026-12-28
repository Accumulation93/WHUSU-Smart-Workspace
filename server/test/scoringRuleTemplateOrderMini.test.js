'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/modules');
const utils = require(path.join(dir,'adminUtils'));
const event = index => ({ currentTarget: { dataset: { index: String(index) } } });
const ids = items => Array.from(items, row => row.templateId);

function setup() {
  const writes = [], notices = [];
  function behavior(name) {
    const filename = path.join(dir,name+'.js');
    const sandbox = { module: {}, Behavior: value => value, require(key) {
      if (key.endsWith('/appToast')) return { showToast(o) { notices.push(o.title); }, showLoading() {}, hideLoading() {} };
      if (key.endsWith('/orgSession')) return { beginRequest: () => ({}), isRequestCurrent: () => true };
      return require(path.resolve(dir,key));
    }};
    vm.runInNewContext(fs.readFileSync(filename,'utf8'), sandbox, { filename });
    return sandbox.module.exports;
  }
  const rules = behavior('ruleBehavior');
  const form = utils.emptyRuleForm(true);
  form.clauses = [['a','b','c'],['d']].map((names,index) => ({
    scopeType:'all_people', requireAllComplete:index === 0,
    templateConfigs:names.map((templateId,i) => ({
      templateId, templateName:templateId, weight:'1', sortOrder:String(i+1),
      mode:i === 1 ? 'objective' : 'subjective'
    }))
  }));
  const page = {
    ...rules.methods, ...behavior('templateBehavior').methods,
    data: { ...rules.data, loadingMap:{}, currentActivityId:'act',
      activityList:[{id:'act',name:'act'}], currentActivityTargetKind:'person',
      clauseTemplateInlineEditIndex:-1, ruleForm:form, ruleTemplateList:[{id:'x',name:'x'}] },
    setData(patch) { Object.assign(this.data,patch); },
    setLoading(key,value) { this.data.loadingMap[key] = value; },
    async callCloud(name,body) {
      writes.push({name,body:structuredClone(body)});
      if (name === 'batchSaveRateRules') return {status:'success',count:body.rules.length,ids:body.rules.map(rule => rule.id)};
      return {status:'success',rule:structuredClone(body)};
    },
    async reloadRuleListAfterSave(row) { this.readBack = row.clauses.map(utils.normalizeClauseForEdit); }
  };
  page.editRuleClause(event(0));
  page.editClauseTemplateConfig(event(1));
  page.onRuleFieldInput({currentTarget:{dataset:{field:'clauseTemplateWeight'}},detail:{value:'0.35'}});
  return {page,writes,notices};
}

for (const [name,action,expected] of [
  ['上移当前模板', p=>p.moveClauseTemplateConfigUp(event(1)), ['b','a','c']],
  ['下移前一模板', p=>p.moveClauseTemplateConfigDown(event(0)), ['b','a','c']],
  ['删除前一模板', p=>p.removeClauseTemplateConfig(event(0)), ['b','c']],
  ['拖动跨过当前模板', p=>{
    p._templateConfigDragState = {currentIndex:2};
    p.data.dragTemplateInsertIndex = 0;
    p.endTemplateConfigDrag();
  }, ['c','a','b']]
]) test(name+'后待保存的权重仍属于原模板', async () => {
  const {page,writes} = setup();
  action(page);
  assert.deepEqual(ids(page.data.ruleForm.clauseTemplateConfigs),expected);
  await page.saveRuleCategory();
  assert.equal(writes[0].name,'saveRateRule');
  assert.deepEqual(ids(writes[0].body.clauses[0].templateConfigs),expected);
  const configs = page.readBack[0].templateConfigs;
  assert.deepEqual(ids(configs),expected);
  assert.equal(configs[expected.indexOf('b')].mode,'objective');
  assert.equal(configs[expected.indexOf('b')].weight,'0.35');
  assert.deepEqual(ids(page.readBack[1].templateConfigs),['d']);
});

test('删除当前模板后保存范围不能重新加回已删除项',async()=>{
  const {page} = setup();
  page.removeClauseTemplateConfig(event(1));
  await page.addRuleClause();
  assert.deepEqual(ids(page.data.ruleForm.clauses[0].templateConfigs),['a','c']);
  assert.equal(page.data.clauseTemplateInlineEditIndex,-1);
});

test('新模板草稿随列表缩短移动到底部，保存后仍只有一份',()=>{
  const {page} = setup();
  page.openTemplateConfigEditor();
  page.onRuleTemplateChange({detail:{value:0}});
  page.removeClauseTemplateConfig(event(0));
  assert.equal(page.data.clauseTemplateInlineEditIndex,2);
  page.saveClauseTemplateConfigInline();
  assert.deepEqual(ids(page.data.ruleForm.clauseTemplateConfigs),['b','c','x']);
});

test('替换模板的草稿在排序后执行行内保存，只替换原行',()=>{
  const {page} = setup();
  page.onRuleTemplateChange({detail:{value:0}});
  page.moveClauseTemplateConfigDown(event(1));
  assert.equal(page.data.clauseTemplateInlineEditIndex,2);
  page.saveClauseTemplateConfigInline();
  assert.deepEqual(ids(page.data.ruleForm.clauseTemplateConfigs),['a','c','x']);
});

test('切到另一范围或新范围不会打开旧模板的编辑位置',()=>{
  const {page} = setup();
  page.editRuleClause(event(1));
  assert.equal(page.data.clauseTemplateInlineEditIndex,-1);
  page.editClauseTemplateConfig(event(0));
  page.openNewRuleClauseEditor();
  assert.equal(page.data.clauseTemplateInlineEditIndex,-1);
});

test('删除编辑中的范围不会因必评开关产生一条空范围',async()=>{
  const {page,writes} = setup();
  page.removeRuleClause(event(0));
  await page.saveRuleCategory();
  assert.equal(writes[0].body.clauses.length,1);
  assert.deepEqual(ids(page.readBack[0].templateConfigs),['d']);
});

test('新增范围时删除另一个范围仍可继续编辑当前草稿',()=>{
  const {page} = setup();
  page.openNewRuleClauseEditor();
  page.openTemplateConfigEditor();
  page.onRuleTemplateChange({detail:{value:0}});
  page.removeRuleClause(event(0));
  assert.equal(page.data.ruleForm.isRuleClauseEditorVisible,true);
  assert.equal(page.data.ruleForm.clauseTemplateId,'x');
});

test('取消拖动释放页面并保留原有顺序及当前草稿',()=>{
  const {page} = setup();
  page._templateConfigDragState = {currentIndex:2};
  Object.assign(page.data,{dragTemplateInsertIndex:0,dragActive:true,dragTemplateGhostVisible:true});
  page.onTemplateConfigDragCancel();
  assert.deepEqual(ids(page.data.ruleForm.clauseTemplateConfigs),['a','b','c']);
  assert.equal(page.data.dragActive,false);
  assert.equal(page.data.dragTemplateGhostVisible,false);
  assert.equal(page.data.clauseTemplateInlineEditIndex,1);
});

function ratioSetup() {
  const {page, writes, notices} = setup();
  page.setData = patch => {
    for (const [key, value] of Object.entries(patch)) {
      if (key.startsWith('ruleForm.')) page.data.ruleForm[key.slice(9)] = value;
      else page.data[key] = value;
    }
  };
  const old = [23, 48].map((maxPercent, index) => ({
    ...utils.emptyRuleForm(true), id: 'r'+index, scorerUnknownRatioPolicy: {scopeType:'scorer_total',maxPercent},
    clauses: [{scopeType:'all_people',templateConfigs:[{templateId:'s',weight:'1',sortOrder:'1'}]}]
  }));
  page.data.ruleList = structuredClone(old);
  page.data.selectedRuleIds = old.map(row => row.id);
  const read = rows => { page.data.ruleList = rows.map(utils.buildRuleListItem); return true; };
  page.reloadRuleListAfterSave = async saved => read([saved]);
  page.loadRuleList = async () => read(writes.at(-1).body.rules);
  page.editRule(event(0));
  const mode = value => page.onTemplateModeChange({currentTarget:{dataset:{mode:value}}});
  return {page,writes,notices,old,mode};
}

test('仅剩客观模板时忽略无效总上限，取消恢复主观，保存并重开不带上限', async () => {
  const {page,writes,old,mode} = ratioSetup();
  page.editRuleClause(event(0));
  page.editClauseTemplateConfig(event(0));
  mode('objective');
  page.cancelClauseTemplateConfigInline();
  assert.equal(page.data.ruleForm.scorerUnknownRatioMaxPercent, '23');
  assert.equal(page.data.ruleForm.clauseTemplateConfigs[0].mode, 'subjective');
  page.editClauseTemplateConfig(event(0));
  mode('objective');
  page.cancelRuleClauseEdit();
  assert.equal(page.data.ruleForm.scorerUnknownRatioMaxPercent, '23');
  page.editRuleClause(event(0));
  page.editClauseTemplateConfig(event(0));
  page.onUnknownRatioRuleEditorUpdate({detail:{field:'scorerTotal',value:'101'}});
  await page.saveRuleCategory();
  assert.equal(writes.length, 0, '有主观模板时仍应校验');
  mode('objective');
  await page.saveRuleCategory();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].body.scorerUnknownRatioPolicy, null);
  assert.equal(writes[0].body.clauses[0].templateConfigs[0].mode, 'objective');
  page.editRule(event(0));
  assert.equal(page.data.ruleForm.scorerUnknownRatioMaxPercent, '');
  assert.equal(page.data.ruleForm.clauses[0].templateConfigs[0].mode, 'objective');
  assert.equal(old[0].scorerUnknownRatioPolicy.maxPercent, 23);
  const stale = utils.buildRuleListItem({...old[0], clauses:page.data.ruleForm.clauses});
  assert.equal(stale.unknownRatioSummaries.length,0);
  assert.equal(stale.scorerUnknownRatioPolicy.maxPercent,23);
  page.data.ruleActivityUnknownRatioMaxPercent = '101';
  await page.saveActivityUnknownRatioPolicy();
  assert.equal(writes.length,1);
  page.data.ruleActivityUnknownRatioMaxPercent = '12.5';
  await page.saveActivityUnknownRatioPolicy();
  assert.equal(writes.at(-1).name,'saveActivityUnknownRatioPolicy');
  assert.equal(writes.at(-1).body.maxPercent,12.5);
});

test('主客观混合单独保存保留上限，批量替换按每名评分人原值配对回读', async () => {
  for (const mixed of [true,false]) {
    const {page,writes,old} = ratioSetup();
    const form = page.data.ruleForm;
    const objective = {scopeType:'all_people',templateConfigs:[{templateId:'o',mode:'objective',weight:'1',sortOrder:'1'}]};
    form.clauses = mixed ? [...form.clauses, objective] : [objective];
    await page.applyClausesToSelectedRules();
    assert.equal(writes[0].name,'batchSaveRateRules');
    const expected = mixed ? [23,48] : [null,null];
    for (const rows of [writes[0].body.rules,page.data.ruleList]) {
      assert.deepEqual(Array.from(rows, r=>r.id),['r0','r1']);
      assert.deepEqual(Array.from(rows,r=>r.scorerUnknownRatioPolicy?.maxPercent ?? null), expected);
    }
    assert.deepEqual(old.map(r=>r.scorerUnknownRatioPolicy.maxPercent),[23,48]);
    page.editRule(event(1));
    assert.equal(page.data.ruleForm.scorerUnknownRatioMaxPercent,mixed?'48':'');
    await page.saveRuleCategory();
    assert.equal(writes.at(-1).name,'saveRateRule');
    assert.equal(writes.at(-1).body.scorerUnknownRatioPolicy?.maxPercent ?? null,expected[1]);
  }
});
