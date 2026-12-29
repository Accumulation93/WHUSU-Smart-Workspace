const appToast = require('../../../../utils/appToast');
const { callFunction, getErrorText, formatAuditTime, showShortToast, recordMessageRender } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const messageScope = require('../../../../utils/messageScope');
const { describeMessage, messageCategory } = require('../../../../utils/messageFactsView');
const { createMessageRoleLookup } = require('../../../../utils/messageRoleTags');
const messageFactsCopy = require('../../../../locales/zh-CN/messageFacts');
const { formatDisplayTime, formatTimeRange, formatDateOnly } = require('../../../../utils/dateTime');
const { activateOrganization } = require('../../../../utils/organizationActivation');
const authContext = require('../../../../utils/authContext');
const notificationReceipt = require('../../../../utils/notificationNavigationReceipt');
const {
  isTrustedRoute,
  navigateToTrustedRoute,
  reLaunchPortalThenNavigate
} = require('../../../../utils/trustedNavigation');
const { messageCenter: copy, home, portal } = require('../../../../locales/zh-CN/main');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

const CATEGORY_LABELS = copy.categoryLabels;

function isPartialBulkResult(result) {
  return !!(result && (
    result.partial
    || (Array.isArray(result.failedOrganizations) && result.failedOrganizations.length)
    || (Array.isArray(result.failures) && result.failures.length)
  ));
}

// 新通知排在游标前。仅在首屏和旧列表连续重合、未读数也相符时保留旧尾页。
function matchingNotificationTail(head, rows) {
  const added = head.total - rows.length;
  if (!head.nextCursor || added < 0 || added >= head.items.length || isPartialBulkResult(head)) return null;
  const overlap = head.items.slice(added);
  if (!overlap.every((item, index) => rows[index] && item.id === rows[index].id
      && item.organizationId === rows[index].organizationId)) return null;
  const tail = rows.slice(overlap.length);
  const countUnread = (count, item) => count + (item.isRead ? 0 : 1);
  const unread = tail.reduce(countUnread, head.items.reduce(countUnread, 0));
  return unread === head.unreadCount ? tail : null;
}

// 切换范围时要一起清掉两组独立的读取状态，避免另一组先返回时沿用旧提示。
function resetOverviewState(page) {
  page._todoFingerprint = '';
  page._notificationFingerprint = '';
  page._todoAvailable = page._notificationAvailable = undefined;
  page._notificationWriting = false;
  return {
    showMessageTabs: false, messagePanelReady: false,
    todos: [], notifications: [], todoTotal: 0, notificationTotal: 0, unreadCount: 0,
    todoCursor: '', notificationCursor: '', loadingMore: false,
    todoError: false, notificationError: false, partial: false,
    todoPartial: false, notificationPartial: false, notificationRefreshing: false
  };
}

// 只有完整读取为空才撤掉入口。首次读取时另一组仍可单独进入，轮询沿用上次结果。
function updateMessageTabs(page, patch, isNotification, available) {
  if (isNotification) page._notificationAvailable = available;
  else page._todoAvailable = available;
  const todo = page._todoAvailable, notice = page._notificationAvailable;
  // 当前列表有内容或读取失败时立即展示。首批返回为空时，等另一列表确定后再给出空状态。
  const selected = page.data.activeTab === 'todos' ? todo : notice;
  if (!page.data.messagePanelReady && (selected || (todo !== undefined && notice !== undefined))) {
    patch.messagePanelReady = true;
  }
  const other = page.data.activeTab === 'todos' ? notice : todo;
  const show = Boolean(other && todo !== false && notice !== false);
  if (show !== page.data.showMessageTabs) patch.showMessageTabs = show;
  const next = todo && notice === false ? 'todos' : notice && todo === false ? 'notifications' : '';
  if (next && page.data.activeTab !== next) {
    patch.activeTab = next;
    patch.loadingMore = false;
    const partial = next === 'notifications' ? 'notificationPartial' : 'todoPartial';
    patch.partial = patch[partial] === undefined ? page.data[partial] : patch[partial];
  }
}

