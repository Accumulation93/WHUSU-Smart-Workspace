'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

global.wx = {};
global.Behavior = definition => definition;
const api = require('../../../../../utils/api');
const session = require('../../../../../utils/orgSession');
const tableFile = require('../../../../../utils/tableFile');
let current;
api.callFunction = ({ name, data }) => current.request(name, data);
api.showShortToast = () => {};
tableFile.saveAndShareFile = async () => { current.shared++; };
const { emptyHrProfileFilters } = require('../modules/adminUtils');
const auth = require('../modules/authPersonnelBehavior');
const directory = require('../modules/hrInfoBehavior');
const event = dataset => ({ currentTarget: { dataset } });
const settle = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, count, status = 'verified', limited = null) {
  t.mock.method(session, 'getSnapshot', () => ({ orgId: 'org-sim' }));
  t.mock.method(session, 'beginRequest', () => ({}));
  t.mock.method(session, 'isRequestCurrent', () => true);
  const accountOperations = limited || { read: true, freeze: true, unbindWechat: true, manageRecoveryCode: true };
  const rows = Array.from({ length: count }, (_, index) => {
    const id = String(index).padStart(3, '0');
    return {
      id, hrId: id, name: '模拟' + id, personId: 'p-' + id, accountId: 'a-' + id,
      membershipStatus: 'active', organizationId: 'org-sim', accountOperations,
      ...(accountOperations.unbindWechat ? { wxBindStatus: 'bound' } : {}),
      auth: limited ? { status, ...(limited.revokePassphrase ? { hasPassphrase: true } : {}) }
        : { status, hasActiveBinding: true, hasBindingHistory: true },
      assignments: [], assignmentCount: 0, currentValues: { extra: 'sample' }
    };
  });
  const calls = [], patches = [];
  let sessions = [{ id: 'one', deviceLabel: 'Test device', lastSeenAt: new Date(Date.UTC(2026, 11, 12, 2, 30)).toISOString() }];
  async function request(name, data) {
    calls.push({ name, data });
    switch (name) {
      case 'listHrGovernance':
      case 'listHrProfileAdminData': return { status: 'success', rows: structuredClone(rows) };
      case 'admin/auth/security':
        if (limited) return accountOperations.revokeSession ? { status: 'success', accountOperations, sessions } : { status: 'forbidden' };
        return { status: 'success', accountOperations, passphraseSet: true, sessions: [], devices: [] };
      case 'admin/auth/security/passphrase/revoke':
        rows.find(row => row.personId === data.personId).auth.hasPassphrase = false;
        return { status: 'success' };
      case 'admin/auth/security/sessions/revoke':
        sessions = sessions.filter(session => session.id !== data.sessionId);
        return { status: 'success', revokedCount: 1 };
      case 'getHrPersonDetail': return { status: 'success', profile: rows.find(row => row.id === data.hrId), template: { fields: [] } };
      case 'listPersonIdentities': return { status: 'success', organizations: [] };
      case 'admin/auth/accounts': {
        const row = rows.find(item => item.personId === data.personId);
        row.auth.status = data.action === 'freeze' ? 'frozen' : 'verified';
        return { status: 'success', accountStatus: row.auth.status };
      }
      case 'unbindHrWechat': {
        const row = rows.find(item => item.hrId === data.hrId);
        row.auth.hasActiveBinding = false;
        row.wxBindStatus = 'unbound';
        return { status: 'success', unbound: true };
      }
      case 'buildTableFile': return { status: 'success', fileBase64: 'c2FtcGxl' };
      default: throw new Error(name);
    }
  }
  current = { request, shared: 0 };
  const page = {
    ...auth.methods, ...directory.methods, _pageVisible: true, callCloud: request, setLoading() {},
    data: {
      hasPermission: true, activeTab: 'hrInfo', hrInfoMode: 'profiles',
      authorizationEnforced: true, canBrowseHrInfo: !limited, canReadAuthGovernance: true,
      canGlobalAccountManage: !limited, hrProfileFilters: emptyHrProfileFilters(),
      localeCopy: { hrNoPosition: '' }, memberPassphraseSession: 0
    },
    setData(patch, done) {
      patches.push(patch);
      for (const [key, value] of Object.entries(patch)) {
        const path = key.split(/[.\[\]]/).filter(Boolean);
        const last = path.pop();
        path.reduce((target, part) => target[part], this.data)[last] = value;
      }
      if (done) done();
    }
  };
  if (limited) await page.loadHrGovernanceDirectory();
  else await page.loadHrProfileAdminData();
  return { page, rows, calls, patches };
}

