'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const feedback = require('../miniprogram/locales/zh-CN/requestFeedback');
const venue = require('../miniprogram/locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking');
const appToast = require('../miniprogram/utils/appToast');
const session = require('../miniprogram/utils/orgSession');
const dialogs = [];
const requests = [];
const statuses = [];
let nextAnswer;
let keyboardHidden;
let reply;
let definition;
global.Page = page => { definition = page; };
global.Behavior = value => value;
global.wx = {
  getStorageSync: () => '',
  hideKeyboard({ complete }) { keyboardHidden = true; complete(); },
  request(options) {
    requests.push(options);
    reply(options);
  }
};
require('../miniprogram/subpackages/venue/pages/venueBooking/venueBooking');
const bookingPage = definition;
require('../miniprogram/subpackages/main/pages/portal/portal');
const portalPage = definition;
const admin = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminManagementBehavior').methods;
const host = {
  render(state) {
    if (state && state.dialog) {
      const message = state.dialog;
      dialogs.push({ ...message, keyboardHidden });
      keyboardHidden = false;
      appToast.answerDialog(this, message.id, message.cancel ? nextAnswer : 'confirm');
    } else if (state) statuses.push(state);
  }
};
test.beforeEach(() => {
  requests.length = dialogs.length = statuses.length = 0;
  keyboardHidden = false;
  nextAnswer = 'confirm';
  reply = ({ success }) => success({ statusCode: 200, data: { status: 'invalid_params' } });
  appToast.registerInstance(host);
});
test.afterEach(() => appToast.unregisterInstance(host));

function booking() {
  return {
    ...bookingPage,
    data: {
      canSubmitVenueBooking: true, bookingVisible: true, bookingVenueId: 'v1', bookingStartDate: '2099-09-09',
      bookingTimeStart: '11:00', bookingTimeEnd: '12:00', bookingTitle: 'fixture', bookingDesc: '',
      _dayData: { openSlots: [{ timeStart: '08:00', timeEnd: '18:00' }] },
      myBookings: [{ id: 'b1', displayStatus: 'pending' }]
    },
    setData(values) { Object.assign(this.data, values); },
    _emitVenueChanged() {},
    loadPendingCount() {}
  };
}

function expectMessage(title, content) {
  const message = dialogs.at(-1);
  assert.equal(message.cancel, false);
  assert.equal(message.keyboardHidden, true);
  assert.equal(message.title, title);
  assert.equal(message.content, content);
}

test('权限变化提示后不写入，不把输入带进弹框', async () => {
  const page = { data: { canWriteAdmins: true, authorizationEnforced: true, adminForm: { id: 'stale', name: 'private' } } };
  await admin.saveAdmin.call(page);
  expectMessage(feedback.incompleteTitle, feedback.forbidden);
  assert.equal(requests.length, 0);
});

test('借用申请只返回状态码仍提示具体原因，修正后能重提并读取刚写入的记录', async () => {
  const page = booking();
  await page.submitBooking();
  expectMessage(feedback.incompleteTitle, feedback.invalidInput);
  assert.equal(page.data.bookingVisible, true);
  assert.equal(page.data.loading, false);
  assert.equal(requests[0].data.timeStart, '2099-09-09T11:00');
  let stored;
  reply = ({ url, data, success }) => {
    if (url.endsWith('/createVenueBooking')) {
      stored = { ...data, id: 'b2' };
      success({ statusCode: 200, data: { status: 'success', id: stored.id } });
    } else if (url.endsWith('/listMyVenueBookings')) {
      success({ statusCode: 200, data: { status: 'success', bookings: [stored] } });
    }
  };
  page.data.bookingTitle = 'corrected';
  await page.submitBooking();
  assert.equal(page.data.bookingVisible, false);
  assert.equal(statuses.at(-1).state, 'success');
  await page.loadMyBookings();
  assert.equal(page.data.myBookings[0].title, 'corrected');
  assert.equal(requests.length, 3);
});

test('借用超时明确告知结果未知，保留草稿，不显示原始错误，不自动重放', async () => {
  const page = booking();
  reply = ({ fail }) => fail({ errMsg: 'request:fail timeout private' });
  await page.submitBooking();
  expectMessage(feedback.unknownTitle, feedback.writeResultUnknown);
  assert.equal(requests.length, 1);
  assert.equal(page.data.bookingVisible, true);
  assert.equal(page.data.bookingTitle, 'fixture');
});

test('用户取消确认或页面失效，禁止操作和迟到提示', async () => {
  const page = booking();
  nextAnswer = 'cancel';
  await page.cancelMyBooking({ currentTarget: { dataset: { id: 'b1' } } });
  assert.equal(requests.length, 0);
  assert.equal(dialogs.length, 1);
  let pending;
  reply = options => { pending = options; };
  const saving = page.submitBooking();
  session.invalidateRequests(page);
  pending.success({ statusCode: 200, data: { status: 'invalid_params' } });
  await saving;
  assert.equal(dialogs.length, 1);
});

