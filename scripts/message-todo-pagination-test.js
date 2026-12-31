'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = file => fs.readFileSync(path.resolve(__dirname, '../miniprogram', file + '.js'), 'utf8');
const expired = { status: 'cursor_expired' };
const head = {
  status: 'success', organizations: [{ id: 'a', name: 'A' }],
  items: Array.from({ length: 20 }, (_, i) => ({ id: 'new-' + i })), nextCursor: 'fresh', total: 21
};
const tail = { status: 'success', items: [{ id: 'new-20' }], nextCursor: '', total: 21 };
const tick = () => new Promise(resolve => setImmediate(resolve));

// 运行生产页面、组织请求校验与首屏缓存，仅模拟小程序宿主和网络。
function fixture(replies) {
  const session = { orgId: 'a', contextId: 'role-a', role: 'user', version: 1 };
  const calls = [], messages = [];
  const api = {
    async callFunction({ name, data }) {
      calls.push({ name, ...data });
      const next = replies.shift();
      if (!next || next instanceof Error) throw next || new Error('unexpected request');
      return next;
    },
    showShortToast: value => messages.push(value)
  };
  const modules = {
    operationEvents: require('../miniprogram/utils/operationEvents'),
    api,
    main: require('../miniprogram/locales/zh-CN/main'),
    messageFactsView: require('../miniprogram/utils/messageFactsView'),
    messagePageRequests: require('../miniprogram/utils/messagePageRequests'),
    messageScope: { setScope() {} }
  };
  let page;
  for (const file of ['utils/orgSession', 'utils/messageQueries', 'subpackages/message/pages/messageCenter/messageCenter']) {
    const entry = { exports: {} };
    vm.runInNewContext(source(file), {
      module: entry,
      require: name => modules[path.basename(name)] || {},
      getApp: () => ({ globalData: { __authSessionSnapshot: session } }),
      Page: definition => { page = definition; }
    }, { filename: file });
    modules[path.basename(file)] = entry.exports;
  }
  page.setData = patch => Object.assign(page.data, patch);
  page.formatItems = items => Array.from(items, item => ({ ...item }));
  page._isPageVisible = true;
  page.setData({ selectedOrganizationId: 'a', todos: [{ id: 'retired' }], todoCursor: 'stale',
    notifications: [{ id: 'unchanged' }], notificationCursor: 'notification-next' });
  return { page, calls, messages, session };
}

test('轮询只换了待办游标，尚未翻页时直接用新游标，不重发首屏列表', async () => {
  const next = { ...head, nextCursor: 'replacement' };
  const { page, calls } = fixture([next, tail]);
  page.applyOverviewPage(head, false);
  const previous = page.data.todos;
  await page.loadOverview(true, true, 0, 'todo');
  assert.strictEqual(page.data.todos, previous);
  assert.equal(page.data.todoCursor, next.nextCursor);
  await page.onReachBottom();
  assert.deepEqual(calls.map(row => row.cursor || 'head'), ['head', next.nextCursor]);
  assert.deepEqual(page.data.todos, head.items.concat(tail.items));
});

test('待办首页与总数未变，版本变更时只核对加载过的页，保留未变内容', async () => {
  const version2 = { ...head, nextCursor: 'second' };
  const version3 = { ...head, nextCursor: 'third' };
  const latest = { ...tail, items: [{ id: 'changed' }] };
  const { page, calls } = fixture([tail, head, version2, tail, version3, latest]);
  page.applyOverviewPage(head, false);
  await page.onReachBottom();
  const previous = page.data.todos;
  const refresh = () => page.loadOverview(true, true, 0, 'todo');
  await refresh();
  assert.equal(calls.length, 2);
  assert.strictEqual(page.data.todos, previous);
  await refresh();
  assert.equal(calls.length, 4);
  assert.strictEqual(page.data.todos, previous);
  await refresh();
  assert.deepEqual(calls.map(row => row.cursor || 'head'), ['fresh', 'head', 'head', 'second', 'head', 'third']);
  assert.deepEqual(page.data.todos, head.items.concat(latest.items));
  assert.equal(page.data.todoCursor, '');
  assert.equal(page.data.todoTotal, 21);
  assert.equal(page.data.notifications[0].id, 'unchanged');
});

test('轮询换批时旧续页即使后到也不得拼到新版首页', async () => {
  let finish;
  const { page } = fixture([new Promise(resolve => { finish = resolve; }), { ...head, nextCursor: 'changed' }]);
  page.applyOverviewPage(head, false);
  const old = page.onReachBottom();
  await page.loadOverview(true, true, 0, 'todo');
  finish(tail);
  await old;
  assert.equal(page.data.todoCursor, 'changed');
  assert.equal(page.data.loadingMore, false);
  assert.deepEqual(page.data.todos, head.items);
});

