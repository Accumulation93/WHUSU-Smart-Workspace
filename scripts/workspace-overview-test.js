'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { messageCounts, messageOverview, notificationOverview } = require('../shared/messageFactsView');
const messages = require('../shared/locales/zh-CN/messages');
const portal = require('../shared/locales/zh-CN/portal');
const calendar = require('../shared/locales/zh-CN/calendar');
const view = require('../shared/calendarView');

const target = (key, value) => ({ currentTarget: { dataset: { [key]: value } } });
const count = (total, unreadCount) => ({ status: 'success', items: [], total, unreadCount });
const app = (name, respond) => {
  const file = path.resolve(__dirname, '../miniprogram/subpackages', name + '.js');
  const local = createRequire(file);
  const calls = [], routes = [], patches = [], remembered = [];
  let page, version = 1;
  const request = async ({ name, data }) => {
    calls.push({ name, data });
    return respond(name, data);
  };
  const mocks = {
    api: { callFunction: request, getErrorText: error => error.message },
    messageQueries: { invalidate() {}, load: (name, data) => request({ name, data }) },
    trustedNavigation: { navigateToTrustedRoute: url => routes.push(url) },
    orgSession: {
      beginRequest: () => version, isRequestCurrent: (_, generation) => version === generation,
      invalidateRequests: () => { version++; }, isCurrent: () => true, getSnapshot: () => ({}),
      consume: () => ({ changed: false })
    },
    messageScope: { getScope: () => ({ organizationId: 'old' }), setScope: item => remembered.push(item) },
    eventBus: { on() {}, off() {} },
    navigationBarMetrics: { getNavigationBarMetrics: () => ({ totalHeight: 58 }) }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page: definition => { page = definition; },
    require: id => mocks[path.basename(id)] || local(id)
  }, { filename: file });
  page.setData = patch => {
    patches.push(patch);
    for (const [key, value] of Object.entries(patch)) {
      const slot = /^days\[(\d+)\]\.selected$/.exec(key);
      if (slot) page.data.days[Number(slot[1])].selected = value;
      else page.data[key] = value;
    }
  };
  page.formatMessageItems = page.formatItems = rows => rows;
  page._isPageVisible = page._visible = true;
  return { page, calls, routes, patches, remembered, invalidate: mocks.orgSession.invalidateRequests };
};

test('小程序门户和消息中心的组织标签随短名称收缩，长名称可以折行且当前标记保持完整', () => {
  for (const [file, prefix, title] of [
    ['main/pages/portal/portal', 'portal-', 'organization-name'],
    ['message/pages/messageCenter/messageCenter', '', 'organization-meta-name']
  ]) {
    const css = fs.readFileSync(path.resolve(__dirname, '../miniprogram/subpackages', file + '.wxss'), 'utf8');
    const rules = name => css.split('.' + prefix + name + ' {')[1].split('}')[0];
    assert.match(rules('organization-meta'), /max-width:\s*max-content/);
    assert.match(rules(title), /min-width:\s*0/);
    assert.match(rules(title), /overflow-wrap:\s*(?:anywhere|break-word)/);
    assert.match(rules('organization-current'), /flex:\s*0 0 auto/);
  }
});

test('门户只使用完整计数，零值、部分失败和不可跳转的列分开处理', () => {
  const todo = messageCounts(count(157), false);
  const notification = messageCounts(count(200, 0), true);
  for (const invalid of [undefined, null, '', -1, 1.5, NaN, Infinity]) {
    assert.equal(messageCounts(count(invalid), false), null);
    assert.equal(messageCounts(count(1, invalid), true), null);
  }
  for (const result of [count(1, 2), { ...count(12, 3), partial: true },
    { ...count(12, 3), failedOrganizations: ['x'] }, { ...count(0, 0), items: [{ id: 'x' }] }]) {
    assert.equal(messageCounts(result, true), null);
  }
  const board = (left, right) => messageOverview(left, right, messages, portal);
  assert.equal(board(count(0), count(0, 0)), null);
  assert.equal(board(todo, null).notifications, null);
  assert.equal(board(todo, count(0, 0)).notifications, null);
  assert.equal(board(todo, notification).todos.items[0].value, 157);
  assert.equal(board(null, notification).notifications.items[0].action, true);
  assert.equal(board(null, notification).notifications.items[0].displayValue, messages.overview.unreadRatio(0, 200));
  assert.equal(messageOverview(todo, notification, messages).todos.items[0].action, false);
  assert.equal(messageOverview(todo, notification, messages).notifications.items[0].action, false);
  assert.equal(notificationOverview(count(0, 0), messages), null);
});

