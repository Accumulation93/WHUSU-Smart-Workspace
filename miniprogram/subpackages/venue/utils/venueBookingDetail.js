const localeCopy = require('../../../locales/zh-CN/generated/subpackages/venue/utils/venueBookingDetail');
const boardCopy = require('../package-resources/locales/zh-CN/workflowBoard').venue;
const { buildVenueBoard, venueStatusLabels, bookingInsightSource } = require('../../../utils/workflowBoard');
const insightCopy = require('../../../locales/zh-CN/workspaceInsights');
const { buildInsights } = require('../../../utils/workspaceInsights');
const factsCopy = require('../../../locales/zh-CN/venueFacts');
const { buildFlowTimeline } = require('./flowTimeline');
const { formatAssignmentLabel } = require('./workContextPresentation');
const { formatListTime, formatDetailTime, formatTimeRange, formatAbsoluteDate, parseAbsoluteTime, systemDateTimeToTimestamp, addDateDays } = require('../../../utils/dateTime');

const STATUS_LABELS = venueStatusLabels(localeCopy);

function myBookingBoard(bookings) {
  return buildVenueBoard(bookings, boardCopy, STATUS_LABELS);
}

function myBookingInsights(bookings, selection) {
  if (!selection || !bookings.length) return null;
  return buildInsights(bookingInsightSource(bookings, insightCopy, formatAbsoluteDate, STATUS_LABELS), selection, insightCopy);
}

function approvedStatusAt(start, end, now) {
  if (start === null || end === null || now < start) return 'approved';
  return now >= end ? 'completed' : 'inUse';
}

function computeDisplayStatus(item, now = Date.now()) {
  if (!item) return '';
  if (item.status === 'pending' || item.status === 'rejected' || item.status === 'cancelled') return item.status;
  if (item.status === 'approved') {
    const timeStart = parseAbsoluteTime(item.fullTimeStart || item.timeStart);
    const timeEnd = parseAbsoluteTime(item.fullTimeEnd || item.timeEnd);
    return approvedStatusAt(timeStart, timeEnd, now);
  }
  return item.status || '';
}

// “我的借用”两个入口都按完整起止时间判定操作资格。旧记录没有时间时保留展示状态。
function prepareMyBooking(item) {
  const timed = (item.fullTimeStart || item.timeStart) && (item.fullTimeEnd || item.timeEnd);
  const detail = prepareVenueBookingDetail({
    ...item, displayStatus: timed ? computeDisplayStatus(item) : item.displayStatus
  });
  detail._canCancel = detail.canCancel !== false && (detail.displayStatus === 'pending' || detail.displayStatus === 'approved');
  detail._canEnd = detail.canEnd !== false && detail.displayStatus === 'inUse';
  return detail;
}

// 离开页面会作废旧回执，但已送出的取消或结束操作可能还在执行。
// 同一页面恢复读取时只等待请求结束，不重放操作，也不把旧结果写进新页面。
function trackBookingWrite(page, write) {
  const clear = () => {
    if (page._bookingWrite === pending) page._bookingWrite = null;
  };
  const pending = write.then(clear, clear);
  page._bookingWrite = pending;
  return write;
}

// 起止时刻只更新状态改变的行。列表、打开的详情与统计在同一批次写回。
function myBookingStatusPatch(rows, field, detail, insights) {
  const patch = {};
  const now = Date.now();
  let updated;
  rows.forEach((row, index) => {
    if (row.status !== 'approved' || computeDisplayStatus(row, now) === row.displayStatus) return;
    const current = prepareMyBooking(row);
    if (!updated) updated = rows.slice();
    updated[index] = current;
    patch[field + '[' + index + ']'] = current;
    if (detail && detail.id === row.id) patch.bookingDetail = current;
  });
  if (!updated) return null;
  patch.bookingBoard = myBookingBoard(updated);
  if (insights) patch.insights = myBookingInsights(updated, insights.selection);
  return patch;
}

function nextBookingStatusDelay(bookings, now = Date.now()) {
  let next = Infinity;
  for (const booking of bookings) {
    if (booking.status !== 'approved') continue;
    const start = parseAbsoluteTime(booking.fullTimeStart || booking.timeStart);
    const end = parseAbsoluteTime(booking.fullTimeEnd || booking.timeEnd);
    // 首次渲染完成时可能已跨过起止时刻。沿用当前定时器立即补一次，不等下一个时刻。
    if (start !== null && end !== null && booking.displayStatus && booking.displayStatus !== approvedStatusAt(start, end, now)) return 0;
    if (start > now) next = Math.min(next, start);
    if (end > now) next = Math.min(next, end);
  }
  return next === Infinity ? null : Math.min(next - now + 20, 2147483000);
}

