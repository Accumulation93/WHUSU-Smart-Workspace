'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { admin, workbench, empty, assigned, session } = require('./lib/adminWorkbenchFixture');

test('有结果读取权限，只有分配到个人的可用任务才在独立工作台补入口', async () => {
  for (const [directory, visible] of [
    [empty, false], [assigned, true],
    [{ ...assigned, items: [{ activityId: 'a', canManage: true }] }, false],
    [{ ...assigned, items: [{ activityId: 'a', canImport: true, targetCount: 0 }] }, false],
    [{ ...assigned, items: [{ activityId: 'a', canImport: true, targetCount: 0, recordedCount: 1 }] }, true]
  ]) {
    const { page, data } = workbench('scoring', ['scoring.results.read'], directory);
    page._requestedTab = 'rules';
    await page.bootstrapPage();
    assert.deepEqual([...data.visibleTabs], visible ? ['rules', 'results'] : ['results']);
    assert.equal(data.subjectiveAvailable, false);
    assert.equal(data.activeTab, visible ? 'rules' : 'results');
    if (!visible) {
      page.switchTab({ currentTarget: { dataset: { tab: 'rules' } } });
      assert.equal(data.activeTab, 'results');
    }
  }
});

test('内嵌管理不重复加载或展示个人录入，空目录中的配置权限仍有效', async () => {
  const embedded = workbench('scoring', ['scoring.tasks.read'], assigned, true);
  await embedded.page.bootstrapPage();
  assert.deepEqual([...embedded.data.visibleTabs], ['results']);
  assert.equal(embedded.calls.includes('listObjectiveScoreItems'), false);
  const config = workbench('scoring', ['scoring.templates.create', 'scoring.rules.create']);
  await config.page.bootstrapPage();
  assert.deepEqual([...config.data.visibleTabs], ['templates', 'rules']);
  assert.equal(config.data.subjectiveAvailable, true);
  assert.equal(config.calls.includes('listObjectiveScoreItems'), false);
});

test('撤回最后一项个人任务后回到当前可用项，旧事件不影响其他页签', async () => {
  for (const [keys, next] of [[[], ''], [['scoring.results.read'], 'results'], [['scoring.publications.read'], 'publications']]) {
    const { page, data, calls } = workbench('scoring', keys, assigned);
    await page.bootstrapPage();
    assert.equal(data.activeTab, 'rules');
    page.onPersonalDirectoryChange({ detail: { available: false } });
    assert.equal(data.activeTab, next);
    assert.equal(data.hasPermission, !!next);
    assert.equal(data.visibleTabs.includes('rules'), false);
    if (next === 'publications') assert.ok(calls.includes('loadPublicationActivityOptions'));
    const count = calls.length;
    page.onPersonalDirectoryChange({ detail: { available: false } });
    assert.equal(calls.length, count);
  }
});

test('目录失败允许重试，拒绝访问不展示无效页签，迟到结果不恢复旧用户入口', async () => {
  const state = workbench('scoring', ['scoring.tasks.read'], { status: 'error' });
  await state.page.bootstrapPage();
  assert.equal(state.data.permissionNotice, state.data.objectiveCopy.loadFailed);
  assert.deepEqual([...state.data.visibleTabs], ['results']);
  await state.page.retryPermissionLoad();
  assert.equal(state.data.permissionNotice, state.data.objectiveCopy.loadFailed);
  assert.equal(state.data.permissionChecked, true);
  state.directory = assigned;
  await state.page.retryPermissionLoad();
  assert.equal(state.data.permissionNotice, '');
  assert.deepEqual([...state.data.visibleTabs], ['rules', 'results']);
  state.directory = { status: 'forbidden' };
  await state.page.bootstrapPage();
  assert.equal(state.data.permissionNotice, '');
  assert.deepEqual([...state.data.visibleTabs], ['results']);
  let release;
  state.directory = new Promise(resolve => { release = resolve; });
  const pending = state.page.bootstrapPage();
  await new Promise(resolve => setImmediate(resolve));
  state.session = { ...session, contextId: 'B' };
  release(assigned);
  await pending;
  assert.deepEqual([...state.data.visibleTabs], ['results']);
});

