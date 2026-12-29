'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const loadManagement = require('./lib/loadVenueManagementPage');
const root = path.resolve(__dirname, '../miniprogram/subpackages/venue/pages');
const file = path.join(root, 'venueBooking/venueBooking.js');
const read = target => fs.readFileSync(target, 'utf8');
const source = read(file);
const localRequire = createRequire(file);
const tap = tab => ({ currentTarget: { dataset: { tab } } });
const rights = (capabilities, grantedCapabilities = []) => ({ mode: 'enforced', capabilities, grantedCapabilities });
const browse = 'venue.resources.read';
const owned = 'venue.bookings.read';
const approve = 'venue.bookings.approve';
const history = 'venue.approvalHistory.read';
const purposes = 'venue.purposes.create';
const feedback = require('../miniprogram/locales/zh-CN/requestFeedback');
const flush = () => new Promise(done => setImmediate(done));

function setup(options = {}) {
  const calls = [], notices = [];
  const state = { access: options.access || rights([browse]), pending: [] };
  const snapshot = { role: options.role || 'user' };
  const session = {
    getSnapshot: () => snapshot,
    consume: () => ({ snapshot, previous: snapshot, changed: false }),
    beginRequest(host, channel) {
      const key = '_' + channel;
      host[key] = (host[key] || 0) + 1;
      return { key, seq: host[key] };
    },
    isRequestCurrent: (host, request) => host[request.key] === request.seq
  };
  function dependencies(name) {
    if (name.endsWith('/authorizationAccess')) return {
      async readCurrentAuthorizationAccess() {
        if (state.access instanceof Error) throw state.access;
        return state.access;
      }
    };
    if (name.endsWith('/orgSession')) return session;
    if (name.endsWith('/authContext')) return { getRuntimeProfile: () => ({}) };
    if (name.endsWith('/actionFeedback')) return reason => calls.push(reason);
    if (name.endsWith('/api')) return {
      getErrorText: localRequire(name).getErrorText,
      showShortToast(message) { notices.push(message); calls.push('notice'); },
      async callFunction({ name: api }) {
        calls.push(api);
        if (options.request) return options.request(api);
        assert.equal(api, 'listPendingVenueApprovals');
        return { status: 'success', pending: await state.pending };
      }
    };
    if (name.endsWith('/dialogKeyboard') || name.endsWith('/pageKeyboard')) return {};
    return localRequire(name);
  }
  let page;
  if (options.manager) page = loadManagement({ require: dependencies, wx: {} });
  else vm.runInNewContext(source, { require: dependencies, Page(value) { page = value; } }, { filename: file });
  page.setData = patch => Object.assign(page.data, patch);
  page._authorizationVisible = page._isPageVisible = true;
  page.data.canSubmitVenueBooking = options.assigned !== false;
  for (const key of ['loadMyBookings', 'loadVenues', 'loadPurposes', 'loadReferenceData', 'loadBookingsData']) {
    if (options.request && ['loadVenues', 'loadPurposes'].includes(key)) continue;
    page[key] = () => calls.push(key);
  }
  page._initWeekStart = () => {};
  return { page, state, calls, notices };
}

function switching() {
  const reads = {};
  const fixture = setup({ access: rights([browse, approve]), request(api) {
    return new Promise((resolve, reject) => { reads[api] = { resolve, reject }; });
  } });
  return { ...fixture, reads };
}

test('离开待审批后返回的拒绝清除待办，不在场地目录弹出或结束目录加载', async () => {
  const { page, notices, reads } = switching();
  await page.refreshManagementAccess();
  page.switchTab(tap('approvals'));
  page.setData({ pending: [{ id: 'old' }] });
  page.switchTab(tap('browse'));
  reads.listPendingVenueApprovals.reject({ statusCode: 403 });
  await flush();
  assert.deepEqual(notices, []);
  assert.equal(page.data.loading, true);
  assert.equal(page.data.pending.length, 0);
  assert.equal(page.data.pendingErrorText, feedback.forbidden);
  reads.listVenuesForBooking.resolve({ status: 'success', venues: [] });
  reads.listVenueBookingPurposes.resolve({ status: 'success', purposes: [] });
  await flush();
  assert.equal(page.data.loading, false);
  page.switchTab(tap('approvals'));
  assert.equal(page.data.pendingLoadFailed, false);
  assert.equal(page.data.pendingErrorText, '');
  reads.listPendingVenueApprovals.resolve({ status: 'forbidden' });
  await flush();
  assert.deepEqual(notices, [feedback.forbidden]);
});

