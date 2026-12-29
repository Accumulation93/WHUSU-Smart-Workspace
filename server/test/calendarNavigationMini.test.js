'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function mount(relative, respond = async () => ({ status: 'success' })) {
  const filename = path.resolve(__dirname, '../../miniprogram/subpackages/workspace', relative);
  const calls = [], events = [], routes = [], dialogs = [];
  let definition, revision = 0;
  const session = { consume: () => ({ changed: false }), getSnapshot: () => ({ contextId: 'context' }),
    beginRequest: () => revision, invalidateRequests: () => revision++, isRequestCurrent: (_, id) => id === revision };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Page(value) { definition = value; }, Component(value) { definition = value; },
    wx: { navigateTo: input => routes.push(input.url), redirectTo: input => routes.push(input.url) },
    require(request) {
      if (request.endsWith('/appToast')) return { showModal: options => { dialogs.push(options); return Promise.resolve(session.confirm ? session.confirm(options) : {confirm:false}); } };
      if (request.endsWith('/orgSession')) return session;
      if (request.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 64 }) };
      if (request.endsWith('/eventBus')) return { on() {}, off() {} };
      if (request.endsWith('/dateTime')) return { ...require('../../miniprogram/utils/dateTime'), formatAbsoluteDate: () => '2026-11-27' };
      if (request.endsWith('/api')) return { callFunction: async input => { calls.push(input); return respond(input); }, getErrorText: error => error.message, createResultError: result => new Error(result.status) };
      return require(path.resolve(path.dirname(filename), request));
    }
  }, { filename });
  const instance = { ...(definition.methods || definition), data: JSON.parse(JSON.stringify(definition.data)), _visible: true,
    setData(values) { for (const [key, value] of Object.entries(values)) { const parts = key.split('.'); let target = this.data; while (parts.length > 1) { const part = parts.shift(); target = target[part] || (target[part] = {}); } target[parts[0]] = value; } }, triggerEvent(name, detail) { events.push({ name, detail }); } };
  return { instance, definition, calls, events, routes, session, dialogs };
}

test('详情重新加载时不能操作旧记录，确认后也不能切换到另一项操作', async () => {
  const original = { id:'one', title:'Example', occurrenceDate:'2026-11-02', version:3,
    startAt:'2026-11-02T01:00:00Z', endAt:'2026-11-02T02:00:00Z',
    attending:true, visibility:'organization', canCancel:true, canUpdate:true, participants:[] };
  const mounted = mount('components/calendar-detail/calendar-detail.js', async input => {
    if (input.name === 'getCalendarConfiguration') return {status:'success', timezoneOffset:480};
    return {status:'success', items:[{ ...original, version:4 }]};
  });
  const detail = mounted.instance;
  const choice = action => ({ currentTarget:{dataset:{action}} });
  detail.initialize({id:original.id, date:original.occurrenceDate});
  detail.data.detail = original;
  detail.data.participantsExpanded = true;
  const refresh = detail.load();
  detail.edit();
  detail.confirm(choice('cancel'));
  assert.equal(mounted.events.length, 0);
  assert.equal(detail.data.confirmation, false);
  await refresh;
  assert.equal(detail.data.participantsExpanded, false);
  detail.confirm(choice('leave'));
  detail.confirm(choice('cancel'));
  detail.edit();
  assert.equal(mounted.events.length, 0);
  assert.equal(detail.data.action, 'leave');
  assert.equal(detail._target.version, 4);
  detail.dismiss();
  await detail.execute();
  assert.equal(mounted.calls.some(input => input.name === 'changeCalendarParticipation'), false);
});

for (const end of ['until', 'count']) test('日程重复结束条件缺失时先纠正再保存 ' + end, async () => {
  const recurrence = require('../src/core/services/calendarRecurrence');
  const occurrences = require('../src/core/services/calendarOccurrences');
  const {instance:editor,calls,dialogs} = mount('components/calendar-editor/calendar-editor.js',
    async () => ({status:'success',timezoneOffset:480}));
  editor.initialize({date:'2026-11-02'});
  await editor.load();
  editor.field({currentTarget:{dataset:{field:'title'}}, detail:{value:'Bounded event'}});
  editor.frequency({detail:{value:'1'}});
  editor.endMode({detail:{value:end === 'until' ? '1' : '2'}});
  const set = value => editor.ruleField({currentTarget:{dataset:{field:end}},detail:{value}});
  const writes = () => calls.filter(input => input.name === 'saveCalendarEvent');
  await editor.save();
  assert.equal(writes().length, 0);
  set(end === 'until' ? '2026-11-01' : '0');
  await editor.save();
  assert.equal(writes().length, 0);
  assert.deepEqual(dialogs.map(dialog => dialog.content), [editor.data.copy.invalidSchedule, editor.data.copy.invalidSchedule]);
  set(end === 'until' ? '2026-11-03' : '2');
  await editor.save();
  assert.equal(writes().length, 1);
  const spec = occurrences.normalizeSpec(writes()[0].data, 480);
  const items = recurrence.expand(spec, '2026-11-01T00:00:00Z', '2026-11-30T00:00:00Z');
  assert.deepEqual(items.map(item => item.occurrenceDate), ['2026-11-02','2026-11-03']);
});

