'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const Module = require('node:module');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const realScoreCalc = require('../src/modules/scoring/utils/scoreCalc');
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');

const activity = { id: 'activity-a', name: '考核活动', target_kind: 'person', org_id: 'org-a' };
const members = [
  { id: 'target-a', assignment_id: 'target-a', person_id: 'person-a', name: '甲', department_id: 'dept-a', identity_id: 'identity-a', work_group_id: 'group-a' },
  { id: 'target-b', assignment_id: 'target-b', person_id: 'person-b', name: '乙', department_id: 'dept-b', identity_id: 'identity-a', work_group_id: 'group-b' },
  { id: 'target-c', assignment_id: 'target-c', person_id: 'person-c', name: '丙', department_id: 'dept-b', identity_id: 'identity-a', work_group_id: 'group-b' },
  { id: 'target-no-group', assignment_id: 'target-no-group', person_id: 'person-no-group', name: '无职能组', department_id: 'dept-b', identity_id: 'identity-a', work_group_id: '' },
  { id: 'target-not-scored', assignment_id: 'target-not-scored', person_id: 'person-leader', name: '部门负责人', department_id: 'dept-b', identity_id: 'identity-leader', work_group_id: '' }
];
const finalScoreMap = new Map([
  ['target-a', { finalScore: 80, hasFinalScore: true, contributorCount: 2, unknownCount: 1, unknownEligibleCount: 2, unknownPercent: 50, unknownRecordCount: 1 }],
  ['target-b', { finalScore: null, hasFinalScore: false, contributorCount: 1, unknownCount: 2, unknownEligibleCount: 4, unknownPercent: 50, unknownRecordCount: 2 }]
]);
let computation = {
  finalScoreMap,
  acceptedTargetIds: new Set(['target-a', 'target-b']),
  submittedByTarget: new Map([
    ['target-a', new Set(['target-a'])],
    ['target-b', new Set(['target-b'])],
    ['target-c', new Set(['target-b'])]
  ]),
  expectedByCount: new Map([['target-a', 1], ['target-b', 1], ['target-c', 1]]),
  scorerExpectedCount: new Map([['target-a', 1], ['target-b', 2]]),
  targetSnapshots: new Map(),
  calculationGroups: [
    { targetId: 'target-a', templateId: 'template-1', templateName: '问卷', unknownScorerCategoryKey: 'dept-a::identity-a', unknownScorerDepartment: '部门甲', unknownScorerIdentity: '类别甲', unknownCount: 1, unknownEligibleCount: 2, recordCount: 1, unknownRatioRules: [{ scopeType: 'record', maxPercent: 15 }] },
    { targetId: 'target-b', templateId: 'template-1', templateName: '问卷', unknownScorerCategoryKey: 'dept-b::identity-a', unknownScorerDepartment: '部门乙', unknownScorerIdentity: '类别甲', unknownCount: 2, unknownEligibleCount: 4, recordCount: 2, unknownRatioRules: [{ scopeType: 'record', maxPercent: 15 }] }
  ],
  unknownRatioPolicyRows: [
    { policyId: 'policy-1', scopeType: 'scorer_total', scorerId: 'target-a', clauseId: 'clause-a', templateIds: ['template-1'], maxPercent: 15, ruleId: 'rule-a', targetId: 'target-a', unknownCount: 1, unknownEligibleCount: 2, recordsAboveLimit: true },
    { policyId: 'policy-1', scopeType: 'scorer_total', scorerId: 'target-b', clauseId: 'clause-b', templateIds: ['template-1'], maxPercent: 15, ruleId: 'rule-b', targetId: 'target-b', unknownCount: 2, unknownEligibleCount: 4, recordsAboveLimit: true }
  ],
  unknownRatioSummary: null,
  diagnostics: { totalRecords: 3, acceptedRecords: 3, skippedRecords: 0, reasons: {}, records: [] }
};
// 已完成的两名评分人分别负责任职所在组。历史必评列表本身不能生成当前任务。
let activeRules = ['a','b'].map(key => ({
  id: 'rule-' + key, scorer_selection: 'assignments', scorer_assignment_ids: ['target-' + key],
  allow_self_assessment: 1, is_active: 1
}));
let activeClauses = activeRules.map(rule => ({
  id: 'clause-' + rule.id, rule_id: rule.id, scope_type: 'same_work_group_identity',
  target_identity_id: 'identity-a', require_all_complete: 0
}));
let activeConfigs = activeClauses.map(clause => ({
  clause_id: clause.id, template_id: 'template-1', weight: 1, sort_order: 1
}));
let activityPolicy = null;
let resultAccess = null;
let budgetReads = 0;
let ruleReads = 0;
const submissions = [];
const submittedAnswers = [];

