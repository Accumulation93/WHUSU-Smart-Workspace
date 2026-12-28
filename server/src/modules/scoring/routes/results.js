const participantScope = require('../utils/participantScope');
const extensionCopy = require('../../../locales/zh-CN/scoringExtension');
const scoringTargets = require('../models/scoringTargets');
const objectPresentation = require('../services/objectPresentation');
const localeCopy = require('../../../locales/zh-CN/generated/modules/scoring/routes/results');
const scoringCopy = require('../../../locales/zh-CN/modules/scoring');
const { format: localeFormat } = require('../../../locales/runtime');
const express = require('express');
const router = express.Router();
const { safeString, toNumber, roundScore, buildOrgMap, makeOrgRuleKey } = require('../../../utils/helpers');
const { resolveRequestAdmin: ensureAdmin } = require('../../../core/services/adminRequestContext');
const activityModel = require('../models/scoreActivity');
const departmentModel = require('../../../core/models/department');
const identityModel = require('../../../core/models/identity');
const workGroupModel = require('../../../core/models/workGroup');
const systemConfigModel = require('../../../core/models/systemConfig');
const { formatListTime } = require('../../../utils/dateTime');
const templateModel = require('../models/scoreTemplate');
const questionModel = require('../models/scoreQuestion');
const rateRuleModel = require('../models/rateRule');
const rateRuleClauseModel = require('../models/rateRuleClause');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const scoreRecordModel = require('../models/scoreRecord');
const scoreAnswerModel = require('../models/scoreAnswer');
const activityUnknownRatioPolicyModel = require('../models/activityUnknownRatioPolicy');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const sharedCache = require('../utils/sharedCache');
const { buildWorkbookBuffer } = require('../../../utils/excelFile');
const { respondScoringResponse, publicScoringHeaders } = require('../utils/scoringPrivacy');
const participantService = require('../services/participants');
const natureCondition = require('../utils/natureCondition');
const { authorizedResultRead } = require('../services/authorizedResultRead');
const {
  validateCalculationSnapshot,
  validateCalculationAnswers,
  getHistoricalSnapshotFailure,
  computeActivityScoreMap,
  listScoreCalculationGroups,
  buildUnknownRatioSummaryForTargets
} = require('../utils/scoreCalc');
const { createCompletionPolicyKeyResolver } = require('../utils/calculationSnapshotSignature');
const {
  QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION,
  UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
} = require('../utils/calculationSnapshotSchema');
const scoreOptionsTool = require('../utils/scoringScoreOptions');

const DEFAULT_WORK_GROUP = '';
const RESULT_OVERVIEW_SCHEMA_VERSION = 6;
const EXPORT_MAX_ROWS = 50000; // Safety cap to prevent OOM from excessive export data
const RESULT_PAGE_SIZE = 50;
const RESULT_PAGE_SIZE_MAX = 100;

// 被跳过的历史记录：逐条跳过并报给前端，禁止再让一条坏记录导致整表打不开。
function skippedReasonText(reason) {
  const map = {
    missing_calculation_snapshot: scoringCopy.skippedReasonMissingSnapshot,
    unsupported_snapshot_version: scoringCopy.skippedReasonUnsupportedSnapshot,
    non_canonical_snapshot: scoringCopy.skippedReasonUnsupportedSnapshot,
    snapshot_activity_mismatch: scoringCopy.skippedReasonSnapshotMismatch,
    missing_scorer_snapshot: scoringCopy.skippedReasonSnapshotMismatch,
    missing_target_snapshot: scoringCopy.skippedReasonSnapshotMismatch,
    missing_rule_snapshot: scoringCopy.skippedReasonSnapshotMismatch,
    missing_clause_snapshot: scoringCopy.skippedReasonSnapshotMismatch,
    missing_required_targets_snapshot: scoringCopy.skippedReasonSnapshotMismatch,
    missing_template_snapshot: scoringCopy.skippedReasonSnapshotMismatch,
    invalid_template_snapshot: scoringCopy.skippedReasonSnapshotMismatch,
    snapshot_signature_version_mismatch: scoringCopy.skippedReasonSignature,
    template_signature_mismatch: scoringCopy.skippedReasonSignature,
    calculation_policy_signature_mismatch: scoringCopy.skippedReasonSignature,
    answer_count_mismatch: scoringCopy.skippedReasonAnswerMismatch,
    answer_snapshot_mismatch: scoringCopy.skippedReasonAnswerMismatch,
    required_targets_incomplete: scoringCopy.skippedReasonIncomplete,
    self_assessment_snapshot_violation: scoringCopy.skippedReasonSelfAssessment,
    invalid_question_weight: scoringCopy.skippedReasonSignature,
    invalid_unknown_ratio_limit: scoringCopy.skippedReasonSignature,
    unknown_ratio_exceeded: scoringCopy.skippedReasonIncomplete
  };
  return map[safeString(reason)] || scoringCopy.skippedReasonUnknown;
}

function buildSkippedRecordsReport(diagnostics, nameByRecordId) {
  const source = diagnostics || {};
  const samples = (Array.isArray(source.records) ? source.records : []).slice(0, 50).map((item) => {
    const recordId = safeString(item && item.recordId);
    return {
      recordId,
      reason: safeString(item && item.reason),
      reasonText: skippedReasonText(item && item.reason),
      name: (nameByRecordId && nameByRecordId.get(recordId)) || ''
    };
  });
  return {
    count: Number(source.skippedRecords || 0),
    acceptedCount: Number(source.acceptedRecords || 0),
    totalRecords: Number(source.totalRecords || 0),
    reasons: Object.assign({}, source.reasons || {}),
    samples
  };
}

// 某人评分列表的失败判定：只有这位同学的记录全都不可用时才报错；
// 部分可用时照常列出可用的评分人。
function targetRowFailure(diagnostics) {
  if (!diagnostics || Number(diagnostics.totalRecords || 0) === 0) return null;
  if (Number(diagnostics.acceptedRecords || 0) > 0) return null;
  return getHistoricalSnapshotFailure(diagnostics);
}

function normalizePageSize(value) {
  const size = Math.floor(toNumber(value, RESULT_PAGE_SIZE));
  if (!Number.isFinite(size) || size <= 0) return RESULT_PAGE_SIZE;
  return Math.min(RESULT_PAGE_SIZE_MAX, Math.max(5, size));
}

// 服务端排序：不再把日期当分数比较（原先 Number(日期) 恒为 NaN，排序等于没排）。
function sortResultRows(rows, sortMode, scoreField) {
  const list = Array.isArray(rows) ? rows.slice() : [];
  const mode = safeString(sortMode) || 'score_desc';
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
  if (mode === 'name_asc') return list.sort(byName);
  if (mode === 'department_asc') {
    return list.sort((a, b) => String(a.department || '').localeCompare(String(b.department || ''), 'zh-CN') || byName(a, b));
  }
  if (mode === 'workGroup_asc') {
    return list.sort((a, b) => String(a.workGroup || '').localeCompare(String(b.workGroup || ''), 'zh-CN') || byName(a, b));
  }
  if (mode === 'submitted_desc') {
    return list.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
  }
  const field = safeString(scoreField) || 'finalScore';
  return list.sort((a, b) => {
    if (field === 'finalScore') {
      const aHasScore = a.hasFinalScore !== false
        && a.finalScore !== null && a.finalScore !== undefined
        && Number.isFinite(Number(a.finalScore));
      const bHasScore = b.hasFinalScore !== false
        && b.finalScore !== null && b.finalScore !== undefined
        && Number.isFinite(Number(b.finalScore));
      if (aHasScore !== bHasScore) return aHasScore ? -1 : 1;
    }
    return toNumber(b[field], 0) - toNumber(a[field], 0) || byName(a, b);
  });
}

// 统一分页：筛选与排序先做，之后才切页；响应字节按页控制，不再整表估重。
function paginateResultRows(rows, offset, pageSize, options) {
  const total = rows.length;
  const start = Math.min(Math.max(0, Math.floor(toNumber(offset, 0))), total);
  // 老客户端不带分页参数时返回全部行，保证“加分页”这件事可以分批上线而不打断现有界面。
  const size = options && options.unlimited ? Math.max(total, 1) : normalizePageSize(pageSize);
  const pageRows = rows.slice(start, start + size);
  const nextOffset = start + pageRows.length;
  return {
    rows: pageRows,
    pagination: {
      offset: start,
      nextOffset,
      total,
      hasMore: nextOffset < total,
      returnedCount: pageRows.length
    }
  };
}

function decorateAssignmentRows(rows) {
  if (typeof participantService.decorateAssignmentDisambiguation === 'function') {
    return participantService.decorateAssignmentDisambiguation(rows);
  }
  return { rows: Array.isArray(rows) ? rows : [], needsAssignmentDisambiguation: false };
}

async function buildXlsxBase64(sheetName, headers, rows) {
  const publicHeaders = publicScoringHeaders(headers);
  const headerLabels = publicHeaders.map(h => h.label);
  const dataRows = rows.map(row => publicHeaders.map(h => row[h.key]));
  const sheetData = [headerLabels, ...dataRows];
  const buffer = await buildWorkbookBuffer(sheetName, sheetData);
  return buffer.toString('base64');
}

function getLookupName(map, id) {
  const row = map && map.get(safeString(id));
  return row ? safeString(row.name) : '';
}

function getScorerUniqueKey(memberOrRecord) {
  return safeString(memberOrRecord.scorerId || memberOrRecord.id);
}

// ---------- Data loading helpers ----------

const _orgLookupsCache = new Map();
const ORG_LOOKUPS_CACHE_TTL = 60000;

// ─── Overview result cache (avoids recomputing scores on every page request) ───
// Uses MySQL-backed shared cache so all PM2 instances see the same state.
const OVERVIEW_CACHE_TTL = 30 * 60 * 1000; // 30 minutes; score writes invalidate this cache immediately

function getOverviewCacheKey(orgId, activityId, dataType, filters) {
  const dept = safeString(filters && filters.department);
  const ident = safeString(filters && filters.identity);
  const wg = safeString(filters && filters.workGroup);
  return `overview_${orgId}_${activityId}_${dataType}_${dept}_${ident}_${wg}_${JSON.stringify([safeString(filters && filters.groupName), safeString(filters && filters.sourceType)])}`;
}

async function getCachedOverview(cacheKey) {
  return sharedCache.get(cacheKey);
}

async function setCachedOverview(cacheKey, data, startedAt) {
  const remaining = OVERVIEW_CACHE_TTL - (Date.now() - startedAt);
  if (remaining <= 0) return;
  return sharedCache.set(cacheKey, data, remaining);
}

async function fetchOrgLookups(explicitOrgId) {
  const orgId = safeString(explicitOrgId) || await getCurrentOrgId();
  const now = Date.now();
  const key = await sharedCache.versionedKey('resultLookups:' + orgId, orgId);
  const cached = _orgLookupsCache.get(key);
  if (cached && (now - cached.timestamp) < ORG_LOOKUPS_CACHE_TTL) {
    return cached.value;
  }
  const [departments, identities, workGroups, templates] = await Promise.all([
    departmentModel.getAll(), identityModel.getAll(), workGroupModel.getAll(),
    templateModel.getAll(orgId)
  ]);
  const templateIds = templates.map((item) => safeString(item.id)).filter(Boolean);
  const scopedQuestions = templateIds.length
    ? await questionModel.getByTemplateIds(templateIds)
    : [];
  const templatesById = new Map();
  const questionsByTemplate = new Map();
  scopedQuestions.forEach((q) => {
    if (!questionsByTemplate.has(q.template_id)) questionsByTemplate.set(q.template_id, []);
    questionsByTemplate.get(q.template_id).push(q);
  });
  templates.forEach((t) => {
    templatesById.set(t.id, {
      id: t.id, name: safeString(t.name),
      questionCount: (questionsByTemplate.get(t.id) || []).length,
      questions: (questionsByTemplate.get(t.id) || []).map((q) => ({
        question: q.question, scoreLabel: q.score_label,
        minValue: Number(q.min_value), startValue: Number(q.start_value),
        maxValue: Number(q.max_value), stepValue: Number(q.step_value),
        scoreOptions: scoreOptionsTool.storedScoreOptions(q.score_options_json)
      }))
    });
  });
  const result = {
    departmentsById: buildOrgMap(departments),
    identitiesById: buildOrgMap(identities),
    workGroupsById: buildOrgMap(workGroups),
    templatesById
  };
  if (!key.includes(':uncached:')) {
    if (_orgLookupsCache.size >= 64) _orgLookupsCache.delete(_orgLookupsCache.keys().next().value);
    _orgLookupsCache.set(key, { value: result, timestamp: now });
  }
  return result;
}

function buildActivityNotFoundPayload(dataType) {
  return {
    status: 'activity_not_found',
    message: localeCopy.copy_83aacffc9f,
    activity: null,
    overviewRows: [],
    calculationRows: [],
    detailRows: [],
    recordRows: [],
    targetRecordRows: [],
    scorerTargetRows: [],
    recordDetail: null,
    scorerCompletionRows: [],
    completionBoards: { departments: [], identities: [], workGroups: [] },
    stats: { totalMembers: 0, scoredMembers: 0, recordCount: 0, completedMembers: 0 },
    filterOptions: { departments: [], identities: [], workGroups: [] },
    pagination: { total: 0, returnedCount: 0, nextOffset: 0, hasMore: false },
    dataType: safeString(dataType) || 'overview'
  };
}

function buildTemplateConfigSignature(templateConfigs, templatesById) {
  return (templateConfigs || [])
    .map(config => {
      const template = templatesById.get(safeString(config.templateId));
      if (!template || !Array.isArray(template.questions) || !template.questions.length) return '';
      // Use question count instead of full parameters so that score-range changes
      // (min/start/max/step) do not invalidate existing score records
      const qCount = template.questions.length;
      const method = safeString(config.calculationMethod || config.calculation_method) || 'weighted_average';
      const trimH = Number(config.trimHighCount || config.trim_high_count || 0);
      const trimL = Number(config.trimLowCount || config.trim_low_count || 0);
      return `${safeString(config.templateId)}[${qCount}|${method}|${trimH}|${trimL}]`;
    })
    .filter(Boolean)
    .join('|');
}

/**
 * Normalize a legacy (full-parameter) signature to the structure-only format.
 * Legacy format: templateId[min:start:max:step,...|method|trimH|trimL]
 * Structure format: templateId[questionCount|method|trimH|trimL]
 * Returns null if the signature cannot be parsed.
 */
function normalizeSignatureToStructure(sig) {
  if (!sig) return null;
  // Split by top-level '|' (outside brackets) to get per-template entries
  let parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < sig.length; i++) {
    if (sig[i] === '[') depth++;
    else if (sig[i] === ']') depth--;
    else if (sig[i] === '|' && depth === 0) { parts.push(sig.substring(start, i)); start = i + 1; }
  }
  parts.push(sig.substring(start));

  let normalized = parts.map(function(part) {
    let bracketIdx = part.indexOf('[');
    if (bracketIdx === -1) return part;
    let templateId = part.substring(0, bracketIdx);
    let inner = part.substring(bracketIdx + 1, part.length - 1);
    // Inner format: questionData|method|trimH|trimL
    // Split by ALL '|' — last 3 parts are method, trimH, trimL
    let innerParts = inner.split('|');
    if (innerParts.length < 4) return part;
    let methodAndTrim = innerParts.slice(-3).join('|');
    let beforeMethod = innerParts.slice(0, -3).join('|');
    let questionCount;
    if (beforeMethod.indexOf(':') !== -1) {
      // Legacy format: min:start:max:step,min:start:max:step,...
      questionCount = beforeMethod.split(',').filter(function(s) { return s.indexOf(':') !== -1; }).length;
    } else {
      // Already normalized: just a number
      questionCount = parseInt(beforeMethod, 10);
      if (isNaN(questionCount)) return part;
    }
    return templateId + '[' + questionCount + '|' + methodAndTrim + ']';
  });
  return normalized.join('|');
}
function normalizeMember(record, orgLookups) {
  if (scoringTargets.isObject(record)) return objectPresentation.project(record);
  const departmentId = safeString(record.department_id);
  const identityId = safeString(record.identity_id);
  const workGroupId = safeString(record.work_group_id);
  return {
    id: safeString(record.id),
    legacyHrId: safeString(record.legacy_hr_id || record.id),
    personId: safeString(record.person_id),
    assignmentId: safeString(record.assignment_id),
    assignmentNature: safeString(record.assignment_kind),
    assignmentLabel: participantService.buildAssignmentLabel({
      ...record,
      department: getLookupName(orgLookups.departmentsById, departmentId),
      identityCategory: getLookupName(orgLookups.identitiesById, identityId),
      workGroup: getLookupName(orgLookups.workGroupsById, workGroupId)
    }),
    name: safeString(record.name),
    studentId: safeString(record.student_id),
    departmentId, department: getLookupName(orgLookups.departmentsById, departmentId),
    identityId, identity: getLookupName(orgLookups.identitiesById, identityId),
    workGroupId, workGroup: getLookupName(orgLookups.workGroupsById, workGroupId) || DEFAULT_WORK_GROUP
  };
}

