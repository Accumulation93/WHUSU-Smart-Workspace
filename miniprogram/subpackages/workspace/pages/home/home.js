const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const appToast = require('../../../../utils/appToast');
const workGroupScope = require('../../package-resources/utils/workGroupScope');
const { callFunction, getErrorText, showShortToast, formatAuditTime } = require('../../../../utils/api');
const directoryCopy = require('../../../../locales/zh-CN/contactDirectory');
const { readFailed, roleUnavailable, unknownTitle, resourceUnavailable, forbidden } = require('../../../../locales/zh-CN/requestFeedback');
const scoringExtension = require('../../package-resources/locales/zh-CN/scoringExtension');
const objectiveCopy = require('../../package-resources/locales/zh-CN/objectiveScoring');
const { readPersonalDirectory } = require('../../package-resources/utils/objectiveDirectory');
const { roleTags } = require('../../package-resources/components/personnel-picker/personnelPickerModel');
const resultCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');
const calendarCopy = require('../../../../locales/zh-CN/calendar');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const deviceMetadataReport = require('../../../../utils/deviceMetadataReport');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const { home: copy } = require('../../../../locales/zh-CN/main');
const { awardSelection: awardCopy, noViewPermission, notPublished } = require('../../../../locales/zh-CN/scoringPublication');
const { describeProfile } = require('../../package-resources/utils/hrProfileStatusView');
const publicationView = require('../../package-resources/utils/scoringPublicationView');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const { managementTabAllowed, hasCapability } = require('../../../../utils/authorizationAccessView');
const authorizationCopy = require('../../../../locales/zh-CN/authorization');
const { formatDateOnly, getSystemDate } = require('../../../../utils/dateTime');
const {
  formatDateTextOnly,
  normalizeDateLiteral,
  normalizeDateTimeInstant,
  formatDateTimeText,
  formatDateTimePickerDate,
  formatDateTimePickerTime,
  pickerToUtcIso
} = require('../../package-resources/utils/hrProfileDate');

function getDisplayIdentity(user, activeRole) {
  if (!user) {
    return copy.text.signedOut;
  }

  if (activeRole === 'admin') {
    return user.adminLevel === 'super_admin' ? copy.text.superAdmin : copy.text.admin;
  }

  return user.identity || copy.text.unsetIdentity;
}

function emptyHrProfileState() {
  return {
    loading: false,
    saving: false,
    loaded: false,
    template: null,
    pendingValues: {},
    auditStatus: 'none',
    statusText: copy.text.profileNotSubmitted,
    rejectionReason: '',
    errorText: ''
  };
}

function emptyAccountSecurityState() {
  return {
    loading: false,
    loaded: false,
    account: null,
    devices: [],
    sessionMode: false,
    allowRecoveryCode: false,
    allowPassphrase: false,
    passphrase: '',
    recoveryCode: '',
    savingCredential: false,
    revokingDeviceKey: ''
  };
}

/**
 * 登录设备按“设备”展示：同一台设备上的多次登录（不同岗位、口令/微信登录、退出后重登）
 * 合成一台；没有识别码的会话合成一条“无法识别的设备”。
 */
function decorateAccountDevices(devices, sessions) {
  const sessionMode = !Array.isArray(devices);
  const list = !sessionMode
    ? devices
    : (sessions || []).map(function(item) {
      // 旧响应保留独立登录记录，不推测设备数量。
      return Object.assign({}, item, {
        deviceKey: item.deviceKey || '',
        sessionId: item.id || '',
        recognized: false,
        sessionCount: 1,
        currentDevice: Boolean(item.currentDevice || item.current)
      });
    });
  return list.map(function(item) {
    const recognized = item.recognized !== false;
    return Object.assign({}, item, {
      // 设备目录按设备区分；旧响应按登录记录区分。
      _rowKey: !sessionMode && item.deviceKey ? 'device:' + item.deviceKey : 'session:' + String(item.sessionId || ''),
      deviceKey: String(item.deviceKey || ''),
      sessionId: String(item.sessionId || ''),
      lastSeenText: formatAuditTime(String(item.lastSeenAt || ''), item.lastSeenAtReviewStatus),
      deviceTitle: sessionMode ? (item.currentDevice ? copy.text.currentSession : copy.text.otherSession) : item.currentDevice
        ? copy.text.currentDevice
        : (recognized ? copy.text.signedInDevice : copy.text.unrecognizedDevice),
      // 识别不出来的设备标题已经说明了情况，这里不再重复占一行。
      deviceMeta: [item.platform, item.model].filter(Boolean).join(' · ')
        || (!sessionMode && recognized ? copy.text.deviceModelUnavailable : '')
      // 登录设备只按设备区分：不展示当前身份与组织，避免看起来像按身份分行。
    });
  });
}

function assignmentNatureText(value) {
  if (value === 'staff') return copy.text.assignmentNatureStaff;
  if (value === 'liaison') return copy.text.assignmentNatureLiaison;
  if (value === 'other') return copy.text.assignmentNatureOther;
  return String(value || '').trim();
}

function decorateScoringTarget(item) {
  const target = Object.assign({}, item || {});
  if (target.targetKind === 'object') return target;
  if (target.historicalAssignmentUnavailable) {
    target._roleTags = [{ kind: 'role', text: resultCopy.historicalAssignmentUnavailable }];
    return target;
  }
  const label = target.assignmentLabel;
  const snapshot = label && typeof label === 'object' ? label : {};
  target._roleTags = roleTags({
    assignmentNatureLabel: snapshot.assignmentNatureLabel || snapshot.assignmentNatureName || target.assignmentNatureLabel
      || target.assignmentNatureName || assignmentNatureText(snapshot.assignmentNature || target.assignmentNature || target.assignmentKind),
    departmentName: snapshot.departmentName || snapshot.department || target.departmentName || target.department,
    workGroupName: snapshot.workGroupName || snapshot.workGroup || target.workGroupName || target.workGroup,
    identityCategoryName: snapshot.identityCategoryName || snapshot.identityCategory || snapshot.identity
      || target.identityCategoryName || target.identityCategory || target.identity,
    assignmentLabel: typeof label === 'string' ? label : snapshot.assignmentLabel
  }, target.name);
  return target;
}

function clearPublicationRows(page) {
  page._publicationRows = null;
  page._publicationGroupPages = {};
}

function visibleResultPages(page, groups) {
  const pages = page._publicationGroupPages || {};
  const visible = groups.map(group => publicationView.resultPage(group, pages[group.clauseId]));
  // 人数减少时记住当前可见页，避免人数恢复后又跳回不存在的旧页码。
  page._publicationGroupPages = {};
  for (const group of visible) {
    if (group.page) page._publicationGroupPages[group.clauseId] = group.page;
  }
  return visible;
}

function emptyResultState() {
  return {
    publicationTargetKind: 'person', resultObjectGroups: [], resultFilterObjectGroup: '',
    publicationCountText: '',
    publicationMemberCount: 0,
    hasPublication: false,
    hasViewPerm: false,
    statsData: { count: 0, maxScore: '--', avgScore: '--' },
    displayMode: 'score',
    gradeDistribution: [],
    resultFilterIdentity: '',
    resultFilterDepartment: '',
    resultFilterWorkGroup: '',
    resultWorkGroupDepartment: '',
    resultFilterGrade: '',
    resultSearchText: '',
    resultIdentities: [],
    resultDepartments: [],
    resultWorkGroups: [],
    filteredResults: [],
    filteredGroups: [],
    filteredStatsData: { count: 0, maxScore: '--', avgScore: '--' },
    expandedResultGroupClauseId: ''
  };
}

function scoreTaskStatusText(status) {
  switch (status) {
    case 'forbidden':
    case 'no_permission': return copy.text.scoreTargetsDenied;
    case 'missing_rule': return copy.text.noVisibleTargets;
    case 'invalid_scorer': return copy.text.scorerUnavailable;
    case 'invalid_role': return roleUnavailable;
    case 'activity_paused': return copy.text.activityPaused;
    case 'activity_not_started': return copy.text.activityNotStarted;
    case 'activity_ended': return copy.text.activityEnded;
    default: return copy.text.refreshTargetsLater;
  }
}

function showMeritUnavailable(status, pending) {
  const content = status === 'not_published' ? notPublished
    : status === 'activity_not_found' ? resourceUnavailable : forbidden;
  if (!pending && content === forbidden) return showActionIssue('forbidden');
  appToast.showModal({ title: pending ? unknownTitle : copy.text.meritList, showCancel: false, content });
}

function emptyMeritState() {
  return {
    meritTargetKind: 'person', userDesigObjectIds: [],
    meritRuleGroups: [],
    meritSummary: {},
    hasMeritPerm: false,
    canEditMerit: false,
    savedMeritRefreshText: awardCopy.savedNotRefreshed,
    userDesigCandidates: [],
    showUserDesigPopup: false,
    userDesigHrList: [],
    userDesigSelectedList: [],
    userDesigPubId: '',
    userDesigSaving: false,
    userDesigQuota: '',
    userDesigNotice: '',
    userDesigError: '',
    userDesigSaveUnknown: false,
    savedMeritRefreshFailed: false
  };
}

function emptyPublicationState() {
  return {
    ...emptyResultState(),
    ...emptyMeritState(),
    publicationAccessLoading: false,
    publicationResultsPending: false,
    publicationMeritPending: false,
    publicationResultsFailed: false,
    publicationMeritFailed: false,
    publicationPageLabels: { previous: calendarCopy.previous, next: calendarCopy.next }
  };
}

function isValidDateString(value) {
  return Boolean(normalizeDateLiteral(String(value || '')));
}

function isValidDateTimeString(value) {
  return Boolean(normalizeDateTimeInstant(String(value || '')));
}

function getNumericLength(value) {
  return String(value || '').replace(/^[+-]/, '').replace('.', '').length;
}

function getProfileFieldTypeLabel(type) {
  if (type === 'number') {
    return copy.text.numberType;
  }
  if (type === 'sequence') {
    return copy.text.sequenceType;
  }
  if (type === 'date') {
    return copy.text.dateType;
  }
  if (type === 'datetime') {
    return copy.text.datetimeType;
  }
  if (type === 'phone') {
    return copy.text.phoneType;
  }
  if (type === 'email') {
    return copy.text.emailType;
  }
  return copy.text.textType;
}

function buildFieldHint(field = {}) {
  if (field.type === 'text' && ((field.minLength != null && field.minLength !== '') || (field.maxLength != null && field.maxLength !== ''))) {
    const parts = [];
    if (field.minLength != null && field.minLength !== '') {
      parts.push(copy.format.shortest(field.minLength));
    }
    if (field.maxLength != null && field.maxLength !== '') {
      parts.push(copy.format.longest(field.maxLength));
    }
    return copy.format.lengthLimit(parts);
  }

  if (field.type === 'number') {
    const decimalText = field.allowDecimal === false ? copy.text.integerOnly : copy.text.decimalAllowed;
    if (field.numberRule === 'length_range' && ((field.minDigits != null && field.minDigits !== '') || (field.maxDigits != null && field.maxDigits !== ''))) {
      const parts = [];
      if (field.minDigits != null && field.minDigits !== '') {
        parts.push(copy.format.shortest(field.minDigits));
      }
      if (field.maxDigits != null && field.maxDigits !== '') {
        parts.push(copy.format.longest(field.maxDigits));
      }
      return copy.format.numberLength(parts, decimalText);
    }
    if ((field.minValue != null && field.minValue !== '') || (field.maxValue != null && field.maxValue !== '')) {
      const parts = [];
      if (field.minValue != null && field.minValue !== '') {
        parts.push(copy.format.minimum(field.minValue));
      }
      if (field.maxValue != null && field.maxValue !== '') {
        parts.push(copy.format.maximum(field.maxValue));
      }
      return copy.format.numberRange(parts, decimalText);
    }
    return decimalText;
  }

  if (field.type === 'date') {
    return copy.text.dateFormat;
  }

  if (field.type === 'phone') {
    return copy.text.phoneHint;
  }

  if (field.type === 'email') {
    return copy.text.emailHint;
  }

  return '';
}

