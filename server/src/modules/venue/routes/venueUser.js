const localeCopy = require('../../../locales/zh-CN/generated/modules/venue/routes/venueUser');
const authorizationCopy = require('../../../locales/zh-CN/authorization');
const express = require('express');
const router = express.Router();
const { safeString, generateId } = require('../../../utils/helpers');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const pool = require('../../../config/db');
const systemConfigModel = require('../../../core/models/systemConfig');
const {
  formatListTime, formatDateOnly, formatAbsoluteDate, parseAbsoluteTime,
  parseSystemDateTime, systemDateTimeToMysqlUtc, nowMysqlUtc
} = require('../../../utils/dateTime');
const { bookingQueryRange } = require('../services/venueBookingRange');
const { resolveCurrentActor } = require('../../../core/services/currentActor');
const unifiedIdentityModel = require('../../../core/models/unifiedIdentity');
const { resolveVenueViewerScope, canViewBookingDetails, resolveVenueOrgNames } = require('../services/venueViewerScope');
const { getAuthenticatedContext } = require('../../../core/services/authenticatedContext');
const venueModel = require('../models/venue');
const venueOpenRuleModel = require('../models/venueOpenRule');
const venueActivityRuleModel = require('../models/venueActivityRule');
const venueBookingRuleModel = require('../models/venueBookingRule');
const venueBookingPolicyModel = require('../models/venueBookingPolicy');
const venueBookingModel = require('../models/venueBooking');
const venueApprovalFlowModel = require('../models/venueApprovalFlow');
const venueApprovalFlowStepModel = require('../models/venueApprovalFlowStep');
const { clearPendingAfterCommit } = require('../utils/venueNotificationHelper');
const { readDesignationAssignmentIds } = require('../utils/approvalFlowValidation');
const notificationModel = require('../../audit/models/notification');
const requestDeduplication = require('../../../utils/requestDeduplication');
const venueApprovalMultiFlow = require('../services/venueApprovalMultiFlow');
const {
  toRuleProfile,
  toAssignmentSnapshot,
  resolveCurrentActorAssignment,
  resolveBookingApplicantAssignment,
  resolveBookingApplicantAssignments,
  bookingApplicantDisplay,
  listAccountWorkActors,
  listApproverCandidates
} = require('../services/venueAssignmentContext');
const { fromRow, validateBookingWindow } = require('../services/venueBookingWindow');
const { findMyVenueApproval, matchesApprovalContext } = require('../services/venueApprovalHistory');
const { getActivitySlots: buildActivitySlots, fmtLocalDate, fmtLocalTime } = require('../services/venueActivitySchedule');
const { evaluateBookingRuleWorkContexts } = require('../services/venueBookingRuleAuthorization');
const { matchesAnyRule } = require('../utils/venueApprovalRuleMatcher');
const directApprovalActor = require('../../audit/services/directApprovalActor');

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

async function resolveBookingUser(req, organizationId) {
  if (req.authContext?.role === 'admin' && req.authContext.adminLevel === 'super_admin') {
    try {
      const actor = await directApprovalActor.resolve(req, pool, organizationId, false);
      return { ok: true, actor };
    } catch (error) {
      if (error.code !== 'authorization_forbidden') throw error;
    }
  }
  const result = await resolveCurrentActor(req);
  if (!result.ok || result.actor.type !== 'user') return { ...result, ok: false };
  const assignment = await resolveCurrentActorAssignment(result.actor, organizationId);
  return assignment ? { ...result, ok: true, actor: { ...result.actor, assignment } }
    : { ok: false, status: 'forbidden' };
}

function applicantMatchesAllFlowSteps(flow, applicantHrInfo) {
  if (!flow || !Array.isArray(flow.steps) || !flow.steps.length) return false;
  return flow.steps.every(function(step) {
    return safeString(step && step.approval_mode) === 'hr_rule'
      && matchesAnyRule((step && step.rules) || [], applicantHrInfo, applicantHrInfo);
  });
}

function buildApplicantAutoApproval(flow, flowId, applicantAssignment, approvedAt) {
  const assignmentSnapshot = toAssignmentSnapshot(applicantAssignment);
  const snapshots = [];
  const approvedSteps = [];
  (flow.steps || []).forEach(function(step, index) {
    const approval = {
      stepIndex: index,
      approverHrId: safeString(applicantAssignment.legacyHrId),
      approverPersonId: safeString(applicantAssignment.personId),
      approverAssignmentId: safeString(applicantAssignment.assignmentId),
      approverAdminGrantId: '',
      approverType: 'user',
      automatic: true
    };
    snapshots.push({
      flowId: safeString(flowId),
      stepIndex: index,
      stepName: safeString(step && step.name),
      approverHrId: approval.approverHrId,
      approverPersonId: approval.approverPersonId,
      approverAssignmentId: approval.approverAssignmentId,
      approverAssignmentSnapshot: assignmentSnapshot,
      approverAdminGrantId: '',
      approverContextId: '',
      approverIdentityType: 'user',
      approverName: safeString(applicantAssignment.personName),
      comment: '',
      automatic: true,
      approvedAt
    });
    approvedSteps.push(approval);
  });
  return {
    state: {
      selectedFlowId: safeString(flowId),
      candidateMissing: false,
      flows: {
        [safeString(flowId)]: {
          stepIndex: (flow.steps || []).length,
          active: false,
          completed: true,
          approvedSteps,
          designated: {}
        }
      }
    },
    snapshots
  };
}

function assignmentDisplay(assignment, booking) {
  return bookingApplicantDisplay(booking, assignment);
}

function getVenueDisplayStatus(booking) {
  const status = safeString(booking && booking.status);
  if (status === 'pending' || status === 'rejected' || status === 'cancelled') return status;
  if (status === 'approved') {
    const now = new Date();
    const timeStart = new Date(booking.time_start);
    const timeEnd = new Date(booking.time_end);
    if (now < timeStart) return 'approved';
    if (now >= timeEnd) return 'completed';
    return 'inUse';
  }
  return status;
}

/** Parse an ISO-like datetime string "YYYY-MM-DDTHH:MM" or "YYYY-MM-DD HH:MM" */
function parseDatetime(str) {
  if (!str) return null;
  const normalized = str.replace('T', ' ');
  const [datePart, timePart] = normalized.split(' ');
  const [y, m, d] = (datePart || '').split('-').map(Number);
  const [hh, mm] = (timePart || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0);
}

/**
 * Check if a given date matches a cycle rule.
 */
function dateMatchesCycle(dateStr, cycleType, cycleValues) {
  // daily always matches, even without cycleValues
  if (cycleType === 'daily') return true;
  if (!cycleValues) return false;

  // range: date range (inclusive)
  if (cycleType === 'range') {
    let cvRange = cycleValues;
    if (typeof cvRange === 'string') {
      try { cvRange = JSON.parse(cvRange); } catch (_) { cvRange = {}; }
    }
    let rangeStart = cvRange && cvRange.startDate;
    let rangeEnd = cvRange && cvRange.endDate;
    if (!rangeStart || !rangeEnd) return false;
    return dateStr >= rangeStart && dateStr <= rangeEnd;
  }

  if (!Array.isArray(cycleValues) || !cycleValues.length) {
    return false;
  }
  // Parse date as local time (timezone-safe: uses local getters, not ISO strings)
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  switch (cycleType) {
    case 'daily':
      return true;
    case 'weekly': {
      const dow = date.getDay(); // 0=Sun
      const adjusted = dow === 0 ? 7 : dow; // 1=Mon..7=Sun
      return cycleValues.includes(adjusted);
    }
    case 'monthly': {
      return cycleValues.includes(date.getDate());
    }
    case 'yearly': {
      const month = date.getMonth() + 1;
      const day = date.getDate();
      return cycleValues.some(v => {
        if (!v) return false;
        const m = Number(v.m);
        if (m !== month) return false;
        // Date range: dStart to dEnd (inclusive)
        if (v.dEnd !== undefined) {
          return day >= Number(v.dStart) && day <= Number(v.dEnd);
        }
        // Legacy individual date
        if (v.d !== undefined) {
          return day === Number(v.d);
        }
        return false;
      });
    }
    default:
      return false;
  }
}

/**
 * Get all open time slots for a venue on a given date.
 */