async function confirmAction(page, action) {
  const trigger = event({ hrId: '000', id: 'p-000', frozen: action === 'unfreeze' });
  if (action === 'unbind') page.requestHrWechatUnbind(trigger);
  else page.requestAuthAccountFreeze(trigger);
  assert.equal(page.data.authMemberConfirmVisible, true);
  page.confirmAuthMemberAction();
  await settle();
  assert.equal(page.data.authActionLoadingKey, '');
}

test('仅账号目录未返回任职和资料时，不能判作无岗位、资料待补充或未提交', async t => {
  const { page, rows } = await fixture(t, 62, 'verified', { read: true });
  const {applyHrProfileFilters} = require('../modules/adminUtils');
  const data = page.data;
  for (const row of rows) {
    delete row.assignments;
    delete row.assignmentCount;
  }
  const stale = { positionStates: ['without_position'], completenessStates: ['incomplete'], profileStatuses: ['none'] };
  Object.assign(data.hrProfileFilters, stale, {searchField: 'profileStatus', sortMode: 'assignment_count_desc'});
  await page.loadHrGovernanceDirectory();
  assert.equal(data.hrProfileResultCount, 62);
  assert.equal(data.hrProfileFilters.searchField, 'all');
  assert.equal(data.hrProfileFilters.sortMode, 'name_asc');
  assert.deepEqual(data.hrProfileActiveFilterChips, []);
  assert.equal(data.hrProfileFilterOptions.sortModes.some(item => item.value === 'profile_status'), false);
  assert.ok(data.hrProfileRows.every(row => row.assignmentCount === null && row.isComplete === null));
  for (const [field, value] of Object.entries(stale)) {
    assert.deepEqual(data.hrProfileFilterOptions[field], []);
    page.onHrProfileFilterGroupChange({detail: {field, value}});
    assert.deepEqual(data.hrProfileFilters[field], []);
    assert.equal(applyHrProfileFilters(page._hrProfileRawRows, {[field]: value}).length, 0);
  }
  assert.equal(data.hrProfileResultCount, 62);
  rows[0].assignmentCount = 0;
  rows[1].assignmentCount = 2;
  await page.loadHrGovernanceDirectory();
  assert.deepEqual(data.hrProfileFilterOptions.positionStates, []);
  assert.deepEqual(applyHrProfileFilters(page._hrProfileRawRows, {positionStates: ['without_position']}).map(row => row.id), ['000']);
  for (const row of rows.slice(2)) row.assignments = [];
  await page.loadHrGovernanceDirectory();
  page.onHrProfileFilterGroupChange({detail: {field: 'positionStates', value: ['with_position']}});
  assert.deepEqual(data.hrProfileRows.map(row => row.id), ['001']);
});

test('资料审核状态和完整度按各自可见范围启用，单行未知值不参与状态判断', async t => {
  const {page, rows} = await fixture(t, 3);
  const {applyHrProfileFilters} = require('../modules/adminUtils');
  Object.assign(rows[0], {reviewStatus:'none', isComplete:false});
  Object.assign(rows[1], {reviewStatus:'approved', isComplete:true});
  Object.assign(rows[2], {reviewStatus:'pending', isComplete:null});
  await page.loadHrProfileAdminData();
  assert.equal(page.data.hrProfileFilterOptions.profileStatuses.length, 4);
  assert.deepEqual(page.data.hrProfileFilterOptions.completenessStates, []);
  assert.deepEqual(applyHrProfileFilters(page._hrProfileRawRows, {completenessStates:['incomplete']}).map(row => row.id), ['000']);
  page.onHrProfileFilterGroupChange({detail:{field:'profileStatuses',value:['none']}});
  assert.equal(page.data.hrProfileResultCount, 1);
  delete rows[2].reviewStatus;
  rows[2].isComplete = true;
  await page.loadHrProfileAdminData();
  assert.equal(page.data.hrProfileResultCount, 3);
  assert.deepEqual(page.data.hrProfileFilterOptions.profileStatuses, []);
  assert.equal(page.data.hrProfileFilterOptions.completenessStates.length, 2);
});

