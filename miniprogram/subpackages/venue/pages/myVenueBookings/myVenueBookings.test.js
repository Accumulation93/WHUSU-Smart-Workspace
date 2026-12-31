const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const pageJs = fs.readFileSync(path.join(__dirname, 'myVenueBookings.js'), 'utf8');
const pageWxml = fs.readFileSync(path.join(__dirname, 'myVenueBookings.wxml'), 'utf8');
const pageJson = JSON.parse(fs.readFileSync(path.join(__dirname, 'myVenueBookings.json'), 'utf8'));

test('通知参数会在列表加载后自动打开指定借用的统一详情', () => {
  assert.match(pageJs, /query\.bookingId \|\| query\.id/);
  assert.match(pageJs, /this\._openPendingBooking\(bookings\)/);
  assert.match(pageWxml, /<venue-booking-detail booking="\{\{bookingDetail\}\}"><\/venue-booking-detail>/);
  assert.equal(
    pageJson.usingComponents['venue-booking-detail'],
    '/subpackages/venue/components/venueBookingDetail/venueBookingDetail'
  );
});

test('借用卡片可打开详情且取消与结束操作互斥呈现', () => {
  assert.match(pageWxml, /bindtap="openBookingDetail"/);
  assert.match(pageWxml, /wx:if="\{\{item\._canCancel\}\}"[\s\S]*catchtap="cancelBooking"/);
  assert.match(pageWxml, /wx:if="\{\{item\._canEnd\}\}"[\s\S]*catchtap="endBooking"/);
  const { prepareMyBooking } = require('../../utils/venueBookingDetail');
  assert.equal(prepareMyBooking({ status: 'pending', canCancel: false })._canCancel, false);
  assert.equal(prepareMyBooking({ status: 'pending', canCancel: true })._canCancel, true);
  assert.equal(prepareMyBooking({ status: 'approved' })._canCancel, true);
  assert.equal(prepareMyBooking({ status: 'inUse', canEnd: false })._canEnd, false);
  assert.equal(prepareMyBooking({ status: 'inUse', canEnd: true })._canEnd, true);
  assert.equal(prepareMyBooking({ status: 'completed', canEnd: true })._canEnd, false);
  assert.match(pageJs, /name: 'cancelVenueBooking'/);
  assert.match(pageJs, /name: 'endVenueBooking'/);
});

test('两处借用记录操作行与上方信息使用统一间距，平板不另行覆盖', () => {
  for (const [file, row] of [
    ['myVenueBookings.wxss', 'booking-actions'],
    ['../venueBooking/venueBooking.wxss', 'booking-item-foot']
  ]) {
    const styles = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const blocks = styles.matchAll(new RegExp('\\.' + row + '\\s*\\{([^{}]*)\\}', 'g'));
    const margins = Array.from(blocks).flatMap(([, body]) =>
      Array.from(body.matchAll(/\bmargin(?:-top|-block-start|-block)?\s*:\s*([^;]+)/g), match => match[1].trim())
    );
    assert.deepEqual(margins, ['var(--ui-action-gap)'], file);
  }
});