test('calendar weekly dates must include a selected weekday before saving', async () => {
  const {instance:editor,calls,dialogs} = mount('components/calendar-editor/calendar-editor.js',
    async () => ({status:'success',timezoneOffset:480}));
  editor.initialize({date:'2026-12-29'});
  await editor.load();
  editor.field({currentTarget:{dataset:{field:'title'}},detail:{value:'Monday meeting'}});
  editor.frequency({detail:{value:'2'}});
  editor.weekday({currentTarget:{dataset:{value:'1'}}});
  editor.endMode({detail:{value:'1'}});
  const until = value => editor.ruleField({currentTarget:{dataset:{field:'until'}},detail:{value}});
  const writes = () => calls.filter(input => input.name === 'saveCalendarEvent');
  until('2026-12-31');
  await editor.save();
  assert.equal(writes().length, 0);
  assert.ok(editor.data.copy.noMatchingWeekday);
  assert.equal(dialogs[0].content,editor.data.copy.noMatchingWeekday);
  until('2027-01-04');
  await editor.save();
  assert.equal(writes().length, 1);
  assert.equal(writes()[0].data.recurrence.until,'2027-01-04');
});

test('calendar participant settings distinguish readonly from failure and allow retry without saving', async () => {
  let canEdit = false;
  const { instance: editor, calls, events } = mount('components/calendar-editor/calendar-editor.js', async input =>
    input.name === 'getCalendarConfiguration' ? { status: 'success', timezoneOffset: 480 }
      : { status: 'success', canEdit, targets: [{ type: 'self' }], version: 1 });
  editor.initialize({ sourceKind: 'venue_activity', sourceId: 'activity' });
  await editor.load();
  assert.equal(editor.data.readonly, true);
  assert.equal(editor.data.failed, false);
  assert.equal(editor.data.notice, require('../../shared/locales/zh-CN/calendar').participantSettingsReadOnly);
  await editor.save();
  assert.ok(!calls.some(call => call.name === 'saveCalendarParticipants'));
  editor.back();
  assert.equal(events.at(-1).name, 'cancel');
  canEdit = true;
  await editor.load();
  assert.equal(editor.data.readonly, false);
  assert.equal(editor.data.failed, false);
  assert.equal(editor.data.draft.version, 1);
});

