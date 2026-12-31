const participantScope = require('../utils/participantScope');
const { createTaskDirectory, comparePendingScorers } = require('../utils/taskDirectory');
const { acquireSubmission } = require('../services/submissionQueue');
const localeCopy = require('../../../locales/zh-CN/generated/modules/scoring/routes/scoring');
const scoringCopy = require('../../../locales/zh-CN/modules/scoring');
const scoringExtension = require('../../../locales/zh-CN/scoringExtension');
const { format: localeFormat } = require('../../../locales/runtime');
const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { respondScoringResponse, publicScoringHeaders } = require('../utils/scoringPrivacy');
const { safeString, toNumber, makeOrgRuleKey, generateId } = require('../../../utils/helpers');
const { nowMysqlUtc, getSystemDate, formatDateOnly } = require('../../../utils/dateTime');

const identityModel = require('../../../core/models/identity');
const systemConfigModel = require('../../../core/models/systemConfig');
const pubCache = require('../utils/pubCache');
const sharedCache = require('../utils/sharedCache');
const scoreActivityModel = require('../models/scoreActivity');
const { locationPolicy } = require('../models/activityExtension');
const scoreTemplateModel = require('../models/scoreTemplate');
const scoreQuestionModel = require('../models/scoreQuestion');
const unknownRatioPolicyModel = require('../models/unknownRatioPolicy');
const activityUnknownRatioPolicyModel = require('../models/activityUnknownRatioPolicy');
const unknownRatioActivity = require('../utils/unknownRatioActivity');
const { createPendingCounter } = require('../services/activityUnknownBudget');
const rateRuleModel = require('../models/rateRule');
const rateRuleClauseModel = require('../models/rateRuleClause');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const scoreRecordModel = require('../models/scoreRecord');
const scoreAnswerModel = require('../models/scoreAnswer');
const { groupStoredAnswers, indexQuotaAnswers } = require('../utils/storedAnswers');
const scoreAudit = require('../models/scoreAuditHistory');
const { resolveRequestAdmin: ensureAdmin } = require('../../../core/services/adminRequestContext');
const { getAuthenticatedContext } = require('../../../core/services/authenticatedContext');
const { resolveCurrentActor } = require('../../../core/services/currentActor');
const unifiedIdentityModel = require('../../../core/models/unifiedIdentity');
const participantService = require('../services/participants');
const scoreCalc = require('../utils/scoreCalc');
const {
  canonicalizeCalculationSnapshot,
  SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION,
  UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
} = require('../utils/calculationSnapshotSchema');
const scoreOptionsTool = require('../utils/scoringScoreOptions');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const { authorizedParticipationRead } = require('../services/authorizedParticipationRead');
const participationAuthorization = require('../models/participationAuthorization');
const targets = require('../models/scoringTargets');
const scoringLocation = require('../models/scoringLocation');
const natureCondition = require('../utils/natureCondition');

function normalizeActivityDate(value) {
  if (!value) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return formatDateOnly(safeString(value).slice(0, 10));
}

async function getActivityWindowState(activity, connection) {
  const now = Date.now();
  const config = await systemConfigModel.get(connection);
  const today = getSystemDate(now, config && config.timezone);
  const startDate = normalizeActivityDate(activity && activity.start_date);
  const endDate = normalizeActivityDate(activity && activity.end_date);
  if (startDate && today < startDate) return 'activity_not_started';
  if (endDate && today > endDate) return 'activity_ended';
  return 'open';
}

async function invalidateScoreResultCaches(activityId, orgId) {
  await Promise.all([
    pubCache.invalidate(activityId, orgId),
    sharedCache.invalidatePrefix('overview_' + orgId + '_' + activityId + '_')
  ]);
}

// ──────────────────────────── helpers ────────────────────────────

// 任职查询已经按组织关联部门、身份和职能组。只有需要展示的人才生成完整资料。
function normalizeHrPerson(record, display = false) {
  if (targets.isObject(record)) return {...record};
  const departmentId = safeString(record.department_id);
  const identityId = safeString(record.identity_id);
  const workGroupId = safeString(record.work_group_id);
  if (!display) {
    return {
      departmentId, identityId, workGroupId,
      assignmentId: safeString(record.assignment_id || record.id),
      assignmentNature: safeString(record.assignment_kind)
    };
  }
  const department = safeString(record.department);
  const identity = safeString(record.identity);
  const workGroup = safeString(record.work_group);
  return {
    id: record.id, name: safeString(record.name), studentId: safeString(record.student_id),
    legacyHrId: safeString(record.legacy_hr_id || record.id),
    personId: safeString(record.person_id),
    membershipId: safeString(record.membership_id),
    assignmentId: safeString(record.assignment_id),
    assignmentNature: safeString(record.assignment_kind),
    assignmentLabel: participantService.buildAssignmentLabel(record),
    departmentId,
    identityCategoryId: identityId,
    identityId,
    workGroupId,
    department,
    identityCategory: identity,
    identity,
    workGroup
  };
}

function normalizeClause(clauseData, templateConfigs) {
  return {
    id: safeString(clauseData.id),
    scopeType: safeString(clauseData.scope_type),
    objectIds: JSON.parse(typeof clauseData.object_ids === 'string' ? clauseData.object_ids : JSON.stringify(clauseData.object_ids || [])),
    groupNames: JSON.parse(typeof clauseData.group_names === 'string' ? clauseData.group_names : JSON.stringify(clauseData.group_names || [])),
    ...participantScope.targetFields(clauseData),
    targetIdentityId: safeString(clauseData.target_identity_id),
    natureIds: natureCondition.normalize(clauseData.nature_ids),
    requireAllComplete: clauseData.require_all_complete === 1,
    templateConfigs: (templateConfigs || []).map(tc => ({
      templateId: tc.template_id,
      weight: Number(tc.weight),
      sortOrder: Number(tc.sort_order),
      calculationMethod: safeString(tc.calculation_method) || 'weighted_average',
      trimHighCount: Number(tc.trim_high_count || 0),
      trimLowCount: Number(tc.trim_low_count || 0)
    })).sort((a, b) => a.sortOrder - b.sortOrder)
  };
}

async function loadRuleFull(rule, connection) {
  const clauses = await rateRuleClauseModel.getByRuleId(rule.id, connection, rule.org_id);
  const clauseIds = clauses.map(c => c.id);
  const configs = await clauseTemplateConfigModel.getByClauseIds(clauseIds, connection, rule.org_id);
  const policies = await unknownRatioPolicyModel.getByRuleIds([rule.id], rule.org_id, connection, !!connection);
  const configsByClause = new Map();
  configs.forEach(c => {
    if (!configsByClause.has(c.clause_id)) configsByClause.set(c.clause_id, []);
    configsByClause.get(c.clause_id).push(c);
  });
  return {
    ...rule,
    clauses: clauses.map(c => ({
      ...normalizeClause(c, configsByClause.get(c.id) || []),
      unknownRatioPolicies: policies.filter(policy => policy.clauseId === c.id)
    })),
    scorerUnknownRatioPolicy: policies.find(policy => policy.scopeType === 'scorer_total') || null
  };
}

function withActivityUnknownRatioPolicy(policies, activityPolicy) {
  const base = (Array.isArray(policies) ? policies : [])
    .filter(policy => safeString(policy && policy.scopeType) !== 'scorer_activity_total');
  if (!activityPolicy) return base;
  return base.concat({
    policyId: safeString(activityPolicy.id),
    scopeType: 'scorer_activity_total',
    clauseId: '',
    templateIds: [],
    maxPercent: Number(activityPolicy.maxPercent)
  });
}

function activityUnknownRatioPolicyStamp(policy) {
  return policy ? safeString(policy.id) + ':' + Number(policy.maxPercent) : '';
}

function policiesForClause(ruleFull, clause, activityPolicy = null) {
  const policies = (clause.unknownRatioPolicies || []).map(policy => ({
    policyId: safeString(policy.id),
    scopeType: safeString(policy.scopeType),
    clauseId: safeString(policy.clauseId || clause.id),
    templateIds: unknownRatioPolicyModel.uniqueTextList(policy.templateIds),
    maxPercent: Number(policy.maxPercent)
  }));
  if (ruleFull.scorerUnknownRatioPolicy) {
    const policy = ruleFull.scorerUnknownRatioPolicy;
    policies.push({
      policyId: safeString(policy.id),
      scopeType: 'scorer_total',
      clauseId: '',
      templateIds: unknownRatioPolicyModel.uniqueTextList(policy.templateIds),
      maxPercent: Number(policy.maxPercent)
    });
  }
  return withActivityUnknownRatioPolicy(policies, activityPolicy);
}

function ratioRulesForTemplate(policies, templateId) {
  return (policies || [])
    .filter(policy => (policy.templateIds || []).includes(templateId))
    .map(policy => ({
      policyId: safeString(policy.policyId || policy.id),
      scopeType: safeString(policy.scopeType),
      maxPercent: Number(policy.maxPercent),
      templateIds: unknownRatioPolicyModel.uniqueTextList(policy.templateIds)
    }));
}

function snapshotQuestion(question, questionIndex, globalQuestionIndex) {
  return {
    id: safeString(question.id),
    questionIndex,
    globalQuestionIndex,
    question: safeString(question.question),
    weight: toNumber(question.weight, 1),
    allowUnknown: question.allow_unknown === true || Number(question.allow_unknown) === 1,
    scoreLabel: safeString(question.score_label || question.scoreLabel),
    minValue: toNumber(question.min_value !== undefined ? question.min_value : question.minValue, 0),
    startValue: toNumber(question.start_value !== undefined ? question.start_value : question.startValue, 0),
    maxValue: toNumber(question.max_value !== undefined ? question.max_value : question.maxValue, 0),
    stepValue: toNumber(question.step_value !== undefined ? question.step_value : question.stepValue, 0.5),
    scoreOptions: scoreOptionsTool.storedScoreOptions(question.score_options_json !== undefined
      ? question.score_options_json : question.scoreOptions)
  };
}

function buildTemplateSnapshots(templateConfigs, templatesById) {
  let globalQuestionIndex = 0;
  return (templateConfigs || [])
    .slice()
    .sort((left, right) => Number(left.sortOrder || left.sort_order || 0) - Number(right.sortOrder || right.sort_order || 0))
    .map((config) => {
      const templateId = safeString(config.templateId || config.template_id);
      const template = templatesById.get(templateId);
      if (!template || !Array.isArray(template.questions) || !template.questions.length) return null;
      const questions = template.questions.map((question, index) => {
        globalQuestionIndex += 1;
        return snapshotQuestion(question, index + 1, globalQuestionIndex);
      });
      return {
        templateId,
        templateName: safeString(template.name),
        weight: toNumber(config.weight, 1),
        unknownRatioRules: (Array.isArray(template.unknownRatioRules) ? template.unknownRatioRules : []).map(rule => ({
          scopeType: safeString(rule.scopeType),
          maxPercent: toNumber(rule.maxPercent, 0)
        })),
        sortOrder: Number(config.sortOrder || config.sort_order || 0),
        calculationMethod: safeString(config.calculationMethod || config.calculation_method) || 'weighted_average',
        trimHighCount: Number(config.trimHighCount || config.trim_high_count || 0),
        trimLowCount: Number(config.trimLowCount || config.trim_low_count || 0),
        questions
      };
    })
    .filter(Boolean);
}