for (const lifecycle of ['onHide', 'onUnload']) {
  test(`${lifecycle} 清理边界定时器与事件监听并丢弃迟到的列表响应`, async t => {
    const originalWx = global.wx;
    global.wx = { getStorageSync: () => undefined };
    t.after(() => {
      if (originalWx === undefined) delete global.wx;
      else global.wx = originalWx;
    });

    const startsAt = Date.parse('2026-11-24T10:00:00+08:00');
    const endsAt = startsAt + 6000;
    const boundary = lifecycle === 'onHide' ? startsAt : endsAt;
    const now = boundary - 3000;
    const scheduled = [];
    const cleared = [];
    const removed = [];
    const pageRequire = createRequire(__filename);
    let resolveBookings;
    let page;

    runInNewContext(pageJs, {
      Page: definition => { page = definition; },
      require(request) {
        if (request === '../../../../utils/api') {
          return {
            callFunction({ name }) {
              assert.equal(name, 'listMyVenueBookings');
              return new Promise(resolve => { resolveBookings = resolve; });
            }
          };
        }
        if (request === '../../../../utils/eventBus') return { off: (...args) => removed.push(args) };
        return pageRequire(request);
      },
      Date: { now: () => now },
      setTimeout(callback, delay) {
        scheduled.push({ callback, delay });
        return scheduled.length;
      },
      clearTimeout(id) { cleared.push(id); }
    });

    const originalBooking = {
      id: 'existing-booking',
      status: 'approved',
      fullTimeStart: new Date(startsAt).toISOString(),
      fullTimeEnd: new Date(endsAt).toISOString()
    };
    page.data.bookings = [originalBooking];
    page.setData = (patch, done) => {
      Object.assign(page.data, patch);
      if (done) done();
    };
    page._isPageVisible = true;
    const listener = page.loadBookings.bind(page);
    page._boundVenueChanged = listener;
    page._scheduleStatusRefresh();
    assert.equal(scheduled.length, 1);
    assert.ok(scheduled[0].delay >= 3000 && scheduled[0].delay < 3100);
    const pending = page.loadBookings();
    assert.equal(page.data.loading, true);

    page[lifecycle]();
    assert.equal(page._isPageVisible, false);
    assert.equal(page._statusRefreshTimer, null);
    assert.deepEqual(cleared, [1]);
    assert.deepEqual(removed, [['venue:changed', listener]]);
    assert.equal(page._boundVenueChanged, null);
    page._scheduleStatusRefresh();
    assert.equal(scheduled.length, 1);

    resolveBookings({ status: 'success', bookings: [] });
    await pending;
    assert.equal(page.data.bookings.length, 1);
    assert.equal(page.data.bookings[0], originalBooking);
  });
}

test('我的借用确认前重新检查权限，成功只回读一次，重试和切岗不重放操作', async t => {
  const originalWx = global.wx;
  let role = 'a';
  global.wx = { getStorageSync: key => key === 'activeContextId' ? role : '' };
  const toast = require('../../../../utils/appToast');
  const dialogs = [];
  const host = { render(state) { if (state && state.dialog) dialogs.push(state.dialog); } };
  toast.registerInstance(host);
  const pageRequire = createRequire(__filename);
  const now = Date.now();
  const rows = [
    { id: 'cancel', status: 'pending' },
    { id: 'end', status: 'approved', timeStart: new Date(now - 60000).toISOString(), timeEnd: new Date(now + 60000).toISOString() }
  ];
  const calls = [];
  let page, write, read = () => ({ status: 'success', bookings: rows });
  runInNewContext(pageJs, {
    Page: definition => { page = definition; }, setTimeout, clearTimeout,
    require(id) {
      if (id !== '../../../../utils/api') return pageRequire(id);
      return { ...pageRequire(id), async callFunction(request) {
        calls.push(request);
        return request.name === 'listMyVenueBookings' ? read() : write(request);
      } };
    }
  });
  page.setData = (patch, done) => { Object.assign(page.data, patch); if (done) done(); };
  t.after(() => {
    page.onUnload();
    toast.unregisterInstance(host);
    if (originalWx === undefined) delete global.wx;
    else global.wx = originalWx;
  });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const answer = async (action = 'confirm') => {
    toast.answerDialog(host, dialogs.at(-1).id, action);
    await flush();
  };
  const run = id => page[id + 'Booking']({ currentTarget: { dataset: { id } } });
  page.onShow();
  await flush();
  assert.equal(page.data.bookings.length, 2);
  run('cancel');
  const { keepBooking } = require('../../../../locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking');
  assert.equal(dialogs.at(-1).title, page.data.localeCopy.copy_059dd7bc2c);
  assert.equal(dialogs.at(-1).cancelText, keepBooking);
  assert.equal(dialogs.at(-1).confirmText, page.data.localeCopy.copy_059dd7bc2c);
  await answer('cancel');
  assert.equal(calls.length, 1);
  assert.equal(page.data.bookings[0].displayStatus, 'pending');
  run('cancel');
  read = () => ({ status: 'success', bookings: [{ ...rows[0], canCancel: false }, rows[1]] });
  await page.loadBookings();
  await answer();
  assert.equal(calls.length, 2);
  assert.equal(dialogs.at(-1).cancel, false);
  await answer();
  read = () => ({ status: 'success', bookings: rows });
  await page.loadBookings();
  for (const id of ['cancel', 'end']) {
    const before = calls.length;
    write = () => ({ status: 'success' });
    read = () => ({ status: 'success', bookings: rows.filter(row => row.id !== id) });
    run(id);
    if (id === 'end') {
      assert.equal(dialogs.at(-1).title, page.data.localeCopy.confirmEndTitle);
      assert.notEqual(dialogs.at(-1).cancelText, keepBooking);
    }
    await answer();
    assert.deepEqual(calls.slice(before).map(item => item.name), [id + 'VenueBooking', 'listMyVenueBookings']);
    assert.equal(calls[before].data.id, id);
    assert.equal(page.data.bookings.length, 1);
    assert.notEqual(page.data.bookings[0].id, id);
    await answer();
    read = () => ({ status: 'success', bookings: rows });
    await page.loadBookings();
  }
  const offset = calls.length;
  read = () => ({ status: 'forbidden' });
  run('cancel');
  await answer();
  assert.equal(page.data.actionPending, false);
  assert.ok(page.data.errorText);
  assert.equal(page.data.bookings.length, 0);
  await answer();
  await answer();
  read = () => ({ status: 'success', bookings: [rows[1]] });
  await page.loadBookings();
  assert.equal(page.data.bookings[0].id, 'end');
  assert.equal(page.data.errorText, '');
  assert.deepEqual(calls.slice(offset).map(item => item.name), ['cancelVenueBooking', 'listMyVenueBookings', 'listMyVenueBookings']);
  read = () => ({ status: 'success', bookings: rows });
  let finish;
  write = () => new Promise(resolve => { finish = resolve; });
  run('end');
  await answer();
  assert.equal(page.data.actionPending, true);
  const count = dialogs.length, sent = calls.length;
  run('end');
  page.onHide();
  assert.equal(page.data.actionPending, false);
  finish({ status: 'success' });
  await flush();
  assert.equal(dialogs.length, count);
  assert.equal(calls.length, sent);
  page.onShow();
  await flush();
  run('end');
  await answer();
  page.onHide();
  page.onShow();
  await flush();
  assert.equal(calls.length, sent + 2);
  assert.equal(page.data.loading, true);
  read = () => ({ status: 'success', bookings: [rows[0]] });
  finish({ status: 'success' });
  await flush();
  assert.deepEqual(calls.slice(sent).map(item => item.name), ['listMyVenueBookings', 'endVenueBooking', 'listMyVenueBookings']);
  assert.equal(page.data.bookings.length, 1);
  assert.equal(page.data.bookings[0].id, 'cancel');
  run('cancel');
  role = 'b';
  await answer();
  assert.equal(calls.length, sent + 3);
});

