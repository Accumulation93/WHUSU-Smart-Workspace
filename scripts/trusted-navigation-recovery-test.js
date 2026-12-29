const assert = require('assert');

const toasts = [];
const redirects = [];
const relaunches = [];
let navigateMode = 'success';

global.getCurrentPages = function() {
  return [{ route: 'subpackages/main/pages/login/login' }, { route: 'subpackages/main/pages/portal/portal' }];
};

global.wx = {
  navigateTo(options) {
    if (navigateMode === 'success') {
      options.success({ errMsg: 'navigateTo:ok' });
      return;
    }
    if (navigateMode === 'silent') return;
    options.fail({ errMsg: navigateMode === 'timeout' ? 'navigateTo:fail timeout' : 'navigateTo:fail page not found' });
  },
  redirectTo(options) {
    redirects.push(options.url);
    if (redirectMode === 'success') options.success({ errMsg: 'redirectTo:ok' });
    else options.fail({ errMsg: 'redirectTo:fail' });
  },
  reLaunch(options) {
    relaunches.push(options.url);
    if (typeof options.success === 'function') options.success({ errMsg: 'reLaunch:ok' });
  },
  showToast(options) {
    toasts.push(options || {});
  }
};

require('../miniprogram/utils/appToast').showToast = global.wx.showToast;
const { navigateToTrustedRoute, reLaunchTrustedRoute, reLaunchPortalThenNavigate, isCurrentRoute } = require('../miniprogram/utils/trustedNavigation');

let successCount = 0;
navigateToTrustedRoute('/subpackages/main/pages/portal/portal', {
  success() { successCount += 1; }
});
assert.deepStrictEqual(redirects, [], '正常导航不得启动第二种跳转');
assert.strictEqual(successCount, 1, '正常导航必须按成功处理');
assert.strictEqual(toasts.length, 0, '正常导航不得误报页面打开失败');

navigateMode = 'failure';
navigateToTrustedRoute('/subpackages/message/pages/messageCenter/messageCenter');
assert.deepStrictEqual(redirects, [], '分包失败时不得用 redirectTo 竞争原导航');
assert.deepStrictEqual(relaunches, [], '分包失败时不得用 reLaunch 破坏页面栈');
assert.strictEqual(toasts.length, 1, '明确失败时必须释放状态并提示');

navigateMode = 'success';
navigateToTrustedRoute('/subpackages/message/pages/messageCenter/messageCenter');
assert.strictEqual(successCount, 1, '未提供回调的正常导航不得产生额外副作用');

const nativeSetTimeout = global.setTimeout;
const nativeClearTimeout = global.clearTimeout;
let navigationTimeout = null;
global.setTimeout = function(callback) {
  navigationTimeout = callback;
  return 101;
};
global.clearTimeout = function() {};
navigateMode = 'silent';
navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
assert.strictEqual(typeof navigationTimeout, 'function', '跳转无回调时必须注册独立超时');
navigationTimeout();
assert.deepStrictEqual(redirects, [], '跳转回调丢失时也不得发起第二种导航');
assert.deepStrictEqual(relaunches, [], '跳转回调丢失时不得重建整个页面栈');
assert.strictEqual(toasts.length, 2, '超时必须释放状态并提示用户重试');
global.setTimeout = nativeSetTimeout;
global.clearTimeout = nativeClearTimeout;

reLaunchTrustedRoute('/subpackages/scoring/pages/admin/admin?subApp=scoring');
assert.deepStrictEqual(
  relaunches,
  ['/subpackages/workspace/pages/admin/admin?subApp=scoring'],
  '切换角色后的可信目标必须使用单次 reLaunch 重建页面栈'
);
const oldNoticeTarget = '/subpackages/scoring/pages/admin/admin?subApp=hr&tab=hrInfo';
reLaunchPortalThenNavigate(oldNoticeTarget);
assert.equal(decodeURIComponent(relaunches.at(-1).split('?next=')[1]), oldNoticeTarget,
  '门户读取通知回执时必须看到原始地址');
let actualTarget;
wx.navigateTo = request => { actualTarget = request.url; request.success({}); };
navigateToTrustedRoute(oldNoticeTarget);
assert.equal(actualTarget, '/subpackages/workspace/pages/admin/admin?subApp=hr&tab=hrInfo');

