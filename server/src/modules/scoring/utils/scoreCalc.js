/**
 * 评分结果只由提交时固化的计算快照解释。
 * 本模块是纯读取路径：不得读取当前岗位、当前规则或当前模板来重释历史记录，也不得写库。
 */
const crypto = require('crypto');
const { safeString, toNumber, roundScore } = require('../../../utils/helpers');
const scoreArithmetic = require('./scoreArithmetic');
const { countPendingQuestions } = require('./unknownRatioActivity');
const { questionBasisSignature, scoringBasisSignature } = require('./questionBasis');
const natureCondition = require('./natureCondition');
const participantScope = require('./participantScope');
const objectPresentation = require('../services/objectPresentation');
const scoreRecord = require('../models/scoreRecord');
const scoreAnswer = require('../models/scoreAnswer');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const sharedCache = require('./sharedCache');
const { logger } = require('../../../utils/logger');
const {
  validateCalculationPolicySignature,
  hasCompleteQuestionIdentity,
  createCompletionPolicyKeyResolver
} = require('./calculationSnapshotSignature');
const {
  CALCULATION_SNAPSHOT_VERSION,
  QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION,
  UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION,
  CRITERIA_CALCULATION_SNAPSHOT_VERSION,
  isCanonicalCalculationSnapshot,
  isSupportedCalculationSnapshotVersion
} = require('./calculationSnapshotSchema');

function applyCalcMethod(scores, weight, method, trimH, trimL) {
  if (!scores.length) return { averageScore: 0, contributionScore: 0, hasScore: false };
  let selected = scores;
  if (method === 'trim_extremes') {
    const totalTrim = (trimH || 0) + (trimL || 0);
    if (scores.length <= totalTrim) return { averageScore: 0, contributionScore: 0, hasScore: false };
    const sorted = scores.slice().sort((a, b) => a - b);
    selected = sorted.slice(trimL || 0, scores.length - (trimH || 0));
  }
  // 整卷去极值仍按未舍入均分乘权重，不能先将均分取整到三位。
  const sum = scoreArithmetic.createScoreSum();
  const weighted = weight === 1 ? null : scoreArithmetic.createScoreSum();
  for (const score of selected) {
    sum.add(score);
    if (weighted) weighted.add(score, weight);
  }
  const averageScore = sum.value(selected.length);
  const contributionScore = weighted ? weighted.value(selected.length) : averageScore;
  return { averageScore, contributionScore, hasScore: true };
}

function calculateGroupResult(item) {
  if (item.mixedQuestions) return { averageScore: 0, contributionScore: 0, hasScore: false };
  // 没有“不了解”时保留原来的整卷去极值。出现缺答时只能在每题有效分内去极值。
  if (item.method === 'trim_extremes' && !item.unknownCount) {
    return applyCalcMethod(item.scores, item.weight, item.method, item.trimHigh, item.trimLow);
  }
  const total = scoreArithmetic.createScoreSum();
  let hasScore = false;
  for (const bucket of item.questionBuckets.values()) {
    const result = applyCalcMethod(bucket.scores, 1, item.method, item.trimHigh, item.trimLow);
    if (!result.hasScore) continue;
    total.add(result.averageScore, bucket.weight);
    hasScore = true;
  }
  const averageScore = total.value();
  return { averageScore, contributionScore: scoreArithmetic.weightedScore(averageScore, item.weight), hasScore };
}

function normalizeCalculationAnswer(value) {
  if (value && typeof value === 'object') {
    return {
      score: toNumber(value.score, 0),
      isUnknown: value.isUnknown === true || Number(value.isUnknown) === 1
    };
  }
  return { score: toNumber(value, 0), isUnknown: false };
}

function finiteAnswerScore(value) {
  if (value === null || value === undefined || typeof value === 'boolean'
    || (typeof value === 'string' && !value.trim())) return NaN;
  const score = Number(value);
  return Number.isFinite(score) ? score : NaN;
}

function answerScoreMatchesQuestion(question, score) {
  if (!question || !Number.isFinite(score)) return false;
  const options = Array.isArray(question.scoreOptions)
    ? question.scoreOptions.map(Number).filter(Number.isFinite)
    : [];
  if (options.length) return options.some(option => Math.abs(option - score) < 1e-8);
  const minValue = Number(question.minValue);
  const maxValue = Number(question.maxValue);
  if (Number.isFinite(minValue) && score < minValue - 1e-8) return false;
  if (Number.isFinite(maxValue) && score > maxValue + 1e-8) return false;
  const stepValue = Number(question.stepValue);
  if (Number.isFinite(stepValue) && stepValue > 0) {
    const startValue = Number(question.startValue);
    const anchor = Number.isFinite(startValue) ? startValue : (Number.isFinite(minValue) ? minValue : 0);
    const steps = (score - anchor) / stepValue;
    if (Math.abs(steps - Math.round(steps)) > 1e-8) return false;
  }
  return true;
}

function validateCalculationAnswers(snapshot, source, expectedCount) {
  const questionsByIndex = new Map();
  (snapshot && Array.isArray(snapshot.templates) ? snapshot.templates : []).forEach((template) => {
    (template.questions || []).forEach((question) => {
      const index = Number(question.globalQuestionIndex || question.questionIndex);
      if (Number.isInteger(index) && index > 0) questionsByIndex.set(index, question);
    });
  });
  const questionCount = Number(expectedCount || questionsByIndex.size);
  const answerMap = new Map();
  let invalidShape = false;
  if (source instanceof Map) {
    source.forEach((item, rawIndex) => {
      const index = Number(rawIndex);
      if (!Number.isInteger(index) || index < 1 || answerMap.has(index)) {
        invalidShape = true;
        return;
      }
      const isUnknown = item && (item.isUnknown === true || Number(item.isUnknown) === 1);
      answerMap.set(index, {
        score: isUnknown ? 0 : finiteAnswerScore(item && item.score),
        isUnknown
      });
    });
  } else {
    const rows = Array.isArray(source) ? source : [];
    const hasZeroBased = rows.some(item => Number(item && item.questionIndex) === 0);
    rows.forEach((item, position) => {
      const rawIndex = item && item.questionIndex != null ? Number(item.questionIndex) : position + 1;
      const index = hasZeroBased && item && item.questionIndex != null ? rawIndex + 1 : rawIndex;
      if (!Number.isInteger(index) || index < 1 || answerMap.has(index)) {
        invalidShape = true;
        return;
      }
      const isUnknown = item && (item.isUnknown === true || Number(item.isUnknown) === 1
        || item.is_unknown === true || Number(item.is_unknown) === 1);
      answerMap.set(index, {
        score: isUnknown ? 0 : finiteAnswerScore(item && item.score),
        isUnknown
      });
    });
  }
  if (invalidShape || answerMap.size !== questionCount) {
    return { ok: false, reason: 'answer_count_mismatch', answerMap };
  }
  for (let index = 1; index <= questionCount; index += 1) {
    const question = questionsByIndex.get(index);
    const answer = answerMap.get(index);
    if (!question || !answer) {
      return { ok: false, reason: 'answer_snapshot_mismatch', answerMap };
    }
    if (answer.isUnknown) {
      if (question.allowUnknown !== true) {
        return { ok: false, reason: 'answer_snapshot_mismatch', answerMap };
      }
      continue;
    }
    if (!answerScoreMatchesQuestion(question, answer.score)) {
      return { ok: false, reason: 'answer_snapshot_mismatch', answerMap };
    }
  }
  return { ok: true, answerMap };
}

