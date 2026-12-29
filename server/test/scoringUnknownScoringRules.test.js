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
  buildUnknownRatioPolicySummary,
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

  const byTarget = (rows, rule = 'other') => new Map(rows.map(([id, eligible]) => [id,
    { ruleId: rule, eligible, byTemplate: new Map([[templateId, eligible]]) }]));
  const activityEligiblePlan = new Map([
    ['s1', byTarget([['target-1', 100], ['target-4', 21]])],
    ['s2', byTarget([['target-3', 0], ['target-4', 31]])]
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
  const plan = new Map([['s1', byTarget([['first', 3], ['second', 17]])]]);
  const earlySummary = buildUnknownRatioSummaryForTargets([], early, new Set(['first']), plan).policies[0];
  assert.strictEqual(earlySummary.unknownEligibleCount, 20);
  assert.strictEqual(earlySummary.unknownPercent, 15);
  assert.strictEqual(earlySummary.exceeded, false, '首份全选且刚好达到整场额度，应允许保存并在结果中显示未超限');
  assert.strictEqual(buildUnknownRatioSummaryForTargets([], early, null, null).policies.length, 0,
    '没有完整活动授权时不展示未授权任务量，也不应误报超限');
  const partial = [
    { ...early[0], targetId: 'a', unknownCount: 2, unknownEligibleCount: 10 },
    { ...early[0], targetId: 'b', unknownCount: 2, unknownEligibleCount: 10 },
    { ...early[0], scorerId: 's2', targetId: 'b', unknownCount: 7, unknownEligibleCount: 10 },
    { ...early[0], policyId: 'rule', scopeType: 'scorer_total', ruleId, templateIds: [templateId], targetId: 'a' },
    { ...early[0], policyId: 'rule', scopeType: 'scorer_total', ruleId, templateIds: [templateId], targetId: 'b' },
    { ...early[0], policyId: 'another', scopeType: 'scorer_total', ruleId: 'other', templateIds: [templateId], targetId: 'b' }
  ];
  const currentPlan = new Map([['s1', byTarget([['a', 10], ['b', 12]], ruleId)]]);
  const [activityA, ruleA, other] = buildUnknownRatioSummaryForTargets([], partial, ['a'], currentPlan).policies;
  assert.deepStrictEqual([activityA.scorerCount, activityA.recordCount, activityA.unknownCount,
    activityA.unknownEligibleCount, activityA.violatingScorerCount], [1, 2, 4, 20, 1],
    '只汇总命中筛选的评分人，整场分子和分母均保留该人筛选外的已交问卷和原始题量');
  assert.deepStrictEqual([ruleA.unknownCount, ruleA.unknownEligibleCount], [6, 6],
    '按规则累计时需同时纳入同规则筛选外答卷，已交题量不按现在的模板重算');
  assert.equal(other, undefined, '筛选未命中的其他规则不能混入统计');
  assert.deepStrictEqual(buildUnknownRatioSummaryForTargets([], partial, [], currentPlan).policies, []);
  assert.deepStrictEqual(buildUnknownRatioSummaryForTargets([], partial, ['a'], null).policies, []);

  // 同一条规则重新保存后，累计政策会获得新编号，但范围与上限完全相同。
  const original = {
    policyId: 'original', scopeType: 'scorer_total', ruleId: 'r', templateIds: ['t', 'extra'],
    maxPercent: 50, scorerId: 's1', targetId: 'a', unknownCount: 0, unknownEligibleCount: 1
  };
  const resaved = { ...original, policyId: 'resaved', templateIds: ['extra', 't'], targetId: 'b', unknownCount: 1 };
  const merged = buildUnknownRatioPolicySummary([original, resaved]);
  assert.strictEqual(merged.length, 1);
  assert.strictEqual(merged[0].policyId, 'original');
  assert.strictEqual(merged[0].unknownPercent, 50);
  assert.strictEqual(merged[0].exceeded, false);
  assert.deepStrictEqual(original.templateIds, ['t', 'extra'], '统计不能原地改动快照的模板顺序');
  for (const change of [{ ruleId: 'other' }, { maxPercent: 45 }, { templateIds: ['t'] },
    { scopeType: 'clause_all' }, { clauseId: 'other' }]) {
    const separate = buildUnknownRatioPolicySummary([original, { ...resaved, ...change }]);
    assert.strictEqual(separate.length, 2, '不同规则、限制范围或上限必须隔离');
  }
  const [perScorer] = buildUnknownRatioPolicySummary([original, { ...resaved, scorerId: 's2' }]);
  assert.strictEqual(perScorer.scorerCount, 2);
  assert.strictEqual(perScorer.violatingScorerCount, 1, '重存后仍按评分人分别核算，不合并用量');
  const groups = [original, resaved].map(row => ({
    templateId: 't', targetId: row.targetId, unknownCount: row.unknownCount, unknownEligibleCount: 1,
    unknownRatioRules: [{ policyId: row.policyId, scopeType: row.scopeType, maxPercent: 50 }]
  }));
  const sameScorer = buildUnknownRatioSummaryForTargets(groups, [original, resaved]);
  assert.deepStrictEqual(sameScorer.templates.map(item => item.scopes[0].exceeded), [false, false],
    '重存前后的两条模板明细不能各自按 0/1 和 1/1 判断累计上限');
  const differentScorers = buildUnknownRatioSummaryForTargets(groups, [original, { ...resaved, scorerId: 's2' }]);
  assert.deepStrictEqual(differentScorers.templates.map(item => item.scopes[0].exceeded), [true, true],
    '明细中的同一条累计规则仍应标明实际超限');
  const filtered = buildUnknownRatioSummaryForTargets(groups, [original, resaved], ['a'], null);
  assert.deepStrictEqual(filtered.policies, [], '无完整查看权限时不披露规则额度');
  assert.equal(filtered.templates[0].scopes.length, 0, '不能拿可见的局部答案判断规则是否超限');

  const s1 = records.filter(record => record.id.startsWith('s1-'));
  const s2 = records.filter(record => record.id.startsWith('s2-'));
  assert.strictEqual(s1.length, 3);
  assert.strictEqual(s2.length, 3);
  records.push(makeRecord('s3-target-1', 's3', 'target-1'));
  for (let index = 1; index <= 3; index++) {
    answers.push({ record_id: 's3-target-1', question_index: index, score: 0, is_unknown: index <= 2 ? 1 : 0 });
  }
  activityEligiblePlan.set('s3', byTarget(targetIds.map(id => [id, 3]), ruleId));
  const pending = await computeValidScoreMap(activityId, orgId, { includeCounts: true, activityEligiblePlan });
  const pendingPolicy = pending.unknownRatioSummary.policies.find(row => row.scopeType === 'scorer_activity_total');
  assert.deepStrictEqual([pendingPolicy.unknownCount, pendingPolicy.unknownEligibleCount,
    pendingPolicy.scorerCount, pendingPolicy.violatingScorerCount], [11, 79, 3, 2],
    '已经保存但未评完整组的问卷也会使用整场额度');
  assert.deepStrictEqual(pending.calculationGroups, planned.calculationGroups);
  assert.deepStrictEqual(pending.unknownRatioSummary.templates, planned.unknownRatioSummary.templates);
  const pendingRule = pending.unknownRatioSummary.policies.find(row => row.scopeType === 'scorer_total');
  assert.deepStrictEqual([pendingRule.unknownCount, pendingRule.unknownEligibleCount,
    pendingRule.scorerCount, pendingRule.violatingScorerCount], [11, 27, 3, 1],
    '已交未生效的问卷也占用规则额度，不借用其他规则待交任务');
  console.log('“不了解”不计分、不借用同组均值与整题取消计算测试通过');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
