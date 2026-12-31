'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
process.env.NODE_ENV = 'test';
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';

const {
  calculateCurrentStats,
  evaluateActivityTotalLimits
} = require('../src/modules/scoring/utils/unknownRatioActivity');
const {
  canonicalizeCalculationSnapshot,
  isCanonicalCalculationSnapshot
} = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const {
  validateCalculationPolicySignature
} = require('../src/modules/scoring/utils/calculationSnapshotSignature');
const activityPolicyModel = require('../src/modules/scoring/models/activityUnknownRatioPolicy');

const key = activityPolicyModel.buildPolicyKey('activity-1');
assert.strictEqual(key.length, 64);
assert.strictEqual(key, activityPolicyModel.buildPolicyKey('activity-1'));
assert.notStrictEqual(key, activityPolicyModel.buildPolicyKey('activity-2'));

const questions = [
  { questionIndex: 1, globalQuestionIndex: 1, allowUnknown: true },
  { questionIndex: 2, globalQuestionIndex: 2, allowUnknown: true },
  { questionIndex: 3, globalQuestionIndex: 3, allowUnknown: false }
];
const current = calculateCurrentStats(questions, [
  { questionIndex: 1, isUnknown: true },
  { questionIndex: 2, isUnknown: false },
  { questionIndex: 3, isUnknown: false }
]);
assert.deepStrictEqual(current, { unknownCount: 1, unknownEligibleCount: 2 });

const policy = { policyId: 'activity-policy', maxPercent: 15 };
assert.strictEqual(evaluateActivityTotalLimits({
  current,
  previous: { unknownCount: 0, unknownEligibleCount: 4, excludedUnknownCount: 0 },
  policies: [policy]
}).unknownPercent, 16.667, '单个评分人本活动累计 1/6=16.67% 应超过 15%');
assert.strictEqual(evaluateActivityTotalLimits({
  current,
  previous: { unknownCount: 0, unknownEligibleCount: 6, excludedUnknownCount: 0 },
  policies: [policy]
}), null, '1/8=12.5% 应允许保存');
const violation = evaluateActivityTotalLimits({
  current,
  previous: { unknownCount: 1, unknownEligibleCount: 6, excludedUnknownCount: 0 },
  policies: [policy]
});
assert.strictEqual(violation.scopeType, 'scorer_activity_total');
assert.strictEqual(violation.unknownCount, 2);
assert.strictEqual(violation.unknownEligibleCount, 8);
assert.strictEqual(violation.unknownPercent, 25);
assert.strictEqual(violation.unknownRatioLimit, 15);
assert.strictEqual(evaluateActivityTotalLimits({
  current,
  previous: { unknownCount: 0, unknownEligibleCount: 6, excludedUnknownCount: 1 },
  policies: [policy]
}), null, '修改已提交评分时，不高于原记录的“不了解”数量不得被重复累计');

const snapshot = canonicalizeCalculationSnapshot({
  version: 7,
  capturedAt: '2026-12-17 05:00:00.000',
  activityId: 'activity-1',
  participantGranularity: 'assignment',
  templateConfigSignature: 'v3:template',
  scorer: {
    participantId: 'scorer-1',
    subjectKey: 'assignment:scorer-1',
    personId: 'person-1',
    assignmentId: 'scorer-1',
    context: {}
  },
  target: {
    participantId: 'target-1',
    subjectKey: 'assignment:target-1',
    personId: 'person-2',
    assignmentId: 'target-1',
    context: {}
  },
  rule: {
    id: 'rule-1',
    scorerDepartmentId: 'department-1',
    scorerIdentityCategoryId: 'identity-1',
    allowSelfAssessment: true,
    natureIds: null,
    scorerSelection: 'conditions',
    scorerAssignmentIds: [],
    unknownRatioPolicies: [{
      policyId: 'activity-policy',
      scopeType: 'scorer_activity_total',
      clauseId: '',
      templateIds: [],
      maxPercent: 15
    }]
  },
  clause: {
    id: 'clause-1',
    scopeType: 'all_people',
    targetIdentityCategoryId: '',
    requireAllComplete: false,
    requiredTargets: [],
    natureIds: null,
    objectIds: [],
    groupNames: []
  },
  templates: [{
    templateId: 'template-1',
    templateName: '评分模板',
    weight: 1,
    sortOrder: 1,
    calculationMethod: 'weighted_average',
    trimHighCount: 0,
    trimLowCount: 0,
    questions: [{
      id: 'q1',
      questionIndex: 1,
      globalQuestionIndex: 1,
      question: '第一题',
      scoreLabel: '',
      minValue: 0,
      startValue: 0,
      maxValue: 10,
      stepValue: 1,
      weight: 1,
      allowUnknown: true,
      scoreOptions: []
    }]
  }]
});
assert.strictEqual(snapshot.version, 7);
assert.strictEqual(isCanonicalCalculationSnapshot(snapshot), true);
assert.strictEqual(validateCalculationPolicySignature(snapshot, snapshot.calculationPolicySignature), true);
assert.strictEqual(snapshot.rule.unknownRatioPolicies[0].scopeType, 'scorer_activity_total');
assert.deepStrictEqual(snapshot.rule.unknownRatioPolicies[0].templateIds, []);