test('calendar scope switching restores separate dates, recurrence, participants and picker state before save', async () => {
  const view = require('../../shared/calendarView');
  const form = { ...view.blank('2026-11-02'), title: 'Series', recurrence: { frequency: 'weekly', interval: 1, weekdays: [1], count: 5 } };
  const detail = { id: 'event', version: 3, occurrenceDate: '2026-11-09', canUpdate: true,
    startAt: '2026-11-10T03:00:00Z', endAt: '2026-11-10T04:00:00Z', form: { ...form, title: 'Moved instance', reminders: [30] },
    seriesForm: form, targets: [{ type: 'self' }], visibility: 'private' };
  const { instance: editor, calls } = mount('components/calendar-editor/calendar-editor.js', async input => {
    if (input.name === 'getCalendarConfiguration') return { status: 'success', timezoneOffset: 480 };
    if (input.name === 'getCalendar') return { status: 'success', items: [detail] };
    return { status: 'success', id: detail.id };
  });
  editor.initialize({ id: detail.id, date: detail.occurrenceDate });
  await editor.load();
  assert.equal(editor.data.draft.startDate, '2026-11-10');
  editor.field({ currentTarget: { dataset: { field: 'title' } }, detail: { value: 'Instance draft' } });
  editor.scope({ detail: { value: '2' } });
  assert.equal(editor.data.draft.title, 'Series');
  assert.equal(editor.data.draft.startDate, '2026-11-02');
  assert.equal(editor.data.endMode, 2);
  editor.frequency({ detail: { value: '1' } });
  editor.targets({ detail: { value: [{ type: 'people', personIds: ['other'] }] } });
  editor.allDay({ detail: { value: true } });
  editor.endMode({ detail: { value: '1' } });
  editor.reminder({ detail: { value: '6' } });
  editor.scope({ detail: { value: '1' } });
  assert.equal(editor.data.draft.title, 'Instance draft');
  assert.equal(editor.data.draft.startDate, '2026-11-10');
  assert.equal(editor.data.draft.allDay, false);
  assert.equal(editor.data.frequencyIndex, 2);
  assert.equal(editor.data.endMode, 2);
  assert.equal(editor.data.reminderIndex, 4);
  assert.equal(editor.data.weekdays[0].selected, true);
  assert.equal(editor.data.draft.targets[0].type, 'self');
  editor.scope({ detail: { value: '2' } });
  assert.equal(editor.data.frequencyIndex, 1);
  assert.equal(editor.data.draft.allDay, true);
  assert.equal(editor.data.endMode, 1);
  assert.equal(editor.data.reminderIndex, 6);
  editor.scope({ detail: { value: '0' } });
  await editor.save();
  const saved = calls.find(call => call.name === 'saveCalendarEvent').data;
  assert.equal(saved.scope, 'instance');
  assert.equal(saved.occurrenceDate, '2026-11-09');
  assert.equal(saved.startDate, '2026-11-10');
  assert.equal(saved.recurrence.frequency, 'weekly');
  assert.equal(saved.recurrence.count, 5);
  assert.deepEqual(Array.from(saved.reminders), [30]);
  editor.dispose();
  assert.equal(editor._scopeDrafts, null);
});

test('安排规则、编辑及详情直达时不闪普通日历，也不为规则和编辑构造日历数据', async () => {
  for (const area of ['management', 'rules', 'edit', 'detail']) {
    let finish;
    const config = new Promise(resolve => { finish = resolve; });
    const { instance: page, calls } = mount('pages/calendar/calendar.js', async ({ name }) =>
      name === 'getCalendarConfiguration' ? config : { status: 'success', items: [] });
    const writes = [];
    const set = page.setData.bind(page);
    page.setData = patch => {
      set(patch);
      if (page.data.activeTab === 'calendar' && !page.data.editorOptions && !page.data.detailOptions) writes.push(patch);
    };
    page.onLoad({ area, id: 'original' });
    const waiting = page.load();
    assert.equal(page.data.days.length, 0);
    assert.equal(writes.length, 0);
    finish({ status: 'success', permissions: { rules: true }, timezoneOffset: 480 });
    await waiting;
    assert.equal(writes.length, 0);
    assert.equal(page.data.loading, false);
    if (area === 'edit') assert.equal(page.data.editorOptions.id, 'original');
    else if (area === 'detail') assert.equal(page.data.detailOptions.id, 'original');
    else {
      assert.equal(page.data.activeTab, 'rules');
      assert.equal(page.data.rulesOptions.id, 'original');
    }
    assert.equal(calls.length, area === 'detail' ? 2 : 1);
  }
});

test('切换日历页签后，即使入口配置迟到也不沿用直达参数', async () => {
  for (const area of ['system', 'management', 'rules']) {
    let release;
    const late = new Promise(resolve => { release = resolve; });
    const config = { status: 'success', timezoneOffset: 480, permissions: { rules: true } };
    let first = true;
    const { instance: page } = mount('pages/calendar/calendar.js', async ({ name }) => {
      if (name === 'getCalendar') return { status: 'success', items: [] };
      if (first) { first = false; return late; }
      return config;
    });
    page.onLoad({ area, id: 'original' });
    const entered = page.load();
    if (area !== 'system') page.system();
    page.switchTab({ currentTarget: { dataset: { tab: 'calendar' } } });
    await new Promise(resolve => setImmediate(resolve));
    release(config);
    await entered;
    assert.equal(page.data.activeTab, 'calendar');
    assert.equal(page.data.listReady, true);
    page.rules();
    assert.equal(page.data.activeTab, 'rules');
    assert.deepEqual(Object.keys(page.data.rulesOptions), []);
    config.permissions.rules = false;
    await page.load();
    assert.equal(page.data.activeTab, 'calendar');
  }
});

