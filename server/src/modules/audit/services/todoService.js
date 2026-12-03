const localeCopy = require('../../../locales/zh-CN/generated/modules/audit/services/todoService');
const { safeString } = require('../../../utils/helpers');
const submissionStepModel = require('../models/auditSubmissionStep');
const messageDataModel = require('../models/messageData');
const venueApprovalMultiFlow = require('../../venue/services/venueApprovalMultiFlow');
const venueBookingRuleModel = require('../../venue/models/venueBookingRule');
const { evaluateBookingRules } = require('../../venue/services/venueBookingRuleAuthorization');
const {
  resolveCurrentActorAssignment,
  resolveBookingApplicantAssignment,
  toRuleProfile
} = require('../../venue/services/venueAssignmentContext');
const { getUserScoringTasks } = require('../../scoring/services/scoringTaskService');
const { loadEffectivePermissions } = require('../../../core/services/adminPermissions');
const { memo, measure } = require('../../../utils/requestWork');
const messageCopy = require('../../../locales/zh-CN/modules/messagePerformance');

function groupBy(items, keyName) {
  const map = new Map();
  for (const item of items) {
    const key = item[keyName];
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

function buildHrMap(rows) {
  const map = new Map();
  for (const row of rows) map.set(row.id, row);
  return map;
}

async function listAuditItems(actor, orgId, countOnly, reference) {
  if (actor.type !== 'user') return [];
  const qualified = await submissionStepModel.getPendingByApprover(actor, null, { unsorted: true });
  if (!qualified.length) return [];
  const steps = await require('../models/todoAuthorization').filterAuditSteps(qualified, orgId, actor.contextId, reference);
  if (countOnly) return steps.map(step => ({ id: 'audit:' + safeString(step.id), category: 'audit' }));
  const submitterIds = [...new Set(steps.map((item) => item.submitted_by).filter(Boolean))];
  const submitters = await messageDataModel.getHrPeople(submitterIds, orgId);
  const submitterMap = buildHrMap(submitters);
  return steps.map((step) => {
    const submitter = submitterMap.get(step.submitted_by);
    return {
      id: 'audit:' + safeString(step.id),
      type: 'todo',
      sourceType: 'audit_approval',
      displayFacts: { businessTitle: safeString(step.title || step.submission_number),
        submitterName: safeString(submitter && submitter.name), stepOrder: Number(step.sort_order) || null,
        currentStepOrder: Number(step.sort_order) || null, currentStepName: safeString(step.step_name) },
      title: safeString(step.title || step.submission_number || localeCopy.copy_ee071473de),
      description: localeCopy.copy_6438951f7d + safeString((submitter && submitter.name) || localeCopy.copy_de00c3e48a) +
        localeCopy.copy_80f5cda995 + safeString(step.sort_order) + localeCopy.copy_493a127a99,
      category: 'audit',
      targetType: 'submission',
      targetId: safeString(step.submission_id),
      targetUrl: '/subpackages/audit/pages/submissionDetail/submissionDetail?id=' + safeString(step.submission_id),
      createdAt: step.created_at,
      dueAt: null
    };
  });
}

async function listVenueItems(actor, orgId, countOnly, reference) {
  const bookings = await messageDataModel.getPendingVenueBookings(orgId);
  if (!bookings.length) return [];
  const allowed = await require('../models/todoAuthorization').prepareRelated(orgId, actor.contextId, reference);
  const { resource } = require('../../venue/models/venueBookingResource');
  const applicantIds = [...new Set(bookings.map((item) => item.user_hr_id).filter(Boolean))];
  const applicantMap = buildHrMap(countOnly ? [] : await messageDataModel.getHrPeople(applicantIds, orgId));
  const venueIds = Array.from(new Set(bookings.filter(item => !((item.approval_flow_id || item.approval_flow_state_json) && Number(item.approval_total_steps) > 0)).map(item => item.venue_id))).sort();
  const rulesByVenue = await memo('todoVenueRules:' + orgId + ':' + JSON.stringify(venueIds), async () =>
    groupBy(await venueBookingRuleModel.getByVenueIdsForOrg(venueIds, orgId), 'venue_id'));
  let contextualActor = actor;
  if (actor.type === 'user') {
    const assignment = await resolveCurrentActorAssignment(actor, orgId);
    if (!assignment) return [];
    contextualActor = Object.assign({}, actor, { assignment, profile: toRuleProfile(assignment) });
  }

  const items = [];
  for (const booking of bookings) {
    if (!allowed(resource(booking, orgId))) continue;
    const isFlowBooking = Boolean(
      (booking.approval_flow_id || booking.approval_flow_state_json)
      && Number(booking.approval_total_steps) > 0
    );
    let currentStepName = '';
    let currentStepOrder = null;
    let applicant = applicantMap.get(booking.user_hr_id) || null;
    if (isFlowBooking) {
      const authorization = await venueApprovalMultiFlow.evaluateActorEligibility(
        booking,
        contextualActor,
        orgId
      );
      if (!authorization.ok) continue;
      const summary = authorization.summary || { flowSummary: [] };
      const firstActive = (summary.flowSummary || []).find((item) => item.active && !item.completed);
      currentStepName = safeString(firstActive && firstActive.stepName);
      if (firstActive && Number.isInteger(firstActive.stepIndex) && firstActive.stepIndex >= 0) currentStepOrder = firstActive.stepIndex + 1;
      applicant = authorization.applicantHrInfo || applicant;
    } else {
      const applicantAssignment = await memo('bookingApplicant:' + orgId + ':' + booking.id, () => resolveBookingApplicantAssignment(booking));
      if (!applicantAssignment) continue;
      const rules = rulesByVenue.get(booking.venue_id) || [];
      if (!evaluateBookingRules(rules, contextualActor)) continue;
      applicant = toRuleProfile(applicantAssignment);
    }
    if (countOnly) { items.push({ id: 'venue:' + safeString(booking.id), category: 'venue' }); continue; }
    items.push({
      id: 'venue:' + safeString(booking.id),
      type: 'todo',
      sourceType: 'venue_approval',
      displayFacts: { businessTitle: safeString(booking.title), venueName: safeString(booking.venue_name),
        applicantName: safeString(applicant && applicant.name), currentStepName, currentStepOrder,
        startTime: require('../../../utils/dateTime').toIsoUtc(booking.time_start), endTime: require('../../../utils/dateTime').toIsoUtc(booking.time_end),
        stepOrder: Number.isFinite(Number(booking.approval_current_step)) ? Number(booking.approval_current_step) + 1 : null },
      title: safeString(booking.title || localeCopy.copy_592351d93c),
      description: localeCopy.copy_d18a11f195 + safeString(booking.venue_name || localeCopy.copy_de00c3e48a) +
        localeCopy.copy_70c04ce8e3 + safeString((applicant && applicant.name) || localeCopy.copy_de00c3e48a) +
        ' · ' + safeString(currentStepName || (localeCopy.copy_93c50c01c0 + (Number(booking.approval_current_step) + 1) + localeCopy.copy_493a127a99)),
      category: 'venue',
      targetType: 'booking',
      targetId: safeString(booking.id),
      targetUrl: '/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals',
      createdAt: booking.created_at,
      dueAt: booking.time_start || null
    });
  }
  if (!countOnly && items.length) {
    const timeRows = items.map(item => ({ id: item.targetId, time_start: item.displayFacts.startTime, time_end: item.displayFacts.endTime }));
    await require('../../../middleware/timeReviewPresentation').annotateTimeReviewPresentation(timeRows);
    for (let index = 0; index < items.length; index += 1) {
      if (timeRows[index].time_startReviewStatus) items[index].displayFacts.startTimeReviewStatus = timeRows[index].time_startReviewStatus;
      if (timeRows[index].time_endReviewStatus) items[index].displayFacts.endTimeReviewStatus = timeRows[index].time_endReviewStatus;
    }
  }
  return items;
}

async function listScoringItems(actor, orgId, countOnly, reference) {
  if (actor.type !== 'user') return [];
  const allowed = await require('../models/todoAuthorization').prepareRelated(orgId, actor.contextId, reference);
  const { targetResource } = require('../../scoring/models/participationAuthorization');
  const tasks = await getUserScoringTasks(actor.profile, null, actor, target => allowed(targetResource(target, orgId)));
  if (countOnly) return tasks.map(task => ({ id: 'scoring:' + safeString(task.activity.id), category: 'scoring' }));
  return tasks.map(task => ({
    id: 'scoring:' + safeString(task.activity.id),
    type: 'todo',
    sourceType: 'scoring_task',
    displayFacts: { businessTitle: safeString(task.activity.name), pendingCount: Number(task.pendingCount) || 0,
      deadline: task.dueAt || null },
    title: safeString(task.activity.name || localeCopy.copy_33a502217d),
    description: localeCopy.copy_50fc130639 + task.pendingCount + localeCopy.copy_67a5467bc2,
    category: 'scoring',
    targetType: 'score_activity',
    targetId: safeString(task.activity.id),
    targetUrl: '/subpackages/workspace/pages/home/home?subApp=scoring&activityId=' + encodeURIComponent(task.activity.id),
    createdAt: task.activity.created_at,
    dueAt: task.dueAt
  }));
}

async function listHrProfileItems(actor, orgId, countOnly, reference) {
  let records = reference ? await require('../../../core/models/hrAuthorization').reviewTodos(reference, orgId, actor.contextId) : null;
  if (!records) {
    if (!reference && await require('../../../core/models/authorizationBusinessRoute').isEnforced('/listHrProfileAdminData', orgId)) return [];
    if (actor.type !== 'admin') return [];
    const effective = await loadEffectivePermissions(actor.profile, orgId);
    if (!effective.permissions || effective.permissions['hr.profile_review'] !== true) return [];
    records = await messageDataModel.getPendingHrProfiles(orgId);
  }
  if (countOnly) return records.map(record => ({ id: 'hr-profile:' + safeString(record.id), category: 'hr' }));
  return records.map((record) => ({
    id: 'hr-profile:' + safeString(record.id),
    type: 'todo',
    sourceType: 'hr_profile_review',
    displayFacts: { businessTitle: safeString(record.name), memberName: safeString(record.name) },
    title: safeString(record.name || localeCopy.copy_0a1d44e805),
    description: messageCopy.profileReviewDescription,
    category: 'hr',
    targetType: 'hr_profile',
    targetId: safeString(record.hr_id),
    targetUrl: '/subpackages/scoring/pages/admin/admin?subApp=hr',
    createdAt: record.requested_at || record.updated_at,
    dueAt: null
  }));
}

function compareTodo(a, b) {
  const ad = a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY;
  const bd = b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY;
  if (ad !== bd) return ad - bd;
  const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
  const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (at !== bt) return bt - at;
  return String(a.id).localeCompare(String(b.id));
}

async function listAll(actor, orgId, options) {
  const countOnly = options && options.countOnly === true;
  const [auditItems, venueItems, scoringItems, hrItems] = await Promise.all([
    measure('todo.audit', () => listAuditItems(actor, orgId, countOnly, options && options.authorizationReference)),
    measure('todo.venue', () => listVenueItems(actor, orgId, countOnly, options && options.authorizationReference)),
    measure('todo.scoring', () => listScoringItems(actor, orgId, countOnly, options && options.authorizationReference)),
    measure('todo.hr', () => listHrProfileItems(actor, orgId, countOnly, options && options.authorizationReference))
  ]);
  const items = auditItems.concat(venueItems, scoringItems, hrItems);
  return options && options.unsorted ? items : items.sort(compareTodo);
}

module.exports = { listAll, compareTodo };