function calculateTemplateAnswer(template, answers, snapshotVersion, countsOnly = false) {
  const weightedQuestions = Number(snapshotVersion) >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION;
  const score = scoreArithmetic.createScoreSum();
  let unknownCount = 0;
  let unknownEligibleCount = 0;
  for (const question of template.questions || []) {
    const answer = normalizeCalculationAnswer(answers.get(Number(question.globalQuestionIndex)));
    const allowUnknown = weightedQuestions && question.allowUnknown === true;
    const weight = weightedQuestions ? Number(question.weight) : 1;
    if (allowUnknown) unknownEligibleCount += 1;
    if (allowUnknown && answer.isUnknown) {
      unknownCount += 1;
      continue;
    }
    if (!countsOnly) score.add(answer.score, weight);
  }
  const unknownPercent = unknownEligibleCount
    ? roundScore((unknownCount / unknownEligibleCount) * 100)
    : 0;
  return {
    score: countsOnly ? null : score.value(),
    unknownCount,
    unknownEligibleCount,
    unknownPercent
  };
}

function validateUnknownRatio(template, calculation, scopeType = 'record') {
  const rule = (Array.isArray(template.unknownRatioRules) ? template.unknownRatioRules : [])
    .find(item => item && item.scopeType === scopeType);
  if (!rule) return null;
  if (!calculation.unknownEligibleCount || calculation.unknownCount === 0) return null;
  const limit = Number(rule.maxPercent);
  const ratio = calculation.unknownCount / calculation.unknownEligibleCount * 100;
  return ratio > limit + 1e-8 ? {
    templateId: safeString(template.templateId),
    templateName: safeString(template.templateName),
    unknownCount: calculation.unknownCount,
    unknownEligibleCount: calculation.unknownEligibleCount,
    unknownPercent: calculation.unknownPercent,
    unknownRatioLimit: limit,
    scopeType
  } : null;
}

function parseJsonObject(value) {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function sha256Json(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

/**
 * 最终权重聚合只关心同一条不可变计分策略，不能包含每位评分人各自的
 * requiredTargets。后者只用于完整性校验；把它放进最终分组键会让“排除本人”
 * 的同类别评分人各自形成一个权重组，进而重复应用权重。
 */
function buildAggregationPolicySignature(snapshot) {
  const clause = Object.assign({}, snapshot && snapshot.clause);
  delete clause.requiredTargets;
  const rule = Object.assign({}, snapshot && snapshot.rule);
  if (Number(snapshot && snapshot.version) >= CRITERIA_CALCULATION_SNAPSHOT_VERSION
    && rule.scorerSelection !== 'conditions') {
    // 同一规则可以包含多个部门、身份。实际评分岗位只作为提交证据。
    delete rule.scorerDepartmentId;
    delete rule.scorerIdentityCategoryId;
  }
  let templates = (snapshot && snapshot.templates || []).map(template => {
    const scoringTemplate = Object.assign({}, template);
    // 模板权重按当前活动规则实时覆盖，不能让“修改权重后新提交的记录”
    // 与同一规则、同一模板的旧记录拆成两组合并后重复加权。
    delete scoringTemplate.weight;
    if (hasCompleteQuestionIdentity(template.questions)) {
      delete scoringTemplate.templateName;
      scoringTemplate.questions = template.questions.map(({ scoreLabel, ...question }) => question);
    }
    return scoringTemplate;
  });
  if (Number(snapshot && snapshot.version) >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION) {
    delete rule.unknownRatioPolicies;
    templates = templates.map(template => {
      const scoringTemplate = Object.assign({}, template);
      delete scoringTemplate.unknownRatioRules;
      return scoringTemplate;
    });
  }
  return 'v1:' + sha256Json({
    rule,
    clause,
    templates: templates || []
  });
}

function validateCalculationSnapshot(record, activityId) {
  const snapshot = parseJsonObject(record.calculation_context_snapshot);
  if (!snapshot) return { ok: false, reason: 'missing_calculation_snapshot' };
  if (!isSupportedCalculationSnapshotVersion(snapshot.version)) {
    return { ok: false, reason: 'unsupported_snapshot_version' };
  }
  if (Number(snapshot.version) >= CALCULATION_SNAPSHOT_VERSION
    && !isCanonicalCalculationSnapshot(snapshot)) {
    return { ok: false, reason: 'non_canonical_snapshot' };
  }
  if (safeString(snapshot.activityId) !== safeString(activityId)) {
    return { ok: false, reason: 'snapshot_activity_mismatch' };
  }
  if (!snapshot.scorer || !safeString(snapshot.scorer.participantId) || !safeString(snapshot.scorer.subjectKey)) {
    return { ok: false, reason: 'missing_scorer_snapshot' };
  }
  if (!snapshot.target || !safeString(snapshot.target.participantId) || !safeString(snapshot.target.subjectKey)) {
    return { ok: false, reason: 'missing_target_snapshot' };
  }
  if (!snapshot.rule || !safeString(snapshot.rule.id)
    || !safeString(snapshot.rule.scorerDepartmentId)
    || !safeString(snapshot.rule.scorerIdentityCategoryId)) {
    return { ok: false, reason: 'missing_rule_snapshot' };
  }
  if (!snapshot.clause || !safeString(snapshot.clause.id)) {
    return { ok: false, reason: 'missing_clause_snapshot' };
  }
  if (Number(snapshot.version) >= CRITERIA_CALCULATION_SNAPSHOT_VERSION) {
    const scorer = snapshot.scorer.context;
    const target = snapshot.target.context;
    if (!snapshot.scorer.assignmentId || scorer.assignmentId !== snapshot.scorer.assignmentId
      || scorer.departmentId !== snapshot.rule.scorerDepartmentId
      || scorer.identityCategoryId !== snapshot.rule.scorerIdentityCategoryId
      || !participantScope.matchesScorer({
        ...snapshot.rule, scorerIdentityId: snapshot.rule.scorerIdentityCategoryId
      }, scorer)) {
      return { ok: false, reason: 'snapshot_scorer_scope_mismatch' };
    }
    if (target.targetKind === 'object') {
      if (!objectPresentation.matches(snapshot.clause, target)) {
        return { ok: false, reason: 'snapshot_target_scope_mismatch' };
      }
    } else if (!snapshot.target.assignmentId || target.assignmentId !== snapshot.target.assignmentId
      || !participantScope.matchesTarget({
        ...snapshot.clause, targetIdentityId: snapshot.clause.targetIdentityCategoryId
      }, scorer, target)) {
      return { ok: false, reason: 'snapshot_target_scope_mismatch' };
    }
  }
  if (!Array.isArray(snapshot.clause.requiredTargets)) {
    return { ok: false, reason: 'missing_required_targets_snapshot' };
  }
  if (!Array.isArray(snapshot.templates) || !snapshot.templates.length) {
    return { ok: false, reason: 'missing_template_snapshot' };
  }
  const signatureVersion = safeString(snapshot.calculationPolicySignature).split(':')[0];
  if (signatureVersion !== 'v' + Number(snapshot.version)) {
    return { ok: false, reason: 'snapshot_signature_version_mismatch' };
  }
  const recordSignature = safeString(record.template_config_signature);
  if (!recordSignature || recordSignature !== safeString(snapshot.templateConfigSignature)) {
    return { ok: false, reason: 'template_signature_mismatch' };
  }
  // v2/v3 已由规范化比较核对签名，旧版需要独立校验。
  if (Number(snapshot.version) < CALCULATION_SNAPSHOT_VERSION
    && !validateCalculationPolicySignature(snapshot, snapshot.calculationPolicySignature)) {
    return { ok: false, reason: 'calculation_policy_signature_mismatch' };
  }
  if (Number(snapshot.version) >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION) {
    if (!Array.isArray(snapshot.rule.unknownRatioPolicies)) {
      return { ok: false, reason: 'invalid_unknown_ratio_policies' };
    }
    const templateIds = new Set(snapshot.templates.map(template => safeString(template.templateId)));
    const policyIds = new Set();
    for (const policy of snapshot.rule.unknownRatioPolicies) {
      const policyId = safeString(policy && policy.policyId);
      const scopeType = safeString(policy && policy.scopeType);
      const maxPercent = Number(policy && policy.maxPercent);
      const policyTemplateIds = Array.isArray(policy && policy.templateIds) ? policy.templateIds : [];
      const isActivityTotal = scopeType === 'scorer_activity_total';
      if (!policyId || policyIds.has(policyId)
        || !['clause_all', 'clause_templates', 'scorer_total', 'scorer_activity_total'].includes(scopeType)
        || !Number.isFinite(maxPercent) || maxPercent < 0 || maxPercent > 100
        || (!isActivityTotal && !policyTemplateIds.length)
        || (isActivityTotal && policyTemplateIds.length)
        || (!isActivityTotal && scopeType !== 'scorer_total'
          && policyTemplateIds.some(templateId => !templateIds.has(templateId)))) {
        return { ok: false, reason: 'invalid_unknown_ratio_policies' };
      }
      policyIds.add(policyId);
    }
  }

  const globalIndexes = new Set();
  for (const template of snapshot.templates) {
    if (!safeString(template.templateId) || !Array.isArray(template.questions) || !template.questions.length) {
      return { ok: false, reason: 'invalid_template_snapshot' };
    }
    const weight = Number(template.weight);
    const trimHigh = Number(template.trimHighCount || 0);
    const trimLow = Number(template.trimLowCount || 0);
    const method = safeString(template.calculationMethod) || 'weighted_average';
    if (!Number.isFinite(weight) || weight < 0
      || !Number.isInteger(trimHigh) || trimHigh < 0
      || !Number.isInteger(trimLow) || trimLow < 0
      || (method !== 'weighted_average' && method !== 'trim_extremes')) {
      return { ok: false, reason: 'invalid_calculation_snapshot' };
    }
    if (Number(snapshot.version) >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION) {
      const seenScopes = new Set();
      for (const rule of Array.isArray(template.unknownRatioRules) ? template.unknownRatioRules : []) {
        const scopeType = safeString(rule && rule.scopeType);
        const maxPercent = Number(rule && rule.maxPercent);
        if (!['record', 'scorer_category', 'all_scorers'].includes(scopeType)
          || seenScopes.has(scopeType)
          || !Number.isFinite(maxPercent)
          || maxPercent < 0
          || maxPercent > 100) {
          return { ok: false, reason: 'invalid_unknown_ratio_limit' };
        }
        seenScopes.add(scopeType);
      }
    }
    for (const question of template.questions) {
      const index = Number(question.globalQuestionIndex);
      if (!Number.isInteger(index) || index < 1 || globalIndexes.has(index)) {
        return { ok: false, reason: 'invalid_question_snapshot' };
      }
      if (Number(snapshot.version) >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION
        && (!Number.isFinite(Number(question.weight)) || Number(question.weight) <= 0)) {
        return { ok: false, reason: 'invalid_question_weight' };
      }
      globalIndexes.add(index);
    }
  }
  if (!globalIndexes.size) return { ok: false, reason: 'missing_question_snapshot' };
  for (let index = 1; index <= globalIndexes.size; index += 1) {
    if (!globalIndexes.has(index)) return { ok: false, reason: 'non_contiguous_question_snapshot' };
  }
  if (snapshot.clause.requireAllComplete === true) {
    const requiredKeys = snapshot.clause.requiredTargets.map((target) => safeString(target && target.subjectKey));
    if (!requiredKeys.length || requiredKeys.some((key) => !key)) {
      return { ok: false, reason: 'invalid_required_targets_snapshot' };
    }
  }
  return { ok: true, snapshot, questionCount: globalIndexes.size };
}

function addDiagnostic(diagnostics, recordId, reason, visibleRecordIds) {
  if (visibleRecordIds && !visibleRecordIds.has(recordId)) return;
  diagnostics.skippedRecords += 1;
  diagnostics.reasons[reason] = (diagnostics.reasons[reason] || 0) + 1;
  if (diagnostics.records.length < 50) diagnostics.records.push({ recordId: safeString(recordId), reason });
}

function getHistoricalSnapshotFailure(diagnostics) {
  const reasons = diagnostics && diagnostics.reasons && typeof diagnostics.reasons === 'object'
    ? diagnostics.reasons
    : {};
  const nonFatalReasons = new Set(['required_targets_incomplete']);
  let affectedRecordCount = 0;
  Object.keys(reasons).forEach((reason) => {
    if (!nonFatalReasons.has(reason)) affectedRecordCount += Number(reasons[reason] || 0);
  });
  if (!affectedRecordCount) return null;
  const missingSnapshotCount = Number(reasons.missing_calculation_snapshot || 0);
  return {
    status: missingSnapshotCount > 0 ? 'historical_snapshot_missing' : 'historical_snapshot_invalid',
    affectedRecordCount,
    missingSnapshotCount,
    reasons
  };
}

function parsePolicyList(value) {
  const normalize = items => items.filter(item => typeof item === 'string').map(safeString);
  if (Array.isArray(value)) return normalize(value);
  if (!value) return [];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? normalize(parsed) : [];
    } catch (_) {
      return [];
    }
  }
  return [];
}

