const participantScope = require('../utils/participantScope');
const scopeModel = require('../models/participantScope');
const localeCopy = require('../../../locales/zh-CN/generated/modules/scoring/routes/rules');
const scoringCopy = require('../../../locales/zh-CN/modules/scoring');
const mixedTemplates = require('../models/mixedTemplates');
const objectiveCopy = require('../../../locales/zh-CN/objectiveScoring');
const { parseDecimal } = require('../utils/objectiveScoreTable');
const scoringExtension = require('../../../locales/zh-CN/scoringExtension');
const { format: localeFormat } = require('../../../locales/runtime');
const express = require('express');
const router = express.Router();
const { safeString, generateId, buildNameMap } = require('../../../utils/helpers');
const { nowMysqlUtc } = require('../../../utils/dateTime');
const { resolveRequestAdmin: ensureAdmin } = require('../../../core/services/adminRequestContext');
const rateRuleClauseModel = require('../models/rateRuleClause');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const unknownRatioPolicyModel = require('../models/unknownRatioPolicy');
const activityUnknownRatioPolicyModel = require('../models/activityUnknownRatioPolicy');
const rescoreImpact = require('../services/rescoreImpact');
const departmentModel = require('../../../core/models/department');
const identityModel = require('../../../core/models/identity');
const activityModel = require('../models/scoreActivity');
const templateModel = require('../models/scoreTemplate');
const questionModel = require('../models/scoreQuestion');
const participantService = require('../services/participants');
const { collectRuleCategories } = require('../services/publicationAssignments');
const pool = require('../../../config/db');
const { withTransaction } = pool;
const { getCurrentOrgId } = require('../../../utils/orgContext');
const dictionaryUsage = require('../../../core/services/dictionaryUsage');
const ruleAuthorization = require('../models/scoreRuleAuthorization');
const ruleNatures = require('../models/ruleNatures');
const natureRulePolicy = require('../../../core/services/natureRulePolicy');

const RULE_SCOPE_LABEL_MAP = {
  same_department_identity: scoringCopy.scopeSameDepartmentIdentity,
  same_department_all: scoringCopy.scopeSameDepartmentAll,
  same_work_group_identity: scoringCopy.scopeSameWorkGroupIdentity,
  same_work_group_all: scoringCopy.scopeSameWorkGroupAll,
  identity_only: scoringCopy.scopeIdentityOnly,
  all_people: scoringCopy.scopeAllPeople
};

const VALID_SCOPES = ['criteria', 'assignments', 'same_department_identity', 'same_department_all', 'same_work_group_identity', 'same_work_group_all', 'identity_only', 'all_people'];
const IDENTITY_REQUIRED_SCOPES = ['same_department_identity', 'same_work_group_identity', 'identity_only'];
const VALID_CALCULATION_METHODS = ['weighted_average', 'trim_extremes'];
const MAX_BATCH_RULES = 200;
const MAX_UNKNOWN_RATIO_POLICIES_PER_CLAUSE = 20;

class RateRuleRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function rejectRateRule(status, message) {
  throw new RateRuleRequestError(status, message);
}

function respondRateRuleError(res, error, fallbackMessage = scoringCopy.ruleOperationFailed) {
  if (error.code === 'invalid_scope') return res.json({ status: 'invalid_params', message: scoringExtension.participantScope.incomplete });
  if (error.objectiveReason) return res.json({ status: 'invalid_params', message: objectiveCopy[error.objectiveReason] || scoringCopy.scoringRuleConfigInvalid });
  if (error.code === 'scoring_rule_conflict') return res.json({status:error.code, message:scoringExtension.errors.conflict});
  if (error.code && error.code.startsWith('identity_')) return res.json({ status: error.code, message: scoringExtension.participantScope.unavailable });
  if (error.code === 'authorization_forbidden') {
    return res.json({ status: 'forbidden', message: scoringExtension.participantScope.forbidden });
  }
  return res.json({
    status: error instanceof RateRuleRequestError ? error.status : 'error',
    message: error instanceof RateRuleRequestError ? error.message : fallbackMessage
  });
}

async function loadRateRuleReference(connection, sql, params, message, status = 'invalid_params') {
  const [rows] = await connection.query(sql, params);
  if (!rows[0]) rejectRateRule(status, message);
  return rows[0];
}

function normalizeUnknownRatioPercent(value) {
  if (value === null || value === undefined || value === '') return null;
  const percent = Number(value);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100
    || Math.abs(percent * 100 - Math.round(percent * 100)) > 1e-8) {
    rejectRateRule('invalid_params', scoringExtension.unknownRatio.policy.validation.invalidPercent);
  }
  return percent;
}

function normalizeClauseUnknownRatioPolicies(clause, templateIds) {
  const sourcePolicies = Array.isArray(clause.unknownRatioPolicies) ? clause.unknownRatioPolicies : [];
  const partialPolicyCount = sourcePolicies
    .filter(policy => safeString(policy && policy.scopeType) === 'clause_templates')
    .length;
  if (partialPolicyCount > MAX_UNKNOWN_RATIO_POLICIES_PER_CLAUSE) {
    const validation = scoringExtension.unknownRatio.policy.validation;
    rejectRateRule('invalid_params', validation.tooMany({ maxCount: MAX_UNKNOWN_RATIO_POLICIES_PER_CLAUSE }));
  }
  const normalized = [];
  const seenKeys = new Set();
  const allTemplateIds = templateIds.slice().sort();
  for (const sourcePolicy of sourcePolicies) {
    const scopeType = safeString(sourcePolicy && sourcePolicy.scopeType);
    const maxPercent = normalizeUnknownRatioPercent(sourcePolicy && sourcePolicy.maxPercent);
    if (maxPercent === null || !['clause_all', 'clause_templates'].includes(scopeType)) {
      rejectRateRule('invalid_params', scoringCopy.scoringRuleConfigInvalid);
    }
    let selectedTemplateIds = scopeType === 'clause_all'
      ? allTemplateIds.slice()
      : unknownRatioPolicyModel.uniqueTextList(sourcePolicy.templateIds);
    if (!selectedTemplateIds.length) {
      rejectRateRule('invalid_params', scoringExtension.unknownRatio.policy.validation.templateRequired);
    }
    if (selectedTemplateIds.some(id => !templateIds.includes(id))) {
      rejectRateRule('invalid_params', scoringExtension.unknownRatio.policy.validation.removeTemplateBlocked);
    }
    let normalizedScope = scopeType;
    if (selectedTemplateIds.length === allTemplateIds.length) {
      normalizedScope = 'clause_all';
      selectedTemplateIds = allTemplateIds.slice();
    }
    const key = normalizedScope + '::' + selectedTemplateIds.join('|');
    if (seenKeys.has(key)) {
      rejectRateRule('invalid_params', scoringExtension.unknownRatio.policy.validation.duplicate);
    }
    seenKeys.add(key);
    normalized.push({
      scopeType: normalizedScope,
      templateIds: selectedTemplateIds,
      maxPercent
    });
  }
  return normalized;
}