function notificationActionAllowed(page) {
  if (page._isPageVisible === false) return false;
  const data = page.data;
  let reason;
  if (data.activeTab !== 'notifications' || data.organizationPickerVisible
      || (page._activeOrgSnapshot && !orgSession.isCurrent(page._activeOrgSnapshot))) reason = copy.messages.selectOrganization;
  else if (data.notificationError) reason = feedback.readFailed;
  else if (data.notificationPartial) reason = feedback.partialRead;
  else if (data.notificationLoading || data.notificationRefreshing || data.loadingMore || page._notificationWriting) reason = feedback.busy;
  else return true;
  showShortToast(reason);
  return false;
}

// 组织范围变化后，旧确认不能把单组织操作扩大到全部，旧请求也不能回填新列表。
function notificationScope(page) {
  const session = orgSession.getSnapshot();
  const version = page._scopeVersion || 0;
  const organizationId = page.data.selectedOrganizationId;
  return () => page._isPageVisible !== false && orgSession.isCurrent(session)
    && version === (page._scopeVersion || 0) && organizationId === page.data.selectedOrganizationId;
}

async function writeNotification(page, current, request) {
  page._notificationWriting = true;
  // 本地列表已经先行更新。若离页后写入失败，回来时相同的服务端列表也要回填。
  page._notificationFingerprint = '';
  try {
    return await callFunction(request);
  } finally {
    if (current()) page._notificationWriting = false;
  }
}

// 不复用写入前的列表请求或缓存。这里只重读，不重发写入。
async function refreshNotifications(page) {
  page._overviewPromise = null;
  page._notificationFingerprint = '';
  try {
    await page.retryOverview();
    return !page.data.notificationError && !page.data.notificationPartial;
  } catch (_) {
    return false;
  }
}

async function refreshRemainingUnread(page, current, unreadCount) {
  if (!current()) return;
  await page.loadOverview(true, true, unreadCount);
  if (current() && (page.data.notificationError || page.data.notificationPartial)) {
    appToast.showModal({ title: home.text.completed, content: feedback.readFailed, showCancel: false });
  }
}

async function showNotificationFailure(page, current, previous, error) {
  if (!current()) return;
  page.setData(previous);
  await refreshNotifications(page);
  if (!current()) return;
  if (error && error.status === 'success' && isPartialBulkResult(error)) return showShortToast(copy.messages.partialBulkAction);
  const content = error && error.status === 'not_found' ? feedback.resourceUnavailable : getErrorText(error, feedback.writeResultUnknown);
  if (content) appToast.showModal({
    title: content === feedback.writeResultUnknown || content === feedback.writeStillPending ? feedback.unknownTitle : feedback.incompleteTitle,
    content, showCancel: false
  });
}