test('calendar top tabs stay in one page and preserve the calendar while editing', () => {
  const { instance: page, routes } = mount('pages/calendar/calendar.js');
  page.onLoad({ date: '2026-11-02', mode: 'week' });
  page.data.metadata.permissions = { rules: true };
  page.load = () => {};
  for (const tab of ['rules', 'system', 'calendar']) {
    page.switchTab({ currentTarget: { dataset: { tab } } });
    assert.equal(page.data.activeTab, tab);
  }
  page.create();
  page.switchTab({ currentTarget: { dataset: { tab: 'system' } } });
  assert.equal(page.data.activeTab, 'calendar');
  assert.equal(page.data.editorOptions.date, '2026-11-02');
  page.closeEditor();
  assert.equal(page.data.selected, '2026-11-02');
  assert.equal(page.data.mode, 'week');
  assert.deepEqual(routes, []);
  page.data.metadata.permissions.rules = false;
  page.rules();
  assert.equal(page.data.activeTab, 'calendar');
  page.clear();
  assert.deepEqual(Object.keys(page.data.rulesOptions), []);
});

test('legacy calendar entries replace themselves and retain source and rule copy arguments', () => {
  for (const [name, area] of [['calendarEdit', 'edit'], ['calendarRules', 'rules'], ['calendarSystem', 'system'], ['calendarDetail', 'detail']]) {
    const { instance: page, routes } = mount(`pages/${name}/${name}.js`);
    page.onLoad({ id: 'event', date: '2026-11-02', sourceKind: 'venue_activity', sourceId: 'a+b', copyKind: 'calendar.rules', copyId: 'rule' });
    const query = new URLSearchParams(routes[0].split('?')[1]);
    assert.equal(query.get('area'), area);
    assert.equal(query.get('sourceId'), 'a+b');
    assert.equal(query.get('copyId'), 'rule');
    assert.equal(query.get('date'), '2026-11-02');
  }
});

test('周视图七天共用全天和小时行，重叠日程、末列点击与单日切换保留原数据', async () => {
  const event = (id, date, start, end) => ({
    id, sourceKind: 'manual', occurrenceDate: date, title: id, location: 'Room '.repeat(30),
    startAt: date + 'T' + start + ':00+08:00', endAt: date + 'T' + end + ':00+08:00'
  });
  const items = [
    event('one', '2030-04-01', '09:00', '10:00'),
    event('two', '2030-04-01', '09:30', '11:00'),
    { ...event('all-day', '2030-04-03', '00:00', '23:59'), allDay: true, endAt: '2030-04-04T00:00:00+08:00' },
    event('last', '2030-04-07', '23:00', '23:59')
  ];
  const { instance: page } = mount('pages/calendar/calendar.js', async ({ name }) => name === 'getCalendarConfiguration'
    ? { status: 'success', timezoneOffset: 480, permissions: {} } : { status: 'success', items });
  page.onLoad({ date: '2030-04-01', mode: 'week' });
  await page.load();
  const { days } = page.data;
  assert.equal(days.length, 7);
  assert.ok(days.every(day => day.hours.length === 24));
  assert.equal(days[0].hours[9].items.length, 2);
  assert.ok(days[0].hours[9].items.every(row => row.conflict && row.location === items[0].location));
  assert.equal(days[2].allDayItems[0].id, 'all-day');
  assert.ok(days[2].hours.every(hour => !hour.items.length));
  const last = days[6].hours[23].items[0];
  page.open({ currentTarget: { dataset: { id: last.id, date: last.occurrenceDate } } });
  assert.equal(page.data.detailOptions.id, 'last');
  assert.equal(page.data.detailOptions.date, '2030-04-07');
  page.closeDetail();
  page.data.mode = 'day';
  page.render();
  assert.equal(page.data.days.length, 1);
  assert.deepEqual(page.data.days[0].hours, days[0].hours);

  const base = path.resolve(__dirname, '../../miniprogram/subpackages/workspace/pages/calendar/calendar');
  const markup = fs.readFileSync(base + '.wxml', 'utf8');
  const grid = markup.slice(markup.indexOf('<scroll-view class="calendar-timeline"'), markup.indexOf('</scroll-view>'));
  const { loopFixture } = require('../../scripts/lib/wxmlLoopFixture');
  const layout = loopFixture(grid, 'days', 'day.hours');
  assert.ok(layout.tag('wx:for="{{days}}"').startsWith('<block '), '每天不能再套入各自独立的纵向布局');
  assert.ok(layout.tag('calendar-week-columns-wide').includes("mode === 'week'"));
  assert.ok(layout.tag('calendar-timeline').includes("scroll-x=\"{{mode === 'week'}}\""));
  assert.ok(layout.tag('wx:for="{{hour.items}}"').includes('bindtap="open"'));
  assert.ok(layout.tag('wx:for="{{day.allDayItems}}"').includes('bindtap="open"'));
  const css = fs.readFileSync(base + '.wxss', 'utf8').split('.calendar-week-columns-wide {')[1].split('}')[0];
  assert.match(css, /grid-auto-flow:\s*column/);
  assert.ok(css.includes('grid-template-columns:repeat(7,minmax(0,1fr))'));
  assert.ok(css.includes('grid-template-rows:auto repeat(24,auto)'));
});