test('门户两组请求独立完成，看板只打开有数据的范围，标为已读后保留通知总数', async () => {
  let resolveTodos;
  const todoJob = new Promise(resolve => { resolveTodos = resolve; });
  const state = app('main/pages/portal/portal', name => ({
    listTodos: todoJob, listNotifications: { ...count(312, 19), items: [{ id: 'a' }] },
    markAllNotificationsRead: { status: 'success', unreadCount: 0 }
  })[name]);
  const { page, calls, routes } = state;
  const pending = page.loadMessageOverview();
  await new Promise(resolve => setImmediate(resolve));
  const choose = key => page.openMessageBoardItem({ detail: { key } });
  assert.equal(page.data.messageBoard.todos, null);
  assert.equal(page.data.messageBoard.notifications.items[0].value, 19);
  choose('todos');
  assert.equal(routes.length, 0);
  choose('notifications');
  assert.ok(routes[0].endsWith('?tab=notifications&scope=all'));
  resolveTodos({ ...count(260), items: [{ id: 't' }] });
  await pending;
  assert.deepEqual(calls.map(call => [call.name, call.data.limit]), [['listTodos', 6], ['listNotifications', 6]]);
  assert.equal(page.data.messageBoard.todos.items[0].value, 260);
  choose('todos');
  assert.ok(routes[1].endsWith('?tab=todos&scope=all'));
  page.openMessageCenter(target('tab', 'notifications'));
  assert.ok(routes[2].endsWith('?tab=notifications'));
  await page.markAllNotificationsRead();
  const read = page.data.messageBoard.notifications.items[0];
  assert.equal(read.value, 0);
  assert.equal(read.total, 312);
  assert.equal(read.action, true);
  assert.equal(calls.length, 3);
});

test('通知按当前组织统计，门户全部组织入口不改写常规入口的上次选择', async () => {
  const { page, remembered } = app('message/pages/messageCenter/messageCenter', () => ({ status: 'success', unreadCount: 0 }));
  page.onLoad({ tab: 'notifications', scope: 'all' });
  assert.equal(page.data.selectedOrganizationId, '');
  page.applyOverviewPage({ ...count(120, 54), items: [{ id: 'n' }] }, true);
  assert.equal(remembered.length, 0);
  assert.equal(page.data.notificationBoard.items[0].displayValue, messages.overview.unreadRatio(54, 120));
  await page.markAllRead();
  assert.equal(page.data.notificationBoard.items[0].displayValue, messages.overview.unreadRatio(0, 120));
  page.applyOverviewPage({ ...count(120, 54), partial: true }, true);
  assert.equal(page.data.notificationBoard, null);
  page.onLoad({ tab: 'notifications' });
  assert.equal(page.data.selectedOrganizationId, 'old');
  page.applyOverviewPage({ ...count(4, 2), organizations: [{ id: 'old', name: 'old' }] }, true);
  assert.equal(page.data.notificationBoard.items[0].displayValue, messages.overview.unreadRatio(2, 4));
  page.markOverviewFailed(true);
  assert.equal(page.data.notificationBoard, null);
  page.applyOverviewPage(count(154), false);
  assert.equal(page.data.todoBoard.items[0].value, 154);
  page.applyOverviewPage({ ...count(3), partial: true }, false);
  assert.equal(page.data.todoBoard, null);
});

