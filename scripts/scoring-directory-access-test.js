'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { admin, workbench, empty } = require('./lib/adminWorkbenchFixture');
const activity = require(path.join(admin, 'modules/activityBehavior'));
const rule = require(path.join(admin, 'modules/ruleBehavior'));
const template = require(path.join(admin, 'modules/templateBehavior'));
const results = require(path.join(admin, 'modules/resultBehavior'));
const publication = require(path.join(admin, 'modules/publicationBehavior'));

const all = ['activities', 'templates', 'rules', 'results', 'tasks', 'publications'].map(key => 'scoring.' + key + '.read');
const tick = () => new Promise(resolve => setImmediate(resolve));
const switchTo = (page, tab) => page.switchTab({ currentTarget: { dataset: { tab } } });

// 只模拟服务端响应，各目录和结果使用页面的真实读取、筛选和编辑逻辑。
function scoring(tab, embedded, capabilities = all) {
  const state = workbench('scoring', capabilities, empty, embedded);
  const { page, data, calls } = state;
  Object.assign(page, activity.methods, rule.methods, template.methods, results.methods, publication.methods);
  page._requestedTab = tab;
  page.setData = patch => {
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.');
      const leaf = parts.pop();
      parts.reduce((obj, part) => obj[part], data)[leaf] = value;
    }
  };
  page.callCloud = async (name, body = {}) => {
    calls.push([name, body.purpose || body.dataType || body.activityId]);
    if (state.waitFor === name) await new Promise(resolve => { state.release = resolve; });
    if (name === 'listScoreActivities' || name === 'listAccessibleScoreActivities') {
      return { status: 'success', list: [{ id: 'a', name: 'A', isCurrent: true }] };
    }
    if (name === 'listScoreTemplates') return {
      status: 'success', list: [{ id: 't', name: 'T', questions: [{ question: 'Q', minValue: 0, maxValue: 5 }] }]
    };
    if (name === 'listRateRules') return {
      status: 'success', rules: [], configurationCandidates: { templates: [{ id: 't', name: 'T' }] }
    };
    if (name === 'listScorePublicationActivities') return { status: 'success', list: [] };
    if (name === 'getScoreResults') return { status: 'success', stats: { totalMembers: 3 } };
    assert.fail(name);
  };
  return state;
}

test('评分管理各页使用自身的授权目录，首次进入和返回不额外读取人事资料', async () => {
  for (const [key, expected] of [
    ['activities', ['loadActivityList']],
    ['templates', ['loadTemplateList']],
    ['rules', ['loadActivityList', 'loadRuleList']],
    ['results', ['loadActivityList', 'loadScoreResults']],
    ['tasks', ['loadActivityList', 'loadScoreResults']],
    ['publications', ['loadPublicationActivityOptions']]
  ]) {
    const { page, calls } = workbench('scoring', ['scoring.' + key + '.read'], empty, true);
    for (let visit = 0; visit < 2; visit++) {
      calls.length = 0;
      await page.workbenchShow();
      assert.deepEqual(calls, expected, key);
      page.workbenchHide();
    }
  }
});