function sha256Json(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function buildTemplateConfigSignature(templates) {
  return templates.length ? 'v3:' + sha256Json(templates) : '';
}

function matchesClauseTarget(clause, scorer, target) {
  if (!clause || !scorer || !target) return false;
  if (targets.isObject(target)) return targets.matchesObjectClause(clause,target);
  return participantScope.matchesTarget(clause, scorer, target);
}

function buildCalculationContextSnapshot(options) {
  const { templates } = options;
  const requiredTargets = (options.requiredTargetRecords || []).map((record) => ({
    participantId: safeString(record.assignment_id || record.id),
    subjectKey: participantService.participantSubjectKey(record, options.granularity),
    personId: safeString(record.person_id),
    assignmentId: targets.isObject(record) ? '' : safeString(record.assignment_id || record.id)
  }));
  const policy = {
    rule: {
      id: safeString(options.rule.id),
      ...(options.rule.scorer_selection === 'criteria' ? participantScope.scorerFields(options.rule) : {}),
      scorerSelection:options.rule.scorer_selection||'conditions',scorerAssignmentIds: typeof options.rule.scorer_assignment_ids === 'string' ? JSON.parse(options.rule.scorer_assignment_ids) : options.rule.scorer_assignment_ids||[],
      natureIds: natureCondition.normalize(options.rule.nature_ids),
      scorerDepartmentId: safeString(options.scorer.departmentId),
      scorerIdentityCategoryId: safeString(options.scorer.identityId),
      allowSelfAssessment: Number(options.rule.allow_self_assessment) === 1
    },
    clause: {
      id: safeString(options.clause.id),
      ...(['criteria','assignments'].includes(options.clause.scopeType) ? participantScope.targetFields(options.clause) : {}),
      natureIds: natureCondition.normalize(options.clause.natureIds),
      scopeType: safeString(options.clause.scopeType),
      objectIds:options.clause.objectIds || [], groupNames:options.clause.groupNames || [],
      targetIdentityCategoryId: safeString(options.clause.targetIdentityId),
      requireAllComplete: options.clause.requireAllComplete === true,
      requiredTargets
    },
    templates
  };
  if (Array.isArray(options.unknownRatioPolicies)) {
    policy.rule.unknownRatioPolicies = options.unknownRatioPolicies
      .map(item => ({
        policyId: safeString(item.policyId || item.id),
        scopeType: safeString(item.scopeType),
        clauseId: safeString(item.clauseId),
        templateIds: unknownRatioPolicyModel.uniqueTextList(item.templateIds),
        maxPercent: Number(item.maxPercent)
      }))
      .sort((left, right) => left.scopeType.localeCompare(right.scopeType)
        || left.clauseId.localeCompare(right.clauseId)
        || left.policyId.localeCompare(right.policyId));
  }
  return canonicalizeCalculationSnapshot({
    version: Array.isArray(options.unknownRatioPolicies)
      ? UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
      : SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION,
    capturedAt: options.capturedAt,
    activityId: safeString(options.activityId),
    participantGranularity: options.granularity,
    templateConfigSignature: options.templateConfigSignature,
    scorer: {
      participantId: safeString(options.scorerRecord.assignment_id || options.scorerRecord.id),
      subjectKey: options.scorerSubjectKey,
      personId: safeString(options.scorerRecord.person_id),
      assignmentId: safeString(options.scorerRecord.assignment_id || options.scorerRecord.id),
      context: participantService.buildAssignmentSnapshot(options.scorerRecord, {
        contextId: options.contextId
      })
    },
    target: {
      participantId: safeString(options.targetRecord.assignment_id || options.targetRecord.id),
      subjectKey: options.targetSubjectKey,
      personId: safeString(options.targetRecord.person_id),
      assignmentId: targets.isObject(options.targetRecord) ? '' : safeString(options.targetRecord.assignment_id || options.targetRecord.id),
      context: participantService.buildAssignmentSnapshot(options.targetRecord)
    },
    rule: policy.rule,
    clause: policy.clause,
    templates: policy.templates
  });
}

function historicalParticipant(record, side) {
  const historical = participantService.resolveHistoricalParticipant(record, side, []);
  if (targets.isObject(historical)) return historical;
  const subjectKey = safeString(record[side + '_subject_key']);
  const assignmentId = historical.assignmentId || (subjectKey.startsWith('assignment:') ? subjectKey.slice(11) : '');
  return {
    id: assignmentId,
    participantId: assignmentId,
    personId: safeString(historical.personId),
    assignmentId,
    assignmentNature: safeString(historical.assignmentNature),
    assignmentLabel: safeString(historical.assignmentLabel),
    name: safeString(historical.name),
    studentId: safeString(historical.studentId),
    departmentId: safeString(historical.departmentId),
    department: safeString(historical.department),
    identityCategoryId: safeString(historical.identityCategoryId),
    identityCategory: safeString(historical.identityCategory),
    identityId: safeString(historical.identityCategoryId),
    identity: safeString(historical.identityCategory),
    workGroupId: safeString(historical.workGroupId),
    workGroup: safeString(historical.workGroup),
    historicalAssignmentUnavailable: historical.historicalAssignmentUnavailable === true
  };
}

function historicalAnswerMap(answers) {
  const rows = Array.isArray(answers) ? answers : [];
  const hasZero = rows.some((item) => Number(item.question_index) === 0);
  const values = new Map();
  rows.forEach((item) => {
    const index = Number(item.question_index) + (hasZero ? 1 : 0);
    if (Number.isInteger(index) && index > 0) values.set(index, {
      score: String(item.score),
      isUnknown: item.is_unknown === true || Number(item.is_unknown) === 1
    });
  });
  return values;
}

function buildHistoricalTemplateBundle(record, answers, activityId) {
  const validation = scoreCalc.validateCalculationSnapshot(record, activityId);
  const answerMap = historicalAnswerMap(answers);
  if (!validation.ok) {
    const questions = Array.from(answerMap.entries())
      .sort((left, right) => left[0] - right[0])
      .map(([index, answer]) => ({
        id: 'historical-question-' + index,
        templateId: 'historical-template',
        templateName: localeCopy.historicalRecoveredTemplate,
        templateWeight: 1,
        templateUnknownRatioRules: [],
        templateSortOrder: 1,
        questionIndex: index,
        globalQuestionIndex: index,
        question: localeFormat(localeCopy.historicalQuestionUnavailable, [index]),
        scoreLabel: localeCopy.historicalQuestionSnapshotUnavailable,
        minValue: Number(answer.score),
        startValue: Number(answer.score),
        maxValue: Number(answer.score),
        stepValue: 1,
        questionWeight: 1,
        allowUnknown: false,
        showTemplateHeader: index === 1,
        score: answer.score,
        isUnknown: answer.isUnknown
      }));
    return {
      degraded: true,
      name: localeCopy.historicalRecoveredTemplate,
      templates: [],
      questions,
      unknownRatioPolicies: []
    };
  }

  const snapshotPolicies = Array.isArray(validation.snapshot.rule.unknownRatioPolicies)
    ? validation.snapshot.rule.unknownRatioPolicies
    : null;
  const templates = validation.snapshot.templates
    .slice()
    .sort((left, right) => Number(left.sortOrder || 0) - Number(right.sortOrder || 0));
  const questions = [];
  templates.forEach((template, templateIndex) => {
    (template.questions || [])
      .slice()
      .sort((left, right) => Number(left.globalQuestionIndex) - Number(right.globalQuestionIndex))
      .forEach((question, questionIndex) => {
        const globalIndex = Number(question.globalQuestionIndex);
        const answer = answerMap.get(globalIndex);
        const scoreOptions = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
        // 两端按选项的显示值匹配，MySQL DECIMAL 可能为同一个分数补齐末尾的 0。
        let score = answer ? answer.score : '';
        if (scoreOptions.length && answer && !answer.isUnknown && scoreOptionsTool.scoreMatchesOptions(score, scoreOptions)) {
          score = scoreOptionsTool.formatScoreNumber(score);
        }
        const globalQuestionIndex = questions.length + 1;
        questions.push({
          id: safeString(question.id) || safeString(template.templateId) + '-' + globalIndex,
          templateId: safeString(template.templateId),
          templateName: safeString(template.templateName),
          templateWeight: toNumber(template.weight, 1),
          templateUnknownRatioRules: snapshotPolicies
            ? ratioRulesForTemplate(snapshotPolicies, safeString(template.templateId))
            : (Array.isArray(template.unknownRatioRules) ? template.unknownRatioRules : []),
          templateSortOrder: Number(template.sortOrder || templateIndex + 1),
          questionIndex: Number(question.questionIndex || questionIndex + 1),
          globalQuestionIndex,
          question: safeString(question.question),
          questionWeight: toNumber(question.weight, 1),
          allowUnknown: question.allowUnknown === true,
          scoreLabel: safeString(question.scoreLabel),
          minValue: toNumber(question.minValue, 0),
          startValue: toNumber(question.startValue, 0),
          maxValue: toNumber(question.maxValue, 0),
          stepValue: toNumber(question.stepValue, 1),
          scoreOptions,
          showTemplateHeader: questionIndex === 0,
          score,
          isUnknown: answer ? answer.isUnknown : false
        });
      });
  });
  return {
    degraded: false,
    name: templates.map((item) => safeString(item.templateName)).filter(Boolean).join(' + '),
    templates,
    questions,
    unknownRatioPolicies: snapshotPolicies
  };
}

function scoreFormActivity(activity, granularity, description = activity.description) {
  const { enabled, radiusMeters } = locationPolicy(activity.location_policy_json);
  return {
    id: activity.id,
    name: activity.name,
    targetKind: activity.target_kind || 'person',
    locationPolicy: { enabled, radiusMeters },
    description,
    startDate: activity.start_date,
    endDate: activity.end_date,
    participantGranularity: granularity
  };
}

async function buildHistoricalScoreForm(record, options) {
  const answers = await scoreAnswerModel.getByRecordId(record.id);
  const templateBundle = buildHistoricalTemplateBundle(record, answers, options.activity.id);
  const activityPolicy = await activityUnknownRatioPolicyModel.getByActivity(
    safeString(options.activity.org_id),
    options.activity.id
  );
  templateBundle.unknownRatioPolicies = withActivityUnknownRatioPolicy(
    templateBundle.unknownRatioPolicies,
    activityPolicy
  );
  const readOnly = !!options.closedReason || templateBundle.degraded === true;
  return {
    status: 'success',
    readOnly,
    readOnlyReason: templateBundle.degraded ? 'historical_snapshot_degraded' : (options.closedReason || ''),
    readOnlyMessage: templateBundle.degraded ? localeCopy.historicalSnapshotDegraded : '',
    scorer: historicalParticipant(record, 'scorer'),
    target: historicalParticipant(record, 'target'),
    currentActivity: scoreFormActivity(options.activity, options.granularity, options.activity.description || ''),
    existingRecord: {
      id: safeString(record.id),
      submittedAt: record.submitted_at || null,
      revisionNumber: Math.max(1, Number(record.revision_number || 1)),
      templateConfigSignature: safeString(record.template_config_signature)
    },
    rule: {
      id: safeString(record.rule_id),
      templateConfigSignature: safeString(record.template_config_signature),
      unknownRatioPolicies: Array.isArray(templateBundle.unknownRatioPolicies)
        ? templateBundle.unknownRatioPolicies
        : []
    },
    templateBundle
  };
}

// ──────────────────── getRateTargets ────────────────────

router.post('/getRateTargets', authorizedParticipationRead('targets', async (req, res) => {
  try {
    let scorer = null;
    const actorResult = await resolveCurrentActor(req);
    if (!actorResult.ok) {
      return respondScoringResponse(res, { status: actorResult.status || 'need_bind', message: actorResult.message || localeCopy.copy_4e84385ce1 });
    }

    if (actorResult.actor.type === 'admin') {
      const admin = actorResult.actor;
      scorer = {
        id: admin.id, name: admin.name, studentId: admin.studentId || admin.student_id || '',
        departmentId: '', department: '', identityId: '', identity: '',
        workGroupId: '', workGroup: '',
        adminLevel: admin.adminLevel || admin.admin_level
      };
      const identityLabel = scorer.adminLevel === 'super_admin'
        ? scoringCopy.adminRoleSuper
        : scoringCopy.adminRoleRegular;
      scorer.identity = identityLabel;
      return respondScoringResponse(res, { status: 'success', scorer, targets: [] });
    }
    if (actorResult.actor.type !== 'user') {
      return respondScoringResponse(res, { status: 'invalid_role', message: localeCopy.copy_10d3269bb4 });
    }

    const orgId = await getCurrentOrgId();
    const granularity = participantService.normalizeGranularity();
    const [currentActivity, scorerRecord] = await Promise.all([
      scoreActivityModel.selectedForRequest(req),
      participantService.resolveActorParticipant(orgId, actorResult.actor, granularity)
    ]);
    if (!scorerRecord) {
      return respondScoringResponse(res, { status: 'invalid_scorer', message: localeCopy.copy_c20c4aad74 });
    }
    scorer = normalizeHrPerson(scorerRecord, true);
    scorer.contextId = safeString(actorResult.actor.contextId);
    scorer.organizationId = safeString(orgId);

    if (!scorer.departmentId || !scorer.identityId) {
      return respondScoringResponse(res, { status: 'invalid_scorer', message: localeCopy.copy_d9159d48b5 });
    }

    if (!currentActivity) {
      return respondScoringResponse(res, { status: 'success', scorer, rule: null, currentActivity: null, targets: [] });
    }

    // Validate activity is not paused
    if (currentActivity.is_paused) {
      return respondScoringResponse(res, {
        status: 'activity_paused',
        message: localeCopy.copy_5b46959129,
        scorer,
        currentActivity: { id: currentActivity.id, name: currentActivity.name || '', isPaused: true },
        targets: []
      });
    }

    const activityWindowState = await getActivityWindowState(currentActivity);
    if (activityWindowState !== 'open' && activityWindowState !== 'activity_ended') {
      return respondScoringResponse(res, {
        status: activityWindowState,
        message: localeCopy.copy_d6213b5668,
        scorer,
        currentActivity: { id: currentActivity.id, name: currentActivity.name || '' },
        targets: []
      });
    }

    // Find matching rule
    const [rule, scoredRecords] = await Promise.all([
      rateRuleModel.getForScorer(currentActivity.id, scorerRecord),
      scoreRecordModel.getCompletionTargets(scorerRecord, currentActivity.id, true)
    ]);

    const activeRule = rule && rule.is_active && rateRuleModel.matchesScorer(rule,scorerRecord);
    if (!activeRule && !scoredRecords.length && activityWindowState === 'open') {
      return respondScoringResponse(res, { status: 'missing_rule', message: localeCopy.copy_0bde584db1 });
    }

    const [ruleFull, allHrInfo] = activeRule ? await Promise.all([
      loadRuleFull(rule), targets.listTargets(orgId, currentActivity)
    ]) : [null, []];
    const targetMap = new Map();
    const resolveRecordParticipantId = typeof participantService.createRecordParticipantResolver === 'function'
      ? participantService.createRecordParticipantResolver(allHrInfo)
      : (record, side) => participantService.participantRecordId(record, side, granularity);
    const scoredTargetIdSet = new Set(
      scoredRecords.map((record) => resolveRecordParticipantId(record, 'target')).filter(Boolean)
    );

    const clauses = (ruleFull?.clauses || []).filter(clause => clause.templateConfigs.length > 0);
    function addTarget(person, isScored) {
      targetMap.set(person.id, {
        ...person, isScored,
        scoreStatus: isScored ? 'scored' : 'pending',
        scoreStatusText: isScored ? scoringCopy.scoreStatusScored : scoringCopy.scoreStatusPending
      });
    }
    for (const item of allHrInfo) {
      if (item.isAvailable === false) continue;
      if (!rule.allow_self_assessment && participantService.isSameNaturalPerson(item, scorerRecord)) continue;
      const candidate = normalizeHrPerson(item);
      if (clauses.some(clause => matchesClauseTarget(clause, scorer, candidate))) {
        addTarget(normalizeHrPerson(item, true), scoredTargetIdSet.has(item.id));
      }
    }
    for (const record of scoredRecords) {
      const id = resolveRecordParticipantId(record, 'target');
      if (!id || targetMap.has(id)) continue;
      const person = historicalParticipant(record, 'target');
      if (person.assignmentId && person.assignmentId !== id) continue;
      addTarget(targets.isObject(person) ? {...person,id} : { ...person, id, assignmentId: id }, true);
    }

    const sortedTargets = Array.from(targetMap.values()).sort((a, b) => {
      if (a.isScored !== b.isScored) return a.isScored ? 1 : -1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    const targetPresentation = participantService.decorateAssignmentDisambiguation(sortedTargets);

    respondScoringResponse(res, {
      status: 'success', scorer,
      rule: ruleFull,
      currentActivity: {
        id: currentActivity.id,
        name: currentActivity.name,targetKind:currentActivity.target_kind || 'person',
        participantGranularity: granularity,
        activityStatus: activityWindowState
      },
      activityStatus: activityWindowState,
      canScore: activityWindowState === 'open',
      targets: targetPresentation.rows,
      needsAssignmentDisambiguation: targetPresentation.needsAssignmentDisambiguation
    });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return respondScoringResponse(res, { status: 'forbidden' });
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) || localeCopy.copy_a2d8fd888c });
  }
}));

