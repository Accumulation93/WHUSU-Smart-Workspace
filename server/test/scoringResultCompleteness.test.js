'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');

process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';

let planRows = [];
let objectiveRows = [];
let records = [];
let answers = [];
let participantRows = [];

const pool = {
  async query(sql) {
    if (sql.includes('FROM score_objective_items i')) return [objectiveRows];
    if (sql.includes('FROM rate_target_rules rule_row')) return [planRows];
    if (sql.includes('FROM membership_assignments')) {
      return [participantRows];
    }
    if (sql.includes('FROM score_records')) return [records];
    if (sql.includes('FROM score_answers')) return [answers];
    throw new Error('结果计算出现未准备的查询：' + sql);
  }
};

function participant(id, overrides = {}) {
  return {
    participantId: id,
    subjectKey: 'assignment:' + id,
    personId: 'person-' + id,
    assignmentId: id,
    context: {
      name: id,
      assignmentId: id,
      personId: 'person-' + id,
      departmentId: 'department-1',
      department: '部门一',
      identityCategoryId: 'identity-1',
      identityCategory: '类别一',
      workGroupId: 'group-1',
      workGroup: '职能组一',
      assignmentNature: 'staff',
      ...overrides
    }
  };
}

function snapshot({ recordId, scorerId, targetId, templates, ruleId = 'rule-1', scorerContext = {}, requiredTargetIds = [] }) {
  return canonicalizeCalculationSnapshot({
    version: 7,
    capturedAt: '2026-12-17 05:00:00.000',
    activityId: 'activity-1',
    participantGranularity: 'assignment',
    templateConfigSignature: 'v3:' + recordId,
    scorer: participant(scorerId, scorerContext),
    target: participant(targetId),
    rule: {
      id: ruleId,
      scorerDepartmentId: scorerContext.departmentId || 'department-1',
      scorerIdentityCategoryId: scorerContext.identityCategoryId || 'identity-1',
      allowSelfAssessment: true,
      natureIds: null,
      scorerSelection: 'conditions',
      scorerAssignmentIds: [],
      unknownRatioPolicies: []
    },
    clause: {
      id: 'clause-1',
      scopeType: 'all_people',
      targetIdentityCategoryId: '',
      requireAllComplete: requiredTargetIds.length > 0,
      requiredTargets: requiredTargetIds.map(id => participant(id)),
      natureIds: null,
      objectIds: [],
      groupNames: []
    },
    templates
  });
}

function template(templateId, { method = 'weighted_average', trimHigh = 0, trimLow = 0, questions }) {
  return {
    templateId,
    templateName: templateId,
    weight: 1,
    sortOrder: Number(templateId.replace(/\D/g, '')) || 1,
    calculationMethod: method,
    trimHighCount: trimHigh,
    trimLowCount: trimLow,
    questions
  };
}

function question(index, allowUnknown = false) {
  return {
    id: 'q-' + index,
    questionIndex: index,
    globalQuestionIndex: index,
    question: '题目 ' + index,
    scoreLabel: '',
    minValue: 0,
    startValue: 0,
    maxValue: 10,
    stepValue: 1,
    weight: 1,
    allowUnknown,
    scoreOptions: []
  };
}

function record(recordId, value) {
  return {
    id: recordId,
    submitted_at: '2026-12-17 05:00:00.000',
    template_config_signature: value.templateConfigSignature,
    calculation_context_snapshot: JSON.stringify(value)
  };
}

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === '../../../config/db') return pool;
  if (request === '../../../utils/logger') return { logger: { debug() {}, info() {}, warn() {} } };
  return originalLoad.call(this, request, parent, isMain);
};
const scoreCalc = require('../src/modules/scoring/utils/scoreCalc');
Module._load = originalLoad;