test('切到规则时用本次活动的候选替换旧值，部门或身份为空也不请求额外目录', async () => {
  const { page, data, calls } = workbench('scoring', ['scoring.activities.read', 'scoring.rules.read'], empty, true);
  Object.assign(page, activity.methods, rule.methods);
  page.setLoading = (key, value) => { data.loadingMap[key] = value; };
  const candidates = {
    departments: [{ id: 'd', name: 'department' }],
    workGroups: [{ id: 'g', name: 'group', departmentId: 'd' }],
    identities: [{ id: 'i', name: 'identity' }],
    templates: [{ id: 't', name: 'template' }]
  };
  page.callCloud = async (name, body) => {
    calls.push(name);
    if (name === 'listRateRules' && body.activityId === 'a') {
      return { status: 'success', rules: [], configurationCandidates: candidates };
    }
    return { status: 'success', list: [{ id: 'a', name: 'activity' }] };
  };
  await page.bootstrapPage();
  assert.equal(data.activeTab, 'activities');
  data.departmentList = [];
  data.identityList = [];
  calls.length = 0;
  page.switchTab({ currentTarget: { dataset: { tab: 'rules' } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['listAccessibleScoreActivities', 'listRateRules']);
  assert.equal(data.departmentList[0].id, 'd');
  assert.equal(data.identityList[0].id, 'i');
  assert.equal(data.ruleWorkGroups[0].departmentName, 'department');
  assert.equal(data.ruleTemplateList[0].id, 't');
});

test('多权限独立和内嵌管理只查询当前页签，任务权限保留完成情况，暂离返回重新读取', async () => {
  for (const embedded of [true, false]) {
    for (const [tab, expected] of [
      ['activities', [['listScoreActivities', undefined]]],
      ['templates', [['listScoreTemplates', undefined]]],
      ['rules', [['listAccessibleScoreActivities', 'rules'], ['listRateRules', 'a']]],
      ['results', [['listAccessibleScoreActivities', 'results'], ['getScoreResults', 'overview']]],
      ['tasks', [['listAccessibleScoreActivities', 'tasks'], ['getScoreResults', 'completion']]],
      ['publications', [['listScorePublicationActivities', undefined]]]
    ]) {
      const target = tab === 'tasks' ? 'results' : tab;
      const grants = tab === 'tasks' ? all.filter(key => key !== 'scoring.results.read') : all;
      const { page, data, calls } = scoring(target, embedded, grants);
      for (let visit = 0; visit < 2; visit++) {
        await page.workbenchShow();
        assert.equal(data.activeTab, target);
        assert.deepEqual(calls.splice(0), expected, tab);
        if (target === 'results') assert.equal(data.scoreResultsRaw.stats.totalMembers, 3);
        page.workbenchHide();
      }
    }
  }
});

test('完整模板读取中切换规则只查一次，模板迟到不重开复制编辑，主动返回后题目可编辑', async () => {
  const state = scoring('templates', false, [...all, 'scoring.templates.update']);
  const { page, calls, data } = state;
  page._copiedConfiguration = { kind: 'scoring.templates', id: 't' };
  state.waitFor = 'listScoreTemplates';
  const pending = page.workbenchShow();
  await tick();
  await switchTo(page, 'rules');
  assert.equal(data.ruleTemplateList[0].id, 't');
  assert.equal(data.rulesLoadedFor, 'a');
  state.release();
  await pending;
  assert.deepEqual(calls.splice(0), [
    ['listScoreTemplates', undefined], ['listAccessibleScoreActivities', 'rules'], ['listRateRules', 'a']
  ]);
  assert.equal(data.activeTab, 'rules');
  assert.equal(data.templateForm.id, '');
  assert.equal(page._copiedConfiguration, null);
  assert.equal(data.ruleTemplateList[0].questions, undefined);
  state.waitFor = '';
  await switchTo(page, 'templates');
  assert.deepEqual(calls, [['listScoreTemplates', undefined]]);
  page.editTemplate({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(data.templateForm.questions[0].question, 'Q');
  page.workbenchHide();
});

test('复制模板编辑只读取一次完整题目，缺少更新权限时不打开编辑', async () => {
  for (const editable of [true, false]) {
    const { page, calls, data } = scoring('templates', false, editable ? [...all, 'scoring.templates.update'] : all);
    page._copiedConfiguration = { kind: 'scoring.templates', id: 't' };
    await page.workbenchShow();
    assert.deepEqual(calls, [['listScoreTemplates', undefined]]);
    assert.equal(data.templateForm.id, editable ? 't' : '');
    if (editable) assert.equal(data.templateForm.questions[0].question, 'Q');
    page.workbenchHide();
  }
});

test('规则活动目录返回前切页、换岗或隐藏，旧调用都不能继续请求规则', async () => {
  for (const change of ['tab', 'role', 'hide']) {
    const state = scoring('rules', true);
    const { page, calls } = state;
    state.waitFor = 'listAccessibleScoreActivities';
    const pending = page.workbenchShow();
    await tick();
    if (change === 'tab') await switchTo(page, 'templates');
    if (change === 'role') state.session = { ...state.session, contextId: 'other' };
    if (change === 'hide') page.workbenchHide();
    state.release();
    await pending;
    assert.deepEqual(calls.filter(([name]) => name !== 'listScoreTemplates'), [['listAccessibleScoreActivities', 'rules']]);
    page.workbenchHide();
  }
});

test('同一角色并发初始化只读一次，换岗后迟到的规则候选和结果均不写回', async t => {
  const original = global.getApp;
  t.after(() => {
    if (original) global.getApp = original;
    else delete global.getApp;
  });
  for (const [tab, endpoint] of [['rules', 'listRateRules'], ['results', 'getScoreResults']]) {
    const state = scoring(tab, true);
    const { page, calls, data } = state;
    global.getApp = () => ({ globalData: { __authSessionSnapshot: state.session } });
    state.waitFor = endpoint;
    const first = page.workbenchShow();
    await tick();
    const second = page.bootstrapPage();
    await tick();
    assert.equal(calls.filter(([name]) => name === endpoint).length, 1);
    state.session = { ...state.session, contextId: 'other' };
    state.release();
    await Promise.all([first, second]);
    assert.equal(data.ruleTemplateList.length, 0);
    assert.equal(data.scoreResultsRaw.stats.totalMembers, undefined);
    page.workbenchHide();
  }
});

test('旧授权仍按部门、身份、职能组和模板准备规则编辑，公示保留独立目录', async () => {
  for (const tab of ['rules', 'publications']) {
    const { page, calls, data } = workbench('scoring', all, empty, true);
    Object.assign(data, { activeTab: tab, subjectiveAvailable: true, authorizationEnforced: false });
    await page._refreshActiveOrganizationTab(tab);
    assert.deepEqual(calls, tab === 'rules'
      ? ['loadActivityList', 'loadDepartmentList', 'loadIdentityList', 'loadTemplateList', 'loadWorkGroupList', 'loadRuleList']
      : ['loadDepartmentList', 'loadIdentityList', 'loadWorkGroupList', 'loadPublicationActivityOptions']);
  }
});
