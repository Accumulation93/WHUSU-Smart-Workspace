/**
 * 评分结果只由提交时固化的计算快照解释。
 * 本模块是纯读取路径：不得读取当前岗位、当前规则或当前模板来重释历史记录，也不得写库。
 */
const crypto = require('crypto');
const { safeString, toNumber, roundScore } = require('../../../utils/helpers');
const scoreRecord = require('../models/scoreRecord');
const scoreAnswer = require('../models/scoreAnswer');
const sharedCache = require('./sharedCache');
const { logger } = require('../../../utils/logger');
const { validateCalculationPolicySignature } = require('./calculationSnapshotSignature');
const {
  CALCULATION_SNAPSHOT_VERSION,
  QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION,
  UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION,
  isCanonicalCalculationSnapshot,
  isSupportedCalculationSnapshotVersion
} = require('./calculationSnapshotSchema');

function applyCalcMethod(scores, weight, method, trimH, trimL) {
  if (!scores.length) return { averageScore: 0, contributionScore: 0 };
  if (method === 'trim_extremes') {
    const totalTrim = (trimH || 0) + (trimL || 0);
    if (scores.length < totalTrim) return { averageScore: 0, contributionScore: 0 };
    const sorted = scores.slice().sort((a, b) => a - b);
    const trimmed = sorted.slice(trimL || 0, scores.length - (trimH || 0));
    if (!trimmed.length) return { averageScore: 0, contributionScore: 0 };
    const average = trimmed.reduce((sum, value) => sum + value, 0) / trimmed.length;
    return { averageScore: roundScore(average), contributionScore: roundScore(average * weight) };
  }
  const average = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  return { averageScore: roundScore(average), contributionScore: roundScore(average * weight) };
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

function calculateTemplateAnswer(template, answers, snapshotVersion) {
  const weightedQuestions = Number(snapshotVersion) >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION;
  let score = 0;
  let unknownCount = 0;
  let unknownEligibleCount = 0;
  for (const question of template.questions || []) {
    const answer = normalizeCalculationAnswer(answers.get(Number(question.globalQuestionIndex)));
    const allowUnknown = weightedQuestions && question.allowUnknown === true;
    if (allowUnknown) unknownEligibleCount += 1;
    if (weightedQuestions && answer.isUnknown) {
      if (allowUnknown) unknownCount += 1;
      continue;
    }
    const weight = weightedQuestions ? Number(question.weight) : 1;
    score += answer.score * weight;
  }
  const unknownPercent = unknownEligibleCount
    ? roundScore((unknownCount / unknownEligibleCount) * 100)
    : 0;
  return {
    score: roundScore(score),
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
  let templates = snapshot && snapshot.templates;
  if (Number(snapshot && snapshot.version) >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION) {
    delete rule.unknownRatioPolicies;
    templates = (templates || []).map(template => {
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
      if (!policyId || policyIds.has(policyId)
        || !['clause_all', 'clause_templates', 'scorer_total'].includes(scopeType)
        || !Number.isFinite(maxPercent) || maxPercent < 0 || maxPercent > 100
        || !policyTemplateIds.length
        || (scopeType !== 'scorer_total'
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

const pendingComputations = new Map();

async function computeValidScoreMap(activityId, orgId, options = {}) {
  if (options.connection || options.onRecord) return calculateScoreMap(activityId, orgId, options);
  const scope = JSON.stringify([activityId, orgId, !!options.includeCounts,
    options.visibleTargetIds ? Array.from(options.visibleTargetIds).sort() : null,
    options.diagnosticRecordIds ? Array.from(options.diagnosticRecordIds).sort() : null]);
  const key = await sharedCache.versionedKey('scoreCalculation:' + crypto.createHash('sha256').update(scope).digest('hex'), orgId);
  if (pendingComputations.has(key)) {
    const result = structuredClone(await pendingComputations.get(key));
    if (result.finalScoreMap) result.finalScoreMap.diagnostics = result.diagnostics;
    return result;
  }
  const pending = calculateScoreMap(activityId, orgId, options);
  if (pendingComputations.size < 64) pendingComputations.set(key, pending);
  try { return await pending; } finally {
    if (pendingComputations.get(key) === pending) pendingComputations.delete(key);
  }
}

async function calculateScoreMap(activityId, orgId, options = {}) {
  const visibleTargetIds = options.visibleTargetIds;
  // 诊断范围只裁剪错误说明及计数，绝不删减参与最终分计算的输入。
  const diagnosticRecordIds = options.diagnosticRecordIds;
  const diagnostics = {
    totalRecords: 0,
    acceptedRecords: 0,
    skippedRecords: 0,
    reasons: {},
    records: []
  };
  const candidates = [];
  const completionBuckets = new Map();
  const targetSnapshots = new Map();
  const policySignatures = new Map();
  const batchSize = 256;
  let cursor = null;
  while (true) {
    const records = await scoreRecord.getCalculationBatch(activityId, orgId, cursor, batchSize, {
      connection: options.connection, includeTargetContext: Boolean(options.onRecord)
    });
    if (!records.length) break;
    const answerMap = new Map();
    const answerRows = await scoreAnswer.getCalculationScores(records.map(record => record.id), orgId, options.connection);
    for (const answer of answerRows) {
      if (!answerMap.has(answer.record_id)) answerMap.set(answer.record_id, new Map());
      answerMap.get(answer.record_id).set(Number(answer.question_index), {
        score: toNumber(answer.score, 0),
        isUnknown: answer.is_unknown === true || Number(answer.is_unknown) === 1
      });
    }
    for (const record of records) {
      if (options.onRecord) options.onRecord(record);
      if (!diagnosticRecordIds || diagnosticRecordIds.has(record.id)) diagnostics.totalRecords++;
      collectCandidate(record, answerMap.get(record.id));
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
    if (answers.size !== validation.questionCount) {
      addDiagnostic(diagnostics, record.id, 'answer_count_mismatch', diagnosticRecordIds);
      return;
    }
    for (let index = 1; index <= validation.questionCount; index += 1) {
      const answer = answers.get(index);
      if (!answer || !Number.isFinite(answer.score)
        || (answer.isUnknown && snapshotVersion < QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION)) {
        addDiagnostic(diagnostics, record.id, 'answer_snapshot_mismatch', diagnosticRecordIds);
        return;
      }
    }

    if (!targetSnapshots.has(targetId)) targetSnapshots.set(targetId, snapshot.target);
    const requireAll = snapshot.clause.requireAllComplete === true;
    let completion = null;
    if (requireAll || options.includeCounts) {
      const key = safeString(snapshot.scorer.subjectKey) + '||' + safeString(snapshot.calculationPolicySignature);
      if (!completionBuckets.has(key)) {
        completionBuckets.set(key, {
          required: snapshot.clause.requiredTargets.map(target => ({
            id: safeString(target.participantId || target.assignmentId), key: safeString(target.subjectKey)
          })),
          completed: new Set(),
          counted: false,
          missing: false
        });
      }
      completion = completionBuckets.get(key);
      completion.completed.add(safeString(snapshot.target.subjectKey));
    }
    const signedPolicy = snapshot.calculationPolicySignature;
    let policySignature = Number(snapshot.version) >= CALCULATION_SNAPSHOT_VERSION
      ? policySignatures.get(signedPolicy) : '';
    if (!policySignature) {
      policySignature = buildAggregationPolicySignature(snapshot);
      if (Number(snapshot.version) >= CALCULATION_SNAPSHOT_VERSION) policySignatures.set(signedPolicy, policySignature);
    }
    const scorerCategoryKey = safeString(snapshot.rule.scorerDepartmentId)
      + '::' + safeString(snapshot.rule.scorerIdentityCategoryId);
    const scorerContext = snapshot.scorer.context || {};
    const unknownScorerCategoryKey = safeString(scorerContext.departmentId)
      + '::' + safeString(scorerContext.identityCategoryId);
    const templates = [];
    for (const template of snapshot.templates) {
      const calculation = calculateTemplateAnswer(template, answers, snapshotVersion);
      if (validateUnknownRatio(template, calculation)) {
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
        unknownCount: calculation.unknownCount,
        unknownEligibleCount: calculation.unknownEligibleCount,
        unknownPercent: calculation.unknownPercent,
        recordRuleExceeded,
        unknownRatioRules: templateUnknownRatioRules
      });
    }
    candidates.push({
      recordId: record.id,
      scorerId: safeString(snapshot.scorer.participantId),
      targetId,
      ruleId: safeString(snapshot.rule.id),
      unknownRatioPolicies: Array.isArray(snapshot.rule.unknownRatioPolicies)
        ? snapshot.rule.unknownRatioPolicies : [],
      requireAll,
      completion,
      policySignature,
      scorerCategoryKey,
      unknownScorerCategoryKey,
      unknownScorerDepartment: safeString(scorerContext.department),
      unknownScorerIdentity: safeString(scorerContext.identityCategory),
      templates
    });
  }

  for (const bucket of completionBuckets.values()) {
    bucket.missing = bucket.required.some(target => !bucket.completed.has(target.key));
  }

  const calculationMap = new Map();
  const submittedByTarget = new Map();
  const expectedByCount = new Map();
  const scorerExpectedSets = new Map();
  const unknownRatioPolicyStats = new Map();

  for (const candidate of candidates) {
    const { scorerId, targetId, completion, recordId, scorerCategoryKey, unknownScorerCategoryKey, policySignature } = candidate;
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
    if (candidate.requireAll && completion.missing) {
      addDiagnostic(diagnostics, recordId, 'required_targets_incomplete', diagnosticRecordIds);
      continue;
    }
    const candidateTemplatesById = new Map(candidate.templates.map(template => [template.templateId, template]));
    for (const policy of candidate.unknownRatioPolicies || []) {
      const policyKey = safeString(policy.policyId) + '::' + policy.scopeType + '::' + safeString(policy.clauseId);
      if (!unknownRatioPolicyStats.has(policyKey)) {
        unknownRatioPolicyStats.set(policyKey, {
          policyId: safeString(policy.policyId),
          scopeType: safeString(policy.scopeType),
          clauseId: safeString(policy.clauseId),
          templateIds: Array.isArray(policy.templateIds) ? policy.templateIds.slice() : [],
          maxPercent: Number(policy.maxPercent),
          ruleId: safeString(candidate.ruleId),
          unknownCount: 0,
          unknownEligibleCount: 0,
          recordCount: 0,
          recordsAboveLimit: 0
        });
      }
      const summary = unknownRatioPolicyStats.get(policyKey);
      let recordUnknown = 0;
      let recordEligible = 0;
      for (const templateId of policy.templateIds || []) {
        const template = candidateTemplatesById.get(templateId);
        if (!template) continue;
        recordUnknown += Number(template.unknownCount || 0);
        recordEligible += Number(template.unknownEligibleCount || 0);
      }
      summary.unknownCount += recordUnknown;
      summary.unknownEligibleCount += recordEligible;
      summary.recordCount += 1;
      if (recordEligible && recordUnknown / recordEligible * 100 > summary.maxPercent + 1e-8) {
        summary.recordsAboveLimit += 1;
      }
    }
    for (const template of candidate.templates) {
      const groupKey = targetId + '||' + scorerCategoryKey + '||' + template.templateId + '||' + policySignature;
      if (!calculationMap.has(groupKey)) {
        calculationMap.set(groupKey, {
          targetId,
          scorerGroupKey: scorerCategoryKey,
          unknownScorerCategoryKey,
          unknownScorerDepartment: candidate.unknownScorerDepartment,
          unknownScorerIdentity: candidate.unknownScorerIdentity,
          templateId: template.templateId,
          templateName: template.templateName,
          policySignature,
          weight: template.weight,
          method: template.method,
          trimHigh: template.trimHigh,
          trimLow: template.trimLow,
          unknownRatioRules: template.unknownRatioRules || [],
          scores: [],
          unknownCount: 0,
          unknownEligibleCount: 0,
          unknownRecordCount: 0,
          recordsAboveRecordLimit: 0
        });
      }
      const group = calculationMap.get(groupKey);
      group.scores.push(template.score);
      group.unknownCount += template.unknownCount;
      group.unknownEligibleCount += template.unknownEligibleCount;
      if (template.unknownCount > 0) group.unknownRecordCount += 1;
      if (template.recordRuleExceeded) group.recordsAboveRecordLimit += 1;
    }
    if (!diagnosticRecordIds || diagnosticRecordIds.has(recordId)) diagnostics.acceptedRecords++;
  }

  const finalScoreMap = new Map();
  calculationMap.forEach((item) => {
    const result = applyCalcMethod(item.scores, item.weight, item.method, item.trimHigh, item.trimLow);
    const current = finalScoreMap.get(item.targetId) || { finalScore: 0, contributorCount: 0 };
    current.finalScore = roundScore(current.finalScore + result.contributionScore);
    current.contributorCount += 1;
    current.unknownCount = Number(current.unknownCount || 0) + item.unknownCount;
    current.unknownEligibleCount = Number(current.unknownEligibleCount || 0) + item.unknownEligibleCount;
    current.unknownRecordCount = Number(current.unknownRecordCount || 0) + item.unknownRecordCount;
    current.unknownPercent = current.unknownEligibleCount
      ? roundScore(current.unknownCount / current.unknownEligibleCount * 100)
      : 0;
    finalScoreMap.set(item.targetId, current);
  });

  const scorerExpectedCount = new Map();
  scorerExpectedSets.forEach((targets, scorerId) => scorerExpectedCount.set(scorerId, targets.size));
  finalScoreMap.diagnostics = diagnostics;
  // 分组明细（计分明细视图与总分速览共用同一批分组，保证两个页签数值一致）。
  const calculationGroups = Array.from(calculationMap.values()).map((item) => Object.assign(
    {
      recordCount: item.scores.length,
      sumScore: item.scores.reduce((sum, value) => sum + value, 0),
      unknownPercent: item.unknownEligibleCount
        ? roundScore(item.unknownCount / item.unknownEligibleCount * 100)
        : 0
    },
    item,
    applyCalcMethod(item.scores, item.weight, item.method, item.trimHigh, item.trimLow)
  ));
  const unknownRatioSummary = buildUnknownRatioSummary(calculationGroups);
  unknownRatioSummary.policies = [...unknownRatioPolicyStats.values()].map((item) => ({
    ...item,
    unknownPercent: item.unknownEligibleCount
      ? roundScore(item.unknownCount / item.unknownEligibleCount * 100)
      : 0,
    exceeded: item.scopeType === 'scorer_total'
      && item.unknownEligibleCount
      && item.unknownCount / item.unknownEligibleCount * 100 > item.maxPercent + 1e-8
  }));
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
      submittedByTarget,
      expectedByCount,
      scorerExpectedCount,
      targetSnapshots,
      calculationGroups,
      unknownRatioSummary,
      diagnostics
    };
  }
  return { finalScoreMap, targetSnapshots, calculationGroups, unknownRatioSummary, diagnostics };
}

function buildUnknownRatioSummary(groups) {
  const templates = new Map();
  const categories = new Map();
  for (const group of groups || []) {
    const templateId = safeString(group.templateId);
    const rules = group.unknownRatioRules || [];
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
        exceeded: ['all_scorers', 'scorer_total'].includes(rule.scopeType)
          && item.unknownEligibleCount
          && ratio(item) > Number(rule.maxPercent) + 1e-8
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

/**
 * 计分明细视图的统一入口：返回与总分速览同源的分组结果。
 * 结果页不得再自己实现一份加权/去极值，否则两个页签必然对不上。
 */
async function listScoreCalculationGroups(activityId, orgId, options = {}) {
  const internals = await calculateScoreMap(activityId, orgId, Object.assign({}, options, { includeCounts: true }));
  return {
    groups: internals.calculationGroups || [],
    targetSnapshots: internals.targetSnapshots,
    diagnostics: internals.diagnostics
  };
}

module.exports = {
  applyCalcMethod,
  calculateTemplateAnswer,
  validateUnknownRatio,
  computeValidScoreMap,
  // 结果页统一入口：总分速览与计分明细都必须走这里，禁止再各写一份。
  computeActivityScoreMap: computeValidScoreMap,
  listScoreCalculationGroups,
  validateCalculationSnapshot,
  getHistoricalSnapshotFailure,
  buildAggregationPolicySignature,
  buildUnknownRatioSummary
};