const root = path.resolve(__dirname, '..');
const migration = fs.readFileSync(
  path.join(root, 'db/deploy/20261217120000_scoring_activity_unknown_ratio_policies.sql'),
  'utf8'
);
assert(migration.includes('CREATE TABLE IF NOT EXISTS score_activity_unknown_ratio_policies'));
assert(migration.includes('UNIQUE INDEX uk_saurp_activity_scope (activity_id, scope_type)'));
assert((migration.match(/DROP TRIGGER IF EXISTS/g) || []).length >= 3);
const scoringRoute = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/scoring.js'), 'utf8');
assert(scoringRoute.includes('enforceActivityTotalUnknownRatios'));
assert(scoringRoute.includes('getScorerActivityCalculationBatch'));
assert(scoringRoute.includes("scopeType: 'scorer_activity_total'"));
// 首交、改分与调整活动上限必须锁住同一活动行，不能凭路由里任意一处共享锁判定。
const locationSource = fs.readFileSync(path.join(root, 'src/modules/scoring/models/scoringLocation.js'), 'utf8');
assert.match(locationSource, /SELECT \* FROM score_activities WHERE org_id=\? AND id=\? FOR UPDATE['"],\s*\[organizationId,\s*activityId\]/);
const editStart = scoringRoute.indexOf('async function updateExistingScoreRecord(');
const submitStart = scoringRoute.indexOf("router.post('/submitScoreRecord'");
assert(editStart >= 0 && submitStart > editStart);
for (const source of [scoringRoute.slice(editStart, submitStart), scoringRoute.slice(submitStart)]) {
  const transaction = source.indexOf('await withTransaction(async (conn) =>');
  const lock = source.indexOf('scoringLocation.requireSubmissionActivity(conn,req,orgId,activity.id)');
  const policy = source.indexOf('const lockedActivityPolicy = await activityUnknownRatioPolicyModel.getByActivity(');
  const enforcement = source.indexOf('await enforceAggregateUnknownRatios(conn,');
  assert(transaction >= 0 && transaction < lock && lock < policy && policy < enforcement);
  assert.match(source.slice(policy, enforcement), /connection:\s*conn\b/);
}
const policyRoute = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/rules.js'), 'utf8')
  .split("router.post('/saveActivityUnknownRatioPolicy'")[1].split('router.post(')[0];
assert.match(policyRoute, /SELECT id FROM score_activities WHERE id = \? AND org_id = \? FOR UPDATE[\s\S]*activityUnknownRatioPolicyModel\.replaceForActivity\(connection,/);
const resultsRoute = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/results.js'), 'utf8');
assert(resultsRoute.includes('activityUnknownRatioPolicyModel.getByActivity(orgId, activityId)'));
assert(resultsRoute.includes('acceptedRecordsForFilteredTargets')
  && resultsRoute.includes('buildUnknownRatioSummary(')
  && resultsRoute.includes('activityUnknownRatioPolicy'),
  '结果页“不了解”统计必须使用当前活动累计上限，并跟随当前筛选对象重新汇总');
const calcSource = fs.readFileSync(path.join(root, 'src/modules/scoring/utils/scoreCalc.js'), 'utf8');
assert(calcSource.includes('activityUnknownRatioPolicy')
  && calcSource.includes("options.activityUnknownRatioPolicy"),
  '结果统计必须使用当前活动的跨规则累计上限，不能只显示历史提交时保存的上限');

function historicalSnapshot(recordId, ruleId, templateId, allowedCount, unknownIndexes) {
  const unknownSet = new Set(unknownIndexes);
  return {
    id: recordId,
    submitted_at: '2026-12-17 05:00:' + recordId.slice(-2).padStart(2, '0') + '.000',
    template_config_signature: 'v:' + templateId,
    calculation_context_snapshot: JSON.stringify(canonicalizeCalculationSnapshot({
      version: 7,
      capturedAt: '2026-12-17 05:00:00.000',
      activityId: 'activity-1',
      participantGranularity: 'assignment',
      templateConfigSignature: 'v:' + templateId,
      scorer: {
        participantId: 'scorer-1',
        subjectKey: 'assignment:scorer-1',
        personId: 'person-1',
        assignmentId: 'scorer-1',
        context: {}
      },
      target: {
        participantId: 'target-' + recordId,
        subjectKey: 'assignment:target-' + recordId,
        personId: 'person-' + recordId,
        assignmentId: 'target-' + recordId,
        context: {}
      },
      rule: {
        id: ruleId,
        scorerDepartmentId: 'department-1',
        scorerIdentityCategoryId: 'identity-1',
        allowSelfAssessment: true,
        natureIds: null,
        scorerSelection: 'conditions',
        scorerAssignmentIds: [],
        unknownRatioPolicies: []
      },
      clause: {
        id: 'clause-' + recordId,
        scopeType: 'all_people',
        targetIdentityCategoryId: '',
        requireAllComplete: false,
        requiredTargets: [],
        natureIds: null,
        objectIds: [],
        groupNames: []
      },
      templates: [{
        templateId,
        templateName: '模板-' + templateId,
        weight: 1,
        sortOrder: 1,
        calculationMethod: 'weighted_average',
        trimHighCount: 0,
        trimLowCount: 0,
        questions: Array.from({ length: allowedCount }, (_, index) => ({
          id: 'q-' + (index + 1),
          questionIndex: index + 1,
          globalQuestionIndex: index + 1,
          question: '题目' + (index + 1),
          scoreLabel: '',
          minValue: 0,
          startValue: 0,
          maxValue: 10,
          stepValue: 1,
          weight: 1,
          allowUnknown: true,
          scoreOptions: []
        }))
      }]
    }))
  };
}

(async () => {
  const route = require('../src/modules/scoring/routes/scoring');
  const scoreRecordModel = require('../src/modules/scoring/models/scoreRecord');
  const scoreAnswerModel = require('../src/modules/scoring/models/scoreAnswer');
  const previousSameRule = historicalSnapshot('record-01', 'rule-a', 'template-current', 5, [1]);
  const previousOtherRule = historicalSnapshot('record-02', 'rule-b', 'template-b', 20, [1, 2, 3, 4]);

  const answerMap = {
    'record-01': [1, 0, 0, 0, 0].map((isUnknown, index) => ({
      record_id: 'record-01', question_index: index + 1, score: 5, is_unknown: isUnknown
    })),
    'record-02': Array.from({ length: 20 }, (_, index) => ({
      record_id: 'record-02',
      question_index: index + 1,
      score: 5,
      is_unknown: index < 4 ? 1 : 0
    }))
  };
  let historyReads = 0;
  scoreRecordModel.getScorerActivityCalculationBatch = async (activityId, orgId, subject, cursor, limit) => {
    assert.deepEqual([activityId, orgId, subject, cursor, limit], ['activity-1', 'org-1', 'assignment:scorer-1', null, 256]);
    historyReads++;
    return [previousSameRule, previousOtherRule];
  };
  scoreAnswerModel.getCalculationScores = async (recordIds) => recordIds.flatMap(id => answerMap[id] || []);
  const connection = {
    async query(sql) {
      if (String(sql).includes('FROM rate_target_rules')) return [[{ id: 'rule-a' }]];
      if (String(sql).includes('FROM score_activities')) return [[{ id: 'activity-1' }]];
      throw new Error('未预期查询：' + sql);
    }
  };
  const questions = [{
    templateId: 'template-current',
    templateName: '当前模板',
    questionIndex: 1,
    globalQuestionIndex: 1,
    questionWeight: 1,
    allowUnknown: true
  }, {
    templateId: 'template-current',
    templateName: '当前模板',
    questionIndex: 2,
    globalQuestionIndex: 2,
    questionWeight: 1,
    allowUnknown: true
  }];
  const answers = [
    { questionIndex: 1, score: 0, isUnknown: true },
    { questionIndex: 2, score: 0, isUnknown: true }
  ];
  const policies = [
    { policyId: 'clause-policy', scopeType: 'clause_all', clauseId: 'clause-current', templateIds: ['template-current'], maxPercent: 100 },
    { policyId: 'rule-total-policy', scopeType: 'scorer_total', clauseId: '', templateIds: ['template-current'], maxPercent: 50 },
    { policyId: 'activity-total-policy', scopeType: 'scorer_activity_total', clauseId: '', templateIds: [], maxPercent: 15 }
  ];
  assert.strictEqual(route.__test.validateSubmittedAnswers(answers, questions, policies).ok, true,
    '单次评分表和本规则累计都未超限时应先通过');
  const submission = {
    activityId: 'activity-1',
    orgId: 'org-1',
    scorerSubjectKey: 'assignment:scorer-1',
    excludeRecordId: 'current-record',
    targetId: 'current-target',
    pendingEligible: async (countedTargets) => {
      assert.deepStrictEqual([...countedTargets].sort(), ['current-target', 'target-record-01', 'target-record-02']);
      return 0;
    },
    questions,
    answers,
    unknownRatioPolicies: policies,
    ruleId: 'rule-a'
  };
  const none = route.__test.policiesForClause({}, { id: 'empty' });
  assert.deepEqual(none, []);
  const noActiveLimit = await route.__test.enforceAggregateUnknownRatios(connection, {
    ...submission,
    questions: questions.map(q => ({
      ...q, templateUnknownRatioRules: [{ scopeType: 'all_scorers', maxPercent: 5 }]
    })),
    unknownRatioPolicies: none
  });
  assert.equal(noActiveLimit, null);
  assert.equal(historyReads, 0, '没有生效的累计规则时不读取历史答卷');
  const violation = await route.__test.enforceAggregateUnknownRatios(connection, submission);
  assert.equal(historyReads, 1, '两种累计限制共用一次本人答卷查询');
  assert.strictEqual(violation.status, 'unknown_ratio_exceeded');
  assert.strictEqual(violation.scopeType, 'scorer_activity_total',
    '前两层未超限、跨全部规则累计超限时仍必须拒绝，三层限制同时生效');
  assert.strictEqual(violation.policyId, 'activity-total-policy');
  assert.strictEqual(violation.unknownCount, 7);
  assert.strictEqual(violation.unknownEligibleCount, 27);
  assert.strictEqual(violation.unknownPercent, 25.926);
  for (const answer of answerMap['record-01']) answer.question_index--;
  answerMap['record-01'].reverse();
  const mixed = await route.__test.enforceAggregateUnknownRatios(connection, submission);
  assert.deepEqual(mixed, violation, '历史题号从 0 起且倒序时，首题不了解仍占用同一份额度');
  const withPending = n => route.__test.enforceAggregateUnknownRatios(connection, {
    ...submission, pendingEligible: async () => n
  });
  assert.strictEqual(await withPending(20), null, '已交和本次 7/27，补齐待交后 7/47 在额度内');
  const over = await withPending(19);
  assert.strictEqual(over.unknownEligibleCount, 46);
  assert.strictEqual(over.unknownCount, 7);
  assert.strictEqual(over.unknownPercent, 15.217);
  assert.strictEqual(evaluateActivityTotalLimits({
    current: { unknownCount: 10, unknownEligibleCount: 10 }, pendingEligibleCount: 190, policies: [policy]
  }), null, '第一份全选不了解，未超过整场额度也必须允许提交');
  assert.strictEqual(evaluateActivityTotalLimits({
    current: { unknownCount: 1, unknownEligibleCount: 10 }, pendingEligibleCount: 190,
    policies: [{ ...policy, maxPercent: 0 }]
  }).unknownEligibleCount, 200, '零额度仍应拦截第一题，错误信息包含全场总数');
  console.log('活动级“不了解”比例限制、快照签名和叠加校验测试通过');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
