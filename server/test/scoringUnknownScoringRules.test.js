'use strict';

const assert = require('assert');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const Module = require('module');
const {
  canonicalizeCalculationSnapshot
} = require('../src/modules/scoring/utils/calculationSnapshotSchema');

const activityId = 'activity-unknown-test';
const orgId = 'org-unknown-test';
const ruleId = 'rule-unknown-test';
const templateId = 'template-unknown-test';
const clauseId = 'clause-unknown-test';
const targetIds = ['target-1', 'target-2', 'target-3'];

function makeRecord(id, scorerId, targetId, scores) {
  const raw = {
    version: 7,
    capturedAt: '2026-12-17 05:00:00.000',
    activityId,
    participantGranularity: 'assignment',
    templateConfigSignature: 'template-unknown-test[1|weighted_average|0|0]',
    scorer: {
      participantId: scorerId,
      subjectKey: 'assignment:' + scorerId,
      personId: 'person-' + scorerId,
      assignmentId: scorerId,
      context: {
        departmentId: 'dept-1',
        identityCategoryId: 'identity-scorer',
        workGroupId: 'work-group-1'
      }
    },
    target: {
      participantId: targetId,
      subjectKey: 'assignment:' + targetId,
      personId: 'person-' + targetId,
      assignmentId: targetId,
      context: {
        departmentId: 'dept-1',
        identityCategoryId: 'identity-target',
        workGroupId: 'work-group-1'
      }
    },
    rule: {
      id: ruleId,
      natureIds: ['staff'],
      scorerSelection: 'conditions',
      scorerAssignmentIds: [],
      scorerDepartmentId: 'dept-1',
      scorerIdentityCategoryId: 'identity-scorer',
      allowSelfAssessment: true,
      unknownRatioPolicies: [{
        policyId: 'policy-per-scorer',
        scopeType: 'scorer_total',
        clauseId: '',
        templateIds: [templateId],
        maxPercent: 50
      }, {
        policyId: 'policy-activity-total',
        scopeType: 'scorer_activity_total',
        clauseId: '',
        templateIds: [],
        maxPercent: 15
      }]
    },
    clause: {
      id: clauseId,
      natureIds: ['staff'],
      objectIds: [],
      groupNames: [],
      scopeType: 'all_people',
      targetIdentityCategoryId: '',
      requireAllComplete: true,
      requiredTargets: targetIds.map(item => ({
        participantId: item,
        subjectKey: 'assignment:' + item,
        personId: 'person-' + item,
        assignmentId: item
      }))
    },
    templates: [{
      templateId,
      templateName: '测试问卷',
      weight: 1,
      sortOrder: 1,
      calculationMethod: 'weighted_average',
      trimHighCount: 0,
      trimLowCount: 0,
      questions: [{
        id: 'q1', questionIndex: 1, globalQuestionIndex: 1, question: '一',
        scoreLabel: '', minValue: 0, startValue: 0, maxValue: 10, stepValue: 1,
        weight: 1, allowUnknown: true, scoreOptions: []
      }, {
        id: 'q2', questionIndex: 2, globalQuestionIndex: 2, question: '二',
        scoreLabel: '', minValue: 0, startValue: 0, maxValue: 10, stepValue: 1,
        weight: 1, allowUnknown: true, scoreOptions: []
      }, {
        id: 'q3', questionIndex: 3, globalQuestionIndex: 3, question: '三',
        scoreLabel: '', minValue: 0, startValue: 0, maxValue: 10, stepValue: 1,
        weight: 1, allowUnknown: true, scoreOptions: []
      }]
    }]
  };
  const snapshot = canonicalizeCalculationSnapshot(raw);
  return {
    id,
    scorer_assignment_id: scorerId,
    target_assignment_id: targetId,
    submitted_at: '2026-12-17 05:00:00.000',
    template_config_signature: snapshot.templateConfigSignature,
    calculation_context_snapshot: JSON.stringify(snapshot)
  };
}

const scoreMap = {
  's1-target-1': [8, 10, 10],
  's2-target-1': [6, 10, 10],
  's1-target-2': [10, 10, 10],
  's2-target-2': [10, 10, 10],
  's1-target-3': [10, 4, 10],
  's2-target-3': [10, 4, 10]
};
const records = [];
const answers = [];
for (const scorerId of ['s1', 's2']) {
  for (const targetId of targetIds) {
    const recordId = scorerId + '-' + targetId;
    records.push(makeRecord(recordId, scorerId, targetId, scoreMap[recordId]));
    scoreMap[recordId].forEach((score, index) => {
      answers.push({
        record_id: recordId,
        question_index: index + 1,
        score,
        is_unknown: 0
      });
    });
  }
}
// target-1 的 s1 在 q1 选择不了解，必须只按 s2 的有效分计算该题。
answers.find(item => item.record_id === 's1-target-1' && item.question_index === 1).is_unknown = 1;
// target-3 所有评分人都对 q2 选择不了解，不能取同组其他对象的分数。
for (const recordId of ['s1-target-3', 's2-target-3']) {
  answers.find(item => item.record_id === recordId && item.question_index === 2).is_unknown = 1;
}
// 全组所有成员对 q3 都选择不了解，必须整题不计分。
for (const item of answers.filter(answer => answer.question_index === 3)) item.is_unknown = 1;

