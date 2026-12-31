'use strict';

const pool = require('../../../config/db');
const { safeString } = require('../../../utils/helpers');
const scoreActivity = require('../models/scoreActivity');
const scoringTargets = require('../models/scoringTargets');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const participantService = require('./participants');

function parseList(value, keepEmpty = false) {
  const normalize = items => items.filter(item => typeof item === 'string')
    .map(safeString).filter(item => keepEmpty || item);
  if (Array.isArray(value)) return normalize(value);
  if (!value) return [];
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? normalize(parsed) : [];
  } catch (_) {
    return [];
  }
}

const { matchesScorer, matchesTarget: matchesPerson, assignment, targetCriteria, relativeKey } = require('../utils/participantScope');
const { groupRowsBy } = require('../utils/groupRows');
const { clauseWeights } = require('../utils/expectedTemplateWeights');

function matchesTarget(clause, scorer, target) {
  if (scoringTargets.isObject(target)) return scoringTargets.matchesObjectClause(clause, target);
  return matchesPerson(clause, scorer, target);
}

// 本条款中，只有“与自己相同”的条件取决于评分人。按这些维度分组后，
// 同组任一非本人的评分人均可代表该组判断是否应评，实际得分仍取自完整答卷。
function eligibleScorers(clause, scorers) {
  const type = clause.scopeType || clause.scope_type;
  const criteria = type === 'assignments' ? null : targetCriteria(clause);
  const keyOf = relativeKey(criteria);
  if (!keyOf) return () => scorers;
  const groups = groupRowsBy(scorers, keyOf);
  return target => groups.get(keyOf(target));
}

function buildExpectedTemplateWeights(scorers, targets, rules, currentWeights) {
  const expectedByTarget = new Map();
  for (const target of targets || []) expectedByTarget.set(safeString(target.id), new Map());
  if (!expectedByTarget.size) return expectedByTarget;
  let byAssignment;
  for (const rule of rules || []) {
    const active = (scorers || []).filter(scorer => matchesScorer(rule, scorer));
    if (!active.length) continue;
    for (const clause of rule.clauses || []) {
      if (!clause.templateConfigs.length) continue;
      const weights = clauseWeights(rule.id, clause.templateConfigs, currentWeights);
      let candidates;
      let selected = targets;
      if (clause.scopeType === 'assignments' && Array.isArray(clause.targetAssignmentIds)) {
        byAssignment ||= groupRowsBy(targets, assignment);
        selected = clause.targetAssignmentIds.flatMap(id => byAssignment.get(id) || []);
      }
      for (const target of selected) {
        if (scoringTargets.isObject(target)) {
          if (!scoringTargets.matchesObjectClause(clause, target)) continue;
        } else {
          candidates ||= eligibleScorers(clause, active);
          const group = candidates(target);
          if (!group) continue;
          const scorer = rule.allowSelfAssessment ? group[0]
            : group.find(person => safeString(person.personId) !== safeString(target.personId));
          if (!scorer || !matchesPerson(clause, scorer, target)) continue;
        }
        const expected = expectedByTarget.get(safeString(target.id));
        for (const [key, weight] of weights) expected.set(key, weight);
      }
    }
  }
  return expectedByTarget;
}

async function loadExpectedTemplateWeights(activityId, orgId, activity, connection = pool) {
  const resolvedActivity = activity || await scoreActivity.getById(activityId, connection, orgId);
  const weights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(activityId, orgId, connection);
  // 使用当前权重查询带回的同一份规则，不另查条款或假设条款存在排序列。
  const rules = new Map();
  const clauses = new Map();
  for (const row of weights.planRows) {
    if (!rules.has(row.ruleId)) rules.set(row.ruleId, {
      id: row.ruleId,
      scorerSelection: row.scorerSelection, scorerCriteria: row.scorerCriteria,
      scorerAssignmentIds: parseList(row.scorerAssignmentIds),
      scorerDepartmentId: row.scorerDepartmentId,
      scorerIdentityId: row.scorerIdentityId,
      natureIds: row.scorerNatureIds,
      allowSelfAssessment: row.allowSelfAssessment,
      clauses: []
    });
    if (!clauses.has(row.clauseId)) {
      const clause = {
        targetCriteria: row.targetCriteria, targetAssignmentIds: row.targetAssignmentIds,
        scopeType: row.scopeType, targetIdentityId: row.targetIdentityId,
        natureIds: row.clauseNatureIds, objectIds: parseList(row.objectIds),
        groupNames: parseList(row.groupNames, true), templateConfigs: []
      };
      clauses.set(row.clauseId, clause);
      rules.get(row.ruleId).clauses.push(clause);
    }
    clauses.get(row.clauseId).templateConfigs.push({ templateId: row.templateId, weight: row.weight });
  }
  if (!rules.size) return { weights, expectedByTarget: new Map() };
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
  return {
    weights,
    expectedByTarget: buildExpectedTemplateWeights(scorers, targets, [...rules.values()], weights)
  };
}

module.exports = {
  matchesScorer,
  matchesTarget,
  buildExpectedTemplateWeights,
  loadExpectedTemplateWeights
};