test('离开浏览后目录与事由被拒不打断待审批，切回时重读并报告仍然存在的拒绝', async () => {
  const { page, notices, calls, reads } = switching();
  await page.refreshManagementAccess();
  page.setData({ venues: [{ id: 'old' }], purposes: [{ id: 'old' }] });
  page._ensureVenueDirectory();
  page.switchTab(tap('approvals'));
  reads.listVenuesForBooking.reject({ statusCode: 403 });
  reads.listVenueBookingPurposes.resolve({ status: 'forbidden' });
  await flush();
  assert.deepEqual(notices, []);
  assert.equal(page.data.loading, true);
  assert.equal(page.data.venues.length, 0);
  assert.equal(page.data.purposes.length, 0);
  reads.listPendingVenueApprovals.resolve({ status: 'success', pending: [] });
  await flush();
  assert.equal(page.data.loading, false);
  page.switchTab(tap('browse'));
  assert.equal(calls.filter(name => name === 'listVenuesForBooking').length, 2);
  assert.equal(calls.filter(name => name === 'listVenueBookingPurposes').length, 2);
  reads.listVenuesForBooking.resolve({ status: 'forbidden' });
  reads.listVenueBookingPurposes.resolve({ status: 'success', purposes: [] });
  await flush();
  assert.deepEqual(notices, [feedback.forbidden]);
});

test('重新核对权限失败后，迟到的场地目录和事由不能覆盖失败状态', async () => {
  const { page, notices, state, reads } = switching();
  await page.refreshManagementAccess();
  page._ensureVenueDirectory();
  state.access = new Error('network');
  await page.refreshManagementAccess(true);
  reads.listVenuesForBooking.resolve({ status: 'success', venues: [{ id: 'late' }] });
  reads.listVenueBookingPurposes.reject({ statusCode: 403 });
  await flush();
  assert.deepEqual(notices, []);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.venues.length, 0);
  assert.equal(page.data.venueAccessError, feedback.readFailed);
});

test('权限拒绝后重试，等待期间只显示加载，成功后才恢复可见项', async () => {
  const { page, state } = setup({ access: Object.assign(new Error('denied'), { statusCode: 403 }) });
  await page.refreshManagementAccess(true);
  assert.equal(page.data.venueAccessError, feedback.forbidden);
  let finish;
  state.access = new Promise(resolve => { finish = resolve; });
  page.retryVenueAccess();
  assert.equal(page.data.venueAccessError, '');
  assert.equal(page.data.venueTabs.browse, false);
  finish(rights([browse]));
  await flush();
  assert.equal(page.data.venueTabs.browse, true);
  assert.equal(page.data.venueAccessError, '');
});

test('管理直达和普通直达都先确定可用项，首帧不展示未确认的场地目录或空状态', async () => {
  const markup = read(path.join(root, 'venueBooking/venueBooking.wxml'));
  for (const management of [true, false]) {
    let finish;
    const { page, calls } = setup({ access: new Promise(resolve => { finish = resolve; }) });
    page.applyNavigationBarMetrics = page.bindDialogKeyboard = page.startPolling = page._loadWorkContextState = () => {};
    page._boundVenueChanged = () => {};
    page.onLoad(management ? { area: 'management' } : {});
    page.onShow();
    assert.deepEqual(calls, []);
    assert.equal(page.data.venueTabs.browse, undefined);
    finish(management ? rights([purposes], [purposes]) : rights([browse]));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.data.activeTab, management ? 'management' : 'browse');
    assert.equal(calls.filter(key => key === 'loadVenues').length, management ? 0 : 1);
    assert.equal(calls.filter(key => key === 'loadPurposes').length, management ? 0 : 1);
  }
  assert.ok(markup.includes("wx:elif=\"{{activeTab === 'browse' && venueTabs.browse}}\""));
  assert.ok(markup.includes("<app-loading wx:elif=\"{{activeTab === 'browse'}}\" />"), '独立等待状态应使用默认居中加载，禁止内联转圈');
  assert.ok(markup.includes('wx:if="{{!loading && !venues.length}}"'));
});

test('无岗位仅浏览，单个选项不显示切换栏，点击隐藏项无效', async () => {
  const { page, calls } = setup({ assigned: false, access: rights([browse, owned, approve, history]) });
  await page.refreshManagementAccess(true);
  assert.equal(page.data.showVenueTabs, false);
  assert.equal(page.data.venueTabs.browse, true);
  for (const key of ['bookings', 'approvals', 'management', 'fake']) page.switchTab(tap(key));
  assert.equal(page.data.activeTab, 'browse');
  assert.deepEqual(calls, ['loadVenues']);
});