function mergeHistoricalTargets(currentMembers, targetSnapshots) {
  const merged = new Map((currentMembers || []).map((member) => [safeString(member.id), member]));
  if (!(targetSnapshots instanceof Map)) return Array.from(merged.values());
  targetSnapshots.forEach((target, targetId) => {
    const id = safeString(targetId || target && target.participantId);
    if (!id) return;
    const context = target && target.context || {};
    if (scoringTargets.isObject(target) || scoringTargets.isObject(context)) {
      merged.set(id, { ...objectPresentation.project({ ...context, objectId: id }), historicalOnly: !merged.has(id) });
      return;
    }
    if (merged.has(id)) return;
    merged.set(id, {
      id,
      legacyHrId: safeString(context.legacyHrId),
      personId: safeString(target && target.personId || context.personId),
      assignmentId: safeString(target && target.assignmentId || context.assignmentId || id),
      assignmentNature: safeString(context.assignmentNature),
      assignmentLabel: safeString(context.assignmentLabel),
      name: safeString(context.name),
      studentId: safeString(context.studentId),
      departmentId: safeString(context.departmentId),
      department: safeString(context.department),
      identityId: safeString(context.identityCategoryId),
      identity: safeString(context.identityCategory),
      workGroupId: safeString(context.workGroupId),
      workGroup: safeString(context.workGroup),
      historicalOnly: true
    });
  });
  return Array.from(merged.values());
}

