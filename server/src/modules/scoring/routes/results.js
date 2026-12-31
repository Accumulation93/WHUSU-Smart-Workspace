const participantScope = require('../utils/participantScope');
const { createTaskDirectory, comparePendingScorers } = require('../utils/taskDirectory');
const { clauseWeights } = require('../utils/expectedTemplateWeights');
const { groupRowsBy } = require('../utils/groupRows');
const extensionCopy = require('../../../locales/zh-CN/scoringExtension');
const scoringTargets = require('../models/scoringTargets');
const objectPresentation = require('../services/objectPresentation');
const localeCopy = require('../../../locales/zh-CN/generated/modules/scoring/routes/results');
const scoringCopy = require('../../../locales/zh-CN/modules/scoring');
const { format: localeFormat } = require('../../../locales/runtime');
const express = require('express');
const router = express.Router();
const { safeString, toNumber, roundScore, buildOrgMap, makeOrgRuleKey } = require('../../../utils/helpers');
const scoreArithmetic = require('../utils/scoreArithmetic');
const { resolveRequestAdmin: ensureAdmin } = require('../../../core/services/adminRequestContext');
const activityModel = require('../models/scoreActivity');
const departmentModel = require('../../../core/models/department');
const identityModel = require('../../../core/models/identity');
const workGroupModel = require('../../../core/models/workGroup');
const systemConfigModel = require('../../../core/models/systemConfig');
const { formatListTime } = require('../../../utils/dateTime');
const rateRuleModel = require('../models/rateRule');
const rateRuleClauseModel = require('../models/rateRuleClause');
const clauseTemplateConfigModel = require('../models/clauseTemplateConfig');
const scoreRecordModel = require('../models/scoreRecord');
const scoreAnswerModel = require('../models/scoreAnswer');
const { groupStoredAnswers } = require('../utils/storedAnswers');
const activityUnknownRatioPolicyModel = require('../models/activityUnknownRatioPolicy');
const { loadActivityEligiblePlan } = require('../services/activityUnknownBudget');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const sharedCache = require('../utils/sharedCache');
const { buildScoringExport } = require('../utils/scoreExport');
const { respondScoringResponse, publicScoringHeaders } = require('../utils/scoringPrivacy');
const participantService = require('../services/participants');
const natureCondition = require('../utils/natureCondition');
const { authorizedResultRead } = require('../services/authorizedResultRead');
const {
  validateCalculationSnapshot,
  validateCalculationAnswers,
  calculateTemplateAnswer,
  getHistoricalSnapshotFailure,
  computeActivityScoreMap,
  listScoreCalculationGroups,
  appendUnknownRatioPolicyRows,
  buildUnknownRatioPolicySummary,
  buildUnknownRatioSummaryForTargets
} = require('../utils/scoreCalc');
const { createCompletionPolicyKeyResolver } = require('../utils/calculationSnapshotSignature');
const {
  QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION,
  UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
} = require('../utils/calculationSnapshotSchema');
const scoreOptionsTool = require('../utils/scoringScoreOptions');

const DEFAULT_WORK_GROUP = '';
const RESULT_OVERVIEW_SCHEMA_VERSION = 10;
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

function decorateAssignmentRows(rows, scope = rows) {
  if (typeof participantService.decorateAssignmentDisambiguation === 'function') {
    return participantService.decorateAssignmentDisambiguation(rows, scope);
  }
  return { rows: Array.isArray(rows) ? rows : [], needsAssignmentDisambiguation: false };
}

// 记录、明细、计分分组都按提交时的资料展示，不能套用成员今天的任职。
function historicalTarget(record) {
  if (record.targetKind === 'object') {
    return {
      ...objectPresentation.project({
        objectId: record.targetObjectId, name: record.targetName, groupName: record.targetGroupName,
        description: record.targetDescription, sourceType: record.targetSourceType, sourceId: record.targetSourceId
      }),
      targetId: record.targetId
    };
  }
  const identityId = record.targetIdentityCategoryId || record.targetIdentityId;
  const identity = record.targetIdentityCategory || record.targetIdentity;
  return {
    targetId: record.targetId, assignmentId: record.targetAssignmentId,
    personId: record.targetPersonId, assignmentNature: record.targetAssignmentNature,
    assignmentLabel: record.targetAssignmentLabel,
    historicalAssignmentUnavailable: record.targetHistoricalAssignmentUnavailable === true,
    departmentId: record.targetDepartmentId, identityCategoryId: identityId, identityId,
    workGroupId: record.targetWorkGroupId, name: record.targetName,
    department: record.targetDepartment, identityCategory: identity, identity,
    workGroup: record.targetHistoricalAssignmentUnavailable ? '' : record.targetWorkGroup || DEFAULT_WORK_GROUP
  };
}

function historicalScorer(record, includeWorkGroup = false) {
  const scorerDepartment = record.scorerDepartment;
  const scorerIdentity = record.scorerIdentityCategory || record.scorerIdentity;
  return {
    scorerDepartment, scorerIdentity,
    ...(includeWorkGroup ? { scorerWorkGroup: record.scorerWorkGroup } : {}),
    scorerCategoryLabel: record.scorerHistoricalAssignmentUnavailable
      ? ''
      : [scorerDepartment, scorerIdentity].filter(Boolean).join(' / ') || localeCopy.copy_4c1e73aff1,
    scorerAssignmentLabel: record.scorerAssignmentLabel,
    scorerHistoricalAssignmentUnavailable: record.scorerHistoricalAssignmentUnavailable === true
  };
}

// 只为排序、筛选和任职消歧建立索引。明细每个模板占一行，记录每份只占一行。
function indexHistoricalRows(records, detail) {
  const rows = [];
  for (const record of records) {
    const object = record.targetKind === 'object';
    const count = detail ? Math.max(1, record.templateScores.length) : 1;
    for (let i = 0; i < count; i++) {
      const template = detail ? record.templateScores[i] : null;
      rows.push({
        record, template, targetId: record.targetId, name: record.targetName,
        personId: object ? '' : record.targetPersonId,
        department: object ? '' : record.targetDepartment,
        identity: object ? '' : record.targetIdentityCategory || record.targetIdentity,
        workGroup: object || record.targetHistoricalAssignmentUnavailable ? '' : record.targetWorkGroup || DEFAULT_WORK_GROUP,
        groupName: object ? record.targetGroupName : '',
        sourceType: object ? record.targetSourceType : '',
        submittedAt: record.submittedAt || null,
        weightedScore: template
          ? scoreArithmetic.weightedScore(toNumber(template.score, 0), toNumber(template.weight, 0))
          : null
      });
    }
  }
  return rows;
}

function presentHistoricalRow(row, detail, activityId, activityName, excluded) {
  const { record, template, submittedAt } = row;
  const recordId = safeString(record.id);
  const excludedByRequireAll = excluded.has(recordId);
  if (!detail) {
    const templateSummary = record.templateScores.map(item =>
      `${item.templateName} × ${toNumber(item.weight, 0)}`
    ).join('；');
    return {
      recordId, activityId, activityName,
      scorerKey: record.scorerId, scorerId: record.scorerId, scorerName: record.scorerName,
      ...historicalScorer(record, true), ...historicalTarget(record),
      templateSummary, submittedAt, excludedByRequireAll,
      signatureStale: false, historicalRuleUnavailable: false
    };
  }
  return {
    ...historicalTarget(record),
    scorerId: record.scorerId, scorerName: record.scorerName, ...historicalScorer(record),
    ruleId: record.ruleId, recordId,
    templateId: template ? template.templateId : '', templateName: template ? template.templateName : '',
    weight: template ? toNumber(template.weight, 0) : null,
    templateScore: template ? toNumber(template.score, 0) : null, weightedScore: row.weightedScore,
    submittedAt, excludedByRequireAll, signatureStale: !template, historicalRuleUnavailable: !template
  };
}