function policyValue(source, camelKey, snakeKey, fallback) {
  if (!source) return fallback;
  if (source[camelKey] !== undefined && source[camelKey] !== null) return source[camelKey];
  if (source[snakeKey] !== undefined && source[snakeKey] !== null) return source[snakeKey];
  return fallback;
}

// 常规结果使用任务清单。仅有历史对象快照时，按规则允许的岗位值检查相对条件，
// 不读取现有岗位，也不把一个组的模板计入其他组的缺项。
function historicalScopeMatches(plan, target, scopeType) {
  const assignmentId = target.assignmentId || target.context?.assignmentId || target.participantId;
  if (plan.scorerSelection === 'assignments' && !plan.allowSelfAssessment
    && !parsePolicyList(plan.scorerAssignmentIds).some(id => id !== assignmentId)) return false;
  if (scopeType === 'assignments') {
    return parsePolicyList(plan.targetAssignmentIds ?? plan.target_assignment_ids).includes(assignmentId);
  }
  const criteria = plan.targetCriteria || participantScope.targetFields({
    ...plan, natureIds: plan.clauseNatureIds
  }).targetCriteria;
  if (!criteria) return false;
  const context = target.context || {};
  if (!participantScope.matchesCriteria(criteria, context, context)) return false;
  if (plan.scorerSelection === 'assignments') return true;
  const allowed = plan.scorerCriteria || participantScope.scorerFields({
    ...plan, natureIds: plan.scorerNatureIds
  }).scorerCriteria;
  if (!allowed) return false;
  const relative = {};
  for (const key of participantScope.dimensions) {
    const same = criteria[key] === 'same' || (key === 'departmentIds' && criteria.workGroupIds === 'same');
    relative[key] = same ? allowed[key] : null;
  }
  return participantScope.matchesCriteria(relative, context);
}