function addSubmission(scorerId, targetId, count, required = [], unknownRatioPolicies = [], sameGroup = false) {
  const person = id => ({
    participantId: id, subjectKey: 'assignment:' + id, assignmentId: id, personId: 'person-' + id,
    context: { assignmentId: id, departmentId: id === 'target-a' ? 'dept-a' : 'dept-b',
      department: id === 'target-a' ? '部门甲' : '部门乙', identityCategoryId: 'identity-a',
      ...(sameGroup && { workGroupId: 'group-b', departmentId: 'dept-b', department: '部门乙' }) }
  });
  const id = scorerId + '-' + targetId;
  const questions = Array.from({ length: 4 }, (_, i) => ({
    id: 'q' + i, questionIndex: i + 1, globalQuestionIndex: i + 1, maxValue: 10,
    minValue: 0, stepValue: 1, weight: 1, allowUnknown: true
  }));
  const snapshot = canonicalizeCalculationSnapshot({
    version: 7, activityId: activity.id, participantGranularity: 'assignment',
    templateConfigSignature: id, scorer: person(scorerId), target: person(targetId),
    rule: { id: 'rule-b', scorerDepartmentId: 'dept-b', scorerIdentityCategoryId: 'identity-a',
      allowSelfAssessment: !sameGroup, unknownRatioPolicies },
    clause: { id, scopeType: 'all_people', requireAllComplete: !!required.length, requiredTargets: required.map(person),
      ...(sameGroup && { id: 'clause-b', scopeType: 'same_work_group_identity', targetIdentityCategoryId: 'identity-a' }) },
    templates: [{ templateId: 'template-1', sortOrder: 1, weight: 1, questions }]
  });
  submissions.push({ id, template_config_signature: id, calculation_context_snapshot: JSON.stringify(snapshot) });
  questions.forEach((q, index) => submittedAnswers.push({
    record_id: id, question_index: q.questionIndex, score: 0, is_unknown: index < count ? 1 : 0
  }));
}

