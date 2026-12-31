'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const projectRoot = path.resolve(__dirname, '../..');
const locale = require('../../miniprogram/locales/zh-CN/main');
const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createOverview(notificationItems, options) {
  const settings = options || {};
  return {
    status: 'success',
    organizations: [],
    todos: { items: [], total: 0, nextCursor: '' },
    notifications: {
      items: notificationItems,
      total: settings.total === undefined ? notificationItems.length : settings.total,
      unreadCount: settings.unreadCount === undefined
        ? notificationItems.filter((item) => !item.isRead).length
        : settings.unreadCount,
      nextCursor: ''
    },
    partial: !!settings.partial,
    failedOrganizations: settings.failedOrganizations || []
  };
}

function loadPage(relativePath, responseQueues, runtimeOptions) {
  if (responseQueues.getMessageOverview) {
    responseQueues.listTodos = responseQueues.getMessageOverview.map(result => Object.assign({}, result, result.todos));
    responseQueues.listNotifications = responseQueues.getMessageOverview.map(result => Object.assign({}, result, result.notifications));
  }
  const runtime = runtimeOptions || {};
  const source = fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
  const calls = [];
  const toasts = [];
  const modals = [];
  const storage = new Map();
  let definition = null;

  const api = {
    getErrorText: require('../../miniprogram/utils/api').getErrorText,
    async callFunction(options) {
      calls.push(options.name);
      const queue = responseQueues[options.name] || [];
      assert.ok(queue.length, `缺少 ${options.name} 的模拟响应`);
      const next = queue.shift();
      if (typeof next === 'function') return next(options.data);
      if (next instanceof Error) throw next;
      return clone(next);
    },
    formatAuditTime(value) {
      return value || '';
    },
    showShortToast(message) {
      toasts.push(message);
    }
  };
  const orgSession = {
    getAuthenticatedState() { return runtime.session || null; },
    beginRequest() { return {}; },
    isRequestCurrent() { return true; },
    isCurrent(session) { return session.orgId === 'org-a' && session.role === 'user'; },
    getSnapshot() { return { token: 'local-test', orgId: 'org-a', contextId: '', role: 'user' }; },
    consume() { return { changed: false, snapshot: this.getSnapshot() }; },
    invalidateRequests() {},
    commitContext() {}
  };
  const mocks = {
    '../../../../utils/operationEvents': require('../../miniprogram/utils/operationEvents'),
    '../../../../utils/pageKeyboard': require('../../miniprogram/utils/pageKeyboard'),
    '../../../../utils/api': api,
    '../../../../utils/orgSession': orgSession,
    // 本组仅验证消息批量操作；可选绑定的生命周期在专项测试中覆盖。
    '../../../../utils/passwordBindingOffer': { start() {}, cancel() {} },
    '../../../../utils/deviceMetadataReport': { start() {}, cancel() {} },
    '../../../../utils/messageScope': {
      getScope() { return { organizationId: '', organizationName: locale.messageCenter.messages.allOrganizations }; },
      setScope() {},
      resetScope() {}
    },
    '../../../../utils/organizationActivation': { activateOrganization: async function() { return {}; } },
    '../../../../utils/authContext': {
      clearUnifiedAuthentication() {},
      normalizeProfile(value) { return value; },
      resolveContextId() { return ''; }
    },
    '../../../../utils/notificationNavigationReceipt': require('../../miniprogram/utils/notificationNavigationReceipt'),
    '../../../../locales/zh-CN/generated/utils/trustedNavigation': require('../../miniprogram/locales/zh-CN/generated/utils/trustedNavigation'),
    '../../../../utils/trustedNavigation': {
      navigateToTrustedRoute(url, handlers) {
        if (runtime.navigationSucceeds === false) {
          if (handlers && handlers.fail) handlers.fail({ errMsg: 'navigateTo:fail' });
          return false;
        }
        if (handlers && handlers.success) handlers.success({ errMsg: 'navigateTo:ok' });
        return true;
      },
      reLaunchPortalThenNavigate() { return true; },
      reLaunchTrustedRoute() { return true; },
      isTrustedRoute() { return true; }
    },
    '../../../../utils/eventBus': { on() {}, off() {} },
    '../../../../utils/messageFactsView': require('../../shared/messageFactsView'),
    '../../../../utils/messageRoleTags': require('../../miniprogram/utils/messageRoleTags'),
    '../../../../locales/zh-CN/messageFacts': require('../../shared/locales/zh-CN/messageFacts'),
    '../../../../utils/adminPermissions': {
      filterPortalCards(cards) { return cards; },
      refreshMyPermissions: async function() {}
    },
    '../../../../utils/authorizationAccess': { readCurrentAuthorizationAccess: async function() { return null; } },
    '../../../../utils/authorizationEntryView': require('../../shared/authorizationEntryView'),
    '../../../../utils/managementInsights': require('../../miniprogram/utils/managementInsights'),
    '../../../../locales/zh-CN/workspaceInsights': require('../../miniprogram/locales/zh-CN/workspaceInsights'),
    '../../../../utils/portalExit': { shouldClearAuthenticationOnPortalExit() { return false; } },
    '../../../../locales/zh-CN/main': locale,
    '../../../../locales/zh-CN/identityCard': require('../../miniprogram/locales/zh-CN/identityCard'),
    '../../../../locales/zh-CN/calendar': require('../../miniprogram/locales/zh-CN/calendar'),
    '../../../../locales/zh-CN/authorization': require('../../shared/locales/zh-CN/authorization'),
    // 门户默认落地门户后会在无会话时探测微信会话；这里统一视为“无法确认”，不改变本测试的前置会话。
    '../../../../utils/startupSession': { probeStartupSession: () => Promise.resolve({ state: 'unavailable' }) },
    // 门户自绘顶栏从平台胶囊推算几何；桩值不影响本测试的消息链路断言。
    '../../../../utils/navigationBarMetrics': {
      getNavigationBarMetrics: () => ({ statusBarHeight: 20, barHeight: 44, capsuleInset: 88, totalHeight: 64 })
    },
    '../../../../locales/zh-CN/messagePerformance': require('../../miniprogram/locales/zh-CN/messagePerformance'),
    '../../../../utils/messagePageRequests': require('../../miniprogram/utils/messagePageRequests'),
    '../../../../utils/messageQueries': { invalidate() {}, load(name, data) { return api.callFunction({ name, data }); } },
    '../../../../utils/dateTime': require('../../miniprogram/utils/dateTime')
  };
  const wx = {
    getStorageSync(key) {
      if (runtime.storageThrows) throw new Error('storage unavailable');
      return storage.get(key) || '';
    },
    setStorageSync(key, value) {
      if (runtime.storageThrows) throw new Error('storage unavailable');
      storage.set(key, value);
    },
    removeStorageSync(key) { storage.delete(key); },
    setNavigationBarTitle() {},
    showModal(options) { modals.push(options); },
    showToast(options) { toasts.push(options.title); },
    reLaunch() {}
  };
  const sandbox = {
    require(request) {
      if (request.endsWith('/appToast')) return wx;
      if (request.endsWith('/requestFeedback')) return require('../../miniprogram/locales/zh-CN/requestFeedback');
      if (request.endsWith('/actionFeedback')) return reason => toasts.push(reason);
      assert.ok(Object.prototype.hasOwnProperty.call(mocks, request), `未模拟依赖：${request}`);
      return mocks[request];
    },
    Page(value) { definition = value; },
    wx,
    console,
    setInterval,
    clearInterval,
    getCurrentPages() { return []; }
  };
  vm.runInNewContext(source, sandbox, { filename: relativePath });
  assert.ok(definition, `${relativePath} 必须注册 Page`);
  const page = Object.assign({}, definition);
  page.data = clone(definition.data);
  page.setData = function(patch) {
    Object.assign(this.data, patch);
  };
  return { page, calls, toasts, modals };
}

