'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');

const orgId = 'org';
const activityId = 'review';
const member = (i, identity = 'staff') => ({
  id: 'm' + i, assignment_id: 'm' + i, person_id: 'p' + i, name: '成员' + i,
  department_id: 'd', identity_id: identity, assignment_kind: 'staff'
});
const rule = id => ({ id, scorer_department_id: 'd', scorer_identity_id: id, allow_self_assessment: 0, is_active: 1 });
const configs = [
  { clause_id: 'staff', template_id: 'shared', weight: 0.5, sort_order: 1 },
  { clause_id: 'staff', template_id: 'other', weight: 0.25, sort_order: 2 },
  { clause_id: 'lead', template_id: 'shared', weight: 0.25, sort_order: 1 }
];
const participant = row => ({
  participantId: row.id, assignmentId: row.id, personId: row.person_id, subjectKey: 'assignment:' + row.id,
  context: { assignmentId: row.id, departmentId: 'd', identityCategoryId: row.identity_id }
});

function submission(scorer, target) {
  const id = scorer.id + '-' + target.id;
  const role = scorer.identity_id;
  const templates = configs.filter(row => row.clause_id === role).map(row => ({
    templateId: row.template_id, templateName: row.template_id, weight: row.weight, sortOrder: row.sort_order,
    questions: [{ id: row.template_id, questionIndex: 1, globalQuestionIndex: row.sort_order,
      weight: 1, minValue: 0, maxValue: 100, stepValue: 1 }]
  }));
  const snapshot = canonicalizeCalculationSnapshot({
    version: 7, activityId, participantGranularity: 'assignment', templateConfigSignature: id,
    scorer: participant(scorer), target: participant(target),
    rule: { id: role, scorerDepartmentId: 'd', scorerIdentityCategoryId: role, allowSelfAssessment: false },
    clause: { id: role, scopeType: 'same_department_all', requiredTargets: [] }, templates
  });
  return {
    record: { id, template_config_signature: id, calculation_context_snapshot: JSON.stringify(snapshot) },
    answers: templates.map(t => ({ record_id: id, question_index: t.sortOrder, score: t.sortOrder === 1 ? 80 : 60 }))
  };
}