// ──────────────────── getScoreFormData ────────────────────

const RULE_SCOPE_LABEL_MAP = {
  same_department_identity: scoringCopy.scopeSameDepartmentIdentity,
  same_department_all: scoringCopy.scopeSameDepartmentAll,
  same_work_group_identity: scoringCopy.scopeSameWorkGroupIdentity,
  same_work_group_all: scoringCopy.scopeSameWorkGroupAll,
  identity_only: scoringCopy.scopeIdentityOnly,
  all_people: scoringCopy.scopeAllPeople
};

router.post('/getScoreFormData', authorizedParticipationRead('form', async (req, res) => {
  try {
    const targetId = safeString(req.body.targetId);
    if (!targetId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_77bf5b6009 });

    const [activity, actorResult, orgId] = await Promise.all([
      scoreActivityModel.selectedForRequest(req), resolveCurrentActor(req), getCurrentOrgId()
    ]);
    if (!activity) return respondScoringResponse(res, { status: 'missing_activity', message: localeCopy.copy_ff48e241fb });
    if (!actorResult.ok || actorResult.actor.type !== 'user') {
      return respondScoringResponse(res, { status: actorResult.status || 'forbidden', message: actorResult.message || localeCopy.copy_4e84385ce1 });
    }
    const granularity = participantService.normalizeGranularity();
    const [scorerRecord, targetRecord, activityWindowState] = await Promise.all([
      participantService.resolveActorParticipant(orgId, actorResult.actor, granularity),
      targets.resolveTarget(orgId, activity, targetId),
      getActivityWindowState(activity)
    ]);
    if (!scorerRecord) return respondScoringResponse(res, { status: 'invalid_scorer', message: localeCopy.copy_c20c4aad74 });
    const historicalRecords = await scoreRecordModel.getByParticipantPair(scorerRecord, targetRecord || (activity.target_kind === 'object' ? {targetKind:'object',objectId:targetId,id:targetId} : { assignment_id: targetId }), activity.id);
    if (historicalRecords.length) {
      return respondScoringResponse(res, await buildHistoricalScoreForm(historicalRecords[0], {
        activity,
        granularity,
        closedReason: activityWindowState === 'activity_ended' ? 'activity_ended'
          : (!targetRecord ? 'target_assignment_inactive' : '')
      }));
    }
    if (!targetRecord) return respondScoringResponse(res, { status: 'target_not_found', message: localeCopy.copy_245da65c1c });

    if (activity.is_paused) {
      return respondScoringResponse(res, { status: 'activity_paused', message: localeCopy.copy_5b46959129 });
    }

    if (activityWindowState !== 'open') {
      return respondScoringResponse(res, {
        status: activityWindowState,
        message: activityWindowState === 'activity_not_started'
          ? localeCopy.copy_d6213b5668
          : localeCopy.copy_e4bebdb4ea
      });
    }

    const scorer = normalizeHrPerson(scorerRecord, true);
    scorer.contextId = safeString(actorResult.actor.contextId);
    scorer.organizationId = safeString(orgId);
    const targetPerson = normalizeHrPerson(targetRecord, true);
    const rule = await rateRuleModel.getForScorer(activity.id, scorerRecord);
    if (!rule || !rule.is_active || !rateRuleModel.matchesScorer(rule,scorerRecord)) {
      return respondScoringResponse(res, { status: 'missing_rule', message: localeCopy.copy_0bde584db1 });
    }

    const [ruleFull, activityUnknownRatioPolicy] = await Promise.all([
      loadRuleFull(rule),
      activityUnknownRatioPolicyModel.getByActivity(orgId, activity.id)
    ]);

    // Find matching clauses for this target — load only the target record
    const matchedClauseEntries = [];

    for (const clause of ruleFull.clauses) {
      if (matchesClauseTarget(clause, scorer, targetPerson)) {
        matchedClauseEntries.push({ person: targetPerson, clause });
      }
    }

    if (!matchedClauseEntries.length) {
      return respondScoringResponse(res, { status: 'target_not_allowed', message: localeCopy.copy_89c48c7311 });
    }
    if (!rule.allow_self_assessment && participantService.isSameNaturalPerson(scorerRecord, targetRecord)) {
      return respondScoringResponse(res, { status: 'target_not_allowed', message: localeCopy.copy_c3cf0a1624 });
    }

    if (matchedClauseEntries.filter(item => item.clause.templateConfigs.length).length > 1) {
      return respondScoringResponse(res, { status: 'scoring_rule_conflict', message: scoringExtension.participantScope.overlap });
    }
    const configuredClauseEntry = matchedClauseEntries.find(item =>
      Array.isArray(item.clause.templateConfigs) && item.clause.templateConfigs.length
    );

    if (!configuredClauseEntry) {
      return respondScoringResponse(res, { status: 'missing_clause_config', message: localeCopy.copy_57a174b63c });
    }

    const configs = configuredClauseEntry.clause.templateConfigs;
    const unknownRatioPolicies = policiesForClause(
      ruleFull,
      configuredClauseEntry.clause,
      activityUnknownRatioPolicy
    );
    const templatesById = await scoreTemplateModel.getForScoring(orgId, configs);
    const templateDocsList = [];
    for (const config of configs) {
      const templateDoc = templatesById.get(config.templateId);
      if (!templateDoc?.questions.length) {
        return respondScoringResponse(res, { status: 'missing_template', message: localeCopy.copy_57a174b63c });
      }
      const templateUnknownRatioRules = ratioRulesForTemplate(unknownRatioPolicies, config.templateId);
      templateDocsList.push({
        id: templateDoc.id, name: templateDoc.name, description: templateDoc.description || '',
        weight: config.weight, sortOrder: config.sortOrder,
        unknownRatioRules: templateUnknownRatioRules,
        questions: templateDoc.questions.map((q, index) => ({
          id: `${templateDoc.id}_${index}`, questionIndex: index + 1,
          question: q.question,
          questionWeight: toNumber(q.weight, 1),
          allowUnknown: Number(q.allow_unknown || 0) === 1,
          scoreLabel: q.score_label,
          minValue: toNumber(q.min_value, 0), startValue: toNumber(q.start_value, 0),
          maxValue: toNumber(q.max_value, 0), stepValue: toNumber(q.step_value, 0.5),
          scoreOptions: scoreOptionsTool.storedScoreOptions(q.score_options_json)
        }))
      });
    }

    const mergedQuestions = [];
    templateDocsList.forEach(td => {
      td.questions.forEach(q => {
        mergedQuestions.push({
          id: `${td.id}_${q.questionIndex}`, templateId: td.id, templateName: td.name,
          templateWeight: td.weight, templateUnknownRatioRules: td.unknownRatioRules,
          templateSortOrder: td.sortOrder,
          questionIndex: q.questionIndex, question: q.question, scoreLabel: q.scoreLabel,
          questionWeight: q.questionWeight, allowUnknown: q.allowUnknown,
          minValue: q.minValue, startValue: q.startValue, maxValue: q.maxValue, stepValue: q.stepValue,
          scoreOptions: q.scoreOptions
        });
      });
    });

    const templateConfigSignature = buildTemplateConfigSignature(buildTemplateSnapshots(configs, templatesById));
    const { targetIdentityId } = configuredClauseEntry.clause;
    let clauseTargetIdentity = '';
    if (targetIdentityId) {
      clauseTargetIdentity = targetIdentityId === targetPerson.identityId ? targetPerson.identity
        : safeString((await identityModel.getById(targetIdentityId))?.name);
    }

    respondScoringResponse(res, {
      status: 'success', scorer,
      target: configuredClauseEntry.person,
      currentActivity: scoreFormActivity(activity, granularity),
      existingRecord: null,
      rule: {
        id: rule.id, scorerDepartment: scorer.department, scorerIdentity: scorer.identity,
        clauseScopeType: configuredClauseEntry.clause.scopeType,
        clauseScopeLabel: RULE_SCOPE_LABEL_MAP[configuredClauseEntry.clause.scopeType] || configuredClauseEntry.clause.scopeType,
        clauseTargetIdentity,
        templateConfigSignature,
        unknownRatioPolicies
      },
      templateBundle: {
        name: templateDocsList.map(t => t.name).join(' + '),
        templates: templateDocsList,
        questions: mergedQuestions.map((item, index, list) => ({
          ...item,
          showTemplateHeader: index === 0 || list[index - 1].templateId !== item.templateId,
          score: ''
        }))
      }
    });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return respondScoringResponse(res, { status: 'forbidden' });
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) || localeCopy.copy_45de35fe1a });
  }
}));