test('个人借用和历史不等于管理授权，待办清零仍能看历史，同项不重读', async () => {
  const { page, calls, state } = setup({ access: rights([browse, owned, history]) });
  await page.refreshManagementAccess();
  assert.equal(page.data.showVenueTabs, true);
  assert.equal(page.data.managementAvailable, false);
  assert.equal(page.data.historyAvailable, true);
  page.switchTab(tap('bookings'));
  page.switchTab(tap('bookings'));
  assert.deepEqual(calls, ['loadMyBookings']);
  page.switchTab(tap('approvals'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.activeTab, 'approvals');
  assert.equal(page.data.pendingLoaded, true);
  assert.equal(calls.filter(key => key === 'listPendingVenueApprovals').length, 1);
  state.access = rights([browse, history]);
  await page.refreshManagementAccess();
  assert.equal(page.data.activeTab, 'browse');
  assert.equal(page.data.historyAvailable, false);
  assert.equal(page.data.pendingLoaded, false);
});

test('其他岗位有待办时可进入，最后一条消失后回到可用项，旧计数不覆盖新列表', async () => {
  const { page, state } = setup();
  await page.refreshManagementAccess();
  state.pending = [{ id: 'other', canProcessInCurrentContext: false }];
  await page.loadPendingCount();
  assert.equal(page.data.venueTabs.approvals, true);
  assert.equal(page.data.historyAvailable, false);
  let resolve;
  state.pending = new Promise(done => { resolve = done; });
  const delayed = page.loadPendingCount();
  state.pending = [];
  page.switchTab(tap('approvals'));
  await new Promise(done => setImmediate(done));
  resolve([{ id: 'old' }]);
  await delayed;
  assert.equal(page.data.activeTab, 'browse');
  assert.equal(page.data.showVenueTabs, false);
  assert.equal(page.data.pendingApprovalCount, 0);
});

test('单独的管理授权可直达，授权撤销、网络失败及恢复不残留旧页签', async () => {
  const { page, state } = setup({ access: rights([purposes], [purposes]) });
  await page.refreshManagementAccess();
  assert.equal(page.data.activeTab, 'management');
  assert.equal(page.data.showVenueTabs, false);
  state.access = rights([owned]);
  await page.refreshManagementAccess();
  assert.equal(page.data.activeTab, 'bookings');
  assert.equal(page.data.managementAvailable, false);
  state.access = new Error('network');
  await page.refreshManagementAccess();
  assert.ok(page.data.venueAccessError);
  assert.equal(page.data.showVenueTabs, false);
  state.access = rights([browse, approve]);
  page.retryVenueAccess();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.venueAccessError, '');
  assert.equal(page.data.venueTabs.approvals, true);
  assert.equal(page.data.historyAvailable, false);
});

test('场地管理加载前不展示四项，单项授权不读取无关目录，重试后恢复正确项', async () => {
  const { page, calls, state } = setup({ manager: true, access: rights([purposes], [purposes]) });
  assert.equal(page.data.hasPermission, false);
  assert.equal(page.data.visibleTabs.length, 0);
  await page.preparePermissionsAndLoad();
  assert.equal(page.data.activeTab, 'purposes');
  assert.equal(page.data.visibleTabs.length, 1);
  page.switchTab(tap('purposes'));
  assert.deepEqual(calls, ['loadPurposes']);
  state.access = new Error('network');
  await page.preparePermissionsAndLoad();
  assert.equal(page.data.permissionLoadFailed, true);
  state.access = rights([approve], [approve]);
  await page.preparePermissionsAndLoad();
  assert.equal(page.data.permissionLoadFailed, false);
  assert.equal(page.data.activeTab, 'pending');
  page.openPurposeManager();
  assert.equal(page.data.activeTab, 'pending');
  assert.deepEqual(calls, ['loadPurposes', 'notice']);
  state.access = rights(['venue.openRules.create'], ['venue.openRules.create']);
  await page.preparePermissionsAndLoad();
  assert.equal(page.data.activeTab, 'venue');
  assert.equal(page.data.ruleTabs.length, 1);
  assert.equal(page.data.ruleTabs[0].key, 'open');
});

test('单项时保留正文，切换控件按可用项数显示', () => {
  const booking = read(path.join(root, 'venueBooking/venueBooking.wxml'));
  for (const condition of ['showVenueTabs', 'venueTabs.browse', 'venueTabs.bookings', 'venueTabs.approvals',
    'managementAvailable', 'historyAvailable']) assert.ok(booking.includes('wx:if="{{' + condition + '}}"'));
  const management = read(path.join(root, 'venueManage/venueManagementContent.wxml'));
  assert.ok(management.includes('<app-loading wx:elif="{{!pendingPermissionReady}}" />'), '管理权限等待与场地入口使用相同的居中加载');
  assert.ok(management.includes('hasPermission && visibleTabs.length > 1'));
  assert.ok(management.includes('wx:if="{{ruleTabs.length > 1}}"'));
});