Page({
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  data: {
    navigationTitle: copy.navigationTitle,
    navTopPx: 0,
    performanceCopy: require('../../../../locales/zh-CN/messagePerformance'),
    copy: copy.view,
    isAdminRole: false,
    activeTab: 'todos',
    showMessageTabs: false,
    messagePanelReady: false,
    todos: [],
    notifications: [],
    todoTotal: 0,
    notificationTotal: 0,
    unreadCount: 0,
    todoCursor: '',
    notificationCursor: '',
    todoLoading: false,
    notificationLoading: false,
    todoError: false,
    notificationError: false,
    notificationRefreshing: false,
    notificationPartial: false,
    todoPartial: false,
    loadingMore: false,
    organizationOptions: [{ id: '', name: copy.messages.allOrganizations }],
    selectedOrganizationId: '',
    selectedOrganizationName: copy.messages.allOrganizations,
    selectedOrganizationIndex: 0,
    organizationPickerVisible: false,
    pendingOrganizationId: '',
    pendingOrganizationIndex: 0,
    partial: false,
    showSwitchDialog: false,
    switchAcrossOrganizations: false,
    switchRoleTags: [],
    switchOrganizationName: '',
    switchDialogTitle: copy.messages.switchOrganizationAndWorkContext,
    switchingOrganization: false
  },

  onLoad(options) {
    this.applyNavigationBarMetrics();
    const scope = messageScope.getScope();
    this.setData({
      activeTab: options.tab === 'notifications' ? 'notifications' : 'todos',
      selectedOrganizationId: scope.organizationId,
      selectedOrganizationName: scope.organizationName
    });
  },

  onShow() {
    this._isPageVisible = true;
    const state = orgSession.consume(this);
    const isAdminRole = state.snapshot.role === 'admin';
    const patch = {};
    if (this.data.loadingMore) patch.loadingMore = false;
    if (this.data.isAdminRole !== isAdminRole) patch.isAdminRole = isAdminRole;
    if (state.changed) {
      this._scopeVersion = (this._scopeVersion || 0) + 1;
      patch.organizationPickerVisible = false;
      Object.assign(patch, resetOverviewState(this));
      orgSession.invalidateRequests(this);
      this._messageRevision = (this._messageRevision || 0) + 1;
    }
    if (Object.keys(patch).length) this.setData(patch);
    this.loadOverview(true);
    this.retryPendingNotificationReads();
    this.startPolling();
  },

  onHide() {
    this._isPageVisible = false;
    this._scopeVersion = (this._scopeVersion || 0) + 1;
    orgSession.invalidateRequests(this);
    this._overviewPromise = null;
    this._notificationWriting = false;
    this._overviewReloadQueued = false;
    this._messageRefreshQueued = false;
    this.stopPolling();
  },

  onUnload() {
    this._isPageVisible = false;
    orgSession.invalidateRequests(this);
    this.stopPolling();
  },

  startPolling() {
    this.stopPolling();
    const that = this;
    this._pollTimer = setInterval(function() { that.loadOverview(true); }, 30000);
  },

  stopPolling() {
    if (!this._pollTimer) return;
    clearInterval(this._pollTimer);
    this._pollTimer = null;
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!['todos', 'notifications'].includes(tab) || tab === this.data.activeTab) return;
    if (tab === 'notifications' ? this._notificationAvailable === false : this._todoAvailable === false) return;
    if (this.data.loadingMore) {
      // 只作废离开的页签正在追加的一页，保留已显示的列表与下一页位置。
      orgSession.beginRequest(this, this.data.activeTab === 'notifications' ? 'messageNotificationsMore' : 'messageTodosMore');
    }
    this.setData({
      activeTab: tab, loadingMore: false, messagePanelReady: true,
      partial: tab === 'notifications' ? this.data.notificationPartial : this.data.todoPartial
    });
  },

  formatItems(items, isNotification) {
    const tagsFor = (items || []).some(item => item.contextId) && createMessageRoleLookup(orgSession.getAuthenticatedState());
    return (items || []).map(function(item) {
      const category = messageCategory(item);
      return Object.assign({}, item, {
        categoryLabel: Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)
          ? CATEGORY_LABELS[category] : (isNotification ? copy.messages.notification : portal.messages.todo),
        createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus),
        workContextTags: tagsFor ? tagsFor(item) : []
      }, describeMessage(item, messageFactsCopy, {
        notification: isNotification === true, canOpen: isTrustedRoute(item.targetUrl), formatDateTime: (value, reviewStatus) => formatDisplayTime(value, { reviewStatus }), formatRange: formatTimeRange, formatDate: formatDateOnly
      }));
    });
  },

  buildOrganizationOptions(organizations) {
    return [{ id: '', name: copy.messages.allOrganizations, isCurrentOrganization: false }].concat(
      (organizations || []).map(function(item) {
        return {
          id: item.id,
          name: item.name,
          isCurrentOrganization: !!item.isCurrentOrganization
        };
      })
    );
  },

  selectedOrganizationData() {
    return this.data.selectedOrganizationId
      ? { organizationId: this.data.selectedOrganizationId }
      : {};
  },

  applyOverviewPage(result, isNotification, recoveringTodo, completedNotifications) {
    const prefix = isNotification ? 'notification' : 'todo';
    const organizationOptions = this.buildOrganizationOptions(result.organizations);
    const selectedIndex = organizationOptions.findIndex(item => item.id === this.data.selectedOrganizationId);
    const organization = organizationOptions[selectedIndex];
    if (organization) messageScope.setScope(organization);
    const fingerprint = JSON.stringify([result.items, result.total, result.unreadCount]);
    const patch = {
      organizationOptions: organizationOptions,
      selectedOrganizationIndex: selectedIndex,
      selectedOrganizationName: organization ? organization.name : this.data.selectedOrganizationName
    };
    if (this.data.organizationPickerVisible) {
      patch.pendingOrganizationIndex = organizationOptions.findIndex(item => item.id === this.data.pendingOrganizationId);
    }
    patch[prefix + 'Loading'] = false;
    patch[prefix + 'Error'] = false;
    patch[prefix + 'Total'] = result.total || 0;
    if (isNotification) {
      patch.unreadCount = result.unreadCount || 0;
      patch.notificationRefreshing = false;
    }
    if (recoveringTodo || completedNotifications || this['_' + prefix + 'Fingerprint'] !== fingerprint) {
      // 失效游标的首屏即使内容相同也要替换旧页，保留本次翻页的请求标识。
      if (!recoveringTodo) {
        orgSession.beginRequest(this, isNotification ? 'messageNotificationsMore' : 'messageTodosMore');
        if (isNotification === (this.data.activeTab === 'notifications')) patch.loadingMore = false;
      }
      patch[isNotification ? 'notifications' : 'todos'] = this.formatItems(result.items, isNotification);
      patch[prefix + 'Cursor'] = result.nextCursor || '';
      if (completedNotifications) {
        const tail = matchingNotificationTail(result, completedNotifications);
        if (tail) {
          patch.notifications = patch.notifications.concat(tail);
          patch.notificationCursor = '';
        }
      }
      this['_' + prefix + 'Fingerprint'] = fingerprint;
    }
    patch[prefix + 'Partial'] = isPartialBulkResult(result);
    if (patch[prefix + 'Partial']) this['_' + prefix + 'Fingerprint'] = '';
    if (isNotification === (this.data.activeTab === 'notifications')) patch.partial = patch[prefix + 'Partial'];
    updateMessageTabs(this, patch, isNotification, Boolean(result.total || (result.items && result.items.length)
      || result.nextCursor || patch[prefix + 'Partial']));
    const renderStarted = Date.now();
    this.setData(patch, function() {
      if (typeof recordMessageRender === 'function') recordMessageRender('messageCenter.' + prefix, renderStarted, Object.keys(patch).length, null);
    });
  },

  async loadOverview(reset, refresh, remainingUnread) {
    if (this._notificationWriting) return;
    const notificationsOnly = remainingUnread > 0;
    if (this._overviewPromise && !notificationsOnly) {
      if (refresh === true) { this._messageRefreshQueued = true; this._overviewReloadQueued = true; }
      if (this._overviewRevision !== (this._messageRevision || 0)) this._overviewReloadQueued = true;
      return this._overviewPromise;
    }
    // 通知已能操作时待办可能尚未返回。补读不挤掉待办，也不再发一轮待办请求。
    const alongsideTodos = !!this._overviewPromise;
    const request = orgSession.beginRequest(this, alongsideTodos ? 'messageRemainingUnread' : 'messageOverview');
    const revision = this._messageRevision || 0;
    this._overviewRevision = revision;
    const scope = this._scopeVersion;
    const current = isNotification => this._isPageVisible !== false && orgSession.isRequestCurrent(this, request)
      && scope === this._scopeVersion && (!isNotification || revision === (this._messageRevision || 0));
    const loading = { notificationLoading: !this.data.notifications.length, notificationRefreshing: true };
    if (notificationsOnly) loading.unreadCount = remainingUnread;
    else loading.todoLoading = !this.data.todos.length;
    this.setData(loading);
    const job = Promise.all((notificationsOnly ? [true] : [false, true]).map(async (isNotification) => {
      try {
        const data = Object.assign({ limit: 20, refresh: refresh === true }, this.selectedOrganizationData());
        const result = await require('../../../../utils/messageQueries').load(isNotification ? 'listNotifications' : 'listTodos', data);
        if (!current(isNotification)) return;
        if (result.status === 'org_access_denied' && this.data.selectedOrganizationId) {
          messageScope.resetScope();
          this._scopeVersion = (this._scopeVersion || 0) + 1;
          this._messageRevision = (this._messageRevision || 0) + 1;
          this.setData(Object.assign(resetOverviewState(this), {
            selectedOrganizationId: '', selectedOrganizationName: copy.messages.allOrganizations,
            organizationPickerVisible: false, pendingOrganizationId: '', pendingOrganizationIndex: 0,
            selectedOrganizationIndex: 0, todoLoading: false, notificationLoading: false
          }));
          if (this._overviewPromise) this._overviewReloadQueued = true;
          else this.loadOverview(true);
          return;
        }
        if (result.status !== 'success') throw new Error('message_list_unavailable');
        const completed = notificationsOnly && !this.data.notificationCursor ? this.data.notifications : null;
        this.applyOverviewPage(result, isNotification, false, completed);
      } catch (error) {
        if (current(isNotification)) this.markOverviewFailed(isNotification);
      }
    }));
    if (alongsideTodos) return job;
    this._overviewPromise = job;
    try { await job; } finally {
      const ownsQueue = this._overviewPromise === job;
      if (ownsQueue) this._overviewPromise = null;
      if (ownsQueue && this._overviewReloadQueued && this._isPageVisible !== false) {
        this._overviewReloadQueued = false;
        const forceRefresh = this._messageRefreshQueued === true;
        this._messageRefreshQueued = false;
        this.loadOverview(true, forceRefresh);
      }
    }
  },

  markOverviewFailed(isNotification, lastPage) {
    const prefix = isNotification ? 'notification' : 'todo';
    this['_' + prefix + 'Fingerprint'] = '';
    orgSession.beginRequest(this, isNotification ? 'messageNotificationsMore' : 'messageTodosMore');
    const patch = lastPage || {};
    patch[prefix + 'Loading'] = false;
    patch[prefix + 'Error'] = true;
    patch[prefix + 'Partial'] = false;
    patch[prefix + 'Cursor'] = '';
    if (isNotification) patch.notificationRefreshing = false;
    if (isNotification === (this.data.activeTab === 'notifications')) {
      patch.partial = false;
      patch.loadingMore = false;
    }
    updateMessageTabs(this, patch, isNotification, true);
    this.setData(patch);
  },

  retryOverview() {
    require('../../../../utils/messageQueries').invalidate();
    return this.loadOverview(true, true);
  },

  openOrganizationPicker() {
    this.setData({
      organizationPickerVisible: true,
      pendingOrganizationId: this.data.selectedOrganizationId,
      pendingOrganizationIndex: this.data.organizationOptions.findIndex(item => item.id === this.data.selectedOrganizationId)
    });
  },

  closeOrganizationPicker() {
    this.setData({ organizationPickerVisible: false });
  },

  selectOrganizationOption(e) {
    if (!this.data.organizationPickerVisible) return;
    const id = e.currentTarget.dataset.organizationId;
    const index = this.data.organizationOptions.findIndex(item => item.id === id);
    if (index < 0) return showShortToast(copy.messages.selectOrganization);
    this.setData({ pendingOrganizationId: id, pendingOrganizationIndex: index });
  },

  confirmOrganizationPicker() {
    if (!this.data.organizationPickerVisible) return;
    const index = this.data.organizationOptions.findIndex(item => item.id === this.data.pendingOrganizationId);
    const organization = this.data.organizationOptions[index];
    if (!organization) return showShortToast(copy.messages.selectOrganization);
    this.setData({ organizationPickerVisible: false });
    if (organization.id === this.data.selectedOrganizationId) return;
    this._scopeVersion = (this._scopeVersion || 0) + 1;
    messageScope.setScope(organization);
    this._overviewPromise = null;
    this._overviewReloadQueued = false;
    this._messageRefreshQueued = false;
    this._messageRevision = (this._messageRevision || 0) + 1;
    orgSession.invalidateRequests(this);
    this.setData(Object.assign(resetOverviewState(this), {
      selectedOrganizationId: organization.id,
      selectedOrganizationName: organization.name,
      selectedOrganizationIndex: index,
      pendingOrganizationIndex: index
    }));
    this.loadOverview(true);
  },

  onReachBottom() {
    if (this.data.showSwitchDialog || this.data.organizationPickerVisible) return;
    return this.loadMore();
  },

  async loadMore() {
    if (this._isPageVisible === false || this.data.loadingMore) return;
    const isNotifications = this.data.activeTab === 'notifications';
    if (this.data.partial) return;
    if (isNotifications ? (this.data.notificationLoading || this.data.notificationRefreshing || this.data.notificationError || this._notificationWriting)
      : (this.data.todoLoading || this.data.todoError)) return;
    const cursor = isNotifications ? this.data.notificationCursor : this.data.todoCursor;
    if (!cursor) return;
    const request = orgSession.beginRequest(this, isNotifications ? 'messageNotificationsMore' : 'messageTodosMore');
    const revision = this._messageRevision || 0;
    const tab = this.data.activeTab;
    const organizationId = this.data.selectedOrganizationId;
    const current = () => this._isPageVisible !== false && orgSession.isRequestCurrent(this, request)
      && revision === (this._messageRevision || 0) && tab === this.data.activeTab
      && organizationId === this.data.selectedOrganizationId;
    let lastPage;
    this.setData({ loadingMore: true });
    try {
      const name = isNotifications ? 'listNotifications' : 'listTodos';
      const data = Object.assign({ limit: 20, cursor }, this.selectedOrganizationData());
      let result = await callFunction({ name, data });
      if (!current()) return;
      if (!isNotifications && result.status === 'cursor_expired') {
        // 待办变化后只重读本范围的首屏，并按新游标续一次。不能把两个版本拼到一起。
        const head = await require('../../../../utils/messageQueries').load(name,
          Object.assign({ limit: 20, refresh: true }, this.selectedOrganizationData()));
        if (!current()) return;
        if (head.status === 'org_access_denied') return this.retryOverview();
        if (head.status !== 'success') throw new Error(head.message || copy.messages.retryLater);
        this.applyOverviewPage(head, false, true);
        if (!head.nextCursor || head.partial || this.data.organizationPickerVisible || this.data.showSwitchDialog) return;
        result = await callFunction({ name, data: Object.assign({}, data, { cursor: head.nextCursor }) });
        if (!current()) return;
      }
      if (result.status !== 'success') {
        if (!isNotifications && result.status === 'cursor_expired') {
          this._todoFingerprint = '';
          this.setData({ todoError: true, todoCursor: '' });
        }
        throw new Error(result.message || copy.messages.retryLater);
      }
      const items = this.formatItems(result.items, isNotifications);
      const prefix = isNotifications ? 'notification' : 'todo';
      const list = isNotifications ? 'notifications' : 'todos';
      const patch = { loadingMore: false, partial: isPartialBulkResult(result) };
      patch[prefix + 'Partial'] = patch.partial;
      if (patch.partial) this['_' + prefix + 'Fingerprint'] = '';
      patch[list] = this.data[list].concat(items);
      patch[prefix + 'Total'] = result.total || 0;
      patch[prefix + 'Cursor'] = result.nextCursor || '';
      if (isNotifications) patch.unreadCount = result.unreadCount || 0;
      if (isNotifications && !patch.partial && !result.nextCursor && result.total > patch.notifications.length) {
        // 到底时总数仍有缺口，只补读一次当前范围的首屏，不重复追加或刷新待办。
        lastPage = patch;
        const head = await require('../../../../utils/messageQueries').load(name,
          Object.assign({ limit: 20, refresh: true }, this.selectedOrganizationData()));
        if (!current()) return;
        if (head.status === 'org_access_denied') return this.retryOverview();
        if (head.status !== 'success') throw new Error('message_list_unavailable');
        return this.applyOverviewPage(head, true, false, patch.notifications);
      }
      this.setData(patch);
    } catch (error) {
      if (current()) {
        if (isNotifications) this.markOverviewFailed(true, lastPage);
        if (!(error && error.silent)) showShortToast(copy.messages.retryLater);
      }
    } finally {
      if (this.data.loadingMore && orgSession.isRequestCurrent(this, request)) this.setData({ loadingMore: false });
    }
  },

  findItem(type, id) {
    const source = type === 'notification' ? this.data.notifications : this.data.todos;
    return source.find(function(item) { return item.id === id; }) || null;
  },

  contextSwitchKind(item) {
    if (!item) return '';
    const activeSession = orgSession.getSnapshot();
    if (item.organizationId
      && item.organizationId !== String(activeSession.orgId || '')) {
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

  openSwitchDialog(item, type) {
    this._pendingNavigation = { item, type };
    const sameOrganization = item.organizationId === String(orgSession.getSnapshot().orgId || '');
    const switchRoleTags = item.contextId && item.workContextName === item.assignmentLabel
      ? createMessageRoleLookup(orgSession.getAuthenticatedState())(item) : [];
    this.setData({
      showSwitchDialog: true,
      switchAcrossOrganizations: !sameOrganization,
      switchRoleTags,
      switchDialogTitle: sameOrganization
        ? copy.messages.switchWorkContext
        : copy.messages.switchOrganizationAndWorkContext,
      switchOrganizationName: (item.organizationName || copy.messages.targetOrganization)
        + (!switchRoleTags.length && item.workContextName ? ' · ' + item.workContextName : '')
    });
  },

  closeSwitchDialog() {
    if (this.data.switchingOrganization) return;
    this._pendingNavigation = null;
    this.setData({ showSwitchDialog: false, switchOrganizationName: '', switchRoleTags: [] });
  },

  async onTodoTap(e) {
    const item = this.findItem('todo', e.currentTarget.dataset.id);
    if (!item) return;
    if (item.canOpen === false) { appToast.showToast({ title: messageFactsCopy.todoDetailUnavailable, icon: 'none' }); return; }
    const switchKind = this.contextSwitchKind(item);
    if (switchKind === 'organization') {
      this.openSwitchDialog(item, 'todo');
      return;
    }
    if (switchKind === 'context') {
      await this.activateAndOpen(item, 'todo');
      return;
    }
    navigateToTrustedRoute(item.targetUrl);
  },

  async confirmNotificationOpened(item) {
    const confirmed = await notificationReceipt.confirmRead(item, orgSession, callFunction,
      () => showShortToast(copy.messages.notificationReadUnknown));
    if (!confirmed || this._isPageVisible === false) return;
    this._messageRevision = (this._messageRevision || 0) + 1;
    const current = this.findItem('notification', item.id);
    if (this._overviewPromise || !current) this.loadOverview(true, true);
    if (!current || current.isRead || current.organizationId !== item.organizationId) return;
    this.setData({
      notifications: this.data.notifications.map(function(row) {
        return row.id === item.id ? Object.assign({}, row, { isRead: true }) : row;
      }),
      unreadCount: Math.max(0, this.data.unreadCount - 1)
    });
  },

  openNotification(item) {
    navigateToTrustedRoute(item.targetUrl, {
      success: result => notificationReceipt.whenOpened(item, result, row => this.confirmNotificationOpened(row))
    });
  },

  async onNotificationTap(e) {
    const item = this.findItem('notification', e.currentTarget.dataset.id);
    if (!item) return;
    if (item.canOpen === false) { appToast.showToast({ title: messageFactsCopy.notificationDetailUnavailable, icon: 'none' }); return; }
    const switchKind = this.contextSwitchKind(item);
    if (switchKind === 'organization') {
      this.openSwitchDialog(item, 'notification');
      return;
    }
    if (switchKind === 'context') {
      await this.activateAndOpen(item, 'notification');
      return;
    }
    this.openNotification(item);
  },

  async activateItemContext(item) {
    if (item.contextId) return authContext.activateContext(item.contextId);
    if (item.organizationId && item.identityId) {
      return authContext.activateSelection(item.organizationId, item.identityId);
    }
    return activateOrganization(item.organizationId);
  },

  async activateAndOpen(item, type) {
    try {
      await this.activateItemContext(item);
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
      this.loadOverview(true);
    }
  },

  async confirmOrganizationSwitch() {
    const pending = this._pendingNavigation;
    if (!pending || this.data.switchingOrganization) return;
    this.setData({ switchingOrganization: true });
    try {
      await this.activateItemContext(pending.item);
      this._activeOrgSnapshot = notificationReceipt.activatedSession(pending.item, orgSession.getSnapshot());
      this.setData({ showSwitchDialog: false, switchingOrganization: false, switchOrganizationName: '', switchRoleTags: [] });
      if (pending.type === 'notification' && !pending.item.isRead) {
        notificationReceipt.stage(pending.item, this._activeOrgSnapshot);
      }
      this._pendingNavigation = null;
      const launched = reLaunchPortalThenNavigate(pending.item.targetUrl, {
        fail: function() { notificationReceipt.clear(pending.item.id); }
      });
      if (!launched) notificationReceipt.clear(pending.item.id);
    } catch (error) {
      const denied = error && (error.status === 'org_access_denied' || error.status === 'not_found');
      showShortToast(denied ? copy.messages.selectOrganization : copy.messages.switchFailed);
      this._pendingNavigation = null;
      this.setData({
        showSwitchDialog: false,
        switchOrganizationName: '',
        switchRoleTags: [],
        switchingOrganization: false
      });
      this.loadOverview(true);
    }
  },

  async markAllRead() {
    if (!notificationActionAllowed(this)) return;
    if (!this.data.unreadCount) return showShortToast(feedback.resourceUnavailable);
    const current = notificationScope(this);
    const previous = {
      notifications: this.data.notifications,
      notificationTotal: this.data.notificationTotal,
      unreadCount: this.data.unreadCount
    };
    this._messageRevision = (this._messageRevision || 0) + 1;
    this.setData({
      unreadCount: 0,
      notifications: previous.notifications.map(function(item) {
        return Object.assign({}, item, { isRead: true });
      })
    });
    try {
      const result = await writeNotification(this, current, {
        name: 'markAllNotificationsRead',
        data: this.selectedOrganizationData()
      });
      if (!result || result.status !== 'success' || isPartialBulkResult(result)) {
        return showNotificationFailure(this, current, previous, result);
      }
      if (result.unreadCount > 0) return refreshRemainingUnread(this, current, result.unreadCount);
    } catch (error) {
      return showNotificationFailure(this, current, previous, error);
    }
  },

  async deleteNotification(e) {
    if (!notificationActionAllowed(this)) return;
    const item = this.findItem('notification', e.currentTarget.dataset.id);
    if (!item) return showShortToast(feedback.resourceUnavailable);
    const current = notificationScope(this);
    const previous = {
      notifications: this.data.notifications,
      notificationTotal: this.data.notificationTotal,
      unreadCount: this.data.unreadCount
    };
    this._messageRevision = (this._messageRevision || 0) + 1;
    this.setData({
      notifications: previous.notifications.filter(function(row) { return row.id !== item.id; }),
      notificationTotal: Math.max(0, this.data.notificationTotal - 1),
      unreadCount: item.isRead ? this.data.unreadCount : Math.max(0, this.data.unreadCount - 1)
    });
    try {
      const result = await writeNotification(this, current, {
        name: 'deleteNotification',
        data: { id: item.id, organizationId: item.organizationId }
      });
      if (!result || result.status !== 'success') return showNotificationFailure(this, current, previous, result);
    } catch (error) {
      return showNotificationFailure(this, current, previous, error);
    }
    if (!current()) return;
    const loaded = await refreshNotifications(this);
    if (!loaded && current()) {
      appToast.showModal({ title: home.text.completed, content: feedback.readFailed, showCancel: false });
    }
  },

  deleteAllNotifications() {
    if (!notificationActionAllowed(this)) return;
    if (!this.data.notificationTotal) return showShortToast(feedback.resourceUnavailable);
    const current = notificationScope(this);
    const scope = this.selectedOrganizationData();
    const total = this.data.notificationTotal;
    const fingerprint = this._notificationFingerprint;
    appToast.showModal({
      title: copy.messages.clearTitle,
      content: copy.messages.clearDescription,
      confirmText: copy.messages.clearConfirm,
      confirmColor: '#dc2626',
      success: async (result) => {
        if (!result.confirm || this._isPageVisible === false) return;
        if (!current()) return showShortToast(copy.messages.selectOrganization);
        if (!notificationActionAllowed(this)) return;
        if (total !== this.data.notificationTotal || fingerprint !== this._notificationFingerprint) return showShortToast(feedback.conflict);
        const previous = {
          notifications: this.data.notifications,
          notificationTotal: this.data.notificationTotal,
          unreadCount: this.data.unreadCount,
          notificationCursor: this.data.notificationCursor
        };
        this._messageRevision = (this._messageRevision || 0) + 1;
        this.setData({ notifications: [], notificationTotal: 0, unreadCount: 0, notificationCursor: '' });
        try {
          const response = await writeNotification(this, current, {
            name: 'deleteAllNotifications',
            data: scope
          });
          if (!response || response.status !== 'success' || isPartialBulkResult(response)) {
            return showNotificationFailure(this, current, previous, response);
          }
          if (!current()) return;
          if (response.unreadCount > 0) return refreshRemainingUnread(this, current, response.unreadCount);
          const patch = {};
          updateMessageTabs(this, patch, true, false);
          if (Object.keys(patch).length) this.setData(patch);
        } catch (error) {
          return showNotificationFailure(this, current, previous, error);
        }
      }
    });
  },

  async retryPendingNotificationReads() {
    if (await notificationReceipt.retryPendingReads(orgSession, callFunction) && this._isPageVisible) {
      this._messageRevision = (this._messageRevision || 0) + 1;
      this.loadOverview(true, true);
    }
  },

  noop() {}
});
