'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const modules = path.resolve(__dirname, '../modules');
const utils = require('../modules/adminUtils');
const feedback = require('../../../../../locales/zh-CN/objectiveScoring');

async function setup() {
  const state = { calls: [], notices: [], requests: new Map(), prompts: [], invalidations: 0 };
  const session = {
    beginRequest(page, key) { const request = { key }; state.requests.set(key, request); return request; },
    isRequestCurrent(page, request) { return !!request && state.requests.get(request.key) === request; }
  };
  const toast = {
    showLoading() {}, hideLoading() {},
    showToast(item) { state.notices.push({ content: item.title, success: item.icon === 'success' }); },
    showModal(item) {
      if (item.showCancel === false || !item.success) state.notices.push({ title: item.title, content: item.content });
      else state.prompts.push(item.success);
    }
  };
  function behavior(name) {
    const filename = path.join(modules, name + '.js');
    const local = createRequire(filename);
    const context = { module: {}, Behavior: value => value, require(id) {
      if (id.endsWith('/orgSession')) return session;
      if (id.endsWith('/appToast')) return toast;
      if (id.endsWith('/actionFeedback')) return reason => state.notices.push({ reason });
      return local(id);
    } };
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
    return context.module.exports;
  }
  const rule = behavior('ruleBehavior');
  const activity = behavior('activityBehavior');
  const page = {
    ...rule.methods, loadActivityList: activity.methods.loadActivityList,
    data: { ...JSON.parse(JSON.stringify(rule.data)), activeTab: 'rules', loadingMap: {}, currentActivityId: 'a',
      currentActivityTargetKind: 'person', rulesLoadedFor: 'a', activityList: [{ id:'a', name:'A' }],
      ruleForm: utils.emptyRuleForm(true), ruleList: [], selectedRuleIds: [], ruleFilters: utils.emptyRuleFilters(),
      ruleNatureList: [], departmentList: [], ruleWorkGroups: [], identityList: [], ruleAssignments: [] },
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.');
        const field = parts.pop();
        parts.reduce((obj, k) => obj[k], this.data)[field] = value;
      }
    },
    setLoading(key, value) { this.data.loadingMap[key] = value; },
    async wait() {},
    invalidateScoreResultsCache() { state.invalidations++; },
    async callCloud(name, body) {
      state.calls.push({ name, body: structuredClone(body) });
      if (name === 'listAccessibleScoreActivities') return { status:'success', list:[{ id:'b', name:'B', isCurrent:true }] };
      if (name === 'listRateRules') return state.read(body);
      return state.write(body);
    }
  };
  page.refreshRuleNatureChoices();
  page.openNewRuleClauseEditor();
  page.data.ruleForm.clauseTemplateConfigs = [{ templateId:'t', weight:'1', sortOrder:'1', mode:'subjective' }];
  await page.addRuleClause();
  assert.equal(page.data.ruleForm.clauses.length, 1);
  const rows = ['first','second'].map(id => ({ id, activityId:'a', scorerSelection:'criteria',
    scorerCriteria:{ natureIds:null, departmentIds:null, workGroupIds:null, identityIds:null },
    clauses: structuredClone(page.data.ruleForm.clauses) }));
  page.setRuleListState(rows, ['first','second']);
  state.read = () => ({ status:'success', rules:rows });
  state.write = () => ({ status:'success', count:2, ids:['first','second'] });
  state.notices.length = 0;
  state.page = page;
  state.apply = () => page.applyClausesToSelectedRules();
  state.reads = () => state.calls.filter(c => c.name === 'listRateRules');
  state.writes = () => state.calls.filter(c => c.name === 'batchSaveRateRules');
  return state;
}

test('批量保存已成功但刷新失败，只重读并明确提示已保存', async () => {
  const state = await setup();
  state.read = () => ({ status:'forbidden' });
  await state.apply();
  assert.equal(state.writes().length, 1);
  assert.equal(state.reads().length, 3);
  assert.equal(state.notices.some(n => n.success), false);
  assert.ok(state.notices.some(n => n.content === feedback.saveRefreshFailed));
  assert.equal(state.page.data.loadingMap.batchSaveRules, false);
});