function getOpenSlots(dateStr, openRules) {
  const slots = [];
  for (const rule of openRules) {
    if (!rule.is_active) continue;
    let cv = [];
    try { cv = typeof rule.cycle_values === 'string' ? JSON.parse(rule.cycle_values) : (rule.cycle_values || []); } catch (_) {}
    if (dateMatchesCycle(dateStr, rule.cycle_type, cv)) {
      slots.push({
        ruleId: rule.id,
        ruleName: rule.name || localeCopy.copy_6e6ee2b747,
        timeStart: rule.time_start && rule.time_start.length >= 5 ? rule.time_start.substring(0, 5) : '09:00',
        timeEnd: rule.time_end && rule.time_end.length >= 5 ? rule.time_end.substring(0, 5) : '18:00'
      });
    }
  }
  return slots;
}

/** Convert "HH:MM" to minutes since midnight */
function timeToMin(t) {
  if (!t) return 0;
  const parts = String(t).split(':');
  return (parseInt(parts[0]) || 0) * 60 + (parseInt(parts[1]) || 0);
}

/** Convert slot objects to {start, end} minute intervals */
function slotsToIntervals(slots) {
  return (slots || []).map(s => ({
    start: timeToMin(s.timeStart),
    end: timeToMin(s.timeEnd)
  }));
}

/** Merge overlapping/adjacent intervals. Returns sorted merged list. */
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

/** Find first minute gap in [rangeStart, rangeEnd] not covered by mergedOpen.
 *  Returns gap minute, or -1 if fully covered. */
function findOpenGap(rangeStart, rangeEnd, mergedOpen) {
  let cursor = rangeStart;
  for (const iv of mergedOpen) {
    if (iv.start > cursor) return cursor;
    if (iv.end > cursor) cursor = iv.end;
    if (cursor >= rangeEnd) return -1;
  }
  return cursor < rangeEnd ? cursor : -1;
}

/** Check if [rangeStart, rangeEnd] overlaps any blocked interval.
 *  Returns the blocked interval that overlaps, or null. */
function findBlockedOverlap(rangeStart, rangeEnd, mergedBlocked) {
  for (const iv of mergedBlocked) {
    if (iv.start < rangeEnd && iv.end > rangeStart) return iv;
  }
  return null;
}

/**
 * Split a datetime range into per-date segments for open-hours/activity validation.
 * Returns [{date: "YYYY-MM-DD", timeStart: "HH:MM", timeEnd: "HH:MM"}]
 */
function splitByDate(startDate, endDate) {
  const segments = [];
  const cur = new Date(startDate);
  while (cur < endDate) {
    const segDate = fmtLocalDate(cur);
    const dayEnd = new Date(cur);
    dayEnd.setHours(23, 59, 59, 999);
    const segStart = cur > startDate ? '00:00' : fmtLocalTime(startDate);
    const segEnd = dayEnd < endDate ? '23:59' : fmtLocalTime(endDate);
    segments.push({ date: segDate, timeStart: segStart, timeEnd: segEnd });
    cur.setDate(cur.getDate() + 1);
    cur.setHours(0, 0, 0, 0);
  }
  return segments;
}

// ═══════════════════════════════════════════════════
// Browse venues
// ═══════════════════════════════════════════════════

router.post('/listVenuesForBooking', async (req, res) => {
  try {
    if (!getAuthenticatedContext(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_20ca49e5e7 });
    const venues = await venueModel.getAll();
    const orgId = await getCurrentOrgId();
    const publicPermission = await require('../models/venuePublicAuthorization').prepare(orgId,
      require('../../../core/services/authorizationReference').referenceFromRequest(req));
    const venueIds = venues.map(v => v.id);
    const rules = await venueBookingRuleModel.getByVenueIdsForOrg(venueIds, orgId);
    const policies = await venueBookingPolicyModel.getByVenueIdsForOrg(venueIds, orgId);
    const approvalTypes = new Map();
    for (const rule of rules) {
      // 任一直接通过规则优先。没有有效规则时才使用默认管理员审批。
      if (rule.rule_type === 'direct') approvalTypes.set(rule.venue_id, 'direct');
      else if (!approvalTypes.has(rule.venue_id)) approvalTypes.set(rule.venue_id, 'approval');
    }
    const windows = new Map(policies.map(row => [row.venue_id, fromRow(row)]));
    const venueList = [];
    for (const v of venues) {
      const approvalType = approvalTypes.get(v.id) || 'admin';
      const bookingWindow = windows.get(v.id) || null;
      const visibleVenue = publicPermission.venue({
        id: v.id, name: v.name, location: v.location,
        description: v.description, imageUrl: v.image_url, approvalType, bookingWindow
      });
      if (visibleVenue) venueList.push(visibleVenue);
    }
    res.json({ status: 'success', venues: venueList });
  } catch (e) {
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// ═══════════════════════════════════════════════════
// Schedule
// ═══════════════════════════════════════════════════

router.post('/getVenueSchedule', async (req, res) => {
  try {
    if (!getAuthenticatedContext(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_20ca49e5e7 });
    const venueId = safeString(req.body.venueId);
    const dateFrom = formatDateOnly(req.body.dateFrom);
    const dateTo = req.body.dateTo == null || req.body.dateTo === '' ? dateFrom : formatDateOnly(req.body.dateTo);
    if (!venueId || !req.body.dateFrom) return res.json({ status: 'invalid_params', message: localeCopy.copy_334da572b2 });
    if (!dateFrom || !dateTo) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_ab5ebc56e8 });
    }

    const systemConfig = await systemConfigModel.get();
    const timezoneOffset = systemConfig ? systemConfig.timezone : 8;
    const range = bookingQueryRange({ timeFrom: dateFrom, timeTo: dateTo }, timezoneOffset);
    if (!range) return res.json({ status: 'invalid_params', message: localeCopy.copy_ab5ebc56e8 });
    const rangeStart = parseAbsoluteTime(range.timeFrom);
    const rangeEnd = parseAbsoluteTime(range.timeTo);
    if (rangeEnd - rangeStart > 31 * DAY_MS) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_d333186648 });
    }
    const venue = await venueModel.getById(venueId);
    if (!venue || !venue.is_active) return res.json({ status: 'not_found', message: localeCopy.copy_04ab0b03d0 });

    const publicPermission = await require('../models/venuePublicAuthorization').prepare(await getCurrentOrgId(),
      require('../../../core/services/authorizationReference').referenceFromRequest(req));
    publicPermission.schedule(venueId);
    const visibleVenue = publicPermission.venue({ id: venue.id, name: venue.name, location: venue.location });

    const openRules = await venueOpenRuleModel.getByVenueId(venueId);
    const activityRules = await venueActivityRuleModel.getByVenueId(venueId);
    const activeBookings = await venueBookingModel.getByVenueId(venueId, {
      statuses: ['approved', 'pending'], ...range
    });
    const viewerScope = await resolveVenueViewerScope(req);
    const detailBookings = [];
    const periods = [];
    // 本次请求按同一查看范围和授权会话逐条判断，跨日只改变当天显示的起止时间。
    for (const booking of activeBookings) {
      const showDetails = canViewBookingDetails(booking, viewerScope) && publicPermission.booking(booking);
      if (showDetails) detailBookings.push(booking);
      const start = parseAbsoluteTime(booking.time_start);
      const end = parseAbsoluteTime(booking.time_end);
      if (start === null || end === null) continue;
      periods.push({
        booking, showDetails, start, end,
        fullTimeStart: formatListTime(start, timezoneOffset),
        fullTimeEnd: formatListTime(end, timezoneOffset),
        occupiedUntil: Math.ceil(end / MINUTE_MS) * MINUTE_MS,
        timeStartInstant: showDetails ? new Date(start).toISOString() : null,
        timeEndInstant: showDetails ? new Date(end).toISOString() : null
      });
    }
    const creators = await venueBookingModel.getBookingCreators(detailBookings);
    const orgNameMap = await resolveVenueOrgNames(
      detailBookings.map(b => safeString(b.creator_org_id) || safeString(b.approval_org_id))
    );

    // 同一借用跨天时只解析一次审批进度。已有审批人姓名的快照不再查当前人事资料。
    const progressByBooking = new Map();
    const missingNames = [];
    for (const booking of detailBookings) {
      const progress = venueApprovalMultiFlow.bookingListProgress(booking);
      if (!progress) continue;
      progressByBooking.set(booking, progress);
      // 日程对缺失或无效的旧快照始终返回空列表。
      if (!Array.isArray(progress.snapshots) || progress.snapshots.includes(null)) progress.snapshots = [];
      const snapshots = progress.snapshots.filter(snap => !snap.approverName);
      for (const snap of snapshots) snap.approverName = '';
      if (snapshots.length) missingNames.push({ approvalOrgId: booking.approval_org_id, snapshots });
    }
    await venueBookingModel.fillBookingApproverNames(missingNames);

    const dailySchedules = [];
    // 系统使用固定时差。按实际时刻判断是否相交，按分钟显示，不让服务器本地时区影响日期。
    for (let dayStart = rangeStart; dayStart < rangeEnd; dayStart += DAY_MS) {
      const dayEnd = dayStart + DAY_MS;
      const dateStr = formatAbsoluteDate(dayStart, timezoneOffset);
      const openSlots = getOpenSlots(dateStr, openRules);
      const activitySlots = buildActivitySlots(dateStr, activityRules, timezoneOffset);

      const dayBookings = periods.filter(item => item.start < dayEnd && item.end > dayStart);
      const bookedSlots = dayBookings.map(period => {
        const { booking: b, start, end, occupiedUntil, fullTimeStart, fullTimeEnd } = period;
        const displayStart = start < dayStart ? '00:00' : fullTimeStart.substring(11, 16);
        // 选择器按整分钟判断可用性，末分钟只占一秒也不能再选。详情仍使用原始起止时刻。
        const displayEnd = occupiedUntil >= dayEnd ? '24:00'
          : (occupiedUntil === end ? fullTimeEnd : formatListTime(occupiedUntil, timezoneOffset)).substring(11, 16);
        if (!period.showDetails) {
          return {
            id: b.id,
            visibility: 'occupancy_only',
            title: localeCopy.copy_181feafbe5,
            description: '',
            status: 'occupied',
            timeStart: displayStart,
            timeEnd: displayEnd,
            fullTimeStart,
            fullTimeEnd,
            type: 'booked',
            creatorType: 'anonymous',
            creatorName: '其他组织借用',
            creatorLabel: '跨组织占用',
            userName: '其他组织借用'
          };
        }
        const { applicant, rawName, name } = creators.get(b.id);
        return {
          id: b.id,
          visibility: 'details',
          venueName: visibleVenue.name,
          venueLocation: visibleVenue.location || '',
          title: b.title,
          description: b.description,
          orgName: orgNameMap[safeString(b.creator_org_id)] || orgNameMap[safeString(b.approval_org_id)] || '',
          status: b.status,
          timeStart: displayStart,
          timeEnd: displayEnd,
          fullTimeStart,
          fullTimeEnd,
          type: 'booked',
          // 旧客户端依赖上方的当地分钟值，详情判断开始和结束时保留原始精度。
          timeStartInstant: period.timeStartInstant,
          timeEndInstant: period.timeEndInstant,
          userId: b.user_hr_id,
          userHrId: b.user_hr_id,
          creatorType: b.creator_type || 'user',
          displayFacts: { creatorType: b.creator_type || 'user',
            creatorName: rawName,
            assignmentLabel: safeString(applicant.assignmentLabel), venueName: safeString(visibleVenue.name) },
          creatorName: name,
          creatorLabel: b.creator_type === 'admin' ? '管理员创建' : '用户申请',
          userName: name,
          userDept: applicant.department,
          userIdentity: applicant.identity,
          userWorkGroup: applicant.workGroup,
          creatorAssignmentId: applicant.assignmentId,
          creatorAssignmentLabel: b.creator_type === 'admin'
            ? ''
            : (applicant.assignmentLabel || localeCopy.historicalAssignmentMissing),
          approverHrId: b.approver_hr_id,
          approvalComment: b.approval_comment,
          createdAt: b.created_at,
          approvalProgress: progressByBooking.get(b) || null
        };
      });

      dailySchedules.push({ date: dateStr, openSlots, activitySlots, bookedSlots });
    }

    res.json({ status: 'success', venueId, venueName: visibleVenue.name, dailySchedules });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// 用户端：返回场地审批流选项（可选择的流程与指定开关）