// ──────────────────── submitScoreRecord ────────────────────

function isStepAligned(score, startValue, stepValue) {
  const step = toNumber(stepValue, 0);
  if (!step) return true;
  const diff = (toNumber(score, 0) - toNumber(startValue, 0)) / step;
  return Math.abs(diff - Math.round(diff)) < 1e-8;
}

function submittedNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return NaN;
  return Number(value);
}

function validateSubmittedAnswers(answers, questions, unknownRatioPolicies = [], audit = {}) {
  function invalid(reason, message) {
    audit.reason_code = reason;
    return { ok: false, status: 'invalid_score', message };
  }
  const answerRows = Array.isArray(answers) ? answers : [];
  if (answerRows.length !== questions.length) {
    return invalid('score_answer_count', scoringCopy.scoreAnswersInvalid);
  }
  const answerMap = new Map();
  for (const item of answerRows) {
    const questionIndex = submittedNumber(item?.questionIndex);
    const isUnknown = item && (item.unknown === true || item.isUnknown === true);
    const score = isUnknown ? 0 : submittedNumber(item?.score);
    if (!Number.isInteger(questionIndex) || questionIndex < 1 || questionIndex > questions.length) {
      return invalid('score_question_index', scoringCopy.scoreAnswersInvalid);
    }
    if (!Number.isFinite(score)) return invalid('score_number', scoringCopy.scoreAnswersInvalid);
    if (answerMap.has(questionIndex)) return invalid('score_duplicate_question', scoringCopy.scoreAnswersInvalid);
    answerMap.set(questionIndex, { score, isUnknown });
  }
  const normalizedAnswers = [];
  for (let index = 0; index < questions.length; index++) {
    const question = questions[index];
    const answer = answerMap.get(index + 1);
    if (!answer) {
      return invalid('score_missing_answer', localeFormat(localeCopy.copy_57e36dc50b, [index + 1]));
    }
    if (answer.isUnknown) {
      if (question.allowUnknown !== true) {
        return invalid('score_unknown_disabled', scoringCopy.scoreAnswersInvalid);
      }
      normalizedAnswers.push({ questionIndex: index + 1, score: 0, isUnknown: true });
      continue;
    }
    const score = answer.score;
    if (score < question.minValue || score > question.maxValue) {
      return invalid('score_out_of_range', localeFormat(localeCopy.copy_45604d4257, [index + 1]));
    }
    const scoreOptions = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
    if (scoreOptions.length && !scoreOptionsTool.scoreMatchesOptions(score, scoreOptions)) {
      return invalid('score_option', scoringExtension.scoreOptions.invalidSubmission);
    }
    if (!scoreOptions.length && !isStepAligned(score, question.startValue, question.stepValue)) {
      return invalid('score_step', localeFormat(localeCopy.copy_cc1ba72c8d, [index + 1]));
    }
    normalizedAnswers.push({ questionIndex: index + 1, score, isUnknown: false });
  }

  const byTemplate = new Map();
  questions.forEach((question) => {
    if (!question.templateId || question.allowUnknown !== true) return;
    const key = safeString(question.templateId);
    if (!byTemplate.has(key)) byTemplate.set(key, {
      templateId: key,
      templateName: safeString(question.templateName),
      unknownRatioRules: Array.isArray(question.templateUnknownRatioRules)
        ? question.templateUnknownRatioRules
        : [],
      eligibleIndexes: [],
      unknownIndexes: []
    });
    const group = byTemplate.get(key);
    const globalQuestionIndex = Number(question.globalQuestionIndex || question.questionIndex);
    group.eligibleIndexes.push(globalQuestionIndex);
    if (answerMap.get(globalQuestionIndex)?.isUnknown) group.unknownIndexes.push(globalQuestionIndex);
  });
  for (const group of byTemplate.values()) {
    const recordRule = group.unknownRatioRules.find(rule => rule.scopeType === 'record');
    if (!recordRule || !Number.isFinite(Number(recordRule.maxPercent))) continue;
    const percent = group.eligibleIndexes.length
      ? group.unknownIndexes.length / group.eligibleIndexes.length * 100
      : 0;
    if (percent > Number(recordRule.maxPercent) + 1e-8) {
      return {
        ok: false,
        status: 'unknown_ratio_exceeded',
        templateId: group.templateId,
        templateName: group.templateName,
        unknownCount: group.unknownIndexes.length,
        unknownEligibleCount: group.eligibleIndexes.length,
        unknownPercent: Math.round(percent * 1000) / 1000,
        unknownRatioLimit: Number(recordRule.maxPercent),
        scopeType: 'record',
        message: scoringExtension.unknownRatio.messages.exceeded
      };
    }
  }
  for (const policy of Array.isArray(unknownRatioPolicies) ? unknownRatioPolicies : []) {
    if (!['clause_all', 'clause_templates'].includes(policy.scopeType)) continue;
    const selectedTemplateIds = unknownRatioPolicyModel.uniqueTextList(policy.templateIds);
    let unknownCount = 0;
    let unknownEligibleCount = 0;
    let selectedTemplateName = '';
    for (const templateId of selectedTemplateIds) {
      const group = byTemplate.get(templateId);
      if (!group) continue;
      selectedTemplateName = selectedTemplateName || group.templateName;
      unknownCount += group.unknownIndexes.length;
      unknownEligibleCount += group.eligibleIndexes.length;
    }
    if (!unknownEligibleCount || !unknownCount) continue;
    const limit = Number(policy.maxPercent);
    const percent = unknownCount / unknownEligibleCount * 100;
    if (percent > limit + 1e-8) {
      return {
        ok: false,
        status: 'unknown_ratio_exceeded',
        policyId: safeString(policy.policyId || policy.id),
        templateName: selectedTemplateName,
        selectedTemplateIds,
        unknownCount,
        unknownEligibleCount,
        unknownPercent: Math.round(percent * 1000) / 1000,
        unknownRatioLimit: limit,
        scopeType: policy.scopeType,
        message: scoringExtension.unknownRatio.messages.exceeded
      };
    }
  }
  return { ok: true, answers: normalizedAnswers };
}

function ratioViolation(scopeType, template, calculation, maxPercent) {
  if (!calculation.unknownEligibleCount || calculation.unknownCount === 0) return null;
  const percent = calculation.unknownCount / calculation.unknownEligibleCount * 100;
  if (percent <= maxPercent + 1e-8) return null;
  return {
    status: 'unknown_ratio_exceeded',
    templateId: safeString(template.id || template.templateId),
    templateName: safeString(template.name || template.templateName),
    scopeType,
    unknownCount: calculation.unknownCount,
    unknownEligibleCount: calculation.unknownEligibleCount,
    unknownPercent: Math.round(percent * 1000) / 1000,
    unknownRatioLimit: maxPercent,
    message: scoringExtension.unknownRatio.messages.exceeded
  };
}