test('我的借用仅在加载成功后显示空列表，失败可重试并保留通知目标', async t => {
  const originalWx = global.wx;
  global.wx = { getStorageSync: () => undefined };
  t.after(() => {
    if (originalWx === undefined) delete global.wx;
    else global.wx = originalWx;
  });
  const notices = [];
  const requests = [];
  let page;
  runInNewContext(pageJs, {
    Page: definition => { page = definition; },
    require(request) {
      if (request === '../../../../utils/api') return {
        callFunction: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
        showShortToast: message => notices.push(message),
        getErrorText: (error, fallback) => (error && error.message) || fallback
      };
      return require(request);
    }
  });
  page.setData = (patch, done) => { Object.assign(page.data, patch); if (done) done(); };
  page._isPageVisible = true;
  page._pendingBookingId = 'b1';
  const stale = page.loadBookings();
  const active = page.loadBookings();
  requests[1].resolve({ status: 'success' });
  await active;
  assert.equal(page.data.errorText, page.data.localeCopy.copy_e52119b17e);
  assert.equal(page.data.bookingsLoaded, false);
  assert.equal(page._pendingBookingId, 'b1');
  const retry = page.loadBookings();
  requests[2].resolve({ status: 'success', bookings: [{ id: 'b1', status: 'pending' }] });
  await retry;
  requests[0].reject(new Error('stale'));
  await stale;
  assert.deepEqual(notices, [page.data.localeCopy.copy_e52119b17e]);
  assert.equal(page.data.errorText, '');
  assert.equal(page.data.bookingsLoaded, true);
  assert.equal(page.data.bookingDetail.id, 'b1');
  const denied = page.loadBookings();
  requests[3].resolve({ status: 'forbidden', message: 'denied' });
  await denied;
  assert.equal(page.data.errorText, 'denied');
  assert.equal(page.data.bookings.length, 0);
  assert.equal(page.data.bookingDetailVisible, false);
  const empty = page.loadBookings();
  requests[4].resolve({ status: 'success', bookings: [] });
  await empty;
  assert.equal(page.data.bookingsLoaded, true);
  assert.equal(page.data.errorText, '');
  assert.ok(pageWxml.includes('bookingsLoaded && !loading && !bookings.length'));
  assert.ok(pageWxml.includes('bindtap="loadBookings"'));
  assert.ok(pageWxml.includes('wx:if="{{item.venueLocation}}"'));
});

