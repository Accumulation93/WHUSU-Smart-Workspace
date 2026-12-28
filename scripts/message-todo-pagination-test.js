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
    api,
    main: require('../miniprogram/locales/zh-CN/main'),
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