function calculateSelectedTemplateStats(templates, selectedTemplateIds, answers,
  snapshotVersion = UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION) {
  const selected = selectedTemplateIds && new Set(selectedTemplateIds);
  let unknownCount = 0;
  let unknownEligibleCount = 0;
  for (const template of templates || []) {
    if (selected && !selected.has(safeString(template.templateId || template.template_id))) continue;
    const calculation = scoreCalc.calculateTemplateAnswer(
      template,
      answers,
      snapshotVersion
    );
    unknownCount += Number(calculation.unknownCount || 0);
    unknownEligibleCount += Number(calculation.unknownEligibleCount || 0);
  }
  return { unknownCount, unknownEligibleCount };
}

// 首次提交和修改均由服务端装入有效限制。旧版答卷的模板说明不再决定累计范围。
async function enforceAggregateUnknownRatios(connection, options) {
  const {
    activityId, orgId, excludeRecordId, questions, answers,
    unknownRatioPolicies, ruleId, scorerSubjectKey
  } = options;
  const plans = [];
  for (const policy of unknownRatioPolicies) {
    const byRule = policy.scopeType === 'scorer_total';
    if (!byRule && policy.scopeType !== 'scorer_activity_total') continue;
    const selectedTemplateIds = byRule ? unknownRatioPolicyModel.uniqueTextList(policy.templateIds) : null;
    const currentStats = unknownRatioActivity.calculateCurrentStats(questions, answers, selectedTemplateIds);
    if (!currentStats.unknownCount) continue;
    plans.push({ policy, selectedTemplateIds, currentStats, previousCount: 0, previousEligible: 0, previousRecordCount: 0 });
  }
  if (!plans.length) return null;

  if (plans.some(plan => plan.selectedTemplateIds)) {
    await connection.query(
      'SELECT id FROM rate_target_rules WHERE id = ? AND org_id = ? FOR UPDATE',
      [ruleId, orgId]
    );
  }
  // 同一评分人在活动内对同一对象只有一份答卷。即使已换规则，也不能把它再算作待交。
  // 只按本人分批读取一次历史，两项累计各自按原始模板和规则统计。
  const countedTargets = new Set([options.targetId]);
  const verifiedPolicies = new Map();
  let cursor = null;
  const batchSize = 256;
  while (true) {
    const records = await scoreRecordModel.getScorerActivityCalculationBatch(
      activityId,
      orgId,
      scorerSubjectKey,
      cursor,
      batchSize,
      { connection }
    );
    if (!records.length) break;
    const answerRows = await scoreAnswerModel.getCalculationScores(
      records.map(record => record.id),
      orgId,
      connection
    );
    const answersByRecord = groupStoredAnswers(answerRows);
    for (const record of records) {
      if (!record.calculation_context_snapshot) continue;
      const validation = scoreCalc.validateCalculationSnapshot(record, activityId, verifiedPolicies);
      if (!validation.ok) continue;
      if (safeString(validation.snapshot.scorer.subjectKey) !== safeString(scorerSubjectKey)) continue;
      countedTargets.add(validation.snapshot.target.participantId);
      const { templates, rule, version } = validation.snapshot;
      const recordAnswers = indexQuotaAnswers(answersByRecord.get(record.id));
      for (const plan of plans) {
        if (plan.selectedTemplateIds && rule.id !== ruleId) continue;
        const stats = calculateSelectedTemplateStats(
          templates, plan.selectedTemplateIds, recordAnswers, Number(version)
        );
        if (record.id === excludeRecordId) {
          plan.previousRecordCount += stats.unknownCount;
        } else {
          plan.previousCount += stats.unknownCount;
          plan.previousEligible += stats.unknownEligibleCount;
        }
      }
    }
    if (records.length < batchSize) break;
    const last = records[records.length - 1];
    cursor = { submitted_at: last.submitted_at, id: last.id };
  }

  // 先查独立规则，再查整场上限。只在按已交题量可能超限时才查询全部待交任务。
  const violation = await enforceScorerTotalUnknownRatios(plans, options, countedTargets);
  return violation || enforceActivityTotalUnknownRatios(plans, options, countedTargets);
}

async function enforceScorerTotalUnknownRatios(plans, options, countedTargets) {
  const { ruleId } = options;
  for (const plan of plans) {
    const { policy, selectedTemplateIds, currentStats } = plan;
    if (!selectedTemplateIds || currentStats.unknownCount <= plan.previousRecordCount) continue;
    const usage = {
      unknownCount: plan.previousCount + currentStats.unknownCount,
      unknownEligibleCount: plan.previousEligible + currentStats.unknownEligibleCount
    };
    const check = () => ratioViolation('scorer_total', { id: policy.policyId || '', name: '' }, usage, Number(policy.maxPercent));
    if (!check()) continue;
    usage.unknownEligibleCount += await options.pendingEligible(countedTargets, ruleId, selectedTemplateIds);
    const violation = check();
    if (violation) return {
      ...violation,
      policyId: safeString(policy.policyId || policy.id),
      selectedTemplateIds
    };
  }
  return null;
}

async function enforceActivityTotalUnknownRatios(plans, options, countedTargets) {
  const activityPlans = plans.filter(plan => !plan.selectedTemplateIds);
  if (!activityPlans.length) return null;
  const { currentStats, previousCount, previousEligible, previousRecordCount } = activityPlans[0];
  const usage = {
    current: currentStats,
    previous: {
      unknownCount: previousCount,
      unknownEligibleCount: previousEligible,
      excludedUnknownCount: previousRecordCount
    },
    policies: activityPlans.map(plan => plan.policy)
  };
  if (!unknownRatioActivity.evaluateActivityTotalLimits(usage)) return null;
  const pendingEligibleCount = await options.pendingEligible(countedTargets);
  const violation = unknownRatioActivity.evaluateActivityTotalLimits({ ...usage, pendingEligibleCount });
  return violation
    ? { status: 'unknown_ratio_exceeded', ...violation, message: scoringExtension.unknownRatio.messages.exceeded }
    : null;
}

function replayScoreSubmission(response, recordId) {
  // 历史失败请求可能没有写入结果。两端收到此状态会回读答卷，不会自动重发。
  if (!response?.status || (response.status === 'success' && !response.recordId)) {
    return { status: 'request_in_progress' };
  }
  if (response.status === 'success' && response.recordId !== recordId) {
    return { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict };
  }
  return response;
}

