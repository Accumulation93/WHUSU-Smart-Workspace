'use strict';
const participantScope = require('../utils/participantScope');


const crypto = require('crypto');
const { safeString } = require('../../../utils/helpers');
const { questionBasisSignature, scoringBasisSignature } = require('../utils/questionBasis');
const impactModel = require('../models/rescoreImpact');

function parseJson(value, fallback) {
  if (value && typeof value === 'object') return value;
  if (!value || typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value);
  } catch (_) {
    return fallback;
  }
}

function stringList(value, keepEmpty = false) {
  const source = parseJson(value, []);
  return (Array.isArray(source) ? source : []).map(safeString).filter(item => keepEmpty || item).sort();
}

function natureList(value) {
  if (value === null || value === undefined) return null;
  const source = parseJson(value, value);
  return Array.isArray(source) ? source.map(safeString).filter(Boolean).sort() : null;
}

function normalizePolicy(policy) {
  return {
    scopeType: safeString(policy && policy.scopeType),
    templateIds: stringList(policy && policy.templateIds),
    maxPercent: Number(policy && policy.maxPercent)
  };
}

function sortPolicies(policies) {
  return (Array.isArray(policies) ? policies : []).map(normalizePolicy)
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
}

function clauseBasis(clause, policies = []) {
  const configs = Array.isArray(clause.templateConfigs) ? clause.templateConfigs : [];
  return {
    ...(['criteria', 'assignments'].includes(clause.scopeType) ? participantScope.targetFields(clause) : {}),
    scopeType: safeString(clause.scopeType),
    targetIdentityId: safeString(clause.targetIdentityId),
    natureIds: natureList(clause.natureIds),
    objectIds: stringList(clause.objectIds),
    groupNames: stringList(clause.groupNames, true),
    requireAllComplete: clause.requireAllComplete === true || Number(clause.requireAllComplete) === 1,
    templates: configs.filter(config => config.mode !== 'objective').map((config) => ({
      templateId: safeString(config.templateId),
      calculationMethod: safeString(config.calculationMethod) || 'weighted_average',
      trimHighCount: Number(config.trimHighCount || 0),
      trimLowCount: Number(config.trimLowCount || 0)
    })).sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
    unknownRatioPolicies: sortPolicies(policies)
  };
}

// 纯客观范围也有条款行，但没有主观答卷。新增和已存规则统一只比较主观范围，客观项单独核对。
function subjectiveClauses(clauses) {
  return clauses.map(clause => clauseBasis(clause, clause.unknownRatioPolicies))
    .filter(clause => clause.templates.length)
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
}

function ruleBasisFromInput(input) {
  return {
    activityId: safeString(input.activityId),
    scorerSelection: input.scorerSelection || 'conditions',
    ...(input.scorerSelection === 'criteria' ? participantScope.scorerFields(input) : {}),
    scorerAssignmentIds: input.scorerSelection === 'assignments' ? stringList(input.scorerAssignmentIds) : [],
    scorerDepartmentId: input.scorerSelection === 'assignments' ? '' : safeString(input.scorerDepartmentId),
    scorerIdentityId: input.scorerSelection === 'assignments' ? '' : safeString(input.scorerIdentityId),
    natureIds: input.scorerSelection === 'assignments' ? null : natureList(input.natureIds),
    allowSelfAssessment: input.allowSelfAssessment === true || Number(input.allowSelfAssessment) === 1,
    clauses: subjectiveClauses(Array.isArray(input.clauses) ? input.clauses : []),
    scorerUnknownRatioPolicy: input.scorerUnknownRatioPolicy
      ? sortPolicies([input.scorerUnknownRatioPolicy])[0]
      : null
  };
}

