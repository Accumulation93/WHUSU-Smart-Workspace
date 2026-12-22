'use strict';

const pool = require('../../../config/db');
const { safeString } = require('../../../utils/helpers');
const natureCondition = require('../utils/natureCondition');
const scoringTargets = require('../models/scoringTargets');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const participantService = require('./participants');

function parseList(value) {
  if (Array.isArray(value)) return value.map(safeString).filter(Boolean);
  if (!value) return [];
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(safeString).filter(Boolean) : [];
  } catch (_) {
    return [];
  }
}

function matchesScorer(rule, participant) {
  if (!rule || !participant) return false;
  if (rule.scorerSelection === 'assignments') {
    return rule.scorerAssignmentIds.includes(safeString(participant.assignmentId || participant.assignment_id || participant.id));
  }
  return safeString(participant.departmentId || participant.department_id) === safeString(rule.scorerDepartmentId)
    && safeString(participant.identityId || participant.identity_id) === safeString(rule.scorerIdentityId)
    && natureCondition.matches(rule.natureIds, participant);
}

function matchesTarget(clause, scorer, target) {
  if (scoringTargets.isObject(target)) return scoringTargets.matchesObjectClause(clause, target);
  if (!natureCondition.matches(clause.natureIds, target)) return false;
  const departmentId = safeString(target.departmentId);
  const identityId = safeString(target.identityId);
  const workGroupId = safeString(target.workGroupId);
  const scorerDepartmentId = safeString(scorer.departmentId);
  const scorerWorkGroupId = safeString(scorer.workGroupId);
  if (clause.scopeType === 'same_department_identity') {
    return Boolean(departmentId && departmentId === scorerDepartmentId
      && identityId === safeString(clause.targetIdentityId));
  }
  if (clause.scopeType === 'same_department_all') {
    return Boolean(departmentId && departmentId === scorerDepartmentId);
  }
  if (clause.scopeType === 'same_work_group_identity') {
    return Boolean(workGroupId && departmentId === scorerDepartmentId && workGroupId === scorerWorkGroupId
      && identityId === safeString(clause.targetIdentityId));
  }
  if (clause.scopeType === 'same_work_group_all') {
    return Boolean(workGroupId && departmentId === scorerDepartmentId && workGroupId === scorerWorkGroupId);
  }
  if (clause.scopeType === 'identity_only') {
    return Boolean(identityId && identityId === safeString(clause.targetIdentityId));
  }
  return clause.scopeType === 'all_people';
}

function buildExpectedTemplateWeights(scorers, targets, rules, currentWeights) {
  const expectedByTarget = new Map();
  (targets || []).forEach((target) => expectedByTarget.set(safeString(target.id), new Map()));
  (rules || []).forEach((rule) => {
    const ruleScorers = (scorers || []).filter((scorer) => matchesScorer(rule, scorer));
    if (!ruleScorers.length) return;
    (rule.clauses || []).forEach((clause) => {
      if (!clause.templateConfigs.length) return;
      (targets || []).forEach((target) => {
        const targetId = safeString(target.id);
        const hasEvaluator = ruleScorers.some((scorer) => {
          if (!matchesTarget(clause, scorer, target)) return false;
          if (!scoringTargets.isObject(target) && !rule.allowSelfAssessment
            && safeString(scorer.personId) === safeString(target.personId)) return false;
          return true;
        });
        if (!hasEvaluator) return;
        if (!expectedByTarget.has(targetId)) expectedByTarget.set(targetId, new Map());
        const expected = expectedByTarget.get(targetId);
        clause.templateConfigs.forEach((config) => {
          const key = safeString(rule.id) + '::' + safeString(config.templateId);
          const currentWeight = currentWeights instanceof Map ? currentWeights.get(key) : undefined;
          expected.set(key, currentWeight === undefined ? Number(config.weight) : Number(currentWeight));
        });
      });
    });
  });
  return expectedByTarget;
}