test('取消借用和提前结束即使没有协议消息也明确提示', async () => {
  const page = booking();
  reply = ({ success }) => success({ statusCode: 200, data: { status: 'booking_conflict' } });
  for (const [method, content] of [['cancelMyBooking', venue.copy_301f0250ef], ['endMyBooking', venue.copy_0531ed9e78]]) {
    await page[method]({ currentTarget: { dataset: { id: 'b1' } } });
    await new Promise(resolve => setImmediate(resolve));
    expectMessage(feedback.incompleteTitle, content);
  }
  assert.equal(dialogs.length, 4);
});

test('门户删除未获通过时恢复未读数和通知，重新拉取列表并提示', async () => {
  let reads = 0;
  const page = {
    ...portalPage,
    data: { notificationCount: 1, notifications: [{ id: 'n1', isRead: false, organizationId: 'org' }] },
    setData(values) { Object.assign(this.data, values); },
    loadMessageOverview() { reads++; }
  };
  await page.deleteNotification({ currentTarget: { dataset: { id: 'n1' } } });
  expectMessage(feedback.incompleteTitle, feedback.invalidInput);
  assert.equal(page.data.notificationCount, 1);
  assert.equal(page.data.notifications.length, 1);
  assert.equal(reads, 1);
});

test('借用列表拒绝时保留旧记录，迟到的读取失败不打扰新页面', async () => {
  const page = booking();
  await page.loadMyBookings();
  expectMessage(feedback.incompleteTitle, feedback.readFailed);
  assert.equal(page.data.myBookings[0].id, 'b1');
  assert.equal(page.data.loading, false);
  let pending;
  reply = options => { pending = options; };
  const loading = page.loadMyBookings();
  session.invalidateRequests(page);
  pending.fail({ errMsg: 'request:fail private' });
  await loading;
  assert.equal(dialogs.length, 1);
  await page.cancelMyBooking({ currentTarget: { dataset: { id: 'missing' } } });
  expectMessage(feedback.incompleteTitle, feedback.referenceChanged);
  assert.equal(requests.length, 2);
});

test('旧版场地规则的参考目录只保留读取成功的候选，启用新权限时不发起该预取', async () => {
  const methods = require('../miniprogram/subpackages/venue/pages/venueManage/venueManagementBehavior').methods;
  const page = { ...methods, data: { authorizationEnforced: true }, setData(values) { Object.assign(this.data, values); } };
  await page.loadReferenceData();
  assert.equal(requests.length, 0);
  assert.equal(dialogs.length, 0);
  page.data.authorizationEnforced = false;
  reply = ({ success, url }) => success({ statusCode: 200, data: url.endsWith('/listIdentities')
    ? { status: 'success', identities: [{ id: 'identity' }] } : { status: 'invalid_params' } });
  await page.loadReferenceData();
  expectMessage(feedback.incompleteTitle, feedback.readFailed);
  assert.equal(page.data.allIdentities[0].id, 'identity');
  assert.deepEqual(page.data.allHrPersons, []);
});

test('日程规则失效与拒绝分别提示，保留草稿，修正后保存及重新读取', async () => {
  let component;
  global.Component = definition => { component = definition; };
  require('../miniprogram/subpackages/workspace/components/calendar-rules/calendar-rules');
  delete global.Component;
  const page = { ...component.methods, _visible: true, data: { ...component.data }, setData(values) { Object.assign(this.data, values); } };
  const stale = { currentTarget: { dataset: { id: 'missing' } } };
  page.create();
  expectMessage(feedback.incompleteTitle, feedback.forbidden);
  page.duplicate(stale);
  expectMessage(feedback.incompleteTitle, feedback.referenceChanged);
  assert.equal(requests.length, 0);
  page.data.canCreate = true;
  page.create();
  page.data.draft.name = 'fixture';
  await page.save();
  expectMessage(feedback.incompleteTitle, feedback.invalidInput);
  assert.equal(page.data.draft.name, 'fixture');
  assert.equal(page.data.busy, false);
  let saved;
  reply = ({ url, data, success }) => {
    if (url.endsWith('/saveCalendarRule')) {
      saved = { ...data, id: 'rule', version: 1 };
      success({ statusCode: 200, data: { status: 'success' } });
    } else {
      assert.ok(url.endsWith('/getCalendarRules'));
      success({ statusCode: 200, data: { status: 'success', rules: [saved] } });
    }
  };
  page.data.draft.name = 'revised';
  await page.save();
  assert.equal(page.data.draft, null);
  assert.equal(page.data.rules[0].name, 'revised');
  assert.equal(requests.length, 3);
});
