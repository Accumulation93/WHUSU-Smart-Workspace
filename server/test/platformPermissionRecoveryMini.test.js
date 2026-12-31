'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { text } = require('../../shared/locales/zh-CN/home');

const root = path.resolve(__dirname, '../../miniprogram');
const tick = () => new Promise(resolve => setImmediate(resolve));

// 保留实际的会话、请求代次、授权数据校验与入口判断，只替换网络和微信宿主。
function fixture(portal = false) {
  const relative = portal ? 'main/pages/portal/portal' : 'workspace/pages/home/home';
  const filename = path.join(root, 'subpackages', relative + '.js');
  const snapshot = { role: 'user', orgId: 'org', orgName: 'test', contextId: 'first', version: 1 };
  const calls = [];
  const api = {
    callFunction: ({ name }) => new Promise((resolve, reject) => calls.push({ name, resolve, reject })),
    createLocalError: message => new Error(message),
    createResultError: result => Object.assign(new Error(), result)
  };
  const dependencies = {
    api,
    authContext: { getRuntimeProfile: () => ({ name: 'test', identityModel: 'unified', accountType: 'user' }) },
    deviceMetadataReport: { start() {}, cancel() {} },
    passwordBindingOffer: { start() {}, cancel() {} },
    eventBus: { on() {}, off() {} }
  };
  let page;
  function run(file) {
    const localRequire = createRequire(file);
    const mod = { exports: {} };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
      module: mod, Page: definition => { page = definition; },
      getApp: () => ({ globalData: { __authSessionSnapshot: snapshot } }),
      require(name) {
        const key = name.split('/').at(-1);
        if (dependencies[key]) return dependencies[key];
        if (name.includes('/locales/') || ['authorizationAccessView', 'authorizationEntryView', 'managementInsights', 'operationEvents'].includes(key)) return localRequire(name);
        return {};
      }
    }, { filename: file });
    return mod.exports;
  }
  dependencies.orgSession = run(path.join(root, 'utils/orgSession.js'));
  dependencies.authorizationAccess = run(path.join(root, 'utils/authorizationAccess.js'));
  run(filename);
  page.setData = patch => Object.assign(page.data, patch);
  page._isPageVisible = true;
  if (portal) {
    page._appViewLoaded = true;
    page.startPolling = page.stopPolling = page.loadMessageOverview = page.retryPendingNotificationReads = () => {};
  } else {
    page.onLoad({ subApp: 'audit' });
    page.applySubAppFilter();
    Object.assign(page.data, { hasUser: true, activeRole: 'user', managementResolved: true });
  }
  return { page, snapshot, calls, keys: () => Array.from(page.data.portalCards, card => card.key) };
}

test('验签资格读取失败、缺字段或返回非布尔值时保持未确认，只重试验签入口', async () => {
  for (const response of [null, { status: 'error' }, { status: 'success' }, { status: 'success', canVerify: 'true' }]) {
    const { page, calls } = fixture();
    const read = page.loadAuditVerificationAccess();
    if (response) calls[0].resolve(response);
    else calls[0].reject({ timedOut: true });
    await read;
    assert.equal(page.data.auditCanVerify, false);
    assert.equal(page.data.auditVerificationResolved, false);
    assert.equal(page.data.auditVerificationFailed, true);
    assert.equal(page.data.activeTab, '');
    assert.ok(text.verificationAccessUnavailable);
    assert.equal(page.data.copy.verificationAccessUnavailable, text.verificationAccessUnavailable);
    page.retryWorkspaceAccess();
    page.retryWorkspaceAccess();
    assert.equal(page.data.auditVerificationFailed, false);
    assert.equal(page.data.auditVerificationResolved, false);
    assert.deepEqual(calls.map(call => call.name), ['getAuditVerificationAccess', 'getAuditVerificationAccess']);
    calls[1].resolve({ status: 'success', canVerify: true });
    await tick();
    assert.equal(page.data.auditCanVerify, true);
    assert.equal(page.data.activeTab, 'audit');
  }
});

test('验签明确拒绝立即收回入口，其他审核资格独立，迟到的成功不能恢复旧入口', async () => {
  const { page, calls } = fixture();
  for (const response of [{ status: 'success', canVerify: false }, { statusCode: 403 }, { status: 'forbidden' }]) {
    const stale = page.loadAuditVerificationAccess();
    const read = page.loadAuditVerificationAccess();
    if (response.statusCode) calls.at(-1).reject(response);
    else calls.at(-1).resolve(response);
    await read;
    calls.at(-2).resolve({ status: 'success', canVerify: true });
    await stale;
    assert.equal(page.data.auditCanVerify, false);
    assert.equal(page.data.auditVerificationResolved, true);
    assert.equal(page.data.auditVerificationFailed, false);
    assert.equal(page.data.activeTab, '');
  }
  page.rebuildUserTabs(false, { auditPendingAvailable: true });
  const read = page.loadAuditVerificationAccess();
  calls.at(-1).reject(new Error('offline'));
  await read;
  assert.equal(page.data.auditVerificationFailed, true);
  assert.equal(page.data.activeTab, 'audit');
});