test('版本变化后分批核对已展开的待办，接续的是新批次的末页游标', async () => {
  const items = Array.from({ length: 81 }, (_, i) => ({ id: 'entry-' + i }));
  const part = (from, to, nextCursor) => ({ ...head, items: items.slice(from, to), total: items.length, nextCursor });
  const { page, calls } = fixture([
    part(20, 40, 'a40'), part(40, 60, 'a60'), part(60, 80, 'a80'),
    part(0, 20, 'b20'), part(20, 70, 'b70'), part(70, 80, 'b80'), part(80, 81, '')
  ]);
  page.applyOverviewPage(part(0, 20, 'a20'), false);
  for (let i = 0; i < 3; i++) await page.onReachBottom();
  const rows = page.data.todos;
  await page.loadOverview(true, true, 0, 'todo');
  assert.strictEqual(page.data.todos, rows);
  assert.equal(page.data.todoCursor, 'b80');
  await page.onReachBottom();
  assert.deepEqual(page.data.todos, items);
  assert.deepEqual(calls.slice(4).map(row => [row.organizationId, row.limit, row.cursor]),
    [['a', 50, 'b20'], ['a', 10, 'b70'], ['a', 20, 'b80']]);
});

test('核对新待办尾页途中重复触底、离页、变更工作角色都不会混用列表', async () => {
  const oldTail = { ...tail, total: 41, nextCursor: 'old3' };
  for (const action of ['expired', 'hidden', 'changed', 'failed']) {
    let finish;
    const { page, calls, session } = fixture([
      oldTail, { ...head, total: 41, nextCursor: 'new2' }, new Promise(resolve => { finish = resolve; })
    ]);
    page.applyOverviewPage({ ...head, total: 41 }, false);
    await page.onReachBottom();
    const oldRows = page.data.todos;
    const checking = page.loadOverview(true, true, 0, 'todo');
    await tick();
    await page.onReachBottom();
    assert.equal(calls.length, 3);
    if (action === 'hidden') page.onHide();
    if (action === 'changed') session.contextId = 'role-b';
    finish(action === 'expired' ? expired : action === 'failed' ? { status: 'error' }
      : { ...oldTail, items: [{ id: 'redirected' }], nextCursor: 'new3' });
    await checking;
    assert.equal(page.data.todoError, action === 'failed');
    if (action === 'expired') {
      assert.deepEqual(page.data.todos, head.items);
      assert.equal(page.data.todoCursor, 'new2');
    } else {
      assert.strictEqual(page.data.todos, oldRows);
      assert.equal(page.data.todoCursor, action === 'failed' ? '' : 'old3');
    }
    assert.equal(page.data.loadingMore, false);
  }
});

test('通知读到末页时有旧通知消失或在别处已读，补核首屏一次且不重读待办', async () => {
  const items = [...head.items, ...tail.items].map((item, index) => ({ ...item, isRead: index !== 0 }));
  const first = { ...head, items: items.slice(0, 20), unreadCount: 1 };
  for (const removed of [false, true]) {
    const next = { ...tail, items: items.slice(20), unreadCount: 0, total: removed ? 20 : 21 };
    const current = removed ? items.slice(1) : items.map(item => ({ ...item, isRead: true }));
    const updated = { ...first, items: current.slice(0, 20), total: next.total, unreadCount: 0, nextCursor: removed ? '' : 'new' };
    const { page, calls } = fixture([next, updated]);
    page.data.activeTab = 'notifications';
    page.applyOverviewPage(first, true);
    await page.onReachBottom();
    assert.deepEqual(calls, [
      { name: 'listNotifications', limit: 20, cursor: 'fresh', organizationId: 'a' },
      { name: 'listNotifications', limit: 20, refresh: true, organizationId: 'a' }
    ]);
    assert.deepEqual(page.data.notifications, current);
    assert.equal(page.data.notificationCursor, '');
    assert.equal(page.data.notificationTotal, current.length);
    assert.equal(page.data.unreadCount, 0);
  }
});

