'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const utils = require('../modules/adminUtils');

const a = { id:'a', name:'A' };
const b = { id:'b', name:'B', targetKind:'object', isCurrent:true };

function fixture() {
  const notices = [], requests = new Map(), decisions = [];
  const session = {
    beginRequest(owner, key) { const request = {key}; requests.set(key, request); return request; },
    isRequestCurrent(owner, request) { return requests.get(request.key) === request; }
  };
  function behavior(name) {
    const filename = path.resolve(__dirname, '../modules', name + '.js');
    const local = createRequire(filename);
    const ctx = { module:{}, Behavior: value => value, require(id) {
      if (id.endsWith('/orgSession')) return session;
      if (id.endsWith('/appToast')) return {
        showToast: event => notices.push(event.title), showModal: event => decisions.push(event.success)
      };
      return local(id);
    }};
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), ctx, {filename});
    return ctx.module.exports;
  }
  const rules = behavior('ruleBehavior');
  const page = {
    ...behavior('activityBehavior').methods, ...rules.methods,
    data:{...rules.data, currentActivityId:'a', activeTab:'rules', activityList:[a,b], loadingMap:{},
      ruleForm:utils.emptyRuleForm(true), ruleFilters:utils.emptyRuleFilters(), selectedRuleIds:[], ruleList:[]},
    setLoading(k, v) { this.data.loadingMap[k] = v; },
    setData(patch) {
      for (const [key,value] of Object.entries(patch)) {
        const parts = key.split('.');
        const leaf = parts.pop();
        parts.reduce((node,name) => node[name], this.data)[leaf] = value;
      }
    }
  };
  const select = item => page.selectManagedActivity({detail:{activityId:item.id}});
  const list = async items => {
    page.callCloud = async () => items ? {status:'success',list:items} : {status:'error'};
    await page.loadActivityList();
  };
  const seed = () => {
    page.setRuleListState([{id:'old', scorerDepartment:'D', scorerIdentity:'I', clauses:[]}],['old']);
    Object.assign(page.data, {ruleAssignments:[{assignmentId:'p'}], ruleObjects:[{id:'o'}],
      ruleTemplateList:[{id:'t'}], rulesLoadedFor:'a', objectiveCategories:[{id:'old'}], objectiveReady:true});
  };
  seed();
  return {page,select,list,notices,decisions};
}

function assertCleared(page) {
  const data = page.data;
  for (const field of ['ruleList', 'ruleListView', 'ruleAssignments', 'ruleObjects', 'ruleTemplateList',
    'selectedRuleIds', 'objectiveCategories', 'ruleObjectOptions', 'ruleScorerOptions']) {
    assert.equal(data[field].length, 0, field);
  }
  assert.equal(data.ruleForm.id, '');
  assert.equal(data.ruleObjectPicker, false);
  assert.equal(data.ruleScorerPicker, false);
  assert.equal(data.clauseTemplateInlineEditIndex, -1);
  assert.equal(data.rulesLoadedFor, '');
  assert.equal(data.visibleRuleAllSelected, false);
  assert.deepEqual(structuredClone(data.ruleFilters), utils.emptyRuleFilters());
}

test('切到新活动立即清除旧类别和候选，即使新活动规则加载失败也不能编辑旧类别', async () => {
  const {page,select,notices} = fixture();
  let finish;
  page.callCloud = (name,body) => {
    assert.equal(name,'listRateRules');
    assert.equal(body.activityId,'b');
    return new Promise(resolve => { finish = resolve; });
  };
  const pending = select(b);
  assert.equal(page.data.currentActivityId,'b');
  assertCleared(page);
  finish({status:'error'});
  await pending;
  assert.equal(notices.length, 1);
  page.editRule({currentTarget:{dataset:{id:'old'}}});
  assertCleared(page);
});

test('目录重排和短暂失败不丢草稿，目录改选或变空撤销旧弹层和草稿', async () => {
  for (const next of [[b], []]) {
    const {page,list} = fixture();
    Object.assign(page.data.ruleForm, {id:'old', isRuleClauseEditorVisible:true});
    page.data.clauseTemplateInlineEditIndex = 2;
    page.openRuleObjectPicker();
    const draft = page.data.ruleForm;
    await list([b,a]);
    assert.equal(page.data.currentActivityId,'a');
    assert.equal(page.data.ruleForm,draft);
    assert.equal(page.data.ruleObjectPicker,true);
    await list(null);
    assert.equal(page.data.ruleForm,draft);
    await list([b,a]);
    assert.equal(page.data.currentActivityId,'a');
    assert.equal(page.data.ruleForm,draft);
    await list(null);
    await list(next);
    assert.equal(page.data.currentActivityId,next.length ? 'b' : '');
    assertCleared(page);
    page.confirmRuleObjectPicker({detail:{ids:['o']}});
    assertCleared(page);
  }
});

test('取消切换和失效确认保留当前活动，确认后才清除已选类别', async () => {
  const {page,select,decisions,list} = fixture();
  page.data.ruleForm.id = 'old';
  const pending = select(b);
  decisions.shift()({confirm:false});
  await pending;
  assert.equal(page.data.currentActivityId,'a');
  assert.deepEqual(Array.from(page.data.selectedRuleIds),['old']);
  const outdated = select(b);
  await list([a]);
  decisions.shift()({confirm:true});
  await outdated;
  assert.equal(page.data.currentActivityId,'a');
  await list([a,b]);
  page.callCloud = async () => ({status:'success',rules:[]});
  const confirmed = select(b);
  decisions.shift()({confirm:true});
  await confirmed;
  assert.equal(page.data.currentActivityId,'b');
  assert.equal(page.data.ruleForm.id,'');
  assert.equal(page.data.selectedRuleIds.length,0);
});

test('结果页自动改选后又返回原活动，不接受切换前的迟到类别或错误', async () => {
  for (const fail of [true,false]) {
    const {page,list,notices} = fixture();
    let finish;
    page.callCloud = () => new Promise((resolve,reject) => { finish = fail ? reject : resolve; });
    const pending = page.loadRuleList();
    page.data.activeTab = 'results';
    await list([b]);
    await list([a]);
    finish(fail ? new Error('late') : {status:'success',rules:[{id:'late'}]});
    await pending;
    assert.equal(notices.length,0);
    assert.equal(page.data.loadingMap.rules,false);
    assertCleared(page);
  }
});
