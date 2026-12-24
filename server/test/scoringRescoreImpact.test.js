'use strict';

const assert = require('node:assert/strict');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const rescoreImpact = require('../src/modules/scoring/services/rescoreImpact');

const rule = {
  id: 'rule-1',
  activity_id: 'activity-1',
  scorer_department_id: 'department-1',
  scorer_identity_id: 'identity-1',
  scorer_selection: 'conditions',
  scorer_assignment_ids: '[]',
  nature_ids: null,
  allow_self_assessment: 1
};
const clauses = [{
  id: 'clause-1',
  scope_type: 'all_people',
  target_identity_id: '',
  nature_ids: null,
  object_ids: '[]',
  group_names: '[]',
  require_all_complete: 0
}];
const configs = [{
  clause_id: 'clause-1',
  template_id: 'template-1',
  weight: 0.4,
  calculation_method: 'weighted_average',
  trim_high_count: 0,
  trim_low_count: 0
}];
const makeRecord = (id, ruleId, scorer, target, templateId) => ({
  id,
  rule_id: ruleId,
  scorer_subject_key: scorer,
  target_subject_key: target,
  calculation_context_snapshot: JSON.stringify({
    templates: [{ templateId }]
  })
});
let records = [
  makeRecord('record-1', 'rule-1', 'scorer-1', 'target-1', 'template-1'),
  makeRecord('record-2', 'rule-1', 'scorer-1', 'target-2', 'template-1'),
  makeRecord('record-3', 'rule-1', 'scorer-2', 'target-1', 'template-2')
];
const connection = {
  async query(sql, params = []) {
    const normalized = String(sql).replace(/\s+/g, ' ').trim();
    if (normalized.startsWith('SELECT * FROM rate_target_rules WHERE id')) return [[rule]];
    if (normalized.includes('FROM score_objective_items i')) return [[]];
    if (normalized.startsWith('SELECT * FROM rate_rule_clauses WHERE rule_id')) return [clauses];
    if (normalized.startsWith('SELECT config.* FROM clause_template_configs config')) return [configs];
    if (normalized.startsWith('SELECT clause_id, scope_type, template_ids_json, max_percent FROM score_unknown_ratio_policies')) return [[]];
    if (normalized.startsWith('SELECT DISTINCT clause.rule_id FROM rate_rule_clauses clause')) return [[{ rule_id: 'rule-1' }]];
    if (normalized.startsWith('SELECT id, rule_id, scorer_subject_key, target_subject_key, scorer_person_id, revision_number, calculation_context_snapshot FROM score_records')) {
      return [records.filter(row => params.includes(row.rule_id))];
    }
    if (normalized.startsWith('SELECT id, rule_id, scorer_subject_key, target_subject_key, scorer_person_id, revision_number FROM score_records')) {
      return [records.filter(row => row.org_id === undefined || row.org_id === params[0]).filter(row => row.rule_id === params[1])];
    }
    if (normalized.startsWith('DELETE FROM score_records')) {
      const ids = new Set(params.slice(1));
      records = records.filter(row => !ids.has(row.id));
      return [{ affectedRows: ids.size }];
    }
    throw new Error('未处理 SQL：' + normalized);
  }
};

const input = overrides => Object.assign({
  activityId: 'activity-1',
  scorerSelection: 'conditions',
  scorerAssignmentIds: [],
  scorerDepartmentId: 'department-1',
  scorerIdentityId: 'identity-1',
  natureIds: null,
  allowSelfAssessment: true,
  scorerUnknownRatioPolicy: null,
  clauses: [{
    scopeType: 'all_people',
    targetIdentityId: '',
    natureIds: null,
    objectIds: [],
    groupNames: [],
    requireAllComplete: false,
    unknownRatioPolicies: [],
    templateConfigs: [{
      templateId: 'template-1',
      weight: 0.4,
      calculationMethod: 'weighted_average',
      trimHighCount: 0,
      trimLowCount: 0
    }]
  }]
}, overrides);