function buildExpectedTemplateWeightsByTarget(planRows, targetSnapshots, currentTemplateWeights) {
  const expectedByTarget = new Map();
  if (!Array.isArray(planRows) || !planRows.length || !(targetSnapshots instanceof Map)) {
    return expectedByTarget;
  }
  targetSnapshots.forEach((target, targetId) => {
    const context = target && target.context || {};
    const targetKind = safeString(policyValue(target, 'targetKind', 'target_kind', policyValue(context, 'targetKind', 'target_kind', 'person')));
    const departmentId = safeString(context.departmentId);
    const identityId = safeString(context.identityCategoryId || context.identityId);
    const workGroupId = safeString(context.workGroupId);
    const expected = new Map();
    for (const plan of planRows) {
      if (!plan) continue;
      const scopeType = safeString(policyValue(plan, 'scopeType', 'scope_type', ''));
      const expectedTargetIdentityId = safeString(policyValue(plan, 'targetIdentityId', 'target_identity_id', ''));
      let matches = false;
      if (targetKind === 'object') {
        const objectId = safeString(policyValue(context, 'objectId', 'object_id', targetId));
        if (scopeType === 'all_objects') matches = true;
        else if (scopeType === 'specific_objects') {
          matches = parsePolicyList(policyValue(plan, 'objectIds', 'object_ids', [])).includes(objectId);
        } else if (scopeType === 'object_groups') {
          matches = parsePolicyList(policyValue(plan, 'groupNames', 'group_names', []))
            .includes(safeString(policyValue(context, 'groupName', 'group_name', '')));
        }
      } else if (scopeType === 'criteria' || scopeType === 'assignments'
        || plan.scorerSelection === 'criteria' || plan.scorerSelection === 'assignments') {
        matches = historicalScopeMatches(plan, target, scopeType);
      } else if (natureCondition.matches(policyValue(plan, 'clauseNatureIds', 'clause_nature_ids', null), context)) {
        const scorerDepartmentId = safeString(policyValue(plan, 'scorerDepartmentId', 'scorer_department_id', ''));
        if (scopeType === 'same_department_identity') {
          matches = Boolean(departmentId && departmentId === scorerDepartmentId
            && identityId === expectedTargetIdentityId);
        } else if (scopeType === 'same_department_all') {
          matches = Boolean(departmentId && departmentId === scorerDepartmentId);
        } else if (scopeType === 'same_work_group_identity') {
          matches = Boolean(departmentId && workGroupId && departmentId === scorerDepartmentId
            && identityId === expectedTargetIdentityId);
        } else if (scopeType === 'same_work_group_all') {
          matches = Boolean(departmentId && workGroupId && departmentId === scorerDepartmentId);
        } else if (scopeType === 'identity_only') {
          matches = Boolean(identityId && identityId === expectedTargetIdentityId);
        } else if (scopeType === 'all_people') {
          matches = true;
        }
      }
      if (!matches) continue;
      const row = plan;
      const key = safeString(policyValue(row, 'ruleId', 'rule_id', '')) + '::'
        + safeString(policyValue(row, 'templateId', 'template_id', ''));
      const currentWeight = currentTemplateWeights.get(key);
      expected.set(key, currentWeight === undefined ? Number(row.weight) : Number(currentWeight));
    }
    if (expected.size) expectedByTarget.set(safeString(targetId), expected);
  });
  return expectedByTarget;
}

const pendingComputations = new Map();

async function computeValidScoreMap(activityId, orgId, options = {}) {
  // 每份应评计划只属于当前请求，不能与不同授权范围的请求共用统计结果。
  if (options.connection || options.onRecord || options.activityEligiblePlan) {
    return calculateScoreMap(activityId, orgId, options);
  }
  const expectedSignature = options.expectedTemplateWeightsByTarget instanceof Map
    ? Array.from(options.expectedTemplateWeightsByTarget.entries()).map(([targetId, weights]) => [
      safeString(targetId),
      Array.from(weights.entries()).sort(([left], [right]) => left.localeCompare(right))
    ]).sort(([left], [right]) => left.localeCompare(right))
    : null;
  const weightSignature = options.currentTemplateWeights instanceof Map
    ? Array.from(options.currentTemplateWeights.entries())
      .filter(([, value]) => Number.isFinite(Number(value)))
      .map(([key, value]) => [safeString(key), Number(value)])
      .sort(([left], [right]) => left.localeCompare(right))
    : null;
  const scope = JSON.stringify([activityId, orgId, !!options.includeCounts, options.inputRevision,
    options.visibleTargetIds ? Array.from(options.visibleTargetIds).sort() : null,
    options.diagnosticRecordIds ? Array.from(options.diagnosticRecordIds).sort() : null,
    expectedSignature,
    weightSignature,
    expectedSignature === null ? options.currentTemplateWeights?.planRows : null,
    (options.currentTemplateWeights?.objectiveItems || []).map(item => [item.id, item.revision, [...item.targetIds]]),
    options.activityUnknownRatioPolicy
      ? [options.activityUnknownRatioPolicy.id, Number(options.activityUnknownRatioPolicy.maxPercent)]
      : null]);
  const key = await sharedCache.versionedKey('scoreCalculation:' + crypto.createHash('sha256').update(scope).digest('hex'), orgId);
  if (pendingComputations.has(key)) {
    const result = structuredClone(await pendingComputations.get(key));
    if (result.finalScoreMap) result.finalScoreMap.diagnostics = result.diagnostics;
    return result;
  }
  const pending = options.incremental && !options.visibleTargetIds
    ? require('../services/scoreProjection').read(activityId, orgId, options, calculateScoreMap)
    : calculateScoreMap(activityId, orgId, options);
  if (pendingComputations.size < 64) pendingComputations.set(key, pending);
  try { return await pending; } finally {
    if (pendingComputations.get(key) === pending) pendingComputations.delete(key);
  }
}