test('重试时权限读取也失败，再次恢复原授权后能重新打开管理内容', async () => {
  const state = workbench('scoring', ['scoring.tasks.read'], { status: 'error' });
  await state.page.bootstrapPage();
  assert.equal(state.data.hasPermission, true);
  state.accessError = new Error('offline');
  await state.page.retryPermissionLoad();
  assert.equal(state.data.hasPermission, false);
  assert.deepEqual([...state.data.visibleTabs], []);
  state.accessError = null;
  state.directory = empty;
  await state.page.retryPermissionLoad();
  assert.equal(state.data.hasPermission, true);
  assert.equal(state.data.permissionNotice, '');
  assert.deepEqual([...state.data.visibleTabs], ['results']);
});

test('人事信息只选有权限的子项，收回权限后旧事件无效', async () => {
  const state = workbench('hr', ['auth.policy.read']);
  const { page, data, calls } = state;
  await page.bootstrapPage();
  assert.deepEqual([...data.hrInfoModes], ['policy']);
  assert.equal(data.hrInfoMode, 'policy');
  assert.equal(calls.includes('loadAuthPolicy'), true);
  assert.equal(calls.includes('loadHrList'), false);
  state.capabilities = ['hr.directoryRules.read'];
  await page.bootstrapPage();
  assert.equal(data.hrInfoMode, 'directory');
  page.switchHrInfoMode({ currentTarget: { dataset: { mode: 'policy' } } });
  assert.equal(data.hrInfoMode, 'directory');
  state.capabilities = ['hr.people.read', 'hr.directoryRules.read', 'auth.policy.read'];
  await page.bootstrapPage();
  assert.deepEqual([...data.hrInfoModes], ['profiles', 'directory', 'policy']);
  assert.equal(data.hrInfoMode, 'directory');
  page.switchHrInfoMode({ currentTarget: { dataset: { mode: 'profiles' } } });
  assert.equal(data.hrInfoMode, 'profiles');
});

test('仅有结果或任务权限时，首次进入和隐藏后返回各加载一次活动目录和结果', async () => {
  for (const capability of ['scoring.results.read', 'scoring.tasks.read']) {
    const { page, data, calls } = workbench('scoring', [capability], empty, true);
    for (let visit = 0; visit < 2; visit++) {
      calls.length = 0;
      await page.workbenchShow();
      assert.equal(data.activeTab, 'results');
      assert.deepEqual(calls.filter(name => ['loadActivityList', 'loadScoreResults'].includes(name)),
        ['loadActivityList', 'loadScoreResults']);
      page.workbenchHide();
    }
  }
});

test('内嵌与独立管理页按授权读取活动，只有任务权限时不查询考核结果目录', async () => {
  const results = 'scoring.results.read';
  const tasks = 'scoring.tasks.read';
  for (const embedded of [true, false]) {
    for (const [grants, purpose, view] of [
      [[tasks], 'tasks', 'completion'], [[results], 'results', 'overview'], [[results, tasks], 'results', 'overview']
    ]) {
      const { page, data } = workbench('scoring', grants, empty, embedded);
      const reads = [];
      Object.assign(page, require(path.join(admin, 'modules/activityBehavior')).methods,
        require(path.join(admin, 'modules/resultBehavior')).methods);
      page.setData = patch => {
        for (const [key, value] of Object.entries(patch)) {
          const parts = key.split('.');
          const last = parts.pop();
          parts.reduce((obj, child) => obj[child], data)[last] = value;
        }
      };
      page.callCloud = async (name, params) => {
        reads.push([name, params.purpose || params.dataType, params.activityId]);
        if (name === 'listAccessibleScoreActivities') {
          return { status: 'success', list: params.purpose === purpose ? [{ id: 'allowed', name: 'A' }] : [] };
        }
        return { status: 'success', stats: { totalMembers: 3 } };
      };
      for (let visit = 0; visit < 2; visit++) {
        reads.length = 0;
        await page.workbenchShow();
        assert.deepEqual(reads, [
          ['listAccessibleScoreActivities', purpose, undefined], ['getScoreResults', view, 'allowed']
        ]);
        assert.equal(data.scoreResultsRaw.stats.totalMembers, 3);
        page.workbenchHide();
        assert.equal(data.hasPermission, false);
        assert.deepEqual(data.scoreResultsRaw.stats, {});
      }
    }
  }
});

