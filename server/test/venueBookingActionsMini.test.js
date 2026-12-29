'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const toast = require('../../miniprogram/utils/appToast');
const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
const eventBus = require('../../miniprogram/utils/eventBus');
const session = require('../../miniprogram/utils/orgSession');

let definition;
global.Page = page => { definition = page; };
global.Behavior = config => config;
global.wx = {};
require('../../miniprogram/subpackages/venue/pages/venueBooking/venueBooking');

const start = Date.parse('2035-01-15T10:00:00+08:00');
const end = start + 3600000;
const event = id => ({ currentTarget: { dataset: { id } } });
const settle = () => new Promise(resolve => setImmediate(resolve));
const reply = (request, data) => request.success({ statusCode: 200, data });

async function open(t, now = start + 90000) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  const page = { ...definition, data: { ...definition.data, activeTab: 'bookings', venueTabs: { bookings: true, browse: true } },
    _isPageVisible: true, setData(values, done) {
      for (const [key, value] of Object.entries(values)) {
        const row = /^myBookings\[(\d+)\]$/.exec(key);
        if (row) this.data.myBookings[row[1]] = value;
        else this.data[key] = value;
      }
      if (done) done();
    },
    unbindDialogKeyboard() {}, releaseDialogScrollLock() {} };
  const roles = { activeOrgId: 'org', activeRole: 'user', activeContextId: 'role-1' };
  const rows = [
    { id: 'a', status: 'pending', canCancel: true },
    { id: 'b', status: 'approved', canCancel: true, canEnd: true,
      timeStart: new Date(start).toISOString(), timeEnd: new Date(end).toISOString() }
  ];
  const requests = [], events = [], dialogs = [];
  const host = { render(state) { if (state && state.dialog) dialogs.push(state.dialog); } };
  global.getCurrentPages = () => [page];
  global.wx = { getStorageSync: key => roles[key], request(options) {
    const name = options.url.split('/').pop();
    requests.push({ name, options });
    if (name === 'listPendingVenueApprovals') reply(options, { status: 'success', pending: [] });
  } };
  session.consume(page);
  toast.registerInstance(host);
  const record = change => events.push(change);
  eventBus.on('venue:changed', record);
  page._boundVenueChanged = page._onVenueChanged.bind(page);
  eventBus.on('venue:changed', page._boundVenueChanged);
  t.after(() => {
    eventBus.off('venue:changed', record);
    page.onUnload();
    toast.unregisterInstance(host);
    delete global.getCurrentPages;
  });
  const next = name => {
    const item = requests.shift();
    assert.equal(item && item.name, name);
    return item.options;
  };
  const read = () => reply(next('listMyVenueBookings'), { status: 'success', bookings: structuredClone(rows) });
  const answer = async (response = 'confirm') => {
    toast.answerDialog(host, dialogs.at(-1).id, response);
    await settle();
  };
  const loading = page.loadMyBookings();
  read();
  await loading;
  return { page, roles, rows, events, requests, dialogs, answer, next, read };
}

for (const [action, id, method, result] of [
  ['cancelMyBooking', 'a', 'cancelVenueBooking', 'cancelled'],
  ['endMyBooking', 'b', 'endVenueBooking', 'completed']
]) {
  test(action + ' 从弹出确认到回读完成只发一次，列表和详情均更新', async t => {
    const { page, rows, events, requests, dialogs, answer, next, read } = await open(t);
    const repeat = () => { page.cancelMyBooking(event('a')); page.endMyBooking(event('b')); };
    page[action](event(id));
    repeat();
    await answer();
    const write = next(method);
    assert.deepEqual(write.data, { id });
    repeat();
    assert.equal(dialogs.length, 1);
    assert.equal(page.data.myBookingActionPending, true);
    if (id === 'a') rows[0].status = 'cancelled';
    else rows[1].timeEnd = new Date(Date.now()).toISOString();
    reply(write, { status: 'success' });
    await settle();
    repeat();
    assert.equal(dialogs.length, 1);
    assert.equal(events.length, 1);
    assert.equal(events[0].bookingId, id);
    read();
    next('listPendingVenueApprovals');
    await settle();
    assert.equal(page.data.myBookingActionPending, false);
    assert.equal(page.data.myBookings.find(row => row.id === id).displayStatus, result);
    page.viewMyBookingDetail(event(id));
    assert.equal(page.data.bookingDetail.displayStatus, result);
    assert.equal(requests.length, 0);
  });
}

test('取消确认、记录已刷新或任职改变都不写入', async t => {
  const { page, roles, requests, dialogs, answer, read } = await open(t);
  const act = () => page.cancelMyBooking(event('a'));
  act();
  const copy = page.data.localeCopy;
  assert.equal(dialogs.at(-1).title, copy.copy_059dd7bc2c);
  assert.equal(dialogs.at(-1).cancelText, copy.keepBooking);
  assert.equal(dialogs.at(-1).confirmText, copy.copy_059dd7bc2c);
  assert.notEqual(dialogs.at(-1).cancelText, dialogs.at(-1).confirmText);
  await answer('cancel');
  assert.equal(page.data.myBookings[0].displayStatus, 'pending');
  assert.equal(requests.length, 0);
  act();
  const loading = page.loadMyBookings();
  read();
  await loading;
  await answer();
  assert.equal(dialogs.at(-1).content, feedback.referenceChanged);
  await answer();
  act();
  roles.activeContextId = 'role-2';
  await answer();
  assert.equal(requests.length, 0);
  assert.equal(page.data.myBookingActionPending, false);
});

