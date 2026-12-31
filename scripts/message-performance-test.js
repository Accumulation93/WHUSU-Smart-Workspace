'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

async function testMessageCatalogReuse() {
  const app = { globalData: {} };
  const context = { contextId: 'one', role: 'user', organizationId: 'a', organizationName: 'A' };
  const storage = { authSession: { token: 'local', role: 'user', orgId: 'a', orgName: 'A', contextId: 'one', version: 1 } };
  const calls = [];
  let contexts = [context];
  global.getApp = () => app;
  global.wx = {
    getStorageSync: key => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    setStorage: ({ key, data }) => { storage[key] = data; },
    request({ url, success }) {
      const name = url.split('/api/')[1];
      calls.push(name);
      const data = name === 'auth/contexts'
        ? { status: 'success', context, currentContextId: context.contextId, contexts, user: { name: 'A' } }
        : { status: 'success', items: [] };
      success({ data: JSON.parse(JSON.stringify(data)), statusCode: 200 });
    }
  };
  const api = require('../miniprogram/utils/api');
  const auth = require('../miniprogram/utils/authContext');
  const queries = require('../miniprogram/utils/messageQueries');
  const load = () => Promise.all(['listTodos', 'listNotifications'].map(name => queries.load(name, { limit: 6 })));
  const counts = () => calls.filter(name => name.startsWith('list')).length;
  await auth.refreshCatalog();
  await load();
  await auth.refreshCatalog();
  await api.callFunction({ name: 'auth/security' });
  await load();
  assert.equal(counts(), 2, '相同目录及只读账户查询应复用两栏');
  contexts = [context, { ...context, contextId: 'two' }];
  await auth.refreshCatalog();
  await load();
  assert.equal(counts(), 4, '可用角色发生变化必须重新读取');
  await api.callFunction({ name: 'markAllNotificationsRead' });
  await load();
  assert.equal(counts(), 6, '通知写成功后不能沿用旧缓存');
  await api.callFunction({ name: 'submitScoreRecord', data: { activityId: 'local' } });
  await load();
  assert.equal(counts(), 8, '提交评分后仍作废消息缓存');
}