async function testMessageTabAvailability() {
  const center = 'miniprogram/subpackages/message/pages/messageCenter/messageCenter';
  const portal = 'miniprogram/subpackages/main/pages/portal/portal';
  const markup = path => fs.readFileSync(projectRoot + '/' + path + '.wxml', 'utf8');
  assert.ok(markup(center).includes('wx:if="{{showMessageTabs}}" class="tabs-card'));
  assert.ok(markup(portal).includes('ui-compact-segmented" wx:if="{{filteredPortalCards.length}}"'));
  assert.ok(markup(portal).includes('wx:if="{{notifications.length || notificationCount || notificationPartial}}"'));
  assert.ok(markup(portal).includes('wx:if="{{todos.length || todoCount || todoPartial}}"'));
  const event = tab => ({currentTarget: {dataset: {tab}}});
  const empty = {items: [], total: 0, unreadCount: 0};
  const notice = { ...empty, items: [{id: 'read', isRead: true}], total: 1 };
  const task = { ...empty, items: [{id: 'todo'}], total: 1 };
  for (const selected of ['todos', 'notifications']) {
    const notification = selected === 'notifications';
    for (const emptyFirst of [true, false]) {
      const page = loadPage(center + '.js', {}).page;
      page.setData({ activeTab: selected });
      const available = notification ? task : notice;
      if (emptyFirst) page.applyOverviewPage(empty, notification);
      else page.applyOverviewPage(available, !notification);
      assert.equal(page.data.messagePanelReady, false, '另一类消息未确定前，不展示空列表或错误的栏目标题');
      if (emptyFirst) page.applyOverviewPage(available, !notification);
      else page.applyOverviewPage(empty, notification);
      assert.equal(page.data.messagePanelReady, true);
      assert.equal(page.data.activeTab, notification ? 'todos' : 'notifications');
    }
    const failed = loadPage(center + '.js', {}).page;
    failed.setData({ activeTab: selected });
    failed.markOverviewFailed(notification);
    assert.equal(failed.data.messagePanelReady, true, '当前请求失败应立即展示重试');
  }
  assert.ok(markup(center).includes('wx:if="{{!messagePanelReady}}"'));
  const firstPage = loadPage(center + '.js', {}).page;
  firstPage.applyOverviewPage(task, false);
  assert.equal(firstPage.data.messagePanelReady, true);
  assert.equal(firstPage.data.showMessageTabs, false);
  firstPage.applyOverviewPage(notice, true);
  assert.equal(firstPage.data.showMessageTabs, true);
  const pending = loadPage(center + '.js', {}).page;
  pending.applyOverviewPage(notice, true);
  assert.equal(pending.data.showMessageTabs, true);
  pending.switchTab(event('notifications'));
  assert.equal(pending.data.activeTab, 'notifications');
  assert.equal(pending.data.messagePanelReady, true);
  pending.applyOverviewPage(empty, false);
  assert.equal(pending.data.showMessageTabs, false);
  let settle;
  const late = loadPage(center + '.js', {
    deleteAllNotifications: [() => new Promise(resolve => { settle = resolve; })]
  });
  late.page.applyOverviewPage(task, false);
  late.page.applyOverviewPage(notice, true);
  late.page.switchTab(event('notifications'));
  late.page.deleteAllNotifications();
  const writing = late.modals[0].success({confirm: true});
  late.page.onHide();
  settle({status: 'error'});
  await writing;
  late.page._isPageVisible = true;
  late.page.applyOverviewPage(notice, true);
  assert.equal(late.page.data.showMessageTabs, true);
  assert.equal(late.page.data.notifications.length, 1);
  for (const first of [true, false]) {
    for (const activeTab of ['todos', 'notifications']) {
      const { page, modals, calls } = loadPage(center + '.js', {
        deleteAllNotifications: [{ status: 'success' }]
      });
      page.setData({ activeTab });
      assert.equal(page.data.showMessageTabs, false);
      page.applyOverviewPage(empty, first);
      page.applyOverviewPage(empty, !first);
      assert.equal(page.data.showMessageTabs, false);
      assert.equal(page.data.messagePanelReady, true);
      assert.equal(page.data.activeTab, activeTab);
      page.applyOverviewPage(notice, true);
      assert.equal(page.data.activeTab, 'notifications');
      assert.equal(page.data.showMessageTabs, false);
      page.switchTab(event('todos'));
      page.switchTab(event('invalid'));
      assert.equal(page.data.activeTab, 'notifications');
      page.applyOverviewPage(task, false);
      assert.equal(page.data.showMessageTabs, true);
      page.switchTab(event('todos'));
      assert.equal(page.data.activeTab, 'todos');
      page.applyOverviewPage({ ...empty, partial: true }, true);
      assert.equal(page.data.showMessageTabs, true);
      page.applyOverviewPage(empty, false);
      assert.equal(page.data.activeTab, 'notifications');
      assert.equal(page.data.partial, true);
      page.markOverviewFailed(false);
      assert.equal(page.data.showMessageTabs, true);
      page.switchTab(event('todos'));
      assert.equal(page.data.todoError, true);
      assert.equal(page.data.partial, false);
      page.applyOverviewPage(notice, true);
      page.applyOverviewPage(task, false);
      page.switchTab(event('notifications'));
      page.deleteAllNotifications();
      await modals[0].success({confirm: true});
      assert.equal(page.data.showMessageTabs, false);
      assert.equal(page.data.activeTab, 'todos');
      assert.deepEqual(calls, ['deleteAllNotifications']);
      page.applyOverviewPage(notice, true);
      assert.equal(page.data.showMessageTabs, true);
      assert.equal(page.data.notifications.length, 1);
    }
  }
}

async function testOrganizationRefreshSafety() {
  const base = 'miniprogram/subpackages/message/pages/messageCenter/messageCenter';
  const a = { id: 'a', name: '甲单位' }, b = { id: 'b', name: '乙单位' };
  const result = (...organizations) => ({ status: 'success', items: [], organizations });
  const pick = (page, index, organizationId) => page.selectOrganizationOption({ currentTarget: { dataset: { index, organizationId } } });
  const reordered = loadPage(base + '.js', {
    listTodos: [result(a, b)], listNotifications: [result(b, a)]
  });
  const page = reordered.page;
  page.data.organizationOptions = page.buildOrganizationOptions([a, b]);
  page.openOrganizationPicker();
  pick(page, 1, 'a');
  await page.loadOverview(true);
  assert.equal(page.data.organizationOptions[page.data.pendingOrganizationIndex].id, 'a');
  pick(page, 1, 'a');
  const reads = [];
  page.loadOverview = () => reads.push(clone(page.selectedOrganizationData()));
  page.confirmOrganizationPicker();
  assert.deepEqual(reads, [{organizationId: 'a'}]);
  assert.equal(page.data.selectedOrganizationName, '甲单位');
  assert.ok(fs.readFileSync(path.join(projectRoot, base + '.wxml'), 'utf8').includes('data-organization-id="{{item.id}}"'));
  const missing = loadPage(base + '.js', { listTodos: [result(b)], listNotifications: [result(b)] });
  missing.page.data.organizationOptions = missing.page.buildOrganizationOptions([a, b]);
  missing.page.openOrganizationPicker();
  pick(missing.page, 1, 'a');
  await missing.page.loadOverview(true);
  missing.page.confirmOrganizationPicker();
  assert.equal(missing.page.data.organizationPickerVisible, true);
  assert.equal(missing.page.data.pendingOrganizationIndex, -1);
  assert.equal(missing.page.data.selectedOrganizationId, '');
  assert.deepEqual(missing.toasts, [locale.messageCenter.messages.selectOrganization]);
  assert.deepEqual(missing.calls, ['listTodos','listNotifications']);
  missing.page.closeOrganizationPicker();
  missing.page.openOrganizationPicker();
  assert.equal(missing.page.data.pendingOrganizationIndex, 0);
}

async function testClearScopeCannotExpand() {
  const base = 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js';
  const all = { status: 'success', organizations: [], items: [{id:'new'}], total: 1 };
  const sent = [];
  const {page, modals, toasts} = loadPage(base, {
    listTodos: [{status:'org_access_denied'}, all],
    listNotifications: [all, all],
    deleteAllNotifications: [data => { sent.push(clone(data)); return {status:'success'}; }]
  });
  seedNotifications(page);
  page.data.selectedOrganizationId = 'a';
  page.deleteAllNotifications();
  await page.loadOverview(true);
  await page._overviewPromise;
  assert.equal(page.data.selectedOrganizationId, '');
  await modals[0].success({confirm:true});
  assert.deepEqual(sent, []);
  assert.deepEqual(toasts, [locale.messageCenter.messages.selectOrganization]);
  assert.equal(page.data.notifications[0].id, 'new');
}