test('calendar detail opens in place and editing keeps the selected period', () => {
  const { instance: page, routes } = mount('pages/calendar/calendar.js');
  page.onLoad({ date: '2026-11-02', mode: 'week' });
  page.open({ currentTarget: { dataset: { id: 'event', date: '2026-11-04' } } });
  assert.equal(page.data.detailOptions.managed, false);
  page.editDetail({ detail: { id: 'event', date: '2026-11-04' } });
  assert.equal(page.data.detailOptions, null);
  assert.equal(page.data.editorOptions.id, 'event');
  assert.equal(page.data.selected, '2026-11-02');
  assert.equal(page.data.mode, 'week');
  assert.deepEqual(routes, []);
});

test('calendar viewing scope sends only the selected scope and restores own scope after permission loss', async () => {
  let allowed = true;
  const { instance: page, calls } = mount('pages/calendar/calendar.js', async input => input.name === 'getCalendarConfiguration'
    ? { status: 'success', permissions: { manage: allowed }, timezoneOffset: 480 } : { status: 'success', items: [] });
  page.onLoad({ date: '2026-11-02' });
  await page.load();
  assert.equal(calls.at(-1).data.managed, false);
  page.data.managed = true;
  await page.load();
  assert.equal(calls.at(-1).data.managed, true);
  allowed = false;
  await page.load();
  assert.equal(page.data.managed, false);
  assert.equal(calls.at(-1).data.managed, false);
  const count = calls.length;
  page.setManaged({ detail: { value: '1' } });
  assert.equal(calls.length, count);
});

test('calendar empty results distinguish search and source from the viewing scope', async () => {
  const { instance: page } = mount('pages/calendar/calendar.js', async input => input.name === 'getCalendarConfiguration'
    ? { status: 'success', timezoneOffset: 480, permissions: { manage: true } }
    : { status: 'success', items: [] });
  const noMatch = require('../../shared/locales/zh-CN/home').text.noMatchingResults;
  page.onLoad({ date: '2026-11-02' });
  page.data.managed = true;
  await page.load();
  assert.equal(page.data.emptyText, page.data.copy.empty);
  page.search({ detail: { value: '  Example  ' } });
  assert.equal(page.data.emptyText, noMatch);
  page.search({ detail: { value: '   ' } });
  assert.equal(page.data.emptyText, page.data.copy.empty);
  page.setSource({ detail: { value: 1 } });
  assert.equal(page.data.emptyText, noMatch);
  page.setSource({ detail: { value: 0 } });
  assert.equal(page.data.emptyText, page.data.copy.empty);
  const markup = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/workspace/pages/calendar/calendar.wxml'), 'utf8');
  assert.ok(markup.includes('!visibleItems.length && listReady && !notice && !loading'));
  assert.ok(markup.includes('{{emptyText}}'));
});

test('calendar failed date changes never show the previous date under the new heading', async () => {
  let fail = false;
  const { instance: page } = mount('pages/calendar/calendar.js', async input => {
    if (input.name === 'getCalendarConfiguration') return { status: 'success', timezoneOffset: 480, permissions: {} };
    if (fail) throw new Error('offline');
    return { status: 'success', items: [{ id: 'event', title: 'Meeting', occurrenceDate: '2026-11-02',
      startAt: '2026-11-02T01:00:00Z', endAt: '2026-11-02T02:00:00Z', sourceKind: 'manual' }] };
  });
  page.onLoad({ date: '2026-11-02', mode: 'month' });
  await page.load();
  assert.equal(page.data.visibleItems.length, 1);
  fail = true;
  await page.load();
  assert.equal(page.data.visibleItems.length, 1);
  page.data.selected = '2026-12-02';
  await page.load();
  assert.equal(page.data.visibleItems.length, 0);
  assert.equal(page.data.days.find(day => day.selected).date, '2026-12-02');
  assert.equal(page.data.listReady, false);
  assert.equal(page.data.notice, 'offline');
  page.data.mode = 'list';
  page.render();
  assert.equal(page.data.resultsHeading, '2026-12');
  page.data.mode = 'month';
  page.render();
  assert.equal(page.data.resultsHeading, '2026-12-02');
  page.clear();
  assert.equal(page.data.listReady, false);
});