// 每个可见页面只等最近的起止时刻。首次交付完整列表，之后仅报告显示状态改变的行。
// 用同一时刻计算状态和下一次等待，避免整理长列表期间恰好错过边界。
function watchBookingStatuses(page, rows, isCurrent, render) {
  if (page._stopBookingStatusClock) page._stopBookingStatusClock();
  function refresh(initial) {
    const now = Date.now();
    const changes = [];
    rows = rows.map((row, index) => {
      if (row.status !== 'approved' || !(row.fullTimeStart || row.timeStart) || !(row.fullTimeEnd || row.timeEnd)) return row;
      const displayStatus = computeDisplayStatus(row, now);
      if (displayStatus === row.displayStatus) return row;
      changes.push(index);
      return { ...row, displayStatus, _statusLabel: STATUS_LABELS[displayStatus] };
    });
    if (initial || changes.length) render(rows, initial ? null : changes);
    const delay = nextBookingStatusDelay(rows, now);
    if (delay === null || !isCurrent()) return;
    const stop = () => {
      clearTimeout(timer);
      page._stopBookingStatusClock = null;
    };
    const timer = setTimeout(() => {
      if (page._stopBookingStatusClock !== stop) return;
      page._stopBookingStatusClock = null;
      if (isCurrent()) refresh(false);
    }, Math.max(0, delay - (Date.now() - now)));
    page._stopBookingStatusClock = stop;
  }
  refresh(true);
}

function watchScheduleBooking(page, booking, isCurrent) {
  watchBookingStatuses(page, [booking], isCurrent, ([detail]) => {
    if (page.data.bookingDetailVisible) {
      if (detail !== page.data.bookingDetail) page.setData({ bookingDetail: detail });
      return;
    }
    page.setData({ bookingDetailVisible: true, bookingDetail: detail, expandedNodeKey: '' });
  });
}

function scheduleInstant(value) {
  let instant = value;
  // 旧日程仅到分钟的时间是系统墙上时间；ISO 及带秒的绝对时间沿用公共规则。
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(value))) {
    const parts = value.split(' ');
    instant = parts[1] === '24:00'
      ? systemDateTimeToTimestamp(addDateDays(parts[0], 1), '00:00')
      : systemDateTimeToTimestamp(parts[0], parts[1]);
  }
  return instant;
}

function formatActivityOccurrence(value, reviewStatus) {
  return formatDetailTime(scheduleInstant(value), { reviewStatus });
}

function formatActivityTimeRange(start, end, options) {
  return formatTimeRange(scheduleInstant(start), scheduleInstant(end), options);
}

// 日程的完整时间用于详情与状态，按日截取的时分只用于标记当天占用。列表原值不经此处。
function buildScheduleBooking(slot) {
  return {
    id: slot.id, venueId: slot.venueId, venueName: slot.venueName || '', venueLocation: slot.venueLocation || '',
    title: slot.title, description: slot.description, visibility: slot.visibility || 'details',
    userId: slot.userId, userName: slot.userName, userDept: slot.userDept || '',
    userIdentity: slot.userIdentity || '', userWorkGroup: slot.userWorkGroup || '', orgName: slot.orgName || '',
    creatorType: slot.creatorType, creatorName: slot.creatorName, creatorLabel: slot.creatorLabel,
    creatorAssignmentId: slot.creatorAssignmentId || '', creatorAssignmentLabel: slot.creatorAssignmentLabel || '',
    approverHrId: slot.approverHrId, approvalComment: slot.approvalComment || '',
    createdAt: slot.createdAt, createdAtReviewStatus: slot.createdAtReviewStatus,
    timeStart: slot.timeStartInstant || scheduleInstant(slot.fullTimeStart || slot.timeStart),
    timeEnd: slot.timeEndInstant || scheduleInstant(slot.fullTimeEnd || slot.timeEnd),
    timeStartReviewStatus: slot.fullTimeStart ? slot.fullTimeStartReviewStatus : slot.timeStartReviewStatus,
    timeEndReviewStatus: slot.fullTimeEnd ? slot.fullTimeEndReviewStatus : slot.timeEndReviewStatus,
    timeStartDisplay: slot.timeStart, timeEndDisplay: slot.timeEnd,
    status: slot.status, approvalProgress: slot.approvalProgress || null
  };
}

function getSnapshotCompletedSteps(progress) {
  const snapshots = Array.isArray(progress && progress.snapshots) ? progress.snapshots : [];
  const flowId = String(progress && (progress.flowId || progress.currentFlowId) || '');
  const stepIndexes = snapshots
    .filter(item => item && item.stepIndex !== undefined && item.stepIndex !== null
      && (!flowId || String(item.flowId || item.flow_id || '') === flowId))
    .map(item => Number(item.stepIndex))
    .filter(index => Number.isFinite(index) && index >= 0);
  return stepIndexes.length ? Math.max.apply(null, stepIndexes) + 1 : 0;
}