async function testScopeSwitchDuringWrite() {
  const base = 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js';
  for (const route of ['deleteAllNotifications', 'markAllNotificationsRead', 'deleteNotification']) {
    let resolve, sent;
    const hold = new Promise(done => {resolve = done;});
    const {page, modals, toasts} = loadPage(base, { [route]: [data => { sent = clone(data); return hold; }] });
    seedNotifications(page);
    page.data.selectedOrganizationId = 'a';
    page.data.notifications[0].organizationId = 'a';
    page.data.organizationOptions = page.buildOrganizationOptions([{id:'a',name:'甲'},{id:'b',name:'乙'}]);
    let pending;
    if (route === 'deleteAllNotifications') {
      page.deleteAllNotifications();
      pending = modals[0].success({confirm:true});
    } else if (route === 'markAllNotificationsRead') pending = page.markAllRead();
    else pending = page.deleteNotification({currentTarget:{dataset:{id:'notice-before'}}});
    assert.equal(sent.organizationId, 'a');
    page.loadOverview = () => {};
    page.openOrganizationPicker();
    page.selectOrganizationOption({currentTarget:{dataset:{index:2,organizationId:'b'}}});
    page.confirmOrganizationPicker();
    page.setData({notifications:[{id:'new',organizationId:'b'}],notificationTotal:1});
    resolve({status:'error'});
    await pending;
    assert.equal(page.data.selectedOrganizationId, 'b');
    assert.equal(page.data.notifications[0].id, 'new');
    assert.equal(page.data.notificationTotal, 1);
    assert.deepEqual(toasts, []);
  }
}

function testOrganizationScopePicker() {
  const base = 'miniprogram/subpackages/message/pages/messageCenter/messageCenter';
  const view = fs.readFileSync(path.join(projectRoot, base + '.wxml'), 'utf8');
  const styles = fs.readFileSync(path.join(projectRoot, base + '.wxss'), 'utf8');
  assert.equal(view.split('class="button-row ui-action-pair ui-dialog-footer"').length - 1, 2);
  assert.ok(view.includes('ui-choice-row organization-picker-item'));
  assert.ok(view.includes("pendingOrganizationIndex === index ? 'is-selected'"));
  assert.ok(view.includes('aria-role="radio" aria-checked="{{pendingOrganizationIndex === index}}"'));
  assert.doesNotMatch(styles, /\.(message-dialog-btn|organization-picker-actions|message-switch-actions|organization-picker-option-active)\b/);
  const { page } = loadPage(base + '.js', {});
  page.data.organizationOptions = page.buildOrganizationOptions([{id: 'a', name: 'Alpha'}, {id: 'b', name: 'Beta'}]);
  const reads = [];
  page.loadOverview = () => reads.push(clone(page.selectedOrganizationData()));
  const select = index => page.selectOrganizationOption({currentTarget: {dataset: {organizationId: page.data.organizationOptions[index].id}}});
  page.openOrganizationPicker();
  select(1);
  select(2);
  assert.equal(page.data.pendingOrganizationIndex, 2);
  assert.equal(page.data.selectedOrganizationId, '');
  page.closeOrganizationPicker();
  assert.equal(page.data.organizationPickerVisible, false);
  page.openOrganizationPicker();
  assert.equal(page.data.pendingOrganizationIndex, 0);
  select(2);
  page.confirmOrganizationPicker();
  assert.equal(page.data.selectedOrganizationName, 'Beta');
  page.openOrganizationPicker();
  select(2);
  page.confirmOrganizationPicker();
  assert.deepEqual(reads, [{organizationId: 'b'}]);
  page.openOrganizationPicker();
  select(0);
  page.confirmOrganizationPicker();
  assert.equal(page.data.selectedOrganizationId, '');
  assert.equal(page.data.selectedOrganizationName, locale.messageCenter.messages.allOrganizations);
  assert.deepEqual(reads, [{organizationId: 'b'}, {}]);
}

function seedNotifications(page) {
  if (page.markAllRead) page.data.activeTab = 'notifications';
  page.data.notifications = [{ id: 'notice-before', isRead: false }];
  page.data.notificationTotal = 1;
  page.data.unreadCount = 1;
  page.data.notificationCount = 1;
  page.data.partial = false;
  page.data.messagePartial = false;
}

async function testNotificationReadiness() {
  const center = 'miniprogram/subpackages/message/pages/messageCenter/messageCenter';
  const portal = 'miniprogram/subpackages/main/pages/portal/portal';
  const item = { id: 'notice-before', organizationId: 'a', isRead: false };
  const organizations = [{ id: 'a' }, { id: 'b' }];
  const todos = { status: 'success', organizations, items: [], total: 0 };
  const notifications = { ...todos, items: [item], total: 1, unreadCount: 1 };
  const failure = { status: 'error' };
  const event = { currentTarget: { dataset: { id: item.id } } };
  const select = (page, organizationId) => {
    page.openOrganizationPicker();
    page.selectOrganizationOption({ currentTarget: { dataset: { organizationId } } });
    page.confirmOrganizationPicker();
  };
  const switchTo = (page, tab) => page.switchTab({ currentTarget: { dataset: { tab } } });

  for (const pathName of [center, portal]) {
    const isPortal = pathName === portal;
    const load = page => isPortal ? page.loadMessageOverview(true) : page.loadOverview(true, true);
    const retry = page => isPortal ? page.retryMessageOverview() : page.retryOverview();
    const mark = isPortal ? 'markAllNotificationsRead' : 'markAllRead';
    const view = fs.readFileSync(path.join(projectRoot, pathName + '.wxml'), 'utf8');
    const actions = view.split('\n').filter(row => row.includes('class="message-actions"') || row.includes('bindtap="markAllNotificationsRead"') || row.includes('catchtap="deleteNotification"'));
    assert.equal(actions.length, 2);
    for (const row of actions) {
      assert.match(row, /!notificationLoading && !notificationError && !notificationPartial/);
    }
    for (const bad of [failure, { ...notifications, partial: true }, { ...notifications, failedOrganizations: [{ id: 'b' }] }]) {
      let finish;
      const h = loadPage(pathName + '.js', {
        listTodos: [todos, todos, { ...todos, partial: true }],
        listNotifications: [notifications, () => new Promise(resolve => { finish = resolve; }), notifications, notifications],
        markAllNotificationsRead: [data => {
          assert.deepStrictEqual(clone(data), isPortal ? {} : { organizationId: 'a' });
          return { status: 'success' };
        }]
      });
      const page = h.page;
      if (!isPortal) page.setData({ activeTab: 'notifications', selectedOrganizationId: 'a' });
      await load(page);
      if (isPortal) Object.assign(page.data.notifications[0], { _swipeX: -72, _showDelete: true });
      const pending = load(page);
      await page[mark]();
      await page.deleteNotification(event);
      if (!isPortal) page.deleteAllNotifications();
      assert.equal(h.calls.length, 4);
      assert.equal(h.modals.length, 0);
      assert.equal(h.toasts.at(-1), feedback.busy);
      finish(bad);
      await pending;
      assert.equal(page.data.notificationError, bad === failure);
      assert.equal(page.data.notificationPartial, bad !== failure);
      assert.equal(page.data.notifications.length, 1);
      if (isPortal) assert.equal(page.data.notifications[0]._swipeX, 0);
      await page[mark]();
      await page.deleteNotification(event);
      if (!isPortal) page.deleteAllNotifications();
      assert.equal(h.modals.length, 0);
      assert.equal(h.calls.length, 4);
      assert.equal(h.toasts.at(-1), bad === failure ? feedback.readFailed : feedback.partialRead);
      assert.equal(page.data.notifications[0].isRead, false);
      await retry(page);
      assert.equal(page.data.notificationError || page.data.notificationPartial, false);
      assert.deepStrictEqual(h.calls, ['listTodos','listNotifications','listTodos','listNotifications','listNotifications']);
      assert.equal(page.data.todoPartial, false);
      await load(page);
      assert.equal(page.data.todoPartial, true);
      if (!isPortal) {
        assert.equal(page.data.partial, false);
        switchTo(page, 'todos');
        assert.equal(page.data.partial, true);
        switchTo(page, 'notifications');
        assert.equal(page.data.partial, false);
      }
      await page[mark]();
      assert.equal(page.data.notifications[0].isRead, true);
      assert.deepStrictEqual(h.calls, ['listTodos','listNotifications','listTodos','listNotifications','listNotifications','listTodos','listNotifications','markAllNotificationsRead']);
    }
    const h = loadPage(pathName + '.js', {
      listTodos: [todos], listNotifications: [notifications],
      deleteNotification: [data => {
        assert.deepStrictEqual(clone(data), { id: item.id, organizationId: 'a' });
        return { status: 'success' };
      }]
    });
    seedNotifications(h.page);
    await h.page.deleteNotification(event);
    assert.deepStrictEqual(h.calls, ['deleteNotification','listNotifications']);
  }

  for (const after of [failure, { ...notifications, partial: true }, { ...notifications, items: [{ ...item, id: 'replacement' }] }, notifications]) {
    const h = loadPage(center + '.js', {
      listTodos: [todos, todos], listNotifications: [notifications, after],
      deleteAllNotifications: [data => {
        assert.deepStrictEqual(clone(data), { organizationId: 'a' });
        return { status: 'success' };
      }]
    });
    const page = h.page;
    page.setData({ activeTab: 'notifications', selectedOrganizationId: 'a' });
    await page.loadOverview(true);
    page.deleteAllNotifications();
    await page.loadOverview(true);
    await h.modals[0].success({ confirm: true });
    const same = after === notifications;
    assert.equal(h.calls.filter(x => x === 'deleteAllNotifications').length, same ? 1 : 0);
    assert.equal(h.toasts.length, same ? 0 : 1);
    assert.equal(page.data.notificationTotal, same ? 0 : 1);
  }

  let late;
  const h = loadPage(center + '.js', {
    listTodos: [{ ...todos, partial: true }, todos, failure],
    listNotifications: [notifications, () => new Promise(resolve => { late = resolve; }),
      { ...notifications, items: [{ ...item, id: 'new', organizationId: 'b' }] }]
  });
  const page = h.page;
  page.setData({ activeTab: 'notifications', selectedOrganizationId: 'a' });
  await page.loadOverview(true);
  page.deleteAllNotifications();
  const first = page.loadOverview(true);
  select(page, 'b');
  await page._overviewPromise;
  await h.modals[0].success({ confirm: true });
  late({ ...notifications, partial: true });
  await first;
  assert.equal(page.data.notifications[0].id, 'new');
  assert.equal(page.data.selectedOrganizationId, 'b');
  assert.equal(page.data.todoError, true);
  assert.equal(page.data.partial || page.data.notificationPartial || page.data.todoPartial || page.data.notificationError, false);
  assert.equal(h.calls.length, 6);
  assert.deepEqual(h.toasts, [locale.messageCenter.messages.selectOrganization]);
}