function normalizeDisplayField(field = {}, valueMap = {}) {
  const id = field.id || '';
  const rawValue = valueMap[id] || '';
  const result = {
    ...field,
    value: rawValue,
    inputPlaceholder: copy.format.required(field.label),
    // 日期字段提交与校验使用 YYYY-MM-DD，展示统一为 2004.08.31 简略格式。
    displayValue: field.type === 'date' ? formatDateTextOnly(rawValue) : rawValue,
    typeLabel: getProfileFieldTypeLabel(field.type),
    // 管理员写的填写说明单列一行；自动规则提醒继续保留，两者互不覆盖。
    hintLine: String(field.hint || '').trim(),
    hintText: buildFieldHint(field)
  };
  if (field.type === 'datetime') {
    // 日期时间字段存绝对时刻，展示按系统时区换算；选择器分别给出日期与时间初值。
    result.displayValue = rawValue ? (formatDateTimeText(rawValue) || rawValue) : '';
    result.pickerDate = rawValue ? formatDateTimePickerDate(rawValue) : '';
    result.pickerTime = rawValue ? formatDateTimePickerTime(rawValue) : '';
    result.displayDate = result.pickerDate;
    result.displayTime = result.pickerTime;
  }
  if (field.type === 'sequence' && Array.isArray(field.options)) {
    const idx = field.options.indexOf(rawValue);
    result.valueIndex = idx >= 0 ? idx : 0;
  }
  return result;
}

function validateProfileField(field = {}, rawValue) {
  const value = rawValue == null ? '' : String(rawValue).trim();

  if (field.required && !value) {
    return copy.format.required(field.label);
  }

  if (!value) {
    return '';
  }

  if (field.type === 'text') {
    const characterCount = Array.from(value).length;
    if (field.minLength != null && field.minLength !== '' && characterCount < field.minLength) {
      return copy.format.minimumCharacters(field.label, field.minLength);
    }
    if (field.maxLength != null && field.maxLength !== '' && characterCount > field.maxLength) {
      return copy.format.maximumCharacters(field.label, field.maxLength);
    }
  }

  if (field.type === 'number') {
    if (field.allowDecimal === false && !/^[+-]?\d+$/.test(value)) {
      return copy.format.integer(field.label);
    }
    const numberValue = Number(value);
    if (!Number.isFinite(numberValue)) {
      return copy.format.number(field.label);
    }
    if (field.numberRule === 'length_range') {
      const numericLength = getNumericLength(value);
      if (field.minDigits != null && field.minDigits !== '' && numericLength < field.minDigits) {
        return copy.format.minimumDigits(field.label, field.minDigits);
      }
      if (field.maxDigits != null && field.maxDigits !== '' && numericLength > field.maxDigits) {
        return copy.format.maximumDigits(field.label, field.maxDigits);
      }
    } else {
      if (field.minValue != null && field.minValue !== '' && numberValue < field.minValue) {
        return copy.format.minimumValue(field.label, field.minValue);
      }
      if (field.maxValue != null && field.maxValue !== '' && numberValue > field.maxValue) {
        return copy.format.maximumValue(field.label, field.maxValue);
      }
    }
  }

  if (field.type === 'sequence' && Array.isArray(field.options) && field.options.length && field.options.indexOf(value) === -1) {
    return copy.format.selectValid(field.label);
  }

  if (field.type === 'date' && !isValidDateString(value)) {
    return copy.format.check(field.label);
  }

  if (field.type === 'datetime' && !isValidDateTimeString(value)) {
    return copy.format.check(field.label);
  }

  if (field.type === 'phone' && !/^1[3-9]\d{9}$/.test(value)) {
    return copy.format.check(field.label);
  }

  if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return copy.format.check(field.label);
  }

  return '';
}

