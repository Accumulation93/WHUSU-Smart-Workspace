'use strict';

const pool = require('../../../config/db');
const { safeString } = require('../../../utils/helpers');
const natureCondition = require('../utils/natureCondition');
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
  const resolvedActivity = activity || await scoreActivity.getById(activityId, connection, orgId);
  const weights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(activityId, orgId, connection);
  // 使用当前权重查询带回的同一份规则，不另查条款或假设条款存在排序列。
  const rules = new Map();
  const clauses = new Map();
  for (const row of weights.planRows) {
    if (!rules.has(row.ruleId)) rules.set(row.ruleId, {
      id: row.ruleId,
      scorerSelection: row.scorerSelection,
      scorerAssignmentIds: parseList(row.scorerAssignmentIds),
      scorerDepartmentId: row.scorerDepartmentId,
      scorerIdentityId: row.scorerIdentityId,
      natureIds: row.scorerNatureIds,
      allowSelfAssessment: row.allowSelfAssessment,
      clauses: []
    });
    if (!clauses.has(row.clauseId)) {
      const clause = {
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