async function testMessageCenterMarkAllPartialRefreshesTruth() {
  const harness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    {
      markAllNotificationsRead: [{
        status: 'success',
        partial: false,
        failedOrganizations: [{ organizationId: 'org-b', organizationName: '乙组织' }]
      }],
      getMessageOverview: [createOverview([{ id: 'notice-real', isRead: false }])]
    }
  );
  seedNotifications(harness.page);

  await harness.page.markAllRead();

  assert.deepStrictEqual(harness.calls, ['markAllNotificationsRead', 'listNotifications']);
  assert.strictEqual(harness.page.data.unreadCount, 1);
  assert.strictEqual(harness.page.data.notifications[0].id, 'notice-real');
  assert.strictEqual(harness.page.data.notifications[0].isRead, false);
  assert.deepStrictEqual(harness.toasts, [locale.messageCenter.messages.partialBulkAction]);
}

async function testMessageCenterMarkAllSuccessKeepsOptimisticResult() {
  const harness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    { markAllNotificationsRead: [{ status: 'success', partial: false, failedOrganizations: [] }] }
  );
  seedNotifications(harness.page);

  await harness.page.markAllRead();

  assert.deepStrictEqual(harness.calls, ['markAllNotificationsRead']);
  assert.strictEqual(harness.page.data.unreadCount, 0);
  assert.strictEqual(harness.page.data.notifications[0].isRead, true);
  assert.deepStrictEqual(harness.toasts, []);
}

async function testMessageCenterMarkAllFailureRollsBackAndRefreshes() {
  const harness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    {
      markAllNotificationsRead: [new Error('network')],
      getMessageOverview: [createOverview([{ id: 'notice-after-failure', isRead: false }])]
    }
  );
  seedNotifications(harness.page);

  await harness.page.markAllRead();

  assert.deepStrictEqual(harness.calls, ['markAllNotificationsRead', 'listNotifications']);
  assert.strictEqual(harness.page.data.unreadCount, 1);
  assert.strictEqual(harness.page.data.notifications[0].id, 'notice-after-failure');
  assert.equal(harness.modals.at(-1).title, feedback.unknownTitle);
  assert.equal(harness.modals.at(-1).content, feedback.writeResultUnknown);
}

async function testMessageCenterClearPartialRefreshesTruth() {
  const harness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    {
      deleteAllNotifications: [{ status: 'success', partial: true }],
      getMessageOverview: [createOverview([{ id: 'notice-not-deleted', isRead: true }], { unreadCount: 0 })]
    }
  );
  seedNotifications(harness.page);

  harness.page.deleteAllNotifications();
  assert.strictEqual(harness.modals.length, 1);
  await harness.modals[0].success({ confirm: true });

  assert.deepStrictEqual(harness.calls, ['deleteAllNotifications', 'listNotifications']);
  assert.strictEqual(harness.page.data.notificationTotal, 1);
  assert.strictEqual(harness.page.data.notifications[0].id, 'notice-not-deleted');
  assert.deepStrictEqual(harness.toasts, [locale.messageCenter.messages.partialBulkAction]);
}

async function testMessageCenterClearSuccessKeepsOptimisticResult() {
  const harness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    { deleteAllNotifications: [{ status: 'success', partial: false, failedOrganizations: [] }] }
  );
  seedNotifications(harness.page);

  harness.page.deleteAllNotifications();
  await harness.modals[0].success({ confirm: true });

  assert.deepStrictEqual(harness.calls, ['deleteAllNotifications']);
  assert.strictEqual(harness.page.data.notificationTotal, 0);
  assert.strictEqual(harness.page.data.unreadCount, 0);
  assert.strictEqual(harness.page.data.notifications.length, 0);
  assert.deepStrictEqual(harness.toasts, []);
}

async function testMessageCenterClearFailureRollsBackAndRefreshes() {
  const harness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    {
      deleteAllNotifications: [{ status: 'error', message: 'failed' }],
      getMessageOverview: [createOverview([{ id: 'notice-after-clear-failure', isRead: false }])]
    }
  );
  seedNotifications(harness.page);

  harness.page.deleteAllNotifications();
  await harness.modals[0].success({ confirm: true });

  assert.deepStrictEqual(harness.calls, ['deleteAllNotifications', 'listNotifications']);
  assert.strictEqual(harness.page.data.notificationTotal, 1);
  assert.strictEqual(harness.page.data.unreadCount, 1);
  assert.strictEqual(harness.page.data.notifications[0].id, 'notice-after-clear-failure');
  assert.equal(harness.modals.at(-1).title, feedback.unknownTitle);
  assert.equal(harness.modals.at(-1).content, feedback.writeResultUnknown);
}