test('管理组件仅接收一次同页授权，返回时重新查权限并处理撤权', async () => {
  const state = workbench('scoring', [], empty, true);
  let initial = { mode: 'enforced', grantedCapabilities: ['scoring.results.read'] };
  state.host = { takeManagementAccess(subApp) {
    assert.equal(subApp, 'scoring');
    const current = initial;
    initial = null;
    return current;
  } };
  await state.page.workbenchShow();
  assert.equal(state.accessReads, 0);
  assert.equal(state.data.activeTab, 'results');
  state.page.workbenchHide();
  state.calls.length = 0;
  await state.page.workbenchShow();
  assert.equal(state.accessReads, 1);
  assert.equal(state.data.hasPermission, false);
  assert.equal(state.calls.includes('loadScoreResults'), false);
});

test('更换组织后刷新当前授权的结果，旧公示页签不能再次加载', async () => {
  const { page, data, calls } = workbench('scoring', ['scoring.results.read'], empty, true);
  data.activeTab = 'publications';
  page.workbenchShow();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(data.activeTab, 'results');
  assert.equal(calls.includes('loadPublicationActivityOptions'), false);
  assert.equal(calls.includes('loadScoreResults'), true);
});

test('系统管理、审核管理和授权查询没有第二个可选项时保留内容，隐藏切换栏', async () => {
  for (const [name, key, tab] of [['system', 'system.settings.read', 'settings'], ['audit', 'audit.submissions.read', 'auditSubmissions']]) {
    const { page, data } = workbench(name, [key]);
    await page.bootstrapPage();
    assert.equal(data.hasPermission, true);
    assert.deepEqual([...data.visibleTabs], [tab]);
    assert.equal(data.activeTab, tab);
  }
  const wxml = fs.readFileSync(path.join(admin, 'adminWorkbenchContent.wxml'), 'utf8');
  for (const key of ['visibleTabs', 'hrInfoModes', 'resultViewOptions']) assert.ok(wxml.includes(key + '.length > 1'));
  const permissions = fs.readFileSync(path.join(admin, '../../../org/pages/authorization/authorization.wxml'), 'utf8');
  assert.ok(permissions.includes('ready && !loading && tabs.length > 1'));
});

test('内嵌工作台只有写入规则成功才通知业务首页', async () => {
  const { page, calls } = workbench('scoring', ['scoring.rules.update'], empty, true);
  const { callRuleSaveWithRescore } = require(path.join(admin, 'modules/ruleBehavior')).methods;
  for (const status of ['forbidden', 'success']) {
    page.callCloud = async () => ({ status });
    await callRuleSaveWithRescore.call(page, 'saveRateRule', { id: 'one' });
  }
  assert.deepEqual(calls, ['ruleschanged']);
});

test('人事页签只在本模块分行，全部授权组合均可切到可见项并拒绝隐藏项', () => {
  const { page, data } = workbench('hr', []);
  page.loadHrProfileTemplates = async () => {};
  const tabs = ['hrInfo', 'hrTemplates', 'departments', 'workGroups', 'assignmentNatures', 'identities'];
  const resources = { hrInfo: 'people', hrTemplates: 'profileTemplates' };
  const access = grantedCapabilities => ({ authorizationAccess: { mode: 'enforced', grantedCapabilities } });
  for (let mask = 0; mask < 2 ** tabs.length; mask++) {
    const visible = tabs.filter((_, index) => mask & (1 << index));
    page.applySubAppFilter(access(visible.map(tab => 'hr.' + (resources[tab] || tab) + '.read')));
    assert.equal(data.hrWorkspace, true);
    assert.deepEqual([...data.visibleTabs], visible);
    for (const tab of tabs) {
      const before = data.activeTab;
      page.switchTab({ currentTarget: { dataset: { tab } } });
      assert.equal(data.activeTab, visible.includes(tab) ? tab : before);
    }
  }
  for (const subApp of ['scoring', 'audit', 'system']) {
    page._subApp = subApp;
    page.applySubAppFilter(access(['scoring.results.read', 'audit.submissions.read', 'system.settings.read']));
    assert.equal(data.hrWorkspace, false);
  }
});