test('明确拒绝后可重试，成功后读取失败只能重试查询', async t => {
  const { page, rows, events, requests, dialogs, answer, next, read } = await open(t);
  const act = () => page.cancelMyBooking(event('a'));
  act();
  await answer();
  reply(next('cancelVenueBooking'), { status: 'invalid_params' });
  await settle();
  assert.equal(dialogs.at(-1).content, feedback.invalidInput);
  assert.equal(events.length, 0);
  await answer();
  act();
  await answer();
  rows[0].status = 'cancelled';
  reply(next('cancelVenueBooking'), { status: 'success' });
  await settle();
  next('listMyVenueBookings').fail({ errMsg: 'request:fail timeout' });
  next('listPendingVenueApprovals');
  await settle();
  assert.equal(page.data.myBookingsLoaded, false);
  assert.ok(page.data.myBookingsError);
  assert.equal(page.data.myBookingActionPending, false);
  await answer();
  const loading = page.loadMyBookings();
  read();
  await loading;
  assert.equal(page.data.myBookings[0].displayStatus, 'cancelled');
  assert.equal(requests.length, 0);
});

test('提前结束超时只核对记录，不能重发或报告成功', async t => {
  const { page, events, requests, dialogs, answer, next, read } = await open(t);
  page.endMyBooking(event('b'));
  await answer();
  next('endVenueBooking').fail({ errMsg: 'request:fail timeout' });
  await settle();
  assert.equal(dialogs.at(-1).title, feedback.unknownTitle);
  read();
  await settle();
  assert.equal(events.length, 0);
  assert.equal(requests.length, 0);
  assert.equal(page.data.myBookingActionPending, false);
});

test('确认后切换任职，旧操作成功也不能发起新身份的查询或通知', async t => {
  const { page, roles, requests, events, answer, next } = await open(t);
  page.cancelMyBooking(event('a'));
  await answer();
  const write = next('cancelVenueBooking');
  roles.activeContextId = 'role-2';
  reply(write, { status: 'success' });
  await settle();
  assert.equal(requests.length, 0);
  assert.equal(events.length, 0);
  assert.equal(page.data.myBookingActionPending, false);
});

test('确认期间另一条借用开始，不误伤当前记录的正常操作', async t => {
  const { page, answer, next, rows, read } = await open(t, start - 5000);
  page.cancelMyBooking(event('a'));
  t.mock.timers.tick(5100);
  assert.equal(page.data.myBookings[1].displayStatus, 'inUse');
  await answer();
  const write = next('cancelVenueBooking');
  assert.equal(write.data.id, 'a');
  rows[0].status = 'cancelled';
  reply(write, { status: 'success' });
  await settle();
  read();
  next('listPendingVenueApprovals');
  await settle();
  assert.equal(page.data.myBookings[0].displayStatus, 'cancelled');
});

for (const leave of ['onHide', 'onUnload']) {
  test(leave + ' 后才确认不发送请求', async t => {
    const { page, requests, answer } = await open(t);
    page.cancelMyBooking(event('a'));
    page[leave]();
    await answer();
    assert.equal(requests.length, 0);
  });

  test(leave + ' 丢弃迟到的写入回执', async t => {
    const { page, events, requests, dialogs, answer, next } = await open(t);
    page.endMyBooking(event('b'));
    await answer();
    const pending = next('endVenueBooking');
    page[leave]();
    reply(pending, { status: 'success' });
    await settle();
    assert.equal(requests.length, 0);
    assert.equal(events.length, 0);
    assert.equal(dialogs.length, 1);
    if (leave === 'onHide') assert.equal(page.data.myBookingActionPending, false);
  });
}

test('跨越开始和结束时刻只更新到时的行和详情，不增加请求', async t => {
  const { page, requests } = await open(t, start - 5000);
  const pending = page.data.myBookings[0];
  page.viewMyBookingDetail(event('b'));
  const check = (status, canCancel, canEnd) => {
    const row = page.data.myBookings[1];
    assert.equal(row.displayStatus, status);
    assert.equal(page.data.bookingDetail.displayStatus, status);
    assert.equal(row._canCancel, canCancel);
    assert.equal(row._canEnd, canEnd);
  };
  check('approved', true, false);
  t.mock.timers.tick(5100);
  check('inUse', false, true);
  t.mock.timers.tick(end - start);
  check('completed', false, false);
  assert.equal(page.data.myBookings[0], pending);
  assert.equal(requests.length, 0);
});

for (const [boundary, action] of [[start, 'cancelMyBooking'], [end, 'endMyBooking']]) {
  test(action + ' 确认期间越过时间边界后不再提交', async t => {
    const { page, requests, dialogs, answer } = await open(t, boundary - 5000);
    page[action](event('b'));
    t.mock.timers.tick(5000);
    await answer();
    assert.equal(dialogs.at(-1).content, feedback.referenceChanged);
    assert.equal(requests.length, 0);
  });
}

test('切换页签时停止计时，切回重新读取，隐藏后不改原列表', async t => {
  const { page, requests, read } = await open(t, start - 5000);
  page._directoryRequested = true;
  page.switchTab({ currentTarget: { dataset: { tab: 'browse' } } });
  t.mock.timers.tick(6000);
  assert.equal(page.data.myBookings[1].displayStatus, 'approved');
  page.switchTab({ currentTarget: { dataset: { tab: 'bookings' } } });
  read();
  await settle();
  assert.equal(page.data.myBookings[1].displayStatus, 'inUse');
  page.onHide();
  t.mock.timers.tick(end - start);
  assert.equal(page.data.myBookings[1].displayStatus, 'inUse');
  assert.equal(requests.length, 0);
});
