const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const appToast = require('../../../../utils/appToast');
const navigationCopy = require('../../../../locales/zh-CN/generated/utils/trustedNavigation');
const { callFunction, formatAuditTime, getErrorText, showShortToast, recordMessageRender } = require('../../../../utils/api');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const eventBus = require('../../../../utils/eventBus');
const { describeMessage, messageCategory, messageCounts, messageOverview, shouldPollPortalMessages } = require('../../../../utils/messageFactsView');
const { createMessageRoleLookup } = require('../../../../utils/messageRoleTags');
const messageFactsCopy = require('../../../../locales/zh-CN/messageFacts');
const { formatDisplayTime, formatTimeRange, formatDateOnly, formatAbsoluteDate } = require('../../../../utils/dateTime');
const { createManagementInsights } = require('../../../../utils/managementInsights');
const insightCopy = require('../../../../locales/zh-CN/workspaceInsights');
const orgSession = require('../../../../utils/orgSession');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const adminPermissions = require('../../../../utils/adminPermissions');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const { canOpenAuthorization, canOpenConfigurationCopy, domainAccess, cardMatches } = require('../../../../utils/authorizationEntryView');
const authorizationCopy = require('../../../../locales/zh-CN/authorization');
const authContext = require('../../../../utils/authContext');
const identityCardCopy = require('../../../../locales/zh-CN/identityCard');
const calendarCopy = require('../../../../locales/zh-CN/calendar');
const passwordBindingOffer = require('../../../../utils/passwordBindingOffer');
const deviceMetadataReport = require('../../../../utils/deviceMetadataReport');
const { shouldClearAuthenticationOnPortalExit } = require('../../../../utils/portalExit');
const { activateOrganization } = require('../../../../utils/organizationActivation');
const notificationReceipt = require('../../../../utils/notificationNavigationReceipt');
const { probeStartupSession } = require('../../../../utils/startupSession');
// 启动探测节奏：首次延后起跑躲开未就绪的桥，单次 4 秒；失败后后台再试一次给 6 秒。
const STARTUP_AUTH_FIRST_DELAY_MS = 600;
const STARTUP_AUTH_TIMEOUT_MS = 4000;
const STARTUP_AUTH_RETRY_TIMEOUT_MS = 6000;
// 后台重试很快成功时不要让提示闪一下：提示本身也延后 600ms 才出现。
const STARTUP_AUTH_HINT_DELAY_MS = 600;
const {
  isTrustedRoute,
  navigateToTrustedRoute,
  reLaunchPortalThenNavigate
} = require('../../../../utils/trustedNavigation');
const { portal: copy, home, messageCenter } = require('../../../../locales/zh-CN/main');
const NOTIFICATION_DELETE_WIDTH_PX = 72;
const CATEGORY_LABELS = {
  audit: copy.categoryLabels.audit,
  venue: copy.categoryLabels.venue,
  scoring: copy.categoryLabels.scoring,
  hr: copy.categoryLabels.hr,
  calendar: copy.categoryLabels.calendar,
  system: copy.categoryLabels.system
};

function isPartialBulkResult(result) {
  return !!(result && (
    result.partial
    || (Array.isArray(result.failedOrganizations) && result.failedOrganizations.length)
    || (Array.isArray(result.failures) && result.failures.length)
  ));
}

// 门户两栏并行读取，待办失败不阻止已经成功读取的通知操作。
function notificationActionAllowed(page) {
  if (page._isPageVisible === false) return false;
  const data = page.data;
  let reason;
  if (page._activeOrgSnapshot && !orgSession.isCurrent(page._activeOrgSnapshot)) reason = messageCenter.messages.selectOrganizationOrWorkContext;
  else if (data.notificationError) reason = feedback.readFailed;
  else if (data.notificationPartial) reason = feedback.partialRead;
  else if (data.notificationLoading || data.notificationRefreshing || data.notificationLoadingMore || page._notificationWriting) reason = feedback.busy;
  else return true;
  showShortToast(reason);
  return false;
}

function writeNotification(page, request) {
  return require('../../../../utils/messagePageRequests').writeNotification(
    page, orgSession, request, callFunction, refreshAfterNotificationWrite
  );
}

// 两栏按各自的请求更新，未确认的通知操作不改写另一栏的待办数字。
function updateMessageBoard(page, isNotification, result) {
  const counts = messageCounts(result, isNotification);
  if (isNotification) page._notificationCounts = counts;
  else page._todoCounts = counts;
  return messageOverview(page._todoCounts, page._notificationCounts, messageCenter, copy);
}

function markOverviewFailed(page, isNotification) {
  const prefix = isNotification ? 'notification' : 'todo';
  page['_' + prefix + 'Fingerprint'] = '';
  orgSession.beginRequest(page, isNotification ? 'portalNotificationMore' : 'portalTodoMore');
  const patch = { messagePartial: isNotification ? page.data.todoPartial : page.data.notificationPartial };
  patch.messageBoard = updateMessageBoard(page, isNotification, null);
  patch[prefix + 'Error'] = true;
  patch[prefix + 'Loading'] = false;
  patch[prefix + 'LoadingMore'] = false;
  patch[prefix + 'Partial'] = false;
  patch[prefix + 'NextCursor'] = '';
  if (isNotification) {
    page._notificationTouch = null;
    patch.notificationRefreshing = false;
    if (page.data.notifications.some(item => item._swipeX || item._showDelete)) {
      patch.notifications = page.data.notifications.map(item => Object.assign({}, item, { _swipeX: 0, _showDelete: false }));
    }
  }
  page.setData(patch);
}

// 写请求已结束，再从服务端读取当前消息。读取失败不能把已成功的删除恢复成未删除。
async function refreshAfterNotificationWrite(page) {
  page._notificationFingerprint = '';
  try {
    await page.loadMessageOverview(true, 0, 'notification');
    return !page.data.notificationError && !page.data.notificationPartial;
  } catch (_) {
    return false;
  }
}

async function showNotificationFailure(page, current, previous, error) {
  if (!current()) return;
  page.setData(previous);
  await refreshAfterNotificationWrite(page);
  if (!current()) return;
  if (error && error.status === 'success' && isPartialBulkResult(error)) return showShortToast(messageCenter.messages.partialBulkAction);
  if (error && error.status === 'org_context_required') return;
  const content = error && error.status === 'not_found' ? feedback.resourceUnavailable : getErrorText(error, feedback.writeResultUnknown);
  if (content) appToast.showModal({
    title: content === feedback.writeResultUnknown || content === feedback.writeStillPending ? feedback.unknownTitle : feedback.incompleteTitle,
    content, showCancel: false
  });
}