const calendarRoute = '/subpackages/workspace/pages/calendar/calendar';
for (const [name, area] of [['calendarEdit', 'edit'], ['calendarDetail', 'detail'], ['calendarRules', 'rules'], ['calendarSystem', 'system']]) {
  const original = '/subpackages/workspace/pages/' + name + '/' + name
    + '?sourceKind=venue_booking&sourceId=a%2Bb&id=meeting&date=2026-11-20&mode=week&selected=2026-11-21'
    + '&copyKind=calendar.rules&copyId=rule&area=ignored&next=unused&managed=1';
  const expected = calendarRoute + '?area=' + area
    + '&id=meeting&date=2026-11-20&selected=2026-11-21&mode=week&sourceKind=venue_booking&sourceId=a%2Bb'
    + '&copyKind=calendar.rules&copyId=rule' + (area === 'detail' ? '&managed=1' : '');
  navigateToTrustedRoute(original);
  assert.equal(actualTarget, expected);
  reLaunchTrustedRoute(original);
  assert.equal(relaunches.at(-1), expected);
  reLaunchPortalThenNavigate(original);
  assert.equal(decodeURIComponent(relaunches.at(-1).split('?next=')[1]), original);
  const pages = global.getCurrentPages;
  global.getCurrentPages = () => [{ route: calendarRoute.slice(1) }];
  assert.equal(isCurrentRoute(original), true);
  global.getCurrentPages = pages;
}
for (const [original, destination] of [
  ['org/pages/accountSecurity/accountSecurity', 'workspace/pages/home/home?subApp=hr&section=account'],
  ['org/pages/authManagement/authManagement', 'workspace/pages/admin/admin?subApp=hr&tab=hrInfo'],
  ['org/pages/switch/switch', 'org/pages/identitySwitch/identitySwitch'],
  ['venue/pages/venueBookings/venueBookings', 'venue/pages/venueManage/venueManage?tab=bookings']
]) {
  navigateToTrustedRoute('/subpackages/' + original + '?tab=other&next=unused');
  assert.equal(actualTarget, '/subpackages/' + destination);
}
const currentCalendar = calendarRoute + '?area=detail&id=a%2Bb';
navigateToTrustedRoute(currentCalendar);
assert.equal(actualTarget, currentCalendar);
const priorNotices = toasts.length;
for (const url of ['/subpackages/workspace/pages/calendarEdit/other', calendarRoute + '?area=%',
  '/subpackages/workspace/pages/calendarRules/calendarRules?id=..', calendarRoute + '?id=untrusted%3A%2F%2Fpath']) {
  assert.strictEqual(navigateToTrustedRoute(url), false);
  assert.equal(actualTarget, currentCalendar);
}
assert.equal(toasts.length, priorNotices + 4);
assert.deepStrictEqual(redirects, []);

let participants;
global.Component = definition => { participants = definition; };
require('../miniprogram/subpackages/venue/components/calendarParticipants/calendarParticipants');
delete global.Component;
const source = { data: { result: { canEdit: false } }, properties: { sourceKind: 'venue_activity', sourceId: 'a+b' } };
participants.methods.edit.call(source);
assert.equal(actualTarget, currentCalendar);
source.data.result.canEdit = true;
participants.methods.edit.call(source);
assert.equal(actualTarget, calendarRoute + '?area=edit&sourceKind=venue_activity&sourceId=a%2Bb');

let legacyPage;
global.Page = definition => { legacyPage = definition; };
const redirectAttempts = [];
wx.redirectTo = request => { redirectAttempts.push(request); };
wx.setNavigationBarTitle = () => {};
require('../miniprogram/subpackages/scoring/pages/admin/admin');
legacyPage.setData = patch => Object.assign(legacyPage.data, patch);
legacyPage.onLoad({ subApp: 'hr', tab: 'hrInfo', hrId: 'hr-1', copyId: 'copy-2', copyKind: 'hr.directoryRules', next: '/untrusted' });
assert.equal(redirectAttempts[0].url,
  '/subpackages/workspace/pages/admin/admin?subApp=hr&tab=hrInfo&hrId=hr-1&copyId=copy-2&copyKind=hr.directoryRules');
redirectAttempts[0].fail();
assert.strictEqual(legacyPage.data.failed, true);
legacyPage.openManagement();
assert.strictEqual(legacyPage.data.failed, false);
assert.strictEqual(redirectAttempts[1].url, redirectAttempts[0].url);

require('../miniprogram/subpackages/venue/pages/venueBookings/venueBookings');
legacyPage.setData = patch => Object.assign(legacyPage.data, patch);
const venueTarget = '/subpackages/venue/pages/venueManage/venueManage?tab=bookings';
const firstAttempt = redirectAttempts.length;
let pendingTimer;
const timers = new Set();
global.setTimeout = callback => { timers.add(callback); pendingTimer = callback; return callback; };
global.clearTimeout = callback => timers.delete(callback);
try {
  legacyPage.onLoad({ tab: 'purposes', next: '/untrusted' });
  legacyPage.openManagement();
  assert.strictEqual(redirectAttempts.length, firstAttempt + 1);
  const failed = redirectAttempts[firstAttempt];
  assert.strictEqual(failed.url, venueTarget);
  failed.fail();
  assert.strictEqual(legacyPage.data.failed, true);
  assert.strictEqual(toasts.at(-1).title, legacyPage.data.failure);
  assert.strictEqual(timers.size, 0);
  legacyPage.openManagement();
  failed.fail();
  assert.strictEqual(legacyPage.data.failed, false);
  pendingTimer();
  assert.strictEqual(legacyPage.data.failed, true);
  assert.strictEqual(redirectAttempts.length, firstAttempt + 2, '超时不自动重试');
  legacyPage.openManagement();
  assert.strictEqual(redirectAttempts.at(-1).url, venueTarget);
  const seen = toasts.length;
  if (legacyPage.onHide) legacyPage.onHide();
  pendingTimer();
  assert.equal(legacyPage.data.failed, true);
  assert.equal(toasts.length, seen, '场地旧入口隐藏时不能向其他页面提示');
  legacyPage.onShow();
  legacyPage.onShow();
  assert.equal(toasts.length, seen + 1, '回到原入口只提示一次');
  legacyPage.openManagement();
  assert.equal(redirectAttempts.length, firstAttempt + 4);
  legacyPage.onUnload();
  redirectAttempts.at(-1).fail();
  assert.strictEqual(legacyPage.data.failed, false);
  assert.strictEqual(timers.size, 0);
} finally {
  global.setTimeout = nativeSetTimeout;
  global.clearTimeout = nativeClearTimeout;
}

console.log('小程序页面单航道跳转兼容测试通过');