for (const action of ['cancel','leave']) test('calendar discards the old list only after confirmed '+action,async () => {
  const item = {id:'event',version:1,title:'Meeting',occurrenceDate:'2026-12-30',attending:true,canCancel:true,
    visibility:'organization',startAt:'2026-12-30T01:00:00Z',endAt:'2026-12-30T02:00:00Z',sourceKind:'manual'};
  let acknowledged=false,failRead=false,writes=0;
  const respond=async ({name})=>{
    if(name==='getCalendarConfiguration')return {status:'success',timezoneOffset:480,permissions:{}};
    if(name==='changeCalendarParticipation'){
      writes++;
      if(!acknowledged)throw new Error('offline');
      return {status:'success'};
    }
    if(failRead)throw new Error('offline');
    return {status:'success',items:acknowledged ? [] : [item]};
  };
  const {instance:page}=mount('pages/calendar/calendar.js',respond);
  page.onLoad({date:item.occurrenceDate});
  await page.load();
  const {instance:detail,events}=mount('components/calendar-detail/calendar-detail.js',respond);
  detail.data.detail=item;
  detail.confirm({currentTarget:{dataset:{action}}});
  await detail.execute();
  assert.equal(events.length,0);
  assert.equal(detail.data.notice,'offline');
  assert.equal(page.data.visibleItems.length,1);
  acknowledged=true;failRead=true;
  const pending=detail.execute();
  if(action==='leave')detail.suspend();
  await pending;
  if(action==='leave'){
    assert.equal(events.length,0);
    detail.resume();
  }
  assert.equal(events[0].name,'changed');
  assert.equal(events[0].detail.action,action);
  assert.equal(detail.data.detail,null);
  await page.detailChanged(events[0]);
  page.render();
  assert.equal(page.data.visibleItems.length,0);
  assert.equal(page.data.days.find(day=>day.selected).items.length,0);
  assert.equal(page.data.listReady,false);
  assert.equal(page.data.notice,action==='leave'?page.data.copy.leftReadFailed:page.data.copy.cancelledReadFailed);
  await page.retryRead();
  assert.equal(page.data.notice,action==='leave'?page.data.copy.leftReadFailed:page.data.copy.cancelledReadFailed);
  failRead=false;
  await page.retryRead();
  assert.equal(page.data.listReady,true);
  assert.equal(page.data.visibleItems.length,0);
  assert.equal(page.data.notice,'');
  assert.equal(writes,2);
});

test('calendar saved edit never reuses a stale timeline after the configuration refresh fails',async()=>{
  const item={id:'meeting',occurrenceDate:'2026-12-30',title:'2026',sourceKind:'manual',
    startAt:'2026-12-30T01:00:00Z',endAt:'2026-12-30T02:00:00Z'};
  let fail=false;
  const {instance:page}=mount('pages/calendar/calendar.js',async({name})=>{
    if(fail)throw new Error('offline');
    return name==='getCalendarConfiguration'?{status:'success',timezoneOffset:480}:{status:'success',items:[item]};
  });
  page.onLoad({date:item.occurrenceDate,mode:'week'});
  await page.load();
  assert.equal(page.data.days.find(day=>day.selected).timed.length,1);
  page.editDetail({detail:{id:item.id,date:item.occurrenceDate}});
  fail=true;
  await page.closeEditor({type:'saved'});
  page.search({detail:{value:'2026'}});
  assert.equal(page.data.visibleItems.length,0);
  assert.equal(page.data.days.find(day=>day.selected).timed.length,0);
  assert.equal(page.data.notice,page.data.copy.savedReadFailed);
  fail=false;
  item.title='2026 updated';
  await page.retryRead();
  assert.equal(page.data.visibleItems[0].title,item.title);
});