test('批量写入网络异常不宣称失败，不自动重放请求', async () => {
  const state = await setup();
  state.write = () => { throw Error('offline'); };
  await state.apply();
  assert.equal(state.writes().length, 1);
  assert.ok(state.notices.some(n => n.reason === 'unknown'), JSON.stringify(state.notices));
  assert.equal(state.page.data.loadingMap.batchSaveRules, false);
});

test('批量保存后活动目录已替换原活动，迟到成功不能读取新活动或弹出旧提示', async () => {
  const state = await setup();
  let finish;
  state.write = () => new Promise(resolve => { finish = resolve; });
  const saving = state.apply();
  await state.page.loadActivityList();
  assert.equal(state.page.data.currentActivityId, 'b');
  finish({ status:'success', count:2, ids:['first','second'] });
  await saving;
  assert.deepEqual(state.reads(), []);
  assert.deepEqual(state.notices, []);
});

test('批量保存后页面失效，迟到异常不触发重读或提示', async () => {
  const state = await setup();
  let fail;
  state.write = () => new Promise((resolve, reject) => { fail = reject; });
  const saving = state.apply();
  state.requests.clear();
  fail(Object.assign(new Error('cancelled'), { silent:true }));
  await saving;
  assert.deepEqual(state.reads(), []);
  assert.deepEqual(state.notices, []);
  assert.equal(state.page.data.loadingMap.batchSaveRules, false);
});

test('批量重算确认期间原活动被替换，不得再次提交旧活动', async () => {
  const state = await setup();
  state.write = body => body.confirmRescore ? {status:'success',count:2,ids:['first','second']}
    : {status:'rescore_required',impact:{rescoreToken:'previous',recordCount:1}};
  const saving = state.apply();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.prompts.length, 1);
  await state.page.loadActivityList();
  state.prompts[0]({confirm:true});
  await saving;
  assert.equal(state.writes().length, 1);
  assert.deepEqual(state.reads(), []);
});

test('批量收到缺失结果时不显示全部成功', async () => {
  const state = await setup();
  state.write = () => ({status:'success',count:1,ids:['first']});
  await state.apply();
  assert.equal(state.writes()[0].body.rules.length, 2);
  assert.equal(state.notices.some(n => n.success), false);
  assert.ok(state.notices.some(n => n.reason === 'unknown'));
});

test('批量保存连续点击只写一次，成功后只作废一次结果缓存', async () => {
  const state=await setup();
  await Promise.all([state.apply(),state.apply()]);
  assert.equal(state.writes().length,1);
  assert.equal(state.reads().length,1);
  assert.equal(state.invalidations,1);
  assert.equal(state.notices.filter(n=>n.success).length,1);
});

test('批量保存刷新尚未完成时页面失效，不弹旧通知', async () => {
  const state = await setup();
  let finish;
  state.read = () => new Promise(resolve => { finish = resolve; });
  const saving = state.apply();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.reads().length, 1);
  state.requests.clear();
  finish({ status:'success', rules:[] });
  await saving;
  assert.deepEqual(state.notices, []);
  assert.equal(state.page.data.ruleList.length, 2);
  assert.equal(state.page.data.loadingMap.batchSaveRules, false);
});

test('批量重算明确取消或确认后分别发送一次和两次请求', async () => {
  for (const confirm of [false, true]) {
    const state = await setup();
    state.write = body => body.confirmRescore ? {status:'success',count:2,ids:['first','second']}
      : {status:'rescore_required',impact:{rescoreToken:'current',recordCount:1}};
    const saving = state.apply();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.prompts.length, 1);
    state.prompts[0]({confirm});
    await saving;
    assert.equal(state.writes().length, confirm ? 2 : 1);
    assert.equal(state.reads().length, confirm ? 1 : 0);
    assert.equal(state.page.data.loadingMap.batchSaveRules, false);
    if (confirm) {
      assert.equal(state.writes()[1].body.rescoreToken, 'current');
      assert.deepEqual(state.writes()[1].body.rules, state.writes()[0].body.rules);
    }
  }
});