function presentCalculationRow(row, templateNameById) {
  const { group, target, scorer, contributionScore } = row;
  const templateId = safeString(group.templateId);
  return Object.assign({}, target, scorer, {
    scorerCategoryKey: safeString(group.scorerGroupKey),
    templateId,
    templateName: templateNameById.get(templateId) || '',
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
    contributionScore
  });
}

function personnelFilterOptions(rows) {
  const departments = new Set(), identities = new Set(), workGroups = new Set();
  for (const row of rows) {
    if (row.department) departments.add(row.department);
    if (row.identity) identities.add(row.identity);
    const group = row.workGroup || DEFAULT_WORK_GROUP;
    if (group) workGroups.add(group);
  }
  const sorted = values => [...values].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  return { departments: sorted(departments), identities: sorted(identities), workGroups: sorted(workGroups) };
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
  // 题目与名称读取提交快照，当前待评题数另按组织和规则统计，不加载现行模板目录。
  const [departments, identities, workGroups] = await Promise.all([
    departmentModel.getAll(), identityModel.getAll(), workGroupModel.getAll()
  ]);
  const result = {
    departmentsById: buildOrgMap(departments),
    identitiesById: buildOrgMap(identities),
    workGroupsById: buildOrgMap(workGroups)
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

  const clausesByRule = groupRowsBy(allClauses, 'rule_id');
  const configsByClause = groupRowsBy(allConfigs, 'clause_id');

  return rulesRaw.map((item) => {
    const clauses = (clausesByRule.get(item.id) || []).sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => {
        const configs = (configsByClause.get(c.id) || []).sort((a, b) => a.sort_order - b.sort_order)
          .map((cfg) => ({
            templateId: cfg.template_id,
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
  // 失效来源保留在计分范围里，只从当前收评和待评进度中扣除。
  const unavailableTargets = new Set((options.rawTargets || []).filter(row => row.isAvailable === false).map(row => row.id));
  const requestedScorerKey = safeString(options.scorerKey);
  const requestedTargetId = safeString(options.targetId);

  // 只为被评分对象建立范围索引。评分人、被评分对象在对象活动中是两套目录，
  // 不能继续假设 members 同时承担两种身份。
  const targetById = new Map();
  const objectTargetsOnly = targetMembers.length > 0 && targetMembers.every(scoringTargets.isObject);
  for (const target of targetMembers) {
    const targetId = safeString(target.id);
    if (targetId) targetById.set(targetId, target);
  }
  const directory = objectTargetsOnly ? null : createTaskDirectory(targetMembers);

  // 同一条款下，相对条件相同的评分人共用被评名单。姓名、模板和名单只在本次请求中引用。
  const scopes = [];
  const byScorer = new Map();
  for (const rule of rules) {
    const scorers = members.filter(member => (!requestedScorerKey || getScorerUniqueKey(member) === requestedScorerKey)
      && matchesRuleScorer(rule, member));
    if (!scorers.length) continue;
    for (const clause of rule.clauses) {
      if (!clause.templateConfigs.length) continue;
      const groups = new Map();
      const keyOf = participantScope.relativeKey(clause.targetCriteria);
      for (const scorer of scorers) {
        const key = keyOf && keyOf(scorer);
        if (!groups.has(key)) {
          let candidates;
          if (requestedTargetId) candidates = [targetById.get(requestedTargetId)];
          else if (objectTargetsOnly) candidates = targetMembers;
          else if (clause.scopeType === 'assignments') candidates = clause.targetAssignmentIds.map(id => targetById.get(id));
          else candidates = directory.candidates(scorer, clause);
          const targets = new Map();
          for (const target of candidates) {
            if (target && matchesClauseTarget(target, scorer, clause)) targets.set(target.id, target);
          }
          groups.set(key, targets);
        }
        const targets = groups.get(key);
        let excluded;
        if (!rule.allowSelfAssessment && !objectTargetsOnly) {
          for (const target of targets.values()) {
            if (!scoringTargets.isObject(target) && participantService.isSameNaturalPerson(scorer, target)) {
              (excluded ||= new Set()).add(target.id);
            }
          }
        }
        if (targets.size === (excluded?.size || 0)) continue;
        const scorerKey = getScorerUniqueKey(scorer);
        const scope = {
          scorer, scorerKey, scorerAssignmentId: scorer.assignmentId || scorer.id, targets, excluded,
          ruleId: safeString(rule._id), templateConfigs: clause.templateConfigs
        };
        scopes.push(scope);
        if (!byScorer.has(scorerKey)) {
          byScorer.set(scorerKey, { scorer, scorerKey, scopes: [] });
        }
        byScorer.get(scorerKey).scopes.push(scope);
      }
    }
  }

  // 单人名单只用匹配后的评分人。展示顺序由其提交状态和姓名决定。
  if (options.scorersOnly) return { byScorer };

  // 同一目标落在多条规则内时，进度只计一次。待评名单仅在当前评分人内去重。
  const expectedByCount = new Map();
  for (const item of byScorer.values()) {
    const seen = item.scopes.length > 1 ? new Set() : null;
    item.expectedCount = 0;
    for (const { targets, excluded } of item.scopes) {
      for (const id of targets.keys()) {
        if (excluded?.has(id) || unavailableTargets.has(id) || seen?.has(id)) continue;
        seen?.add(id);
        expectedByCount.set(id, (expectedByCount.get(id) || 0) + 1);
        item.expectedCount++;
      }
    }
  }

  const submitted = new Map();
  for (const record of records) {
    const item = byScorer.get(record.scorerId);
    if (!item || unavailableTargets.has(record.targetId)) continue;
    const target = targetById.get(record.targetId);
    if (target && (target.targetKind || 'person') === record.targetKind && hasTask(item, record.targetId)) {
      if (!submitted.has(item)) submitted.set(item, new Set());
      submitted.get(item).add(record.targetId);
    }
  }

  const scorerTaskRows = Array.from(byScorer.values()).map((item) => {
    const submittedCount = submitted.get(item)?.size || 0;
    return {
      scorerKey: item.scorerKey, scorerId: item.scorer.id, scorerName: item.scorer.name,
      scorerStudentId: item.scorer.studentId,
      personId: item.scorer.personId, assignmentId: item.scorer.assignmentId, assignmentKind: item.scorer.assignmentNature,
      departmentId: item.scorer.departmentId, identityId: item.scorer.identityId, workGroupId: item.scorer.workGroupId,
      department: item.scorer.department, identity: item.scorer.identity,
      workGroup: item.scorer.workGroup || DEFAULT_WORK_GROUP,
      expectedCount: item.expectedCount, submittedCount,
      pendingCount: Math.max(item.expectedCount - submittedCount, 0),
      completionRate: item.expectedCount ? Number(((submittedCount / item.expectedCount) * 100).toFixed(2)) : 0
    };
  }).sort(comparePendingScorers);

  return { scorerTaskRows, unavailableTargets, scopes, byScorer, expectedByCount };
}

function hasTask(item, id) {
  return item.scopes.some(scope => scope.targets.has(id) && !scope.excluded?.has(id));
}

function summarizeScorerCompletionTaskData(taskData) {
  const scorerExpectedCount = new Map(taskData.scorerTaskRows.map(row => [row.scorerKey, row.expectedCount]));
  return { expectedByCount: taskData.expectedByCount, scorerExpectedCount };
}

function buildOverviewProgress(currentTaskData, submittedByTarget) {
  const currentRuleCompletion = summarizeScorerCompletionTaskData(currentTaskData);
  // 历史答卷保留在记录和成绩中。离任或规则停用后，不能由必评快照反推当前任务。
  const submittedCountByTarget = new Map();
  const submittedCountByScorer = new Map();
  submittedByTarget.forEach((scorers, targetId) => {
    let received = 0;
    if (!currentTaskData.unavailableTargets.has(targetId)) {
      for (const scorerKey of scorers) {
        const item = currentTaskData.byScorer.get(scorerKey);
        if (!item || !hasTask(item, targetId)) continue;
        received++;
        submittedCountByScorer.set(scorerKey, (submittedCountByScorer.get(scorerKey) || 0) + 1);
      }
    }
    submittedCountByTarget.set(targetId, received);
  });
  return { ...currentRuleCompletion, submittedCountByTarget, submittedCountByScorer };
}

function buildExpectedTemplateWeightsFromTasks(taskData, targetMembers, currentTemplateWeights) {
  const expectedByTarget = new Map();
  for (const target of targetMembers) {
    const id = safeString(target.id);
    if (id) expectedByTarget.set(id, new Map());
  }
  // 名单保留失效对象的计分项。第一个评分人排除自己后，同组其他评分人仍可能覆盖这个目标。
  let previousRule, previousConfigs, weights;
  const remaining = new Map();
  for (const scope of taskData.scopes) {
    const { targets, excluded, templateConfigs, ruleId } = scope;
    const pending = remaining.get(targets);
    if (pending && !pending.size) continue;
    if (ruleId !== previousRule || templateConfigs !== previousConfigs) {
      const configs = templateConfigs.filter(config => safeString(config.templateId));
      weights = clauseWeights(ruleId, configs, currentTemplateWeights);
      previousRule = ruleId;
      previousConfigs = templateConfigs;
    }
    const missing = new Set();
    for (const id of pending || targets.keys()) {
      if (excluded?.has(id)) {
        missing.add(id);
        continue;
      }
      const expected = expectedByTarget.get(id);
      if (expected) for (const [key, weight] of weights) expected.set(key, weight);
    }
    remaining.set(targets, missing);
  }
  return expectedByTarget;
}

// 明细、导出与汇总使用同一套题号、题权和不了解计算，当前规则只覆盖模板权重。
function getRecordTemplateScores(record, currentTemplateWeights, { countsOnly = false, includeQuestions = true } = {}) {
  const snapshot = record.calculationSnapshot || {};
  const snapshotRuleId = safeString(snapshot.rule && snapshot.rule.id || record.ruleId);
  const snapshotVersion = Number(snapshot.version);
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
        questions: includeQuestions ? (Array.isArray(template.questions) ? template.questions : []) : undefined,
        ...calculateTemplateAnswer(template, record.answerMap, snapshotVersion, countsOnly)
      };
    })
    .filter((item) => item.templateId)
    .sort((left, right) => left.sortOrder - right.sortOrder);
}

// 部门筛选不改变累计额度。缺少任务或成绩权限时只展示可见题目的统计。
async function loadResultActivityPlan(orgId, enabled, taskData, access, visibleIds, hasHiddenRecords, submitted, scorers) {
  if (!enabled) return;
  if (access && (hasHiddenRecords || taskData.scorerTaskRows.some(row => !access.task(row)))) return null;
  if (access) {
    for (const id of taskData.expectedByCount.keys()) if (!visibleIds.has(id)) return null;
  }
  // 权限仍检查全场。只有已产生累计统计的评分人需要补入待交题量。
  function* pendingTargets(scope) {
    for (const id of scope.targets.keys()) {
      if (!scope.excluded?.has(id) && !taskData.unavailableTargets.has(id) && !submitted(scope.scorer.id, id)) yield id;
    }
  }
  const pending = taskData.scopes.filter(scope => scorers.has(scope.scorerAssignmentId)
    && !pendingTargets(scope).next().done);
  return loadActivityEligiblePlan({ orgId, expectedPairs: pending, pendingTargets });
}

function buildUnknownRatioSummary(records, activityPolicy, activityEligiblePlan, filteredRecords, excludedRecordIds) {
  const templates = new Map();
  const categories = new Map();
  const policyRows = [];
  // 筛选命中的评分人按同一范围累计，已交未生效的问卷也占用额度。
  const activityScorers = activityEligiblePlan && new Set(filteredRecords.map(record => record.scorerId));
  const ruleKey = record => JSON.stringify([record.scorerId, record.ratioRule.id]);
  const ruleScorers = activityEligiblePlan && new Set(filteredRecords.map(ruleKey));
  const acceptedRecordsForFilteredTargets = new Set(
    filteredRecords.filter(record => !excludedRecordIds.has(safeString(record.id)))
  );
  const ensureTemplate = (template) => {
    const templateId = safeString(template.templateId);
    const rules = activityEligiblePlan === null
      ? (template.unknownRatioRules || []).filter(rule => rule.scopeType !== 'scorer_total')
      : template.unknownRatioRules || [];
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

  for (const record of records) {
    const selected = acceptedRecordsForFilteredTargets.has(record)
      && record.snapshotVersion >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION;
    if (!selected && !activityScorers?.has(record.scorerId)) continue;
    const categoryKey = record.scorerDepartmentId + '::' + record.scorerIdentityCategoryId;
    const recordTemplates = record.templateScores;
    for (const template of selected ? recordTemplates : []) {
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
          scorerDepartment: record.scorerDepartment,
          scorerIdentity: record.scorerIdentityCategory,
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
    const snapshotPolicies = Array.isArray(record.ratioRule.unknownRatioPolicies)
      ? record.ratioRule.unknownRatioPolicies : [];
    const effectivePolicies = snapshotPolicies
      .filter(policy => policy.scopeType === 'scorer_total'
        ? ruleScorers?.has(ruleKey(record))
        : selected && policy.scopeType !== 'scorer_activity_total');
    if (activityPolicy && activityScorers) {
      effectivePolicies.push({
        policyId: safeString(activityPolicy.id),
        scopeType: 'scorer_activity_total',
        clauseId: '',
        templateIds: [],
        maxPercent: Number(activityPolicy.maxPercent)
      });
    }
    appendUnknownRatioPolicyRows(policyRows, effectivePolicies, record.scorerId,
      record.ratioTargetId, record.ratioRule.id, recordTemplates);
  }

  const ratio = item => item.unknownEligibleCount
    ? roundScore(item.unknownCount / item.unknownEligibleCount * 100)
    : 0;
  const ruleExceeded = new Map();
  return {
    policies: buildUnknownRatioPolicySummary(policyRows, activityEligiblePlan, ruleExceeded),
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
      .filter(item => templates.get(item.summaryKey)?.hasScorerCategoryRule)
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

// 每次查询只在通过校验的答卷内按原评分人和原规则核对。必评名单已包含在策略键中。
// 整场查询直接核销当前答卷；单份或单人详情另读该评分人的同场答卷，避免用局部名单判定。
function createHistoricalCompletion({ readRelated = false } = {}) {
  const policyKey = createCompletionPolicyKeyResolver();
  const verifiedPolicies = new Map();
  const groups = new Map();
  const expectedBySubject = new Map();
  const singleReadBytes = 32 * 1024 * 1024;
  let estimatedBytes = 0;

  function validate(record, activityId) {
    return validateCalculationSnapshot(record, activityId, verifiedPolicies);
  }

  function groupKey(snapshot) {
    return safeString(snapshot.scorer.subjectKey) + '||' + policyKey(snapshot);
  }

  function add(id, snapshot) {
    if (snapshot.clause.requireAllComplete !== true) return;
    const key = groupKey(snapshot);
    let group = groups.get(key);
    if (!group) {
      group = {
        missing: new Set(snapshot.clause.requiredTargets.map(target => safeString(target.subjectKey))),
        ids: []
      };
      groups.set(key, group);
      if (readRelated) {
        const subject = safeString(snapshot.scorer.subjectKey);
        expectedBySubject.set(subject, (expectedBySubject.get(subject) || 0) + group.missing.size);
        // 每份答卷都保存提交时的整套规则和名单。每组只取第一份估算，超过预算后停止估算。
        if (estimatedBytes <= singleReadBytes) {
          estimatedBytes += group.missing.size * Buffer.byteLength(JSON.stringify(snapshot));
        }
      }
    }
    group.ids.push(safeString(id));
    if (!readRelated) group.missing.delete(safeString(snapshot.target.subjectKey));
  }

  function excludedIds() {
    const excluded = new Set();
    for (const group of groups.values()) {
      if (group.missing.size) for (const id of group.ids) excluded.add(id);
    }
    return excluded;
  }

  async function relatedExclusions(activityId) {
    async function inspectBatch(subjects) {
      const rows = await scoreRecordModel.getByScorerSubjects(subjects, activityId);
      for (const row of rows) {
        const { ok, snapshot } = validate(row, activityId);
        if (!ok || snapshot.clause.requireAllComplete !== true) continue;
        groups.get(groupKey(snapshot))?.missing.delete(safeString(snapshot.target.subjectKey));
      }
    }
    // 按应评人数估算批量，逐批释放历史答卷。同一评分人的所有记录只读一次，不按估算截断。
    const expectedBatchSize = estimatedBytes <= singleReadBytes ? Infinity : 512;
    let batch = [];
    let expected = 0;
    for (const [subject, count] of expectedBySubject) {
      if (batch.length && expected + count > expectedBatchSize) {
        await inspectBatch(batch);
        batch = [];
        expected = 0;
      }
      batch.push(subject);
      expected += count;
    }
    if (batch.length) await inspectBatch(batch);
    return excludedIds();
  }

  return { add, excludedIds, relatedExclusions, validate };
}

function inspectImmutableRecords(records, activityId, options) {
  const skipAnswerCheck = Boolean(options && options.skipAnswerCheck);
  const completion = createHistoricalCompletion({ readRelated: options?.readRelated });
  const templateNameById = options?.listView === 'calculation' ? new Map() : null;
  const diagnostics = {
    totalRecords: records.length,
    acceptedRecords: 0,
    skippedRecords: 0,
    reasons: {},
    records: []
  };
  const accepted = [];
  // 答案和诊断仅限可见记录。任务进度另按整场校验通过的提交资料核对。
  function inspectOne(record, includeResult) {
    const validation = completion.validate(record, activityId);
    if (!validation.ok) {
      if (includeResult) addSnapshotDiagnostic(diagnostics, record.id, validation.reason);
      return;
    }
    let answerMap;
    if (includeResult && !skipAnswerCheck) {
      const answers = options?.answersByRecord ? options.answersByRecord.get(record.id) : record.answers;
      const answerValidation = validateCalculationAnswers(validation.snapshot, answers, validation.questionCount);
      if (!answerValidation.ok) {
        addSnapshotDiagnostic(diagnostics, record.id, answerValidation.reason);
        if (!options?.taskScope) return;
        includeResult = false;
      } else if (!options?.discardAnswers) answerMap = answerValidation.answerMap;
    }
    const snapshot = validation.snapshot;
    completion.add(record.id, snapshot);
    const scorerId = safeString(snapshot.scorer.participantId);
    const targetId = safeString(snapshot.target.objectId || snapshot.target.participantId);
    const targetKind = snapshot.target.targetKind || 'person';
    // 单人任务按原评分人范围显示历史资料。其他任务只需用三个字段核销已交对象。
    if (!includeResult && !skipAnswerCheck) return { scorerId, targetId, targetKind };
    if (options?.discardAnswers) {
      const target = snapshot.target.context || {};
      const progress = {
        id: record.id, scorerId, targetId, targetKind,
        targetDepartment: safeString(target.department), targetIdentity: safeString(target.identityCategory),
        targetWorkGroup: safeString(target.workGroup)
      };
      accepted.push(progress);
      return progress;
    }
    const scorerContext = snapshot.scorer.context || {};
    const targetContext = snapshot.target.context || {};
    // 展示只使用校验通过的提交资料，不再先展开两份随后会被覆盖的当前信息。
    const item = {
      id: record.id, submittedAt: record.submitted_at, answerMap,
      calculationSnapshot: skipAnswerCheck ? undefined : snapshot,
      scorerId,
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
      targetId, targetKind, targetObjectId: snapshot.target.objectId || null,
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
    };
    if (!includeResult) return item;
    if (templateNameById) {
      // 计分分组沿用原答卷顺序中首次出现的名称，不受模板展示顺序和后续改名影响。
      for (const template of snapshot.templates) {
        const key = safeString(template.templateId);
        if (key && !templateNameById.has(key)) templateNameById.set(key, safeString(template.templateName));
      }
    }
    if (options?.listView) {
      // 列表共用已校验的分数和题数。对象的参与编号与展示编号可能不同，累计额度沿用原参与编号。
      item.templateScores = getRecordTemplateScores(item, options.currentTemplateWeights, {
        countsOnly: options.listView !== 'detail', includeQuestions: false
      });
      item.snapshotVersion = Number(snapshot.version);
      item.ratioRule = snapshot.rule;
      item.ratioTargetId = snapshot.target.participantId;
      item.answerMap = undefined;
      item.calculationSnapshot = undefined;
    }
    accepted.push(item);
    return item;
  }

  const scope = options?.taskScope || records;
  const checked = scope.length === records.length ? null : new Map();
  const taskRecords = [];
  for (const record of records) {
    const task = inspectOne(record, true);
    if (checked) checked.set(record, task);
    else if (task) taskRecords.push(task);
  }
  diagnostics.acceptedRecords = accepted.length;
  const failure = getHistoricalSnapshotFailure(diagnostics);
  // 可见结果已足以判定失败时不再读其他记录。按原序合并，已检查过的无效记录也不重复解析。
  if (checked && !(failure && (options.forExport || !accepted.length))) {
    for (const record of scope) {
      const task = checked.has(record) ? checked.get(record) : inspectOne(record, false);
      if (task) taskRecords.push(task);
    }
  }
  return { records: accepted, taskRecords, diagnostics, failure, completion, templateNameById };
}

// 旧页面展开已消失的人员任务时，仍可在原权限内查看历史提交，不补出未交项。
function historicalScorerForDetails(records, scorerKey, scorerDirectory, access) {
  const record = records.find(row => row.scorerId === scorerKey);
  if (!record) return null;
  const scorer = {
    scorerId: record.scorerId, scorerName: record.scorerName, assignmentId: record.scorerAssignmentId,
    personId: record.scorerPersonId, assignmentKind: record.scorerAssignmentNature,
    departmentId: record.scorerDepartmentId, identityId: record.scorerIdentityId,
    workGroupId: record.scorerWorkGroupId
  };
  const current = scorerDirectory.find(row => row.id === scorerKey);
  if (access && (!access.task(scorer) || (current && !access.task(current)))) return null;
  return scorer;
}

function visibleCompletionData(currentTaskData, access) {
  const visibleRows = access
    ? currentTaskData.scorerTaskRows.filter(row => access.task(row))
    : currentTaskData.scorerTaskRows;
  const visibleScorers = new Set(visibleRows.map(row => row.scorerKey));
  return {
    scorerTaskRows: visibleRows.filter(row => row.expectedCount > 0),
    scopes: access ? currentTaskData.scopes.filter(scope => visibleScorers.has(scope.scorerKey)) : currentTaskData.scopes
  };
}

async function inspectStoredRecords(records, activityId, orgId, options) {
  const ids = records.map(record => record.id);
  // 校验完成后释放原始答案。每份按校验后的题号读取，不依赖 SQL 行序。
  const answersByRecord = ids.length
    ? groupStoredAnswers(await scoreAnswerModel.getCalculationScores(ids, orgId))
    : new Map();
  return inspectImmutableRecords(records, activityId, { ...options, answersByRecord });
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
        targetMembers: mems, rawTargets: memRaw
      });
      const expectedTemplateWeightsByTarget = buildExpectedTemplateWeightsFromTasks(
        currentTaskData,
        mems,
        currentTemplateWeights
      );

      const calculation = await computeActivityScoreMap(activityId, orgId, {
        incremental: true,
        inputRevision: access?.inputRevision,
        includeCounts: true,
        diagnosticRecordIds: access?.diagnosticRecordIds,
        activityUnknownRatioPolicy,
        currentTemplateWeights,
        ...(activeRules.length ? { expectedTemplateWeightsByTarget } : {})
      });
      const {
        finalScoreMap, acceptedTargetIds, submittedByTarget, targetSnapshots, calculationGroups,
        unknownRatioPolicyRows, unknownRatioSummary, diagnostics
      } = calculation;
      const scorerById = new Map(scorerDirectory.map(row => [row.id, row]));
      const { expectedByCount, scorerExpectedCount, submittedCountByTarget, submittedCountByScorer } =
        buildOverviewProgress(currentTaskData, submittedByTarget);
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
        const expCount = expectedByCount.get(member.id) || 0;
        const submittedCount = submittedCountByTarget.get(member.id) || 0;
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
          recordCount: submittedByTarget.get(member.id)?.size || 0,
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
        ...personnelFilterOptions(filteredRows)
      };

      // Stats
      let scoredIds = acceptedTargetIds instanceof Set ? acceptedTargetIds : new Set();
      if (!(acceptedTargetIds instanceof Set)) {
        submittedByTarget.forEach(function (scorers, tid) { if (scorers.size > 0) scoredIds.add(tid); });
      }
      const recCount = filteredRows.reduce((sum, row) => sum + row.recordCount, 0);
      const midSet = new Set(overviewMembers.map(m => m.id));

      // Compute completedMembers (scorers who finished all expected tasks)
      let completed = 0;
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
          && (submittedCountByScorer.get(sk) || 0) >= expCount) completed++;
      });

      let scopedUnknownRatio = unknownRatioSummary;
      if (typeof buildUnknownRatioSummaryForTargets === 'function') {
        const hasRuleLimit = unknownRatioPolicyRows?.some(row => row.scopeType === 'scorer_total' && !row.clauseId);
        const activityEligiblePlan = await loadResultActivityPlan(
          orgId, activityUnknownRatioPolicy || hasRuleLimit, currentTaskData, access,
          midSet, access && [...submittedByTarget.keys()].some(id => !midSet.has(id)),
          (scorerId, targetId) => submittedByTarget.get(targetId)?.has(scorerId),
          (activityUnknownRatioPolicy || hasRuleLimit) && new Set((unknownRatioPolicyRows || []).map(row => safeString(row.scorerId)))
        );
        scopedUnknownRatio = buildUnknownRatioSummaryForTargets(
          calculationGroups || [],
          unknownRatioPolicyRows || [],
          new Set(filteredRows.map(row => safeString(row.targetId || row.id))),
          activityEligiblePlan
        );
      }
      let overviewStats = {
        totalMembers: filteredRows.length,
        // 只对当前可见行计数。客观项录入 0 分也有效，不增加主观答卷数。
        scoredMembers: filteredRows.filter(row => scoredIds.has(safeString(row.targetId || row.id))
          || row.objectiveItems.some(item => Number.isFinite(item.score))).length,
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

    // 进度和名单仅核对提交状态，不需要读取当前模板权重或活动额度。
    const progressOnly = dataType === 'completion' || dataType === 'scorerTargets';
    const currentTemplateWeights = progressOnly || dataType === 'targetRecords' ? null
      : await clauseTemplateConfigModel.getActiveWeightMapByActivity(activityId, orgId, undefined,
        dataType === 'calculation', { weightsOnly: dataType === 'recordDetail' });
    // 单条评分明细：只查这一条记录和它的答案，不再为了看一条记录全量重扫整个活动。
    if (dataType === 'recordDetail') {
      if (!recordId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_52a76c0da1 });
      const recordRow = await scoreRecordModel.getById(recordId);
      if (!recordRow || safeString(recordRow.activity_id) !== activityId || access && !access.record(recordRow.id)) {
        return respondScoringResponse(res, { status: 'not_found', message: localeCopy.copy_c173b07ef3 });
      }
      const answerRows = await scoreAnswerModel.getByRecordId(recordId);
      const ansArr = groupStoredAnswers(answerRows).get(recordRow.id) || [];
      const recordWithAnswers = { ...recordRow, answers: ansArr };
      const detailInspection = inspectImmutableRecords([recordWithAnswers], activityId, { readRelated: true });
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
        weightedScore: scoreArithmetic.weightedScore(template.score, template.weight)
      }));
      const excludedByRequireAll = (await detailInspection.completion.relatedExclusions(activityId)).has(safeString(record.id));
      const answerByIndex = record.answerMap;
      const answerGroups = templates.map((tpl) => ({
        templateId: tpl.templateId,
        templateName: tpl.templateName,
        weight: tpl.weight,
        score: roundScore(tpl.score),
        weightedScore: tpl.weightedScore,
        unknownRatioRules: tpl.unknownRatioRules || [],
        unknownCount: tpl.unknownCount,
        unknownEligibleCount: tpl.unknownEligibleCount,
        unknownPercent: tpl.unknownPercent,
        questions: (tpl.questions || []).map((question, qi) => {
          const raw = question.globalQuestionIndex != null ? question.globalQuestionIndex : question.questionIndex;
          const answer = answerByIndex.get(Number(raw));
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

    // 某人评分列表只查匹配这个被评分人的记录。每题分数与总分在点进单条明细时才计算。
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
      const completion = createHistoricalCompletion({ readRelated: true });
      for (const row of targetRowsRaw) {
        const validation = completion.validate(row, activityId);
        if (!validation.ok) {
          addSnapshotDiagnostic(targetDiagnostics, row.id, validation.reason);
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
        completion.add(row.id, snapshot);
      }
      const excludedTargetRecordIds = await completion.relatedExclusions(activityId);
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
      const targetDirectory = targetDirectoryRaw.filter(item => item.isAvailable !== false && safeString(item.id) === targetId)
        .map((item) => normalizeMember(item, orgLookups));
      const scorerDirectory = (scorerDirectoryRaw || targetDirectoryRaw)
        .map((item) => normalizeMember(item, orgLookups));
      // 仅能看部分答卷时，不能把被隐藏的提交人当作待评人。无历史记录时按当前被评人范围判权。
      const canShowPending = !access || (targetRowsRaw.length === allTargetRows.length
        && targetDirectory.length > 0 && access.target(targetDirectory[0]));
      const currentTaskData = buildTaskData(scorerDirectory, activeRules, [], {
        targetMembers: targetDirectory,
        targetId,
        scorersOnly: true
      });
      const resolveScorerKey = createScorerKeyResolver(scorerDirectory);
      const recordByScorer = new Map();
      acceptedRows.forEach((row) => {
        const key = resolveScorerKey({ scorerId: row.scorerKey }) || row.scorerKey;
        if (!recordByScorer.has(key)) recordByScorer.set(key, row);
      });
      const expectedByScorer = new Map();
      for (const [key, task] of currentTaskData.byScorer) {
        if (!recordByScorer.has(key) && (!canShowPending || access && !access.task(task.scorer))) continue;
        expectedByScorer.set(key, task);
      }
      const targetRecordRows = [];
      expectedByScorer.forEach((task, scorerKey) => {
        const recordRow = recordByScorer.get(scorerKey);
        if (recordRow) {
          targetRecordRows.push({ ...recordRow, historicalOnly: false });
          return;
        }
        targetRecordRows.push({
          recordId: '', targetId,
          scorerKey: task.scorerKey, scorerId: task.scorer.id, scorerName: task.scorer.name,
          scorerStudentId: task.scorer.studentId,
          scorerDepartment: safeString(task.scorer.department),
          scorerIdentity: safeString(task.scorer.identity),
          scorerWorkGroup: safeString(task.scorer.workGroup || DEFAULT_WORK_GROUP),
          scorerHistoricalAssignmentUnavailable: false,
          scorerCategoryLabel: [safeString(task.scorer.department), safeString(task.scorer.identity)]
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
    const singleScorer = dataType === 'scorerTargets';
    const selectedIds = singleScorer && access ? access.scorerRecordIds : null;
    const [membersRaw, loadedRecords, orgLookups, activityUnknownRatioPolicy] = await Promise.all([
      scoringTargets.listTargets(orgId, scopedActivity),
      scoreRecordModel.getByActivity(activityId, selectedIds),
      fetchOrgLookups(orgId),
      progressOnly ? null : activityUnknownRatioPolicyModel.getByActivity(orgId, activityId)
    ]);

    const normalizedTargetDirectory = membersRaw.map((item) => normalizeMember(item, orgLookups));
    const members = normalizedTargetDirectory.filter(row => !access || access.target(row));
    // 完成度仍需校验答案，单人任务列表只看提交状态。
    let recordsRaw = loadedRecords;
    const visibleRecords = access ? access.records(recordsRaw) : recordsRaw;
    const taskScope = access ? recordsRaw : null;
    let inspection = singleScorer
      ? inspectImmutableRecords(visibleRecords, activityId, { skipAnswerCheck: true, taskScope })
      : await inspectStoredRecords(visibleRecords, activityId, orgId, {
        discardAnswers: progressOnly, listView: progressOnly ? null : dataType, currentTemplateWeights, taskScope
      });
    if (selectedIds && inspection.diagnostics.skippedRecords && !inspection.diagnostics.acceptedRecords) {
      // 个人所涉可见记录均无效时，复核全场可见答卷，保留部分异常与整场异常的区分。
      recordsRaw = await scoreRecordModel.getByActivity(activityId);
      inspection = inspectImmutableRecords(access.records(recordsRaw), activityId, {
        skipAnswerCheck: true, taskScope: recordsRaw
      });
    }
    // 逐条跳过坏记录：只有整场一条可用记录都没有时才明确失败，避免显示成 0 分。
    const historicalFailure = inspection.failure;
    if (historicalFailure && !inspection.diagnostics.acceptedRecords) {
      return respondScoringResponse(res, Object.assign({}, historicalFailure, {
        message: historicalFailure.status === 'historical_snapshot_missing'
          ? localeCopy.historicalSnapshotMissing
          : localeCopy.historicalSnapshotInvalid
      }));
    }
    const records = inspection.records;
    const activityBrief = { id: scopedActivity.id, targetKind: scopedActivity.target_kind || 'person', name: safeString(scopedActivity.name), description: safeString(scopedActivity.description) };
    const { taskRecords } = inspection;
    const excludedRecordIds = inspection.completion.excludedIds();
    const activeRules = await loadActiveRulesForResultCompletion(activityId, orgLookups);
    // 人员活动共用未按被评范围筛选的目录，评分人权限由 visibleCompletionData 独立核对。
    const scorerDirectory = scopedActivity.target_kind === 'object'
      ? (await participantService.listParticipants(orgId, granularity)).map(item => normalizeMember(item, orgLookups))
      : normalizedTargetDirectory;
    // 当前任务不要求补评失效对象，历史结果和分数仍保留提交时的快照。
    const objectTasks = scopedActivity.target_kind === 'object' && progressOnly;
    const taskOptions = {
      rawTargets: membersRaw,
      targetMembers: objectTasks ? normalizedTargetDirectory.filter((_, index) => membersRaw[index].isAvailable !== false) : normalizedTargetDirectory,
      scorerKey: singleScorer ? scorerKey : ''
    };
    // 单人详情下方直接按目标核销，不再计算整场评分人的完成数。
    let currentTaskData = buildTaskData(scorerDirectory, activeRules, singleScorer ? [] : taskRecords, taskOptions);
    // 仅在整场都没有现行任务时才允许从历史记录还原评分人。个人查无任务时仍须核对全场。
    if (taskOptions.scorerKey && !objectTasks && !currentTaskData.scorerTaskRows.length) {
      currentTaskData = buildTaskData(scorerDirectory, activeRules, [], { ...taskOptions, scorerKey: '' });
    }
    const completionData = visibleCompletionData(currentTaskData, access);

    if (singleScorer) {
      if (!scorerKey) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_66565f7cf6 });
      const scorerMember = !objectTasks && !currentTaskData.scorerTaskRows.length
        ? historicalScorerForDetails(taskRecords, scorerKey, scorerDirectory, access)
        : completionData.scorerTaskRows.find(row => row.scorerKey === scorerKey);
      if (access && !scorerMember) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });
      const expectedTargets = new Map();
      for (const scope of completionData.scopes) {
        if (scope.scorerKey !== scorerKey) continue;
        for (const [id, target] of scope.targets) {
          if (scope.excluded?.has(id) || expectedTargets.has(id)) continue;
          expectedTargets.set(id, {
            targetId: id, targetName: target.name, targetStudentId: target.studentId,
            targetDepartment: target.department, targetIdentity: target.identity,
            targetWorkGroup: target.workGroup || DEFAULT_WORK_GROUP,
            targetKind: target.targetKind || 'person', targetObjectId: target.objectId || null,
            targetGroupName: target.groupName || '', targetSourceType: target.sourceType || '',
            targetSourceId: target.sourceId || '', targetHistoricalAssignmentUnavailable: false
          });
        }
      }
      const submittedRecordMap = new Map();
      taskRecords.forEach((record) => {
        const recordScorerKey = record.scorerId;
        if (recordScorerKey !== scorerKey) return;
        const tid = safeString(record.targetId);
        if (!submittedRecordMap.has(tid)) submittedRecordMap.set(tid, record);
      });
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
      return respondScoringResponse(res, { status: 'success', activity: activityBrief, scorerName: scorerMember?.scorerName || '', scorerTargetRows });
    }

    const scoredTargetIds = new Set();
    records.forEach((record) => {
      if (!excludedRecordIds.has(safeString(record.id))) scoredTargetIds.add(safeString(record.targetId));
    });

    if (dataType === 'completion') {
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

      const filterOptions = personnelFilterOptions(filteredRows);
      if (departmentName) {
        // 应评任务已经按未评数量和姓名排好序，筛选保留原顺序。
        const deptRows = filteredRows.filter((r) => safeString(r.department) === departmentName);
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

    const needsRecords = dataType === 'records';
    const needsDetail = dataType === 'detail';
    const needsCalculation = dataType === 'calculation';

    // 分组总数、排序、任职标注仍须覆盖全部可见结果。展示字段只在分页后组装。
    const calculationRows = [];
    if (needsCalculation) {
      const targetMetaById = new Map();
      const scorerMetaByKey = new Map();
      records.forEach((record) => {
        const tid = safeString(record.targetId);
        if (tid && !targetMetaById.has(tid)) {
          targetMetaById.set(tid, historicalTarget(record));
        }
        const scorerCategoryKey = safeString(record.scorerDepartmentId) + '::' + safeString(record.scorerIdentityId);
        if (!scorerMetaByKey.has(scorerCategoryKey)) {
          scorerMetaByKey.set(scorerCategoryKey, historicalScorer(record));
        }
      });
      const calculationOptions = {
        incremental: true,
        inputRevision: access?.inputRevision,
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
      for (const group of groupResult.groups || []) {
        const target = targetMetaById.get(safeString(group.targetId));
        if (access && !access.target(target || { id: group.targetId })) continue;
        calculationRows.push({
          group, target, scorer: scorerMetaByKey.get(safeString(group.scorerGroupKey)),
          targetId: target?.targetId, name: target?.name, personId: target?.personId,
          department: target?.department, identity: target?.identity, workGroup: target?.workGroup,
          groupName: target?.groupName, sourceType: target?.sourceType,
          contributionScore: toNumber(group.contributionScore, 0)
        });
      }
    }

    const historical = needsRecords || needsDetail;
    const sourceForFilters = historical ? indexHistoricalRows(records, needsDetail) : calculationRows;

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
    const filterOptions = { ...personnelFilterOptions(sourceRows), ...(scopedActivity.target_kind === 'object' ? objectPresentation.filterOptions(sourceForFilters) : {}) };
    const skippedRecords = buildSkippedRecordsReport(inspection.diagnostics,
      inspection.diagnostics.records.length ? new Map(records.map(record => [safeString(record.id), record.targetName])) : null);

    // ── 统一分页：先筛选排序，再切页；不再逐行序列化整个响应估字节 ──
    const scoreFieldForSort = needsRecords ? 'submittedAt' : needsDetail ? 'weightedScore' : 'contributionScore';
    const defaultSort = needsRecords ? 'submitted_desc' : 'score_desc';
    const orderedRows = sortResultRows(sourceRows, safeString(sortMode) || defaultSort, scoreFieldForSort);
    const filteredTargets = new Set();
    for (const row of sourceRows) {
      const id = safeString(row.targetId || row.id);
      if (id) filteredTargets.add(id);
    }
    const pageResult = paginateResultRows(orderedRows, offset, pageSize, { unlimited: !paginationRequested });
    const displayRows = historical
      ? pageResult.rows.map(row => presentHistoricalRow(row, needsDetail, activityId, activityBrief.name, excludedRecordIds))
      : pageResult.rows.map(row => presentCalculationRow(row, inspection.templateNameById));
    const targetPresentation = decorateAssignmentRows(displayRows, sourceForFilters);
    const filteredPayload = {
      status: 'success', activity: activityBrief, overviewRows: [],
      calculationRows: needsCalculation ? targetPresentation.rows : [],
      detailRows: needsDetail ? targetPresentation.rows : [],
      recordRows: needsRecords ? targetPresentation.rows : [],
      scorerCompletionRows: [], scorerTaskRows: completionData.scorerTaskRows,
      needsAssignmentDisambiguation: targetPresentation.needsAssignmentDisambiguation,
      completionBoards: { departments: [] },
      stats: { totalMembers: filteredTargets.size, scoredMembers: 0, recordCount: 0,
        calculationItemCount: calculationRows.length, completedMembers: 0 },
      filterOptions, pagination: pageResult.pagination, skippedRecords, dataType, sortMode
    };
    // Recompute stats after filtering to respect department/identity/workGroup view
    for (const id of filteredTargets) {
      if (scoredTargetIds.has(id)) filteredPayload.stats.scoredMembers++;
    }
    const filteredRecords = records.filter((r) => {
      if (scopedActivity.target_kind === 'object') return objectPresentation.matchesFilters(r, filters, isAllFilter);
      if (!isAllFilter(deptF) && safeString(r.targetDepartment) !== deptF) return false;
      if (!isAllFilter(identF) && safeString(r.targetIdentity) !== identF) return false;
      if (!isAllFilter(wgF) && safeString(r.targetWorkGroup || DEFAULT_WORK_GROUP) !== wgF) return false;
      return true;
    });
    filteredPayload.stats.recordCount = filteredRecords.length;
    filteredPayload.stats.completedMembers = completionData.scorerTaskRows.filter((s) => {
      if (!isAllFilter(deptF) && safeString(s.department) !== deptF) return false;
      if (!isAllFilter(identF) && safeString(s.identity) !== identF) return false;
      if (!isAllFilter(wgF) && safeString(s.workGroup || DEFAULT_WORK_GROUP) !== wgF) return false;
      return toNumber(s.expectedCount, 0) > 0;
    }).filter((s) => toNumber(s.pendingCount, 0) === 0).length;
    const hasRuleLimit = records.some(record =>
      record.ratioRule.unknownRatioPolicies?.some(policy => policy.scopeType === 'scorer_total'));
    const submitted = (activityUnknownRatioPolicy || hasRuleLimit) &&
      new Set(records.map(record => JSON.stringify([record.scorerId, record.targetId])));
    const activityEligiblePlan = await loadResultActivityPlan(
      orgId, activityUnknownRatioPolicy || hasRuleLimit, currentTaskData, access,
      new Set(members.map(row => row.id)), visibleRecords.length !== recordsRaw.length,
      (scorerId, targetId) => submitted.has(JSON.stringify([scorerId, targetId])),
      submitted && new Set(filteredRecords.map(row => row.scorerId))
    );
    filteredPayload.stats.unknownRatio = buildUnknownRatioSummary(
      records,
      activityUnknownRatioPolicy,
      activityEligiblePlan,
      filteredRecords,
      excludedRecordIds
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
}, { allowDetailScope: true }));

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

function oversizedExport(rowCount) {
  return {
    status: 'too_large',
    message: localeFormat(localeCopy.copy_985bc885b8, [rowCount]),
    rowCount,
    maxAllowed: EXPORT_MAX_ROWS
  };
}

// exportScoreResults
router.post('/exportScoreResults', authorizedResultRead('export', async (req, res) => {
  try {
    const activityId = safeString(req.body.activityId);
    const reportType = safeString(req.body.reportType) || 'completion';
    const filters = req.body.filters || {};

    if (!activityId) return respondScoringResponse(res, { status: 'invalid_params', message: localeCopy.copy_c5ed87fa11 });
    const access = req.scoringAccess;
    const admin = access ? null : await ensureAdmin(req);
    if (!access && !admin) return respondScoringResponse(res, { status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const activity = await activityModel.selectedForRequest(req);
    if (!activity) return respondScoringResponse(res, { status: 'activity_not_found', message: localeCopy.copy_939db6a08b });
    const orgId = await getCurrentOrgId();
    const detailExport = reportType === 'detail';
    const [membersRaw, recordsRaw, orgLookups] = await Promise.all([
      detailExport ? [] : scoringTargets.listTargets(orgId, activity),
      scoreRecordModel.getByActivity(activityId),
      detailExport ? null : fetchOrgLookups()
    ]);
    const members = membersRaw.map(item => normalizeMember(item, orgLookups));
    const inspection = await inspectStoredRecords(access ? access.records(recordsRaw) : recordsRaw, activityId, orgId, {
      discardAnswers: !detailExport, taskScope: access ? recordsRaw : null, forExport: true
    });
    const exportHistoricalFailure = inspection.failure;
    if (exportHistoricalFailure) {
      return respondScoringResponse(res, Object.assign({}, exportHistoricalFailure, {
        message: exportHistoricalFailure.status === 'historical_snapshot_missing'
          ? localeCopy.historicalSnapshotMissing
          : localeCopy.historicalSnapshotInvalid
      }));
    }
    const { records, taskRecords } = inspection;
    // 明细只依赖已提交答卷，仍按历史必评范围排除未完成记录。
    let activeRules, currentTaskData;
    if (!detailExport) {
      activeRules = await loadActiveRulesForResultCompletion(activityId, orgLookups);
      const scorerDirectory = activity.target_kind === 'object'
        ? (await participantService.listParticipants(orgId, participantService.normalizeGranularity())).map(item => normalizeMember(item, orgLookups))
        : members;
      currentTaskData = buildTaskData(scorerDirectory, activeRules, taskRecords, {
        rawTargets: membersRaw,
        targetMembers: activity.target_kind === 'object' && reportType === 'completion'
          ? members.filter((_, index) => membersRaw[index].isAvailable !== false) : members
      });
    }
    const activityName = safeString(activity.name);

    let rows = []; let headers = []; let fileName = activityName;

    if (reportType === 'overview') {
      // Use unified scoring engine (same as getScoreResults overview)
      const currentTemplateWeights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(activityId, orgId, undefined, true);
      const calculation = await computeActivityScoreMap(activityId, orgId, {
        incremental: true,
        inputRevision: access?.inputRevision,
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
      const { finalScoreMap, submittedByTarget, targetSnapshots, diagnostics } = calculation;
      const historicalFailure = getHistoricalSnapshotFailure(diagnostics);
      if (historicalFailure) {
        return respondScoringResponse(res, Object.assign({}, historicalFailure, {
          message: historicalFailure.status === 'historical_snapshot_missing'
            ? localeCopy.historicalSnapshotMissing
            : localeCopy.historicalSnapshotInvalid
        }));
      }

      const { expectedByCount, submittedCountByTarget } = buildOverviewProgress(currentTaskData, submittedByTarget);
      const exportTargetIds = new Set();
      expectedByCount.forEach((_, targetId) => exportTargetIds.add(safeString(targetId)));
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
        const expCount = expectedByCount.get(m.id) || 0;
        const submittedCount = submittedCountByTarget.get(m.id) || 0;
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
          expectedScorerCount: expCount, submittedScorerCount: submittedCount,
          completionRate: expCount ? Number(((submittedCount / expCount) * 100).toFixed(2)) : 0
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
    } else if (detailExport) {
      const excludedRecordIds = inspection.completion.excludedIds();
      // 全评条件按完整历史任务核对。再按被评人或对象筛选，一份答卷的所有题目共用相同筛选条件。
      const effective = records.filter(record => !excludedRecordIds.has(safeString(record.id)));
      const selected = activity.target_kind === 'object'
        ? effective.filter(record => objectPresentation.matchesFilters(record, filters, isAllFilter))
        : filterDetailRows(effective, filters);
      const rowCount = selected.reduce((total, record) => total + Math.max(1, record.answerMap.size), 0);
      if (rowCount > EXPORT_MAX_ROWS) return respondScoringResponse(res, oversizedExport(rowCount));
      const currentTemplateWeights = await clauseTemplateConfigModel.getActiveWeightMapByActivity(activityId, orgId, undefined, false);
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
      selected.forEach((record) => {
        const submittedAt = formatListTime(record.submittedAt, timezone);
        const answerMap = record.answerMap;
        if (!answerMap.size) {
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
            submittedAt
          });
          return;
        }
        const templates = getRecordTemplateScores(record, currentTemplateWeights, { countsOnly: true });
        templates.forEach((template) => {
          // 本行统计的是单个模板，多模板合并上限不能直接与本模板的比例对比。
          const limit = (template.unknownRatioRules || []).find(rule => rule.scopeType === 'record'
            || (['clause_all', 'clause_templates'].includes(rule.scopeType)
              && rule.templateIds?.length === 1 && rule.templateIds[0] === template.templateId));
          template.questions.forEach((question) => {
            const answer = answerMap.get(Number(question.globalQuestionIndex ?? question.questionIndex));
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
              recordUnknownRatioLimit: limit ? toNumber(limit.maxPercent, 0) : '',
              submittedAt
            });
          });
        });
      });
      fileName = `${activityName}_${scoringCopy.exportScoreDetail}`;
    } else {
      rows = visibleCompletionData(currentTaskData, access).scorerTaskRows;
      fileName = `${activityName}_${scoringCopy.exportScorerCompletion}`;
      headers = [{ key: 'scorerName', label: localeCopy.copy_b74f5017ad }, { key: 'scorerStudentId', label: localeCopy.copy_1a9dbccd72 }, { key: 'department', label: localeCopy.copy_62f8e70200 }, { key: 'identity', label: localeCopy.copy_474f638a6f }, { key: 'workGroup', label: localeCopy.copy_be736f763d }, { key: 'expectedCount', label: localeCopy.copy_6c33883f9b }, { key: 'submittedCount', label: localeCopy.copy_4430825ac4 }, { key: 'pendingCount', label: localeCopy.copy_4e5e7abce7 }, { key: 'completionRate', label: localeCopy.copy_cc6cc6ec7f }];
    }

    // Apply filters
    let filteredRows = rows;
    if (reportType === 'overview') {
      filteredRows = activity.target_kind === 'object'
        ? rows.filter(row => objectPresentation.matchesFilters(row, filters, isAllFilter))
        : filterOverviewRows(rows, filters);
    } else if (reportType === 'completion') filteredRows = filterScorerRows(rows, filters);

    if (filteredRows.length > EXPORT_MAX_ROWS) return respondScoringResponse(res, oversizedExport(filteredRows.length));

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
    const { fileContent, extension } = await buildScoringExport(
      sheetNames[reportType] || localeCopy.copy_47aa0b0bde, publicScoringHeaders(headers), filteredRows, req.body
    );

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