const PORTAL_CARDS_USER = [
  { key: 'calendar', label: calendarCopy.title, iconName: 'calendar', url: '/subpackages/workspace/pages/calendar/calendar', disabled: false },
  { key: 'identityCard', label: identityCardCopy.title, iconName: 'id-card', url: '/subpackages/org/pages/identityCard/identityCard', disabled: false },
  { key: 'scan', label: copy.cards.scan, iconName: 'scan', url: '', action: 'scan', disabled: false },
  { key: 'messages', label: copy.cards.messages, iconName: 'bell', url: '/subpackages/message/pages/messageCenter/messageCenter', disabled: false },
  { key: 'identitySwitch', label: copy.cards.workContextSwitch, iconName: 'role-switch', url: '/subpackages/org/pages/identitySwitch/identitySwitch', disabled: false },
  { key: 'scoring', label: copy.cards.scoring, iconName: 'grid', url: '/subpackages/workspace/pages/home/home?subApp=scoring', disabled: false },
  { key: 'hr', label: copy.cards.hr, iconName: 'personnel', url: '/subpackages/workspace/pages/home/home?subApp=hr', disabled: false },
  { key: 'audit', label: copy.cards.audit, iconName: 'file', url: '/subpackages/workspace/pages/home/home?subApp=audit', disabled: false },
  { key: 'venue', label: copy.cards.venueBooking, iconName: 'venue', url: '/subpackages/venue/pages/venueBooking/venueBooking', disabled: false }
];

const PORTAL_CARDS_ADMIN = [
  { key: 'calendar', label: calendarCopy.title, iconName: 'calendar', url: '/subpackages/workspace/pages/calendar/calendar', disabled: false },
  { key: 'identityCard', label: identityCardCopy.title, iconName: 'id-card', url: '/subpackages/org/pages/identityCard/identityCard', disabled: false },
  { key: 'scan', label: copy.cards.scan, iconName: 'scan', url: '', action: 'scan', disabled: false },
  { key: 'messages', label: copy.cards.messages, iconName: 'bell', url: '/subpackages/message/pages/messageCenter/messageCenter', disabled: false },
  { key: 'identitySwitch', label: copy.cards.workContextSwitch, iconName: 'role-switch', url: '/subpackages/org/pages/identitySwitch/identitySwitch', disabled: false },
  { key: 'scoring', label: copy.cards.scoring, iconName: 'grid', url: '/subpackages/scoring/pages/admin/admin?subApp=scoring', disabled: false },
  { key: 'hr', label: copy.cards.hr, iconName: 'personnel', url: '/subpackages/scoring/pages/admin/admin?subApp=hr', disabled: false },
  { key: 'system', label: copy.cards.system, iconName: 'settings', url: '/subpackages/scoring/pages/admin/admin?subApp=system', disabled: false },
  { key: 'audit', label: copy.cards.audit, iconName: 'file', url: '/subpackages/scoring/pages/admin/admin?subApp=audit', disabled: false },
  { key: 'venue', label: copy.cards.venueManage, iconName: 'venue', url: '/subpackages/venue/pages/venueManage/venueManage', disabled: false },
  { key: 'permissions', label: copy.cards.permissions, iconName: 'permission-lock', url: '/subpackages/org/pages/authorization/authorization', disabled: false }
];

function unifiedPortalCards(access) {
  return PORTAL_CARDS_USER.concat(PORTAL_CARDS_ADMIN.filter(card => card.key === 'system')).reduce((cards, card) => {
    const permissions = domainAccess(access, card.key);
    if (!permissions.business && !permissions.management) return cards;
    let entry = card;
    if (card.key === 'venue') entry = Object.assign({}, card, { label: copy.cards.venue, searchAliases: [copy.cards.venueBooking, copy.cards.venueManage] });
    if (card.key === 'audit') entry = Object.assign({}, card, { searchAliases: [copy.cards.auditVerification] });
    if (!permissions.business && permissions.management && card.key !== 'system') {
      entry = Object.assign({}, entry, { url: entry.url + (entry.url.includes('?') ? '&' : '?') + 'area=management' });
    }
    cards.push(entry);
    return cards;
  }, []);
}