async function loadStoredRuleBasis(connection, orgId, ruleId) {
  if (!ruleId) return null;
  const { rule, clauses, configs, policies } = await impactModel.lockRuleBasis(connection, orgId, ruleId);
  if (!rule[0]) return null;
  const configsByClause = new Map();
  configs.forEach((config) => {
    const clauseId = safeString(config.clause_id);
    if (!configsByClause.has(clauseId)) configsByClause.set(clauseId, []);
    configsByClause.get(clauseId).push({
      templateId: config.template_id,
      calculationMethod: config.calculation_method || 'weighted_average',
      trimHighCount: Number(config.trim_high_count || 0),
      trimLowCount: Number(config.trim_low_count || 0)
    });
  });
  const policiesByClause = new Map();
  let scorerPolicy = null;
  policies.forEach((policy) => {
    const normalized = {
      scopeType: policy.scope_type,
      templateIds: parseJson(policy.template_ids_json, []),
      maxPercent: Number(policy.max_percent)
    };
    if (!safeString(policy.clause_id) && normalized.scopeType === 'scorer_total') {
      scorerPolicy = normalized;
      return;
    }
    const clauseId = safeString(policy.clause_id);
    if (!policiesByClause.has(clauseId)) policiesByClause.set(clauseId, []);
    policiesByClause.get(clauseId).push(normalized);
  });
  return {
    activityId: rule[0].activity_id,
    scorerSelection: rule[0].scorer_selection || 'conditions',
    ...(rule[0].scorer_selection === 'criteria' ? participantScope.scorerFields(rule[0]) : {}),
    scorerAssignmentIds: rule[0].scorer_selection === 'assignments'
      ? stringList(rule[0].scorer_assignment_ids) : [],
    scorerDepartmentId: rule[0].scorer_selection === 'assignments' ? '' : safeString(rule[0].scorer_department_id),
    scorerIdentityId: rule[0].scorer_selection === 'assignments' ? '' : safeString(rule[0].scorer_identity_id),
    natureIds: rule[0].scorer_selection === 'assignments' ? null : natureList(rule[0].nature_ids),
    allowSelfAssessment: Number(rule[0].allow_self_assessment) !== 0,
    clauses: subjectiveClauses(clauses.map(clause => ({
      ...participantScope.targetFields(clause),
      scopeType: clause.scope_type,
      targetIdentityId: clause.target_identity_id,
      natureIds: clause.nature_ids,
      objectIds: clause.object_ids,
      groupNames: clause.group_names,
      requireAllComplete: Number(clause.require_all_complete) === 1,
      templateConfigs: configsByClause.get(safeString(clause.id)) || [],
      unknownRatioPolicies: policiesByClause.get(safeString(clause.id))
    }))),
    scorerUnknownRatioPolicy: scorerPolicy ? sortPolicies([scorerPolicy])[0] : null
  };
}

function recordUsesTemplate(record, templateId) {
  const snapshot = parseJson(record.calculation_context_snapshot, null);
  if (!snapshot || !Array.isArray(snapshot.templates)) return true;
  return snapshot.templates.some(template => safeString(template && template.templateId) === templateId);
}

function impactFromRecords(records) {
  const recordIds = [];
  const ruleIds = new Set();
  const scorers = new Set();
  const targets = new Set();
  (records || []).forEach((record) => {
    const id = safeString(record.id);
    if (!id) return;
    recordIds.push(id);
    ruleIds.add(safeString(record.rule_id));
    scorers.add(record.scorer_person_id ? 'person:' + record.scorer_person_id : safeString(record.scorer_subject_key || record.scorer_id));
    targets.add(safeString(record.target_subject_key || record.target_id));
  });
  recordIds.sort();
  return {
    recordIds,
    ruleIds: [...ruleIds].filter(Boolean).sort(),
    scorerKeys: [...scorers].filter(Boolean).sort(),
    targetKeys: [...targets].filter(Boolean).sort(),
    impact: {
      ruleCount: [...ruleIds].filter(Boolean).length,
      recordCount: recordIds.length,
      scorerCount: [...scorers].filter(Boolean).length,
      targetCount: [...targets].filter(Boolean).length
    }
  };
}

function confirmationToken(kind, entityId, beforeSignature, afterSignature, records) {
  const recordIds = records.map(row => [row.id, Number(row.revision_number || 1)]);
  return crypto.createHash('sha256')
    .update(JSON.stringify([kind, safeString(entityId), beforeSignature, afterSignature, recordIds]))
    .digest('hex');
}

