const appToast = require('./appToast');
const localeCopy = require('../locales/zh-CN/generated/utils/trustedNavigation');
const LEGACY_ADMIN_ROUTE = '/subpackages/scoring/pages/admin/admin';
const ADMIN_ROUTE = '/subpackages/workspace/pages/admin/admin';
const LEGACY_TARGETS = {
  '/subpackages/org/pages/accountSecurity/accountSecurity': '/subpackages/workspace/pages/home/home?subApp=hr&section=account',
  '/subpackages/org/pages/authManagement/authManagement': ADMIN_ROUTE + '?subApp=hr&tab=hrInfo',
  '/subpackages/org/pages/switch/switch': '/subpackages/org/pages/identitySwitch/identitySwitch',
  '/subpackages/venue/pages/venueBookings/venueBookings': '/subpackages/venue/pages/venueManage/venueManage?tab=bookings'
};
const CALENDAR_AREAS = {
  '/subpackages/workspace/pages/calendarEdit/calendarEdit': 'edit',
  '/subpackages/workspace/pages/calendarDetail/calendarDetail': 'detail',
  '/subpackages/workspace/pages/calendarRules/calendarRules': 'rules',
  '/subpackages/workspace/pages/calendarSystem/calendarSystem': 'system'
};
const TRUSTED_ROUTES = {
  '/subpackages/workspace/pages/calendar/calendar': true,
  '/subpackages/workspace/pages/calendarEdit/calendarEdit': true,
  '/subpackages/workspace/pages/calendarDetail/calendarDetail': true,
  '/subpackages/workspace/pages/calendarRules/calendarRules': true,
  '/subpackages/workspace/pages/calendarSystem/calendarSystem': true,
  '/subpackages/org/pages/identityCard/identityCard': true,
  '/subpackages/main/pages/login/login': true,
  '/subpackages/main/pages/portal/portal': true,
  '/subpackages/message/pages/messageCenter/messageCenter': true,
  '/subpackages/workspace/pages/home/home': true,
  '/subpackages/scoring/pages/score/score': true,
  [LEGACY_ADMIN_ROUTE]: true,
  [ADMIN_ROUTE]: true,
  '/subpackages/scoring/pages/hrImport/hrImport': true,
  '/subpackages/scoring/pages/scorerTasks/scorerTasks': true,
  '/subpackages/audit/pages/mySubmissions/mySubmissions': true,
  '/subpackages/audit/pages/submissionDetail/submissionDetail': true,
  '/subpackages/audit/pages/pendingApprovals/pendingApprovals': true,
  '/subpackages/audit/pages/myApprovalHistory/myApprovalHistory': true,
  '/subpackages/audit/pages/signatureManager/signatureManager': true,
  '/subpackages/audit/pages/signing/signing': true,
  '/subpackages/audit/pages/verification/verification': true,
  '/subpackages/audit/pages/verificationReport/verificationReport': true,
  '/subpackages/venue/pages/venueManage/venueManage': true,
  '/subpackages/venue/pages/venueBookings/venueBookings': true,
  '/subpackages/venue/pages/venueBooking/venueBooking': true,
  '/subpackages/venue/pages/myVenueBookings/myVenueBookings': true,
  '/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals': true,
  '/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory': true,
  '/subpackages/venue/pages/venueApprovalHistoryDetail/venueApprovalHistoryDetail': true,
  '/subpackages/org/pages/switch/switch': true,
  '/subpackages/org/pages/adminPermissions/adminPermissions': true,
  '/subpackages/org/pages/authorization/authorization': true,
  '/subpackages/org/pages/organizationCopy/organizationCopy': true,
  '/subpackages/org/pages/assignmentNatures/assignmentNatures': true,
  '/subpackages/org/pages/authorizationEditor/authorizationEditor': true,
  '/subpackages/org/pages/authorizationChanges/authorizationChanges': true,
  '/subpackages/org/pages/identitySwitch/identitySwitch': true,
  '/subpackages/org/pages/accountSecurity/accountSecurity': true,
  '/subpackages/org/pages/authManagement/authManagement': true
};
const NAVIGATION_TIMEOUT_MS = 12000;