function parseJsonList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function rateClausePolicyKey(clause) {
  return [
    safeString(clause.scopeType || clause.scope_type),
    JSON.stringify(participantScope.targetFields(clause)),
    safeString(clause.targetIdentityId || clause.target_identity_id),
    JSON.stringify(natureRulePolicy.normalize(clause.natureIds != null ? clause.natureIds : clause.nature_ids)),
    JSON.stringify(parseJsonList(clause.objectIds != null ? clause.objectIds : clause.object_ids)),
    JSON.stringify(parseJsonList(clause.groupNames != null ? clause.groupNames : clause.group_names))
  ].join('::');
}

function carryForwardClausePolicies(previousPolicies, templateIds) {
  const allowed = new Set(templateIds);
  return (previousPolicies || []).map(policy => {
    const retained = unknownRatioPolicyModel.uniqueTextList(policy.templateIds)
      .filter(templateId => allowed.has(templateId));
    return {
      scopeType: retained.length === allowed.size ? 'clause_all' : 'clause_templates',
      templateIds: retained,
      maxPercent: Number(policy.maxPercent)
    };
  }).filter(policy => policy.templateIds.length);
}

async function normalizeRateRuleInput(connection, orgId, body) {
  const source = body || {};
  const id = safeString(source.id);
  const activityId = safeString(source.activityId);
  let scorerDepartmentId = safeString(source.scorerDepartmentId);
  let scorerIdentityId = safeString(source.scorerIdentityId);
  const scorerSelection = source.scorerSelection || 'conditions';
  if (!['conditions','assignments','criteria'].includes(scorerSelection)) rejectRateRule('invalid_params',scoringCopy.scoringRuleConfigInvalid);
  const scorerCriteria = scorerSelection === 'criteria' ? participantScope.normalize(source.scorerCriteria) : null;
  if (scorerCriteria) {
    scorerDepartmentId = null;
    scorerIdentityId = null;
  }
  let scorerAssignmentIds = [];
  if (scorerSelection === 'assignments') {
    if (!Array.isArray(source.scorerAssignmentIds) || !source.scorerAssignmentIds.length) rejectRateRule('invalid_params',scoringExtension.scorersRequired);
    scorerAssignmentIds = [...new Set(source.scorerAssignmentIds)];
    const candidates = await participantService.listParticipants(orgId,'assignment',connection);
    const byAssignment = new Map(candidates.map(row => [row.assignment_id, row]));
    const selected = scorerAssignmentIds.map(id => byAssignment.get(id));
    if (selected.some(row => !row)) rejectRateRule('invalid_params',scoringExtension.errors.invalidScorers);
    scorerDepartmentId = selected[0].department_id; scorerIdentityId = selected[0].identity_id;
  }
  const allowSelfAssessment = !Object.prototype.hasOwnProperty.call(source, 'allowSelfAssessment')
    || source.allowSelfAssessment === true
    || source.allowSelfAssessment === 1
    || source.allowSelfAssessment === '1';
  const clauses = Array.isArray(source.clauses) ? source.clauses : [];
  const mode = safeString(source.mode) === 'replace' ? 'replace' : 'strict';

  if (!activityId || (!scorerCriteria && (!scorerDepartmentId || !scorerIdentityId))) {
    rejectRateRule('invalid_params', localeCopy.copy_aee0e7df2d);
  }
  if (!clauses.length) {
    rejectRateRule('invalid_params', scoringCopy.scoringRuleConfigInvalid);
  }

  const activity = await loadRateRuleReference(
    connection,
    'SELECT id, name, target_kind FROM score_activities WHERE id = ? AND org_id = ? FOR UPDATE',
    [activityId, orgId],
    localeCopy.copy_4f0d449737
  );
  const scorerDepartment = scorerCriteria ? {} : await loadRateRuleReference(
    connection,
    'SELECT id, name FROM departments WHERE id = ? AND org_id = ? FOR UPDATE',
    [scorerDepartmentId, orgId],
    localeCopy.copy_c66dd9a783
  );
  const scorerIdentity = scorerCriteria ? {} : await loadRateRuleReference(
    connection,
    'SELECT id, name FROM identities WHERE id = ? AND org_id = ? FOR UPDATE',
    [scorerIdentityId, orgId],
    localeCopy.copy_c66dd9a783
  );
  let existingRule = null;
  const previousClausePoliciesByKey = new Map();
  let previousTotalPolicy = null;
  if (id) {
    existingRule = await loadRateRuleReference(
      connection,
      `SELECT rule_row.*,
         (SELECT COUNT(*) FROM score_records record_row
           WHERE record_row.rule_id = rule_row.id AND record_row.org_id = rule_row.org_id) AS score_count
         FROM rate_target_rules rule_row
        WHERE rule_row.id = ? AND rule_row.org_id = ? FOR UPDATE`,
      [id, orgId],
      scoringCopy.scoringRuleNotFound,
      'rule_not_found'
    );
    if (Number(existingRule.score_count || 0) > 0
      && (safeString(existingRule.activity_id) !== activityId
        || (scorerSelection === 'conditions' && existingRule.scorer_selection !== 'criteria'
          && (safeString(existingRule.scorer_department_id) !== scorerDepartmentId
            || safeString(existingRule.scorer_identity_id) !== scorerIdentityId)))) {
      rejectRateRule('rule_identity_locked', scoringCopy.scoringRuleIdentityLocked);
    }
    const [previousClauses] = await connection.query(
      'SELECT * FROM rate_rule_clauses WHERE rule_id = ? AND org_id = ?',
      [id, orgId]
    );
    const previousPolicies = await unknownRatioPolicyModel.getByRuleIds([id], orgId, connection);
    previousTotalPolicy = previousPolicies.find(policy => policy.scopeType === 'scorer_total') || null;
    for (const previousClause of previousClauses) {
      previousClausePoliciesByKey.set(
        rateClausePolicyKey(previousClause),
        previousPolicies.filter(policy => policy.clauseId === previousClause.id)
      );
    }
  }

  if (existingRule?.scorer_selection === 'assignments' && !Object.hasOwn(source,'scorerSelection')) rejectRateRule('invalid_params',scoringCopy.scoringRuleConfigInvalid);
  const scorerKey = scorerCriteria
    ? 'criteria:' + require('crypto').createHash('sha256').update(JSON.stringify(scorerCriteria)).digest('hex')
    : scorerSelection === 'assignments' ? (existingRule?.scorer_selection === 'assignments' ? existingRule.scorer_key : 'assignments:' + generateId()) : scorerDepartmentId + '::' + scorerIdentityId;
  const objectRows = activity.target_kind === 'object' ? await require('../models/activityExtension').objects(connection,orgId,activityId) : [];
  const normalizedClauses = [];
  const targetIdentityIds = [];
  let missingMode = false;
  for (const clause of clauses) {
    const scopeType = safeString(clause.scopeType);
    if (!(activity.target_kind === 'object' ? ['all_objects','object_groups','specific_objects'] : VALID_SCOPES).includes(scopeType)) {
      rejectRateRule('invalid_params', localeCopy.copy_1ddbd16012);
    }

    const targetIdentityId = IDENTITY_REQUIRED_SCOPES.includes(scopeType)
      ? safeString(clause.targetIdentityId)
      : '';
    if (IDENTITY_REQUIRED_SCOPES.includes(scopeType) && !targetIdentityId) {
      rejectRateRule('invalid_params', localeCopy.copy_ed94482d7f);
    }
    if (targetIdentityId) {
      await loadRateRuleReference(
        connection,
        'SELECT id FROM identities WHERE id = ? AND org_id = ? FOR UPDATE',
        [targetIdentityId, orgId],
        localeCopy.copy_ecdaddc1eb
      );
      targetIdentityIds.push(targetIdentityId);
    }

    const objectIds = scopeType === 'specific_objects' && Array.isArray(clause.objectIds) ? [...new Set(clause.objectIds)] : [];
    const groupNames = scopeType === 'object_groups' && Array.isArray(clause.groupNames) ? [...new Set(clause.groupNames)] : [];
    if ((scopeType === 'specific_objects' && (!objectIds.length || objectIds.some(id => !objectRows.some(row => row.id === id)))) || (scopeType === 'object_groups' && (!groupNames.length || groupNames.some(name => !objectRows.some(row => row.groupName === name))))) rejectRateRule('invalid_params',scoringCopy.scoringRuleConfigInvalid);
    const templateConfigs = [];
    const rawConfigs = Array.isArray(clause.templateConfigs)
      ? clause.templateConfigs
      : (clause.templateId
        ? [{ templateId: clause.templateId, weight: clause.weight ?? 1, sortOrder: clause.sortOrder || 1 }]
        : []);
    if (!rawConfigs.length) {
      rejectRateRule('invalid_params', scoringCopy.scoringRuleConfigInvalid);
    }
    const templateIdsInClause = new Set();
    for (const item of rawConfigs) {
      const templateId = safeString(item.templateId);
      if (!templateId || templateIdsInClause.has(templateId)) {
        rejectRateRule('invalid_params', scoringCopy.scoringRuleConfigInvalid);
      }
      templateIdsInClause.add(templateId);
      await loadRateRuleReference(
        connection,
        'SELECT id FROM score_question_templates WHERE id = ? AND org_id = ? FOR UPDATE',
        [templateId, orgId],
        localeCopy.copy_785b6d700c
      );
      if (item.mode === undefined) missingMode = true;
      const templateMode = item.mode === undefined ? 'subjective' : item.mode;
      if (!['subjective', 'objective'].includes(templateMode)) rejectRateRule('invalid_params', objectiveCopy.invalidMode);
      const weight = Number(item.weight);
      if (templateMode === 'objective' && !parseDecimal(item.weight, 10000)) {
        rejectRateRule('invalid_params', objectiveCopy.invalidWeight);
      }
      const sortOrder = Number(item.sortOrder);
      const calculationMethod = safeString(item.calculationMethod) || 'weighted_average';
      const trimHighCount = Number(item.trimHighCount || 0);
      const trimLowCount = Number(item.trimLowCount || 0);
      if (!Number.isFinite(weight) || weight <= 0) {
        rejectRateRule('invalid_params', scoringExtension.templateWeightInvalid);
      }
      if (!Number.isInteger(sortOrder) || sortOrder <= 0
        || (templateMode === 'objective' && calculationMethod !== 'weighted_average')
        || !VALID_CALCULATION_METHODS.includes(calculationMethod)
        || !Number.isInteger(trimHighCount) || trimHighCount < 0
        || !Number.isInteger(trimLowCount) || trimLowCount < 0
        || (calculationMethod === 'weighted_average' && (trimHighCount !== 0 || trimLowCount !== 0))) {
        rejectRateRule('invalid_params', scoringCopy.scoringRuleConfigInvalid);
      }
      templateConfigs.push({
        templateId, mode: templateMode,
        weight,
        sortOrder,
        calculationMethod,
        trimHighCount,
        trimLowCount
      });
    }
    templateConfigs.sort((left, right) => left.sortOrder - right.sortOrder);
    const clauseTemplateIds = templateConfigs.filter(config => config.mode !== 'objective').map(config => config.templateId);
    const unknownRatioPolicies = !clauseTemplateIds.length ? [] : Object.hasOwn(clause, 'unknownRatioPolicies')
      ? normalizeClauseUnknownRatioPolicies(clause, clauseTemplateIds)
      : carryForwardClausePolicies(
        previousClausePoliciesByKey.get(rateClausePolicyKey(clause)),
        clauseTemplateIds
      );
    normalizedClauses.push({
      objectIds, groupNames,
      ...(scopeType === 'criteria' ? { targetCriteria: participantScope.normalize(clause.targetCriteria, true) } : {}),
      ...(scopeType === 'assignments' ? { targetAssignmentIds: participantScope.ids(clause.targetAssignmentIds) } : {}),
      natureIds: ['criteria','assignments'].includes(scopeType) ? null : natureRulePolicy.normalize(clause.natureIds),
      scopeType,
      targetIdentityId,
      requireAllComplete: clause.requireAllComplete === true,
      templateConfigs,
      unknownRatioPolicies
    });
  }

  await dictionaryUsage.assertDictionaryReferences({
    organizationId: orgId,
    departmentIds: scorerDepartmentId ? [scorerDepartmentId] : [],
    identityCategoryIds: [scorerIdentityId].concat(targetIdentityIds).filter(Boolean),
    workGroupIds: [],
    connection
  });

  const [duplicateRows] = await connection.query(
    `SELECT id FROM rate_target_rules
      WHERE activity_id = ? AND scorer_key = ? AND org_id = ?
        AND (? = '' OR id <> ?)
      LIMIT 1 FOR UPDATE`,
    [activityId, scorerKey, orgId, id, id]
  );
  if (duplicateRows[0] && (id || mode !== 'replace')) {
    rejectRateRule('duplicate_category', scoringExtension.participantScope.duplicate);
  }

  const natureIds = await ruleNatures.prepare(connection, orgId,
    { id, activityId, scorerDepartmentId, scorerIdentityId, natureIds: source.natureIds, scorerSelection, scorerKey,
      explicit: source.scopeVersion === 2 }, normalizedClauses);
  const scorerLabel = await scopeModel.validate(connection, orgId, { scorerSelection, scorerCriteria, scorerAssignmentIds, scorerDepartmentId,
    scorerIdentityId, natureIds, clauses: normalizedClauses, targetKind: activity.target_kind }, rejectRateRule);
  const dedupedClauses = [];
  const clauseBaseKey = (clause) => [
    clause.scopeType,
    clause.targetIdentityId,
    JSON.stringify(clause.objectIds),
    JSON.stringify(clause.groupNames)
  ].join('::');
  const natureSetsOverlap = (left, right) => {
    if (left == null || right == null) return true;
    return left.some((id) => right.includes(id));
  };
  const personClausesOverlap = (left, right) => {
    if ([left.scopeType, right.scopeType].some(type => type === 'criteria' || type === 'assignments')) return false;
    if (!natureSetsOverlap(left.natureIds, right.natureIds)) return false;
    const leftIdentityId = safeString(left.targetIdentityId);
    const rightIdentityId = safeString(right.targetIdentityId);
    return !leftIdentityId || !rightIdentityId || leftIdentityId === rightIdentityId;
  };
  for (const clause of normalizedClauses) {
    const key = clauseBaseKey(clause);
    const overlappingIndexes = [];
    dedupedClauses.forEach((existing, index) => {
      const overlaps = activity.target_kind === 'object'
        ? clauseBaseKey(existing) === key && natureSetsOverlap(existing.natureIds, clause.natureIds)
        : personClausesOverlap(existing, clause);
      if (overlaps) {
        overlappingIndexes.push(index);
      }
    });
    if (!overlappingIndexes.length) {
      dedupedClauses.push(clause);
    } else if (mode === 'replace' && overlappingIndexes.length === 1) {
      dedupedClauses[overlappingIndexes[0]] = clause;
    } else {
      rejectRateRule('duplicate_clause', localeCopy.copy_7fab232951);
    }
  }
  const sharedTemplateConfigs = new Map();
  for (const clause of dedupedClauses) {
    for (const config of clause.templateConfigs) {
      if (config.mode === 'objective') continue;
      const templateId = safeString(config.templateId);
      const signature = JSON.stringify([
        Number(config.weight),
        safeString(config.calculationMethod),
        Number(config.trimHighCount || 0),
        Number(config.trimLowCount || 0)
      ]);
      const previousSignature = sharedTemplateConfigs.get(templateId);
      if (previousSignature !== undefined && previousSignature !== signature) {
        rejectRateRule('invalid_params', scoringCopy.scoringRuleConfigInvalid);
      }
      sharedTemplateConfigs.set(templateId, signature);
    }
  }
  if (activity.target_kind === 'object' && objectRows.some(target => dedupedClauses.filter(clause => require('../models/scoringTargets').matchesObjectClause(clause, target)).length > 1)) {
    rejectRateRule('scoring_rule_conflict', scoringExtension.participantScope.objectOverlap);
  }
  const hasScorerTotalInput = Object.hasOwn(source, 'scorerUnknownRatioPolicy')
    || Object.hasOwn(source, 'scorerUnknownRatioMaxPercent');
  const sourceTotalPolicy = source.scorerUnknownRatioPolicy && typeof source.scorerUnknownRatioPolicy === 'object'
    ? source.scorerUnknownRatioPolicy
    : { maxPercent: Object.hasOwn(source, 'scorerUnknownRatioMaxPercent')
      ? source.scorerUnknownRatioMaxPercent
      : source.scorerUnknownRatioPolicy };
  const scorerTotalMaxPercent = hasScorerTotalInput
    ? normalizeUnknownRatioPercent(sourceTotalPolicy.maxPercent)
    : (previousTotalPolicy ? Number(previousTotalPolicy.maxPercent) : null);
  const allRuleTemplateIds = unknownRatioPolicyModel.uniqueTextList(
    dedupedClauses.flatMap(clause => clause.templateConfigs.filter(config => config.mode !== 'objective').map(config => config.templateId))
  );
  const scorerUnknownRatioPolicy = !allRuleTemplateIds.length || scorerTotalMaxPercent === null
    ? null
    : {
      scopeType: 'scorer_total',
      templateIds: allRuleTemplateIds,
      maxPercent: scorerTotalMaxPercent
    };
  return {
    id,
    natureIds,
    activityId,
    activityName: safeString(activity.name),
    scorerDepartmentId,
    scorerLabel, scorerDepartmentName: safeString(scorerDepartment.name),
    scorerIdentityId,
    scorerIdentityName: safeString(scorerIdentity.name),
    scorerKey,scorerSelection,scorerAssignmentIds,scorerCriteria,scopeVersion:source.scopeVersion,
    allowSelfAssessment,
    clauses: dedupedClauses, missingMode,
    scorerUnknownRatioPolicy,
    mode
  };
}