test('新读到的末条已读且总数、未读数与列表一致，不重复查询通知首屏', async () => {
  const first = { ...head, items: head.items.map(item => ({ ...item, isRead: true })), unreadCount: 1 };
  const last = { ...tail, items: [{ ...tail.items[0], isRead: true }], unreadCount: 0 };
  const { page, calls } = fixture([last]);
  page.data.activeTab = 'notifications';
  page.applyOverviewPage(first, true);
  await page.onReachBottom();
  assert.deepEqual(calls, [{ name: 'listNotifications', limit: 20, cursor: 'fresh', organizationId: 'a' }]);
  assert.deepEqual(page.data.notifications, first.items.concat(last.items));
  assert.equal(page.data.notificationError, false);
  assert.equal(page.data.unreadCount, 0);
});

test('一次触底用新首屏和新游标续页，丢弃旧数据且不重新加载通知', async () => {
  const { page, calls, messages } = fixture([expired, head, tail]);
  const pending = page.onReachBottom();
  await page.onReachBottom();
  await pending;
  assert.deepEqual(calls, [
    { name: 'listTodos', limit: 20, cursor: 'stale', organizationId: 'a' },
    { name: 'listTodos', limit: 20, refresh: true, organizationId: 'a' },
    { name: 'listTodos', limit: 20, cursor: 'fresh', organizationId: 'a' }
  ]);
  assert.deepEqual(page.data.todos, head.items.concat(tail.items));
  assert.equal(page.data.todoCursor, '');
  assert.equal(page.data.todoTotal, 21);
  assert.equal(page.data.todoBoard.items[0].value, 21);
  assert.equal(page.data.notificationCursor, 'notification-next');
  assert.equal(page.data.notifications[0].id, 'unchanged');
  assert.equal(page.data.loadingMore, false);
  assert.deepEqual(messages, []);
});

test('新版首屏已经是末页或部分组织读取失败时不续页', async () => {
  for (const response of [{ ...head, nextCursor: '', total: 20 }, { ...head, partial: true }]) {
    const { page, calls } = fixture([expired, response]);
    await page.onReachBottom();
    assert.equal(calls.length, 2);
    assert.deepEqual(page.data.todos, head.items);
    assert.equal(page.data.loadingMore, false);
    assert.equal(page.data.partial, !!response.partial);
    if (response.partial) assert.equal(page.data.todoBoard, null);
    else assert.equal(page.data.todoBoard.items[0].value, 20);
  }
});

test('连续过期不自动循环，保留新首屏、提示并提供重试入口', async () => {
  const { page, calls, messages } = fixture([expired, head, expired]);
  await page.onReachBottom();
  await page.onReachBottom();
  assert.equal(calls.length, 3);
  assert.deepEqual(page.data.todos, head.items);
  assert.equal(page.data.todoError, true);
  assert.equal(page.data.loadingMore, false);
  assert.equal(messages.length, 1);
});

test('续页网络异常不回滚首屏，再次触底继续用新游标', async () => {
  const { page, calls, messages } = fixture([expired, head, new Error('offline'), tail]);
  await page.onReachBottom();
  assert.deepEqual(page.data.todos, head.items);
  assert.equal(messages.length, 1);
  await page.onReachBottom();
  assert.equal(calls[3].cursor, 'fresh');
  assert.equal(page.data.todos.length, 21);
});

for (const [name, interrupt] of [
  ['切走再切回待办', ({ page }) => {
    for (const tab of ['notifications', 'todos']) page.switchTab({ currentTarget: { dataset: { tab } } });
  }],
  ['切换组织', ({ page }) => { page.setData({ selectedOrganizationId: 'b' }); }],
  ['变更岗位', ({ session }) => { session.contextId = 'role-b'; }],
  ['其他操作更新数据', ({ page }) => { page._messageRevision = 1; }],
  ['隐藏页面', ({ page }) => page.onHide()],
  ['新一轮首屏加载', ({ page }) => page.applyOverviewPage({ ...head, total: 1, items: [{ id: 'replacement' }] }, false, false)]
]) {
  test(name + '后，过期请求的首屏与续页均不能回填', async () => {
    for (const pauseAtHead of [true, false]) {
      let release;
      const paused = new Promise(resolve => { release = resolve; });
      const context = fixture(pauseAtHead ? [expired, paused] : [expired, head, paused]);
      const { page, calls, messages } = context;
      const pending = page.onReachBottom();
      await tick();
      const count = pauseAtHead ? 2 : 3;
      assert.equal(calls.length, count);
      assert.equal(page.data.loadingMore, true);
      interrupt(context);
      const expected = page.data.todos;
      release(pauseAtHead ? head : tail);
      await pending;
      assert.equal(calls.length, count);
      assert.equal(page.data.todos, expected);
      assert.deepEqual(messages, []);
    }
  });
}