function prepareVenueBookingDetail(item) {
  const detail = Object.assign({}, item || {});
  detail.timeStartText = formatListTime(detail.fullTimeStart || detail.timeStart, {
    reviewStatus: detail.fullTimeStart ? detail.fullTimeStartReviewStatus : detail.timeStartReviewStatus
  });
  detail.timeEndText = formatListTime(detail.fullTimeEnd || detail.timeEnd, {
    reviewStatus: detail.fullTimeEnd ? detail.fullTimeEndReviewStatus : detail.timeEndReviewStatus
  });
  detail.timeRangeText = formatTimeRange(detail.fullTimeStart || detail.timeStart, detail.fullTimeEnd || detail.timeEnd, {
    startReviewStatus: detail.fullTimeStart ? detail.fullTimeStartReviewStatus : detail.timeStartReviewStatus,
    endReviewStatus: detail.fullTimeEnd ? detail.fullTimeEndReviewStatus : detail.timeEndReviewStatus
  });
  detail.createdAtText = formatListTime(detail.createdAt, { reviewStatus: detail.createdAtReviewStatus });
  detail.approvedAtText = formatDetailTime(detail.approvedAt, { reviewStatus: detail.approvedAtReviewStatus });
  detail._creatorAssignmentText = formatAssignmentLabel({
    assignmentId: detail.creatorAssignmentId || detail.applicantAssignmentId,
    assignmentLabel: detail.creatorAssignmentLabel || detail.applicantAssignmentLabel,
    assignmentNature: detail.creatorAssignmentNature || detail.applicantAssignmentNature,
    department: detail.userDept,
    identityCategory: detail.userIdentity,
    workGroup: detail.userWorkGroup
  }, '');
  detail.displayStatus = detail.displayStatus || computeDisplayStatus(detail);
  detail._statusLabel = STATUS_LABELS[detail.displayStatus] || localeCopy.copy_4cfdf3f638;

  const rawProgress = detail.approvalProgress;
  if (!rawProgress || !Number(rawProgress.totalSteps)) {
    detail._approvalPercent = 0;
    detail._approvalProgressText = '';
    detail._flowTimeline = null;
    return detail;
  }

  const totalSteps = Math.max(0, Number(rawProgress.totalSteps) || 0);
  const rejected = Boolean(rawProgress.isRejected) || Number(rawProgress.currentStep) < 0;
  const snapshotCompletedSteps = getSnapshotCompletedSteps(rawProgress);
  const storedCurrentStep = Number(rawProgress.currentStep);
  const currentStep = rejected
    ? -1
    : Math.min(totalSteps, Math.max(0, Number.isFinite(storedCurrentStep) ? storedCurrentStep : 0, snapshotCompletedSteps));
  const approved = !rejected && (Boolean(rawProgress.isApproved) || currentStep >= totalSteps);
  const progress = Object.assign({}, rawProgress, {
    currentStep,
    totalSteps,
    isRejected: rejected,
    isApproved: approved,
    snapshots: Array.isArray(rawProgress.snapshots) ? rawProgress.snapshots : [],
    flowSteps: Array.isArray(rawProgress.flowSteps) ? rawProgress.flowSteps : []
  });

  detail.approvalProgress = progress;
  detail._approvalPercent = rejected ? 0 : (approved ? 100 : Math.round(currentStep / totalSteps * 100));
  detail._approvalBarColor = rejected ? 'background:linear-gradient(90deg,#ef4444 0%,#f87171 100%);' : '';
  detail._approvalProgressText = rejected
    ? localeCopy.copy_fb1a45d8be
    : (approved ? localeCopy.copy_7602388726 : factsCopy.completedSteps(currentStep, totalSteps));
  detail._flowTimeline = buildFlowTimeline(progress);
  return detail;
}

function validBookingRows(rows) {
  if (!Array.isArray(rows)) return false;
  const seen = new Set();
  return rows.every(function(row) {
    if (!row || typeof row.id !== 'string' || !row.id || row.id !== row.id.trim() || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

module.exports = { validBookingRows, computeDisplayStatus, prepareVenueBookingDetail, prepareMyBooking, myBookingBoard,
  myBookingInsights, myBookingStatusPatch, nextBookingStatusDelay, trackBookingWrite,
  watchBookingStatuses, watchScheduleBooking, buildScheduleBooking, formatActivityOccurrence, formatActivityTimeRange };