function parseStoredList(value) {
  if (Array.isArray(value)) return value.slice();
  if (!value || typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function normalizeRuleClause(rawClause, orgLookups) {
  const targetIdentityId = safeString(rawClause.target_identity_id);
  return {
    ...participantScope.targetFields(rawClause),
    scopeType: safeString(rawClause.scope_type),
    natureIds: natureCondition.normalize(rawClause.nature_ids),
    objectIds: parseStoredList(rawClause.object_ids).map(safeString).filter(Boolean),
    groupNames: parseStoredList(rawClause.group_names).filter(item => typeof item === 'string').map(safeString),
    targetIdentityId,
    targetIdentity: getLookupName(orgLookups.identitiesById, targetIdentityId),
    requireAllComplete: !!rawClause.require_all_complete,
    templateConfigs: []
  };
}

async function loadRulesWithClauses(activityId, orgLookups) {
  const rulesRaw = await rateRuleModel.getByActivity(activityId);
  if (!rulesRaw.length) return [];
  const ruleIds = rulesRaw.map((r) => r.id);
  const allClauses = await rateRuleClauseModel.getByRuleIds(ruleIds);
  const clauseIds = allClauses.map((c) => c.id);
  const allConfigs = clauseIds.length ? await clauseTemplateConfigModel.getByClauseIds(clauseIds) : [];

  const configsByClause = new Map();
  allConfigs.forEach((cfg) => {
    if (!configsByClause.has(cfg.clause_id)) configsByClause.set(cfg.clause_id, []);
    configsByClause.get(cfg.clause_id).push(cfg);
  });

  return rulesRaw.map((item) => {
    const clauses = allClauses.filter((c) => c.rule_id === item.id).sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => {
        const configs = (configsByClause.get(c.id) || []).sort((a, b) => a.sort_order - b.sort_order)
          .map((cfg) => ({
            templateId: cfg.template_id, templateName: getLookupName(orgLookups.templatesById, cfg.template_id),
            weight: Number(cfg.weight), sortOrder: Number(cfg.sort_order),
            calculationMethod: safeString(cfg.calculation_method) || 'weighted_average',
            trimHighCount: Number(cfg.trim_high_count || 0),
            trimLowCount: Number(cfg.trim_low_count || 0)
          }));
        return {
          ...normalizeRuleClause(c, orgLookups), templateConfigs: configs
        };
      });
    return {
      _id: item.id, _raw: item,
      scorerKey: item.scorer_key,
      ...participantScope.scorerFields(item),
      scorerSelection: safeString(item.scorer_selection) || 'conditions',
      scorerAssignmentIds: parseStoredList(item.scorer_assignment_ids).map(safeString).filter(Boolean),
      scorerDepartmentId: item.scorer_department_id,
      scorerIdentityId: item.scorer_identity_id,
      natureIds: natureCondition.normalize(item.nature_ids),
      scorerDepartment: getLookupName(orgLookups.departmentsById, item.scorer_department_id),
      scorerIdentity: getLookupName(orgLookups.identitiesById, item.scorer_identity_id),
      allowSelfAssessment: item.allow_self_assessment !== 0,
      clauses
    };
  });
}

async function loadActiveRulesForResultCompletion(activityId, orgLookups) {
  const load = loadRulesWithClauses;
  return (await load(activityId, orgLookups))
    .filter(rule => !rule._raw || Number(rule._raw.is_active) !== 0);
}

// ---------- Matching and scoring helpers ----------

function sameDepartment(left, right) {
  return safeString(left.departmentId) && safeString(left.departmentId) === safeString(right.departmentId);
}
function sameWorkGroup(left, right) {
  return safeString(left.workGroupId) && safeString(left.workGroupId) === safeString(right.workGroupId);
}
function matchesTargetIdentity(target, clause) {
  return safeString(target.identityId) && safeString(target.identityId) === safeString(clause.targetIdentityId);
}
function matchesClauseTarget(target, scorer, clause) {
  if (scoringTargets.isObject(target)) return scoringTargets.matchesObjectClause(clause, target);
  if (['criteria','assignments'].includes(clause.scopeType)) return participantScope.matchesTarget(clause, scorer, target);
  if (!natureCondition.matches(clause.natureIds, target)) return false;
  const st = safeString(clause.scopeType);
  if (st === 'same_department_identity') return sameDepartment(target, scorer) && matchesTargetIdentity(target, clause);
  if (st === 'same_department_all') return sameDepartment(target, scorer);
  if (st === 'same_work_group_identity') return sameDepartment(target, scorer) && sameWorkGroup(target, scorer) && matchesTargetIdentity(target, clause);
  if (st === 'same_work_group_all') return sameDepartment(target, scorer) && sameWorkGroup(target, scorer);
  if (st === 'identity_only') return matchesTargetIdentity(target, clause);
  if (st === 'all_people') return true;
  return false;
}

function getMemberRuleKey(member) {
  return makeOrgRuleKey(member.departmentId, member.identityId);
}

function matchesRuleScorer(rule, member) {
  if (!rule || !member || scoringTargets.isObject(member)) return false;
  if (rule.scorerSelection === 'criteria') return participantScope.matchesScorer(rule, member);
  if (rule.scorerSelection === 'assignments') {
    return rule.scorerAssignmentIds.includes(safeString(member.assignmentId || member.id));
  }
  return getMemberRuleKey(member) === makeOrgRuleKey(rule.scorerDepartmentId, rule.scorerIdentityId)
    && natureCondition.matches(rule.natureIds, member);
}

function createScorerKeyResolver(members) {
  const aliasMap = new Map();
  members.forEach((member) => {
    const canonicalKey = getScorerUniqueKey(member);
    [member.id, member.scorerId].forEach((value) => {
      const key = safeString(value);
      if (key) aliasMap.set(key, canonicalKey);
    });
  });
  return function resolveScorerKey(record) {
    const rawKeys = [record.scorerId, record.id].map((v) => safeString(v)).filter(Boolean);
    for (const key of rawKeys) { if (aliasMap.has(key)) return aliasMap.get(key); }
    return rawKeys[0] || '';
  };
}

function buildTaskData(scorerMembers, rules, records, options = {}) {
  const members = Array.isArray(scorerMembers) ? scorerMembers : [];
  const targetMembers = Array.isArray(options.targetMembers) ? options.targetMembers : members;
  const requestedScorerKey = safeString(options.scorerKey);
  const requestedTargetId = safeString(options.targetId);
  const resolveScorerKey = createScorerKeyResolver(members);

  // 只为被评分对象建立范围索引。评分人、被评分对象在对象活动中是两套目录，
  // 不能继续假设 members 同时承担两种身份。
  const membersByIdentity = new Map();
  const membersByDept = new Map();
  const membersByDeptWG = new Map();
  const targetById = new Map();
  targetMembers.forEach((target) => {
    const targetId = safeString(target.id);
    if (targetId) targetById.set(targetId, target);
    if (scoringTargets.isObject(target)) return;
    const identId = safeString(target.identityId);
    const deptId = safeString(target.departmentId);
    const wgKey = deptId + '::' + safeString(target.workGroupId);
    if (!membersByIdentity.has(identId)) membersByIdentity.set(identId, []);
    membersByIdentity.get(identId).push(target);
    if (!membersByDept.has(deptId)) membersByDept.set(deptId, []);
    membersByDept.get(deptId).push(target);
    if (!membersByDeptWG.has(wgKey)) membersByDeptWG.set(wgKey, []);
    membersByDeptWG.get(wgKey).push(target);
  });

  const expectedPairs = new Map();
  const scorerTaskMap = new Map();

  rules.forEach((rule) => {
    const scorers = members.filter((member) =>
      matchesRuleScorer(rule, member)
      && (!requestedScorerKey || getScorerUniqueKey(member) === requestedScorerKey)
    );
    if (!scorers.length) return;
    rule.clauses.forEach((clause, clauseIndex) => {
      if (!clause.templateConfigs.length) return;
      const scopeType = safeString(clause.scopeType);
      scorers.forEach((scorer) => {
        const scorerKey = getScorerUniqueKey(scorer);
        let candidates;
        if (requestedTargetId) {
          const target = targetById.get(requestedTargetId);
          candidates = target ? [target] : [];
        } else if (targetMembers.length && targetMembers.every(scoringTargets.isObject)) {
          candidates = targetMembers;
        } else if (scopeType === 'same_department_identity') {
          candidates = (membersByDept.get(safeString(scorer.departmentId)) || [])
            .filter((target) => safeString(target.identityId) === safeString(clause.targetIdentityId));
        } else if (scopeType === 'same_department_all') {
          candidates = membersByDept.get(safeString(scorer.departmentId)) || [];
        } else if (scopeType === 'same_work_group_identity') {
          if (!safeString(scorer.workGroupId)) return;
          candidates = (membersByDeptWG.get(safeString(scorer.departmentId) + '::' + safeString(scorer.workGroupId)) || [])
            .filter((target) => safeString(target.identityId) === safeString(clause.targetIdentityId));
        } else if (scopeType === 'same_work_group_all') {
          if (!safeString(scorer.workGroupId)) return;
          candidates = membersByDeptWG.get(safeString(scorer.departmentId) + '::' + safeString(scorer.workGroupId)) || [];
        } else if (scopeType === 'identity_only') {
          candidates = membersByIdentity.get(safeString(clause.targetIdentityId)) || [];
        } else if (scopeType === 'assignments') {
          candidates = clause.targetAssignmentIds.map(id => targetById.get(id)).filter(Boolean);
        } else if (scopeType === 'all_people' || scopeType === 'criteria') {
          candidates = targetMembers;
        } else {
          candidates = [];
        }

        candidates.forEach((target) => {
          if (requestedTargetId && safeString(target.id) !== requestedTargetId) return;
          if (!matchesClauseTarget(target, scorer, clause)) return;
          if (!rule.allowSelfAssessment && !scoringTargets.isObject(target)
            && participantService.isSameNaturalPerson(scorer, target)) return;
          const taskKey = `${safeString(rule._id)}::${clauseIndex}::${scorerKey}::${target.id}`;
          expectedPairs.set(taskKey, {
            taskKey, pairKey: `${scorerKey}::${target.id}`,
            ruleId: safeString(rule._id), clauseIndex,
            requireAllComplete: clause.requireAllComplete === true,
            scorerKey, scorerId: scorer.id, scorerName: scorer.name,
            scorerStudentId: scorer.studentId,
            scorerPersonId: scorer.personId, scorerAssignmentId: scorer.assignmentId,
            scorerAssignmentKind: scorer.assignmentNature,
            scorerDepartmentId: scorer.departmentId, scorerIdentityId: scorer.identityId,
            scorerWorkGroupId: scorer.workGroupId,
            scorerDepartment: scorer.department, scorerIdentity: scorer.identity,
            scorerWorkGroup: scorer.workGroup || DEFAULT_WORK_GROUP,
            targetId: target.id, targetName: target.name,
            targetKind: target.targetKind || 'person', targetObjectId: target.objectId || null,
            targetGroupName: target.groupName, targetDescription: target.description,
            targetSourceType: target.sourceType, targetSourceId: target.sourceId,
            targetStudentId: target.studentId,
            targetDepartment: target.department, targetIdentity: target.identity,
            targetWorkGroup: target.workGroup || DEFAULT_WORK_GROUP,
            templateConfigs: clause.templateConfigs
          });
        });
      });
    });
  });

  expectedPairs.forEach((task) => {
    if (!scorerTaskMap.has(task.scorerKey)) {
      scorerTaskMap.set(task.scorerKey, {
        scorerKey: task.scorerKey, scorerId: task.scorerId,
        scorerName: task.scorerName, scorerStudentId: task.scorerStudentId,
        personId: task.scorerPersonId, assignmentId: task.scorerAssignmentId,
        assignmentKind: task.scorerAssignmentKind,
        departmentId: task.scorerDepartmentId, identityId: task.scorerIdentityId,
        workGroupId: task.scorerWorkGroupId,
        department: task.scorerDepartment, identity: task.scorerIdentity,
        workGroup: task.scorerWorkGroup,
        expectedTaskKeys: new Set(), submittedTaskKeys: new Set(),
        expectedPairKeys: new Set(), submittedPairKeys: new Set()
      });
    }
    scorerTaskMap.get(task.scorerKey).expectedTaskKeys.add(task.taskKey);
    scorerTaskMap.get(task.scorerKey).expectedPairKeys.add(task.pairKey);
  });

  const pairRecordsMap = new Map();
  records.forEach((record) => {
    const scorerKey = resolveScorerKey(record);
    const targetId = safeString(record.targetId);
    if (!scorerKey || !targetId) return;
    const pairKey = `${scorerKey}::${targetId}`;
    if (!pairRecordsMap.has(pairKey)) pairRecordsMap.set(pairKey, []);
    pairRecordsMap.get(pairKey).push(record);
  });

  expectedPairs.forEach((task) => {
    const taskRecords = pairRecordsMap.get(task.pairKey) || [];
    // 对象提交按活动、岗位和对象唯一。更换规则后沿用原记录，不能再要求同一岗位重交。
    const hasRecord = taskRecords.some(r => task.targetKind === 'object'
      ? r.targetKind === 'object' : safeString(r.ruleId) === task.ruleId);
    if (!hasRecord) return;
    const scorerStat = scorerTaskMap.get(task.scorerKey);
    if (scorerStat) {
      scorerStat.submittedTaskKeys.add(task.taskKey);
      scorerStat.submittedPairKeys.add(task.pairKey);
    }
  });

  // Calculate invalidScorerClauseKeys for requireAllComplete clauses
  const invalidScorerClauseKeys = new Set();
  const scorerClauseTaskMap = new Map();
  expectedPairs.forEach((task) => {
    const key = `${task.ruleId}::${task.clauseIndex}::${task.scorerKey}`;
    if (!scorerClauseTaskMap.has(key)) scorerClauseTaskMap.set(key, { requireAllComplete: task.requireAllComplete, tasks: [] });
    scorerClauseTaskMap.get(key).tasks.push(task);
  });
  scorerClauseTaskMap.forEach((bucket, key) => {
    if (!bucket.requireAllComplete) return;
    const hasPending = bucket.tasks.some((task) => {
      const scorerStat = scorerTaskMap.get(task.scorerKey);
      return scorerStat && !scorerStat.submittedTaskKeys.has(task.taskKey);
    });
    if (hasPending) invalidScorerClauseKeys.add(key);
  });

  const scorerTaskRows = Array.from(scorerTaskMap.values()).map((item) => ({
    scorerKey: item.scorerKey, scorerId: item.scorerId, scorerName: item.scorerName,
    scorerStudentId: item.scorerStudentId,
    personId: item.personId, assignmentId: item.assignmentId, assignmentKind: item.assignmentKind,
    departmentId: item.departmentId, identityId: item.identityId, workGroupId: item.workGroupId,
    department: item.department,
    identity: item.identity, workGroup: item.workGroup,
    expectedCount: item.expectedPairKeys.size, submittedCount: item.submittedPairKeys.size,
    pendingCount: Math.max(item.expectedPairKeys.size - item.submittedPairKeys.size, 0),
    completionRate: item.expectedPairKeys.size ? Number(((item.submittedPairKeys.size / item.expectedPairKeys.size) * 100).toFixed(2)) : 0
  })).sort((a, b) => {
    if (a.pendingCount !== b.pendingCount) return b.pendingCount - a.pendingCount;
    return String(a.scorerName).localeCompare(String(b.scorerName), 'zh-CN');
  });

  const submittedPairs = new Set();
  scorerTaskMap.forEach((item) => item.submittedPairKeys.forEach((key) => submittedPairs.add(key)));
  return {
    scorerTaskRows,
    expectedPairs: Array.from(expectedPairs.values()),
    invalidScorerClauseKeys,
    submittedPairs
  };
}

function summarizeScorerCompletionTaskData(taskData) {
  const expectedByCount = new Map();
  const scorerExpectedCount = new Map();
  const submittedByTarget = new Map();
  const countedExpectedPairs = new Set();
  taskData.expectedPairs.forEach((task) => {
    if (!countedExpectedPairs.has(task.pairKey)) {
      countedExpectedPairs.add(task.pairKey);
      expectedByCount.set(task.targetId, (expectedByCount.get(task.targetId) || 0) + 1);
    }
  });
  taskData.scorerTaskRows.forEach((row) => {
    scorerExpectedCount.set(row.scorerKey, row.expectedCount);
  });
  taskData.submittedPairs.forEach((pairKey) => {
    const index = pairKey.indexOf('::');
    if (index < 1) return;
    const scorerKey = pairKey.slice(0, index);
    const targetId = pairKey.slice(index + 2);
    if (!submittedByTarget.has(targetId)) submittedByTarget.set(targetId, new Set());
    submittedByTarget.get(targetId).add(scorerKey);
  });
  return {
    scorerTaskRows: taskData.scorerTaskRows,
    expectedByCount,
    submittedByTarget,
    scorerExpectedCount,
    expectedPairs: taskData.expectedPairs,
    invalidScorerClauseKeys: taskData.invalidScorerClauseKeys
  };
}

function buildExpectedTemplateWeightsFromTasks(taskData, targetMembers, currentTemplateWeights) {
  const expectedByTarget = new Map();
  (targetMembers || []).forEach((target) => {
    const targetId = safeString(target && target.id);
    if (targetId) expectedByTarget.set(targetId, new Map());
  });
  ((taskData && taskData.expectedPairs) || []).forEach((task) => {
    const targetId = safeString(task.targetId);
    if (!targetId) return;
    if (!expectedByTarget.has(targetId)) expectedByTarget.set(targetId, new Map());
    const expected = expectedByTarget.get(targetId);
    (task.templateConfigs || []).forEach((config) => {
      const templateId = safeString(config.templateId);
      if (!templateId) return;
      const key = safeString(task.ruleId) + '::' + templateId;
      const currentWeight = currentTemplateWeights instanceof Map
        ? currentTemplateWeights.get(key)
        : undefined;
      expected.set(key, currentWeight === undefined ? Number(config.weight) : Number(currentWeight));
    });
  });
  return expectedByTarget;
}

/**
 * 模板得分必须与计算内核（scoreCalc）用同一口径：按题目快照自带的题号
 * （globalQuestionIndex，缺失时退回 questionIndex）逐题取分相加。
 * 这里曾经用“游标 + 零基偏移”的方式累加，和历史答案的实际题号对不上，
 * 导致明细/导出与总分速览出现两套数；不要再改回游标算法。
 */
function getRecordTemplateScores(record, currentTemplateWeights) {
  const snapshot = record.calculationSnapshot || {};
  const snapshotRuleId = safeString(snapshot.rule && snapshot.rule.id || record.ruleId);
  const answers = Array.isArray(record.answers) ? record.answers : [];
  const answerByIndex = new Map();
  answers.forEach((item, index) => {
    const raw = item.questionIndex != null ? item.questionIndex : index;
    answerByIndex.set(String(raw), {
      score: toNumber(item.score, 0),
      isUnknown: item.isUnknown === true || item.is_unknown === true
    });
  });
  const snapshotVersion = Number(snapshot.version);
  const weightedQuestions = snapshotVersion >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION;
  return (Array.isArray(snapshot.templates) ? snapshot.templates : [])
    .map((template) => {
      const templateId = safeString(template.templateId);
      const currentWeight = currentTemplateWeights instanceof Map && templateId
        ? currentTemplateWeights.get(snapshotRuleId + '::' + templateId)
        : undefined;
      return {
      templateId,
      templateName: safeString(template.templateName),
      weight: currentWeight === undefined ? toNumber(template.weight, 0) : Number(currentWeight),
      sortOrder: toNumber(template.sortOrder, 0),
      calculationMethod: safeString(template.calculationMethod) || 'weighted_average',
      trimHighCount: Number(template.trimHighCount || 0),
      trimLowCount: Number(template.trimLowCount || 0),
      unknownRatioRules: snapshotVersion >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
        ? (snapshot.rule.unknownRatioPolicies || [])
          .filter(policy => (policy.templateIds || []).includes(template.templateId))
          .map(policy => ({
            policyId: policy.policyId,
            scopeType: policy.scopeType,
            maxPercent: policy.maxPercent,
            templateIds: policy.templateIds
          }))
        : (Array.isArray(template.unknownRatioRules) ? template.unknownRatioRules : []),
      questionCount: Array.isArray(template.questions) ? template.questions.length : 0,
      questions: Array.isArray(template.questions) ? template.questions : []
      };
    })
    .filter((item) => item.templateId)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((config) => {
      let score = 0;
      let unknownCount = 0;
      let unknownEligibleCount = 0;
      config.questions.forEach((question) => {
        const raw = question.globalQuestionIndex != null ? question.globalQuestionIndex : question.questionIndex;
        const answer = answerByIndex.get(String(raw)) || { score: 0, isUnknown: false };
        const allowUnknown = weightedQuestions && question.allowUnknown === true;
        const questionWeight = weightedQuestions ? toNumber(question.weight, 1) : 1;
        if (allowUnknown) unknownEligibleCount += 1;
        if (allowUnknown && answer.isUnknown) {
          unknownCount += 1;
          return;
        }
        score += answer.score * questionWeight;
      });
      return Object.assign({}, config, {
        score: roundScore(score),
        unknownCount,
        unknownEligibleCount,
        unknownPercent: unknownEligibleCount
          ? roundScore(unknownCount / unknownEligibleCount * 100)
          : 0
      });
    });
}

function buildUnknownRatioSummary(records, activityPolicy) {
  const templates = new Map();
  const categories = new Map();
  const policies = new Map();
  const ensureTemplate = (template) => {
    const templateId = safeString(template.templateId);
    const rules = template.unknownRatioRules || [];
    const summaryKey = templateId + '::' + JSON.stringify(rules);
    if (!templates.has(summaryKey)) {
      templates.set(summaryKey, {
        summaryKey,
        templateId,
        templateName: safeString(template.templateName),
        unknownRatioRules: rules,
        hasScorerCategoryRule: rules.some(rule => ['scorer_category', 'scorer_total'].includes(rule.scopeType)),
        recordCount: 0,
        unknownCount: 0,
        unknownEligibleCount: 0,
        recordsWithUnknown: 0,
        recordsAboveRecordLimit: 0
      });
    }
    return templates.get(summaryKey);
  };

  for (const record of records || []) {
    const snapshot = record.calculationSnapshot || {};
    if (Number(snapshot.version) < QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION) continue;
    const scorerContext = snapshot.scorer && snapshot.scorer.context || {};
    const categoryKey = safeString(scorerContext.departmentId)
      + '::' + safeString(scorerContext.identityCategoryId);
    const recordTemplates = getRecordTemplateScores(record);
    for (const template of recordTemplates) {
      const summary = ensureTemplate(template);
      summary.recordCount += 1;
      summary.unknownCount += Number(template.unknownCount || 0);
      summary.unknownEligibleCount += Number(template.unknownEligibleCount || 0);
      if (template.unknownCount > 0) summary.recordsWithUnknown += 1;
      const recordRule = (template.unknownRatioRules || []).find(rule => rule.scopeType === 'record');
      if (recordRule && template.unknownEligibleCount
        && template.unknownCount / template.unknownEligibleCount * 100 > Number(recordRule.maxPercent) + 1e-8) {
        summary.recordsAboveRecordLimit += 1;
      }

      const categoryId = categoryKey + '::' + summary.summaryKey;
      if (!categories.has(categoryId)) {
        categories.set(categoryId, {
          templateId: template.templateId,
          summaryKey: summary.summaryKey,
          templateName: template.templateName,
          scorerCategoryKey: categoryKey,
          scorerDepartment: safeString(scorerContext.department),
          scorerIdentity: safeString(scorerContext.identityCategory),
          recordCount: 0,
          unknownCount: 0,
          unknownEligibleCount: 0
        });
      }
      const category = categories.get(categoryId);
      category.recordCount += 1;
      category.unknownCount += Number(template.unknownCount || 0);
      category.unknownEligibleCount += Number(template.unknownEligibleCount || 0);
    }
    const snapshotPolicies = snapshot.rule && Array.isArray(snapshot.rule.unknownRatioPolicies)
      ? snapshot.rule.unknownRatioPolicies : [];
    const effectivePolicies = snapshotPolicies
      .filter(policy => safeString(policy && policy.scopeType) !== 'scorer_activity_total');
    if (activityPolicy) {
      effectivePolicies.push({
        policyId: safeString(activityPolicy.id),
        scopeType: 'scorer_activity_total',
        clauseId: '',
        templateIds: [],
        maxPercent: Number(activityPolicy.maxPercent)
      });
    }
    for (const policy of effectivePolicies) {
      const policyId = safeString(policy.policyId);
      const scopeType = safeString(policy.scopeType);
      const isScorerScoped = ['scorer_total', 'scorer_activity_total'].includes(scopeType);
      const scorerId = safeString(snapshot.scorer.participantId);
      if (!policies.has(policyId)) {
        policies.set(policyId, {
          policyId,
          scopeType,
          clauseId: safeString(policy.clauseId),
          templateIds: Array.isArray(policy.templateIds) ? policy.templateIds : [],
          maxPercent: Number(policy.maxPercent),
          ruleId: safeString(snapshot.rule.id),
          unknownCount: 0,
          unknownEligibleCount: 0,
          recordCount: 0,
          recordsAboveLimit: 0,
          scorerStats: new Map()
        });
      }
      const summary = policies.get(policyId);
      const selected = scopeType === 'scorer_activity_total'
        ? null
        : new Set(policy.templateIds || []);
      let recordUnknown = 0;
      let recordEligible = 0;
      for (const template of recordTemplates) {
        if (selected && !selected.has(safeString(template.templateId))) continue;
        recordUnknown += Number(template.unknownCount || 0);
        recordEligible += Number(template.unknownEligibleCount || 0);
      }
      summary.unknownCount += recordUnknown;
      summary.unknownEligibleCount += recordEligible;
      summary.recordCount += 1;
      if (isScorerScoped) {
        const scorer = summary.scorerStats.get(scorerId) || { unknownCount: 0, unknownEligibleCount: 0 };
        scorer.unknownCount += recordUnknown;
        scorer.unknownEligibleCount += recordEligible;
        summary.scorerStats.set(scorerId, scorer);
      } else if (recordEligible && recordUnknown / recordEligible * 100 > summary.maxPercent + 1e-8) {
        summary.recordsAboveLimit += 1;
      }
    }
  }

  const ratio = item => item.unknownEligibleCount
    ? roundScore(item.unknownCount / item.unknownEligibleCount * 100)
    : 0;
  return {
    policies: [...policies.values()].map(item => {
      const scorerStats = [...item.scorerStats.values()];
      const violatingScorerCount = ['scorer_total', 'scorer_activity_total'].includes(item.scopeType)
        ? scorerStats.filter(stats => stats.unknownEligibleCount
          && stats.unknownCount / stats.unknownEligibleCount * 100 > item.maxPercent + 1e-8).length
        : 0;
      const publicItem = { ...item };
      delete publicItem.scorerStats;
      return {
        ...publicItem,
        scorerCount: scorerStats.length,
        violatingScorerCount,
        exceeded: ['scorer_total', 'scorer_activity_total'].includes(item.scopeType)
          ? violatingScorerCount > 0
          : ['all_scorers', 'scorer_category'].includes(item.scopeType)
            && item.unknownEligibleCount
            && ratio(item) > item.maxPercent + 1e-8,
        unknownPercent: ratio(item)
      };
    }),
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

function addSnapshotDiagnostic(diagnostics, recordId, reason) {
  diagnostics.skippedRecords += 1;
  diagnostics.reasons[reason] = (diagnostics.reasons[reason] || 0) + 1;
  if (diagnostics.records.length < 50) diagnostics.records.push({ recordId: safeString(recordId), reason });
}

async function isRecordExcludedByRequireAll(record, activityId) {
  const snapshot = record && record.calculationSnapshot;
  if (!snapshot || !snapshot.clause || snapshot.clause.requireAllComplete !== true) return false;
  if (typeof scoreRecordModel.getByScorerSubject !== 'function') return false;
  const requiredKeys = new Set((snapshot.clause.requiredTargets || [])
    .map(target => safeString(target && target.subjectKey))
    .filter(Boolean));
  if (!requiredKeys.size) return false;
  const completionPolicyKey = createCompletionPolicyKeyResolver();
  const policyKey = completionPolicyKey(snapshot);
  const scorerSubjectKey = safeString(snapshot.scorer && snapshot.scorer.subjectKey);
  const rows = await scoreRecordModel.getByScorerSubject(scorerSubjectKey, activityId);
  const completedKeys = new Set();
  for (const row of rows || []) {
    const checked = validateCalculationSnapshot(row, activityId);
    if (!checked.ok) continue;
    if (safeString(checked.snapshot.scorer && checked.snapshot.scorer.subjectKey) !== scorerSubjectKey
      || completionPolicyKey(checked.snapshot) !== policyKey) continue;
    completedKeys.add(safeString(checked.snapshot.target && checked.snapshot.target.subjectKey));
  }
  return [...requiredKeys].some(key => !completedKeys.has(key));
}

function collectRequireAllExcludedRecordIds(records, relatedRows, activityId) {
  const requiredByBucket = new Map();
  const completionPolicyKey = createCompletionPolicyKeyResolver();
  (records || []).forEach((record) => {
    const snapshot = record && record.calculationSnapshot;
    if (!snapshot || !snapshot.clause || snapshot.clause.requireAllComplete !== true) return;
    const scorerSubjectKey = safeString(snapshot.scorer && snapshot.scorer.subjectKey);
    const bucketKey = scorerSubjectKey + '||' + completionPolicyKey(snapshot);
    if (!requiredByBucket.has(bucketKey)) {
      requiredByBucket.set(bucketKey, {
        required: new Set((snapshot.clause.requiredTargets || [])
          .map((target) => safeString(target && target.subjectKey)).filter(Boolean)),
        completed: new Set()
      });
    }
  });
  (relatedRows || []).forEach((row) => {
    const validation = validateCalculationSnapshot(row, activityId);
    if (!validation.ok) return;
    const snapshot = validation.snapshot;
    const bucketKey = safeString(snapshot.scorer && snapshot.scorer.subjectKey) + '||'
      + completionPolicyKey(snapshot);
    const bucket = requiredByBucket.get(bucketKey);
    if (bucket) bucket.completed.add(safeString(snapshot.target && snapshot.target.subjectKey));
  });
  const excluded = new Set();
  (records || []).forEach((record) => {
    const snapshot = record && record.calculationSnapshot;
    if (!snapshot || !snapshot.clause || snapshot.clause.requireAllComplete !== true) return;
    const bucketKey = safeString(snapshot.scorer && snapshot.scorer.subjectKey) + '||'
      + completionPolicyKey(snapshot);
    const bucket = requiredByBucket.get(bucketKey);
    if (!bucket) return;
    if ([...bucket.required].some((key) => !bucket.completed.has(key))) {
      excluded.add(safeString(record.id));
    }
  });
  return excluded;
}

function inspectImmutableRecords(records, activityId, options) {
  const skipAnswerCheck = Boolean(options && options.skipAnswerCheck);
  const diagnostics = {
    totalRecords: records.length,
    acceptedRecords: 0,
    skippedRecords: 0,
    reasons: {},
    records: []
  };
  const accepted = [];
  records.forEach((record) => {
    const validation = validateCalculationSnapshot(record, activityId);
    if (!validation.ok) {
      addSnapshotDiagnostic(diagnostics, record.id, validation.reason);
      return;
    }
    const answers = Array.isArray(record.answers) ? record.answers : [];
    if (!skipAnswerCheck) {
      const answerValidation = validateCalculationAnswers(validation.snapshot, answers, validation.questionCount);
      if (!answerValidation.ok) {
        addSnapshotDiagnostic(diagnostics, record.id, answerValidation.reason);
        return;
      }
    }
    const snapshot = validation.snapshot;
    const scorerContext = snapshot.scorer.context || {};
    const targetContext = snapshot.target.context || {};
    accepted.push(Object.assign({}, record, {
      calculationSnapshot: snapshot,
      scorerId: safeString(snapshot.scorer.participantId),
      scorerPersonId: safeString(snapshot.scorer.personId),
      scorerAssignmentId: safeString(snapshot.scorer.assignmentId),
      scorerName: safeString(scorerContext.name),
      scorerStudentId: safeString(scorerContext.studentId),
      scorerDepartmentId: safeString(scorerContext.departmentId),
      scorerIdentityCategoryId: safeString(scorerContext.identityCategoryId),
      scorerIdentityId: safeString(scorerContext.identityCategoryId),
      scorerWorkGroupId: safeString(scorerContext.workGroupId),
      scorerDepartment: safeString(scorerContext.department),
      scorerIdentityCategory: safeString(scorerContext.identityCategory),
      scorerIdentity: safeString(scorerContext.identityCategory),
      scorerWorkGroup: safeString(scorerContext.workGroup),
      scorerAssignmentNature: safeString(scorerContext.assignmentNature),
      scorerAssignmentLabel: safeString(scorerContext.assignmentLabel),
      scorerHistoricalAssignmentUnavailable: false,
      targetId: safeString(snapshot.target.objectId || snapshot.target.participantId),
      targetKind: snapshot.target.targetKind || 'person', targetObjectId: snapshot.target.objectId || null,
      targetPersonId: safeString(snapshot.target.personId),
      targetAssignmentId: safeString(snapshot.target.assignmentId),
      targetName: safeString(targetContext.name),
      targetGroupName: safeString(targetContext.groupName), targetDescription: safeString(targetContext.description),
      targetSourceType: safeString(targetContext.sourceType), targetSourceId: safeString(targetContext.sourceId),
      targetStudentId: safeString(targetContext.studentId),
      targetDepartmentId: safeString(targetContext.departmentId),
      targetIdentityCategoryId: safeString(targetContext.identityCategoryId),
      targetIdentityId: safeString(targetContext.identityCategoryId),
      targetWorkGroupId: safeString(targetContext.workGroupId),
      targetDepartment: safeString(targetContext.department),
      targetIdentityCategory: safeString(targetContext.identityCategory),
      targetIdentity: safeString(targetContext.identityCategory),
      targetWorkGroup: safeString(targetContext.workGroup),
      targetAssignmentNature: safeString(targetContext.assignmentNature),
      targetAssignmentLabel: safeString(targetContext.assignmentLabel),
      targetHistoricalAssignmentUnavailable: false,
      ruleId: safeString(snapshot.rule.id),
      templateConfigSignature: safeString(snapshot.templateConfigSignature)
    }));
    diagnostics.acceptedRecords += 1;
  });
  return { records: accepted, diagnostics };
}

function buildImmutableTaskData(records) {
  const targetBySubjectKey = new Map();
  const completionBuckets = new Map();
  const completionPolicyKey = createCompletionPolicyKeyResolver();
  const submittedByTarget = new Map();

  records.forEach((record) => {
    const snapshot = record.calculationSnapshot;
    targetBySubjectKey.set(safeString(snapshot.target.subjectKey), {
      targetId: safeString(snapshot.target.objectId || snapshot.target.participantId),
      targetKind: snapshot.target.targetKind || 'person', targetObjectId: snapshot.target.objectId || null,
      targetName: safeString(record.targetName),
      targetStudentId: safeString(record.targetStudentId),
      targetDepartment: safeString(record.targetDepartment),
      targetIdentity: safeString(record.targetIdentity),
      targetWorkGroup: safeString(record.targetWorkGroup)
    });
    const completionKey = safeString(snapshot.scorer.subjectKey)
      + '||' + completionPolicyKey(snapshot);
    if (!completionBuckets.has(completionKey)) {
      completionBuckets.set(completionKey, {
        key: completionKey,
        scorerId: safeString(snapshot.scorer.participantId),
        scorerSubjectKey: safeString(snapshot.scorer.subjectKey),
        scorer: snapshot.scorer,
        requireAllComplete: snapshot.clause.requireAllComplete === true,
        requiredTargets: new Map(),
        submittedTargets: new Set(),
        recordIds: new Set()
      });
    }
    const bucket = completionBuckets.get(completionKey);
    snapshot.clause.requiredTargets.forEach((target) => {
      const subjectKey = safeString(target && target.subjectKey);
      if (subjectKey) bucket.requiredTargets.set(subjectKey, target);
    });
    bucket.submittedTargets.add(safeString(snapshot.target.subjectKey));
    bucket.recordIds.add(safeString(record.id));
    record.completionKey = completionKey;
    if (!submittedByTarget.has(record.targetId)) submittedByTarget.set(record.targetId, new Set());
    submittedByTarget.get(record.targetId).add(safeString(snapshot.scorer.participantId));
  });

  const excludedRecordIds = new Set();
  completionBuckets.forEach((bucket) => {
    if (!bucket.requireAllComplete) return;
    const incomplete = Array.from(bucket.requiredTargets.keys())
      .some((subjectKey) => !bucket.submittedTargets.has(subjectKey));
    if (incomplete) bucket.recordIds.forEach((recordId) => excludedRecordIds.add(recordId));
  });

  const scorerRowsById = new Map();
  const expectedPairs = [];
  completionBuckets.forEach((bucket) => {
    const context = bucket.scorer.context || {};
    if (!scorerRowsById.has(bucket.scorerId)) {
      scorerRowsById.set(bucket.scorerId, {
        scorerKey: bucket.scorerId,
        scorerId: bucket.scorerId,
        scorerName: safeString(context.name),
        scorerStudentId: safeString(context.studentId),
        personId: safeString(bucket.scorer.personId),
        assignmentId: safeString(bucket.scorer.assignmentId),
        assignmentKind: safeString(context.assignmentNature),
        assignmentLabel: safeString(context.assignmentLabel),
        departmentId: safeString(context.departmentId),
        identityId: safeString(context.identityCategoryId),
        workGroupId: safeString(context.workGroupId),
        department: safeString(context.department),
        identity: safeString(context.identityCategory),
        workGroup: safeString(context.workGroup),
        expectedKeys: new Set(),
        submittedKeys: new Set()
      });
    }
    const scorerRow = scorerRowsById.get(bucket.scorerId);
    bucket.requiredTargets.forEach((requiredTarget, subjectKey) => {
      scorerRow.expectedKeys.add(subjectKey);
      const target = targetBySubjectKey.get(subjectKey) || {
        targetId: safeString(requiredTarget.participantId || requiredTarget.assignmentId),
        targetName: '', targetStudentId: '', targetDepartment: '', targetIdentity: '', targetWorkGroup: ''
      };
      expectedPairs.push(Object.assign({}, target, {
        completionKey: bucket.key,
        scorerKey: bucket.scorerId,
        scorerId: bucket.scorerId,
        scorerName: scorerRow.scorerName,
        scorerStudentId: scorerRow.scorerStudentId,
        scorerDepartment: scorerRow.department,
        scorerIdentity: scorerRow.identity,
        scorerWorkGroup: scorerRow.workGroup,
        targetSubjectKey: subjectKey,
        requireAllComplete: bucket.requireAllComplete
      }));
    });
    bucket.submittedTargets.forEach((subjectKey) => scorerRow.submittedKeys.add(subjectKey));
  });

  const scorerTaskRows = Array.from(scorerRowsById.values()).map((row) => {
    const expectedCount = row.expectedKeys.size;
    const submittedCount = Array.from(row.submittedKeys).filter((key) => row.expectedKeys.has(key)).length;
    return Object.assign({}, row, {
      expectedKeys: undefined,
      submittedKeys: undefined,
      expectedCount,
      submittedCount,
      pendingCount: Math.max(expectedCount - submittedCount, 0),
      completionRate: expectedCount ? Number(((submittedCount / expectedCount) * 100).toFixed(2)) : 100
    });
  });

  return { completionBuckets, excludedRecordIds, expectedPairs, scorerTaskRows, submittedByTarget };
}

async function enrichRecordsWithAnswers(records) {
  if (!records.length) return records.map((r) => ({ ...r, answers: [] }));
  const ids = records.map((r) => r.id);
  const answers = await scoreAnswerModel.getByRecordIds(ids);
  const answersByRecord = new Map();
  answers.forEach((a) => {
    if (!answersByRecord.has(a.record_id)) answersByRecord.set(a.record_id, []);
    answersByRecord.get(a.record_id).push({
      questionIndex: a.question_index,
      score: a.score === null || a.score === undefined || a.score === '' ? NaN : Number(a.score),
      isUnknown: a.is_unknown === true || Number(a.is_unknown) === 1,
      templateId: ''
    });
  });
  return records.map((r) => ({ ...r, answers: answersByRecord.get(r.id) || [] }));
}

function enrichScoreRecords(records, members, granularity) {
  return records.map((record) => {
    const scorer = participantService.resolveHistoricalParticipant(record, 'scorer', members);
    const target = participantService.resolveHistoricalParticipant(record, 'target', members);
    const scorerId = safeString(scorer.assignmentId) || participantService.participantRecordId(record, 'scorer', granularity);
    const targetId = safeString(target.objectId || target.assignmentId) || participantService.participantRecordId(record, 'target', granularity);
    const scorerSnapshot = scorer.contextSnapshot || {};
    const targetSnapshot = target.contextSnapshot || {};
    return {
      ...record,
      scorerId,
      targetId,
      ruleId: safeString(record.rule_id),
      submittedAt: record.submitted_at,
      scorerName: scorer.name,
      scorerStudentId: scorer.studentId,
      scorerPersonId: scorer.personId,
      scorerAssignmentId: scorer.assignmentId,
      scorerAssignmentNature: scorer.assignmentNature,
      scorerAssignmentLabel: scorer.assignmentLabel,
      scorerHistoricalAssignmentUnavailable: scorer.historicalAssignmentUnavailable,
      scorerDepartmentId: scorer.departmentId,
      scorerIdentityCategoryId: scorer.identityCategoryId,
      scorerIdentityId: scorer.identityCategoryId,
      scorerWorkGroupId: scorer.workGroupId,
      scorerDepartment: scorer.department,
      scorerIdentityCategory: scorer.identityCategory,
      scorerIdentity: scorer.identityCategory,
      scorerWorkGroup: scorer.workGroup,
      scorerContextSnapshot: scorerSnapshot,
      targetName: target.name,
      targetKind: target.targetKind || 'person', targetObjectId: target.objectId || null,
      targetGroupName: target.groupName, targetDescription: target.description, targetSourceType: target.sourceType, targetSourceId: target.sourceId,
      targetStudentId: target.studentId,
      targetPersonId: target.personId,
      targetAssignmentId: target.assignmentId,
      targetAssignmentNature: target.assignmentNature,
      targetAssignmentLabel: target.assignmentLabel,
      targetHistoricalAssignmentUnavailable: target.historicalAssignmentUnavailable,
      targetDepartmentId: target.departmentId,
      targetIdentityCategoryId: target.identityCategoryId,
      targetIdentityId: target.identityCategoryId,
      targetWorkGroupId: target.workGroupId,
      targetDepartment: target.department,
      targetIdentityCategory: target.identityCategory,
      targetIdentity: target.identityCategory,
      targetWorkGroup: target.workGroup,
      targetContextSnapshot: targetSnapshot,
      templateConfigSignature: safeString(record.template_config_signature),
      templateConfigs: []
    };
  });
}

function isAllFilter(value) {
  // 客户端提交的是筛选标签文案；此前还额外容忍一个 UTF-8 被按 GBK 解码产生的乱码
  // （鍏ㄩ儴），该值在语言资源中并不存在，直接删除以免掩盖真实取值。
  return !value || ['全部', '全部部门', '全部身份', '全部职能组', '全部工作分工', '全部工作分工（职能组）'].includes(value);
}

function filterScorerRows(rows, filters) {
  const dept = safeString(filters.department);
  const ident = safeString(filters.identity);
  const wg = safeString(filters.workGroup);
  return rows.filter((row) => {
    if (!isAllFilter(dept) && safeString(row.department) !== dept) return false;
    if (!isAllFilter(ident) && safeString(row.identity) !== ident) return false;
    if (!isAllFilter(wg) && safeString(row.workGroup || DEFAULT_WORK_GROUP) !== wg) return false;
    return true;
  });
}

function filterOverviewRows(rows, filters) {
  // overview rows have same fields as scorer rows: department, identity, workGroup
  return filterScorerRows(rows, filters);
}

function filterDetailRows(rows, filters) {
  const dept = safeString(filters.department);
  const ident = safeString(filters.identity);
  const wg = safeString(filters.workGroup);
  return rows.filter((row) => {
    if (!isAllFilter(dept) && safeString(row.targetDepartment) !== dept) return false;
    if (!isAllFilter(ident) && safeString(row.targetIdentity) !== ident) return false;
    if (!isAllFilter(wg) && safeString(row.targetWorkGroup || DEFAULT_WORK_GROUP) !== wg) return false;
    return true;
  });
}

// ---------- Pagination ----------

// ---------- Route handlers ----------

// getScoreResults
router.post('/getScoreResults', authorizedResultRead('read', async (req, res) => {
  try {
    const activityId = safeString(req.body.activityId);
    const filters = req.body.filters || {};
    const offset = Math.max(0, Math.floor(toNumber(req.body.offset, 0)));
    const page = Math.max(1, Math.floor(toNumber(req.body.page, 1)));
    const pageSize = normalizePageSize(req.body.pageSize === undefined ? req.body.limit : req.body.pageSize);
    const paginationRequested = req.body.offset !== undefined
      || req.body.limit !== undefined
      || req.body.pageSize !== undefined;
    const sortMode = safeString(req.body.sortMode) || safeString(filters.sortMode) || 'score_desc';
    const nocache = req.body.nocache === true;
    const dataType = safeString(req.body.dataType) || 'overview';
    const targetId = safeString(req.body.targetId);
    const recordId = safeString(req.body.recordId);
    const departmentName = safeString(req.body.departmentName);
    const scorerKey = safeString(req.body.scorerKey);

    if (!activityId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_c5ed87fa11 });
    const access = req.scoringAccess;
    const admin = access ? null : await ensureAdmin(req);
    if (!access && !admin) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });

    // 活动归属必须在任何缓存读取之前验证，避免旧组织活动 ID 命中共享缓存。
    const orgId = await getCurrentOrgId();
    const scopedActivity = await activityModel.selectedForRequest(req);
    if (!scopedActivity) return respondScoringResponse(res, buildActivityNotFoundPayload(dataType));

    // ── Overview cache shortcut ──
    if (dataType === 'overview') {
      const cacheStartedAt = Date.now();
      const cacheKey = await sharedCache.versionedKey(getOverviewCacheKey(orgId, activityId, dataType, filters), orgId);
      if (nocache) await sharedCache.invalidateKey(cacheKey);
      const cached = access ? null : await getCachedOverview(cacheKey);
      if (cached
        && cached.historicalIntegrityVerified === true
        && cached.resultSchemaVersion === RESULT_OVERVIEW_SCHEMA_VERSION) {
        const cachedRows = sortResultRows(cached.overviewRows || [], sortMode, 'finalScore');
        const cachedPage = paginateResultRows(cachedRows, offset, pageSize, { unlimited: !paginationRequested });
        return respondScoringResponse(res, {
          status: 'success',
          activity: cached.activity,
          overviewRows: cachedPage.rows,
          needsAssignmentDisambiguation: cached.needsAssignmentDisambiguation === true,
          stats: cached.stats,
          filterOptions: cached.filterOptions,
          skippedRecords: cached.skippedRecords || buildSkippedRecordsReport(null),
          dataType,
          pagination: cachedPage.pagination
        });
      }
      if (cached) await sharedCache.invalidateKey(cacheKey);
      // Cache miss — compute via unified scoring engine (same as user-side, millisecond-fast)
      const granularity = participantService.normalizeGranularity();
      const [memRaw, orgLk, activityUnknownRatioPolicy] = await Promise.all([
        scoringTargets.listTargets(orgId, scopedActivity),
        fetchOrgLookups(orgId),
        activityUnknownRatioPolicyModel.getByActivity(orgId, activityId)
      ]);

      const mems = memRaw.map((item) => normalizeMember(item, orgLk));
      const actBrief = { id: scopedActivity.id, targetKind: scopedActivity.target_kind || 'person', name: safeString(scopedActivity.name), description: safeString(scopedActivity.description) };
      const activeRules = await loadActiveRulesForResultCompletion(activityId, orgLk);
      const scorerDirectoryRaw = scopedActivity.target_kind === 'object'
        ? await participantService.listParticipants(orgId, granularity)
        : memRaw;
      const scorerDirectory = scopedActivity.target_kind === 'object'
        ? scorerDirectoryRaw.map((item) => normalizeMember(item, orgLk))
        : mems;
      const currentTemplateWeights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(activityId, orgId);
      const currentTaskData = buildTaskData(scorerDirectory, activeRules, [], {
        targetMembers: mems
      });
      const currentRuleCompletion = summarizeScorerCompletionTaskData(currentTaskData);
      const expectedTemplateWeightsByTarget = buildExpectedTemplateWeightsFromTasks(
        currentTaskData,
        mems,
        currentTemplateWeights
      );

      const {
        finalScoreMap,
        acceptedTargetIds,
        submittedByTarget,
        expectedByCount: snapshotExpectedByCount,
        scorerExpectedCount: snapshotScorerExpectedCount,
        targetSnapshots,
        calculationGroups,
        unknownRatioPolicyRows,
        unknownRatioSummary,
        diagnostics
      } = await computeActivityScoreMap(activityId, orgId, {
        includeCounts: true,
        diagnosticRecordIds: access?.diagnosticRecordIds,
        activityUnknownRatioPolicy,
        currentTemplateWeights,
        ...(activeRules.length ? { expectedTemplateWeightsByTarget } : {})
      });
      let expectedByCount = snapshotExpectedByCount || new Map();
      let scorerExpectedCount = snapshotScorerExpectedCount || new Map();
      if (activeRules.length) {
        // 应评人数来自当前规则，而不是只从已经提交的记录倒推。
        // 对仍在目录中的人，当前规则优先；旧提交时的宽范围不能继续抬高现行应评数。
        const currentTargetIds = new Set(mems.map((member) => safeString(member.id)));
        expectedByCount = new Map(currentRuleCompletion.expectedByCount || []);
        scorerExpectedCount = new Map(currentRuleCompletion.scorerExpectedCount || []);
        // 已调离、已失效的历史对象不在当前目录中，它们仍用原提交范围解释，
        // 不能因为当前规则已经变化就丢掉历史记录。
        (snapshotExpectedByCount || new Map()).forEach((count, targetId) => {
          if (!currentTargetIds.has(safeString(targetId))) {
            expectedByCount.set(targetId, Math.max(Number(expectedByCount.get(targetId) || 0), Number(count || 0)));
          }
        });
        (snapshotScorerExpectedCount || new Map()).forEach((count, scorerId) => {
          if (!currentTargetIds.has(safeString(scorerId))) {
            scorerExpectedCount.set(scorerId, Math.max(Number(scorerExpectedCount.get(scorerId) || 0), Number(count || 0)));
          }
        });
      }
      // 整场都算不出来时才明确失败；只要还有可用记录，就照常出结果并标出被跳过的条目。
      const historicalFailure = getHistoricalSnapshotFailure(diagnostics);
      if (historicalFailure && !diagnostics.acceptedRecords) {
        return respondScoringResponse(res, Object.assign({}, historicalFailure, {
          message: historicalFailure.status === 'historical_snapshot_missing'
            ? localeCopy.historicalSnapshotMissing
            : localeCopy.historicalSnapshotInvalid
        }));
      }

      // 结果目录只包含被当前规则要求评价的对象，以及确有历史评分事实的旧对象。
      // 部门负责人、主席团成员等只承担评分职责而不在考核对象范围时，不能以“无有效成绩”混入成员总数。
      const resultTargetIds = new Set();
      expectedByCount.forEach((_, targetId) => resultTargetIds.add(safeString(targetId)));
      targetSnapshots.forEach((_, targetId) => resultTargetIds.add(safeString(targetId)));
      finalScoreMap.forEach((_, targetId) => resultTargetIds.add(safeString(targetId)));
      submittedByTarget.forEach((_, targetId) => resultTargetIds.add(safeString(targetId)));
      const overviewMembers = mergeHistoricalTargets(mems, targetSnapshots).filter(row => {
        if (scopedActivity.target_kind !== 'object' && !resultTargetIds.has(safeString(row.id))) return false;
        return !access || access.target(row);
      });
      const overviewRows = overviewMembers.map(function (member) {
        let scoreData = finalScoreMap.get(member.id);
        const hasFinalScore = Boolean(scoreData
          && scoreData.hasFinalScore !== false
          && typeof scoreData.finalScore === 'number'
          && Number.isFinite(scoreData.finalScore));
        const expectedWeightTotal = scoreData ? Number(scoreData.expectedWeightTotal || 0) : 0;
        const missingComponentCount = scoreData ? Number(scoreData.missingComponentCount || 0) : 0;
        const expectedComponentCount = scoreData ? Number(scoreData.expectedComponentCount || 0) : 0;
        const finalScoreStatus = hasFinalScore
          ? 'complete'
          : (scoreData && missingComponentCount > 0
            ? 'evaluations_incomplete'
            : 'unavailable');
        let finalScore = hasFinalScore ? scoreData.finalScore : null;
        let expCount = expectedByCount.get(member.id) || 0;
        let sub = submittedByTarget.get(member.id) || new Set();
        let submittedCount = sub.size;
        expCount = Math.max(expCount, submittedCount);
        return {
          id: member.id, targetId: member.id,
          ...(scoringTargets.isObject(member) ? objectPresentation.project(member) : {}),
          personId: member.personId, assignmentId: member.assignmentId,
          assignmentKind: member.assignmentKind,
          departmentId: member.departmentId, identityId: member.identityId,
          workGroupId: member.workGroupId,
          name: member.name,
          department: member.department, identity: member.identity,
          workGroup: member.workGroup || DEFAULT_WORK_GROUP,
          objectiveItems: scoreData?.objectiveItems || [],
          finalScore: hasFinalScore ? roundScore(finalScore) : null,
          hasFinalScore,
          finalScoreStatus,
          expectedWeightTotal,
          missingComponentCount,
          expectedComponentCount,
          unknownCount: scoreData ? Number(scoreData.unknownCount || 0) : 0,
          unknownEligibleCount: scoreData ? Number(scoreData.unknownEligibleCount || 0) : 0,
          unknownPercent: scoreData ? roundScore(scoreData.unknownPercent || 0) : 0,
          unknownRecordCount: scoreData ? Number(scoreData.unknownRecordCount || 0) : 0,
          expectedScorerCount: expCount,
          submittedScorerCount: submittedCount,
          pendingScorerCount: Math.max(expCount - submittedCount, 0),
          completionRate: expCount ? Number(((submittedCount / expCount) * 100).toFixed(2)) : 0
        };
      });
      const overviewPresentation = decorateAssignmentRows(overviewRows);

      // Apply filters
      let deptFv = safeString(filters.department);
      let identFv = safeString(filters.identity);
      let wgFv = safeString(filters.workGroup);
      let matchFv = function (row) {
        if (scopedActivity.target_kind === 'object') return objectPresentation.matchesFilters(row, filters, isAllFilter);
        if (!isAllFilter(deptFv) && safeString(row.department) !== deptFv) return false;
        if (!isAllFilter(identFv) && safeString(row.identity) !== identFv) return false;
        if (!isAllFilter(wgFv) && safeString(row.workGroup || DEFAULT_WORK_GROUP) !== wgFv) return false;
        return true;
      };

      let filteredRows = overviewPresentation.rows.filter(matchFv);

      // Filter options
      let filterOpts = {
        ...(scopedActivity.target_kind === 'object' ? objectPresentation.filterOptions(overviewPresentation.rows) : {}),
        departments: [...new Set(filteredRows.map(function (i) { return i.department; }).filter(Boolean))].sort(function (a, b) { return a.localeCompare(b, 'zh-CN'); }),
        identities: [...new Set(filteredRows.map(function (i) { return i.identity; }).filter(Boolean))].sort(function (a, b) { return a.localeCompare(b, 'zh-CN'); }),
        workGroups: [...new Set(filteredRows.map(function (i) { return i.workGroup || DEFAULT_WORK_GROUP; }).filter(Boolean))].sort(function (a, b) { return a.localeCompare(b, 'zh-CN'); })
      };

      // Stats
      let scoredIds = acceptedTargetIds instanceof Set ? acceptedTargetIds : new Set();
      if (!(acceptedTargetIds instanceof Set)) {
        submittedByTarget.forEach(function (scorers, tid) { if (scorers.size > 0) scoredIds.add(tid); });
      }
      let recCount = 0;
      let midSet = new Set(overviewMembers.map(function (m) { return m.id; }));
      let memById = new Map(overviewMembers.map(function (m) { return [m.id, m]; }));
      submittedByTarget.forEach(function (scorers, tid) {
        if (!midSet.has(tid)) return;
        let tm = memById.get(tid);
        if (tm && matchFv({ ...tm, workGroup: tm.workGroup || DEFAULT_WORK_GROUP })) {
          recCount += scorers.size;
        }
      });

      // Compute completedMembers (scorers who finished all expected tasks)
      let scorerSub = new Map();
      submittedByTarget.forEach(function (scorers) {
        scorers.forEach(function (sk) { scorerSub.set(sk, (scorerSub.get(sk) || 0) + 1); });
      });
      let completed = 0;
      const scorerMembers = scopedActivity.target_kind === 'object' ? await participantService.listParticipants(orgId, granularity) : mems;
      const normalizedScorers = scopedActivity.target_kind === 'object'
        ? scorerMembers.map(item => normalizeMember(item, orgLk))
        : scorerMembers;
      const scorerById = new Map(normalizedScorers.map(row => [safeString(row.id), row]));
      const scorerFilterActive = !isAllFilter(filters.department)
        || !isAllFilter(filters.identity)
        || !isAllFilter(filters.workGroup);
      scorerExpectedCount.forEach(function (expCount, sk) {
        const scorer = scorerById.get(sk);
        const matchesScorer = scopedActivity.target_kind === 'object'
          || !scorerFilterActive
          || (scorer && matchFv({
            ...scorer,
            workGroup: scorer.workGroup || DEFAULT_WORK_GROUP
          }));
        if ((!access || scorer && access.task(scorer))
          && matchesScorer
          && Number(expCount || 0) > 0
          && (scorerSub.get(sk) || 0) >= expCount) completed++;
      });

      let scopedUnknownRatio = unknownRatioSummary;
      if (typeof buildUnknownRatioSummaryForTargets === 'function') {
        scopedUnknownRatio = buildUnknownRatioSummaryForTargets(
          calculationGroups || [],
          unknownRatioPolicyRows || [],
          new Set(filteredRows.map(row => safeString(row.targetId || row.id)))
        );
      }
      let overviewStats = {
        totalMembers: filteredRows.length,
        scoredMembers: filteredRows.filter(function (r) { return scoredIds.has(safeString(r.targetId || r.id)); }).length,
        recordCount: recCount,
        completedMembers: completed,
        unknownRatio: scopedUnknownRatio
      };

      const skippedRecords = buildSkippedRecordsReport(diagnostics,
        new Map(overviewMembers.map(function (m) { return [safeString(m.id), safeString(m.name)]; })));

      // Cache and return
      if (!access) await setCachedOverview(cacheKey, {
        historicalIntegrityVerified: true,
        resultSchemaVersion: RESULT_OVERVIEW_SCHEMA_VERSION,
        overviewRows: filteredRows,
        needsAssignmentDisambiguation: overviewPresentation.needsAssignmentDisambiguation,
        stats: overviewStats,
        filterOptions: filterOpts,
        activity: actBrief,
        skippedRecords
      }, cacheStartedAt);

      const sortedRows = sortResultRows(filteredRows, sortMode, 'finalScore');
      const pageResult = paginateResultRows(sortedRows, offset, pageSize, { unlimited: !paginationRequested });
      return respondScoringResponse(res, {
        status: 'success',
        activity: actBrief,
        overviewRows: pageResult.rows,
        needsAssignmentDisambiguation: overviewPresentation.needsAssignmentDisambiguation,
        stats: overviewStats,
        filterOptions: filterOpts,
        skippedRecords,
        dataType,
        pagination: pageResult.pagination
      });
    }

    // ── Non-overview dataTypes: load full data ──
    const currentTemplateWeights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(
      activityId, orgId, undefined, dataType === 'calculation'
    );
    // 单条评分明细：只查这一条记录和它的答案，不再为了看一条记录全量重扫整个活动。
    if (dataType === 'recordDetail') {
      if (!recordId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_52a76c0da1 });
      const recordRow = await scoreRecordModel.getById(recordId);
      if (!recordRow || safeString(recordRow.activity_id) !== activityId || access && !access.record(recordRow.id)) {
        return respondScoringResponse(res, { status: 'not_found', message: localeCopy.copy_c173b07ef3 });
      }
      const detailGranularity = participantService.normalizeGranularity();
      const answerRows = await scoreAnswerModel.getByRecordIds([recordId]);
      const recordWithAnswers = enrichScoreRecords([Object.assign({}, recordRow, {
        answers: answerRows.map((item) => ({
          questionIndex: item.question_index,
          score: Number(item.score),
          isUnknown: item.is_unknown === true || Number(item.is_unknown) === 1,
          templateId: ''
        }))
      })], [], detailGranularity)[0];
      const detailInspection = inspectImmutableRecords([recordWithAnswers], activityId);
      const record = detailInspection.records[0];
      if (!record) {
        const reasons = Object.keys(detailInspection.diagnostics.reasons || {});
        return respondScoringResponse(res, {
          status: 'snapshot_unavailable',
          dataType,
          skippedRecords: buildSkippedRecordsReport(detailInspection.diagnostics),
          message: skippedReasonText(reasons[0])
        });
      }
      const templates = getRecordTemplateScores(record, currentTemplateWeights).map((template) => ({
        ...template,
        templateName: safeString(template.templateName),
        weightedScore: template.score * template.weight
      }));
      const ansArr = Array.isArray(record.answers) ? record.answers : [];
      const excludedByRequireAll = await isRecordExcludedByRequireAll(record, activityId);
      const answerByIndex = new Map(ansArr.map((item, index) => [
        String(item.questionIndex != null ? item.questionIndex : index + 1),
        {
          score: toNumber(item.score, 0),
          isUnknown: item.isUnknown === true
        }
      ]));
      const answerGroups = templates.map((tpl) => ({
        templateId: tpl.templateId,
        templateName: tpl.templateName,
        weight: tpl.weight,
        score: roundScore(tpl.score),
        weightedScore: roundScore(tpl.weightedScore),
        unknownRatioRules: tpl.unknownRatioRules || [],
        unknownCount: tpl.unknownCount,
        unknownEligibleCount: tpl.unknownEligibleCount,
        unknownPercent: tpl.unknownPercent,
        questions: (tpl.questions || []).map((question, qi) => {
          const raw = question.globalQuestionIndex != null ? question.globalQuestionIndex : question.questionIndex;
          const answer = answerByIndex.get(String(raw)) || { score: 0, isUnknown: false };
          return {
            questionIndex: qi + 1,
            question: safeString(question.question),
            scoreLabel: safeString(question.scoreLabel),
            weight: toNumber(question.weight, 1),
            allowUnknown: question.allowUnknown === true,
            minValue: toNumber(question.minValue, 0),
            maxValue: toNumber(question.maxValue, 0),
            stepValue: toNumber(question.stepValue, 0),
            scoreOptions: scoreOptionsTool.storedScoreOptions(question.scoreOptions),
            score: answer.score,
            isUnknown: answer.isUnknown
          };
        })
      }));
      return respondScoringResponse(res, {
        status: 'success',
        dataType,
        recordDetail: {
          recordId: safeString(record.id),
          scorer: {
            id: safeString(record.scorerId), name: safeString(record.scorerName),
            assignmentId: safeString(record.scorerAssignmentId), personId: safeString(record.scorerPersonId),
            studentId: safeString(record.scorerStudentId), identity: safeString(record.scorerIdentity)
          },
          target: record.targetKind === 'object' ? objectPresentation.project({ objectId: record.targetObjectId, name: record.targetName, groupName: record.targetGroupName, description: record.targetDescription, sourceType: record.targetSourceType, sourceId: record.targetSourceId }) : {
            id: safeString(record.targetId), name: safeString(record.targetName),
            assignmentId: safeString(record.targetAssignmentId), personId: safeString(record.targetPersonId),
            studentId: safeString(record.targetStudentId), identity: safeString(record.targetIdentity)
          },
          submittedAt: record.submittedAt || null,
          templates: answerGroups,
          rawAnswers: ansArr.map((item, index) => ({
            questionIndex: item.questionIndex != null ? item.questionIndex : index + 1,
            score: toNumber(item.score, 0),
            isUnknown: item.isUnknown === true
          })),
          excludedByRequireAll,
          historicalRuleUnavailable: false,
          immutableSnapshot: true
        }
      });
    }

    // 某人评分列表：只查这个被评分人的记录。不加载答案、不计算分数、不扫整个活动，
    // 所以点开一位同学是毫秒级；每题分数与总分只在点进单条明细时才计算。
    if (dataType === 'targetRecords') {
      if (!targetId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_aa47fc241f });
      const granularity = participantService.normalizeGranularity();
      const [allTargetRows, targetDirectoryRaw, scorerDirectoryRaw, orgLookups] = await Promise.all([
        scoreRecordModel.getByTarget(activityId, targetId),
        scoringTargets.listTargets(orgId, scopedActivity),
        scopedActivity.target_kind === 'object'
          ? participantService.listParticipants(orgId, granularity)
          : Promise.resolve(null),
        fetchOrgLookups(orgId)
      ]);
      const activeRules = await loadActiveRulesForResultCompletion(activityId, orgLookups);
      const targetRowsRaw = access ? access.records(allTargetRows) : allTargetRows;
      const targetDiagnostics = { totalRecords: targetRowsRaw.length, acceptedRecords: 0, skippedRecords: 0, reasons: {}, records: [] };
      const acceptedRows = [];
      const acceptedRecordsForExclusion = [];
      for (const row of targetRowsRaw) {
        const validation = validateCalculationSnapshot(row, activityId);
        if (!validation.ok) {
          targetDiagnostics.skippedRecords += 1;
          targetDiagnostics.reasons[validation.reason] = (targetDiagnostics.reasons[validation.reason] || 0) + 1;
          if (targetDiagnostics.records.length < 50) {
            targetDiagnostics.records.push({ recordId: safeString(row.id), reason: validation.reason });
          }
          continue;
        }
        targetDiagnostics.acceptedRecords += 1;
        const snapshot = validation.snapshot;
        const scorerContext = snapshot.scorer.context || {};
        const department = safeString(scorerContext.department);
        const identity = safeString(scorerContext.identityCategory);
        const acceptedRow = {
          recordId: safeString(row.id),
          targetId: safeString(snapshot.target.participantId),
          scorerKey: safeString(snapshot.scorer.participantId),
          scorerId: safeString(snapshot.scorer.participantId),
          scorerName: safeString(scorerContext.name),
          scorerStudentId: safeString(scorerContext.studentId),
          scorerDepartment: department,
          scorerIdentity: identity,
          scorerWorkGroup: safeString(scorerContext.workGroup),
          scorerHistoricalAssignmentUnavailable: false,
          scorerCategoryLabel: [department, identity].filter(Boolean).join(' / ') || localeCopy.copy_4c1e73aff1,
          submittedAt: row.submitted_at || null,
          status: 'completed',
          statusText: scoringCopy.statusCompleted,
          excludedByRequireAll: false
        };
        acceptedRows.push(acceptedRow);
        acceptedRecordsForExclusion.push({
          ...row,
          calculationSnapshot: snapshot
        });
      }
      let excludedTargetRecordIds;
      if (typeof scoreRecordModel.getByScorerSubjects === 'function') {
        const scorerSubjectKeys = acceptedRecordsForExclusion
          .filter((record) => record.calculationSnapshot.clause.requireAllComplete === true)
          .map((record) => safeString(record.calculationSnapshot.scorer && record.calculationSnapshot.scorer.subjectKey))
          .filter(Boolean);
        const relatedRows = await scoreRecordModel.getByScorerSubjects(scorerSubjectKeys, activityId);
        excludedTargetRecordIds = collectRequireAllExcludedRecordIds(
          acceptedRecordsForExclusion,
          relatedRows,
          activityId
        );
      } else {
        excludedTargetRecordIds = new Set();
        for (const record of acceptedRecordsForExclusion) {
          if (await isRecordExcludedByRequireAll(record, activityId)) {
            excludedTargetRecordIds.add(safeString(record.id));
          }
        }
      }
      acceptedRows.forEach((row) => {
        row.excludedByRequireAll = excludedTargetRecordIds.has(safeString(row.recordId));
        row.status = row.excludedByRequireAll ? 'inactive' : 'completed';
        row.statusText = row.excludedByRequireAll ? scoringCopy.statusInactive : scoringCopy.statusCompleted;
      });
      // 这位同学的记录都不可用时，明确说明依据缺失，而不是假装“没有评分记录”。
      const targetFailure = targetRowFailure(targetDiagnostics);
      if (targetFailure) {
        return respondScoringResponse(res, Object.assign({}, targetFailure, {
          dataType,
          message: targetFailure.status === 'historical_snapshot_missing'
            ? localeCopy.historicalSnapshotMissing
            : localeCopy.historicalSnapshotInvalid
        }));
      }
      const targetDirectory = targetDirectoryRaw.map((item) => normalizeMember(item, orgLookups));
      const scorerDirectory = (scorerDirectoryRaw || targetDirectoryRaw)
        .map((item) => normalizeMember(item, orgLookups));
      const currentTaskData = buildTaskData(scorerDirectory, activeRules, [], {
        targetMembers: targetDirectory,
        targetId
      });
      const resolveScorerKey = createScorerKeyResolver(scorerDirectory);
      const recordByScorer = new Map();
      acceptedRows.forEach((row) => {
        const key = resolveScorerKey({ scorerId: row.scorerKey }) || row.scorerKey;
        if (!recordByScorer.has(key)) recordByScorer.set(key, row);
      });
      const expectedByScorer = new Map();
      currentTaskData.expectedPairs.forEach((task) => {
        if (!expectedByScorer.has(task.scorerKey)) expectedByScorer.set(task.scorerKey, task);
      });
      const targetRecordRows = [];
      expectedByScorer.forEach((task, scorerKey) => {
        const recordRow = recordByScorer.get(scorerKey);
        if (recordRow) {
          targetRecordRows.push({ ...recordRow, historicalOnly: false });
          return;
        }
        targetRecordRows.push({
          recordId: '', targetId,
          scorerKey: task.scorerKey, scorerId: task.scorerId, scorerName: task.scorerName,
          scorerStudentId: task.scorerStudentId,
          scorerDepartment: safeString(task.scorerDepartment),
          scorerIdentity: safeString(task.scorerIdentity),
          scorerWorkGroup: safeString(task.scorerWorkGroup),
          scorerHistoricalAssignmentUnavailable: false,
          scorerCategoryLabel: [safeString(task.scorerDepartment), safeString(task.scorerIdentity)]
            .filter(Boolean).join(' / ') || localeCopy.copy_4c1e73aff1,
          submittedAt: null,
          status: 'pending',
          statusText: localeCopy.copy_8d112a0e5f,
          excludedByRequireAll: false,
          historicalOnly: false
        });
      });
      recordByScorer.forEach((recordRow, scorerKey) => {
        if (expectedByScorer.has(scorerKey)) return;
        targetRecordRows.push({ ...recordRow, historicalOnly: true });
      });
      targetRecordRows.sort((left, right) => {
        if (left.status !== right.status) {
          if (left.status === 'pending') return -1;
          if (right.status === 'pending') return 1;
        }
        return String(left.scorerName || '').localeCompare(String(right.scorerName || ''), 'zh-CN');
      });
      return respondScoringResponse(res, {
        status: 'success',
        dataType,
        activity: {
          id: scopedActivity.id,
          name: safeString(scopedActivity.name),
          description: safeString(scopedActivity.description)
        },
        targetRecordRows,
        stats: {
          recordCount: acceptedRows.length,
          expectedScorerCount: expectedByScorer.size,
          pendingScorerCount: targetRecordRows.filter((row) => row.status === 'pending').length
        },
        pagination: {
          offset: 0,
          nextOffset: targetRecordRows.length,
          total: targetRecordRows.length,
          hasMore: false,
          returnedCount: targetRecordRows.length
        }
      });
    }

    const granularity = participantService.normalizeGranularity();
    const [membersRaw, recordsRaw, orgLookups, activityUnknownRatioPolicy] = await Promise.all([
      scoringTargets.listTargets(orgId, scopedActivity),
      scoreRecordModel.getByActivity(activityId),
      fetchOrgLookups(orgId),
      activityUnknownRatioPolicyModel.getByActivity(orgId, activityId)
    ]);

    const normalizedTargetDirectory = membersRaw.map((item) => normalizeMember(item, orgLookups));
    const members = normalizedTargetDirectory.filter(row => !access || access.target(row));
    // “某人评分列表 / 评分人完成度”只看谁给谁评了分，不需要答案，省掉整活动的答案读取。
    const needsAnswers = dataType !== 'targetRecords' && dataType !== 'scorerTargets';
    const visibleRecords = access ? access.records(recordsRaw) : recordsRaw;
    const recordsWithAnswers = needsAnswers
      ? await enrichRecordsWithAnswers(visibleRecords)
      : visibleRecords.map((record) => Object.assign({}, record, { answers: [] }));
    const enrichedRecords = enrichScoreRecords(recordsWithAnswers, members, granularity);
    const inspection = inspectImmutableRecords(enrichedRecords, activityId, { skipAnswerCheck: !needsAnswers });
    // 逐条跳过坏记录：只有整场一条可用记录都没有时才明确失败，避免显示成 0 分。
    const historicalFailure = getHistoricalSnapshotFailure(inspection.diagnostics);
    if (historicalFailure && !inspection.diagnostics.acceptedRecords) {
      return respondScoringResponse(res, Object.assign({}, historicalFailure, {
        message: historicalFailure.status === 'historical_snapshot_missing'
          ? localeCopy.historicalSnapshotMissing
          : localeCopy.historicalSnapshotInvalid
      }));
    }
    const records = inspection.records;
    const activityBrief = { id: scopedActivity.id, targetKind: scopedActivity.target_kind || 'person', name: safeString(scopedActivity.name), description: safeString(scopedActivity.description) };
    const taskRecords = access ? inspectImmutableRecords(enrichScoreRecords(recordsRaw.map(record => ({ ...record, answers: [] })), [], granularity), activityId, { skipAnswerCheck: true }).records : records;
    const taskData = buildImmutableTaskData(taskRecords);
    const activeRules = await loadActiveRulesForResultCompletion(activityId, orgLookups);
    const scorerDirectoryRaw = scopedActivity.target_kind === 'object'
      ? await participantService.listParticipants(orgId, granularity)
      : membersRaw;
    const scorerDirectory = scorerDirectoryRaw.map((item) => normalizeMember(item, orgLookups));
    // 当前任务不要求补评失效对象，历史结果和分数仍保留提交时的快照。
    const objectTasks = scopedActivity.target_kind === 'object' && ['completion', 'scorerTargets'].includes(dataType);
    const currentTaskData = buildTaskData(scorerDirectory, activeRules, taskRecords, {
      targetMembers: objectTasks ? normalizedTargetDirectory.filter((_, index) => membersRaw[index].isAvailable !== false) : normalizedTargetDirectory
    });
    let completionData = currentTaskData.scorerTaskRows.length || objectTasks
      ? Object.assign({}, currentTaskData, { excludedRecordIds: taskData.excludedRecordIds })
      : taskData;
    if (access) {
      completionData.scorerTaskRows = completionData.scorerTaskRows.filter(row => access.task(row));
      const visibleScorers = new Set(completionData.scorerTaskRows.map(row => row.scorerKey));
      completionData.expectedPairs = (completionData.expectedPairs || []).filter(row => visibleScorers.has(row.scorerKey));
    }
    const resolveScorerKey = (record) => safeString(
      record && record.calculationSnapshot && record.calculationSnapshot.scorer.participantId
    );
    const memberByScorerKey = new Map(completionData.scorerTaskRows.map((row) => [safeString(row.scorerKey), row]));

    // pairTaskByKey: "ruleId::targetId::scorerKey" → expectedPair (replaces findExpectedPairTask)
    let pairTaskByKey = new Map();
    if (completionData.expectedPairs) {
      completionData.expectedPairs.forEach(function (task) {
        pairTaskByKey.set(task.targetId + '::' + task.scorerKey, task);
      });
    }

    // ── Inline findExpectedPairTask (O(1) Map lookup) ──
    function lookupExpectedTask(record, scorerKey) {
      let tId = safeString(record.targetId);
      return pairTaskByKey.get(tId + '::' + scorerKey) || null;
    }

    // ── Unified activity-level stats (same meaning across all dataType views) ──
    const excludedRecordIds = taskData.excludedRecordIds;
    const scoredTargetIds = new Set();
    records.forEach((record) => {
      if (!excludedRecordIds.has(safeString(record.id))) scoredTargetIds.add(safeString(record.targetId));
    });
    const baseStats = {
      totalMembers: members.length,
      scoredMembers: members.filter((m) => scoredTargetIds.has(safeString(m.id))).length,
      recordCount: records.length,
      completedMembers: completionData.scorerTaskRows.filter((s) =>
        toNumber(s.expectedCount, 0) > 0 && toNumber(s.pendingCount, 0) === 0
      ).length
    };

    if (dataType === 'scorerTargets') {
      if (!scorerKey) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_66565f7cf6 });
      if (access && !memberByScorerKey.has(scorerKey)) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });
      const expectedTargets = new Map();
      (completionData.expectedPairs || []).forEach((pair) => {
        if (pair.scorerKey !== scorerKey) return;
        if (!expectedTargets.has(pair.targetId)) expectedTargets.set(pair.targetId, {
          targetId: pair.targetId, targetName: pair.targetName, targetStudentId: pair.targetStudentId,
          targetDepartment: pair.targetDepartment, targetIdentity: pair.targetIdentity,
          targetWorkGroup: pair.targetWorkGroup || DEFAULT_WORK_GROUP,
          targetKind: pair.targetKind || 'person',
          targetObjectId: pair.targetObjectId || null,
          targetGroupName: pair.targetGroupName || '',
          targetSourceType: pair.targetSourceType || '',
          targetSourceId: pair.targetSourceId || '',
          targetHistoricalAssignmentUnavailable: false
        });
      });
      const submittedRecordMap = new Map();
      taskRecords.forEach((record) => {
        const recordScorerKey = resolveScorerKey(record);
        if (recordScorerKey !== scorerKey) return;
        const tid = safeString(record.targetId);
        if (!submittedRecordMap.has(tid)) submittedRecordMap.set(tid, record);
      });
      const scorerMember = memberByScorerKey.get(scorerKey) || {};
      const scorerTargetRows = Array.from(expectedTargets.values()).map((target) => {
        const submittedRecord = submittedRecordMap.get(target.targetId);
        const isSubmitted = submittedRecordMap.has(target.targetId);
        const excludedByRequireAll = Boolean(isSubmitted && excludedRecordIds.has(safeString(submittedRecord.id)));
        return {
          targetId: target.targetId, targetName: target.targetName, targetStudentId: target.targetStudentId,
          targetDepartment: target.targetDepartment, targetIdentity: target.targetIdentity,
          targetWorkGroup: target.targetWorkGroup,
          targetKind: target.targetKind, targetObjectId: target.targetObjectId,
          targetGroupName: target.targetGroupName,
          targetSourceType: target.targetSourceType, targetSourceId: target.targetSourceId,
          targetHistoricalAssignmentUnavailable: target.targetHistoricalAssignmentUnavailable,
          status: isSubmitted ? (excludedByRequireAll ? 'inactive' : 'submitted') : 'pending',
          statusText: isSubmitted
            ? (excludedByRequireAll ? scoringCopy.statusInactive : localeCopy.copy_0274004bba)
            : localeCopy.copy_6efdc6ebba,
          statusClass: isSubmitted
            ? (excludedByRequireAll ? 'status-inactive' : 'status-completed')
            : 'status-pending',
          excludedByRequireAll,
          recordId: isSubmitted ? safeString(submittedRecord.id) : ''
        };
      }).sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return String(a.targetName).localeCompare(String(b.targetName), 'zh-CN');
      });
      // 规则范围调整或岗位离任后，已经提交的记录仍要能从原评分人查看，
      // 不能因当前任务已不存在就从历史列表中消失。
      submittedRecordMap.forEach((record, targetId) => {
        if (expectedTargets.has(targetId)) return;
        const missingAssignment = record.targetHistoricalAssignmentUnavailable === true;
        const excludedByRequireAll = excludedRecordIds.has(safeString(record.id));
        scorerTargetRows.push({
          targetId,
          targetName: safeString(record.targetName),
          targetStudentId: safeString(record.targetStudentId),
          targetDepartment: safeString(record.targetDepartment),
          targetIdentity: safeString(record.targetIdentityCategory || record.targetIdentity),
          targetWorkGroup: safeString(record.targetWorkGroup),
          targetKind: record.targetKind || 'person',
          targetObjectId: record.targetObjectId || null,
          targetGroupName: safeString(record.targetGroupName),
          targetSourceType: safeString(record.targetSourceType),
          targetSourceId: safeString(record.targetSourceId),
          targetHistoricalAssignmentUnavailable: missingAssignment,
          status: excludedByRequireAll ? 'inactive' : 'submitted',
          statusText: excludedByRequireAll ? scoringCopy.statusInactive : localeCopy.copy_0274004bba,
          statusClass: excludedByRequireAll ? 'status-inactive' : 'status-completed',
          excludedByRequireAll,
          historicalOnly: true,
          recordId: safeString(record.id)
        });
      });
      return respondScoringResponse(res, { status: 'success', activity: activityBrief, scorerName: scorerMember ? scorerMember.name : scorerKey, scorerTargetRows });
    }

    if (dataType === 'completion') {
      // Use completionData.scorerTaskRows directly (already pre-mapped member→row, no .find() needed)
      const scorerPresentation = decorateAssignmentRows(completionData.scorerTaskRows);
      const allScorerRows = scorerPresentation.rows;
      const filteredRows = filterScorerRows(allScorerRows, filters);

      // Filter-aware stats (same dimension logic as overview: scoredMembers/recordCount by TARGET,
      // completedMembers by SCORER attributes)
      const deptF = safeString(filters.department);
      const identF = safeString(filters.identity);
      const wgF = safeString(filters.workGroup);
      const stats = {
        totalMembers: filteredRows.length,
        scoredMembers: members.filter((m) => scoredTargetIds.has(safeString(m.id)) &&
          (isAllFilter(deptF) || safeString(m.department) === deptF) &&
          (isAllFilter(identF) || safeString(m.identity) === identF) &&
          (isAllFilter(wgF) || safeString(m.workGroup || DEFAULT_WORK_GROUP) === wgF)
        ).length,
        recordCount: records.filter((r) =>
          (isAllFilter(deptF) || safeString(r.targetDepartment) === deptF) &&
          (isAllFilter(identF) || safeString(r.targetIdentity) === identF) &&
          (isAllFilter(wgF) || safeString(r.targetWorkGroup || DEFAULT_WORK_GROUP) === wgF)
        ).length,
        completedMembers: completionData.scorerTaskRows.filter((s) =>
          (isAllFilter(deptF) || safeString(s.department) === deptF) &&
          (isAllFilter(identF) || safeString(s.identity) === identF) &&
          (isAllFilter(wgF) || safeString(s.workGroup || DEFAULT_WORK_GROUP) === wgF) &&
          toNumber(s.expectedCount, 0) > 0
        ).filter((s) => toNumber(s.pendingCount, 0) === 0).length
      };

      const filterOptions = {
        departments: [...new Set(filteredRows.map((i) => i.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
        identities: [...new Set(filteredRows.map((i) => i.identity).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
        workGroups: [...new Set(filteredRows.map((i) => i.workGroup || DEFAULT_WORK_GROUP).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
      };
      if (departmentName) {
        const deptRows = filteredRows.filter((r) => safeString(r.department) === departmentName).sort((a, b) => { if (a.pendingCount !== b.pendingCount) return b.pendingCount - a.pendingCount; return String(a.scorerName).localeCompare(String(b.scorerName), 'zh-CN'); });
        return respondScoringResponse(res, {
          status: 'success', activity: activityBrief, scorerCompletionRows: deptRows, stats, filterOptions,
          needsAssignmentDisambiguation: scorerPresentation.needsAssignmentDisambiguation
        });
      }
      return respondScoringResponse(res, {
        status: 'success', activity: activityBrief,
        scorerCompletionRows: filteredRows,
        needsAssignmentDisambiguation: scorerPresentation.needsAssignmentDisambiguation,
        completionBoards: { departments: buildCompletionBoard(filteredRows, 'department', true) },
        stats,
        filterOptions
      });
    }

    // Standard data types: overview, calculation, detail, records
    const needsRecords = dataType === 'records';
    const needsDetail = dataType === 'detail';
    const needsCalculation = dataType === 'calculation' || dataType === 'overview';

    const detailRows = [];
    const recordRows = [];

    records.forEach((record) => {
      const targetBase = record.targetKind === 'object' ? { ...objectPresentation.project({ objectId: record.targetObjectId, name: record.targetName, groupName: record.targetGroupName, description: record.targetDescription, sourceType: record.targetSourceType, sourceId: record.targetSourceId }), targetId: record.targetId } : {
        targetId: safeString(record.targetId), assignmentId: safeString(record.targetAssignmentId),
        personId: safeString(record.targetPersonId), assignmentNature: safeString(record.targetAssignmentNature),
        assignmentLabel: safeString(record.targetAssignmentLabel),
        historicalAssignmentUnavailable: record.targetHistoricalAssignmentUnavailable === true,
        departmentId: safeString(record.targetDepartmentId),
        identityCategoryId: safeString(record.targetIdentityCategoryId || record.targetIdentityId),
        identityId: safeString(record.targetIdentityCategoryId || record.targetIdentityId),
        workGroupId: safeString(record.targetWorkGroupId),
        name: safeString(record.targetName), studentId: safeString(record.targetStudentId),
        department: safeString(record.targetDepartment),
        identityCategory: safeString(record.targetIdentityCategory || record.targetIdentity),
        identity: safeString(record.targetIdentityCategory || record.targetIdentity),
        workGroup: record.targetHistoricalAssignmentUnavailable ? '' : safeString(record.targetWorkGroup || DEFAULT_WORK_GROUP)
      };

      // 历史记录只使用写入时的岗位快照和原规则引用，调岗、离任或字典改名
      // 都不得重写或隐藏已经发生的评分事实。
      const scorerDepartmentId = safeString(record.scorerDepartmentId);
      const scorerIdentityId = safeString(record.scorerIdentityId);
      const scorerCategoryKey = `${scorerDepartmentId}::${scorerIdentityId}`;
      const historicalRuleUnavailable = false;
      const signatureStale = false;

      const scorerDepartment = safeString(record.scorerDepartment);
      const scorerIdentity = safeString(record.scorerIdentityCategory || record.scorerIdentity);
      const scorerCategoryLabel = record.scorerHistoricalAssignmentUnavailable
        ? ''
        : ([scorerDepartment, scorerIdentity].filter(Boolean).join(' / ') || localeCopy.copy_4c1e73aff1);
      const scorerHistoricalFields = {
        scorerAssignmentLabel: safeString(record.scorerAssignmentLabel),
        scorerHistoricalAssignmentUnavailable: record.scorerHistoricalAssignmentUnavailable === true
      };
      const rsk = resolveScorerKey(record);
      const expectedTask = lookupExpectedTask(record, rsk);
      const sk = safeString((expectedTask && expectedTask.scorerKey) || rsk || record.scorerId);
      const excludedByRequireAll = excludedRecordIds.has(safeString(record.id));

      if (needsRecords) {
        const tplScores = getRecordTemplateScores(record, currentTemplateWeights);
        const tplSummary = tplScores.map((item) => (
          `${safeString(item.templateName)} × ${toNumber(item.weight, 0)}`
        )).filter(Boolean).join('；');
        recordRows.push({ recordId: safeString(record.id), activityId, activityName: activityBrief.name, scorerKey: sk, scorerId: safeString(record.scorerId), scorerName: safeString(record.scorerName), scorerStudentId: safeString(record.scorerStudentId), scorerDepartment, scorerIdentity, scorerWorkGroup: safeString(record.scorerWorkGroup || ''), scorerCategoryLabel, ...scorerHistoricalFields, ...targetBase, templateSummary: tplSummary, submittedAt: record.submittedAt || null, excludedByRequireAll, signatureStale: false, historicalRuleUnavailable });
        return;
      }

      const tplScores = getRecordTemplateScores(record, currentTemplateWeights);
      if (needsDetail && !tplScores.length) {
        detailRows.push({
          ...targetBase,
          scorerId: safeString(record.scorerId),
          scorerName: safeString(record.scorerName),
          scorerStudentId: safeString(record.scorerStudentId),
          scorerDepartment,
          scorerIdentity,
          scorerCategoryLabel,
          ...scorerHistoricalFields,
          ruleId: safeString(record.ruleId),
          recordId: safeString(record.id),
          templateId: '',
          templateName: '',
          weight: null,
          templateScore: null,
          weightedScore: null,
          submittedAt: record.submittedAt || null,
          excludedByRequireAll,
          signatureStale: true,
          historicalRuleUnavailable: true
        });
      }
      tplScores.forEach((tplItem) => {
        const cfg = tplItem;
        const tplName = safeString(tplItem.templateName);
        const weight = toNumber(tplItem.weight, 0);
        const tplScore = toNumber(tplItem.score, 0);

        if (needsDetail) {
          detailRows.push({ ...targetBase, scorerId: safeString(record.scorerId), scorerName: safeString(record.scorerName), scorerStudentId: safeString(record.scorerStudentId), scorerDepartment, scorerIdentity, scorerCategoryLabel, ...scorerHistoricalFields, ruleId: safeString(record.ruleId), recordId: safeString(record.id), templateId: tplItem.templateId, templateName: tplName, weight, templateScore: tplScore, weightedScore: roundScore(tplScore * weight), submittedAt: record.submittedAt || null, excludedByRequireAll, signatureStale, historicalRuleUnavailable });
        }
      });
    });


    // 计分明细与总分速览共用同一套分组结果（scoreCalc 是唯一算法来源）。
    let calculationRows = [];
    if (needsCalculation) {
      const targetMetaById = new Map();
      const scorerMetaByKey = new Map();
      const templateNameById = new Map();
      records.forEach((record) => {
        const tid = safeString(record.targetId);
        if (tid && !targetMetaById.has(tid)) {
          targetMetaById.set(tid, record.targetKind === 'object' ? { ...objectPresentation.project({ objectId: record.targetObjectId, name: record.targetName, groupName: record.targetGroupName, description: record.targetDescription, sourceType: record.targetSourceType, sourceId: record.targetSourceId }), targetId: tid } : {
            targetId: tid,
            assignmentId: safeString(record.targetAssignmentId),
            personId: safeString(record.targetPersonId),
            assignmentNature: safeString(record.targetAssignmentNature),
            assignmentLabel: safeString(record.targetAssignmentLabel),
            historicalAssignmentUnavailable: record.targetHistoricalAssignmentUnavailable === true,
            departmentId: safeString(record.targetDepartmentId),
            identityCategoryId: safeString(record.targetIdentityCategoryId || record.targetIdentityId),
            identityId: safeString(record.targetIdentityCategoryId || record.targetIdentityId),
            workGroupId: safeString(record.targetWorkGroupId),
            name: safeString(record.targetName),
            studentId: safeString(record.targetStudentId),
            department: safeString(record.targetDepartment),
            identityCategory: safeString(record.targetIdentityCategory || record.targetIdentity),
            identity: safeString(record.targetIdentityCategory || record.targetIdentity),
            workGroup: record.targetHistoricalAssignmentUnavailable ? '' : safeString(record.targetWorkGroup || DEFAULT_WORK_GROUP)
          });
        }
        const scorerCategoryKey = safeString(record.scorerDepartmentId) + '::' + safeString(record.scorerIdentityId);
        if (!scorerMetaByKey.has(scorerCategoryKey)) {
          scorerMetaByKey.set(scorerCategoryKey, {
            scorerDepartment: safeString(record.scorerDepartment),
            scorerIdentity: safeString(record.scorerIdentityCategory || record.scorerIdentity),
            scorerCategoryLabel: record.scorerHistoricalAssignmentUnavailable
              ? ''
              : ([safeString(record.scorerDepartment), safeString(record.scorerIdentityCategory || record.scorerIdentity)]
                .filter(Boolean).join(' / ') || localeCopy.copy_4c1e73aff1),
            scorerAssignmentLabel: safeString(record.scorerAssignmentLabel),
            scorerHistoricalAssignmentUnavailable: record.scorerHistoricalAssignmentUnavailable === true
          });
        }
        const snapshot = record.calculationSnapshot || {};
        (Array.isArray(snapshot.templates) ? snapshot.templates : []).forEach((template) => {
          const templateKey = safeString(template.templateId);
          if (templateKey && !templateNameById.has(templateKey)) {
            templateNameById.set(templateKey, safeString(template.templateName));
          }
        });
      });
      const calculationOptions = {
        includeCounts: true,
        currentTemplateWeights
      };
      if (activeRules.length) {
        calculationOptions.expectedTemplateWeightsByTarget = buildExpectedTemplateWeightsFromTasks(
          completionData,
          normalizedTargetDirectory,
          currentTemplateWeights
        );
      }
      const groupResult = await listScoreCalculationGroups(activityId, orgId, calculationOptions);
      calculationRows = (groupResult.groups || []).filter(group => !access || access.target(targetMetaById.get(safeString(group.targetId)) || { id: group.targetId })).map((group) => {
        const targetMeta = targetMetaById.get(safeString(group.targetId)) || {};
        const scorerMeta = scorerMetaByKey.get(safeString(group.scorerGroupKey)) || {};
        return Object.assign({}, targetMeta, scorerMeta, {
          scorerCategoryKey: safeString(group.scorerGroupKey),
          templateId: safeString(group.templateId),
          templateName: templateNameById.get(safeString(group.templateId)) || '',
          weight: toNumber(group.weight, 0),
          method: safeString(group.method) || 'weighted_average',
          trimHigh: toNumber(group.trimHigh, 0),
          trimLow: toNumber(group.trimLow, 0),
          recordCount: Number(group.recordCount || 0),
          sumScore: toNumber(group.sumScore, 0),
          unknownCount: toNumber(group.unknownCount, 0),
          unknownEligibleCount: toNumber(group.unknownEligibleCount, 0),
          unknownRecordCount: toNumber(group.unknownRecordCount, 0),
          unknownPercent: toNumber(group.unknownPercent, 0),
          averageScore: toNumber(group.averageScore, 0),
          contributionScore: toNumber(group.contributionScore, 0)
        });
      });
    }

    let sourceForFilters = needsRecords ? recordRows : needsDetail ? detailRows : calculationRows;
    const targetPresentation = decorateAssignmentRows(sourceForFilters);
    sourceForFilters = targetPresentation.rows;

    // Use unified activity-level stats computed before dataType branches
    const scoredMembers = baseStats.scoredMembers;
    const recordCount = baseStats.recordCount;
    const completedMembers = baseStats.completedMembers;

    // Build response
    const buildFilterOptions = (rows) => ({
      departments: [...new Set(rows.map((i) => i.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
      identities: [...new Set(rows.map((i) => i.identity).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
      workGroups: [...new Set(rows.map((i) => i.workGroup || DEFAULT_WORK_GROUP).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
    });

    const deptF = safeString(filters.department);
    const identF = safeString(filters.identity);
    const wgF = safeString(filters.workGroup);
    const matchFilter = (row) => {
      if (scopedActivity.target_kind === 'object') return objectPresentation.matchesFilters(row, filters, isAllFilter);
      if (!isAllFilter(deptF) && safeString(row.department) !== deptF) return false;
      if (!isAllFilter(identF) && safeString(row.identity) !== identF) return false;
      if (!isAllFilter(wgF) && safeString(row.workGroup || DEFAULT_WORK_GROUP) !== wgF) return false;
      return true;
    };

    const sourceRows = sourceForFilters.filter(matchFilter);
    const filterOptions = { ...buildFilterOptions(sourceRows), ...(scopedActivity.target_kind === 'object' ? objectPresentation.filterOptions(sourceForFilters) : {}) };
    const skippedRecords = buildSkippedRecordsReport(inspection.diagnostics,
      new Map(records.map((record) => [safeString(record.id), safeString(record.targetName)])));

    // ── 统一分页：先筛选排序，再切页；不再逐行序列化整个响应估字节 ──
    const scoreFieldForSort = needsRecords ? 'submittedAt' : needsDetail ? 'weightedScore' : 'contributionScore';
    const defaultSort = needsRecords ? 'submitted_desc' : 'score_desc';
    const orderedRows = sortResultRows(sourceRows, safeString(sortMode) || defaultSort, scoreFieldForSort);
    const filteredTargetCount = new Set(
      sourceRows.map(row => safeString(row.targetId || row.id)).filter(Boolean)
    ).size;
    const basePayload = { status: 'success', activity: activityBrief, overviewRows: [], calculationRows, detailRows: needsDetail ? detailRows : [], recordRows: needsRecords ? recordRows : [], scorerCompletionRows: [], scorerTaskRows: completionData.scorerTaskRows, needsAssignmentDisambiguation: targetPresentation.needsAssignmentDisambiguation, completionBoards: { departments: [] }, stats: { totalMembers: filteredTargetCount, scoredMembers, recordCount, calculationItemCount: needsCalculation ? calculationRows.length : 0, completedMembers }, filterOptions, pagination: { offset, nextOffset: offset, total: 0, hasMore: false, returnedCount: 0 } };

    const filteredPayload = { ...basePayload };
    const rowField = needsRecords ? 'recordRows' : needsDetail ? 'detailRows' : needsCalculation ? 'calculationRows' : 'overviewRows';
    filteredPayload[rowField] = [];
    if (dataType !== 'detail') filteredPayload.detailRows = [];
    if (dataType !== 'records') filteredPayload.recordRows = [];
    if (dataType !== 'calculation') filteredPayload.calculationRows = [];

    const pageResult = paginateResultRows(orderedRows, offset, pageSize, { unlimited: !paginationRequested });
    filteredPayload[rowField] = pageResult.rows;
    filteredPayload.pagination = pageResult.pagination;
    filteredPayload.skippedRecords = skippedRecords;
    filteredPayload.dataType = dataType;
    filteredPayload.sortMode = sortMode;
    filteredPayload.stats.totalMembers = filteredTargetCount;
    // Recompute stats after filtering to respect department/identity/workGroup view
    filteredPayload.stats.scoredMembers = new Set(
      sourceRows.map((r) => safeString(r.targetId || r.id)).filter((tid) => scoredTargetIds.has(tid))
    ).size;
    filteredPayload.stats.recordCount = records.filter((r) => {
      if (scopedActivity.target_kind === 'object') return objectPresentation.matchesFilters(r, filters, isAllFilter);
      if (!isAllFilter(deptF) && safeString(r.targetDepartment) !== deptF) return false;
      if (!isAllFilter(identF) && safeString(r.targetIdentity) !== identF) return false;
      if (!isAllFilter(wgF) && safeString(r.targetWorkGroup || DEFAULT_WORK_GROUP) !== wgF) return false;
      return true;
    }).length;
    filteredPayload.stats.completedMembers = completionData.scorerTaskRows.filter((s) => {
      if (!isAllFilter(deptF) && safeString(s.department) !== deptF) return false;
      if (!isAllFilter(identF) && safeString(s.identity) !== identF) return false;
      if (!isAllFilter(wgF) && safeString(s.workGroup || DEFAULT_WORK_GROUP) !== wgF) return false;
      return toNumber(s.expectedCount, 0) > 0;
    }).filter((s) => toNumber(s.pendingCount, 0) === 0).length;
    const acceptedRecordsForFilteredTargets = records.filter((record) => {
      if (excludedRecordIds.has(safeString(record.id))) return false;
      if (scopedActivity.target_kind === 'object') {
        return objectPresentation.matchesFilters(record, filters, isAllFilter);
      }
      if (!isAllFilter(deptF) && safeString(record.targetDepartment) !== deptF) return false;
      if (!isAllFilter(identF) && safeString(record.targetIdentity) !== identF) return false;
      if (!isAllFilter(wgF) && safeString(record.targetWorkGroup || DEFAULT_WORK_GROUP) !== wgF) return false;
      return true;
    });
    filteredPayload.stats.unknownRatio = buildUnknownRatioSummary(
      acceptedRecordsForFilteredTargets,
      activityUnknownRatioPolicy
    );

    respondScoringResponse(res, filteredPayload);
  } catch (e) {
    // 结果接口曾把异常静默吞掉，线上出问题查不到任何记录；这里必须留下带上下文的错误日志。
    const failedActivityId = safeString(req.body && req.body.activityId);
    const failedDataType = safeString(req.body && req.body.dataType) || 'overview';
    if (req.logger && typeof req.logger.error === 'function') {
      req.logger.error('Get score results failed', {
        activityId: failedActivityId,
        dataType: failedDataType,
        requestBytes: Number((req.get && req.get('content-length')) || 0),
        error: safeString(e && e.message)
      });
    }
    respondScoringResponse(res, {
      status: 'error',
      dataType: failedDataType,
      message: safeString(e.message) || localeCopy.copy_c59ab1ce4a
    });
  }
}));

function buildCompletionBoard(rows, field, lean) {
  const boardMap = new Map();
  rows.filter((item) => Number(item.expectedCount || 0) > 0).forEach((item) => {
    const key = safeString(item[field]) || localeCopy.copy_2b4df49497;
    if (!boardMap.has(key)) boardMap.set(key, { groupName: key, memberCount: 0, completedCount: 0, pendingCount: 0, expectedTotal: 0, submittedTotal: 0, scorerRows: lean ? undefined : [] });
    const board = boardMap.get(key);
    const exp = toNumber(item.expectedCount, 0); const sub = toNumber(item.submittedCount, 0);
    board.memberCount += 1; board.completedCount += sub >= exp ? 1 : 0; board.pendingCount += sub >= exp ? 0 : 1;
    board.expectedTotal += exp; board.submittedTotal += sub;
    if (!lean) board.scorerRows.push({ ...item, pendingCount: Math.max(exp - sub, 0), completionRate: exp ? Number(((sub / exp) * 100).toFixed(2)) : 100 });
  });
  return Array.from(boardMap.values()).map((item) => ({ ...item, completionRate: item.memberCount ? Number(((item.completedCount / item.memberCount) * 100).toFixed(2)) : 100 })).sort((a, b) => String(a.groupName || '').localeCompare(String(b.groupName || ''), 'zh-CN'));
}

// exportScoreResults
router.post('/exportScoreResults', authorizedResultRead('export', async (req, res) => {
  try {
    const activityId = safeString(req.body.activityId);
    const reportType = safeString(req.body.reportType) || 'completion';
    const format = safeString(req.body.format) || 'csv';
    const filters = req.body.filters || {};

    if (!activityId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_c5ed87fa11 });
    const access = req.scoringAccess;
    const admin = access ? null : await ensureAdmin(req);
    if (!access && !admin) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const activity = await activityModel.selectedForRequest(req);
    if (!activity) return respondScoringResponse(res, { status: 'activity_not_found', message: localeCopy.copy_939db6a08b });
    const orgId = await getCurrentOrgId();
    const granularity = participantService.normalizeGranularity();
    const currentTemplateWeights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(
      activityId, orgId, undefined, reportType === 'overview'
    );
    const [membersRaw, recordsRaw, orgLookups] = await Promise.all([
      scoringTargets.listTargets(orgId, activity),
      scoreRecordModel.getByActivity(activityId),
      fetchOrgLookups()
    ]);

    const members = membersRaw.map((item) => normalizeMember(item, orgLookups));
    const recordsWithAnswers = await enrichRecordsWithAnswers(access ? access.records(recordsRaw) : recordsRaw);
    const enrichedRecords = enrichScoreRecords(recordsWithAnswers, members, granularity);
    const inspection = inspectImmutableRecords(enrichedRecords, activityId);
    const exportHistoricalFailure = getHistoricalSnapshotFailure(inspection.diagnostics);
    if (exportHistoricalFailure) {
      return respondScoringResponse(res, Object.assign({}, exportHistoricalFailure, {
        message: exportHistoricalFailure.status === 'historical_snapshot_missing'
          ? localeCopy.historicalSnapshotMissing
          : localeCopy.historicalSnapshotInvalid
      }));
    }
    const records = inspection.records;
    const taskRecords = access ? inspectImmutableRecords(enrichScoreRecords(recordsRaw.map(record => ({ ...record, answers: [] })), [], granularity), activityId, { skipAnswerCheck: true }).records : records;
    const taskData = buildImmutableTaskData(taskRecords);
    const activeRules = await loadActiveRulesForResultCompletion(activityId, orgLookups);
    const scorerDirectoryRaw = activity.target_kind === 'object'
      ? await participantService.listParticipants(orgId, granularity)
      : membersRaw;
    const scorerDirectory = scorerDirectoryRaw.map((item) => normalizeMember(item, orgLookups));
    const currentTaskData = buildTaskData(scorerDirectory, activeRules, taskRecords, {
      targetMembers: activity.target_kind === 'object' && reportType === 'completion'
        ? members.filter((_, index) => membersRaw[index].isAvailable !== false) : members
    });
    let completionData = currentTaskData.scorerTaskRows.length || (activity.target_kind === 'object' && reportType === 'completion')
      ? Object.assign({}, currentTaskData, { excludedRecordIds: taskData.excludedRecordIds })
      : taskData;
    if (access) {
      completionData.scorerTaskRows = completionData.scorerTaskRows.filter(row => access.task(row));
      const visibleScorers = new Set(completionData.scorerTaskRows.map(row => row.scorerKey));
      completionData.expectedPairs = (completionData.expectedPairs || []).filter(row => visibleScorers.has(row.scorerKey));
    }
    const currentRuleCompletion = summarizeScorerCompletionTaskData(currentTaskData);
    const activityName = safeString(activity.name);

    let rows = []; let headers = []; let fileName = activityName;

    if (reportType === 'overview') {
      // Use unified scoring engine (same as getScoreResults overview)
      const { computeValidScoreMap, getHistoricalSnapshotFailure } = require('../utils/scoreCalc');
      const {
        finalScoreMap,
        submittedByTarget,
        expectedByCount,
        targetSnapshots,
        diagnostics
      } = await computeValidScoreMap(activityId, orgId, {
        includeCounts: true,
        diagnosticRecordIds: access?.diagnosticRecordIds,
        currentTemplateWeights,
        ...(activeRules.length ? {
          // 与结果页一致，用活动完整规则确定计分权重。任务权限只限制可见任务，导出行仍由 access.target 核对。
          expectedTemplateWeightsByTarget: buildExpectedTemplateWeightsFromTasks(
            currentTaskData,
            members,
            currentTemplateWeights
          )
        } : {})
      });
      const historicalFailure = getHistoricalSnapshotFailure(diagnostics);
      if (historicalFailure) {
        return respondScoringResponse(res, Object.assign({}, historicalFailure, {
          message: historicalFailure.status === 'historical_snapshot_missing'
            ? localeCopy.historicalSnapshotMissing
            : localeCopy.historicalSnapshotInvalid
        }));
      }

      const currentTargetIds = new Set(members.map((member) => safeString(member.id)));
      const exportExpectedByCount = activeRules.length
        ? new Map(currentRuleCompletion.expectedByCount || [])
        : new Map(expectedByCount || []);
      if (activeRules.length) {
        (expectedByCount || new Map()).forEach((count, targetId) => {
          if (!currentTargetIds.has(safeString(targetId))) {
            exportExpectedByCount.set(targetId, Math.max(
              Number(exportExpectedByCount.get(targetId) || 0),
              Number(count || 0)
            ));
          }
        });
      }
      const exportTargetIds = new Set();
      exportExpectedByCount.forEach((_, targetId) => exportTargetIds.add(safeString(targetId)));
      targetSnapshots.forEach((_, targetId) => exportTargetIds.add(safeString(targetId)));
      finalScoreMap.forEach((_, targetId) => exportTargetIds.add(safeString(targetId)));
      submittedByTarget.forEach((_, targetId) => exportTargetIds.add(safeString(targetId)));
      rows = mergeHistoricalTargets(members, targetSnapshots).filter((row) =>
        (activity.target_kind === 'object' || exportTargetIds.has(safeString(row.id)))
        && (!access || access.target(row))
      ).map(function (m) {
        let scoreData = finalScoreMap.get(m.id);
        const hasFinalScore = Boolean(scoreData
          && scoreData.hasFinalScore !== false
          && typeof scoreData.finalScore === 'number'
          && Number.isFinite(scoreData.finalScore));
        let finalScore = hasFinalScore ? scoreData.finalScore : null;
        let expCount = exportExpectedByCount.get(m.id) || 0;
        let sub = submittedByTarget.get(m.id) || new Set();
        expCount = Math.max(expCount, sub.size);
        return {
          name: m.name, groupName: m.groupName, description: m.description, sourceType: m.sourceType, studentId: m.studentId, department: m.department,
          identity: m.identity, workGroup: m.workGroup || '',
          finalScore: hasFinalScore
            ? roundScore(finalScore)
            : extensionCopy.unknownRatio.results.noFinalScore,
          hasFinalScore,
          unknownCount: scoreData ? Number(scoreData.unknownCount || 0) : 0,
          unknownEligibleCount: scoreData ? Number(scoreData.unknownEligibleCount || 0) : 0,
          unknownPercent: scoreData ? roundScore(scoreData.unknownPercent || 0) : 0,
          unknownRecordCount: scoreData ? Number(scoreData.unknownRecordCount || 0) : 0,
          expectedScorerCount: expCount, submittedScorerCount: sub.size,
          completionRate: expCount ? Number(((sub.size / expCount) * 100).toFixed(2)) : 0
        };
      });
      fileName = activityName + localeCopy.copy_3747a7097d;
      headers = [
        { key: 'name', label: localeCopy.copy_3c946202ff },
        { key: 'studentId', label: localeCopy.copy_cbb853db1b },
        { key: 'department', label: localeCopy.copy_bc011e4e3b },
        { key: 'identity', label: localeCopy.copy_474f638a6f },
        { key: 'workGroup', label: localeCopy.copy_be736f763d },
        { key: 'finalScore', label: localeCopy.copy_80528cd2d0 },
        { key: 'unknownCount', label: extensionCopy.unknownRatio.results.unknownCount },
        { key: 'unknownEligibleCount', label: extensionCopy.unknownRatio.results.eligibleCount },
        { key: 'unknownPercent', label: extensionCopy.unknownRatio.results.percent },
        { key: 'submittedScorerCount', label: localeCopy.copy_b07e7eb09d },
        { key: 'expectedScorerCount', label: localeCopy.copy_02b5a88c0f },
        { key: 'completionRate', label: localeCopy.copy_cc6cc6ec7f }
      ];
    } else if (reportType === 'detail') {
      const systemConfig = await systemConfigModel.get();
      const timezone = systemConfig ? systemConfig.timezone : undefined;
      headers = [
        { key: 'scorerName', label: localeCopy.copy_b74f5017ad },
        { key: 'scorerStudentId', label: localeCopy.copy_1a9dbccd72 },
        { key: 'scorerDepartment', label: localeCopy.copy_1b48da3bfa },
        { key: 'scorerIdentity', label: localeCopy.copy_98dbb06c03 },
        { key: 'scorerWorkGroup', label: localeCopy.copy_92042b74b7 },
        { key: 'targetName', label: localeCopy.copy_de4dcf6fb4 },
        { key: 'targetStudentId', label: localeCopy.copy_ba70cb6582 },
        { key: 'targetDepartment', label: localeCopy.copy_155d45cc30 },
        { key: 'targetIdentity', label: localeCopy.copy_f15fa8cc75 },
        { key: 'targetWorkGroup', label: localeCopy.copy_c5cab60297 },
        { key: 'templateName', label: localeCopy.copy_fac1711a09 },
        { key: 'question', label: localeCopy.copy_b66cf0dd1d },
        { key: 'score', label: localeCopy.copy_011a01321b },
        { key: 'questionWeight', label: extensionCopy.unknownRatio.results.questionWeight },
        { key: 'unknownAnswer', label: extensionCopy.unknownRatio.results.unknownAnswer },
        { key: 'maxValue', label: localeCopy.copy_8ca6566932 },
        { key: 'weight', label: localeCopy.copy_e3cee0beef },
        { key: 'unknownCount', label: extensionCopy.unknownRatio.results.unknownCount },
        { key: 'unknownEligibleCount', label: extensionCopy.unknownRatio.results.eligibleCount },
        { key: 'unknownPercent', label: extensionCopy.unknownRatio.results.percent },
        { key: 'recordUnknownRatioLimit', label: extensionCopy.unknownRatio.results.recordLimit },
        { key: 'submittedAt', label: localeCopy.copy_6a2da85cb7 }
      ];
      records.forEach((record) => {
        // 未完成必评对象的评分保留在记录管理中可查，但不能作为有效评分混入明细导出。
        if (taskData.excludedRecordIds.has(safeString(record.id))) return;
        const answers = record.answers || [];
        const answerMap = new Map();
        answers.forEach((a, ai) => {
          const raw = a.questionIndex != null ? a.questionIndex : ai;
          const hasZero = answers.some(aa => aa.questionIndex === 0);
          answerMap.set(String(hasZero ? raw + 1 : raw), {
            score: toNumber(a.score, 0),
            isUnknown: a.isUnknown === true
          });
        });
        const templates = getRecordTemplateScores(record, currentTemplateWeights);
        let appended = false;
        templates.forEach((template) => {
          template.questions.forEach((question) => {
            const answer = answerMap.get(String(question.globalQuestionIndex)) || { score: 0, isUnknown: false };
            appended = true;
            rows.push({
              scorerName: safeString(record.scorerName), scorerStudentId: safeString(record.scorerStudentId),
              scorerDepartment: safeString(record.scorerDepartment), scorerIdentity: safeString(record.scorerIdentity),
              scorerWorkGroup: safeString(record.scorerWorkGroup || ''),
              targetName: safeString(record.targetName), targetStudentId: safeString(record.targetStudentId),
              targetGroupName: record.targetGroupName, targetSourceType: record.targetSourceType,
              targetDepartment: safeString(record.targetDepartment), targetIdentity: safeString(record.targetIdentity),
              targetWorkGroup: safeString(record.targetWorkGroup || ''),
              templateName: safeString(template.templateName),
              question: safeString(question.question),
              score: answer.isUnknown ? '' : answer.score,
              questionWeight: toNumber(question.weight, 1),
              unknownAnswer: answer.isUnknown ? extensionCopy.unknownRatio.results.unknownSelected : extensionCopy.unknownRatio.results.knownScore,
              maxValue: toNumber(question.maxValue, 0),
              weight: toNumber(template.weight, 0),
              unknownCount: toNumber(template.unknownCount, 0),
              unknownEligibleCount: toNumber(template.unknownEligibleCount, 0),
              unknownPercent: toNumber(template.unknownPercent, 0),
              recordUnknownRatioLimit: (() => {
                const rule = (template.unknownRatioRules || [])
                  .find(item => ['record', 'clause_all'].includes(item.scopeType));
                return rule ? toNumber(rule.maxPercent, 0) : '';
              })(),
              submittedAt: formatListTime(record.submittedAt, timezone)
            });
          });
        });
        if (!appended) {
          rows.push({
            scorerName: safeString(record.scorerName), scorerStudentId: safeString(record.scorerStudentId),
            scorerDepartment: safeString(record.scorerDepartment), scorerIdentity: safeString(record.scorerIdentity),
            scorerWorkGroup: safeString(record.scorerWorkGroup || ''),
            targetName: safeString(record.targetName), targetStudentId: safeString(record.targetStudentId),
            targetGroupName: record.targetGroupName, targetSourceType: record.targetSourceType,
            targetDepartment: safeString(record.targetDepartment), targetIdentity: safeString(record.targetIdentity),
            targetWorkGroup: safeString(record.targetWorkGroup || ''),
            templateName: '', question: '', score: '', questionWeight: '', unknownAnswer: '', maxValue: '', weight: '',
            unknownCount: '', unknownEligibleCount: '', unknownPercent: '', recordUnknownRatioLimit: '',
            submittedAt: formatListTime(record.submittedAt, timezone)
          });
        }
      });
      fileName = `${activityName}_${scoringCopy.exportScoreDetail}`;
    } else {
      rows = completionData.scorerTaskRows.filter(row => !access || access.task(row));
      fileName = `${activityName}_${scoringCopy.exportScorerCompletion}`;
      headers = [{ key: 'scorerName', label: localeCopy.copy_b74f5017ad }, { key: 'scorerStudentId', label: localeCopy.copy_1a9dbccd72 }, { key: 'department', label: localeCopy.copy_62f8e70200 }, { key: 'identity', label: localeCopy.copy_474f638a6f }, { key: 'workGroup', label: localeCopy.copy_be736f763d }, { key: 'expectedCount', label: localeCopy.copy_6c33883f9b }, { key: 'submittedCount', label: localeCopy.copy_4430825ac4 }, { key: 'pendingCount', label: localeCopy.copy_4e5e7abce7 }, { key: 'completionRate', label: localeCopy.copy_cc6cc6ec7f }];
    }

    // Apply filters
    let filteredRows = rows;
    if (activity.target_kind === 'object' && reportType !== 'completion') filteredRows = rows.filter(row => objectPresentation.matchesFilters(row, filters, isAllFilter));
    else if (reportType === 'overview') filteredRows = filterOverviewRows(rows, filters);
    else if (reportType === 'detail') filteredRows = filterDetailRows(rows, filters);
    else if (reportType === 'completion') filteredRows = filterScorerRows(rows, filters);

    // Safety cap: refuse exports larger than EXPORT_MAX_ROWS to prevent OOM
    if (filteredRows.length > EXPORT_MAX_ROWS) {
      return respondScoringResponse(res, {
        status: 'too_large',
        message: localeFormat(localeCopy.copy_985bc885b8, [filteredRows.length]),
        rowCount: filteredRows.length,
        maxAllowed: EXPORT_MAX_ROWS
      });
    }

    // All exports produce XLSX — wx.openDocument only supports Excel formats for save-to-path
    const sheetNames = {
      overview: scoringCopy.exportScoreOverview,
      detail: scoringCopy.exportScoreDetail,
      completion: scoringCopy.exportScorerCompletion
    };
    if (activity.target_kind === 'object' && reportType !== 'completion') {
      const omitted = reportType === 'overview' ? ['department', 'identity', 'workGroup'] : ['targetDepartment', 'targetIdentity', 'targetWorkGroup'];
      headers = headers.filter(header => !omitted.includes(header.key)).map(header => ({ ...header, label: header.key === 'name' || header.key === 'targetName' ? extensionCopy.objectName : header.label }));
      if (reportType === 'overview') headers.splice(1, 0, { key: 'groupName', label: extensionCopy.objectGroup });
    }
    const fileContent = await buildXlsxBase64(sheetNames[reportType] || localeCopy.copy_47aa0b0bde, headers, filteredRows);
    const extension = 'xlsx';

    respondScoringResponse(res, { status: 'success', fileContent, fileName, extension });
  } catch (e) {
    if (req.logger && typeof req.logger.error === 'function') {
      req.logger.error('Export score results failed', {
        activityId: safeString(req.body && req.body.activityId),
        reportType: safeString(req.body && req.body.reportType),
        error: safeString(e && e.message)
      });
    }
    respondScoringResponse(res, { status: 'error', message: safeString(e.message) });
  }
}));

// revokeScoreRecord
router.post('/revokeScoreRecord', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    const admin = reference ? null : await ensureAdmin(req);
    if (!reference && !admin) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const recordId = safeString(req.body.recordId);
    if (!recordId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_397b800fc5 });

    // 复用永久删除事务，在提交时重新检查会话、管理授权与记录版本。
    const deletion = require('../../../core/models/adminRecordDeletion');
    const { actorFromRequest } = require('../../../core/services/adminDeletionActor');
    const { getCurrentOrgId } = require('../../../utils/orgContext');
    const orgId = await getCurrentOrgId();
    const actor = actorFromRequest(req);
    const preview = await deletion.preview(actor, 'score', recordId);
    const record = await scoreRecordModel.getById(recordId);
    if (!record) return respondScoringResponse(res, { status: 'not_found', message: localeCopy.copy_62fff082e2 });
    await deletion.remove(actor, 'score', recordId, preview.revision);

    const pubCache = require('../utils/pubCache');
    await Promise.allSettled([
      pubCache.invalidate(record.activity_id, orgId),
      sharedCache.invalidatePrefix('overview_' + orgId + '_' + record.activity_id + '_')
    ]);

    respondScoringResponse(res, { status: 'success', message: localeCopy.copy_d08849e510 });
  } catch (e) {
    const copy = require('../../../locales/zh-CN/adminGovernance');
    const failures = { forbidden: copy.forbidden, not_found: copy.notFound, record_changed: copy.changed, invalid_params: copy.invalid };
    const code = e.code === 'authorization_forbidden' ? 'forbidden' : e.code;
    if (!failures[code] && req.logger) req.logger.error('Score deletion failed', { error: e.message });
    respondScoringResponse(res, { status: failures[code] ? code : 'error', message: failures[code] || copy.failed });
  }
});

module.exports = router;