async function clearRateRuleClauses(connection, orgId, ruleId) {
  const [oldClauses] = await connection.query(
    'SELECT id FROM rate_rule_clauses WHERE rule_id = ? AND org_id = ? FOR UPDATE',
    [ruleId, orgId]
  );
  if (oldClauses.length) {
    await connection.query(
      'DELETE FROM clause_template_configs WHERE clause_id IN (?) AND org_id = ?',
      [oldClauses.map((clause) => clause.id), orgId]
    );
  }
  await connection.query('DELETE FROM rate_rule_clauses WHERE rule_id = ? AND org_id = ?', [ruleId, orgId]);
}

async function saveRateRuleWithConnection(connection, orgId, input) {
  const participants = await participantService.listParticipants(orgId,'assignment',connection);
  const proposed = {scorer_criteria:input.scorerCriteria,scorer_selection:input.scorerSelection,scorer_assignment_ids:input.scorerAssignmentIds,scorer_department_id:input.scorerDepartmentId,scorer_identity_id:input.scorerIdentityId,nature_ids:input.natureIds};
  const [otherRules] = await connection.query('SELECT * FROM rate_target_rules WHERE org_id=? AND activity_id=? AND is_active=1 AND id<>? FOR UPDATE',[orgId,input.activityId,input.id||'']);
  const matches = require('../models/rateRule').matchesScorer;
  const selected = participants.filter(person => matches(proposed, person));
  if (otherRules.some(rule => !(input.mode === 'replace' && !input.id && rule.scorer_key === input.scorerKey)
    && selected.some(person => matches(rule, person)))) {
    rejectRateRule('scoring_rule_conflict', scoringExtension.participantScope.scorerOverlap);
  }
  const nowUtc = nowMysqlUtc();
  let ruleId = input.id;
  if (input.id) {
    const [rows] = await connection.query(
      'SELECT id FROM rate_target_rules WHERE id = ? AND org_id = ? FOR UPDATE',
      [input.id, orgId]
    );
    if (!rows[0]) rejectRateRule('rule_not_found', scoringCopy.scoringRuleNotFound);
    await connection.query(
      'UPDATE rate_target_rules SET activity_id = ?, scorer_department_id = ?, scorer_identity_id = ?, scorer_key = ?, is_active = 1, allow_self_assessment = ?, updated_at = ? WHERE id = ? AND org_id = ?',
      [input.activityId, input.scorerDepartmentId, input.scorerIdentityId, input.scorerKey, input.allowSelfAssessment ? 1 : 0, nowUtc, ruleId, orgId]
    );
    await clearRateRuleClauses(connection, orgId, ruleId);
  } else {
    const [existingRows] = await connection.query(
      'SELECT id FROM rate_target_rules WHERE activity_id = ? AND scorer_key = ? AND org_id = ? FOR UPDATE',
      [input.activityId, input.scorerKey, orgId]
    );
    if (existingRows[0]) {
      if (input.mode !== 'replace') {
        rejectRateRule('duplicate_category', scoringExtension.participantScope.duplicate);
      }
      ruleId = existingRows[0].id;
      await connection.query(
        'UPDATE rate_target_rules SET activity_id = ?, scorer_department_id = ?, scorer_identity_id = ?, scorer_key = ?, is_active = 1, allow_self_assessment = ?, updated_at = ? WHERE id = ? AND org_id = ?',
        [input.activityId, input.scorerDepartmentId, input.scorerIdentityId, input.scorerKey, input.allowSelfAssessment ? 1 : 0, nowUtc, ruleId, orgId]
      );
      await clearRateRuleClauses(connection, orgId, ruleId);
    } else {
      ruleId = generateId();
      await connection.query(
        'INSERT INTO rate_target_rules (id, activity_id, scorer_department_id, scorer_identity_id, scorer_key, is_active, allow_self_assessment, org_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)',
        [ruleId, input.activityId, input.scorerDepartmentId, input.scorerIdentityId, input.scorerKey, input.allowSelfAssessment ? 1 : 0, orgId, nowUtc, nowUtc]
      );
    }
  }

  await scopeModel.saveRule(connection, orgId, ruleId, input);
  await ruleNatures.persist(connection, orgId, ruleId, input.natureIds);
  const policiesToSave = [];
  const savedClauseIds = [];
  for (const clause of input.clauses) {
    const clauseId = generateId();
    savedClauseIds.push(clauseId);
    await scopeModel.saveClause(connection, orgId, clauseId, ruleId, clause);
    for (let index = 0; index < clause.templateConfigs.length; index++) {
      const config = clause.templateConfigs[index];
      if (config.mode === 'objective') continue;
      await connection.query(
        'INSERT INTO clause_template_configs (id, clause_id, sort_order, template_id, weight, calculation_method, trim_high_count, trim_low_count, org_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [generateId(), clauseId, index + 1, config.templateId, config.weight, config.calculationMethod, config.trimHighCount || 0, config.trimLowCount || 0, orgId]
      );
    }
    for (const policy of clause.unknownRatioPolicies || []) {
      policiesToSave.push({ ...policy, clauseId });
    }
  }
  if (input.scorerUnknownRatioPolicy) {
    policiesToSave.push({ ...input.scorerUnknownRatioPolicy, clauseId: '' });
  }
  await unknownRatioPolicyModel.replaceForRule(connection, orgId, ruleId, policiesToSave);
  await mixedTemplates.persist(connection, orgId, input, ruleId, savedClauseIds);

  return {
    id: ruleId,
    rule: {
      id: ruleId,
      ...participantScope.scorerFields(input),
      scorerSelection:input.scorerSelection,scorerAssignmentIds:input.scorerAssignmentIds,
      natureIds: input.natureIds,
      activityId: input.activityId,
      activityName: input.activityName,
      scorerDepartmentId: input.scorerDepartmentId,
      scorerDepartment: input.scorerDepartmentName,
      scorerIdentityId: input.scorerIdentityId,
      scorerIdentity: input.scorerIdentityName,
      allowSelfAssessment: input.allowSelfAssessment,
      scorerUnknownRatioPolicy: input.scorerUnknownRatioPolicy,
      clauses: input.clauses.map((clause, index) => ({
        ...clause, ...participantScope.targetFields(clause),
        id: savedClauseIds[index],
        targetIdentity: ''
      }))
    }
  };
}