function isTrustedRoute(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url || url.length > 1024 || /[\u0000-\u001f\\#]/.test(url)) return false;
  let decoded = url;
  try { decoded = decodeURIComponent(url); } catch (_) { return false; }
  if (decoded.indexOf('..') >= 0 || decoded.indexOf('\\') >= 0 || decoded.indexOf('://') >= 0) return false;
  const queryIndex = url.indexOf('?');
  const pathname = queryIndex >= 0 ? url.slice(0, queryIndex) : url;
  const query = queryIndex >= 0 ? url.slice(queryIndex + 1) : '';
  return TRUSTED_ROUTES[pathname] === true && (!query || /^[A-Za-z0-9_.~%=&+-]+$/.test(query));
}

function currentRouteUrl(url) {
  const [pathname, query] = url.split('?');
  if (pathname === LEGACY_ADMIN_ROUTE) return ADMIN_ROUTE + url.slice(pathname.length);
  if (LEGACY_TARGETS[pathname]) return LEGACY_TARGETS[pathname];
  const area = CALENDAR_AREAS[pathname];
  if (!area) return url;
  // 仅在真正打开页面时转换，保留原通知地址用于回执匹配。字段与旧中转页一致。
  const fields = ['id', 'date', 'selected', 'mode', 'sourceKind', 'sourceId', 'copyKind', 'copyId'];
  if (area === 'detail') fields.push('managed');
  const values = Object.create(null);
  for (const pair of (query || '').split('&')) {
    const separator = pair.indexOf('=');
    if (separator > 0) values[pair.slice(0, separator)] = pair.slice(separator + 1);
  }
  const parts = ['area=' + area];
  for (const field of fields) {
    if (values[field]) parts.push(field + '=' + values[field]);
  }
  return '/subpackages/workspace/pages/calendar/calendar?' + parts.join('&');
}

function isCurrentRoute(url) {
  if (typeof getCurrentPages !== 'function') return false;
  const pages = getCurrentPages();
  const current = pages && pages[pages.length - 1];
  return !!current && current.route === currentRouteUrl(String(url || '')).split('?')[0].replace(/^\//, '');
}

function navigateToTrustedRoute(rawUrl, handlers) {
  const url = String(rawUrl || '').trim();
  const callbacks = handlers || {};
  if (!isTrustedRoute(url)) {
    appToast.showToast({ title: localeCopy.copy_9aad91c741, icon: 'none' });
    return false;
  }
  let finished = false;
  let timer = null;
  const clearTimer = function() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
  };
  const finishSuccess = function(result) {
    if (finished) return;
    finished = true;
    clearTimer();
    if (typeof callbacks.success === 'function') callbacks.success(result);
  };
  const finishFailure = function(error) {
    if (finished) return;
    finished = true;
    clearTimer();
    if (typeof callbacks.fail === 'function') callbacks.fail(error);
    else appToast.showToast({ title: localeCopy.copy_4becb061c6, icon: 'none' });
  };
  // 旧版鸿蒙运行时加载分包可能较慢。超时只解除调用方忙碌状态并提示，
  // 不再发起 redirectTo/reLaunch；多种导航同时竞争会中断原本仍在加载的分包。
  timer = setTimeout(function() {
    if (isCurrentRoute(url)) {
      finishSuccess({ errMsg: 'navigateTo:ok route active' });
      return;
    }
    finishFailure({ errMsg: 'navigateTo:fail timeout' });
  }, NAVIGATION_TIMEOUT_MS);
  if (typeof wx.navigateTo !== 'function') {
    finishFailure({ errMsg: 'navigateTo:fail unavailable' });
    return false;
  }
  wx.navigateTo({
    url: currentRouteUrl(url),
    success: finishSuccess,
    fail: finishFailure
  });
  return true;
}

function reLaunchTrustedRoute(rawUrl, handlers) {
  const url = String(rawUrl || '').trim();
  const callbacks = handlers || {};
  if (!isTrustedRoute(url)) {
    appToast.showToast({ title: localeCopy.copy_9aad91c741, icon: 'none' });
    return false;
  }
  if (typeof wx.reLaunch !== 'function') {
    if (typeof callbacks.fail === 'function') callbacks.fail({ errMsg: 'reLaunch:fail unavailable' });
    else appToast.showToast({ title: localeCopy.copy_4becb061c6, icon: 'none' });
    return false;
  }
  wx.reLaunch({
    url: currentRouteUrl(url),
    success: callbacks.success,
    fail: callbacks.fail || function() {
      appToast.showToast({ title: localeCopy.copy_4becb061c6, icon: 'none' });
    }
  });
  return true;
}

function reLaunchPortalThenNavigate(rawUrl, handlers) {
  const targetUrl = String(rawUrl || '').trim();
  const callbacks = handlers || {};
  if (!isTrustedRoute(targetUrl)) {
    appToast.showToast({ title: localeCopy.copy_9aad91c741, icon: 'none' });
    return false;
  }
  const portalUrl = '/subpackages/main/pages/portal/portal?next=' + encodeURIComponent(targetUrl);
  return reLaunchTrustedRoute(portalUrl, callbacks);
}

module.exports = {
  isTrustedRoute,
  navigateToTrustedRoute,
  reLaunchTrustedRoute,
  reLaunchPortalThenNavigate,
  isCurrentRoute
};