async function calculateScoreMap(activityId, orgId, options = {}) {
  const visibleTargetIds = options.visibleTargetIds;
  // 诊断范围只裁剪错误说明及计数，绝不删减参与最终分计算的输入。
  const diagnosticRecordIds = options.diagnosticRecordIds;
  // 权重是活动内可调整的现行规则。已提交记录保留原题目、选项和答案，
  // 但在活动内重新计算成绩时使用当前规则中同一模板的权重。
  const currentTemplateWeights = options.currentTemplateWeights instanceof Map
    ? options.currentTemplateWeights
    : await clauseTemplateConfigModel.getActiveWeightMapByActivity(
      activityId, orgId, options.connection
    );
  const activeTemplatePlan = currentTemplateWeights instanceof Map
    && Array.isArray(currentTemplateWeights.planRows)
    ? currentTemplateWeights.planRows
    : [];
  const diagnostics = {
    totalRecords: 0,
    acceptedRecords: 0,
    skippedRecords: 0,
    reasons: {},
    records: []
  };
  const candidates = [];
  const completionBuckets = new Map();
  const completionPolicyKey = createCompletionPolicyKeyResolver();
  const targetSnapshots = new Map();
  const questionSignatures = new Map();
  const ruleQuestions = new Map();
  const mixedQuestions = new Set();
  const projection = options.projection;
  const batchSize = 256;
  let cursor = null;
  while (true) {
    const records = projection ? await projection.batch(batchSize) : await scoreRecord.getCalculationBatch(activityId, orgId, cursor, batchSize, {
      connection: options.connection, includeTargetContext: Boolean(options.onRecord)
    });
    if (!records.length) break;
    const answerMap = new Map();
    const fresh = projection ? records.filter(row => !row.fact) : records;
    const answerRows = fresh.length ? await scoreAnswer.getCalculationScores(fresh.map(record => record.id), orgId, options.connection) : [];
    for (const answer of answerRows) {
      if (!answerMap.has(answer.record_id)) answerMap.set(answer.record_id, new Map());
      answerMap.get(answer.record_id).set(Number(answer.question_index), {
        score: finiteAnswerScore(answer.score),
        isUnknown: answer.is_unknown === true || Number(answer.is_unknown) === 1
      });
    }
    for (const record of records) {
      if (options.onRecord) options.onRecord(record);
      if (!diagnosticRecordIds || diagnosticRecordIds.has(record.id)) diagnostics.totalRecords++;
      if (record.fact) register(record.fact);
      else collectCandidate(record, answerMap.get(record.id));
    }
    if (records.length < batchSize) break;
    const last = records[records.length - 1];
    cursor = { submitted_at: last.submitted_at, id: last.id };
  }

  function collectCandidate(record, answers = new Map()) {
    const validation = validateCalculationSnapshot(record, activityId);
    if (!validation.ok) {
      addDiagnostic(diagnostics, record.id, validation.reason, diagnosticRecordIds);
      return;
    }
    const snapshot = validation.snapshot;
    const snapshotVersion = Number(snapshot.version);
    const targetId = safeString(snapshot.target.participantId);
    if (visibleTargetIds && !visibleTargetIds.has(targetId)) return;
    if (snapshot.rule.allowSelfAssessment !== true
      && safeString(snapshot.scorer.personId)
      && safeString(snapshot.scorer.personId) === safeString(snapshot.target.personId)) {
      addDiagnostic(diagnostics, record.id, 'self_assessment_snapshot_violation', diagnosticRecordIds);
      return;
    }
    const answerValidation = validateCalculationAnswers(snapshot, answers, validation.questionCount);
    if (!answerValidation.ok) {
      addDiagnostic(diagnostics, record.id, answerValidation.reason, diagnosticRecordIds);
      return;
    }
    answers = answerValidation.answerMap;

    const requireAll = snapshot.clause.requireAllComplete === true;
    const completionKey = safeString(snapshot.scorer.subjectKey) + '||' + completionPolicyKey(snapshot);
    const required = snapshot.clause.requiredTargets.map(target => ({
      id: safeString(target.participantId || target.assignmentId), key: safeString(target.subjectKey)
    }));
    // 题目只比较内容、顺序与计分条件。改名、重建题目 ID 或换展示顺序均不影响计分。
    const signedPolicy = snapshot.calculationPolicySignature;
    let signatures = questionSignatures.get(signedPolicy);
    if (!signatures) {
      signatures = snapshot.templates.map(template => {
        const basis = hasCompleteQuestionIdentity(template.questions) ? scoringBasisSignature : questionBasisSignature;
        return sha256Json(basis(template.questions));
      });
      if (signedPolicy) questionSignatures.set(signedPolicy, signatures);
    }
    const scorerCategoryKey = safeString(snapshot.rule.scorerDepartmentId)
      + '::' + safeString(snapshot.rule.scorerIdentityCategoryId);
    const scorerContext = snapshot.scorer.context || {};
    const unknownScorerCategoryKey = safeString(scorerContext.departmentId)
      + '::' + safeString(scorerContext.identityCategoryId);
    const templates = [];
    for (const template of snapshot.templates) {
      // 全评组未完成时只统计已用额度，整卷分延迟到生效时再算。
      const calculation = calculateTemplateAnswer(template, answers, snapshotVersion, requireAll);
      const weightedQuestions = snapshotVersion >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION;
      const questionAnswers = (template.questions || []).map((question, position) => {
        const index = Number(question.globalQuestionIndex || question.questionIndex);
        const answer = answers.get(index) || { score: 0, isUnknown: false };
        return {
          index: position + 1,
          weight: weightedQuestions ? Number(question.weight || 1) : 1,
          score: answer.score,
          isUnknown: weightedQuestions && answer.isUnknown === true
        };
      });
      if (validateUnknownRatio(template, calculation)) {
        trackBasis({ target: snapshot.target, targetId, completionKey, required, signatures,
          ruleId: snapshot.rule.id, templates: snapshot.templates });
        addDiagnostic(diagnostics, record.id, 'unknown_ratio_exceeded', diagnosticRecordIds);
        return;
      }
      const templateUnknownRatioRules = Number(snapshot.version) >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
        ? (snapshot.rule.unknownRatioPolicies || [])
          .filter(policy => (policy.templateIds || []).includes(template.templateId))
          .map(policy => ({
            policyId: policy.policyId,
            scopeType: policy.scopeType,
            maxPercent: Number(policy.maxPercent),
            templateIds: policy.templateIds
          }))
        : (Array.isArray(template.unknownRatioRules) ? template.unknownRatioRules : []);
      const recordRule = templateUnknownRatioRules
        .find(rule => rule.scopeType === 'record');
      const recordRuleExceeded = Boolean(recordRule
        && calculation.unknownEligibleCount
        && calculation.unknownCount / calculation.unknownEligibleCount * 100 > Number(recordRule.maxPercent) + 1e-8);
      templates.push({
        templateId: safeString(template.templateId),
        templateName: safeString(template.templateName),
        weight: Number(template.weight),
        method: safeString(template.calculationMethod) || 'weighted_average',
        trimHigh: Number(template.trimHighCount || 0),
        trimLow: Number(template.trimLowCount || 0),
        score: calculation.score,
        questionAnswers,
        unknownCount: calculation.unknownCount,
        unknownEligibleCount: calculation.unknownEligibleCount,
        unknownPercent: calculation.unknownPercent,
        recordRuleExceeded,
        unknownRatioRules: templateUnknownRatioRules
      });
    }
    const snapshotPolicies = Array.isArray(snapshot.rule.unknownRatioPolicies)
      ? snapshot.rule.unknownRatioPolicies
      : [];
    const fact = {
      recordId: record.id, questionCount: validation.questionCount, target: snapshot.target, required, completionKey, signatures,
      scorerId: safeString(snapshot.scorer.participantId),
      targetId,
      targetWorkGroupId: safeString(snapshot.target.context && snapshot.target.context.workGroupId),
      ruleId: safeString(snapshot.rule.id),
      unknownRatioPolicies: snapshotPolicies,
      requireAll,
      scorerCategoryKey,
      unknownScorerCategoryKey,
      unknownScorerDepartment: safeString(scorerContext.department),
      unknownScorerIdentity: safeString(scorerContext.identityCategory),
      templates
    };
    if (projection) projection.remember(record, fact);
    register(fact);
  }

  function trackBasis(fact) {
    if (!targetSnapshots.has(fact.targetId)) {
      const { studentId, student_id, ...context } = fact.target.context || {};
      targetSnapshots.set(fact.targetId, { ...fact.target, context });
    }
    if (!completionBuckets.has(fact.completionKey)) {
      completionBuckets.set(fact.completionKey, {
        required: fact.required, completed: new Set(), counted: false, missing: false
      });
    }
    const completion = completionBuckets.get(fact.completionKey);
    completion.completed.add(safeString(fact.target.subjectKey));
    fact.templates.forEach((template, index) => {
      const key = fact.ruleId + '::' + template.templateId;
      if (ruleQuestions.has(key) && ruleQuestions.get(key) !== fact.signatures[index]) mixedQuestions.add(key);
      ruleQuestions.set(key, fact.signatures[index]);
    });
    return completion;
  }

  function register(fact) {
    const completion = trackBasis(fact);
    const templates = fact.templates.map(template => {
      const weight = currentTemplateWeights.get(fact.ruleId + '::' + template.templateId);
      return weight === undefined ? template : { ...template, weight };
    });
    const useCurrentActivityPolicy = Object.prototype.hasOwnProperty.call(options, 'activityUnknownRatioPolicy');
    const policies = useCurrentActivityPolicy
      ? fact.unknownRatioPolicies.filter(policy => safeString(policy && policy.scopeType) !== 'scorer_activity_total')
      : fact.unknownRatioPolicies;
    if (useCurrentActivityPolicy && options.activityUnknownRatioPolicy) {
      policies.push({
        policyId: safeString(options.activityUnknownRatioPolicy.id),
        scopeType: 'scorer_activity_total', clauseId: '', templateIds: [],
        maxPercent: Number(options.activityUnknownRatioPolicy.maxPercent)
      });
    }
    candidates.push({ ...fact, unknownRatioPolicies: policies, completion, templates });
  }

  for (const bucket of completionBuckets.values()) {
    bucket.missing = bucket.required.some(target => !bucket.completed.has(target.key));
  }

  const expectedTemplateWeightsByTarget = options.expectedTemplateWeightsByTarget instanceof Map
    ? options.expectedTemplateWeightsByTarget
    : buildExpectedTemplateWeightsByTarget(activeTemplatePlan, targetSnapshots, currentTemplateWeights);
  if (projection) projection.plan(candidates, mixedQuestions, currentTemplateWeights, expectedTemplateWeightsByTarget,
    options.expectedTemplateWeightsByTarget instanceof Map);

  const calculationMap = new Map();
  const submittedByTarget = new Map();
  const acceptedTargetIds = new Set();
  const expectedByCount = new Map();
  const scorerExpectedSets = new Map();
  const unknownRatioPolicyRows = [];

  for (const candidate of candidates) {
    const { scorerId, targetId, completion, recordId, scorerCategoryKey, unknownScorerCategoryKey } = candidate;
    if (options.includeCounts) {
      if (!submittedByTarget.has(targetId)) submittedByTarget.set(targetId, new Set());
      submittedByTarget.get(targetId).add(scorerId);
    }
    if (options.includeCounts && !completion.counted) {
      completion.counted = true;
      if (!scorerExpectedSets.has(scorerId)) scorerExpectedSets.set(scorerId, new Set());
      completion.required.forEach(target => {
        if (target.id) expectedByCount.set(target.id, (expectedByCount.get(target.id) || 0) + 1);
        if (target.key) scorerExpectedSets.get(scorerId).add(target.key);
      });
    }
    const inactive = candidate.requireAll && completion.missing;
    // 已保存的问卷即使暂不计分，也占用累计额度。其余统计仍只接受已生效的问卷。
    const policies = inactive
      ? candidate.unknownRatioPolicies.filter(isCumulativePolicy)
      : candidate.unknownRatioPolicies;
    appendUnknownRatioPolicyRows(unknownRatioPolicyRows, policies,
      scorerId, targetId, candidate.ruleId, candidate.templates);
    if (inactive) {
      addDiagnostic(diagnostics, recordId, 'required_targets_incomplete', diagnosticRecordIds);
      continue;
    }
    acceptedTargetIds.add(targetId);
    for (const template of candidate.templates) {
      // 模板权重按“规则 + 模板”维护。同一模板出现在两条规则中时，
      // 两份评价不能混进一组后套用其中一条规则的权重。
      const groupKey = targetId + '||' + safeString(candidate.ruleId) + '||'
        + template.templateId;
      if (projection && projection.reused.has(targetId)) {
        calculationMap.set(groupKey, projection.group(groupKey));
        continue;
      }
      if (!calculationMap.has(groupKey)) {
        calculationMap.set(groupKey, {
          targetId,
          scorerGroupKey: scorerCategoryKey,
          unknownScorerCategoryKey,
          unknownScorerDepartment: candidate.unknownScorerDepartment,
          unknownScorerIdentity: candidate.unknownScorerIdentity,
          templateId: template.templateId,
          templateName: template.templateName,
          ruleId: safeString(candidate.ruleId),
          mixedQuestions: mixedQuestions.has(candidate.ruleId + '::' + template.templateId),
          weight: template.weight,
          method: template.method,
          trimHigh: template.trimHigh,
          trimLow: template.trimLow,
          targetWorkGroupId: candidate.targetWorkGroupId,
          unknownRatioRules: template.unknownRatioRules || [],
          scores: [],
          questionBuckets: new Map(),
          unknownCount: 0,
          unknownEligibleCount: 0,
          unknownRecordCount: 0,
          recordsAboveRecordLimit: 0
        });
      }
      const group = calculationMap.get(groupKey);
      let score = template.score;
      if (score === null) {
        const total = scoreArithmetic.createScoreSum();
        for (const answer of template.questionAnswers) {
          if (!answer.isUnknown) total.add(answer.score, answer.weight);
        }
        score = total.value();
      }
      group.scores.push(score);
      for (const answer of template.questionAnswers || []) {
        let bucket = group.questionBuckets.get(answer.index);
        if (!bucket) {
          bucket = { weight: answer.weight, scores: [] };
          group.questionBuckets.set(answer.index, bucket);
        }
        if (!answer.isUnknown) bucket.scores.push(Number(answer.score || 0));
      }
      group.unknownCount += template.unknownCount;
      group.unknownEligibleCount += template.unknownEligibleCount;
      if (template.unknownCount > 0) group.unknownRecordCount += 1;
      if (template.recordRuleExceeded) group.recordsAboveRecordLimit += 1;
    }
    if (!diagnosticRecordIds || diagnosticRecordIds.has(recordId)) diagnostics.acceptedRecords++;
  }

  const finalScoreMap = new Map();
  const calculationGroups = [];
  calculationMap.forEach((item) => {
    if (projection && projection.reused.has(item.targetId)) {
      calculationGroups.push(item);
      finalScoreMap.set(item.targetId, projection.reused.get(item.targetId));
      return;
    }
    const { scores, questionBuckets, ...group } = item;
    const result = calculateGroupResult(item);
    const current = finalScoreMap.get(item.targetId) || {
      finalScore: 0,
      contributorCount: 0,
      contributorWeight: 0,
      contributedKeys: new Set()
    };
    if (result.hasScore) {
      current.finalScore = roundScore(current.finalScore + result.contributionScore);
      current.contributorCount += 1;
      current.contributorWeight = roundScore(current.contributorWeight + item.weight);
      current.contributedKeys.add(item.ruleId + '::' + item.templateId);
    }
    // 逐题平均、去极值和舍入均会改变均分，答卷原始合计须直接累加各份模板分。
    const sum = scoreArithmetic.createScoreSum();
    for (const score of scores) sum.add(score);
    calculationGroups.push({
      ...group, ...result, recordCount: scores.length,
      sumScore: sum.value(),
      unknownPercent: item.unknownEligibleCount
        ? roundScore(item.unknownCount / item.unknownEligibleCount * 100) : 0
    });
    current.unknownCount = Number(current.unknownCount || 0) + item.unknownCount;
    current.unknownEligibleCount = Number(current.unknownEligibleCount || 0) + item.unknownEligibleCount;
    current.unknownRecordCount = Number(current.unknownRecordCount || 0) + item.unknownRecordCount;
    current.unknownPercent = current.unknownEligibleCount
      ? roundScore(current.unknownCount / current.unknownEligibleCount * 100)
      : 0;
    finalScoreMap.set(item.targetId, current);
  });
  // 一个客观项对每个适用对象至多贡献一次。它不产生主观答卷、互评人数或“不清楚”记录。
  for (const item of currentTemplateWeights.objectiveItems || []) {
    for (const targetId of item.targetIds) {
      if (visibleTargetIds && !visibleTargetIds.has(targetId)) continue;
      if (projection && projection.reused.has(targetId)) {
        finalScoreMap.set(targetId, projection.reused.get(targetId));
        continue;
      }
      const current = finalScoreMap.get(targetId) || {
        finalScore: 0, contributorCount: 0, contributorWeight: 0, contributedKeys: new Set()
      };
      const score = item.scores.get(targetId) ?? null;
      const contributionScore = score === null ? null : scoreArithmetic.weightedScore(score, item.weight);
      if (!current.objectiveItems) current.objectiveItems = [];
      current.objectiveItems.push({ itemId: item.id, categoryName: item.categoryName || '', name: item.name, weight: item.weight, score, contributionScore });
      if (score !== null) {
        current.finalScore = roundScore(current.finalScore + contributionScore);
        current.contributorCount++;
        current.contributedKeys.add('objective:' + item.id);
      }
      finalScoreMap.set(targetId, current);
    }
  }
  finalScoreMap.forEach((current, targetId) => {
    if (projection && projection.reused.has(targetId)) return;
    const targetKey = safeString(targetId);
    const expected = new Map(expectedTemplateWeightsByTarget.get(targetKey));
    for (const item of current.objectiveItems || []) expected.set('objective:' + item.itemId, item.weight);
    const expectedKeys = expected ? [...expected.keys()] : [];
    const missingKeys = expectedKeys.filter(key => !current.contributedKeys.has(key));
    // 应评权重总和与读取顺序无关。保留各权重的四位小数，合计后再统一舍入。
    const weightSum = scoreArithmetic.createScoreSum();
    for (const weight of expected.values()) weightSum.add(1, weight || 0);
    const expectedWeightTotal = weightSum.value();
    const hasAuthoritativeExpectation = options.expectedTemplateWeightsByTarget instanceof Map;
    const hasCurrentTargetExpectation = hasAuthoritativeExpectation && expectedTemplateWeightsByTarget.has(targetKey);
    const hasFinalScore = expectedKeys.length
      ? missingKeys.length === 0 && current.contributorCount > 0
      : (hasCurrentTargetExpectation ? false : current.contributorCount > 0);
    if (!hasFinalScore) current.finalScore = null;
    current.hasFinalScore = hasFinalScore;
    current.expectedComponentCount = expectedKeys.length;
    current.missingComponentCount = missingKeys.length;
    current.expectedWeightTotal = expectedWeightTotal;
    current.contributorWeight = expected && expectedKeys.length
      ? expectedWeightTotal
      : roundScore(current.contributorWeight);
    delete current.contributedKeys;
  });

  const scorerExpectedCount = new Map();
  scorerExpectedSets.forEach((targets, scorerId) => scorerExpectedCount.set(scorerId, targets.size));
  finalScoreMap.diagnostics = diagnostics;
  const unknownRatioSourceGroups = calculationGroups;
  const unknownRatioSummary = buildUnknownRatioSummaryForTargets(
    unknownRatioSourceGroups,
    unknownRatioPolicyRows,
    null,
    options.activityEligiblePlan
  );
  logger.debug('computeValidScoreMap immutable snapshot stats', {
    activityId,
    orgId,
    totalRecords: diagnostics.totalRecords,
    acceptedRecords: diagnostics.acceptedRecords,
    skippedRecords: diagnostics.skippedRecords,
    reasons: diagnostics.reasons,
    calculationGroups: calculationMap.size
  });

  if (options.includeCounts) {
    return {
      finalScoreMap,
      acceptedTargetIds,
      submittedByTarget,
      expectedByCount,
      scorerExpectedCount,
      targetSnapshots,
      calculationGroups,
      unknownRatioSummary,
      unknownRatioPolicyRows,
      diagnostics
    };
  }
  return {
    finalScoreMap,
    acceptedTargetIds,
    targetSnapshots,
    calculationGroups,
    unknownRatioSummary,
    unknownRatioPolicyRows,
    diagnostics
  };
}

