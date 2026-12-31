'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const file = path.resolve(__dirname, '../miniprogram/subpackages/workspace/pages/calendar/calendar.js');
const local = createRequire(file);
const dateTime = require('../miniprogram/utils/dateTime');
const dates = require('../shared/calendarView');
const tick = () => new Promise(resolve => setImmediate(resolve));
const picker = value => ({ detail: { value } });
const tap = dataset => ({ currentTarget: { dataset } });

async function mount(mode = 'month', selected = '2030-01-10', timeline) {
  const calls = [], updates = [];
  const state = { today: selected, offset: 480, fail: false, version: 1 };
  let page;
  const mocks = {
    dateTime: { ...dateTime, formatAbsoluteDate: () => state.today, getSystemTimezoneConfig: () => ({ offset: state.offset / 60 }) },
    navigationBarMetrics: { getNavigationBarMetrics: () => ({ totalHeight: 48 }) },
    eventBus: { on() {}, off() {} },
    orgSession: {
      beginRequest: () => ++state.version, isRequestCurrent: (_, version) => state.version === version,
      invalidateRequests: () => state.version++, consume: () => ({ changed: false })
    },
    api: {
      getErrorText: error => error.message,
      async callFunction({ name, data }) {
        calls.push({ name, data });
        if (name === 'getCalendarConfiguration') return { status: 'success', timezoneOffset: state.offset, permissions: { manage: true } };
        assert.equal(name, 'getCalendar');
        if (state.fail) throw Error('offline');
        const items = [];
        for (let date = data.start; date < data.end; date = dates.addDays(date, 1)) {
          for (const sourceKind of ['manual', 'venue_activity']) items.push({
            id: sourceKind, occurrenceDate: date, title: sourceKind + date, sourceKind,
            startAt: date + 'T09:00:00+08:00', endAt: date + 'T10:00:00+08:00'
          });
        }
        return { status: 'success', items };
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(definition) { page = definition; },
    require: id => mocks[path.basename(id)] || local(id)
  }, { filename: file });
  if (timeline) page.createSelectorQuery = () => timeline.query(page);
  page.setData = (patch, done) => {
    updates.push(patch);
    for (const [key, value] of Object.entries(patch)) {
      const item = /^days\[(\d+)\]\.(\w+)$/.exec(key);
      if (item) page.data.days[item[1]][item[2]] = value;
      else page.data[key] = value;
    }
    if (timeline && 'weekLeft' in patch) timeline.left = patch.weekLeft;
    if (done) done();
  };
  page.onLoad({ selected, mode });
  page.onShow();
  await tick();
  assert.equal(page.data.listReady, true, page.data.notice);
  assert.equal(calls.length, 2);
  calls.length = updates.length = 0;
  return { calls, updates, state, page };
}

// 周三原始表头左边界 440px，复用 390px 微信截图中的列宽、列距和页面留白。
function weekTrack(width = 364) {
  return {
    left: 0, count: 0, pending: [], pause: false,
    header(page) {
      const index = page.data.days.findIndex(day => day.date === page.data.selected);
      assert.ok(index >= 0);
      const left = 26 + index * 207 - this.left;
      return { left, right: left + 199 };
    },
    visible(page) {
      const day = this.header(page);
      return day.left >= 13 && day.right <= 13 + width;
    },
    query(page) {
      this.count++;
      const rows = [];
      return {
        select: selector => ({
          fields: fields => {
            assert.equal(selector, '.calendar-timeline');
            assert.ok(fields.rect && fields.scrollOffset);
            rows.push({ scrollLeft: this.left, left: 13, right: 13 + width });
          },
          boundingClientRect: () => {
            assert.equal(selector, '#week-' + page.data.selected);
            rows.push(this.header(page));
          }
        }),
        exec: done => {
          if (this.pause) this.pending.push(() => done(rows));
          else done(rows);
        }
      };
    }
  };
}

test('日程分析沿用筛选后的自然月，跨日、重复和月外补位格不能重复记入月总数', async () => {
  const { page, calls, state, updates } = await mount('month', '2032-02-02');
  assert.equal(page.data.insights, null);
  page._items.push({
    id: 'private-event', title: 'private-title', occurrenceDate: '2032-01-31', sourceKind: 'manual',
    startAt: '2032-01-31T23:30:00+08:00', endAt: '2032-02-03T00:00:00+08:00'
  });
  page.render();
  assert.equal(page.data.insights, null);
  page.onInsightChange(picker({}));
  const board = page.data.insights;
  assert.equal(board.total, 59);
  assert.equal(board.note, require('../shared/locales/zh-CN/workspaceInsights').calendar.multiple);
  assert.deepEqual(board.trend.points.slice(0, 3).map(point => point.value), [3, 3, 2]);
  assert.equal(board.trend.points.length, 29);
  assert.deepEqual(board.comparison.items.map(item => item.value), [30, 29]);
  assert.doesNotMatch(JSON.stringify(board), /private-|occurrenceDate|startAt/);
  assert.deepEqual(Object.keys(updates.at(-1)), ['insights']);
  page.onInsightChange(picker({ source: 'manual' }));
  assert.equal(page.data.insights.total, 30);
  assert.equal(page.data.visibleItems.length, 3);
  page.search(picker('venue_activity'));
  assert.equal(page.data.insights.total, 29);
  assert.equal(page.data.insights.note, undefined);
  page.search(picker(''));
  assert.equal(page.data.insights.total, 59);
  page.onInsightChange(picker(null));
  assert.equal(page.data.insights, null);
  state.version++;
  page.onInsightChange(picker({}));
  assert.equal(page.data.insights, null);
  assert.equal(calls.length, 0);
});

test('直接打开周视图或从月切周，仅在所选日期列显示不全时横移', async () => {
  const grid = fs.readFileSync(file.replace(/\.js$/, '.wxml'), 'utf8');
  assert.match(grid, /class="calendar-timeline"[^\n]*scroll-left="[^"]*weekLeft[^"]*"[^\n]*bindtouchstart="cancelWeekAim"/);
  assert.ok(grid.includes('id="week-{{day.date}}"'));
  for (const width of [364, 716, 992]) {
    const track = weekTrack(width);
    const { page, calls } = await mount('week', '2026-11-18', track);
    assert.equal(track.count, 1);
    assert.ok(track.visible(page));
    assert.equal(track.left > 0, width === 364);
    await page.dateChange(picker('2026-11-22'));
    assert.ok(track.visible(page));
    await page.dateChange(picker('2026-11-16'));
    assert.ok(track.visible(page));
    assert.equal(calls.length, 0);
    assert.ok(page.data.days.every(day => day.hours.length === 24 && day.hours[9].items.length === 2));
  }
  const track = weekTrack();
  const { page, calls } = await mount('month', '2026-11-18', track);
  assert.equal(track.count, 0);
  await page.setMode(tap({ mode: 'week' }));
  assert.equal(track.count, 1);
  assert.ok(track.visible(page));
  assert.equal(calls.length, 2);
});

test('手动横滚后搜索、筛选、重按周、详情返回和普通刷新不拉回，明确选日才定位', async () => {
  const track = weekTrack();
  const { page, calls } = await mount('week', '2026-11-18', track);
  const first = track.left;
  track.left = 0;
  page.search(picker('manual'));
  page.setSource(picker(1));
  page.open(tap({ id: 'manual', date: '2026-11-16' }));
  page.closeDetail();
  await page.setMode(tap({ mode: 'week' }));
  await page.retryRead();
  assert.equal(track.count, 1);
  assert.equal(track.left, 0);
  await page.today();
  assert.ok(track.visible(page));
  assert.notEqual(page.data.weekLeft, first);
  assert.equal(calls.length, 2);
  track.left = 0;
  await page.navigate(tap({ amount: 1 }));
  assert.ok(track.visible(page));
  assert.equal(page.data.selected, '2026-11-25');
  assert.equal(calls.length, 4);
});

test('同周跨月可定位，手动触摸、改选或离开周视图后旧测量不再移动列表', async () => {
  const track = weekTrack();
  const { page, calls } = await mount('week', '2030-01-28', track);
  assert.equal(track.left, 0);
  await page.dateChange(picker('2030-02-03'));
  assert.ok(track.visible(page));
  track.pause = true;
  await page.today();
  page.cancelWeekAim();
  track.left = 518;
  track.pending.shift()();
  assert.equal(track.left, 518);
  await page.dateChange(picker('2030-01-29'));
  await page.dateChange(picker('2030-02-03'));
  track.pending.pop()();
  assert.ok(track.visible(page));
  track.pending.pop()();
  assert.ok(track.visible(page));
  assert.equal(calls.length, 0);
  await page.today();
  const left = track.left;
  await page.setMode(tap({ mode: 'day' }));
  track.pending.pop()();
  assert.equal(track.left, left);
  assert.equal(track.pending.length, 0);
});

test('同月换日期、今天和月格沿用已筛选的卡片，跨日重算今天标记', async () => {
  const { page, state, calls, updates } = await mount();
  page.setSource(picker(1));
  page.search(picker('manual'));
  updates.length = 0;
  await page.dateChange(picker('2030-01-11'));
  assert.equal(page.data.visibleItems.length, 1);
  assert.equal(page.data.visibleItems[0].occurrenceDate, '2030-01-11');
  await page.today();
  assert.equal(page.data.resultsHeading, '2030-01-10');
  await page.today();
  assert.equal(updates.length, 2);
  assert.ok(updates.every(patch => patch.visibleItems.length === 1 && !patch.days && !patch.loading));
  state.today = '2030-01-11';
  await page.selectDay(tap({ date: '2030-01-10' }));
  assert.equal(page.data.days.find(day => day.today).date, state.today);
  assert.equal(page.data.days.find(day => day.selected).date, '2030-01-10');
  assert.equal(calls.length, 0);
  await page.selectDay(tap({ date: '2030-02-01' }));
  assert.equal(calls.length, 2);
  assert.equal(page.data.days.find(day => day.selected).outside, false);
});

test('四个视图重按不重读，同周和同月列表只换日期，跨区间仍重新加载', async () => {
  for (const mode of ['month', 'week', 'day', 'list']) {
    const { page, calls, updates } = await mount(mode, '2030-01-31');
    await page.setMode(tap({ mode }));
    assert.equal(calls.length, 0);
    assert.equal(updates.length, 0);
    if (mode === 'week' || mode === 'list') {
      const selected = mode === 'week' ? '2030-02-01' : '2030-01-22';
      await page.dateChange(picker(selected));
      assert.equal(page.data.selected, selected);
      if (mode === 'week') assert.equal(page.data.days.find(day => day.selected).date, selected);
      else assert.equal(page.data.resultsHeading, '2030-01');
      assert.equal(calls.length, 0);
      assert.ok(!updates.some(patch => patch.visibleItems && !patch.visibleItems.length));
    }
    await page.navigate(tap({ amount: 1 }));
    await tick();
    assert.equal(calls.length, 2);
    assert.equal(page.data.listReady, true);
  }
});

test('失败重试、时区、权限、刷新和前台恢复都重新读取，不复用旧范围', async () => {
  const { page, calls, state } = await mount();
  state.fail = true;
  await page.dateChange(picker('2030-02-11'));
  assert.equal(page.data.listReady, false);
  state.fail = false;
  await page.dateChange(picker('2030-02-11'));
  assert.equal(page.data.listReady, true);
  state.version++;
  await page.today();
  state.version++;
  await page.setMode(tap({ mode: 'month' }));
  state.offset = 420;
  await page.dateChange(picker('2030-01-11'));
  assert.equal(page.data.metadata.timezoneOffset, 420);
  page.setManaged(picker(1));
  await tick();
  assert.equal(calls.at(-1).data.managed, true);
  await page.retryRead();
  page.onHide();
  page.onShow();
  await tick();
  assert.equal(calls.length, 16);
  assert.equal(page.data.listReady, true);
});

test('同一时刻多次选中同一天不重复加载，随后选择其他日期时以最后一次为准', async () => {
  const { page, calls } = await mount('day');
  const first = page.dateChange(picker('2030-01-12'));
  const same = page.dateChange(picker('2030-01-12'));
  const repeated = page.setMode(tap({ mode: 'day' }));
  assert.equal(calls.length, 1);
  const last = page.dateChange(picker('2030-01-13'));
  await Promise.all([first, same, repeated, last]);
  assert.deepEqual(calls.map(call => call.name), ['getCalendarConfiguration', 'getCalendarConfiguration', 'getCalendar']);
  assert.equal(calls[2].data.start, '2030-01-13');
  assert.equal(page.data.days[0].date, '2030-01-13');
  assert.equal(page.data.selected, '2030-01-13');
  assert.equal(page.data.listReady, true);
});

test('旧日程入口只注册导航，转跳失败后重试保留同一目标和来源', () => {
  for (const area of ['detail', 'edit', 'rules', 'system']) {
    const name = 'calendar' + area[0].toUpperCase() + area.slice(1);
    const base = path.resolve(path.dirname(file), '..', name, name);
    const config = JSON.parse(fs.readFileSync(base + '.json', 'utf8'));
    assert.deepEqual(config.usingComponents, { 'ui-navbar': '/components/ui-navbar/ui-navbar' });
    const routes = [];
    let page;
    vm.runInNewContext(fs.readFileSync(base + '.js', 'utf8'), {
      Page(definition) { page = definition; },
      require: id => id.endsWith('navigationBarMetrics') ? { getNavigationBarMetrics: () => ({ totalHeight: 48 }) } : local(id),
      wx: { redirectTo(options) { routes.push(options.url); if (routes.length === 1) options.fail(); } }
    });
    page.setData = patch => Object.assign(page.data, patch);
    page.onLoad({ id: 'event', sourceId: 'a+b', copyId: 'a:b' });
    assert.equal(page.data.failed, true);
    page.retry();
    assert.equal(page.data.failed, false);
    assert.equal(routes.length, 2);
    assert.equal(routes[0], routes[1]);
    const target = new URL(routes[1], 'https://example.invalid');
    assert.equal(target.pathname, '/subpackages/workspace/pages/calendar/calendar');
    assert.equal(target.searchParams.get('area'), area);
    assert.equal(target.searchParams.get('sourceId'), 'a+b');
    assert.equal(target.searchParams.get('copyId'), 'a:b');
  }
});