function assertUniqueRateRuleBatch(items) {
  const ids = new Set();
  const keys = new Set();
  for (const item of items) {
    const key = item.activityId + '::' + item.scorerKey;
    if ((item.id && ids.has(item.id)) || keys.has(key)) {
      rejectRateRule('duplicate_batch_item', scoringCopy.batchDuplicateItem);
    }
    if (item.id) ids.add(item.id);
    keys.add(key);
  }
}

function getRateRuleBatch(body) {
  const rules = Array.isArray(body && body.rules) ? body.rules : [];
  if (!rules.length) rejectRateRule('invalid_params', scoringCopy.batchItemsRequired);
  if (rules.length > MAX_BATCH_RULES) {
    rejectRateRule('batch_limit_exceeded', localeFormat(scoringCopy.batchLimitExceeded, [MAX_BATCH_RULES]));
  }
  return rules;
}

async function fetchOrgLookups(orgId) {
  const [departments, identities, templates, activities] = await Promise.all([
    departmentModel.getAll(), identityModel.getAll(), templateModel.getAll(orgId), activityModel.getAll()
  ]);
  return {
    departmentsById: buildNameMap(departments),
    identitiesById: buildNameMap(identities),
    templatesById: buildNameMap(templates),
    activitiesById: buildNameMap(activities)
  };
}

