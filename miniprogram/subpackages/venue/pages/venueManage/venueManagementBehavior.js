const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const appToast = require('../../../../utils/appToast');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const calendarDateTime = require('../../../../utils/dateTime');
const factsCopy = require('../../../../locales/zh-CN/venueFacts');
const calendarCopy = require('../../../../locales/zh-CN/calendar');
const natureCopy = require('../../../../locales/zh-CN/identityNatureRelations');
const pickerCopy = require('../../../../locales/zh-CN/personnelPicker');
const personnelModel = require('../../package-resources/components/personnel-picker/personnelPickerModel');
const responseMessages = require('../../../../locales/zh-CN/responseMessages');
const selectionCopy = require('../../package-resources/locales/zh-CN/scoringExtension');
const workGroupScope = require('../../package-resources/utils/workGroupScope');

// 正常回读直接展示列表。回读失败时，在同一条消息中区分已保存和未刷新。
function showVenueReadFailure(savedTitle, content) {
  if (typeof savedTitle === 'string') appToast.showModal({ title: savedTitle, content, showCancel: false });
  else showShortToast(content);
}

function showVenueBookingWriteFailure(result, rejection) {
  if (result && (result.silent || result.status === 'org_context_required' || result.status === 'request_cancelled')) return;
  const code = result && (result.code || result.status);
  const fallback = code && !['unrecognized_response', 'error'].includes(code) ? rejection : undefined;
  const content = getErrorText(result, fallback);
  if (!content || content === feedback.writeResultUnknown || content === feedback.unsupportedResult) return showActionIssue('unknown');
  appToast.showModal({ title: feedback.incompleteTitle, content, showCancel: false });
}

function bookingApprover(data, form) {
  if (!form.approverAssignmentId) return null;
  return data.bookingApproverOptions.find(item => item.assignmentId === form.approverAssignmentId &&
    (!form.approverHrId || item.hrId === form.approverHrId));
}

function availableGroups(references) {
  const departments = new Set(references.departments.map(row => row.id));
  return references.workGroups.filter(row => row.departmentId && departments.has(row.departmentId));
}

function bookingReferenceIssue(data, payload) {
  if (payload.steps) {
    for (const step of payload.steps) {
      for (const rule of step.rules) {
        const issue = flowGroupIssue(data, {
          deptScope: rule.departmentScope, deptIds: parseCsvArray(rule.specificDepartmentId),
          wgScope: rule.workGroupScope, wgIds: parseCsvArray(rule.specificWorkGroupId)
        });
        if (issue) return issue;
      }
    }
    return '';
  }
  if (data.bookingReferencesLoading || data.bookingReferencesError) return data.bookingReferencesError || localeCopy.copy_8bc3aa5b58;
  if (payload.ruleType === 'identity' && !data.bookingRuleReferences.identities.some(row => row.id && row.id === payload.approverIdentityId)) {
    return payload.approverIdentityId ? flowManagementCopy.unavailableReference : flowManagementCopy.chooseIdentity;
  }
  if (payload.ruleType === 'person' && (!payload.approverHrId || !bookingApprover(data, payload))) {
    return payload.approverAssignmentId || payload.approverHrId ? flowManagementCopy.unavailableReference : flowManagementCopy.chooseApprover;
  }
  const refs = data.bookingRuleReferences;
  if (payload.scopeDepartmentId && !refs.departments.some(row => row.id === payload.scopeDepartmentId)) return flowManagementCopy.unavailableReference;
  if (payload.scopeWorkGroupId && !availableGroups(refs).some(row => row.id === payload.scopeWorkGroupId &&
      (!payload.scopeDepartmentId || row.departmentId === payload.scopeDepartmentId))) return flowManagementCopy.unavailableReference;
  return '';
}

function flowDepartmentIssue(data, cond) {
  if (cond.deptScope !== 'specific') return '';
  if (!(cond.deptIds || []).length) return responseMessages.work_group_department_required;
  const available = new Set(data.allDepartments.map(department => String(department.id)));
  return cond.deptIds.every(id => available.has(id)) ? '' : selectionCopy.participantScope.unavailable;
}

function flowGroupIssue(data, cond) {
  if (cond.deptScope === 'specific' && !(cond.deptIds || []).length) return localeCopy.copy_6ee8d85d0a;
  const departmentIssue = flowDepartmentIssue(data, cond);
  if (departmentIssue || cond.wgScope !== 'specific') return departmentIssue;
  if (!(cond.wgIds || []).length) return localeCopy.copy_eed7859498;
  const groups = new Map(availableGroups({ departments: data.allDepartments, workGroups: data.allWorkGroups })
    .map(group => [String(group.id), group]));
  if (cond.wgIds.some(id => !groups.has(id))) return selectionCopy.participantScope.unavailable;
  if (cond.deptScope !== 'specific') return '';
  const covered = new Set(cond.wgIds.map(id => groups.get(id).departmentId));
  if (Array.from(covered).some(id => !cond.deptIds.includes(id))) return selectionCopy.participantScope.groupMismatch;
  const missing = data.allWorkGroups.find(group => cond.deptIds.includes(group.departmentId) && !covered.has(group.departmentId));
  if (!missing) return '';
  const department = data.allDepartments.find(item => item.id === missing.departmentId);
  return localeCopy.departmentWorkGroupRequired(department.name);
}

function flowDepartmentPatch(cond, ids, groups) {
  const selected = cond.wgIds || [];
  const previous = new Set(cond.deptIds || []);
  if (ids.length && previous.size === ids.length && ids.every(id => previous.has(id))) return { ...cond };
  const conflicts = ids.length ? workGroupScope.conflicts(ids, selected, groups) : groups;
  return { ...cond, deptIds: ids, wgIds: workGroupScope.retain(selected, conflicts) };
}

// 窗口切层或列表换序后，忽略上一层传来的操作和旧下标。
function currentRuleEditorEvent(data, event) {
  const target = event && event.currentTarget;
  const revision = target && target.dataset && target.dataset.ruleRevision;
  return data.ruleEditorVisible && !data.ruleSaving && (revision == null || Number(revision) === data.ruleEditorRevision);
}

function currentFlowLayerEvent(data, layer, event) {
  const form = data.ruleForm;
  if (!currentRuleEditorEvent(data, event) || data.ruleEditorType !== 'booking' ||
      form.ruleType !== 'flow' || data.condMultiPickerVisible) return false;
  if (form._editingConditionIdx != null) return layer === 'condition';
  return layer === (form._editingStepIdx == null ? 'flow' : 'step');
}

function canReadFlowIdentities(page) {
  return canOperate(page, 'venue.approvals', 'create') || canOperate(page, 'venue.approvals', 'update');
}

function requireFlowIdentities(page) {
  if (!page.data.authorizationEnforced) return true;
  if (!canReadFlowIdentities(page)) {
    showActionIssue('forbidden');
    return false;
  }
  if (page.data.flowIdentityState === 'ready') return true;
  showActionIssue('read');
  return false;
}

function flowListIndex(value) {
  return /^[0-9]+$/.test(String(value)) ? Number(value) : -1;
}

function closedConditionPicker() {
  return { condMultiPickerVisible: false, condMultiPickerItems: [], condMultiPickerValues: [],
    condMultiPickerFilters: [], condMultiPickerDeptTabs: [], condMultiPickerTarget: '' };
}

function readNatureIds(rule) {
  const value=rule.natureIds==null?rule.nature_ids:rule.natureIds;
  if(value==null)return null;
  if(Array.isArray(value))return value;
  try{const parsed=JSON.parse(value);return Array.isArray(parsed)?parsed:[];}catch(error){return [];}
}
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/venueManage/venueManage');
const bookingCopy = require('../../../../locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking');
const { callFunction, createResultError, getErrorText, showShortToast } = require('../../../../utils/api');
const { buildFlowTimeline } = require('../../utils/flowTimeline');
const eventBus = require('../../../../utils/eventBus');
const orgSession = require('../../../../utils/orgSession');
const adminPermissions = require('../../../../utils/adminPermissions');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const authContext = require('../../../../utils/authContext');
const governanceCopy = require('../../package-resources/locales/zh-CN/adminGovernance');
const directApprovalCopy = require('../../package-resources/locales/zh-CN/approvalDirect');
const authorizationCopy = require('../../../../locales/zh-CN/authorization');
const { buildBookingRuleDisplayList } = require('../../utils/venueRuleDisplay');
const { dialogKeyboardBehavior } = require('../../../../utils/dialogKeyboard');
const flowManagementCopy = require('../../package-resources/locales/zh-CN/venueFlowManagement');
const controlLayoutCopy = require('../../package-resources/locales/zh-CN/controlLayout');
const adminTimeSelection = require('../../utils/adminTimeSelection');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const { prepareVenueBookingDetail, validBookingRows, buildScheduleBooking, formatActivityTimeRange,
  watchBookingStatuses, watchScheduleBooking } = require('../../utils/venueBookingDetail');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const {
  getSystemDate,
  getSystemWeekStart,
  addDateDays
} = require('../../../../utils/dateTime');

const HOURS = ['00:00','01:00','02:00','03:00','04:00','05:00','06:00','07:00','08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00','20:00','21:00','22:00','23:00','24:00'];
const HOUR_HEIGHT = 64; // rpx per hour
const BASE_MIN = 0;
const HEADER_H = 58; // rpx — matches .tt-time-header height
const TEXT_OFFSET = 22; // rpx — align block top with time-label text (centered 19rpx text in 64rpx row)
const BOOKING_PURPOSE_MAX_LENGTH = 200;
const VENUE_NAME_LIMIT = 200;
const VENUE_LOCATION_LIMIT = 500;
const OPEN_CYCLE_TYPES = ['daily', 'weekly', 'monthly', 'yearly', 'range'];

// 场地写接口接收完整资料，缺少读取权限的字段不能用空值覆盖。
function completeVenue(row) {
  return row && typeof row.name === 'string'
    && ['location', 'description', 'image_url'].every(key => Object.prototype.hasOwnProperty.call(row, key));
}

function canConfigureVenue(page, id) {
  return !!(page.data.ruleTabs || []).length && (!page.data.authorizationEnforced
    || (page.data.configurationVenues || []).some(item => item.id === id));
}

function yearlyRangeLabels(value) {
  const rows = Array.isArray(value) ? value : value && Array.isArray(value.values) ? value.values : [];
  return rows.map(row => row && row.m && (row.dStart || row.d) && (row.dEnd || row.d)
    ? localeCopy.monthlyDateRange(row.m, row.dStart || row.d, row.dEnd || row.d) : factsCopy.timeRangeMissing);
}

function requireVenueWrite(page, resource, action) {
  if (page._authorizationVisible === false) return false;
  if (canOperate(page, resource, action)) return true;
  showActionIssue('forbidden');
  return false;
}

function canOperate(page, resource, action) {
  return page._authorizationVisible !== false && (!page.data.authorizationEnforced || (page.data.actionCapabilities || {})[resource + '.' + action] === true);
}

const FLOW_FLAGS = ['allow_user_select', 'allow_designate_first', 'allow_designate_next'];
function hasFlowMetadata(flow) {
  return typeof flow.name === 'string' && FLOW_FLAGS.every(key => flow[key] != null);
}

function ruleResource(type, flow) {
  return type === 'open' ? 'venue.openRules' : type === 'activity' ? 'venue.activityRules'
    : flow ? 'venue.approvals' : 'venue.bookingRules';
}

const { venueApprovalRequest, venueApprovalOutdated, venueApprovalChanged } = require('../../utils/venueApprovalAction');

// Synchronous scroll tracking (NOT in this.data — setData is async, can't rely on it)
let _timetableScrollTop = 0;

function unicodeLength(value) {
  return Array.from(String(value || '')).length;
}

const ALL_MINUTES = [];
for (let i = 0; i < 60; i++) {
  ALL_MINUTES.push({ value: i, label: String(i).padStart(2, '0') });
}

function slotsToIntervals(slots) {
  return (slots || []).map(s => ({ start: timeToMin(s.timeStart), end: timeToMin(s.timeEnd) }));
}

function mergeIntervals(intervals) {
  if (!intervals.length) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    if (sorted[i].start <= last.end) {
      last.end = Math.max(last.end, sorted[i].end);
    } else {
      merged.push(sorted[i]);
    }
  }
  return merged;
}

function findOpenGap(rangeStart, rangeEnd, mergedOpen) {
  let cursor = rangeStart;
  for (const iv of mergedOpen) {
    if (iv.start > cursor) return cursor;
    if (iv.end > cursor) cursor = iv.end;
    if (cursor >= rangeEnd) return -1;
  }
  return cursor < rangeEnd ? cursor : -1;
}

function findBlockedOverlap(rangeStart, rangeEnd, mergedBlocked) {
  for (const iv of mergedBlocked) {
    if (iv.start < rangeEnd && iv.end > rangeStart) return iv;
  }
  return null;
}

function timeToMin(t) {
  if (!t) return 0;
  const parts = String(t).split(':');
  return (parseInt(parts[0])||0)*60 + (parseInt(parts[1])||0);
}

function calcBlock(timeStart, timeEnd) {
  const s = timeToMin(timeStart);
  const e = timeToMin(timeEnd);
  const top = Math.round((s - BASE_MIN) / 60 * HOUR_HEIGHT);
  const height = Math.max(Math.round((e - s) / 60 * HOUR_HEIGHT), 20);
  return { top, height };
}

/** Build checked arrays from cycleValues (WXML can't call indexOf) */
function buildWeeklyChecked(cycleValues) {
  const arr = [false, false, false, false, false, false, false];
  const values = Array.isArray(cycleValues) ? cycleValues : ((cycleValues && cycleValues.values) || []);
  values.forEach(v => { const n = Number(v); if (n >= 1 && n <= 7) arr[n - 1] = true; });
  return arr;
}

function minToTime(minutes) {
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

function buildMonthlyChecked(cycleValues) {
  const arr = Array(31).fill(false);
  const values = Array.isArray(cycleValues) ? cycleValues : ((cycleValues && cycleValues.values) || []);
  values.forEach(v => { const n = Number(v); if (n >= 1 && n <= 31) arr[n - 1] = true; });
  return arr;
}

/** Parse comma-separated ID string into array */
function parseCsvArray(str) {
  if (!str) return [];
  return String(str).split(',').map(s => s.trim()).filter(Boolean);
}

function emptyActivityCycleValues() {
  return { values: [], periodMode: 'none', periodStartDate: '', periodStartTime: '00:00', periodEndDate: '', periodEndTime: '23:59', repeatCount: 0 };
}

function normalizeActivityCycleValues(cycleType, values) {
  let parsed = values;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch (_) { parsed = []; }
  }
  if (cycleType === 'datetime_range') {
    return { ...emptyActivityCycleValues(), periodMode: 'range', periodStartDate: parsed.startDate || '', periodStartTime: parsed.startTime || '00:00', periodEndDate: parsed.endDate || '', periodEndTime: parsed.endTime || '23:59' };
  }
  if (cycleType === 'repeat') {
    return { ...emptyActivityCycleValues(), periodMode: 'count', periodStartDate: parsed.startDate || '', periodStartTime: parsed.startTime || '00:00', repeatCount: Number(parsed.repeatCount) || 0 };
  }
  if (Array.isArray(parsed)) return { ...emptyActivityCycleValues(), values: parsed };
  if (parsed && Array.isArray(parsed.values)) {
    const inferredMode = ['none', 'range', 'count'].includes(parsed.periodMode)
      ? parsed.periodMode
      : (parsed.repeatCount > 0 && !parsed.periodEndDate ? 'count' : (parsed.periodStartDate || parsed.periodEndDate ? 'range' : 'none'));
    return { ...emptyActivityCycleValues(), ...parsed, periodMode: inferredMode, values: parsed.values };
  }
  if (parsed && (parsed.startDate || parsed.endDate)) return { ...emptyActivityCycleValues(), periodMode: 'range', periodStartDate: parsed.startDate || '', periodEndDate: parsed.endDate || '' };
  return emptyActivityCycleValues();
}

function activityCycleTypeIndex(cycleType) {
  const types = ['daily', 'weekly', 'monthly', 'yearly'];
  const index = types.indexOf(cycleType);
  return index >= 0 ? index : 0;
}

function formatActivityCycleLabel(type, values) {
  let parsed = values;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch (_) { parsed = {}; }
  }
  parsed = parsed || {};
  const meta = Array.isArray(parsed) ? emptyActivityCycleValues() : (parsed.periodStartDate || parsed.periodEndDate ? parsed : {
    ...parsed,
    periodStartDate: parsed.startDate || '',
    periodStartTime: parsed.startTime || '00:00',
    periodEndDate: parsed.endDate || '',
    periodEndTime: parsed.endTime || '23:59'
  });
  const mode = meta.periodMode || (Number(meta.repeatCount) > 0 && !meta.periodEndDate ? 'count' : (meta.periodStartDate || meta.periodEndDate ? 'range' : 'none'));
  if (mode === 'none') return localeCopy.copy_dae9f72578;
  const start = meta.periodStartDate ? meta.periodStartDate + ' ' + (meta.periodStartTime || '00:00') : localeCopy.copy_f54e24d97d;
  if (mode === 'count') return [localeCopy.repeatFrom(start), bookingCopy.repeatedOccurrences(Number(meta.repeatCount) || 0)].join('\n');
  const end = meta.periodEndDate ? meta.periodEndDate + ' ' + (meta.periodEndTime || '23:59') : localeCopy.copy_b8c87b0fb5;
  return meta.periodStartDate && meta.periodEndDate ? factsCopy.recurrenceValidityRange(formatActivityTimeRange(start, end)) : factsCopy.recurrenceValidity(start, end);
}

function emptyBookingWindow() {
  return {
    open: { mode: 'none', days: 7, hours: 0, minutes: 0 },
    deadline: { mode: 'none', days: 0, hours: 0, minutes: 0 }
  };
}

function bookingWindowFromRow(row) {
  const window = emptyBookingWindow();
  if (!row) return window;
  const openMinutes = row.openAdvanceMinutes === null || row.openAdvanceMinutes === undefined
    ? null : Number(row.openAdvanceMinutes);
  const deadlineMinutes = row.deadlineAdvanceMinutes === null || row.deadlineAdvanceMinutes === undefined
    ? null : Number(row.deadlineAdvanceMinutes);
  if (row.openAdvanceMode) {
    window.open.mode = row.openAdvanceMode;
    if (row.openAdvanceMode === 'days') window.open.days = Number(row.openAdvanceDays) || 0;
    else if (openMinutes !== null) {
      window.open.hours = Math.floor(openMinutes / 60);
      window.open.minutes = openMinutes % 60;
    }
  }
  if (row.deadlineAdvanceMode) {
    window.deadline.mode = row.deadlineAdvanceMode;
    if (row.deadlineAdvanceMode === 'days') window.deadline.days = Number(row.deadlineAdvanceDays) || 0;
    else if (deadlineMinutes !== null) {
      window.deadline.hours = Math.floor(deadlineMinutes / 60);
      window.deadline.minutes = deadlineMinutes % 60;
    }
  }
  return window;
}

function bookingWindowMinutes(item) {
  if (!item || item.mode === 'none') return null;
  if (item.mode === 'days') return Math.max(0, Number(item.days) || 0) * 24 * 60;
  return Math.max(0, Number(item.hours) || 0) * 60 + Math.max(0, Number(item.minutes) || 0);
}

