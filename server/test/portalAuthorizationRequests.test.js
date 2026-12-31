'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRequire } = require('node:module');

const flush = () => new Promise(resolve => setImmediate(resolve));
const accessName = 'getCurrentAuthorizationAccess';
const adminName = 'getMyAdminPermissions';

function fixture(identityModel = 'unified', clock = {}) {
  const snapshot = { token: 'local', role: 'admin', orgId: 'a', orgName: 'A', contextId: 'a1', version: 1 };
  const app = { globalData: { __authSessionSnapshot: snapshot } };
  const profile = { name: 'A', organizationId: 'a', identityModel, accountType: 'super_admin',
    adminLevel: 'super_admin', permissions: { '*': true }, permissionKeys: ['*'] };
  const pending = [], calls = [], saved = [];
  const admin = { status: 'success', organizationId: 'a', adminLevel: 'super_admin',
    canAccessPermissionSystem: true, permissionKeys: ['scoring.activities'], permissions: { 'scoring.activities': true } };
  const access = { status: 'success', organizationId: 'a', role: 'admin', contextId: 'a1',
    mode: 'enforced', revision: 2, capabilities: ['scoring.activities.read'], grantedCapabilities: ['scoring.activities.read'] };
  const noop = () => {};
  const mock = {
    api: {
      callFunction({ name }) {
        calls.push(name);
        return new Promise((resolve, reject) => pending.push({ name, resolve, reject }));
      },
      createResultError: result => result, createLocalError: () => new Error('invalid_access')
    },
    authContext: {
      getRuntimeProfile: () => profile, refreshCatalog: async () => ({}),
      updateRuntimeProfile: (_, value) => { saved.push(value); return value; }
    },
    eventBus: { on: noop, off: noop },
    passwordBindingOffer: { start: noop, cancel: noop },
    deviceMetadataReport: { start: noop, cancel: noop }
  };
  let page;
  function load(file) {
    const filename = path.join(__dirname, '../../miniprogram', file + '.js');
    const local = createRequire(filename);
    const context = { ...clock, module: { exports: {} }, getApp: () => app, wx: { getStorageSync: noop },
      require: name => mock[path.basename(name)] || local(name), Page: value => { page = value; } };
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
    return context.module.exports;
  }
  for (const name of ['orgSession', 'authorizationAccess', 'adminPermissions']) mock[name] = load('utils/' + name);
  load('subpackages/main/pages/portal/portal');
  page.setData = patch => Object.assign(page.data, patch);
  page.loadOrganizationName = page.loadMessageOverview = page.retryPendingNotificationReads = noop;
  if (!clock.setInterval) page.startPolling = noop;
  async function reply(name, value) {
    const index = pending.findIndex(call => call.name === name);
    assert.notEqual(index, -1, '未发出 ' + name);
    const entry = pending.splice(index, 1)[0];
    if (value instanceof Error) entry.reject(value);
    else entry.resolve(value);
    await flush();
  }
  return { page, snapshot, profile, admin, access, reply, saved, calls, pending, permissions: mock.adminPermissions };
}

for (const first of [adminName, accessName]) {
  test('同一次显示只读一次入口权限，先返回 ' + first, async () => {
    const { page, calls, reply, admin, access, saved } = fixture();
    page.onShow();
    assert.deepEqual(calls, [accessName, adminName]);
    await reply(first, first === adminName ? admin : access);
    assert.equal(page.data.portalServicesReady, first === accessName);
    await reply(first === adminName ? accessName : adminName, first === adminName ? access : admin);
    assert.deepEqual(calls, [accessName, adminName]);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].authorizationAccess.revision, 2);
    page.onHide();
    page.onShow();
    assert.deepEqual(calls, [accessName, adminName, accessName, adminName]);
    await reply(accessName, { ...access, revision: 3, capabilities: [], grantedCapabilities: [] });
    await reply(adminName, admin);
    assert.equal(saved[1].authorizationAccess.revision, 3);
    assert.equal(page._modernAccess.capabilities.length, 0);
  });
}