function replace(path, exports) {
  const id = require.resolve('../src/' + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
let members, rules, submissions, plan, planReads, current;
replace('config/db', { query() { assert.fail('本测试只用内存中的记录'); } });
replace('utils/orgContext', { getCurrentOrgId: async () => orgId });
replace('core/models/department', { getAll: async () => [{ id: 'd', name: '部门' }] });
replace('core/models/identity', { getAll: async () => [{ id: 'staff', name: '学员' }, { id: 'lead', name: '负责人' }] });
replace('core/models/workGroup', { getAll: async () => [] });
const mock = (path, exports) => replace('modules/scoring/' + path, exports);
mock('models/scoreActivity', { selectedForRequest: async () => ({ id: activityId, target_kind: 'person' }) });
mock('models/scoringTargets', { listTargets: async () => members, isObject: () => false });
mock('models/rateRule', { getByActivity: async () => rules });
mock('models/rateRuleClause', { getByRuleIds: async ids => ids.map(id => ({ id, rule_id: id, scope_type: 'same_department_all' })) });
mock('models/clauseTemplateConfig', {
  getByClauseIds: async ids => configs.filter(row => ids.includes(row.clause_id)),
  getActiveWeightMapByActivity: async () => current
});
mock('models/activityUnknownRatioPolicy', { getByActivity: async () => null });
mock('models/scoreRecord', { getCalculationBatch: async () => submissions.map(s => s.record) });
mock('models/scoreAnswer', { getCalculationScores: async () => submissions.flatMap(s => s.answers) });
mock('utils/sharedCache', { versionedKey: async key => key + ':uncached:test' });
mock('services/scoreProjection', {
  async read(id, org, options, calculate) {
    // 记录进入实际计分前的次数，不把答卷应用现行权重的读取计入应评计划。
    plan = options.expectedTemplateWeightsByTarget;
    planReads = current.reads;
    return calculate(id, org, options);
  }
});
const router = require('../src/modules/scoring/routes/results');
const handle = router.stack.find(layer => layer.route?.path === '/getScoreResults').route.stack.at(-1).handle;
class CountedWeights extends Map {
  reads = 0;
  get(key) { this.reads++; return super.get(key); }
}

async function overview(weight) {
  current = new CountedWeights([['staff::shared', weight]]);
  if (rules.some(row => row.id === 'lead')) current.set('lead::shared', 0.25);
  plan = null;
  planReads = null;
  let response;
  await handle({
    body: { activityId, dataType: 'overview' }, scoringAccess: { task: () => true, target: () => true }
  }, { json(body) { response = body; } });
  assert.equal(response.status, 'success', response.message);
  assert.equal(response.skippedRecords.count, 0);
  assert.ok(Number.isInteger(planReads));
  return response;
}

test('同部门 200 人互评排除自己，39,800 份任务按被评人和两个模板确定权重', async t => {
  const nature = require('../src/modules/scoring/utils/natureCondition');
  const checks = t.mock.method(nature, 'matches');
  members = Array.from({ length: 200 }, (_, i) => member(i));
  rules = [rule('staff')];
  submissions = members.slice(1).map(target => submission(members[0], target));
  const { overviewRows, stats } = await overview(0.75);
  t.diagnostic('200 人互评，应评计划读取权重 ' + planReads + ' 次');
  assert.deepEqual([stats.totalMembers, stats.scoredMembers, stats.recordCount, stats.completedMembers], [200, 199, 199, 1]);
  assert.equal(overviewRows.length, 200);
  assert.equal(plan.size, 200);
  for (const row of overviewRows) {
    const submitted = row.targetId === 'm0' ? 0 : 1;
    assert.deepEqual(plan.get(row.targetId), new Map([['staff::shared', 0.75], ['staff::other', 0.25]]));
    assert.deepEqual([row.expectedScorerCount, row.submittedScorerCount, row.pendingScorerCount, row.recordCount],
      [199, submitted, 199 - submitted, submitted]);
    assert.equal(row.finalScore, submitted ? 75 : null);
    assert.equal(row.expectedComponentCount, submitted ? 2 : 0);
  }
  assert.ok(planReads <= 2, '两个模板的权重各读取一次，不应随评分人或被评人数增长');
  const scopeChecks = checks.mock.calls.filter(call => call.arguments[1]?.id).length;
  t.diagnostic('同一范围核对成员性质 ' + scopeChecks + ' 次');
  assert.ok(scopeChecks <= members.length * 2, '同一部门的被评范围不应随评分人数重复核对工作性质');
});

test('不同规则共用模板时分别应用现行权重，缺少现行权重的另一模板沿用原值', async t => {
  members = [member(0), member(1), member(2), member(3, 'lead')];
  rules = [rule('staff'), rule('lead')];
  submissions = [submission(members[0], members[1]), submission(members[3], members[1]), submission(members[0], members[2])];
  const reads = [];
  for (const [weight, score, totalWeight] of [[0.75, 95, 1.25], [0.4, 67, 0.9]]) {
    const { overviewRows, stats } = await overview(weight);
    t.diagnostic('两条规则，权重 ' + weight + '，应评计划读取权重 ' + planReads + ' 次');
    reads.push(planReads);
    assert.deepEqual([stats.totalMembers, stats.scoredMembers, stats.recordCount, stats.completedMembers], [4, 2, 3, 0]);
    assert.deepEqual(plan.get('m1'), new Map([['staff::shared', weight], ['staff::other', 0.25], ['lead::shared', 0.25]]));
    assert.equal(plan.get('m3').has('lead::shared'), false);
    const complete = overviewRows.find(row => row.targetId === 'm1');
    const partial = overviewRows.find(row => row.targetId === 'm2');
    assert.equal(complete.expectedWeightTotal, totalWeight);
    assert.deepEqual([complete.finalScore, complete.expectedComponentCount, complete.submittedScorerCount], [score, 3, 2]);
    assert.deepEqual([partial.finalScore, partial.missingComponentCount, partial.pendingScorerCount], [null, 1, 2]);
  }
  assert.ok(reads.every(count => count <= 3), '两条规则共三个计分项，每次查询各读取一次');
});