async function inspectTemplateEdit(connection, orgId, templateId, beforeQuestions, afterQuestions) {
  if (scoringBasisSignature(beforeQuestions) === scoringBasisSignature(afterQuestions)) return null;
  // 真正改题时仍将说明绑定到二次确认，避免在确认期间覆盖另一位管理员的修改。
  const beforeSignature = questionBasisSignature(beforeQuestions);
  const afterSignature = questionBasisSignature(afterQuestions);
  const rows = await impactModel.lockTemplateRecords(connection, orgId, templateId);
  const affected = rows.filter(record => recordUsesTemplate(record, templateId));
  const entries = await impactModel.lockEntries(connection, orgId, templateId);
  const combined = affected.concat(entries.records);
  const result = impactFromRecords(combined);
  if (!result.impact.recordCount) return null;
  return {
    ...result.impact,
    objectiveCount: entries.records.length,
    rescoreToken: confirmationToken('template', templateId, beforeSignature, afterSignature, combined),
    recordIds: affected.map(row => row.id).sort(),
    ruleIds: result.ruleIds,
    scorerKeys: result.scorerKeys,
    targetKeys: result.targetKeys
  };
}

async function inspectRuleEdit(connection, orgId, ruleId, afterBasis) {
  if (!ruleId) return null;
  const rows = await impactModel.lockRuleRecords(connection, orgId, ruleId);
  if (!rows.length) return null;
  const beforeBasis = await loadStoredRuleBasis(connection, orgId, ruleId);
  if (!beforeBasis) return null;
  const beforeSignature = JSON.stringify(beforeBasis);
  const afterSignature = JSON.stringify(afterBasis);
  if (beforeSignature === afterSignature) return null;
  const result = impactFromRecords(rows);
  return {
    ...result.impact,
    rescoreToken: confirmationToken('rule', ruleId, beforeSignature, afterSignature, rows),
    recordIds: result.recordIds,
    ruleIds: result.ruleIds,
    scorerKeys: result.scorerKeys,
    targetKeys: result.targetKeys
  };
}

function withObjectiveChanges(impact, ruleId, entries, clauses) {
  const linked = impactFromRecords(entries);
  const item = {
    ...linked.impact, ruleIds: [ruleId], recordIds: [], objectiveCount: entries.length,
    scorerKeys: linked.scorerKeys, targetKeys: linked.targetKeys,
    rescoreToken: confirmationToken('objective-rule', ruleId, '', JSON.stringify(clauses), entries)
  };
  return combineImpacts([impact, item]);
}

function combineImpacts(impacts) {
  const list = (Array.isArray(impacts) ? impacts : []).filter(item => item && item.recordCount > 0);
  if (!list.length) return null;
  const recordIds = [...new Set(list.flatMap(item => item.recordIds || []))].sort();
  const objectiveCount = list.reduce((sum, item) => sum + Number(item.objectiveCount || 0), 0);
  const ruleIds = [...new Set(list.flatMap(item => item.ruleIds || []))].sort();
  const scorerKeys = [...new Set(list.flatMap(item => item.scorerKeys || []))].sort();
  const targetKeys = [...new Set(list.flatMap(item => item.targetKeys || []))].sort();
  const token = crypto.createHash('sha256')
    .update(JSON.stringify(['combined', list.map(item => item.rescoreToken).sort(), recordIds]))
    .digest('hex');
  return {
    ruleCount: ruleIds.length,
    recordCount: recordIds.length + objectiveCount,
    ...(objectiveCount ? { objectiveCount } : {}),
    scorerCount: scorerKeys.length,
    targetCount: targetKeys.length,
    rescoreToken: token,
    recordIds,
    ruleIds,
    scorerKeys,
    targetKeys
  };
}

function confirmedRescore(body, impact) {
  return Boolean(impact
    && body && body.confirmRescore === true
    && safeString(body.rescoreToken) === safeString(impact.rescoreToken));
}

module.exports = {
  questionBasisSignature, scoringBasisSignature,
  ruleBasisFromInput,
  inspectTemplateEdit,
  inspectRuleEdit,
  combineImpacts, withObjectiveChanges,
  deleteRecords: impactModel.deleteRecords,
  resetEntries: impactModel.resetEntries,
  referencesTemplate: impactModel.referencesTemplate,
  confirmedRescore,
  publicImpact(impact) {
    return {
      ruleCount: Number(impact.ruleCount || 0),
      recordCount: Number(impact.recordCount || 0),
      ...(impact.objectiveCount > 0 ? { objectiveCount: impact.objectiveCount } : {}),
      scorerCount: Number(impact.scorerCount || 0),
      targetCount: Number(impact.targetCount || 0),
      rescoreToken: safeString(impact.rescoreToken)
    };
  }
};
