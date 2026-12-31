const { safeString } = require('../../../utils/helpers');
const scoreActivityModel = require('../models/scoreActivity');
const rateRuleModel = require('../models/rateRule');
const rateRuleClauseModel = require('../models/rateRuleClause');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const scoreRecordModel = require('../models/scoreRecord');
const participantService = require('./participants');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const { memo, getState } = require('../../../utils/requestWork');
const { getSystemDate, parseSystemDateTime } = require('../../../utils/dateTime');
const systemConfig = require('../../../core/models/systemConfig');
const scope = require('../utils/participantScope');
const { createTaskDirectory } = require('../utils/taskDirectory');
const activityExtension = require('../models/activityExtension');
const scoringTargets = require('../models/scoringTargets');

function buildDueAt(endDate, timezoneOffset = 8) {
  const text = endDate instanceof Date ? endDate.toISOString().slice(0, 10) : String(endDate || '').slice(0, 10);
  const date = parseSystemDateTime(text + ' 23:59:59', timezoneOffset);
  if (!date) return null;
  date.setUTCMilliseconds(999);
  return date;
}

function isActivityActionable(activity, now, timezoneOffset = 8) {
  if (!activity || activity.is_paused) return false;
  const today = getSystemDate(now, timezoneOffset);
  const start = activity.start_date ? String(activity.start_date).slice(0, 10) : '';
  const end = activity.end_date ? String(activity.end_date).slice(0, 10) : '';
  if (start && today < start) return false;
  if (end && today > end) return false;
  return true;
}

function buildClauseScope(clause) {
  try {
    const fields = scope.targetFields(clause);
    if (!fields.targetCriteria && !fields.targetAssignmentIds) return null;
    // 旧范围已转换成四维条件，不能再按旧列名解析一次。
    return { scopeType: fields.targetAssignmentIds ? 'assignments' : 'criteria', ...fields };
  } catch (error) {
    // 旧性质条件损坏时仍不匹配，不把缺失的条件当成全员。
    if (error.code === 'identity_natures_required') return null;
    throw error;
  }
}

function loadTaskScopes(orgId, activity, rule) {
  const key = JSON.stringify([orgId, activity.id, rule.id, activity.target_kind]);
  return memo('scoreTodoScopes:' + key, async () => {
    const clauses = await rateRuleClauseModel.getByRuleId(rule.id);
    if (!clauses.length) return [];
    const configs = await clauseTemplateConfigModel.getByClauseIds(clauses.map(item => item.id));
    const configuredIds = new Set(configs.map(item => item.clause_id));
    const configured = clauses.filter(clause => configuredIds.has(clause.id));
    if (activity.target_kind === 'object') {
      const parseList = value => typeof value === 'string' ? JSON.parse(value) : value || [];
      return configured.map(clause => ({
        scopeType: clause.scope_type, objectIds: parseList(clause.object_ids), groupNames: parseList(clause.group_names)
      }));
    }
    const all = configured.find(clause => clause.scope_type === 'all_people' && clause.nature_ids == null);
    return all ? [buildClauseScope(all)] : configured.map(buildClauseScope).filter(Boolean);
  });
}

async function completionTargets(scorer, activityId, batch) {
  if (!batch) return scoreRecordModel.getCompletionTargets(scorer, activityId);
  // 只在这一组收件人中共享，整组均无适用规则时不读分数记录。
  if (!batch.completions) {
    batch.completions = scoreRecordModel.getBatchCompletionTargets(activityId, batch.assignmentIds);
  }
  return (await batch.completions).get(scorer.assignment_id) || [];
}