function getDisplayWorkContext(user, activeRole) {
  if (!user) return copy.workContext.signedOut;
  if (user.accountType === 'super_admin') return copy.workContext.superAdmin;
  if (user.accountType === 'user') return user.assignmentLabel || user.identity || copy.workContext.user;
  if (activeRole === 'admin') {
    return user.adminLevel === 'super_admin' ? copy.workContext.superAdmin : copy.workContext.admin;
  }
  return user.assignmentLabel || user.identity || copy.workContext.unset;
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('clearAppSearch closeMessageSwitchDialog confirmMessageOrganizationSwitch deleteNotification goLogin logout markAllNotificationsRead onCardTap onLoad onNotificationTap onPortalAuthButtonTap onRetryPortalAuth onScanQuickTap onTodoTap openMessageCenter refreshOverview retryMessageOverview retryPortalServices switchAppView'), pageKeyboardBehavior],
  data: {
    performanceCopy: require('../../../../locales/zh-CN/messagePerformance'),
    overviewCopy: { title: insightCopy.admin.title, refresh: insightCopy.admin.refresh,
      loading: insightCopy.admin.loading, retry: insightCopy.admin.retry },
    overview: null,
    todoError: false,
    notificationError: false,
    notificationPartial: false,
    todoPartial: false,
    notificationRefreshing: false,
    copy: copy.view,
    portalCards: [],
    portalServicesReady: false,
    portalServicesError: '',
    portalServicesRetrying: false,
    heroName: '',
    heroWorkContext: '',
    heroInitial: '',
    userDepartment: '',
    userWorkGroup: '',
    hasUser: false,
    isAdminRole: false,
    activeRole: '',
    organizationName: '',
    todoCount: 0,
    todos: [],
    todoLoading: false,
    notificationCount: 0,
    notifications: [],
    notificationLoading: false,
    todoNextCursor: '',
    notificationNextCursor: '',
    todoLoadingMore: false,
    notificationLoadingMore: false,
    messagePartial: false,
    messageBoard: null,
    showMessageSwitchDialog: false,
    switchAcrossOrganizations: false,
    switchRoleTags: [],
    messageSwitchOrganizationName: '',
    messageSwitchTitle: copy.messages.switchOrganizationAndWorkContext,
    messageSwitchLoading: false,

    // 应用服务视图与搜索
    appViewMode: 'grid',        // 宫格或列表
    appSearchKeyword: '',
    filteredPortalCards: [],

    // 启动时确认登录状态：checking 时说明进度，unavailable 时允许重试或主动去登录
    portalAuthState: 'ready',
    portalAuthFrozen: false,

    // 顶栏由 ui-navbar 标准件渲染；标题用带“ - WHUSU智慧工作台”后缀的完整标题。
    navTitle: copy.navigationTitle,
    // 顶栏自绘后 100vh 是整屏高度，页面容器要按顶栏高度补偿，否则底部会多出空白。
    navTopPx: 0
  },

  _pollTimer: null,
  _isPageVisible: true,

  onLoad(options) {
    // 门户使用统一自绘顶栏（ui-navbar），标题由页面提供文案。
    this.applyNavigationMetrics();
    let pendingRoute = String((options && options.next) || '').trim();
    try { pendingRoute = decodeURIComponent(pendingRoute); } catch (_) { pendingRoute = ''; }
    this._pendingTrustedRoute = isTrustedRoute(pendingRoute)
      && pendingRoute.indexOf('/subpackages/main/pages/portal/portal') !== 0
      && pendingRoute.indexOf('/subpackages/main/pages/login/login') !== 0
      ? pendingRoute
      : '';
  },

  // Pad 横竖屏切换后状态栏与胶囊位置会变，页面容器补偿高度必须跟着重算。
  applyNavigationMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationMetrics();
  },

  onShow() {
    this._cardRoutes = null;
    this._isPageVisible = true;
    const activeSession = orgSession.getSnapshot();
    if (!activeSession.token || !activeSession.role) {
      if (this._portalServicesReady) {
        this.resetPortalServices();
        this.setData({ portalServicesReady: false, portalServicesError: '', portalServicesRetrying: false,
          portalCards: [], filteredPortalCards: [] });
      }
      // 默认落地门户：先问一次微信是不是已绑定账号，未绑定才去登录页，
      // 避免每次进来都要先点一次不必要的登录。
      this.runStartupAuthCheck();
      return;
    }
    this.continuePortalShow(activeSession);
  },

  /**
   * 启动确认：已绑定直接建立会话继续进门户；未绑定或冻结去登录页完成绑定/认领；
   * 网络等失败视为“未知”，先给出提示与“去登录”，再在后台自动重试一次。
   * 确认期间不显示任何“正在确认”的中间状态：正常情况下一两秒内自然出结果。
   */
  runStartupAuthCheck() {
    if (this._startupAuthRunning) return;
    this._startupAuthRunning = true;
    const requestId = (this._startupAuthRequestId || 0) + 1;
    this._startupAuthRequestId = requestId;
    const isCurrent = () => this._isPageVisible !== false && this._startupAuthRequestId === requestId;
    probeStartupSession({ delayMs: STARTUP_AUTH_FIRST_DELAY_MS, timeoutMs: STARTUP_AUTH_TIMEOUT_MS })
      .then((probe) => {
        if (!isCurrent()) return;
        if (this.applyStartupAuthProbe(probe)) return;
        // 先让用户可以马上“去登录”，再在后台自动重试一次；用户离开门户则结果作废。
        this._startupAuthRunning = false;
        this._startupAuthHintTimer = setTimeout(() => {
          this._startupAuthHintTimer = null;
          if (!isCurrent()) return;
          this.setData({ portalAuthState: 'unavailable', portalAuthFrozen: false });
        }, STARTUP_AUTH_HINT_DELAY_MS);
        return probeStartupSession({ delayMs: 0, timeoutMs: STARTUP_AUTH_RETRY_TIMEOUT_MS })
          .then((retryProbe) => {
            if (!isCurrent()) return;
            this.applyStartupAuthProbe(retryProbe);
          });
      })
      .catch(() => {
        if (!isCurrent()) return;
        this._startupAuthRunning = false;
        this.setData({ portalAuthState: 'unavailable', portalAuthFrozen: false });
      });
  },

  clearStartupAuthHintTimer() {
    if (!this._startupAuthHintTimer) return;
    clearTimeout(this._startupAuthHintTimer);
    this._startupAuthHintTimer = null;
  },

  /** 返回 true 表示已经落到确定状态；false 表示这次无法判断，需要提示与重试。 */
  applyStartupAuthProbe(probe) {
    const state = probe && probe.state;
    if (state === 'authenticated') {
      this.clearStartupAuthHintTimer();
      authContext.applyAuthenticatedResult(probe.result);
      this._startupAuthRunning = false;
      this.setData({ portalAuthState: 'ready', portalAuthFrozen: false });
      this.continuePortalShow(orgSession.getSnapshot());
      return true;
    }
    if (state === 'unbound') {
      this.clearStartupAuthHintTimer();
      this._startupAuthRunning = false;
      authContext.clearUnifiedAuthentication();
      wx.reLaunch({ url: '/subpackages/main/pages/login/login' });
      return true;
    }
    if (state === 'frozen') {
      this.clearStartupAuthHintTimer();
      this._startupAuthRunning = false;
      this.setData({ portalAuthState: 'unavailable', portalAuthFrozen: true });
      return true;
    }
    return false;
  },

  onRetryPortalAuth() {
    this.runStartupAuthCheck();
  },

  /** 门户左上角返回键：回登录页换账号；保留当前会话，可以返回门户。 */
  // 左上角按钮随登录状态切换：未登录时去登录页（保留当前会话），已登录时退出登录。
  onPortalAuthButtonTap() {
    if (this.data.hasUser) {
      this.logout();
      return;
    }
    this.onBackToLoginTap();
  },

  onBackToLoginTap() {
    navigateToTrustedRoute('/subpackages/main/pages/login/login');
  },

  resetPortalServices() {
    this.clearOverview();
    this._portalServicesReady = false;
    this._portalServicesError = '';
    this._cardRoutes = null;
    this._authorizationEntryAllowed = false;
    this._copyEntryAllowed = false;
    this._modernAccess = null;
  },

  continuePortalShow(activeSession) {
    const organizationState = orgSession.consume(this);
    if (organizationState.changed) {
      this.resetPortalServices();
      this._todoFingerprint = ''; this._notificationFingerprint = '';
      this._todoCounts = null;
      this._notificationCounts = null;
      this._notificationWriting = null;
      this._notificationTouch = null;
      this._refreshNotificationOnShow = false;
      orgSession.invalidateRequests(this);
      this._messageRevision = (this._messageRevision || 0) + 1;
      this.setData({
        organizationName: activeSession.orgName || '',
        messageBoard: null,
        todoCount: 0,
        todos: [],
        notificationCount: 0,
        notifications: [],
        todoNextCursor: '',
        notificationNextCursor: '',
        todoLoading: false,
        notificationLoading: false,
        messagePartial: false,
        todoError: false, notificationError: false,
        todoPartial: false, notificationPartial: false, notificationRefreshing: false,
        todoLoadingMore: false, notificationLoadingMore: false,
        portalServicesRetrying: false,
        appSearchKeyword: ''
      });
    }
    // 视图偏好只有本页写入，返回同一页面时直接沿用。
    if (!this._appViewLoaded) {
      this._appViewLoaded = true;
      const savedView = wx.getStorageSync('appViewMode');
      if (savedView === 'list') this.setData({ appViewMode: savedView });
    }
    const currentUserState = this.refreshCurrentUser();
    const entry = orgSession.beginRequest(this, 'portalAuthorization');
    const access = this.refreshAuthorizationEntry(entry);
    if (!currentUserState.hasUser || currentUserState.isAdminRole && currentUserState.user.identityModel !== 'unified') {
      this.restoreCurrentUser(activeSession);
    }
    if (currentUserState.isAdminRole) {
      // 只合并本次显示同时启动的两项读取。旧版资料恢复后须独立复核。
      const firstRead = currentUserState.user.identityModel === 'unified' ? {
        access, current: () => this._isPageVisible && orgSession.isRequestCurrent(this, entry)
      } : null;
      this.refreshAdminPermissionState(firstRead);
    }
    this.loadOrganizationName();
    if (currentUserState.hasUser) {
      this.retryPendingNotificationReads();
      this.loadMessageOverview();
    }
    this.startPolling();
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && typeof app.refreshTimeConfig === 'function') {
      if (this._timeConfigRefreshTimer) clearTimeout(this._timeConfigRefreshTimer);
      this._timeConfigRefreshTimer = setTimeout(function() { app.refreshTimeConfig(false); }, 500);
    }
    if (!this._boundOnApprovalDone) {
      this._boundOnApprovalDone = this._onApprovalDone.bind(this);
      eventBus.on('approval:done', this._boundOnApprovalDone);
    }
    if (!this._boundOnVenueChanged) {
      this._boundOnVenueChanged = this._onApprovalDone.bind(this);
      eventBus.on('venue:changed', this._boundOnVenueChanged);
    }
    if (!this._boundOnOrgChanged) {
      this._boundOnOrgChanged = this._onOrgChanged.bind(this);
      eventBus.on('org:changed', this._boundOnOrgChanged);
    }
    this.openPendingTrustedRoute();
    passwordBindingOffer.start(this);
    deviceMetadataReport.start(this);
  },

  openPendingTrustedRoute() {
    const targetUrl = this._pendingTrustedRoute;
    if (!targetUrl) return;
    this._pendingTrustedRoute = '';
    const receipt = notificationReceipt.take(targetUrl, orgSession.getSnapshot());
    navigateToTrustedRoute(targetUrl, {
      success: result => notificationReceipt.whenOpened(receipt, result, item => this.confirmNotificationOpened(item))
    });
  },

  onHide() {
    this.clearOverview();
    this._cardRoutes = null;
    deviceMetadataReport.cancel(this);
    this._isPageVisible = false;
    orgSession.invalidateRequests(this);
    this._todoRead = this._notificationRead = null;
    if (this._notificationWriting) {
      this._notificationWriting.interrupted = true;
      this._messageRevision = (this._messageRevision || 0) + 1;
    }
    this._notificationTouch = null;
    passwordBindingOffer.cancel(this);
    if (this._timeConfigRefreshTimer) {
      clearTimeout(this._timeConfigRefreshTimer);
      this._timeConfigRefreshTimer = null;
    }
    this.stopPolling();
    if (this._boundOnApprovalDone) {
      eventBus.off('approval:done', this._boundOnApprovalDone);
      this._boundOnApprovalDone = null;
    }
    if (this._boundOnVenueChanged) {
      eventBus.off('venue:changed', this._boundOnVenueChanged);
      this._boundOnVenueChanged = null;
    }
    if (this._boundOnOrgChanged) {
      eventBus.off('org:changed', this._boundOnOrgChanged);
      this._boundOnOrgChanged = null;
    }
  },

  onUnload() {
    this.clearOverview();
    this._cardRoutes = null;
    deviceMetadataReport.cancel(this);
    this._isPageVisible = false;
    passwordBindingOffer.cancel(this);
    const returningToLogin = shouldClearAuthenticationOnPortalExit(getCurrentPages(), this);
    this.stopPolling();
    if (this._timeConfigRefreshTimer) {
      clearTimeout(this._timeConfigRefreshTimer);
      this._timeConfigRefreshTimer = null;
    }
    if (this._boundOnApprovalDone) {
      eventBus.off('approval:done', this._boundOnApprovalDone);
      this._boundOnApprovalDone = null;
    }
    if (this._boundOnVenueChanged) {
      eventBus.off('venue:changed', this._boundOnVenueChanged);
      this._boundOnVenueChanged = null;
    }
    if (this._boundOnOrgChanged) {
      eventBus.off('org:changed', this._boundOnOrgChanged);
      this._boundOnOrgChanged = null;
    }
    if (returningToLogin) authContext.clearUnifiedAuthentication();
    if (returningToLogin) wx.reLaunch({ url: '/subpackages/main/pages/login/login' });
  },

  refreshCurrentUser({ portalServicesRetrying = this.data.portalServicesRetrying } = {}) {
    const activeSession = orgSession.getSnapshot();
    const activeRole = activeSession.role || '';
    const user = activeRole ? authContext.getRuntimeProfile(activeRole) : null;
    const isAdminRole = activeRole === 'admin' && !!user && (!user.accountType || user.accountType === 'super_admin');
    const modern = user && user.identityModel === 'unified';
    const unavailable = this._portalServicesReady && !this._modernAccess;
    const portalCards = modern || unavailable ? unifiedPortalCards(this._modernAccess)
      : isAdminRole ? adminPermissions.filterPortalCards(PORTAL_CARDS_ADMIN, user) : PORTAL_CARDS_USER.slice();
    if (this._authorizationEntryAllowed && !portalCards.some(card => card.key === 'permissions')) {
      portalCards.push(PORTAL_CARDS_ADMIN.find(card => card.key === 'permissions'));
    }
    if (this._copyEntryAllowed) portalCards.push({ key: 'organizationCopy', label: authorizationCopy.configurationCopy.title,
      iconName: 'org-transfer', url: '/subpackages/org/pages/organizationCopy/organizationCopy', disabled: false });

    this.setData({
      activeRole,
      user: user,
      hasUser: !!user,
      isAdminRole: isAdminRole,
      heroName: user ? (user.name || copy.workContext.welcome) : copy.workContext.welcome,
      heroWorkContext: user ? getDisplayWorkContext(user, activeRole) : copy.appName,
      heroInitial: user && user.name ? user.name.charAt(0) : 'R',
      userDepartment: user ? (user.department || '') : '',
      userWorkGroup: user ? (user.workGroup || '') : '',
      portalServicesReady: !!this._portalServicesReady,
      portalServicesError: this._portalServicesError || '',
      portalServicesRetrying,
      portalCards: this._portalServicesReady ? portalCards : [],
      filteredPortalCards: this._portalServicesReady ? this.filterAppCards(portalCards, this.data.appSearchKeyword) : []
    });
    return { user, activeRole, isAdminRole, hasUser: !!user, portalCards };
  },

  async restoreCurrentUser(expectedSession) {
    try {
      const catalog = await authContext.refreshCatalog();
      if (!this._isPageVisible || !orgSession.isCurrent(expectedSession)) return;
      if (catalog.needsContextSelection) {
        orgSession.invalidateRequests(this);
        this.resetPortalServices();
        this.setData({ user: null, hasUser: false, portalServicesReady: false, portalServicesError: '',
          portalServicesRetrying: false, portalCards: [], filteredPortalCards: [], todos: [], notifications: [] });
        navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
        return;
      }
      const restored = this.refreshCurrentUser();
      if (restored.isAdminRole) await this.refreshAdminPermissionState();
      if (restored.hasUser && this._isPageVisible && orgSession.isCurrent(expectedSession)) {
        this.syncOverview();
        this.retryPendingNotificationReads();
        this.loadMessageOverview();
      }
    } catch (_) {
      // 目录暂时无法读取时保留当前可用的本地资料。
    }
  },

  clearOverview() {
    this._overviewProfile = null;
    if (this._overview) this._overview.clear();
  },

  syncOverview() {
    if (!this._modernAccess || this._portalServicesError || !this.data.hasUser) {
      if (this._overview) this._overview.clear();
      return;
    }
    if (!this._overview) {
      this._overview = createManagementInsights({
        copy: insightCopy, dateOf: formatAbsoluteDate,
        read: (name, data) => callFunction({ name, data }),
        publish: overview => this.setData({ overview })
      });
    }
    this._overview.setScope(this._modernAccess, this._overviewProfile);
  },

  onOverviewChange(event) {
    if (this._overview && this._isPageVisible && orgSession.isCurrent(this._activeOrgSnapshot)) {
      return this._overview.change(event.detail.value);
    }
  },

  refreshOverview() {
    if (this._overview && this._isPageVisible && orgSession.isCurrent(this._activeOrgSnapshot)) {
      return this._overview.refresh();
    }
  },

  async refreshAdminPermissionState(firstRead) {
    const request = orgSession.beginRequest(this, 'portalAdminPermissions');
    try {
      const profile = await adminPermissions.refreshMyPermissions(firstRead);
      if (orgSession.isRequestCurrent(this, request)) {
        this._overviewProfile = profile;
        this.refreshCurrentUser();
        this.syncOverview();
      }
    } catch (error) {
      if (this._isPageVisible && orgSession.isRequestCurrent(this, request)) {
        this._overviewProfile = null;
        this.refreshCurrentUser();
        this.syncOverview();
      }
    }
  },

  retryPortalServices() {
    if (!this._isPageVisible || !this.data.portalServicesError || this.data.portalServicesRetrying) return;
    return this.refreshAuthorizationEntry();
  },

  async refreshAuthorizationEntry(request = orgSession.beginRequest(this, 'portalAuthorization')) {
    if (this.data.portalServicesError) this.setData({ portalServicesRetrying: true });
    let access;
    let denied = false;
    try {
      access = await readCurrentAuthorizationAccess();
    } catch (error) {
      denied = error && (error.statusCode === 403
        || ['authorization_forbidden', 'forbidden', 'permission_denied', 'no_permission'].includes(error.code || error.status));
    }
    if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
    if (access) {
      this._portalServicesError = '';
      this._copyEntryAllowed = canOpenConfigurationCopy(access);
      this._modernAccess = access;
      this._authorizationEntryAllowed = canOpenAuthorization(access);
    } else if (denied) {
      this.resetPortalServices();
    } else {
      // 仅复用同一会话上次成功的导航项。进入业务页面后仍会重新核对权限。
      this._portalServicesError = this._modernAccess ? home.text.portalServicesStale : home.text.portalServicesUnavailable;
    }
    this._portalServicesReady = true;
    this.refreshCurrentUser({ portalServicesRetrying: false });
    this.syncOverview();
    return access;
  },

  loadOrganizationName() {
    const request = orgSession.beginRequest(this, 'portalOrganization');
    // 优先读取用户选择的活跃组织，其次回退 API 获取系统默认组织
    const storedName = orgSession.getSnapshot().orgName || '';
    if (storedName) {
      this.setData({ organizationName: storedName });
      return;
    }
    callFunction({
      name: 'getCurrentOrganization',
      success: (res) => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        const result = res.result || {};
        const org = result.organization;
        const name = org && org.name ? org.name : '';
        this.setData({ organizationName: name });
        if (name) wx.setStorageSync('activeOrgName', name);
      },
      fail: () => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.setData({ organizationName: '' });
      }
    });
  },

  onOrgTap() {
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  onIdentityTap() {
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  _onOrgChanged() {
    this.onShow();
  },

  onCardTap(e) {
    if (this._isPageVisible === false) return;
    const key = e.currentTarget.dataset.key;
    const source = this.data.filteredPortalCards.length ? this.data.filteredPortalCards : this.data.portalCards;
    const card = source.find(function(c) { return c.key === key; });
    if (!card) return;
    if (card.disabled) {
      appToast.showToast({ title: card.disabledReason || copy.messages.retryLater, icon: 'none' });
      return;
    }
    if (card.action === 'scan') {
      this.startScan();
      return;
    }
    // 只合并同一门户实例中尚未完成的同目标点击，返回时丢弃旧回调。
    if (!this._cardRoutes) this._cardRoutes = new Map();
    const routes = this._cardRoutes;
    const url = card.url;
    if (routes.has(url)) return;
    const attempt = {};
    routes.set(url, attempt);
    const release = () => this._cardRoutes === routes && routes.get(url) === attempt && routes.delete(url);
    const fail = () => {
      if (release()) appToast.showToast({ title: navigationCopy.copy_4becb061c6, icon: 'none' });
    };
    try {
      if (navigateToTrustedRoute(url, { success: release, fail }) === false) release();
    } catch (_) { fail(); }
  },

  /** 门户页的“扫一扫”快捷键入口。 */
  onScanQuickTap() {
    this.startScan();
  },

  /** 扫一扫：站内地址直接跳转，其他内容只展示与复制，不自动打开外部地址。 */
  startScan() {
    if (typeof wx.scanCode !== 'function') {
      showShortToast(copy.scanFailed);
      return;
    }
    if (this._scanRunning) return;
    this._scanRunning = true;
    wx.scanCode({
      scanType: ['qrCode', 'barCode', 'wxCode'],
      onlyFromCamera: false,
      success: (result) => {
        this._scanRunning = false;
        if (result && typeof result.path === 'string') {
          const path = '/' + result.path.replace(/^\//, '');
          // 使用当前代码包内导航，保留扫码者的开发版、体验版或正式版。
          if (isTrustedRoute(path)) { navigateToTrustedRoute(path); return; }
        }
        this.handleScanPayload(String((result && result.result) || '').trim());
      },
      fail: (error) => {
        this._scanRunning = false;
        if (/cancel/i.test(String((error && error.errMsg) || ''))) return;
        showShortToast(copy.scanFailed);
      }
    });
  },

  handleScanPayload(raw) {
    if (!raw) return;
    const identityCode = /^https:\/\/accumulation93\.com\/web\/identity-card\/verify\?token=([a-f0-9]{32})$/.exec(raw);
    if (identityCode) {
      navigateToTrustedRoute('/subpackages/org/pages/identityCard/identityCard?token=' + identityCode[1]);
      return;
    }
    if (isTrustedRoute(raw)) {
      navigateToTrustedRoute(raw);
      return;
    }
    const looksExternal = /^https?:\/\//i.test(raw);
    appToast.showModal({
      title: copy.scanResultTitle,
      content: looksExternal ? copy.scanExternalHint + '\n' + raw : raw,
      confirmText: copy.scanCopyAction,
      cancelText: copy.scanCloseAction,
      success: (answer) => {
        if (!answer.confirm) return;
        wx.setClipboardData({ data: raw });
      }
    });
  },

  // ── 应用服务视图与搜索 ──

  switchAppView(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!this.data.filteredPortalCards.length || !['grid', 'list'].includes(mode) || mode === this.data.appViewMode) return;
    wx.setStorageSync('appViewMode', mode);
    this.setData({ appViewMode: mode });
  },

  onAppSearchInput(e) {
    const value = e.detail.value;
    this.setData({ appSearchKeyword: value, filteredPortalCards: this.filterAppCards(this.data.portalCards, value) });
  },

  clearAppSearch() {
    this.setData({ appSearchKeyword: '', filteredPortalCards: this.data.portalCards });
  },

  filterAppCards(cards, value) {
    const keyword = (value || '').trim().toLowerCase();
    return keyword ? cards.filter(card => cardMatches(card, keyword)) : cards;
  },

  // ── 统一消息中心 ──
  formatMessageItems(items, isNotification) {
    const tagsFor = (items || []).some(item => item.contextId) && createMessageRoleLookup(orgSession.getAuthenticatedState());
    return (items || []).map(function(item) {
      const category = messageCategory(item);
      const extra = {
        categoryLabel: Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)
          ? CATEGORY_LABELS[category] : (isNotification ? copy.messages.notification : copy.messages.todo),
        createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus),
        workContextTags: tagsFor ? tagsFor(item) : []
      };
      const interaction = isNotification ? { _showDelete: false, _swipeX: 0 } : {};
      return Object.assign(interaction, item, extra, describeMessage(item, messageFactsCopy, {
        notification: isNotification === true, canOpen: isTrustedRoute(item.targetUrl), formatDateTime: (value, reviewStatus) => formatDisplayTime(value, { reviewStatus }), formatRange: formatTimeRange, formatDate: formatDateOnly
      }));
    });
  },

  onSystemTimezoneChanged() {
    const patch = {};
    if (this.data.todos.length) patch.todos = this.formatMessageItems(this.data.todos, false);
    if (this.data.notifications.length) patch.notifications = this.formatMessageItems(this.data.notifications, true);
    if (patch.todos || patch.notifications) this.setData(patch);
  },

  loadMessageOverview(refresh, remainingUnread, only) {
    const counts = remainingUnread > 0 ? { notificationCount: remainingUnread } : null;
    return require('../../../../utils/messagePageRequests').readPanels(this, orgSession, only, counts, async (isNotification, current, resume) => {
      const prefix = isNotification ? 'notification' : 'todo';
      try {
        const res = await require('../../../../utils/messageQueries').load(isNotification ? 'listNotifications' : 'listTodos',
          { limit: 6, refresh: refresh === true || !!resume });
        if (!current()) return;
        if (res.status !== 'success') throw new Error('message_list_unavailable');
        const fingerprint = JSON.stringify([res.items, res.total, res.unreadCount]);
        const patch = {};
        patch[prefix + 'Loading'] = false;
        patch[prefix + 'Error'] = false;
        patch[prefix + 'Count'] = isNotification ? res.unreadCount || 0 : res.total || 0;
        const partial = isPartialBulkResult(res);
        patch.messageBoard = updateMessageBoard(this, isNotification, res);
        if (partial || this['_' + prefix + 'Fingerprint'] !== fingerprint) {
          orgSession.beginRequest(this, isNotification ? 'portalNotificationMore' : 'portalTodoMore');
          patch[prefix + 'LoadingMore'] = false;
          patch[isNotification ? 'notifications' : 'todos'] = this.formatMessageItems(res.items, isNotification);
          patch[prefix + 'NextCursor'] = res.nextCursor || '';
          this['_' + prefix + 'Fingerprint'] = partial ? '' : fingerprint;
        }
        if (isNotification) {
          patch.notificationRefreshing = false;
          if (partial) this._notificationTouch = null;
        }
        patch[prefix + 'Partial'] = partial;
        patch.messagePartial = partial || (isNotification ? this.data.todoPartial : this.data.notificationPartial);
        const renderStarted = Date.now();
        this.setData(patch, function() {
          if (typeof recordMessageRender === 'function') recordMessageRender('portal.' + prefix, renderStarted, Object.keys(patch).length, null);
        });
      } catch (error) {
        if (current()) markOverviewFailed(this, isNotification);
      }
    });
  },

  async loadMoreTodos() {
    if (this._todoRead || this.data.todoPartial || this.data.todoError || !this.data.todoNextCursor || this.data.todoLoadingMore) return;
    const request = orgSession.beginRequest(this, 'portalTodoMore');
    const revision = this._messageRevision || 0;
    this.setData({ todoLoadingMore: true });
    try {
      const res = await callFunction({ name: 'listTodos', data: { limit: 20, cursor: this.data.todoNextCursor } });
      if (res.status === 'cursor_expired' && orgSession.isRequestCurrent(this, request)) {
        this._todoFingerprint = '';
        this.loadMessageOverview(true, 0, 'todo');
        return;
      }
      if (!orgSession.isRequestCurrent(this, request)
          || revision !== (this._messageRevision || 0)
          || res.status !== 'success') return;
      this.setData({
        todos: this.data.todos.concat(this.formatMessageItems(res.items, false)),
        todoCount: res.total || 0,
        messageBoard: updateMessageBoard(this, false, res),
        todoNextCursor: res.nextCursor || '',
        todoPartial: isPartialBulkResult(res),
        messagePartial: this.data.notificationPartial || isPartialBulkResult(res)
      });
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ todoLoadingMore: false });
    }
  },

  async loadMoreNotifications() {
    if (this._notificationRead || this._notificationWriting || this.data.notificationPartial || this.data.notificationError
        || !this.data.notificationNextCursor || this.data.notificationLoadingMore) return;
    const request = orgSession.beginRequest(this, 'portalNotificationMore');
    const revision = this._messageRevision || 0;
    this.setData({ notificationLoadingMore: true });
    try {
      const res = await callFunction({ name: 'listNotifications', data: { limit: 20, cursor: this.data.notificationNextCursor } });
      if (!orgSession.isRequestCurrent(this, request) || revision !== (this._messageRevision || 0)) return;
      if (res.status !== 'success') return markOverviewFailed(this, true);
      const partial = isPartialBulkResult(res);
      if (partial) this._notificationFingerprint = '';
      this.setData({
        notifications: this.data.notifications.concat(this.formatMessageItems(res.items, true)),
        notificationCount: res.unreadCount || 0,
        messageBoard: updateMessageBoard(this, true, res),
        notificationNextCursor: res.nextCursor || '',
        notificationPartial: partial,
        messagePartial: this.data.todoPartial || partial
      });
    } catch (error) {
      if (this._isPageVisible && orgSession.isRequestCurrent(this, request) && revision === (this._messageRevision || 0)) {
        markOverviewFailed(this, true);
      }
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ notificationLoadingMore: false });
    }
  },

  openMessageCenter(e) {
    const tab = e.currentTarget.dataset.tab === 'notifications' ? 'notifications' : 'todos';
    navigateToTrustedRoute('/subpackages/message/pages/messageCenter/messageCenter?tab=' + tab);
  },

  openMessageBoardItem(e) {
    const board = this.data.messageBoard;
    const tab = e.detail.key;
    if ((tab !== 'todos' && tab !== 'notifications') || !board || !board[tab] || !board[tab].items[0].action) return;
    navigateToTrustedRoute('/subpackages/message/pages/messageCenter/messageCenter?tab=' + tab + '&scope=all');
  },

  async retryPendingNotificationReads() {
    if (await notificationReceipt.retryPendingReads(orgSession, callFunction) && this._isPageVisible) {
      this._messageRevision = (this._messageRevision || 0) + 1;
      this.loadMessageOverview(true, 0, 'notification');
    }
  },

  retryMessageOverview() {
    const only = require('../../../../utils/messagePageRequests').retryPanel(this.data);
    return this.loadMessageOverview(true, 0, only);
  },

  async confirmNotificationOpened(item) {
    const confirmed = await notificationReceipt.confirmRead(item, orgSession, callFunction,
      () => showShortToast(messageCenter.messages.notificationReadUnknown));
    if (!confirmed || !this._isPageVisible) return;
    // 切换工作角色后首批通知可能比详情回执更晚返回，不能让旧未读数覆盖本次确认。
    this._messageRevision = (this._messageRevision || 0) + 1;
    const current = (this.data.notifications || []).find(function(row) {
      return row.id === item.id && row.organizationId === item.organizationId;
    });
    if (this._notificationRead || !current) this.loadMessageOverview(true, 0, 'notification');
    if (current && !current.isRead) {
      const unreadCount = Math.max(0, this.data.notificationCount - 1);
      this.setData({
        notifications: this.data.notifications.map(function(row) {
          return row.id === item.id
            ? Object.assign({}, row, { isRead: true, _showDelete: false })
            : row;
        }),
        notificationCount: unreadCount,
        messageBoard: updateMessageBoard(this, true, this._notificationCounts && { total: this._notificationCounts.total, unreadCount })
      });
    }
  },

  async onTodoTap(e) {
    const id = e.currentTarget.dataset.id;
    const item = (this.data.todos || []).find(function(row) { return row.id === id; });
    if (!item) return;
    if (item.canOpen === false) { appToast.showToast({ title: messageFactsCopy.todoDetailUnavailable, icon: 'none' }); return; }
    const switchKind = this.messageSwitchKind(item);
    if (switchKind === 'organization') {
      this.openMessageSwitchDialog(item, 'todo');
      return;
    }
    if (switchKind === 'context') {
      await this.activateMessageTarget(item, 'todo');
      return;
    }
    navigateToTrustedRoute(item.targetUrl);
  },

  async onNotificationTap(e) {
    if (this._notificationSwiping) return;
    const id = e.currentTarget.dataset.id;
    const current = (this.data.notifications || []).find(function(item) { return item.id === id; });
    if (!current) return;
    if (current.canOpen === false) { appToast.showToast({ title: messageFactsCopy.notificationDetailUnavailable, icon: 'none' }); return; }
    const switchKind = this.messageSwitchKind(current);
    if (switchKind === 'organization') {
      this.openMessageSwitchDialog(current, 'notification');
      return;
    }
    if (switchKind === 'context') {
      await this.activateMessageTarget(current, 'notification');
      return;
    }
    if (id && current && !current.isRead) {
      navigateToTrustedRoute(current.targetUrl, {
        success: result => notificationReceipt.whenOpened(current, result, item => this.confirmNotificationOpened(item))
      });
      return;
    }
    if (current.targetUrl) navigateToTrustedRoute(current.targetUrl);
  },

  messageSwitchKind(item) {
    if (!item) return '';
    if (item.organizationId
      && item.organizationId !== String(orgSession.getSnapshot().orgId || '')) {
      return 'organization';
    }
    const targetContextId = String(item.contextId || '') || authContext.resolveContextId(
      item.identityId,
      item.organizationId
    );
    if (targetContextId) {
      return targetContextId !== orgSession.getSnapshot().contextId
        ? 'context'
        : '';
    }
    if (item.contextId || item.identityId) return 'context';
    return '';
  },

  openMessageSwitchDialog(item, type) {
    this._pendingMessageNavigation = { item: item, type: type };
    const sameOrganization = item.organizationId === String(orgSession.getSnapshot().orgId || '');
    const switchRoleTags = item.contextId && item.workContextName === item.assignmentLabel
      ? createMessageRoleLookup(orgSession.getAuthenticatedState())(item) : [];
    this.setData({
      showMessageSwitchDialog: true,
      switchAcrossOrganizations: !sameOrganization,
      switchRoleTags,
      messageSwitchTitle: sameOrganization ? copy.messages.switchWorkContext : copy.messages.switchOrganizationAndWorkContext,
      messageSwitchOrganizationName: (item.organizationName || copy.messages.targetOrganization)
        + (!switchRoleTags.length && item.workContextName ? ' · ' + item.workContextName : '')
    });
  },

  closeMessageSwitchDialog() {
    if (this.data.messageSwitchLoading) return;
    this._pendingMessageNavigation = null;
    this.setData({
      showMessageSwitchDialog: false,
      switchRoleTags: [],
      messageSwitchOrganizationName: ''
    });
  },

  async activateMessageContext(item) {
    if (item.contextId) return authContext.activateContext(item.contextId);
    if (item.organizationId && item.identityId) {
      return authContext.activateSelection(item.organizationId, item.identityId);
    }
    return activateOrganization(item.organizationId);
  },

  async activateMessageTarget(item, type) {
    try {
      await this.activateMessageContext(item);
      this._activeOrgSnapshot = notificationReceipt.activatedSession(item, orgSession.getSnapshot());
      if (type === 'notification' && !item.isRead) {
        notificationReceipt.stage(item, this._activeOrgSnapshot);
      }
      const launched = reLaunchPortalThenNavigate(item.targetUrl, {
        fail: function() { notificationReceipt.clear(item.id); }
      });
      if (!launched) notificationReceipt.clear(item.id);
    } catch (error) {
      const denied = error && ['org_access_denied', 'context_forbidden', 'not_found'].indexOf(error.status) >= 0;
      showShortToast(denied ? copy.messages.selectWorkContext : copy.messages.switchFailed);
      this.loadMessageOverview();
    }
  },

  async confirmMessageOrganizationSwitch() {
    const pending = this._pendingMessageNavigation;
    if (!pending || this.data.messageSwitchLoading) return;
    this.setData({ messageSwitchLoading: true });
    try {
      await this.activateMessageContext(pending.item);
      this._activeOrgSnapshot = notificationReceipt.activatedSession(pending.item, orgSession.getSnapshot());
      if (pending.type === 'notification' && !pending.item.isRead) {
        notificationReceipt.stage(pending.item, this._activeOrgSnapshot);
      }
      this._pendingMessageNavigation = null;
      this.setData({
        showMessageSwitchDialog: false,
        switchRoleTags: [],
        messageSwitchOrganizationName: '',
        messageSwitchLoading: false
      });
      const launched = reLaunchPortalThenNavigate(pending.item.targetUrl, {
        fail: function() { notificationReceipt.clear(pending.item.id); }
      });
      if (!launched) notificationReceipt.clear(pending.item.id);
    } catch (error) {
      const denied = error && (error.status === 'org_access_denied' || error.status === 'not_found');
      appToast.showToast({ title: denied ? copy.messages.selectOrganization : copy.messages.switchFailed, icon: 'none' });
      this._pendingMessageNavigation = null;
      this.setData({
        showMessageSwitchDialog: false,
        switchRoleTags: [],
        messageSwitchOrganizationName: '',
        messageSwitchLoading: false
      });
      this.loadMessageOverview();
    }
  },

  onNotificationTouchStart(e) {
    if (this.data.notificationError || this.data.notificationPartial) return;
    const touch = e.touches && e.touches[0] ? e.touches[0] : null;
    const id = e.currentTarget.dataset.id;
    const current = (this.data.notifications || []).find(function(item) { return item.id === id; });
    this._notificationTouch = {
      id: id,
      startX: touch ? touch.clientX : 0,
      startY: touch ? touch.clientY : 0,
      baseX: current && current._showDelete ? -NOTIFICATION_DELETE_WIDTH_PX : 0,
      moving: false
    };
  },

  onNotificationTouchMove(e) {
    const touchState = this._notificationTouch || {};
    const touch = e.touches && e.touches[0] ? e.touches[0] : null;
    const id = touchState.id;
    if (!id || !touch) return;

    const dx = touch.clientX - touchState.startX;
    const dy = touch.clientY - touchState.startY;
    if (!touchState.moving && Math.abs(dx) < 8) return;
    if (!touchState.moving && Math.abs(dy) > Math.abs(dx)) return;

    touchState.moving = true;
    this._notificationTouch = touchState;

    const nextX = Math.max(-NOTIFICATION_DELETE_WIDTH_PX, Math.min(0, touchState.baseX + dx));
    const notifications = this.data.notifications.map(function(item) {
      if (item.id !== id) return Object.assign({}, item, { _showDelete: false, _swipeX: 0 });
      return Object.assign({}, item, { _swipeX: nextX, _showDelete: nextX <= -NOTIFICATION_DELETE_WIDTH_PX / 2 });
    });
    this.setData({ notifications: notifications });
  },

  onNotificationTouchEnd(e) {
    const touchState = this._notificationTouch || {};
    const touch = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : null;
    const id = touchState.id || e.currentTarget.dataset.id;
    if (!id || !touchState.moving) return;

    this._notificationSwiping = true;
    const that = this;
    setTimeout(function() { that._notificationSwiping = false; }, 250);

    const current = (this.data.notifications || []).find(function(item) { return item.id === id; }) || {};
    const currentX = typeof current._swipeX === 'number' ? current._swipeX : 0;
    const dx = touch ? (touch.clientX - touchState.startX) : 0;
    const showDelete = currentX <= -NOTIFICATION_DELETE_WIDTH_PX / 2 || dx < -40;
    const notifications = this.data.notifications.map(function(item) {
      return Object.assign({}, item, {
        _showDelete: item.id === id ? showDelete : false,
        _swipeX: item.id === id && showDelete ? -NOTIFICATION_DELETE_WIDTH_PX : 0
      });
    });
    this.setData({ notifications: notifications });
    this._notificationTouch = null;
  },

  async deleteNotification(e) {
    if (!notificationActionAllowed(this)) return;
    const id = e.currentTarget.dataset.id;
    const previous = this.data.notifications;
    const deleted = previous.find(function(item) { return item.id === id; });
    if (!id || !deleted) return showShortToast(feedback.resourceUnavailable);
    const previousCount = this.data.notificationCount;
    const revision = this._messageRevision = (this._messageRevision || 0) + 1;
    const request = orgSession.beginRequest(this, 'deleteNotification');
    const current = () => this._isPageVisible !== false && this._messageRevision === revision && orgSession.isRequestCurrent(this, request);
    const notifications = previous.filter(function(item) { return item.id !== id; });
    this.setData({
      notifications: notifications,
      messageBoard: updateMessageBoard(this, true, null),
      notificationCount: deleted && !deleted.isRead ? Math.max(0, this.data.notificationCount - 1) : this.data.notificationCount
    });
    try {
      const result = await writeNotification(this, {
        name: 'deleteNotification',
        data: { id: id, organizationId: deleted && deleted.organizationId }
      });
      if (!result || result.status !== 'success') {
        return showNotificationFailure(this, current, { notifications: previous, notificationCount: previousCount }, result);
      }
    } catch (error) {
      return showNotificationFailure(this, current, { notifications: previous, notificationCount: previousCount }, error);
    }
    if (!current()) return;
    const loaded = await refreshAfterNotificationWrite(this);
    if (!loaded && current()) {
      appToast.showModal({ title: home.text.completed, content: feedback.readFailed, showCancel: false });
    }
  },

  async markAllNotificationsRead() {
    if (!notificationActionAllowed(this)) return;
    if (!this.data.notificationCount) return showShortToast(feedback.resourceUnavailable);
    const revision = this._messageRevision = (this._messageRevision || 0) + 1;
    const request = orgSession.beginRequest(this, 'markAllNotificationsRead');
    const current = () => this._isPageVisible !== false && this._messageRevision === revision && orgSession.isRequestCurrent(this, request);
    const previous = {
      notifications: this.data.notifications,
      notificationCount: this.data.notificationCount
    };
    const counts = this._notificationCounts;
    this.setData({
      messageBoard: updateMessageBoard(this, true, null),
      notifications: previous.notifications.map(function(item) { return Object.assign({}, item, { isRead: true }); }),
      notificationCount: 0
    });
    let result;
    try {
      result = await writeNotification(this, { name: 'markAllNotificationsRead', data: {} });
      if (!result || result.status !== 'success' || isPartialBulkResult(result)) {
        return showNotificationFailure(this, current, previous, result);
      }
    } catch (error) {
      return showNotificationFailure(this, current, previous, error);
    }
    if (result.unreadCount > 0 && current()) {
      await this.loadMessageOverview(true, result.unreadCount);
      if (current() && (this.data.notificationError || this.data.notificationPartial)) {
        appToast.showModal({ title: home.text.completed, content: feedback.readFailed, showCancel: false });
      }
    } else if (counts && current() && result.unreadCount === 0) {
      this.setData({ messageBoard: updateMessageBoard(this, true, { total: counts.total, unreadCount: 0 }) });
    }
  },

  // 每次重新显示从首档开始，审批事件、主动刷新和重试仍直接读取。
  startPolling() {
    this.stopPolling();
    let tick = 0;
    this._pollTimer = setInterval(() => {
      if (this._isPageVisible && this.data.hasUser && shouldPollPortalMessages(++tick)) {
        this.loadMessageOverview();
      }
    }, 30000);
  },

  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  // ── 审批完成后通过事件总线刷新 ──
  _onApprovalDone: function() {
    if (this._isPageVisible && this.data.hasUser) {
      this.loadMessageOverview();
    }
  },

  goLogin() {
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  noop() {},

  logout() {
    authContext.clearUnifiedAuthentication();
    const pages = getCurrentPages();
    const previousPage = pages.length > 1 ? pages[pages.length - 2] : null;
    if (previousPage && previousPage.route === 'subpackages/main/pages/login/login') {
      wx.navigateBack();
      return;
    }
    wx.reLaunch({ url: '/subpackages/main/pages/login/login' });
  },

});