function buildUnknownRatioSummary(groups, ruleExceeded = new Map(), restricted = false) {
  const templates = new Map();
  const categories = new Map();
  for (const group of groups || []) {
    const templateId = safeString(group.templateId);
    const rules = restricted ? (group.unknownRatioRules || []).filter(rule => !isCumulativePolicy(rule))
      : group.unknownRatioRules || [];
    const summaryKey = templateId + '::' + JSON.stringify(rules);
    if (!templates.has(summaryKey)) {
      templates.set(summaryKey, {
        summaryKey,
        templateId,
        templateName: safeString(group.templateName),
        unknownRatioRules: rules,
        hasScorerCategoryRule: rules.some(rule => ['scorer_category', 'scorer_total'].includes(rule.scopeType)),
        unknownCount: 0,
        unknownEligibleCount: 0,
        recordCount: 0,
        recordsAboveRecordLimit: 0
      });
    }
    const template = templates.get(summaryKey);
    template.unknownCount += Number(group.unknownCount || 0);
    template.unknownEligibleCount += Number(group.unknownEligibleCount || 0);
    template.recordCount += Number(group.recordCount || 0);
    template.recordsAboveRecordLimit += Number(group.recordsAboveRecordLimit || 0);

    const categoryKey = safeString(group.unknownScorerCategoryKey) + '::' + summaryKey;
    if (!categories.has(categoryKey)) {
      categories.set(categoryKey, {
        templateId,
        summaryKey,
        scorerCategoryKey: safeString(group.unknownScorerCategoryKey),
        scorerDepartment: safeString(group.unknownScorerDepartment),
        scorerIdentity: safeString(group.unknownScorerIdentity),
        unknownCount: 0,
        unknownEligibleCount: 0,
        recordCount: 0
      });
    }
    const category = categories.get(categoryKey);
    category.unknownCount += Number(group.unknownCount || 0);
    category.unknownEligibleCount += Number(group.unknownEligibleCount || 0);
    category.recordCount += Number(group.recordCount || 0);
  }
  const ratio = item => item.unknownEligibleCount
    ? roundScore(item.unknownCount / item.unknownEligibleCount * 100)
    : 0;
  return {
    templates: [...templates.values()].map(item => ({
      ...item,
      unknownPercent: ratio(item),
      scopes: (item.unknownRatioRules || []).map(rule => ({
        ...rule,
        actualCount: item.unknownCount,
        actualEligibleCount: item.unknownEligibleCount,
        actualPercent: ratio(item),
        exceeded: rule.scopeType === 'scorer_total' && ruleExceeded.has(rule.policyId)
          ? ruleExceeded.get(rule.policyId)
          : ['all_scorers', 'scorer_total'].includes(rule.scopeType)
            && item.unknownEligibleCount && ratio(item) > Number(rule.maxPercent) + 1e-8
      }))
    })),
    scorerCategories: [...categories.values()]
      .filter(item => {
        const template = templates.get(item.summaryKey);
        return (template && template.unknownRatioRules || [])
          .some(rule => ['scorer_category', 'scorer_total'].includes(rule.scopeType));
      })
      .map(item => ({
        ...item,
        unknownPercent: ratio(item)
      }))
  };
}

