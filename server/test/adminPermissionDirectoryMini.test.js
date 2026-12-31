'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const pageDir = path.resolve(__dirname,'../../miniprogram/subpackages/org/pages/adminPermissions');
const source = path.resolve(pageDir, 'adminPermissions');
const people = [{ id: 'a', name: 'Ann', adminLevel: 'admin' }, { id: 'b', name: 'Bob', adminLevel: 'admin' }];
const next = () => new Promise(resolve => setImmediate(resolve));
const tap = id => ({ currentTarget: { dataset: { id } } });
const search = (page, value) => page.onKeywordInput({ detail: { value } });
function pending() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function fixture() {
  const session = { role: 'admin', orgId: 'o1', contextId: 'c1', version: 1 };
  const org = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../miniprogram/utils/orgSession.js'), 'utf8'), {
    module: org, require() { return {}; }, getApp: () => ({ globalData: { __authSessionSnapshot: session } })
  });
  const state = {
    session, allowed: true, calls: [], notices: [], backs: 0,
    list: { status: 'success', list: people },
    detail: { status: 'success', admin: people[0], groups: [{ key: 'hr', permissions: [
      { key: 'hr.people', granted: true, editable: true },
      { key: 'hr.import', granted: false, editable: false }
    ] }] },
    save: { status: 'success', groups: [] }
  };
  const api = {
    async callFunction(input) {
      state.calls.push(input);
      const key = { listPermissionManagedAdmins: 'list', getAdminPermissionDetail: 'detail', saveAdminPermissions: 'save' }[input.name];
      assert.ok(key);
      if (state[key] instanceof Error) throw state[key];
      return state[key];
    },
    getErrorText: error => error.message,
    createResultError: result => Object.assign(new Error('failure'), { status: result.status }),
    showShortToast: text => state.notices.push(text)
  };
  vm.runInNewContext(fs.readFileSync(source + '.js', 'utf8'), {
    Page(definition) {
      state.page = Object.assign(definition, { setData(values) { Object.assign(this.data, values); } });
    },
    wx: { navigateBack() { state.backs++; } },
    require(id) {
      if (id.endsWith('/operationEvents') || id.includes('/locales/') || id.endsWith('/legacyPermissionView')) return require(path.resolve(pageDir, id));
      if (id.endsWith('/pageKeyboard')) return require('../../miniprogram/utils/pageKeyboard');
      if (id.endsWith('/api')) return api;
      if (id.endsWith('/appToast')) return { showModal: settings => state.notices.push(settings) };
      if (id.endsWith('/actionFeedback')) return reason => state.notices.push(reason);
      if (id.endsWith('/orgSession')) return org.exports;
      if (id.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 88 }) };
      if (id.endsWith('/trustedNavigation')) return {};
      if (id.endsWith('/adminPermissions')) return { refreshMyPermissions: async () => ({}), canAccessPermissionSystem: () => state.allowed };
      throw new Error(id);
    }
  });
  state.page.onLoad();
  state.page.onShow();
  return state;
}

test('在读取中搜索，保存后保留当前筛选及人数，仅提交可改项', async () => {
  const s = fixture();
  search(s.page, ' aNN ');
  await next();
  assert.equal(s.page.data.filteredAdmins.length, 1);
  await s.page.openAdmin(tap('a'));
  assert.equal(s.page.data.selectedAdmin.id, 'a');
  s.page.onPermissionChange({ currentTarget: { dataset: { groupIndex: 0, permissionIndex: 0 } }, detail: { value: false } });
  await s.page.savePermissions();
  const saved = s.calls.filter(item => item.name === 'saveAdminPermissions');
  assert.equal(saved.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(saved[0].data)), { adminId: 'a', permissions: { 'hr.people': false } });
  assert.equal(s.page.data.filteredAdmins.length, 1);
  assert.equal(s.page.data.directoryCountText, s.page.data.legacyCopy.directoryPeopleCount(1));
  assert.equal(s.page.data.keyword, ' aNN ');
  s.page.clearKeyword();
  assert.equal(s.page.data.filteredAdmins.length, 2);
});