async function loadExpectedTemplateWeights(activityId, orgId, activity, connection = pool) {
  const resolvedActivity = activity || (await connection.query(
    'SELECT id, target_kind FROM score_activities WHERE id = ? AND org_id = ?',
    [activityId, orgId]
  ))[0][0];
  const [ruleRows] = await connection.query(
    `SELECT id, scorer_department_id, scorer_identity_id, scorer_selection,
            scorer_assignment_ids, nature_ids, allow_self_assessment
       FROM rate_target_rules
      WHERE activity_id = ? AND org_id = ? AND is_active = 1`,
    [activityId, orgId]
  );
  if (!ruleRows.length) return { weights: new Map(), expectedByTarget: new Map() };
  const ruleIds = ruleRows.map((item) => safeString(item.id)).filter(Boolean);
  const placeholders = ruleIds.map(() => '?').join(',');
  const [clauseRows] = await connection.query(
    `SELECT id, rule_id, scope_type, target_identity_id, nature_ids,
            object_ids, group_names
       FROM rate_rule_clauses
      WHERE org_id = ? AND rule_id IN (${placeholders})
      ORDER BY rule_id, sort_order, id`,
    [orgId, ...ruleIds]
  );
  const clauseIds = clauseRows.map((item) => safeString(item.id)).filter(Boolean);
  const configRows = clauseIds.length
    ? (await connection.query(
      `SELECT clause_id, template_id, weight, sort_order
         FROM clause_template_configs
        WHERE org_id = ? AND clause_id IN (${clauseIds.map(() => '?').join(',')})
        ORDER BY clause_id, sort_order, id`,
      [orgId, ...clauseIds]
    ))[0]
    : [];
  const configsByClause = new Map();
  configRows.forEach((row) => {
    const clauseId = safeString(row.clause_id);
    if (!configsByClause.has(clauseId)) configsByClause.set(clauseId, []);
    configsByClause.get(clauseId).push({
      templateId: safeString(row.template_id),
      weight: Number(row.weight),
      sortOrder: Number(row.sort_order || 0)
    });
  });
  const clausesByRule = new Map();
  clauseRows.forEach((row) => {
    const ruleId = safeString(row.rule_id);
    if (!clausesByRule.has(ruleId)) clausesByRule.set(ruleId, []);
    clausesByRule.get(ruleId).push({
      scopeType: safeString(row.scope_type),
      targetIdentityId: safeString(row.target_identity_id),
      natureIds: row.nature_ids,
      objectIds: parseList(row.object_ids),
      groupNames: parseList(row.group_names),
      templateConfigs: configsByClause.get(safeString(row.id)) || []
    });
  });
  const rules = ruleRows.map((row) => ({
    id: safeString(row.id),
    scorerDepartmentId: safeString(row.scorer_department_id),
    scorerIdentityId: safeString(row.scorer_identity_id),
    scorerSelection: safeString(row.scorer_selection) || 'conditions',
    scorerAssignmentIds: parseList(row.scorer_assignment_ids),
    natureIds: row.nature_ids,
    allowSelfAssessment: Number(row.allow_self_assessment) !== 0,
    clauses: clausesByRule.get(safeString(row.id)) || []
  }));
  const scorerRows = await participantService.listParticipants(orgId, 'assignment', connection);
  const scorers = scorerRows.map((row) => ({
    id: safeString(row.id),
    assignmentId: safeString(row.assignment_id || row.id),
    departmentId: safeString(row.department_id),
    identityId: safeString(row.identity_id),
    workGroupId: safeString(row.work_group_id),
    assignmentNature: safeString(row.assignment_kind),
    personId: safeString(row.person_id)
  }));
  const targets = resolvedActivity && resolvedActivity.target_kind === 'object'
    ? await scoringTargets.listTargets(orgId, resolvedActivity, connection)
    : scorers;
  const weights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(activityId, orgId, connection);
  return {
    weights,
    expectedByTarget: buildExpectedTemplateWeights(scorers, targets, rules, weights)
  };
}

module.exports = {
  matchesScorer,
  matchesTarget,
  buildExpectedTemplateWeights,
  loadExpectedTemplateWeights
};