async function testMessageCenterSingleDeleteFailureRestoresCompleteState() {
  const harness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    {
      deleteNotification: [{ status: 'error', message: 'failed' }],
      getMessageOverview: [createOverview(
        [{ id: 'notice-authoritative', isRead: false }],
        { total: 3, unreadCount: 2, partial: true, failedOrganizations: [{ organizationId: 'org-b' }] }
      )]
    }
  );
  seedNotifications(harness.page);

  await harness.page.deleteNotification({ currentTarget: { dataset: { id: 'notice-before' } } });

  assert.deepStrictEqual(harness.calls, ['deleteNotification', 'listNotifications']);
  assert.strictEqual(harness.page.data.notifications[0].id, 'notice-authoritative');
  assert.strictEqual(harness.page.data.notificationTotal, 3);
  assert.strictEqual(harness.page.data.unreadCount, 2);
  assert.strictEqual(harness.page.data.partial, true);
  assert.equal(harness.modals.at(-1).title, feedback.unknownTitle);
  assert.equal(harness.modals.at(-1).content, feedback.writeResultUnknown);
}

async function testNotificationWriteFeedback() {
  const base = 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js';
  const event = {currentTarget:{dataset:{id:'notice-before'}}};
  for (const route of ['markAllNotificationsRead','deleteNotification','deleteAllNotifications']) {
    for (const result of [{status:'forbidden'},{status:'request_in_progress'},new Error('timeout')]) {
      const h = loadPage(base,{[route]:[result],getMessageOverview:[createOverview([])]});
      seedNotifications(h.page);
      if (route==='deleteAllNotifications') {
        h.page.deleteAllNotifications();
        await h.modals[0].success({confirm:true});
      } else if (route==='deleteNotification') await h.page.deleteNotification(event);
      else await h.page.markAllRead();
      const modal=h.modals.at(-1);
      assert.deepEqual(h.calls,[route,'listNotifications']);
      const denied=result.status==='forbidden';
      assert.equal(modal.title,denied ? feedback.incompleteTitle : feedback.unknownTitle);
      assert.equal(modal.content,denied ? feedback.forbidden : result.status==='request_in_progress' ? feedback.writeStillPending : feedback.writeResultUnknown);
      assert.equal(modal.showCancel,false);
    }
  }
  for (const throws of [false,true]) {
    const h=loadPage(base,{deleteNotification:[{status:'success'}],listTodos:[{status:'success',items:[]}],listNotifications:[new Error('network')]});
    seedNotifications(h.page);
    if (throws) h.page.loadOverview=async()=>{throw new Error('network');};
    await h.page.deleteNotification(event);
    assert.deepEqual(h.calls,throws?['deleteNotification']:['deleteNotification','listNotifications']);
    assert.equal(h.page.data.notificationTotal,0);
    assert.equal(h.page.data.notifications.length,0);
    assert.ok(h.modals[0].title);
    assert.equal(h.modals[0].title,locale.home.text.completed);
    assert.equal(h.modals[0].content,feedback.readFailed);
  }
}

async function testMessageCenterPaginationAndReadCacheFailuresRemainRecoverable() {
  const paginationHarness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    { listNotifications: [{ status: 'error', message: 'failed' }] }
  );
  paginationHarness.page.data.activeTab = 'notifications';
  paginationHarness.page.data.notificationCursor = 'next-page';
  await paginationHarness.page.loadMore();
  assert.deepStrictEqual(paginationHarness.calls, ['listNotifications']);
  assert.deepStrictEqual(paginationHarness.toasts, [locale.messageCenter.messages.retryLater]);
  assert.strictEqual(paginationHarness.page.data.loadingMore, false);

  const storageHarness = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    {},
    { storageThrows: true }
  );
  await storageHarness.page.retryPendingNotificationReads();
  assert.deepStrictEqual(storageHarness.calls, [], '本地缓存不可用时不得阻断消息中心或发出错误请求');
}

async function testNotificationReadWaitsForNavigationSuccess() {
  const failedNavigation = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    {},
    { navigationSucceeds: false }
  );
  failedNavigation.page.data.notifications = [{
    id: 'notice-navigation-failed',
    organizationId: 'org-a',
    contextId: '',
    targetUrl: '/subpackages/workspace/pages/home/home',
    isRead: false
  }];
  failedNavigation.page.data.unreadCount = 1;
  await failedNavigation.page.onNotificationTap({
    currentTarget: { dataset: { id: 'notice-navigation-failed' } }
  });
  await new Promise(function(resolve) { setImmediate(resolve); });
  assert.deepStrictEqual(failedNavigation.calls, [], '目标页未打开时不得提交已读');
  assert.strictEqual(failedNavigation.page.data.notifications[0].isRead, false);
  assert.strictEqual(failedNavigation.page.data.unreadCount, 1);

  const successfulNavigation = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    { markNotificationRead: [{ status: 'success' }] },
    { navigationSucceeds: true }
  );
  successfulNavigation.page.data.notifications = [{
    id: 'notice-navigation-success',
    organizationId: 'org-a',
    contextId: '',
    targetUrl: '/subpackages/workspace/pages/home/home',
    isRead: false
  }];
  successfulNavigation.page.data.unreadCount = 1;
  await successfulNavigation.page.onNotificationTap({
    currentTarget: { dataset: { id: 'notice-navigation-success' } }
  });
  await new Promise(function(resolve) { setImmediate(resolve); });
  assert.deepStrictEqual(successfulNavigation.calls, ['markNotificationRead']);
  assert.strictEqual(successfulNavigation.page.data.notifications[0].isRead, true);
  assert.strictEqual(successfulNavigation.page.data.unreadCount, 0);

  const writeFailure = loadPage(
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js',
    { markNotificationRead: [{ status: 'error', message: 'failed' }] },
    { navigationSucceeds: true }
  );
  writeFailure.page.data.notifications = [{
    id: 'notice-write-failed',
    organizationId: 'org-a',
    contextId: '',
    targetUrl: '/subpackages/workspace/pages/home/home',
    isRead: false
  }];
  writeFailure.page.data.unreadCount = 1;
  await writeFailure.page.onNotificationTap({
    currentTarget: { dataset: { id: 'notice-write-failed' } }
  });
  await new Promise(function(resolve) { setImmediate(resolve); });
  assert.deepStrictEqual(writeFailure.calls, ['markNotificationRead']);
  assert.strictEqual(writeFailure.page.data.notifications[0].isRead, false,
    '服务端未确认已读时界面必须保持未读');
  assert.strictEqual(writeFailure.page.data.unreadCount, 1);
  assert.deepStrictEqual(writeFailure.toasts, [locale.messageCenter.messages.notificationReadUnknown]);
}

async function testReadAfterReturningToFirstPage() {
  for (const portal of [true, false]) {
    for (const slowList of [true, false]) {
      const base = portal ? 'miniprogram/subpackages/main/pages/portal/portal.js'
        : 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js';
      let finish;
      const firstPage = { status: 'success', items: [{ id: 'current', isRead: true }], total: 7, unreadCount: 1 };
      const stale = new Promise(resolve => { finish = resolve; });
      const { page, calls } = loadPage(base, {
        listNotifications: [() => stale, { ...firstPage, unreadCount: 0 }],
        listTodos: [{ status: 'success', items: [] }, { status: 'success', items: [] }],
        markNotificationRead: [{ status: 'success' }]
      });
      page._isPageVisible = true;
      page.data.hasUser = true;
      const loading = portal ? page.loadMessageOverview() : page.loadOverview(true);
      if (!slowList) { finish(firstPage); await loading; }
      await page.confirmNotificationOpened({ id: 'previous-page', organizationId: 'org-a', isRead: false });
      if (slowList) { finish(firstPage); await loading; }
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(calls.filter(name => name === 'listNotifications').length, 2);
      assert.equal(page.data[portal ? 'notificationCount' : 'unreadCount'], 0);
      assert.equal(page.data.notifications[0].id, 'current');
    }
  }
}