function normalizeClause(clause, lookups) {
  const scopeType = safeString(clause.scopeType);
  const targetIdentityId = safeString(clause.targetIdentityId);
  const templateConfigs = Array.isArray(clause.templateConfigs) ? clause.templateConfigs : [];
  return {
    ...participantScope.targetFields(clause),
    objectIds:clause.objectIds||[],groupNames:clause.groupNames||[],
    natureIds: natureRulePolicy.normalize(clause.natureIds),
    scopeType,
    scopeLabel: scopeType === 'assignments' ? scoringExtension.participantScope.assignmentCount(clause.targetAssignmentIds.length)
      : scopeType === 'criteria' ? scoringExtension.participantScope.conditions : RULE_SCOPE_LABEL_MAP[scopeType] || scopeType,
    targetIdentityId,
    targetIdentity: targetIdentityId ? safeString(lookups.identitiesById.get(targetIdentityId)) : '',
    requireAllComplete: clause.requireAllComplete === true,
    unknownRatioPolicies: (Array.isArray(clause.unknownRatioPolicies) ? clause.unknownRatioPolicies : []).map(policy => ({
      scopeType: safeString(policy.scopeType),
      templateIds: unknownRatioPolicyModel.uniqueTextList(policy.templateIds),
      maxPercent: Number(policy.maxPercent)
    })),
    templateConfigs: templateConfigs.map((item) => ({
      mode: item.mode || 'subjective',
      templateId: safeString(item.templateId),
      templateName: safeString(lookups.templatesById.get(safeString(item.templateId))),
      weight: Number(item.weight),
      sortOrder: Number(item.sortOrder),
      calculationMethod: safeString(item.calculationMethod) || 'weighted_average',
      trimHighCount: Number(item.trimHighCount || 0),
      trimLowCount: Number(item.trimLowCount || 0)
    })).sort((a, b) => a.sortOrder - b.sortOrder)
  };
}