(async () => {
  // 同一评分规则要求两份模板，但某个对象只收到其中一份有效回答时，不能把 40% 的部分分当成最终分。
  participantRows = [{
    id: 'scorer-a', department_id: 'department-1', identity_id: 'identity-1',
    work_group_id: 'group-1', assignment_kind: 'staff', person_id: 'person-scorer-a'
  }];
  planRows = [
    { rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-1', weight: 0.4 },
    { rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-2', weight: 0.6 }
  ];
  const onlyFirst = snapshot({
    recordId: 'incomplete',
    scorerId: 'scorer-a',
    targetId: 'target-incomplete',
    templates: [Object.assign(template('template-1', { questions: [question(1)] }), { weight: 0.4 })]
  });
  const both = snapshot({
    recordId: 'complete',
    scorerId: 'scorer-a',
    targetId: 'target-complete',
    templates: [
      Object.assign(template('template-1', { questions: [question(1)] }), { weight: 0.4 }),
      Object.assign(template('template-2', { questions: [question(2)] }), { weight: 0.6 })
    ]
  });
  records = [record('record-incomplete', onlyFirst), record('record-complete', both)];
  answers = [
    { record_id: 'record-incomplete', question_index: 1, score: 10, is_unknown: 0 },
    { record_id: 'record-complete', question_index: 1, score: 10, is_unknown: 0 },
    { record_id: 'record-complete', question_index: 2, score: 10, is_unknown: 0 }
  ];
  let computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-incomplete').hasFinalScore, false,
    '缺少一份应计模板时不得形成最终成绩');
  assert.equal(computed.finalScoreMap.get('target-incomplete').finalScore, null,
    '缺少评价部分时不能输出部分加权后的低分');
  assert.equal(computed.finalScoreMap.get('target-complete').hasFinalScore, true);
  assert.equal(computed.finalScoreMap.get('target-complete').finalScore, 10);
  assert.equal(computed.acceptedTargetIds.has('target-incomplete'), true,
    '缺少一个评价部分不影响“收到有效评分”的人数统计');

  const savedParticipants = participantRows;
  participantRows = [...savedParticipants, { id: 'target-complete' }, { id: 'target-incomplete' }];
  const objective = { id: 'attendance', name: 'attendance', revision: 1, scope_type: 'all',
    target_kind: 'person', weight: 0.2, scores: { 'target-complete': 80, 'target-incomplete': 100 } };
  objectiveRows = [objective];
  const mixed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  const total = mixed.finalScoreMap.get('target-complete');
  assert.equal(total.finalScore, 26);
  assert.equal(total.expectedComponentCount, 3);
  assert.equal(total.objectiveItems[0].contributionScore, 16);
  assert.equal(mixed.finalScoreMap.get('target-incomplete').finalScore, null);
  assert.equal(mixed.submittedByTarget.get('target-complete').size, 1);
  assert.equal(mixed.diagnostics.totalRecords, 2);
  const linked = { ...objective, rule_id: 'rule-1', template_name: 'attendance', entry_config: {
    scorer: { scorerSelection: 'assignments', scorerAssignmentIds: ['target-complete'], allowSelfAssessment: true },
    clause: { scopeType: 'all_people', natureIds: null }
  } };
  objectiveRows = [linked];
  const sameRule = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(sameRule.finalScoreMap.get('target-complete').finalScore, 26);
  assert.equal(sameRule.finalScoreMap.get('target-complete').expectedComponentCount, 3);
  assert.equal(sameRule.submittedByTarget.get('target-complete').size, 1);
  objectiveRows = [{ ...objective, scores: null }];
  const pending = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(pending.finalScoreMap.get('target-complete').finalScore, null);
  assert.equal(pending.finalScoreMap.get('target-complete').missingComponentCount, 1);
  objectiveRows = [];
  participantRows = savedParticipants;

  const unknownTemplate = {
    questions: [
      Object.assign(question(1, true), { weight: 1 }),
      Object.assign(question(2, true), { weight: 3 })
    ]
  };
  const unknownAnswer = scoreCalc.calculateTemplateAnswer(
    unknownTemplate,
    new Map([
      [1, { score: 0, isUnknown: true }],
      [2, { score: 10, isUnknown: false }]
    ]),
    5
  );
  assert.equal(unknownAnswer.score, 30,
    '“不了解”不进入该题分子和分母，只保留已作答题目按原权重产生的分数');

  planRows = [{
    rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1',
    scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1',
    scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null,
    template_id: 'template-1', weight: 1
  }];
  records = [record('forbidden-unknown', snapshot({
    recordId: 'forbidden-unknown',
    scorerId: 'scorer-a',
    targetId: 'target-forbidden-unknown',
    templates: [template('template-1', { questions: [question(1, false)] })]
  }))];
  answers = [{ record_id: 'forbidden-unknown', question_index: 1, score: 0, is_unknown: 1 }];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.diagnostics.acceptedRecords, 0);
  assert.equal(computed.diagnostics.reasons.answer_snapshot_mismatch, 1,
    '题目未提供“不了解”时，历史答案伪造该标记也不能参与计算');

  const invalidAnswerCases = [
    ['null-score', question(1), null],
    ['out-of-range', question(1), 11],
    ['misaligned-step', Object.assign(question(1), { startValue: 0, stepValue: 2 }), 3],
    ['not-listed-option', Object.assign(question(1), { scoreOptions: [0, 2, 4] }), 3]
  ];
  records = [];
  answers = [];
  invalidAnswerCases.forEach(([recordId, item, value]) => {
    records.push(record(recordId, snapshot({
      recordId,
      scorerId: 'scorer-a',
      targetId: 'target-' + recordId,
      templates: [Object.assign(template('template-1', { questions: [item] }), { weight: 1 })]
    })));
    answers.push({ record_id: recordId, question_index: 1, score: value, is_unknown: 0 });
  });
  records.push(record('valid-discrete', snapshot({
    recordId: 'valid-discrete',
    scorerId: 'scorer-a',
    targetId: 'target-valid-discrete',
    templates: [Object.assign(template('template-1', {
      questions: [Object.assign(question(1), { scoreOptions: [0, 2, 4] })]
    }), { weight: 1 })]
  })));
  answers.push({ record_id: 'valid-discrete', question_index: 1, score: 2, is_unknown: 0 });
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.diagnostics.acceptedRecords, 1,
    '只有符合题目范围、步长或可选分数的答案才能进入计算');
  assert.equal(computed.diagnostics.reasons.answer_snapshot_mismatch, 4,
    '空分数、越界分数、不符合步长和不在可选列表中的答案都必须被识别为无效');

  planRows = [
    { rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-1', weight: 0.4 },
    { rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-2', weight: 0.6 }
  ];
  planRows[1].weight = 0.4;
  records = [record('record-complete', both)];
  answers = [
    { record_id: 'record-complete', question_index: 1, score: 10, is_unknown: 0 },
    { record_id: 'record-complete', question_index: 2, score: 10, is_unknown: 0 }
  ];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-complete').hasFinalScore, true,
    '每份模板按各自权重计入即可，权重合计不要求等于 1');
  assert.equal(computed.finalScoreMap.get('target-complete').finalScore, 8,
    '两份 10 分模板分别乘 0.4 后应得到 8 分');

  participantRows = [
    { id: 'scorer-a', department_id: 'department-1', identity_id: 'identity-1', work_group_id: 'group-1', assignment_kind: 'staff', person_id: 'person-scorer-a' },
    { id: 'scorer-b', department_id: 'department-1', identity_id: 'identity-1', work_group_id: 'group-1', assignment_kind: 'staff', person_id: 'person-scorer-b' }
  ];
  planRows = [
    { rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-1', weight: 0.5 },
    { rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-2', weight: 0.5 }
  ];
  const weightedPair = (recordId, scorerId, firstWeight, secondWeight) => record(recordId, snapshot({
    recordId,
    scorerId,
    targetId: 'target-weighted',
    templates: [
      Object.assign(template('template-1', { questions: [question(1, true)] }), { weight: firstWeight }),
      Object.assign(template('template-2', { questions: [question(2, true)] }), { weight: secondWeight })
    ]
  }));
  records = [
    weightedPair('weight-old', 'scorer-a', 0.6, 0.4),
    weightedPair('weight-new', 'scorer-b', 0.4, 0.6)
  ];
  answers = [
    { record_id: 'weight-old', question_index: 1, score: 10, is_unknown: 0 },
    { record_id: 'weight-old', question_index: 2, score: 10, is_unknown: 0 },
    { record_id: 'weight-new', question_index: 1, score: 8, is_unknown: 0 },
    { record_id: 'weight-new', question_index: 2, score: 8, is_unknown: 0 }
  ];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-weighted').finalScore, 9,
    '修改模板权重后新提交的评分必须与同规则旧评分合并求平均，不能因权重变化拆成两组重复加权');

  // 去极值只能从有效数值中去掉最高分和最低分。
  planRows = [{
    rule_id: 'rule-1',
    scorer_department_id: 'department-1',
    scorer_identity_id: 'identity-1',
    scorer_selection: 'conditions',
    clause_id: 'clause-1',
    scope_type: 'all_people',
    target_identity_id: '',
    clause_nature_ids: null,
    template_id: 'template-1',
    weight: 1
  }];
  const trimTemplate = template('template-1', {
    method: 'trim_extremes',
    trimHigh: 1,
    trimLow: 1,
    questions: [question(1, true), question(2, true)]
  });
  const trimSnapshots = [];
  const trimAnswers = [];
  const scorers = ['scorer-1', 'scorer-2', 'scorer-3'];
  const scoreRows = [
    ['target-a', 4, 8, null],
    ['target-b', null, null, null],
    ['target-c', 0, 1, 10]
  ];
  for (const [targetId, first, second, third] of scoreRows) {
    const values = [first, second, third];
    scorers.forEach((scorerId, index) => {
      const recordId = targetId + '-' + scorerId;
      trimSnapshots.push(record(recordId, snapshot({
        recordId,
        scorerId,
        targetId,
        templates: [trimTemplate]
      })));
      trimAnswers.push({
        record_id: recordId,
        question_index: 1,
        score: values[index] == null ? 0 : values[index],
        is_unknown: values[index] == null ? 1 : 0
      });
      trimAnswers.push({ record_id: recordId, question_index: 2, score: 10, is_unknown: 0 });
    });
  }
  records = trimSnapshots;
  answers = trimAnswers;
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-a').finalScore, 10,
    '“不了解”不进入该题得分，不能由其他评分人的答案替它补分');
  assert.equal(computed.finalScoreMap.get('target-b').finalScore, 10,
    '某题全部选择“不了解”时该题不计分，不能借用同职能组其他对象的平均分');
  assert.equal(computed.finalScoreMap.get('target-a').hasFinalScore, true);
  assert.equal(computed.finalScoreMap.get('target-b').hasFinalScore, true);
  const { groups } = await scoreCalc.listScoreCalculationGroups('activity-1', 'org-1');
  assert.deepEqual(groups.map(({ sumScore, averageScore }) => [sumScore, averageScore]),
    [[42, 10], [30, 10], [41, 11]],
    '原始合计必须保留被去掉的极值，逐题或整卷去极值只影响均分');
  const weightedTemplate = template('template-1', {
    questions: [{ ...question(1, true), weight: 2 }, question(2, true)]
  });
  records = [];
  answers = [];
  for (const [targetId, values] of [['by-question', [[null, 10], [6, 10]]], ['rounded', [[0, 0], [0, 0], [0, 1]]]]) {
    values.forEach((valuesByQuestion, index) => {
      const recordId = targetId + '-' + index;
      records.push(record(recordId, snapshot({ recordId, scorerId: scorers[index], targetId, templates: [weightedTemplate] })));
      valuesByQuestion.forEach((value, i) => answers.push({
        record_id: recordId, question_index: i + 1, score: value ?? 0, is_unknown: value === null ? 1 : 0
      }));
    });
  }
  planRows[0].weight = 0.5;
  const weightedGroups = await scoreCalc.listScoreCalculationGroups('activity-1', 'org-1');
  assert.deepEqual(weightedGroups.groups.map(({ sumScore, averageScore, contributionScore }) =>
    [sumScore, averageScore, contributionScore]),
  [[32, 22, 11], [1, 0.333, 0.167]], '原始合计按题权重计分，不乘模板权重，也不能用已舍入的均分倒推');

  // 兼容升级前已存在的混合题本，禁止混算或读取时删除。
  participantRows = [
    { id: 'scorer-old', department_id: 'department-1', identity_id: 'identity-1', work_group_id: 'group-1', assignment_kind: 'staff', person_id: 'person-scorer-old' },
    { id: 'scorer-new', department_id: 'department-1', identity_id: 'identity-1', work_group_id: 'group-1', assignment_kind: 'staff', person_id: 'person-scorer-new' }
  ];
  planRows = [{
    rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1',
    scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1',
    scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null,
    template_id: 'template-1', weight: 1
  }];
  const oldTemplateQuestion = question(1);
  const newTemplateQuestion = Object.assign(question(1), { question: '修改后的题目 1' });
  records = [
    record('record-template-old', snapshot({
      recordId: 'record-template-old',
      scorerId: 'scorer-old',
      targetId: 'target-template-version',
      templates: [Object.assign(template('template-1', { questions: [oldTemplateQuestion] }), { weight: 1 })]
    })),
    record('record-template-new', snapshot({
      recordId: 'record-template-new',
      scorerId: 'scorer-new',
      targetId: 'target-template-version',
      templates: [Object.assign(template('template-1', { questions: [newTemplateQuestion] }), { weight: 1 })]
    }))
  ];
  answers = [
    { record_id: 'record-template-old', question_index: 1, score: 10, is_unknown: 0 },
    { record_id: 'record-template-new', question_index: 1, score: 8, is_unknown: 0 }
  ];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-template-version').finalScore, null,
    '同一规则和模板不可把不同题目的 10 分和 8 分平均成 9 分');
  const versionGroups = computed.calculationGroups.filter(group => group.targetId === 'target-template-version');
  assert.equal(versionGroups.length, 1,
    '同一规则和模板的两个历史版本不能在计分明细中重复列为两个加权组');
  assert.equal(versionGroups[0].weight, 1);
  assert.equal(versionGroups[0].contributionScore, 0);
  assert.equal(versionGroups[0].mixedQuestions, true);
  assert.equal(computed.finalScoreMap.get('target-template-version').missingComponentCount, 1);

  // 仅补充题目说明，题号、题干和计分条件都保持不变。
  const labelRecord = (recordId, scorerId, targetId, scoreLabel, requiredTargetIds) => record(recordId, snapshot({
    recordId, scorerId, targetId, requiredTargetIds,
    templates: [template('template-1', { questions: [{ ...question(1), scoreLabel }] })]
  }));
  records = [
    labelRecord('label-old', 'scorer-old', 'target-a', '按实际情况填写'),
    labelRecord('label-new', 'scorer-new', 'target-a', '请按实际情况填写')
  ];
  const labelAnswers = [
    { record_id: 'label-old', question_index: 1, score: 10, is_unknown: 0 },
    { record_id: 'label-new', question_index: 1, score: 8, is_unknown: 0 }
  ];
  answers = labelAnswers;
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-a').finalScore, 9,
    '仅修改说明时，修改前后的 10 分和 8 分应平均为 9 分');
  assert.equal(computed.finalScoreMap.get('target-a').missingComponentCount, 0);
  assert.equal(computed.calculationGroups.length, 1);
  assert.equal(computed.calculationGroups[0].mixedQuestions, false);
  assert.equal(computed.submittedByTarget.get('target-a').size, 2);

  // 同一人跨说明版本评完两个对象才计分。缺一份时仍按提交时的应评名单排除。
  const requiredTargetIds = ['target-a', 'target-b'];
  records = [labelRecord('label-old', 'scorer-old', 'target-a', '按实际情况填写', requiredTargetIds)];
  answers = [labelAnswers[0]];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.diagnostics.reasons.required_targets_incomplete, 1);
  assert.equal(computed.acceptedTargetIds.size, 0);
  records.push(labelRecord('label-new', 'scorer-old', 'target-b', '请按实际情况填写', requiredTargetIds));
  answers = labelAnswers;
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.diagnostics.acceptedRecords, 2);
  assert.equal(computed.finalScoreMap.get('target-a').finalScore, 10);
  assert.equal(computed.finalScoreMap.get('target-b').finalScore, 8);
  assert.equal(computed.scorerExpectedCount.get('scorer-old'), 2);
  for (const id of requiredTargetIds) assert.equal(computed.expectedByCount.get(id), 1);

  records[1] = labelRecord('label-new', 'scorer-old', 'target-b', '请按实际情况填写', [...requiredTargetIds, 'target-c']);
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.diagnostics.reasons.required_targets_incomplete, 2,
    '应评名单发生变化时，不得合并不同名单的回答来满足全部评完的条件');
  assert.equal(computed.acceptedTargetIds.size, 0);

  // 同一模板出现在两条规则中时，必须按规则分别保存权重和分组，不能先混合平均再只乘一条规则的权重。
  participantRows = [
    { id: 'scorer-a', department_id: 'department-1', identity_id: 'identity-1', work_group_id: 'group-1', assignment_kind: 'staff', person_id: 'person-scorer-a' },
    { id: 'scorer-b', department_id: 'department-2', identity_id: 'identity-2', work_group_id: 'group-1', assignment_kind: 'staff', person_id: 'person-scorer-b' }
  ];
  planRows = [
    { rule_id: 'rule-1', scorer_department_id: 'department-1', scorer_identity_id: 'identity-1', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-1', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-1', weight: 0.5 },
    { rule_id: 'rule-2', scorer_department_id: 'department-2', scorer_identity_id: 'identity-2', scorer_selection: 'conditions', allow_self_assessment: 1, clause_id: 'clause-2', scope_type: 'all_people', target_identity_id: '', clause_nature_ids: null, template_id: 'template-1', weight: 0.5 }
  ];
  const ruleRecord = (recordId, scorerId, ruleId, departmentId, identityId) => record(recordId, snapshot({
    recordId,
    scorerId,
    targetId: 'target-shared',
    ruleId,
    scorerContext: { departmentId, department: departmentId, identityCategoryId: identityId, identityCategory: identityId },
    templates: [Object.assign(template('template-1', { questions: [question(1)] }), { weight: 0.5 })]
  }));
  records = [
    ruleRecord('record-rule-1', 'scorer-a', 'rule-1', 'department-1', 'identity-1'),
    ruleRecord('record-rule-2', 'scorer-b', 'rule-2', 'department-2', 'identity-2')
  ];
  answers = [
    { record_id: 'record-rule-1', question_index: 1, score: 10, is_unknown: 0 },
    { record_id: 'record-rule-2', question_index: 1, score: 10, is_unknown: 0 }
  ];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-shared').finalScore, 10,
    '两条规则分别给出 0.5 权重时应各贡献 5 分，不能合并后只贡献 5 分');

  const any = { departmentIds: null, identityIds: null, workGroupIds: null, natureIds: null };
  const sameGroup = { ...any, workGroupIds: 'same', natureIds: 'same' };
  const criteriaSnapshot = canonicalizeCalculationSnapshot({
    ...onlyFirst,
    rule: { ...onlyFirst.rule, scorerSelection: 'criteria', scorerCriteria: any },
    clause: { ...onlyFirst.clause, scopeType: 'criteria', targetCriteria: sameGroup }
  });
  assert.equal(criteriaSnapshot.version, 8);
  assert(scoreCalc.validateCalculationSnapshot(record('ok', criteriaSnapshot), 'activity-1').ok);
  const badGroup = structuredClone(criteriaSnapshot);
  badGroup.target.context.workGroupId = 'group-2';
  assert.equal(scoreCalc.validateCalculationSnapshot(record('bad', badGroup), 'activity-1').reason,
    'snapshot_target_scope_mismatch');
  const assigned = canonicalizeCalculationSnapshot({
    ...criteriaSnapshot,
    clause: { ...criteriaSnapshot.clause, scopeType: 'assignments', targetAssignmentIds: ['wrong-role'] }
  });
  assert.equal(scoreCalc.validateCalculationSnapshot(record('bad', assigned), 'activity-1').reason,
    'snapshot_target_scope_mismatch');
  const otherScorer = canonicalizeCalculationSnapshot({
    ...criteriaSnapshot,
    rule: { ...criteriaSnapshot.rule, scorerCriteria: { ...any, natureIds: ['liaison'] } }
  });
  assert.equal(scoreCalc.validateCalculationSnapshot(record('bad', otherScorer), 'activity-1').reason,
    'snapshot_scorer_scope_mismatch');

  // 即使只有历史岗位，其他组的问卷也不得造成当前对象缺项。
  const row = { ...planRows[0], scorer_selection: 'criteria', scorer_criteria: any, scope_type: 'criteria',
    target_criteria: sameGroup, template_id: 'template-1', weight: 0.7 };
  const extra = { ...row, clause_id: 'clause-2', template_id: 'template-2', weight: 0.3 };
  planRows = [
    row,
    { ...extra, target_criteria: { ...any, workGroupIds: ['group-2'] } },
    { ...extra, template_id: 'template-3', scorer_criteria: { ...any, departmentIds: ['department-2'] } },
    { ...extra, template_id: 'template-4', scope_type: 'assignments', target_assignment_ids: ['other'] }
  ];
  records = [record('scope-1', criteriaSnapshot)];
  answers = [{ record_id: 'scope-1', question_index: 1, score: 10, is_unknown: 0 }];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-incomplete').finalScore, 7);
  assert.equal(computed.finalScoreMap.get('target-incomplete').expectedComponentCount, 1);
  planRows[1].target_criteria.workGroupIds = ['group-1'];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-incomplete').missingComponentCount, 1);
  assert.equal(computed.finalScoreMap.get('target-incomplete').finalScore, null);
  planRows[1].target_criteria.workGroupIds = ['group-2'];
  planRows[3].target_assignment_ids = ['target-incomplete'];
  computed = await scoreCalc.computeValidScoreMap('activity-1', 'org-1', { includeCounts: true });
  assert.equal(computed.finalScoreMap.get('target-incomplete').missingComponentCount, 1);

  const scoped = scoreCalc.buildUnknownRatioSummaryForTargets(
    [
      { targetId: 'target-a', templateId: 'tpl', templateName: '模板', unknownRatioRules: [], unknownScorerCategoryKey: 'd::i', unknownScorerDepartment: '部门', unknownScorerIdentity: '身份', unknownCount: 2, unknownEligibleCount: 4, recordCount: 2 },
      { targetId: 'target-b', templateId: 'tpl', templateName: '模板', unknownRatioRules: [], unknownScorerCategoryKey: 'd::i', unknownScorerDepartment: '部门', unknownScorerIdentity: '身份', unknownCount: 3, unknownEligibleCount: 6, recordCount: 3 }
    ],
    [{ policyId: 'p', scopeType: 'scorer_total', scorerId: 's1', clauseId: '', templateIds: ['tpl'], maxPercent: 50, ruleId: 'r', targetId: 'target-a', unknownCount: 2, unknownEligibleCount: 4, recordsAboveLimit: false }],
    new Set(['target-a'])
  );
  assert.equal(scoped.templates[0].unknownCount, 2);
  assert.equal(scoped.templates[0].unknownEligibleCount, 4);
  assert.equal(scoped.policies[0].unknownCount, 2,
    '筛选后“不了解”统计必须只汇总当前筛选对象');

  const contract = fs.readFileSync(path.resolve(__dirname, '../src/utils/schemaContract.js'), 'utf8');
  const cacheContract = fs.readFileSync(path.resolve(__dirname, '../src/core/models/cacheVersionContract.json'), 'utf8');
  assert(contract.includes("'score_activity_unknown_ratio_policies'")
    && contract.includes("'uk_saurp_activity_scope'"),
    '启动结构检查必须包含活动级“不了解”比例表、索引');
  assert(cacheContract.includes('cv_scoring_activity_unknown_ratio_policies_i')
    && cacheContract.includes('cv_scoring_activity_unknown_ratio_policies_u')
    && cacheContract.includes('cv_scoring_activity_unknown_ratio_policies_d'),
    '缓存版本清单必须包含活动级比例表的三种变更触发器');

  console.log('评分完整成绩、不了解不计分、筛选统计及新表结构检查通过');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