async function testNotificationWriteWhileHidden() {
  const original = createOverview([{ id: 'before', organizationId: 'org-a', isRead: false }]);
  for (const portal of [true, false]) {
    for (const action of ['deleteNotification', 'markAllNotificationsRead']) {
      let finish;
      const { page, calls, modals } = loadPage(portal ? 'miniprogram/subpackages/main/pages/portal/portal.js'
        : 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js', {
        getMessageOverview: [original, original, original],
        [action]: [() => new Promise(resolve => { finish = resolve; })]
      });
      page.startPolling = () => {};
      page.refreshCurrentUser = () => ({ hasUser: true });
      page.refreshAuthorizationEntry = page.loadOrganizationName = () => {};
      page.setData({ activeTab: 'notifications', hasUser: true });
      const show = async () => {
        page.onShow();
        await new Promise(resolve => setImmediate(resolve));
      };
      await show();
      const deleting = action === 'deleteNotification';
      const pending = deleting ? page.deleteNotification({ currentTarget: { dataset: { id: 'before' } } })
        : portal ? page.markAllNotificationsRead() : page.markAllRead();
      assert.equal(page.data[portal ? 'notificationCount' : 'unreadCount'], 0);
      assert.equal(page.data.notifications.length, deleting ? 0 : 1);
      page.onHide();
      finish({ status: 'error' });
      await pending;
      assert.equal(modals.length, 0);
      await show();
      for (let i = 0; i < 2; i++) {
        if (i) await (portal ? page.retryMessageOverview() : page.retryOverview());
        assert.equal(page.data[portal ? 'notificationCount' : 'unreadCount'], 1);
        assert.equal(page.data.notifications.length, 1);
        assert.equal(page.data.notifications[0].isRead, false);
      }
      assert.deepEqual(calls, ['listTodos', 'listNotifications', action, 'listTodos', 'listNotifications', 'listTodos', 'listNotifications']);
    }
  }
}

async function testResumeBeforeWriteCompletes() {
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const notice = { id: 'n1', organizationId: 'org-a', isRead: false };
  for (const portal of [true, false]) {
    const file = portal ? 'miniprogram/subpackages/main/pages/portal/portal.js'
      : 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js';
    for (const action of ['markAllNotificationsRead', 'deleteNotification']) {
      for (const success of [true, false]) {
        const deleted = action === 'deleteNotification';
        const after = success ? (deleted ? [] : [{ ...notice, isRead: true }]) : [notice];
        let finish;
        const { page, calls } = loadPage(file, {
          getMessageOverview: [createOverview([notice]), createOverview(after)],
          [action]: [() => new Promise(resolve => { finish = resolve; })]
        });
        page.startPolling = page.refreshAuthorizationEntry = page.loadOrganizationName = () => {};
        page.refreshCurrentUser = () => ({ hasUser: true });
        page.setData({ activeTab: 'notifications', hasUser: true });
        page.onShow();
        await tick();
        const write = () => deleted ? page.deleteNotification({ currentTarget: { dataset: { id: 'n1' } } })
          : portal ? page.markAllNotificationsRead() : page.markAllRead();
        const pending = write();
        page.onHide();
        page.onShow();
        await tick();
        await write();
        const count = portal ? 'notificationCount' : 'unreadCount';
        assert.equal(page.data[count], 0);
        assert.equal(page.data.notifications.length, deleted ? 0 : 1);
        assert.deepEqual(calls, ['listTodos', 'listNotifications', action, 'listTodos']);
        finish({ status: success ? 'success' : 'error', unreadCount: 0 });
        await pending;
        await tick();
        assert.deepEqual(calls, ['listTodos', 'listNotifications', action, 'listTodos', 'listNotifications']);
        assert.equal(page.data[count], success ? 0 : 1);
        assert.equal(page.data.notifications.length, after.length);
        if (after.length) assert.equal(page.data.notifications[0].isRead, success);
        assert.ok(!page._notificationWriting && !page.data.notificationRefreshing);
      }
    }
  }
}

async function testIndependentRetryAndDelete() {
  const notice = { id: 'n1', organizationId: 'org-a', isRead: false };
  const ok = { status: 'success', total: 1, items: [notice], unreadCount: 1 };
  for (const portal of [true, false]) {
    const file = portal ? 'miniprogram/subpackages/main/pages/portal/portal.js'
      : 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js';
    for (const action of ['todo', 'notification', 'delete']) {
      let finishOther, finishRetry;
      const retry = action === 'todo' ? 'listTodos' : 'listNotifications';
      const other = action === 'todo' ? 'listNotifications' : 'listTodos';
      const { page, calls } = loadPage(file, {
        [retry]: [action === 'delete' ? ok : { status: 'error' }, () => new Promise(resolve => { finishRetry = resolve; })],
        [other]: [() => new Promise(resolve => { finishOther = resolve; })],
        deleteNotification: [{ status: 'success' }]
      });
      page.setData({ hasUser: true, activeTab: action === 'todo' ? 'todos' : 'notifications' });
      const loading = portal ? page.loadMessageOverview() : page.loadOverview(true);
      await new Promise(resolve => setImmediate(resolve));
      const again = () => portal ? page.retryMessageOverview() : page.retryOverview();
      const jobs = action === 'delete'
        ? [page.deleteNotification({ currentTarget: { dataset: { id: 'n1' } } })] : [again(), again()];
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(calls.filter(name => name === other).length, 1);
      assert.equal(calls.filter(name => name === retry).length, 2);
      finishRetry(action === 'delete' ? { status: 'success', total: 0, unreadCount: 0, items: [] } : ok);
      await Promise.all(jobs);
      assert.equal(page.data.todoError || page.data.notificationError, false);
      assert.equal(page.data[action === 'todo' ? 'notificationLoading' : 'todoLoading'], true);
      finishOther(ok);
      await loading;
      assert.equal(page.data.todos.length, 1);
      assert.equal(page.data.notifications.length, action === 'delete' ? 0 : 1);
      assert.equal(calls.filter(name => name === other).length, 1);
    }
  }
}

async function testUnreadAfterBulkWrite() {
  for (const mode of ['portal', 'center', 'clear']) {
    const portal = mode === 'portal';
    const action = mode === 'clear' ? 'deleteAllNotifications' : 'markAllNotificationsRead';
    for (const status of ['success', 'error']) {
      const items = [{ id: 'new', isRead: false }];
      if (mode !== 'clear') items.push({ id: 'notice-before', isRead: true });
      const { page, calls, modals } = loadPage(portal ? 'miniprogram/subpackages/main/pages/portal/portal.js'
        : 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js', {
        [action]: [{ status: 'success', unreadCount: 1 }],
        listNotifications: [data => {
          assert.deepEqual(clone(data), portal ? { limit: 6, refresh: true } : { limit: 20, refresh: true, organizationId: 'org-a' });
          return { status, items, total: items.length, unreadCount: 1, organizations: [{ id: 'org-a' }] };
        }]
      });
      page._isPageVisible = true;
      seedNotifications(page);
      if (!portal) page.data.selectedOrganizationId = 'org-a';
      if (mode === 'clear') {
        page.deleteAllNotifications();
        await modals.shift().success({ confirm: true });
      } else await (portal ? page.markAllNotificationsRead() : page.markAllRead());
      assert.deepEqual(calls, [action, 'listNotifications']);
      assert.equal(page.data[portal ? 'notificationCount' : 'unreadCount'], 1);
      assert.equal(page.data.notificationError, status === 'error');
      if (status === 'success') {
        assert.equal(page.data.notifications[0].id, 'new');
        assert.equal(page.data.notifications.filter(item => !item.isRead).length, 1);
        assert.equal(modals.length, 0);
      } else {
        assert.equal(page.data.notifications.length, mode === 'clear' ? 0 : 1);
        assert.ok(page.data.notifications.every(item => item.isRead));
        assert.equal(modals[0].title, locale.home.text.completed);
        assert.equal(modals[0].content, feedback.readFailed);
      }
    }
  }
}

async function testUnreadBeforeTodosReturn() {
  for (const portal of [true, false]) {
    let finishTodo;
    const initial = { status: 'success', total: 1, unreadCount: 1, items: [{ id: 'before', isRead: false }] };
    const { page, calls } = loadPage(portal ? 'miniprogram/subpackages/main/pages/portal/portal.js'
      : 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js', {
      listTodos: [() => new Promise(resolve => { finishTodo = resolve; })],
      listNotifications: [initial, { ...initial, total: 2, items: [{ id: 'new', isRead: false }, { id: 'before', isRead: true }] }],
      markAllNotificationsRead: [{ status: 'success', changedCount: 1, unreadCount: 1 }]
    });
    page._isPageVisible = true;
    page.setData({ activeTab: 'notifications', hasUser: true });
    const first = portal ? page.loadMessageOverview() : page.loadOverview(true);
    await new Promise(resolve => setImmediate(resolve));
    const write = portal ? page.markAllNotificationsRead() : page.markAllRead();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.data.notifications[0].id, 'new');
    assert.equal(page.data.todoLoading, true);
    finishTodo({ status: 'success', total: 1, items: [{ id: 'todo' }] });
    await Promise.all([first, write]);
    assert.equal(page.data.todos[0].id, 'todo');
    assert.equal(page.data.todoLoading, false);
    assert.deepEqual(calls, ['listTodos', 'listNotifications', 'markAllNotificationsRead', 'listNotifications']);
  }
}

