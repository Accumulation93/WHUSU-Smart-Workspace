'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const loadManagement = require('../../scripts/lib/loadVenueManagementPage');
const session = require('../../miniprogram/utils/orgSession');
const pages = path.resolve(__dirname, '../../miniprogram/subpackages/venue/pages');
const start = Date.parse('2035-01-15T10:00:00+08:00');
const hour = 3600000;
const tap = dataset => ({ currentTarget: { dataset } });
const settle = () => new Promise(resolve => setImmediate(resolve));

function row(id, offset = 0) {
  return { id, status: 'approved', displayStatus: 'approved',
    timeStart: new Date(start + offset).toISOString(), timeEnd: new Date(start + offset + hour).toISOString(),
    myAction: 'approved', approvalProgress: { flowId: 'f', currentStep: 1, totalSteps: 1, isApproved: true,
      flowSteps: [], snapshots: [{ flowId: 'f', stepIndex: 0, comment: 'approved' }] } };
}

function setup(t, name) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start - 10000 });
  const file = path.join(pages, name, name + '.js');
  const load = createRequire(file);
  const calls = [], updates = [];
  const storage = { activeOrgId: 'org', activeRole: 'admin', activeContextId: 'one' };
  const previous = global.wx;
  global.wx = { getStorageSync: key => storage[key], hideLoading() {} };
  t.after(() => { global.wx = previous; });
  const state = { rows: [row('a')], pending: [], denied: false };
  let page;
  const env = { wx, Date, setTimeout, clearTimeout, Page(value) { page = value; }, require(key) {
    if (key.endsWith('/operationEvents') || key.includes('/locales/') || key.endsWith('/dateTime') || key.endsWith('/venueBookingDetail')) return load(key);
    if (key.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 80 }) };
    if (key.endsWith('/authContext')) return { getRuntimeProfile: () => ({}) };
    if (key.endsWith('/orgSession')) return session;
    if (key.endsWith('/eventBus')) return { on() {}, off() {} };
    if (key.endsWith('/api')) return {
      createResultError: result => result, showShortToast() {}, getErrorText: String,
      async callFunction({ name, data }) {
        calls.push({ name, data });
        if (state.denied) return { status: 'forbidden' };
        if (name === 'listAllVenueBookings') return { status: 'success',
          bookings: data.status === 'pending' && !data.timeFrom ? state.pending :
            state.rows.filter(item => !data.status || data.status === item.status) };
        if (name === 'listVenueApprovalHistory') return { status: 'success', history: state.rows };
        if (name === 'getVenueApprovalHistoryDetail') return { status: 'success', detail: state.rows[0] };
        throw new Error(name);
      }
    };
    return {};
  } };
  if (name === 'venueManage') page = loadManagement(env);
  else vm.runInNewContext(fs.readFileSync(file, 'utf8'), env, { filename: file });
  Object.assign(page, { _isPageVisible: true, _authorizationVisible: true,
    releaseDialogScrollLock() {}, unbindDialogKeyboard() {}, triggerEvent() {},
    setData(patch) {
      updates.push(patch);
      for (const [path, value] of Object.entries(patch)) {
        const keys = path.replace(/\[(\d+)\]/g, '.$1').split('.');
        const last = keys.pop();
        keys.reduce((parent, key) => parent[key], this.data)[last] = value;
      }
    }
  });
  session.consume(page);
  if (name === 'venueManage') {
    Object.assign(page.data, { activeTab: 'bookings', hasPermission: true, visibleTabs: [{ key: 'venue' }, { key: 'bookings' }] });
    page._initBookingsTimeRange();
  }
  return { page, calls, updates, state, tick: ms => t.mock.timers.tick(ms), switchRole() { storage.activeContextId = 'two'; } };
}

for (const filter of ['', 'approved', 'inUse', 'completed']) {
  test('借用管理停留在筛选 ' + (filter || 'all') + '，每个起止时刻更新列表和已打开的详情', async t => {
    const { page, state, calls, tick } = setup(t, 'venueManage');
    state.pending = [{ id: 'p', status: 'pending' }];
    state.rows.push(row('b', -hour));
    page.onFilterStatus(tap({ status: filter }));
    await settle();
    const list = () => page.data.bookings.map(item => item.id + ':' + item.displayStatus).join(',');
    assert.equal(list(), { '': 'p:pending,a:approved,b:inUse', approved: 'a:approved', inUse: 'b:inUse', completed: '' }[filter]);
    if (!filter || filter === 'approved') page.viewBookingDetail(tap({ id: 'a' }));
    page.data.expandedNodeKey = 'f-0';
    tick(11000);
    assert.equal(list(), { '': 'p:pending,a:inUse,b:completed', approved: '', inUse: 'a:inUse', completed: 'b:completed' }[filter]);
    if (!filter || filter === 'approved') assert.equal(page.data.bookingDetail._statusLabel, '使用中');
    if (filter === 'inUse') page.viewBookingDetail(tap({ id: 'a' }));
    tick(hour);
    assert.equal(list(), { '': 'p:pending,a:completed,b:completed', approved: '', inUse: '', completed: 'a:completed,b:completed' }[filter]);
    if (filter !== 'completed') assert.equal(page.data.bookingDetail._statusLabel, '已完成');
    if (!filter || filter === 'approved') assert.equal(page.data.expandedNodeKey, 'f-0');
    assert.equal(calls.length, 2);
    assert.ok(!page._stopBookingStatusClock);
  });
}

