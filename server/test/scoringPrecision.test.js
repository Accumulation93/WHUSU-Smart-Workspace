'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const { createScoreSum, weightedScore } = require('../src/modules/scoring/utils/scoreArithmetic');
const { groupStoredAnswers, indexQuotaAnswers } = require('../src/modules/scoring/utils/storedAnswers');
const { applyCalcMethod, calculateTemplateAnswer, computeValidScoreMap, validateCalculationAnswers } = require('../src/modules/scoring/utils/scoreCalc');
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');

test('正负边界按十进制舍入，略低于半分界时不能用浮点补偿强行进位', () => {
  assert.equal(weightedScore(93.875, 0.3), 28.163);
  assert.equal(weightedScore(-93.875, 0.3), -28.163);
  assert.equal(weightedScore(62.75, 0.35), 21.963);
  assert.equal(weightedScore(28.162499999999998, 1), 28.162);
  assert.equal(weightedScore(28.162500000000005, 1), 28.163);
  assert.equal(weightedScore(-0.001, 0.4999), 0);
  assert.equal(weightedScore(-0.001, 0.5), -0.001);
  assert.equal(weightedScore(100, 0.123456), 12.346);
  assert.equal(weightedScore(100, 0.00000499999999), 0);
  assert.equal(weightedScore(-20243838.88, 554658.3662), -11228414598796.838);
  assert.equal(weightedScore(9.999999, 1), 10);
});

test('按题累加保留四位权重，按卷去极值保留原先的均值与权重计算顺序', () => {
  const template = { questions: [1, 2].map(globalQuestionIndex => ({ globalQuestionIndex, weight: 0.0005 })) };
  assert.equal(calculateTemplateAnswer(template, new Map([[1, 1], [2, 1]]), 7).score, 0.001);
  assert.equal(calculateTemplateAnswer(template, new Map([[1, 1], [2, 1]]), 4).score, 2);
  const trimmed = applyCalcMethod([0, 1, 1.001, 2], 0.5, 'trim_extremes', 1, 1);
  assert.deepEqual(trimmed, { averageScore: 1.001, contributionScore: 0.5, hasScore: true });
  assert.equal(applyCalcMethod([0, 1], 0.5, 'trim_extremes', 1, 1).hasScore, false);
  const large = createScoreSum();
  large.add(93.875, 0.3);
  large.add(99999999.99, 999999.9999);
  large.add(-99999999.99, 999999.9999);
  assert.equal(large.value(), 28.163);
  large.add(-0.00000001);
  assert.equal(large.value(), 28.162);
});

test('用独立整数运算逐项核对均分和不同权重的临界值', () => {
  for (const factor of [1, 375, 1234, 3000, 3500, 9999, 12500, 25000]) {
    for (const count of [1, 2, 3, 8, 17]) {
      const sum = createScoreSum();
      let exact = 0n;
      const divisor = BigInt(10000 * count);
      for (let index = 0; index < count; index++) {
        const units = 93875 - index * 32173;
        sum.add(units / 1000, factor / 10000);
        exact += BigInt(units) * BigInt(factor);
      }
      const magnitude = exact < 0n ? -exact : exact;
      const rounded = Number((magnitude + divisor / 2n) / divisor);
      assert.equal(sum.value(count), rounded && exact < 0n ? -rounded / 1000 : rounded / 1000);
    }
  }
});