const pool = {
  async query(sql) {
    if (sql.includes('FROM score_objective_items i')) return [[]];
    if (sql.includes('FROM rate_target_rules rule_row')) {
      return [[{
        rule_id: ruleId,
        template_id: templateId,
        weight: 1,
        calculation_method: 'weighted_average',
        trim_high_count: 0,
        trim_low_count: 0
      }]];
    }
    if (sql.includes('FROM score_records')) return [records];
    if (sql.includes('FROM score_answers')) return [answers];
    if (!/^\s*SELECT\b/i.test(sql)) throw new Error('结果计算不得写库：' + sql);
    throw new Error('未预期查询：' + sql);
  }
};

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === '../../../config/db') return pool;
  if (request === '../../../utils/logger') return { logger: { debug() {} } };
  return originalLoad.call(this, request, parent, isMain);
};
const {
  computeValidScoreMap,
  buildUnknownRatioSummaryForTargets
} = require('../src/modules/scoring/utils/scoreCalc');
Module._load = originalLoad;

(async () => {
  const result = await computeValidScoreMap(activityId, orgId, { includeCounts: true });
  const scores = result.finalScoreMap;
  assert.strictEqual(scores.get('target-1').finalScore, 16,
    '单个评分人选择“不了解”的题目必须只取其他有效评分，不能按0分摊低平均');
  assert.strictEqual(scores.get('target-2').finalScore, 20,
    '全组均无有效分的题目必须整题不计分，其余题目保持有效');
  assert.strictEqual(scores.get('target-3').finalScore, 10,
    '“不了解”不计分，也不借用同职能组其他对象的平均分');
  const ratioPolicy = result.unknownRatioSummary.policies[0];
  assert.strictEqual(ratioPolicy.scorerCount, 2);
  assert.strictEqual(ratioPolicy.unknownCount, 9);
  assert.strictEqual(ratioPolicy.unknownPercent, 50);
  assert.strictEqual(ratioPolicy.violatingScorerCount, 1,
    '15%限制必须逐个评分人判断：s1为55.56%，s2为44.44%，不能按全体50%判为通过');
  assert.strictEqual(ratioPolicy.exceeded, true);
  const activityPolicy = result.unknownRatioSummary.policies.find(item => (
    item.scopeType === 'scorer_activity_total'
  ));
  assert.strictEqual(activityPolicy.scorerCount, 2);
  assert.strictEqual(activityPolicy.unknownCount, 9);
  assert.strictEqual(activityPolicy.unknownEligibleCount, 18);
  assert.strictEqual(activityPolicy.unknownPercent, 50);
  assert.strictEqual(activityPolicy.violatingScorerCount, 2,
    '跨全部评分规则累计也必须按每个评分人分别判断，不能合并两人的比例');
  assert.strictEqual(activityPolicy.exceeded, true);

  const activityEligiblePlan = new Map([
    ['s1', new Map([['target-1', 100], ['target-4', 21]])],
    ['s2', new Map([['target-3', 0], ['target-4', 31]])]
  ]);
  const planned = await computeValidScoreMap(activityId, orgId, { includeCounts: true, activityEligiblePlan });
  const [ruleSummary, activitySummary] = planned.unknownRatioSummary.policies;
  assert.deepStrictEqual(ruleSummary, ratioPolicy, '活动额度不应改变其他累计政策');
  assert.strictEqual(activitySummary.unknownCount, 9);
  assert.strictEqual(activitySummary.unknownEligibleCount, 70,
    '已交记录按快照每人 9 题，未交任务分别追加 21 和 31 题，同一人只计算一次');
  assert.strictEqual(activitySummary.recordsAboveLimit, 0, '整场累计上限不应产生单份超限记录');
  assert.strictEqual(activitySummary.violatingScorerCount, 1,
    's1 已用 5/30 仍超限，s2 已用 4/40 未超限，不能按合并后的 9/70 判断');
  assert.strictEqual(planned.finalScoreMap.get('target-1').finalScore, 16, '额度统计不能修改已计入的有效分数');

  const early = [{ policyId: 'p', scopeType: 'scorer_activity_total', scorerId: 's1',
    targetId: 'first', unknownCount: 3, unknownEligibleCount: 3, maxPercent: 15 }];
  const plan = new Map([['s1', new Map([['first', 3], ['second', 17]])]]);
  const earlySummary = buildUnknownRatioSummaryForTargets([], early, new Set(['first']), plan).policies[0];
  assert.strictEqual(earlySummary.unknownEligibleCount, 20);
  assert.strictEqual(earlySummary.unknownPercent, 15);
  assert.strictEqual(earlySummary.exceeded, false, '首份全选且刚好达到整场额度，应允许保存并在结果中显示未超限');
  assert.strictEqual(buildUnknownRatioSummaryForTargets([], early, null, null).policies.length, 0,
    '没有完整活动授权时不展示未授权任务量，也不应误报超限');

  const s1 = records.filter(record => record.id.startsWith('s1-'));
  const s2 = records.filter(record => record.id.startsWith('s2-'));
  assert.strictEqual(s1.length, 3);
  assert.strictEqual(s2.length, 3);
  console.log('“不了解”不计分、不借用同组均值与整题取消计算测试通过');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
