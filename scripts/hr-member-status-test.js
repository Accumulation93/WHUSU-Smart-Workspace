'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// 使用服务端真实逐字段投影，不启动数据库或网络。
const model = {};
const filename = require.resolve('../server/src/core/models/hrAuthorization');
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { module: model, require: () => ({}) }, { filename });
const { basics, profileRow } = model.exports;
global.wx = { getStorageSync() { return ''; } };
global.Behavior = definition => definition;
const api = require('../miniprogram/utils/api');
let request;
api.callFunction = ({ name, data }) => request(name, data);
const auth = require('../miniprogram/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const directory = require('../miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
const { emptyHrProfileFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
const admin = require('../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const accountCopy = require('../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const toast = require('../miniprogram/utils/appToast');
const event = hrId => ({ currentTarget: { dataset: { hrId, id: hrId } } });

function fixture(profile) {
  const members = ['A', 'B', 'C'].map(id => ({
    row: { id, name: 'Record-' + id, membership_status: id === 'A' ? 'active' : 'left' },
    fields: new Set(id === 'C' ? ['name'] : ['name', 'membershipStatus']),
    writableFields: new Set(), reviewGrants: [], assignments: []
  }));
  const profiles = members.map(m => profileRow({ membershipStatus: m.row.membership_status }, m, [], ''));
  const accounts = members.map(m => ({
    ...basics(m), hrId: m.row.id, canVerifyIdentity: false, canGlobalAccountManage: false, canRecoverAccount: false
  }));
  for (const rows of [profiles, accounts]) assert.equal(Object.hasOwn(rows[2], 'membershipStatus'), false);
  const calls = [];
  const grants = {};
  request = async (name, data) => {
    calls.push(name);
    if (name === 'listHrProfileAdminData') return { status: 'success', rows: structuredClone(profiles) };
    if (name === 'listHrGovernance') return { status: 'success', rows: structuredClone(accounts) };
    if (name === 'getHrPersonDetail') {
      return { status: 'success', profile: profiles.find(row => row.id === data.hrId), ...grants };
    }
    if (name === 'listPersonIdentities') return { status: 'success', organizations: [] };
    throw new Error(name);
  };
  const page = {
    ...auth.methods, ...directory.methods, callCloud: request, _pageVisible: true,
    data: {
      hasPermission: true, activeTab: 'hrInfo', hrInfoMode: 'profiles',
      canBrowseHrInfo: profile, canReadAuthGovernance: true, authorizationEnforced: true,
      canManageHrPeople: true, canGlobalAccountManage: true, canVerifyIdentity: true, canRecoverAccounts: true,
      hrProfileFilters: emptyHrProfileFilters(), hrProfileRows: [], loadingMap: {}, localeCopy: admin
    },
    setLoading(key, value) { this.data.loadingMap[key] = value; },
    setData(patch, done) {
      for (const [path, value] of Object.entries(patch)) {
        const keys = path.split(/[.\[\]]/).filter(Boolean);
        const last = keys.pop();
        keys.reduce((obj, key) => obj[key], this.data)[last] = value;
      }
      if (done) done();
    }
  };
  const load = () => profile ? page.loadHrProfileAdminData() : page.loadHrGovernanceDirectory();
  return { page, load, calls, profiles, accounts, grants };
}

test('只读资料没有账号状态，授予目录权限后读取失败保留未知提示', async () => {
  const { page, load, calls, profiles } = fixture(true);
  profiles[0].personId = 'legacy';
  page.data.canReadAuthGovernance = false;
  await load();
  assert.equal(calls.includes('listHrGovernance'), false);
  assert.equal(page.data.hrProfileRows.every(row => !row.showAccountState), true);
  assert.equal(page.data.hrProfileFilterOptions.searchFields.some(item => item.value === 'accountStatus'), false);
  assert.deepEqual(page.data.hrProfileFilterOptions.accountStates, []);
  page.onHrProfileKeywordInput({ detail: { value: accountCopy.accountStateUnknown } });
  assert.deepEqual(page.data.hrProfileRows, []);
  page.resetHrProfileFilters();
  await page.openHrPersonDetail(event('A'));
  assert.equal(page.data.detailHrGovernance.showAccountState, false);
  page.data.canReadAuthGovernance = true;
  const original = request;
  request = async (name, data) => name === 'listHrGovernance' ? { status: 'error' } : original(name, data);
  await load();
  assert.equal(page.data.hrGovernanceUnavailable, true);
  assert.equal(page.data.hrProfileRows.every(row => row.showAccountState && !row.governanceAvailable
    && row.accountStateText === accountCopy.accountStateUnknown), true);
  await page.openHrPersonDetail(event('C'));
  assert.equal(page.data.detailHrGovernance.showAccountState, true);
  assert.equal(page.data.detailHrGovernance.accountStateText, accountCopy.accountStateUnknown);
  const index = page.data.hrProfileFilterOptions.searchFields.findIndex(item => item.value === 'accountStatus');
  assert.ok(index >= 0);
  page.onHrProfileSearchFieldChange({ detail: { value: index } });
  page.onHrProfileFilterGroupChange({ detail: { field: 'accountStates', value: ['unknown'] } });
  assert.equal(page.data.hrProfileRows.length, 3);
  page.data.canReadAuthGovernance = false;
  await load();
  assert.equal(page.data.hrProfileFilters.searchField, 'all');
  assert.deepEqual(page.data.hrProfileFilters.accountStates, []);
  assert.equal(page.data.hrProfileRows.length, 3);
});

test('只有账号目录明确返回空编号且待认证时才展示未创建账号', async () => {
  const { page, accounts, load } = fixture(true);
  for (const account of accounts) account.auth = { status: 'pending_verification' };
  accounts[0].accountId = '';
  accounts[1].accountId = 'existing';
  await load();
  const labels = () => page.data.hrProfileRows.map(row => row.accountStateText);
  assert.deepEqual(labels(), [accountCopy.accountNotCreated, accountCopy.accountPendingVerification, accountCopy.accountStateUnknown]);
  for (const row of page.data.hrProfileRows) {
    await page.openHrPersonDetail(event(row.id));
    assert.equal(page.data.detailHrGovernance.accountStateText, row.accountStateText);
  }
  accounts[0].auth.status = 'unavailable';
  accounts[1].accountId = null;
  accounts[2].accountId = '  ';
  await load();
  assert.deepEqual(labels(), Array(3).fill(accountCopy.accountStateUnknown));
});

for (const profile of [true, false]) {
  const label = profile ? '成员资料' : '账号目录';
  test(label + ' 读取失败保留搜索，点击重新加载只重读当前名单一次', async t => {
    const notices = [];
    t.mock.method(toast, 'showToast', item => notices.push(item.title));
    const { page, load, profiles, accounts } = fixture(profile);
    const { data } = page;
    data.canReadAuthGovernance = !profile;
    data.hrProfileFilters.keyword = 'Record-B';
    const reads = [];
    let finish;
    page.callCloud = request = name => {
      reads.push(name);
      return new Promise(resolve => { finish = resolve; });
    };
    page.retryHrDirectory();
    assert.deepEqual(reads, []);
    const initial = load();
    assert.equal(data.hrDirectoryRetry, false);
    finish({ status: 'error', message: 'internal details' });
    await initial;
    assert.equal(notices.length, 1);
    assert.notEqual(notices[0], 'internal details');
    assert.equal(data.hrDirectoryRetry, true);
    for (const change of [
      { activeTab: 'rules' }, { hrInfoMode: 'policy' }, { hasPermission: false }, { permissionNotice: 'blocked' },
      { canReadAuthGovernance: false, canBrowseHrInfo: false }, { savingDetailHr: true }, { authActionLoadingKey: 'busy' },
      { loadingMap: { profile: true } }, { loadingMap: { saveHr: true } }, { hrProfileRows: [{ id: 'old' }] }
    ]) {
      page.data = { ...data, ...change };
      page.retryHrDirectory();
    }
    page.data = data;
    page._pageVisible = false;
    page.retryHrDirectory();
    page._pageVisible = true;
    assert.equal(reads.length, 1);
    const retry = page.retryHrDirectory();
    assert.equal(data.hrDirectoryRetry, false);
    page.retryHrDirectory();
    assert.deepEqual(reads, Array(2).fill(profile ? 'listHrProfileAdminData' : 'listHrGovernance'));
    finish({ status: 'success', rows: profile ? profiles : accounts });
    await retry;
    assert.equal(data.hrDirectoryComplete, true);
    assert.equal(data.hrDirectoryRetry, false);
    assert.equal(data.hrProfileFilters.keyword, 'Record-B');
    assert.deepEqual(data.hrProfileRows.map(row => row.id), ['B']);
    page.onHrProfileKeywordInput({ detail: { value: 'no-match' } });
    page.retryHrDirectory();
    assert.equal(reads.length, 2);
  });

  test(label + ' 失效、撤权、静默取消和迟到结果不会产生重试操作', async t => {
    t.mock.method(toast, 'showToast', () => {});
    const { page, load } = fixture(profile);
    const { data } = page;
    data.canReadAuthGovernance = !profile;
    for (const error of [{ statusCode: 401 }, { statusCode: 403 }, { status: 'session_expired' },
      { code: 'authorization_forbidden' }, { status: 'org_context_required' }, { silent: true }]) {
      page.callCloud = request = async () => { throw error; };
      await load();
      assert.equal(data.hrDirectoryRetry, false);
    }
    let late;
    page.callCloud = request = () => new Promise(resolve => { late = resolve; });
    const first = load();
    page.callCloud = request = async () => ({ status: 'success', rows: [] });
    await load();
    late({ status: 'error' });
    await first;
    assert.equal(data.hrDirectoryRetry, false);
    assert.equal(data.hrDirectoryComplete, true);
    let attempts = 0;
    page.callCloud = request = async () => { attempts++; return { status: 'error' }; };
    await load();
    assert.equal(data.hrDirectoryRetry, true);
    require('../miniprogram/utils/orgSession').invalidateRequests(page);
    page.retryHrDirectory();
    assert.equal(attempts, 1);
  });

  test(label + ' 只在完整读取后区分空目录与无匹配成员', async t => {
    t.mock.method(toast, 'showToast', () => {});
    const { page, load, profiles, accounts } = fixture(profile);
    const { data } = page;
    const source = profile ? profiles : accounts;
    const original = request;
    const target = profile ? 'listHrProfileAdminData' : 'listHrGovernance';
    const respond = response => {
      page.callCloud = request = (name, body) => name === target ? response : original(name, body);
    };
    await load();
    assert.equal(data.hrDirectoryComplete, true);
    assert.equal(data.hrDirectoryHasMembers, true);
    page.onHrProfileKeywordInput({ detail: { value: 'no-match' } });
    assert.deepEqual(data.hrProfileRows, []);
    assert.equal(data.hrDirectoryHasMembers, true);
    if (profile) {
      request = async () => ({ status: 'error' });
      await load();
      assert.equal(data.hrGovernanceUnavailable, true);
      assert.equal(data.hrDirectoryComplete, true);
      assert.equal(data.hrDirectoryHasMembers, true);
    }
    page.resetHrProfileFilters();
    assert.equal(data.hrProfileRows.length, 3);
    source.length = 0;
    await load();
    assert.equal(data.hrDirectoryComplete, true);
    assert.equal(data.hrDirectoryHasMembers, false);
    assert.equal(data.hrDirectoryRetry, false);
    assert.deepEqual(data.hrProfileRows, []);
    for (const result of [
      { status: 'success', rows: [], hasMore: true },
      { status: 'success', rows: [], totals: { total: 2 } },
      { status: 'success' }, { status: 'error' }
    ]) {
      let finish;
      respond(new Promise(resolve => { finish = resolve; }));
      const loading = load();
      assert.equal(data.loadingMap.profile, true);
      assert.equal(data.hrDirectoryComplete, false);
      finish(result);
      await loading;
      assert.equal(data.loadingMap.profile, false);
      assert.equal(data.hrDirectoryComplete, false);
      assert.equal(data.hrDirectoryRetry, true);
    }
    respond({ status: 'success', rows: [] });
    await load();
    assert.equal(data.hrDirectoryComplete, true);
    assert.equal(data.hrDirectoryHasMembers, false);
  });

  test(label + ' 在混合权限下区分单项授权、只读资料和未取得状态', async () => {
    const { page, load, accounts } = fixture(profile);
    Object.assign(accounts[0], {
      accountOperations: { read: false, unbindWechat: true }, auth: { status: 'verified', hasActiveBinding: true },
      personId: 'pA', accountId: 'aA'
    });
    accounts[1].accountOperations = { read: false, unbindWechat: false };
    accounts[2].accountOperations = { read: true };
    await load();
    const [allowed, limited, unknown] = page.data.hrProfileRows;
    assert.equal(allowed.showAccountState, true);
    assert.equal(allowed.accountStateText, accountCopy.copy_8e4abe3d58);
    assert.equal(allowed.canUnbindWechat, true);
    assert.equal(limited.showAccountState, false);
    assert.equal(limited.governanceAvailable, false);
    assert.equal(limited.accountStateText, accountCopy.accountStateUnknown);
    assert.equal(unknown.showAccountState, true);
    assert.equal(unknown.governanceAvailable, false);
    assert.equal(unknown.accountStateText, accountCopy.accountStateUnknown);
    const ids = () => page.data.hrProfileRows.map(row => row.id);
    page.onHrProfileKeywordInput({ detail: { value: accountCopy.accountStateUnknown } });
    assert.deepEqual(ids(), ['C']);
    const index = page.data.hrProfileFilterOptions.searchFields.findIndex(item => item.value === 'accountStatus');
    assert.ok(index >= 0);
    page.onHrProfileSearchFieldChange({ detail: { value: index } });
    assert.deepEqual(ids(), ['C']);
    page.resetHrProfileFilters();
    page.onHrProfileFilterGroupChange({ detail: { field: 'accountStates', value: ['unknown'] } });
    assert.deepEqual(ids(), ['C']);
    page.resetHrProfileFilters();
    await page.openHrPersonDetail(event('B'));
    assert.equal(page.data.detailHrGovernance.showAccountState, false);
    accounts[2].auth = {};
    await load();
    assert.equal(page.data.hrProfileRows[2].accountStateText, accountCopy.accountStateUnknown);
  });

  test(label + ' 仅见姓名时卡片和详情均不补在职，筛选、搜索与计数只取已知状态', async () => {
    const { page, load, calls } = fixture(profile);
    await load();
    const { data } = page;
    const ids = () => data.hrProfileRows.map(row => row.id);
    assert.deepEqual(ids(), ['A', 'B', 'C']);
    assert.equal(data.hrDirectoryBoard, null);
    const [active, left, hidden] = data.hrProfileRows;
    assert.equal(active.membershipStatus, 'active');
    assert.equal(left.membershipStatus, 'left');
    assert.deepEqual(data.hrProfileRows.map(row => row.canEditMember), [true, false, false]);
    assert.equal(hidden.membershipStatus, '');
    assert.equal(hidden.membershipStatusText, '');
    assert.equal(hidden.isFormer, false);
    assert.equal(hidden.canSelectForAuth, false);
    page.toggleHrMemberSelection(event('C'));
    assert.deepEqual(data.selectedHrMemberIds, []);
    for (const row of [active, left]) {
      page.onHrProfileFilterGroupChange({ detail: { field: 'membershipStatuses', value: [row.membershipStatus] } });
      assert.deepEqual(ids(), [row.id]);
      assert.equal(data.hrDirectoryBoard.value, 1);
      page.resetHrProfileFilters();
      page.onHrProfileKeywordInput({ detail: { value: row.membershipStatusText } });
      assert.deepEqual(ids(), [row.id]);
      page.onHrProfileSearchFieldChange({ detail: { value: data.hrProfileFilterOptions.searchFields.findIndex(item => item.value === 'membershipStatus') } });
      assert.deepEqual(ids(), [row.id]);
      page.resetHrProfileFilters();
      await page.openHrPersonDetail(event(row.id));
      assert.equal(data.detailHrMembershipStatus, row.membershipStatus);
      assert.equal(data.detailHrReadOnly, row === left);
    }
    await page.openHrPersonDetail(event('C'));
    assert.equal(data.detailHrMembershipStatus, '');
    assert.equal(data.detailHrReadOnly, false);
    assert.equal(data.detailCanManagePeople, false);
    assert.equal(data.detailCanReviewProfiles, false);
    assert.equal(calls.includes('admin/auth/security'), false);
    page.onHrProfileKeywordInput({ detail: { value: hidden.name } });
    assert.deepEqual(ids(), ['C']);
    assert.equal(data.hrDirectoryBoard, null);
  });

  test(label + ' 未返回状态时只保留明确授权的账号操作，单选和全选均按行判断', async () => {
    const { page, load, profiles, accounts } = fixture(profile);
    for (const rows of [profiles, accounts]) {
      delete rows[0].membershipStatus;
      rows[2].membershipStatus = 'unknown';
    }
    for (const account of accounts) Object.assign(account, {
      personId: 'p' + account.id, accountId: 'a' + account.id, auth: { status: 'verified', hasActiveBinding: true }
    });
    accounts[0].accountOperations = { manageRecoveryCode: true, unbindWechat: true };
    await load();
    assert.deepEqual(page.data.hrProfileRows.map(row => row.canSelectForAuth), [true, false, false]);
    assert.deepEqual(page.data.hrProfileRows.map(row => row.canUnbindWechat), [true, false, false]);
    page.selectAllFilteredHrMembers();
    assert.deepEqual(page.data.selectedHrMemberIds, ['A']);
    page.toggleHrMemberSelection(event('C'));
    assert.deepEqual(page.data.selectedHrMemberIds, ['A']);
    page.patchHrGovernance('pA', { hasRecoveryCode: true });
    assert.equal(page.data.hrProfileRows[0].membershipStatusText, '');
    assert.equal(page.data.hrProfileRows[0].canRevokeRecovery, true);
    assert.equal(page.data.hrDirectoryBoard, null);
    await page.openHrPersonDetail(event('C'));
    assert.equal(page.data.detailHrMembershipStatus, '');
    assert.equal(page.canOperateHrAccount('freeze'), false);
    assert.equal(page.canLoadHrAccountSecurity(page.data.detailHrGovernance), false);
    await page.openHrPersonDetail(event('A'));
    assert.equal(page.canOperateHrAccount('unbindWechat'), true);
    assert.equal(page.data.detailHrMembershipStatus, '');
  });

  test(label + ' 所有任职状态不可见时撤下空筛选项，并保留明确授权的清口令操作', async () => {
    const { page, load, profiles, accounts } = fixture(profile);
    await load();
    page.onHrProfileFilterGroupChange({ detail: { field: 'membershipStatuses', value: ['active'] } });
    for (const row of [...profiles, ...accounts]) delete row.membershipStatus;
    Object.assign(accounts[0], {
      personId: 'pa', accountId: 'aa', accountOperations: { revokePassphrase: true },
      auth: { status: 'verified', hasPassphrase: true }
    });
    await load();
    const options = page.data.hrProfileFilterOptions;
    assert.deepEqual(options.membershipStatuses, []);
    assert.equal(options.searchFields.some(item => item.value === 'membershipStatus'), false);
    assert.equal(options.sortModes.some(item => item.value === 'membership_status'), false);
    assert.deepEqual(page.data.hrProfileFilters.membershipStatuses, []);
    assert.equal(page.data.hrProfileRows.length, 3);
    await page.openHrPersonDetail(event('A'));
    assert.equal(page.data.detailHrMembershipStatus, '');
    assert.equal(page.data.detailHrSecurity.passphraseSet, true);
    assert.equal(page.canOperateHrAccount('revokePassphrase'), true);
    assert.equal(page.canOperateHrAccount('resetPassphrase'), false);
  });
}

test('未获准查看状态时保留服务端逐字段编辑和审核权限', async () => {
  const { page, load, grants, accounts, profiles } = fixture(true);
  delete profiles[0].membershipStatus;
  delete accounts[0].membershipStatus;
  profiles[0].canManagePeople = true;
  Object.assign(grants, {
    writableFieldIds: ['f'], canReviewProfiles: true,
    template: { fields: [{ id: 'f', type: 'text' }, { id: 'g', type: 'text' }] }
  });
  await load();
  assert.equal(page.data.hrProfileRows[0].canEditMember, true);
  assert.equal(page.data.hrProfileRows[2].canEditMember, false);
  await page.openHrPersonDetail(event('A'));
  assert.equal(page.data.detailHrMembershipStatus, '');
  assert.equal(page.data.detailCanManagePeople, true);
  assert.equal(page.data.detailCanReviewProfiles, true);
  assert.deepEqual(page.data.detailHrTemplate.fields.map(field => field.writable), [true, false]);
});

test('离任要求明确在职且有管理权限，确认期间失去状态后不再提交', async t => {
  const { page, load, profiles, calls } = fixture(true);
  const dialogs = [];
  t.mock.method(toast, 'showModal', payload => dialogs.push(payload));
  await load();
  page.deleteHr(event('C'));
  assert.equal(dialogs.pop().showCancel, false);
  page.deleteHr(event('A'));
  const confirm = dialogs.pop().success;
  delete profiles[0].membershipStatus;
  await load();
  await confirm({ confirm: true });
  assert.equal(dialogs.pop().showCancel, false);
  assert.equal(calls.includes('deleteHrInfo'), false);
});

test('小程序卡片和详情仅展示可见的状态，离任操作要求明确在职', () => {
  const template = fs.readFileSync(require.resolve('../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  assert.match(template, /wx:if="\{\{item\.membershipStatusText\}\}"[^\n]*\{\{item\.membershipStatusText\}\}/);
  assert.match(template, /wx:if="\{\{detailHrMembershipStatus\}\}"[^\n]*localeCopy\.hrMembershipActive/);
  assert.match(template, /class="hr-member-chips" wx:if="\{\{item\.membershipStatusText \|\| item\.showAccountState \|\| item\.auditStatusText\}\}"/);
  assert.match(template, /wx:if="\{\{item\.showAccountState\}\}"[^\n]*\{\{item\.accountStateText\}\}/);
  assert.match(template, /wx:if="\{\{detailHrGovernance\.showAccountState\}\}"[^\n]*\{\{detailHrGovernance\.accountStateText\}\}/);
  assert.match(template, /wx:if="\{\{canManageHrPeople && item\.membershipStatus === 'active'\}\}"[^\n]*catchtap="deleteHr"/);
});

test('目录计数与空态必须在加载结束、目录完整且有权限后出现', () => {
  const template = fs.readFileSync(require.resolve('../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  const list = template.slice(template.indexOf('class="list-card hr-directory-results"'), template.indexOf('class="list-card auth-policy-panel"'));
  assert.match(list, /hrDirectoryComplete && !permissionNotice && !loadingMap\.profile\}\}">\s*<view[^\n]+hrProfileResultSummary/);
  assert.match(list, /wx:if="\{\{loadingMap\.profile\}\}"[^]*?<block wx:else>[^]*?wx:if="\{\{hrDirectoryComplete && !permissionNotice && !hrProfileRows\.length\}\}">\{\{hrDirectoryHasMembers \? localeCopy\.copy_e1c977eb9b : localeCopy\.copy_e4b2684dfe\}\}/);
  assert.match(list, /hrDirectoryRetry && !permissionNotice && !hrProfileRows\.length && \(canBrowseHrInfo \|\| canReadAuthGovernance\)[^\n]*catchtap="retryHrDirectory"[^\n]*\{\{localeCopy\.dictionaryRetry\}\}/);
});
