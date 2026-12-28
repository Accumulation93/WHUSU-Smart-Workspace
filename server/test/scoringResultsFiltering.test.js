'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const Module = require('node:module');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const realScoreCalc = require('../src/modules/scoring/utils/scoreCalc');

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
const computation = {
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
let activeRules = [];
let activeClauses = [];
let activeConfigs = [];
let activityPolicy = null;
let resultAccess = null;
let budgetReads = 0;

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
  '../models/rateRule': { async getByActivity() { return activeRules; } },
  '../models/rateRuleClause': { async getByRuleIds() { return activeClauses; } },
  '../models/clauseTemplateConfig': { async getByClauseIds() { return activeConfigs; }, async getActiveWeightMapByActivity() { return new Map(); } },
  '../models/scoreRecord': { async getByActivity() { return []; }, async getByTarget() { return []; }, async getByScorerSubject() { return []; } },
  '../models/scoreAnswer': { async getByRecordIds() { return []; } },
  '../models/scoringTargets': {
    isObject() { return false; },
    async listTargets() { return members; }
  },
  '../services/participants': {
    normalizeGranularity() { return 'assignment'; },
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
async function request(body) {
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/getScoreResults', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  return response.json();
}

(async () => {
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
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

    console.log('考核结果筛选统计、无有效成绩与排序回归测试通过');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