const model = () => ({ async getAll() { return []; }, async get() { return {}; } });
const activityModel = {
  async selectedForRequest(request) {
    return request.body.activityId === activity.id ? activity : null;
  }
};
const departmentModel = { async getAll() { return [{ id: 'dept-a', name: '部门甲' }, { id: 'dept-b', name: '部门乙' }]; } };
const identityModel = { async getAll() { return [{ id: 'identity-a', name: '类别甲' }]; } };
const workGroupModel = { async getAll() { return [{ id: 'group-a', name: '组甲' }, { id: 'group-b', name: '组乙' }]; } };
const scoreCalcMock = {
  ...realScoreCalc,
  async computeActivityScoreMap() { return computation; },
  async computeValidScoreMap() { return computation; },
  async listScoreCalculationGroups() { return { groups: [], targetSnapshots: new Map(), diagnostics: computation.diagnostics }; }
};
const mocks = {
  '../../../core/services/adminRequestContext': { async resolveRequestAdmin(request) { return request.admin; } },
  '../../../utils/orgContext': { async getCurrentOrgId() { return 'org-a'; } },
  '../../../config/db': {},
  '../../../core/models/systemConfig': { async get() { return { timezone: 8 }; } },
  '../models/scoreActivity': activityModel,
  '../models/activityUnknownRatioPolicy': { async getByActivity() { return activityPolicy; } },
  '../../../core/models/department': departmentModel,
  '../../../core/models/identity': identityModel,
  '../../../core/models/workGroup': workGroupModel,
  '../models/scoreTemplate': { async getAll() { return []; } },
  '../models/scoreQuestion': {
    async getByTemplateIds() { return []; },
    async countEligibleByTemplate(orgId, ids) {
      assert.equal(orgId, 'org-a');
      assert.deepEqual(ids, ['template-1']);
      budgetReads += 1;
      return new Map([['template-1', 18]]);
    }
  },
  '../models/rateRule': { async getByActivity() { ruleReads++; return activeRules; } },
  '../models/rateRuleClause': { async getByRuleIds() { return activeClauses; } },
  '../models/clauseTemplateConfig': { async getByClauseIds() { return activeConfigs; }, async getActiveWeightMapByActivity() { return new Map(); } },
  '../models/scoreRecord': {
    async getByActivity() { return submissions; },
    async getById(id) {
      const row = submissions.find(record => record.id === id);
      return row && { ...row, activity_id: activity.id };
    },
    async getByTarget(_, targetId) {
      return submissions.filter(row => JSON.parse(row.calculation_context_snapshot).target.participantId === targetId);
    },
    async getByScorerSubjects(keys) {
      return submissions.filter(row => keys.includes(JSON.parse(row.calculation_context_snapshot).scorer.subjectKey));
    }
  },
  '../models/scoreAnswer': {
    async getByRecordId(id) { return submittedAnswers.filter(a => a.record_id === id); },
    async getCalculationScores(ids, orgId) {
      assert.equal(orgId, 'org-a');
      return submittedAnswers.filter(a => ids.includes(a.record_id)).reverse();
    }
  },
  '../models/scoringTargets': {
    isObject() { return false; },
    async listTargets() { return members; }
  },
  '../services/participants': {
    normalizeGranularity() { return 'assignment'; },
    isSameNaturalPerson(a, b) { return a.personId === b.personId; },
    async listParticipants() { return members; },
    buildAssignmentLabel() { return ''; },
    resolveHistoricalParticipant() { return {}; },
    participantRecordId() { return ''; }
  },
  '../utils/sharedCache': { async versionedKey(key) { return key; }, async get() { return null; }, async set() {}, async invalidateKey() {} },
  '../utils/scoreCalc': scoreCalcMock
};

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  return Object.hasOwn(mocks, request) ? mocks[request] : originalLoad.call(this, request, parent, isMain);
};
const router = require('../src/modules/scoring/routes/results');
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use((request, response, next) => {
  request.admin = { id: 'admin-a', admin_level: 'admin', org_id: 'org-a' };
  request.scoringAccess = resultAccess;
  next();
});
app.use('/api', router);

let server;
async function request(body, endpoint = 'getScoreResults') {
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  return response.json();
}

async function verifyHistoricalIndexes() {
  addSubmission('target-a', 'target-b', 1);
  const id = submissions[0].id;
  submittedAnswers.forEach((answer, index) => { answer.score = [0, 8, 5, 9][index]; });
  const body = { activityId: activity.id, recordId: id };
  const read = async () => ({
    detail: await request({ ...body, dataType: 'detail' }),
    single: await request({ ...body, dataType: 'recordDetail' }),
    exported: await request({ ...body, reportType: 'detail', format: 'csv', exportEncoding: 'csv-utf8-bom' }, 'exportScoreResults')
  });
  const first = await read();
  assert.equal(first.single.status, 'success', first.single.message);
  assert.equal(first.detail.detailRows[0].templateScore, 22);
  assert.equal(first.detail.stats.unknownRatio.templates[0].unknownCount, 1);
  const template = first.single.recordDetail.templates[0];
  assert.deepEqual(template.questions.map(q => [q.score, q.isUnknown]), [[0, true], [8, false], [5, false], [9, false]]);
  assert.equal(first.exported.status, 'success');
  submittedAnswers.forEach(answer => { answer.question_index--; });
  const legacy = await read();
  assert.deepEqual(legacy.single.recordDetail.rawAnswers.map(a => a.questionIndex), [0, 1, 2, 3]);
  assert.deepEqual(legacy.single.recordDetail.templates, first.single.recordDetail.templates);
  assert.deepEqual(legacy.detail, first.detail);
  assert.equal(legacy.exported.fileContent, first.exported.fileContent);
  submissions.length = 0;
  submittedAnswers.length = 0;
}