function buildClauseText(clause) {
  const identityText = clause.targetIdentity
    ? localeFormat(scoringCopy.ruleClauseTargetIdentity, [clause.targetIdentity])
    : '';
  const completeText = clause.requireAllComplete
    ? scoringCopy.ruleClauseRequireAll
    : scoringCopy.ruleClauseAllowPartial;
  const questionText = clause.templateConfigs.length
    ? clause.templateConfigs.map((cfg) => localeFormat(scoringCopy.ruleClauseTemplateItem, [
      cfg.templateName || localeCopy.copy_a3c996a525,
      cfg.weight,
      cfg.sortOrder
    ])).join('、')
    : scoringCopy.ruleClauseNoTemplate;
  return (clause.scopeLabel || localeCopy.copy_f8d4dcaa31) + identityText + completeText + ' [' + questionText + ']';
}

// listRateRules
router.post('/listRateRules', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference && !await ensureAdmin(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const activityId = safeString(req.body.activityId);
    const orgId = await getCurrentOrgId();
    const lookups = await fetchOrgLookups(orgId);

    const rules = await ruleAuthorization.list(orgId, reference, activityId);

    const ruleIds = rules.map((r) => r.id);
    const allClauses = ruleIds.length ? await rateRuleClauseModel.getByRuleIds(ruleIds) : [];
    const clauseIds = allClauses.map((c) => c.id);
    const allConfigs = clauseIds.length ? await clauseTemplateConfigModel.getByClauseIds(clauseIds) : [];
    allConfigs.push(...await mixedTemplates.configs(pool, orgId, ruleIds));
    const allUnknownRatioPolicies = ruleIds.length
      ? await unknownRatioPolicyModel.getByRuleIds(ruleIds, orgId)
      : [];
    const activityUnknownRatioPolicy = activityId
      ? await activityUnknownRatioPolicyModel.getByActivity(orgId, activityId)
      : null;

    const clausesByRule = new Map();
    allClauses.forEach((c) => {
      if (!clausesByRule.has(c.rule_id)) clausesByRule.set(c.rule_id, []);
      clausesByRule.get(c.rule_id).push(c);
    });
    const configsByClause = new Map();
    allConfigs.forEach((cfg) => {
      if (!configsByClause.has(cfg.clause_id)) configsByClause.set(cfg.clause_id, []);
      configsByClause.get(cfg.clause_id).push(cfg);
    });
    const ratioPoliciesByRule = new Map();
    allUnknownRatioPolicies.forEach((policy) => {
      if (!ratioPoliciesByRule.has(policy.ruleId)) ratioPoliciesByRule.set(policy.ruleId, []);
      ratioPoliciesByRule.get(policy.ruleId).push(policy);
    });

    const result = rules.map((item) => {
      const ratioPolicies = ratioPoliciesByRule.get(item.id) || [];
      const rawClauses = (clausesByRule.get(item.id) || []).map((c) => {
        const configs = (configsByClause.get(c.id) || []).map((cfg) => ({
          mode: cfg.mode || 'subjective',
          templateId: cfg.template_id,
          templateName: safeString(lookups.templatesById.get(cfg.template_id)),
          weight: Number(cfg.weight),
          sortOrder: Number(cfg.sort_order),
          calculationMethod: safeString(cfg.calculation_method) || 'weighted_average',
          trimHighCount: Number(cfg.trim_high_count || 0),
          trimLowCount: Number(cfg.trim_low_count || 0)
        })).sort((a, b) => a.sortOrder - b.sortOrder);
        return {
          objectIds: typeof c.object_ids === 'string' ? JSON.parse(c.object_ids) : c.object_ids||[],
          groupNames: typeof c.group_names === 'string' ? JSON.parse(c.group_names) : c.group_names||[],
          ...participantScope.targetFields(c),
          scopeType: c.scope_type,
          targetIdentityId: c.target_identity_id,
          natureIds: natureRulePolicy.normalize(c.nature_ids),
          requireAllComplete: !!c.require_all_complete,
          templateConfigs: configs,
          unknownRatioPolicies: ratioPolicies.filter(policy => policy.clauseId === c.id)
        };
      });

      const clauses = rawClauses.map((clause) => normalizeClause(clause, lookups));
      return {
        id: item.id,
        activityId: item.activity_id,
        activityName: safeString(lookups.activitiesById.get(item.activity_id)),
        ...participantScope.scorerFields(item),
        scorerSelection:item.scorer_selection||'conditions',scorerAssignmentIds:typeof item.scorer_assignment_ids === 'string' ? JSON.parse(item.scorer_assignment_ids) : item.scorer_assignment_ids||[],
        scorerDepartmentId: item.scorer_department_id,
        scorerDepartment: safeString(lookups.departmentsById.get(item.scorer_department_id)),
        scorerIdentityId: item.scorer_identity_id,
        natureIds: natureRulePolicy.normalize(item.nature_ids),
        scorerIdentity: safeString(lookups.identitiesById.get(item.scorer_identity_id)),
        allowSelfAssessment: item.allow_self_assessment !== 0,
        scorerUnknownRatioPolicy: ratioPolicies.find(policy => policy.scopeType === 'scorer_total') || null,
        clauses,
        clausesText: clauses.length ? clauses.map((c) => buildClauseText(c)).join(' | ') : scoringCopy.ruleClauseNoScope
      };
    }).sort((a, b) => {
      if (a.scorerDepartment !== b.scorerDepartment) return a.scorerDepartment.localeCompare(b.scorerDepartment, 'zh-CN');
      return a.scorerIdentity.localeCompare(b.scorerIdentity, 'zh-CN');
    });

    const configurationCandidates = await ruleAuthorization.configurationCandidates(orgId, reference, activityId);
    res.json({
      status: 'success',
      rules: result,
      activityUnknownRatioPolicy: activityUnknownRatioPolicy
        ? {
          id: activityUnknownRatioPolicy.id,
          scopeType: activityUnknownRatioPolicy.scopeType,
          maxPercent: activityUnknownRatioPolicy.maxPercent
        }
        : null,
      configurationCandidates
    });
  } catch (e) {
    respondRateRuleError(res, e);
  }
});

