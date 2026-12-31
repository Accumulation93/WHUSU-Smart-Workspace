const appToast = require('../../../../utils/appToast');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const calendarDateTime = require('../../../../utils/dateTime');
const factsCopy = require('../../../../locales/zh-CN/venueFacts');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const submittedText = require('../../package-resources/locales/zh-CN/generated/subpackages/scoring/pages/score/score').copy_69df1816f0;
const localeCopy = require('../../../../locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking');
const pendingCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals');
const { callFunction, getErrorText, showShortToast } = require('../../../../utils/api');
const insightCopy = require('../../../../locales/zh-CN/workspaceInsights');
const { validBookingRows, prepareVenueBookingDetail, prepareMyBooking, myBookingBoard, myBookingInsights, myBookingStatusPatch, nextBookingStatusDelay,
  buildScheduleBooking, formatActivityTimeRange, watchScheduleBooking, trackBookingWrite } = require('../../utils/venueBookingDetail');
const { buildFlowTimeline } = require('../../utils/flowTimeline');
const eventBus = require('../../../../utils/eventBus');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const portalCopy = require('../../../../locales/zh-CN/portal');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const { managementTabAllowed, hasCapability } = require('../../../../utils/authorizationAccessView');
const authorizationCopy = require('../../../../locales/zh-CN/authorization');
const { dialogKeyboardBehavior } = require('../../../../utils/dialogKeyboard');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

function isVenueAccessDenied(error) {
  return Number(error && error.statusCode) === 403 || ['forbidden', 'permission_denied', 'authorization_forbidden']
    .some(code => error && (error.status === code || error.code === code));
}

function venueTabAccess(access, assigned, admin) {
  const enforced = access.mode === 'enforced';
  const can = key => !enforced || hasCapability(access, key);
  const approvalContext = assigned || admin;
  const history = approvalContext && can('venue.bookings.read') && can('venue.approvalHistory.read');
  return {
    browse: can('venue.resources.read'),
    bookings: assigned && can('venue.bookings.read'),
    approvals: history || approvalContext && can('venue.bookings.approve'),
    management: enforced && ['venue', 'bookings', 'pending', 'purposes'].some(tab => managementTabAllowed(access, tab)),
    history
  };
}

// 待办包含其他岗位的申请，当前岗位的历史权限单独判断。
function venueTabPatch(access, selected, count) {
  const tabs = { browse: access.browse, bookings: access.bookings,
    approvals: access.approvals || count > 0, management: access.management };
  const keys = Object.keys(tabs).filter(key => tabs[key]);
  return {
    venueAccessError: keys.length ? '' : feedback.forbidden,
    venueTabs: tabs, showVenueTabs: keys.length > 1, managementAvailable: tabs.management,
    historyAvailable: access.history, activeTab: keys.includes(selected) ? selected : keys[0] || 'browse'
  };
}

function showBookingFailure(result, fallback) {
  if (result && (result.silent || result.status === 'org_context_required' || result.status === 'request_cancelled')) return;
  const code = result && (result.code || result.status);
  const content = getErrorText(result, code && !['unrecognized_response', 'error'].includes(code) ? fallback : undefined);
  if (!content) return;
  if (content === feedback.writeResultUnknown || content === feedback.unsupportedResult) return showActionIssue('unknown');
  appToast.showModal({ title: feedback.incompleteTitle, content, showCancel: false });
}
const {
  getSystemDate,
  getSystemMinuteOfDay,
  getSystemWeekStart,
  addDateDays,
  formatSystemClock,
  systemDateTimeToTimestamp
} = require('../../../../utils/dateTime');
const {
  decoratePendingBooking,
  decorateApproverCandidates,
  canSubmitVenueBooking,
  showWorkContextModal
} = require('../../utils/workContextPresentation');

const HOURS = ['00:00','01:00','02:00','03:00','04:00','05:00','06:00','07:00','08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00','20:00','21:00','22:00','23:00','24:00'];
function emptyBookingFlow() {
  return {
    bookingFlowLoading: false, bookingFlowFailed: false,
    approvalFlowOptions: [], allowUserSelectFlow: false, selectedFlowId: '', selectedFlowName: '',
    selectedFlowAllowDesignateFirst: false,
    firstApproverLoading: false, firstApproverPickerVisible: false, approverCandidates: [],
    firstApproverAssignmentIds: [], firstApproverSelections: [], firstApproverRows: []
  };
}

function emptyNextApprovers() {
  return {
    nextApproverLoading: false, nextApproverPickerVisible: false, nextApproverCandidates: [], canDesignateNext: false,
    nextApproverAssignmentIds: [], nextApproverSelections: [], nextApproverRows: []
  };
}

function closedApproval() {
  return {
    ...emptyNextApprovers(), approvalVisible: false, approvalTarget: null, approvalAction: '',
    approvalComment: '', approvalSubmitting: false, expandedNodeKey: ''
  };
}

function approvalPersonRows(items) {
  return items.map(function(person) {
    return {
      name: person.name, assignmentId: person.assignmentId, personId: person.personId, hrId: person.hrId,
      positions: [{ label: person.assignmentLabel || '',
        ...(person.assignmentNatureLabel ? { assignmentNatureLabel: person.assignmentNatureLabel } : {}),
        identityCategory: person.identityCategoryName || person.identity || '',
        department: person.departmentName || person.department || '', workGroup: person.workGroupName || person.workGroup || '' }]
    };
  });
}
const HOUR_HEIGHT = 64;
const BASE_MIN = 0;
const HEADER_H = 58;
const TEXT_OFFSET = 22;
const TOTAL_MIN = 24 * 60;
// 刻度和占用可显示 24:00，同日预约的最晚可提交结束时间为 23:59。
const LAST_BOOKING_MINUTE = TOTAL_MIN - 1;
const SNAP = 10;
const MINUTE_OPTS = [0,10,20,30,40,50];

function sameRecordId(left, right) {
  if (left === null || left === undefined || right === null || right === undefined) return false;
  return String(left) === String(right);
}

const { venueApprovalRequest, venueApprovalOutdated, venueApprovalChanged } = require('../../utils/venueApprovalAction');
const directApprovalCopy = require('../../package-resources/locales/zh-CN/approvalDirect');

function timeToMin(t) { if (!t) return 0; const p = String(t).split(':'); return (parseInt(p[0])||0)*60 + (parseInt(p[1])||0); }
function formatActivityCycleLabel(type, values) {
  let parsed = values;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch (_) { parsed = {}; }
  }
  parsed = parsed || {};
  const meta = parsed.periodStartDate || parsed.periodEndDate ? parsed : {
    ...parsed,
    periodStartDate: parsed.startDate || '',
    periodStartTime: parsed.startTime || '00:00',
    periodEndDate: parsed.endDate || '',
    periodEndTime: parsed.endTime || '23:59'
  };
  const completeRange = meta.periodStartDate && meta.periodStartTime && meta.periodEndDate && meta.periodEndTime;
  const rangeStart = meta.periodStartDate + ' ' + meta.periodStartTime;
  const rangeEnd = meta.periodEndDate + ' ' + meta.periodEndTime;
  if (type === 'datetime_range') return completeRange ? formatActivityTimeRange(rangeStart, rangeEnd) : factsCopy.timeRangeMissing;
  if (type === 'repeat') {
    return [completeRange ? factsCopy.originalScheduleRange(formatActivityTimeRange(rangeStart, rangeEnd)) : factsCopy.timeRangeMissing,
      Number(meta.repeatCount) > 0 ? localeCopy.repeatedOccurrences(Number(meta.repeatCount)) : factsCopy.repeatCountMissing].join('\n');
  }
  const start = meta.periodStartDate ? meta.periodStartDate + ' ' + (meta.periodStartTime || '00:00') : localeCopy.copy_f54e24d97d;
  const end = meta.periodEndDate ? meta.periodEndDate + ' ' + (meta.periodEndTime || '23:59') : localeCopy.copy_b8c87b0fb5;
  const count = Number(meta.repeatCount) > 0 ? ' · ' + localeCopy.repeatedOccurrences(Number(meta.repeatCount)) : '';
  return (meta.periodStartDate && meta.periodEndDate ? factsCopy.recurrenceValidityRange(formatActivityTimeRange(start, end)) : factsCopy.recurrenceValidity(start, end)) + count;
}
function calcBlock(ts, te) { const s=timeToMin(ts),e=timeToMin(te); return { top:Math.round((s-BASE_MIN)/60*HOUR_HEIGHT), height:Math.max(Math.round((e-s)/60*HOUR_HEIGHT),20) }; }
function slotsToIntervals(slots) { return (slots||[]).map(s=>({start:timeToMin(s.timeStart),end:timeToMin(s.timeEnd)})); }
function mergeIntervals(intervals) { if(!intervals.length)return[]; const s=[...intervals].sort((a,b)=>a.start-b.start),m=[s[0]]; for(let i=1;i<s.length;i++){const l=m[m.length-1]; if(s[i].start<=l.end)l.end=Math.max(l.end,s[i].end); else m.push(s[i]);} return m; }
function findOpenGap(rs,re,mo){let c=rs; for(const iv of mo){if(iv.start>c)return c;if(iv.end>c)c=iv.end;if(c>=re)return-1;}return c<re?c:-1;}
function findBlockedOverlap(rs,re,mb){for(const iv of mb){if(iv.start<re&&iv.end>rs)return iv;}return null;}
function minToTime(min) { if (min < 0) return '00:00'; if (min >= TOTAL_MIN) return '24:00'; let h = Math.floor(min / 60), m = min % 60; return String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0'); }
function snapMin(min) { return Math.round(min / SNAP) * SNAP; }

function formatBookingWindow(window) {
  if (!window) return { openText: localeCopy.submissionOpenUnlimited, deadlineText: localeCopy.submissionDeadlineAtStart };
  const formatAdvance = function(minutes) {
    const total = Math.max(0, Number(minutes) || 0);
    const hours = Math.floor(total / 60);
    const remain = total % 60;
    if (!hours) return localeCopy.durationMinutes(remain);
    if (!remain) return localeCopy.durationHours(hours);
    return localeCopy.durationHoursMinutes(hours, remain);
  };
  const formatOpen = function(mode, days, minutes) {
    if (!mode) return localeCopy.submissionOpenUnlimited;
    if (mode === 'days') return localeCopy.submissionOpenDays(Number(days) || 0);
    if (minutes === null || minutes === undefined) return localeCopy.submissionOpenUnlimited;
    return localeCopy.submissionOpenDuration(formatAdvance(minutes));
  };
  const formatDeadline = function(mode, days, minutes) {
    if (!mode) return localeCopy.submissionDeadlineAtStart;
    if (mode === 'days') return localeCopy.submissionDeadlineDays(Number(days) || 0);
    if (minutes === null || minutes === undefined || Number(minutes) === 0) return localeCopy.submissionDeadlineAtStart;
    return localeCopy.submissionDeadlineDuration(formatAdvance(minutes));
  };
  return {
    openText: formatOpen(window.openAdvanceMode, window.openAdvanceDays, window.openAdvanceMinutes),
    deadlineText: formatDeadline(window.deadlineAdvanceMode, window.deadlineAdvanceDays, window.deadlineAdvanceMinutes)
  };
}

function bookingWindowAdvanceMinutes(window, side) {
  if (!window) return null;
  const mode = side === 'open' ? window.openAdvanceMode : window.deadlineAdvanceMode;
  if (!mode) return null;
  if (mode === 'days') {
    const days = side === 'open' ? window.openAdvanceDays : window.deadlineAdvanceDays;
    return Math.max(0, Number(days) || 0) * 24 * 60;
  }
  const minutes = side === 'open' ? window.openAdvanceMinutes : window.deadlineAdvanceMinutes;
  return minutes === null || minutes === undefined ? null : Math.max(0, Number(minutes) || 0);
}

// 开始时刻须晚于截止线，且不得晚于最远可提前预约的时刻。按整分钟使用左闭右开区间。
function bookingStartBounds(dateStr, window) {
  const midnight = systemDateTimeToTimestamp(dateStr, '00:00');
  if (!Number.isFinite(midnight)) return { start: 0, end: 0 };
  const minute = Math.floor((Date.now() - midnight) / 60000);
  const open = bookingWindowAdvanceMinutes(window, 'open');
  const deadline = bookingWindowAdvanceMinutes(window, 'deadline') || 0;
  return {
    start: Math.max(0, minute + deadline + 1),
    end: open === null ? LAST_BOOKING_MINUTE : Math.min(LAST_BOOKING_MINUTE, minute + open + 1)
  };
}

function buildBlockedIntervals(dayData) {
  let blocked = [];
  if (dayData) {
    let bookedSlots = dayData.bookedSlots || [];
    for (let i = 0; i < bookedSlots.length; i++) {
      blocked.push({ start: timeToMin(bookedSlots[i].timeStart), end: timeToMin(bookedSlots[i].timeEnd) });
    }
    let activitySlots = dayData.activitySlots || [];
    for (let j = 0; j < activitySlots.length; j++) {
      blocked.push({ start: timeToMin(activitySlots[j].timeStart), end: timeToMin(activitySlots[j].timeEnd) });
    }
  }
  return mergeIntervals(blocked);
}

// 按真实起止分钟划分时间条。相邻或重叠的同类时段用计数合并，借用优先于活动显示。
function buildBookingDay(dayData, dateStr, window) {
  const bounds = bookingStartBounds(dateStr, window);
  const edges = [{ minute: 0 }, { minute: TOTAL_MIN }];
  for (const minute of [bounds.start, bounds.end]) {
    if (minute > 0 && minute < TOTAL_MIN) edges.push({ minute });
  }
  function addSlots(slots, type) {
    for (const slot of slots || []) {
      const start = Math.max(0, timeToMin(slot.timeStart));
      const end = Math.min(TOTAL_MIN, timeToMin(slot.timeEnd));
      if (start >= end) continue;
      edges.push({ minute: start, type, delta: 1 }, { minute: end, type, delta: -1 });
    }
  }
  addSlots(dayData.openSlots, 'open');
  addSlots(dayData.bookedSlots, 'booked');
  addSlots(dayData.activitySlots, 'activity');
  edges.sort((a, b) => a.minute - b.minute);

  const counts = { open: 0, booked: 0, activity: 0 };
  const blocks = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const { minute, type, delta } = edges[i];
    if (type) counts[type] += delta;
    const end = edges[i + 1].minute;
    if (minute === end) continue;
    let status = 'closed';
    if (counts.open) {
      if (counts.booked) status = 'booked';
      else if (counts.activity) status = 'activity';
      else if (minute >= bounds.start && minute < bounds.end) status = 'free';
    }
    const last = blocks[blocks.length - 1];
    if (last && last.status === status) last.end = end;
    else blocks.push({ start: minute, end, status });
  }

  const free = blocks.filter(block => block.status === 'free');
  let firstStart = free.length ? free[0].start : -1;
  // 当前时间或截止线刚过时，保留向上取整的习惯，但不能跳过整个短空档。
  if (firstStart === bounds.start) {
    const rounded = Math.ceil(firstStart / SNAP) * SNAP;
    if (rounded < free[0].end) firstStart = rounded;
  }
  const openHours = [];
  for (let hour = 0; hour < 24; hour++) {
    if (free.some(block => block.start < (hour + 1) * 60 && block.end > hour * 60)) {
      openHours.push({ label: String(hour), value: hour });
    }
  }
  const timelineBlocks = blocks.map(block => ({
    left: (block.start / TOTAL_MIN * 100).toFixed(2),
    width: ((block.end - block.start) / TOTAL_MIN * 100).toFixed(2),
    status: block.status
  }));
  return { firstStart, openHours, timelineBlocks };
}