test('calendar confirmation fixes its target, retains failed action and prevents a second hidden write', async () => {
  let resolve;
  const { instance: detail, calls, events } = mount('components/calendar-detail/calendar-detail.js', () => new Promise(done => { resolve = done; }));
  detail.data.detail = { id: 'event', version: 4, occurrenceDate: '2026-11-04', attending: true, visibility: 'organization' };
  detail.confirm({ currentTarget: { dataset: { action: 'leave' } } });
  detail.data.detail.version = 5;
  detail.scope({ detail: { value: '1' } });
  const first = detail.execute();
  detail.scope({ detail: { value: '2' } });
  detail.cancel();
  detail.suspend();
  detail.resume();
  await detail.execute();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].data.version, 4);
  assert.equal(calls[0].data.scope, 'following');
  assert.equal(detail.data.confirmation, true);
  resolve({ status: 'conflict' });
  await first;
  assert.equal(detail.data.busy, false);
  assert.equal(detail.data.notice, 'conflict');
  assert.equal(detail.data.confirmation, true);
  const second = detail.execute();
  resolve({ status: 'success' });
  await second;
  assert.equal(events.filter(event => event.name === 'changed').length, 1);
  assert.equal(detail.data.confirmation, false);
});

test('日历订阅不混用单次添加的说明，详情页保留原提示', () => {
  const folder = path.resolve(__dirname, '../../miniprogram/subpackages/workspace/components');
  const view = name => fs.readFileSync(path.join(folder, name, name + '.wxml'), 'utf8');
  const system = view('calendar-system');
  assert.ok(system.includes('{{copy.subscriptionHint}}'));
  assert.ok(!system.includes('copy.onceHint'));
  const detail = view('calendar-detail');
  assert.ok(detail.includes('bindtap="addPhone"'));
  assert.ok(detail.includes('{{copy.onceHint}}'));
});

test('subscription write stays locked when hidden and never exposes a late credential', async () => {
  let resolve;
  const response = new Promise(done => { resolve = done; });
  const { instance: panel, calls } = mount('components/calendar-system/calendar-system.js', () => response);
  panel.data.confirmation = true;
  const pending = panel.execute();
  panel.suspend();
  panel.resume();
  await panel.execute();
  assert.equal(calls.length, 1);
  assert.equal(panel.data.busy, true);
  resolve({ status: 'success', url: 'https://example.invalid/private', password: 'fixture' });
  await pending;
  assert.equal(panel.data.busy, false);
  assert.equal(panel.data.subscription, null);
});

test('copied rule entry is consumed once and hidden rule drafts survive', async () => {
  const { instance: panel, events } = mount('components/calendar-rules/calendar-rules.js', async () => ({ status: 'success', canCreate: true,
    rules: [{ id: 'copy', name: 'Rule', audience: [], targets: [], actions: ['assign'], canUpdate: true, canDelete: true }] }));
  panel.initialize({ copyKind: 'calendar.rules', copyId: 'copy' });
  await panel.load();
  assert.equal(panel.data.draft.id, 'copy');
  assert.equal(events.filter(event => event.name === 'entryconsumed').length, 1);
  panel.suspend();
  panel.resume();
  assert.equal(panel.data.draft.id, 'copy');
  panel.closeEditor();
  await panel.load();
  assert.equal(panel.data.draft, null);
  assert.equal(events.filter(event => event.name === 'entryconsumed').length, 1);
});

test('calendar source confirmation cannot cross a suspension, permission refresh or changed targets', async () => {
  let canEdit = true;
  const original = [{ type: 'scope', departmentIds: ['a','b'], workGroupIds: ['ga','gb'], identityCategoryIds: [] }];
  let stored = original;
  const { instance: editor, session, calls, dialogs } = mount('components/calendar-editor/calendar-editor.js', async input => {
    if (input.name === 'getCalendarConfiguration') return { status: 'success', timezoneOffset: 480, natures: [{ id: 'staff', name: 'Staff' }] };
    if (input.name === 'saveCalendarParticipants') stored = JSON.parse(JSON.stringify(input.data.targets));
    return { status: 'success', canEdit, targets: JSON.parse(JSON.stringify(stored)), version: 7 };
  });
  editor.initialize({ sourceKind: 'venue_activity', sourceId: 'activity' });
  const writes = () => calls.filter(input => input.name === 'saveCalendarParticipants');
  const setScope = async () => {
    await editor.load();
    editor.targets({ detail: { value: [{ ...original[0], natureIds: ['staff'] }] } });
  };
  const accept = () => ({ confirm: true });
  session.confirm = accept;
  await setScope();
  const suspended = editor.save();
  editor.suspend();
  editor.resume();
  await suspended;
  assert.equal(writes().length, 0, 'hidden before confirmation');
  await setScope();
  const expired = editor.save();
  session.invalidateRequests();
  await expired;
  assert.equal(writes().length, 0, 'obsolete session');
  await setScope();
  const revoked = editor.save();
  canEdit = false;
  await editor.load();
  await revoked;
  assert.equal(editor.data.readonly, true);
  assert.equal(writes().length, 0, 'permission refreshed');
  canEdit = true;
  await setScope();
  const changed = editor.save();
  editor.targets({ detail: { value: [{ type: 'self' }] } });
  await changed;
  assert.equal(writes().length, 0, 'scope changed');
  await setScope();
  session.confirm = () => ({ confirm: false });
  await editor.save();
  assert.equal(writes().length, 0);
  const final = [{ ...original[0], natureIds: ['staff'], departmentIds: ['b'], workGroupIds: ['gb'] }, { type: 'self' }];
  editor.targets({ detail: { value: final } });
  const count = dialogs.length;
  session.confirm = accept;
  await Promise.all([editor.save(),editor.save()]);
  assert.equal(dialogs.length, count + 1);
  assert.equal(writes().length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(writes()[0].data.targets)), final);
  assert.equal(writes()[0].data.sourceId, 'activity');
  assert.equal(writes()[0].data.version, 7);
  await editor.load();
  assert.deepEqual(editor.data.draft.targets, final);
});