async function updateExistingScoreRecord(options) {
  const {
    req, res, record, activity, orgId, scorerRecord, targetRecord, reply, audit,
    scorerSubjectKey, targetSubjectKey, answers, templateConfigSignature
  } = options;
  const currentAnswers = await scoreAnswerModel.getByRecordId(record.id);
  const templateBundle = buildHistoricalTemplateBundle(record, currentAnswers, activity.id);
  if (templateBundle.degraded) {
    return reply({
      status: 'score_revision_unavailable',
      readOnly: true,
      message: localeCopy.historicalRevisionUnavailable
    });
  }
  if (templateConfigSignature !== safeString(record.template_config_signature)) {
    return reply({ status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
  }
  const expectedRecordId = safeString(req.body.existingRecordId);
  if (expectedRecordId && expectedRecordId !== safeString(record.id)) {
    return reply({ status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
  }
  // 已发布客户端也会带上打开页面时的版本。只有更早、未发送版本的客户端沿用原修改方式。
  const expectedRevision = req.body.existingRecordRevision === undefined
    ? null : submittedNumber(req.body.existingRecordRevision);
  const firstSubmission = req.body.existingRecordId === '' && expectedRevision === 0;

  const { withTransaction } = require('../../../config/db');
  const dedup = require('../../../utils/requestDeduplication');
  const nowUtc = nowMysqlUtc();
  const clientRequestId = safeString(req.body.clientRequestId);
  const stableScoreResourceId = dedup.stableResourceId('submit_score', [
    orgId, activity.id, scorerSubjectKey, targetSubjectKey
  ]);
  let response = null;

  await withTransaction(async (conn) => {
    const { activity: lockedActivity, actor: lockedActor } = await scoringLocation.requireSubmissionActivity(conn,req,orgId,activity.id);
    // 已提交答案沿用原修改规则；仍复核活动可见性、目标有效性、定位与当前更新权限。
    if (targets.isObject(targetRecord) && !await targets.resolveTarget(orgId,lockedActivity,targetRecord.objectId || targetRecord.id,conn)) throw Object.assign(new Error('scoring_object_unavailable'),{code:'scoring_object_unavailable'});
    const canSubmit = await participationAuthorization.checkTarget(req, conn, orgId, targetRecord, firstSubmission ? 'create' : 'update', lockedActor);
    const request = {
      orgId,
      actorKey: 'score-subject:' + scorerSubjectKey,
      operationType: 'submit_score',
      clientRequestId,
      resourceId: stableScoreResourceId
    };
    const claim = await dedup.claim(conn, request);
    if (!claim.claimed) {
      const currentId = claim.response?.status === 'success' && claim.response.recordId === record.id
        ? await scoreRecordModel.lockReplayRecordId(conn, orgId, activity.id, record.id)
        : undefined;
      response = replayScoreSubmission(claim.response, currentId);
      await scoreAudit.reject(conn, audit, response.status);
      return;
    }
    const complete = async result => {
      response = result;
      await scoreAudit.reject(conn, audit, result.status);
      return dedup.complete(conn, { ...request, ...claim }, result);
    };
    if (firstSubmission) {
      return complete({ status: 'score_revision_conflict', message: localeCopy.scoreAlreadySubmitted });
    }

    await unifiedIdentityModel.lockActiveBusinessSubjects(conn, [scorerRecord, targetRecord].filter(item => !targets.isObject(item)).map((item) => ({
      personId: safeString(item.person_id),
      legacyHrId: safeString(item.legacy_hr_id || item.id),
      organizationId: orgId,
      assignmentId: safeString(item.assignment_id)
    })));
    const lockedActivityPolicy = await activityUnknownRatioPolicyModel.getByActivity(
      orgId,
      activity.id,
      { connection: conn }
    );
    const revisionPolicies = withActivityUnknownRatioPolicy(
      Array.isArray(templateBundle.unknownRatioPolicies) ? templateBundle.unknownRatioPolicies : [],
      lockedActivityPolicy
    );
    const validation = validateSubmittedAnswers(answers, templateBundle.questions, revisionPolicies, audit);
    if (!validation.ok) return complete(validation);

    const [lockedRows] = await conn.query(
      `SELECT * FROM score_records
        WHERE id = ? AND org_id = ?
          AND activity_id = ?
        FOR UPDATE`,
      [record.id, orgId, activity.id]
    );
    const lockedRecord = lockedRows[0] || null;
    if (lockedRecord) Object.assign(audit, scoreAudit.recordFields(lockedRecord));
    const lockedRevision = Math.max(1, Number(lockedRecord && lockedRecord.revision_number || 1));
    // 先处理同一请求的重放，再锁定当前记录核对页面版本，防止覆盖其他终端刚提交的答案。
    if (!lockedRecord || lockedRevision !== Math.max(1, Number(record.revision_number || 1))
        || (expectedRevision !== null && (expectedRecordId !== lockedRecord.id || expectedRevision !== lockedRevision))) {
      return complete({ status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
    }

    const aggregateRatioViolation = await enforceAggregateUnknownRatios(conn, {
      activityId: activity.id,
      orgId,
      scorerSubjectKey,
      excludeRecordId: record.id,
      targetId: targetRecord.assignment_id || targetRecord.id,
      pendingEligible: createPendingCounter(async () => {
        const active = await rateRuleModel.getForScorer(activity.id, scorerRecord, conn, orgId);
        return {
          connection: conn, orgId, activity: lockedActivity,
          rule: active && await loadRuleFull(active, conn),
          scorerRecord, scorer: normalizeHrPerson(scorerRecord), canSubmit
        };
      }),
      questions: templateBundle.questions,
      answers: validation.answers,
      unknownRatioPolicies: revisionPolicies,
      ruleId: record.rule_id
    });
    if (aggregateRatioViolation) return complete(aggregateRatioViolation);

    const nextRevision = lockedRevision + 1;
    await scoreAudit.captureRecords(conn, orgId, [lockedRecord], 'update', {
      revision: nextRevision, answers: validation.answers
    });
    const [updateResult] = await conn.query(
      'UPDATE score_records SET revision_number = ?, updated_at = ? WHERE id = ? AND org_id = ? AND revision_number = ?',
      [nextRevision, nowUtc, record.id, orgId, lockedRevision]
    );
    if (Number(updateResult && updateResult.affectedRows || 0) !== 1) {
      const conflictError = new Error('score_revision_conflict');
      conflictError.code = 'SCORE_REVISION_CONFLICT';
      throw conflictError;
    }
    await conn.query('DELETE FROM score_answers WHERE record_id = ? AND org_id = ?', [record.id, orgId]);
    await scoreAnswerModel.createMany(validation.answers.map(answer => ({
      ...answer, id: generateId(), recordId: record.id
    })), conn, orgId);
    return complete({
      status: 'success',
      recordId: record.id,
      updated: true,
      revisionNumber: nextRevision,
      message: localeCopy.scoreUpdated
    });
  });

  if (response.status === 'success') await invalidateScoreResultCaches(activity.id, orgId);
  return respondScoringResponse(res, response);
}

router.post('/submitScoreRecord', async (req, res) => {
  let release;
  const audit = { score_kind: 'subjective' };
  // 事务前拒绝和回滚后的业务拒绝没有生效版本，只记已核实的关联及结果码。
  const reply = async result => {
    await scoreAudit.rejectOutsideTransaction(audit, result.status);
    return respondScoringResponse(res, result);
  };
  try {
    const targetId = safeString(req.body.targetId);
    const activityId = safeString(req.body.activityId);
    const templateConfigSignature = safeString(req.body.templateConfigSignature);
    const answers = Array.isArray(req.body.answers) ? req.body.answers : [];

    if (!getAuthenticatedContext(req)) {
      return reply({ status: 'auth_failed', message: localeCopy.copy_0ee2356002 });
    }
    const orgId = await getCurrentOrgId();
    audit.org_id = orgId;
    if (!targetId || !activityId || !templateConfigSignature || !answers.length
        || (req.body.checkRecordRevision === true && (!safeString(req.body.existingRecordId)
          || !Number.isSafeInteger(req.body.existingRecordRevision) || req.body.existingRecordRevision < 1))) {
      return reply({ status: 'invalid_params', message: localeCopy.copy_ba0ae586e3 });
    }
    release = await acquireSubmission(res, orgId, activityId);
    if (res.destroyed || res.writableEnded || req.timedOut) return;
    if (!release) {
      res.status(503);
      return reply({
        status: 'request_timeout', message: require('../../../locales/zh-CN/generated/index').copy_e58fa637eb
      });
    }
    const activity = await scoreActivityModel.selectedForRequest(req);
    if (!activity) {
      return reply({ status: 'missing_activity', message: localeCopy.copy_4f0d449737 });
    }
    audit.activity_id = activity.id;

    const actorResult = await resolveCurrentActor(req);
    if (!actorResult.ok || actorResult.actor.type !== 'user') {
      return reply({ status: actorResult.status || 'forbidden', message: actorResult.message || localeCopy.copy_4e84385ce1 });
    }
    const granularity = participantService.normalizeGranularity();
    const [scorerRecord, targetRecord] = await Promise.all([
      participantService.resolveActorParticipant(orgId, actorResult.actor, granularity),
      targets.resolveTarget(orgId, activity, targetId)
    ]);

    Object.assign(audit, scoreAudit.pair(orgId, activity, scorerRecord, targetRecord));
    if (!scorerRecord) return reply({ status: 'invalid_scorer', message: localeCopy.copy_c20c4aad74 });
    if (!targetRecord) return reply({ status: 'target_not_found', message: localeCopy.copy_245da65c1c });

    const scorer = normalizeHrPerson(scorerRecord);
    const targetPerson = normalizeHrPerson(targetRecord);
    const scorerSubjectKey = participantService.participantSubjectKey(scorerRecord, granularity);
    const targetSubjectKey = participantService.participantSubjectKey(targetRecord, granularity);
    // 必须与事务内的判定用同一口径（岗位键），否则前置查询可能查不到已存在记录，
    // 于是流程落到“新建”分支、再在事务里撞到同一对记录报“已在其他位置更新”。
    const activityWindowState = await getActivityWindowState(activity);
    if (activityWindowState === 'activity_ended') {
      return reply({ status: activityWindowState, message: localeCopy.copy_725b89a6cd });
    }
    const existingRecords = await scoreRecordModel.getByParticipantPair(scorerRecord, targetRecord, activityId);
    if (existingRecords.length) {
      Object.assign(audit, scoreAudit.recordFields(existingRecords[0]));
      return await updateExistingScoreRecord({
        req,
        res,
        reply,
        audit,
        record: existingRecords[0],
        activity,
        orgId,
        scorerRecord,
        targetRecord,
        scorerSubjectKey,
        targetSubjectKey,
        answers,
        templateConfigSignature,
        contextId: actorResult.actor.contextId
      });
    }

    // 已作废的旧表单不能通过首次提交路径复活，即使调整规则时题面没有变化。
    if (safeString(req.body.existingRecordId) || Number(req.body.existingRecordRevision) > 0) {
      return reply({ status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
    }

    // 首次评分遵循活动开放状态；已有评分由上面的并发安全覆盖链路处理。
    if (activity.is_paused) {
      return reply({ status: 'activity_paused', message: localeCopy.copy_d643c74b0e });
    }
    if (activityWindowState !== 'open') {
      return reply({
        status: activityWindowState,
        message: activityWindowState === 'activity_not_started'
          ? localeCopy.copy_2c6c18b79b
          : localeCopy.copy_725b89a6cd
      });
    }
    const rule = await rateRuleModel.getForScorer(activityId, scorerRecord);
    if (!rule || !rule.is_active || !rateRuleModel.matchesScorer(rule,scorerRecord)) {
      return reply({ status: 'missing_rule', message: localeCopy.copy_50b40b1390 });
    }
    audit.rule_id = rule.id;

    const [ruleFull, activityUnknownRatioPolicy] = await Promise.all([
      loadRuleFull(rule),
      activityUnknownRatioPolicyModel.getByActivity(orgId, activityId)
    ]);

    // Validate target is in scope — check only the target person, not all HR
    const matchingClauses = ruleFull.clauses.filter(clause =>
      clause.templateConfigs.length > 0 && matchesClauseTarget(clause, scorer, targetPerson));
    if (matchingClauses.length > 1) {
      return reply({ status: 'scoring_rule_conflict', message: scoringExtension.participantScope.overlap });
    }
    const matchedClause = matchingClauses[0];
    if (!matchedClause) {
      return reply({ status: 'target_not_allowed', message: localeCopy.copy_89c48c7311 });
    }
    if (!rule.allow_self_assessment && participantService.isSameNaturalPerson(scorerRecord, targetRecord)) {
      return reply({ status: 'target_not_allowed', message: localeCopy.copy_c3cf0a1624 });
    }
    const configs = matchedClause.templateConfigs;
    const templatesById = await scoreTemplateModel.getForScoring(orgId, configs);
    // 同一份题目顺序用于版本校验、答案校验和历史记录，不能按数据库返回顺序拼题。
    const templates = buildTemplateSnapshots(configs, templatesById);
    if (templates.length !== configs.length) {
      return reply({ status: 'missing_template', message: localeCopy.copy_c0797ed4eb });
    }
    if (buildTemplateConfigSignature(templates) !== safeString(templateConfigSignature)) {
      return reply({ status: 'template_mismatch', message: localeCopy.copy_c0797ed4eb });
    }

    const submittedUnknownRatioPolicies = policiesForClause(ruleFull, matchedClause, activityUnknownRatioPolicy);
    const questionBundle = templates.flatMap(template => {
      const { templateId, templateName } = template;
      const templateUnknownRatioRules = ratioRulesForTemplate(submittedUnknownRatioPolicies, templateId);
      return template.questions.map(question => ({
        ...question, questionWeight: question.weight, templateId, templateName, templateUnknownRatioRules
      }));
    });

    const answerValidation = validateSubmittedAnswers(answers, questionBundle, submittedUnknownRatioPolicies, audit);
    if (!answerValidation.ok) return reply(answerValidation);
    const normalizedAnswers = answerValidation.answers;

    // 固化提交时该评分人、该规则分支下的完整目标集合；后续调岗或离任不得重写完成性语义。
    const participantRecordsAtSubmission = targets.isObject(activity)
      ? await targets.listTargets(orgId, activity)
      : await participantService.listSubmissionCandidates(orgId, matchedClause, scorer);
    const requiredTargetRecords = participantRecordsAtSubmission.filter((record) => {
      if (record.isAvailable === false) return false;
      const candidate = normalizeHrPerson(record);
      if (!matchesClauseTarget(matchedClause, scorer, candidate)) return false;
      return Number(rule.allow_self_assessment) === 1
        || !participantService.isSameNaturalPerson(scorerRecord, record);
    });

    // Save record — update existing or create new, then insert answers — all in a transaction
    const { withTransaction } = require('../../../config/db');
    const nowUtc = nowMysqlUtc();
    const calculationContextSnapshot = buildCalculationContextSnapshot({
      activityId,
      granularity,
      capturedAt: nowUtc,
      rule,
      clause: matchedClause,
      templates,
      templateConfigSignature,
      requiredTargetRecords,
      scorer,
      scorerRecord,
      scorerSubjectKey,
      targetRecord,
      targetSubjectKey,
      contextId: actorResult.actor.contextId,
      unknownRatioPolicies: submittedUnknownRatioPolicies
    });
    let resultRecordId;
    let duplicateResponse = null;
    let concurrentSubmissionResponse = null;
    const clientRequestId = safeString(req.body.clientRequestId);

    await withTransaction(async (conn) => {
      const { activity: lockedActivity, actor: lockedActor } = await scoringLocation.requireSubmissionActivity(conn,req,orgId,activity.id);
      if (lockedActivity.is_paused || await getActivityWindowState(lockedActivity, conn) !== 'open') throw Object.assign(new Error('scoring_activity_unavailable'),{code:'scoring_activity_unavailable'});
      if (targets.isObject(targetRecord) && !await targets.resolveTarget(orgId,lockedActivity,targetId,conn)) throw Object.assign(new Error('scoring_object_unavailable'),{code:'scoring_object_unavailable'});
      if (!await scoreQuestionModel.matchesLockedTemplates(conn, orgId, templatesById)) {
        concurrentSubmissionResponse = { status: 'template_mismatch', message: localeCopy.copy_c0797ed4eb };
        await scoreAudit.reject(conn, audit, concurrentSubmissionResponse.status);
        return;
      }
      const [currentRules] = await conn.query('SELECT * FROM rate_target_rules WHERE id=? AND org_id=? FOR UPDATE',[rule.id,orgId]);
      if (!currentRules[0]?.is_active || !rateRuleModel.matchesScorer(currentRules[0],scorerRecord)) throw Object.assign(new Error('scoring_rule_conflict'),{code:'scoring_rule_conflict'});
      // 持有活动锁后不再借连接。规则明细使用当前读，避免读到事务早期的快照。
      const freshRule = await loadRuleFull(currentRules[0], conn);
      if (Number(currentRules[0].allow_self_assessment || 0) !== Number(rule.allow_self_assessment || 0)
        || JSON.stringify(freshRule.scorerUnknownRatioPolicy) !== JSON.stringify(ruleFull.scorerUnknownRatioPolicy)
        || JSON.stringify(freshRule.clauses) !== JSON.stringify(ruleFull.clauses)) {
        throw Object.assign(new Error('scoring_rule_conflict'), { code: 'scoring_rule_conflict' });
      }
      const lockedActivityPolicy = await activityUnknownRatioPolicyModel.getByActivity(
        orgId,
        activityId,
        { connection: conn }
      );
      if (activityUnknownRatioPolicyStamp(lockedActivityPolicy)
        !== activityUnknownRatioPolicyStamp(activityUnknownRatioPolicy)) {
        throw Object.assign(new Error('scoring_rule_conflict'), { code: 'scoring_rule_conflict' });
      }
      const canSubmit = await participationAuthorization.checkTarget(req, conn, orgId, targetRecord, 'create', lockedActor);
      const dedup = require('../../../utils/requestDeduplication');
      const candidateRecordId = generateId();
      const stableScoreResourceId = dedup.stableResourceId('submit_score', [
        orgId, activityId, scorerSubjectKey, targetSubjectKey
      ]);
      const claim = await dedup.claim(conn, {
        orgId,
        actorKey: 'score-subject:' + scorerSubjectKey,
        operationType: 'submit_score',
        clientRequestId,
        resourceId: stableScoreResourceId
      });
      await unifiedIdentityModel.lockActiveBusinessSubjects(conn, [scorerRecord, targetRecord].filter(item => !targets.isObject(item)).map((record) => ({
        personId: safeString(record.person_id),
        legacyHrId: safeString(record.legacy_hr_id || record.id),
        organizationId: orgId,
        assignmentId: safeString(record.assignment_id)
      })));

      const [existingRecords] = await conn.query(
        `SELECT id, submitted_at, template_config_signature, revision_number
           FROM score_records
          WHERE org_id = ? AND activity_id = ?
            AND scorer_subject_key = ? AND target_subject_key = ?
          FOR UPDATE`,
        [orgId, activityId, scorerSubjectKey, targetSubjectKey]
      );
      if (existingRecords[0]) {
        audit.record_id = existingRecords[0].id;
        audit.before_revision = existingRecords[0].revision_number;
      }
      if (!claim.claimed) {
        duplicateResponse = replayScoreSubmission(claim.response, existingRecords[0]?.id);
        await scoreAudit.reject(conn, audit, duplicateResponse.status);
        return;
      }
      if (existingRecords.length) {
        // 前置读取为空、加锁后才出现记录，属于首次提交竞态。必须先重读已提交的
        // 题目与岗位依据，不能用本请求的新快照覆盖另一请求已经固化的历史。
        // 正常再次打开保存仍由上方 updateExistingScoreRecord 处理。
        concurrentSubmissionResponse = { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict };
        await scoreAudit.reject(conn, audit, concurrentSubmissionResponse.status);
        await dedup.complete(conn, {
          ...claim,
          resourceId: stableScoreResourceId,
          orgId,
          actorKey: 'score-subject:' + scorerSubjectKey,
          operationType: 'submit_score'
        }, concurrentSubmissionResponse);
        return;
      }

      const aggregateRatioViolation = await enforceAggregateUnknownRatios(conn, {
        activityId,
        orgId,
        scorerSubjectKey,
        excludeRecordId: '',
        targetId: targetRecord.assignment_id || targetRecord.id,
        pendingEligible: createPendingCounter(() => ({
          connection: conn, orgId, activity: lockedActivity, rule: freshRule,
          scorerRecord, scorer, canSubmit
        })),
        questions: questionBundle,
        answers: normalizedAnswers,
        unknownRatioPolicies: submittedUnknownRatioPolicies,
        ruleId: rule.id
      });
      if (aggregateRatioViolation) {
        concurrentSubmissionResponse = aggregateRatioViolation;
        await scoreAudit.reject(conn, audit, concurrentSubmissionResponse.status);
        await dedup.complete(conn, {
          ...claim,
          resourceId: stableScoreResourceId,
          orgId,
          actorKey: 'score-subject:' + scorerSubjectKey,
          operationType: 'submit_score'
        }, concurrentSubmissionResponse);
        return;
      }

      await conn.query(
        `INSERT INTO score_records
          (id, activity_id, rule_id, scorer_id, scorer_person_id, scorer_assignment_id,
           scorer_context_snapshot, scorer_subject_key, target_id, target_person_id, target_assignment_id,
            target_context_snapshot, target_subject_key, template_config_signature, calculation_context_snapshot,
            submitted_at, revision_number, updated_at, org_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          candidateRecordId,
          activityId,
          rule.id,
          safeString(scorerRecord.legacy_hr_id || scorerRecord.id),
          safeString(scorerRecord.person_id) || null,
          safeString(scorerRecord.assignment_id) || null,
          JSON.stringify(participantService.buildAssignmentSnapshot(scorerRecord, {
            contextId: actorResult.actor.contextId
          })),
          scorerSubjectKey,
          safeString(targetRecord.legacy_hr_id || targetRecord.id),
          safeString(targetRecord.person_id) || null,
          safeString(targetRecord.assignment_id) || null,
          JSON.stringify(participantService.buildAssignmentSnapshot(targetRecord)),
          targetSubjectKey,
          templateConfigSignature,
          JSON.stringify(calculationContextSnapshot),
          nowUtc,
          1,
          nowUtc,
          orgId
        ]
      );
      const recordId = candidateRecordId;

      await scoreAnswerModel.createMany(normalizedAnswers.map(answer => ({
        ...answer, id: generateId(), recordId
      })), conn, orgId);

      resultRecordId = recordId;
      await scoreAudit.create(conn, audit, recordId, normalizedAnswers);
      await dedup.complete(conn, {
        ...claim,
        resourceId: stableScoreResourceId,
        orgId,
        actorKey: 'score-subject:' + scorerSubjectKey,
        operationType: 'submit_score'
      }, { status: 'success', recordId });
    });

    if (concurrentSubmissionResponse) return respondScoringResponse(res, concurrentSubmissionResponse);
    if (duplicateResponse) return respondScoringResponse(res, duplicateResponse);

    // Invalidate publication score cache so next viewer sees fresh results
    await invalidateScoreResultCaches(activityId, orgId);

    respondScoringResponse(res, { status: 'success', recordId: resultRecordId });
  } catch (e) {
    if (['scoring_rule_conflict','scoring_activity_unavailable','scoring_object_unavailable'].includes(e.code)) return reply({status:e.code});
    if (e.code && e.code.startsWith('scoring_location_')) return reply({status:e.code});
    if (e.code === 'authorization_forbidden') return reply({ status: 'forbidden', message: require('../../../locales/zh-CN/generated/modules/scoring/routes/results').copy_f048be09ae });
    if (e && (e.code === 'INVALID_CLIENT_REQUEST_ID' || e.code === 'IDEMPOTENCY_RESOURCE_CONFLICT')) {
      return reply({ status: 'invalid_params', message: localeCopy.copy_534935765f });
    }
    if (e && e.code === 'ER_DUP_ENTRY') {
      return reply({ status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
    }
    if (e && e.code === 'SCORE_REVISION_CONFLICT') {
      return reply({ status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
    }
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) || localeCopy.copy_fee6d129e3 });
  } finally {
    if (release) release();
  }
});

// 任务查询与导出共享当前活动、评分岗位和目标范围。人员任务保留历史岗位归属方式。
async function loadScorerTaskRows(activity, access, filters, scorerKey = '', detail = false) {
  const orgId = await getCurrentOrgId();
  const granularity = participantService.normalizeGranularity();
  const objectActivity = activity.target_kind === 'object';
  const [allMembers, allRules, allRecords, objects] = await Promise.all([
    participantService.listParticipants(orgId, granularity),
    rateRuleModel.getByActivity(activity.id),
    scoreRecordModel.getTaskRecords(activity.id, objectActivity),
    objectActivity ? targets.listTargets(orgId, activity) : null
  ]);
  const members = allMembers.map(m => normalizeHrPerson(m, true));
  const directory = objectActivity ? objects.filter(item => item.isAvailable !== false) : members;
  const people = objectActivity ? null : createTaskDirectory(members);
  const rules = allRules.filter(rule => Number(rule.is_active) !== 0);
  const clauses = await rateRuleClauseModel.getByRuleIds(rules.map(rule => rule.id));
  const configs = clauses.length ? await clauseTemplateConfigModel.getByClauseIds(clauses.map(c => c.id)) : [];
  const configsByClause = new Map();
  configs.forEach(config => {
    if (!configsByClause.has(config.clause_id)) configsByClause.set(config.clause_id, []);
    configsByClause.get(config.clause_id).push(config);
  });
  const clausesByRule = new Map();
  clauses.forEach(clause => {
    if (!configsByClause.has(clause.id)) return;
    if (!clausesByRule.has(clause.rule_id)) clausesByRule.set(clause.rule_id, []);
    clausesByRule.get(clause.rule_id).push(normalizeClause(clause, configsByClause.get(clause.id)));
  });

  // 只计算获准查看或导出的岗位。目标是该岗的任务，不能用结果读取权限裁掉已交记录。
  const scorers = members.filter(member => member.id && (!scorerKey || member.id === scorerKey)
    && (!access || access.task(member)));
  const membersByRuleKey = new Map();
  scorers.forEach(member => {
    const key = makeOrgRuleKey(member.departmentId, member.identityId);
    if (!key) return;
    if (!membersByRuleKey.has(key)) membersByRuleKey.set(key, []);
    membersByRuleKey.get(key).push(member);
  });

  // 与完成度查询相同，对象只按已校验快照中的岗位和对象核销，不读取答案和分数。
  const submitted = new Map();
  const resolveId = participantService.createRecordParticipantResolver(members);
  const verifiedPolicies = objectActivity ? new Map() : null;
  allRecords.forEach(record => {
    let key, targetId;
    if (objectActivity) {
      const checked = scoreCalc.validateCalculationSnapshot(record, activity.id, verifiedPolicies);
      if (!checked.ok || checked.snapshot.target.targetKind !== 'object') return;
      const { scorer, target } = checked.snapshot;
      key = scorer.participantId;
      targetId = target.objectId || target.participantId;
    } else {
      key = resolveId(record, 'scorer');
      targetId = resolveId(record, 'target');
    }
    if (!key || !targetId) return;
    if (!submitted.has(key)) submitted.set(key, new Set());
    submitted.get(key).add(targetId);
  });

  const scorerMap = new Map();
  rules.forEach(rule => {
    const activeClauses = clausesByRule.get(rule.id);
    if (!activeClauses) return;
    const key = makeOrgRuleKey(rule.scorer_department_id, rule.scorer_identity_id);
    const pool = ['criteria', 'assignments'].includes(rule.scorer_selection) ? scorers : (membersByRuleKey.get(key) || []);
    pool.forEach(sc => {
      if (!participantScope.matchesScorer(rule, sc)) return;
      if (!scorerMap.has(sc.id)) scorerMap.set(sc.id, {
        scorerKey: sc.id, scorerId: sc.id, scorerName: sc.name,
        personId: sc.personId, assignmentId: sc.assignmentId, assignmentKind: sc.assignmentNature,
        departmentId: sc.departmentId, identityId: sc.identityId, workGroupId: sc.workGroupId,
        department: sc.department, identity: sc.identity, workGroup: sc.workGroup,
        expectedTargets: new Map(), submittedTargetIds: new Set()
      });
      const row = scorerMap.get(sc.id);
      const done = submitted.get(sc.id);
      const candidates = people ? people.forClauses(sc, activeClauses) : directory;
      candidates.forEach(target => {
        if (!objectActivity && !rule.allow_self_assessment && participantService.isSameNaturalPerson(sc, target)) return;
        if (!activeClauses.some(clause => matchesClauseTarget(clause, sc, target))) return;
        row.expectedTargets.set(target.id, target);
        if (done && done.has(target.id)) row.submittedTargetIds.add(target.id);
      });
    });
  });

  let rows = [];
  for (const { expectedTargets, submittedTargetIds, ...row } of scorerMap.values()) {
    const expectedCount = expectedTargets.size;
    const submittedCount = submittedTargetIds.size;
    const pendingCount = expectedCount - submittedCount;
    if (!scorerKey && !pendingCount) continue;
    rows.push({
      ...row, expectedCount, submittedCount, pendingCount,
      completionRate: expectedCount ? Number(((submittedCount / expectedCount) * 100).toFixed(2)) : 100
    });
  }

  // Apply filters
  const deptFilter = safeString(filters.department);
  const identFilter = safeString(filters.identity);
  const wgFilter = safeString(filters.workGroup);
  const keyword = safeString(filters.keyword).toLowerCase();

  if (deptFilter && deptFilter !== '全部' && deptFilter !== '全部部门') {
    rows = rows.filter(r => r.department === deptFilter);
  }
  if (identFilter && identFilter !== '全部' && identFilter !== '全部身份') {
    rows = rows.filter(r => r.identity === identFilter);
  }
  if (wgFilter && wgFilter !== '全部' && wgFilter !== '全部职能组' && wgFilter !== '全部工作分工' && wgFilter !== '全部工作分工（职能组）') {
    rows = rows.filter(r => r.workGroup === wgFilter);
  }
  if (keyword) {
    rows = rows.filter(r =>
      [r.scorerName, r.department, r.identity, r.workGroup]
        .join(' ').toLowerCase().includes(keyword)
    );
  }

  rows.sort(comparePendingScorers);

  const rowCount = detail ? rows.reduce((count, row) => count + row.pendingCount, 0) : rows.length;
  if (detail && rowCount <= TASK_EXPORT_LIMIT) {
    for (const row of rows) {
      const { expectedTargets, submittedTargetIds } = scorerMap.get(row.scorerKey);
      row.pendingList = Array.from(expectedTargets.values()).filter(target => !submittedTargetIds.has(target.id));
    }
  }
  return { rows, rowCount };
}

// ──────────────────── getScorerTaskStatus ────────────────────

router.post('/getScorerTaskStatus', require('../services/authorizedResultRead').authorizedResultRead('read', async (req, res) => {
  try {
    const access = req.scoringAccess;
    const admin = access ? null : await ensureAdmin(req);
    if (!access && !admin) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const activityId = safeString(req.body.activityId);
    const filters = req.body.filters || {};
    const offset = Math.max(0, Math.floor(toNumber(req.body.offset, 0)));
    const scorerKey = safeString(req.body.scorerKey);

    if (!activityId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_c5ed87fa11 });

    const activity = await scoreActivityModel.selectedForRequest(req);
    if (!activity) return respondScoringResponse(res, { status: 'activity_not_found', message: localeCopy.copy_83aacffc9f });
    const tasks = await loadScorerTaskRows(activity, access, filters, scorerKey);
    const scorerPresentation = participantService.decorateAssignmentDisambiguation(tasks.rows);
    const rows = scorerPresentation.rows;

    respondScoringResponse(res, {
      status: 'success',
      activityName: activity.name,
      stats: { totalPendingScorers: rows.length },
      filterOptions: {
        departments: [...new Set(rows.map(r => r.department).filter(Boolean))].sort(),
        identities: [...new Set(rows.map(r => r.identity).filter(Boolean))].sort(),
        workGroups: [...new Set(rows.map(r => r.workGroup).filter(Boolean))].sort()
      },
      scorers: rows.slice(offset, offset + 50),
      needsAssignmentDisambiguation: scorerPresentation.needsAssignmentDisambiguation,
      pagination: { offset, nextOffset: offset + 50, total: rows.length, hasMore: offset + 50 < rows.length, returnedCount: Math.min(50, Math.max(0, rows.length - offset)) }
    });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) || localeCopy.copy_36a1730e53 });
  }
}));

// ──────────────────── exportScorerTaskStatus ────────────────────

const { LIMITS } = require('../../../utils/excelFile');
const { buildScoringExport } = require('../utils/scoreExport');
const TASK_EXPORT_LIMIT = LIMITS.maxRows - 1; // 工作簿行数上限包含表头。

function buildTaskExportReport(activityName, reportType, rows, objectActivity) {
  if (reportType === 'detail') {
    return {
      fileName: activityName + localeCopy.copy_6edf0fb992,
      sheetName: scoringCopy.exportUnfinishedDetail,
      headers: [
        { key: 'scorerName', label: localeCopy.copy_b74f5017ad },
        { key: 'department', label: localeCopy.copy_62f8e70200 },
        { key: 'identity', label: localeCopy.copy_474f638a6f },
        { key: 'workGroup', label: localeCopy.copy_be736f763d },
        ...(objectActivity ? [
          { key: 'targetName', label: scoringExtension.objectName },
          { key: 'targetGroupName', label: scoringExtension.objectGroup }
        ] : [
          { key: 'targetName', label: localeCopy.copy_e33cda7435 },
          { key: 'targetDepartment', label: localeCopy.copy_d6c72cfd3b },
          { key: 'targetIdentity', label: localeCopy.copy_e95e7b70bf },
          { key: 'targetWorkGroup', label: localeCopy.copy_5956aa0bc5 }
        ])
      ],
      rows: rows.flatMap(function (row) {
        return (row.pendingList || []).map(function (target) {
          return {
            scorerName: row.scorerName,
            department: row.department, identity: row.identity, workGroup: row.workGroup,
            targetName: target.name, targetGroupName: target.groupName || '',
            targetDepartment: target.department, targetIdentity: target.identity, targetWorkGroup: target.workGroup
          };
        });
      })
    };
  }

  return {
    fileName: activityName + localeCopy.copy_f539673f88,
    sheetName: scoringCopy.exportUnfinishedOverview,
    headers: [
      { key: 'scorerName', label: localeCopy.copy_b74f5017ad },
      { key: 'department', label: localeCopy.copy_62f8e70200 },
      { key: 'identity', label: localeCopy.copy_474f638a6f },
      { key: 'workGroup', label: localeCopy.copy_be736f763d },
      { key: 'expectedCount', label: objectActivity ? scoringExtension.objectExpectedCount : localeCopy.copy_6c33883f9b },
      { key: 'submittedCount', label: objectActivity ? scoringExtension.objectSubmittedCount : localeCopy.copy_4430825ac4 },
      { key: 'pendingCount', label: objectActivity ? scoringExtension.objectPendingCount : localeCopy.copy_41f72ed2a2 },
      { key: 'completionRate', label: localeCopy.copy_cc6cc6ec7f }
    ],
    rows: rows
  };
}

router.post('/exportScorerTaskStatus', require('../services/authorizedResultRead').authorizedResultRead('export', async (req, res) => {
  try {
    const access = req.scoringAccess;
    const admin = access ? null : await ensureAdmin(req);
    if (access ? !access.beginTaskExport() : !admin) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const activityId = safeString(req.body.activityId);
    const reportType = safeString(req.body.reportType) || 'summary';
    const filters = req.body.filters || {};

    if (!activityId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_c5ed87fa11 });

    const activity = await scoreActivityModel.selectedForRequest(req);
    if (!activity) return respondScoringResponse(res, { status: 'activity_not_found', message: localeCopy.copy_83aacffc9f });
    const { rows, rowCount } = await loadScorerTaskRows(activity, access, filters, '', reportType === 'detail');
    if (rowCount > TASK_EXPORT_LIMIT) {
      return respondScoringResponse(res, {
        status: 'too_large',
        message: localeFormat(localeCopy.copy_985bc885b8, [rowCount]),
        rowCount,
        maxAllowed: TASK_EXPORT_LIMIT
      });
    }

    const activityName = safeString(activity.name) || localeCopy.copy_fc13a82b49;
    const report = buildTaskExportReport(activityName, reportType, rows, activity.target_kind === 'object');
    const { fileContent, extension } = await buildScoringExport(
      report.sheetName, publicScoringHeaders(report.headers), report.rows, req.body
    );

    respondScoringResponse(res, { status: 'success', fileContent, fileName: report.fileName, extension });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) || localeCopy.copy_88f78adc7a });
  }
}));

// 仅自动化测试进程可读取内部校验函数；生产路由对象不暴露内部实现。
if (process.env.NODE_ENV === 'test') {
  router.__test = {
    enforceAggregateUnknownRatios,
    enforceActivityTotalUnknownRatios,
    policiesForClause,
    validateSubmittedAnswers
  };
}

module.exports = router;