/**
 * Find a smart end time after startMin.
 * Default: start + 1h. If blocked, push BACKWARD to just before the block.
 * If that still conflicts, fall back to start + 1 min (minimum duration).
 */
function findSmartEnd(startMin, openMerged, blockedMerged) {
  // Find which open slot contains startMin
  let slotEnd = TOTAL_MIN;
  for (let i = 0; i < openMerged.length; i++) {
    if (startMin >= openMerged[i].start && startMin < openMerged[i].end) {
      slotEnd = openMerged[i].end;
      break;
    }
  }

  let ideal = startMin + 60;
  if (ideal > slotEnd) ideal = slotEnd;

  // Check if [start, ideal] crosses a blocked interval
  let conflict = findBlockedOverlap(startMin, ideal, blockedMerged);
  if (conflict) {
    // Push backward to just before the conflict
    ideal = conflict.start;
  }

  // Also check for open gaps (closed hours between start and ideal)
  let gap = findOpenGap(startMin, ideal, openMerged);
  if (gap >= 0) ideal = gap;

  // Minimum 1 minute after start
  if (ideal <= startMin) ideal = startMin + 1;
  if (ideal > slotEnd) ideal = slotEnd;
  if (ideal <= startMin) ideal = startMin + 1;

  return Math.min(ideal, LAST_BOOKING_MINUTE);
}

/** Check if endMin is still valid given startMin. */
function isEndStillValid(startMin, endMin, openMerged, blockedMerged) {
  if (endMin <= startMin || endMin > LAST_BOOKING_MINUTE) return false;
  if (findBlockedOverlap(startMin, endMin, blockedMerged)) return false;
  if (findOpenGap(startMin, endMin, openMerged) >= 0) return false;
  return true;
}