test('门户重试读取最新权限，旧回执不能重放已经失效的入口', async () => {
  const { page, reply, calls, saved, access, admin } = fixture();
  page.onShow();
  await reply(accessName, new Error('offline'));
  assert.ok(page.data.portalServicesError);
  const retry = page.retryPortalServices();
  await reply(accessName, { ...access, revision: 5 });
  await retry;
  await reply(adminName, admin);
  assert.equal(page._modernAccess.revision, 5);
  assert.equal(page.data.portalServicesError, '');
  assert.equal(saved.length, 0);
  assert.deepEqual(calls, [accessName, adminName, accessName]);
});

test('角色切换后不保存上一角色的权限，也不额外读取', async () => {
  const { page, snapshot, reply, calls, saved, access, admin } = fixture();
  page.onShow();
  await reply(accessName, access);
  snapshot.version++;
  snapshot.contextId = 'b1';
  snapshot.orgId = 'b';
  await reply(adminName, admin);
  assert.equal(saved.length, 0);
  assert.deepEqual(calls, [accessName, adminName]);
});

test('管理员级别改变或入口读取失败时仍独立复核', async () => {
  for (const reason of ['changed', 'keys', 'partial', 'offline']) {
    const { page, profile, reply, saved, admin, access, calls } = fixture();
    if (reason === 'keys') {
      profile.canAccessPermissionSystem = true;
      profile.permissionKeys = ['audit.templates'];
      profile.permissions = { 'audit.templates': true };
    }
    if (reason === 'partial') admin.permissions = {};
    page.onShow();
    await reply(accessName, reason === 'offline' ? new Error('offline') : access);
    await reply(adminName, reason === 'changed' ? { ...admin, adminLevel: 'admin', canAccessPermissionSystem: false } : admin);
    assert.deepEqual(calls, [accessName, adminName, accessName]);
    await reply(accessName, { ...access, revision: 4 });
    assert.equal(saved[0].authorizationAccess.revision, 4);
  }
});

test('旧资料恢复保留两阶段复核，非门户调用独立查询', async () => {
  const { page, calls, reply, access, admin } = fixture('legacy');
  page.onShow();
  await flush();
  assert.equal(calls.filter(name => name === adminName).length, 2);
  const other = fixture();
  const check = other.permissions.refreshMyPermissions();
  await other.reply(adminName, other.admin);
  await other.reply(accessName, other.access);
  await check;
  assert.deepEqual(other.calls, [adminName, accessName]);
  await reply(accessName, access);
  await reply(adminName, admin);
  await reply(adminName, admin);
  assert.equal(calls.filter(name => name === accessName).length, 3);
  await reply(accessName, access);
  await reply(accessName, access);
});

test('门户持续显示一小时只自动读 21 轮，隐藏停止，再显示和审批事件及时刷新', () => {
  const timers = new Set();
  const { page } = fixture('unified', {
    setInterval(fn, ms) { assert.equal(ms, 30000); timers.add(fn); return fn; },
    clearInterval(fn) { timers.delete(fn); }
  });
  page.data.hasUser = page._isPageVisible = true;
  let tick = 0;
  const reads = [];
  page.loadMessageOverview = () => reads.push(tick);
  page.startPolling();
  page.startPolling();
  assert.equal(timers.size, 1);
  for (tick = 1; tick <= 120; tick++) for (const fn of timers) fn();
  assert.deepEqual(reads, [1,2,3,4,6,8,10,14,18,22,26,30,40,50,60,70,80,90,100,110,120]);
  page._onApprovalDone();
  assert.equal(reads.length, 22);
  page._isPageVisible = false;
  for (const fn of timers) fn();
  assert.equal(reads.length, 22);
  page.stopPolling();
  assert.equal(timers.size, 0);
  page._isPageVisible = true;
  page.startPolling();
  for (const fn of timers) fn();
  assert.equal(reads.length, 23);
  page.stopPolling();
});