// saveActivityUnknownRatioPolicy
router.post('/saveActivityUnknownRatioPolicy', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference && !await ensureAdmin(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const activityId = safeString(req.body.activityId);
    if (!activityId) rejectRateRule('invalid_params', scoringCopy.scoringRuleConfigInvalid);
    const maxPercent = normalizeUnknownRatioPercent(req.body.maxPercent);
    const orgId = await getCurrentOrgId();
    const result = await withTransaction(async (connection) => {
      const session = await ruleAuthorization.begin(connection, orgId, reference);
      await ruleAuthorization.requireActivityPolicySave(connection, session, orgId, activityId);
      const [activities] = await connection.query(
        'SELECT id FROM score_activities WHERE id = ? AND org_id = ? FOR UPDATE',
        [activityId, orgId]
      );
      if (!activities[0]) rejectRateRule('activity_not_found', localeCopy.copy_4f0d449737);
      return activityUnknownRatioPolicyModel.replaceForActivity(connection, orgId, activityId, maxPercent);
    });
    res.json({
      status: 'success',
      policy: result
        ? { id: result.id, scopeType: result.scopeType, maxPercent: result.maxPercent }
        : null
    });
  } catch (e) {
    respondRateRuleError(res, e);
  }
});

async function inspectEdit(connection, orgId, ruleId, input) {
  await scopeModel.requireCompatible(connection, orgId, ruleId, input.scopeVersion, rejectRateRule);
  input.mixedPlan = await mixedTemplates.prepare(connection, orgId, ruleId, input,
    reason => rejectRateRule('invalid_params', objectiveCopy[reason]));
  const subjective = { ...input, clauses: input.clauses.map(clause => ({
    ...clause, templateConfigs: clause.templateConfigs.filter(config => config.mode !== 'objective')
  })) };
  const impact = await rescoreImpact.inspectRuleEdit(connection, orgId, ruleId, rescoreImpact.ruleBasisFromInput(subjective));
  if (!input.mixedPlan?.affected.length) return impact;
  return rescoreImpact.withObjectiveChanges(impact, ruleId, input.mixedPlan.affected, input.clauses);
}

// saveRateRule
router.post('/saveRateRule', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference && !await ensureAdmin(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const orgId = await getCurrentOrgId();
    const result = await withTransaction(async (connection) => {
      const session = await ruleAuthorization.begin(connection, orgId, reference);
      const input = await normalizeRateRuleInput(connection, orgId, req.body);
      await ruleAuthorization.requireSave(connection, session, orgId, input);
      let impactedRuleId = input.id;
      if (!impactedRuleId && input.mode === 'replace') {
        const [existingRows] = await connection.query(
          'SELECT id FROM rate_target_rules WHERE activity_id = ? AND scorer_key = ? AND org_id = ? FOR UPDATE',
          [input.activityId, input.scorerKey, orgId]
        );
        impactedRuleId = existingRows[0] ? existingRows[0].id : '';
      }
      const impact = await inspectEdit(connection, orgId, impactedRuleId, input);
      if (impact && !rescoreImpact.confirmedRescore(req.body, impact)) {
        return { rescoreRequired: impact };
      }
      if (impact) await rescoreImpact.deleteRecords(connection, orgId, impact.recordIds);
      const saved = await saveRateRuleWithConnection(connection, orgId, input);
      return { saved, invalidatedRecordCount: impact ? impact.recordCount : 0 };
    });
    if (result.rescoreRequired) {
      return res.json({
        status: 'rescore_required',
        impact: rescoreImpact.publicImpact(result.rescoreRequired)
      });
    }
    res.json({ status: 'success', id: result.saved.id, rule: result.saved.rule, invalidatedRecordCount: result.invalidatedRecordCount });
  } catch (e) {
    respondRateRuleError(res, e);
  }
});

// batchSaveRateRules
router.post('/batchSaveRateRules', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference && !await ensureAdmin(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const rules = getRateRuleBatch(req.body);

    const orgId = await getCurrentOrgId();
    const results = await withTransaction(async (connection) => {
      const session = await ruleAuthorization.begin(connection, orgId, reference);
      const inputs = [];
      for (const rule of rules) inputs.push(await normalizeRateRuleInput(connection, orgId, rule));
      assertUniqueRateRuleBatch(inputs);
      for (const input of inputs) await ruleAuthorization.requireSave(connection, session, orgId, input);
      const impacts = [];
      for (const input of inputs) {
        let impactedRuleId = input.id;
        if (!impactedRuleId && input.mode === 'replace') {
          const [existingRows] = await connection.query(
            'SELECT id FROM rate_target_rules WHERE activity_id = ? AND scorer_key = ? AND org_id = ? FOR UPDATE',
            [input.activityId, input.scorerKey, orgId]
          );
          impactedRuleId = existingRows[0] ? existingRows[0].id : '';
        }
        const impact = await inspectEdit(connection, orgId, impactedRuleId, input);
        if (impact) impacts.push(impact);
      }
      const combinedImpact = rescoreImpact.combineImpacts(impacts);
      if (combinedImpact && !rescoreImpact.confirmedRescore(req.body, combinedImpact)) {
        return { rescoreRequired: combinedImpact };
      }
      if (combinedImpact) await rescoreImpact.deleteRecords(connection, orgId, combinedImpact.recordIds);
      const saved = [];
      for (const input of inputs) saved.push(await saveRateRuleWithConnection(connection, orgId, input));
      return { saved, invalidatedRecordCount: combinedImpact ? combinedImpact.recordCount : 0 };
    });
    if (results.rescoreRequired) {
      return res.json({
        status: 'rescore_required',
        impact: rescoreImpact.publicImpact(results.rescoreRequired)
      });
    }
    res.json({
      status: 'success',
      count: results.saved.length,
      invalidatedRecordCount: results.invalidatedRecordCount,
      ids: results.saved.map((item) => item.id)
    });
  } catch (e) {
    respondRateRuleError(res, e, scoringCopy.batchOperationFailed);
  }
});

