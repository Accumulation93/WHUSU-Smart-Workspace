'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

global.wx = { getStorageSync(key) {
  if (key === 'authSession') return { orgId: 'org', contextId: 'admin-org', role: 'admin', version: 1 };
  return '';
} };
global.Behavior = definition => definition;
const api = require('../miniprogram/utils/api');
const orgSession = require('../miniprogram/utils/orgSession');
const auth = require('../miniprogram/utils/authContext');
const toast = require('../miniprogram/utils/appToast');
toast.showToast = () => {};
auth.getRuntimeProfile = () => ({ id: 'admin', adminLevel: 'admin' });
let cloud;
api.callFunction = ({ name, data }) => cloud(name, data);
const workbench = require('../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior');
const capabilities = ['hr.people.read', 'auth.accounts.read', 'hr.departments.read', 'hr.identities.read', 'hr.workGroups.read'];
const directory = ['listHrInfo', 'listHrGovernance', 'listHrProfileAdminData'];
const tabEvent = tab => ({ currentTarget: { dataset: { tab } } });
const flushed = () => new Promise(resolve => setImmediate(resolve));

function setup(tab, allowed = capabilities) {
  const page = { _pageVisible: true, _subApp: 'hr', _requestedTab: tab, data: {} };
  for (const behavior of [...workbench.behaviors, workbench]) {
    Object.assign(page.data, JSON.parse(JSON.stringify(behavior.data || {})));
    Object.assign(page, behavior.methods);
  }
  page.setData = function (values, done) {
    for (const [path, value] of Object.entries(values)) {
      const keys = path.split(/[.\[\]]/).filter(Boolean);
      const key = keys.pop();
      keys.reduce((obj, part) => obj[part], this.data)[key] = value;
    }
    if (done) done.call(this);
  };
  const rows = Array.from({ length: 151 }, (_, i) => ({
    id: 'm' + i, hrId: 'm' + i, personId: 'p' + i, name: 'M' + i, membershipStatus: 'active'
  }));
  const calls = [];
  const failures = new Map();
  const department = { id: 'dep', name: 'D' };
  const group = { id: 'group', departmentId: 'dep', name: 'G' };
  cloud = page.callCloud = async (name, data = {}) => {
    const key = data.kind ? name + '/' + data.kind : name;
    calls.push(key);
    if (failures.has(key)) {
      if (failures.get(key)) return failures.get(key);
      throw new Error(key);
    }
    switch (name) {
      case 'listAuthorizedDictionary': return { status: 'success', list: [data.kind === 'work_group' ? group : { id: data.kind }] };
      case 'listDepartments': return { status: 'success', departments: [department] };
      case 'listIdentities': return { status: 'success', identities: [{ id: 'i' }] };
      case 'listWorkGroups': return { status: 'success', workGroups: [group] };
      case 'listHrInfo': return { status: 'success', list: rows };
      case 'listHrGovernance':
      case 'listHrProfileAdminData': return { status: 'success', rows };
      default: throw new Error(name);
    }
  };
  const bootstrap = () => page.bootstrapPage({ mode: 'enforced', role: 'admin', capabilities: allowed, grantedCapabilities: allowed });
  return { page, calls, failures, bootstrap };
}

for (const [tab, expected] of Object.entries({
  hrInfo: ['listDepartments', 'listIdentities', 'listWorkGroups'],
  departments: ['listAuthorizedDictionary/department', 'listIdentities', 'listWorkGroups'],
  identities: ['listDepartments', 'listAuthorizedDictionary/identity', 'listWorkGroups'],
  workGroups: ['listDepartments', 'listIdentities', 'listAuthorizedDictionary/work_group']
})) {
  test('直达 ' + tab + ' 时只读一次所需字典，保持授权目录和普通候选的范围', async () => {
    const { page, bootstrap, calls } = setup(tab);
    await Promise.all([bootstrap(), bootstrap()]);
    assert.equal(page.data.activeTab, tab);
    assert.deepEqual(calls.sort(), [...expected, ...directory].sort());
    if (tab === 'departments') assert.equal(page.data.managedDepartmentList[0].id, 'department');
    if (tab === 'identities') assert.equal(page.data.managedIdentityList[0].id, 'identity');
    if (tab === 'workGroups') assert.equal(page.data.managedWorkGroupList[0].departmentName, 'D');
    assert.equal(page.data.hrProfileResultCount, 151);
  });
}

test('仅可管理职能组时只加载部门候选及授权职能组，错误仍可重试', async () => {
  const { page, bootstrap, calls, failures } = setup('workGroups', ['hr.workGroups.read']);
  failures.set('listAuthorizedDictionary/work_group', null);
  await bootstrap();
  assert.deepEqual(calls, ['listDepartments', 'listAuthorizedDictionary/work_group']);
  assert.equal(page.data.dictionaryLoadState.workGroups.status, 'error');
  failures.clear();
  await page.retryWorkGroupList();
  assert.equal(page.data.managedWorkGroupList[0].departmentName, 'D');
  assert.equal(page.data.dictionaryLoadState.workGroups.status, 'ready');
});

for (const grants of [capabilities, ['auth.accounts.read']]) {
  test('重按成员页保留全部 151 行，刷新仍读最新资料 ' + grants[0], async () => {
    const { page, calls, bootstrap } = setup('hrInfo', grants);
    await bootstrap();
    const expected = page.data.canBrowseHrInfo ? directory : ['listHrGovernance'];
    if (!page.data.canBrowseHrInfo) assert.deepEqual(calls, expected);
    while (page.data.hrProfileHasMore) {
      page._hrProfileLoadMoreAt = 0;
      page.loadMoreHrProfileRows();
    }
    assert.equal(page.data.hrProfileRows.length, 151);
    calls.length = 0;
    page.switchTab(tabEvent('hrInfo'));
    await flushed();
    assert.deepEqual(calls, []);
    assert.equal(page.data.hrProfileVisibleCount, 151);
    assert.equal(page.data.hrProfileRows.length, 151);
    await page._refreshActiveOrganizationTab('hrInfo');
    assert.deepEqual(calls.sort(), [...expected].sort());
    calls.length = 0;
    orgSession.invalidateRequests(page);
    page.switchTab(tabEvent('hrInfo'));
    await flushed();
    assert.deepEqual(calls.sort(), [...expected].sort());
  });
}

for (const [name, response] of [
  ...directory.map(name => [name, null]),
  ['listHrInfo', { status: 'forbidden' }],
  ['listHrGovernance', { status: 'success' }],
  ['listHrProfileAdminData', { status: 'success', rows: [], hasMore: true }]
]) {
  test(name + ' ' + JSON.stringify(response) + ' 未完整读取时仍可重试，成功后再点不重复', async () => {
    const { page, calls, bootstrap, failures } = setup('hrInfo');
    failures.set(name, response);
    await bootstrap();
    failures.clear();
    calls.length = 0;
    page.switchTab(tabEvent('hrInfo'));
    await flushed();
    assert.deepEqual(calls.sort(), [...directory].sort());
    calls.length = 0;
    page.switchTab(tabEvent('hrInfo'));
    await flushed();
    assert.deepEqual(calls, []);
    page.switchTab(tabEvent('departments'));
    await flushed();
    calls.length = 0;
    page.switchTab(tabEvent('hrInfo'));
    await flushed();
    assert.deepEqual(calls.sort(), [...directory].sort());
  });
}
