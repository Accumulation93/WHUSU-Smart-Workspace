const localeCopy = require('../../../locales/zh-CN/generated/modules/scoring/routes/scoring');
const scoringCopy = require('../../../locales/zh-CN/modules/scoring');
const scoringExtension = require('../../../locales/zh-CN/scoringExtension');
const { format: localeFormat } = require('../../../locales/runtime');
const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { respondScoringResponse, publicScoringHeaders } = require('../utils/scoringPrivacy');
const { safeString, toNumber, makeOrgRuleKey, buildNameMap, generateId } = require('../../../utils/helpers');
const { nowMysqlUtc, getSystemDate, formatDateOnly } = require('../../../utils/dateTime');

const departmentModel = require('../../../core/models/department');
const identityModel = require('../../../core/models/identity');
const workGroupModel = require('../../../core/models/workGroup');
const systemConfigModel = require('../../../core/models/systemConfig');
const pubCache = require('../utils/pubCache');
const sharedCache = require('../utils/sharedCache');
const scoreActivityModel = require('../models/scoreActivity');
const scoreTemplateModel = require('../models/scoreTemplate');
const scoreQuestionModel = require('../models/scoreQuestion');
const unknownRatioPolicyModel = require('../models/unknownRatioPolicy');
const activityUnknownRatioPolicyModel = require('../models/activityUnknownRatioPolicy');
const unknownRatioActivity = require('../utils/unknownRatioActivity');
const rateRuleModel = require('../models/rateRule');
const rateRuleClauseModel = require('../models/rateRuleClause');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const scoreRecordModel = require('../models/scoreRecord');
const scoreAnswerModel = require('../models/scoreAnswer');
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