(async () => {
  const oldQuestions = [{
    question: '原题目',
    weight: 1,
    allow_unknown: 0,
    score_label: '',
    min_value: 0,
    start_value: 0,
    max_value: 10,
    step_value: 1,
    score_options_json: null
  }];
  assert.equal(await rescoreImpact.inspectTemplateEdit(
    connection, 'org-1', 'template-1', oldQuestions, oldQuestions
  ), null, '仅修改模板名称或说明时不应作废评分');

  const changed = await rescoreImpact.inspectTemplateEdit(
    connection, 'org-1', 'template-1', oldQuestions,
    [{ ...oldQuestions[0], question: '修改后的题目' }]
  );
  assert.deepEqual(
    { ruleCount: changed.ruleCount, recordCount: changed.recordCount, scorerCount: changed.scorerCount, targetCount: changed.targetCount },
    { ruleCount: 1, recordCount: 2, scorerCount: 1, targetCount: 2 },
    '模板改题必须精确统计引用该模板的规则、记录、评分人和对象'
  );
  assert.equal(changed.recordIds.includes('record-3'), false, '只使用其他模板提交的记录不能误算');

  const weightOnly = await rescoreImpact.inspectRuleEdit(
    connection, 'org-1', 'rule-1',
    rescoreImpact.ruleBasisFromInput(input({
      clauses: [{
        ...input().clauses[0],
        templateConfigs: [{ ...input().clauses[0].templateConfigs[0], weight: 2.5 }]
      }]
    }))
  );
  assert.equal(weightOnly, null, '仅修改模板权重时不得作废已有评分');

  const changedRule = await rescoreImpact.inspectRuleEdit(
    connection, 'org-1', 'rule-1',
    rescoreImpact.ruleBasisFromInput(input({
      clauses: [{
        ...input().clauses[0],
        templateConfigs: [{ ...input().clauses[0].templateConfigs[0], templateId: 'template-2' }]
      }]
    }))
  );
  assert.deepEqual(
    { ruleCount: changedRule.ruleCount, recordCount: changedRule.recordCount, scorerCount: changedRule.scorerCount, targetCount: changedRule.targetCount },
    { ruleCount: 1, recordCount: 3, scorerCount: 2, targetCount: 2 },
    '更换规则模板或改变评分依据时必须列出全部需要重新评的记录'
  );
  assert.equal(rescoreImpact.confirmedRescore({ confirmRescore: true }, changedRule), false,
    '确认请求必须携带当前影响清单对应的确认标识');
  assert.equal(rescoreImpact.confirmedRescore({
    confirmRescore: true,
    rescoreToken: changedRule.rescoreToken
  }, changedRule), true);

  records.push({ ...makeRecord('record-4', 'rule-1', 'other-job', 'target-1', 'template-1'), scorer_person_id: 'person-1' });
  records[0].scorer_person_id = 'person-1';
  records[1].scorer_person_id = 'person-1';
  const added = await rescoreImpact.inspectTemplateEdit(connection, 'org-1', 'template-1', oldQuestions,
    [{ ...oldQuestions[0], question: '修改后的题目' }]);
  assert.equal(added.recordCount, 3);
  assert.equal(added.scorerCount, 1);
  assert.equal(rescoreImpact.confirmedRescore({ confirmRescore: true, rescoreToken: changed.rescoreToken }, added), false);
  const combined = rescoreImpact.combineImpacts([added, { ...added, recordIds: ['record-5'], ruleIds: ['rule-2'] }]);
  assert.equal(combined.recordCount, 4);
  assert.equal(combined.scorerCount, 1);
  assert.equal(combined.targetCount, 2);
  assert.equal(combined.ruleCount, 2);
  records.pop();
  const groups = names => rescoreImpact.ruleBasisFromInput(input({ clauses: [{
    ...input().clauses[0], scopeType: 'object_groups', groupNames: names
  }] }));
  assert.notDeepEqual(groups(['A']), groups(['A', '']));
  await rescoreImpact.deleteRecords(connection, 'org-1', changed.recordIds);
  assert.deepEqual(records.map(row => row.id), ['record-3'],
    '模板改题确认后只作废实际使用该模板的评分记录');
  console.log('评分模板改题与规则修改的重新评分范围、计数和确认标识测试通过');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
