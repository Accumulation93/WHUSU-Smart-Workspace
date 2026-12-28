'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const {
  buildCalculationPolicySignature,
  validateCalculationPolicySignature,
  createCompletionPolicyKeyResolver
} = require('../src/modules/scoring/utils/calculationSnapshotSignature');

function person(id) {
  return { participantId: id, subjectKey: 'assignment:' + id, assignmentId: id, personId: 'person:' + id };
}

function snapshot(version, targetId, label) {
  return {
    version, activityId: 'activity', scorer: person('scorer'), target: person(targetId),
    templateConfigSignature: 'v3:form-' + targetId,
    rule: { id: 'rule', scorerDepartmentId: 'dept', scorerIdentityCategoryId: 'role', allowSelfAssessment: false },
    clause: { id: 'clause', requireAllComplete: true, requiredTargets: [person('a'), person('b')] },
    templates: [{
      templateId: 'template', templateName: '原模板', weight: 1, sortOrder: 1,
      calculationMethod: 'weighted_average', trimHighCount: 0, trimLowCount: 0,
      questions: [{
        id: 'q1', question: '问题', questionIndex: 1, globalQuestionIndex: 1,
        scoreLabel: label, minValue: 0, startValue: 0, maxValue: 100, stepValue: 1,
        weight: 1, allowUnknown: false, scoreOptions: []
      }]
    }]
  };
}

function sign(value) {
  value.calculationPolicySignature = buildCalculationPolicySignature(value, value.version);
  return value;
}

test('各版签名仍覆盖说明，完成度只忽略模板名和分值说明，保留版本与其他条件', () => {
  const resolve = createCompletionPolicyKeyResolver();
  const versions = new Set();
  for (let v = 1; v <= 8; v++) {
    const old = sign(snapshot(v, 'a', '优秀，\n表现稳定'));
    const updated = snapshot(v, 'b', '优秀，表现稳定');
    updated.templates[0].templateName = '新模板名';
    sign(updated);
    const before = structuredClone(old);
    assert.notEqual(old.calculationPolicySignature, updated.calculationPolicySignature);
    assert.equal(validateCalculationPolicySignature(updated, old.calculationPolicySignature), false);
    assert.equal(resolve(updated), resolve(old));
    assert.equal(buildAggregationPolicySignature(updated), buildAggregationPolicySignature(old));
    assert.deepEqual(old, before);
    versions.add(resolve(old));
    for (const change of [
      row => { row.templates[0].questions[0].question = '另一道题'; },
      row => { row.templates[0].weight = 2; },
      row => { row.clause.requiredTargets.pop(); },
      row => { row.rule.id = 'other'; }
    ]) {
      const other = structuredClone(updated);
      change(other);
      assert.notEqual(resolve(sign(other)), resolve(old));
    }
  }
  assert.equal(versions.size, 8);
});

test('历史题面缺失时，不能只凭剩余字段推断是同一道题', () => {
  const resolve = createCompletionPolicyKeyResolver();
  const record = snapshot(1, 'a', '说明一');
  delete record.templates[0].questions[0].question;
  const other = structuredClone(record);
  other.templates[0].questions[0].scoreLabel = '说明二';
  assert.notEqual(resolve(sign(record)), resolve(sign(other)));
});

function loadCalculator() {
  const load = Module._load;
  Module._load = function (id, parent, isMain) {
    if (id.endsWith('/config/db')) return {};
    if (id === '../../../utils/logger') return { logger: { debug() {} } };
    if (id === '../models/scoreRecord') {
      return { async getCalculationBatch(activity, org, cursor, limit, options) { return options.connection.records; } };
    }
    if (id === '../models/scoreAnswer') {
      return { async getCalculationScores(ids) {
        return ids.map((id, i) => ({ record_id: id, question_index: 1, score: i ? 90 : 70 }));
      } };
    }
    return load.call(this, id, parent, isMain);
  };
  try {
    return require('../src/modules/scoring/utils/scoreCalc');
  } finally {
    Module._load = load;
  }
}

const { computeValidScoreMap, buildAggregationPolicySignature } = loadCalculator();
function calculate(values) {
  const records = values.map((value, i) => ({
    id: 'record-' + i,
    template_config_signature: value.templateConfigSignature,
    calculation_context_snapshot: JSON.stringify(sign(value))
  }));
  return computeValidScoreMap('activity', 'org', {
    connection: { records }, includeCounts: true, currentTemplateWeights: new Map([['rule::template', 1]])
  });
}

test('新旧说明下提交的两个目标同算完成，实际不同的历史权重不能被现行权重合并', async () => {
  const first = snapshot(1, 'a', '原说明');
  const second = snapshot(1, 'b', '新说明');
  second.templates[0].templateName = '改名';
  const result = await calculate([first, second]);
  assert.equal(result.diagnostics.acceptedRecords, 2);
  assert.equal(result.finalScoreMap.get('a').finalScore, 70);
  assert.equal(result.finalScoreMap.get('b').finalScore, 90);
  assert.equal(result.expectedByCount.get('a'), 1);
  second.templates[0].weight = 2;
  const different = await calculate([first, second]);
  assert.equal(different.diagnostics.reasons.required_targets_incomplete, 2);
});

test('不同评分人的说明变化不拆分均分，实际改题仍不能合并', async () => {
  const first = snapshot(1, 'a', '原说明');
  const second = snapshot(1, 'a', '新说明');
  first.clause.requireAllComplete = second.clause.requireAllComplete = false;
  second.scorer = person('second');
  const result = await calculate([first, second]);
  assert.equal(result.finalScoreMap.get('a').finalScore, 80);
  second.templates[0].questions[0].question = '另一道题';
  const different = await calculate([first, second]);
  assert.equal(different.finalScoreMap.get('a').hasFinalScore, false);
});