// deleteRateRule
router.post('/deleteRateRule', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference && !await ensureAdmin(req)) return res.json({ status: 'forbidden' });

    const id = safeString(req.body.id);
    if (!id) return res.json({ status: 'invalid_params' });

    const orgId = await getCurrentOrgId();
    const outcome = await withTransaction(async (connection) => {
      const session = await ruleAuthorization.begin(connection, orgId, reference);
      ruleAuthorization.requireOperation(session, orgId, 'delete', id);
      const [ruleRows] = await connection.query(
        'SELECT id FROM rate_target_rules WHERE id = ? AND org_id = ? FOR UPDATE',
        [id, orgId]
      );
      if (!ruleRows[0]) return 'not_found';
      const [recordRows] = await connection.query(
        'SELECT 1 FROM score_records WHERE rule_id = ? AND org_id = ? LIMIT 1 FOR UPDATE',
        [id, orgId]
      );
      if (recordRows[0]) return 'referenced';
      const linked = await mixedTemplates.lock(connection, orgId, id);
      if ((await mixedTemplates.records(connection, orgId, linked)).length) return 'referenced';
      await mixedTemplates.remove(connection, orgId, linked);
      await clearRateRuleClauses(connection, orgId, id);
      await connection.query('DELETE FROM rate_target_rules WHERE id = ? AND org_id = ?', [id, orgId]);
      return 'success';
    });

    if (outcome === 'not_found') {
      return res.json({ status: 'rule_not_found', message: scoringCopy.scoringRuleNotFound });
    }
    if (outcome === 'referenced') {
      return res.json({ status: 'conflict', code: 'scoring_rule_referenced', message: scoringCopy.scoringRuleHasRecords });
    }
    res.json({ status: 'success' });
  } catch (e) {
    respondRateRuleError(res, e);
  }
});

// generateRateTargetRules
router.post('/generateRateTargetRules', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference && !await ensureAdmin(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const activityId = safeString(req.body.activityId);
    if (!activityId) return res.json({ status: 'invalid_params', message: localeCopy.copy_21368b3e76 });
    const activity = await activityModel.getById(activityId);
    if (!activity) return res.json({ status: 'invalid_params', message: localeCopy.copy_4f0d449737 });

    const orgId = await getCurrentOrgId();
    const outcome = await withTransaction(async (connection) => {
      const session = await ruleAuthorization.begin(connection, orgId, reference);
      ruleAuthorization.requireOperation(session, orgId, 'create', '');
      await loadRateRuleReference(
        connection,
        'SELECT id FROM score_activities WHERE id = ? AND org_id = ? FOR UPDATE',
        [activityId, orgId],
        localeCopy.copy_4f0d449737
      );
      const assignments = await participantService.listParticipants(orgId, 'assignment', connection);
      const categories = collectRuleCategories(assignments);
      const [existingRules] = await connection.query(
        `SELECT * FROM rate_target_rules
          WHERE activity_id = ? AND org_id = ?
          ORDER BY created_at, id FOR UPDATE`,
        [activityId, orgId]
      );
      const ruleIds = existingRules.map((item) => safeString(item.id)).filter(Boolean);
      const referencedRuleIds = new Set(await mixedTemplates.linkedRules(connection, orgId, activityId));
      if (ruleIds.length) {
        const [scoreRows] = await connection.query(
          'SELECT id, rule_id FROM score_records WHERE rule_id IN (?) AND org_id = ? FOR UPDATE',
          [ruleIds, orgId]
        );
        scoreRows.forEach((row) => referencedRuleIds.add(safeString(row.rule_id)));
      }

      const rulesByKey = new Map();
      const unkeyedRules = [];
      existingRules.forEach((item) => {
        const key = safeString(item.scorer_key);
        if (!key) {
          unkeyedRules.push(item);
          return;
        }
        if (!rulesByKey.has(key)) rulesByKey.set(key, []);
        rulesByKey.get(key).push(item);
      });

      const survivorByKey = new Map();
      const removableRules = [];
      for (const [key, rows] of rulesByKey.entries()) {
        const referenced = rows.filter((item) => referencedRuleIds.has(safeString(item.id)));
        if (referenced.length > 1) {
          rejectRateRule('duplicate_rules_have_records', scoringCopy.scoringRuleDuplicatesHaveRecords);
        }
        const survivor = referenced[0] || rows[0];
        survivorByKey.set(key, survivor);
        rows.forEach((item) => {
          if (item !== survivor) removableRules.push(item);
        });
      }
      unkeyedRules.forEach((item) => {
        if (!referencedRuleIds.has(safeString(item.id))) removableRules.push(item);
      });

      for (const item of removableRules) {
        ruleAuthorization.requireOperation(session, orgId, 'delete', item.id);
        await clearRateRuleClauses(connection, orgId, item.id);
        await connection.query(
          'DELETE FROM rate_target_rules WHERE id = ? AND org_id = ?',
          [item.id, orgId]
        );
      }

      // 仅在管理员重新生成时补齐空类别。已有评分、已配范围或已选性质的规则保持原样。
      const pending = [];
      const emptyCandidates = [];
      const covered = new Set();
      for (const rule of existingRules) {
        if (!['criteria','assignments'].includes(rule.scorer_selection)) continue;
        for (const row of assignments) {
          if (participantScope.matchesScorer(rule, row)) covered.add(row.department_id + '::' + row.identity_id);
        }
      }
      for (const [scorerKey, category] of categories) {
        if (covered.has(scorerKey)) continue;
        const previous = survivorByKey.get(scorerKey);
        if (!previous) {
          pending.push({ ...category, scorerKey, id: generateId() });
        } else if (previous.nature_ids == null && previous.scorer_selection === 'conditions'
          && previous.scorer_department_id === category.deptId && previous.scorer_identity_id === category.identId
          && !referencedRuleIds.has(previous.id)) {
          emptyCandidates.push({ ...category, scorerKey, existingId: previous.id });
        }
      }
      const createdCount = pending.length;
      const configured = await ruleNatures.configuredRuleIds(connection, orgId, emptyCandidates.map(row => row.existingId));
      for (const category of emptyCandidates) {
        if (configured.has(category.existingId)) continue;
        ruleAuthorization.requireOperation(session, orgId, 'update', category.existingId);
        pending.push(category);
      }
      if (pending.length) {
        await dictionaryUsage.assertDictionaryReferences({
          connection, organizationId: orgId, departmentIds: pending.map(item => item.deptId),
          identityCategoryIds: pending.map(item => item.identId)
        });
        await ruleNatures.validateGenerated(connection, orgId, pending);
      }
      const nowUtc = nowMysqlUtc();
      for (const category of pending) {
        await ruleNatures.writeGenerated(connection, orgId, activityId, category, nowUtc);
      }
      return {
        ruleCount: categories.size, createdCount,
        removedDuplicateCount: removableRules.length
      };
    });

    res.json({
      status: 'success',
      collectionName: 'rate_target_rules',
      ruleCount: outcome.ruleCount,
      createdCount: outcome.createdCount,
      keptCount: outcome.ruleCount - outcome.createdCount,
      removedDuplicateCount: outcome.removedDuplicateCount,
      // 岗位查询已按组织内连接部门和身份，未匹配的岗位不会进入类别。
      departmentsResolved: outcome.ruleCount,
      identitiesResolved: outcome.ruleCount
    });
  } catch (e) {
    respondRateRuleError(res, e);
  }
});

module.exports = router;