router.post('/getVenueApprovalFlowOptions', async (req, res) => {
  try {
    const venueId = safeString(req.body.venueId);
    if (!venueId) return res.json({ status: 'invalid_params', message: localeCopy.copy_3458928c55 });
    const orgId = await getCurrentOrgId();
    const permission = await require('../models/venuePublicAuthorization').prepare(orgId,
      require('../../../core/services/authorizationReference').referenceFromRequest(req));
    if (!permission.venue({ id: venueId, name: '' })) {
      return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    }
    const flows = await venueApprovalFlowModel.listUsableByVenueId(venueId);
    const allowUserSelect = flows.some(function(flow) {
      return Number(flow.allow_user_select) === 1;
    });
    const visibleFlows = allowUserSelect
      ? flows.filter(function(flow) { return Number(flow.allow_user_select) === 1; })
      : flows;
    const options = visibleFlows.map(function(flow) {
      return {
        id: flow.id,
        name: flow.name || localeCopy.copy_890d7f4874,
        allowUserSelect: Number(flow.allow_user_select) === 1,
        allowDesignateFirst: Number(flow.allow_designate_first) === 1,
        allowDesignateNext: Number(flow.allow_designate_next) === 1
      };
    });
    res.json({ status: 'success', allowUserSelect, flows: options });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// 用户端：返回当前组织可用于指定审批人的成员候选
router.post('/listVenueApproverCandidates', async (req, res) => {
  try {
    const orgId = await getCurrentOrgId();
    const actorResult = await resolveBookingUser(req, orgId);
    if (!actorResult.ok) {
      return res.json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    }
    const bookingId = safeString(req.body.bookingId);
    if (bookingId) {
      const booking = await venueBookingModel.getById(bookingId);
      if (!booking || safeString(booking.approval_org_id) !== safeString(orgId) || booking.status !== 'pending') {
        return res.json({ status: 'not_found', message: localeCopy.copy_3508043e2a });
      }
      const result = await venueApprovalMultiFlow.listNextStepDesignationCandidates(
        booking,
        actorResult.actor,
        orgId,
        safeString(req.body.flowId)
      );
      if (!result.ok) return res.json({ status: 'forbidden', message: result.reason });
      await pool.withTransaction(async connection => {
        const permission = await require('../models/venueApprovalPermission').prepare(connection, orgId,
          require('../../../core/services/authorizationReference').referenceFromRequest(req));
        permission.require(booking);
      });
      return res.json({
        status: 'success',
        flowId: result.flowId,
        stepIndex: result.stepIndex,
        stepName: result.stepName,
        candidates: result.candidates
      });
    }

    const venueId = safeString(req.body.venueId);
    const flowId = safeString(req.body.flowId);
    if (!venueId || !flowId) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_legacyApproverSelection });
    }
    const assignment = actorResult.actor.assignment;
    const flow = await venueApprovalFlowModel.getById(flowId);
    if (!assignment || !flow || safeString(flow.venue_id) !== venueId
      || Number(flow.allow_designate_first) !== 1 || Number(flow.is_active) !== 1) {
      return res.json({ status: 'forbidden', message: venueApprovalMultiFlow.REASONS.DESIGNATE_FIRST_NOT_ALLOWED });
    }
    await pool.withTransaction(async connection => {
      const permission = await require('../models/venueOwnerAuthorization').prepare(connection, orgId,
        require('../../../core/services/authorizationReference').referenceFromRequest(req));
      permission.require('create', { creator_person_id: assignment.personId, creator_org_id: orgId,
        creator_assignment_id: assignment.assignmentId, creator_context_snapshot: toAssignmentSnapshot(assignment) });
    });
    const steps = await venueApprovalFlowStepModel.getByFlowId(flow.id, orgId);
    const candidates = await venueApprovalMultiFlow.listEligibleAssignmentsForStep(
      steps[0],
      toRuleProfile(assignment),
      orgId
    );
    return res.json({ status: 'success', flowId, stepIndex: 0, candidates });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// ═══════════════════════════════════════════════════
// Create Booking
// ═══════════════════════════════════════════════════

router.post('/createVenueBooking', async (req, res) => {
  let conn;
  try {
    const orgId = await getCurrentOrgId();
    const actorResult = await resolveBookingUser(req, orgId);
    if (!actorResult.ok) {
      return res.json({ status: actorResult.status || 'forbidden', message: actorResult.message || localeCopy.copy_bba7f8b8ba });
    }
    const superUser = actorResult.actor.adminLevel === 'super_admin';
    const applicantAssignment = actorResult.actor.assignment;
    const hrId = applicantAssignment.legacyHrId;
    const actorKey = superUser ? applicantAssignment.assignmentId : 'user:' + hrId;

    const venueId = safeString(req.body.venueId);
    const title = safeString(req.body.title);
    const description = safeString(req.body.description);
    const timeStartStr = safeString(req.body.timeStart); // "YYYY-MM-DDTHH:MM" or "YYYY-MM-DD HH:MM"
    const timeEndStr = safeString(req.body.timeEnd);

    if (!venueId || !timeStartStr || !timeEndStr) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_9dc5c7d79f });
    }
    if (!title) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_7db68605c6 });
    }

    if (title.length > 100 || description.length > 1000) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_ea94858596 });
    }

    const systemConfig = await systemConfigModel.get();
    const timezoneOffset = systemConfig ? systemConfig.timezone : 8;
    const startDate = parseDatetime(timeStartStr);
    const endDate = parseDatetime(timeEndStr);
    const absoluteStart = parseSystemDateTime(timeStartStr, timezoneOffset);
    const absoluteEnd = parseSystemDateTime(timeEndStr, timezoneOffset);
    if (!startDate || !endDate || !absoluteStart || !absoluteEnd) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_7873aabe9e });
    }
    if (absoluteStart >= absoluteEnd) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_0b091cba77 });
    }

    // Reject cross-day bookings
    if (fmtLocalDate(startDate) !== fmtLocalDate(endDate)) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_f450f21538 });
    }

    // Check venue
    const venue = await venueModel.getById(venueId);
    if (!venue || !venue.is_active) return res.json({ status: 'not_found', message: localeCopy.copy_04ab0b03d0 });

    const bookingPolicy = await venueBookingPolicyModel.getByVenueId(venueId);
    const windowError = validateBookingWindow(bookingPolicy, absoluteStart, new Date());
    if (windowError) return res.json({ status: 'invalid_state', message: windowError.message });

    const dbTimeStart = systemDateTimeToMysqlUtc(timeStartStr, timezoneOffset);
    const dbTimeEnd = systemDateTimeToMysqlUtc(timeEndStr, timezoneOffset);

    // Cross-day validation: split into per-date segments, validate with interval merging
    const openRules = await venueOpenRuleModel.getByVenueId(venueId);
    const activityRules = await venueActivityRuleModel.getByVenueId(venueId);
    const segments = splitByDate(startDate, endDate);

    for (const seg of segments) {
      const segStart = timeToMin(seg.timeStart);
      const segEnd = timeToMin(seg.timeEnd);

      // Check open hours — MUST have open slots covering the entire segment
      const openSlots = getOpenSlots(seg.date, openRules);
      if (!openSlots.length) {
        return res.json({ status: 'invalid_state', message: seg.date + localeCopy.copy_96d1893745 });
      }
      const mergedOpen = mergeIntervals(slotsToIntervals(openSlots));
      const gap = findOpenGap(segStart, segEnd, mergedOpen);
      if (gap >= 0) {
        const hh = String(Math.floor(gap / 60)).padStart(2, '0');
        const mm = String(gap % 60).padStart(2, '0');
        return res.json({ status: 'invalid_state', message: seg.date + ' ' + hh + ':' + mm + localeCopy.copy_70d4911767 });
      }

      // Check activity conflicts — any overlap with activity slots is rejected
      const actSlots = buildActivitySlots(seg.date, activityRules, timezoneOffset);
      if (actSlots.length) {
        const mergedActivity = mergeIntervals(slotsToIntervals(actSlots));
        const actConflict = findBlockedOverlap(segStart, segEnd, mergedActivity);
        if (actConflict) {
          return res.json({ status: 'conflict', message: seg.date + ' ' + seg.timeStart + '-' + seg.timeEnd + localeCopy.copy_c615bb412f });
        }
      }
    }

    // 前置查询使用连接池，待其完成后再借出事务连接，避免并发申请互等空闲连接。
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const ownerPermission = await require('../models/venueOwnerAuthorization').prepare(conn, orgId,
      require('../../../core/services/authorizationReference').referenceFromRequest(req));
    ownerPermission.require('create', { creator_person_id: applicantAssignment.personId, creator_org_id: orgId,
      creator_assignment_id: applicantAssignment.assignmentId,
      creator_context_snapshot: toAssignmentSnapshot(applicantAssignment) });
    if (superUser) await directApprovalActor.resolve(req, conn, orgId);
    else await unifiedIdentityModel.lockActiveBusinessSubjects(conn, [{
      personId: applicantAssignment.personId,
      legacyHrId: applicantAssignment.legacyHrId,
      organizationId: orgId,
      assignmentId: applicantAssignment.assignmentId
    }]);

    const clientRequestId = requestDeduplication.normalizeClientRequestId(req.body.clientRequestId);
    const id = clientRequestId ? requestDeduplication.stableResourceId('create_venue_booking',
      [orgId, applicantAssignment.assignmentId, clientRequestId, JSON.stringify([venueId, title, description,
        dbTimeStart, dbTimeEnd, safeString(req.body.flowId), req.body.firstApproverAssignmentIds || null,
        safeString(req.body.firstApproverAssignmentId), safeString(req.body.firstApproverHrId)])]) : generateId();
    const dedupClaim = await requestDeduplication.claim(conn, {
      orgId,
      actorKey,
      operationType: 'create_venue_booking',
      clientRequestId,
      resourceId: id
    });
    if (!dedupClaim.claimed) {
      await conn.commit();
      return res.json(dedupClaim.response || {
        status: 'success', id: dedupClaim.resourceId, message: localeCopy.copy_02339c7f77, idempotent: true
      });
    }

    // 与所有审批配置写入口共用场地行作为配置锁；后续规则与步骤只通过本事务连接读取。
    const lockedVenue = await venueModel.getByIdForUpdate(venueId, conn);
    if (!lockedVenue || Number(lockedVenue.is_active) !== 1) {
      await conn.rollback();
      return res.json({ status: 'not_found', message: localeCopy.copy_3458928c55 });
    }

    // Check booking conflicts (across full datetime range)
    const conflict = await venueBookingModel.findConflict(venueId, dbTimeStart, dbTimeEnd, null, conn, true);
    if (conflict) {
      await conn.rollback();
      return res.json({ status: 'conflict', message: localeCopy.copy_dcd1184a46 });
    }

    // Determine approval priority:
    //   1. direct rule → auto-approve (highest priority)
    //   2. approval flow → multi-step user approval
    //   3. admin rule or no rules → admin approval (default)
    const bookingRules = await venueBookingRuleModel.getByVenueId(venueId, conn, true);
    const hasDirect = bookingRules.some(r => r.rule_type === 'direct');
    const firstDesignationRequest = readDesignationAssignmentIds(
      req.body,
      'firstApproverAssignmentIds',
      'firstApproverAssignmentId'
    );
    if (!firstDesignationRequest.valid) {
      await conn.rollback();
      return res.json({ status: 'invalid_params', message: venueApprovalMultiFlow.REASONS.DESIGNATE_INVALID });
    }
    const requestedFirstApproverAssignmentIds = firstDesignationRequest.ids;
    const requestedFirstApproverHrId = safeString(req.body.firstApproverHrId);

    if (!firstDesignationRequest.hasList && requestedFirstApproverHrId && !requestedFirstApproverAssignmentIds.length) {
      await conn.rollback();
      return res.json({ status: 'invalid_params', message: localeCopy.copy_legacyApproverSelection });
    }
    if (hasDirect && requestedFirstApproverAssignmentIds.length) {
      await conn.rollback();
      return res.json({
        status: 'invalid_params',
        message: venueApprovalMultiFlow.REASONS.DESIGNATE_FIRST_NOT_ALLOWED
      });
    }

    let autoApprove = false;
    let approvalFlowId = null;
    let approvalTotalSteps = 0;
    let approvalFlowState = null;
    let approvalFlowSnapshot = null;
    let autoApprovedSnapshotsJson = null;

    if (hasDirect) {
      // Direct: no approval needed at all
      autoApprove = true;
    } else {
      // 多审批流：允许用户选择时必选；否则全部流程并行
      const approvalFlows = await venueApprovalFlowModel.listUsableByVenueId(venueId, orgId, conn);
      if (requestedFirstApproverAssignmentIds.length && !approvalFlows.length) {
        await conn.rollback();
        return res.json({
          status: 'invalid_params',
          message: venueApprovalMultiFlow.REASONS.DESIGNATE_FIRST_NOT_ALLOWED
        });
      }
      if (approvalFlows.length) {
        const allowUserSelect = approvalFlows.some(function(flow) { return Number(flow.allow_user_select) === 1; });
        let selectedFlowId = null;
        if (allowUserSelect) {
          selectedFlowId = safeString(req.body.flowId);
          const selectable = approvalFlows.find(function(flow) {
            return String(flow.id) === selectedFlowId && Number(flow.allow_user_select) === 1;
          });
          if (!selectable) {
            await conn.rollback();
            return res.json({ status: 'invalid_params', message: localeCopy.copy_29ea17e75c });
          }
        }
        const stepsByFlow = {};
        for (const flow of approvalFlows) {
          stepsByFlow[flow.id] = await venueApprovalFlowStepModel.getByFlowId(
            flow.id,
            flow.org_id || orgId,
            conn
          );
        }
        const activeFlows = approvalFlows;
        if (activeFlows.length) {
          const applicantHrInfo = toRuleProfile(applicantAssignment);
          if (selectedFlowId && !activeFlows.some(function(flow) { return safeString(flow.id) === selectedFlowId; })) {
            await conn.rollback();
            return res.json({ status: 'invalid_state', message: localeCopy.copy_29ea17e75c });
          }
          const singleSelected = selectedFlowId
            ? approvalFlows.find(function(flow) { return String(flow.id) === selectedFlowId; })
            : (activeFlows.length === 1 ? activeFlows[0] : null);
          const firstDesignations = [];
          if (requestedFirstApproverAssignmentIds.length) {
            try {
              venueApprovalMultiFlow.assertDesignationAllowed(singleSelected, 'first', {
                assignmentId: requestedFirstApproverAssignmentIds[0]
              });
              const firstStep = (stepsByFlow[singleSelected.id] || [])[0];
              for (const assignmentId of requestedFirstApproverAssignmentIds) {
                firstDesignations.push(await venueApprovalMultiFlow.validateDesignation(
                  orgId,
                  assignmentId,
                  firstStep,
                  applicantHrInfo,
                  conn
                ));
              }
            } catch (error) {
              await conn.rollback();
              return res.json({
                status: 'invalid_params',
                message: safeString(error.message) || venueApprovalMultiFlow.REASONS.DESIGNATE_INVALID
              });
            }
          }
          const effectiveFlowId = selectedFlowId || (activeFlows.length === 1 ? safeString(activeFlows[0].id) : null);
          approvalFlowState = venueApprovalMultiFlow.buildInitialFlowState(activeFlows, effectiveFlowId, firstDesignations);
          approvalFlowSnapshot = venueApprovalMultiFlow.buildFlowDefinitionSnapshot(
            activeFlows,
            stepsByFlow,
            effectiveFlowId,
            orgId,
            applicantHrInfo
          );
          if (!venueApprovalMultiFlow.parseFlowDefinitionSnapshot({
            approval_flow_snapshot_json: approvalFlowSnapshot
          }, orgId).ok) {
            await conn.rollback();
            return res.json({ status: 'invalid_state', message: localeCopy.approvalFlowConfigInvalid });
          }
          approvalFlowId = effectiveFlowId || activeFlows[0].id;
          approvalTotalSteps = effectiveFlowId
            ? (stepsByFlow[effectiveFlowId] || []).length
            : Math.max.apply(null, activeFlows.map(function(flow) { return (stepsByFlow[flow.id] || []).length; }));

          if (effectiveFlowId && !firstDesignations.length) {
            const selectedFlow = activeFlows.find(function(flow) {
              return safeString(flow.id) === safeString(effectiveFlowId);
            });
            const selectedSteps = stepsByFlow[effectiveFlowId] || [];
            const flowForAutoApproval = Object.assign({}, selectedFlow, { steps: selectedSteps });
            if (applicantMatchesAllFlowSteps(flowForAutoApproval, applicantHrInfo)) {
              const autoApproval = buildApplicantAutoApproval(
                flowForAutoApproval,
                effectiveFlowId,
                applicantAssignment,
                new Date().toISOString()
              );
              autoApprove = true;
              approvalFlowState = autoApproval.state;
              autoApprovedSnapshotsJson = JSON.stringify(autoApproval.snapshots);
            }
          }

          if (!autoApprove) {
            let hasFirstStepCandidate = false;
            for (const flow of activeFlows) {
              const flowState = approvalFlowState.flows[safeString(flow.id)];
              if (!flowState || !flowState.active) continue;
              const candidateCount = await venueApprovalMultiFlow.countStepCandidates(
                Object.assign({}, flow, { steps: stepsByFlow[flow.id] || [] }),
                flowState,
                applicantHrInfo,
                orgId,
                conn
              );
              if (candidateCount > 0) {
                hasFirstStepCandidate = true;
                break;
              }
            }
            if (!hasFirstStepCandidate) {
              await conn.rollback();
              return res.json({ status: 'invalid_state', message: localeCopy.noFirstStepCandidate });
            }
          }
        } else if (requestedFirstApproverAssignmentIds.length) {
          await conn.rollback();
          return res.json({
            status: 'invalid_params',
            message: venueApprovalMultiFlow.REASONS.DESIGNATE_FIRST_NOT_ALLOWED
          });
        }
      } else {
        // 旧单步规则也转成每张借用自己的不可变单步流程，避免管理员后来改规则时
        // 反向改变已经提交记录的审批资格。多条普通规则表示可选审批路线。
        const syntheticFlows = venueApprovalMultiFlow.buildSyntheticFlowsFromBookingRules(bookingRules);
        const stepsByFlow = {};
        syntheticFlows.forEach(function(flow) {
          stepsByFlow[flow.id] = flow.steps;
        });
        const applicantHrInfo = toRuleProfile(applicantAssignment);
        const effectiveFlowId = syntheticFlows.length === 1 ? syntheticFlows[0].id : null;
        approvalFlowState = venueApprovalMultiFlow.buildInitialFlowState(
          syntheticFlows,
          effectiveFlowId,
          null
        );
        approvalFlowSnapshot = venueApprovalMultiFlow.buildFlowDefinitionSnapshot(
          syntheticFlows,
          stepsByFlow,
          effectiveFlowId,
          orgId,
          applicantHrInfo
        );
        if (!venueApprovalMultiFlow.parseFlowDefinitionSnapshot({
          approval_flow_snapshot_json: approvalFlowSnapshot
        }, orgId).ok) {
          await conn.rollback();
          return res.json({ status: 'invalid_state', message: localeCopy.approvalFlowConfigInvalid });
        }
        approvalFlowId = effectiveFlowId || syntheticFlows[0].id;
        approvalTotalSteps = 1;

        let hasFirstStepCandidate = false;
        for (const flow of syntheticFlows) {
          const count = await venueApprovalMultiFlow.countStepCandidates(
            flow,
            approvalFlowState.flows[flow.id],
            applicantHrInfo,
            orgId,
            conn
          );
          if (count > 0) {
            hasFirstStepCandidate = true;
            break;
          }
        }
        if (!hasFirstStepCandidate) {
          await conn.rollback();
          return res.json({ status: 'invalid_state', message: localeCopy.noFirstStepCandidate });
        }
      }
    }

    const status = autoApprove ? 'approved' : 'pending';

    await venueBookingModel.create(id, {
      venueId, userHrId: hrId, title, description,
      creatorPersonId: applicantAssignment.personId,
      creatorAssignmentId: applicantAssignment.assignmentId,
      creatorAdminGrantId: superUser ? actorResult.actor.adminGrantId : null,
      creatorContextSnapshot: Object.assign({ role: superUser ? 'admin' : 'user' }, toAssignmentSnapshot(Object.assign(
        {},
        applicantAssignment,
        { contextId: actorResult.actor.contextId }
      ))),
      creatorOrgId: orgId, approvalOrgId: orgId,
      timeStart: dbTimeStart, timeEnd: dbTimeEnd, status,
      approvalFlowId, approvalFlowState, approvalFlowSnapshot, approvalTotalSteps
    }, conn);

    if (autoApprove && autoApprovedSnapshotsJson) {
      await venueBookingModel.updateApprovalFlowState(id, {
        currentStep: approvalTotalSteps,
        totalSteps: approvalTotalSteps,
        snapshotsJson: autoApprovedSnapshotsJson
      }, conn);
    }

    const response = {
      status: 'success', id, bookingStatus: status,
      message: autoApprove ? localeCopy.copy_a453f693a6
        : (approvalFlowId ? (localeCopy.copy_fd193b8d0b + approvalTotalSteps + localeCopy.copy_1648a1e6e4) : localeCopy.copy_7dc3085474)
    };
    await requestDeduplication.complete(conn, {
      ...dedupClaim,
      resourceId: id,
      orgId,
      actorKey,
      operationType: 'create_venue_booking'
    }, response);
    await conn.commit();

    if (approvalFlowId && approvalTotalSteps > 0 && !autoApprove) {
      void clearPendingAfterCommit(id, 'venueUser');
    }

    res.json(response);
  } catch (e) {
    await conn?.rollback();
    if (e.code === 'IDEMPOTENCY_RESOURCE_CONFLICT') return res.status(409).json({ status: 'conflict', message: authorizationCopy.bookingRequestChanged });
    if (e && e.code === 'INVALID_CLIENT_REQUEST_ID') {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_6fb89690d9 });
    }
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    res.json({ status: 'error', message: safeString(e.message) });
  } finally {
    conn?.release();
  }
});