test('关闭借用详情后列表仍更新，切页签和重新加载被拒后停止更新', async t => {
  const { page, state, tick, updates } = setup(t, 'venueManage');
  await page.loadBookingsData();
  page.viewBookingDetail(tap({ id: 'a' }));
  page.closeBookingDetail();
  tick(11000);
  assert.equal(page.data.bookings[0].displayStatus, 'inUse');
  assert.equal(page.data.bookingDetailVisible, false);
  const late = page.loadBookingsData();
  page.switchTab(tap({ tab: 'venue' }));
  await late;
  assert.ok(!page._stopBookingStatusClock);
  page.switchTab(tap({ tab: 'bookings' }));
  await settle();
  page.viewBookingDetail(tap({ id: 'a' }));
  state.denied = true;
  await page.loadBookingsData();
  assert.ok(!page._stopBookingStatusClock && !page.data.bookingDetailVisible);
  assert.equal(page.data.bookings.length, 0);
  const count = updates.length;
  tick(hour);
  assert.equal(updates.length, count);
});

test('嵌入式场地管理退到后台和卸载后不再更新，身份变化也不执行旧回调', async t => {
  const { page, tick, updates, switchRole } = setup(t, 'venueManage');
  let component;
  const file = path.join(pages, 'venueManage/venueManagement.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { Component(value) { component = value; },
    require(name) {
      assert.equal(name, './venueManagementBehavior');
      const behavior = page.behaviors.find(item => item.methods && item.methods.loadBookingsData);
      assert.ok(behavior);
      return behavior;
    } }, { filename: file });
  await page.loadBookingsData();
  assert.ok(page._stopBookingStatusClock);
  component.pageLifetimes.hide.call(page);
  assert.ok(!page._stopBookingStatusClock);
  assert.equal(page.data.bookings.length, 0);
  page._authorizationVisible = page.data.hasPermission = true;
  await page.loadBookingsData();
  switchRole();
  const count = updates.length;
  tick(11000);
  assert.equal(updates.length, count);
  assert.ok(!page._stopBookingStatusClock);
  session.consume(page);
  await page.loadBookingsData();
  assert.equal(page.data.bookings[0].displayStatus, 'inUse');
  component.lifetimes.detached.call(page);
  assert.ok(!page._stopBookingStatusClock);
});

for (const name of ['venueApprovalHistory', 'venueApprovalHistoryDetail']) {
  test(name + ' 只更新使用状态，不改审批结论和快照，后台恢复时按最新时刻显示', async t => {
    const { page, updates, calls, tick } = setup(t, name);
    page.onLoad({ id: 'a' });
    page.onShow();
    await settle();
    const current = () => page.data.history ? page.data.history[0] : page.data.detail;
    assert.equal(current().displayStatus, 'approved');
    tick(11000);
    assert.equal(current()._statusLabel, '使用中');
    if (page.data.history) assert.equal(current()._statusClass, 'inUse');
    assert.equal(calls.length, 1);
    page.onHide();
    assert.ok(!page._stopBookingStatusClock);
    const count = updates.length;
    tick(hour);
    assert.equal(updates.length, count);
    page.onShow();
    await settle();
    assert.equal(current().displayStatus, 'completed');
    assert.equal(current()._statusLabel, '已完成');
    if (page.data.history) assert.equal(current()._statusClass, 'completed');
    assert.equal(current().status, 'approved');
    assert.equal(current().myAction, 'approved');
    assert.equal(current().approvalProgress.snapshots[0].comment, 'approved');
    assert.equal(calls.length, 2);
    page.onUnload();
  });
}

for (const name of ['venueBooking', 'venueManage']) {
  test(name + ' 周表详情随起止时刻更新，关闭详情和日程均停止计时', t => {
    const { page, calls, tick } = setup(t, name);
    Object.assign(page.data, { activeTab: name === 'venueManage' ? 'venue' : 'browse', scheduleVisible: true });
    const open = () => page.onTimetableBlockTap(tap({ block: { booking: row('a') } }));
    open();
    assert.ok(page._stopBookingStatusClock);
    page.closeBookingDetail();
    assert.ok(!page._stopBookingStatusClock);
    open();
    if (name === 'venueManage') page.closeVenueSchedule();
    else page.closeSchedule();
    assert.ok(!page._stopBookingStatusClock);
    page.data.scheduleVisible = true;
    open();
    page.data.expandedNodeKey = 'f-0';
    tick(11000);
    assert.equal(page.data.bookingDetail._statusLabel, '使用中');
    tick(hour);
    assert.equal(page.data.bookingDetail._statusLabel, '已完成');
    assert.equal(page.data.expandedNodeKey, 'f-0');
    assert.equal(calls.length, 0);
    assert.ok(!page._stopBookingStatusClock);
  });
}

test('普通端周表详情在后台跨过开始时刻，返回立即恢复并继续等到结束', t => {
  const { page, tick } = setup(t, 'venueBooking');
  Object.assign(page, { _loadUserInfo() {}, _loadWorkContextState() {}, loadVenues() {}, loadPurposes() {},
    refreshManagementAccess() {}, startPolling() {}, stopPolling() {} });
  page.data.scheduleVisible = true;
  page.onTimetableBlockTap(tap({ block: { booking: row('a') } }));
  page.onHide();
  assert.ok(!page._stopBookingStatusClock);
  tick(11000);
  page.onShow();
  assert.equal(page.data.bookingDetail.displayStatus, 'inUse');
  assert.ok(page._stopBookingStatusClock);
  tick(hour);
  assert.equal(page.data.bookingDetail.displayStatus, 'completed');
  page.onUnload();
});