test('批量写入被明确拒绝时保留原选项并显示原因', async () => {
  const state = await setup();
  state.write = () => ({ status:'forbidden',message:'denied' });
  await state.apply();
  assert.equal(state.writes().length, 1);
  assert.deepEqual(Array.from(state.page.data.selectedRuleIds), ['first','second']);
  assert.ok(state.notices.some(n => n.content === 'denied'));
  assert.equal(state.notices.some(n => n.success), false);
});

test('批量写入确认成功，首次读取失败后成功，只重读不重复写', async () => {
  const state = await setup();
  const success = state.read;
  state.read = () => state.reads().length === 1 ? { status:'error' } : success();
  await state.apply();
  assert.equal(state.writes().length, 1);
  assert.equal(state.reads().length, 2);
  assert.equal(state.notices.filter(n => n.success).length, 1);
});

test('确认框打开后即使活动再切回或权限收回，也不重发旧请求', async () => {
  for (const revoke of [true, false]) {
    const state = await setup();
    state.write = () => ({ status:'rescore_required', impact:{ rescoreToken:'expired' } });
    const saving = state.apply();
    await new Promise(resolve => setImmediate(resolve));
    if (revoke) {
      state.page.data.authorizationEnforced = true;
      state.page.data.actionCapabilities = {};
    } else {
      await state.page.loadActivityList();
      state.page.data.currentActivityId = 'a';
    }
    state.prompts[0]({confirm:true});
    await saving;
    assert.equal(state.writes().length, 1);
    assert.equal(state.reads().length, 0);
    if (revoke) assert.equal(state.notices[0].reason, 'forbidden');
    else assert.deepEqual(state.notices, []);
  }
});

test('两条规则写入后只能读到一条，仍保留原名单并提示核对', async () => {
  const state = await setup();
  const incomplete = state.page.data.ruleList.slice(0, 1);
  state.read = () => ({ status:'success', rules:incomplete });
  await state.apply();
  assert.equal(state.writes().length, 1);
  assert.equal(state.reads().length, 3);
  assert.equal(state.page.data.ruleList.length, 2);
  assert.equal(state.notices.at(-1).content, feedback.saveRefreshFailed);
});

test('普通列表和保存回读以最新请求为准，返回次序相反也能解除加载状态', async () => {
  for (const firstIsSave of [false, true]) {
    const state = await setup();
    const load = () => state.page.loadRuleList();
    const fresh = state.read;
    let finish;
    state.read = () => state.reads().length === 1
      ? new Promise(resolve => { finish = resolve; }) : fresh();
    const first = firstIsSave ? state.apply() : load();
    await new Promise(resolve => setImmediate(resolve));
    await (firstIsSave ? load() : state.apply());
    assert.equal(state.page.data.loadingMap.rules, false);
    finish({ status:'success', rules:[] });
    await first;
    assert.equal(state.reads().length, 2);
    assert.equal(state.page.data.ruleList.length, 2);
    assert.equal(state.notices.length, 1);
    assert.equal(state.notices[0].success, true);
  }
});

test('新建中继续编辑只更新已分配的编号，等待刷新时的旧列表不能覆盖它', async () => {
  const state = await setup();
  const page = state.page;
  let finishOld;
  state.read = () => new Promise(resolve => { finishOld = resolve; });
  const old = page.loadRuleList();
  let release;
  page.wait = () => new Promise(resolve => { release = resolve; });
  const saved = [];
  state.write = body => {
    saved.push(body.id);
    const rule = { ...body, id:'created' };
    state.read = () => ({ status:'success', rules:[rule] });
    return { status:'success', id:rule.id, rule };
  };
  const first = page.saveRuleCategory();
  await new Promise(resolve => setImmediate(resolve));
  page.onAllowSelfAssessmentChange({ detail:{ value:false } });
  finishOld({ status:'success', rules:[] });
  await old;
  assert.ok(page.data.ruleList.some(row => row.id === 'created'));
  release();
  await first;
  assert.equal(page.data.ruleForm.id, 'created');
  assert.equal(page.data.ruleForm.allowSelfAssessment, false);
  page.wait = async () => {};
  await page.saveRuleCategory();
  assert.deepEqual(saved, ['', 'created']);
  assert.equal(page.data.ruleList[0].allowSelfAssessment, false);
  assert.equal(state.invalidations, 2);
});