test('月历按自然月和时区计算覆盖天数，跨月、跨日与午夜结束不重复计数', () => {
  const date = '2028-02-02';
  for (const offset of [-720, 0, 480, 720]) {
    const instant = value => new Date(Date.parse(value + 'Z') - offset * 60000).toISOString();
    const spanning = { startAt: instant('2028-01-31T21:00'), endAt: instant('2028-02-03T00:00') };
    const outside = { ...spanning, endAt: instant('2028-02-01T00:00') };
    const days = view.days(date, 'month', offset, [outside, outside, spanning], date);
    const month = view.monthGrid(days, date, calendar);
    assert.equal(month.cells.length, 42);
    assert.equal(month.summary.days, calendar.monthScheduleDays.replace('{month}', '2028-02').replace('{days}', '2').replace('{total}', '29'));
    assert.equal(month.cells.find(day => day.selected).items.length, 1);
    assert.equal(month.cells[0].markerWidth, 100);
    assert.equal(month.cells[1].markerWidth, 100 / 3);
    assert.equal(month.cells[3].markerWidth, 0);
  }
});

test('月历每格仅传标记，同月点选只发当天卡片，跨月或角色变化重新读取', async () => {
  let fail = false;
  const { page, calls, patches, invalidate } = app('workspace/pages/calendar/calendar', (name, data) => {
    if (name === 'getCalendarConfiguration') return { status: 'success', timezoneOffset: 480, permissions: {} };
    if (fail) throw new Error('offline');
    const items = [];
    for (let day = data.start; day < data.end; day = view.addDays(day, 1)) {
      for (let event = 0; event < 20; event++) items.push({
        id: String(event), occurrenceDate: day, title: 'Example ' + event, sourceKind: event % 2 ? 'manual' : 'venue_activity',
        startAt: day + 'T09:00:00+08:00', endAt: day + 'T10:00:00+08:00'
      });
    }
    return { status: 'success', items };
  });
  const pick = date => page.selectDay(target('date', date));
  page.onLoad({ date: '2030-01-10' });
  await page.load();
  assert.equal(page._items.length, 840);
  assert.ok(page.data.days.every(day => !day.hours && !day.items));
  assert.equal(page.data.visibleItems.length, 20);
  assert.equal(calls.length, 2);
  const size = patch => Buffer.byteLength(JSON.stringify(patch));
  const largest = Math.max(...patches.map(size));
  assert.ok(largest < 32000, '月历不传全月日程及 42 天小时表');
  patches.length = 0;
  await pick('2030-01-11');
  await pick('2030-01-11');
  assert.equal(calls.length, 2);
  assert.equal(patches.length, 1);
  assert.ok(!patches[0].days && !patches[0].items);
  assert.equal(page.data.days.filter(day => day.selected).length, 1);
  assert.equal(page.data.days.find(day => day.selected).date, '2030-01-11');
  assert.equal(page.data.shortDate, '01-11');
  assert.equal(page.data.scheduleCount, calendar.scheduleCount.replace('{count}', '20'));
  assert.equal(page.data.visibleItems[0].occurrenceDate, '2030-01-11');
  page.search({ detail: { value: 'Example 1' } });
  page.setSource({ detail: { value: 1 } });
  assert.equal(page.data.visibleItems.length, 6);
  assert.equal(page.data.scheduleCount, calendar.scheduleCount.replace('{count}', '6'));
  assert.equal(calls.length, 2);
  assert.equal(patches.length, 3);
  console.log(JSON.stringify({ events: 840, largest, pick: size(patches[0]), search: size(patches[1]) }));
  await pick('2030-02-01');
  assert.equal(calls.length, 4);
  invalidate();
  await pick('2030-02-02');
  assert.equal(calls.length, 6);
  fail = true;
  await pick('2030-03-01');
  assert.equal(page.data.listReady, false);
  assert.equal(page.data.visibleItems.length, 0);
  fail = false;
  await pick('2030-03-02');
  assert.equal(calls.length, 10);
  assert.equal(page.data.listReady, true);
});