async function testNotificationArrivalDuringPagination() {
  const items = Array.from({ length: 22 }, (_, i) => ({ id: String(22 - i), organizationId: 'org-a', isRead: false }));
  const first = { status: 'success', items: items.slice(1, 21), total: 21, unreadCount: 21, nextCursor: 'before-2' };
  const tail = { status: 'success', items: items.slice(21), total: 22, unreadCount: 22, nextCursor: '' };
  const updated = { status: 'success', items: items.slice(0, 20), total: 22, unreadCount: 22, nextCursor: 'before-3' };
  const todos = { status: 'success', items: [], total: 0 };
  for (const mode of ['unchanged', 'new', 'changed', 'offline', 'switched']) {
    const replies = [first, mode === 'unchanged' ? { ...tail, total: 21, unreadCount: 21 } : tail];
    const { page, calls } = loadPage('miniprogram/subpackages/message/pages/messageCenter/messageCenter.js', {
      listTodos: [todos, todos],
      listNotifications: replies,
      markAllNotificationsRead: [{ status: 'success', changedCount: 22, unreadCount: 1 }]
    });
    page.setData({ activeTab: 'notifications', selectedOrganizationId: 'org-a' });
    await page.loadOverview(true);
    replies.push(data => {
      assert.deepEqual(clone(data), { limit: 20, refresh: true, organizationId: 'org-a' });
      if (mode === 'offline') throw new Error('offline');
      if (mode === 'switched') page.setData({ selectedOrganizationId: 'org-b', notifications: [{ id: 'other' }] });
      return mode === 'changed' ? { ...updated, unreadCount: 21 } : updated;
    });
    await page.onReachBottom();
    assert.equal(page.data.loadingMore, false);
    assert.equal(calls.filter(name => name === 'listTodos').length, 1);
    assert.equal(calls.filter(name => name === 'listNotifications').length, mode === 'unchanged' ? 2 : 3);
    if (mode === 'switched') {
      assert.equal(page.data.notifications[0].id, 'other');
    } else if (mode === 'changed') {
      assert.equal(page.data.notificationCursor, 'before-3');
      assert.equal(page.data.notifications.length, 20);
    } else if (mode === 'new') {
      assert.equal(page.data.notificationCursor, '');
      assert.equal(page.data.notificationTotal, 22);
      assert.equal(page.data.unreadCount, 22);
      assert.deepEqual(page.data.notifications.map(item => item.id), items.map(item => item.id));
      replies.push(updated);
      await page.loadOverview(true, true);
      assert.equal(page.data.notifications.length, 22, '首屏没变，轮询不能清掉已加载的末页');
      replies.push({ ...updated, total: 23, unreadCount: 1, nextCursor: 'before-4', items: [
        { id: '23', organizationId: 'org-a', isRead: false },
        ...items.slice(0, 19).map(item => ({ ...item, isRead: true }))
      ] });
      await page.markAllRead();
      assert.equal(page.data.notifications.length, 23, '全部已读时又有新消息，保留已核对的旧末页');
      assert.equal(page.data.notificationCursor, '');
      assert.equal(page.data.notifications.filter(item => !item.isRead).length, 1);
      assert.deepEqual(calls.slice(-2), ['markAllNotificationsRead', 'listNotifications']);
    } else {
      assert.equal(page.data.notificationError, mode === 'offline');
      assert.deepEqual(page.data.notifications.map(item => item.id), items.slice(1).map(item => item.id));
    }
  }
}

async function testPortalMarkAllStale() {
  for(const reason of ['hidden','switched']) {
    let finish;
    const h=loadPage('miniprogram/subpackages/main/pages/portal/portal.js',{
      markAllNotificationsRead:[()=>new Promise(done=>{finish=done;})]
    });
    seedNotifications(h.page);
    const pending=h.page.markAllNotificationsRead();
    if(reason==='hidden')h.page.onHide();
    else h.page._messageRevision++;
    h.page.setData({notifications:[{id:'next'}],notificationCount:3});
    finish({status:'error'});
    await pending;
    assert.equal(h.page.data.notifications[0].id,'next');
    assert.equal(h.page.data.notificationCount,3);
    assert.deepEqual(h.calls,['markAllNotificationsRead']);
    assert.equal(h.modals.length+h.toasts.length,0);
  }
}

async function testPortalWriteFeedback() {
  const base='miniprogram/subpackages/main/pages/portal/portal.js';
  const event={currentTarget:{dataset:{id:'notice-before'}}};
  for(const action of ['markAllNotificationsRead','deleteNotification']) {
    for(const result of [{status:'forbidden'},{status:'error'},{status:'request_in_progress'}, new Error('timeout')]) {
      const h=loadPage(base,{[action]:[result],getMessageOverview:[createOverview([])]});
      seedNotifications(h.page);
      await h.page[action](event);
      assert.deepEqual(h.calls,[action,'listNotifications']);
      const denied=result.status==='forbidden';
      assert.equal(h.modals.length,1);
      assert.equal(h.modals[0].title,denied ? feedback.incompleteTitle : feedback.unknownTitle);
      assert.equal(h.modals[0].content,denied ? feedback.forbidden : result.status==='request_in_progress' ? feedback.writeStillPending : feedback.writeResultUnknown);
    }
  }
  const h=loadPage(base,{deleteNotification:[{status:'success'}],listTodos:[{status:'success',items:[]}],listNotifications:[new Error('timeout')]});
  seedNotifications(h.page);
  await h.page.deleteNotification(event);
  assert.deepEqual(h.calls,['deleteNotification','listNotifications']);
  assert.equal(h.page.data.notifications.length,0);
  assert.equal(h.page.data.notificationCount,0);
  assert.equal(h.modals[0].title,locale.home.text.completed);
  assert.equal(h.modals[0].content,feedback.readFailed);
}

async function testPortalMarkAllPartialAndFailureRefreshTruth() {
  const partialHarness = loadPage(
    'miniprogram/subpackages/main/pages/portal/portal.js',
    {
      markAllNotificationsRead: [{ status: 'success', partial: true }],
      getMessageOverview: [createOverview([{ id: 'portal-real', isRead: false }])]
    }
  );
  seedNotifications(partialHarness.page);
  await partialHarness.page.markAllNotificationsRead();
  assert.deepStrictEqual(partialHarness.calls, ['markAllNotificationsRead', 'listNotifications']);
  assert.strictEqual(partialHarness.page.data.notificationCount, 1);
  assert.strictEqual(partialHarness.page.data.notifications[0].id, 'portal-real');
  assert.deepStrictEqual(partialHarness.toasts, [locale.messageCenter.messages.partialBulkAction]);

  const failureHarness = loadPage(
    'miniprogram/subpackages/main/pages/portal/portal.js',
    {
      markAllNotificationsRead: [new Error('network')],
      getMessageOverview: [createOverview([{ id: 'portal-after-failure', isRead: false }])]
    }
  );
  seedNotifications(failureHarness.page);
  await failureHarness.page.markAllNotificationsRead();
  assert.deepStrictEqual(failureHarness.calls, ['markAllNotificationsRead', 'listNotifications']);
  assert.strictEqual(failureHarness.page.data.notificationCount, 1);
  assert.strictEqual(failureHarness.page.data.notifications[0].id, 'portal-after-failure');
  assert.equal(failureHarness.modals[0].title,feedback.unknownTitle);
  assert.equal(failureHarness.modals[0].content,feedback.writeResultUnknown);

  const successHarness = loadPage(
    'miniprogram/subpackages/main/pages/portal/portal.js',
    { markAllNotificationsRead: [{ status: 'success', partial: false, failedOrganizations: [] }] }
  );
  seedNotifications(successHarness.page);
  await successHarness.page.markAllNotificationsRead();
  assert.deepStrictEqual(successHarness.calls, ['markAllNotificationsRead']);
  assert.strictEqual(successHarness.page.data.notificationCount, 0);
  assert.strictEqual(successHarness.page.data.notifications[0].isRead, true);
  assert.deepStrictEqual(successHarness.toasts, []);
}