test('切换角色后立即清除上次数据、查询、人数及只读标志，迟到详情无效', async () => {
  const s = fixture();
  s.list.readOnly = true;
  await next();
  search(s.page, 'ann');
  const late = pending();
  s.detail = late.promise;
  const request = s.page.openAdmin(tap('a'));
  s.page.onHide();
  s.session.contextId = 'c2';
  s.list = { status: 'success', list: [people[1]] };
  s.page.onShow();
  assert.equal(s.page.data.keyword, '');
  assert.equal(s.page.data.directoryCountText, '');
  assert.equal(s.page.data.readOnly, false);
  assert.equal(s.page.data.admins.length, 0);
  late.resolve({ status: 'success', admin: people[0], groups: [] });
  await request;
  await next();
  assert.equal(s.page.data.editorVisible, false);
  assert.equal(s.page.data.filteredAdmins[0].id, 'b');
});

test('撤回访问权后旧名单消失，迟到的确认不能退出新角色页面', async () => {
  const s = fixture();
  await next();
  s.allowed = false;
  await s.page.loadPage();
  assert.equal(s.page.data.admins.length, 0);
  assert.equal(s.page.data.filteredAdmins.length, 0);
  assert.ok(s.page.data.loadError);
  await s.page.openAdmin(tap('a'));
  assert.equal(s.calls.length, 1);
  s.page.onHide();
  s.session.contextId = 'c2';
  s.page.onShow();
  s.notices[0].success({ confirm: true });
  assert.equal(s.backs, 0);
});

for (const stage of ['list', 'detail', 'save', 'readonly']) {
  test('拒绝访问或转为只读后清除旧数据并阻止重复操作 ' + stage, async () => {
    const s = fixture();
    await next();
    if (stage === 'save' || stage === 'readonly') await s.page.openAdmin(tap('a'));
    if (stage === 'readonly') s.save = Object.assign(new Error('readonly'), { statusCode: 409, status: 'authorization_legacy_read_only' });
    else if (stage === 'detail') s.detail = { status: 'permission_denied' };
    else s[stage] = Object.assign(new Error('denied'), { statusCode: 403 });
    if (stage === 'list') await s.page.loadPage();
    else if (stage === 'detail') await s.page.openAdmin(tap('a'));
    else await s.page.savePermissions();
    assert.equal(s.page.data.admins.length, 0);
    assert.equal(s.page.data.directoryCountText, '');
    assert.equal(s.page.data.selectedAdmin, null);
    assert.equal(s.page.data.editorVisible, false);
    assert.equal(s.page.data.permissionGroups.length, 0);
    assert.ok(s.page.data.loadError);
    const count = s.calls.length;
    await s.page.openAdmin(tap('a'));
    await s.page.savePermissions();
    assert.equal(s.calls.length, count);
  });
}

test('点开详情时保留列表，防止重复点击，只读整组已开启时显示开启且禁止修改', async () => {
  const s = fixture();
  await next();
  s.detail.readOnly = true;
  s.detail.groups[0].permissions = [{ key: 'hr.people', granted: true, editable: false }];
  const first = s.page.openAdmin(tap('a'));
  const second = s.page.openAdmin(tap('b'));
  assert.equal(s.page.data.loading, false);
  await Promise.all([first, second]);
  assert.equal(s.page.data.permissionGroups[0].allGranted, true);
  assert.equal(s.page.data.permissionGroups[0].editableCount, 0);
  await s.page.savePermissions();
  assert.equal(s.calls.length, 2);
});

test('读取失败与成功空数据分离，重试后恢复', async () => {
  const s = fixture();
  await next();
  s.list = { status: 'error' };
  await s.page.loadPage();
  assert.ok(s.page.data.loadError);
  s.list = { status: 'success' };
  await s.page.loadPage();
  assert.ok(s.page.data.loadError);
  s.list = { status: 'success', list: [] };
  await s.page.loadPage();
  assert.equal(s.page.data.loadError, '');
  assert.equal(s.page.data.filteredAdmins.length, 0);
  assert.equal(s.page.data.directoryCountText, s.page.data.legacyCopy.directoryPeopleCount(0));
});