async function verifyGroupChange() {
  const previous = computation;
  activeRules[0].allow_self_assessment = 0;
  const connection = {
    async query(sql) {
      if (sql.includes('FROM score_records')) return [submissions];
      if (sql.includes('FROM score_answers')) return [submittedAnswers];
      assert.fail(sql);
    }
  };
  // 甲乙原来互评，甲调组后乙与丙互评。保留原成绩，但旧答卷不能抵扣新任务。
  const body = { activityId: activity.id, filters: { department: '部门乙', workGroup: '组乙' } };
  const submit = (from, to) => addSubmission('target-' + from, 'target-' + to, 0, [], [], true);
  submit('b', 'a');
  submit('a', 'b');
  for (const done of [0, 1]) {
    if (done) {
      submit('c', 'b');
      submit('b', 'c');
    }
    computation = await realScoreCalc.computeActivityScoreMap(activity.id, 'org-a', {
      includeCounts: true, currentTemplateWeights: new Map(), connection
    });
    const overview = await request({ ...body, dataType: 'overview' });
    assert.equal(overview.status, 'success');
    assert.equal(overview.stats.completedMembers, done * 2);
    assert.equal(overview.stats.recordCount, 1 + done * 2);
    const b = overview.overviewRows.find(item => item.id === 'target-b');
    assert.equal(b.finalScore, 0);
    assert.equal(b.recordCount, 1 + done);
    assert.deepEqual([b.submittedScorerCount, b.expectedScorerCount, b.pendingScorerCount, b.completionRate],
      [done, 1, 1 - done, done * 100]);
    const target = await request({ activityId: activity.id, dataType: 'targetRecords', targetId: 'target-b' });
    assert.equal(target.stats.pendingScorerCount, b.pendingScorerCount);
    assert.equal(target.targetRecordRows.find(r => r.scorerId === 'target-a').historicalOnly, true);
    if (!done) {
      const pending = target.targetRecordRows.find(row => row.status === 'pending');
      assert.deepEqual([pending.scorerName, pending.scorerDepartment, pending.scorerIdentity, pending.scorerWorkGroup],
        ['丙', '部门乙', '类别甲', '组乙']);
      const byScorer = await request({ activityId: activity.id, dataType: 'scorerTargets', scorerKey: 'target-c' });
      assert.equal(byScorer.status, 'success', byScorer.message);
      const other = byScorer.scorerTargetRows.find(row => row.targetId === 'target-b');
      assert.deepEqual([other.targetName, other.targetDepartment, other.targetIdentity, other.targetWorkGroup, other.status],
        ['乙', '部门乙', '类别甲', '组乙', 'pending']);
    }
    for (const dataType of ['completion', 'records', 'detail']) {
      const view = await request({ ...body, dataType });
      assert.equal(view.stats.completedMembers, overview.stats.completedMembers, dataType);
    }
    const csv = await request({ ...body, reportType: 'overview', format: 'csv', exportEncoding: 'csv-utf8-bom' },
      'exportScoreResults');
    assert.equal(csv.status, 'success');
    const line = csv.fileContent.split(/\r?\n/).find(row => row.startsWith('乙,'));
    assert.deepEqual(line.split(',').slice(-3).map(Number), [done, 1, done * 100]);
    // 明细按提交时的题目导出。换组前的两份答卷仍在，不必为每个评分人再生成当前任务。
    const beforeDetail = ruleReads;
    const detail = await request({ activityId: activity.id, reportType: 'detail', format: 'csv', exportEncoding: 'csv-utf8-bom' },
      'exportScoreResults');
    assert.equal(detail.status, 'success', detail.message);
    assert.equal(detail.fileContent.trimEnd().split(/\r?\n/).length, 1 + (2 + 2 * done) * 4);
    assert.equal(ruleReads - beforeDetail, 0, '明细导出不重复读取当前任务规则');
  }
  const all = await request({ activityId: activity.id, dataType: 'overview' });
  assert.equal(all.stats.recordCount, 4);
  assert.equal(all.overviewRows.find(row => row.id === 'target-a').recordCount, 1);
  computation = previous;
  submissions.length = 0;
  submittedAnswers.length = 0;
  activeRules[0].allow_self_assessment = 1;
}