async function testUnavailableMessageClicksStayOnPage() {
  const copy = require('../../shared/locales/zh-CN/messageFacts');
  for (const pagePath of [
    'miniprogram/subpackages/main/pages/portal/portal.js',
    'miniprogram/subpackages/message/pages/messageCenter/messageCenter.js'
  ]) {
    const harness = loadPage(pagePath, {});
    harness.page.data.todos = [{ id: 'todo-unavailable', canOpen: false }];
    harness.page.data.notifications = [{ id: 'notice-unavailable', canOpen: false, isRead: false }];
    harness.page.messageSwitchKind = () => { throw new Error('Unexpected role switch'); };
    await harness.page.onTodoTap({ currentTarget: { dataset: { id: 'todo-unavailable' } } });
    await harness.page.onNotificationTap({ currentTarget: { dataset: { id: 'notice-unavailable' } } });
    assert.deepStrictEqual(harness.toasts, [copy.todoDetailUnavailable, copy.notificationDetailUnavailable]);
    assert.deepStrictEqual(harness.calls, []);
    assert.strictEqual(harness.page.data.notifications[0].isRead, false);
  }
}

function testRecipientRoleTags() {
  const assignment = {
    organizationId: 'org-a', contextId: 'ctx-a', role: 'user', type: 'assignment', assignmentId: 'assignment-a',
    identityCategoryName: '职委', department: '文体部', workGroupId: 'wg', workGroup: '策划 · 联络组',
    assignmentLabel: '职委 · 文体部 · 策划 · 联络组'
  };
  const item = {
    organizationId: 'org-a', contextId: 'ctx-a', role: 'user', identityType: 'assignment',
    assignmentLabel: assignment.assignmentLabel, workContextTags: [{ kind: 'role', text: 'UNTRUSTED' }]
  };
  for (const [path, method] of [['main/pages/portal/portal', 'formatMessageItems'], ['message/pages/messageCenter/messageCenter', 'formatItems']]) {
    const session = {};
    const h = loadPage('miniprogram/subpackages/' + path + '.js', {}, { session });
    const portal = method === 'formatMessageItems';
    const open = portal ? 'openMessageSwitchDialog' : 'openSwitchDialog';
    const close = portal ? 'closeMessageSwitchDialog' : 'closeSwitchDialog';
    const target = portal ? 'messageSwitchOrganizationName' : 'switchOrganizationName';
    for (const notification of [false, true]) {
      const format = row => clone(h.page[method]([row], notification)[0]);
      for (const category of ['unknown', 'constructor']) {
        assert.equal(format({category}).categoryLabel, notification ? locale.messageCenter.messages.notification : locale.portal.messages.todo);
      }
      session.workContexts = [{ ...assignment, organizationId: 'org-b' }];
      const selected = format({ ...item, organizationId: 'org-b', organizationName: '组织乙' });
      h.page[open](selected, notification ? 'notification' : 'todo');
      assert.equal(h.page.data.switchAcrossOrganizations, true);
      assert.equal(h.page.data[target], selected.organizationName);
      assert.deepStrictEqual(clone(h.page.data.switchRoleTags), selected.workContextTags);
      h.page[close]();
      assert.deepStrictEqual(clone(h.page.data.switchRoleTags), []);
      session.workContexts = [];
      h.page[open](selected, notification ? 'notification' : 'todo');
      assert.equal(h.page.data[target], selected.organizationName + ' · ' + item.assignmentLabel);
      assert.deepStrictEqual(clone(h.page.data.switchRoleTags), []);
      h.page[close]();
      session.workContexts = [assignment, { ...assignment, contextId: 'ctx-b', department: '学习部' }];
      const valid = format(item);
      h.page[open](valid, notification ? 'notification' : 'todo');
      assert.equal(h.page.data.switchAcrossOrganizations, false);
      h.page[close]();
      assert.equal(valid.workContextName, item.assignmentLabel);
      assert.deepStrictEqual(valid.workContextTags, [
        { kind: 'identity', text: '职委' }, { kind: 'department', text: '文体部' }, { kind: 'workGroup', text: '策划 · 联络组' }
      ]);
      for (const patch of [{ contextId: '' }, { organizationId: 'other' }, { assignmentId: 'other' },
        { assignmentLabel: '原岗位' }, { contextId: 'ctx-b' }]) {
        const row = { ...item, ...patch };
        assert.deepStrictEqual(format(row).workContextTags, []);
        assert.equal(format(row).workContextName, row.assignmentLabel);
      }
      for (const workContexts of [[], [assignment, assignment], [{ ...assignment, department: '' }],
        [{ ...assignment, workGroup: '' }], [{ ...assignment, assignmentLabel: '其他岗位' }]]) {
        session.workContexts = workContexts;
        assert.deepStrictEqual(format(valid).workContextTags, []);
        assert.equal(format(valid).workContextName, item.assignmentLabel);
      }
      session.workContexts = [assignment];
      assert.deepStrictEqual(format({ ...item, role: 'admin' }).workContextTags, []);
      assert.deepStrictEqual(format({ ...item, identityType: 'membership' }).workContextTags, []);
    }
    assert.deepStrictEqual(h.calls, []);
  }
}

function testRegistrationAndServerContract() {
  const appConfig = JSON.parse(fs.readFileSync(path.join(projectRoot, 'miniprogram/app.json'), 'utf8'));
  const messagePackage = appConfig.subPackages.find((item) => item.root === 'subpackages/message');
  assert.ok(messagePackage);
  assert.ok(messagePackage.pages.includes('pages/messageCenter/messageCenter'));

  const routeSource = fs.readFileSync(
    path.join(projectRoot, 'server/src/modules/audit/routes/notification.js'),
    'utf8'
  );
  assert.match(routeSource, /partial:\s*failures\.length\s*>\s*0/);
  assert.match(routeSource, /failedOrganizations:\s*failures/);
  assert.match(routeSource, /router\.post\('\/markAllNotificationsRead'/);
  assert.match(routeSource, /router\.post\('\/deleteAllNotifications'/);
}

(async function run() {
  testRecipientRoleTags();
  testOrganizationScopePicker();
  await testMessageTabAvailability();
  await testOrganizationRefreshSafety();
  await testClearScopeCannotExpand();
  await testScopeSwitchDuringWrite();
  await testNotificationReadiness();
  await testNotificationWriteFeedback();
  testRegistrationAndServerContract();
  await testUnavailableMessageClicksStayOnPage();
  await testMessageCenterMarkAllPartialRefreshesTruth();
  await testMessageCenterMarkAllSuccessKeepsOptimisticResult();
  await testMessageCenterMarkAllFailureRollsBackAndRefreshes();
  await testMessageCenterClearPartialRefreshesTruth();
  await testMessageCenterClearSuccessKeepsOptimisticResult();
  await testMessageCenterClearFailureRollsBackAndRefreshes();
  await testMessageCenterSingleDeleteFailureRestoresCompleteState();
  await testMessageCenterPaginationAndReadCacheFailuresRemainRecoverable();
  await testNotificationReadWaitsForNavigationSuccess();
  await testReadAfterReturningToFirstPage();
  await testNotificationWriteWhileHidden();
  await testResumeBeforeWriteCompletes();
  await testIndependentRetryAndDelete();
  await testUnreadAfterBulkWrite();
  await testUnreadBeforeTodosReturn();
  await testNotificationArrivalDuringPagination();
  await testPortalMarkAllPartialAndFailureRefreshTruth();
  await testPortalWriteFeedback();
  await testPortalMarkAllStale();
  console.log('跨组织通知批量操作前端一致性测试通过');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
