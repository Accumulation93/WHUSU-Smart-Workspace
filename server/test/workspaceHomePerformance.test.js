'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const filename = path.resolve(__dirname, '../../miniprogram/subpackages/workspace/pages/home/home.js');
const fromHome = createRequire(filename);
const source = fs.readFileSync(filename, 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(options = {}) {
  const calls = [], writes = [];
  const snapshot = { role: 'user', orgId: 'org', orgName: '组织', contextId: 'first', version: 1 };
  const session = { exports: {} };
  const sessionPath = fromHome.resolve('../../../../utils/orgSession');
  vm.runInNewContext(fs.readFileSync(sessionPath, 'utf8'), {
    module: session, getApp: () => ({ globalData: { __authSessionSnapshot: snapshot } }),
    require: createRequire(sessionPath)
  }, { filename: sessionPath });
  let page, hasProfile = !options.cold;
  const profile = () => hasProfile ? { name: '成员', contextId: snapshot.contextId, organizationId: snapshot.orgId } : null;
  const auth = {
    getRuntimeProfile: profile, getActiveWorkContext: () => ({ organizationId: snapshot.orgId, role: 'user' }),
    normalizeProfile: value => value, updateRuntimeProfile: (role, value) => value,
    async refreshCatalog() { hasProfile = true; }
  };
  const api = {
    callFunction(input) {
      calls.push(input.name);
      if (options.respond) return options.respond(input);
      return Promise.resolve({ status: 'success', mySubmissionsUnread: 3, pendingCount: 5, canVerify: true });
    }
  };
  vm.runInNewContext(source, {
    Page: definition => { page = definition; },
    require(name) {
      if (name.endsWith('/api')) return api;
      if (name.endsWith('/orgSession')) return session.exports;
      if (name.endsWith('/authContext')) return auth;
      if (name.endsWith('/deviceMetadataReport')) return { start() {}, cancel() {} };
      if (name.endsWith('/authorizationAccess')) return { async readCurrentAuthorizationAccess() {
        calls.push('getCurrentAuthorizationAccess');
        if (options.access) return options.access();
        const grantedCapabilities = ['hr.people.read', 'audit.templates.create'];
        const capabilities = [...grantedCapabilities, 'audit.submissions.read', 'audit.submissions.approve', 'contacts.entries.read'];
        return { mode: 'enforced', role: 'user', capabilities, grantedCapabilities };
      } };
      if (name.endsWith('/workGroupScope') || name.endsWith('/scoringPublicationView') || name.endsWith('/scoringPublicationStats') || name.endsWith('/objectiveDirectory')
        || name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/authorizationAccessView') || name.endsWith('/hrProfileStatusView')) {
        return fromHome(name);
      }
      return {};
    }
  }, { filename });
  page.setData = patch => {
    writes.push(patch);
    for (const [key, value] of Object.entries(patch)) {
      const [field, child] = key.split('.');
      if (child) page.data[field][child] = value;
      else page.data[field] = value;
    }
  };
  const pick = tab => page.switchUserTab({ currentTarget: { dataset: { tab } } });
  return { page, pick, snapshot, writes, count: endpoint => calls.filter(name => name === endpoint).length };
}

test('审核页签重建只更新变化的项目，首次和真实返回各复核一次消息与验签权限', async () => {
  for (const cold of [false, true]) {
    const { page, count, writes, pick } = fixture({ cold });
    page.onLoad({ subApp: 'audit' });
    page.onShow();
    await flush();
    assert.equal(page.data.activeTab, 'audit');
    assert.equal(page.data.auditCanVerify, true);
    assert.equal(page.data.auditPendingCount, 5);
    writes.length = 0;
    page.rebuildUserTabs();
    page.rebuildUserTabs(true);
    assert.equal(writes.length, 0);
    await pick('management');
    await pick('management');
    page.onManagementBusyChange({ detail: { text: '' } });
    page.onManagementDialogChange({ detail: { visible: false, keyboardHeight: 0 } });
    await pick('audit');
    await flush();
    assert.deepEqual(writes.map(patch => Object.keys(patch)), [['activeTab'], ['activeTab']]);
    assert.equal(count('getUnreadCounts'), 2);
    assert.equal(count('getAuditVerificationAccess'), 2);
    page.onHide();
    page.onShow();
    await flush();
    assert.equal(count('getCurrentAuthorizationAccess'), 2);
    assert.equal(count('getUnreadCounts'), 3);
    assert.equal(count('getAuditVerificationAccess'), 3);
  }
});

test('切换工作角色清空旧计数，迟到回应不能覆盖新岗位的审核入口', async () => {
  const pending = [];
  const { page, snapshot } = fixture({ respond: () => new Promise(resolve => pending.push(resolve)) });
  page.onLoad({ subApp: 'audit' });
  page.onShow();
  await flush();
  assert.equal(pending.length, 2);
  page.onHide();
  snapshot.contextId = 'second';
  page.data.auditPendingCount = 2;
  page.onShow();
  await flush();
  assert.equal(page.data.auditPendingCount, 0);
  assert.equal(pending.length, 4);
  for (const finish of pending.slice(2)) finish({ status: 'success', pendingCount: 9, canVerify: false });
  await flush();
  for (const finish of pending.slice(0, 2)) finish({ status: 'success', pendingCount: 5, canVerify: true });
  await flush();
  assert.equal(page.data.auditPendingCount, 9);
  assert.equal(page.data.auditCanVerify, false);
});

test('人事页首次恢复工作角色后加载个人资料和账号，两项都只读取一次', async () => {
  for (const cold of [true, false]) {
    const { page, count, pick } = fixture({ cold, respond(input) {
      const result = { status: 'success', account: { id: 'test' } };
      if (input.success) input.success({ result });
      return Promise.resolve(result);
    } });
    page.onLoad({ subApp: 'hr' });
    page.onShow();
    await flush();
    assert.equal(page.data.hasUser, true);
    assert.equal(page.data.activeTab, 'profile');
    assert.equal(page.data.hrProfile.loaded, true);
    assert.equal(page.data.accountSecurity.account.id, 'test');
    await pick('profile');
    assert.equal(count('getUserHrProfile'), 1);
    assert.equal(count('auth/security'), 1);
  }
});

test('从通讯录手动切回个人资料优先于迟到的默认值，在途请求不重发，回到页面仍刷新', async () => {
  const pending = [];
  const { page, pick, count } = fixture({ respond: input => new Promise(resolve => pending.push(() => {
    const result = { status: 'success', account: { id: 'test' } };
    if (input.success) input.success({ result });
    resolve(result);
  })) });
  page.onLoad({ subApp: 'hr', tab: 'directory' });
  page.onShow();
  assert.equal(page.data.directoryAvailable, false);
  await flush();
  assert.equal(page.data.activeTab, 'directory');
  await pick('profile');
  await flush();
  assert.equal(page.data.activeTab, 'profile');
  await pick('management');
  await pick('profile');
  assert.equal(count('getUserHrProfile'), 1);
  assert.equal(count('auth/security'), 1);
  pending.splice(0).forEach(finish => finish());
  await flush();
  assert.equal(page.data.hrProfile.loaded, true);
  assert.equal(page.data.accountSecurity.account.id, 'test');
  page.onHide();
  page.onShow();
  assert.equal(count('getUserHrProfile'), 2);
  assert.equal(count('auth/security'), 2);
  pending.splice(0).forEach(finish => finish());
  await flush();
});

test('500 个评分对象仅传输一次分组明细，保留每组顺序、总数和完成数', () => {
  const { page, writes } = fixture();
  const targets = Array.from({ length: 500 }, (_, i) => ({
    id: 'r' + i, name: '模拟对象' + i, targetKind: 'object', groupName: '组' + i % 5,
    scoreStatus: i % 3 ? 'scored' : 'pending'
  }));
  page.processRateTargetsResult({ status: 'success', targets });
  assert.equal(writes.length, 1);
  assert.equal(page.data.targetGroups.length, 5);
  assert.equal(page.data.scoringStats.total, 500);
  assert.equal(page.data.scoringStats.scored, 333);
  assert.equal(page.data.scoringStats.pending, 167);
  for (const group of page.data.targetGroups) {
    assert.deepEqual(Array.from(group.targets, row => row.id), targets.filter(row => row.groupName === group.identity).map(row => row.id));
  }
  assert.ok(Buffer.byteLength(JSON.stringify(writes[0])) < Buffer.byteLength(JSON.stringify(targets)) * 1.1);
  page.processRateTargetsResult({ status: 'success', targets: [] });
  assert.equal(page.data.targetGroups.length, 0);
  assert.equal(page.data.scoringStats.total, 0);
  assert.ok(page.data.targetsEmptyText);
});

const keys = page => Array.from(page.data.userTabs, row => row.key);
const directory = items => ({ status: 'success', activities: [{ id: 'first' }], items });
const entry = { activityId: 'first', id: 'objective', canImport: true, targetCount: 1, importedCount: 1 };
const access = (capabilities = [], grants = []) => ({ mode: 'enforced', role: 'user',
  capabilities: [...capabilities, ...grants], grantedCapabilities: grants });

function pendingEntry(params) {
  const pending = {};
  const request = ({ name, success, complete }) => new Promise(resolve => {
    pending[name] = result => {
      if (success) success({ result });
      if (complete) complete();
      resolve(result);
    };
  });
  const state = fixture({ respond: request, access: () => request({ name: 'access' }) });
  const { page } = state;
  const screens = [];
  const write = page.setData;
  page.setData = patch => {
    write(patch);
    const { activeTab, hasUser, isAdminRole } = page.data;
    if (activeTab && hasUser && !isAdminRole && screens.at(-1) !== activeTab) screens.push(activeTab);
  };
  page.onLoad(params);
  page.onShow();
  return { ...state, pending, screens };
}

test('直接打开管理与通讯录时，先到的个人数据不能触发一次普通页展示', async () => {
  for (const [subApp, grant] of [['scoring', 'scoring.activities.read'], ['audit', 'audit.templates.read'], ['hr', 'hr.people.read']]) {
    const { pending, screens, page } = pendingEntry({ subApp, area: 'management' });
    if (subApp === 'scoring') {
      pending.listAccessibleScoreActivities({ status: 'success', list: [] });
      pending.listObjectiveScoreItems(directory([entry]));
    }
    if (subApp === 'audit') pending.getAuditVerificationAccess({ status: 'success', canVerify: true });
    await flush();
    assert.deepEqual(screens, [], subApp);
    assert.deepEqual(keys(page), []);
    pending.access(access([], [grant]));
    await flush();
    assert.deepEqual(screens, ['management'], subApp);
    assert.deepEqual(page.takeManagementAccess(subApp).grantedCapabilities, [grant]);
    assert.equal(page.takeManagementAccess(subApp), null);
  }
  const { pending, screens, page } = pendingEntry({ subApp: 'hr', tab: 'directory' });
  assert.deepEqual(screens, []);
  pending.access(access(['contacts.entries.read']));
  await flush();
  assert.deepEqual(screens, ['directory']);
  assert.equal(page.data.directoryAvailable, true);
});

test('仅管理人员从评分进入时，授权、空活动和客观目录的任意返回顺序都只展示管理', async () => {
  for (const order of ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']) {
    const { page, pending, screens, count } = pendingEntry({ subApp: 'scoring' });
    const complete = {
      a: () => pending.access(access([], ['scoring.tasks.read'])),
      b: () => pending.listAccessibleScoreActivities({ status: 'success', list: [] }),
      c: () => pending.listObjectiveScoreItems(directory([]))
    };
    for (const step of order) {
      complete[step]();
      await flush();
    }
    assert.deepEqual(screens, ['management'], order);
    assert.deepEqual(keys(page), ['management']);
    assert.deepEqual(page.takeManagementAccess('scoring').grantedCapabilities, ['scoring.tasks.read'], order);
    for (const name of ['getCurrentAuthorizationAccess', 'listAccessibleScoreActivities', 'listObjectiveScoreItems']) {
      assert.equal(count(name), 1);
    }
  }
});

test('首次管理授权不跨子应用、切页、离页或换岗复用，等待过久也重新读取', async () => {
  for (const change of ['subApp', 'tab', 'hide', 'context', 'version', 'expired']) {
    const { page, pick, snapshot, pending } = pendingEntry({ subApp: 'hr', area: 'management' });
    pending.access(access([], ['hr.people.read']));
    await flush();
    assert.equal(page.data.activeTab, 'management');
    if (change === 'tab') {
      await pick('profile');
      await pick('management');
    }
    if (change === 'hide') page.onHide();
    if (change === 'context') snapshot.contextId = 'second';
    if (change === 'version') snapshot.version++;
    if (change === 'expired') page._initialManagementAccess.expires = 0;
    assert.equal(page.takeManagementAccess(change === 'subApp' ? 'audit' : 'hr'), null, change);
  }
});

test('管理直达先核权，失败保留重试，明确拒绝才转到现有评分任务', async () => {
  for (const retry of [false, true]) {
    const { page, pending, screens, count } = pendingEntry({ subApp: 'scoring', area: 'management' });
    pending.listAccessibleScoreActivities({ status: 'success', list: [{ id: 'first' }] });
    await flush();
    pending.getRateTargets({ status: 'success', targets: [{ id: 'a', targetKind: 'object' }] });
    pending.access(Promise.reject(retry ? new Error('offline') : { statusCode: 403 }));
    await flush();
    if (retry) {
      assert.ok(page.data.managementAccessError);
      assert.equal(page.data.managementResolved, false);
      assert.deepEqual(screens, []);
      page.retryWorkspaceAccess();
      pending.access(access([], ['scoring.tasks.read']));
      await flush();
      assert.equal(page.data.managementAccessError, '');
      assert.equal(count('getCurrentAuthorizationAccess'), 2);
      assert.deepEqual(screens, ['management']);
    } else {
      assert.deepEqual(screens, ['scoring']);
      assert.equal(page.data.canManageSubApp, false);
    }
  }
});

test('换岗恢复客观数据时，先返回的新岗位个人任务不能抢先展示', async () => {
  const { page, snapshot, pending, screens } = pendingEntry({ subApp: 'scoring' });
  pending.listAccessibleScoreActivities({ status: 'success', list: [] });
  pending.listObjectiveScoreItems(directory([entry]));
  pending.access(access());
  await flush();
  assert.equal(page.data.activeTab, 'objective');
  page.onHide();
  screens.length = 0;
  snapshot.contextId = 'second';
  page.onShow();
  pending.access(access([], ['scoring.activities.read']));
  pending.listAccessibleScoreActivities({ status: 'success', list: [{ id: 'first' }] });
  await flush();
  pending.getRateTargets({ status: 'success', targets: [{ id: 'a', targetKind: 'object' }] });
  assert.deepEqual(screens, []);
  pending.listObjectiveScoreItems(directory([entry]));
  await flush();
  assert.deepEqual(screens, ['objective']);
});

test('多活动没有主观任务时，公示未返回前不临时切到只用于选活动的评分页', async () => {
  const { page, pending, screens } = pendingEntry({ subApp: 'scoring' });
  pending.access(access([], ['scoring.tasks.read']));
  pending.listAccessibleScoreActivities({ status: 'success', list: [{ id: 'first' }, { id: 'second' }] });
  pending.listObjectiveScoreItems(directory([entry]));
  await flush();
  pending.getRateTargets({ status: 'success', targets: [] });
  pending.getPublicResults({ status: 'success', results: [] });
  pending.getPublicMeritList({ status: 'not_published' });
  await flush();
  assert.deepEqual(keys(page), ['objective', 'results', 'management']);
  assert.deepEqual(screens, ['objective']);
});

test('评分入口按个人任务、客观目录和公示选择一次，双权限保留手动切换，返回复核撤权', async () => {
  for (const target of ['scoring', 'objective', 'results', 'management']) {
    const { page, pending, screens, pick } = pendingEntry({ subApp: 'scoring' });
    pending.access(access(['scoring.participation.read'], ['scoring.activities.read']));
    pending.listAccessibleScoreActivities({ status: 'success', list: [{ id: 'first' }] });
    await flush();
    assert.deepEqual(screens, []);
    pending.listObjectiveScoreItems(directory(target === 'objective' ? [entry] : []));
    pending.getRateTargets({ status: 'success', targets: target === 'scoring' ? [{ id: 'a', targetKind: 'object' }] : [] });
    await flush();
    if (target === 'scoring') {
      assert.equal(page.data.activeTab, 'scoring');
      await pick('management');
    }
    pending.getPublicResults({ status: target === 'results' ? 'success' : 'not_published', results: [] });
    pending.getPublicMeritList({ status: 'not_published' });
    await flush();
    assert.deepEqual(screens, target === 'scoring' ? ['scoring', 'management'] : [target]);
    if (target !== 'scoring') continue;
    page.onHide();
    page.onShow();
    assert.equal(page.data.activeTab, 'management');
    pending.access(access(['scoring.participation.read']));
    await flush();
    assert.equal(page.data.activeTab, 'scoring');
    assert.equal(page.data.canManageSubApp, false);
  }
});

test('个人客观目录按可录入项和所属活动显示，兼容旧数据、已完成和历史记录', async () => {
  let response;
  const { page, writes } = fixture({ respond: () => response });
  page.onLoad({ subApp: 'scoring' });
  for (const [items, available] of [
    [[], false], [[{ ...entry, canManage: true, canImport: false }], false],
    [[{ ...entry, activityId: 'missing' }], false], [[{ ...entry, targetCount: 0, importedCount: 0 }], false],
    [[entry], true], [[{ ...entry, targetCount: 0, importedCount: 0, recordedCount: 1 }], true],
    [[{ ...entry, targetCount: 0 }], true], [[{ activityId: 'first', canImport: true }], true]
  ]) {
    response = directory(items);
    await page.loadObjectiveAccess();
    assert.deepEqual(keys(page), available ? ['scoring', 'objective'] : ['scoring']);
  }
  assert.ok(writes.every(patch => !('items' in patch) && !('questions' in patch)));
  page.rebuildUserTabs(false, { activeRole: 'admin', canManageSubApp: true });
  assert.deepEqual(keys(page), ['objective', 'management']);
  page.updateObjectiveAccess(false);
  assert.deepEqual(keys(page), ['management']);
  assert.equal(page.data.activeTab, 'management');
});

test('客观目录失败可重试，晚到、离页、换岗和过期结果不能回填', async () => {
  let release;
  let result = new Promise(resolve => { release = resolve; });
  const { page, snapshot, count, pick } = fixture({ respond: () => result });
  page.onLoad({ subApp: 'scoring' });
  const first = page.loadObjectiveAccess();
  result = directory([]);
  await page.loadObjectiveAccess();
  release(directory([entry]));
  await first;
  assert.deepEqual(keys(page), ['scoring']);
  result = { status: 'error' };
  await page.loadObjectiveAccess();
  assert.ok(page.data.objectiveAccessError);
  result = directory([entry]);
  page.retryWorkspaceAccess();
  await flush();
  assert.equal(count('listObjectiveScoreItems'), 4);
  assert.equal(page.data.objectiveAccessError, '');
  await pick('objective');
  page._initialObjectiveDirectory.expires = 0;
  assert.equal(page.takeObjectiveDirectory(), null);
  page.data.activeTab = 'scoring';
  await page.loadObjectiveAccess();
  await pick('objective');
  snapshot.contextId = 'second';
  assert.equal(page.takeObjectiveDirectory(), null);
  result = new Promise(resolve => { release = resolve; });
  const late = page.loadObjectiveAccess();
  page.onHide();
  release(directory([]));
  await late;
  assert.equal(page.data.objectiveAvailable, true);
});

test('后台刷新移除录入任务时保留当前编辑，结束编辑后安全回落到有效页签', async () => {
  const { page, pick } = fixture();
  page.onLoad({ subApp: 'scoring' });
  page.updateObjectiveAccess(true);
  await pick('objective');
  page.onObjectiveStateChange({ detail: { editing: true } });
  page.updateObjectiveAccess(false);
  page.selectComponent = () => ({ confirmDeparture: async () => false });
  await pick('scoring');
  assert.equal(page.data.activeTab, 'objective');
  page.onObjectiveStateChange({ detail: { editing: false } });
  assert.deepEqual(keys(page), ['scoring']);
  assert.equal(page.data.activeTab, 'scoring');
});

test('主观评分按实际任务与活动切换需求保留，公示未授权时不抢占页签', () => {
  const { page } = fixture();
  page.onLoad({ subApp: 'scoring' });
  page.rebuildUserTabs(false, { publicationResultsPending: true, publicationMeritPending: true,
    scoringActivities: [{ id: 'x' }], canManageSubApp: true });
  assert.deepEqual(keys(page), ['scoring', 'management']);
  page.processRateTargetsResult({ status: 'success', targets: [] });
  assert.deepEqual(keys(page), ['management']);
  page.rebuildUserTabs(true, { scoringActivities: [{ id: 'x' }, { id: 'y' }] });
  assert.deepEqual(keys(page), ['scoring', 'management']);
  page.rebuildUserTabs(true, { hasViewPerm: true, publicationResultsPending: false, publicationMeritPending: false });
  assert.deepEqual(keys(page), ['results', 'management']);
  page.processRateTargetsResult({ status: 'success', targets: [{ id: 'x', targetKind: 'object', scoreStatus: 'scored' }] });
  assert.deepEqual(keys(page), ['scoring', 'results', 'management']);
  page.rebuildUserTabs(true, { activeTab: 'results' });
  page.rebuildUserTabs(true, { hasViewPerm: false, publicationResultsFailed: true });
  assert.deepEqual(keys(page), ['scoring', 'management']);
  assert.equal(page.data.activeTab, 'scoring');
});

test('评分列表后台刷新时，暂时无法读取保留名单，明确无规则或撤权清空历史入口', () => {
  const { page } = fixture();
  page.onLoad({ subApp: 'scoring' });
  page.updateObjectiveAccess(true);
  for (const status of ['missing_rule', 'invalid_scorer', 'invalid_role', 'forbidden', 'no_permission']) {
    page.processRateTargetsResult({ status: 'success', targets: [{ id: 'old', targetKind: 'object', scoreStatus: 'scored' }] });
    page.processRateTargetsResult({ status: 'error' }, { preserveExisting: true });
    assert.equal(page.data.scoringStats.scored, 1);
    page.processRateTargetsResult({ status }, { preserveExisting: true });
    assert.deepEqual(keys(page), ['objective']);
    assert.equal(page.data.scoringStats.total, 0);
    assert.equal(page.data.targetGroups.length, 0);
  }
});

test('管理、审核及通讯录按独立授权显示，目录撤权后回到本人资料', async () => {
  let permissions = access([], ['audit.templates.create']);
  const { page, pick } = fixture({ access: () => permissions });
  page._isPageVisible = true;
  page.data.hasUser = true;
  page.onLoad({ subApp: 'audit' });
  await page.loadManagementAccess();
  assert.deepEqual(keys(page), ['management']);
  permissions = access(['audit.submissions.read']);
  await page.loadManagementAccess();
  assert.deepEqual(keys(page), ['audit']);
  assert.equal(page.data.auditHistoryAvailable, true);
  assert.equal(page.data.auditPendingAvailable, false);
  permissions = access(['audit.submissions.approve']);
  await page.loadManagementAccess();
  assert.equal(page.data.auditHistoryAvailable, false);
  assert.equal(page.data.auditPendingAvailable, true);
  page._subApp = 'hr';
  page.applySubAppFilter();
  permissions = access(['contacts.entries.read']);
  await page.loadManagementAccess();
  await pick('directory');
  assert.equal(page.data.activeTab, 'directory');
  permissions = access();
  await page.loadManagementAccess();
  assert.deepEqual(keys(page), ['profile']);
  assert.equal(page.data.activeTab, 'profile');
});