test('快照、当前模板权重、明细与总分采用同一舍入规则，客观分同样生效', async () => {
  const activityId = 'precision';
  const participant = id => ({
    participantId: id, assignmentId: id, subjectKey: 'assignment:' + id, personId: 'person-' + id
  });
  const records = ['first', 'second'].map(id => {
    const snapshot = canonicalizeCalculationSnapshot({
      version: 7, activityId, capturedAt: '2026-12-28 13:00:00.000',
      participantGranularity: 'assignment', templateConfigSignature: id,
      scorer: participant(id), target: participant('target'),
      rule: { id: 'rule', scorerDepartmentId: 'dept', scorerIdentityCategoryId: 'category' },
      clause: { id: 'clause', scopeType: 'all_people' },
      templates: ['rating', 'other'].map((templateId, index) => ({
        templateId, templateName: templateId, weight: 1, sortOrder: index + 1,
        questions: [{ id: templateId, question: templateId, questionIndex: 1,
          globalQuestionIndex: index + 1, weight: 1, minValue: 0, maxValue: 100, stepValue: 0.01 }]
      }))
    });
    return { id, template_config_signature: id, calculation_context_snapshot: JSON.stringify(snapshot) };
  });
  const answers = records.flatMap(({ id }, index) => [
    { record_id: id, question_index: 1, score: index ? 93.88 : 93.87 },
    { record_id: id, question_index: 2, score: 58.15 }
  ]);
  const connection = {
    async query(sql) {
      if (sql.includes('FROM score_records')) return [records];
      if (sql.includes('FROM score_answers')) return [answers];
      throw new Error(sql);
    }
  };
  const weights = new Map([['rule::rating', 0.3], ['rule::other', 1]]);
  weights.objectiveItems = [{ id: 'objective', targetIds: ['other-target'],
    scores: new Map([['other-target', 93.875]]), weight: 0.3 }];
  const result = await computeValidScoreMap(activityId, 'org', {
    connection, currentTemplateWeights: weights, expectedTemplateWeightsByTarget: new Map([['target', weights]])
  });
  assert.equal(result.diagnostics.acceptedRecords, 2);
  const group = result.calculationGroups.find(item => item.templateId === 'rating');
  assert.equal(group.averageScore, 93.875);
  assert.equal(group.contributionScore, 28.163);
  assert.equal(result.finalScoreMap.get('target').finalScore, 86.313);
  assert.equal(result.finalScoreMap.get('other-target').finalScore, 28.163);
});

test('历史题号按答卷归一，不能为另一份答卷补题或覆盖重复题号', () => {
  const template = { questions: [
    { globalQuestionIndex: 1, allowUnknown: true, weight: 2, minValue: 0, maxValue: 10 },
    { globalQuestionIndex: 2, allowUnknown: false, weight: 0.5, minValue: 0, maxValue: 10 }
  ] };
  const answer = (record_id, question_index, score, is_unknown = 0) => ({ record_id, question_index, score, is_unknown });
  const grouped = groupStoredAnswers([
    answer('old', 1, '8.00'), answer('current', 1, 0, 1),
    answer('old', 0, 0, 1), answer('current', 2, 8)
  ]);
  const verify = rows => validateCalculationAnswers({ templates: [template] }, rows, 2);
  for (const source of grouped.values()) {
    const checked = verify(source);
    assert.equal(checked.ok, true);
    const stats = calculateTemplateAnswer(template, checked.answerMap, 7);
    assert.deepEqual(stats, { score: 4, unknownCount: 1, unknownEligibleCount: 1, unknownPercent: 100 });
    assert.deepEqual(calculateTemplateAnswer(template, indexQuotaAnswers(source), 7, true), { ...stats, score: null });
    assert.deepEqual(verify(indexQuotaAnswers(source)).answerMap, checked.answerMap);
  }
  const old = grouped.get('old');
  assert.deepEqual(old.map(row => row.questionIndex), [1, 0]);
  assert.equal(verify([old[0], old[1], old[0]]).reason, 'answer_count_mismatch');
  assert.equal(verify([old[1]]).reason, 'answer_count_mismatch');
  assert.equal(verify([old[1], { ...old[0], questionIndex: 2 }]).reason, 'answer_snapshot_mismatch');
  for (const score of [null, '', undefined, NaN, -1, 11]) {
    assert.equal(verify([old[1], { ...old[0], score }]).reason, 'answer_snapshot_mismatch');
  }
  assert.equal(verify([old[1], { ...old[0], isUnknown: true }]).reason, 'answer_snapshot_mismatch');
});