// ═══════════════════════════════════════════════════
// My Bookings
// ═══════════════════════════════════════════════════

router.post('/listMyVenueBookings', async (req, res) => {
  try {
    const orgId = await getCurrentOrgId();
    const actorResult = await resolveBookingUser(req, orgId);
    if (!actorResult.ok) {
      return res.json({ status: actorResult.status || 'forbidden', message: actorResult.message || localeCopy.copy_bba7f8b8ba });
    }
    const currentAssignment = actorResult.actor.assignment;
    const hrId = currentAssignment.legacyHrId;
    const bookings = await require('../models/venueBookingAuthorization').ownedRead(orgId,
      require('../../../core/services/authorizationReference').referenceFromRequest(req),
      actorResult.actor.adminLevel === 'super_admin'
        ? await venueBookingModel.getByCreatorAssignment(orgId, currentAssignment.personId, currentAssignment.assignmentId)
        : await venueBookingModel.getByUserId(hrId));
    const applicantAssignments = await resolveBookingApplicantAssignments(bookings);
    const orgNameMap = await resolveVenueOrgNames(
      bookings.map(b => safeString(b.creator_org_id) || safeString(b.approval_org_id))
    );
    const list = bookings.map(b => {
      const display = assignmentDisplay(applicantAssignments.get(safeString(b.id)), b);
      return {
      id: b.id,
      venueId: b.venue_id,
      venueName: b.venue_name,
      venueLocation: b.venue_location,
      orgName: orgNameMap[safeString(b.creator_org_id)] || orgNameMap[safeString(b.approval_org_id)] || '',
      approvalOrgId: safeString(b.approval_org_id),
      canCancel: b.authorizationCanCancel !== false,
      canEnd: b.authorizationCanEnd !== false,
      title: b.title,
      description: b.description,
      userName: display.name || b.user_name || localeCopy.copy_de00c3e48a,
      displayFacts: { creatorType: b.creator_type || 'user', creatorName: safeString(display.name || b.user_name),
        assignmentLabel: safeString(display.assignmentLabel), venueName: safeString(b.venue_name) },
      userDept: display.department,
      userIdentity: display.identity,
      userWorkGroup: display.workGroup,
      creatorAssignmentId: display.assignmentId,
      creatorAssignmentLabel: display.assignmentLabel || localeCopy.historicalAssignmentMissing,
      timeStart: b.time_start,
      timeEnd: b.time_end,
      status: b.status,
      approvalComment: b.approval_comment,
      createdAt: b.created_at,
      approvalProgress: venueApprovalMultiFlow.bookingListProgress(b)
    };
    });
    await venueBookingModel.fillBookingApproverNames(list);

    res.json({ status: 'success', bookings: list });
  } catch (e) {
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// ═══════════════════════════════════════════════════
// Pending Approvals (for current user)
// ═══════════════════════════════════════════════════

router.post('/listPendingVenueApprovals', async (req, res) => {
  try {
    const actorResult = await resolveCurrentActor(req);
    if (!actorResult.ok) {
      return res.json({ status: actorResult.status, message: actorResult.message });
    }
    let actor = actorResult.actor;
    const orgId = await getCurrentOrgId();
    if (actor.type === 'user') {
      const assignment = await resolveCurrentActorAssignment(actor, orgId);
      if (!assignment) return res.json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
      actor = Object.assign({}, actor, { assignment, profile: toRuleProfile(assignment) });
    }
    let workActors = req.authAccount && req.authAccount.id
      ? await listAccountWorkActors(req.authAccount.id)
      : [];
    if (!workActors.length) {
      if (actor.type === 'user') {
        const assignment = await resolveCurrentActorAssignment(actor, orgId);
        workActors = [Object.assign({}, actor, {
          organizationId: orgId,
          assignment,
          profile: assignment ? toRuleProfile(assignment) : null
        })];
      } else {
        workActors = [Object.assign({}, actor, { organizationId: orgId })];
      }
    }
    const approvalOrgIds = [...new Set(workActors.map(function(item) {
      return safeString(item.organizationId);
    }).filter(Boolean))];
    if (!approvalOrgIds.length) {
      return res.json({ status: 'success', pending: [] });
    }

    // 待办跨组织聚合；实际审批写接口仍强制当前服务端上下文命中目标组织和岗位。
    const [bookings] = await pool.query(
      `SELECT b.*, v.name AS venue_name, v.location AS venue_location
       FROM venue_bookings b
       JOIN venues v ON v.id = b.venue_id
       WHERE b.status = 'pending'
         AND b.approval_org_id IN (?)
       ORDER BY b.created_at DESC`,
      [approvalOrgIds]
    );

    if (!bookings.length) {
      return res.json({ status: 'success', pending: [] });
    }
    const reference = require('../../../core/services/authorizationReference').referenceFromRequest(req);
    const relatedPermissions = new Map();
    for (const workActor of workActors) {
      relatedPermissions.set(workActor.contextId, await require('../../audit/models/todoAuthorization')
        .prepareRelated(workActor.organizationId, workActor.contextId, reference));
    }
    const { resource: bookingResource } = require('../models/venueBookingResource');
    const orgNameMap = await resolveVenueOrgNames(
      bookings.map(b => safeString(b.creator_org_id) || safeString(b.approval_org_id))
    );

    const pending = [];
    for (const booking of bookings) {
      const targetOrgId = safeString(booking.approval_org_id);
      const authorizedActors = workActors.filter(workActor => workActor.organizationId === targetOrgId
        && relatedPermissions.get(workActor.contextId)(bookingResource(booking, targetOrgId)));
      if (!authorizedActors.length) continue;
      const isFlowBooking = Boolean(
        (booking.approval_flow_id || booking.approval_flow_state_json)
        && Number(booking.approval_total_steps) > 0
      );
      let canProcessInCurrentContext = false;
      let eligibleActors = [];
      let applicantHrInfo = null;
      let summary = { activeFlowIds: [], flowSummary: [] };
      let candidateMissing = false;
      let currentFlowId = '';
      let flowSteps = [];
      let snapshots;
      if (isFlowBooking) {
        const flowReads = new WeakMap();
        const contextEligibility = await venueApprovalMultiFlow.evaluateWorkContextEligibility(
          booking,
          authorizedActors,
          actor.contextId,
          orgId,
          flowReads
        );
        if (!contextEligibility.visible) continue;
        canProcessInCurrentContext = contextEligibility.canProcessInCurrentContext;
        eligibleActors = contextEligibility.eligible.map(function(item) { return item.actor; });
        applicantHrInfo = contextEligibility.selected.eligibility.applicantHrInfo;
        summary = contextEligibility.selected.eligibility.summary;
        candidateMissing = Boolean(contextEligibility.selected.eligibility.candidateMissing);
        const selectedMatch = venueApprovalMultiFlow.selectMatchedFlow(
          contextEligibility.selected.eligibility,
          summary.selectedFlowId
        );
        currentFlowId = safeString(selectedMatch && selectedMatch.flowId);
        flowSteps = venueApprovalMultiFlow.getSnapshotFlowSteps(booking, targetOrgId, currentFlowId, flowReads);
        snapshots = venueApprovalMultiFlow.listApprovalHistory(booking, targetOrgId, flowReads);
      } else {
        const applicantAssignment = await resolveBookingApplicantAssignment(booking);
        if (!applicantAssignment) continue;
        const rules = await venueBookingRuleModel.getByVenueIdForOrg(booking.venue_id, targetOrgId);
        const ruleEligibility = evaluateBookingRuleWorkContexts(
          rules,
          authorizedActors,
          targetOrgId,
          actor.contextId,
          orgId
        );
        if (!ruleEligibility.visible) continue;
        canProcessInCurrentContext = ruleEligibility.canProcessInCurrentContext;
        eligibleActors = ruleEligibility.eligible;
        applicantHrInfo = applicantAssignment ? toRuleProfile(applicantAssignment) : null;
        snapshots = venueApprovalMultiFlow.parseSnapshots(booking.approval_snapshots_json);
      }
      const firstActive = summary.flowSummary.find(function(item) {
        return item.flowId === currentFlowId;
      }) || summary.flowSummary.find(function(item) { return item.active && !item.completed; });

      pending.push({
        id: booking.id,
        venueId: booking.venue_id,
        venueName: booking.venue_name,
        venueLocation: booking.venue_location,
        orgName: orgNameMap[safeString(booking.creator_org_id)] || orgNameMap[safeString(booking.approval_org_id)] || '',
        approvalOrgId: targetOrgId,
        canProcessInCurrentContext,
        requiredWorkContexts: eligibleActors.map(function(workActor) {
          return {
            contextId: safeString(workActor.contextId),
            organizationId: safeString(workActor.organizationId),
            role: safeString(workActor.type),
            assignmentId: safeString(workActor.assignmentId),
            assignmentLabel: safeString(workActor.assignment && workActor.assignment.assignmentLabel)
          };
        }),
        title: booking.title,
        description: booking.description,
        userName: (applicantHrInfo && applicantHrInfo.name) || localeCopy.copy_de00c3e48a,
        displayFacts: { creatorType: booking.creator_type || 'user', creatorName: safeString(applicantHrInfo && applicantHrInfo.name),
          assignmentLabel: safeString(applicantHrInfo && applicantHrInfo.assignment_label), venueName: safeString(booking.venue_name) },
        userDept: (applicantHrInfo && applicantHrInfo.department_name) || '',
        userIdentity: (applicantHrInfo && applicantHrInfo.identity_name) || '',
        userWorkGroup: (applicantHrInfo && applicantHrInfo.work_group_name) || '',
        creatorAssignmentId: (applicantHrInfo && applicantHrInfo.assignment_id) || '',
        creatorAssignmentLabel: (applicantHrInfo && applicantHrInfo.assignment_label) || '',
        timeStart: booking.time_start,
        timeEnd: booking.time_end,
        status: booking.status,
        approvalFlowId: currentFlowId || booking.approval_flow_id,
        currentFlowId,
        approvalCurrentStep: firstActive ? Number(firstActive.stepIndex) : booking.approval_current_step,
        approvalTotalSteps: firstActive ? Number(firstActive.totalSteps) : booking.approval_total_steps,
        currentStepName: (firstActive && firstActive.stepName) || '',
        currentStepIndex: (firstActive && firstActive.stepIndex) || 0,
        flowSteps,
        activeFlowCount: summary.activeFlowIds.length,
        flowSummary: summary.flowSummary,
        candidateMissing,
        snapshots: snapshots,
        createdAt: booking.created_at
      });
    }

    await venueBookingModel.fillBookingApproverNames(pending);

    res.json({ status: 'success', pending });
  } catch (e) {
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// ═══════════════════════════════════════════════════
// 审批历史（当前操作者、当前组织与当前身份上下文）
// ═══════════════════════════════════════════════════

router.post('/listVenueApprovalHistory', async (req, res) => {
  try {
    const actorResult = await resolveCurrentActor(req);
    if (!actorResult.ok) {
      return res.json({ status: actorResult.status, message: actorResult.message });
    }
    let actor = actorResult.actor;
    const orgId = await getCurrentOrgId();
    if (actor.type === 'user') {
      const assignment = await resolveCurrentActorAssignment(actor, orgId);
      if (!assignment) return res.json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
      actor = Object.assign({}, actor, { assignment, profile: toRuleProfile(assignment) });
    }
    const [bookings] = await pool.query(
      `SELECT b.*, v.name AS venue_name, v.location AS venue_location,
              h.name AS applicant_name, h.department_id AS applicant_department_id
         FROM venue_bookings b
         LEFT JOIN venues v ON v.id = b.venue_id
         LEFT JOIN hr_info h ON h.id = b.user_hr_id AND h.org_id = b.creator_org_id
        WHERE b.approval_org_id = ?
        ORDER BY b.updated_at DESC`,
      [orgId]
    );
    const applicantAssignments = await resolveBookingApplicantAssignments(bookings);

    const history = [];
    for (const booking of bookings) {
      const approval = findMyVenueApproval(booking, actor);
      if (!approval) continue;
      const applicant = assignmentDisplay(applicantAssignments.get(safeString(booking.id)), booking);
      history.push({
        id: booking.id,
        venueId: booking.venue_id,
        venueName: booking.venue_name,
        venueLocation: booking.venue_location,
        title: booking.title,
        description: booking.description,
        applicantName: applicant.name || booking.applicant_name || localeCopy.copy_de00c3e48a,
        displayFacts: { creatorType: booking.creator_type || 'user', creatorName: safeString(applicant.name || booking.applicant_name),
          assignmentLabel: safeString(applicant.assignmentLabel), venueName: safeString(booking.venue_name) },
        applicantDepartmentId: applicant.departmentId,
        applicantAssignmentId: applicant.assignmentId,
        applicantAssignmentLabel: applicant.assignmentLabel || localeCopy.historicalAssignmentMissing,
        timeStart: booking.time_start,
        timeEnd: booking.time_end,
        status: booking.status,
        displayStatus: getVenueDisplayStatus(booking),
        myAction: approval.action,
        myActionLabel: approval.actionLabel,
        myApprovalAt: approval.approvedAt,
        myApprovalComment: approval.comment,
        myApprovalStepName: approval.stepName,
        myApprovalStepIndex: approval.stepIndex,
        createdAt: booking.created_at
      });
    }

    history.sort((left, right) => String(right.myApprovalAt || '').localeCompare(String(left.myApprovalAt || '')));
    const historicalIds = new Set(history.map(item => item.id));
    const authorized = await require('../models/venueBookingAuthorization').relatedRead(orgId,
      require('../../../core/services/authorizationReference').referenceFromRequest(req),
      bookings.filter(item => historicalIds.has(item.id)));
    const allowedIds = new Set(authorized.map(item => item.id));
    res.json({ status: 'success', history: history.filter(item => allowedIds.has(item.id)) });
  } catch (e) {
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

router.post('/getVenueApprovalHistoryDetail', async (req, res) => {
  try {
    const actorResult = await resolveCurrentActor(req);
    if (!actorResult.ok) {
      return res.json({ status: actorResult.status, message: actorResult.message });
    }
    let actor = actorResult.actor;
    const orgId = await getCurrentOrgId();
    if (actor.type === 'user') {
      const assignment = await resolveCurrentActorAssignment(actor, orgId);
      if (!assignment) return res.json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
      actor = Object.assign({}, actor, { assignment, profile: toRuleProfile(assignment) });
    }
    const bookingId = safeString(req.body.id);
    if (!bookingId) return res.json({ status: 'invalid_params', message: localeCopy.copy_754113ad21 });

    const booking = await venueBookingModel.getApprovalHistoryDetail(bookingId, orgId);
    if (!booking) return res.json({ status: 'not_found', message: localeCopy.copy_80886b8642 });
    const applicantAssignment = await resolveBookingApplicantAssignment(booking);
    const applicant = assignmentDisplay(applicantAssignment, booking);

    const approval = findMyVenueApproval(booking, actor);
    if (!approval) return res.json({ status: 'forbidden', message: localeCopy.copy_c4a87d8e1c });

    const snapshots = venueApprovalMultiFlow.snapshotsForFlow(
      booking.approval_snapshots_json,
      booking.approval_flow_id
    );
    const snapshotHrIds = [...new Set(snapshots.filter(item => !safeString(item.approverName))
      .map(item => safeString(item.approverHrId)).filter(Boolean))];
    const approverNameMap = {};
    if (snapshotHrIds.length) {
      const [approverRows] = await pool.query(
        'SELECT id, name FROM hr_info WHERE id IN (?) AND org_id = ?',
        [snapshotHrIds, orgId]
      );
      approverRows.forEach(row => { approverNameMap[row.id] = safeString(row.name); });
    }

    const flowSteps = venueApprovalMultiFlow.getSnapshotFlowSteps(
      booking,
      orgId,
      booking.approval_flow_id
    ).map(function(step, index) {
      return {
        stepIndex: index,
        displayFacts: { stepName: safeString(step.name) },
        stepName: safeString(step.name) || ('第' + (index + 1) + localeCopy.copy_493a127a99)
      };
    });

    const approvalEvents = snapshots.map((snapshot, index) => {
      const stepIndex = Number(snapshot.stepIndex);
      const flowStep = flowSteps[stepIndex];
      return {
        id: String(booking.id) + '-approval-' + index,
        displayFacts: {
          stepName: safeString(snapshot.stepName) || safeString(flowStep && flowStep.displayFacts.stepName),
          approverType: safeString(snapshot.approverIdentityType),
          approverName: safeString(snapshot.approverName) || safeString(approverNameMap[safeString(snapshot.approverHrId)]),
          assignmentLabel: safeString(snapshot.approverAssignmentSnapshot && snapshot.approverAssignmentSnapshot.assignmentLabel)
        },
        stepIndex: Number.isFinite(stepIndex) ? stepIndex : 0,
        stepName: safeString(snapshot.stepName) || (flowStep && flowStep.stepName) || localeCopy.copy_28b6b31abf,
        approverName: safeString(snapshot.approverName) || approverNameMap[safeString(snapshot.approverHrId)] || (snapshot.approverIdentityType === 'admin' ? '管理员' : '审批人'),
        approvedAt: safeString(snapshot.approvedAt),
        comment: safeString(snapshot.comment),
        isMine: Boolean(matchesApprovalContext(snapshot, actor)),
        approverAssignmentId: safeString(snapshot.approverAssignmentId),
        approverAssignmentLabel: safeString(snapshot.approverAssignmentSnapshot && snapshot.approverAssignmentSnapshot.assignmentLabel)
          || (snapshot.approverIdentityType === 'user' ? localeCopy.historicalAssignmentMissing : '')
      };
    });

    const orgNameMap = await resolveVenueOrgNames([
      safeString(booking.creator_org_id),
      safeString(booking.approval_org_id)
    ]);
    const totalSteps = Number(booking.approval_total_steps) || 0;
    const storedCurrentStep = Number(booking.approval_current_step);
    const snapshotCompletedSteps = snapshots.reduce((max, snapshot) => {
      const stepIndex = Number(snapshot && snapshot.stepIndex);
      return Number.isFinite(stepIndex) && stepIndex >= 0 ? Math.max(max, stepIndex + 1) : max;
    }, 0);
    const isRejected = storedCurrentStep < 0;
    const currentStep = isRejected
      ? -1
      : Math.min(totalSteps, Math.max(0, Number.isFinite(storedCurrentStep) ? storedCurrentStep : 0, snapshotCompletedSteps));
    const isApproved = !isRejected && currentStep >= totalSteps;

    const authorized = await require('../models/venueBookingAuthorization').relatedRead(orgId,
      require('../../../core/services/authorizationReference').referenceFromRequest(req), [booking]);
    if (!authorized.length) return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_c4a87d8e1c });
    res.json({
      status: 'success',
      detail: {
        id: booking.id,
        displayFacts: { creatorType: booking.creator_type || 'user', creatorName: safeString(applicant.name || booking.applicant_name),
          assignmentLabel: safeString(applicant.assignmentLabel), venueName: safeString(booking.venue_name) },
        venueName: safeString(booking.venue_name) || localeCopy.copy_bbcf12ed5f,
        venueLocation: safeString(booking.venue_location),
        orgName: orgNameMap[safeString(booking.creator_org_id)] || orgNameMap[safeString(booking.approval_org_id)] || '',
        title: safeString(booking.title),
        description: safeString(booking.description),
        userName: applicant.name || safeString(booking.applicant_name) || localeCopy.copy_de00c3e48a,
        userDept: applicant.department,
        userIdentity: applicant.identity,
        userWorkGroup: applicant.workGroup,
        applicantName: applicant.name || safeString(booking.applicant_name) || localeCopy.copy_de00c3e48a,
        applicantDepartmentId: applicant.departmentId,
        applicantAssignmentId: applicant.assignmentId,
        applicantAssignmentLabel: applicant.assignmentLabel || localeCopy.historicalAssignmentMissing,
        timeStart: booking.time_start,
        timeEnd: booking.time_end,
        status: safeString(booking.status),
        displayStatus: getVenueDisplayStatus(booking),
        approvalComment: safeString(booking.approval_comment),
        myAction: approval.action,
        myActionLabel: approval.actionLabel,
        myApprovalAt: approval.approvedAt,
        approvalProgress: booking.approval_flow_id && Number(booking.approval_total_steps) > 0 ? {
          flowId: booking.approval_flow_id,
          currentStep: currentStep,
          totalSteps: totalSteps,
          isApproved: isApproved,
          isRejected: isRejected,
          rejectStep: booking.approval_reject_step,
          flowSteps: flowSteps,
          snapshots: snapshots,
          events: approvalEvents
        } : null,
        approvalEvents: approvalEvents
      }
    });
  } catch (e) {
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

router.post('/cancelVenueBooking', async (req, res) => {
  try {
    const currentOrgId = await getCurrentOrgId();
    const actorResult = await resolveBookingUser(req, currentOrgId);
    if (!actorResult.ok) {
      return res.json({ status: actorResult.status || 'forbidden', message: actorResult.message || localeCopy.copy_4e84385ce1 });
    }
    const actor = actorResult.actor;
    const assignment = actor.assignment;
    actor.profile = toRuleProfile(assignment);
    const hrId = assignment.legacyHrId;
    const id = safeString(req.body.id);
    if (!id) return res.json({ status: 'invalid_params', message: localeCopy.copy_62d2cac4df });
    const booking = await venueBookingModel.getById(id);
    if (!booking) return res.json({ status: 'not_found', message: localeCopy.copy_3508043e2a });
    const isOwner = safeString(booking.creator_person_id)
      ? safeString(booking.creator_person_id) === safeString(actor.personId)
      : safeString(booking.user_hr_id) === hrId;
    if (!isOwner) return res.json({ status: 'forbidden', message: localeCopy.copy_31c8162e6d });
    if (safeString(booking.creator_org_id) !== currentOrgId && safeString(booking.approval_org_id) !== currentOrgId) {
      return res.json({ status: 'forbidden', message: localeCopy.copy_d76adefd6d });
    }
    if (booking.status === 'cancelled') return res.json({ status: 'invalid_state', message: localeCopy.copy_f65527e76d });
    if (booking.status === 'rejected') return res.json({ status: 'invalid_state', message: localeCopy.copy_c16837c5f9 });
    // 已通过的借用，如果已经开始（now >= timeStart），不能取消
    if (booking.status === 'approved') {
      const now = new Date();
      const timeStart = new Date(booking.time_start);
      if (now >= timeStart) {
        return res.json({ status: 'invalid_state', message: localeCopy.copy_22b06082e1 });
      }
    }
    await require('../models/venueOwnerAuthorization').perform(id, 'cancel', actor,
      require('../../../core/services/authorizationReference').referenceFromRequest(req));
    await notificationModel.deleteByTarget('booking', id);
    res.json({ status: 'success', message: localeCopy.copy_e92ecaf2f5 });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// ═══════════════════════════════════════════════════
// End Use (提前结束使用)
// ═══════════════════════════════════════════════════

router.post('/endVenueBooking', async (req, res) => {
  try {
    const currentOrgId = await getCurrentOrgId();
    const actorResult = await resolveBookingUser(req, currentOrgId);
    if (!actorResult.ok) {
      return res.json({ status: actorResult.status || 'forbidden', message: actorResult.message || localeCopy.copy_bba7f8b8ba });
    }
    const actor = actorResult.actor;
    const assignment = actor.assignment;
    const hrId = assignment.legacyHrId;
    const id = safeString(req.body.id);
    if (!id) return res.json({ status: 'invalid_params', message: localeCopy.copy_62d2cac4df });
    const booking = await venueBookingModel.getById(id);
    if (!booking) return res.json({ status: 'not_found', message: localeCopy.copy_3508043e2a });
    const isOwner = safeString(booking.creator_person_id)
      ? safeString(booking.creator_person_id) === safeString(actor.personId)
      : safeString(booking.user_hr_id) === hrId;
    if (!isOwner) return res.json({ status: 'forbidden', message: localeCopy.copy_31c8162e6d });
    if (safeString(booking.creator_org_id) !== currentOrgId && safeString(booking.approval_org_id) !== currentOrgId) {
      return res.json({ status: 'forbidden', message: localeCopy.copy_d76adefd6d });
    }
    if (booking.status !== 'approved') return res.json({ status: 'invalid_state', message: localeCopy.copy_38b3e3a11c });

    const now = new Date();
    const timeStart = new Date(booking.time_start);
    const timeEnd = new Date(booking.time_end);

    if (now < timeStart) {
      return res.json({ status: 'invalid_state', message: localeCopy.copy_9aa2375ba5 });
    }
    if (now >= timeEnd) {
      return res.json({ status: 'invalid_state', message: localeCopy.copy_2012c1a0a5 });
    }

    // Set time_end to now (early end)
    const dbTimeEnd = nowMysqlUtc();
    actor.assignment = assignment;
    await require('../models/venueOwnerAuthorization').perform(id, 'update', actor,
      require('../../../core/services/authorizationReference').referenceFromRequest(req), dbTimeEnd);
    res.json({ status: 'success', message: localeCopy.copy_26f5cb7f15 });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_bba7f8b8ba });
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

module.exports = router;