test('calendar all-day round trips only undo an automatic exclusive end date, including after a scope switch', async () => {
  const occurrences = require('../src/core/services/calendarOccurrences');
  const date = '2028-02-29';
  let detail;
  const respond = async ({ name, data }) => {
    if (name === 'getCalendarConfiguration') return { status: 'success', timezoneOffset: 480 };
    if (name === 'getCalendar') return { status: 'success', items: [detail] };
    assert.equal(name, 'saveCalendarEvent');
    assert.equal(Object.hasOwn(data, 'autoEndDate'), false);
    const spec = occurrences.normalizeSpec(data, 480);
    detail = { id: 'event', version: 1, occurrenceDate: data.startDate, canUpdate: true,
      visibility: data.visibility, targets: data.targets, form: occurrences.form(spec),
      startAt: new Date(spec.startAt).toISOString(), endAt: new Date(spec.endAt).toISOString() };
    return { status: 'success', id: detail.id };
  };
  const open = async options => {
    const { instance: editor } = mount('components/calendar-editor/calendar-editor.js', respond);
    editor.initialize(options);
    await editor.load();
    assert.equal(editor.data.failed, false);
    return editor;
  };
  const set = (field, value) => ({ currentTarget: { dataset: { field } }, detail: { value } });
  const toggle = value => ({ detail: { value } });
  const editor = await open({ date });
  editor.field(set('title', 'Test event'));
  for (let index = 0; index < 2; index++) {
    editor.allDay(toggle(true));
    assert.equal(editor.data.draft.endDate, '2028-03-01');
    editor.allDay(toggle(false));
    assert.equal(editor.data.draft.endDate, date);
  }
  await editor.save();
  assert.equal(editor.data.saved, true);
  assert.equal(Date.parse(detail.endAt) - Date.parse(detail.startAt), 3600000);
  const edit = await open({ id: detail.id, date });
  assert.equal(edit.data.draft.endTime, '10:00');
  edit.allDay(toggle(true));
  edit.scope(toggle('2'));
  edit.allDay(toggle(true));
  edit.field(set('endDate', '2028-03-03'));
  edit.scope(toggle('1'));
  edit.allDay(toggle(false));
  assert.equal(edit.data.draft.endDate, date);
  edit.scope(toggle('2'));
  edit.allDay(toggle(false));
  assert.equal(edit.data.draft.endDate, '2028-03-03');
  edit.allDay(toggle(true));
  edit.allDay(toggle(false));
  assert.equal(edit.data.draft.endDate, '2028-03-03');
  await edit.save();
  assert.equal(edit.data.saved, true);
  const again = await open({ id: detail.id, date });
  assert.equal(again.data.draft.endDate, '2028-03-03');
  again.allDay(toggle(true));
  again.allDay(toggle(false));
  assert.equal(again.data.draft.endDate, '2028-03-03');
  again.field(set('endDate', date));
  again.allDay(toggle(true));
  again.field(set('startDate', '2028-12-31'));
  assert.equal(again.data.draft.endDate, '2029-01-01');
  again.allDay(toggle(false));
  assert.equal(again.data.draft.endDate, '2028-12-31');
});