function isCumulativePolicy(policy) {
  return policy.scopeType === 'scorer_total' || policy.scopeType === 'scorer_activity_total';
}

// 速览与明细复用同一份按评分人、对象和规则拆分的统计，累计限制不能按单份判断。
function appendUnknownRatioPolicyRows(rows, policies, scorerId, targetId, ruleId, templates) {
  for (const policy of policies || []) {
    const scopeType = safeString(policy.scopeType);
    const isScorerScoped = scopeType === 'scorer_total' || scopeType === 'scorer_activity_total';
    const templateIds = Array.isArray(policy.templateIds) ? policy.templateIds : [];
    let unknownCount = 0;
    let unknownEligibleCount = 0;
    for (const template of templates) {
      if (scopeType !== 'scorer_activity_total' && !templateIds.includes(template.templateId)) continue;
      unknownCount += Number(template.unknownCount || 0);
      unknownEligibleCount += Number(template.unknownEligibleCount || 0);
    }
    const maxPercent = Number(policy.maxPercent);
    rows.push({
      policyId: safeString(policy.policyId),
      scopeType,
      scorerId: isScorerScoped ? safeString(scorerId) : '',
      clauseId: safeString(policy.clauseId),
      templateIds: templateIds.slice(),
      maxPercent,
      ruleId: safeString(ruleId),
      targetId,
      unknownCount,
      unknownEligibleCount,
      recordsAboveLimit: Boolean(!isScorerScoped && unknownEligibleCount
        && unknownCount / unknownEligibleCount * 100 > maxPercent + 1e-8)
    });
  }
}