module.exports = Behavior({
  behaviors: [require('../../../../utils/operationEvents').use('!_applyAdminTime _bookingListReady _buildAdminTimeline _buildAdminTimetable _buildDayColumn _clearRuleEditorRevealTimer _decorateEditingCondition _decorateFlowSteps _decorateRuleDisplay _deletePurposeTarget _flushAdminTimelineDrag _formatRuleScopeLabel _formatRuleScopeValue _initBookingsTimeRange _initWeekStart _loadAdminAvailability _onAdminTimePicker _openApprovalFlowEditor _refreshRuleEditorRuleLabels _resolveNames _restoreAdminSchedule _revealRuleEditorPart _setScheduleWeek _showAdminBookingResult _syncAdminTimelineSelection _updateFlowEditor activityParticipantPickerChange applyNavigationBarMetrics changeActivityParticipants closeBookingApproverPicker closeCondMultiPicker confirmBookingApprover confirmCondMultiPicker getCycleLabel getRuleTypeLabel loadActivityRules loadApprovalFlow loadBookingRules loadFlowReferenceData loadOpenRules loadPurposes loadReferenceData loadVenueTimetable managementHide managementLoad managementShow managementUnload noop onActivityRepeatField onAdminFieldInput onAdminStartDateChange onAdminTimelineEnd onAdminTimelineMove onAdminTimelineStart onApprovalCommentInput onBookingHrChange onBookingIdentityChange onBookingWindowSettingDays onFieldInput onOrgTap onPendingDialogChange onPurposeFieldInput onRuleFlowSubField onRuleFormField onTimetableScroll openCopiedConfiguration openOccupiedPopup openPurposeManager refreshBookingRuleReferences revealActivityParticipants viewActivityScheduleDetail'), dialogKeyboardBehavior, pageKeyboardBehavior],
  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    heroTone: 'blue',
    controlLayoutCopy,
    localeCopy,
    authorizationCopy,
    flowManagementCopy,
    calendarCopy,
    activityParticipantState: 'unused',
    activityParticipantCanEdit: false,
    activityParticipantMetadata: {},
    activityParticipantTargets: [],
    activityParticipantVersion: 0,
    activityParticipantPickerVisible: false,
    ruleSaving: false,
    // 弹窗标志位清单：页面卸载时统一复位，避免页面被 page-meta 的 overflow:hidden 锁住。
    dialogLockKeys: [
      'editing',
      'rulesVisible',
      'ruleEditorVisible',
      'activityParticipantPickerVisible',
      'bookingApproverPickerVisible',
      'scheduleVisible',
      'occupiedPopupVisible',
      'activityDetailVisible',
      'bookingDetailVisible',
      'adminBookingVisible',
      'purposeVisible',
      'condMultiPickerVisible',
      'approvalPopupVisible',
      'pendingDialogVisible',
      'contextSwitchGuardVisible'
    ],
    // ── Main tab ──
    activeTab: 'venue',  // 'venue' | 'bookings' | 'pending' | 'purposes'
    pendingDialogVisible: false,
    pendingPermissionReady: false,
    permissionLoadFailed: false,
    hasPermission: false,
    canApproveVenue: false,
    canDeleteVenueBookings: false,
    directApprovalCopy,
    directApprovingBooking: '',
    deletingVenueBooking: '',
    governanceCopy,
    currentOrganizationName: '',
    adminDisplayName: localeCopy.copy_c01a9aef59,
    adminLevelLabel: localeCopy.copy_fd31650797,
    visibleTabs: [],

    venues: [],
    configurationVenues: [],
    additionalVenues: [],
    venueLoadFailed: false,
    venueSaving: false,
    deletingVenue: '',
    venueNameLimit: VENUE_NAME_LIMIT,
    venueLocationLimit: VENUE_LOCATION_LIMIT,
    loading: false,
    editing: false,
    editId: '',
    editName: '',
    editLocation: '',
    editDesc: '',

    // Rules popup for selected venue
    rulesVisible: false,
    rulesLoading: false,
    rulesFailed: false,
    flowFlagSaving: false,
    rulesVenueId: '',
    rulesVenueName: '',
    rulesTab: 'open', // 'open' | 'activity' | 'booking' | 'flow'
    openRules: [],
    activityRules: [],
    activityDetailVisible: false,
    activityDetail: null,
    bookingRules: [],

    // Approval flow management
    approvalFlow: null,
    approvalFlowSteps: [],
    approvalFlows: [],
    approvalFlowsLoaded: false,
    selectedFlowId: '',
    selectedFlowName: '',
    allowUserSelectFlow: false,
    allowDesignateFirstFlow: false,
    allowDesignateNextFlow: false,
    flowEditorVisible: false,
    flowEditStepIdx: -1,       // -1 = adding new step at end
    flowEditStepName: '',
    flowEditStepRules: [],     // [{ deptScope:'all', deptIds:'', wgScope:'all', wgIds:'', identScope:'all', identIds:'' }]
    flowEditRuleIdx: -1,       // -1 = adding new rule at end, -2 = not editing rule
    flowEditRuleForm: {
      departmentScope: 'all', specificDepartmentId: '',
      workGroupScope: 'all', specificWorkGroupId: '',
      identityScope: 'all', specificIdentityId: ''
    },
    // Reference data for pickers (loaded from API)
    allDepartments: [],
    allWorkGroups: [],

    // Condition multi-picker
    condMultiPickerVisible: false,
    condMultiPickerTarget: '',
    condMultiPickerTitle: '',
    condMultiPickerItems: [],
    condMultiPickerValues: [],
    condMultiPickerDeptTabs: [],
    condMultiPickerFilters: [],
    bookingWindowForm: emptyBookingWindow(),
    advanceHourOptions: Array.from({ length: 721 }, (_, index) => String(index) + localeCopy.copy_7bbe7387fa),
    advanceMinuteOptions: Array.from({ length: 60 }, (_, index) => localeCopy.advanceMinuteOption(String(index).padStart(2, '0'))),

    // Rule editor
    ruleEditorVisible: false,
    bookingApproverPickerVisible: false,
    bookingRuleReferences: { identities: [], departments: [], workGroups: [] },
    bookingApproverOptions: [],
    bookingReferencesLoading: false,
    bookingReferencesError: '',
    bookingApproverValue: [],
    ruleEditId: '',
    ruleEditorType: '',
    ruleEditorRevision: 0,
    ruleEditorScrollIntoView: '',
    ruleForm: { name: '', cycleType: 'weekly', cycleValues: [], _cycleTypeIndex: 1, timeStart: '09:00', timeEnd: '18:00', ruleType: 'admin' },

    // Reference data
    allIdentities: [], natureCopy, allNatures: [], flowIdentityState: 'idle',
    allHrPersons: [],

    // Yearly date picker state
    yearlyPickMonth: 1,
    yearlyPickDay: 1,
    yearlyMonths: Array.from({ length: 12 }, (_, index) => localeCopy.monthOption(index + 1)),
    yearlyDays: Array.from({ length: 31 }, (_, index) => localeCopy.dayOption(index + 1)),

    // Yearly range picker state
    yearlyRangeStartMonth: 1,
    yearlyRangeStartDay: 1,
    yearlyRangeEndMonth: 1,
    yearlyRangeEndDay: 1,
    openCycleTypeOptions: [localeCopy.copy_13293d504a, localeCopy.copy_1a6678cddf, localeCopy.copy_06a9527bac, localeCopy.copy_9084e6bc76, localeCopy.copy_652116de6d],
    activityCycleTypeOptions: [localeCopy.copy_13293d504a, localeCopy.copy_1a6678cddf, localeCopy.copy_06a9527bac, localeCopy.copy_9084e6bc76],

    // Pre-computed checked arrays for WXML (indexOf not supported in templates)
    weeklyChecked: [false, false, false, false, false, false, false],
    monthlyChecked: Array(31).fill(false),

    // Timetable schedule view
    scheduleVisible: false,
    scheduleVenueId: '',
    scheduleVenueName: '',
    scheduleWeekStart: '',
    scheduleWeekLabel: '',
    timetableColumns: [],
    timetableScrollTop: 0,
    // Pre-computed for data-time binding (same approach as data-date)
    HOUR_HEIGHT: HOUR_HEIGHT,
    HEADER_H: HEADER_H,
    halfHourTimes: (() => {
      const arr = [];
      for (let i = 0; i < 48; i++) {
        arr.push(String(Math.floor(i/2)).padStart(2,'0') + ':' + String((i%2)*30).padStart(2,'0'));
      }
      return arr;
    })(),
    timetableHours: HOURS,
    bookingDetailVisible: false,
    bookingDetail: null,

    // Admin quick booking from timetable
    adminBookingVisible: false, adminBookingSaving: false,
    adminBookingVenueId: '',
    adminBookingVenueName: '',
    adminBookingStartDate: '',
    adminBookingStartDateDisplay: '',
    adminBookingEndDate: '',
    adminBookingEndDateDisplay: '',
    adminBookingTitle: '',
    adminBookingDesc: '',
    adminTimelineBlocks: [],
    adminTimelineSelection: null,
    adminStartHandlePercent: '0',
    adminEndHandlePercent: '100',
    adminBookingTimeStart: '',
    adminBookingTimeEnd: '',
    adminDailySlots: [],

    // Admin time picker options
    adminStartHours: [],
    adminStartHourIdx: 0,
    adminStartMinIdx: 0,
    adminEndHours: [],
    adminEndHourIdx: 0,
    adminEndMinIdx: 0,
    _adminDayData: null,

    // Shared minute options
    ALL_MINUTES: ALL_MINUTES,

    // ── Bookings tab (borrow management) ──
    bookings: [],
    bookingsLoading: false,
    bookingsLoaded: false,
    bookingsLoadFailed: false,
    occupiedPopupVisible: false, occupiedPopupTime: '',
    filterStatus: '',
    filterVenueId: '',
    timeFrom: '',
    timeTo: '',
    timeFromDisplay: '',
    timeToDisplay: '',
    statusLabels: { pending: localeCopy.copy_8f73640107, approved: localeCopy.copy_ce171a2581, rejected: localeCopy.copy_5d5af942c5, cancelled: localeCopy.copy_fd4601c1f9, inUse: localeCopy.copy_ad310c8780, completed: localeCopy.copy_2220286f1c },

    // Approval popup (step-aware approve/reject)
    approvalPopupVisible: false,
    approvalPopupId: '',
    approvalPopupAction: '',  // 'approve' | 'reject'
    approvalPopupComment: '',
    approvalPopupTarget: null,
    contextSwitchGuardVisible: false,

    // Purpose management
    purposeVisible: false,
    purposes: [],
    purposeEditId: '',
    purposeEditText: '',

    // ── Expandable flow ──
    expandedNodeKey: '',
  },

  methods: {
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  managementLoad(options) {
    this._copyTarget = options && /^[A-Za-z0-9_-]{1,64}$/.test(options.copyId || '') ? options : null;
    this.applyNavigationBarMetrics();
    // Support ?tab=bookings redirect from old venueBookings page
    if (options && options.tab) {
      this.setData({ activeTab: options.tab });
    }
  },

  managementShow() {
    if (this._authorizationVisible) return;
    this._authorizationVisible = true;
    this.bindDialogKeyboard();
    this.preparePermissionsAndLoad();
    if (this.data.ruleEditorVisible && this.data.ruleEditorType === 'booking' && this.data.ruleForm.ruleType !== 'flow') this.loadBookingRuleReferences();
  },

  managementHide() {
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    if (this.data.scheduleVisible) {
      this._resumeAdminSchedule = { week: this.data.scheduleWeekStart, booking: this.data.adminBookingVisible };
    }
    this._activityParticipantGeneration = (this._activityParticipantGeneration || 0) + 1;
    this._activityParticipantOriginal = '';
    this._authorizationVisible = false;
    this._bookingReferencesGeneration = (this._bookingReferencesGeneration || 0) + 1;
    this.setData({ actionCapabilities: {}, hasPermission: false, visibleTabs: [],
      scheduleVisible: false, timetableColumns: [], adminBookingVisible: false,
      activityDetailVisible: false, activityDetail: null, occupiedPopupVisible: false, occupiedPopupTime: '',
      venueSaving: false, deletingVenue: '', venueLoadFailed: false, editId: '', editName: '', editLocation: '', editDesc: '',
      rulesVenueId: '', rulesVenueName: '', rulesLoading: false, rulesFailed: false, flowFlagSaving: false,
      bookingsLoaded: false, bookingsLoadFailed: false, bookingsLoading: false,
      directApprovingBooking: '', deletingVenueBooking: '', bookingDetailVisible: false, bookingDetail: null, approvalPopupTarget: null,
      approvalPopupVisible: false, approvalPopupId: '', approvalPopupComment: '',
      editing: false, rulesVisible: false, ruleEditorVisible: false, purposeVisible: false, activityParticipantPickerVisible: false, ruleSaving: false,
      activityParticipantState: 'unused', activityParticipantCanEdit: false, activityParticipantMetadata: {}, activityParticipantTargets: [], activityParticipantVersion: 0,
      venues: [], configurationVenues: [], additionalVenues: [], bookings: [], purposes: [], openRules: [], activityRules: [], bookingRules: [], approvalFlows: [], approvalFlowsLoaded: false,
      ...closedConditionPicker(), allDepartments: [], allWorkGroups: [],
      allIdentities: [], allNatures: [], allHrPersons: [], flowIdentityState: 'idle',
      bookingApproverPickerVisible: false, bookingApproverValue: [], bookingApproverOptions: [],
      bookingRuleReferences: { identities: [], departments: [], workGroups: [] },
      pendingPermissionReady: false, permissionLoadFailed: false, pendingDialogVisible: false });
    this.releaseDialogScrollLock();
    this.unbindDialogKeyboard();
    this._adminTimelineDrag = null;
    this._adminAvailabilityGeneration = (this._adminAvailabilityGeneration || 0) + 1;
    orgSession.invalidateRequests(this);
    appToast.hideLoading();
  },

  managementUnload() {
    this._adminBookingRequest = null;
    this.managementHide();
    this._resumeAdminSchedule = null;
  },

  async preparePermissionsAndLoad() {
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    if (this.data.permissionLoadFailed) this.setData({ permissionLoadFailed: false });
    const organizationState = orgSession.consume(this);
    this._orgContextVersion = organizationState.snapshot.version;
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this._resumeAdminSchedule = null;
      this._adminBookingRequest = null;
      const activeTab = this.data.activeTab;
      this.setData({
        activeTab,
        editing: false, editId: '', editName: '', editLocation: '', editDesc: '', venueSaving: false, deletingVenue: '', venueLoadFailed: false,
        rulesVenueId: '', rulesVenueName: '', rulesLoading: false, rulesFailed: false, flowFlagSaving: false, ruleSaving: false,
        venueSearch: '', bookingSearch: '', filterStatus: '', filterVenueId: '',
        bookingsLoaded: false, bookingsLoadFailed: false, directApprovingBooking: '', bookingDetail: null,
        approvalPopupVisible: false, approvalPopupTarget: null, approvalPopupId: '', approvalPopupComment: '',
        bookingsPage: 1, selectedBooking: null, scheduleVisible: false,
        adminBookingVisible: false, adminBookingSaving: false, adminBookingVenueId: '', adminBookingVenueName: '',
        adminBookingTitle: '', adminBookingDesc: '', _adminDayData: null, occupiedPopupVisible: false, occupiedPopupTime: '', purposeEditId: '', purposeEditText: '',
        rulesVisible: false, ruleEditorVisible: false, bookingDetailVisible: false,
        venues: [], configurationVenues: [], additionalVenues: [], bookings: [], purposes: [], openRules: [], activityRules: [], bookingRules: [],
        approvalFlow: null, approvalFlowSteps: [], timetableColumns: [],
        allIdentities: [], allNatures: [], allHrPersons: [], flowIdentityState: 'idle',
        loading: false, bookingsLoading: false, deletingVenueBooking: ''
      });
    }
    const permissionRequest = orgSession.beginRequest(this, 'managePermissions');
    let profile;
    let access;
    try {
      access = await readCurrentAuthorizationAccess();
      if (!access || !this._authorizationVisible || !orgSession.isRequestCurrent(this, permissionRequest)) return;
      profile = access.mode === 'enforced'
        ? Object.assign({}, authContext.getRuntimeProfile(organizationState.snapshot.role), { authorizationAccess: access })
        : await adminPermissions.refreshMyPermissions();
    } catch (error) {
      if (this._authorizationVisible && orgSession.isRequestCurrent(this, permissionRequest)) {
        this.setData({ hasPermission: false, visibleTabs: [], pendingPermissionReady: false, permissionLoadFailed: true });
        showShortToast(getErrorText(error, localeCopy.copy_e52119b17e));
      }
      return;
    }
    if (!this._authorizationVisible || !orgSession.isRequestCurrent(this, permissionRequest)) return;
    const actionCapabilities = {};
    (access.grantedCapabilities || []).forEach(key => { actionCapabilities[key] = true; });
    const allowed = (legacy, capability) => access.mode === 'enforced'
      ? actionCapabilities[capability] === true : adminPermissions.hasAny(profile, [legacy]);
    const allTabs = [
      { key: 'venue', label: localeCopy.copy_ceffdfcdd7 },
      { key: 'bookings', label: localeCopy.copy_20ba89a1cc },
      { key: 'pending', label: localeCopy.copy_e7f0a24301 },
      { key: 'purposes', label: localeCopy.bookingPurposesTab }
    ];
    const allowedKeys = adminPermissions.filterTabs(allTabs.map(function(item) { return item.key; }), profile, adminPermissions.VENUE_TAB_PERMISSION_MAP);
    const visibleTabs = allTabs.filter(function(item) { return allowedKeys.indexOf(item.key) >= 0; });
    const activeTab = allowedKeys.indexOf(this.data.activeTab) >= 0 ? this.data.activeTab : (allowedKeys[0] || '');
    const ruleTabs = [
      { key: 'open', label: localeCopy.rulesTabOpen, title: localeCopy.rulesSectionOpen, resources: ['venue.openRules'] },
      { key: 'activity', label: localeCopy.rulesTabActivity, title: localeCopy.rulesSectionActivity, resources: ['venue.activityRules'] },
      { key: 'booking', label: localeCopy.rulesTabApproval, title: localeCopy.rulesSectionApproval, resources: ['venue.approvals', 'venue.bookingRules'] },
      { key: 'bookingWindow', label: localeCopy.rulesTabWindow, title: localeCopy.rulesSectionWindow, resources: ['venue.bookingWindows'] }
    ].filter(tab => access.mode === 'enforced'
      ? tab.resources.some(resource => ['read', 'create', 'update', 'delete'].some(action => actionCapabilities[resource + '.' + action]))
      : ['open', 'activity'].includes(tab.key) || adminPermissions.hasAny(profile, ['venue.approvals', 'venue.approvals.delete']));
    this.setData({
      ruleTabs,
      visibleTabs: visibleTabs,
      activeTab: activeTab,
      hasPermission: visibleTabs.length > 0,
      authorizationEnforced: access.mode === 'enforced', actionCapabilities,
      heroTone: organizationState.snapshot.role === 'admin' ? 'admin' : 'blue',
      pendingPermissionReady: true,
      canApproveVenue: allowed('venue.approvals', 'venue.bookings.approve'),
      canEditVenueResources: allowed('venue.resources', 'venue.resources.update'),
      canCreateVenueResources: allowed('venue.resources', 'venue.resources.create'),
      canCreateApprovedBooking: allowed('venue.bookings', 'venue.bookings.createApproved'),
      canEditVenuePurposes: allowed('venue.purposes', 'venue.purposes.update'),
      canCreateVenuePurposes: allowed('venue.purposes', 'venue.purposes.create'),
      canDeleteVenueBookings: allowed('venue.bookings_delete', 'venue.bookings.delete'),
      canDeleteVenueResources: allowed('venue.resources.delete', 'venue.resources.delete'),
      canDeleteVenueRules: allowed('venue.approvals.delete', 'venue.bookingRules.delete'),
      canDeleteVenuePurposes: allowed('venue.purposes.delete', 'venue.purposes.delete'),
      currentOrganizationName: orgSession.getSnapshot().orgName || '',
      adminDisplayName: profile && profile.name ? profile.name : localeCopy.copy_c01a9aef59,
      adminLevelLabel: profile && profile.adminLevel === 'super_admin' ? localeCopy.copy_ccd219e5f1 : localeCopy.copy_fd31650797
    });
    if (!visibleTabs.length) return;

    this._initWeekStart();
    if (!organizationState.previous || organizationState.changed) this._initBookingsTimeRange();
    const venueLoad = allowedKeys.includes('venue') || allowedKeys.includes('bookings') ? this.loadVenues() : null;
    if (allowedKeys.indexOf('venue') >= 0) {
      this.loadReferenceData();
    }
    const purposeLoad = allowedKeys.indexOf('purposes') >= 0 ? this.loadPurposes() : Promise.resolve();
    await Promise.all([venueLoad, purposeLoad]);
    if (!orgSession.isRequestCurrent(this, permissionRequest) || !this._authorizationVisible) return;
    if (this._resumeAdminSchedule) this._restoreAdminSchedule();
    await this.openCopiedConfiguration();
    if (!orgSession.isRequestCurrent(this, permissionRequest) || !this._authorizationVisible) return;
    if (activeTab === 'bookings' && this.data.activeTab === 'bookings') {
      this.loadBookingsData();
    }
  },

  async openCopiedConfiguration() {
    const target = this._copyTarget;
    if (!target) return;
    this._copyTarget = null;
    if (target.copyKind === 'venue.purposes') {
      if (this.data.canEditVenuePurposes) this.startEditPurpose({ currentTarget: { dataset: { id: target.copyId } } });
      return;
    }
    const tabs = { 'venue.approvals': 'booking', 'venue.bookingRules': 'booking', 'venue.bookingWindows': 'bookingWindow',
      'venue.openRules': 'open', 'venue.activityRules': 'activity' };
    if (!tabs[target.copyKind] || !canConfigureVenue(this, target.venueId)) return;
    if (!canOperate(this, target.copyKind, target.copyKind === 'venue.bookingWindows' ? 'create' : 'update')) return;
    const request = orgSession.beginRequest(this, 'copyEditor');
    await this.openRules({ currentTarget: { dataset: { id: target.venueId } } });
    if (!orgSession.isRequestCurrent(this, request) || !this.data.rulesVisible
      || this.data.rulesVenueId !== target.venueId || this.data.rulesFailed || this.data.rulesLoading) return;
    const tab = tabs[target.copyKind];
    this.setData({ rulesTab: tab });
    if (target.copyKind === 'venue.approvals') {
      const flow = (this.data.approvalFlows || []).find(item => item.id === target.copyId);
      if (flow && canOperate(this, 'venue.approvals', 'update')) this._openApprovalFlowEditor(flow);
    } else if (tab !== 'bookingWindow') {
      const list = tab === 'open' ? this.data.openRules : tab === 'activity' ? this.data.activityRules : this.data.bookingRules;
      if ((list || []).some(item => item.id === target.copyId)) this.openRuleEditor({ currentTarget: { dataset: { type: tab, id: target.copyId } } });
    }
  },

  _initBookingsTimeRange() {
    const to = getSystemDate();
    const from = addDateDays(to, -7);
    this.setData({ timeFrom: from, timeTo: to, timeFromDisplay: from, timeToDisplay: to });
  },

  onPendingDialogChange(e) {
    this.setData({ pendingDialogVisible: Boolean(e.detail.visible) });
  },

  onOrgTap() {
    const hasUnsavedWork = Boolean(
      this.data.editing ||
      this.data.ruleEditorVisible ||
      this.data.flowEditorVisible ||
      this.data.adminBookingVisible ||
      this.data.approvalPopupVisible ||
      this.data.condMultiPickerVisible ||
      this.data.purposeEditId ||
      this.data.purposeEditText
    );
    if (hasUnsavedWork) {
      this.setData({ contextSwitchGuardVisible: true });
      return;
    }
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  closeContextSwitchGuard() {
    this.setData({ contextSwitchGuardVisible: false });
  },

  // ── Main tab switching ──
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.activeTab || !this.data.visibleTabs.some(item => item.key === tab)) return;
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    if (this.data.activeTab === 'bookings') orgSession.beginRequest(this, 'manageBookings');
    this.setData({ activeTab: tab });
    if (tab === 'bookings') {
      this.loadBookingsData();
    }
    if (tab === 'purposes') {
      this.loadPurposes();
    }
  },

  async loadReferenceData() {
    const scoped = !!this.data.authorizationEnforced;
    const request = orgSession.beginRequest(this, 'manageReferences');
    if (scoped && !canReadFlowIdentities(this)) {
      // 后台刷新遇到权限收回时，废弃未结束的请求并清掉上一权限范围的字典。
      this.setData({ flowIdentityState: 'idle', allIdentities: [], allNatures: [], allHrPersons: [] });
      if (this.data.ruleEditorVisible && this.data.ruleForm.ruleType === 'flow') showActionIssue('forbidden');
      return;
    }
    const current = () => orgSession.isRequestCurrent(this, request) &&
      scoped === !!this.data.authorizationEnforced && (!scoped || canReadFlowIdentities(this));
    if (scoped) this.setData({ flowIdentityState: 'loading', allIdentities: [], allNatures: [], allHrPersons: [] });
    try {
      const [identRes, hrRes] = await Promise.all([
        callFunction({ name: 'listIdentities', data: {} }),
        scoped ? null : callFunction({ name: 'listHrInfo', data: {} })
      ]);
      if (!current()) return;
      if ([identRes, hrRes].some(result => result && (result.status === 'org_context_required' || result.status === 'request_cancelled'))) {
        if (scoped) this.setData({ flowIdentityState: 'idle' });
        return;
      }
      const identitiesLoaded = identRes.status === 'success' && Array.isArray(identRes.identities)
        && (!scoped || Array.isArray(identRes.natureOptions));
      const peopleLoaded = !scoped && hrRes.status === 'success' && Array.isArray(hrRes.list);
      this.setData({
        flowIdentityState: identitiesLoaded ? 'ready' : 'failed',
        allIdentities: identitiesLoaded ? identRes.identities : [],
        allNatures: identitiesLoaded ? identRes.natureOptions || [] : [],
        allHrPersons: peopleLoaded ? hrRes.list : []
      }, () => this._refreshRuleEditorRuleLabels());
      if (!identitiesLoaded || (!scoped && !peopleLoaded)) showActionIssue('read');
    } catch (error) {
      if (!current()) return;
      this.setData({ flowIdentityState: 'failed', allIdentities: [], allNatures: [], allHrPersons: [] },
        () => this._refreshRuleEditorRuleLabels());
      if (getErrorText(error)) showActionIssue('read');
    }
  },

  async loadVenues(savedTitle) {
    if (this._authorizationVisible === false) return;
    const request = orgSession.beginRequest(this, 'manageVenues');
    this.setData({ loading: true });
    try {
      const includeSchedule = this.data.authorizationEnforced && this.data.actionCapabilities['venue.bookings.createApproved'];
      const [res, scheduleRes] = await Promise.all([
        callFunction({ name: 'listVenues', data: {} }),
        includeSchedule ? callFunction({ name: 'listVenuesForBooking', data: {} }) : { status: 'success', venues: [] }
      ]);
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status !== 'success' || scheduleRes.status !== 'success') {
        throw createResultError(res.status !== 'success' ? res : scheduleRes, localeCopy.copy_e52119b17e);
      }
      if (!Array.isArray(res.venues) || !Array.isArray(scheduleRes.venues)) throw createResultError(res);
      const names = new Set();
      const duplicates = new Set();
      for (const venue of res.venues || []) {
        if (names.has(venue.name)) duplicates.add(venue.name);
        names.add(venue.name);
      }
      const configurationVenues = res.configurationVenues || [];
      const configurableIds = new Set(configurationVenues.map(item => item.id));
      const venues = res.venues.map(venue => ({
        ...venue,
        showFilterLocation: Boolean(venue.name && duplicates.has(venue.name) && venue.location),
        configuration: !this.data.authorizationEnforced || configurableIds.has(venue.id),
        complete: completeVenue(venue)
      }));
      const known = new Set(venues.map(venue => venue.id));
      const extra = new Map();
      for (const { id, name } of configurationVenues) {
        if (!known.has(id)) extra.set(id, { id, name, configuration: true });
      }
      for (const { id, name } of scheduleRes.venues || []) {
        if (!known.has(id)) extra.set(id, Object.assign({}, extra.get(id), { id, name, schedule: true }));
      }
      const resetFilter = this.data.filterVenueId && !known.has(this.data.filterVenueId);
      this.setData({ venues, configurationVenues, additionalVenues: Array.from(extra.values()),
        venueLoadFailed: false, loading: false,
        ...(resetFilter ? { filterVenueId: '' } : {}) });
      if (resetFilter && this.data.activeTab === 'bookings' && (this.data.bookingsLoading || this.data.bookingsLoaded)) this.loadBookingsData();
    } catch (e) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      this.setData({ venueLoadFailed: true, loading: false });
      const message = getErrorText(e, localeCopy.copy_e52119b17e);
      showVenueReadFailure(savedTitle, message);
    }
  },

  // ── Venue CRUD ──
  startAdd() {
    if (this.data.venueSaving || this.data.deletingVenue || this.data.editing || this.data.loading) return;
    if (!requireVenueWrite(this, 'venue.resources', 'create')) return;
    this.setData({ editing: true, editId: '', editName: '', editLocation: '', editDesc: '' });
  },

  startEdit(e) {
    if (this.data.venueSaving || this.data.deletingVenue || this.data.editing || this.data.loading) return;
    if (!requireVenueWrite(this, 'venue.resources', 'update')) return;
    const v = this.data.venues.find(v => v.id === e.currentTarget.dataset.id);
    if (this.data.venueLoadFailed || !completeVenue(v)) return showActionIssue('unavailable');
    this.setData({ editing: true, editId: v.id, editName: v.name, editLocation: v.location || '', editDesc: v.description || '' });
  },

  cancelEdit() {
    if (!this.data.venueSaving) this.setData({ editing: false });
  },

  async saveVenue() {
    if (!this.data.editing || this.data.venueSaving) return;
    const { editId, editName, editLocation, editDesc } = this.data;
    if (!requireVenueWrite(this, 'venue.resources', editId ? 'update' : 'create')) return;
    const name = String(editName || '').trim();
    if (!name) { showShortToast(localeCopy.copy_4514e50856); return; }
    if (unicodeLength(name) > VENUE_NAME_LIMIT || unicodeLength(editLocation) > VENUE_LOCATION_LIMIT) return showActionIssue('invalid');
    const data = { id: editId, name, location: editLocation, description: editDesc };
    if (editId) {
      const original = this.data.venues.find(venue => venue.id === editId);
      if (!completeVenue(original) || this.data.venueLoadFailed) return showActionIssue('unavailable');
      data.imageUrl = original.image_url || '';
    }
    const request = orgSession.beginRequest(this, 'manageVenueSave');
    this.setData({ venueSaving: true });
    try {
      const res = await callFunction({ name: 'saveVenue', data });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (!res || res.status !== 'success') throw createResultError(res);
      this.setData({ editing: false, venueSaving: false });
      await this.loadVenues(localeCopy.venueSaved);
    } catch (e) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      this.setData({ venueSaving: false });
      showShortToast(getErrorText(e));
    }
  },

  async deleteVenue(e) {
    if (this.data.deletingVenue || this.data.venueSaving || this.data.loading) return;
    if (!requireVenueWrite(this, 'venue.resources', 'delete')) return;
    const id = e.currentTarget.dataset.id;
    const venue = this.data.venues.find(item => item.id === id);
    if (this.data.venueLoadFailed || !venue || !venue.name) return showActionIssue('unavailable');
    const request = orgSession.beginRequest(this, 'manageVenueDelete');
    this.setData({ deletingVenue: id });
    try {
      const result = await appToast.showModal({
        title: localeCopy.copy_7f31eec657, content: venue.name + '\n' + localeCopy.copy_8ec6962e84,
        confirmColor: '#ef4444'
      });
      if (!orgSession.isRequestCurrent(this, request) || !result.confirm) return;
      if (!requireVenueWrite(this, 'venue.resources', 'delete')) return;
      if (this.data.venueLoadFailed || !this.data.venues.some(item => item.id === id && item.name === venue.name)) return showActionIssue('changed');
      const res = await callFunction({ name: 'deleteVenue', data: { id } });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (!res || res.status !== 'success') throw createResultError(res);
      await this.loadVenues(localeCopy.venueDeleted);
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) showShortToast(getErrorText(e));
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ deletingVenue: '' });
    }
  },

  // ── Rules ──
  async openRules(e) {
    if (this._authorizationVisible === false || this.data.flowFlagSaving || this.data.ruleSaving || this.data.deletingVenue) return;
    const id = e.currentTarget.dataset.id;
    const v = [...this.data.configurationVenues, ...this.data.venues].find(v => v.id === id);
    if (!v || this.data.venueLoadFailed) return showActionIssue('unavailable');
    if (!canConfigureVenue(this, id)) return showActionIssue('forbidden');
    this.setData({
      rulesVisible: true,
      rulesVenueId: id,
      rulesVenueName: v ? v.name : '',
      rulesTab: ((this.data.ruleTabs || [])[0] || {}).key || '',
      openRules: [],
      activityRules: [],
      activityDetailVisible: false,
      activityDetail: null,
      bookingRules: [],
      bookingWindowForm: emptyBookingWindow(),
      approvalFlows: [],
      approvalFlowsLoaded: false,
      approvalFlow: null,
      approvalFlowSteps: []
    });

    await this.refreshRules();
  },

  async refreshRules(savedTitle) {
    const id = this.data.rulesVenueId;
    if (!this.data.rulesVisible || !id || this._authorizationVisible === false) return;
    const request = orgSession.beginRequest(this, 'manageRules');
    this.setData({ rulesLoading: true, rulesFailed: false });
    const results = await Promise.all([
      this.loadOpenRules(), this.loadActivityRules(), this.loadApprovalFlow(), this.loadBookingRules()
    ]);
    if (!orgSession.isRequestCurrent(this, request) || this.data.rulesVenueId !== id) return;
    const rulesFailed = results.includes(false);
    this.setData({ rulesLoading: false, rulesFailed });
    if (rulesFailed) showVenueReadFailure(savedTitle, feedback.readFailed);
  },

  closeRules() {
    if (this.data.flowFlagSaving || this.data.ruleSaving) return;
    orgSession.beginRequest(this, 'copyEditor');
    this.setData({ rulesVisible: false, rulesVenueId: '', rulesVenueName: '', rulesLoading: false, rulesFailed: false });
  },

  switchRulesTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.rulesTab || !(this.data.ruleTabs || []).some(item => item.key === tab)) return;
    this.setData({ rulesTab: tab });
  },

  async loadOpenRules() {
    if (!canOperate(this, 'venue.openRules', 'read')) return;
    const request = orgSession.beginRequest(this, 'manageOpenRules');
    const venueId = this.data.rulesVenueId;
    try {
      const res = await callFunction({ name: 'listVenueOpenRules', data: { venueId } });
      if (!orgSession.isRequestCurrent(this, request) || this.data.rulesVenueId !== venueId) return;
      if (res.status === 'success' && Array.isArray(res.rules)) {
        const rules = res.rules.map(r => ({
          ...r, _cycleLabel: r.cycle_type ? this.getCycleLabel(r.cycle_type, r.cycle_values) : '',
          _timeLabel: r.time_start && r.time_end ? factsCopy.timeRange(r.time_start.substring(0, 5), r.time_end.substring(0, 5)) : ''
        }));
        this.setData({ openRules: rules });
        return true;
      }
      return false;
    } catch (_) { return false; }
  },

  async loadActivityRules() {
    if (!canOperate(this, 'venue.activityRules', 'read')) return;
    const request = orgSession.beginRequest(this, 'manageActivityRules');
    const venueId = this.data.rulesVenueId;
    try {
      const res = await callFunction({ name: 'listVenueActivityRules', data: { venueId } });
      if (!orgSession.isRequestCurrent(this, request) || this.data.rulesVenueId !== venueId) return;
      if (res.status === 'success' && Array.isArray(res.rules)) {
        const rules = res.rules.map(r => ({
          ...r,
          _cycleLabel: r.cycle_type ? this.getCycleLabel(r.cycle_type, r.cycle_values) : '',
          _detailCycleLabel: formatActivityCycleLabel(r.cycle_type, r.cycle_values),
          _timeLabel: r.time_start && r.time_end ? factsCopy.timeRange(r.time_start.substring(0, 5), r.time_end.substring(0, 5)) : ''
        }));
        this.setData({ activityRules: rules });
        return true;
      }
      return false;
    } catch (_) { return false; }
  },

  async loadBookingRules() {
    if (!canOperate(this, 'venue.bookingRules', 'read') && !canOperate(this, 'venue.bookingWindows', 'read')) return;
    const request = orgSession.beginRequest(this, 'manageBookingRules');
    const venueId = this.data.rulesVenueId;
    try {
      const res = await callFunction({ name: 'listVenueBookingRules', data: { venueId, includeInactive: true } });
      if (!orgSession.isRequestCurrent(this, request) || this.data.rulesVenueId !== venueId) return;
      if (res.status === 'success' && Array.isArray(res.rules)) {
        this.setData({
          bookingWindowForm: bookingWindowFromRow(res.bookingWindow),
          bookingRules: buildBookingRuleDisplayList(res.rules).map(rule => ({
            ...rule,
            _ruleTypeLabel: ['person', 'identity'].includes(rule.rule_type) ? this.getRuleTypeLabel(rule.rule_type) : rule._ruleTypeLabel
          }))
        });
        return true;
      }
      return false;
    } catch (_) { return false; }
  },

  // ── Rule Editor ──
  _resolveNames(idArray, sourceList) {
    if (!idArray || !idArray.length) return '';
    return idArray.map(id => {
      const item = (sourceList || []).find(it => String(it.id) === String(id));
      return item ? item.name : selectionCopy.visibilityGroups.unavailableOption;
    }).filter(Boolean).join('、');
  },

  _formatRuleScopeLabel(scope, ids, sourceList, label, sameLabel) {
    if (scope === 'specific') {
      const names = this._resolveNames(parseCsvArray(ids), sourceList);
      return label + '：' + (names || localeCopy.copy_8bc3aa5b58);
    }
    if (scope === 'same') return label + '：' + sameLabel;
    return factsCopy.unlimitedScope(label);
  },

  _formatRuleScopeValue(scope, ids, sourceList, sameLabel) {
    if (scope === 'specific') return this._resolveNames(parseCsvArray(ids), sourceList) || localeCopy.copy_8bc3aa5b58;
    if (scope === 'same') return sameLabel;
    return localeCopy.copy_62676bc383;
  },

  _decorateRuleDisplay(rule) {
    const next = { ...(rule || {}) };
    next._natureValue=next.natureIds==null?natureCopy.legacyScope:(next.natureIds||[]).map(id=>(this.data.allNatures||[]).find(item=>item.id===id)).map(item=>item?item.name:natureCopy.mappingInvalid).join('、')||natureCopy.selectNatureRequired;
    next._departmentLabel = this._formatRuleScopeLabel(
      next.departmentScope, next.specificDepartmentId, this.data.allDepartments, localeCopy.copy_bc011e4e3b, localeCopy.copy_bb2dcb8a98
    );
    next._workGroupLabel = this._formatRuleScopeLabel(
      next.workGroupScope, next.specificWorkGroupId, this.data.allWorkGroups, localeCopy.copy_be736f763d, localeCopy.copy_9384e056f9
    );
    next._identityLabel = this._formatRuleScopeLabel(
      next.identityScope, next.specificIdentityId, this.data.allIdentities, localeCopy.copy_474f638a6f, localeCopy.copy_1deb0dba7e
    );
    next._departmentValue = this._formatRuleScopeValue(
      next.departmentScope, next.specificDepartmentId, this.data.allDepartments, localeCopy.copy_bb2dcb8a98
    );
    next._workGroupValue = this._formatRuleScopeValue(
      next.workGroupScope, next.specificWorkGroupId, this.data.allWorkGroups, localeCopy.copy_9384e056f9
    );
    next._workGroupRows = [];
    if (next.workGroupScope === 'specific') {
      const departments = new Map((this.data.allDepartments || []).map(item => [item.id, item.name]));
      const groups = new Map((this.data.allWorkGroups || []).filter(item => departments.has(item.departmentId))
        .map(item => [item.id, item]));
      next._workGroupRows = parseCsvArray(next.specificWorkGroupId).map(id => {
        const group = groups.get(id);
        return {
          id,
          name: group && group.name || selectionCopy.visibilityGroups.unavailableOption,
          departmentName: group && (departments.get(group.departmentId) || group.departmentName) || ''
        };
      });
    }
    next._identityValue = this._formatRuleScopeValue(
      next.identityScope, next.specificIdentityId, this.data.allIdentities, localeCopy.copy_1deb0dba7e
    );
    return next;
  },

  _decorateFlowSteps(steps) {
    return (steps || []).map((step, index) => ({
      ...step,
      _stepNumberText: factsCopy.stepNumber(index + 1),
      rules: (step.rules || []).map(rule => this._decorateRuleDisplay(rule))
    }));
  },

  _decorateEditingCondition(condition) {
    const next = { ...(condition || {}) };
    const display = this._decorateRuleDisplay({
      natureIds: next.natureIds,
      departmentScope: next.deptScope || 'all',
      specificDepartmentId: (next.deptIds || []).join(','),
      workGroupScope: next.wgScope || 'all',
      specificWorkGroupId: (next.wgIds || []).join(','),
      identityScope: next.identScope || 'all',
      specificIdentityId: (next.identIds || []).join(',')
    });
    next._deptNames = this._resolveNames(next.deptIds || [], this.data.allDepartments);
    next._wgNames = this._resolveNames(next.wgIds || [], this.data.allWorkGroups);
    next._identNames = this._resolveNames(next.identIds || [], this.data.allIdentities);
    next._departmentLabel = display._departmentLabel;
    next._workGroupLabel = display._workGroupLabel;
    next._identityLabel = display._identityLabel;
    next._departmentValue = display._departmentValue;
    next._workGroupValue = display._workGroupValue;
    next._workGroupRows = display._workGroupRows;
    next._identityValue = display._identityValue;
    next._natureValue = display._natureValue;
    return next;
  },

  _refreshRuleEditorRuleLabels() {
    if (!this.data.ruleEditorVisible) return;
    const ruleForm = this.data.ruleForm || {};
    const update = {
      'ruleForm._flowSteps': this._decorateFlowSteps(ruleForm._flowSteps || []),
      'ruleForm._editingStepRules': (ruleForm._editingStepRules || []).map(rule => this._decorateRuleDisplay(rule))
    };
    if (ruleForm._editingCondition) {
      update['ruleForm._editingCondition'] = this._decorateEditingCondition(ruleForm._editingCondition);
    }
    this.setData(update);
  },

  openRuleEditor(e) {
    if (this.data.ruleSaving || this.data.flowFlagSaving || this.data.rulesLoading || this.data.rulesFailed) return;
    this._activityParticipantGeneration = (this._activityParticipantGeneration || 0) + 1;
    this._activityParticipantOriginal = '';
    const type = e.currentTarget.dataset.type; // 'open' | 'activity' | 'booking'
    const ruleId = e.currentTarget.dataset.id || '';
    if (!requireVenueWrite(this, ruleResource(type, false), ruleId ? 'update' : 'create')) return;
    let form = { name: '', cycleType: 'weekly', cycleValues: [], _cycleTypeIndex: type === 'activity' ? 1 : 1, timeStart: '09:00', timeEnd: '18:00', ruleType: 'admin', approverIdentityId: '', approverHrId: '', approverIdentityName: '', approverHrName: '', approverIdentityIndex: 0, approverHrIndex: 0 };
    if (type === 'activity') form.cycleValues = emptyActivityCycleValues();
    if (ruleId) {
      if (type === 'open') {
        const r = this.data.openRules.find(r => r.id === ruleId);
        if (r) {
          const cv = typeof r.cycle_values === 'string' ? JSON.parse(r.cycle_values) : (r.cycle_values || []);
          form = { ...form, name: r.name || '', cycleType: r.cycle_type, _cycleTypeIndex: OPEN_CYCLE_TYPES.indexOf(r.cycle_type),
            cycleValues: cv, timeStart: (r.time_start || '09:00').substring(0, 5), timeEnd: (r.time_end || '18:00').substring(0, 5) };
        }
      } else if (type === 'activity') {
        const r = this.data.activityRules.find(r => r.id === ruleId);
        if (r) {
          const cv = typeof r.cycle_values === 'string' ? JSON.parse(r.cycle_values) : (r.cycle_values || []);
          const legacyInterval = ['datetime_range', 'repeat'].includes(r.cycle_type);
          const activityType = legacyInterval ? r.cycle_type : (['daily', 'weekly', 'monthly', 'yearly'].includes(r.cycle_type) ? r.cycle_type : 'daily');
          form = { ...form, name: r.activity_name || '', cycleType: activityType, _legacyInterval: legacyInterval,
            _cycleTypeIndex: activityCycleTypeIndex(activityType), cycleValues: legacyInterval ? JSON.parse(JSON.stringify(cv)) : normalizeActivityCycleValues(r.cycle_type, cv),
            timeStart: (r.time_start || '09:00').substring(0, 5), timeEnd: (r.time_end || '18:00').substring(0, 5) };
        }
      } else if (type === 'booking') {
        const r = this.data.bookingRules.find(r => r.id === ruleId);
        if (r) {
          const rt = r.rule_type || 'admin';
          form = { ...form, ruleType: rt, originalRuleType: rt,
            isActive: Number(r.is_active) !== 0,
            approverIdentityId: r.approver_identity_id || '', approverHrId: r.approver_hr_id || '',
            approverAssignmentId: r.approver_assignment_id || '',
            scopeDepartmentId: r.scope_department_id || '', scopeWorkGroupId: r.scope_work_group_id || '',
            sortOrder: r.sort_order, _flowSteps: [] };
        } else {
          form = { ...form, ruleType: 'admin', _ruleTypeIndex: 0, _flowSteps: [] };
        }
      }
    }
    form._ruleTypes = ['admin', 'direct', 'identity', 'person'];
    form._ruleTypeIndex = form._ruleTypes.indexOf(form.ruleType);
    form._ruleTypeLabels = form._ruleTypes.map(value => this.getRuleTypeLabel(value));
    form._editingStepIdx = null;
    form._editingConditionIdx = null;
    form._editingStepName = '';
    form._editingStepRules = [];
    form._editingCondition = null;
    this.setData({
      ruleEditorVisible: true, ruleEditId: ruleId, ruleEditorType: type, ruleForm: form,
      ruleEditorRevision: this.data.ruleEditorRevision + 1,
      activityParticipantState: type === 'activity' ? 'loading' : 'unused', activityParticipantCanEdit: false,
      activityParticipantMetadata: {}, activityParticipantTargets: [], activityParticipantVersion: 0,
      ruleEditorScrollIntoView: '',
      yearlyRangeLabels: yearlyRangeLabels(form.cycleValues),
      weeklyChecked: buildWeeklyChecked(form.cycleValues),
      monthlyChecked: buildMonthlyChecked(form.cycleValues)
    });
    if (type === 'booking' && (!this.data.allDepartments.length || !this.data.allWorkGroups.length)) {
      this.loadFlowReferenceData();
    }
    if (type === 'booking') this.loadBookingRuleReferences();
    if (type === 'activity') this.loadActivityParticipantConfiguration();
  },

  async loadActivityParticipantConfiguration() {
    if (!this.data.ruleEditorVisible || this.data.ruleEditorType !== 'activity' || this.data.ruleSaving) return;
    const generation = this._activityParticipantGeneration = (this._activityParticipantGeneration || 0) + 1;
    const request = orgSession.beginRequest(this, 'activityParticipants');
    const current = () => generation === this._activityParticipantGeneration && this.data.ruleEditorVisible && orgSession.isRequestCurrent(this, request);
    this.setData({ activityParticipantState: 'loading' });
    try {
      const result = await callFunction({ name: 'getVenueActivityParticipantConfiguration', data: { venueId: this.data.rulesVenueId, id: this.data.ruleEditId } });
      if (!current()) return;
      if (result.status !== 'success' || typeof result.canEdit !== 'boolean' || result.canEdit && (!Array.isArray(result.targets) || !Number.isInteger(result.version)
        || !['people', 'natures', 'departments', 'identities', 'workGroups'].every(key => Array.isArray(result[key])))) throw new Error();
      const targets = result.canEdit ? JSON.parse(JSON.stringify(result.targets)) : [];
      this._activityParticipantOriginal = JSON.stringify(targets);
      this.setData({ activityParticipantState: 'loaded', activityParticipantCanEdit: result.canEdit,
        activityParticipantTargets: targets, activityParticipantVersion: result.version || 0, activityParticipantMetadata: result });
    } catch (error) { if (current()) this.setData({ activityParticipantState: 'failed' }); }
  },

  changeActivityParticipants(e) {
    if (this.data.ruleSaving || this.data.activityParticipantState !== 'loaded' || !this.data.activityParticipantCanEdit) return;
    this.setData({ activityParticipantTargets: e.detail.value });
  },
  activityParticipantPickerChange(e) { this.setData({ activityParticipantPickerVisible: Boolean(e.detail.visible) }); },
  revealActivityParticipants() { this._revealRuleEditorPart('activity-participant-settings'); },

  async loadBookingRuleReferences() {
    const generation = this._bookingReferencesGeneration = (this._bookingReferencesGeneration || 0) + 1;
    const request = orgSession.beginRequest(this, 'bookingRuleReferences');
    const reset = this.data.condMultiPickerTarget === 'bookingGroup' ? closedConditionPicker() : {};
    this.setData({ ...reset, bookingApproverPickerVisible: false, bookingReferencesLoading: true, bookingReferencesError: '' });
    try {
      const result = await callFunction({ name: 'getVenueRuleCandidates', data: {} });
      if (!orgSession.isRequestCurrent(this, request) || generation !== this._bookingReferencesGeneration || !this.data.ruleEditorVisible) return;
      if (result.status !== 'success' || ['assignments', 'identities', 'departments', 'workGroups'].some(key => !Array.isArray(result[key]))) throw new Error(localeCopy.copy_e52119b17e);
      this.setData({ bookingApproverOptions: result.assignments, bookingRuleReferences: { identities: result.identities,
        departments: result.departments, workGroups: result.workGroups } }, () => this.refreshBookingRuleReferences());
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request) && generation === this._bookingReferencesGeneration) this.setData({ bookingReferencesError: getErrorText(error, localeCopy.copy_e52119b17e) });
    } finally {
      if (orgSession.isRequestCurrent(this, request) && generation === this._bookingReferencesGeneration) this.setData({ bookingReferencesLoading: false });
    }
  },

  refreshBookingRuleReferences() {
    const form = this.data.ruleForm;
    const refs = this.data.bookingRuleReferences;
    const identities = [{ id: '', name: flowManagementCopy.chooseIdentity }].concat(refs.identities);
    const departments = [{ id: '', name: flowManagementCopy.allDepartments }].concat(refs.departments);
    const directory = workGroupScope.scopeDirectory({ departments: refs.departments, workGroups: availableGroups(refs) });
    const groups = [{ id: '', name: flowManagementCopy.allWorkGroups }].concat(directory.workGroups
      .filter(item => !form.scopeDepartmentId || item.departmentId === form.scopeDepartmentId));
    const selected = bookingApprover(this.data, form);
    // 与选择器使用同一份完整岗位目录，避免选中后丢掉同部门重名组的区分标记。
    const role = selected && personnelModel.normalizeOptions(this.data.bookingApproverOptions, 'assignment')
      .find(item => item.assignmentId === String(selected.assignmentId));
    this.setData({
      'ruleForm._identityOptions': identities, 'ruleForm._departmentOptions': departments, 'ruleForm._groupOptions': groups,
      'ruleForm._identityIndex': identities.findIndex(item => item.id === form.approverIdentityId),
      'ruleForm._departmentIndex': departments.findIndex(item => item.id === (form.scopeDepartmentId || '')),
      'ruleForm._groupIndex': groups.findIndex(item => item.id === (form.scopeWorkGroupId || '')),
      'ruleForm._approverTags': role ? personnelModel.roleTags(role, selected.name, natureCopy.natureMissing, pickerCopy.assignmentUnavailable) : [],
      bookingApproverValue: selected ? [selected] : []
    });
  },

  openBookingGroupPicker(e) {
    if (!currentRuleEditorEvent(this.data, e) || this.data.bookingApproverPickerVisible) return;
    const { ruleForm, ruleEditorVisible, ruleEditorType, ruleSaving, bookingReferencesLoading, bookingReferencesError, condMultiPickerVisible } = this.data;
    if (!ruleEditorVisible || ruleEditorType !== 'booking' || ruleForm.ruleType === 'flow' || ruleSaving ||
        bookingReferencesLoading || bookingReferencesError || condMultiPickerVisible) return;
    const refs = this.data.bookingRuleReferences;
    if (ruleForm.scopeDepartmentId && !refs.departments.some(row => row.id === ruleForm.scopeDepartmentId)) {
      return showShortToast(flowManagementCopy.unavailableReference);
    }
    const items = (ruleForm._groupOptions || []).filter(row => row.id);
    const ids = new Set(items.map(row => row.departmentId));
    const department = ruleForm.scopeDepartmentId;
    const filters = [{ key: 'departmentId', label: pickerCopy.department,
      options: refs.departments.filter(item => department ? item.id === department : ids.has(item.id)),
      ...(department ? { defaultId: department } : {}) }];
    this.setData({
      ruleEditorRevision:this.data.ruleEditorRevision + 1,
      condMultiPickerVisible:true, condMultiPickerTarget:'bookingGroup', condMultiPickerTitle:flowManagementCopy.workGroup,
      condMultiPickerFilters:filters, condMultiPickerDeptTabs:[], condMultiPickerItems:items,
      condMultiPickerValues:ruleForm.scopeWorkGroupId ? [ruleForm.scopeWorkGroupId] : []
    });
  },

  onBookingReferenceChange(e) {
    if (!currentRuleEditorEvent(this.data, e) || this.data.ruleEditorType !== 'booking' ||
        this.data.condMultiPickerVisible || this.data.bookingApproverPickerVisible ||
        this.data.bookingReferencesLoading || this.data.bookingReferencesError) return;
    const fields = { identity: ['approverIdentityId', '_identityOptions'], department: ['scopeDepartmentId', '_departmentOptions'] };
    const field = fields[e.currentTarget.dataset.kind];
    if (!field || (e.currentTarget.dataset.kind === 'identity' && this.data.ruleForm.ruleType !== 'identity')) return;
    const item = (this.data.ruleForm[field[1]] || [])[flowListIndex(e.detail && e.detail.value)];
    if (!item) return showActionIssue('changed');
    const patch = { ['ruleForm.' + field[0]]: item.id };
    const form = this.data.ruleForm;
    if (e.currentTarget.dataset.kind === 'department' && form.scopeWorkGroupId) {
      const generation = this._bookingReferencesGeneration;
      const department = form.scopeDepartmentId;
      if (item.id === department) return;
      const group = form.scopeWorkGroupId;
      return workGroupScope.reconcile(item.id ? [item.id] : [], [group], availableGroups(this.data.bookingRuleReferences), kept => {
        if (generation !== this._bookingReferencesGeneration || !currentRuleEditorEvent(this.data, e) ||
          this.data.ruleForm !== form || form.scopeDepartmentId !== department || form.scopeWorkGroupId !== group) return;
        this.setData({ ...patch, 'ruleForm.scopeWorkGroupId': kept[0] || '' }, () => this.refreshBookingRuleReferences());
      }, this.data.bookingRuleReferences.departments);
    }
    this.setData(patch, () => this.refreshBookingRuleReferences());
  },

  openBookingApproverPicker(e) {
    const data = this.data;
    if (!currentRuleEditorEvent(data, e) || data.ruleEditorType !== 'booking' || data.ruleForm.ruleType !== 'person' ||
        data.condMultiPickerVisible || data.bookingApproverPickerVisible || data.bookingReferencesLoading || data.bookingReferencesError) return;
    this.setData({ bookingApproverPickerVisible: true, ruleEditorRevision: data.ruleEditorRevision + 1 });
  },

  closeBookingApproverPicker(e) {
    if (currentRuleEditorEvent(this.data, e)) this.setData({ bookingApproverPickerVisible: false });
  },

  confirmBookingApprover(e) {
    const data = this.data;
    if (!data.bookingApproverPickerVisible || !currentRuleEditorEvent(data, e) || data.ruleEditorType !== 'booking' ||
        data.ruleForm.ruleType !== 'person' || data.ruleSaving || data.bookingReferencesLoading || data.bookingReferencesError) return;
    const items = e.detail && e.detail.items;
    if (!Array.isArray(items) || items.length > 1) return showActionIssue('changed');
    const choice = items[0];
    const item = choice && bookingApprover(data, { approverAssignmentId: choice.assignmentId, approverHrId: choice.hrId });
    if (items.length && !item) return showShortToast(flowManagementCopy.unavailableReference);
    this.setData({ bookingApproverPickerVisible: false, 'ruleForm.approverAssignmentId': item ? item.assignmentId : '',
      'ruleForm.approverHrId': item ? item.hrId : '' }, () => this.refreshBookingRuleReferences());
  },

  closeRuleEditor(e) {
    if (!currentRuleEditorEvent(this.data, e)) return;
    if (e && this.data.ruleForm.ruleType === 'flow') {
      if (this.data.condMultiPickerVisible) return;
      if (this.data.ruleForm._editingConditionIdx != null) return this.cancelRuleFlowCondEdit(e);
      if (this.data.ruleForm._editingStepIdx != null) return this.cancelRuleFlowStepEdit(e);
    }
    this._activityParticipantGeneration = (this._activityParticipantGeneration || 0) + 1;
    this._activityParticipantOriginal = '';
    this._clearRuleEditorRevealTimer();
    this._bookingReferencesGeneration = (this._bookingReferencesGeneration || 0) + 1;
    this.setData({
      ...closedConditionPicker(),
      bookingApproverPickerVisible: false,
      activityParticipantPickerVisible: false,
      activityParticipantState: 'unused', activityParticipantCanEdit: false, activityParticipantMetadata: {}, activityParticipantTargets: [], activityParticipantVersion: 0,
      ruleEditorVisible: false,
      ruleEditorScrollIntoView: '',
      'ruleForm._editingStepIdx': null,
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingCondition': null
    });
  },

  _clearRuleEditorRevealTimer() {
    if (this._ruleEditorRevealTimer) {
      clearTimeout(this._ruleEditorRevealTimer);
      this._ruleEditorRevealTimer = null;
    }
  },

  _revealRuleEditorPart(target) {
    if (!target || !this.data.ruleEditorVisible) return;
    const revision = this.data.ruleEditorRevision;
    this._clearRuleEditorRevealTimer();
    this.setData({ ruleEditorScrollIntoView: '' }, () => {
      wx.nextTick(() => {
        if (!this.data.ruleEditorVisible || revision !== this.data.ruleEditorRevision) return;
        this._ruleEditorRevealTimer = setTimeout(() => {
          this._ruleEditorRevealTimer = null;
          if (this.data.ruleEditorVisible && revision === this.data.ruleEditorRevision) {
            this.setData({ ruleEditorScrollIntoView: target });
          }
        }, 60);
      });
    });
  },

  onFieldInput(e) {
    if (this.data.venueSaving || !this.data.editing) return;
    const f = e.currentTarget.dataset.field;
    this.setData({ [f]: e.detail.value });
  },

  onRuleFormField(e) {
    if (this.data.ruleSaving) return;
    const f = e.currentTarget.dataset.field;
    this.setData({ ['ruleForm.' + f]: e.detail.value });
  },

  onCycleTypeChange(e) {
    if (this.data.ruleSaving) return;
    const isActivity = this.data.ruleEditorType === 'activity';
    const types = isActivity ? ['daily', 'weekly', 'monthly', 'yearly'] : OPEN_CYCLE_TYPES;
    const idx = parseInt(e.detail.value);
    const ct = types[idx] || 'weekly';
    let cycleValues = [];
    if (isActivity) cycleValues = emptyActivityCycleValues();
    else if (ct === 'range') cycleValues = { startDate: '', endDate: '' };
    this.setData({
      'ruleForm.cycleType': ct,
      'ruleForm._cycleTypeIndex': idx,
      yearlyRangeLabels: [],
      'ruleForm.cycleValues': cycleValues,
      weeklyChecked: [false, false, false, false, false, false, false],
      monthlyChecked: Array(31).fill(false)
    });
  },

  onBookingRuleTypeChange(e) {
    if (!currentRuleEditorEvent(this.data, e) || this.data.ruleEditorType !== 'booking' || this.data.ruleForm.ruleType === 'flow' ||
        this.data.condMultiPickerVisible || this.data.bookingApproverPickerVisible) return;
    const idx = flowListIndex(e.detail && e.detail.value);
    const types = this.data.ruleForm._ruleTypes || ['admin', 'direct'];
    const rt = types[idx];
    if (!rt) return showActionIssue('changed');
    if (rt === this.data.ruleForm.ruleType) return;
    const update = {
      ruleEditorRevision: this.data.ruleEditorRevision + 1,
      'ruleForm.ruleType': rt,
      'ruleForm._ruleTypeIndex': idx,
      'ruleForm._editingStepIdx': null,
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingCondition': null
    };
    this.setData(update);
  },

  onBookingIdentityChange(e) {
    const idx = parseInt(e.detail.value);
    const ident = this.data.allIdentities[idx];
    if (ident) {
      this.setData({
        'ruleForm.approverIdentityId': ident.id,
        'ruleForm.approverIdentityName': ident.name,
        'ruleForm.approverIdentityIndex': idx
      });
    }
  },

  onBookingHrChange(e) {
    const idx = parseInt(e.detail.value);
    const hr = this.data.allHrPersons[idx];
    if (hr) {
      this.setData({
        'ruleForm.approverHrId': hr.id,
        'ruleForm.approverHrName': hr.name,
        'ruleForm.approverHrIndex': idx
      });
    }
  },

  // Toggle a weekly day
  onToggleWeekDay(e) {
    if (this.data.ruleSaving) return;
    const idx = parseInt(e.currentTarget.dataset.idx); // 0-6
    const checked = [...this.data.weeklyChecked];
    checked[idx] = !checked[idx];
    // Rebuild cycleValues from checked array
    const vals = [];
    checked.forEach((c, i) => { if (c) vals.push(i + 1); });
    const currentValues = this.data.ruleForm.cycleValues;
    const nextValues = this.data.ruleEditorType === 'activity'
      ? { ...normalizeActivityCycleValues(this.data.ruleForm.cycleType, currentValues), values: vals }
      : vals;
    this.setData({
      weeklyChecked: checked,
      'ruleForm.cycleValues': nextValues
    });
  },

  // Toggle a monthly day
  onToggleMonthDay(e) {
    if (this.data.ruleSaving) return;
    const idx = parseInt(e.currentTarget.dataset.idx); // 0-30
    const checked = [...this.data.monthlyChecked];
    checked[idx] = !checked[idx];
    const vals = [];
    checked.forEach((c, i) => { if (c) vals.push(i + 1); });
    const currentValues = this.data.ruleForm.cycleValues;
    const nextValues = this.data.ruleEditorType === 'activity'
      ? { ...normalizeActivityCycleValues(this.data.ruleForm.cycleType, currentValues), values: vals }
      : vals;
    this.setData({
      monthlyChecked: checked,
      'ruleForm.cycleValues': nextValues
    });
  },

  // Yearly range: month pickers
  onYearlyRangeStartMonthChange(e) {
    if (this.data.ruleSaving) return;
    this.setData({ yearlyRangeStartMonth: parseInt(e.detail.value) + 1 });
  },
  onYearlyRangeStartDayChange(e) {
    if (this.data.ruleSaving) return;
    this.setData({ yearlyRangeStartDay: parseInt(e.detail.value) + 1 });
  },
  onYearlyRangeEndMonthChange(e) {
    if (this.data.ruleSaving) return;
    this.setData({ yearlyRangeEndMonth: parseInt(e.detail.value) + 1 });
  },
  onYearlyRangeEndDayChange(e) {
    if (this.data.ruleSaving) return;
    this.setData({ yearlyRangeEndDay: parseInt(e.detail.value) + 1 });
  },

  // Add a date range to yearly cycle values
  onAddYearlyRange() {
    if (this.data.ruleSaving) return;
    const sm = this.data.yearlyRangeStartMonth;
    const sd = this.data.yearlyRangeStartDay;
    const em = this.data.yearlyRangeEndMonth;
    const ed = this.data.yearlyRangeEndDay;
    // Validate: start must be before or equal to end
    if (sm > em || (sm === em && sd > ed)) {
      showShortToast(localeCopy.copy_2ea7993cca); return;
    }
    const currentValues = this.data.ruleForm.cycleValues;
    let vals = [...(Array.isArray(currentValues) ? currentValues : ((currentValues && currentValues.values) || []))];
    // Check for duplicate
    const dup = vals.some(v => v && Number(v.m) === sm && Number(v.dStart) === sd && Number(v.dEnd) === ed);
    if (!dup) {
      vals.push({ m: sm, dStart: sd, dEnd: ed });
      vals.sort((a, b) => (Number(a.m) - Number(b.m)) || (Number(a.dStart) - Number(b.dStart)));
      this.setData({ yearlyRangeLabels: yearlyRangeLabels(vals), 'ruleForm.cycleValues': this.data.ruleEditorType === 'activity' ? { ...normalizeActivityCycleValues(this.data.ruleForm.cycleType, currentValues), values: vals } : vals });
    }
  },

  // Remove a yearly range by index
  onRemoveYearlyRange(e) {
    if (this.data.ruleSaving) return;
    const idx = parseInt(e.currentTarget.dataset.idx);
    const currentValues = this.data.ruleForm.cycleValues;
    let vals = [...(Array.isArray(currentValues) ? currentValues : ((currentValues && currentValues.values) || []))];
    vals.splice(idx, 1);
    this.setData({ yearlyRangeLabels: yearlyRangeLabels(vals), 'ruleForm.cycleValues': this.data.ruleEditorType === 'activity' ? { ...normalizeActivityCycleValues(this.data.ruleForm.cycleType, currentValues), values: vals } : vals });
  },

  // ── Range cycle type date handlers ──
  onRangeStartDateChange(e) {
    if (this.data.ruleSaving) return;
    const d = e.detail.value;
    const cv = Object.assign({}, this.data.ruleForm.cycleValues || {});
    cv.startDate = d;
    this.setData({ 'ruleForm.cycleValues': cv });
  },

  onRangeEndDateChange(e) {
    if (this.data.ruleSaving) return;
    const d = e.detail.value;
    const cv = Object.assign({}, this.data.ruleForm.cycleValues || {});
    cv.endDate = d;
    this.setData({ 'ruleForm.cycleValues': cv });
  },

  async saveRule(e) {
    if (!currentRuleEditorEvent(this.data, e) || this.data.ruleEditorType === 'activity' && this.data.activityParticipantState === 'loading') return;
    if (this.data.bookingApproverPickerVisible || this.data.condMultiPickerVisible) return;
    const flow = this.data.ruleEditorType === 'booking' && this.data.ruleForm.ruleType === 'flow';
    if (flow && !currentFlowLayerEvent(this.data, 'flow', e)) return;
    const revision = this.data.ruleEditorRevision;
    if (!requireVenueWrite(this, ruleResource(this.data.ruleEditorType, flow), (flow ? this.data.selectedFlowId : this.data.ruleEditId) ? 'update' : 'create')) return;
    if (this.data.ruleEditorType === 'booking' && this.data.ruleForm.ruleType !== 'flow'
      && (this.data.bookingReferencesLoading || this.data.bookingReferencesError)) return;
    const { ruleEditId, ruleEditorType, ruleForm, rulesVenueId } = this.data;
    let endpoint, data;
    if (ruleEditorType === 'open') {
      endpoint = 'saveVenueOpenRule';
      data = { id: ruleEditId, venueId: rulesVenueId, name: ruleForm.name, cycleType: ruleForm.cycleType, cycleValues: ruleForm.cycleValues, timeStart: ruleForm.timeStart, timeEnd: ruleForm.timeEnd };
    } else if (ruleEditorType === 'activity') {
      endpoint = 'saveVenueActivityRule';
      data = { id: ruleEditId, venueId: rulesVenueId, activityName: ruleForm.name, cycleType: ruleForm.cycleType, cycleValues: ruleForm.cycleValues, timeStart: ruleForm.timeStart, timeEnd: ruleForm.timeEnd };
      if (this.data.activityParticipantState === 'loaded' && this.data.activityParticipantCanEdit
        && JSON.stringify(this.data.activityParticipantTargets) !== this._activityParticipantOriginal) {
        if (this.data.activityParticipantTargets.some(clause => clause.type === 'scope' && !clause.sameNature && !(clause.natureIds || []).length)) {
          showShortToast(natureCopy.selectNatureRequired); return;
        }
        data.participantTargets = JSON.parse(JSON.stringify(this.data.activityParticipantTargets));
        data.participantVersion = this.data.activityParticipantVersion;
      }
    } else {
      // 'booking' type: admin / direct / flow
      if (ruleForm.ruleType === 'flow') {
        // Save the whole approval flow
        const stepsData = (ruleForm._flowSteps || []).map((s, i) => ({
          name: s.name || factsCopy.defaultStepName(i + 1),
          sortOrder: i + 1,
          approvalMode: (s.rules || []).length ? 'hr_rule' : 'admin_any',
          rules: (s.rules || []).map(r => ({
            natureIds: r.natureIds,
            departmentScope: r.departmentScope || 'all',
            specificDepartmentId: r.specificDepartmentId || '',
            workGroupScope: r.workGroupScope || 'all',
            specificWorkGroupId: r.specificWorkGroupId || '',
            identityScope: r.identityScope || 'all',
            specificIdentityId: r.specificIdentityId || ''
          }))
        }));
        endpoint = 'saveVenueApprovalWholeFlow';
        data = {
          venueId: rulesVenueId,
          flowId: this.data.selectedFlowId || '',
          flowName: this.data.selectedFlowName || localeCopy.copy_890d7f4874,
          allowUserSelect: this.data.allowUserSelectFlow,
          allowDesignateFirst: this.data.allowDesignateFirstFlow,
          allowDesignateNext: this.data.allowDesignateNextFlow,
          steps: stepsData
        };
      } else {
        endpoint = 'saveVenueBookingRule';
        data = { id: ruleEditId, venueId: rulesVenueId, ruleType: ruleForm.ruleType,
          approverIdentityId: ruleForm.ruleType === 'identity' ? ruleForm.approverIdentityId || '' : '',
          approverHrId: ruleForm.ruleType === 'person' ? ruleForm.approverHrId || '' : '',
          approverAssignmentId: ruleForm.ruleType === 'person' ? ruleForm.approverAssignmentId || '' : '',
          scopeDepartmentId: ruleForm.scopeDepartmentId || '', scopeWorkGroupId: ruleForm.scopeWorkGroupId || '',
          sortOrder: ruleForm.sortOrder };
      }
    }
    const disablesDirectRule = ruleEditorType === 'booking' && ruleForm.ruleType === 'flow' && ruleForm.isActive !== false
      && (this.data.bookingRules || []).some(function(rule) { return rule.rule_type === 'direct' && Number(rule.is_active) !== 0; });
    const disablesOtherConfiguration = ruleEditorType === 'booking' && ruleForm.ruleType === 'direct' && ruleForm.isActive !== false
      && ((this.data.approvalFlows || []).some(function(flow) { return Number(flow.is_active) !== 0; })
        || (this.data.bookingRules || []).some(function(rule) { return rule.id !== ruleEditId && Number(rule.is_active) !== 0; }));
    if (disablesDirectRule || disablesOtherConfiguration) {
      const snapshot = orgSession.getSnapshot();
      const confirmed = await new Promise(function(resolve) {
        appToast.showModal({
          title: flowManagementCopy.switchTitle,
          content: disablesDirectRule ? flowManagementCopy.directToFlow : flowManagementCopy.flowToDirect,
          success: function(result) { resolve(Boolean(result.confirm)); },
          fail: function() { resolve(false); }
        });
      });
      if (!confirmed || !orgSession.isCurrent(snapshot) || this.data.ruleForm !== ruleForm) return;
      if (!currentRuleEditorEvent(this.data, e) || revision !== this.data.ruleEditorRevision ||
          (flow && !currentFlowLayerEvent(this.data, 'flow', e))) return;
      if (!requireVenueWrite(this, ruleResource(ruleEditorType, ruleForm.ruleType === 'flow'),
        (ruleForm.ruleType === 'flow' ? this.data.selectedFlowId : ruleEditId) ? 'update' : 'create')) return;
    }
    if (ruleEditorType === 'booking') {
      if (flow && data.steps.some(step => step.rules.length) && !requireFlowIdentities(this)) return;
      const issue = bookingReferenceIssue(this.data, data);
      if (issue) return showShortToast(issue);
    }
    const saveRequest = orgSession.beginRequest(this, 'venueRuleSave');
    const savingBookingRule = endpoint === 'saveVenueBookingRule';
    let savedTitle = '';
    this.setData({ ruleSaving: true });
    try {
      const res = await callFunction({ name: endpoint, data });
      if (!orgSession.isRequestCurrent(this, saveRequest)) return;
      if (res.status === 'success') {
        savedTitle = { saveVenueOpenRule: localeCopy.openRuleSaved, saveVenueActivityRule: localeCopy.activityRuleSaved,
          saveVenueApprovalWholeFlow: localeCopy.approvalFlowSaved, saveVenueBookingRule: localeCopy.bookingRuleSaved }[endpoint];
        this._activityParticipantGeneration = (this._activityParticipantGeneration || 0) + 1;
        this._activityParticipantOriginal = '';
        this.setData({ ruleEditorVisible: false, activityParticipantPickerVisible: false,
          activityParticipantState: 'unused', activityParticipantCanEdit: false, activityParticipantMetadata: {}, activityParticipantTargets: [], activityParticipantVersion: 0 });
        await this.refreshRules(savedTitle);
      } else if (savingBookingRule) {
        showVenueBookingWriteFailure(res, localeCopy.copy_215e3c57da);
      } else throw createResultError(res, localeCopy.copy_215e3c57da);
    } catch (e) {
      if (!orgSession.isRequestCurrent(this, saveRequest)) return;
      if (savedTitle) return showVenueReadFailure(savedTitle, feedback.readFailed);
      if (savingBookingRule) return showVenueBookingWriteFailure(e, localeCopy.copy_215e3c57da);
      showShortToast(e && e.code === 'calendar_invalidRule' ? flowManagementCopy.incomplete : getErrorText(e, localeCopy.copy_215e3c57da));
    } finally {
      if (orgSession.isRequestCurrent(this, saveRequest)) this.setData({ ruleSaving: false });
    }
  },

  async deleteRule(e) {
    const type = e.currentTarget.dataset.type;
    if (!requireVenueWrite(this, ruleResource(type, false), 'delete')) return;
    const id = e.currentTarget.dataset.id;

    const ep = type === 'open' ? 'deleteVenueOpenRule' : (type === 'activity' ? 'deleteVenueActivityRule' : 'deleteVenueBookingRule');
    try {
      const res = await callFunction({ name: ep, data: { id } });
      if (res.status === 'success') {
        await this.refreshRules(type === 'open' ? localeCopy.openRuleDeleted : type === 'activity' ? localeCopy.activityRuleDeleted : localeCopy.bookingRuleDeleted);
      } else throw createResultError(res, localeCopy.copy_076bb5d383);
    } catch (e) { showShortToast(getErrorText(e, localeCopy.copy_076bb5d383)); }
  },

  // ── Cycle helpers ──
  getCycleLabel(type, values) {
    if (type === 'datetime_range') return flowManagementCopy.continuousOccupancy;
    if (type === 'repeat') return flowManagementCopy.intervalOccupancy;
    if (type === 'daily') return localeCopy.copy_13293d504a;
    const v = typeof values === 'string' ? (() => { try { return JSON.parse(values); } catch (_) { return {}; } })() : (values || {});
    if (type === 'range') {
      if (v && v.startDate && v.endDate) return factsCopy.timeRange(v.startDate, v.endDate);
      return localeCopy.copy_9d73203530;
    }
    const arr = Array.isArray(v) ? v : ((v && Array.isArray(v.values)) ? v.values : []);
    const weekNames = ['', localeCopy.copy_92af9d9017, localeCopy.copy_e3233a4b58, localeCopy.copy_2f48862253, localeCopy.copy_017e3df1a1, localeCopy.copy_41a9548e60, localeCopy.copy_f2c74088c9, localeCopy.copy_a814b25100];
    if (type === 'weekly') return arr.map(i => weekNames[Number(i)] || i).join('、') || localeCopy.copy_2b4df49497;
    if (type === 'monthly') return arr.length && arr.every(i => Number.isInteger(Number(i)) && Number(i) >= 1 && Number(i) <= 31)
      ? localeCopy.monthlyDays(arr.map(i => Number(i)).join('、')) : factsCopy.timeRangeMissing;
    if (type === 'yearly') return arr.map(c => {
      if (!c || !c.m || !(c.dStart || c.d)) return factsCopy.timeRangeMissing;
      if (c.dEnd !== undefined) return c.dEnd ? localeCopy.monthlyDateRange(c.m, c.dStart || c.d, c.dEnd) : factsCopy.timeRangeMissing;
      return localeCopy.yearlyDate(c.m, c.dStart || c.d);
    }).join('、');
    return JSON.stringify(arr);
  },

  viewActivityRuleDetail(e) {
    const id = e.currentTarget.dataset.id;
    const rule = (this.data.activityRules || []).find(item => item.id === id);
    if (!rule) return;
    this.setData({ activityDetailVisible: true, activityDetail: {
      name: rule.activity_name || localeCopy.copy_acd4c5c171,
      id: rule.id,
      venueName: this.data.rulesVenueName,
      cycleLabel: rule._detailCycleLabel || rule._cycleLabel || '',
      cycleType: rule.cycle_type, cycleValues: rule.cycle_values,
      legacyTime: rule.time_start && rule.time_end ? factsCopy.timeRange(rule.time_start.substring(0, 5), rule.time_end.substring(0, 5)) : factsCopy.timeRangeMissing,
      note: rule.cycle_type === 'datetime_range' || rule.cycle_type === 'repeat' ? localeCopy.copy_ebe09ed8ec : localeCopy.copy_e90ee137d6
    }});
  },

  closeActivityDetail() { this.setData({ activityDetailVisible: false, activityDetail: null }); },

  getRuleTypeLabel(rt) {
    const map = { direct: localeCopy.copy_4f15bb9939, admin: localeCopy.copy_af20193574, identity: localeCopy.copy_fa045c9cde, person: localeCopy.copy_777a6a2574 };
    return map[rt] || rt;
  },

  // ── Bookings tab (borrow management, ported from venueBookings) ──

  async directApproveBooking(e) {
    if (!this._bookingListReady()) return;
    const id = e.currentTarget.dataset.id;
    const booking = this.data.bookings.find(item => item.id === id && item.canDirectApprove);
    if (!booking || this.data.directApprovingBooking) return;
    const request = orgSession.beginRequest(this, 'directApproveVenueBooking');
    this.setData({ directApprovingBooking: id });
    try {
      const confirmation = await new Promise(resolve => appToast.showModal({
        title: directApprovalCopy.directApproveAction,
        content: directApprovalCopy.venue.directApproveConfirm,
        confirmText: directApprovalCopy.directApproveAction,
        success: resolve,
        fail: () => resolve({ confirm: false })
      }));
      if (!confirmation.confirm || !orgSession.isRequestCurrent(this, request)) return;
      const result = await callFunction({ name: 'directApproveVenueBooking', data: { id } });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (result.status !== 'success') throw createResultError(result, directApprovalCopy.directApproveChanged);
      this.setData({ selectedBooking: null });
      eventBus.emit('venue:changed', { reason: 'directApproval' });
      eventBus.emit('approval:done');
      await this.loadBookingsData(directApprovalCopy.venue.directApproveSucceeded);
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request) && !error.silent) showShortToast(getErrorText(error, directApprovalCopy.directApproveChanged));
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ directApprovingBooking: '' });
    }
  },

  async deleteVenueBooking(e) {
    if (!this._bookingListReady()) return;
    if (this.data.deletingVenueBooking || this._authorizationVisible === false) return;
    if (!this.data.canDeleteVenueBookings) return showActionIssue('forbidden');
    const id = e.currentTarget.dataset.id;
    const request = orgSession.beginRequest(this, 'deleteVenueBooking');
    this.setData({ deletingVenueBooking: id });
    try {
      const preview = await callFunction({ name: 'previewVenueBookingDeletion', data: { id } });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (preview.status !== 'success') throw createResultError(preview, governanceCopy.failed);
      const confirmation = await new Promise(resolve => appToast.showModal({ title: governanceCopy.deleteTitle,
        content: governanceCopy.deleteBody.replace('{0}', preview.record.title),
        confirmText: governanceCopy.deleteConfirm, cancelText: governanceCopy.cancel,
        success: resolve, fail: () => resolve({ confirm: false }) }));
      if (!confirmation.confirm || !orgSession.isRequestCurrent(this, request)) return;
      const result = await callFunction({ name: 'deleteVenueBooking', data: { id, revision: preview.record.revision } });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (result.status !== 'success') throw createResultError(result, governanceCopy.failed);
      this.setData({ bookings: this.data.bookings.filter(item => item.id !== id), selectedBooking: null });
      eventBus.emit('venue:changed', { reason: 'deleted' });
      await this.loadBookingsData(governanceCopy.deleted);
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request) && !error.silent) appToast.showModal({ title: governanceCopy.deleteTitle, content: getErrorText(error, governanceCopy.failed), showCancel: false });
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ deletingVenueBooking: '' });
    }
  },

  _bookingListReady() {
    return this._authorizationVisible !== false && !this.data.bookingsLoading && !this.data.bookingsLoadFailed;
  },

  async loadBookingsData(savedTitle) {
    if (this._authorizationVisible === false) return;
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    const request = orgSession.beginRequest(this, 'manageBookings');
    this.setData({ bookingsLoading: true });
    try {
      const { filterStatus, filterVenueId, timeFrom, timeTo } = this.data;

      // Map computed statuses back to DB status for the API query
      const computedStatuses = ['inUse', 'completed'];
      const apiStatus = computedStatuses.includes(filterStatus) ? 'approved' : (filterStatus || undefined);

      // 1. Always fetch ALL pending bookings (regardless of time)
      const pendingReq = callFunction({
        name: 'listAllVenueBookings',
        data: { status: 'pending', venueId: filterVenueId || undefined }
      });

      // 2. Fetch bookings within time range with optional status filter
      const timeReq = callFunction({
        name: 'listAllVenueBookings',
        data: {
          status: apiStatus,
          venueId: filterVenueId || undefined,
          timeFrom: timeFrom ? timeFrom + ' 00:00' : undefined,
          timeTo: timeTo ? timeTo + ' 23:59' : undefined
        }
      });

      const [pendingRes, timeRes] = await Promise.all([pendingReq, timeReq]);
      if (!orgSession.isRequestCurrent(this, request)) return;

      // 两份记录都读取成功后才能替换目录，拒绝或缺少数据不能当作空列表。
      for (const result of [pendingRes, timeRes]) {
        if (!result || result.status !== 'success' || !validBookingRows(result.bookings)) {
          throw createResultError(result || {}, localeCopy.copy_e52119b17e);
        }
      }
      const pendingList = pendingRes.bookings;
      const timeList = timeRes.bookings;

      // Merge: pending at top (deduped), then time-filtered non-pending
      const pendingIds = new Set(pendingList.map(b => b.id));
      const nonPending = timeList.filter(b => !pendingIds.has(b.id));
      const merged = [...pendingList, ...nonPending].map(prepareVenueBookingDetail);
      // 三种时间状态都取回 approved 全集。定时判断必须包含当前被筛掉的记录。
      const current = () => this._authorizationVisible && this.data.hasPermission
        && this.data.activeTab === 'bookings' && orgSession.isRequestCurrent(this, request);
      watchBookingStatuses(this, merged, current, (rows, changes) => {
        if (!changes) {
          const bookings = filterStatus ? rows.filter(row => row.displayStatus === filterStatus) : rows;
          this.setData({ bookings, bookingsLoaded: true, bookingsLoading: false, bookingsLoadFailed: false });
          return;
        }
        const patch = {};
        if (filterStatus) {
          const bookings = rows.filter(row => row.displayStatus === filterStatus);
          if (bookings.length !== this.data.bookings.length || bookings.some((row, i) => row.id !== this.data.bookings[i].id)) {
            patch.bookings = bookings;
          }
        }
        for (const index of changes) {
          const row = rows[index];
          if (!filterStatus) patch['bookings[' + index + ']'] = row;
          if (this.data.bookingDetailVisible && this.data.bookingDetail && this.data.bookingDetail.id === row.id) {
            patch.bookingDetail = row;
          }
        }
        if (Object.keys(patch).length) this.setData(patch);
      });
      if (this.data.approvalPopupVisible && !this.data.loading
        && venueApprovalOutdated(this.data.approvalPopupTarget, this.data.bookings)) {
        this.closeApprovalPopup();
        showShortToast(directApprovalCopy.directApproveChanged);
      }
    } catch (e) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      const forbidden = e.status === 'forbidden' || e.statusCode === 403;
      this.setData({ bookingsLoadFailed: true, bookingsLoading: false,
        ...(forbidden ? { bookings: [], bookingDetailVisible: false, bookingDetail: null } : {}) });
      if (!e.silent) showVenueReadFailure(savedTitle, forbidden ? feedback.forbidden : feedback.readFailed);
    }
  },

  onFilterStatus(e) {
    this.setData({ filterStatus: e.currentTarget.dataset.status });
    this.loadBookingsData();
  },
  onFilterVenue(e) {
    this.setData({ filterVenueId: e.currentTarget.dataset.id || '' });
    this.loadBookingsData();
  },

  onTimeFromChange(e) {
    if (!calendarDateTime.formatDateOnly(e.detail.value) || (this.data.timeTo && e.detail.value > this.data.timeTo)) return showActionIssue('invalid');
    this.setData({ timeFrom: e.detail.value, timeFromDisplay: e.detail.value });
    this.loadBookingsData();
  },
  onTimeToChange(e) {
    if (!calendarDateTime.formatDateOnly(e.detail.value) || (this.data.timeFrom && e.detail.value < this.data.timeFrom)) return showActionIssue('invalid');
    this.setData({ timeTo: e.detail.value, timeToDisplay: e.detail.value });
    this.loadBookingsData();
  },
  onClearTime() {
    this._initBookingsTimeRange();
    this.loadBookingsData();
  },

  // ── Step-aware approve/reject (with confirmation popup) ──

  openApprovePopup(e) {
    if (!this._bookingListReady()) return;
    const id = e.currentTarget.dataset.id;
    const booking = this.data.bookings.find(b => b.id === id);
    if (!booking) return;
    this.setData({
      approvalPopupVisible: true,
      approvalPopupId: id,
      approvalPopupAction: 'approve',
      approvalPopupComment: '',
      approvalPopupTarget: booking
    });
  },

  openRejectPopup(e) {
    if (!this._bookingListReady()) return;
    const id = e.currentTarget.dataset.id;
    const booking = this.data.bookings.find(b => b.id === id);
    if (!booking) return;
    this.setData({
      approvalPopupVisible: true,
      approvalPopupId: id,
      approvalPopupAction: 'reject',
      approvalPopupComment: '',
      approvalPopupTarget: booking
    });
  },

  closeApprovalPopup() {
    this.setData({
      approvalPopupVisible: false,
      approvalPopupId: '',
      approvalPopupAction: '',
      approvalPopupComment: '',
      expandedNodeKey: '',
      approvalPopupTarget: null
    });
  },

  onApprovalCommentInput(e) {
    this.setData({ approvalPopupComment: e.detail.value });
  },

  async submitApprovalAction() {
    const { approvalPopupId, approvalPopupAction, approvalPopupComment, approvalPopupTarget } = this.data;
    if (!this._bookingListReady() || !this.data.approvalPopupVisible || this.data.loading) return;
    if (!approvalPopupId || !approvalPopupAction) return showActionIssue('changed');

    if (!approvalPopupTarget || approvalPopupTarget.id !== approvalPopupId) return showActionIssue('changed');

    const operation = venueApprovalRequest(approvalPopupTarget, approvalPopupAction, approvalPopupComment);
    const label = approvalPopupAction === 'approve'
      ? (operation.name === 'approveVenueBookingStep' ? localeCopy.bookingApprovalStepPassed : localeCopy.bookingApproved)
      : localeCopy.bookingRejected;

    this.setData({ loading: true });
    try {
      const res = await callFunction(operation);
      if (venueApprovalChanged(res, approvalPopupAction)) {
        this.closeApprovalPopup();
        showShortToast(directApprovalCopy.directApproveChanged);
        return this.loadBookingsData();
      }
      if (res.status === 'success') {
        this.closeApprovalPopup();
        this.loadBookingsData(label);
        if (this.data.scheduleVisible) this.loadVenueTimetable();
        eventBus.emit('venue:changed', { reason: approvalPopupAction, bookingId: approvalPopupId });
        eventBus.emit('approval:done');
      } else {
        throw createResultError(res, localeCopy.copy_0531ed9e78);
      }
    } catch (e) {
      showShortToast(getErrorText(e, localeCopy.copy_0531ed9e78));
    } finally {
      this.setData({ loading: false });
    }
  },

  // ── Admin Timetable / Schedule ──
  _setScheduleWeek(scheduleWeekStart) {
    this.setData({ scheduleWeekStart, scheduleWeekLabel: bookingCopy.weekFrom(scheduleWeekStart) });
  },
  _initWeekStart() {
    this._setScheduleWeek(getSystemWeekStart());
  },

  // 同一身份重新取得场地目录后再恢复原周，不让旧日程与本周标题混用。
  _restoreAdminSchedule() {
    const { week, booking } = this._resumeAdminSchedule;
    this._resumeAdminSchedule = null;
    const id = this.data.scheduleVenueId;
    const venue = this.data.venues.find(item => item.id === id)
      || this.data.additionalVenues.find(item => item.id === id && item.schedule);
    if (!venue || (booking && !canOperate(this, 'venue.bookings', 'createApproved'))) {
      this._adminBookingRequest = null;
      this.setData({ adminBookingSaving: false, _adminDayData: null });
      if (!this.data.venueLoadFailed) showActionIssue('changed');
      return;
    }
    this.setData({ scheduleVisible: true, scheduleVenueName: venue.name,
      scheduleWeekStart: week, scheduleWeekLabel: bookingCopy.weekFrom(week),
      adminBookingVisible: booking, adminBookingVenueName: booking ? venue.name : '' });
    if (!booking) return this.loadVenueTimetable();
    const operation = this._adminBookingRequest;
    if (operation) {
      // 只恢复已发请求的回执处理，绝不再次创建借用。
      operation.request = orgSession.beginRequest(this, 'createAdminVenueBooking');
      return this._showAdminBookingResult(operation);
    }
    if (!this.data._adminDayData) this._loadAdminAvailability(this.data.adminBookingStartDate, this.data.adminBookingTimeStart);
  },

  async openVenueSchedule(e) {
    if (this.data.adminBookingVisible || this.data.adminBookingSaving) return;
    const id = e.currentTarget.dataset.id;
    const venue = this.data.venues.find(item => item.id === id)
      || this.data.additionalVenues.find(item => item.id === id && item.schedule);
    if (!venue) return;
    this.setData({ scheduleVisible: true, scheduleVenueId: id, scheduleVenueName: venue.name, timetableColumns: [] });
    await this.loadVenueTimetable();
  },
  closeVenueSchedule() {
    if (this.data.adminBookingVisible || this.data.adminBookingSaving) return;
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    this.setData({ scheduleVisible: false, bookingDetailVisible: false, bookingDetail: null, activityDetailVisible: false, activityDetail: null, expandedNodeKey: '' });
  },

  onTimetableScroll(e) {
    _timetableScrollTop = e.detail.scrollTop || 0;
  },

  async loadVenueTimetable() {
    const request = orgSession.beginRequest(this, 'manageTimetable');
    const { scheduleVenueId, scheduleWeekStart } = this.data;
    if (this.data.timetableColumns.length) this.setData({ timetableColumns: [] });
    const dateTo = addDateDays(scheduleWeekStart, 6);
    appToast.showLoading({ title: localeCopy.copy_fc99c4cc7b });
    try {
      const res = await callFunction({
        name: 'getVenueSchedule',
        data: { venueId: scheduleVenueId, dateFrom: scheduleWeekStart, dateTo }
      });
      if (!orgSession.isRequestCurrent(this, request) || !this.data.scheduleVisible) return;
      if (res.status === 'success' && Array.isArray(res.dailySchedules)) this._buildAdminTimetable(res.dailySchedules);
      else showShortToast(res.message || localeCopy.copy_e52119b17e);
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request) && this.data.scheduleVisible) showShortToast(getErrorText(e, localeCopy.copy_e52119b17e));
    } finally {
      if (orgSession.isRequestCurrent(this, request)) appToast.hideLoading();
    }
  },

  _buildAdminTimetable(dailySchedules) {
    const weekDayLabels = [localeCopy.copy_92af9d9017,localeCopy.copy_e3233a4b58,localeCopy.copy_2f48862253,localeCopy.copy_017e3df1a1,localeCopy.copy_41a9548e60,localeCopy.copy_f2c74088c9,localeCopy.copy_a814b25100];
    const columns = [];
    for (let i = 0; i < 7; i++) {
      const dateStr = addDateDays(this.data.scheduleWeekStart, i);
      const dateDisplay = dateStr.slice(5).replace('-', '/');
      const dayData = dailySchedules.find(ds => ds.date === dateStr);
      const col = this._buildDayColumn(dayData, dateStr, weekDayLabels[i], dateDisplay);
      columns.push(col);
    }
    this.setData({ timetableColumns: columns });
  },

  _buildDayColumn(dayData, dateStr, label, dateDisplay) {
    const openBlocks = [];
    const eventBlocks = [];
    const timeTargets = [];

    if (dayData && dayData.openSlots) {
      for (const o of dayData.openSlots) {
        const { top, height } = calcBlock(o.timeStart, o.timeEnd);
        const s = timeToMin(o.timeStart);
        const e = timeToMin(o.timeEnd);
        openBlocks.push({ top: top + HEADER_H + TEXT_OFFSET, height, startMin: s, endMin: e, duration: e - s });
        // Generate time targets only within this open slot, at half-hour intervals
        for (let min = s; min < e; min += 30) {
          const hh = Math.floor(min / 60);
          const mm = min % 60;
          const offset_rpx = (min - s) / (e - s) * height;
          timeTargets.push({
            top: top + HEADER_H + TEXT_OFFSET + offset_rpx,
            time: String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0')
          });
        }
      }
    }

    if (dayData && dayData.activitySlots) {
      for (const a of dayData.activitySlots) {
        const { top, height } = calcBlock(a.timeStart, a.timeEnd);
        eventBlocks.push({
          top: top + HEADER_H + TEXT_OFFSET,
          height,
          status: 'activity',
          label: a.ruleName || localeCopy.copy_acd4c5c171,
          type: 'activity',
          activity: a.activity || {
            id: a.ruleId,
            name: a.ruleName || localeCopy.copy_acd4c5c171,
            occurrenceStart: a.fullTimeStart || (dateStr + ' ' + a.timeStart),
            occurrenceEnd: a.fullTimeEnd || (dateStr + ' ' + a.timeEnd),
            cycleType: '',
            cycleValues: {}
          }
        });
      }
    }

    if (dayData && dayData.bookedSlots) {
      for (const b of dayData.bookedSlots) {
        const { top, height } = calcBlock(b.timeStart, b.timeEnd);
        eventBlocks.push({
          top: top + HEADER_H + TEXT_OFFSET, height,
          status: b.status === 'pending' ? 'pending' : 'booked',
          label: b.title || localeCopy.copy_8aa6e63e5e,
          type: 'booking',
          booking: buildScheduleBooking(b)
        });
      }
    }

    return { date: dateStr, label, dateDisplay, openBlocks, eventBlocks, timeTargets };
  },

  onTimetablePrevWeek() {
    this._setScheduleWeek(addDateDays(this.data.scheduleWeekStart, -7));
    this.loadVenueTimetable();
  },
  onTimetableNextWeek() {
    this._setScheduleWeek(addDateDays(this.data.scheduleWeekStart, 7));
    this.loadVenueTimetable();
  },

  onTimetableBlockTap(e) {
    const block = e.currentTarget.dataset.block;
    if (block && block.activity) {
      this.viewActivityScheduleDetail(block.activity);
      return;
    }
    if (!block || !block.booking) return;
    if (block.booking.visibility === 'occupancy_only') {
      this.openOccupiedPopup(block.booking);
      return;
    }
    // 与借用记录列表一致的详情组装：状态与审批进度时间轴
    watchScheduleBooking(this, prepareVenueBookingDetail(block.booking), () => this._authorizationVisible
      && this.data.scheduleVisible && this.data.bookingDetailVisible
      && (!this._activeOrgSnapshot || orgSession.isCurrent(this._activeOrgSnapshot)));
  },

  onActivityCycleDateChange(e) {
    if (this.data.ruleSaving) return;
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ ['ruleForm.cycleValues.' + field]: e.detail.value });
  },

  onActivityCycleTimeChange(e) {
    if (this.data.ruleSaving) return;
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ ['ruleForm.cycleValues.' + field]: e.detail.value });
  },

  onActivityPeriodModeTap(e) {
    if (this.data.ruleSaving) return;
    const mode = e.currentTarget.dataset.mode;
    if (!['none', 'range', 'count'].includes(mode)) return;
    const currentMode = this.data.ruleForm.cycleValues.periodMode;
    this.setData({ 'ruleForm.cycleValues.periodMode': currentMode === mode ? 'none' : mode });
  },

  onActivityIntervalUnitChange(e) {
    if (this.data.ruleSaving) return;
    const unit = ['day', 'week'][Number(e.detail.value)];
    if (unit && this.data.ruleForm.cycleType === 'repeat') this.setData({ 'ruleForm.cycleValues.intervalUnit': unit });
  },

  onActivityRepeatField(e) {
    if (this.data.ruleSaving) return;
    const field = e.currentTarget.dataset.field;
    const value = Math.max(0, Number(e.detail.value) || 0);
    if (!field) return;
    this.setData({ ['ruleForm.cycleValues.' + field]: value });
  },
  openOccupiedPopup(booking) {
    const start = booking.timeStartDisplay || '';
    const end = booking.timeEndDisplay || '';
    const timeText = start && end ? factsCopy.timeRange(start, end) : factsCopy.timeRangeMissing;
    this.setData({ occupiedPopupVisible: true, occupiedPopupTime: timeText });
  },
  closeOccupiedPopup() { this.setData({ occupiedPopupVisible: false, occupiedPopupTime: '' }); },

  onTimeTargetTap(e) {
    if (!this.data.scheduleVisible || this.data.adminBookingVisible || this.data.adminBookingSaving) return;
    if (this.data.authorizationEnforced && !this.data.actionCapabilities['venue.bookings.createApproved']) return showActionIssue('forbidden');
    // Same pattern as date: data-date + data-time from DOM, no coordinate math
    const date = e.currentTarget.dataset.date;
    const time = e.currentTarget.dataset.time;
    const day = this.data.timetableColumns.find(column => column.date === date);
    if (!day || !day.timeTargets.some(target => target.time === time)) return this.onTimetableOpenTap();
    this.setData({
      adminBookingVisible: true,
      adminBookingVenueId: this.data.scheduleVenueId,
      adminBookingVenueName: this.data.scheduleVenueName,
      adminBookingStartDate: date,
      adminBookingStartDateDisplay: date,
      adminBookingEndDate: date,
      adminBookingEndDateDisplay: date,
      adminBookingTimeStart: time,
      adminBookingTimeEnd: '',
      adminBookingTitle: '',
      adminBookingDesc: '',
      adminDailySlots: []
    });
    this._loadAdminAvailability(date, time);
  },

  onTimetableOpenTap() {
    // 开放时段已有携带明确日期/时刻的点击单元；空白与表头不猜测时间。
    showShortToast(controlLayoutCopy.timeRangeUnavailable);
  },

  closeBookingDetail() {
    if (this.data.scheduleVisible && this._stopBookingStatusClock) this._stopBookingStatusClock();
    this.setData({ bookingDetailVisible: false, bookingDetail: null, expandedNodeKey: '' });
  },

  viewActivityScheduleDetail(activity) {
    if (!activity) return;
    this.setData({ activityDetailVisible: true, activityDetail: {
      name: activity.name || localeCopy.copy_acd4c5c171,
      id: activity.id,
      occurrenceDate: calendarDateTime.formatAbsoluteDate(activity.occurrenceStart),
      venueName: this.data.scheduleVenueName,
      cycleLabel: formatActivityCycleLabel(activity.cycleType, activity.cycleValues),
      cycleType: activity.cycleType, cycleValues: activity.cycleValues,
      occurrenceTime: activity.occurrenceStart && activity.occurrenceEnd ? formatActivityTimeRange(activity.occurrenceStart, activity.occurrenceEnd, { startReviewStatus: activity.occurrenceStartReviewStatus, endReviewStatus: activity.occurrenceEndReviewStatus }) : factsCopy.timeRangeMissing,
      note: localeCopy.copy_c1ce05d451
    }});
  },

  viewBookingDetail(e) {
    if (!this._bookingListReady()) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.bookings.find(function(b) { return b.id === id; });
    if (!item) return;
    if (item.visibility === 'occupancy_only') {
      showShortToast(localeCopy.copy_d52606f8f8);
      return;
    }
    this.setData({ bookingDetailVisible: true, bookingDetail: item, expandedNodeKey: '' });
  },

  // ── Admin Quick Booking ──
  closeAdminBooking() {
    if (this.data.adminBookingSaving) return;
    this._adminTimelineDrag = null;
    this._adminAvailabilityGeneration = (this._adminAvailabilityGeneration || 0) + 1;
    appToast.hideLoading();
    this.setData({ adminBookingVisible: false, adminBookingVenueId: '', adminBookingVenueName: '' });
    if (this.data.scheduleVisible && !this.data.timetableColumns.length) this.loadVenueTimetable();
  },

  onAdminStartDateChange(e) {
    if (!this.data.adminBookingVisible || this.data.adminBookingSaving) return;
    const d = e.detail.value;
    this.setData({
      adminBookingStartDate: d, adminBookingStartDateDisplay: d,
      adminBookingEndDate: d, adminBookingEndDateDisplay: d,
      adminBookingTimeStart: '', adminBookingTimeEnd: '',
      adminStartHours: [], adminStartHourIdx: 0, adminStartMinIdx: 0,
      adminEndHours: [], adminEndHourIdx: 0, adminEndMinIdx: 0,
      _adminDayData: null
    });
    this._loadAdminAvailability(d);
  },

  async _loadAdminAvailability(dateStr, presetTime) {
    if (!dateStr) return;
    this._adminTimelineDrag = null;
    const generation = (this._adminAvailabilityGeneration || 0) + 1;
    this._adminAvailabilityGeneration = generation;
    const request = orgSession.beginRequest(this, 'adminAvailability');
    const venueId = this.data.scheduleVenueId;
    this.setData({ adminTimelineBlocks: [], adminTimelineSelection: null, _adminDayData: null, adminStartHours: [], adminEndHours: [] });
    appToast.showLoading({ title: localeCopy.copy_96eaa4c0be });
    try {
      const res = await callFunction({ name: 'getVenueSchedule',
        data: { venueId, dateFrom: dateStr, dateTo: dateStr } });
      if (generation !== this._adminAvailabilityGeneration || !this.data.adminBookingVisible || !orgSession.isRequestCurrent(this, request)) return;
      if (res.status !== 'success') return showShortToast(getErrorText(res, feedback.readFailed) || feedback.readFailed);
      const dayData = (res.dailySchedules || [])[0];
      if (venueId !== this.data.scheduleVenueId || (res.venueId != null && res.venueId !== venueId) ||
          (dayData && dayData.date && dayData.date !== dateStr)) return showActionIssue('changed');
      const first = adminTimeSelection.freeRanges(dayData)[0];
      const start = presetTime || this.data.adminBookingTimeStart || (first ? adminTimeSelection.time(first[0]) : '');
      const chosen = adminTimeSelection.choose(dayData, start, this.data.adminBookingTimeEnd, true);
      this.setData(Object.assign(adminTimeSelection.patch(dayData, start, chosen ? chosen.end : ''), {
        _adminDayData: dayData || null, adminTimelineBlocks: dayData ? this._buildAdminTimeline(dayData) : []
      }));
    } catch (e) {
      if (generation === this._adminAvailabilityGeneration && orgSession.isRequestCurrent(this, request)) showShortToast(getErrorText(e, feedback.readFailed) || feedback.readFailed);
    } finally {
      if (generation === this._adminAvailabilityGeneration) appToast.hideLoading();
    }
  },

  onAdminStartHourChange(e) { this._onAdminTimePicker('start', 'hour', e); },
  onAdminStartMinChange(e) { this._onAdminTimePicker('start', 'minute', e); },
  onAdminEndHourChange(e) { this._onAdminTimePicker('end', 'hour', e); },
  onAdminEndMinChange(e) { this._onAdminTimePicker('end', 'minute', e); },

  _onAdminTimePicker(handle, field, e) {
    if (this.data.adminBookingSaving) return;
    const prefix = handle === 'start' ? 'adminStart' : 'adminEnd';
    const index = Number(e.detail.value);
    const hour = this.data[prefix + 'Hours'][field === 'hour' ? index : this.data[prefix + 'HourIdx']];
    if (!hour) return;
    const minute = field === 'minute' ? index : hour.minute;
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) return;
    this._applyAdminTime(handle, adminTimeSelection.time(hour.value * 60 + minute), false);
  },

  _buildAdminTimeline(dayData) {
    const blocks = [];
    const append = (slots, status) => (slots || []).forEach((slot) => {
      const start = timeToMin(slot.timeStart);
      const end = timeToMin(slot.timeEnd);
      if (end > start) blocks.push({ status, left: (start / 1440 * 100).toFixed(2), width: ((end - start) / 1440 * 100).toFixed(2) });
    });
    append(dayData.openSlots, 'free');
    append(dayData.bookedSlots, 'booked');
    append(dayData.activitySlots, 'activity');
    return blocks;
  },

  _syncAdminTimelineSelection() {
    this.setData(adminTimeSelection.patch(this.data._adminDayData, this.data.adminBookingTimeStart, this.data.adminBookingTimeEnd));
  },

  _applyAdminTime(handle, value, dragging) {
    const start = handle === 'start' ? value : this.data.adminBookingTimeStart;
    const end = handle === 'end' ? value : this.data.adminBookingTimeEnd;
    // 拖动不可跨过另一端；原生选择框修改开始时才自动建议结束时间。
    const chosen = adminTimeSelection.choose(this.data._adminDayData, start, end, handle === 'start' && !dragging);
    if (!chosen) {
      if (!dragging) { this._syncAdminTimelineSelection(); showShortToast(controlLayoutCopy.timeRangeUnavailable); }
      return;
    }
    if (chosen.start === this.data.adminBookingTimeStart && chosen.end === this.data.adminBookingTimeEnd) return;
    this.setData(adminTimeSelection.patch(this.data._adminDayData, chosen.start, chosen.end));
  },

  onAdminTimelineStart(e) {
    if (this.data.adminBookingSaving) return;
    const touch = e.touches && e.touches[0];
    const handle = e.currentTarget.dataset.handle;
    if (!touch || (handle !== 'start' && handle !== 'end')) return;
    const value = handle === 'start' ? this.data.adminBookingTimeStart : this.data.adminBookingTimeEnd;
    const initial = adminTimeSelection.minutes(value);
    if (initial === null) return;
    const drag = { handle, initial, originX: touch.clientX, width: 0, latestX: touch.clientX };
    this._adminTimelineDrag = drag;
    (this.createSelectorQuery ? this.createSelectorQuery() : wx.createSelectorQuery()).select('.admin-timeline-drag .timeline-bar').boundingClientRect((rect) => {
      if (this._adminTimelineDrag !== drag || !this.data.adminBookingVisible) return;
      if (!rect || !(rect.width > 0)) { this._adminTimelineDrag = null; return; }
      drag.width = rect.width;
      // 使用触点位移，按住标签边缘不改变时间。
      this._flushAdminTimelineDrag(drag);
      if (drag.ended && this._adminTimelineDrag === drag) this._adminTimelineDrag = null;
    }).exec();
  },

  _flushAdminTimelineDrag(drag) {
    if (this._adminTimelineDrag !== drag || !drag.width || drag.latestX === drag.originX) return;
    const minute = adminTimeSelection.dragMinute(drag.initial, drag.latestX - drag.originX, drag.width);
    if (minute !== null) this._applyAdminTime(drag.handle, adminTimeSelection.time(minute), true);
  },

  onAdminTimelineMove(e) {
    const drag = this._adminTimelineDrag;
    const touch = e.touches && e.touches[0];
    if (!drag || !touch) return;
    drag.latestX = touch.clientX;
    if (drag.queued) return;
    drag.queued = true;
    wx.nextTick(() => { drag.queued = false; this._flushAdminTimelineDrag(drag); });
  },

  onAdminTimelineEnd(e) {
    const drag = this._adminTimelineDrag;
    if (e && e.type === 'touchcancel') { this._adminTimelineDrag = null; return; }
    if (drag) {
      const touch = e && e.changedTouches && e.changedTouches[0];
      if (touch) drag.latestX = touch.clientX;
      // 快速松手可能早于异步测量；保留终点，测量完成后只结算本次手势。
      drag.ended = true;
      if (!drag.width) return;
      this._flushAdminTimelineDrag(drag);
    }
    this._adminTimelineDrag = null;
  },

  onAdminSelectPurpose(e) {
    if (!this.data.adminBookingVisible || this.data.adminBookingSaving) return;
    const text = e.currentTarget.dataset.text;
    this.setData({ adminBookingTitle: text });
  },

  onAdminFieldInput(e) {
    if (!this.data.adminBookingVisible || this.data.adminBookingSaving) return;
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  async submitAdminBooking() {
    if (!this.data.adminBookingVisible || this.data.adminBookingSaving) return;
    if (!requireVenueWrite(this, 'venue.bookings', 'createApproved')) return;
    const { scheduleVenueId, adminBookingStartDate, adminBookingTitle, adminBookingTimeStart, adminBookingTimeEnd, adminBookingDesc, _adminDayData } = this.data;
    if (!scheduleVenueId || !adminBookingStartDate || !adminBookingTimeStart || !adminBookingTimeEnd) {
      showShortToast(localeCopy.copy_9dc5c7d79f); return;
    }
    if (scheduleVenueId !== this.data.adminBookingVenueId || !_adminDayData ||
        _adminDayData.date !== adminBookingStartDate) return showActionIssue('changed');
    if (!String(adminBookingTitle || '').trim()) { showShortToast(localeCopy.copy_7db68605c6); return; }
    const timeStart = adminBookingStartDate + 'T' + adminBookingTimeStart;
    const timeEnd = adminBookingStartDate + 'T' + adminBookingTimeEnd;
    if (timeStart >= timeEnd) { showShortToast(localeCopy.copy_0b091cba77); return; }

    // Validate range with interval merging
    if (_adminDayData) {
      const rangeStart = timeToMin(adminBookingTimeStart);
      const rangeEnd = timeToMin(adminBookingTimeEnd);
      const mergedOpen = mergeIntervals(slotsToIntervals(_adminDayData.openSlots || []));
      const gap = findOpenGap(rangeStart, rangeEnd, mergedOpen);
      if (gap >= 0) {
        const h = String(Math.floor(gap / 60)).padStart(2, '0');
        const mi = String(gap % 60).padStart(2, '0');
        showShortToast(bookingCopy.venueClosedAt(h + ':' + mi)); return;
      }
      const mergedBlocked = mergeIntervals([
        ...slotsToIntervals(_adminDayData.bookedSlots || []),
        ...slotsToIntervals(_adminDayData.activitySlots || [])
      ]);
      const conflict = findBlockedOverlap(rangeStart, rangeEnd, mergedBlocked);
      if (conflict) {
        const h = String(Math.floor(conflict.start / 60)).padStart(2, '0');
        const mi = String(conflict.start % 60).padStart(2, '0');
        showShortToast(bookingCopy.occupiedRange(h + ':' + mi)); return;
      }
    }

    const operation = { request: orgSession.beginRequest(this, 'createAdminVenueBooking'), venueId: scheduleVenueId };
    this._adminTimelineDrag = null;
    this._adminBookingRequest = operation;
    this.setData({ adminBookingSaving: true });
    try {
      operation.result = await callFunction({
        name: 'createAdminVenueBooking',
        data: { venueId: scheduleVenueId, title: adminBookingTitle, description: adminBookingDesc,
                timeStart, timeEnd }
      });
    } catch (e) {
      operation.error = e;
    }
    operation.finished = true;
    this._showAdminBookingResult(operation);
  },

  _showAdminBookingResult(operation) {
    if (!operation.finished || this._adminBookingRequest !== operation || !this.data.adminBookingVisible
      || !orgSession.isRequestCurrent(this, operation.request) || this.data.adminBookingVenueId !== operation.venueId
      || this.data.scheduleVenueId !== operation.venueId) return;
    this._adminBookingRequest = null;
    if (operation.result && operation.result.status === 'success') {
      if (!this.data.scheduleVisible) showShortToast(localeCopy.bookingCreated, 'success');
      this.setData({ adminBookingSaving: false, adminBookingVisible: false, adminBookingVenueId: '', adminBookingVenueName: '', _adminDayData: null });
      if (this.data.scheduleVisible) this.loadVenueTimetable();
    } else {
      this.setData({ adminBookingSaving: false });
      showVenueBookingWriteFailure(operation.error || operation.result, localeCopy.copy_ccd4af477f);
    }
  },

  // ── Purpose Management ──
  openPurposeManager() {
    if (!this.data.visibleTabs.some(item => item.key === 'purposes')) return;
    this.setData({ activeTab: 'purposes', purposeEditId: '', purposeEditText: '' });
    this.loadPurposes();
  },
  closePurposeManager() { this.setData({ purposeVisible: false }); },

  async loadPurposes(savedTitle) {
    const request = orgSession.beginRequest(this, 'managePurposes');
    try {
      const res = await callFunction({ name: 'listVenueBookingPurposes', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (!res || res.status !== 'success' || !Array.isArray(res.purposes)) throw createResultError(res, feedback.readFailed);
      this.setData({ purposes: res.purposes });
    } catch (e) {
      if (!orgSession.isRequestCurrent(this, request) || e.silent) return;
      const message = getErrorText(e, feedback.readFailed);
      showVenueReadFailure(savedTitle, message);
    }
  },

  onPurposeFieldInput(e) {
    this.setData({ purposeEditText: e.detail.value });
  },

  startEditPurpose(e) {
    if (!requireVenueWrite(this, 'venue.purposes', 'update')) return;
    const id = e.currentTarget.dataset.id;
    const p = this.data.purposes.find(p => p.id === id);
    if (p) this.setData({ purposeEditId: p.id, purposeEditText: p.text });
  },

  cancelPurposeEdit() {
    this.setData({ purposeEditId: '', purposeEditText: '' });
  },

  async savePurpose() {
    const { purposeEditId, purposeEditText } = this.data;
    if (!requireVenueWrite(this, 'venue.purposes', purposeEditId ? 'update' : 'create')) return;
    const normalizedText = String(purposeEditText || '').trim();
    if (!normalizedText) { showShortToast(localeCopy.copy_fdb45fb38f); return; }
    if (unicodeLength(normalizedText) > BOOKING_PURPOSE_MAX_LENGTH) {
      showShortToast(localeCopy.bookingPurposeTooLong);
      return;
    }
    try {
      const res = await callFunction({
        name: 'saveVenueBookingPurpose',
        data: { id: purposeEditId, text: normalizedText }
      });
      if (res.status === 'success') {
        this.setData({ purposeEditId: '', purposeEditText: '' });
        await this.loadPurposes(localeCopy.purposeSaved);
      } else throw createResultError(res, localeCopy.copy_215e3c57da);
    } catch (e) { showShortToast(getErrorText(e, localeCopy.copy_215e3c57da)); }
  },

  deletePurpose(e) {
    if (!requireVenueWrite(this, 'venue.purposes', 'delete')) return;
    const id = e.currentTarget.dataset.id;
    const purpose = (this.data.purposes || []).find((item) => String(item.id || '') === String(id || ''));
    if (!purpose) return;
    const target = Object.freeze({ id: String(purpose.id || ''), text: String(purpose.text || '') });
    const that = this;
    appToast.showModal({
      title: localeCopy.copy_7f31eec657,
      content: localeCopy.bookingPurposeDelete(target.text),
      confirmText: localeCopy.copy_acc985cabc,
      cancelText: localeCopy.copy_06dbb49961,
      success: function(modalResult) {
        if (!modalResult.confirm) return;
        that._deletePurposeTarget(target);
      }
    });
  },

  async _deletePurposeTarget(target) {
    if (!requireVenueWrite(this, 'venue.purposes', 'delete')) return;
    if (!target || !target.id) return;
    try {
      const res = await callFunction({ name: 'deleteVenueBookingPurpose', data: { id: target.id } });
      if (res.status === 'success') await this.loadPurposes(localeCopy.purposeDeleted);
      else throw createResultError(res, localeCopy.copy_076bb5d383);
    } catch (e) { showShortToast(getErrorText(e, localeCopy.copy_076bb5d383)); }
  },

  // ═══════════════ APPROVAL FLOW MANAGEMENT (inline in rule editor) ═══════════════

  async loadApprovalFlow() {
    if (!canOperate(this, 'venue.approvals', 'read')) return;
    const venueId = this.data.rulesVenueId;
    if (!venueId) return;
    const request = orgSession.beginRequest(this, 'manageApprovalFlow');
    this.setData({ approvalFlowsLoaded: false });
    try {
      const res = await callFunction({ name: 'listVenueApprovalFlows', data: { venueId, includeInactive: true } });
      if (!orgSession.isRequestCurrent(this, request) || this.data.rulesVenueId !== venueId) return;
      if (res.status === 'success' && Array.isArray(res.flows)) {
        const flows = res.flows.map(flow => Object.assign({}, flow, {
          readableSteps: Array.isArray(flow.steps),
          completeMetadata: hasFlowMetadata(flow)
        }));
        let selected = this.data.selectedFlowId
          ? flows.find(function(flow) { return flow.id === this.data.selectedFlowId; }.bind(this))
          : flows[0];
        if (!selected && flows.length) selected = flows[0];
        const patch = { approvalFlows: flows, approvalFlowsLoaded: true, approvalFlow: selected || null };
        if (selected) {
          patch.selectedFlowId = selected.id;
          patch.selectedFlowName = selected.name || '';
          patch.approvalFlowSteps = selected.steps || [];
          patch.allowUserSelectFlow = Number(selected.allow_user_select) === 1;
          patch.allowDesignateFirstFlow = Number(selected.allow_designate_first) === 1;
          patch.allowDesignateNextFlow = Number(selected.allow_designate_next) === 1;
        } else {
          patch.selectedFlowId = '';
          patch.selectedFlowName = '';
          patch.approvalFlowSteps = [];
          patch.allowUserSelectFlow = false;
          patch.allowDesignateFirstFlow = false;
          patch.allowDesignateNextFlow = false;
        }
        this.setData(patch);
        if (!this.data.allDepartments.length || !this.data.allWorkGroups.length) {
          this.loadFlowReferenceData();
        }
        return true;
      }
      return false;
    } catch (_) { return false; }
  },

  addApprovalFlow() {
    if (this.data.flowFlagSaving || this.data.rulesLoading || this.data.rulesFailed) return;
    if (!requireVenueWrite(this, 'venue.approvals', 'create')) return;
    this._openApprovalFlowEditor({
      id: '',
      name: localeCopy.copy_9835b165c7,
      is_active: 1,
      allow_user_select: 0,
      allow_designate_first: 0,
      allow_designate_next: 0,
      steps: []
    });
  },

  onBookingWindowSettingMode(e) {
    const side = e.currentTarget.dataset.side;
    const modeIndex = Number(e.detail.value);
    const mode = modeIndex === 1 ? 'days' : (modeIndex === 2 ? 'duration' : 'none');
    if (side !== 'open' && side !== 'deadline') return;
    this.setData({ ['bookingWindowForm.' + side + '.mode']: mode });
  },

  onBookingWindowSettingDays(e) {
    const side = e.currentTarget.dataset.side;
    if (side !== 'open' && side !== 'deadline') return;
    this.setData({ ['bookingWindowForm.' + side + '.days']: e.detail.value });
  },

  onBookingWindowSettingHours(e) {
    const side = e.currentTarget.dataset.side;
    if (side !== 'open' && side !== 'deadline') return;
    this.setData({ ['bookingWindowForm.' + side + '.hours']: Number(e.detail.value) || 0 });
  },

  onBookingWindowSettingMinutes(e) {
    const side = e.currentTarget.dataset.side;
    if (side !== 'open' && side !== 'deadline') return;
    this.setData({ ['bookingWindowForm.' + side + '.minutes']: Number(e.detail.value) || 0 });
  },

  async saveBookingWindowSettings() {
    if (!requireVenueWrite(this, 'venue.bookingWindows', 'create')) return;
    const windowForm = this.data.bookingWindowForm || emptyBookingWindow();
    const openMinutes = bookingWindowMinutes(windowForm.open);
    const deadlineMinutes = bookingWindowMinutes(windowForm.deadline);
    if (openMinutes !== null && deadlineMinutes !== null && openMinutes < deadlineMinutes) {
      showShortToast(localeCopy.copy_b1545efd70);
      return;
    }
    try {
      const res = await callFunction({
        name: 'saveVenueBookingWindow',
        data: { venueId: this.data.rulesVenueId, bookingWindow: windowForm }
      });
      if (res.status === 'success') {
        await this.refreshRules(localeCopy.bookingWindowSaved);
      } else throw createResultError(res, localeCopy.copy_215e3c57da);
    } catch (e) { showShortToast(getErrorText(e, localeCopy.copy_215e3c57da)); }
  },

  async toggleApprovalFlowFlag(e) {
    if (this.data.flowFlagSaving || this.data.rulesLoading || this.data.rulesFailed || this._authorizationVisible === false) return;
    const id = String(e.currentTarget.dataset.id || '');
    const field = String(e.currentTarget.dataset.field || '');
    const value = Boolean(e.detail.value);
    const flow = (this.data.approvalFlows || []).find(function(item) { return item.id === id; });
    if (!flow || !FLOW_FLAGS.includes(field) || !hasFlowMetadata(flow)) return showActionIssue('changed');
    if (!requireVenueWrite(this, 'venue.approvals', 'update')) {
      this.setData({ approvalFlows: this.data.approvalFlows });
      return;
    }
    const venueId = this.data.rulesVenueId;
    if (!venueId || !this.data.rulesVisible) return showActionIssue('changed');
    const request = orgSession.beginRequest(this, 'manageFlowFlag');
    // 三个字段由同一个接口整体保存。第二次操作必须基于上一次已确认的值。
    const original = this.data.approvalFlows;
    const next = original.map(item => item.id === id ? { ...item, [field]: value ? 1 : 0 } : item);
    this.setData({ approvalFlows: next, flowFlagSaving: true });
    const allowUserSelect = field === 'allow_user_select'
      ? value
      : Number(flow.allow_user_select) === 1;
    const allowDesignateFirst = field === 'allow_designate_first'
      ? value
      : Number(flow.allow_designate_first) === 1;
    const allowDesignateNext = field === 'allow_designate_next'
      ? value
      : Number(flow.allow_designate_next) === 1;
    try {
      const res = await callFunction({
        name: 'saveVenueApprovalFlowMeta',
        data: {
          venueId,
          flowId: id,
          name: flow.name || localeCopy.copy_890d7f4874,
          allowUserSelect,
          allowDesignateFirst,
          allowDesignateNext
        }
      });
      if (!orgSession.isRequestCurrent(this, request) || this.data.rulesVenueId !== venueId) return;
      if (res.status === 'success') {
        const patch = { flowFlagSaving: false };
        if (id === this.data.selectedFlowId) {
          patch.approvalFlow = next.find(item => item.id === id);
          if (field === 'allow_designate_first') patch.allowDesignateFirstFlow = value;
          if (field === 'allow_designate_next') patch.allowDesignateNextFlow = value;
          if (field === 'allow_user_select') patch.allowUserSelectFlow = value;
        }
        this.setData(patch);
      } else throw createResultError(res);
    } catch (err) {
      if (!orgSession.isRequestCurrent(this, request) || this.data.rulesVenueId !== venueId) return;
      this.setData({ approvalFlows: original, flowFlagSaving: false });
      showShortToast(getErrorText(err));
      await this.refreshRules();
    }
  },

  deleteApprovalFlow(e) {
    if (this.data.flowFlagSaving || this.data.rulesLoading || this.data.rulesFailed) return;
    if (!requireVenueWrite(this, 'venue.approvals', 'delete')) return;
    const id = String(e.currentTarget.dataset.id || '');
    const flow = (this.data.approvalFlows || []).find(function(item) { return item.id === id; });
    if (!flow) return;
    appToast.showModal({
      title: localeCopy.copy_7f31eec657,
      content: localeCopy.copy_19aa0fdb46,
      success: async (r) => {
        if (!r.confirm) return;
        try {
          const res = await callFunction({ name: 'deleteVenueApprovalFlow', data: { flowId: id, venueId: this.data.rulesVenueId } });
          if (res.status === 'success') {
            this.setData({ selectedFlowId: '' });
            await this.refreshRules(localeCopy.approvalFlowDeleted);
          } else throw createResultError(res, localeCopy.copy_bff49f783f);
        } catch (err) { showShortToast(getErrorText(err, localeCopy.copy_bff49f783f)); }
      }
    });
  },

  openApprovalFlowStepEditor(e) {
    if (this.data.flowFlagSaving || this.data.rulesLoading || this.data.rulesFailed) return;
    if (!requireVenueWrite(this, 'venue.approvals', 'update')) return;
    const id = String(e.currentTarget.dataset.id || '');
    const flow = (this.data.approvalFlows || []).find(function(item) { return item.id === id; });
    if (!flow) return;
    this._openApprovalFlowEditor(flow);
  },

  _openApprovalFlowEditor(flow) {
    if (this.data.authorizationEnforced && (!hasFlowMetadata(flow) || flow.is_active == null || !Array.isArray(flow.steps))) return;
    if (this.data.authorizationEnforced && ['idle', 'failed'].includes(this.data.flowIdentityState)) this.loadReferenceData();
    const steps = (flow.steps || []).map(function(s) {
      return {
        name: s.name || '',
        approvalMode: s.approval_mode || ((s.rules || []).length ? 'hr_rule' : 'admin_any'),
        rules: (s.rules || []).map(function(r) {
          return {
            natureIds: readNatureIds(r),
            departmentScope: r.department_scope || 'all', specificDepartmentId: r.specific_department_id || '',
            workGroupScope: r.work_group_scope || 'all', specificWorkGroupId: r.specific_work_group_id || '',
            identityScope: r.identity_scope || 'all', specificIdentityId: r.specific_identity_id || ''
          };
        })
      };
    });
    this.setData({
      selectedFlowId: flow.id,
      selectedFlowName: flow.name || '',
      approvalFlowSteps: flow.steps || [],
      allowUserSelectFlow: Number(flow.allow_user_select) === 1,
      allowDesignateFirstFlow: Number(flow.allow_designate_first) === 1,
      allowDesignateNextFlow: Number(flow.allow_designate_next) === 1,
      ruleEditorVisible: true,
      ruleEditId: flow.id || '',
      ruleEditorRevision: this.data.ruleEditorRevision + 1,
      ruleEditorType: 'booking',
      ruleForm: {
        name: '', cycleType: 'weekly', cycleValues: [], timeStart: '09:00', timeEnd: '18:00',
        ruleType: 'flow', isActive: Number(flow.is_active) !== 0, approverIdentityId: '', approverHrId: '',
        approverIdentityName: '', approverHrName: '', approverIdentityIndex: 0, approverHrIndex: 0,
        _flowSteps: this._decorateFlowSteps(steps),
        _editingStepIdx: null,
        _editingConditionIdx: null,
        _editingStepName: '',
        _editingStepRules: [],
        _editingCondition: null
      },
      ruleEditorScrollIntoView: '',
      weeklyChecked: [],
      monthlyChecked: []
    });
    if (!this.data.allDepartments.length || !this.data.allWorkGroups.length) {
      this.loadFlowReferenceData();
    }
  },

  async loadFlowReferenceData() {
    const request = orgSession.beginRequest(this, 'manageFlowReferences');
    try {
      const [deptRes, wgRes] = await Promise.all([
        callFunction({ name: 'listDepartments', data: {} }),
        callFunction({ name: 'listWorkGroups', data: {} })
      ]);
      if (!orgSession.isRequestCurrent(this, request)) return;
      const directory = workGroupScope.scopeDirectory({
        departments: deptRes.status === 'success' ? deptRes.departments : [],
        workGroups: wgRes.status === 'success' ? wgRes.workGroups : []
      });
      this.setData({ allDepartments: directory.departments, allWorkGroups: directory.workGroups },
        () => this._refreshRuleEditorRuleLabels());
    } catch (_) {}
  },

  _updateFlowEditor(patch, target) {
    const revision = this.data.ruleEditorRevision + 1;
    this._clearRuleEditorRevealTimer();
    this.setData({ ...patch, ruleEditorRevision: revision, ruleEditorScrollIntoView: '' }, () => {
      if (target && revision === this.data.ruleEditorRevision) this._revealRuleEditorPart(target);
    });
  },

  // ── Step CRUD within ruleForm._flowSteps ──

  openAddRuleFlowStep(e) {
    if (!currentFlowLayerEvent(this.data, 'flow', e)) return;
    this._updateFlowEditor({
      'ruleForm._editingStepIdx': -1,
      'ruleForm._editingStepName': '',
      'ruleForm._editingStepRules': [],
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingCondition': null
    }, 'rule-flow-step-editor');
  },

  editRuleFlowStep(e) {
    if (!currentFlowLayerEvent(this.data, 'flow', e)) return;
    const idx = flowListIndex(e.currentTarget.dataset.idx);
    const steps = this.data.ruleForm._flowSteps || [];
    const step = steps[idx];
    if (!step) return showActionIssue('changed');
    this._updateFlowEditor({
      'ruleForm._editingStepIdx': idx,
      'ruleForm._editingStepName': step.name || '',
      'ruleForm._editingStepRules': (step.rules || []).map(r => this._decorateRuleDisplay(r)),
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingCondition': null
    }, 'rule-flow-step-editor');
  },

  removeRuleFlowStep(e) {
    if (!currentFlowLayerEvent(this.data, 'flow', e)) return;
    const idx = flowListIndex(e.currentTarget.dataset.idx);
    const steps = [...(this.data.ruleForm._flowSteps || [])];
    if (!steps[idx]) return showActionIssue('changed');
    if ((steps[idx].rules || []).length && !requireFlowIdentities(this)) return;
    steps.splice(idx, 1);
    this._updateFlowEditor({ 'ruleForm._flowSteps': this._decorateFlowSteps(steps) });
  },

  moveRuleFlowStepUp(e) {
    if (!currentFlowLayerEvent(this.data, 'flow', e)) return;
    const idx = flowListIndex(e.currentTarget.dataset.idx);
    if (idx <= 0) return showActionIssue('changed');
    const steps = [...(this.data.ruleForm._flowSteps || [])];
    if (!steps[idx]) return showActionIssue('changed');
    [steps[idx - 1], steps[idx]] = [steps[idx], steps[idx - 1]];
    this._updateFlowEditor({ 'ruleForm._flowSteps': this._decorateFlowSteps(steps) });
  },

  moveRuleFlowStepDown(e) {
    if (!currentFlowLayerEvent(this.data, 'flow', e)) return;
    const idx = flowListIndex(e.currentTarget.dataset.idx);
    const steps = this.data.ruleForm._flowSteps || [];
    if (!steps[idx]) return showActionIssue('changed');
    if (idx >= steps.length - 1) return showActionIssue('changed');
    const s = [...steps];
    [s[idx], s[idx + 1]] = [s[idx + 1], s[idx]];
    this._updateFlowEditor({ 'ruleForm._flowSteps': this._decorateFlowSteps(s) });
  },

  saveRuleFlowStep(e) {
    if (!currentFlowLayerEvent(this.data, 'step', e)) return;
    const name = (this.data.ruleForm._editingStepName || '').trim();
    if (!name) { showShortToast(localeCopy.copy_1376e7cf03); return; }
    const steps = [...(this.data.ruleForm._flowSteps || [])];
    const stepData = {
      name,
      approvalMode: (this.data.ruleForm._editingStepRules || []).length ? 'hr_rule' : 'admin_any',
      rules: (this.data.ruleForm._editingStepRules || []).map(r => this._decorateRuleDisplay({
        natureIds: r.natureIds,
        departmentScope: r.departmentScope || 'all',
        specificDepartmentId: r.specificDepartmentId || '',
        workGroupScope: r.workGroupScope || 'all',
        specificWorkGroupId: r.specificWorkGroupId || '',
        identityScope: r.identityScope || 'all',
        specificIdentityId: r.specificIdentityId || ''
      }))
    };
    const idx = this.data.ruleForm._editingStepIdx;
    if (idx !== -1 && !steps[idx]) return showActionIssue('changed');
    if (idx !== -1) {
      steps[idx] = { ...steps[idx], ...stepData };
    } else {
      steps.push(stepData);
    }
    this._updateFlowEditor({
      'ruleForm._flowSteps': this._decorateFlowSteps(steps),
      'ruleForm._editingStepIdx': null,
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingStepName': '',
      'ruleForm._editingStepRules': [],
      'ruleForm._editingCondition': null
    }, 'rule-flow-step-' + (idx < 0 ? steps.length - 1 : idx));
  },

  cancelRuleFlowStepEdit(e) {
    if (!currentFlowLayerEvent(this.data, 'step', e)) return;
    const idx = this.data.ruleForm._editingStepIdx;
    this._updateFlowEditor({
      'ruleForm._editingStepIdx': null,
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingStepName': '',
      'ruleForm._editingStepRules': [],
      'ruleForm._editingCondition': null
    }, idx < 0 ? 'rule-flow-add-step' : 'rule-flow-step-' + idx);
  },

  onRuleFlowSubField(e) {
    if (!currentFlowLayerEvent(this.data, 'step', e)) return;
    if (e.currentTarget.dataset.field !== '_editingStepName') return showActionIssue('changed');
    this.setData({ 'ruleForm._editingStepName': e.detail.value });
  },

  // ── Rule/Condition CRUD within a step ──

  openAddRuleFlowCondition(e) {
    if (!currentFlowLayerEvent(this.data, 'step', e) || !requireFlowIdentities(this)) return;
    const condition = this._decorateEditingCondition({
      natureIds: [], natureSelection: {}, legacyNature: false, deptScope: 'all', deptIds: [],
      wgScope: 'all', wgIds: [],
      identScope: 'all', identIds: []
    });
    this._updateFlowEditor({
      'ruleForm._editingConditionIdx': -1,
      'ruleForm._editingCondition': condition
    }, 'rule-flow-condition-editor');
  },

  editRuleFlowCondition(e) {
    if (!currentFlowLayerEvent(this.data, 'step', e) || !requireFlowIdentities(this)) return;
    const idx = flowListIndex(e.currentTarget.dataset.idx);
    const rules = this.data.ruleForm._editingStepRules || [];
    const rule = rules[idx];
    if (!rule) return showActionIssue('changed');
    const deptIds = parseCsvArray(rule.specificDepartmentId);
    const wgIds = parseCsvArray(rule.specificWorkGroupId);
    const identIds = parseCsvArray(rule.specificIdentityId);
    const condition = this._decorateEditingCondition({
      natureIds: rule.natureIds, natureSelection: (rule.natureIds || []).reduce((result,id)=>{result[id]=true;return result;},{}), legacyNature: rule.natureIds == null, deptScope: rule.departmentScope || 'all',
      deptIds,
      wgScope: rule.workGroupScope || 'all',
      wgIds,
      identScope: rule.identityScope || 'all',
      identIds
    });
    this._updateFlowEditor({
      'ruleForm._editingConditionIdx': idx,
      'ruleForm._editingCondition': condition
    }, 'rule-flow-condition-editor');
  },

  removeRuleFlowCondition(e) {
    if (!currentFlowLayerEvent(this.data, 'step', e) || !requireFlowIdentities(this)) return;
    const idx = flowListIndex(e.currentTarget.dataset.idx);
    const rules = [...(this.data.ruleForm._editingStepRules || [])];
    if (!rules[idx]) return showActionIssue('changed');
    rules.splice(idx, 1);
    this._updateFlowEditor({ 'ruleForm._editingStepRules': rules });
  },

  async toggleFlowNature(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e)) return;
    const form = this.data.ruleForm._editingCondition;
    const id = e.currentTarget.dataset.id;
    if (!form || !(this.data.allNatures || []).some(item => item.id === id)) return showActionIssue('changed');
    const values = form.natureIds || [];
    const next=values.includes(id)?values.filter(value=>value!==id):values.concat(id);
    const invalid=(this.data.allIdentities||[]).filter(item=>(form.identIds||[]).includes(item.id)&&!(item.natureIds||[]).some(value=>next.includes(value)));
    if(invalid.length){const answer=await new Promise(resolve=>appToast.showModal({title:natureCopy.incompatibleSelectionTitle,content:[natureCopy.incompatibleSelectionHelp].concat(invalid.map(item=>item.name)).join('\n'),success:r=>resolve(r.confirm),fail:()=>resolve(false)}));if(!answer||!currentFlowLayerEvent(this.data, 'condition', e)||this.data.ruleForm._editingCondition!==form)return;}
    this.setData({'ruleForm._editingCondition':this._decorateEditingCondition(Object.assign({},form,{natureIds:next,natureSelection:next.reduce((result,value)=>{result[value]=true;return result;},{}),identIds:(form.identIds||[]).filter(value=>!invalid.some(item=>item.id===value))}))});
  },
  async saveRuleFlowCondition(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e) || !requireFlowIdentities(this)) return;
    const cond = this.data.ruleForm._editingCondition;
    if (!cond) return showActionIssue('changed');
    if(!(cond.natureIds||[]).length){appToast.showModal({title:natureCopy.nature,content:natureCopy.selectNatureRequired,showCancel:false});return;}
    if (cond.identScope === 'specific' && !(cond.identIds || []).length) return showShortToast(localeCopy.copy_43c26e4c16);
    const issue = flowGroupIssue(this.data, cond);
    if (issue) return showShortToast(issue);
    if(cond.legacyNature){const answer=await new Promise(resolve=>appToast.showModal({title:natureCopy.legacyScopeChangeTitle,content:natureCopy.legacyScopeChangeHelp((this.data.allNatures||[]).filter(item=>cond.natureIds.includes(item.id)).map(item=>item.name)),success:r=>resolve(r.confirm),fail:()=>resolve(false)}));if(!answer||!currentFlowLayerEvent(this.data, 'condition', e)||this.data.ruleForm._editingCondition!==cond)return;}
    const rules = [...(this.data.ruleForm._editingStepRules || [])];
    const ruleData = {
      natureIds: cond.natureIds,
      departmentScope: cond.deptScope || 'all',
      specificDepartmentId: (cond.deptScope === 'specific' && cond.deptIds) ? cond.deptIds.join(',') : '',
      workGroupScope: cond.wgScope || 'all',
      specificWorkGroupId: (cond.wgScope === 'specific' && cond.wgIds) ? cond.wgIds.join(',') : '',
      identityScope: cond.identScope || 'all',
      specificIdentityId: (cond.identScope === 'specific' && cond.identIds) ? cond.identIds.join(',') : ''
    };
    const displayRule = this._decorateRuleDisplay(ruleData);
    const idx = this.data.ruleForm._editingConditionIdx;
    if (idx !== -1 && !rules[idx]) return showActionIssue('changed');
    if (idx !== -1) {
      rules[idx] = { ...rules[idx], ...displayRule };
    } else {
      rules.push(displayRule);
    }
    this._updateFlowEditor({
      'ruleForm._editingStepRules': rules,
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingCondition': null
    }, 'rule-flow-condition-' + (idx < 0 ? rules.length - 1 : idx));
  },

  cancelRuleFlowCondEdit(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e)) return;
    const idx = this.data.ruleForm._editingConditionIdx;
    this._updateFlowEditor({
      'ruleForm._editingConditionIdx': null,
      'ruleForm._editingCondition': null
    }, idx < 0 ? 'rule-flow-add-condition' : 'rule-flow-condition-' + idx);
  },

  // ── Condition picker handlers ──

  onCondDeptScope(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e)) return;
    const scopes = ['all', 'same', 'specific'];
    const v = scopes[flowListIndex(e.detail && e.detail.value)];
    if (!this.data.ruleForm._editingCondition || !v) return showActionIssue('changed');
    if (this.data.ruleForm._editingCondition.deptScope === v) return;
    const condition = this._decorateEditingCondition({
      ...(this.data.ruleForm._editingCondition || {}),
      deptScope: v,
      deptIds: []
    });
    this.setData({ 'ruleForm._editingCondition': condition });
  },
  onCondWgScope(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e)) return;
    const scopes = ['all', 'same', 'specific'];
    const v = scopes[flowListIndex(e.detail && e.detail.value)];
    if (!this.data.ruleForm._editingCondition || !v) return showActionIssue('changed');
    if (this.data.ruleForm._editingCondition.wgScope === v) return;
    const condition = this._decorateEditingCondition({
      ...(this.data.ruleForm._editingCondition || {}),
      wgScope: v,
      wgIds: []
    });
    this.setData({ 'ruleForm._editingCondition': condition });
  },
  onCondIdentScope(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e)) return;
    const scopes = ['all', 'same', 'specific'];
    const v = scopes[flowListIndex(e.detail && e.detail.value)];
    if (!this.data.ruleForm._editingCondition || !v) return showActionIssue('changed');
    if (this.data.ruleForm._editingCondition.identScope === v) return;
    const condition = this._decorateEditingCondition({
      ...(this.data.ruleForm._editingCondition || {}),
      identScope: v,
      identIds: []
    });
    this.setData({ 'ruleForm._editingCondition': condition });
  },

  // ── Condition Multi-Picker (replicates audit multi-picker pattern) ──

  openCondMultiPicker(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e)) return;
    const target = e.currentTarget.dataset.target;
    const cond = this.data.ruleForm._editingCondition;
    if (!cond) return showActionIssue('changed');
    const data = this.data;
    const groups = target === 'wg';
    const issue = groups && flowDepartmentIssue(data, cond);
    if (issue) return showShortToast(issue);
    const departments = groups && cond.deptScope === 'specific' ? [...new Set(cond.deptIds.map(String))] : [];
    const catalog = {
      dept: [localeCopy.copy_6ee8d85d0a, data.allDepartments, cond.deptIds],
      wg: [localeCopy.copy_eed7859498, data.allWorkGroups, cond.wgIds],
      ident: [localeCopy.copy_43c26e4c16, data.allIdentities, cond.identIds]
    };
    if (!Object.prototype.hasOwnProperty.call(catalog, target)) return showActionIssue('changed');
    const [title, source, selected] = catalog[target];
    const options = groups ? availableGroups({ departments: data.allDepartments, workGroups: source }) : source;
    const items = (options || []).filter(item => {
      if (target === 'ident') return (item.natureIds || []).some(id => (cond.natureIds || []).includes(id));
      return !departments.length || departments.includes(String(item.departmentId));
    }).map(item => ({
      id: String(item.id), name: item.name,
      ...(groups && item.originalName ? { originalName: item.originalName } : {}),
      departmentName: groups ? item.departmentName || '' : '',
      deptId: groups ? String(item.departmentId || '') : ''
    }));
    const filters = [];
    if (groups) {
      const names = new Map(data.allDepartments.map(dept => [String(dept.id), dept.name]));
      const ids = new Set(departments);
      for (const item of items) {
        item.departmentName = names.get(item.deptId) || item.departmentName;
        if (!departments.length) ids.add(item.deptId);
      }
      filters.push({
        key: 'deptId', label: pickerCopy.department,
        options: Array.from(ids, id => ({ id, name: names.get(id) })),
        showCounts: !!departments.length,
        ...(departments.length === 1 ? { defaultId: departments[0] } : {})
      });
    }
    const values = [...new Set((selected || []).map(String))];
    const available = new Set(items.map(item => item.id));
    for (const id of values) {
      if (!available.has(id)) items.push({id, name:selectionCopy.visibilityGroups.unavailableOption, removeOnly:true});
    }
    this.setData({
      ruleEditorRevision:this.data.ruleEditorRevision + 1,
      condMultiPickerVisible:true,condMultiPickerTarget:target,condMultiPickerTitle:title,
      condMultiPickerFilters:filters,
      condMultiPickerItems:items,condMultiPickerValues:values,condMultiPickerDeptTabs:[]
    });
  },

  closeCondMultiPicker(e) {
    if (currentRuleEditorEvent(this.data, e)) this.setData(closedConditionPicker());
  },

  confirmCondMultiPicker(e) {
    const target = this.data.condMultiPickerTarget;
    const current = this.data.ruleForm._editingCondition;
    if (!this.data.condMultiPickerVisible || !currentRuleEditorEvent(this.data, e)) return;
    if (!e.detail || !Array.isArray(e.detail.ids)) return showActionIssue('changed');
    if (target === 'bookingGroup') {
      const { ruleForm, ruleEditorVisible, ruleEditorType, ruleSaving, bookingReferencesLoading, bookingReferencesError } = this.data;
      if (!ruleEditorVisible || ruleEditorType !== 'booking' || ruleForm.ruleType === 'flow' || ruleSaving ||
          bookingReferencesLoading || bookingReferencesError) return;
      const ids = e.detail.ids;
      if (ids.length > 1 || (ids.length && !availableGroups(this.data.bookingRuleReferences).some(row =>
        row.id === ids[0] && (!ruleForm.scopeDepartmentId || row.departmentId === ruleForm.scopeDepartmentId)))) {
        return showShortToast(selectionCopy.participantScope.unavailable);
      }
      this.setData({ ...closedConditionPicker(), 'ruleForm.scopeWorkGroupId':ids[0] || '' }, () => this.refreshBookingRuleReferences());
      return;
    }
    if (!current) return showActionIssue('changed');
    const selected = new Set(e.detail.ids);
    const ids = this.data.condMultiPickerItems.filter(row => !row.removeOnly && selected.has(row.id)).map(row => row.id);
    if (ids.length !== selected.size) return showShortToast(selectionCopy.participantScope.unavailable);
    let next;
    if (target === 'dept') {
      next = flowDepartmentPatch(current, ids, availableGroups({ departments: this.data.allDepartments, workGroups: this.data.allWorkGroups }));
      const issue = ids.length && flowDepartmentIssue(this.data, next);
      if (issue) return showShortToast(issue);
    } else if (target === 'wg') {
      next = { ...current, wgIds: ids };
      const issue = ids.length && flowGroupIssue(this.data, next);
      if (issue) return showShortToast(issue);
    } else if (target === 'ident') {
      next = { ...current, identIds: ids };
    } else {
      return showActionIssue('changed');
    }
    this.setData({ ...closedConditionPicker(), 'ruleForm._editingCondition': this._decorateEditingCondition(next) });
  },

  onCondFieldClear(e) {
    if (!currentFlowLayerEvent(this.data, 'condition', e)) return;
    const field = e.currentTarget.dataset.field;
    const currentCondition = this.data.ruleForm._editingCondition;
    if (!currentCondition || !['dept', 'wg', 'ident'].includes(field)) return showActionIssue('changed');
    if (field === 'dept') {
      this.setData({
        'ruleForm._editingCondition': this._decorateEditingCondition(flowDepartmentPatch(currentCondition, [],
          availableGroups({ departments: this.data.allDepartments, workGroups: this.data.allWorkGroups })))
      });
    } else if (field === 'wg') {
      this.setData({
        'ruleForm._editingCondition': this._decorateEditingCondition({ ...currentCondition, wgIds: [] })
      });
    } else {
      this.setData({
        'ruleForm._editingCondition': this._decorateEditingCondition({ ...currentCondition, identIds: [] })
      });
    }
  },

  // ── Expandable flow ──
  toggleFlowNode(e) {
    const key = e.currentTarget.dataset.nodeKey;
    if (!key) return;
    this.setData({ expandedNodeKey: this.data.expandedNodeKey === key ? '' : key });
  },

  noop() {}
  }
});