async function run() {
  const base = path.resolve(__dirname, '../miniprogram/subpackages/message/pages/messageCenter/messageCenter');
  const source = fs.readFileSync(base + '.js', 'utf8');
  const template = fs.readFileSync(base + '.wxml', 'utf8');
  const style = fs.readFileSync(base + '.wxss', 'utf8');
  assert(template.includes('style="min-height: calc(100vh - {{navTopPx}}px)"'));
  assert(!template.includes('bindscrolltolower="loadMore"'), '消息列表由页面滚动，避免短屏把列表挤到零高度');
  assert(!/\.message-card\s*\{[^}]*flex:\s*1\b/.test(style), '空状态卡片不得撑满页面');
  assert(!/\.message-row-read\s*\{[^}]*opacity:/.test(style), '已读状态不得降低整张卡片的对比度');
  assert(template.includes('class="unread-dot" wx:if="{{!item.isRead}}"'));
  assert(template.includes("{{unreadCount > 99 ? '99+' : unreadCount}}"));
  assert(JSON.parse(fs.readFileSync(base + '.json', 'utf8')).onReachBottomDistance > 0);
  let definition, completeTodo;
  let calls = 0, generation = 0;
  const channels = new Map();
  const pages = [];
  const todo = new Promise(resolve => { completeTodo = resolve; });
  const success = items => ({ status: 'success', items, total: items.length, unreadCount: 1, organizations: [], nextCursor: '' });
  // 三页各一条，末页已读。每次返回的是整个范围的总数与未读数。
  const notificationPage = (id, nextCursor) => ({
    ...success([{ id, isRead: !nextCursor }]), total: 3, unreadCount: 2, nextCursor
  });
  vm.runInNewContext(source, {
    Page: value => { definition = value; },
    require: id => {
      if (id.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
      if (id.endsWith('/messageFactsView')) return require('../shared/messageFactsView');
      if (id.endsWith('/notificationNavigationReceipt')) return require('../miniprogram/utils/notificationNavigationReceipt');
      if (id.endsWith('/messageFacts')) return require('../shared/locales/zh-CN/messageFacts');
      if (id.endsWith('/trustedNavigation')) return require('../miniprogram/utils/trustedNavigation');
      if (id.endsWith('/main')) return require('../miniprogram/locales/zh-CN/main');
      if (id.endsWith('/messagePerformance')) return require('../miniprogram/locales/zh-CN/messagePerformance');
      if (id.endsWith('/orgSession')) return {
        getSnapshot: () => ({ version: generation, role: 'user' }),
        isCurrent: snapshot => snapshot.version === generation,
        beginRequest(page, channel) {
          const request = { channel, generation };
          channels.set(channel, request);
          return request;
        },
        isRequestCurrent: (page, request) => request.generation === generation && channels.get(request.channel) === request,
        consume: () => ({ changed: false, snapshot: { role: 'user' } }),
        invalidateRequests() { generation += 1; }
      };
      if (id.endsWith('/messagePageRequests')) return require('../miniprogram/utils/messagePageRequests');
      if (id.endsWith('/messageQueries')) return {
        load: name => { calls += 1; return name === 'listTodos' ? todo : Promise.resolve(notificationPage('notice', 'n2')); }, invalidate() {}
      };
      if (id.endsWith('/messageScope')) return { setScope() {}, resetScope() {} };
      if (id.endsWith('/api')) return {
        formatAuditTime: value => value || '',
        callFunction: request => new Promise(resolve => pages.push({ request, resolve }))
      };
      return {};
    }, setTimeout, clearTimeout
  });
  const patches = [];
  const page = Object.assign({}, definition, {
    data: JSON.parse(JSON.stringify(definition.data)), _isPageVisible: true,
    setData(patch) { patches.push(patch); Object.assign(this.data, patch); }
  });
  const loading = page.loadOverview(true);
  page.loadOverview(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.strictEqual(calls, 2, '重复显示只应合并为两条独立请求');
  assert.strictEqual(page.data.notifications.length, 1, '待办未返回时通知必须已经显示');
  assert.strictEqual(page.data.todoLoading, true);
  const switchTo = tab => page.switchTab({ currentTarget: { dataset: { tab } } });
  switchTo('notifications');
  assert.equal(page.data.notificationCursor, 'n2');
  const next = page.onReachBottom();
  assert.equal(pages.length, 1, '待办尚未返回时通知仍可翻页');
  assert.equal(pages[0].request.data.cursor, 'n2');
  pages.shift().resolve(notificationPage('notice2', 'n3'));
  await next;
  assert.equal(page.data.notifications.length, 2);
  completeTodo(success([{ id: 'todo' }])); await loading;
  assert.strictEqual(page.data.todos.length, 1);
  const previousCount = patches.filter(patch => patch.todos || patch.notifications).length;
  await page.loadOverview(true);
  assert.strictEqual(patches.filter(patch => patch.todos || patch.notifications).length, previousCount, '无变化不得重传列表');
  assert.equal(page.data.notifications.length, 2, '刷新未改变首屏时保留后续页');
  assert.equal(page.data.notificationCursor, 'n3');
  page.data.todoCursor = 't2';
  const previousTab = page.onReachBottom();
  switchTo('todos');
  assert.equal(page.data.loadingMore, false, '切换页签不能带入另一列表的加载状态');
  const activeTab = page.onReachBottom();
  await page.onReachBottom();
  assert.equal(pages.length, 2, '重复滚动到底部不得重复追加同一页');
  assert.equal(pages[1].request.name, 'listTodos');
  pages.shift().resolve(success([{ id: 'stale' }]));
  await previousTab;
  assert.equal(page.data.loadingMore, true);
  assert.equal(page.data.notifications.length, 2);
  assert.equal(page.data.notificationCursor, 'n3');
  pages.shift().resolve(success([{ id: 'todo2' }]));
  await activeTab;
  assert.equal(page.data.todos[1].id, 'todo2');
  assert.equal(page.data.loadingMore, false);
  switchTo('notifications');
  page.data.organizationPickerVisible = true;
  await page.onReachBottom();
  assert.equal(pages.length, 0);
  page.data.organizationPickerVisible = false;
  const interrupted = page.onReachBottom();
  page.onHide();
  page.startPolling = () => {};
  page.retryPendingNotificationReads = () => {};
  page.onShow();
  await page._overviewPromise;
  assert.equal(page.data.loadingMore, false, '离开后返回不应卡在加载中');
  assert.equal(page.data.notifications.length, 2);
  assert.equal(page.data.notificationCursor, 'n3');
  pages.shift().resolve(success([{ id: 'stale' }]));
  await interrupted;
  const resumed = page.onReachBottom();
  assert.equal(pages[0].request.data.cursor, 'n3');
  pages.shift().resolve(notificationPage('notice3', ''));
  await resumed;
  assert.equal(page.data.notifications[2].id, 'notice3');
  assert.equal(page.data.unreadCount, 2);
  const opening = page.confirmNotificationOpened(page.data.notifications[0]);
  const repeated = page.confirmNotificationOpened(page.data.notifications[0]);
  for (const reply of pages.splice(0)) reply.resolve({ status: 'success' });
  await Promise.all([opening, repeated]);
  assert.equal(page.data.unreadCount, 1, '重复的已读回执只扣减一次');
  assert.equal(page.data.notifications[0].isRead, true);
  const hiddenLoad = page.loadOverview(true);
  generation += 1; page._isPageVisible = false;
  const beforeHidden = patches.length;
  await hiddenLoad;
  assert.strictEqual(patches.length, beforeHidden, '迟到响应不得更新隐藏或失效页面');

  const queryModule = { exports: {} };
  let queryCalls = 0, completeQuery;
  const querySnapshot = { token: 'test-only', orgId: 'org-a', contextId: 'post-a', role: 'user', version: 1 };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../miniprogram/utils/messageQueries.js'), 'utf8'), {
    module: queryModule,
    require: id => id === './orgSession' ? { getSnapshot: () => querySnapshot, isCurrent: () => true } : {
      callFunction: () => { queryCalls += 1; return new Promise(resolve => { completeQuery = resolve; }); }
    }
  });
  const queries = queryModule.exports;
  const initialQuery = queries.load('listTodos', {});
  const concurrentRefresh = queries.load('listTodos', { refresh: true });
  assert.strictEqual(queryCalls, 1, '同范围在途刷新仍应合并');
  completeQuery(success([{ id: 'cached' }])); await Promise.all([initialQuery, concurrentRefresh]);
  const cachedQuery = await queries.load('listTodos', {});
  cachedQuery.items[0].id = 'changed';
  assert.strictEqual((await queries.load('listTodos', {})).items[0].id, 'cached', '调用方不得污染私有缓存');
  const refreshedQuery = queries.load('listTodos', { refresh: true });
  assert.strictEqual(queryCalls, 2, '显式刷新必须跳过已完成结果缓存');
  queries.invalidate(); completeQuery(success([{ id: 'late' }])); await refreshedQuery;
  const afterInvalidation = queries.load('listTodos', {});
  assert.strictEqual(queryCalls, 3, '失效前迟到响应不能重新缓存');
  completeQuery(success([])); await afterInvalidation;

  const componentFile = path.resolve(__dirname, '../miniprogram/components/personnel-picker/personnel-picker.js');
  const componentSource = fs.readFileSync(componentFile, 'utf8');
  const componentRequire = require('module').createRequire(componentFile);
  let component;
  vm.runInNewContext(componentSource, {
    Component: value => { component = value; }, setTimeout, clearTimeout,
    require: id => id.endsWith('/dialogFocus') ? { dialogFocusBehavior: {} } : componentRequire(id)
  });
  for (const count of [1000, 2000, 4000]) {
    let lastPatch;
    const picker = Object.assign({}, component.methods, {
      data: JSON.parse(JSON.stringify(component.data)),
      properties: { value: [], selectionLevel: 'assignment', multiple: true, options: Array.from({ length: count }, (_, index) => ({
        personId: 'p-' + index, name: '测试', assignmentId: 'a-' + index, assignmentLabel: '成员 · 测试部门'
      })) },
      setData(patch) { lastPatch = patch; Object.assign(this.data, patch); }
    });
    picker._resetDraft();
    picker.toggleOption({ currentTarget: { dataset: { key: 'a-0' } } });
    assert(!Object.hasOwn(lastPatch, 'filteredOptions'), '选择不得传输全部候选');
    assert(!Object.hasOwn(lastPatch, 'normalizedOptions'));
    assert.strictEqual(lastPatch['filteredOptions[0]._selected'], true);
    assert(JSON.stringify(lastPatch).length < 2000, '单项切换载荷不随候选数增长');
  }
  await testMessageCatalogReuse();
  console.log('消息独立加载、请求合并、无变化刷新、迟到隔离及人员选择增量更新测试通过');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