(async () => {
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    await verifyHistoricalIndexes();
    const all = await request({ activityId: activity.id, dataType: 'overview' });
    assert.equal(all.status, 'success');
    assert.equal(all.overviewRows[0].id, 'target-a',
      '有效完整成绩必须排在缺少评价部分或完全没有成绩的成员之前');
    assert.deepEqual(
      all.overviewRows.slice(1).map(row => row.id).sort(),
      ['target-b', 'target-c'],
      '缺少评价部分和无有效成绩的成员都排在完整成绩之后'
    );
    assert.equal(all.overviewRows[0].hasFinalScore, true);
    assert.equal(all.overviewRows[1].hasFinalScore, false);
    assert.equal(all.overviewRows[1].finalScore, null);
    assert.equal(all.overviewRows[2].hasFinalScore, false);
    assert.equal(all.stats.totalMembers, 3);
    assert.equal(all.overviewRows.some(row => row.id === 'target-not-scored'), false,
      '只承担评分职责、不在考核对象范围的成员不能混入结果列表');
    assert.equal(all.stats.scoredMembers, 2, '收到有效评分按有效记录所属对象统计');
    assert.equal(all.stats.completedMembers, 2);

    const filtered = await request({
      activityId: activity.id,
      dataType: 'overview',
      filters: { department: '部门甲' }
    });
    assert.equal(filtered.status, 'success');
    assert.deepEqual(filtered.overviewRows.map(row => row.id), ['target-a']);
    assert.equal(filtered.stats.totalMembers, 1);
    assert.equal(filtered.stats.scoredMembers, 1);
    assert.equal(filtered.stats.completedMembers, 1,
      '按部门筛选后已完成评分人数必须只统计该筛选范围内的评分人');
    assert.equal(filtered.stats.unknownRatio.templates[0].unknownCount, 1,
      '筛选后的“不了解”统计不能继续使用全活动数据');
    assert.equal(filtered.stats.unknownRatio.templates[0].unknownEligibleCount, 2);
    assert.equal(filtered.stats.unknownRatio.policies[0].unknownCount, 1,
      '筛选后的累计比例限制统计必须随对象筛选同步');
    assert.equal(filtered.stats.unknownRatio.policies[0].violatingScorerCount, 1);

    activeRules = [{
      id: 'rule-b', scorer_department_id: 'dept-b', scorer_identity_id: 'identity-a',
      scorer_selection: 'conditions', scorer_assignment_ids: null,
      allow_self_assessment: 1, nature_ids: null, is_active: 1
    }];
    activeClauses = [{
      id: 'clause-b', rule_id: 'rule-b', scope_type: 'same_work_group_identity',
      target_identity_id: 'identity-a', require_all_complete: 0, nature_ids: null
    }];
    activeConfigs = [{
      clause_id: 'clause-b', template_id: 'template-1', weight: 1,
      sort_order: 1, calculation_method: 'weighted_average',
      trim_high_count: 0, trim_low_count: 0
    }];

    const completion = await request({
      activityId: activity.id,
      dataType: 'completion',
      filters: {}
    });
    assert.equal(completion.status, 'success');
    assert.deepEqual(
      completion.scorerCompletionRows.map(row => row.scorerId).sort(),
      ['target-b', 'target-c'],
      '完成情况必须由当前规则生成；从没有提交记录的评分人仍必须出现，没有职能组的人不能组成虚假的同组关系'
    );
    assert.deepEqual(
      completion.scorerCompletionRows
        .map(row => ({ id: row.scorerId, expected: row.expectedCount, submitted: row.submittedCount }))
        .sort((left, right) => left.id.localeCompare(right.id)),
      [
        { id: 'target-b', expected: 2, submitted: 0 },
        { id: 'target-c', expected: 2, submitted: 0 }
      ]
    );
    assert.equal(completion.scorerCompletionRows.some(row => row.scorerId === 'target-no-group'), false);

    const ruledOverview = await request({ activityId: activity.id, dataType: 'overview' });
    assert.equal(
      ruledOverview.overviewRows.some(row => row.id === 'target-no-group'),
      false,
      '没有职能组的人不满足同职能组规则，不能混进结果目录'
    );

    const targetRecords = await request({
      activityId: activity.id,
      dataType: 'targetRecords',
      targetId: 'target-c'
    });
    assert.equal(targetRecords.status, 'success');
    assert.deepEqual(
      targetRecords.targetRecordRows.map(row => ({ scorer: row.scorerId, status: row.status })).sort((left, right) => left.scorer.localeCompare(right.scorer)),
      [
        { scorer: 'target-b', status: 'pending' },
        { scorer: 'target-c', status: 'pending' }
      ],
      '查看单个对象的评分名单必须包含尚未提交的应评人，不能只列已有记录'
    );
    assert.equal(targetRecords.stats.expectedScorerCount, 2);
    assert.equal(targetRecords.stats.pendingScorerCount, 2);

    await verifyGroupChange();

    // 本节仅 b 给 b 提交，b 给 c 的应评任务仍未提交。
    computation.submittedByTarget.delete('target-c');
    assert.equal(budgetReads, 0, '未设活动上限时不额外查询题量');
    activityPolicy = { id: 'activity-policy', maxPercent: 15 };
    computation.unknownRatioPolicyRows.push({
      policyId: activityPolicy.id, scopeType: 'scorer_activity_total', scorerId: 'target-b',
      templateIds: [], maxPercent: 15, ruleId: 'rule-b', targetId: 'target-b',
      unknownCount: 2, unknownEligibleCount: 4, recordsAboveLimit: false
    });
    const budget = await request({ activityId: activity.id, dataType: 'overview' });
    assert.equal(budget.status, 'success');
    const summary = budget.stats.unknownRatio.policies.find(row => row.policyId === activityPolicy.id);
    assert.equal(summary.unknownEligibleCount, 22, '已交 4 题加未交 18 题，已交对象不能重复计入');
    assert.equal(summary.violatingScorerCount, 0);
    assert.equal(budgetReads, 1, '按组织一次加载全部应评题量');
    resultAccess = { target: row => row.id !== 'target-c', task: () => true };
    const restricted = await request({ activityId: activity.id, dataType: 'overview' });
    assert.equal(restricted.status, 'success');
    assert.equal(restricted.stats.unknownRatio.policies.some(row => row.policyId === activityPolicy.id), false,
      '无权读取部分对象时不暴露活动级任务量，也不能按可见部分误判超限');
    assert.equal(restricted.stats.unknownRatio.templates.length, 1, '相同模板按规则合并展示');
    assert.equal(restricted.stats.unknownRatio.templates[0].unknownEligibleCount, 6, '可见对象的已答题量仍应显示');
    assert.equal(budgetReads, 1, '部分范围不读取授权外任务的题量');

    // 甲部门命中 b，b 在乙部门另存了一张未生效的问卷；只给乙部门评分的 c 不计入甲。
    resultAccess = null;
    addSubmission('target-b', 'target-a', 2);
    addSubmission('target-b', 'target-b', 2, ['target-b', 'target-c']);
    addSubmission('target-c', 'target-b', 3);
    const activityRow = computation.unknownRatioPolicyRows.at(-1);
    computation.unknownRatioPolicyRows.push({ ...activityRow, targetId: 'target-a' },
      { ...activityRow, scorerId: 'target-c', unknownCount: 3 });
    const filteredBudget = dataType => request({
      activityId: activity.id, dataType, filters: { department: '部门甲' }
    });
    for (const view of ['overview', 'records', 'detail', 'calculation']) {
      const response = await filteredBudget(view);
      assert.equal(response.status, 'success', view);
      const ratio = response.stats.unknownRatio;
      const total = ratio.policies.find(row => row.policyId === activityPolicy.id);
      assert.deepEqual([total.scorerCount, total.recordCount, total.unknownCount, total.unknownEligibleCount,
        total.violatingScorerCount], [1, 2, 4, 26, 1], view + ' 应包含本人筛选外的已交题量和待交 18 题');
      assert.equal(ratio.templates[0].recordCount, 1, '模板只统计筛选内已生效的答卷');
      assert.equal(response.stats.recordCount, 1);
    }
    const withinDeptB = await request({ activityId: activity.id, dataType: 'records', filters: { department: '部门乙' } });
    assert.equal(withinDeptB.stats.unknownRatio.templates[0].unknownCount, 3);
    assert.equal(withinDeptB.stats.unknownRatio.policies[0].unknownCount, 7,
      '筛选内只有未生效问卷的评分人仍须计入活动额度统计');
    const readsBeforeRestricted = budgetReads;
    for (const scope of [{ task: () => false, records: rows => rows },
      { task: () => true, records: rows => rows.slice(0, 1) }]) {
      resultAccess = { target: () => true, ...scope };
      const result = await filteredBudget('detail');
      assert.equal(result.stats.unknownRatio.policies.length, 0);
      assert.equal(result.stats.unknownRatio.templates[0].recordCount, 1);
    }
    assert.equal(budgetReads, readsBeforeRestricted, '权限不足不额外查询任务量');
    submissions.length = 0;
    submittedAnswers.length = 0;
    resultAccess = null;
    activityPolicy = null;
    const ruleLimit = { scopeType: 'scorer_total', maxPercent: 50, templateIds: ['template-1'] };
    addSubmission('target-b', 'target-a', 0, [], [{ ...ruleLimit, policyId: 'before' }]);
    addSubmission('target-b', 'target-b', 4, [], [{ ...ruleLimit, policyId: 'after' }]);
    computation.unknownRatioPolicyRows = [
      { ...ruleLimit, policyId: 'before', ruleId: 'rule-b', scorerId: 'target-b', targetId: 'target-a', unknownCount: 0, unknownEligibleCount: 4 },
      { ...ruleLimit, policyId: 'after', ruleId: 'rule-b', scorerId: 'target-b', targetId: 'target-b', unknownCount: 4, unknownEligibleCount: 4 }
    ];
    computation.submittedByTarget.set('target-a', new Set(['target-b']));
    for (const view of ['overview', 'records', 'detail', 'calculation']) {
      const response = await filteredBudget(view);
      assert.equal(response.status, 'success', view);
      assert.deepEqual(response.stats.unknownRatio.policies.map(row => [
        row.unknownCount, row.unknownEligibleCount, row.violatingScorerCount
      ]), [[4, 26, 0]], view + ' 未设活动上限时也要纳入本人同一规则下所有待交与筛选外已交题目');
    }
    const resaved = await request({ activityId: activity.id, dataType: 'detail' });
    assert.deepEqual(resaved.stats.unknownRatio.policies.map(row => [row.unknownPercent, row.exceeded]), [[15.385, false]]);
    assert.deepEqual(resaved.stats.unknownRatio.templates.map(item => item.scopes[0].exceeded), [false, false],
      '同一评分人的单份问卷 4/4，合计 4/26 未超过 50% 的规则累计限制');
    resultAccess = { target: () => true, task: () => false, records: rows => rows };
    const restrictedRule = await filteredBudget('detail');
    assert.deepEqual(restrictedRule.stats.unknownRatio.policies, []);
    assert.deepEqual(restrictedRule.stats.unknownRatio.templates[0].scopes, []);
    submissions.length = 0;
    submittedAnswers.length = 0;

    // 纯客观录入也算收到评分，但不增加主观答卷或已完成的评分人数。
    resultAccess = null;
    activityPolicy = null;
    activeRules = [];
    activeClauses = [];
    activeConfigs = [];
    computation.acceptedTargetIds.clear();
    computation.submittedByTarget.clear();
    computation.scorerExpectedCount.clear();
    computation.expectedByCount.clear();
    computation.calculationGroups = [];
    computation.unknownRatioPolicyRows = [];
    for (const [id, score] of [['target-a', 80], ['target-b', 0], ['target-c', null]]) {
      finalScoreMap.set(id, {
        finalScore: score, hasFinalScore: score != null,
        objectiveItems: [{ itemId: 'objective-1', score }]
      });
    }
    let invalidated = 0;
    mocks['../utils/sharedCache'].get = async () => invalidated ? null : ({
      historicalIntegrityVerified: true, resultSchemaVersion: 9, overviewRows: [], stats: { scoredMembers: 0 }
    });
    mocks['../utils/sharedCache'].invalidateKey = async () => { invalidated++; };
    const objective = await request({ activityId: activity.id, dataType: 'overview' });
    assert.equal(invalidated, 1, '旧缓存无法区分历史题号起点，不能继续复用');
    assert.equal(objective.stats.totalMembers, 3);
    assert.equal(objective.stats.scoredMembers, 2);
    assert.equal(objective.stats.recordCount, 0);
    assert.equal(objective.stats.completedMembers, 0);
    computation.acceptedTargetIds.add('target-b');
    const mixed = await request({ activityId: activity.id, dataType: 'overview', filters: { department: '部门乙' } });
    assert.equal(mixed.stats.totalMembers, 2);
    assert.equal(mixed.stats.scoredMembers, 1, '同一人有主观和客观评分只统计一次，未录入不算 0 分');
    resultAccess = { target: row => row.id !== 'target-b', task: () => true };
    const scoped = await request({ activityId: activity.id, dataType: 'overview' });
    assert.equal(scoped.stats.scoredMembers, 1);
    console.log('考核结果筛选统计、无有效成绩与排序回归测试通过');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