const access = {
  status: 'success', mode: 'enforced', role: 'user', organizationId: 'org', contextId: 'first',
  capabilities: ['audit.verification.verify', 'venue.purposes.share'], grantedCapabilities: ['venue.purposes.share'],
  canInspectOwnAuthorization: true
};

test('门户首次缺少有效权限目录时保留安全入口，重试只查权限，刷新失败和撤权分别处理', async () => {
  const { page, calls, keys } = fixture(true);
  const initial = page.refreshAuthorizationEntry();
  calls[0].resolve({ ...access, contextId: 'other' });
  await initial;
  assert.deepEqual(keys(), ['scan', 'identitySwitch']);
  assert.ok(text.portalServicesUnavailable);
  assert.equal(page.data.portalServicesError, text.portalServicesUnavailable);
  const retry = page.retryPortalServices();
  page.retryPortalServices();
  assert.equal(page.data.portalServicesRetrying, true);
  assert.deepEqual(calls.map(call => call.name), ['getCurrentAuthorizationAccess', 'getCurrentAuthorizationAccess']);
  calls[1].resolve(access);
  await retry;
  assert.equal(page.data.portalServicesError, '');
  assert.equal(page.data.portalServicesRetrying, false);
  const previous = keys();
  assert.ok(['audit', 'permissions', 'organizationCopy'].every(key => previous.includes(key)));
  const refresh = page.refreshAuthorizationEntry();
  calls[2].reject({ timedOut: true });
  await refresh;
  assert.deepEqual(keys(), previous);
  assert.ok(text.portalServicesStale);
  assert.equal(page.data.portalServicesError, text.portalServicesStale);
  const deny = page.retryPortalServices();
  calls[3].reject({ statusCode: 403 });
  await deny;
  assert.deepEqual(keys(), ['scan', 'identitySwitch']);
  assert.equal(page.data.portalServicesError, '');
  assert.equal(page.data.portalServicesRetrying, false);
});

test('切换工作角色后移除旧入口，新角色失败时丢弃旧角色迟到的授权', async () => {
  const { page, snapshot, calls, keys } = fixture(true);
  page.continuePortalShow(snapshot);
  calls[0].resolve(access);
  await tick();
  assert.ok(keys().includes('audit'));
  const pending = page.refreshAuthorizationEntry();
  snapshot.contextId = 'second';
  page.continuePortalShow(snapshot);
  assert.deepEqual(keys(), []);
  calls[2].reject(new Error('offline'));
  await tick();
  calls[1].resolve(access);
  await pending;
  assert.deepEqual(keys(), ['scan', 'identitySwitch']);
  assert.equal(page.data.portalServicesError, text.portalServicesUnavailable);
});

test('实际模板将验签未决、读取失败、明确拒绝三种状态互斥显示，门户的重试优先于空搜索结果', () => {
  const audit = fs.readFileSync(path.join(root, '../scripts/ui-audit.js'), 'utf8');
  const scanner = {};
  vm.runInNewContext(audit.slice(audit.indexOf('function tokenizeWxml('), audit.indexOf('function scanWxml(')), scanner);
  const source = fs.readFileSync(path.join(root, 'subpackages/workspace/pages/home/home.wxml'), 'utf8');
  const tags = Array.from(scanner.tokenizeWxml(source), item => item.raw);
  const condition = (marker, values) => vm.runInNewContext(
    tags.find(raw => raw.includes(marker)).split('wx:if="{{')[1].split('}}"')[0], values);
  const { page } = fixture();
  const heading = tags.filter(raw => raw.includes('is="workspaceHeading"'));
  assert.equal(heading.length, 2);
  assert.ok(heading.every(raw => raw.includes('auditVerificationFailed')));
  assert.ok(source.includes('{{copy.verificationAccessUnavailable}}'));
  assert.ok(source.includes('bindtap="retryWorkspaceAccess"'));
  for (const [failed, resolved] of [[false, false], [true, false], [false, true]]) {
    const data = { ...page.data, auditVerificationFailed: failed, auditVerificationResolved: resolved, resultError: false, meritError: false };
    assert.equal(condition('managementAccessError || auditVerificationFailed', data), failed);
    assert.equal(condition('!activeTab && !managementAccessError', data), !failed);
    if (!failed) assert.equal(condition('!auditVerificationResolved', data), !resolved);
  }
  const portal = fs.readFileSync(path.join(root, 'subpackages/main/pages/portal/portal.wxml'), 'utf8');
  const fail = portal.indexOf('wx:elif="{{portalServicesError}}"');
  const retry = portal.indexOf('bindtap="retryPortalServices"');
  assert.ok(fail > 0 && retry > fail && portal.indexOf('wx:elif="{{!filteredPortalCards.length}}"') > retry);
});