async function getUserScoringTask(hrRecord, activityOverride, nowOverride, actorOverride, canCreateTarget, batch) {
  if (!hrRecord || !hrRecord.id || !actorOverride || !safeString(actorOverride.assignmentId)) return null;
  const now = nowOverride || new Date();
  const orgId = await getCurrentOrgId();
  const activity = activityOverride || await memo('scoreActivity:' + orgId, () => scoreActivityModel.getCurrent());
  if (!activity || activity.is_paused) return null;
  const config = await memo('todoTimezone', () => systemConfig.get());
  const timezoneOffset = config && config.timezone != null ? Number(config.timezone) : 8;
  const midnight = parseSystemDateTime(getSystemDate(now, timezoneOffset) + ' 00:00:00', timezoneOffset);
  const work = getState();
  if (work && midnight) work.nextBusinessBoundary = Math.min(work.nextBusinessBoundary || Infinity, midnight.getTime() + 86400000);
  if (!isActivityActionable(activity, now, timezoneOffset)) return null;
  const granularity = participantService.normalizeGranularity();
  const actor = actorOverride;
  const recipients = batch ? await participantService.notificationParticipants(orgId) : null;
  const scorer = recipients
    ? await participantService.resolveActorParticipant(orgId, actor, granularity, recipients)
    : await memo('scoreTodoActor:' + JSON.stringify([orgId, actor.personId, actor.membershipId, actor.assignmentId, granularity]),
      () => participantService.resolveActorParticipant(orgId, actor, granularity));
  if (!scorer) return null;
  const assignmentFacts = participantService.buildAssignmentFacts(scorer);
  if (!activityExtension.visible(activity, { active: true, assignment: { ...assignmentFacts, id: actor.assignmentId, natureId: assignmentFacts.assignmentNature } })) return null;

  const resolveRule = () => rateRuleModel.getForScorer(activity.id, scorer);
  // 群发已按任职去重，复用规则目录即可，不再为每个收件人保留一份结果。
  const rule = batch ? await resolveRule()
    : await memo('scoreRule:' + orgId + ':' + activity.id + ':' + actor.assignmentId, resolveRule);
  if (!rule || !rule.is_active) return null;

  const scopedClauses = await loadTaskScopes(orgId, activity, rule);
  if (!scopedClauses.length) return null;
  // 同一批通知只共用活动目录。各任职的已交记录和逐项授权仍分别读取和判断。
  const objects = activity.target_kind === 'object';
  const [targets, records] = await Promise.all([
    objects
      ? memo('scoreTodoObjects:' + JSON.stringify([orgId, activity.id]), () => scoringTargets.listTargets(orgId, activity))
      : recipients ? recipients.rows : participantService.listParticipants(orgId, granularity),
    completionTargets(scorer, activity.id, batch)
  ]);
  if (objects) {
    const scored = new Set(records.map(record => record.target_subject_key));
    let expectedCount = 0, pendingCount = 0;
    for (const target of targets) {
      if (target.isAvailable === false) continue;
      if (!scopedClauses.some(clause => scoringTargets.matchesObjectClause(clause, target))) continue;
      if (canCreateTarget && !canCreateTarget(target)) continue;
      expectedCount++;
      if (!scored.has('object:' + target.id)) pendingCount++;
    }
    return pendingCount ? { activity, pendingCount, expectedCount, dueAt: buildDueAt(activity.end_date, timezoneOffset) } : null;
  }
  const resolveRecordParticipantId = participantService.createRecordParticipantResolver();
  const scoredIds = new Set(
    records.map((item) => resolveRecordParticipantId(item, 'target')).filter(Boolean)
  );
  const directory = await memo('scoreTargetIndex:' + orgId, () => createTaskDirectory(targets));
  const expectedIds = new Set();
  let pendingCount = 0;
  for (const target of directory.forClauses(scorer, scopedClauses)) {
    if (!scopedClauses.some(clause => scope.matchesTarget(clause, scorer, target))) continue;
    if (!rule.allow_self_assessment && participantService.isSameNaturalPerson(target, scorer)) continue;
    if (canCreateTarget && !canCreateTarget(target)) continue;
    if (expectedIds.has(target.id)) continue;
    expectedIds.add(target.id);
    if (!scoredIds.has(target.id)) pendingCount++;
  }
  if (!pendingCount) return null;
  const dueAt = buildDueAt(activity.end_date, timezoneOffset);
  return {
    activity,
    pendingCount,
    expectedCount: expectedIds.size,
    dueAt
  };
}

async function getUserScoringTasks(hrRecord, now, actor, canCreateTarget) {
  const orgId = await getCurrentOrgId();
  const activities = await memo('scoringActivities:' + orgId, () => scoreActivityModel.getAll());
  const tasks = [];
  for (const activity of activities) {
    const task = await getUserScoringTask(hrRecord, activity, now, actor, canCreateTarget);
    if (task) tasks.push(task);
  }
  return tasks;
}

module.exports = { getUserScoringTask, getUserScoringTasks, buildDueAt, isActivityActionable };