test('场地记录拒绝缺号、重号和串号，借用通知在正确内容呈现后仅回执一次', async t => {
  const originalWx = global.wx;
  global.wx = { getStorageSync: () => undefined };
  t.after(() => {
    if (originalWx === undefined) delete global.wx;
    else global.wx = originalWx;
  });
  const receipt = require('../../../../utils/notificationNavigationReceipt');
  const { EventEmitter } = require('node:events');
  const notices = [];
  let response;
  function fixture(name, channel) {
    const file = path.join(__dirname, '..', name, name + '.js');
    const pageRequire = createRequire(file);
    let page;
    runInNewContext(fs.readFileSync(file, 'utf8'), {
      Page: definition => { page = definition; },
      require(request) {
        if (request === '../../../../utils/api') return {
          callFunction: async () => response,
          showShortToast: message => notices.push(message),
          getErrorText: (error, fallback) => fallback
        };
        if (request === '../../../../utils/navigationBarMetrics') return { getNavigationBarMetrics: () => ({ totalHeight: 0 }) };
        return pageRequire(request);
      }
    });
    page._isPageVisible = true;
    page.getOpenerEventChannel = () => channel;
    page.setData = (patch, done) => { Object.assign(page.data, patch); if (done) done(); };
    return page;
  }
  const booking = { id: 'b1', status: 'pending' };
  const channel = new EventEmitter();
  const mine = fixture('myVenueBookings', channel);
  const history = fixture('venueApprovalHistory');
  const detail = fixture('venueApprovalHistoryDetail');
  const targetUrl = '/subpackages/venue/pages/myVenueBookings/myVenueBookings';
  const received = [];
  receipt.whenOpened({ id: 'n', targetUrl: targetUrl + '?bookingId=b1' }, { eventChannel: channel }, item => received.push(item.id));
  mine.onLoad({ bookingId: 'b1' });
  for (const bad of [[null], [{}], [{ id: ' ' }], [booking, booking]]) {
    response = { status: 'success', bookings: bad, history: bad };
    await mine.loadBookings();
    await history.loadData();
    assert.equal(mine.data.bookingsLoaded, false);
    assert.equal(history.data.historyLoaded, false);
    assert.equal(mine.data.bookings.length + history.data.history.length, 0);
    assert.ok(history.data.errorText && mine.data.errorText);
  }
  detail.onLoad({ id: 'b1' });
  response = { status: 'success', detail: { id: 'other' } };
  await detail.loadDetail();
  assert.equal(detail.data.detail, null);
  assert.ok(detail.data.errorText);
  assert.deepEqual(received, []);
  response = { status: 'success', bookings: [booking], history: [booking], detail: booking };
  await history.loadData();
  await detail.loadDetail();
  await mine.loadBookings();
  assert.equal(history.data.history[0].id, 'b1');
  assert.equal(detail.data.detail.id, 'b1');
  assert.equal(mine.data.bookingDetail.id, 'b1');
  await mine.loadBookings();
  assert.deepEqual(received, ['n']);
  const oldChannel = new EventEmitter();
  const oldPage = fixture('myVenueBookings', oldChannel);
  receipt.whenOpened({ id: 'old', targetUrl }, { eventChannel: oldChannel }, item => received.push(item.id));
  oldPage.onLoad({});
  response = { status: 'success' };
  await oldPage.loadBookings();
  assert.deepEqual(received, ['n']);
  response = { status: 'success', bookings: [] };
  await oldPage.loadBookings();
  assert.deepEqual(received, ['n', 'old']);
  receipt.whenOpened({ id: 'other', targetUrl: '/another' }, {}, item => received.push(item.id));
  assert.deepEqual(received, ['n', 'old', 'other']);
});