test('微信绑定筛选只统计明确状态，权限变化后清除不可用条件并按当前名单导出', async t => {
  const hrInfoCopy = require('../../../../../../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
  const { page, rows, calls } = await fixture(t, 62);
  function hideBindings() {
    for (const row of rows) {
      delete row.wxBindStatus;
      row.auth = { status: 'verified' };
    }
  }
  const filter = (...value) => page.onHrProfileFilterGroupChange({ detail: { field: 'bindingStates', value } });
  const exportRows = async () => {
    page.exportHrProfiles();
    page.confirmHrProfileExport();
    await settle();
    assert.equal(calls.at(-1).name, 'buildTableFile');
    return calls.at(-1).data.rows;
  };
  hideBindings();
  rows[58].wxBindStatus = 'pending_activation';
  rows[59].wxBindStatus = 'unbound';
  rows[60].auth.hasActiveBinding = false;
  rows[61].wxBindStatus = 'bound';
  await page.loadHrProfileAdminData();
  assert.equal(page.data.hrProfileVisibleCount, 50);
  assert.deepEqual(page.data.hrProfileFilterOptions.bindingStates.map(item => item.value), ['bound', 'unbound']);
  filter('unbound');
  page.selectAllFilteredHrMembers();
  assert.deepEqual(page.data.selectedHrMemberIds, ['059', '060']);
  assert.deepEqual((await exportRows()).map(item => item.name), [rows[59].name, rows[60].name]);
  filter('bound');
  assert.deepEqual(page.data.selectedHrMemberIds, []);
  assert.deepEqual(page.data.hrProfileRows.map(item => item.id), ['061']);
  filter('bound', 'unbound');
  assert.equal(page.data.hrProfileResultCount, 3);
  assert.equal((await exportRows()).length, 3);

  hideBindings();
  page.data.canReadAuthGovernance = false;
  await page.loadHrProfileAdminData();
  assert.deepEqual(page.data.hrProfileFilterOptions.bindingStates, []);
  assert.deepEqual(page.data.hrProfileFilters.bindingStates, []);
  assert.equal(page.data.hrProfileActiveFilterChips.some(item => item.category === 'bindingStates'), false);
  filter('unbound');
  assert.deepEqual(page.data.hrProfileFilters.bindingStates, []);
  const unknown = await exportRows();
  assert.equal(unknown.length, 62);
  assert.ok(unknown.every(row => row.wxBindStatus === hrInfoCopy.copy_1ceaebed03));
  assert.equal(calls.filter(call => call.name === 'listHrGovernance').length, 2);
});

test('新增必填项不会改变审核状态，成员卡、排序、筛选、详情与两种导出保持一致', async t => {
  const copy = require('../../../../../locales/zh-CN/home').text;
  const { page, rows, calls } = await fixture(t, 5);
  Object.assign(rows[0], { reviewStatus: 'approved', auditStatus: 'none', auditStatusText: '未提交', isComplete: false });
  Object.assign(rows[1], { reviewStatus: 'approved', auditStatus: 'approved', isComplete: true });
  Object.assign(rows[2], { reviewStatus: 'none', auditStatus: 'none', isComplete: false });
  Object.assign(rows[3], { reviewStatus: 'pending', auditStatus: 'pending', isComplete: true });
  Object.assign(rows[4], { reviewStatus: 'rejected', auditStatus: 'rejected', isComplete: true });
  page.data.canReadAuthGovernance = false;
  const request = page.callCloud;
  page.callCloud = async (name, data) => {
    const result = await request(name, data);
    return name === 'getHrPersonDetail' ? { ...result, ...result.profile } : result;
  };
  await page.loadHrProfileAdminData();
  const index = page.data.hrProfileFilterOptions.sortModes.findIndex(item => item.value === 'profile_status');
  page.onHrProfileSortChange({ detail: { value: index } });
  assert.deepEqual(page.data.hrProfileRows.map(item => item.id), ['003', '002', '000', '001', '004']);
  assert.deepEqual(page.data.hrProfileRows.map(item => item.auditStatus), ['pending', 'none', 'approved', 'approved', 'rejected']);
  const filter = (field, value) => page.onHrProfileFilterGroupChange({ detail: { field, value: [value] } });
  filter('profileStatuses', 'approved');
  for (const format of ['xlsx', 'csv']) {
    if (format === 'csv') filter('completenessStates', 'incomplete');
    const names = format === 'xlsx' ? [rows[0].name, rows[1].name] : [rows[0].name];
    assert.deepEqual(page.data.hrProfileRows.map(item => item.name), names);
    page.exportHrProfiles();
    page.onHrProfileExportColumnChange({ detail: { value: ['name', 'auditStatus'] } });
    page.onHrProfileExportFormatChange(event({ format }));
    page.confirmHrProfileExport();
    await settle();
    assert.equal(calls.at(-1).name, 'buildTableFile');
    assert.equal(calls.at(-1).data.format, format);
    assert.deepEqual(calls.at(-1).data.rows, names.map(name => ({ name, auditStatus: copy.profileReviewApproved })));
    assert.equal(page.data.hrProfileExportVisible, false);
  }
  assert.equal(current.shared, 2);
  await page.openHrPersonDetail(event({ hrId: '000' }));
  assert.equal(page.data.detailHrAuditStatus, 'approved');
  assert.equal(page.data.detailHrAuditStatusText, copy.profileReviewApproved);
});

test('资料状态缺失保持空白，兼容旧状态且账号目录有无均不改变结果', async t => {
  const copy = require('../../../../../locales/zh-CN/home').text;
  const { page, rows, calls } = await fixture(t, 4);
  Object.assign(rows[0], { reviewStatus: 'approved', auditStatus: 'none', auditStatusText: '未提交' });
  Object.assign(rows[1], { auditStatus: 'none', auditStatusText: '未提交' });
  Object.assign(rows[2], { auditStatus: 'pending' });
  const expected = [copy.profileReviewApproved, copy.profileStatusUnknown, copy.profileReviewPending, ''];
  for (const mode of ['granted', 'none', 'unavailable']) {
    page.data.canReadAuthGovernance = mode !== 'none';
    if (mode === 'unavailable') page.loadHrGovernanceRows = async () => { throw new Error('offline'); };
    await page.loadHrProfileAdminData();
    assert.deepEqual(page.data.hrProfileRows.map(row => row.auditStatusText), expected);
    page.exportHrProfiles();
    page.confirmHrProfileExport();
    await settle();
    const exported = calls.at(-1).data.rows;
    assert.deepEqual(exported.map(row => row.auditStatus), expected);
    assert.ok(exported.every(row => row.studentId === ''));
    page.onHrProfileKeywordInput({ detail: { value: copy.profileStatusUnknown } });
    assert.deepEqual(page.data.hrProfileRows.map(row => row.id), ['001']);
    page.onHrProfileKeywordInput({ detail: { value: '' } });
  }
});

test('仅解绑人员从目录查看微信状态，不请求安全详情及人事资料', async t => {
  const copy = require('../../../../../../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
  const { page, calls } = await fixture(t, 1, 'frozen', { unbindWechat: true });
  await page.openHrPersonDetail(event({ hrId: '000' }));
  const before = page.data.detailHrGovernance;
  assert.equal(before.wechatBindingText, copy.copy_171e9799a7);
  assert.equal(before.canUnbindWechat, true);
  assert.equal(page.data.detailHrSecurity, null);
  await confirmAction(page, 'unbind');
  const after = page.data.detailHrGovernance;
  assert.equal(after.wechatBindingText, copy.copy_ba9b0425fd);
  assert.equal(after.canUnbindWechat, false);
  assert.equal(after.accountState, 'frozen');
  assert.equal(page.data.detailHrSecurityFailed, false);
  assert.deepEqual(calls.map(call => call.name), ['listHrGovernance', 'unbindHrWechat']);
});

for (const limited of [{ revokePassphrase: true }, { revokeSession: true }, { revokePassphrase: true, revokeSession: true }]) {
  test('单独授权仅操作指定成员并同步详情 ' + Object.keys(limited).join('+'), async t => {
    const { page, calls } = await fixture(t, 1, 'verified', limited);
    await page.openHrPersonDetail(event({ hrId: '000' }));
    await settle();
    const view = page.data;
    assert.equal(view.detailHrSecurityFailed, false);
    assert.equal(view.detailHrSecurity.passphraseSet, limited.revokePassphrase ? true : null);
    assert.equal(view.detailHrSecurity.devices.length, limited.revokeSession ? 1 : 0);
    assert.equal(page.canOperateHrAccount('resetPassphrase'), false);
    const confirm = async (name, data) => {
      assert.equal(view.authMemberConfirmVisible, true);
      assert.equal(view.authMemberConfirmPersonId, 'p-000');
      page.confirmAuthMemberAction();
      await settle();
      assert.deepEqual(calls.filter(call => call.name === name), [{ name, data }]);
      assert.equal(view.authActionLoadingKey, '');
    };
    if (limited.revokePassphrase) {
      page.requestMemberPassphraseClear();
      await confirm('admin/auth/security/passphrase/revoke', { personId: 'p-000' });
      assert.equal(view.detailHrSecurity.passphraseSet, false);
      assert.equal(view.detailHrGovernance.auth.hasPassphrase, false);
    }
    if (limited.revokeSession) {
      const device = view.detailHrSecurity.devices[0];
      assert.equal(device.deviceLabel, 'Test device');
      assert.equal(device.deviceKey, '');
      page.requestMemberDeviceRevoke(event({ rowKey: device._rowKey }));
      await confirm('admin/auth/security/sessions/revoke', { personId: 'p-000', sessionId: 'one' });
      assert.deepEqual(view.detailHrSecurity.devices, []);
      assert.deepEqual(view.detailHrSecurity.sessions, []);
      assert.equal(view.detailHrGovernance.auth.activeSessionCount, undefined);
    }
    assert.equal(calls.some(call => call.name === 'admin/auth/security'), !!limited.revokeSession);
    assert.equal(calls.some(call => call.name === 'getHrPersonDetail'), false);
  });
}

for (const action of ['freeze', 'unfreeze', 'unbind']) {
  test('成员状态变化后，当前筛选、批量选择和实际导出同时排除该成员 ' + action, async t => {
    const status = action === 'unfreeze' ? 'frozen' : 'verified';
    const { page, calls, rows } = await fixture(t, 2, status);
    const field = action === 'unbind' ? 'bindingStates' : 'accountStates';
    page.onHrProfileFilterGroupChange({ detail: { field, value: [field === 'bindingStates' ? 'bound' : status] } });
    page.selectAllFilteredHrMembers();
    await page.openHrPersonDetail(event({ hrId: '000' }));
    await confirmAction(page, action);
    const unbind = action === 'unbind';
    const write = calls.find(call => call.name === (unbind ? 'unbindHrWechat' : 'admin/auth/accounts'));
    assert.deepEqual(write.data, unbind ? { hrId: '000' } : { action, personId: 'p-000' });
    assert.equal(page.data.detailHrGovernance.accountState, rows[0].auth.status);
    assert.equal(page.data.detailHrGovernance.wxBindStatus, rows[0].wxBindStatus);
    assert.equal(page.data.showHrPersonDetail, true);
    page.closeHrPersonDetail();
    assert.deepEqual(page.data.hrProfileRows.map(row => row.id), ['001']);
    assert.equal(page.data.hrProfileResultCount, 1);
    assert.equal(page.data.hrProfileVisibleCount, 1);
    assert.equal(page.data.hrProfileHasMore, false);
    assert.deepEqual(page.data.selectedHrMemberIds, status === 'frozen' ? [] : ['001']);
    assert.equal(page.data.hrFilteredSelectableCount, status === 'frozen' ? 0 : 1);
    assert.equal(page._hrProfileRawRows[0].selected, false);
    page.exportHrProfiles();
    page.confirmHrProfileExport();
    await settle();
    assert.deepEqual(calls.find(call => call.name === 'buildTableFile').data.rows.map(row => row.name), ['模拟001']);
    assert.equal(current.shared, 1);
    assert.equal(calls.filter(call => call.name === 'listHrGovernance').length, 1);
    assert.equal(calls.filter(call => call.name === 'listHrProfileAdminData').length, 1);
  });
}

test('关键词筛选保留已翻到的第二批，再次解冻按原排序补回且无重复', async t => {
  const { page, patches } = await fixture(t, 125);
  page.onHrProfileKeywordInput({ detail: { value: page.data.hrProfileRows[0].accountStateText } });
  page.loadMoreHrProfileRows();
  await page.openHrPersonDetail(event({ hrId: '000' }));
  patches.length = 0;
  await confirmAction(page, 'freeze');
  assert.equal(page.data.hrProfileRows.length, 100);
  assert.equal(page.data.hrProfileRows[99].id, '100');
  assert.equal(page.data.hrProfileResultCount, 124);
  assert.equal(page.data.hrProfileHasMore, true);
  await confirmAction(page, 'unfreeze');
  assert.equal(page.data.hrProfileRows[0].id, '000');
  assert.equal(page.data.hrProfileRows[99].id, '099');
  assert.equal(page.data.hrProfileResultCount, 125);
  assert.equal(patches.some(patch => 'hrProfileRows' in patch), false);
  assert.equal(page.data.hrProfileRows.some(row => 'currentValues' in row), false);
  page._hrProfileLoadMoreAt = 0;
  page.loadMoreHrProfileRows();
  assert.equal(new Set(page.data.hrProfileRows.map(row => row.id)).size, 125);
  assert.equal(page.data.hrProfileHasMore, false);
});

test('1200 名成员逐批加载后，单选、取消和批量选择只发送改变的勾选状态及摘要', async t => {
  const { page, patches, calls } = await fixture(t, 1200);
  const data = page.data;
  const tap = index => page.onHrMemberCardTap(event({ hrId: data.hrProfileRows[index].id }));
  function check(action, changed, count) {
    patches.length = 0;
    const before = data.hrProfileRows.map(row => row.selected);
    const raw = page._hrProfileRawRows.slice();
    const filtered = page._hrProfileFilteredRows.slice();
    action();
    assert.equal(patches.length, 1);
    const patch = patches[0];
    const keys = Object.keys(patch).filter(key => key.startsWith('hrProfileRows'));
    assert.equal(keys.length, changed);
    assert.ok(keys.every(key => /^hrProfileRows\[\d+\]\.selected$/.test(key)));
    assert.equal(before.filter((selected, i) => selected !== data.hrProfileRows[i].selected).length, changed);
    assert.equal(data.hrMemberSelectionCount, count);
    assert.equal(data.selectedHrMemberIds.length, count);
    assert.equal(data.hrCanIssueRecovery, count > 0);
    assert.equal(page.getSelectedHrGovernanceRows().length, count);
    const ids = new Set(data.selectedHrMemberIds);
    for (const rows of [data.hrProfileRows, page._hrProfileRawRows, page._hrProfileFilteredRows]) {
      for (const row of rows) assert.equal(row.selected, ids.has(row.id));
    }
    if (changed === 1) {
      assert.equal(raw.filter((row, index) => row !== page._hrProfileRawRows[index]).length, 1);
      assert.equal(filtered.filter((row, index) => row !== page._hrProfileFilteredRows[index]).length, 1);
      assert.ok(Buffer.byteLength(JSON.stringify(patch)) < 1024);
    }
  }
  check(() => tap(49), 1, 1);
  check(() => page.selectAllFilteredHrMembers(), 49, 1200);
  while (data.hrProfileHasMore) {
    page._hrProfileLoadMoreAt = 0;
    page.loadMoreHrProfileRows();
  }
  assert.equal(data.hrProfileRows.length, 1200);
  assert.equal(data.hrProfileRows[1199].selected, true);
  check(() => page.invertFilteredHrMembers(), 1200, 0);
  check(() => tap(1199), 1, 1);
  check(() => tap(1199), 1, 0);
  check(() => page.selectAllFilteredHrMembers(), 1200, 1200);
  check(() => page.clearHrMemberSelection(), 1200, 0);
  assert.equal(calls.length, 2);
});

test('未限制状态时冻结只更新所选一行，同时清除失效的选中状态', async t => {
  const { page, patches } = await fixture(t, 125);
  page.toggleHrMemberSelection(event({ hrId: '000' }));
  await page.openHrPersonDetail(event({ hrId: '000' }));
  patches.length = 0;
  await confirmAction(page, 'freeze');
  assert.deepEqual(patches.flatMap(patch => Object.keys(patch).filter(key => key.startsWith('hrProfileRows'))), ['hrProfileRows[0]']);
  assert.equal(page.data.hrProfileRows[0].selected, false);
  assert.equal(page.data.hrMemberSelectionCount, 0);
  assert.equal(page.data.hrFilteredSelectableCount, 124);
  assert.equal(page.data.hrProfileResultCount, 125);
});

test('冻结后撤销的会话和待处理恢复不再显示，微信绑定仍保留', async t => {
  const { page } = await fixture(t, 1);
  await page.openHrPersonDetail(event({ hrId: '000' }));
  await settle();
  page.patchHrGovernance('p-000', { pendingRecoveryId: 'request-1', activeSessionCount: 1 });
  page.data.detailHrSecurity.devices = [{ _rowKey: 'device:1' }];
  page.data.detailHrSecurity.sessions = [{ id: 's1' }];
  await confirmAction(page, 'freeze');
  const detail = page.data.detailHrGovernance;
  assert.equal(detail.accountState, 'frozen');
  assert.equal(detail.wxBindStatus, 'bound');
  assert.equal(detail.auth.activeSessionCount, 0);
  assert.equal(detail.auth.pendingRecoveryId, '');
  assert.deepEqual(page.data.detailHrSecurity.devices, []);
  assert.deepEqual(page.data.detailHrSecurity.sessions, []);
});

for (const status of ['frozen', 'recovery_required', 'verified']) {
  test('解绑只撤销微信绑定及会话，保留原账号状态和待处理恢复申请 ' + status, async t => {
    const { page, calls } = await fixture(t, 1, status);
    await page.openHrPersonDetail(event({ hrId: '000' }));
    await settle();
    if (status === 'recovery_required') page.patchHrGovernance('p-000', { pendingRecoveryId: 'request-1' });
    if (status === 'verified') {
      page.data.detailHrSecurity.devices = [{ _rowKey: 'device:1' }];
      page.data.detailHrSecurity.sessions = [{ id: 's1' }];
    }
    await confirmAction(page, 'unbind');
    const detail = page.data.detailHrGovernance;
    assert.equal(detail.accountState, status);
    assert.equal(detail.canUnbindWechat, false);
    assert.equal(detail.wxBindStatus, 'unbound');
    assert.equal(detail.auth.activeSessionCount, 0);
    if (status === 'recovery_required') assert.equal(detail.auth.pendingRecoveryId, 'request-1');
    assert.deepEqual(page.data.detailHrSecurity.devices, []);
    assert.deepEqual(page.data.detailHrSecurity.sessions, []);
    assert.equal(page.data.detailHrSecurity.passphraseSet, true);
    assert.equal(page.data.hrProfileRows[0].accountState, status);
    assert.equal(calls.filter(call => call.name === 'unbindHrWechat').length, 1);
  });
}
