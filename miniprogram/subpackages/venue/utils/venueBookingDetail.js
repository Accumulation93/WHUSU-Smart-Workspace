const localeCopy = require('../../../locales/zh-CN/generated/subpackages/venue/utils/venueBookingDetail');
const factsCopy = require('../../../locales/zh-CN/venueFacts');
const { buildFlowTimeline } = require('./flowTimeline');
const { formatAssignmentLabel } = require('./workContextPresentation');
const { formatListTime, formatDetailTime, formatTimeRange, parseAbsoluteTime, systemDateTimeToTimestamp, addDateDays } = require('../../../utils/dateTime');

const STATUS_LABELS = {
  pending: localeCopy.copy_8f73640107,
  approved: localeCopy.copy_ce171a2581,
  inUse: localeCopy.copy_ad310c8780,
  completed: localeCopy.copy_2220286f1c,
  rejected: localeCopy.copy_5d5af942c5,
  cancelled: localeCopy.copy_fd4601c1f9
};

function computeDisplayStatus(item) {
  if (!item) return '';
  if (item.status === 'pending' || item.status === 'rejected' || item.status === 'cancelled') return item.status;
  if (item.status === 'approved') {
    const now = Date.now();
    const timeStart = parseAbsoluteTime(item.fullTimeStart || item.timeStart);
    const timeEnd = parseAbsoluteTime(item.fullTimeEnd || item.timeEnd);
    if (timeStart === null || timeEnd === null) return 'approved';
    if (now < timeStart) return 'approved';
    if (now >= timeEnd) return 'completed';
    return 'inUse';
  }
  return item.status || '';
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

module.exports = { validBookingRows, computeDisplayStatus, prepareVenueBookingDetail, buildScheduleBooking, formatActivityOccurrence, formatActivityTimeRange };