async function getActivityWindowState(activity, now = Date.now()) {
  const config = await systemConfigModel.get();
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

async function fetchOrgLookups() {
  const [departments, identities, workGroups] = await Promise.all([
    departmentModel.getAll(), identityModel.getAll(), workGroupModel.getAll()
  ]);
  return {
    departmentsById: buildNameMap(departments),
    identitiesById: buildNameMap(identities),
    workGroupsById: buildNameMap(workGroups)
  };
}

function normalizeHrPerson(record, lookups) {
  if (targets.isObject(record)) return {...record};
  const departmentId = safeString(record.department_id);
  const identityId = safeString(record.identity_id);
  const workGroupId = safeString(record.work_group_id);
  return {
    id: record.id, name: safeString(record.name), studentId: safeString(record.student_id),
    legacyHrId: safeString(record.legacy_hr_id || record.id),
    personId: safeString(record.person_id),
    membershipId: safeString(record.membership_id),
    assignmentId: safeString(record.assignment_id),
    assignmentNature: safeString(record.assignment_kind),
    assignmentLabel: participantService.buildAssignmentLabel({
      ...record,
      department: lookups.departmentsById.get(departmentId) || '',
      identityCategory: lookups.identitiesById.get(identityId) || '',
      workGroup: lookups.workGroupsById.get(workGroupId) || ''
    }),
    departmentId,
    identityCategoryId: identityId,
    identityId,
    workGroupId,
    department: lookups.departmentsById.get(departmentId) || '',
    identityCategory: lookups.identitiesById.get(identityId) || '',
    identity: lookups.identitiesById.get(identityId) || '',
    workGroup: lookups.workGroupsById.get(workGroupId) || ''
  };
}

function normalizeClause(clauseData, templateConfigs) {
  return {
    id: safeString(clauseData.id),
    scopeType: safeString(clauseData.scope_type),
    objectIds: JSON.parse(typeof clauseData.object_ids === 'string' ? clauseData.object_ids : JSON.stringify(clauseData.object_ids || [])),
    groupNames: JSON.parse(typeof clauseData.group_names === 'string' ? clauseData.group_names : JSON.stringify(clauseData.group_names || [])),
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

async function loadRuleFull(rule) {
  const clauses = await rateRuleClauseModel.getByRuleId(rule.id);
  const clauseIds = clauses.map(c => c.id);
  const configs = await clauseTemplateConfigModel.getByClauseIds(clauseIds);
  const policies = await unknownRatioPolicyModel.getByRuleIds([rule.id], rule.org_id);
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

function buildTemplateConfigSignature(templateConfigs, templatesById) {
  const templates = buildTemplateSnapshots(templateConfigs, templatesById);
  return templates.length ? 'v3:' + sha256Json(templates) : '';
}

function matchesClauseTarget(clause, scorer, target) {
  if (!clause || !scorer || !target) return false;
  if (targets.isObject(target)) return targets.matchesObjectClause(clause,target);
  if (!natureCondition.matches(clause.natureIds, target)) return false;
  if ((clause.scopeType === 'same_work_group_identity' || clause.scopeType === 'same_work_group_all') && !scorer.workGroupId) {
    return false;
  }
  if (clause.scopeType === 'same_department_identity') {
    return target.departmentId === scorer.departmentId && target.identityId === clause.targetIdentityId;
  }
  if (clause.scopeType === 'same_department_all') return target.departmentId === scorer.departmentId;
  if (clause.scopeType === 'same_work_group_identity') {
    return target.departmentId === scorer.departmentId
      && target.workGroupId === scorer.workGroupId
      && target.identityId === clause.targetIdentityId;
  }
  if (clause.scopeType === 'same_work_group_all') {
    return target.departmentId === scorer.departmentId && target.workGroupId === scorer.workGroupId;
  }
  if (clause.scopeType === 'identity_only') return target.identityId === clause.targetIdentityId;
  return clause.scopeType === 'all_people';
}

function buildCalculationContextSnapshot(options) {
  const templates = buildTemplateSnapshots(options.clause.templateConfigs, options.templatesById);
  const requiredTargets = (options.requiredTargetRecords || []).map((record) => ({
    participantId: safeString(record.assignment_id || record.id),
    subjectKey: participantService.participantSubjectKey(record, options.granularity),
    personId: safeString(record.person_id),
    assignmentId: targets.isObject(record) ? '' : safeString(record.assignment_id || record.id)
  }));
  const policy = {
    rule: {
      id: safeString(options.rule.id),
      scorerSelection:options.rule.scorer_selection||'conditions',scorerAssignmentIds: typeof options.rule.scorer_assignment_ids === 'string' ? JSON.parse(options.rule.scorer_assignment_ids) : options.rule.scorer_assignment_ids||[],
      natureIds: natureCondition.normalize(options.rule.nature_ids),
      scorerDepartmentId: safeString(options.rule.scorer_selection === 'assignments' ? options.rule.scorer_department_id : options.scorer.departmentId),
      scorerIdentityCategoryId: safeString(options.rule.scorer_selection === 'assignments' ? options.rule.scorer_identity_id : options.scorer.identityId),
      allowSelfAssessment: Number(options.rule.allow_self_assessment) === 1
    },
    clause: {
      id: safeString(options.clause.id),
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
          scoreOptions: scoreOptionsTool.storedScoreOptions(question.scoreOptions),
          showTemplateHeader: questionIndex === 0,
          score: answer ? answer.score : '',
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
    currentActivity: {
      id: options.activity.id,
      name: options.activity.name, targetKind:options.activity.target_kind||'person',locationPolicy:{enabled:require('../models/activityExtension').locationPolicy(options.activity.location_policy_json).enabled,radiusMeters:require('../models/activityExtension').locationPolicy(options.activity.location_policy_json).radiusMeters},
      description: options.activity.description || '',
      startDate: options.activity.start_date,
      endDate: options.activity.end_date,
      participantGranularity: options.granularity
    },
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
    const [currentActivity, scorerRecord, lookups] = await Promise.all([
      scoreActivityModel.selectedForRequest(req),
      participantService.resolveActorParticipant(orgId, actorResult.actor, granularity),
      fetchOrgLookups()
    ]);
    if (!scorerRecord) {
      return respondScoringResponse(res, { status: 'invalid_scorer', message: localeCopy.copy_c20c4aad74 });
    }
    scorer = normalizeHrPerson(scorerRecord, lookups);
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
    const scorerKey = makeOrgRuleKey(scorer.departmentId, scorer.identityId);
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
      const person = normalizeHrPerson(item, lookups);
      if (clauses.some(clause => matchesClauseTarget(clause, scorer, person))) {
        addTarget(person, scoredTargetIdSet.has(person.id));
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

    const lookups = await fetchOrgLookups();
    const scorer = normalizeHrPerson(scorerRecord, lookups);
    scorer.contextId = safeString(actorResult.actor.contextId);
    scorer.organizationId = safeString(orgId);
    const targetPerson = normalizeHrPerson(targetRecord, lookups);
    const scorerKey = makeOrgRuleKey(scorer.departmentId, scorer.identityId);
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

    const configuredClauseEntry = matchedClauseEntries.find(item =>
      Array.isArray(item.clause.templateConfigs) && item.clause.templateConfigs.length
    );

    if (!configuredClauseEntry) {
      return respondScoringResponse(res, { status: 'missing_clause_config', message: localeCopy.copy_57a174b63c });
    }

    // Load templates and questions
    const templateIds = configuredClauseEntry.clause.templateConfigs.map(c => c.templateId);
    const unknownRatioPolicies = policiesForClause(
      ruleFull,
      configuredClauseEntry.clause,
      activityUnknownRatioPolicy
    );
    const [templateDocs, questionsByTemplate] = await Promise.all([
      Promise.all(templateIds.map(id => scoreTemplateModel.getById(id, orgId))),
      Promise.all(templateIds.map(id => scoreQuestionModel.getByTemplateId(id)))
    ]);

    const templatesById = new Map();
    const templateDocsList = [];

    for (let i = 0; i < templateIds.length; i++) {
      const templateDoc = templateDocs[i];
      const questions = questionsByTemplate[i];
      if (!templateDoc || !questions.length) {
        return respondScoringResponse(res, { status: 'missing_template', message: localeCopy.copy_57a174b63c });
      }
      const config = configuredClauseEntry.clause.templateConfigs[i];
      templatesById.set(templateIds[i], {
        ...templateDoc,
        questions
      });
      const templateUnknownRatioRules = ratioRulesForTemplate(unknownRatioPolicies, templateIds[i]);
      templateDocsList.push({
        id: templateDoc.id, name: templateDoc.name, description: templateDoc.description || '',
        weight: config.weight, sortOrder: config.sortOrder,
        unknownRatioRules: templateUnknownRatioRules,
        questions: questions.map((q, index) => ({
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

    templateDocsList.sort((a, b) => a.sortOrder - b.sortOrder);

    const mergedQuestions = [];
    templateDocsList.forEach(td => {
      td.questions.forEach((q, i) => {
        mergedQuestions.push({
          id: `${td.id}_${q.questionIndex}`, templateId: td.id, templateName: td.name,
          templateWeight: td.weight, templateUnknownRatioRules: td.unknownRatioRules,
          templateSortOrder: td.sortOrder,
          questionIndex: q.questionIndex, question: q.question, scoreLabel: q.scoreLabel,
          questionWeight: q.questionWeight, allowUnknown: q.allowUnknown,
          minValue: q.minValue, startValue: q.startValue, maxValue: q.maxValue, stepValue: q.stepValue,
          scoreOptions: scoreOptionsTool.storedScoreOptions(q.scoreOptions)
        });
      });
    });

    const templateConfigSignature = buildTemplateConfigSignature(
      configuredClauseEntry.clause.templateConfigs, templatesById
    );

    respondScoringResponse(res, {
      status: 'success', scorer,
      target: configuredClauseEntry.person,
      currentActivity: { id: activity.id, name: activity.name, targetKind:activity.target_kind || 'person', locationPolicy:{enabled:require('../models/activityExtension').locationPolicy(activity.location_policy_json).enabled,radiusMeters:require('../models/activityExtension').locationPolicy(activity.location_policy_json).radiusMeters}, description: activity.description,
        startDate: activity.start_date, endDate: activity.end_date,
        participantGranularity: granularity },
      existingRecord: null,
      rule: {
        id: rule.id, scorerDepartment: scorer.department, scorerIdentity: scorer.identity,
        clauseScopeType: configuredClauseEntry.clause.scopeType,
        clauseScopeLabel: RULE_SCOPE_LABEL_MAP[configuredClauseEntry.clause.scopeType] || configuredClauseEntry.clause.scopeType,
        clauseTargetIdentity: configuredClauseEntry.clause.targetIdentityId
          ? (lookups.identitiesById.get(configuredClauseEntry.clause.targetIdentityId) || '') : '',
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

function validateSubmittedAnswers(answers, questions, unknownRatioPolicies = []) {
  const answerRows = Array.isArray(answers) ? answers : [];
  if (answerRows.length !== questions.length) {
    return { ok: false, status: 'invalid_score', message: scoringCopy.scoreAnswersInvalid };
  }
  const answerMap = new Map();
  for (const item of answerRows) {
    const questionIndex = Number(item && item.questionIndex);
    const isUnknown = item && (item.unknown === true || item.isUnknown === true);
    const score = isUnknown ? 0 : Number(item && item.score);
    if (!Number.isInteger(questionIndex) || questionIndex < 1 || questionIndex > questions.length
      || !Number.isFinite(score) || answerMap.has(questionIndex)) {
      return { ok: false, status: 'invalid_score', message: scoringCopy.scoreAnswersInvalid };
    }
    answerMap.set(questionIndex, { score, isUnknown });
  }
  const normalizedAnswers = [];
  for (let index = 0; index < questions.length; index++) {
    const question = questions[index];
    const answer = answerMap.get(index + 1);
    if (!answer) {
      return { ok: false, status: 'invalid_score', message: localeFormat(localeCopy.copy_57e36dc50b, [index + 1]) };
    }
    if (answer.isUnknown) {
      if (question.allowUnknown !== true) {
        return { ok: false, status: 'invalid_score', message: scoringCopy.scoreAnswersInvalid };
      }
      normalizedAnswers.push({ questionIndex: index + 1, score: 0, isUnknown: true });
      continue;
    }
    const score = answer.score;
    if (score == null || !Number.isFinite(score)) {
      return { ok: false, status: 'invalid_score', message: localeFormat(localeCopy.copy_57e36dc50b, [index + 1]) };
    }
    if (score < question.minValue || score > question.maxValue) {
      return { ok: false, status: 'invalid_score', message: localeFormat(localeCopy.copy_45604d4257, [index + 1]) };
    }
    const scoreOptions = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
    if (scoreOptions.length && !scoreOptionsTool.scoreMatchesOptions(score, scoreOptions)) {
      return { ok: false, status: 'invalid_score', message: scoringExtension.scoreOptions.invalidSubmission };
    }
    if (!scoreOptions.length && !isStepAligned(score, question.startValue, question.stepValue)) {
      return { ok: false, status: 'invalid_score', message: localeFormat(localeCopy.copy_cc1ba72c8d, [index + 1]) };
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

function addUnknownStats(target, key, calculation) {
  const current = target.get(key) || { unknownCount: 0, unknownEligibleCount: 0 };
  current.unknownCount += Number(calculation.unknownCount || 0);
  current.unknownEligibleCount += Number(calculation.unknownEligibleCount || 0);
  target.set(key, current);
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

async function enforceAggregateUnknownRatios(connection, options) {
  if (Array.isArray(options.unknownRatioPolicies)) {
    const scorerViolation = await enforceScorerTotalUnknownRatios(connection, options);
    if (scorerViolation) return scorerViolation;
    return enforceActivityTotalUnknownRatios(connection, options);
  }
  const { activityId, orgId, scorerCategoryKey, excludeRecordId, questions, answers } = options;
  const templateRules = new Map();
  questions.forEach((question) => {
    const templateId = safeString(question.templateId);
    if (!templateId || templateRules.has(templateId)) return;
    templateRules.set(templateId, {
      id: templateId,
      name: safeString(question.templateName),
      rules: Array.isArray(question.templateUnknownRatioRules) ? question.templateUnknownRatioRules : []
    });
  });
  if (![...templateRules.values()].some(template =>
    template.rules.some(rule => rule.scopeType === 'scorer_category' || rule.scopeType === 'all_scorers'))) {
    return null;
  }

  const lockedTemplateIds = [...templateRules.keys()].sort();
  await connection.query(
    `SELECT id FROM score_question_templates
      WHERE org_id = ? AND id IN (${lockedTemplateIds.map(() => '?').join(',')})
      FOR UPDATE`,
    [orgId, ...lockedTemplateIds]
  );
  const [recordRows] = await connection.query(
    `SELECT id, calculation_context_snapshot
       FROM score_records
      WHERE activity_id = ? AND org_id = ? ${excludeRecordId ? 'AND id <> ?' : ''}
      FOR SHARE`,
    excludeRecordId
      ? [activityId, orgId, excludeRecordId]
      : [activityId, orgId]
  );
  const answerRows = await scoreAnswerModel.getCalculationScores(
    recordRows.map(record => record.id),
    orgId,
    connection
  );
  const answersByRecord = new Map();
  answerRows.forEach((answer) => {
    if (!answersByRecord.has(answer.record_id)) answersByRecord.set(answer.record_id, new Map());
    answersByRecord.get(answer.record_id).set(Number(answer.question_index), {
      score: toNumber(answer.score, 0),
      isUnknown: answer.is_unknown === true || Number(answer.is_unknown) === 1
    });
  });
  const categoryStats = new Map();
  const allStats = new Map();
  for (const record of recordRows) {
    if (!record.calculation_context_snapshot) continue;
    const validation = scoreCalc.validateCalculationSnapshot(record, activityId);
    if (!validation.ok) continue;
    const snapshot = validation.snapshot;
    const categoryKey = safeString(snapshot.rule.scorerDepartmentId)
      + '::' + safeString(snapshot.rule.scorerIdentityCategoryId);
    const recordAnswers = answersByRecord.get(record.id) || new Map();
    for (const template of snapshot.templates || []) {
      const calculation = scoreCalc.calculateTemplateAnswer(template, recordAnswers, Number(snapshot.version));
      addUnknownStats(categoryStats, categoryKey + '::' + safeString(template.templateId), calculation);
      addUnknownStats(allStats, safeString(template.templateId), calculation);
    }
  }

  const currentAnswers = new Map((answers || []).map(answer => [
    Number(answer.questionIndex),
    { score: toNumber(answer.score, 0), isUnknown: answer.isUnknown === true }
  ]));
  for (const template of templateRules.values()) {
    const templateQuestions = questions
      .filter(question => safeString(question.templateId) === template.id)
      .map((question, index) => ({
        globalQuestionIndex: question.globalQuestionIndex || question.questionIndex || index + 1,
        weight: question.questionWeight || 1,
        allowUnknown: question.allowUnknown === true
      }));
    const calculation = scoreCalc.calculateTemplateAnswer(
      { questions: templateQuestions },
      currentAnswers,
      5
    );
    const categoryStatsKey = safeString(scorerCategoryKey) + '::' + template.id;
    const previousCategory = categoryStats.get(categoryStatsKey) || { unknownCount: 0, unknownEligibleCount: 0 };
    const previousAll = allStats.get(template.id) || { unknownCount: 0, unknownEligibleCount: 0 };
    addUnknownStats(categoryStats, categoryStatsKey, calculation);
    addUnknownStats(allStats, template.id, calculation);
    for (const rule of template.rules) {
      if (rule.scopeType !== 'scorer_category' && rule.scopeType !== 'all_scorers') continue;
      const stats = rule.scopeType === 'scorer_category'
        ? categoryStats.get(categoryStatsKey)
        : allStats.get(template.id);
      const previous = rule.scopeType === 'scorer_category' ? previousCategory : previousAll;
      const violation = ratioViolation(rule.scopeType, template, stats || {}, Number(rule.maxPercent));
      // 规则收紧后累计已超限时，允许逐步补充正常答案降低比例；
      // 但任何会新增“不了解”答案的提交仍必须被拒绝。
      if (violation && Number(calculation.unknownCount || 0) > Number(previous.unknownCount || 0)) {
        return violation;
      }
    }
  }
  return null;
}

function calculateSelectedTemplateStats(templates, selectedTemplateIds, answers,
  snapshotVersion = UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION) {
  const selected = new Set(selectedTemplateIds);
  let unknownCount = 0;
  let unknownEligibleCount = 0;
  for (const template of templates || []) {
    if (!selected.has(safeString(template.templateId || template.template_id))) continue;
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

async function enforceScorerTotalUnknownRatios(connection, options) {
  const {
    activityId, orgId, excludeRecordId, questions, answers,
    unknownRatioPolicies, ruleId, scorerSubjectKey
  } = options;
  const totalPolicies = unknownRatioPolicies.filter(policy => policy.scopeType === 'scorer_total');
  if (!totalPolicies.length) return null;

  const currentAnswers = new Map((answers || []).map(answer => [
    Number(answer.questionIndex),
    { score: toNumber(answer.score, 0), isUnknown: answer.isUnknown === true }
  ]));
  const questionFacts = questions.map(question => ({
    templateId: question.templateId,
    questions: [{
      globalQuestionIndex: question.globalQuestionIndex,
      weight: question.questionWeight,
      allowUnknown: question.allowUnknown === true
    }]
  }));
  const policyPlans = totalPolicies.map(policy => {
    const selectedTemplateIds = unknownRatioPolicyModel.uniqueTextList(policy.templateIds);
    return {
      policy,
      selectedTemplateIds,
      currentStats: calculateSelectedTemplateStats(questionFacts, selectedTemplateIds, currentAnswers)
    };
  });
  // 全为普通分数时不可能增加不了解题数，直接放行。此前为每次修改都扫描
  // 同规则全部历史答案，大数据量下会让不会增加不了解的正常修改也超时。
  if (!policyPlans.some(item => item.currentStats.unknownCount > 0)) return null;

  await connection.query(
    'SELECT id FROM rate_target_rules WHERE id = ? AND org_id = ? FOR UPDATE',
    [ruleId, orgId]
  );
  const planStats = policyPlans.map(plan => ({
    ...plan,
    previousCount: 0,
    previousEligible: 0,
    previousRecordCount: 0
  }));
  // 只读计算所需的四列并按小批次遍历，既保留历史快照中的模板内容，也避免
  // 一次读取上万份长快照触发 MySQL 的单条语句超时。
  let cursor = null;
  const batchSize = 256;
  while (true) {
    const records = await scoreRecordModel.getRuleCalculationBatch(
      activityId, orgId, ruleId, cursor, batchSize, { connection }
    );
    if (!records.length) break;
    const answerRows = await scoreAnswerModel.getCalculationScores(
      records.map(record => record.id),
      orgId,
      connection
    );
    const answersByRecord = new Map();
    for (const answer of answerRows) {
      if (!answersByRecord.has(answer.record_id)) answersByRecord.set(answer.record_id, new Map());
      answersByRecord.get(answer.record_id).set(Number(answer.question_index), {
        score: toNumber(answer.score, 0),
        isUnknown: answer.is_unknown === true || Number(answer.is_unknown) === 1
      });
    }
    for (const record of records) {
      if (!record.calculation_context_snapshot) continue;
      const validation = scoreCalc.validateCalculationSnapshot(record, activityId);
      if (!validation.ok) continue;
      if (safeString(validation.snapshot.scorer.subjectKey) !== safeString(scorerSubjectKey)) continue;
      const snapshotVersion = Number(validation.snapshot.version);
      const recordAnswers = answersByRecord.get(record.id) || new Map();
      for (const item of planStats) {
        if (!item.currentStats.unknownCount) continue;
        const stats = calculateSelectedTemplateStats(
          validation.snapshot.templates,
          item.selectedTemplateIds,
          recordAnswers,
          snapshotVersion
        );
        if (record.id === excludeRecordId) {
          item.previousRecordCount += stats.unknownCount;
        } else {
          item.previousCount += stats.unknownCount;
          item.previousEligible += stats.unknownEligibleCount;
        }
      }
    }
    if (records.length < batchSize) break;
    const last = records[records.length - 1];
    cursor = { submitted_at: last.submitted_at, id: last.id };
  }

  for (const plan of planStats) {
    const {policy, selectedTemplateIds, currentStats} = plan;
    if (currentStats.unknownCount === 0) continue;
    if (currentStats.unknownCount <= plan.previousRecordCount) continue;
    const totalUnknown = plan.previousCount + currentStats.unknownCount;
    const totalEligible = plan.previousEligible + currentStats.unknownEligibleCount;
    const violation = ratioViolation('scorer_total', { id: policy.policyId || '', name: '' }, {
      unknownCount: totalUnknown,
      unknownEligibleCount: totalEligible
    }, Number(policy.maxPercent));
    if (violation) return {
      ...violation,
      policyId: safeString(policy.policyId || policy.id),
      selectedTemplateIds
    };
  }
  return null;
}

async function enforceActivityTotalUnknownRatios(connection, options) {
  const {
    activityId, orgId, excludeRecordId, questions, answers,
    unknownRatioPolicies, scorerSubjectKey
  } = options;
  const policies = (Array.isArray(unknownRatioPolicies) ? unknownRatioPolicies : [])
    .filter(policy => safeString(policy && policy.scopeType) === 'scorer_activity_total');
  if (!policies.length) return null;

  const currentStats = unknownRatioActivity.calculateCurrentStats(questions, answers);
  // 不新增“不了解”的提交不会让单个评分人的跨规则累计变高。
  if (!currentStats.unknownCount) return null;

  // 活动级限制与规则配置共用同一活动锁，避免保存上限时并发提交仍按旧上限放行。
  await connection.query(
    'SELECT id FROM score_activities WHERE id = ? AND org_id = ? FOR SHARE',
    [activityId, orgId]
  );
  let previousCount = 0;
  let previousEligible = 0;
  let previousRecordCount = 0;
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
    const answersByRecord = new Map();
    for (const answer of answerRows) {
      if (!answersByRecord.has(answer.record_id)) answersByRecord.set(answer.record_id, new Map());
      answersByRecord.get(answer.record_id).set(Number(answer.question_index), {
        score: toNumber(answer.score, 0),
        isUnknown: answer.is_unknown === true || Number(answer.is_unknown) === 1
      });
    }
    for (const record of records) {
      if (!record.calculation_context_snapshot) continue;
      const validation = scoreCalc.validateCalculationSnapshot(record, activityId);
      if (!validation.ok) continue;
      if (safeString(validation.snapshot.scorer.subjectKey) !== safeString(scorerSubjectKey)) continue;
      const snapshotVersion = Number(validation.snapshot.version);
      const templateIds = (validation.snapshot.templates || [])
        .map(template => safeString(template.templateId))
        .filter(Boolean);
      const stats = calculateSelectedTemplateStats(
        validation.snapshot.templates,
        templateIds,
        answersByRecord.get(record.id) || new Map(),
        snapshotVersion
      );
      if (record.id === excludeRecordId) {
        previousRecordCount += stats.unknownCount;
      } else {
        previousCount += stats.unknownCount;
        previousEligible += stats.unknownEligibleCount;
      }
    }
    if (records.length < batchSize) break;
    const last = records[records.length - 1];
    cursor = { submitted_at: last.submitted_at, id: last.id };
  }

  const violation = unknownRatioActivity.evaluateActivityTotalLimits({
    current: currentStats,
    previous: {
      unknownCount: previousCount,
      unknownEligibleCount: previousEligible,
      excludedUnknownCount: previousRecordCount
    },
    policies
  });
  return violation
    ? { status: 'unknown_ratio_exceeded', ...violation, message: scoringExtension.unknownRatio.messages.exceeded }
    : null;
}

async function updateExistingScoreRecord(options) {
  const {
    req, res, record, activity, orgId, scorerRecord, targetRecord,
    scorerSubjectKey, targetSubjectKey, answers, templateConfigSignature
  } = options;
  const currentAnswers = await scoreAnswerModel.getByRecordId(record.id);
  const templateBundle = buildHistoricalTemplateBundle(record, currentAnswers, activity.id);
  if (templateBundle.degraded) {
    return respondScoringResponse(res, {
      status: 'score_revision_unavailable',
      readOnly: true,
      message: localeCopy.historicalRevisionUnavailable
    });
  }
  if (templateConfigSignature !== safeString(record.template_config_signature)) {
    return respondScoringResponse(res, { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
  }
  const expectedRecordId = safeString(req.body.existingRecordId) || safeString(record.id);
  if (expectedRecordId !== safeString(record.id)) {
    return respondScoringResponse(res, { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
  }

  const { withTransaction } = require('../../../config/db');
  const dedup = require('../../../utils/requestDeduplication');
  const nowUtc = nowMysqlUtc();
  const clientRequestId = safeString(req.body.clientRequestId);
  const stableScoreResourceId = dedup.stableResourceId('submit_score', [
    orgId, activity.id, scorerSubjectKey, targetSubjectKey
  ]);
  let response = null;

  await withTransaction(async (conn) => {
    const lockedActivity = await scoringLocation.requireSubmissionActivity(conn,req,orgId,activity.id);
    // 已提交答案沿用原修改规则；仍复核活动可见性、目标有效性、定位与当前更新权限。
    if (targets.isObject(targetRecord) && !await targets.resolveTarget(orgId,lockedActivity,targetRecord.objectId || targetRecord.id,conn)) throw Object.assign(new Error('scoring_object_unavailable'),{code:'scoring_object_unavailable'});
    await participationAuthorization.checkTarget(req, conn, orgId, targetRecord, 'update');
    const claim = await dedup.claim(conn, {
      orgId,
      actorKey: 'score-subject:' + scorerSubjectKey,
      operationType: 'submit_score',
      clientRequestId,
      resourceId: stableScoreResourceId
    });
    if (!claim.claimed) {
      response = claim.response || { status: 'success', recordId: record.id, idempotent: true };
      return;
    }

    await unifiedIdentityModel.lockActiveBusinessSubjects(conn, [scorerRecord, targetRecord].filter(item => !targets.isObject(item)).map((item) => ({
      personId: safeString(item.person_id),
      legacyHrId: safeString(item.legacy_hr_id || item.id),
      organizationId: orgId,
      assignmentId: safeString(item.assignment_id)
    })));
    await conn.query(
      'SELECT id FROM score_activities WHERE id = ? AND org_id = ? FOR SHARE',
      [activity.id, orgId]
    );
    const lockedActivityPolicy = await activityUnknownRatioPolicyModel.getByActivity(
      orgId,
      activity.id,
      { connection: conn }
    );
    const revisionPolicies = withActivityUnknownRatioPolicy(
      Array.isArray(templateBundle.unknownRatioPolicies) ? templateBundle.unknownRatioPolicies : [],
      lockedActivityPolicy
    );
    const validation = validateSubmittedAnswers(answers, templateBundle.questions, revisionPolicies);
    if (!validation.ok) {
      response = validation;
      return;
    }

    const [lockedRows] = await conn.query(
      `SELECT * FROM score_records
        WHERE id = ? AND org_id = ?
          AND activity_id = ?
        FOR UPDATE`,
      [record.id, orgId, activity.id]
    );
    const lockedRecord = lockedRows[0] || null;
    const lockedRevision = Math.max(1, Number(lockedRecord && lockedRecord.revision_number || 1));
    // 评分人本人重新打开评分表修改是正常路径：页面上的 existingRecordRevision 天然可能
    // 过期（保存过一次、从缓存页面回来、或记录由更早的会话写入），旧实现拿它跟服务端版本
    // 比对，于是“每次提交都提示该评分已在其他位置更新”。不丢写由 FOR UPDATE 加下面
    // `WHERE revision_number = lockedRevision` 的条件更新保证，所以只保留“记录不存在”
    // 这一种真冲突。
    if (!lockedRecord) {
      response = { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict };
      await dedup.complete(conn, { ...claim, orgId, actorKey: 'score-subject:' + scorerSubjectKey,
        operationType: 'submit_score', resourceId: stableScoreResourceId }, response);
      return;
    }

    const aggregateRatioViolation = await enforceAggregateUnknownRatios(conn, {
      activityId: activity.id,
      orgId,
      scorerSubjectKey,
      scorerCategoryKey: safeString(scorerRecord.department_id)
        + '::' + safeString(scorerRecord.identity_id),
      excludeRecordId: record.id,
      questions: templateBundle.questions,
      answers: validation.answers,
      ...(Array.isArray(revisionPolicies) ? {
        unknownRatioPolicies: revisionPolicies,
        ruleId: record.rule_id
      } : {})
    });
    if (aggregateRatioViolation) {
      response = aggregateRatioViolation;
      await dedup.complete(conn, {
        ...claim,
        orgId,
        actorKey: 'score-subject:' + scorerSubjectKey,
        operationType: 'submit_score',
        resourceId: stableScoreResourceId
      }, response);
      return;
    }

    const nextRevision = lockedRevision + 1;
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
    for (const answer of validation.answers) {
      await conn.query(
        `INSERT INTO score_answers
           (id, record_id, question_index, score, is_unknown, org_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [generateId(), record.id, answer.questionIndex, answer.score, answer.isUnknown ? 1 : 0, orgId]
      );
    }
    response = {
      status: 'success',
      recordId: record.id,
      updated: true,
      revisionNumber: nextRevision,
      message: localeCopy.scoreUpdated
    };
    await dedup.complete(conn, { ...claim, orgId, actorKey: 'score-subject:' + scorerSubjectKey,
      operationType: 'submit_score', resourceId: stableScoreResourceId }, response);
  });

  await invalidateScoreResultCaches(activity.id, orgId);
  return respondScoringResponse(res, response);
}

router.post('/submitScoreRecord', async (req, res) => {
  try {
    const targetId = safeString(req.body.targetId);
    const activityId = safeString(req.body.activityId);
    const templateConfigSignature = safeString(req.body.templateConfigSignature);
    const answers = Array.isArray(req.body.answers) ? req.body.answers : [];

    if (!getAuthenticatedContext(req)) {
      return respondScoringResponse(res, { status: 'auth_failed', message: localeCopy.copy_0ee2356002 });
    }
    if (!targetId || !activityId || !templateConfigSignature || !answers.length) {
      return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_ba0ae586e3 });
    }

    const activity = await scoreActivityModel.selectedForRequest(req);
    if (!activity) {
      return respondScoringResponse(res, { status: 'missing_activity', message: localeCopy.copy_4f0d449737 });
    }

    const actorResult = await resolveCurrentActor(req);
    if (!actorResult.ok || actorResult.actor.type !== 'user') {
      return respondScoringResponse(res, { status: actorResult.status || 'forbidden', message: actorResult.message || localeCopy.copy_4e84385ce1 });
    }
    const orgId = await getCurrentOrgId();
    const granularity = participantService.normalizeGranularity();
    const [scorerRecord, targetRecord, lookups] = await Promise.all([
      participantService.resolveActorParticipant(orgId, actorResult.actor, granularity),
      targets.resolveTarget(orgId, activity, targetId),
      fetchOrgLookups()
    ]);

    if (!scorerRecord) return respondScoringResponse(res, { status: 'invalid_scorer', message: localeCopy.copy_c20c4aad74 });
    if (!targetRecord) return respondScoringResponse(res, { status: 'target_not_found', message: localeCopy.copy_245da65c1c });

    const scorer = normalizeHrPerson(scorerRecord, lookups);
    const targetPerson = normalizeHrPerson(targetRecord, lookups);
    const scorerSubjectKey = participantService.participantSubjectKey(scorerRecord, granularity);
    const targetSubjectKey = participantService.participantSubjectKey(targetRecord, granularity);
    // 必须与事务内的判定用同一口径（岗位键），否则前置查询可能查不到已存在记录，
    // 于是流程落到“新建”分支、再在事务里撞到同一对记录报“已在其他位置更新”。
    const activityWindowState = await getActivityWindowState(activity);
    if (activityWindowState === 'activity_ended') {
      return respondScoringResponse(res, { status: activityWindowState, message: localeCopy.copy_725b89a6cd });
    }
    const existingRecords = await scoreRecordModel.getByParticipantPair(scorerRecord, targetRecord, activityId);
    if (existingRecords.length) {
      return await updateExistingScoreRecord({
        req,
        res,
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
      return respondScoringResponse(res, { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
    }

    // 首次评分遵循活动开放状态；已有评分由上面的并发安全覆盖链路处理。
    if (activity.is_paused) {
      return respondScoringResponse(res, { status: 'activity_paused', message: localeCopy.copy_d643c74b0e });
    }
    if (activityWindowState !== 'open') {
      return respondScoringResponse(res, {
        status: activityWindowState,
        message: activityWindowState === 'activity_not_started'
          ? localeCopy.copy_2c6c18b79b
          : localeCopy.copy_725b89a6cd
      });
    }
    const scorerKey = makeOrgRuleKey(scorer.departmentId, scorer.identityId);

    const rule = await rateRuleModel.getForScorer(activityId, scorerRecord);
    if (!rule || !rule.is_active || !rateRuleModel.matchesScorer(rule,scorerRecord)) {
      return respondScoringResponse(res, { status: 'missing_rule', message: localeCopy.copy_50b40b1390 });
    }

    const [ruleFull, activityUnknownRatioPolicy] = await Promise.all([
      loadRuleFull(rule),
      activityUnknownRatioPolicyModel.getByActivity(orgId, activityId)
    ]);

    // Validate target is in scope — check only the target person, not all HR
    const matchedClause = ruleFull.clauses.find(clause =>
      clause.templateConfigs.length > 0 && matchesClauseTarget(clause, scorer, targetPerson));
    if (!matchedClause) {
      return respondScoringResponse(res, { status: 'target_not_allowed', message: localeCopy.copy_89c48c7311 });
    }
    if (!rule.allow_self_assessment && participantService.isSameNaturalPerson(scorerRecord, targetRecord)) {
      return respondScoringResponse(res, { status: 'target_not_allowed', message: localeCopy.copy_c3cf0a1624 });
    }
    // Build question bundle from templates (parallel)
    const questionBundle = [];
    const templatesById = new Map();

    const submittedUnknownRatioPolicies = policiesForClause(
      ruleFull,
      matchedClause,
      activityUnknownRatioPolicy
    );
    const templateResults = await Promise.all(
      matchedClause.templateConfigs.map(config => Promise.all([
        scoreTemplateModel.getById(config.templateId, orgId),
        scoreQuestionModel.getByTemplateId(config.templateId)
      ]))
    );

    for (let ti = 0; ti < matchedClause.templateConfigs.length; ti++) {
      const config = matchedClause.templateConfigs[ti];
      const [templateDoc, questions] = templateResults[ti];

      if (!templateDoc || !questions.length) {
        return respondScoringResponse(res, { status: 'missing_template', message: localeCopy.copy_c0797ed4eb });
      }

      const templateUnknownRatioRules = ratioRulesForTemplate(submittedUnknownRatioPolicies, config.templateId);
      templatesById.set(config.templateId, { ...templateDoc, questions });

      questions.forEach((q, qi) => {
        questionBundle.push({
          templateId: templateDoc.id, templateSortOrder: config.sortOrder,
          templateName: templateDoc.name,
          templateUnknownRatioRules,
          questionIndex: qi + 1, globalQuestionIndex: questionBundle.length + 1, question: q.question,
          questionWeight: toNumber(q.weight, 1),
          allowUnknown: Number(q.allow_unknown || 0) === 1,
          scoreLabel: q.score_label,
          minValue: toNumber(q.min_value, 0), startValue: toNumber(q.start_value, 0),
          maxValue: toNumber(q.max_value, 0), stepValue: toNumber(q.step_value, 0.5),
          scoreOptions: scoreOptionsTool.storedScoreOptions(q.score_options_json)
        });
      });
    }

    // Verify signature
    if (buildTemplateConfigSignature(matchedClause.templateConfigs, templatesById) !== safeString(templateConfigSignature)) {
      return respondScoringResponse(res, { status: 'template_mismatch', message: localeCopy.copy_c0797ed4eb });
    }

    questionBundle.sort((a, b) => {
      if (a.templateSortOrder !== b.templateSortOrder) return a.templateSortOrder - b.templateSortOrder;
      return a.questionIndex - b.questionIndex;
    });
    questionBundle.forEach((question, index) => {
      question.globalQuestionIndex = index + 1;
    });

    // 固化提交时该评分人、该规则分支下的完整目标集合；后续调岗或离任不得重写完成性语义。
    const participantRecordsAtSubmission = await targets.listTargets(orgId, activity);
    const requiredTargetRecords = participantRecordsAtSubmission.filter((record) => {
      if (record.isAvailable === false) return false;
      const candidate = normalizeHrPerson(record, lookups);
      if (!matchesClauseTarget(matchedClause, scorer, candidate)) return false;
      return Number(rule.allow_self_assessment) === 1
        || !participantService.isSameNaturalPerson(scorerRecord, record);
    });

    const answerValidation = validateSubmittedAnswers(answers, questionBundle, submittedUnknownRatioPolicies);
    if (!answerValidation.ok) return respondScoringResponse(res, answerValidation);
    const normalizedAnswers = answerValidation.answers;

    // Save record — update existing or create new, then insert answers — all in a transaction
    const { withTransaction } = require('../../../config/db');
    const nowUtc = nowMysqlUtc();
    const calculationContextSnapshot = buildCalculationContextSnapshot({
      activityId,
      granularity,
      capturedAt: nowUtc,
      rule,
      clause: matchedClause,
      templatesById,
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
      const lockedActivity = await scoringLocation.requireSubmissionActivity(conn,req,orgId,activity.id);
      if (lockedActivity.is_paused || await getActivityWindowState(lockedActivity) !== 'open') throw Object.assign(new Error('scoring_activity_unavailable'),{code:'scoring_activity_unavailable'});
      if (targets.isObject(targetRecord) && !await targets.resolveTarget(orgId,lockedActivity,targetId,conn)) throw Object.assign(new Error('scoring_object_unavailable'),{code:'scoring_object_unavailable'});
      if (!await scoreQuestionModel.matchesLockedTemplates(conn, orgId, templatesById)) {
        concurrentSubmissionResponse = { status: 'template_mismatch', message: localeCopy.copy_c0797ed4eb };
        return;
      }
      const [currentRules] = await conn.query('SELECT * FROM rate_target_rules WHERE id=? AND org_id=? FOR UPDATE',[rule.id,orgId]);
      if (!currentRules[0]?.is_active || !rateRuleModel.matchesScorer(currentRules[0],scorerRecord)) throw Object.assign(new Error('scoring_rule_conflict'),{code:'scoring_rule_conflict'});
      const freshRule = await loadRuleFull(currentRules[0]);
      if (JSON.stringify(freshRule.clauses) !== JSON.stringify(ruleFull.clauses)) throw Object.assign(new Error('scoring_rule_conflict'),{code:'scoring_rule_conflict'});
      await conn.query(
        'SELECT id FROM score_activities WHERE id = ? AND org_id = ? FOR SHARE',
        [activityId, orgId]
      );
      const lockedActivityPolicy = await activityUnknownRatioPolicyModel.getByActivity(
        orgId,
        activityId,
        { connection: conn }
      );
      if (activityUnknownRatioPolicyStamp(lockedActivityPolicy)
        !== activityUnknownRatioPolicyStamp(activityUnknownRatioPolicy)) {
        throw Object.assign(new Error('scoring_rule_conflict'), { code: 'scoring_rule_conflict' });
      }
      await participationAuthorization.checkTarget(req, conn, orgId, targetRecord, 'create');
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
      if (!claim.claimed) {
        duplicateResponse = claim.response || { status: 'success', recordId: claim.resourceId, idempotent: true };
        resultRecordId = duplicateResponse.recordId || claim.resourceId;
        return;
      }

      await unifiedIdentityModel.lockActiveBusinessSubjects(conn, [scorerRecord, targetRecord].filter(item => !targets.isObject(item)).map((record) => ({
        personId: safeString(record.person_id),
        legacyHrId: safeString(record.legacy_hr_id || record.id),
        organizationId: orgId,
        assignmentId: safeString(record.assignment_id)
      })));

      const [existingRecords] = await conn.query(
        `SELECT id, submitted_at, template_config_signature
           FROM score_records
          WHERE org_id = ? AND activity_id = ?
            AND scorer_subject_key = ? AND target_subject_key = ?
          FOR UPDATE`,
        [orgId, activityId, scorerSubjectKey, targetSubjectKey]
      );
      if (existingRecords.length) {
        // 前置读取为空、加锁后才出现记录，属于首次提交竞态。必须先重读已提交的
        // 题目与岗位依据，不能用本请求的新快照覆盖另一请求已经固化的历史。
        // 正常再次打开保存仍由上方 updateExistingScoreRecord 处理。
        concurrentSubmissionResponse = { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict };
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
        scorerCategoryKey: safeString(scorer.departmentId) + '::' + safeString(scorer.identityId),
        excludeRecordId: '',
        questions: questionBundle,
        answers: normalizedAnswers,
        unknownRatioPolicies: submittedUnknownRatioPolicies,
        ruleId: rule.id
      });
      if (aggregateRatioViolation) {
        concurrentSubmissionResponse = aggregateRatioViolation;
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

      // Insert answers
      for (const answer of normalizedAnswers) {
        await conn.query(
          `INSERT INTO score_answers
             (id, record_id, question_index, score, is_unknown, org_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [generateId(), recordId, answer.questionIndex, answer.score, answer.isUnknown ? 1 : 0, orgId]
        );
      }

      resultRecordId = recordId;
      await dedup.complete(conn, {
        ...claim,
        resourceId: stableScoreResourceId,
        orgId,
        actorKey: 'score-subject:' + scorerSubjectKey,
        operationType: 'submit_score'
      }, { status: 'success', recordId });
    });

    if (concurrentSubmissionResponse) return respondScoringResponse(res, concurrentSubmissionResponse);

    // Invalidate publication score cache so next viewer sees fresh results
    await invalidateScoreResultCaches(activityId, orgId);

    respondScoringResponse(res, duplicateResponse || { status: 'success', recordId: resultRecordId });
  } catch (e) {
    if (['scoring_rule_conflict','scoring_activity_unavailable','scoring_object_unavailable'].includes(e.code)) return respondScoringResponse(res,{status:e.code});
    if (e.code && e.code.startsWith('scoring_location_')) return respondScoringResponse(res,{status:e.code});
    if (e.code === 'authorization_forbidden') return respondScoringResponse(res, { status: 'forbidden', message: require('../../../locales/zh-CN/generated/modules/scoring/routes/results').copy_f048be09ae });
    if (e && e.code === 'INVALID_CLIENT_REQUEST_ID') {
      return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_534935765f });
    }
    if (e && e.code === 'ER_DUP_ENTRY') {
      return respondScoringResponse(res, { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
    }
    if (e && e.code === 'SCORE_REVISION_CONFLICT') {
      return respondScoringResponse(res, { status: 'score_revision_conflict', message: localeCopy.scoreRevisionConflict });
    }
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) || localeCopy.copy_fee6d129e3 });
  }
});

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

    const activity = await scoreActivityModel.getById(activityId);
    if (!activity) return respondScoringResponse(res, { status: 'activity_not_found', message: localeCopy.copy_83aacffc9f });
    const orgId = await getCurrentOrgId();
    const granularity = participantService.normalizeGranularity();
    const [allMembers, allRules, allRecords, lookups] = await Promise.all([
      participantService.listParticipants(orgId, granularity),
      rateRuleModel.getByActivity(activityId),
      scoreRecordModel.getByActivity(activityId),
      fetchOrgLookups()
    ]);

    const members = allMembers.map(m => normalizeHrPerson(m, lookups));

    // Load rule clauses and configs in batch
    const ruleIds = allRules.map(r => r.id);
    const allClauses = await rateRuleClauseModel.getByRuleIds(ruleIds);
    const clauseIds = allClauses.map(c => c.id);
    const allConfigs = clauseIds.length ? await clauseTemplateConfigModel.getByClauseIds(clauseIds) : [];

    const configsByClause = new Map();
    allConfigs.forEach(c => {
      if (!configsByClause.has(c.clause_id)) configsByClause.set(c.clause_id, []);
      configsByClause.get(c.clause_id).push(c);
    });

    const rulesData = allRules.map(rule => {
      const clauses = allClauses.filter(c => c.rule_id === rule.id);
      return {
        ...rule,
        allowSelfAssessment: Boolean(rule.allow_self_assessment),
        scorerKey: makeOrgRuleKey(rule.scorer_department_id, rule.scorer_identity_id),
        clauses: clauses.map(c => ({
          scopeType: safeString(c.scope_type),
          natureIds: natureCondition.normalize(c.nature_ids),
          targetIdentityId: safeString(c.target_identity_id),
          templateConfigs: (configsByClause.get(c.id) || []).map(tc => ({
            templateId: tc.template_id, weight: Number(tc.weight), sortOrder: Number(tc.sort_order)
          }))
        }))
      };
    })

    // Build task rows
    const membersByRuleKey = new Map();
    members.forEach(m => {
      const key = makeOrgRuleKey(m.departmentId, m.identityId);
      if (!key) return;
      if (!membersByRuleKey.has(key)) membersByRuleKey.set(key, []);
      membersByRuleKey.get(key).push(m);
    });

    const scorerMap = new Map();
    rulesData.forEach(rule => {
      const scorers = (membersByRuleKey.get(rule.scorerKey) || []).filter(member => natureCondition.matches(rule.nature_ids, member));
      (rule.clauses || []).forEach(clause => {
        if (!clause.templateConfigs || !clause.templateConfigs.length) return;
        scorers.forEach(sc => {
          const sk = safeString(sc.id);
          if (!sk) return;
          if (!scorerMap.has(sk)) {
            scorerMap.set(sk, {
              scorerKey: sk, scorerId: sc.id, scorerName: sc.name, scorerStudentId: sc.studentId,
              personId: sc.personId, assignmentId: sc.assignmentId, assignmentKind: sc.assignmentKind,
              departmentId: sc.departmentId, identityId: sc.identityId, workGroupId: sc.workGroupId,
              department: sc.department, identity: sc.identity, workGroup: sc.workGroup,
              expectedTargets: new Map(), submittedTargetIds: new Set()
            });
          }
          const sr = scorerMap.get(sk);
          members.forEach(target => {
            if (!natureCondition.matches(clause.natureIds, target)) return;
            let match = false;
            if (clause.scopeType === 'same_department_identity') match = target.departmentId === sc.departmentId && target.identityId === clause.targetIdentityId;
            else if (clause.scopeType === 'same_department_all') match = target.departmentId === sc.departmentId;
            else if (clause.scopeType === 'same_work_group_identity') match = target.departmentId === sc.departmentId && target.workGroupId === sc.workGroupId && target.identityId === clause.targetIdentityId;
            else if (clause.scopeType === 'same_work_group_all') match = target.departmentId === sc.departmentId && target.workGroupId === sc.workGroupId;
            else if (clause.scopeType === 'identity_only') match = target.identityId === clause.targetIdentityId;
            else if (clause.scopeType === 'all_people') match = true;
            if (match && (rule.allowSelfAssessment || !participantService.isSameNaturalPerson(sc, target))) {
              sr.expectedTargets.set(target.id, target);
            }
          });
        });
      });
    });

    const resolveRecordParticipantId = typeof participantService.createRecordParticipantResolver === 'function'
      ? participantService.createRecordParticipantResolver(members)
      : (record, side) => participantService.participantRecordId(record, side, granularity);

    // Mark submitted
    allRecords.forEach(record => {
      const sk = resolveRecordParticipantId(record, 'scorer');
      const targetParticipantId = resolveRecordParticipantId(record, 'target');
      const sr = scorerMap.get(sk);
      if (sr && sr.expectedTargets.has(targetParticipantId)) {
        sr.submittedTargetIds.add(targetParticipantId);
      }
    });

    let rows = Array.from(scorerMap.values()).filter(row => !access || access.task(row))
      .map(item => {
        const expectedCount = item.expectedTargets.size;
        const submittedCount = Array.from(item.submittedTargetIds)
          .filter(tid => item.expectedTargets.has(tid)).length;
        return {
          scorerKey: item.scorerKey, scorerId: item.scorerId, scorerName: item.scorerName,
          scorerStudentId: item.scorerStudentId, department: item.department,
          personId: item.personId, assignmentId: item.assignmentId, assignmentKind: item.assignmentKind,
          departmentId: item.departmentId, identityId: item.identityId, workGroupId: item.workGroupId,
          identity: item.identity, workGroup: item.workGroup,
          expectedCount, submittedCount, pendingCount: Math.max(expectedCount - submittedCount, 0),
          completionRate: expectedCount ? Number(((submittedCount / expectedCount) * 100).toFixed(2)) : 100
        };
      })
      .filter(item => {
        if (scorerKey) return item.scorerKey === scorerKey;
        return item.pendingCount > 0;
      });
    const scorerPresentation = participantService.decorateAssignmentDisambiguation(rows);
    rows = scorerPresentation.rows;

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
    if (wgFilter && wgFilter !== '全部' && wgFilter !== '全部职能组' && wgFilter !== '全部工作分工') {
      rows = rows.filter(r => r.workGroup === wgFilter);
    }
    if (keyword) {
      rows = rows.filter(r =>
        [r.scorerName, r.department, r.identity, r.workGroup]
          .join(' ').toLowerCase().includes(keyword)
      );
    }

    rows.sort((a, b) => {
      if (a.pendingCount !== b.pendingCount) return b.pendingCount - a.pendingCount;
      return String(a.scorerName).localeCompare(String(b.scorerName), 'zh-CN');
    });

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
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) || localeCopy.copy_36a1730e53 });
  }
}));

// ──────────────────── exportScorerTaskStatus ────────────────────

const { buildWorkbookBuffer } = require('../../../utils/excelFile');

function buildExportCsv(headers, rows) {
  headers = publicScoringHeaders(headers);
  let escapeCsv = function (v) { let t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  let csvText = '﻿' + headers.map(function (h) { return escapeCsv(h.label); }).join(',') + '\r\n' +
    rows.map(function (r) { return headers.map(function (h) { return escapeCsv(r[h.key]); }).join(','); }).join('\r\n');
  return Buffer.from(csvText, 'utf-8').toString('base64');
}

async function buildExportXlsx(sheetName, headers, rows) {
  headers = publicScoringHeaders(headers);
  let headerLabels = headers.map(function (h) { return h.label; });
  let dataRows = rows.map(function (row) { return headers.map(function (h) { return row[h.key]; }); });
  const buffer = await buildWorkbookBuffer(sheetName, [headerLabels].concat(dataRows));
  return buffer.toString('base64');
}

function buildTaskExportReport(activityName, reportType, rows) {
  if (reportType === 'detail') {
    return {
      fileName: activityName + localeCopy.copy_6edf0fb992,
      sheetName: scoringCopy.exportUnfinishedDetail,
      headers: [
        { key: 'scorerName', label: localeCopy.copy_b74f5017ad },
        { key: 'scorerStudentId', label: localeCopy.copy_1a9dbccd72 },
        { key: 'department', label: localeCopy.copy_62f8e70200 },
        { key: 'identity', label: localeCopy.copy_474f638a6f },
        { key: 'workGroup', label: localeCopy.copy_be736f763d },
        { key: 'targetName', label: localeCopy.copy_e33cda7435 },
        { key: 'targetStudentId', label: localeCopy.copy_712e06f661 },
        { key: 'targetDepartment', label: localeCopy.copy_d6c72cfd3b },
        { key: 'targetIdentity', label: localeCopy.copy_e95e7b70bf },
        { key: 'targetWorkGroup', label: localeCopy.copy_5956aa0bc5 }
      ],
      rows: rows.flatMap(function (row) {
        return (row.pendingList || []).map(function (target) {
          return {
            scorerName: row.scorerName, scorerStudentId: row.scorerStudentId,
            department: row.department, identity: row.identity, workGroup: row.workGroup,
            targetName: target.targetName, targetStudentId: target.targetStudentId,
            targetDepartment: target.targetDepartment, targetIdentity: target.targetIdentity,
            targetWorkGroup: target.targetWorkGroup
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
      { key: 'scorerStudentId', label: localeCopy.copy_1a9dbccd72 },
      { key: 'department', label: localeCopy.copy_62f8e70200 },
      { key: 'identity', label: localeCopy.copy_474f638a6f },
      { key: 'workGroup', label: localeCopy.copy_be736f763d },
      { key: 'expectedCount', label: localeCopy.copy_6c33883f9b },
      { key: 'submittedCount', label: localeCopy.copy_4430825ac4 },
      { key: 'pendingCount', label: localeCopy.copy_41f72ed2a2 },
      { key: 'completionRate', label: localeCopy.copy_cc6cc6ec7f }
    ],
    rows: rows
  };
}

router.post('/exportScorerTaskStatus', require('../services/authorizedResultRead').authorizedResultRead('export', async (req, res) => {
  try {
    const access = req.scoringAccess;
    const admin = access ? null : await ensureAdmin(req);
    if (!access && !admin) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const activityId = safeString(req.body.activityId);
    const reportType = safeString(req.body.reportType) || 'summary';
    const format = safeString(req.body.format) || 'csv';
    const filters = req.body.filters || {};

    if (!activityId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_c5ed87fa11 });

    const activity = await scoreActivityModel.getById(activityId);
    if (!activity) return respondScoringResponse(res, { status: 'activity_not_found', message: localeCopy.copy_83aacffc9f });
    const orgId = await getCurrentOrgId();
    const granularity = participantService.normalizeGranularity();
    const [allMembers, allRules, allRecords, lookups] = await Promise.all([
      participantService.listParticipants(orgId, granularity),
      rateRuleModel.getByActivity(activityId),
      scoreRecordModel.getByActivity(activityId),
      fetchOrgLookups()
    ]);

    const members = allMembers.map(m => normalizeHrPerson(m, lookups));

    // Load rule clauses and configs in batch
    const ruleIds = allRules.map(r => r.id);
    const allClauses = await rateRuleClauseModel.getByRuleIds(ruleIds);
    const clauseIds = allClauses.map(c => c.id);
    const allConfigs = clauseIds.length ? await clauseTemplateConfigModel.getByClauseIds(clauseIds) : [];

    const configsByClause = new Map();
    allConfigs.forEach(c => {
      if (!configsByClause.has(c.clause_id)) configsByClause.set(c.clause_id, []);
      configsByClause.get(c.clause_id).push(c);
    });

    const rulesData = allRules.map(rule => {
      const clauses = allClauses.filter(c => c.rule_id === rule.id);
      return {
        ...rule,
        allowSelfAssessment: Boolean(rule.allow_self_assessment),
        scorerKey: makeOrgRuleKey(rule.scorer_department_id, rule.scorer_identity_id),
        clauses: clauses.map(c => ({
          scopeType: safeString(c.scope_type),
          natureIds: natureCondition.normalize(c.nature_ids),
          targetIdentityId: safeString(c.target_identity_id),
          templateConfigs: (configsByClause.get(c.id) || []).map(tc => ({
            templateId: tc.template_id, weight: Number(tc.weight), sortOrder: Number(tc.sort_order)
          }))
        }))
      };
    })

    // Build task rows
    const membersByRuleKey = new Map();
    members.forEach(m => {
      const key = makeOrgRuleKey(m.departmentId, m.identityId);
      if (!key) return;
      if (!membersByRuleKey.has(key)) membersByRuleKey.set(key, []);
      membersByRuleKey.get(key).push(m);
    });

    const scorerMap = new Map();
    rulesData.forEach(rule => {
      const scorers = (membersByRuleKey.get(rule.scorerKey) || []).filter(member => natureCondition.matches(rule.nature_ids, member));
      (rule.clauses || []).forEach(clause => {
        if (!clause.templateConfigs || !clause.templateConfigs.length) return;
        scorers.forEach(sc => {
          const sk = safeString(sc.id);
          if (!sk) return;
          if (!scorerMap.has(sk)) {
            scorerMap.set(sk, {
              scorerKey: sk, scorerId: sc.id, scorerName: sc.name, scorerStudentId: sc.studentId,
              personId: sc.personId, assignmentId: sc.assignmentId, assignmentKind: sc.assignmentKind,
              departmentId: sc.departmentId, identityId: sc.identityId, workGroupId: sc.workGroupId,
              department: sc.department, identity: sc.identity, workGroup: sc.workGroup,
              expectedTargets: new Map(), submittedTargetIds: new Set()
            });
          }
          const sr = scorerMap.get(sk);
          members.forEach(target => {
            if (!natureCondition.matches(clause.natureIds, target)) return;
            let match = false;
            if (clause.scopeType === 'same_department_identity') match = target.departmentId === sc.departmentId && target.identityId === clause.targetIdentityId;
            else if (clause.scopeType === 'same_department_all') match = target.departmentId === sc.departmentId;
            else if (clause.scopeType === 'same_work_group_identity') match = target.departmentId === sc.departmentId && target.workGroupId === sc.workGroupId && target.identityId === clause.targetIdentityId;
            else if (clause.scopeType === 'same_work_group_all') match = target.departmentId === sc.departmentId && target.workGroupId === sc.workGroupId;
            else if (clause.scopeType === 'identity_only') match = target.identityId === clause.targetIdentityId;
            else if (clause.scopeType === 'all_people') match = true;
            if (match && (rule.allowSelfAssessment || !participantService.isSameNaturalPerson(sc, target))) {
              sr.expectedTargets.set(target.id, target);
            }
          });
        });
      });
    });

    const resolveRecordParticipantId = typeof participantService.createRecordParticipantResolver === 'function'
      ? participantService.createRecordParticipantResolver(members)
      : (record, side) => participantService.participantRecordId(record, side, granularity);
    allRecords.forEach(record => {
      const sk = resolveRecordParticipantId(record, 'scorer');
      const targetParticipantId = resolveRecordParticipantId(record, 'target');
      const sr = scorerMap.get(sk);
      if (sr && sr.expectedTargets.has(targetParticipantId)) {
        sr.submittedTargetIds.add(targetParticipantId);
      }
    });

    let rows = Array.from(scorerMap.values()).filter(row => !access || access.task(row))
      .map(item => {
        const expectedCount = item.expectedTargets.size;
        const submittedCount = Array.from(item.submittedTargetIds)
          .filter(tid => item.expectedTargets.has(tid)).length;
        const pendingList = Array.from(item.expectedTargets.values())
          .filter(target => !item.submittedTargetIds.has(target.id))
          .map(target => ({
            targetId: target.id, targetName: target.name, targetStudentId: target.studentId,
            targetDepartment: target.department, targetIdentity: target.identity,
            targetWorkGroup: target.workGroup
          }));
        return {
          scorerKey: item.scorerKey, scorerId: item.scorerId, scorerName: item.scorerName,
          scorerStudentId: item.scorerStudentId, department: item.department,
          personId: item.personId, assignmentId: item.assignmentId, assignmentKind: item.assignmentKind,
          departmentId: item.departmentId, identityId: item.identityId, workGroupId: item.workGroupId,
          identity: item.identity, workGroup: item.workGroup,
          expectedCount, submittedCount, pendingCount: Math.max(expectedCount - submittedCount, 0),
          completionRate: expectedCount ? Number(((submittedCount / expectedCount) * 100).toFixed(2)) : 100,
          pendingList
        };
      })
      .filter(item => item.pendingCount > 0);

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

    rows.sort((a, b) => {
      if (a.pendingCount !== b.pendingCount) return b.pendingCount - a.pendingCount;
      return String(a.scorerName).localeCompare(String(b.scorerName), 'zh-CN');
    });

    const EXPORT_MAX_ROWS = 50000;
    if (rows.length > EXPORT_MAX_ROWS) {
      return respondScoringResponse(res, {
        status: 'too_large',
        message: localeFormat(localeCopy.copy_985bc885b8, [rows.length]),
        rowCount: rows.length,
        maxAllowed: EXPORT_MAX_ROWS
      });
    }

    const activityName = safeString(activity.name) || localeCopy.copy_fc13a82b49;
    const report = buildTaskExportReport(activityName, reportType, rows);
    // All exports produce XLSX — wx.openDocument only supports Excel formats for save-to-path
    const fileContent = await buildExportXlsx(report.sheetName, report.headers, report.rows);
    const extension = 'xlsx';

    respondScoringResponse(res, { status: 'success', fileContent, fileName: report.fileName, extension });
  } catch (e) {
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