Page({
  behaviors: [pageKeyboardBehavior],
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度；
  // Pad 横屏的页签会在页面里吸顶，它的 top 也要跟着顶栏下移。
  applyNavigationBarMetrics() {
    const totalHeight = getNavigationBarMetrics().totalHeight;
    this.setData({ navTopPx: totalHeight, navStickyTopPx: totalHeight + 16 });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  data: {
    navigationTitle: copy.format.navigationTitle(''),
    navTopPx: 0,
    navStickyTopPx: 16,
    copy: copy.text,
    user: null,
    activeRole: '',
    hasUser: false,
    isAdminRole: false,
    heroName: copy.text.welcome,
    heroIdentity: copy.text.signedOut,
    heroSubtitle: copy.text.signInWithWechat,
    organizationName: '',
    currentActivity: null,
    scoringActivities: [],
    scoringActivitiesLoading: false,
    scoringActivitiesError: '',
    scoringExtension,
    objectiveBusy: false,
    objectiveScrollAnchor: '',
    objectiveScrollTop: 0,
    objectivePickerVisible: false,
    publicationActivity: null,
    currentActivityText: copy.text.loadingDots,
    activityPaused: false,
    activityEnded: false,
    targetGroups: [],
    selectedTargetId: '',
    targetsLoading: false,
    targetsEmptyText: copy.text.loadingDots,
    scoringStats: { total: 0, scored: 0, pending: 0 },
    userTabs: [],
    scoringEmpty: false,
    objectiveAvailable: null,
    objectiveAccessError: '',
    readFailed,
    managementAccessError: '',
    managementResolved: false,
    directoryAvailable: false,
    auditSubmissionsAvailable: false,
    auditPendingAvailable: false,
    auditHistoryAvailable: false,
    activeTab: '',
    hrProfile: emptyHrProfileState(),
    accountSecurity: emptyAccountSecurityState(),
    ...emptyPublicationState(),
    // Audit badge counts
    auditPendingCount: 0,
    auditMyCount: 0,
    auditApprovalHistoryCount: 0,
    auditCanVerify: false,
    auditVerificationResolved: false,
    auditVerificationFailed: false,
    canManageSubApp: false,
    managementSubApp: 'scoring',
    managementDialogVisible: false,
    managementLoadingText: '',
    managementKeyboardHeight: 0,
  },

  noop() {},

  onShow() {
    this._isPageVisible = true;
    const organizationState = orgSession.consume(this);
    const snapshot = organizationState.snapshot;
    const contextKey = [snapshot.role, snapshot.orgId, snapshot.contextId].join('::');
    const firstEntry = !this._homeContextKey;
    const organizationChanged = organizationState.changed
      || (!!this._homeContextKey && this._homeContextKey !== contextKey);
    this._homeContextKey = contextKey;
    this._orgContextSnapshot = organizationState.snapshot;
    const preservedTab = this.data.activeTab;
    if (organizationChanged) {
      orgSession.invalidateRequests(this);
      this._meritDraft = null;
      this._meritEditor = null;
      clearPublicationRows(this);
      this._publicationLoaded = false;
      this._objectiveEditing = false;
      this._objectiveRemoved = false;
      this._preferredOrgTab = preservedTab;
      this.setData({
        ...emptyPublicationState(),
        canManageSubApp: false,
        managementResolved: false,
        managementAccessError: '',
        directoryAvailable: false,
        auditSubmissionsAvailable: false,
        auditPendingAvailable: false,
        auditHistoryAvailable: false,
        objectiveAvailable: null,
        objectiveAccessError: '',
        objectiveBusy: false,
        objectivePickerVisible: false,
        scoringEmpty: false,
        activeTab: preservedTab,
        currentActivity: null,
        scoringActivities: [],
        publicationActivity: null,
        currentActivityText: copy.text.loadingDots,
        activityPaused: false,
        activityEnded: false
      });
    }
    this.refreshCurrentUser({ resetPageState: firstEntry || organizationChanged });
    this.loadManagementAccess();
    if (this._subApp === 'scoring' && (snapshot.role === 'user' || snapshot.role === 'admin')) {
      this.loadObjectiveAccess();
    }
    if (snapshot.role === 'user') {
      if (this._subApp === 'scoring') {
        this.loadScoringActivities({ preserveExisting: !organizationChanged && this.data.targetGroups.length > 0 });
      }
      if (firstEntry || organizationChanged) this.refreshUserFromCloud();
      if (this._subApp === 'hr') {
        this.loadUserHrProfile();
        this.loadAccountSecurity();
        deviceMetadataReport.start(this, () => this.loadAccountSecurity());
      }
    }
    this.loadOrganizationName();
  },

  onLoad(options) {
    this._requestedScoringActivityId = String(options && options.activityId || '');
    this._subApp = (options && options.subApp) || 'scoring';
    this._openManagementArea = !!(options && options.area === 'management');
    const patch = {};
    if (this.data.managementSubApp !== this._subApp) patch.managementSubApp = this._subApp;
    if (this._subApp === 'hr' && options.tab === 'directory') {
      this._preferredOrgTab = 'directory';
      patch.activeTab = 'directory';
      patch.contactKey = /^[a-f0-9]{96}$/.test(options.contactKey || '') ? options.contactKey : '';
    }
    if (Object.keys(patch).length) this.setData(patch);
    this._focusAccountSecurity = Boolean(options && options.section === 'account');
  },

  applySubAppFilter() {
    const subApp = this._subApp || 'scoring';
    const SUB_APP_USER_TABS = {
      scoring: ['scoring', 'objective', 'results', 'meritList'],
      hr: ['profile', 'directory'],
      audit: ['audit']
    };
    this._subAppAllowedTabs = SUB_APP_USER_TABS[subApp] || SUB_APP_USER_TABS.scoring;
    const SUB_APP_LABELS = { scoring: copy.text.scoring, hr: copy.text.hr, audit: copy.text.audit };
    this._subAppLabel = SUB_APP_LABELS[subApp] || '';
    const navigationTitle = copy.format.navigationTitle(this._subAppLabel);
    if (navigationTitle !== this.data.navigationTitle) this.setData({ navigationTitle });
  },

  // 资料、授权和公示可能先后返回。和本次变更一起更新页签，不从布局计算发起业务请求。
  rebuildUserTabs(finalizeOrgFallback, changes = {}) {
    if (!this._subAppAllowedTabs) this.applySubAppFilter();
    const state = { ...this.data, ...changes };
    const allowed = this._subAppAllowedTabs || ['scoring', 'objective', 'results', 'meritList'];
    const tabs = [];
    const results = state.hasViewPerm || (state.activeTab === 'results' && state.publicationResultsPending);
    const merit = state.hasMeritPerm || (state.activeTab === 'meritList' && state.publicationAccessLoading && state.publicationMeritPending);
    // 主观目录同时承载活动选择。若没有公示页可切换活动，不能因为一个活动没有任务就丢掉其他活动。
    const keepSelector = !results && !merit && state.scoringActivities.length > 1;
    // 评分任务先返回空名单或拒绝时，等待同一活动的公示和评优资格，避免短暂显示无权查看。
    const waitingForPublication = this._isPageVisible && state.scoringEmpty && !results && !merit
      && (state.publicationResultsPending || state.publicationMeritPending);
    if (allowed.includes('scoring') && state.activeRole !== 'admin' && !waitingForPublication
      && (!state.scoringEmpty || keepSelector || !(state.objectiveAvailable || results || merit || state.canManageSubApp))) {
      tabs.push({ key: 'scoring', label: copy.text.scoring });
    }
    if (allowed.includes('objective') && state.objectiveAvailable) tabs.push({ key: 'objective', label: objectiveCopy.title });
    if (allowed.includes('results') && results) tabs.push({ key: 'results', label: copy.text.results });
    if (allowed.includes('meritList') && merit) tabs.push({ key: 'meritList', label: copy.text.meritList });
    if (allowed.includes('profile')) tabs.push({ key: 'profile', label: directoryCopy.profile });
    if (allowed.includes('directory') && state.directoryAvailable) tabs.push({ key: 'directory', label: directoryCopy.title });
    if (allowed.includes('audit') && state.hasUser
      && (state.auditSubmissionsAvailable || state.auditPendingAvailable || state.auditHistoryAvailable || state.auditCanVerify)) {
      tabs.push({ key: 'audit', label: copy.text.audit });
    }
    if (state.canManageSubApp) tabs.push({ key: 'management', label: authorizationCopy.businessManagement });
    const preferredTab = this._preferredOrgTab;
    const canSelect = key => tabs.some(item => item.key === key);
    const activeTab = preferredTab && canSelect(preferredTab) ? preferredTab
      : canSelect(state.activeTab) ? state.activeTab : tabs.length ? tabs[0].key : '';
    // 换岗时恢复旧页签属于后台检查。读取失败保留原页签供重试，不推断组织是否开放该功能。
    const restoreFailed = preferredTab === 'results' ? state.publicationResultsFailed : state.publicationMeritFailed;
    if (preferredTab && (preferredTab === activeTab || (finalizeOrgFallback && ['results', 'meritList'].includes(preferredTab)
      && !state.scoringActivitiesError && !restoreFailed && !state.publicationMeritPending && !state.publicationResultsPending))) {
      this._preferredOrgTab = '';
    }
    const previous = this.data.userTabs || [];
    const patch = {};
    for (const key of Object.keys(changes)) {
      if (key !== 'activeTab' && changes[key] !== this.data[key]) patch[key] = changes[key];
    }
    if (previous.length !== tabs.length || tabs.some((item, i) => item.key !== previous[i].key || item.label !== previous[i].label)) {
      patch.userTabs = tabs;
    }
    if (activeTab !== this.data.activeTab) patch.activeTab = activeTab;
    if (Object.keys(patch).length) this.setData(patch);
  },

  refreshAuditEntry() {
    if (this._subApp !== 'audit' || !this.data.hasUser || this.data.isAdminRole) return;
    this.loadAuditBadgeCounts();
    this.loadAuditVerificationAccess();
  },

  refreshUserFromCloud() {
    const activeSession = orgSession.getSnapshot();
    const activeRole = activeSession.role || '';
    const activeOrgId = activeSession.orgId || '';

    if (activeRole !== 'user' || !activeOrgId) {
      return;
    }

    const request = orgSession.beginRequest(this, 'userProfile');
    authContext.refreshCatalog().then(() => {
      if (!orgSession.isRequestCurrent(this, request)) return;
      const activeContext = authContext.getActiveWorkContext();
      if (!activeContext || activeContext.organizationId !== activeOrgId || activeContext.role !== 'user') return;
      const profile = authContext.getRuntimeProfile('user')
        || authContext.normalizeProfile(activeContext);
      const storedProfile = this.updateStoredProfile('user', profile);

      if (this.data.activeRole === 'user') {
        const restored = !this.data.hasUser;
        this.rebuildUserTabs(false, {
          user: storedProfile,
          hasUser: true,
          heroName: storedProfile.name || copy.text.welcome,
          heroIdentity: getDisplayIdentity(storedProfile, 'user'),
          heroSubtitle: this._subAppLabel || ''
        });

        if (restored) this.refreshAuditEntry();
      }
    }).catch(() => {});
  },

  onHide() {
    this._isPageVisible = false;
    this._initialObjectiveDirectory = null;
    this._restoreManagementTab = this.data.activeTab === 'management';
    this._managementGeneration = (this._managementGeneration || 0) + 1;
    // 中断的公示复核不能沿用上次的完成标记，等新目录返回后再查。
    if (this.data.publicationAccessLoading || this.data.userDesigSaving || this.data.publicationMeritPending) {
      this._publicationLoaded = false;
    }
    if (this._meritEditor && this.data.showUserDesigPopup) {
      const editor = this._meritEditor;
      this._meritDraft = {
        activityId: (this.data.publicationActivity || {}).id, publicationId: editor.publicationId,
        kind: this.data.meritTargetKind, clauseIds: editor.clauseIds,
        selected: this.meritDraftSelection(),
        submitted: this.data.userDesigSaving || this.data.userDesigSaveUnknown ? editor.submitted : null,
        error: this.data.userDesigError
      };
    }
    this._meritEditor = null;
    this.setData({ managementDialogVisible: false, managementKeyboardHeight: 0,
      publicationAccessLoading: false, publicationResultsPending: false, publicationMeritPending: false,
      showUserDesigPopup: false, userDesigSaving: false, userDesigSaveUnknown: false,
      userDesigHrList: [], userDesigSelectedList: [], userDesigObjectIds: [] });
    deviceMetadataReport.cancel(this);
    orgSession.invalidateRequests(this);
  },

  onUnload() {
    this.onHide();
    this._meritDraft = null;
    clearPublicationRows(this);
  },

  refreshCurrentUser(options) {
    const settings = options || {};
    this.applySubAppFilter();
    const subAppLabel = this._subAppLabel || '';
    const activeSession = orgSession.getSnapshot();
    const activeRole = activeSession.role || '';
    const currentUser = activeRole ? authContext.getRuntimeProfile(activeRole) : null;
    const isAdminRole = activeRole === 'admin' && !(currentUser && currentUser.identityModel === 'unified');
    const patch = {
      activeRole,
      user: currentUser,
      hasUser: !!currentUser,
      isAdminRole,
      heroTone: activeRole === 'admin' ? 'admin' : 'blue',
      heroName: currentUser ? currentUser.name : copy.text.welcome,
      heroIdentity: getDisplayIdentity(currentUser, activeRole),
      heroSubtitle: currentUser ? subAppLabel : copy.text.signInWithWechat,
      activeTab: isAdminRole ? 'scoring' : this.data.activeTab,
      organizationName: activeSession.orgName || this.data.organizationName
    };
    if (settings.resetPageState) {
      Object.assign(patch, {
        targetGroups: [],
        selectedTargetId: '',
        targetsEmptyText: copy.text.loadingDots,
        targetsLoading: false,
        scoringStats: { total: 0, scored: 0, pending: 0 },
        hrProfile: emptyHrProfileState(),
        auditCanVerify: false,
        auditVerificationResolved: false,
        auditVerificationFailed: false,
        auditMyCount: 0,
        auditPendingCount: 0,
        auditApprovalHistoryCount: 0
      });
    }
    if (currentUser && !isAdminRole) {
      this.rebuildUserTabs(false, patch);
      this.refreshAuditEntry();
    } else this.setData(patch);
  },

  async confirmObjectiveDeparture() {
    if (this.data.objectiveBusy || this.data.objectivePickerVisible) return false;
    const panel = this.selectComponent('#objective-panel');
    if (!panel) return true;
    const allowed = await panel.confirmDeparture();
    return allowed && this.data.activeTab === 'objective' && this.selectComponent('#objective-panel') === panel;
  },

  async switchUserTab(e) {
    const tab = String(e.currentTarget.dataset.tab || '');
    if (this.data.objectiveBusy || this.data.userDesigSaving || !this.data.userTabs.some(item => item.key === tab) || tab === this.data.activeTab) {
      return;
    }
    if (this.data.activeTab === 'objective' && (!await this.confirmObjectiveDeparture()
      || !this.data.userTabs.some(item => item.key === tab))) return;
    // 授权或目录的迟到结果不能覆盖用户刚刚选定的页签。
    this._preferredOrgTab = '';
    this._openManagementArea = false;
    this._restoreManagementTab = false;

    if (this._objectiveRemoved && this.data.activeTab === 'objective') {
      this._objectiveRemoved = false;
      this.rebuildUserTabs(false, { objectiveAvailable: false, activeTab: tab });
    } else this.setData({ activeTab: tab });

    if (tab === 'profile' && this.data.activeRole === 'user' && !this.data.hrProfile.loaded && !this.data.hrProfile.loading) {
      this.loadUserHrProfile();
    }
    if (tab === 'profile' && this.data.activeRole === 'user' && !this.data.accountSecurity.loaded && !this.data.accountSecurity.loading) {
      this.loadAccountSecurity();
    }
    if (tab === 'audit') this.refreshAuditEntry();
    if (tab === 'results' || tab === 'meritList') {
      if (this.data.publicationActivity) {
        if (!this._publicationLoaded && !this.data.publicationAccessLoading) this.checkPublication();
      } else this.loadScoringActivities();
    }
  },

  async loadManagementAccess() {
    const generation = (this._managementGeneration || 0) + 1;
    this._managementGeneration = generation;
    const groups = {
      scoring: ['activities', 'templates', 'rules', 'results', 'publications'],
      hr: ['hrInfo', 'hrTemplates', 'departments', 'workGroups', 'identities', 'assignmentNatures'],
      audit: ['auditTemplates', 'auditStamps', 'auditSubmissions', 'auditVerification']
    };
    let allowed = false;
    let access;
    try {
      access = await readCurrentAuthorizationAccess();
      const profile = authContext.getRuntimeProfile(orgSession.getSnapshot().role);
      allowed = Boolean(access && (access.role === 'user' || profile && profile.identityModel === 'unified')
        && (groups[this._subApp] || []).some(tab => managementTabAllowed(access, tab)));
    } catch (error) {
      if (!this._isPageVisible || generation !== this._managementGeneration) return;
      if (!['authorization_forbidden', 'forbidden'].includes(error.code || error.status) && error.statusCode !== 403) {
        this.setData({ managementAccessError: authorizationCopy.managementUnavailable });
        return;
      }
    }
    if (!this._isPageVisible || generation !== this._managementGeneration) return;
    const patch = { canManageSubApp: allowed, managementResolved: true, managementAccessError: '' };
    if (this._subApp === 'hr') patch.directoryAvailable = hasCapability(access, 'contacts.entries.read');
    if (this._subApp === 'audit') {
      const member = access && access.role === 'user';
      patch.auditHistoryAvailable = Boolean(member && hasCapability(access, 'audit.submissions.read'));
      patch.auditSubmissionsAvailable = patch.auditHistoryAvailable || Boolean(member && hasCapability(access, 'audit.submissions.create'));
      patch.auditPendingAvailable = Boolean(member && hasCapability(access, 'audit.submissions.approve'));
    }
    if (allowed && (this._restoreManagementTab || this._openManagementArea)) patch.activeTab = 'management';
    this._openManagementArea = false;
    this._restoreManagementTab = false;
    this.rebuildUserTabs(false, patch);
    if (['management', 'directory'].includes(this._preferredOrgTab)) this._preferredOrgTab = '';
  },

  onManagementBusyChange(event) {
    const managementLoadingText = event.detail.text || '';
    if (managementLoadingText !== this.data.managementLoadingText) this.setData({ managementLoadingText });
  },

  onManagementDialogChange(event) {
    const managementDialogVisible = Boolean(event.detail.visible);
    const managementKeyboardHeight = Number(event.detail.keyboardHeight) || 0;
    if (managementDialogVisible === this.data.managementDialogVisible && managementKeyboardHeight === this.data.managementKeyboardHeight) return;
    this.setData({ managementDialogVisible, managementKeyboardHeight });
  },

  onObjectiveEntryError(event) {
    const { index, session } = event.detail;
    const panel = this.selectComponent('#objective-panel');
    if (!panel || this.data.activeTab !== 'objective') return;
    const current = () => this.data.activeTab === 'objective' && this.selectComponent('#objective-panel') === panel
      && panel.data.manual && panel.data.manual.entrySession === session && panel.data.manual.invalidIndex === index;
    const query = this.createSelectorQuery();
    query.select('#objective-scroll').boundingClientRect();
    query.select('#objective-scroll').scrollOffset();
    query.select('#objective-panel >>> #objective-answer-' + index).boundingClientRect();
    query.exec(result => {
      if (!current() || !result) return;
      const [body, offset, row] = result;
      if (!body || !offset || !row || (row.top >= body.top && row.bottom <= body.bottom)) return;
      const top = Math.max(0, Math.round(offset.scrollTop + row.top - body.top - 8));
      this.setData({ objectiveScrollTop: top === this.data.objectiveScrollTop ? top + 0.1 : top });
    });
  },

  onObjectiveScrollTop() {
    if (this.data.activeTab !== 'objective' || this.data.objectiveScrollAnchor) return;
    this.setData({ objectiveScrollTop: 0, objectiveScrollAnchor: 'objective-top' }, () => {
      this.setData({ objectiveScrollAnchor: '' });
    });
  },

  onReachBottom() {
    if (this.data.activeTab === 'objective') {
      const panel = this.selectComponent('#objective-panel');
      if (panel) panel.loadMoreScores();
      return;
    }
    if (this.data.activeTab !== 'management') return;
    const workbench = this.selectComponent('#management-workbench');
    if (workbench && typeof workbench.workbenchReachBottom === 'function') workbench.workbenchReachBottom();
  },

  async loadScoringActivities(options = {}) {
    const request = orgSession.beginRequest(this, 'scoringActivities');
    this.setData({ scoringActivitiesLoading: true, scoringActivitiesError: '' });
    try {
      const result = await callFunction({ name: 'listAccessibleScoreActivities', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (!result || result.status !== 'success' || !Array.isArray(result.list)) throw new Error('invalid_activity_directory');
      const selected = this._requestedScoringActivityId || (this.data.currentActivity || {}).id || '';
      this._requestedScoringActivityId = '';
      const activity = result.list.find(row => row.id === selected)
        || (selected ? null : result.list.find(row => row.isCurrent) || result.list[0]) || null;
      const changed = (this.data.currentActivity || {}).id !== (activity || {}).id;
      // 目录只提示哪些权限需要复核。撤权先清旧名单，新增权限必须等对应接口成功。
      const resultsChanged = activity && typeof activity.canViewResults === 'boolean' && activity.canViewResults !== this.data.hasViewPerm;
      const meritChanged = activity && typeof activity.canViewMeritList === 'boolean' && activity.canViewMeritList !== this.data.hasMeritPerm;
      const resetResults = changed || (resultsChanged && !activity.canViewResults);
      const resetMerit = changed || (meritChanged && !activity.canViewMeritList);
      if (this._meritDraft && this._meritDraft.activityId !== (activity || {}).id) this._meritDraft = null;
      if (changed) { orgSession.beginRequest(this, 'rateTargets'); this._publicationLoaded = false; }
      if (resetResults) clearPublicationRows(this);
      if (resetMerit) this._meritEditor = null;
      this.setData({
        ...(changed ? { scoringEmpty: false } : {}),
        ...(resetResults ? { ...emptyResultState(), publicationResultsPending: !!activity, publicationResultsFailed: false } : {}),
        ...(resetMerit ? { ...emptyMeritState(), publicationMeritPending: !!activity, publicationMeritFailed: false } : {}),
        scoringActivities: result.list, currentActivity: activity, publicationActivity: activity,
        currentActivityText: activity ? activity.name : copy.text.noActivity,
        activityPaused: Boolean(activity && activity.isPaused),
        activityEnded: Boolean(activity && activity.endDate && getSystemDate() > activity.endDate),
        scoringActivitiesError: selected && !activity ? scoringExtension.activityUnavailable : ''
      });
      if (activity) {
        this.fetchRateTargets('user', { preserveExisting: !changed && options.preserveExisting });
        const refreshBoth = !this._publicationLoaded || this.data.publicationAccessLoading
          || ['results', 'meritList'].includes(this.data.activeTab);
        if (refreshBoth || resultsChanged || meritChanged) {
          this.checkPublication({
            results: refreshBoth || resultsChanged, merit: refreshBoth || meritChanged,
            requestedResults: options.requestedResults === true
          });
        }
      } else {
        this.rebuildUserTabs(true, { scoringEmpty: !selected, targetGroups: [], targetsLoading: false,
          targetsEmptyText: scoringExtension.noVisibleActivities, scoringStats: { total: 0, scored: 0, pending: 0 }, ...emptyPublicationState() });
      }
    } catch (error) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      orgSession.beginRequest(this, 'rateTargets');
      clearPublicationRows(this);
      this.rebuildUserTabs(true, { currentActivity: null, publicationActivity: null, targetGroups: [], scoringEmpty: false,
        targetsLoading: false, scoringActivities: [], scoringActivitiesError: scoringExtension.activityLoadFailed,
        targetsEmptyText: copy.text.refreshTargetsLater,
        scoringStats: { total: 0, scored: 0, pending: 0 }, ...emptyPublicationState() });
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ scoringActivitiesLoading: false });
    }
  },

  // 刚读过的个人目录只交给本页首次挂载的录入面板一次，不经 setData 传输整套题目。
  takeObjectiveDirectory() {
    const initial = this._initialObjectiveDirectory;
    this._initialObjectiveDirectory = null;
    if (!initial || this.data.activeTab !== 'objective' || initial.expires < Date.now()
      || !orgSession.isRequestCurrent(this, initial.request)) return null;
    return initial.directory;
  },

  async loadObjectiveAccess() {
    this._initialObjectiveDirectory = null;
    const request = orgSession.beginRequest(this, 'objectiveAccess');
    const expires = Date.now() + 5000;
    try {
      const result = await callFunction({ name: 'listObjectiveScoreItems', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      const directory = readPersonalDirectory(result);
      const available = directory.items.length > 0;
      if (available && this.data.activeTab !== 'objective') this._initialObjectiveDirectory = { directory, request, expires };
      this.updateObjectiveAccess(available);
    } catch (error) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (error.statusCode === 403 || (error.data || {}).status === 'forbidden') this.updateObjectiveAccess(false);
      else this.setData({ objectiveAccessError: objectiveCopy.loadFailed });
    }
  },

  updateObjectiveAccess(available) {
    // 从文件选择器等页面回来时，不能让后台目录刷新销毁正在录入的草稿。
    if (!available && this.data.activeTab === 'objective' && (this._objectiveEditing || this.data.objectiveBusy)) {
      this._objectiveRemoved = true;
      return;
    }
    this._objectiveRemoved = false;
    this.rebuildUserTabs(false, { objectiveAvailable: available, objectiveAccessError: '' });
    if (this._preferredOrgTab === 'objective') this._preferredOrgTab = '';
  },

  onObjectiveDirectoryChange(event) {
    if (this.data.activeTab !== 'objective') return;
    this._initialObjectiveDirectory = null;
    orgSession.beginRequest(this, 'objectiveAccess');
    this.updateObjectiveAccess(event.detail.available);
  },

  onScoringRulesChanged() {
    if (!this._isPageVisible || this._subApp !== 'scoring') return;
    this.loadObjectiveAccess();
    if (this.data.activeRole === 'user') this.loadScoringActivities();
  },

  retryWorkspaceAccess() {
    if (this.data.managementAccessError) this.loadManagementAccess();
    if (this.data.auditVerificationFailed) this.loadAuditVerificationAccess();
    if (this.data.objectiveAccessError) this.loadObjectiveAccess();
    if (!this.data.publicationAccessLoading && ((this.data.publicationResultsFailed && !this.data.hasViewPerm)
      || (this.data.publicationMeritFailed && !this.data.hasMeritPerm))) this.retryPublication();
  },

  onObjectiveStateChange(event) {
    this._objectiveEditing = Boolean(event.detail.editing);
    if (this.data.objectiveBusy !== Boolean(event.detail.busy) ||
        this.data.objectivePickerVisible !== Boolean(event.detail.visible)) {
      this.setData({ objectiveBusy: Boolean(event.detail.busy), objectivePickerVisible: Boolean(event.detail.visible) });
    }
    if (this._objectiveRemoved && !this._objectiveEditing && !this.data.objectiveBusy) this.updateObjectiveAccess(false);
  },

  onScoringActivityChange(event) {
    if (this.data.scoringActivitiesLoading || this.data.showUserDesigPopup || this.data.publicationMeritPending) return;
    const id = event.detail.activityId;
    if (!(this.data.scoringActivities || []).some(row => row.id === id)) return;
    // 选定新活动时就作废旧请求，不能等新目录回来才停止旧活动的拒绝提示。
    orgSession.beginRequest(this, 'publication');
    orgSession.beginRequest(this, 'rateTargets');
    this._preferredOrgTab = '';
    this._requestedScoringActivityId = id;
    this.loadScoringActivities({ requestedResults: this.data.activeTab === 'results' });
  },

  loadCurrentActivity() {
    const request = orgSession.beginRequest(this, 'currentActivity');
    callFunction({
      name: 'getCurrentScoreActivity',
      success: (res) => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        const result = res.result || {};
        const activity = result.activity || null;
        this.setData({
          currentActivity: activity,
          currentActivityText: activity ? activity.name : copy.text.noActivity,
          activityPaused: activity ? !!activity.isPaused : false,
          activityEnded: Boolean(activity && activity.endDate && getSystemDate() > activity.endDate)
        });
      },
      fail: () => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.setData({
          currentActivity: null,
          currentActivityText: copy.text.noActivity,
          activityPaused: false,
          activityEnded: false
        });
      }
    });
  },

  loadLatestPublishedActivity() {
    return this.loadScoringActivities();
  },


  useCurrentActivityAsPublicationFallback() {
    const activity = this.data.currentActivity || null;
    if (!activity) return;
    this.setData({ publicationActivity: activity });
    this.checkPublication();
  },

  loadOrganizationName() {
    const storedName = orgSession.getSnapshot().orgName || '';
    if (storedName) {
      if (this.data.organizationName !== storedName) this.setData({ organizationName: storedName });
      return;
    }
    callFunction({
      name: 'getCurrentOrganization',
      success: (res) => {
        const result = res.result || {};
        const org = result.organization;
        const name = org && org.name ? org.name : '';
        this.setData({ organizationName: name });
        if (name) wx.setStorageSync('activeOrgName', name);
      },
      fail: () => {
        this.setData({ organizationName: '' });
      }
    });
  },

  onOrgTap() {
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  processRateTargetsResult(result, options) {
    const settings = options || {};
    if (result.status !== 'success' || !Array.isArray(result.targets)) {
      const unavailable = ['missing_rule', 'invalid_scorer', 'invalid_role', 'forbidden', 'no_permission'].includes(result.status);
      if (!unavailable && settings.preserveExisting && this.data.targetGroups.length) return;
      this.rebuildUserTabs(false, {
        scoringEmpty: unavailable,
        targetGroups: [],
        targetsEmptyText: scoreTaskStatusText(result.status),
        scoringStats: { total: 0, scored: 0, pending: 0 }
      });
      return;
    }

    const currentUser = result.scorer
      ? this.updateStoredProfile('user', result.scorer)
      : this.data.user;

    const targets = result.targets || [];
    const groupMap = Object.create(null);
    let scoredCount = 0;
    for (let i = 0; i < targets.length; i++) {
      const row = decorateScoringTarget(targets[i]);
      const identity = row.targetKind === 'object' ? row.groupName || ''
        : (row._roleTags.find(tag => tag.kind === 'identity') || {}).text || copy.text.unclassified;
      if (!groupMap[identity]) { groupMap[identity] = []; }
      groupMap[identity].push(row);
      if (targets[i].scoreStatus === 'scored') scoredCount++;
    }
    const groupKeys = Object.keys(groupMap);
    const targetGroups = groupKeys.map(function (identity) {
      return { identity: identity, targets: groupMap[identity] };
    });

    this.rebuildUserTabs(false, {
      scoringEmpty: !targets.length && !this.data.activityPaused && !this.data.activityEnded,
      user: currentUser,
      heroName: currentUser ? currentUser.name : this.data.heroName,
      heroIdentity: getDisplayIdentity(currentUser, 'user'),
      targetGroups,
      targetsEmptyText: targets.length ? '' : copy.text.noVisibleTargets,
      scoringStats: {
        total: targets.length,
        scored: scoredCount,
        pending: targets.length - scoredCount
      }
    });
  },

  fetchRateTargets(role, options) {
    const settings = options || {};
    const request = orgSession.beginRequest(this, 'rateTargets');
    const preserveVisibleTargets = settings.preserveExisting && this.data.targetGroups.length > 0;
    const loadingPatch = {
      targetsLoading: !preserveVisibleTargets,
      selectedTargetId: '',
      targetsEmptyText: this.data.targetGroups.length ? this.data.targetsEmptyText : copy.text.loadingTargets
    };
    if (!preserveVisibleTargets) {
      Object.assign(loadingPatch, {
        targetGroups: [],
        scoringStats: { total: 0, scored: 0, pending: 0 }
      });
    }
    this.setData(loadingPatch);

    callFunction({
      name: 'getRateTargets',
      data: { role, activityId: (this.data.currentActivity || {}).id || '' },
      success: (res) => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.processRateTargetsResult(res.result || {}, settings);
      },
      fail: (error) => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (error.statusCode === 403 || !settings.preserveExisting || !this.data.targetGroups.length) {
          this.rebuildUserTabs(false, {
            scoringEmpty: error.statusCode === 403,
            targetGroups: [],
            targetsEmptyText: error.statusCode === 403 ? copy.text.scoreTargetsDenied : copy.text.refreshTargetsLater,
            scoringStats: { total: 0, scored: 0, pending: 0 }
          });
        }
      },
      complete: () => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.setData({
          targetsLoading: false
        });
      }
    });
  },

  processHrProfileResult(result) {
    if (result.status !== 'success') {
      this.setData({
        hrProfile: Object.assign({}, this.data.hrProfile || emptyHrProfileState(), {
          loading: false,
          saving: false,
          loaded: true,
          errorText: getErrorText(result, copy.text.profileLoadFailed)
        })
      });
      return;
    }

    const template = result.template || null;
    const baseValues = result.values || {};
    const pendingValues = result.pendingValues || {};
    const formValues = result.auditStatus === 'pending'
      ? { ...baseValues, ...pendingValues }
      : { ...baseValues };
    const nextTemplate = template ? {
      ...template,
      modeText: describeProfile({ template }, copy.text).modeText,
      editMode: ['direct', 'audit', 'readonly'].indexOf(template.editMode) >= 0 ? template.editMode : 'readonly',
      fields: (template.fields || []).map((field) => normalizeDisplayField(field, formValues))
    } : null;

    this.setData({
      hrProfile: {
        loading: false,
        saving: false,
        loaded: true,
        template: nextTemplate,
        fieldsNotApplicable: result.profileFieldsNotApplicable === true,
        pendingValues,
        auditStatus: result.auditStatus || 'none',
        statusText: describeProfile(result, copy.text).statusText,
        completenessText: describeProfile(result, copy.text).completenessText,
        rejectionReason: result.rejectionReason || '',
        errorText: ''
      }
    });
  },

  loadUserHrProfile() {
    if (this.data.activeRole !== 'user' || !this.data.hasUser) {
      return;
    }

    const request = orgSession.beginRequest(this, 'hrProfile');
    this.setData({
      'hrProfile.loading': true,
      'hrProfile.errorText': ''
    });

    callFunction({
      name: 'getUserHrProfile',
      success: (res) => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.processHrProfileResult(res.result || {});
      },
      fail: (error) => {
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.setData({
          hrProfile: Object.assign({}, this.data.hrProfile || emptyHrProfileState(), {
            loading: false,
            saving: false,
            loaded: true,
            errorText: getErrorText(error, copy.text.profileLoadFailed)
          })
        });
      }
    });
  },

  retryUserHrProfile() {
    if (this.data.hrProfile && this.data.hrProfile.loading) return;
    this.loadUserHrProfile();
  },

  async loadAccountSecurity() {
    if (this.data.activeRole !== 'user' || !this.data.hasUser) return;
    const request = orgSession.beginRequest(this, 'accountSecurityInProfile');
    this.setData({ 'accountSecurity.loading': true });
    try {
      const result = await callFunction({ name: 'auth/security', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (!result || result.status !== 'success') {
        throw new Error((result && result.message) || copy.text.retryLater);
      }
      const policy = result.policy || {};
      this.setData({
        accountSecurity: Object.assign({}, this.data.accountSecurity, {
          loading: false,
          loaded: true,
          account: result.account || null,
          devices: decorateAccountDevices(result.devices, result.sessions),
          sessionMode: !Array.isArray(result.devices),
          allowRecoveryCode: Boolean(policy.allowRecoveryCode),
          allowPassphrase: Boolean(policy.allowPassphrase)
        })
      });
      if (this._focusAccountSecurity) {
        this._focusAccountSecurity = false;
        setTimeout(function() {
          wx.pageScrollTo({ selector: '#account-and-login', duration: 240 });
        }, 80);
      }
    } catch (error) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      this.setData({
        accountSecurity: Object.assign({}, this.data.accountSecurity, {
          loading: false,
          loaded: true
        })
      });
      showShortToast(getErrorText(error, copy.text.retryLater));
    }
  },

  onAccountPassphraseInput(e) {
    this.setData({ 'accountSecurity.passphrase': String(e.detail.value || '') });
  },

  async rotateAccountRecoveryCode() {
    const security = this.data.accountSecurity;
    if (security.savingCredential) return;
    this.setData({ 'accountSecurity.savingCredential': true });
    try {
      const result = await callFunction({
        name: 'auth/security/recovery-credential',
        data: { method: 'recovery_code' }
      });
      if (!result || result.status !== 'success' || !result.recoveryCode) {
        throw new Error((result && result.message) || copy.text.generationFailed);
      }
      this.setData({ 'accountSecurity.recoveryCode': result.recoveryCode });
    } catch (error) {
      showShortToast(getErrorText(error, copy.text.generationFailed));
    } finally {
      this.setData({ 'accountSecurity.savingCredential': false });
    }
  },

  copyAccountRecoveryCode() {
    const code = this.data.accountSecurity.recoveryCode;
    if (code) wx.setClipboardData({ data: code });
  },

  hideAccountRecoveryCode() {
    this.setData({ 'accountSecurity.recoveryCode': '' });
  },

  async saveAccountPassphrase() {
    const security = this.data.accountSecurity;
    if (security.savingCredential) return;
    if (!security.passphrase) {
      showShortToast(copy.text.passphraseRequired);
      return;
    }
    this.setData({ 'accountSecurity.savingCredential': true });
    try {
      const result = await callFunction({
        name: 'auth/security/recovery-credential',
        data: { method: 'passphrase', value: security.passphrase }
      });
      if (!result || result.status !== 'success') {
        throw new Error((result && result.message) || copy.text.saveFailed);
      }
      this.setData({ 'accountSecurity.passphrase': '' });
      showShortToast(copy.text.passphraseUpdated, 'success');
    } catch (error) {
      showShortToast(getErrorText(error, copy.text.saveFailed));
    } finally {
      this.setData({ 'accountSecurity.savingCredential': false });
    }
  },

  async revokeAccountDevice(e) {
    const rowKey = String((e.currentTarget.dataset || {}).rowKey || '');
    const device = (this.data.accountSecurity.devices || []).find((item) => item._rowKey === rowKey);
    if (!device || this.data.accountSecurity.revokingDeviceKey) return;
    const sessionId = String(device.sessionId || '');
    const deviceKey = String(device.deviceKey || '');
    const revokeKey = device._rowKey;
    this.setData({ 'accountSecurity.revokingDeviceKey': revokeKey });
    try {
      // 有 sessionId 说明服务端还没返回设备维度，退回单条吊销；否则按设备整体退出。
      const result = await callFunction({
        name: 'auth/security/sessions/revoke',
        data: sessionId ? { sessionId } : { deviceKey }
      });
      if (!result || (result.status !== 'success' && result.status !== 'not_found')) {
        throw new Error((result && result.message) || copy.text.retry);
      }
      const devices = (this.data.accountSecurity.devices || []).filter((item) => item._rowKey !== revokeKey);
      this.setData({ 'accountSecurity.devices': devices });
      showShortToast(this.data.accountSecurity.sessionMode ? copy.text.sessionEnded : copy.text.deviceSignedOut, 'success');
    } catch (error) {
      showShortToast(getErrorText(error, copy.text.retry));
    } finally {
      this.setData({ 'accountSecurity.revokingDeviceKey': '' });
    }
  },

  onHrProfileInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    const fields = [...((this.data.hrProfile.template && this.data.hrProfile.template.fields) || [])];
    if (!fields[index]) {
      return;
    }

    fields[index] = {
      ...fields[index],
      value: String(e.detail.value || '')
    };

    this.setData({
      'hrProfile.template.fields': fields
    });
  },

  onHrProfileOptionChange(e) {
    const fieldIndex = Number(e.currentTarget.dataset.index);
    const optionIndex = Number(e.detail.value);
    const fields = [...((this.data.hrProfile.template && this.data.hrProfile.template.fields) || [])];
    const field = fields[fieldIndex];
    const nextValue = field && Array.isArray(field.options) ? field.options[optionIndex] : '';
    if (!field || !nextValue) {
      return;
    }

    fields[fieldIndex] = {
      ...field,
      value: nextValue,
      displayValue: nextValue,
      valueIndex: optionIndex
    };

    this.setData({
      'hrProfile.template.fields': fields
    });
  },

  onHrProfileDateChange(e) {
    const index = Number(e.currentTarget.dataset.index);
    const fields = [...((this.data.hrProfile.template && this.data.hrProfile.template.fields) || [])];
    if (!fields[index]) {
      return;
    }

    fields[index] = {
      ...fields[index],
      value: String(e.detail.value || ''),
      displayValue: formatDateTextOnly(String(e.detail.value || ''))
    };

    this.setData({
      'hrProfile.template.fields': fields
    });
  },

  // 日期时间字段只能通过选择器录入：日期与时间分别选择后合成绝对时刻。
  onHrProfileDateTimeChange(e) {
    const index = Number(e.currentTarget.dataset.index);
    const part = String(e.currentTarget.dataset.part || '');
    const fields = [...((this.data.hrProfile.template && this.data.hrProfile.template.fields) || [])];
    const field = fields[index];
    if (!field || (part !== 'date' && part !== 'time')) {
      return;
    }
    const picked = String(e.detail.value || '');
    const nextDate = part === 'date' ? picked : (field.pickerDate || formatDateTimePickerDate(field.value) || '');
    const nextTime = part === 'time' ? picked : (field.pickerTime || formatDateTimePickerTime(field.value) || '');
    if (!nextDate) {
      return;
    }
    const instant = pickerToUtcIso(nextDate, nextTime || '00:00');
    fields[index] = {
      ...field,
      value: instant,
      displayValue: instant ? formatDateTimeText(instant) : '',
      pickerDate: nextDate,
      pickerTime: nextTime || '00:00',
      displayDate: nextDate,
      displayTime: nextTime || '00:00'
    };

    this.setData({
      'hrProfile.template.fields': fields
    });
  },

  submitHrProfile() {
    const hrProfile = this.data.hrProfile || emptyHrProfileState();
    const template = hrProfile.template;
    if (!template || !Array.isArray(template.fields) || !template.fields.length) {
      appToast.showToast({
        title: copy.text.noProfile,
        icon: 'none'
      });
      return;
    }

    if (template.editMode === 'readonly') {
      appToast.showToast({
        title: copy.text.contactAdminToEdit,
        icon: 'none'
      });
      return;
    }

    const values = {};
    for (let i = 0; i < template.fields.length; i += 1) {
      const field = template.fields[i];
      values[field.id] = field.value == null ? '' : String(field.value).trim();
      const errorMessage = validateProfileField(field, values[field.id]);
      if (errorMessage) {
        appToast.showToast({
          title: errorMessage,
          icon: 'none'
        });
        return;
      }
    }

    this.setData({
      'hrProfile.saving': true
    });

    callFunction({
      name: 'submitUserHrProfile',
      data: {
        values
      },
      success: (res) => {
        const result = res.result || {};
        if (result.status !== 'success') {
          showShortToast(getErrorText(result, copy.text.updateFailed));
          return;
        }

        showShortToast(copy.text.updated, 'success');
        this.loadUserHrProfile();
      },
      fail: () => {
        showShortToast(copy.text.updateFailed);
      },
      complete: () => {
        this.setData({
          'hrProfile.saving': false
        });
      }
    });
  },

  updateStoredProfile(role, profile) {
    const snapshot = orgSession.getSnapshot();
    const current = authContext.getRuntimeProfile(role) || {};
    const sameContext = current.contextId
      && current.contextId === snapshot.contextId
      && (!current.organizationId || current.organizationId === snapshot.orgId);
    const nextProfile = authContext.normalizeProfile(Object.assign(
      {}, sameContext ? current : {}, profile || {}, {
        contextId: snapshot.contextId,
        organizationId: snapshot.orgId,
        organizationName: snapshot.orgName || ''
      }
    ));
    return authContext.updateRuntimeProfile(role, nextProfile) || nextProfile;
  },

  selectTarget(e) {
    const { id, name, scoreStatus } = e.currentTarget.dataset;
    if (!id) return;
    const alreadyScored = scoreStatus === 'scored';
    if (!alreadyScored && this.data.activityPaused) {
      appToast.showToast({ title: copy.text.activityPaused, icon: 'none' });
      return;
    }
    const activity = this.data.currentActivity;
    if (activity && !alreadyScored) {
      const today = getSystemDate();
      if (activity.startDate) {
        if (today < activity.startDate) {
          appToast.showToast({ title: copy.text.activityNotStarted, icon: 'none' });
          return;
        }
      }
      if (activity.endDate) {
        if (today > activity.endDate) {
          appToast.showToast({ title: copy.text.activityEnded, icon: 'none' });
          return;
        }
      }
    }
    this.setData({ selectedTargetId: id });

    navigateToTrustedRoute(
      `/subpackages/scoring/pages/score/score?targetId=${encodeURIComponent(id)}&activityId=${encodeURIComponent((activity || {}).id || '')}`,
      {
        fail: () => {
        appToast.showToast({
          title: copy.format.reopenScorePage(name),
          icon: 'none'
        });
      }
      }
    );
  },

  goLogin() {
    wx.redirectTo({
      url: '/subpackages/main/pages/login/login'
    });
  },

  async goPortal() {
    if (this.data.activeTab === 'objective' && !await this.confirmObjectiveDeparture()) return;
    wx.redirectTo({
      url: '/subpackages/main/pages/portal/portal'
    });
  },

  goAdmin() {
    navigateToTrustedRoute('/subpackages/scoring/pages/admin/admin');
  },

  // ── Audit navigation ──
  goMySubmissions() {
    navigateToTrustedRoute('/subpackages/audit/pages/mySubmissions/mySubmissions');
  },

  goPendingApprovals() {
    navigateToTrustedRoute('/subpackages/audit/pages/pendingApprovals/pendingApprovals');
  },

  goMyApprovalHistory() {
    navigateToTrustedRoute('/subpackages/audit/pages/myApprovalHistory/myApprovalHistory');
  },

  goAuditVerification() {
    navigateToTrustedRoute('/subpackages/audit/pages/verification/verification');
  },

  async loadAuditVerificationAccess() {
    const request = orgSession.beginRequest(this, 'auditVerificationAccess');
    if (this.data.auditVerificationFailed || (!this.data.activeTab && this.data.auditVerificationResolved)) {
      this.setData({ auditVerificationFailed: false, auditVerificationResolved: false });
    }
    let canVerify = null;
    let issue;
    try {
      const result = await callFunction({ name: 'getAuditVerificationAccess', data: {} });
      if (result && result.status === 'success' && typeof result.canVerify === 'boolean') canVerify = result.canVerify;
      else issue = result;
    } catch (error) {
      issue = error;
    }
    if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
    // 只有明确的鉴权结果才能决定空白页是否提示无权查看，读取异常允许单独重试。
    if (issue && (issue.statusCode === 403
      || ['forbidden', 'authorization_forbidden', 'permission_denied', 'no_permission'].includes(issue.code || issue.status))) {
      canVerify = false;
    }
    this.rebuildUserTabs(false, {
      auditCanVerify: canVerify === true,
      auditVerificationResolved: canVerify !== null,
      auditVerificationFailed: canVerify === null
    });
  },

  async loadAuditBadgeCounts() {
    const request = orgSession.beginRequest(this, 'auditBadges');
    try {
      const res = await callFunction({ name: 'getUnreadCounts', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success') {
        const counts = {
          auditMyCount: res.mySubmissionsUnread || 0,
          auditPendingCount: res.pendingCount || 0,
          auditApprovalHistoryCount: res.myApprovalHistoryUnread || 0
        };
        if (Object.keys(counts).some(key => counts[key] !== this.data[key])) this.setData(counts);
      }
    } catch (e) {
      // 后台角标刷新失败，保留同一岗位最近一次成功的计数。
    }
  },

  async checkPublication(options = {}) {
    const activeRole = orgSession.getSnapshot().role || '';
    if (!this._isPageVisible || activeRole !== 'user') return;
    const activityId = this.data.publicationActivity ? this.data.publicationActivity.id : '';
    const request = orgSession.beginRequest(this, 'publication');
    if (!activityId) {
      clearPublicationRows(this);
      this.rebuildUserTabs(true, emptyPublicationState());
      return;
    }
    const changed = Boolean(this._publicationRows && this._publicationRows.activityId !== activityId);
    if (changed) clearPublicationRows(this);
    const loadResults = changed || options.results !== false;
    const loadMerit = options.merit !== false;
    const sameActivity = this._publicationRows && this.data.hasViewPerm && !this.data.publicationResultsFailed;
    this.rebuildUserTabs(false, { ...(changed ? emptyResultState() : {}),
      publicationAccessLoading: true, publicationResultsPending: loadResults, publicationMeritPending: loadMerit,
      publicationResultsFailed: !loadResults && this.data.publicationResultsFailed,
      publicationMeritFailed: !loadMerit && this.data.publicationMeritFailed });
    const current = () => this._isPageVisible && orgSession.isRequestCurrent(this, request)
      && activityId === ((this.data.publicationActivity || {}).id || '');
    // 直接复用请求 Promise，取消或失效的请求也能结束对应的加载状态。
    const readPublication = async (name, extra) => {
      try {
        const response = await callFunction({ name, data: { activityId, ...extra } });
        if (name === 'getPublicResults' && response.status === 'success'
          && !Array.isArray(response.groups) && !Array.isArray(response.results)) throw new Error('invalid_publication_results');
        return response;
      } catch (error) {
        if (error.statusCode === 403) return { status: 'no_permission' };
        throw error;
      }
    };
    const readResults = async () => {
    try {
      let res = await readPublication('getPublicResults', { batch: true });
      if (!current()) return;
      if (res.status === 'success') {
        const data = this.data;
        const retain = sameActivity && data.publicationTargetKind === (res.targetKind || 'person');
        if (!retain) this._publicationGroupPages = {};
        const filtered = retain && Boolean(data.resultFilterIdentity || data.resultFilterDepartment || data.resultFilterWorkGroup
          || data.resultFilterObjectGroup || data.resultFilterGrade || data.resultSearchText);
        this.showResultBatch(res, true, filtered);
        while (res.page && res.page.next) {
          const next = await readPublication('getPublicResults', { batch: true, cursor: res.page.next });
          if (!current()) return;
          if (next.status !== 'success') {
            res = next;
            break;
          }
          const restarted = next.page && !next.page.offset;
          if (restarted) this._publicationGroupPages = {};
          res = publicationView.appendResultBatch(res, next);
          this.showResultBatch(res, restarted, filtered);
        }
      }
      if (['no_permission', 'not_published', 'forbidden', 'not_bound', 'activity_not_found', 'auth_failed'].includes(res.status)) {
        clearPublicationRows(this);
        this.setData(emptyResultState());
        if (options.requestedResults && this.data.activeTab === 'results' && ['no_permission', 'forbidden'].includes(res.status)) {
          appToast.showModal({ content: noViewPermission, showCancel: false });
        }
      } else if (res.status !== 'success') {
        this.setData({ publicationResultsFailed: true });
      }
    } catch (e) {
      if (current()) this.setData({ publicationResultsFailed: true });
    } finally {
      if (current()) {
        this.rebuildUserTabs(true, { publicationResultsPending: false });
      }
    }
    };

    const readMerit = async () => {
    try {
      const mlRes = await readPublication('getPublicMeritList');
      if (!current()) return;
      if (mlRes.status === 'success' && Array.isArray(mlRes.meritList)) {
        this.showMeritList(mlRes);
        this.restoreMeritDraft();
      } else if (['not_published', 'activity_not_found', 'no_permission', 'forbidden'].includes(mlRes.status)) {
        this._meritEditor = null;
        this.setData(emptyMeritState());
        this.restoreMeritDraft(mlRes.status);
      } else {
        this.setData({ publicationMeritFailed: true });
      }
    } catch (e) {
      if (current()) this.setData({ publicationMeritFailed: true });
    } finally {
      if (current()) {
        this.rebuildUserTabs(true, { publicationMeritPending: false });
      }
    }
    };

    await Promise.all([loadResults && readResults(), loadMerit && readMerit()]);
    if (current()) {
      this._publicationLoaded = true;
      this.setData({ publicationAccessLoading: false });
    }
  },

  showResultBatch(res, reset, filtered = false) {
        const objectMode = res.targetKind === 'object';
        // 分组公示在各组返回展示方式，旧平铺结果才从顶层读取。
        const groups = res.groups || [];
        const displayMode = groups.length
          ? (groups.every(group => group.displayMode === 'grade') ? 'grade' : 'score')
          : res.displayMode || 'score';
        const isGrade = displayMode === 'grade';
        const flatResults = res.results || [];

        // 分页接口按组内名次输出；续页只转换新到的条目。旧接口仍在本地排序。
        const previous = res.page && !reset && this._publicationRows
          ? new Map(this._publicationRows.groups.map(group => [group.clauseId, group.members]))
          : new Map();
        const enrichedGroups = groups.map(group => {
          const retained = previous.get(group.clauseId) || [];
          const members = retained.concat((group.members || []).slice(retained.length).map((m, index) => ({
            ...publicationView.memberView(m),
            resultKey: m.objectId || m.assignmentId || m.id || group.clauseId + ':' + (retained.length + index),
            sortScore: typeof m.sortScore === 'number' ? m.sortScore : (parseFloat(m.finalScore) || 0)
          })));
          if (!res.page && group.displayMode !== 'grade') members.sort((a, b) => (b.sortScore || 0) - (a.sortScore || 0));
          return { ...group, members, objectCountText: copy.text.publicationObjectCountValue.replace('{count}', group.memberCount == null ? members.length : group.memberCount), groupLabel: publicationView.groupTitle(group, copy.text, scoringExtension),
            identityLabel: publicationView.groupIdentity(group) };
        });

        // Build flat results from all groups for filtering compatibility
        const allMembers = [];
        enrichedGroups.forEach(g => { g.members.forEach(m => { allMembers.push(m); }); });

        // Legacy: if server returned flat results
        let sorted = [];
        if (flatResults.length && !enrichedGroups.length) {
          const results = flatResults.map((r, index) => ({
            ...publicationView.memberView(r),
            resultKey: r.objectId || r.assignmentId || r.id || String(index),
            finalScore: isGrade ? '' : (typeof r.finalScore === 'number' ? r.finalScore.toFixed(3) : (r.finalScore || '0.000')),
            sortScore: typeof r.sortScore === 'number' ? r.sortScore : (parseFloat(r.finalScore) || 0)
          }));
          sorted = isGrade ? results : results.sort((a, b) => (b.sortScore || 0) - (a.sortScore || 0));
        }
        sorted.forEach((item, idx) => { item.rank = idx + 1; });
        const members = enrichedGroups.length ? allMembers : sorted;

        // Grade distribution from all members (for grade filter chips)
        const gradeCountMap = new Map();
        members.forEach(r => {
          const g = r.grade || (isGrade ? copy.text.unrated : '');
          if (g) gradeCountMap.set(g, (gradeCountMap.get(g) || 0) + 1);
        });
        const gradeDistribution = Array.from(gradeCountMap.entries())
          .map(([grade, count]) => ({ grade, count, objectCountText: copy.text.publicationObjectCountValue.replace('{count}', count) }));

        let fullStats = res.page && res.page.stats;
        if (!res.page) {
          const hasGrades = isGrade || enrichedGroups.some(group => group.displayMode === 'grade') || members.some(member => member.grade);
          const scores = hasGrades ? [] : members.map(r => parseFloat(r.finalScore) || 0);
          fullStats = {
            count: members.length,
            maxScore: scores.length ? Math.max(...scores).toFixed(1) : '--',
            avgScore: scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : '--'
          };
        }

        // Extract filter options from all members
        const idSet = new Set(); const deptSet = new Set();
        members.forEach(r => { if (r.identity) idSet.add(r.identity); if (r.department) deptSet.add(r.department); });
        const resultIdentities = Array.from(idSet).sort();
        const resultDepartments = Array.from(deptSet).sort();
        const workGroups = workGroupScope.namedGroups(members);
        this._publicationRows = { activityId: (this.data.publicationActivity || {}).id, flat: sorted, groups: enrichedGroups, workGroups };
        const kind = objectMode ? 'object' : 'person';
        const retain = filtered && kind === this.data.publicationTargetKind;
        // 选项可能只出现在最后一批。此时保留原选择，避免中途离页丢失筛选或展示未筛选的首批。
        if (retain && res.page && res.page.next) {
          if (reset) this.setData({ hasPublication: false, filteredResults: [], filteredGroups: [] });
          return;
        }
        const resultObjectGroups = [...new Set(members.map(row => row.groupName).filter(Boolean))].sort();
        const data = this.data;
        const department = retain && resultDepartments.includes(data.resultFilterDepartment) ? data.resultFilterDepartment : '';
        const selected = { label: data.resultFilterWorkGroup, departmentName: data.resultWorkGroupDepartment };
        const filter = workGroupScope.scopedFilter(workGroups, department, retain ? selected : null, '');
        const patch = {
          publicationTargetKind: kind,
          publicationCountText: copy.text.publicationObjectCount.replace('{count}', res.page ? res.page.total : members.length),
          resultObjectGroups, publicationMemberCount: res.page ? res.page.total : members.length,
          hasPublication: true, hasViewPerm: true, statsData: fullStats, displayMode, gradeDistribution,
          resultIdentities, resultDepartments, resultWorkGroups: filter.options.slice(1),
          resultFilterDepartment: department,
          resultFilterWorkGroup: filter.selected.label, resultWorkGroupDepartment: filter.selected.departmentName,
          resultFilterIdentity: retain && resultIdentities.includes(data.resultFilterIdentity) ? data.resultFilterIdentity : '',
          resultFilterObjectGroup: retain && resultObjectGroups.includes(data.resultFilterObjectGroup) ? data.resultFilterObjectGroup : '',
          resultFilterGrade: retain && isGrade && gradeDistribution.some(row => row.grade === data.resultFilterGrade) ? data.resultFilterGrade : '',
          resultSearchText: retain ? data.resultSearchText : ''
        };
        if (retain) return this.applyResultFilters(false, { ...patch, publicationResultsPending: false });
        this.setData({ ...patch, filteredResults: sorted, filteredStatsData: fullStats,
          filteredGroups: visibleResultPages(this, enrichedGroups) });
  },

  showMeritList(response) {
    const roster = response.meritList || [];
    const objectMode = response.targetKind === 'object';
    const effectiveCopy = objectMode ? scoringExtension.objectAwardSelection : awardCopy;
    const groups = publicationView.awardGroups(response, copy, effectiveCopy, scoringExtension);
    const summary = publicationView.awardSummary(groups, roster, copy, objectMode ? scoringExtension : null);
    if (objectMode) {
      summary.departmentCount = new Set(roster.map(row => row.groupName).filter(Boolean)).size;
    }
    const canEditMerit = response.canDesignate === true;
    this.setData({
      meritTargetKind: objectMode ? 'object' : 'person',
      meritRuleGroups: groups,
      meritSummary: summary,
      savedMeritRefreshText: effectiveCopy.savedNotRefreshed,
      hasMeritPerm: response.canViewMeritList === true || canEditMerit,
      canEditMerit,
      userDesigCandidates: response.designationCandidates || [],
      userDesigPubId: response.publicationId || '',
      savedMeritRefreshFailed: false
    });
  },

  async refreshMeritAfterSave() {
    const activityId = (this.data.publicationActivity || {}).id;
    if (!activityId || this.data.publicationMeritPending) return;
    const request = orgSession.beginRequest(this, 'meritAfterSave');
    const unknown = this.data.userDesigSaveUnknown && this._meritEditor;
    const current = () => orgSession.isRequestCurrent(this, request)
      && activityId === (this.data.publicationActivity || {}).id;
    this.setData({ publicationMeritPending: true });
    try {
      const response = await callFunction({ name: 'getPublicMeritList', data: { activityId } });
      if (!current()) return;
      if (response.status === 'success' && Array.isArray(response.meritList)) {
        const draft = unknown && unknown === this._meritEditor && this.meritDraftSelection();
        const kind = this.data.meritTargetKind;
        this.showMeritList(response);
        if (draft) {
          const group = this.meritGroupForClauses(unknown.clauseIds);
          if (!group || !this.data.canEditMerit || kind !== this.data.meritTargetKind || response.publicationId !== unknown.publicationId) {
            this.closeUserDesignation();
            if (this.data.canEditMerit) showActionIssue('changed');
            else showMeritUnavailable('forbidden', true);
          } else if (publicationView.awardSavedMatches(group, unknown.submitted)
            && publicationView.awardSavedMatches(group, draft)) {
            this.closeUserDesignation();
            appToast.showToast({ title: this.meritCopy().saveSuccess, icon: 'success' });
          } else {
            this.showUserDesignation(group, draft, this.meritCopy().savedListDiffers);
          }
        }
      } else if (['no_permission', 'not_published', 'activity_not_found', 'forbidden'].includes(response.status)) {
        this.showMeritList({});
        if (unknown && unknown === this._meritEditor) {
          this.closeUserDesignation();
          showMeritUnavailable(response.status, true);
        } else if (this.data.activeTab === 'meritList' && ['not_published', 'activity_not_found'].includes(response.status)) {
          showMeritUnavailable(response.status, false);
        }
        this.rebuildUserTabs(true);
      } else if (!unknown) {
        this.setData({ savedMeritRefreshFailed: true });
      }
    } catch (error) {
      if (current()) {
        if (error.statusCode === 403 || ['forbidden', 'no_permission'].includes(error.status)) {
          this.showMeritList({});
          if (unknown && unknown === this._meritEditor) {
            this.closeUserDesignation();
            showMeritUnavailable('forbidden', true);
          }
          this.rebuildUserTabs(true);
        } else if (!unknown) {
          this.setData({ savedMeritRefreshFailed: true });
        }
      }
    } finally {
      if (current()) this.setData({ publicationMeritPending: false });
    }
  },


  retryPublication() {
    if (this.data.publicationAccessLoading) return;
    if (!this.data.publicationActivity) return this.loadScoringActivities();
    this.checkPublication({ results: this.data.publicationResultsFailed, merit: this.data.publicationMeritFailed,
      requestedResults: this.data.activeTab === 'results' });
  },

  applyResultFilters(resetPage = true, patch = {}) {
    if (resetPage && (this.data.publicationResultsPending || this.data.publicationResultsFailed)) return;
    if (resetPage) this._publicationGroupPages = {};
    const { flat: base, groups: baseGroups } = this._publicationRows || { flat: [], groups: [] };
    const filters = { ...this.data, ...patch };
    const idFilter = filters.resultFilterIdentity || '';
    const deptFilter = filters.resultFilterDepartment || '';
    const wgFilter = filters.resultFilterWorkGroup || '';
    const wgDepartment = filters.resultWorkGroupDepartment || '';
    const gradeFilter = filters.resultFilterGrade || '';
    const objectGroupFilter = filters.resultFilterObjectGroup || '';
    const searchText = (filters.resultSearchText || '').trim().toLowerCase();

    const memberMatches = function(r) {
      if (objectGroupFilter && r.groupName !== objectGroupFilter) return false;
      if (idFilter && r.identity !== idFilter) return false;
      if (deptFilter && r.department !== deptFilter) return false;
      if (wgFilter && (r.workGroup !== wgFilter || (r.department || '') !== wgDepartment)) return false;
      if (gradeFilter && (r.grade || copy.text.unrated) !== gradeFilter) return false;
      if (searchText) {
        const s = searchText;
        if ((r.name || '').toLowerCase().indexOf(s) < 0 &&
            (r.identity || '').toLowerCase().indexOf(s) < 0 &&
            (r.department || '').toLowerCase().indexOf(s) < 0 &&
            (r.workGroup || '').toLowerCase().indexOf(s) < 0 &&
            (r.groupName || '').toLowerCase().indexOf(s) < 0 &&
            (r.description || '').toLowerCase().indexOf(s) < 0) return false;
      }
      return true;
    };

    // Flat filtered results (legacy)
    const filtered = base.filter(memberMatches).map((item, index) => ({ ...item, rank: index + 1 }));

    // Filtered groups
    const filtering = idFilter || deptFilter || wgFilter || objectGroupFilter || gradeFilter || searchText;
    const filteredGroups = filtering ? baseGroups.map(group => {
      const members = group.members.filter(memberMatches);
      return { ...group, members, memberCount: members.length, objectCountText: copy.text.publicationObjectCountValue.replace('{count}', members.length) };
    }).filter(group => group.memberCount) : baseGroups;

    // Stats from all filtered members
    const allFiltered = [];
    filteredGroups.forEach(g => { g.members.forEach(m => { allFiltered.push(m); }); });
    if (!allFiltered.length) filtered.forEach(item => allFiltered.push(item));

    // 等第分布来自整份公示，切换等第后保留其他可选项。未评级的成员也不能作为零分统计。
    const hasAnyGrade = filters.displayMode === 'grade' || filteredGroups.some(group => group.displayMode === 'grade')
      || allFiltered.some(r => r.grade);
    let filteredStatsData;
    if (hasAnyGrade) {
      filteredStatsData = { count: allFiltered.length, maxScore: '--', avgScore: '--' };
    } else {
      const scores = allFiltered.map(r => parseFloat(r.finalScore) || 0).filter(s => !isNaN(s));
      filteredStatsData = {
        count: allFiltered.length,
        maxScore: scores.length ? Math.max(...scores).toFixed(1) : '--',
        avgScore: scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : '--'
      };
    }
    this.setData({
      ...patch,
      filteredResults: filtered,
      filteredGroups: visibleResultPages(this, filteredGroups),
      filteredStatsData: filters.publicationResultsPending || filters.publicationResultsFailed ? this.data.statsData : filteredStatsData
    });
  },
  changeResultGroupPage(e) {
    const { clauseId, step } = e.currentTarget.dataset;
    const group = this.data.filteredGroups.find(item => item.clauseId === clauseId);
    if (!group) return;
    this._publicationGroupPages[clauseId] = group.page + Number(step);
    this.applyResultFilters(false);
    wx.pageScrollTo({ selector: '#publication-group-' + clauseId, duration: 0, offsetTop: -(this.data.navStickyTopPx || 0) });
  },
  toggleResultGroup(e) {
    const clauseId = e.currentTarget.dataset.clauseId || '';
    this.setData({ expandedResultGroupClauseId: this.data.expandedResultGroupClauseId === clauseId ? '' : clauseId });
  },

  onResultFilterClear() {
    this.applyResultFilters(true, { resultFilterIdentity: '', resultFilterDepartment: '', resultFilterWorkGroup: '', resultWorkGroupDepartment: '',
      resultWorkGroups: (this._publicationRows || {}).workGroups || [], resultFilterObjectGroup: '', resultFilterGrade: '', resultSearchText: '' });
  },

  onResultFilterIdentity(e) {
    const val = e.currentTarget.dataset.value || '';
    this.applyResultFilters(true, { resultFilterIdentity: val === this.data.resultFilterIdentity ? '' : val });
  },

  onResultFilterDepartment(e) {
    const val = e.currentTarget.dataset.value || '';
    const department = val === this.data.resultFilterDepartment ? '' : val;
    const selected = { label: this.data.resultFilterWorkGroup, departmentName: this.data.resultWorkGroupDepartment };
    const filter = workGroupScope.scopedFilter((this._publicationRows || {}).workGroups || [], department, selected, '');
    this.applyResultFilters(true, { resultFilterDepartment: department, resultWorkGroups: filter.options.slice(1),
      resultFilterWorkGroup: filter.selected.label, resultWorkGroupDepartment: filter.selected.departmentName });
  },

  onResultFilterWorkGroup(e) {
    const val = e.currentTarget.dataset.value || '';
    const department = e.currentTarget.dataset.department || '';
    if (val && !this.data.resultWorkGroups.some(group => group.label === val && group.departmentName === department)) return;
    const clear = val === this.data.resultFilterWorkGroup && department === this.data.resultWorkGroupDepartment;
    this.applyResultFilters(true, { resultFilterWorkGroup: clear ? '' : val, resultWorkGroupDepartment: clear ? '' : department });
  },

  onResultFilterObjectGroup(e) {
    const value = e.currentTarget.dataset.value || '';
    this.applyResultFilters(true, { resultFilterObjectGroup: value === this.data.resultFilterObjectGroup ? '' : value });
  },

  meritCopy() { return this.data.meritTargetKind === 'object' ? scoringExtension.objectAwardSelection : awardCopy; },

  onResultFilterGrade(e) {
    const val = e.currentTarget.dataset.value || '';
    if (this.data.displayMode !== 'grade' || !this.data.gradeDistribution.some(row => row.grade === val)) return;
    this.applyResultFilters(true, { resultFilterGrade: val === this.data.resultFilterGrade ? '' : val });
  },

  onResultSearchInput(e) {
    this.applyResultFilters(true, { resultSearchText: e.detail.value || '' });
  },

  onResultSearchClear() {
    this.applyResultFilters(true, { resultSearchText: '' });
  },

  meritPickerState(group, draft) {
    const objectMode = this.data.meritTargetKind === 'object';
    const picker = publicationView.awardPicker(group, this.data.userDesigCandidates);
    // 已存名单与可选目录分开处理。离任或停用的项仍留在已选区，须明确移除。
    const ids = draft || group.members.map(row => objectMode
      ? row.targetObjectId || row.objectId : row.targetAssignmentId || row.assignmentId).filter(Boolean);
    const selected = [...new Set(ids)];
    return {
      userDesigHrList: picker.options,
      userDesigSelectedList: objectMode ? [] : selected,
      userDesigObjectIds: objectMode ? selected : [],
      userDesigQuota: group.quota,
      userDesigNotice: publicationView.awardSelectionNotice(group, selected.length, this.meritCopy())
    };
  },

  meritGroupForClauses(clauseIds) {
    return this.data.meritRuleGroups.find(item => item.clauses.length === clauseIds.length
      && item.clauses.every(clause => clauseIds.includes(clause.id)));
  },

  meritDraftSelection() {
    const object = this.data.meritTargetKind === 'object';
    const picker = this.selectComponent && this.selectComponent(object ? '#merit-object-draft' : '#merit-person-draft');
    const selected = picker && picker.data && (object ? picker.data.selected : picker.data.draftKeys);
    return (selected || this._meritEditor.submitted ||
      (object ? this.data.userDesigObjectIds : this.data.userDesigSelectedList)).slice();
  },

  // 草稿仅驻留在当前页面。后台恢复必须以新读取的授权、条件和候选目录为准。
  restoreMeritDraft(status) {
    const draft = this._meritDraft;
    if (!draft) return;
    this._meritDraft = null;
    if (this.data.activeTab !== 'meritList' || draft.activityId !== (this.data.publicationActivity || {}).id) return;
    if (!this.data.canEditMerit) return showMeritUnavailable(status, draft.submitted);
    const group = this.meritGroupForClauses(draft.clauseIds);
    if (!group || draft.kind !== this.data.meritTargetKind || draft.publicationId !== this.data.userDesigPubId) {
      return showActionIssue('changed');
    }
    if (draft.submitted && publicationView.awardSavedMatches(group, draft.submitted)
      && publicationView.awardSavedMatches(group, draft.selected)) {
      appToast.showToast({ title: this.meritCopy().saveSuccess, icon: 'success' });
      return;
    }
    this.showUserDesignation(group, draft.selected, draft.submitted ? this.meritCopy().savedListDiffers : draft.error);
  },

  openUserDesignation(e) {
    if (this.data.showUserDesigPopup || this.data.scoringActivitiesLoading || this.data.publicationMeritPending || this.data.userDesigSaving) return;
    if (this.data.savedMeritRefreshFailed || this.data.publicationMeritFailed) return showActionIssue('unavailable');
    if (!this.data.canEditMerit) return showActionIssue('forbidden');
    const group = this.data.meritRuleGroups.find(item => item.key === e.currentTarget.dataset.groupKey);
    if (!group || !group.clauses.length || !this.data.userDesigPubId) return showActionIssue('changed');
    this.showUserDesignation(group);
  },

  showUserDesignation(group, selected, error = '') {
    const picker = this.meritPickerState(group, selected);
    this._meritEditor = { group, clauseIds: group.clauses.map(clause => clause.id), publicationId: this.data.userDesigPubId };
    this.setData({
      ...picker,
      showUserDesigPopup: true,
      userDesigError: error,
      userDesigSaveUnknown: false
    });
  },

  closeUserDesignation() {
    if (this.data.userDesigSaving) return;
    this._meritEditor = null;
    this.setData({ showUserDesigPopup: false, userDesigSaveUnknown: false });
  },

  onUserDesignationChange(e) {
    if (!this._meritEditor || this.data.userDesigSaving || this.data.userDesigSaveUnknown) return;
    this.setData({
      userDesigNotice: publicationView.awardSelectionNotice(this._meritEditor.group, e.detail.count, this.meritCopy()),
      userDesigError: ''
    });
  },

  async confirmSharedUserDesignation(e) {
    const editor = this._meritEditor;
    if (!editor || !editor.publicationId || this.data.userDesigSaving || this.data.userDesigSaveUnknown) return;
    const objectMode = this.data.meritTargetKind === 'object';
    const keys = e.detail && (objectMode ? e.detail.ids : e.detail.keys);
    if (!Array.isArray(keys) || this.data.userDesigPubId !== editor.publicationId) return showActionIssue('changed');
    const allowed = new Set(this.data.userDesigHrList.map(row => objectMode ? row.id : row.assignmentId));
    if (keys.some(id => !id || !allowed.has(id))) return showActionIssue('changed');
    const designationAssignmentIds = [...new Set(keys)];
    const selected = designationAssignmentIds.length;
    const mismatch = publicationView.awardSelectionNotice(editor.group, selected, this.meritCopy());
    if (mismatch) {
      this.setData({ userDesigNotice: mismatch, userDesigError: '' });
      appToast.showToast({ title: mismatch, icon: 'none' });
      return;
    }
    const activityId = (this.data.publicationActivity || {}).id;
    const request = orgSession.beginRequest(this, 'meritSave');
    editor.submitted = designationAssignmentIds;
    const current = () => orgSession.isRequestCurrent(this, request)
      && this._meritEditor === editor && activityId === (this.data.publicationActivity || {}).id;
    this.setData({ userDesigSaving: true, userDesigError: '' });
    try {
      const result = await callFunction({
        name: 'submitMeritListDesignations',
        data: { clauseIds: editor.clauseIds, clauseId: editor.clauseIds[0], publicationId: editor.publicationId, ...(objectMode ? { designationObjectIds: designationAssignmentIds } : { designationAssignmentIds }) }
      });
      if (!current()) return;
      if (result.status !== 'success') {
        const title = publicationView.awardSaveNotice(result, editor.group, selected, this.meritCopy());
        this.setData({ userDesigError: title });
        appToast.showToast({ title, icon: 'none' });
        return;
      }
      appToast.showToast({ title: this.meritCopy().saveSuccess, icon: 'success' });
      this.setData({ showUserDesigPopup: false });
      await this.refreshMeritAfterSave();
    } catch (error) {
      if (current() && !error.silent) {
        const unknown = publicationView.awardSaveIsUnknown(error);
        const title = unknown ? this.meritCopy().saveResultUnknown
          : publicationView.awardSaveNotice(error, editor.group, selected, this.meritCopy());
        this.setData({ userDesigSaveUnknown: unknown, userDesigError: title });
        appToast.showToast({ title, icon: 'none' });
      }
    } finally {
      if (current()) {
        if (!this.data.showUserDesigPopup) this._meritEditor = null;
        this.setData({ userDesigSaving: false });
      }
    }
  }

});