function buildUnknownRatioPolicySummary(rows, activityEligiblePlan, ruleExceeded) {
  const policies = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const policyId = safeString(row && row.policyId);
    if (!policyId) continue;
    if (isCumulativePolicy(row) && activityEligiblePlan === null) continue;
    // 重存同一规则会重建政策编号。仅对范围完整的规则累计按实际配置分组，保留原编号供展示。
    const policyKey = row.scopeType === 'scorer_total' && row.ruleId && !row.clauseId
      && Array.isArray(row.templateIds) && row.templateIds.length
      ? JSON.stringify([row.scopeType, row.ruleId, row.templateIds.slice().sort(), Number(row.maxPercent)])
      : 'id:' + policyId;
    if (!policies.has(policyKey)) {
      policies.set(policyKey, {
        policyId,
        scopeType: safeString(row.scopeType),
        clauseId: safeString(row.clauseId),
        templateIds: Array.isArray(row.templateIds) ? row.templateIds.slice() : [],
        maxPercent: Number(row.maxPercent),
        ruleId: safeString(row.ruleId),
        unknownCount: 0,
        unknownEligibleCount: 0,
        recordCount: 0,
        recordsAboveLimit: 0,
        scorerStats: new Map()
      });
    }
    const policy = policies.get(policyKey);
    if (ruleExceeded && policy.scopeType === 'scorer_total') {
      if (!policy.ids) policy.ids = new Set();
      policy.ids.add(policyId);
    }
    policy.unknownCount += Number(row.unknownCount || 0);
    policy.unknownEligibleCount += Number(row.unknownEligibleCount || 0);
    policy.recordCount += 1;
    if (row.recordsAboveLimit) policy.recordsAboveLimit += 1;
    if (['scorer_total', 'scorer_activity_total'].includes(policy.scopeType)) {
      const scorerId = safeString(row.scorerId);
      const stats = policy.scorerStats.get(scorerId) || { unknownCount: 0, unknownEligibleCount: 0 };
      stats.unknownCount += Number(row.unknownCount || 0);
      stats.unknownEligibleCount += Number(row.unknownEligibleCount || 0);
      if (activityEligiblePlan) {
        if (!stats.submittedTargets) stats.submittedTargets = new Set();
        stats.submittedTargets.add(safeString(row.targetId));
      }
      policy.scorerStats.set(scorerId, stats);
    }
  }
  const ratio = item => item.unknownEligibleCount
    ? roundScore(item.unknownCount / item.unknownEligibleCount * 100)
    : 0;
  return [...policies.values()].map((item) => {
    if (isCumulativePolicy(item) && activityEligiblePlan) {
      // 已交对象沿用提交时的题目快照，其他对象补上当前应评题量。各评分人的额度独立。
      for (const [scorerId, stats] of item.scorerStats) {
        const byRule = item.scopeType === 'scorer_total';
        const pending = byRule && (!item.ruleId || item.clauseId || !item.templateIds.length) ? 0
          : countPendingQuestions(activityEligiblePlan.get(scorerId), stats.submittedTargets,
            byRule ? item.ruleId : null, item.templateIds);
        stats.unknownEligibleCount += pending;
        item.unknownEligibleCount += pending;
      }
    }
    const scorerStats = [...item.scorerStats.values()];
    const violatingScorerCount = ['scorer_total', 'scorer_activity_total'].includes(item.scopeType)
      ? scorerStats.filter(stats => stats.unknownEligibleCount
        && stats.unknownCount / stats.unknownEligibleCount * 100 > item.maxPercent + 1e-8).length
      : 0;
    const exceeded = ['scorer_total', 'scorer_activity_total'].includes(item.scopeType)
      ? violatingScorerCount > 0
      : item.recordsAboveLimit > 0
        || (['all_scorers', 'scorer_category'].includes(item.scopeType)
          && item.unknownEligibleCount > 0
          && ratio(item) > item.maxPercent + 1e-8);
    // 模板明细保留提交时的原编号，但不能用局部题量判定整条规则是否超限。
    if (item.ids) for (const id of item.ids) ruleExceeded.set(id, exceeded);
    return {
      policyId: item.policyId,
      scopeType: item.scopeType,
      clauseId: item.clauseId,
      templateIds: item.templateIds,
      maxPercent: item.maxPercent,
      ruleId: item.ruleId,
      unknownCount: item.unknownCount,
      unknownEligibleCount: item.unknownEligibleCount,
      unknownPercent: ratio(item),
      recordCount: item.recordCount,
      recordsAboveLimit: item.recordsAboveLimit,
      scorerCount: scorerStats.length,
      violatingScorerCount,
      exceeded
    };
  });
}

function buildUnknownRatioSummaryForTargets(groups, policyRows, targetIds, activityEligiblePlan) {
  const allowed = targetIds ? new Set([...targetIds].map(safeString)) : null;
  const filteredGroups = allowed
    ? (Array.isArray(groups) ? groups : []).filter(group => allowed.has(safeString(group && group.targetId)))
    : (Array.isArray(groups) ? groups : []);
  const rows = Array.isArray(policyRows) ? policyRows : [];
  // 筛选只决定展示哪些评分人的哪项额度。保留其在同一累计范围内已交的其他问卷。
  const key = row => row.scopeType === 'scorer_total'
    ? JSON.stringify([row.scorerId, row.ruleId]) : row.scorerId;
  const selectedScorers = allowed && activityEligiblePlan
    ? new Set(rows.filter(row => isCumulativePolicy(row) && allowed.has(safeString(row.targetId))).map(key))
    : null;
  const filteredPolicyRows = allowed ? rows.filter(row =>
    selectedScorers && isCumulativePolicy(row)
      ? selectedScorers.has(key(row))
      : allowed.has(safeString(row.targetId))) : rows;
  const ruleExceeded = new Map();
  const policies = buildUnknownRatioPolicySummary(filteredPolicyRows, activityEligiblePlan, ruleExceeded);
  return { ...buildUnknownRatioSummary(filteredGroups, ruleExceeded, activityEligiblePlan === null), policies };
}

/**
 * 计分明细视图的统一入口：返回与总分速览同源的分组结果。
 * 结果页不得再自己实现一份加权/去极值，否则两个页签必然对不上。
 */
async function listScoreCalculationGroups(activityId, orgId, options = {}) {
  const internals = await computeValidScoreMap(activityId, orgId, Object.assign({}, options, { includeCounts: true }));
  return {
    groups: internals.calculationGroups || [],
    targetSnapshots: internals.targetSnapshots,
    diagnostics: internals.diagnostics
  };
}

module.exports = {
  applyCalcMethod,
  calculateTemplateAnswer,
  validateCalculationAnswers,
  answerScoreMatchesQuestion,
  validateUnknownRatio,
  computeValidScoreMap,
  // 结果页统一入口：总分速览与计分明细都必须走这里，禁止再各写一份。
  computeActivityScoreMap: computeValidScoreMap,
  listScoreCalculationGroups,
  validateCalculationSnapshot,
  getHistoricalSnapshotFailure,
  buildAggregationPolicySignature,
  buildUnknownRatioSummary,
  appendUnknownRatioPolicyRows,
  buildUnknownRatioPolicySummary,
  buildUnknownRatioSummaryForTargets
};