Page({
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
    if (this.data.bookingVisible && this.data.timelineBlocks.length) {
      this._dragHandle = null;
      wx.nextTick(() => this._queryTimelineWidth());
    }
  },

  behaviors: [require('../../../../utils/operationEvents').use('cancelMyBooking closeActivityDetail closeApproval closeBooking closeBookingDetail closeOccupiedPopup closeSchedule endMyBooking goApprovalHistory goWorkContextSwitch loadMyBookings loadPendingData loadVenues onBookingFlowSelect onDurationTap onKbClose onKbOpen onKbSwitchField onLoad onSelectPurpose onStartDateChange onTimeTargetTap onTimetableBlockTap onTimetableNextWeek onTimetableOpenTap onTimetablePrevWeek openApprove openBooking openFirstApproverPicker openNextApproverPicker openReject openSchedule retryBookingFlow retryBookingSchedule retryVenueAccess submitApproval submitBooking switchTab toggleFlowNode viewApprovalDetail viewMyBookingDetail'), dialogKeyboardBehavior],
  onLoad(options) {
    this._openManagementArea = !!(options && options.area === 'management');
    this.applyNavigationBarMetrics();
    this.bindDialogKeyboard();
  },
  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    // 弹窗标志位清单：页面卸载时统一复位，避免页面被 page-meta 的 overflow:hidden 锁住。
    dialogLockKeys: [
      'scheduleVisible',
      'occupiedPopupVisible',
      'activityDetailVisible',
      'bookingDetailVisible',
      'bookingVisible',
      'approvalVisible',
      '_kbVisible',
      'firstApproverPickerVisible',
      'nextApproverPickerVisible'
    ],
    localeCopy,
    authorizationCopy,
    venueAccessError: '',
    venueTabs: {}, showVenueTabs: false, managementAvailable: false, historyAvailable: false,
    canSubmitVenueBooking: false,
    activeTab: 'browse', loading: false,
    venues: [],
    scheduleVisible: false, scheduleVenueId: '', scheduleVenueName: '', scheduleWeekStart: '', scheduleWeekLabel: '',
    timetableColumns: [], timetableHours: HOURS,
    bookingDetailVisible: false, bookingDetail: null,
    activityDetailVisible: false, activityDetail: null,
    occupiedPopupVisible: false, occupiedPopupTime: '',
    bookingVisible: false, bookingVenueId: '', bookingVenueName: '',
    bookingScheduleLoading: false, bookingScheduleError: '', bookingSaving: false, bookingRetryText: feedback.retryAction,
    bookingStartDate: '', bookingStartDateDisplay: '',
    bookingEndDate: '', bookingEndDateDisplay: '',
    bookingTitle: '', bookingDesc: '',
    bookingTimeStart: '', bookingTimeEnd: '',
    timeStartInput: '', timeEndInput: '', bookingTimeIssue: '',
    timelineBlocks: [],
    startHandleX: 0, endHandleX: 0,
    timelineSelection: null, _timelineWidth: 0,
    startHours: [], endHours: [], startMinIdx: -1, endMinIdx: -1,
    minuteOpts: [
      {label:'00',value:0},{label:'10',value:10},{label:'20',value:20},
      {label:'30',value:30},{label:'40',value:40},{label:'50',value:50}
    ],
    durationChips: [
      { label: localeCopy.copy_c3a847252e, minutes: 30 }, { label: localeCopy.copy_52cc321ea5, minutes: 60 },
      { label: localeCopy.copy_c96ab61422, minutes: 90 }, { label: localeCopy.copy_015de41f7c, minutes: 120 },
      { label: localeCopy.copy_d5973d50ff, minutes: 180 }
    ],
    purposes: [],
    bookingBoard: null,
    insightTitle: insightCopy.venue.title,
    insights: null,
    HOUR_HEIGHT: HOUR_HEIGHT, HEADER_H: HEADER_H,
    myBookings: [], myBookingsLoading: false, myBookingsLoaded: false, myBookingsError: '', myBookingActionPending: false,
    pendingApprovalCount: 0, expandedNodeKey: '',

    // ── Approvals tab ──
    pending: [],
    pendingCopy,
    pendingErrorText: '',
    pendingLoadFailed: false,
    pendingLoaded: false,
    lastUpdateTime: '',
    lastPendingCount: 0,
    lastPendingSignature: '',
    approvalVisible: false,
    approvalTarget: null,
    approvalAction: '',
    approvalComment: '',
    approvalSubmitting: false,
    ...emptyBookingFlow(),
    ...emptyNextApprovers(),
    heroName: localeCopy.copy_592351d93c, heroIdentity: localeCopy.copy_5c8d830c46, heroSubtitle: '',
    venuePageName: localeCopy.copy_9ba3b8c8a9, venueManagementName: '',

    // ── Custom time keyboard ──
    _kbVisible: false,
    _kbTarget: '',        // 'startHour' | 'startMin' | 'endHour' | 'endMin'
    _kbField: 'hour',     // 'hour' | 'min' — active sub-field
    _kbHourVal: '',       // hour digits being edited
    _kbMinVal: '',        // minute digits being edited
    _kbSelected: false,   // true when field is in "select-all" mode (any key replaces content)
    _kbGray: {},          // {digit: true} for grayed-out numpad keys
  },

  _loadUserInfo() {
    try {
      const user = authContext.getRuntimeProfile();
      if (user) {
        this.setData({
          heroName: user.name || localeCopy.copy_592351d93c,
          heroIdentity: user.identity || localeCopy.copy_ad183b164d,
          heroSubtitle: '',
          venuePageName: user.identityModel === 'unified' ? portalCopy.cards.venue : localeCopy.copy_9ba3b8c8a9,
          venueManagementName: user.identityModel === 'unified' ? portalCopy.cards.venueManage : ''
        });
      }
    } catch (_) {}
  },

  onShow() {
    this._isPageVisible = true;
    const organizationState = orgSession.consume(this);
    if (organizationState.changed) {
      this._clearApprovalSyncTimer();
      this._myBookingAction = null;
      this._bookingWrite = null;
      if (this._stopBookingStatusClock) this._stopBookingStatusClock();
      this._clearMyBookingTimer();
      this._venueTabAccess = null;
      orgSession.invalidateRequests(this);
      this._bookingFlowRequest = null;
      this._cancelBookingDay();
      this._bookingSaveRequest = null;
      this._timetableRequest = null;
      this._timetableDayData = [];
      this.setData({
        ...emptyBookingFlow(), ...closedApproval(),
        occupiedPopupVisible: false, _kbVisible: false,
        venues: [], timetableColumns: [], purposes: [], myBookings: [], bookingBoard: null, insights: null, myBookingsLoading: false, myBookingsLoaded: false, myBookingsError: '', myBookingActionPending: false,
        pending: [], pendingLoadFailed: false, pendingLoaded: false,
        pendingApprovalCount: 0, lastPendingCount: 0, lastPendingSignature: '',
        scheduleVisible: false, bookingDetailVisible: false, bookingDetail: null,
        activityDetailVisible: false, activityDetail: null,
        bookingVisible: false, bookingScheduleLoading: false, bookingScheduleError: '', bookingSaving: false, _dayData: null,
        bookingVenueId: '', bookingVenueName: '', bookingTitle: '', bookingDesc: '', bookingTimeStart: '', bookingTimeEnd: '',
        loading: false, managementAvailable: false, historyAvailable: false,
        venueTabs: {}, showVenueTabs: false, activeTab: 'browse', venueAccessError: ''
      });
    } else if (this.data.bookingVisible) {
      if (this.data.bookingSaving && !this._bookingSaveRequest) {
        this.setData({ bookingSaving: false });
        showActionIssue('unknown');
      }
      if (this._bookingFlowRequest) this.loadApprovalFlowOptions(this.data.bookingVenueId);
      const pending = this._bookingDayRequest;
      if (pending && pending.venueId === this.data.bookingVenueId) {
        this._loadScheduleForDate(pending.dateStr, pending.presetTime, pending.options);
      } else if (this.data.timelineBlocks.length) {
        this._refreshBookingTime(true);
        wx.nextTick(() => this._queryTimelineWidth());
      }
    } else if (this.data.scheduleVisible && this.data.scheduleVenueId && (this._timetableRequest
      || this.data.bookingDetailVisible || this._timetableMinute !== Math.floor(Date.now() / 60000))) {
      // 恢复原周。短暂离开且没有打开详情时复用本分钟读完的周表。
      this.loadTimetable();
    }
    if (this.data.scheduleVisible && this.data.bookingDetailVisible && this.data.bookingDetail) {
      this._watchScheduleDetail(this.data.bookingDetail);
    }
    this._loadUserInfo();
    this._loadWorkContextState();
    this._initWeekStart();
    this._directoryRequested = false;
    this._directoryLoading = false;
    // 已在浏览的同岗位页面可以并行刷新。首次进入和切换岗位由授权结果决定加载哪一项。
    if (this.data.venueTabs.browse && this.data.activeTab === 'browse') this._ensureVenueDirectory();
    this.refreshManagementAccess(true);
    this.startPolling();
    if (!this._boundVenueChanged) {
      this._boundVenueChanged = this._onVenueChanged.bind(this);
      eventBus.on('venue:changed', this._boundVenueChanged);
    }
  },

  onHide() {
    this._isPageVisible = false;
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    this._myBookingAction = null;
    this._clearMyBookingTimer();
    this._cancelTimelineWork();
    orgSession.invalidateRequests(this);
    if (this._bookingDayRequest || this._timetableRequest) appToast.hideLoading();
    // 离开时保留尚未提交的意见。已发送的审批返回后由待办列表核对，不能沿用旧窗口再次提交。
    const approval = this.data.approvalSubmitting
      ? { ...closedApproval(), pending: [] }
      : { nextApproverLoading: false, nextApproverPickerVisible: false, nextApproverCandidates: [] };
    this.setData({ managementDialogVisible: false, loading: false, myBookingsLoading: false,
      myBookingActionPending: false, firstApproverLoading: false, pendingLoaded: false, ...approval,
      ...(this._bookingWrite ? { myBookingsLoaded: false } : {}) });
    this._clearApprovalSyncTimer();
    this.stopPolling();
    if (this._boundVenueChanged) {
      eventBus.off('venue:changed', this._boundVenueChanged);
      this._boundVenueChanged = null;
    }
  },

  onUnload() {
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    this._myBookingAction = null;
    this._clearMyBookingTimer();
    orgSession.invalidateRequests(this);
    if (this._timetableRequest) appToast.hideLoading();
    this._timetableRequest = null;
    this._cancelBookingDay();
    this._bookingFlowRequest = null;
    this.unbindDialogKeyboard();
    this.releaseDialogScrollLock();
    this._isPageVisible = false;
    this._clearApprovalSyncTimer();
    this.stopPolling();
    if (this._boundVenueChanged) {
      eventBus.off('venue:changed', this._boundVenueChanged);
      this._boundVenueChanged = null;
    }
  },

  _onVenueChanged(change) {
    // 本页写入成功后已自行回读，仍需接收其他页面发来的变更。
    if (change && change === this._localVenueChange) return;
    if (this.data.activeTab === 'approvals') this.loadPendingData();
    else if (this.data.canSubmitVenueBooking || orgSession.getSnapshot().role === 'admin') {
      if (this.data.activeTab === 'management' && change && Number.isSafeInteger(change.pendingCount) && change.pendingCount >= 0) {
        orgSession.beginRequest(this, 'venuePendingCount');
        this.setData(this._pendingCountPatch(change.pendingCount));
      } else this.loadPendingCount();
    }
    if (this.data.activeTab === 'bookings') this.loadMyBookings();
    if (this.data.scheduleVisible) this.loadTimetable();
  },

  _emitVenueChanged(reason, bookingId) {
    this._localVenueChange = { reason: reason || '', bookingId: bookingId || '' };
    try {
      eventBus.emit('venue:changed', this._localVenueChange);
    } finally {
      this._localVenueChange = null;
    }
    eventBus.emit('approval:done');
  },

  async loadPendingCount() {
    const request = orgSession.beginRequest(this, 'venuePendingCount');
    try {
      const res = await callFunction({ name: 'listPendingVenueApprovals', data: {} });
      if (orgSession.isRequestCurrent(this, request) && res.status === 'success' && Array.isArray(res.pending)) {
        this.setData(this._pendingCountPatch(res.pending.length));
      }
    } catch (_) {}
  },

  _pendingCountPatch(count) {
    const patch = { pendingApprovalCount: count };
    if (this._venueTabAccess && !this._venueTabAccess.approvals && this.data.venueTabs.approvals !== (count > 0)) {
      Object.assign(patch, venueTabPatch(this._venueTabAccess, this.data.activeTab, count));
      if (patch.activeTab === 'bookings' && this.data.activeTab !== 'bookings') this.loadMyBookings();
      if (patch.activeTab === 'browse' && patch.venueTabs.browse) this._ensureVenueDirectory();
      if (patch.activeTab !== this.data.activeTab) patch.loading = patch.activeTab === 'browse' && !!this._directoryLoading;
    }
    return patch;
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (this.data.managementDialogVisible || this.data.approvalVisible || this.data.venueTabs[tab] !== true) return;
    this._openManagementArea = false;
    if (tab === this.data.activeTab) return;
    this._clearMyBookingTimer();
    this.setData({ activeTab: tab, loading: tab === 'browse' && !!this._directoryLoading });
    if (tab === 'browse') this._ensureVenueDirectory();
    if (tab === 'bookings') this.loadMyBookings();
    if (tab === 'approvals') this.loadPendingData();
  },

  _ensureVenueDirectory() {
    if (this._directoryRequested) return;
    this._directoryRequested = true;
    this.loadVenues();
    if (this.data.canSubmitVenueBooking) this.loadPurposes();
  },

  _applyVenueAccess(access, reload, errorText) {
    const admin = orgSession.getSnapshot().role === 'admin';
    const assigned = this.data.canSubmitVenueBooking;
    this._venueTabAccess = venueTabAccess(access, assigned, admin);
    const patch = venueTabPatch(this._venueTabAccess, this._openManagementArea ? 'management' : this.data.activeTab,
      errorText ? 0 : this.data.pendingApprovalCount);
    this._openManagementArea = false;
    if (errorText) {
      patch.venueAccessError = errorText;
      this._venueTabAccess = null;
    }
    if (!patch.venueTabs.browse) {
      if (this.data.scheduleVisible) this.closeSchedule();
      orgSession.beginRequest(this, 'venueList');
      orgSession.beginRequest(this, 'venuePurposes');
      this._directoryRequested = false;
      this._directoryLoading = false;
      Object.assign(patch, { venues: [], purposes: [] });
    }
    if (!patch.venueTabs.approvals && (this.data.pendingLoaded || this.data.activeTab === 'approvals' || errorText)) {
      orgSession.beginRequest(this, 'venuePendingCount');
      orgSession.beginRequest(this, 'venuePendingApprovals');
      orgSession.beginRequest(this, 'pendingVenueCandidates');
      orgSession.beginRequest(this, 'pendingVenueSubmit');
      Object.assign(patch, { pending: [], pendingLoaded: false, pendingApprovalCount: 0,
        pendingLoadFailed: false, ...closedApproval() });
    }
    if (!patch.venueTabs.bookings && (this.data.myBookingsLoaded || this.data.myBookingsLoading)) {
      this._clearMyBookingTimer();
      this._myBookingAction = null;
      orgSession.beginRequest(this, 'venueMyBookings');
      Object.assign(patch, { myBookingsLoaded: false, myBookingsLoading: false, myBookings: [], bookingBoard: null, insights: null, myBookingsError: '', myBookingActionPending: false });
      if (this.data.activeTab === 'bookings') Object.assign(patch, { bookingDetailVisible: false, bookingDetail: null });
    }
    const changed = patch.activeTab !== this.data.activeTab;
    if (changed || patch.venueAccessError) patch.loading = patch.activeTab === 'browse' && !!this._directoryLoading;
    this.setData(patch);
    if (reload || changed) {
      if (patch.activeTab === 'browse' && patch.venueTabs.browse) this._ensureVenueDirectory();
      if (patch.activeTab === 'bookings') this.loadMyBookings();
      if (patch.activeTab === 'approvals') this.loadPendingData();
      else if (reload && (assigned || admin)) this.loadPendingCount();
    }
  },

  async refreshManagementAccess(reload) {
    const request = orgSession.beginRequest(this, 'venueManagementAccess');
    const current = () => this._isPageVisible && orgSession.isRequestCurrent(this, request);
    if (this.data.venueAccessError) this.setData({ venueAccessError: '' });
    try {
      const access = await readCurrentAuthorizationAccess();
      if (!current() || !access) return;
      const requested = this._openManagementArea || this.data.activeTab === 'management';
      this._applyVenueAccess(access, reload);
      if (requested && !this.data.managementAvailable) showActionIssue('forbidden');
    } catch (error) {
      if (!current() || (error && (error.silent || error.status === 'org_context_required' || error.status === 'request_cancelled'))) return;
      const requested = this._openManagementArea || this.data.activeTab === 'management';
      this._applyVenueAccess({ mode: 'enforced' }, false, isVenueAccessDenied(error) ? feedback.forbidden : feedback.readFailed);
      if (!requested) return;
      if (isVenueAccessDenied(error)) return showActionIssue('forbidden');
      appToast.showModal({
        title: feedback.incompleteTitle, content: feedback.readFailed, confirmText: feedback.retryAction,
        success: result => {
          if (!result.confirm || !current()) return;
          this._openManagementArea = true;
          this.refreshManagementAccess(reload);
        }
      });
    }
  },

  retryVenueAccess() {
    this._directoryRequested = false;
    this.refreshManagementAccess(true);
  },

  onManagementDialogChange(e) {
    this.setData({ managementDialogVisible: Boolean(e.detail.visible),
      dialogKeyboardHeight: Number(e.detail.keyboardHeight) || 0 });
  },

  // ═══ Browse ═══
  _directoryReadFailure(error, field, fallback) {
    // 被拒绝时清掉对应的数据。离开浏览页后不打断其他页签，返回时重新读取。
    this._directoryRequested = false;
    if (isVenueAccessDenied(error)) this.setData({ [field]: [] });
    if (this.data.activeTab === 'browse') showShortToast(getErrorText(error, fallback));
  },

  async loadVenues() {
    const request = orgSession.beginRequest(this, 'venueList');
    this._directoryLoading = true;
    this.setData({ loading: true });
    try {
      let res = await callFunction({ name: 'listVenuesForBooking', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success') {
        this.setData({
          venues: (res.venues || []).map(function(item) {
            return Object.assign({}, item, { bookingWindowLabel: formatBookingWindow(item.bookingWindow) });
          })
        });
        if (this.data.bookingVisible) this._refreshBookingTime(true);
      }
      else this._directoryReadFailure(res, 'venues', localeCopy.venueListLoadFailed);
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this._directoryReadFailure(e, 'venues', localeCopy.venueListLoadFailed);
    } finally {
      if (orgSession.isRequestCurrent(this, request)) {
        this._directoryLoading = false;
        if (this.data.activeTab === 'browse') this.setData({ loading: false });
      }
    }
  },

  async loadPurposes() {
    const request = orgSession.beginRequest(this, 'venuePurposes');
    try {
      let res = await callFunction({ name: 'listVenueBookingPurposes', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success') this.setData({ purposes: res.purposes || [] });
      else this._directoryReadFailure(res, 'purposes', localeCopy.purposeListLoadFailed);
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) this._directoryReadFailure(error, 'purposes', localeCopy.purposeListLoadFailed);
    }
  },

  _initWeekStart() {
    const today = getSystemDate();
    // 同一工作角色从后台返回时，保留已打开的周表日期与申请草稿。
    if (this.data.bookingVisible) return;
    this.setData({
      scheduleWeekStart: this.data.scheduleVisible ? this.data.scheduleWeekStart : getSystemWeekStart(),
      bookingStartDate: today, bookingStartDateDisplay: today, bookingEndDate: today, bookingEndDateDisplay: today
    });
  },

  onSelectPurpose(e) {
    if (this.data.bookingVisible && !this._bookingSaveRequest) this.setData({ bookingTitle: e.currentTarget.dataset.text });
  },

  // ═══ Timetable ═══
  async openSchedule(e) {
    let id = e.currentTarget.dataset.id;
    let v = this.data.venues.find(function(v){return sameRecordId(v.id, id);});
    this.setData({ scheduleVisible:true, scheduleVenueId:id, scheduleVenueName:v?v.name:'', timetableColumns:[] });
    await this.loadTimetable();
  },
  closeSchedule() {
    if (this._timetableRequest) appToast.hideLoading();
    this._timetableRequest = null;
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    this.setData({ scheduleVisible:false, bookingDetailVisible:false, bookingDetail:null, activityDetailVisible:false, activityDetail:null, expandedNodeKey:'' });
  },

  async loadTimetable() {
    const request = orgSession.beginRequest(this, 'venueTimetable');
    this._timetableRequest = request;
    let _a = this.data, scheduleVenueId = _a.scheduleVenueId, scheduleWeekStart = _a.scheduleWeekStart;
    this._timetableDayData = [];
    this._timetableMinute = null;
    this.setData({ scheduleWeekLabel: localeCopy.weekFrom(scheduleWeekStart), timetableColumns: [] });
    const dateTo = addDateDays(scheduleWeekStart, 6);
    appToast.showLoading({title:localeCopy.copy_fc99c4cc7b});
    try {
      let res = await callFunction({name:'getVenueSchedule',data:{venueId:scheduleVenueId,dateFrom:scheduleWeekStart,dateTo}});
      if (!orgSession.isRequestCurrent(this, request) || !this.data.scheduleVisible) return;
      if (res.status === 'success' && Array.isArray(res.dailySchedules)) this._buildTimetable(res.dailySchedules);
      else showShortToast(getErrorText(res, localeCopy.timetableLoadFailed));
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request) && this.data.scheduleVisible) showShortToast(getErrorText(e, localeCopy.timetableLoadFailed));
    } finally {
      if (this._timetableRequest === request && orgSession.isRequestCurrent(this, request)) {
        this._timetableRequest = null;
        appToast.hideLoading();
        if (this.data.scheduleVisible && !this.data.timetableColumns.length && this.data.bookingDetailVisible) this.closeBookingDetail();
      }
    }
  },

  _buildTimetable(dailySchedules) {
    let labels = [localeCopy.copy_92af9d9017,localeCopy.copy_e3233a4b58,localeCopy.copy_2f48862253,localeCopy.copy_017e3df1a1,localeCopy.copy_41a9548e60,localeCopy.copy_f2c74088c9,localeCopy.copy_a814b25100];
    let columns = [];
    let venue = this.data.venues.find(function(item) { return sameRecordId(item.id, this.data.scheduleVenueId); }.bind(this));
    this._timetableDayData = dailySchedules || [];
    this._timetableMinute = Math.floor(Date.now() / 60000);
    for(let i=0;i<7;i++) {
      const dateStr = addDateDays(this.data.scheduleWeekStart, i);
      const dateDisp = dateStr.slice(5).replace('-', '/');
      let dayData = dailySchedules.find(function(ds){return ds.date===dateStr;});
      columns.push(this._buildDayColumn(dayData,dateStr,labels[i],dateDisp,venue ? venue.bookingWindow : null));
    }
    this.setData({timetableColumns:columns});
    if (this.data.bookingDetailVisible && this.data.bookingDetail) {
      const id = this.data.bookingDetail.id;
      for (const day of columns) {
        const block = day.eventBlocks.find(entry => entry.booking && sameRecordId(entry.booking.id, id));
        if (block && block.booking.visibility !== 'occupancy_only') {
          return this._watchScheduleDetail(prepareVenueBookingDetail(block.booking));
        }
      }
      this.closeBookingDetail();
    }
  },

  _loadWorkContextState() {
    this.setData({ canSubmitVenueBooking: canSubmitVenueBooking() });
  },

  goWorkContextSwitch() {
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  _guardBookingEligibility() {
    if (this.data.canSubmitVenueBooking) return true;
    showWorkContextModal({
      content: localeCopy.noActiveAssignment,
      onConfirm: this.goWorkContextSwitch.bind(this)
    });
    return false;
  },

  _guardApprovalContext(item) {
    if (item && item.canProcessInCurrentContext === true) return true;
    const required = item && item._requiredContextText;
    showWorkContextModal({
      content: required
        ? localeCopy.switchToEligibleRoles(required)
        : localeCopy.requiredContextGeneric,
      onConfirm: this.goWorkContextSwitch.bind(this)
    });
    return false;
  },

  _buildDayColumn(dayData,dateStr,label,dateDisplay,bookingWindow) {
    let openBlocks=[], eventBlocks=[], timeTargets=[];
    if(dayData&&dayData.openSlots) {
      for(let oi=0;oi<dayData.openSlots.length;oi++) {
        let o = dayData.openSlots[oi];
        let _a = calcBlock(o.timeStart,o.timeEnd), top = _a.top, height = _a.height;
        let s = timeToMin(o.timeStart), e = timeToMin(o.timeEnd);
        openBlocks.push({top:top+HEADER_H+TEXT_OFFSET,height:height,startMin:s,endMin:e,duration:e-s});
        for(let min=s;min<e;min+=30) {
          let hh = Math.floor(min/60), mm = min%60;
          const time = String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0');
          if (this._isScheduleStartAllowed(dayData, dateStr, min, bookingWindow)) {
            timeTargets.push({top:top+HEADER_H+TEXT_OFFSET+(min-s)/(e-s)*height, time:time});
          }
        }
      }
    }
    if(dayData&&dayData.activitySlots) {
      for(let ai=0;ai<dayData.activitySlots.length;ai++) {
        let a = dayData.activitySlots[ai];
        let _b = calcBlock(a.timeStart,a.timeEnd), top2 = _b.top, height2 = _b.height;
        eventBlocks.push({top:top2+HEADER_H+TEXT_OFFSET,height:height2,status:'activity',label:a.ruleName||localeCopy.copy_acd4c5c171,type:'activity',activity:a.activity||{
          id:a.ruleId,name:a.ruleName||localeCopy.copy_acd4c5c171,occurrenceStart:a.fullTimeStart||(dateStr+' '+a.timeStart),occurrenceEnd:a.fullTimeEnd||(dateStr+' '+a.timeEnd),cycleType:'',cycleValues:{}
        }});
      }
    }
    if(dayData&&dayData.bookedSlots) {
      for(let bi=0;bi<dayData.bookedSlots.length;bi++) {
        let b = dayData.bookedSlots[bi];
        let _c = calcBlock(b.timeStart,b.timeEnd), top3 = _c.top, height3 = _c.height;
        eventBlocks.push({top:top3+HEADER_H+TEXT_OFFSET,height:height3,status:b.status==='pending'?'pending':'booked',label:b.title||localeCopy.copy_8aa6e63e5e,type:'booking',
          booking:buildScheduleBooking(b)});
      }
    }
    return {date:dateStr,label:label,dateDisplay:dateDisplay,openBlocks:openBlocks,eventBlocks:eventBlocks,timeTargets:timeTargets};
  },

  onTimetablePrevWeek() { this.setData({scheduleWeekStart:addDateDays(this.data.scheduleWeekStart, -7)}); this.loadTimetable(); },
  onTimetableNextWeek() { this.setData({scheduleWeekStart:addDateDays(this.data.scheduleWeekStart, 7)}); this.loadTimetable(); },
  onTimetableBlockTap(e) {
    let b=e.currentTarget.dataset.block;
    if (b && b.activity) {
      this.viewActivityScheduleDetail(b.activity);
      return;
    }
    if(!b||!b.booking)return;
    if(b.booking.visibility==='occupancy_only'){this.openOccupiedPopup(b.booking);return;}
    this._watchScheduleDetail(prepareVenueBookingDetail(b.booking));
  },
  _watchScheduleDetail(booking) {
    watchScheduleBooking(this, booking, () => this._isPageVisible && this.data.scheduleVisible && this.data.bookingDetailVisible
      && (!this._activeOrgSnapshot || orgSession.isCurrent(this._activeOrgSnapshot)));
  },
  openOccupiedPopup(booking) {
    const start = booking.timeStartDisplay || '';
    const end = booking.timeEndDisplay || '';
    const timeText = start && end ? factsCopy.timeRange(start, end) : factsCopy.timeRangeMissing;
    this.setData({ occupiedPopupVisible: true, occupiedPopupTime: timeText });
  },
  closeOccupiedPopup() { this.setData({ occupiedPopupVisible: false, occupiedPopupTime: '' }); },
  closeBookingDetail() {
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    this.setData({bookingDetailVisible:false, bookingDetail:null, expandedNodeKey:''});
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
  closeActivityDetail() { this.setData({ activityDetailVisible: false, activityDetail: null }); },

  viewMyBookingDetail(e) {
    let id = e.currentTarget.dataset.id;
    const item = this._myBookingById(id);
    if (!item) return showActionIssue('changed');
    this.setData({ bookingDetailVisible: true, bookingDetail: prepareMyBooking(item), expandedNodeKey: '' });
  },

  goApprovalHistory() {
    navigateToTrustedRoute('/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory');
  },

  onTimeTargetTap(e) {
    let date=e.currentTarget.dataset.date, time=e.currentTarget.dataset.time;
    if(!date||!time)return;
    if (!this._guardScheduleStart(date, time)) return;
    this._openBookingForm(date, time);
  },
  onTimetableOpenTap() {
    // 仅带明确日期和时刻的半小时单元可发起借用，留白和表头没有对应时刻。
    showShortToast(localeCopy.copy_6491116806);
  },

  _getScheduleDayData(dateStr) {
    return (this._timetableDayData || []).find(function(item) { return item.date === dateStr; }) || null;
  },

  _getVenueBookingWindow(venueId) {
    const id = venueId || this.data.scheduleVenueId || this.data.bookingVenueId;
    const venue = (this.data.venues || []).find(function(item) { return sameRecordId(item.id, id); });
    return venue ? venue.bookingWindow : null;
  },

  _isScheduleStartAllowed(dayData, dateStr, minute, bookingWindow) {
    if (minute >= LAST_BOOKING_MINUTE) return false;
    if (!dayData || !dayData.openSlots || !dayData.openSlots.length) return false;
    let inOpen = false;
    for (let i = 0; i < dayData.openSlots.length; i++) {
      const start = timeToMin(dayData.openSlots[i].timeStart);
      const end = timeToMin(dayData.openSlots[i].timeEnd);
      if (minute >= start && minute < end) { inOpen = true; break; }
    }
    if (!inOpen) return false;
    const bounds = bookingStartBounds(dateStr, bookingWindow);
    if (minute < bounds.start || minute >= bounds.end) return false;
    const blocked = buildBlockedIntervals(dayData);
    for (let i = 0; i < blocked.length; i++) {
      if (minute >= blocked[i].start && minute < blocked[i].end) return false;
    }
    return true;
  },

  _guardScheduleStart(dateStr, time) {
    const minute = timeToMin(time);
    const dayData = this._getScheduleDayData(dateStr);
    if (this._isScheduleStartAllowed(dayData, dateStr, minute, this._getVenueBookingWindow())) return true;
    showShortToast(localeCopy.copy_6491116806);
    return false;
  },

  _openBookingForm(date, presetTime) {
    if (!this._guardBookingEligibility()) return;
    this.setData({
      bookingVisible: true, bookingScheduleError: '', bookingVenueId: this.data.scheduleVenueId, bookingVenueName: this.data.scheduleVenueName,
      bookingStartDate: date, bookingStartDateDisplay: date, bookingEndDate: date, bookingEndDateDisplay: date,
      bookingTimeStart: '', bookingTimeEnd: '', timeStartInput: '', timeEndInput: '', bookingTimeIssue: '',
      bookingTitle: '', bookingDesc: '', timelineBlocks: [], timelineSelection: null,
      startHandleX: 0, endHandleX: 0, _timelineWidth: 0,
      startHours: [], endHours: [], startMinIdx: -1, endMinIdx: -1,
      _dayData: null,
      ...emptyBookingFlow()
    });
    this.loadApprovalFlowOptions(this.data.scheduleVenueId);
    this._loadScheduleForDate(date, presetTime);
  },

  openBooking(e) {
    if (!this._guardBookingEligibility()) return;
    let id = e.currentTarget.dataset.id;
    let v = this.data.venues.find(function(x){return sameRecordId(x.id, id);});
    const today = getSystemDate();
    this.setData({
      bookingVisible: true, bookingScheduleError: '', bookingVenueId: id, bookingVenueName: v ? v.name : '',
      bookingStartDate: today, bookingStartDateDisplay: today, bookingEndDate: today, bookingEndDateDisplay: today,
      bookingTitle: '', bookingDesc: '', bookingTimeStart: '', bookingTimeEnd: '',
      timeStartInput: '', timeEndInput: '', bookingTimeIssue: '', timelineBlocks: [], timelineSelection: null,
      startHandleX: 0, endHandleX: 0, _timelineWidth: 0,
      startHours: [], endHours: [], startMinIdx: -1, endMinIdx: -1,
      _dayData: null,
      ...emptyBookingFlow()
    });
    this.loadApprovalFlowOptions(id);
    this._loadScheduleForDate(today);
  },

  closeBooking() {
    if (this.data._kbVisible) { this.onKbClose(); return; }
    if (this._bookingSaveRequest) return;
    this._cancelBookingDay();
    this._bookingFlowRequest = null;
    orgSession.beginRequest(this, 'firstVenueCandidates');
    this.setData({ bookingVisible: false, bookingScheduleLoading: false, bookingScheduleError: '', ...emptyBookingFlow() });
  },

  retryBookingFlow() {
    if (!this.data.bookingVisible || this._bookingFlowRequest || !this.data.bookingFlowFailed) return;
    return this.loadApprovalFlowOptions(this.data.bookingVenueId);
  },

  async loadApprovalFlowOptions(venueId) {
    if (!venueId || !this.data.bookingVisible) return;
    const request = orgSession.beginRequest(this, 'bookingFlowOptions');
    this._bookingFlowRequest = request;
    this.setData({ bookingFlowLoading: true, bookingFlowFailed: false });
    const current = () => this._bookingFlowRequest === request && orgSession.isRequestCurrent(this, request)
      && this.data.bookingVisible && this.data.bookingVenueId === venueId;
    try {
      const res = await callFunction({ name: 'getVenueApprovalFlowOptions', data: { venueId } });
      if (!current()) return;
      if (res.status === 'success' && Array.isArray(res.flows)) {
        const options = res.flows;
        const fixedSingleFlow = !res.allowUserSelect && options.length === 1 ? options[0] : null;
        this.setData({
          approvalFlowOptions: options,
          allowUserSelectFlow: Boolean(res.allowUserSelect),
          selectedFlowId: fixedSingleFlow ? fixedSingleFlow.id : '',
          selectedFlowName: fixedSingleFlow ? (fixedSingleFlow.name || '') : '',
          selectedFlowAllowDesignateFirst: Boolean(fixedSingleFlow && fixedSingleFlow.allowDesignateFirst),
          firstApproverAssignmentIds: [],
          firstApproverSelections: [],
          firstApproverRows: []
        });
      } else {
        this.setData({ bookingFlowFailed: true });
        showActionIssue('read');
      }
    } catch (error) {
      if (current()) {
        this.setData({ bookingFlowFailed: true });
        showShortToast(getErrorText(error, feedback.readFailed) || feedback.readFailed);
      }
    } finally {
      if (current()) {
        this._bookingFlowRequest = null;
        this.setData({ bookingFlowLoading: false });
      }
    }
  },

  onBookingFlowSelect(e) {
    const index = Number(e.detail.value);
    const option = (this.data.approvalFlowOptions || [])[index];
    if (!this.data.bookingVisible || this._bookingSaveRequest || !option || sameRecordId(option.id, this.data.selectedFlowId)) return;
    orgSession.beginRequest(this, 'firstVenueCandidates');
    this.setData({
      firstApproverLoading: false, firstApproverPickerVisible: false, approverCandidates: [],
      selectedFlowId: option.id,
      selectedFlowName: option.name || '',
      selectedFlowAllowDesignateFirst: Boolean(option.allowDesignateFirst),
      firstApproverAssignmentIds: [],
      firstApproverSelections: [],
      firstApproverRows: []
    });
  },

  async openFirstApproverPicker() {
    const { bookingVisible, bookingVenueId: venueId, selectedFlowId: flowId, selectedFlowAllowDesignateFirst } = this.data;
    if (!bookingVisible || this.data._kbVisible || this.data.loading || this._bookingSaveRequest ||
        this.data.firstApproverLoading || this.data.firstApproverPickerVisible) return;
    if (!venueId || !flowId || !selectedFlowAllowDesignateFirst) return showActionIssue('changed');
    const request = orgSession.beginRequest(this, 'firstVenueCandidates');
    this.setData({ firstApproverLoading: true });
    const current = () => orgSession.isRequestCurrent(this, request) && this.data.bookingVisible && !this.data._kbVisible
      && this.data.bookingVenueId === venueId && this.data.selectedFlowId === flowId && this.data.selectedFlowAllowDesignateFirst;
    try {
      const res = await callFunction({ name: 'listVenueApproverCandidates', data: { venueId, flowId } });
      if (!current()) return;
      if (res.status === 'success') {
        this.setData({
          firstApproverLoading: false, firstApproverPickerVisible: true,
          approverCandidates: decorateApproverCandidates(res.candidates)
        });
      } else showShortToast(res.message || localeCopy.copy_e58fa637eb);
    } catch (e) {
      if (current()) showShortToast(getErrorText(e, localeCopy.copy_e58fa637eb));
    } finally {
      if (current() && this.data.firstApproverLoading) this.setData({ firstApproverLoading: false });
    }
  },

  closeFirstApproverPicker() {
    orgSession.beginRequest(this, 'firstVenueCandidates');
    this.setData({ firstApproverLoading: false, firstApproverPickerVisible: false, approverCandidates: [] });
  },

  confirmFirstApprovers(e) {
    if (!this.data.firstApproverPickerVisible || !this.data.bookingVisible || !this.data.selectedFlowAllowDesignateFirst) return;
    orgSession.beginRequest(this, 'firstVenueCandidates');
    const detail = e.detail || {};
    const items = Array.isArray(detail.items) ? detail.items : [];
    this.setData({
      firstApproverAssignmentIds: Array.isArray(detail.keys) ? detail.keys : [],
      firstApproverSelections: items,
      firstApproverRows: approvalPersonRows(items),
      firstApproverPickerVisible: false, approverCandidates: []
    });
  },

  _cancelTimelineWork() {
    if (this._bookingClock) clearTimeout(this._bookingClock);
    this._bookingClock = null;
    this._timelineMeasure = null;
    if (this._timelineRetry) clearTimeout(this._timelineRetry);
    this._timelineRetry = null;
    this._dragHandle = null;
    this._pendingSetData = null;
  },

  _cancelBookingDay() {
    this._cancelTimelineWork();
    if (this._bookingDayRequest) appToast.hideLoading();
    this._bookingDayRequest = null;
    this._bookingRetryTime = null;
  },

  retryBookingSchedule() {
    if (!this.data.bookingScheduleError || this._bookingDayRequest) return;
    return this._loadScheduleForDate(this.data.bookingStartDate, this._bookingRetryTime);
  },

  async _loadScheduleForDate(dateStr, presetTime, options) {
    options = options || {};
    let venueId = this.data.bookingVenueId;
    if (!venueId || !dateStr || !this.data.bookingVisible || this._bookingSaveRequest) return;
    const request = orgSession.beginRequest(this, 'venueBookingDay');
    const pending = { request, venueId, dateStr, presetTime, options };
    this._cancelTimelineWork();
    this._bookingDayRequest = pending;
    this.setData({ bookingScheduleLoading: true });
    const current = () => this._bookingDayRequest === pending && orgSession.isRequestCurrent(this, request)
      && this.data.bookingVisible && this.data.bookingVenueId === venueId;
    appToast.showLoading({ title: localeCopy.copy_96eaa4c0be });
    let readError = '';
    try {
      let res = await callFunction({ name: 'getVenueSchedule', data: { venueId: venueId, dateFrom: dateStr, dateTo: dateStr } });
      if (!current()) return false;
      if (res.status === 'success') {
        const dayData = Array.isArray(res.dailySchedules) && res.dailySchedules.find(day => day && day.date === dateStr);
        if ((res.venueId != null && !sameRecordId(res.venueId, venueId)) || !dayData || !Array.isArray(dayData.openSlots)) {
          readError = feedback.readFailed;
          showActionIssue('read');
          return false;
        }
        const plan = buildBookingDay(dayData, dateStr, this._getVenueBookingWindow(venueId));
        if (options.rejectInvalidDate && plan.firstStart < 0) {
          showShortToast(localeCopy.copy_824768a506);
          if (options.previousDate) {
            this.setData({ bookingStartDate: options.previousDate, bookingStartDateDisplay: options.previousDate });
          }
          return false;
        }
        if (options.resetSelection) {
          this.setData({
            bookingStartDate: dateStr, bookingStartDateDisplay: dateStr, bookingEndDate: dateStr, bookingEndDateDisplay: dateStr,
            bookingTimeStart: '', bookingTimeEnd: '', timeStartInput: '', timeEndInput: '',
            timelineBlocks: [], timelineSelection: null, _timelineWidth: 0,
            startHandleX: 0, endHandleX: 0, startHours: [], endHours: [], startMinIdx: -1, endMinIdx: -1,
            _kbVisible: false
          });
        }
        this._dragHandle = null;
        if (dayData.openSlots.length) this._applyDateSchedule(dayData, dateStr, presetTime, plan);
        else this.setData({ _dayData: dayData, bookingScheduleError: '', bookingTimeIssue: '', timelineBlocks: [], timelineSelection: null });
        this._bookingRetryTime = null;
        return true;
      }
      readError = getErrorText(res, feedback.readFailed) || feedback.readFailed;
      showShortToast(readError);
    } catch (e) {
      if (current()) {
        readError = getErrorText(e, feedback.readFailed) || feedback.readFailed;
        showShortToast(readError);
      }
    } finally {
      if (current()) {
        this._bookingDayRequest = null;
        // 改选日期失败时保留原时段。首次读取失败则允许按原日期和预选时间重试。
        const patch = { bookingScheduleLoading: false };
        if (readError && !this.data._dayData && this.data.bookingStartDate === dateStr) {
          this._bookingRetryTime = presetTime;
          patch.bookingScheduleError = readError;
        }
        this.setData(patch);
        appToast.hideLoading();
        this._refreshBookingTime();
      }
    }
    return false;
  },

  _applyDateSchedule(dayData, dateStr, presetTime, plan) {
    const bookingWindow = this._getVenueBookingWindow(this.data.bookingVenueId);
    const { firstStart, openHours, timelineBlocks } = plan || buildBookingDay(dayData, dateStr, bookingWindow);
    let startMin = presetTime ? timeToMin(presetTime) : firstStart;
    if (presetTime && !this._isScheduleStartAllowed(dayData, dateStr, startMin, bookingWindow)) startMin = -1;
    const startTime = startMin >= 0 ? minToTime(startMin) : '';
    // 周表与填表时的日程可能不同。只回显原时刻，重新选定前不作为有效开始时间。
    const startInput = startTime || presetTime || '';
    const bookingTimeIssue = presetTime && !startTime
      ? this._validateRange(dayData, dateStr, presetTime, minToTime(timeToMin(presetTime) + 1)) || localeCopy.copy_6491116806
      : firstStart < 0 ? localeCopy.copy_824768a506 : '';

    // Compute fallback timeline width (avoid deprecated getSystemInfoSync)
    let fallbackW = this.data._timelineWidth;
    if (!fallbackW) {
      try {
        let winInfo = wx.getWindowInfo ? wx.getWindowInfo() : null;
        fallbackW = (winInfo && winInfo.windowWidth) ? winInfo.windowWidth - 64 : 311;
      } catch(e) { fallbackW = 311; }
    }

    // Compute smart end + selection + chip state — all in one pass for a single setData
    let setObj = {
      timelineBlocks,
      bookingTimeStart: startTime, timeStartInput: startInput, bookingTimeIssue,
      bookingTimeEnd: '', timeEndInput: '', timelineSelection: null, _durationText: '', _activeDuration: 0,
      startHandleX: Math.round(timeToMin(startInput) / TOTAL_MIN * fallbackW),
      startHours: openHours, _dayData: dayData, bookingScheduleError: '',
      _timelineWidth: fallbackW
    };

    if (startTime) {
      let sm = startMin;
      let bm = buildBlockedIntervals(dayData);
      let om = mergeIntervals(slotsToIntervals(dayData.openSlots || []));
      let endMin = findSmartEnd(sm, om, bm);
      if (endMin > sm) {
        setObj.bookingTimeEnd = minToTime(endMin);
        setObj.timeEndInput = minToTime(endMin);
      }
      // Handle positions
      let w = fallbackW;
      let em2 = endMin > sm ? endMin : sm;
      setObj.endHandleX = Math.round(em2 / TOTAL_MIN * w);
      // Selection overlay
      if (endMin > sm) {
        let dur = endMin - sm;
        let dh = Math.floor(dur / 60), dm = dur % 60;
        setObj._durationText = dh > 0 ? (dh + localeCopy.copy_7bbe7387fa + (dm > 0 ? dm + localeCopy.copy_9feed17479 : '')) : (dm + localeCopy.copy_9feed17479);
        setObj._activeDuration = dur;
        setObj.timelineSelection = {
          left: (sm / TOTAL_MIN * 100).toFixed(2),
          width: ((endMin - sm) / TOTAL_MIN * 100).toFixed(2)
        };
      }
      // Chip highlights
      let sh = parseInt(startTime.split(':')[0]) || 0;
      let smin = parseInt(startTime.split(':')[1]) || 0;
      setObj._startHourVal = sh;
      setObj.startMinIdx = MINUTE_OPTS.indexOf(smin - (smin % 10));
      if (setObj.bookingTimeEnd) {
        let eh = parseInt(setObj.bookingTimeEnd.split(':')[0]) || 0;
        let emin = parseInt(setObj.bookingTimeEnd.split(':')[1]) || 0;
        setObj._endHourVal = eh;
        setObj.endMinIdx = MINUTE_OPTS.indexOf(emin - (emin % 10));
        setObj.endHours = [];
        for (let i = 0; i < openHours.length; i++) {
          if (openHours[i].value >= (sh >= 0 ? sh : 0))
            setObj.endHours.push({ label: openHours[i].label, value: openHours[i].value });
        }
      } else {
        setObj._endHourVal = -1;
        setObj.endMinIdx = -1;
      }
    }

    this.setData(setObj);

    // Async accurate width measurement
    let self = this;
    wx.nextTick(function() { self._queryTimelineWidth(); });
  },

  // ═══════════════════ Unified time setting core ═══════════════════

  /** Return {openMerged, blockedMerged} for current day. */
  _getMergedIntervals() {
    let dayData = this.data._dayData;
    if (!dayData) return null;
    return {
      openMerged: mergeIntervals(slotsToIntervals(dayData.openSlots || [])),
      blockedMerged: buildBlockedIntervals(dayData)
    };
  },

  // 草稿只在截止时刻唤醒。保留原始输入与事由，不能悄悄换成另一个时段。
  _refreshBookingTime(refreshDay) {
    if (this._bookingClock) clearTimeout(this._bookingClock);
    this._bookingClock = null;
    const { bookingVisible, bookingVenueId, bookingStartDate: date, bookingTimeStart: start, _dayData: day } = this.data;
    if (!bookingVisible || this._bookingSaveRequest || !day || !day.openSlots || !day.openSlots.length) return;
    const window = this._getVenueBookingWindow(bookingVenueId);
    const expired = start && !this._isScheduleStartAllowed(day, date, timeToMin(start), window);
    if (expired || refreshDay) {
      const { timelineBlocks, openHours } = buildBookingDay(day, date, window);
      const patch = { timelineBlocks, startHours: openHours };
      if (expired) {
        const today = getSystemDate();
        patch.bookingTimeIssue = date < today ? localeCopy.copy_902c3411f2
          : date === today && timeToMin(start) <= getSystemMinuteOfDay() ? localeCopy.copy_10df33d76e : localeCopy.copy_6491116806;
        Object.assign(patch, { bookingTimeStart: '', bookingTimeEnd: '', timeEndInput: '', timelineSelection: null, _activeDuration: 0 });
      }
      this.setData(patch);
    }
    if (!start || expired || !this._isPageVisible) return;
    const deadline = systemDateTimeToTimestamp(date, start) - (bookingWindowAdvanceMinutes(window, 'deadline') || 0) * 60000;
    const delay = deadline - Date.now();
    if (delay <= 2147483000) this._bookingClock = setTimeout(() => this._refreshBookingTime(true), Math.max(0, delay));
  },

  /**
   * Set start time. If end is still valid → keep it; otherwise auto-set end.
   * Returns true on success.
   */
  _setStartTime(timeStr, opts) {
    opts = opts || {};
    let startMin = timeToMin(timeStr);
    let dateStr = this.data.bookingStartDate;
    let dayData = this.data._dayData;
    const bookingWindow = this._getVenueBookingWindow(this.data.bookingVenueId);
    if (!dayData || !dayData.openSlots || !dayData.openSlots.length) {
      if (!opts.silent) showShortToast(localeCopy.copy_6ce770a0a6);
      return false;
    }
    if (!timeStr || !this._isScheduleStartAllowed(dayData, dateStr, startMin, bookingWindow)) {
      if (!opts.silent) showShortToast(localeCopy.copy_6491116806);
      return false;
    }
    const blockedMerged = buildBlockedIntervals(dayData);

    let w0 = this.data._timelineWidth;
    let smin0 = parseInt(timeStr.split(':')[1]) || 0;
    let sh0 = parseInt(timeStr.split(':')[0]) || 0;
    let upd0 = {
      bookingTimeStart: timeStr, timeStartInput: timeStr, bookingTimeIssue: '',
      _startHourVal: sh0, startMinIdx: MINUTE_OPTS.indexOf(smin0 - (smin0 % 10))
    };
    if (w0) upd0.startHandleX = Math.round(startMin / TOTAL_MIN * w0);
    this.setData(upd0);
    this._refreshBookingTime();

    // Check if current end time is still valid
    let curEnd = this.data.bookingTimeEnd;
    let kept = false;
    if (curEnd) {
      let endMin = timeToMin(curEnd);
      let openMerged = mergeIntervals(slotsToIntervals(dayData.openSlots));
      if (isEndStillValid(startMin, endMin, openMerged, blockedMerged)) {
        kept = true;
      }
    }

    if (!kept) {
      this._autoSetEnd(); // already updates timeline/handles/chips in one setData
    } else {
      this._updateTimelineRange();
      this._updateHandlePositions();
      this._updateChipState();
    }
    return true;
  },

  /**
   * Set end time. Validates end > start and no conflicts.
   * Returns true on success.
   */
  _setEndTime(timeStr, opts) {
    opts = opts || {};
    let endMin = timeToMin(timeStr);
    let startMin = timeToMin(this.data.bookingTimeStart);
    let dayData = this.data._dayData;

    if (!this.data.bookingTimeStart) {
      if (!opts.silent) showShortToast(localeCopy.copy_560bd817fb);
      return false;
    }
    if (endMin > LAST_BOOKING_MINUTE) {
      if (!opts.silent) showShortToast(localeCopy.copy_6491116806);
      return false;
    }
    if (endMin <= startMin) {
      if (!opts.silent) showShortToast(localeCopy.copy_0b091cba77);
      return false;
    }
    if (dayData && dayData.openSlots) {
      let inOpen = false;
      for (let oi = 0; oi < dayData.openSlots.length; oi++) {
        if (endMin > timeToMin(dayData.openSlots[oi].timeStart) && endMin <= timeToMin(dayData.openSlots[oi].timeEnd)) {
          inOpen = true; break;
        }
      }
      if (!inOpen) {
        if (!opts.silent) showShortToast(localeCopy.copy_11286a7a75);
        return false;
      }
      let openMerged = mergeIntervals(slotsToIntervals(dayData.openSlots));
      let gap = findOpenGap(startMin, endMin, openMerged);
      if (gap >= 0) {
        if (!opts.silent) showShortToast(localeCopy.venueClosedAt(minToTime(gap)));
        return false;
      }
      let blockedMerged = buildBlockedIntervals(dayData);
      let conflict = findBlockedOverlap(startMin, endMin, blockedMerged);
      if (conflict) {
        if (!opts.silent) showShortToast(localeCopy.occupiedRange(minToTime(conflict.start)));
        return false;
      }
    }

    // Consolidate into one setData
    let w = this.data._timelineWidth;
    let dur2 = endMin - startMin;
    let dh2 = Math.floor(dur2 / 60), dm2 = dur2 % 60;
    let o2 = {
      bookingTimeEnd: timeStr, timeEndInput: timeStr,
      _durationText: dh2 > 0 ? (dh2 + localeCopy.copy_7bbe7387fa + (dm2 > 0 ? dm2 + localeCopy.copy_9feed17479 : '')) : (dm2 + localeCopy.copy_9feed17479),
      _activeDuration: dur2,
      timelineSelection: { left: (startMin / TOTAL_MIN * 100).toFixed(2), width: (dur2 / TOTAL_MIN * 100).toFixed(2) }
    };
    if (w) {
      o2.endHandleX = Math.round(endMin / TOTAL_MIN * w);
    }
    // Chip state
    let eh2 = parseInt(timeStr.split(':')[0]) || 0;
    let em3 = parseInt(timeStr.split(':')[1]) || 0;
    o2._endHourVal = eh2;
    o2.endMinIdx = MINUTE_OPTS.indexOf(em3 - (em3 % 10));
    let sh2 = parseInt(this.data.bookingTimeStart.split(':')[0]) || 0;
    o2.endHours = [];
    let shs = this.data.startHours;
    for (let i2 = 0; i2 < shs.length; i2++) {
      if (shs[i2].value >= (sh2 >= 0 ? sh2 : 0))
        o2.endHours.push({ label: shs[i2].label, value: shs[i2].value });
    }
    this.setData(o2);
    return true;
  },

  /** Auto-set end time from current start using smart logic. */
  _autoSetEnd() {
    let startMin = timeToMin(this.data.bookingTimeStart);
    let dayData = this.data._dayData;
    if (!dayData || startMin < 0) return;
    let blockedMerged = buildBlockedIntervals(dayData);
    let openMerged = mergeIntervals(slotsToIntervals(dayData.openSlots || []));
    let endMin = findSmartEnd(startMin, openMerged, blockedMerged);
    if (endMin <= startMin) return;
    let endTime = minToTime(endMin);
    let w = this.data._timelineWidth;
    // Consolidate into one setData
    let o = { bookingTimeEnd: endTime, timeEndInput: endTime };
    if (w) {
      o.endHandleX = Math.round(endMin / TOTAL_MIN * w);
      o.startHandleX = Math.round(startMin / TOTAL_MIN * w);
    }
    // Timeline selection
    let dur = endMin - startMin;
    let dh = Math.floor(dur / 60), dm = dur % 60;
    o._durationText = dh > 0 ? (dh + localeCopy.copy_7bbe7387fa + (dm > 0 ? dm + localeCopy.copy_9feed17479 : '')) : (dm + localeCopy.copy_9feed17479);
    o._activeDuration = dur;
    o.timelineSelection = { left: (startMin / TOTAL_MIN * 100).toFixed(2), width: (dur / TOTAL_MIN * 100).toFixed(2) };
    // Chip highlights for end
    let sh = parseInt(this.data.bookingTimeStart.split(':')[0]) || 0;
    let eh = parseInt(endTime.split(':')[0]) || 0;
    let emin = parseInt(endTime.split(':')[1]) || 0;
    o._endHourVal = eh;
    o.endMinIdx = MINUTE_OPTS.indexOf(emin - (emin % 10));
    o.endHours = [];
    let shours = this.data.startHours;
    for (let i = 0; i < shours.length; i++) {
      if (shours[i].value >= (sh >= 0 ? sh : 0))
        o.endHours.push({ label: shours[i].label, value: shours[i].value });
    }
    this.setData(o);
  },

  // ═══════════════════ Timeline dimension & rendering ═══════════════════

  _queryTimelineWidth(retries) {
    if (this._isPageVisible === false || !this.data.bookingVisible || !this.data.timelineBlocks.length) return;
    if (this._timelineRetry) clearTimeout(this._timelineRetry);
    this._timelineRetry = null;
    const measure = {};
    this._timelineMeasure = measure;
    wx.createSelectorQuery().select('.timeline-drag-container').boundingClientRect().exec(rects => {
      if (this._timelineMeasure !== measure || !this.data.bookingVisible || !this.data.timelineBlocks.length) return;
      const width = rects && rects[0] && rects[0].width;
      if (width > 0) {
        const start = timeToMin(this.data.bookingTimeStart || this.data.timeStartInput);
        const end = timeToMin(this.data.bookingTimeEnd);
        this.setData({
          _timelineWidth: width,
          startHandleX: Math.round(start / TOTAL_MIN * width),
          endHandleX: Math.round((end || start) / TOTAL_MIN * width)
        });
      } else if ((retries || 0) < 8) {
        this._timelineRetry = setTimeout(() => this._queryTimelineWidth((retries || 0) + 1), 150);
      }
    });
  },

  _minToPx(min) {
    let w = this.data._timelineWidth;
    return w ? Math.round(min / TOTAL_MIN * w) : 0;
  },
  _pxToMin(px) {
    let w = this.data._timelineWidth;
    return w ? Math.round(px / w * TOTAL_MIN) : 0;
  },

  _updateHandlePositions() {
    let sm = timeToMin(this.data.bookingTimeStart || this.data.timeStartInput);
    let em = timeToMin(this.data.bookingTimeEnd);
    this.setData({
      startHandleX: this._minToPx(sm),
      endHandleX: this._minToPx(em || sm)
    });
  },

  _updateTimelineRange() {
    let st = this.data.bookingTimeStart, et = this.data.bookingTimeEnd;
    if (!st || !et) {
      this.setData({ timelineSelection: null, _durationText: '', _activeDuration: 0 });
      return;
    }
    let sm = timeToMin(st), em = timeToMin(et);
    if (em <= sm) { this.setData({ timelineSelection: null, _durationText: '', _activeDuration: 0 }); return; }
    let dur = em - sm;
    let h = Math.floor(dur / 60), m = dur % 60;
    let durText = h > 0 ? (h + localeCopy.copy_7bbe7387fa + (m > 0 ? m + localeCopy.copy_9feed17479 : '')) : (m + localeCopy.copy_9feed17479);
    this.setData({
      timelineSelection: { left: (sm / TOTAL_MIN * 100).toFixed(2), width: ((em - sm) / TOTAL_MIN * 100).toFixed(2) },
      _durationText: durText, _activeDuration: dur
    });
  },

  _updateChipState() {
    let st = this.data.bookingTimeStart, et = this.data.bookingTimeEnd;
    let sh = st ? parseInt(st.split(':')[0]) : -1;
    let sm = st ? parseInt(st.split(':')[1]) : -1;
    let smIdx = MINUTE_OPTS.indexOf(sm);
    let eh = et ? parseInt(et.split(':')[0]) : -1;
    let em = et ? parseInt(et.split(':')[1]) : -1;
    let emIdx = MINUTE_OPTS.indexOf(em);
    let endHours = [];
    let startHours = this.data.startHours;
    for (let i = 0; i < startHours.length; i++) {
      if (startHours[i].value >= (sh >= 0 ? sh : 0)) {
        endHours.push({ label: startHours[i].label, value: startHours[i].value });
      }
    }
    this.setData({
      startMinIdx: smIdx, _startHourVal: sh,
      endHours: endHours, endMinIdx: emIdx, _endHourVal: eh
    });
  },

  // ═══════════════════ Chip selectors ═══════════════════

  // ═══════════════════ Drag handlers ═══════════════════

  // ═══════════════════ Touch / drag ═══════════════════

  onHandleTouchStart(e) {
    if (this._isPageVisible === false || !this.data.bookingVisible || this.data.bookingScheduleLoading || this._bookingSaveRequest) return;
    this._dragHandle = e.currentTarget.dataset.handle;
    this._dragStartX = e.touches[0].clientX;
    this._dragStartPx = this.data[this._dragHandle === 'start' ? 'startHandleX' : 'endHandleX'];
    this._preStart = this.data.bookingTimeStart;
    this._preStartInput = this.data.timeStartInput;
    this._preEnd = this.data.bookingTimeEnd;
  },

  /** Spiral-search for the nearest valid minute. */
  _snapToFree(min, isStart, m) {
    if (this._isMinValid(min, isStart, m)) return min;
    for (let d = SNAP; d < TOTAL_MIN; d += SNAP) {
      let a = snapMin(Math.max(0, min + d));
      let b = snapMin(Math.max(0, min - d));
      if (isStart) {
        if (this._isMinValid(a, true, m)) return a;
        if (this._isMinValid(b, true, m)) return b;
      } else {
        if (this._isMinValid(b, false, m)) return b;
        if (this._isMinValid(a, false, m)) return a;
      }
    }
    return min;
  },

  _isMinValid(min, isStart, m) {
    if (min < 0 || min > LAST_BOOKING_MINUTE) return false;
    const bookingWindow = this._getVenueBookingWindow(this.data.bookingVenueId);
    if (isStart) return this._isScheduleStartAllowed(this.data._dayData, this.data.bookingStartDate, min, bookingWindow);
    const startMin = timeToMin(this.data.bookingTimeStart);
    if (!this.data.bookingTimeStart || min <= startMin) return false;
    if (findBlockedOverlap(startMin, min, m.blockedMerged)) return false;
    return findOpenGap(startMin, min, m.openMerged) < 0;
  },

  onHandleTouchMove(e) {
    if (!this._dragHandle) return;
    let w = this.data._timelineWidth;
    if (!w) return;

    let dx = e.touches[0].clientX - this._dragStartX;
    let px = Math.max(0, Math.min(w, this._dragStartPx + dx));
    let rawMin = Math.min(LAST_BOOKING_MINUTE, snapMin(Math.round(px / w * TOTAL_MIN)));

    let isStart = this._dragHandle === 'start';
    let merged = this._getMergedIntervals();
    if (!merged) return;
    let candidateMin = rawMin;
    if (!this._isMinValid(candidateMin, isStart, merged)) return;

    let sm, st, em, et;
    if (isStart) {
      sm = candidateMin;
      st = minToTime(sm);
      // If start reached/passed end, auto-extend end to start + 1hr
      let curEnd2 = timeToMin(this.data.bookingTimeEnd);
      if (curEnd2 && sm >= curEnd2) {
        em = findSmartEnd(sm, merged.openMerged, merged.blockedMerged);
        if (em <= sm) return;
        et = minToTime(em);
      } else {
        em = curEnd2;
        et = this.data.bookingTimeEnd;
      }
    } else {
      let curStart = timeToMin(this.data.bookingTimeStart);
      em = candidateMin;
      et = minToTime(em);
      sm = curStart;
      st = this.data.bookingTimeStart;
    }

    // Build setData
    let upd = {};
    if (isStart) {
      upd.startHandleX = Math.round(sm / TOTAL_MIN * w);
      upd.bookingTimeStart = st;
      upd.timeStartInput = st;
      if (et) {
        upd.endHandleX = Math.round(em / TOTAL_MIN * w);
        upd.bookingTimeEnd = et;
        upd.timeEndInput = et;
      }
    } else {
      upd.endHandleX = Math.round(em / TOTAL_MIN * w);
      upd.bookingTimeEnd = et;
      upd.timeEndInput = et;
    }

    // Timeline selection
    if (sm < em) {
      let dur = em - sm;
      let dh = Math.floor(dur / 60), dm = dur % 60;
      upd._durationText = dh > 0 ? (dh + localeCopy.copy_7bbe7387fa + (dm > 0 ? dm + localeCopy.copy_9feed17479 : '')) : (dm + localeCopy.copy_9feed17479);
      upd._activeDuration = dur;
      upd.timelineSelection = {
        left: (sm / TOTAL_MIN * 100).toFixed(2),
        width: ((em - sm) / TOTAL_MIN * 100).toFixed(2)
      };
    }

    // Chip state
    let sh = st ? parseInt(st.split(':')[0]) : -1;
    let smin = st ? parseInt(st.split(':')[1]) : -1;
    let smIdx = MINUTE_OPTS.indexOf(smin);
    let eh2 = et ? parseInt(et.split(':')[0]) : -1;
    let emin = et ? parseInt(et.split(':')[1]) : -1;
    let emIdx = MINUTE_OPTS.indexOf(emin);
    let endHours = [];
    let startHours = this.data.startHours;
    for (let i = 0; i < startHours.length; i++) {
      if (startHours[i].value >= (sh >= 0 ? sh : 0)) {
        endHours.push({ label: startHours[i].value, value: startHours[i].value });
      }
    }
    upd.startMinIdx = smIdx;
    upd._startHourVal = sh;
    upd.endHours = endHours;
    upd.endMinIdx = emIdx;
    upd._endHourVal = eh2;

    // ══ Frame throttling via wx.nextTick ══
    // Store latest computed values; only schedule one nextTick per frame
    this._pendingSetData = upd;
    if (!this._rafPending) {
      this._rafPending = true;
      let self = this;
      wx.nextTick(function () {
        self._rafPending = false;
        if (self._pendingSetData) {
          let final = self._pendingSetData;
          self._pendingSetData = null;
          self.setData(final);
        }
      });
    }
  },

  onHandleTouchEnd() {
    if (!this._dragHandle) return;
    let h = this._dragHandle;
    let ps = this._preStart;
    let pe = this._preEnd;
    this._dragHandle = null;

    if (h === 'start') {
      if (!this._setStartTime(this.data.bookingTimeStart, {silent: true})) {
        // Validation failed: restore pre-drag values
        this.setData({
          bookingTimeStart: ps || '', timeStartInput: ps || this._preStartInput || '',
          bookingTimeEnd: pe || '', timeEndInput: pe || ''
        });
        this._updateChipState();
        this._updateHandlePositions();
        this._updateTimelineRange();
      }
      // On success, _setStartTime already updated range/handles/chips
    } else {
      if (!this._setEndTime(this.data.bookingTimeEnd, {silent: true})) {
        // Validation failed: restore pre-drag values
        this.setData({
          bookingTimeEnd: pe || '', timeEndInput: pe || ''
        });
        this._updateChipState();
        this._updateHandlePositions();
        this._updateTimelineRange();
      }
      // On success, _setEndTime already updated range/handles/chips
    }
  },

  // ═══════════════════ Date / time auto-correct ═══════════════════

  /** Search within 30 days for the nearest date with open slots. */
  async _findNearestAvailableDate() {
    const today = getSystemDate();
    for (let i = 0; i < 30; i++) {
      const ds = addDateDays(today, i);
      try {
        let res = await callFunction({ name: 'getVenueSchedule', data: { venueId: this.data.bookingVenueId, dateFrom: ds, dateTo: ds } });
        if (res.status === 'success') {
          let dayData = (res.dailySchedules || [])[0];
          if (dayData && dayData.openSlots && dayData.openSlots.length) {
            return { date: ds, dayData: dayData };
          }
        }
      } catch (_) {}
    }
    return null;
  },

  // ═══════════════════ Text input ═══════════════════

  async onStartDateChange(e) {
    if (!this.data.bookingVisible || this._bookingSaveRequest) return;
    let d = e.detail.value;
    const today = getSystemDate();
    const previousDate = this.data.bookingStartDate;
    if (d < today) {
      showShortToast(localeCopy.copy_902c3411f2);
      if (previousDate) this.setData({ bookingStartDate: previousDate, bookingStartDateDisplay: previousDate });
      return;
    }
    await this._loadScheduleForDate(d, null, { rejectInvalidDate: true, resetSelection: true, previousDate: previousDate });
  },

  // ═══════════════════ Custom time keyboard ═══════════════════

  /** Open keyboard for a time field. e.currentTarget.dataset.target = 'startHour'|'startMin'|'endHour'|'endMin' */
  onKbOpen(e) {
    if (!this.data.bookingVisible || this.data.firstApproverPickerVisible || this._bookingSaveRequest) return;
    orgSession.beginRequest(this, 'firstVenueCandidates');
    let target = e.currentTarget.dataset.target;
    let isStart = target.indexOf('start') === 0;
    let curTime = isStart ? this.data.bookingTimeStart || this.data.timeStartInput : this.data.bookingTimeEnd;
    let h = '', m = '';
    if (curTime) { let p = curTime.split(':'); h = p[0]; m = p[1]; }
    let field = target.indexOf('Hour') >= 0 ? 'hour' : 'min';
    this.setData({
      firstApproverLoading: false, _kbVisible: true, _kbTarget: target, _kbField: field,
      _kbHourVal: h, _kbMinVal: m, _kbSelected: true
    });
    this._computeGrayKeys();
  },

  /** Close keyboard (submit on close). */
  onKbClose() {
    if (this.data._kbVisible) this._commitKb();
    this.setData({ _kbVisible: false });
  },

  /** Numpad key press. */
  onKbKey(e) {
    let key = e.currentTarget.dataset.key;
    if (key === ':') { this._onKbColon(); return; }
    if (this.data._kbGray[key]) return; // grayed out
    let field = this.data._kbField;
    let val = field === 'hour' ? this.data._kbHourVal : this.data._kbMinVal;
    // If selected (全选态), clear → replace with new key
    if (this.data._kbSelected) {
      val = key;
      let upd2 = field === 'hour' ? { _kbHourVal: val, _kbSelected: false } : { _kbMinVal: val, _kbSelected: false };
      this.setData(upd2);
      this._computeGrayKeys();
      return;
    }
    if (val.length >= 2) return; // max 2 digits
    val = val + key;
    let upd = field === 'hour' ? { _kbHourVal: val } : { _kbMinVal: val };
    this.setData(upd);
    // Auto-switch: 2-digit hour → jump to minute (with select-all)
    if (field === 'hour' && val.length === 2) {
      this.data._kbField = 'min';
      this.data._kbSelected = true;
      this._computeGrayKeys('min', true);
      return;
    }
    this._computeGrayKeys();
  },

  /** Colon key: switch hour→min, pad single-digit hour. */
  _onKbColon() {
    if (this.data._kbField === 'hour') {
      let h = this.data._kbHourVal;
      if (h.length === 1) h = '0' + h;
      if (h !== this.data._kbHourVal) this.data._kbHourVal = h;
      this.data._kbField = 'min';
      this.data._kbSelected = true;
      this._computeGrayKeys();
    }
    // In minute field, colon does nothing
  },

  /** Backspace key. */
  onKbBackspace() {
    // If selected (全选态), first backspace just deselects — keeps content
    if (this.data._kbSelected) {
      this._computeGrayKeys(null, false);
      return;
    }
    let field = this.data._kbField;
    let val = field === 'hour' ? this.data._kbHourVal : this.data._kbMinVal;
    if (!val) return;
    val = val.slice(0, -1);
    let upd = field === 'hour' ? { _kbHourVal: val } : { _kbMinVal: val };
    this.setData(upd);
    this._computeGrayKeys();
  },

  /** Switch active field (tap hour/min display box in keyboard).
   *  Same field → toggle select-all. Different field → switch + select-all. */
  onKbSwitchField(e) {
    let f = e.currentTarget.dataset.field; // 'hour' | 'min'
    if (f === this.data._kbField) {
      // Toggle select-all on same field
      this._computeGrayKeys(null, !this.data._kbSelected);
      return;
    }
    // Switch to new field with select-all
    this._computeGrayKeys(f, true);
  },

  /** Confirm: validate, call _setStartTime/_setEndTime, close. */
  onKbConfirm() {
    this._commitKb();
    this.setData({ _kbVisible: false });
  },

  /** Commit current keyboard value to the target time field. */
  _commitKb() {
    let target = this.data._kbTarget;
    if (!target) return;
    let h = this.data._kbHourVal, m = this.data._kbMinVal;
    // Pad to valid HH:MM
    if (!h) h = '00';
    if (h.length === 1) h = '0' + h;
    if (!m) m = '00';
    if (m.length === 1) m = '0' + m;
    let timeStr = h + ':' + m;
    if (target.indexOf('start') === 0) {
      if (this.data.bookingTimeIssue && timeStr === this.data.timeStartInput) return;
      this._setStartTime(timeStr);
    } else {
      this._setEndTime(timeStr);
    }
  },

  /** Load keyboard values from current booking data. */
  _loadKbFromCurrent() {
    let target = this.data._kbTarget;
    let isStart = target && target.indexOf('start') === 0;
    let curTime = isStart ? this.data.bookingTimeStart : this.data.bookingTimeEnd;
    let h = '', m = '';
    if (curTime) { let p = curTime.split(':'); h = p[0]; m = p[1]; }
    this.setData({ _kbHourVal: h, _kbMinVal: m });
    this._computeGrayKeys();
  },

  /** Compute which numpad keys should be grayed out.
   *  @param {string=} fieldOverride — if provided, use this instead of data._kbField (avoids extra setData)
   *  @param {boolean=} kbSelected — if provided, overrides _kbSelected for this computation */
  _computeGrayKeys(fieldOverride, kbSelected) {
    let target = this.data._kbTarget;
    let field = fieldOverride || this.data._kbField;
    let hVal = this.data._kbHourVal;
    let mVal = this.data._kbMinVal;
    // When "selected" (全选态), treat active field as empty for gray — any key will replace content
    let sel = kbSelected !== undefined ? kbSelected : (fieldOverride ? true : this.data._kbSelected);
    if (sel) {
      if (field === 'hour') hVal = '';
      else mVal = '';
    }
    let curVal = field === 'hour' ? hVal : mVal;
    let maxVal = field === 'hour' ? 23 : 59;
    let gray = {};

    // ── Structural: digit limit ──
    if (curVal.length >= 2) {
      for (let d = 0; d <= 9; d++) gray[d] = true;
    } else if (curVal.length === 1) {
      let prefix = parseInt(curVal);
      for (let d2 = 0; d2 <= 9; d2++) {
        if (prefix * 10 + d2 > maxVal) gray[d2] = true;
      }
    }

    // ── Semantic: deep validation ──
    if (target && target.indexOf('start') === 0) {
      this._applyStartSemanticGray(gray, field, hVal, mVal);
    } else if (target && target.indexOf('end') === 0) {
      this._applyEndSemanticGray(gray, field, hVal, mVal);
    }

    let upd = { _kbGray: gray, _kbField: field, _kbSelected: sel };
    this.setData(upd);
  },

  // 首位既可以直接表示 9 点，也可以继续输入 09、19、23 等两位小时。
  _grayUnavailableHours(gray, prefix, valid) {
    if (prefix.length >= 2) return;
    for (let digit = 0; digit <= 9; digit++) {
      if (gray[digit] || valid(Number(prefix + digit))) continue;
      let found = false;
      if (!prefix && digit < 3) {
        for (let hour = digit * 10; hour <= Math.min(23, digit * 10 + 9); hour++) {
          if (valid(hour)) { found = true; break; }
        }
      }
      if (!found) gray[digit] = true;
    }
  },

  _applyStartSemanticGray(gray, field, hVal, mVal) {
    const ranges = this._getMergedIntervals();
    if (!ranges) return;
    const date = this.data.bookingStartDate;
    const window = this._getVenueBookingWindow(this.data.bookingVenueId);
    if (field === 'min') {
      const hour = Number(hVal || 0);
      this._grayUnavailableMinutes(gray, mVal, minute =>
        this._isScheduleStartAllowed(this.data._dayData, date, hour * 60 + minute, window));
      return;
    }
    // 只查每个小时和开放区间相交后的第一个空闲分钟，避免逐分钟反复解析日期。
    const bounds = bookingStartBounds(date, window);
    this._grayUnavailableHours(gray, hVal, hour => {
      for (const slot of ranges.openMerged) {
        let first = Math.max(hour * 60, slot.start, bounds.start);
        const until = Math.min(hour * 60 + 60, slot.end, bounds.end);
        if (first >= until) continue;
        for (const block of ranges.blockedMerged) {
          if (block.start > first) break;
          if (block.end > first) first = block.end;
        }
        if (first < until) return true;
      }
      return false;
    });
  },

  _applyEndSemanticGray(gray, field, hVal, mVal) {
    const ranges = this._getMergedIntervals();
    if (!ranges || !this.data.bookingTimeStart) return;
    const start = timeToMin(this.data.bookingTimeStart);
    const valid = end => this._isMinValid(end, false, ranges);
    if (field === 'hour') {
      this._grayUnavailableHours(gray, hVal, hour => {
        const first = Math.max(start + 1, hour * 60);
        return first < hour * 60 + 60 && valid(first);
      });
    } else {
      this._grayUnavailableMinutes(gray, mVal, minute => valid(Number(hVal || 0) * 60 + minute));
    }
  },

  // 首键既可以单独确认（如 4 分），也可能是十位（如 45 分）。
  _grayUnavailableMinutes(gray, prefix, isValid) {
    if (prefix.length >= 2) return;
    for (let digit = 0; digit < 10; digit++) {
      if (gray[digit] || isValid(Number(prefix + digit))) continue;
      let hasSuffix = false;
      if (!prefix && digit < 6) {
        for (let suffix = 0; suffix < 10; suffix++) {
          if (isValid(digit * 10 + suffix)) { hasSuffix = true; break; }
        }
      }
      if (!hasSuffix) gray[digit] = true;
    }
  },

  // ═══════════════════ Duration chips ═══════════════════

  onDurationTap(e) {
    if (!this.data.bookingVisible || this._bookingSaveRequest) return;
    let minutes = parseInt(e.currentTarget.dataset.minutes);
    if (!minutes) return;
    if (!this.data.bookingTimeStart) { showShortToast(localeCopy.copy_560bd817fb); return; }
    let startMin = timeToMin(this.data.bookingTimeStart);
    const endMin = startMin + minutes;
    if (endMin > LAST_BOOKING_MINUTE) return showShortToast(localeCopy.copy_6491116806);
    let ok = this._setEndTime(minToTime(endMin));
    if (!ok) this.setData({ timeEndInput: this.data.bookingTimeEnd || '' });
    else this.setData({ timeEndInput: this.data.bookingTimeEnd });
  },

  // ═══════════════════ Form submit ═══════════════════

  onFieldInput(e) {
    if (this.data.bookingVisible && !this._bookingSaveRequest) this.setData({[e.currentTarget.dataset.field]:e.detail.value});
  },

  async submitBooking() {
    if (!this.data.bookingVisible || this._bookingSaveRequest || this.data._kbVisible || this.data.firstApproverPickerVisible ||
        this.data.bookingScheduleLoading || this.data.bookingFlowLoading || this.data.firstApproverLoading) return;
    if (this.data.bookingFlowFailed || this.data.bookingScheduleError) return showActionIssue('read');
    if (!this._guardBookingEligibility()) return;
    let _a = this.data, vid = _a.bookingVenueId, sd = _a.bookingStartDate,
        st = _a.bookingTimeStart, et = _a.bookingTimeEnd, title = _a.bookingTitle, desc = _a.bookingDesc, dd = _a._dayData;
    if (this.data.bookingTimeIssue) return showShortToast(this.data.bookingTimeIssue);
    if(!vid||!sd||!st||!et){showShortToast(localeCopy.copy_9dc5c7d79f);return;}
    if (!String(title || '').trim()) return showShortToast(localeCopy.copy_7db68605c6);
    if (dd && dd.date && dd.date !== sd) return showActionIssue('changed');
    if (this.data.allowUserSelectFlow && !this.data.selectedFlowId) { showShortToast(localeCopy.copy_29ea17e75c); return; }
    let ts = sd+'T'+st, te = sd+'T'+et;
    if(ts >= te) { showShortToast(localeCopy.copy_0b091cba77); return; }
    let err = this._validateRange(dd, sd, st, et);
    if(err) { showShortToast(err); return; }
    this._refreshBookingTime();
    if (!this.data.bookingTimeStart) return showShortToast(this.data.bookingTimeIssue);
    const request = orgSession.beginRequest(this, 'createVenueBooking');
    this._cancelTimelineWork();
    this._bookingSaveRequest = request;
    this.setData({ bookingSaving: true });
    try {
      let res = await callFunction({
        name: 'createVenueBooking',
        data: {
          venueId: vid, title: title, description: desc, timeStart: ts, timeEnd: te,
          flowId: this.data.selectedFlowId || '',
          firstApproverAssignmentIds: this.data.firstApproverAssignmentIds || []
        }
      });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if(res.status==='success'){
        showShortToast(submittedText, 'success');
        this._bookingFlowRequest = null;
        orgSession.beginRequest(this, 'firstVenueCandidates');
        this.setData({ bookingVisible: false, ...emptyBookingFlow() });
        this.loadPendingCount();
        if (this.data.activeTab === 'bookings') this.loadMyBookings();
        if (this.data.scheduleVisible) this.loadTimetable();
        this._emitVenueChanged('create', res.id);
      } else if (res.status === 'forbidden') {
        showWorkContextModal({
          content: res.message || localeCopy.noActiveAssignment,
          onConfirm: this.goWorkContextSwitch.bind(this)
        });
      } else showBookingFailure(res, localeCopy.copy_ccd4af477f);
    } catch(e) {
      if (orgSession.isRequestCurrent(this, request)) showBookingFailure(e, localeCopy.copy_ccd4af477f);
    } finally {
      if (this._bookingSaveRequest === request) {
        this._bookingSaveRequest = null;
        if (orgSession.isRequestCurrent(this, request)) {
          this.setData({ bookingSaving: false });
          if (this.data.bookingVisible) this._refreshBookingTime();
        } else if (this._isPageVisible && this.data.bookingVisible && orgSession.isCurrent(request.snapshot)) {
          this.setData({ bookingSaving: false });
          this._refreshBookingTime(true);
          showActionIssue('unknown');
        }
      }
    }
  },

  _validateRange(dayData, sd, st, et) {
    let openSlots = dayData ? (dayData.openSlots||[]) : [];
    let bookedSlots = dayData ? (dayData.bookedSlots||[]) : [];
    let activitySlots = dayData ? (dayData.activitySlots||[]) : [];
    let rs = timeToMin(st), re = timeToMin(et);
    if (re > LAST_BOOKING_MINUTE) return localeCopy.copy_6491116806;
    let mo = mergeIntervals(slotsToIntervals(openSlots));
    let gap = findOpenGap(rs, re, mo);
    if(gap >= 0) return localeCopy.venueClosedAt(minToTime(gap));
    let mb = mergeIntervals([].concat(slotsToIntervals(bookedSlots), slotsToIntervals(activitySlots)));
    let conflict = findBlockedOverlap(rs, re, mb);
    if(conflict) return localeCopy.occupiedRange(minToTime(conflict.start));
    return null;
  },

  // ═══════════════════ Bookings ═══════════════════

  onInsightChange(e) {
    if (this.data.activeTab !== 'bookings' || !this.data.myBookingsLoaded || this.data.myBookingsLoading || this.data.myBookingsError) return;
    this.setData({ insights: myBookingInsights(this.data.myBookings, e.detail.value) });
  },

  async loadMyBookings() {
    this._clearMyBookingTimer();
    const request = orgSession.beginRequest(this, 'venueMyBookings');
    this.setData({ myBookingsLoading: true, myBookingsError: '', myBookingsLoaded: false });
    try {
      if (this._bookingWrite) {
        await this._bookingWrite;
        if (!orgSession.isRequestCurrent(this, request)) return;
      }
      const res = await callFunction({ name: 'listMyVenueBookings', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res && (res.status === 'org_context_required' || res.status === 'request_cancelled')) return;
      if (!res || res.status !== 'success' || !validBookingRows(res.bookings)) return this._myBookingsFailure(res);
      const myBookings = res.bookings.map(prepareMyBooking);
      const patch = { myBookings, bookingBoard: myBookingBoard(myBookings), myBookingsLoaded: true, myBookingsLoading: false };
      patch.insights = myBookingInsights(myBookings, this.data.insights && this.data.insights.selection);
      if (this.data.activeTab === 'bookings' && this.data.bookingDetailVisible && this.data.bookingDetail) {
        patch.bookingDetail = myBookings.find(row => sameRecordId(row.id, this.data.bookingDetail.id)) || null;
        patch.bookingDetailVisible = !!patch.bookingDetail;
      }
      this.setData(patch);
      this._scheduleMyBookingRefresh();
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) this._myBookingsFailure(error);
    } finally {
      if (this.data.myBookingsLoading && orgSession.isRequestCurrent(this, request)) this.setData({ myBookingsLoading: false });
    }
  },

  _clearMyBookingTimer() {
    if (this._myBookingTimer) clearTimeout(this._myBookingTimer);
    this._myBookingTimer = null;
  },

  _scheduleMyBookingRefresh() {
    if (this._isPageVisible === false || this.data.activeTab !== 'bookings' || !this.data.myBookingsLoaded) return;
    const delay = nextBookingStatusDelay(this.data.myBookings);
    if (delay === null) return;
    this._myBookingTimer = setTimeout(() => {
      this._myBookingTimer = null;
      if (this._activeOrgSnapshot && !orgSession.isCurrent(this._activeOrgSnapshot)) return;
      const patch = myBookingStatusPatch(this.data.myBookings, 'myBookings', this.data.bookingDetailVisible && this.data.bookingDetail, this.data.insights);
      if (patch) this.setData(patch);
      this._scheduleMyBookingRefresh();
    }, delay);
  },

  _myBookingsFailure(error) {
    const message = getErrorText(error, localeCopy.copy_e52119b17e);
    const denied = isVenueAccessDenied(error);
    const patch = { myBookingsError: message || localeCopy.copy_e52119b17e, myBookingsLoaded: false, myBookingsLoading: false, bookingBoard: null, insights: null };
    if (denied) patch.myBookings = [];
    if (this.data.activeTab === 'bookings') Object.assign(patch, { bookingDetailVisible: false, bookingDetail: null });
    this.setData(patch);
    if (message && (!this.data.activeTab || this.data.activeTab === 'bookings')) {
      if (denied) showActionIssue('forbidden');
      else showActionIssue('read');
    }
  },

  _myBookingById(id) {
    if (this.data.myBookingsLoading || this.data.myBookingsError || this.data.myBookingsLoaded === false) return null;
    return this.data.myBookings.find(row => sameRecordId(row.id, id));
  },

  cancelMyBooking(e) {
    this._changeMyBooking(e.currentTarget.dataset.id, 'cancel');
  },

  endMyBooking(e) {
    this._changeMyBooking(e.currentTarget.dataset.id, 'end');
  },

  async _changeMyBooking(id, reason) {
    if (this._isPageVisible === false || this._myBookingAction || this._bookingWrite) return;
    const booking = this._myBookingById(id);
    if (!booking || (this._activeOrgSnapshot && !orgSession.isCurrent(this._activeOrgSnapshot))) return showActionIssue('changed');
    const cancel = reason === 'cancel';
    const allowed = cancel ? '_canCancel' : '_canEnd';
    const initial = prepareMyBooking(booking);
    if (!initial[allowed]) {
      if (cancel && initial.displayStatus === 'inUse') return showShortToast(localeCopy.copy_a22e0c994a);
      if (cancel && initial.displayStatus === 'completed') return showShortToast(localeCopy.copy_7d2ebd6d78);
      return showActionIssue('changed');
    }
    // 先占住确认入口。第二个确认即使取消，也不能让在途操作的回执失效。
    const request = orgSession.beginRequest(this, 'myVenueBookingAction');
    this._myBookingAction = request;
    const current = () => this._myBookingAction === request && orgSession.isRequestCurrent(this, request);
    try {
      const answer = await appToast.showModal(cancel ? {
        title: localeCopy.copy_059dd7bc2c, content: localeCopy.copy_ff9e9017e0,
        cancelText: localeCopy.keepBooking, confirmText: localeCopy.copy_059dd7bc2c
      } : {
        title: localeCopy.copy_1df9bf856e, content: localeCopy.copy_e7c53f5f68
      });
      if (!answer.confirm || !current()) return;
      if (this._myBookingById(id) !== booking || !prepareMyBooking(booking)[allowed]) return showActionIssue('changed');
      this.setData({ myBookingActionPending: true });
      const result = await trackBookingWrite(this, cancel
        ? callFunction({ name: 'cancelVenueBooking', data: { id } })
        : callFunction({ name: 'endVenueBooking', data: { id } }));
      if (!current()) return;
      if (!result || result.status !== 'success') throw result;
      const refresh = this.loadMyBookings();
      this.loadPendingCount();
      this._emitVenueChanged(reason, id);
      await refresh;
    } catch (error) {
      if (!current() || (error && error.silent)) return;
      showBookingFailure(error, cancel ? localeCopy.copy_301f0250ef : localeCopy.copy_0531ed9e78);
      const status = error && (error.code || error.status);
      if (!status || ['error', 'unrecognized_response', 'request_in_progress', 'invalid_state'].includes(status)) {
        await this.loadMyBookings();
      }
    } finally {
      if (this._myBookingAction === request) {
        this._myBookingAction = null;
        if (this.data.myBookingActionPending) this.setData({ myBookingActionPending: false });
      }
    }
  },

  // ═══════════════ Approvals tab ═══════════════

  _buildPendingSignature(pending) {
    return (pending || []).map(function(item) {
      return [
        item.id, item.status, item.approvalCurrentStep,
        item.approvalTotalSteps, item.currentStepName, item.currentFlowId,
        item.canProcessInCurrentContext === true ? '1' : '0',
        item.candidateMissing === true ? '1' : '0',
        (item.flowSummary || []).map(function(flow) {
          return [flow.flowId, flow.stepIndex, flow.active ? 1 : 0, flow.completed ? 1 : 0,
            flow.superseded ? 1 : 0, Object.keys(flow.designated || {}).join(',')].join(',');
        }).join(';'),
        item.createdAt
      ].join(':');
    }).sort().join('|');
  },

  _formatTime() {
    return formatSystemClock(Date.now(), true);
  },

  _pendingReadFailure(error, polling) {
    const denied = isVenueAccessDenied(error);
    if (polling && !denied) return;
    const message = getErrorText(error, pendingCopy.copy_e52119b17e);
    const patch = { pendingLoadFailed: true, pendingErrorText: message };
    if (this.data.activeTab === 'approvals' && !polling) patch.loading = false;
    if (denied) {
      orgSession.beginRequest(this, 'pendingVenueCandidates');
      orgSession.beginRequest(this, 'pendingVenueSubmit');
      orgSession.beginRequest(this, 'venuePendingCount');
      Object.assign(patch, {
        pending: [], pendingLoaded: false, pendingApprovalCount: 0, lastPendingCount: 0, lastPendingSignature: '', lastUpdateTime: '',
        ...closedApproval()
      });
    }
    const notify = this.data.activeTab === 'approvals' && (!polling || this.data.approvalVisible);
    this.setData(patch);
    if (message && notify) showShortToast(message);
  },

  loadPendingData() {
    return this._readPending(false);
  },

  async _readPending(polling) {
    if (this._isPageVisible === false || this.data.approvalSubmitting) return;
    orgSession.beginRequest(this, 'venuePendingCount');
    const request = orgSession.beginRequest(this, 'venuePendingApprovals');
    if (this.data.activeTab === 'approvals' && !polling) this.setData({ loading: true, pendingLoadFailed: false, pendingErrorText: '' });
    try {
      const res = await callFunction({ name: 'listPendingVenueApprovals', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res.status === 'success' && Array.isArray(res.pending)) {
        const signature = this._buildPendingSignature(res.pending);
        const viewing = this.data.approvalVisible && !this.data.approvalAction;
        if (polling && !viewing && !this.data.pendingLoadFailed && this.data.pendingLoaded
          && signature === this.data.lastPendingSignature && res.pending.length === this.data.pendingApprovalCount) {
          this.setData({ lastUpdateTime: this._formatTime() });
          return;
        }
        const pending = res.pending.map(function(rawItem) {
          const item = decoratePendingBooking(rawItem);
          if (item.approvalTotalSteps > 0) {
            item._approvalPercent = Math.round(item.approvalCurrentStep / item.approvalTotalSteps * 100);
          } else {
            item._approvalPercent = 0;
          }
          item._flowTimeline = buildFlowTimeline({
            totalSteps: item.approvalTotalSteps,
            currentStep: item.approvalCurrentStep,
            isApproved: item.approvalCurrentStep >= item.approvalTotalSteps,
            isRejected: false,
            rejectStep: -1,
            flowId: item.currentFlowId,
            flowSteps: item.flowSteps || [],
            snapshots: item.snapshots || []
          });
          return item;
        });
        const patch = {
          ...(this.data.activeTab === 'approvals' ? { loading: false } : {}),
          pending: pending,
          pendingErrorText: '',
          pendingLoadFailed: false,
          pendingLoaded: true,
          ...this._pendingCountPatch(pending.length),
          lastPendingCount: pending.length,
          lastPendingSignature: signature,
          lastUpdateTime: this._formatTime()
        };
        const target = this.data.approvalTarget;
        // 只读详情允许查看其他岗位的待办，不能把不可办理误判为已撤回。
        const latest = viewing && target && pending.find(item => sameRecordId(item.id, target.id));
        const outdated = this.data.approvalVisible && (viewing
          ? !latest || (latest.status && latest.status !== 'pending')
          : venueApprovalOutdated(target, pending));
        if (outdated) {
          orgSession.beginRequest(this, 'pendingVenueCandidates');
          Object.assign(patch, closedApproval());
        } else if (viewing) {
          patch.approvalTarget = latest;
        }
        this.setData(patch);
        if (outdated) showShortToast(directApprovalCopy.directApproveChanged);
      } else this._pendingReadFailure(res, polling);
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this._pendingReadFailure(e, polling);
    }
  },

  async checkForUpdates() {
    if (!this._isPageVisible || this.data.activeTab !== 'approvals' || this.data.loading || this.data.approvalSubmitting) return;
    return this._readPending(true);
  },

  startPolling() {
    this.stopPolling();
    let that = this;
    this._pollTimer = setInterval(function() {
      if (that._isPageVisible) that.checkForUpdates();
    }, 30000);
  },

  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  _clearApprovalSyncTimer() {
    if (!this._approvalSyncTimer) return;
    clearTimeout(this._approvalSyncTimer);
    this._approvalSyncTimer = null;
  },

  _scheduleApprovalSync() {
    this._clearApprovalSyncTimer();
    const request = orgSession.beginRequest(this, 'venueApprovalSyncDelay');
    this._approvalSyncTimer = setTimeout(() => {
      this._approvalSyncTimer = null;
      if (!this._isPageVisible || !orgSession.isRequestCurrent(this, request)) return;
      this.loadPendingData();
    }, 2000);
  },

  onPullDownRefresh() {
    let that = this;
    if (this.data.activeTab === 'approvals') {
      this.loadPendingData().then(function() { wx.stopPullDownRefresh(); });
    } else {
      wx.stopPullDownRefresh();
    }
  },

  // ── Approval actions ──

  openApprove(e) {
    if (this._isPageVisible === false || this.data.approvalSubmitting || this.data.loading || this.data.pendingLoadFailed || !this.data.pendingLoaded) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return sameRecordId(p.id, id); });
    if (!item) return;
    if (!this._guardApprovalContext(item)) return;
    const flow = (item.flowSummary || []).find(function(current) {
      return current.flowId === item.currentFlowId;
    });
    const canDesignateNext = flow
      && flow.allowDesignateNext
      && Number(flow.stepIndex) + 1 < Number(flow.totalSteps);
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({
      approvalVisible: true, approvalTarget: item, approvalAction: 'approve', approvalComment: '',
      ...emptyNextApprovers(), canDesignateNext: Boolean(canDesignateNext)
    });
  },

  openReject(e) {
    if (this._isPageVisible === false || this.data.approvalSubmitting || this.data.loading || this.data.pendingLoadFailed || !this.data.pendingLoaded) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return sameRecordId(p.id, id); });
    if (!item) return;
    if (!this._guardApprovalContext(item)) return;
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({ ...emptyNextApprovers(), approvalVisible: true, approvalTarget: item, approvalAction: 'reject', approvalComment: '' });
  },

  closeApproval() {
    if (this.data.approvalSubmitting) return;
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    orgSession.beginRequest(this, 'pendingVenueSubmit');
    this.setData(closedApproval());
  },

  onApprovalCommentInput(e) {
    if (this._isPageVisible === false || !this.data.approvalVisible || !this.data.approvalAction || this.data.approvalSubmitting) return;
    this.setData({ approvalComment: e.detail.value });
  },

  async openNextApproverPicker() {
    const target = this.data.approvalTarget;
    if (this._isPageVisible === false || !this.data.approvalVisible || this.data.approvalAction !== 'approve'
      || this.data.approvalSubmitting || this.data.nextApproverLoading || this.data.nextApproverPickerVisible
      || this.data.pendingLoadFailed || !this.data.pendingLoaded || this.data.loading) return;
    if (!target || !this.data.canDesignateNext) return showActionIssue('changed');
    const request = orgSession.beginRequest(this, 'pendingVenueCandidates');
    const current = () => this._isPageVisible !== false && orgSession.isRequestCurrent(this, request)
      && this.data.approvalTarget === target && this.data.approvalVisible && !this.data.approvalSubmitting;
    this.setData({ nextApproverLoading: true });
    try {
      const res = await callFunction({
        name: 'listVenueApproverCandidates',
        data: { bookingId: target.id, flowId: target.currentFlowId }
      });
      if (!current()) return;
      if (res.status === 'success' && Array.isArray(res.candidates)) {
        this.setData({
          nextApproverLoading: false,
          nextApproverPickerVisible: true,
          nextApproverCandidates: decorateApproverCandidates(res.candidates)
        });
      } else showShortToast(localeCopy.copy_e58fa637eb);
    } catch (e) {
      if (current()) showShortToast(getErrorText(e, localeCopy.copy_e58fa637eb));
    } finally {
      if (current() && this.data.nextApproverLoading) this.setData({ nextApproverLoading: false });
    }
  },

  closeNextApproverPicker() {
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    this.setData({ nextApproverLoading: false, nextApproverPickerVisible: false, nextApproverCandidates: [] });
  },

  confirmNextApprovers(e) {
    if (this._isPageVisible === false || !this.data.nextApproverPickerVisible || !this.data.approvalVisible
      || this.data.approvalAction !== 'approve' || this.data.approvalSubmitting) return;
    if (!this.data.approvalTarget || !this.data.canDesignateNext) {
      this.closeNextApproverPicker();
      return showActionIssue('changed');
    }
    orgSession.beginRequest(this, 'pendingVenueCandidates');
    const detail = e.detail || {};
    const items = Array.isArray(detail.items) ? detail.items : [];
    this.setData({
      nextApproverAssignmentIds: Array.isArray(detail.keys) ? detail.keys : [],
      nextApproverSelections: items,
      nextApproverRows: approvalPersonRows(items),
      nextApproverPickerVisible: false, nextApproverCandidates: []
    });
  },

  async submitApproval() {
    if (this._isPageVisible === false || this.data.approvalSubmitting || this.data.loading || this.data.pendingLoadFailed
      || !this.data.pendingLoaded || this.data.nextApproverLoading || this.data.nextApproverPickerVisible) return;
    const { approvalTarget: target, approvalAction: action, approvalComment: comment } = this.data;
    if (!target || !action) {
      if (this.data.approvalVisible) showActionIssue('changed');
      return;
    }
    if (!this._guardApprovalContext(target)) return;

    const operation = venueApprovalRequest(target, action, comment);
    if (action === 'approve') operation.data.nextApproverAssignmentIds = this.data.nextApproverAssignmentIds || [];

    orgSession.beginRequest(this, 'venuePendingApprovals');
    const request = orgSession.beginRequest(this, 'pendingVenueSubmit');
    const current = () => this._isPageVisible !== false && orgSession.isRequestCurrent(this, request)
      && this.data.approvalTarget === target && this.data.approvalAction === action;
    this.setData({ approvalSubmitting: true });
    try {
      const res = await callFunction(operation);
      if (!current()) return;
      if (venueApprovalChanged(res, action)) {
        this.setData(closedApproval());
        showShortToast(directApprovalCopy.directApproveChanged);
        return this.loadPendingData();
      }
      if (res.status === 'success') {
        if (operation.name === 'approveVenueBookingStep') showShortToast(pendingCopy.stepApproved, 'success');
        const pending = this.data.pending.filter(item => !sameRecordId(item.id, target.id));
        this.setData({
          ...closedApproval(), pending,
          pendingApprovalCount: pending.length,
          lastPendingCount: pending.length,
          lastPendingSignature: this._buildPendingSignature(pending),
          lastUpdateTime: this._formatTime()
        });
        this._emitVenueChanged(action, target.id);
        await this.loadPendingData();
      } else if (res.status === 'forbidden') {
        showWorkContextModal({
          content: localeCopy.requiredContextGeneric,
          onConfirm: () => { if (current()) this.goWorkContextSwitch(); }
        });
      } else {
        showShortToast(getErrorText(res, localeCopy.copy_0531ed9e78));
      }
    } catch (e) {
      if (current()) showShortToast(getErrorText(e, localeCopy.copy_0531ed9e78));
    } finally {
      if (current()) this.setData({ approvalSubmitting: false });
    }
  },

  viewApprovalDetail(e) {
    if (this._isPageVisible === false || this.data.approvalSubmitting || this.data.loading || this.data.pendingLoadFailed || !this.data.pendingLoaded) return;
    let id = e.currentTarget.dataset.id;
    let item = this.data.pending.find(function(p) { return sameRecordId(p.id, id); });
    if (item) {
      orgSession.beginRequest(this, 'pendingVenueCandidates');
      this.setData({ ...emptyNextApprovers(), approvalVisible: true, approvalTarget: item, approvalAction: '', approvalComment: '' });
    }
  },

  toggleFlowNode(e) {
    const key = e.currentTarget.dataset.nodeKey;
    if (!key) return;
    this.setData({ expandedNodeKey: this.data.expandedNodeKey === key ? '' : key });
  },
  noop() {}
});
