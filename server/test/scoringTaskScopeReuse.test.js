'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

function replace(name, exports) {
  const id = require.resolve('../src/' + name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
replace('config/db', { query() { assert.fail('本测试仅使用内存数据'); } });
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const activityId = 'review';
const people = [
  ['a1', 'p1', 'a', 'a-main'], ['a2', 'p2', 'a', 'a-main'],
  ['a3', 'p1', 'a', 'a-other', 'liaison'], ['a4', 'p4', 'a', ''],
  ['b1', 'p5', 'b', 'b-main'], ['b2', 'p6', 'b', 'b-main'], ['b3', 'p7', 'b', 'b-other'],
  ['al', 'p8', 'a', 'a-main', 'staff', 'lead'], ['bl', 'p9', 'b', 'b-main', 'staff', 'lead']
].map(([id, person, department, group, nature = 'staff', identity = 'peer']) => ({
  id, assignment_id: id, person_id: person, name: person,
  department_id: department, work_group_id: group, assignment_kind: nature, identity_id: identity
}));
const criteria = filters => ({ departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null, ...filters });
const rules = ['peer', 'lead'].map(id => ({
  id, scorer_selection: 'criteria', scorer_criteria: criteria({ identityIds: [id] }), is_active: 1, allow_self_assessment: 0
}));
const clauses = [
  { id: 'peer', rule_id: 'peer', scope_type: 'same_department_identity', target_identity_id: 'peer' },
  { id: 'lead', rule_id: 'lead', scope_type: 'criteria', target_criteria: criteria({
    departmentIds: 'same', workGroupIds: 'same', identityIds: ['peer'], natureIds: 'same'
  }) },
  { id: 'extra', rule_id: 'lead', scope_type: 'criteria', target_criteria: criteria({
    departmentIds: 'same', identityIds: ['peer'], natureIds: 'same'
  }) }
];
const weights = new Map([['peer::shared', 0.6], ['lead::shared', 0.4]]);
function participant(row) {
  return { participantId: row.id, assignmentId: row.id, personId: row.person_id, subjectKey: 'assignment:' + row.id,
    context: { assignmentId: row.id, name: row.name, departmentId: row.department_id, identityCategoryId: row.identity_id } };
}
function submission(from, to) {
  const scorer = people.find(row => row.id === from);
  const target = people.find(row => row.id === to);
  const role = scorer.identity_id;
  const id = from + '-' + to;
  const snapshot = canonicalizeCalculationSnapshot({
    version: 7, activityId, participantGranularity: 'assignment', templateConfigSignature: id,
    scorer: participant(scorer), target: participant(target),
    rule: { id: role, scorerDepartmentId: scorer.department_id, scorerIdentityCategoryId: role, allowSelfAssessment: false },
    clause: { id: role, scopeType: 'all_people', requiredTargets: [] },
    templates: [{ templateId: 'shared', weight: 1, sortOrder: 1, questions: [{
      id: 'q', questionIndex: 1, globalQuestionIndex: 1, weight: 1, minValue: 0, maxValue: 100, stepValue: 1, allowUnknown: true
    }] }]
  });
  return {
    record: { id, template_config_signature: id, calculation_context_snapshot: JSON.stringify(snapshot) },
    answer: { record_id: id, question_index: 1, score: role === 'lead' ? 90 : 80 }
  };
}
const submissions = [
  submission('a1', 'a2'), submission('a1', 'a4'), submission('a2', 'a1'), submission('al', 'a1'),
  submission('b1', 'b2'), submission('b1', 'b3'), submission('bl', 'b2')
];

let selected, reads, plan;
replace('utils/orgContext', { getCurrentOrgId: async () => 'org' });
replace('core/models/department', { getAll: async () => [{ id: 'a', name: '甲部' }, { id: 'b', name: '乙部' }] });
replace('core/models/identity', { getAll: async () => [{ id: 'peer', name: '成员' }, { id: 'lead', name: '负责人' }] });
replace('core/models/workGroup', { getAll: async () => ['a-main', 'a-other', 'b-main', 'b-other']
  .map(id => ({ id, name: id.endsWith('main') ? '文案组' : '活动组' })) });
const mock = (name, exports) => replace('modules/scoring/' + name, exports);
mock('models/scoreActivity', { selectedForRequest: async () => ({ id: activityId, target_kind: 'person' }) });
mock('models/scoringTargets', { listTargets: async () => people, isObject: () => false });
mock('models/rateRule', { getByActivity: async () => rules });
mock('models/rateRuleClause', { getByRuleIds: async () => selected });
mock('models/clauseTemplateConfig', {
  getByClauseIds: async () => selected.map(row => ({ clause_id: row.id, template_id: 'shared', weight: 1, sort_order: 1 })),
  getActiveWeightMapByActivity: async () => { reads.weights++; return weights; }
});
mock('models/scoreRecord', { getCalculationBatch: async () => submissions.map(s => s.record) });
mock('models/scoreAnswer', { getCalculationScores: async () => submissions.map(s => s.answer) });
mock('models/activityUnknownRatioPolicy', { getByActivity: async () => ({ id: 'limit', maxPercent: 15 }) });
mock('models/scoreQuestion', { countEligibleByTemplate: async (org, ids) => {
  assert.equal(org, 'org');
  assert.deepEqual(ids, ['shared']);
  reads.questions++;
  return new Map([['shared', 1]]);
} });
mock('utils/sharedCache', { versionedKey: async key => key + ':uncached:test' });
mock('services/scoreProjection', {
  async read(id, org, options, calculate) {
    plan = options.expectedTemplateWeightsByTarget;
    return calculate(id, org, options);
  }
});
const router = require('../src/modules/scoring/routes/results');
const handle = router.stack.find(row => row.route?.path === '/getScoreResults').route.stack.at(-1).handle;
async function overview({ filters = {}, overlap = false, hide = '' } = {}) {
  reads = { weights: 0, questions: 0 };
  selected = overlap ? clauses : clauses.slice(0, 2);
  plan = undefined;
  let response;
  await handle({ body: { activityId, dataType: 'overview', filters },
    scoringAccess: { task: () => true, target: row => row.id !== hide }
  }, { json(body) { response = body; } });
  assert.equal(response.status, 'success', response.message);
  assert.equal(response.skippedRecords.count, 0);
  assert.equal(reads.weights, 1);
  return response;
}
function progress(response) {
  return Object.fromEntries(response.overviewRows.map(row => [row.id, [
    row.expectedScorerCount, row.submittedScorerCount, row.pendingScorerCount, row.recordCount
  ]]));
}
function quota(response) {
  return response.stats.unknownRatio.policies.map(row => [row.unknownEligibleCount, row.recordCount]);
}

test('同部门互评按任职收评，排除本人兼任，负责人只评本部门的同组成员', async () => {
  const result = await overview();
  assert.deepEqual(progress(result), {
    a1: [3, 2, 1, 2], a2: [4, 1, 3, 1], a3: [2, 0, 2, 0], a4: [3, 1, 2, 1],
    b1: [3, 0, 3, 0], b2: [3, 2, 1, 2], b3: [2, 1, 1, 1]
  });
  assert.equal(result.stats.recordCount, 7);
  assert.equal(result.stats.completedMembers, 2);
  assert.equal(reads.questions, 1);
  assert.deepEqual(quota(result), [[11, 7]]);
  assert.deepEqual([...plan.get('a1')], [['peer::shared', 0.6], ['lead::shared', 0.4]]);
  assert.deepEqual([...plan.get('a3')], [['peer::shared', 0.6]]);
  assert.equal(result.overviewRows.find(row => row.id === 'a1').finalScore, 84);
  assert.equal(result.overviewRows.find(row => row.id === 'a2').hasFinalScore, false);
});

test('同名组筛选保留各部门进度，部门内只计筛选出的评分人', async () => {
  const groups = await overview({ filters: { workGroup: '文案组' } });
  assert.deepEqual(progress(groups), { a1: [3, 2, 1, 2], a2: [4, 1, 3, 1], b1: [3, 0, 3, 0], b2: [3, 2, 1, 2] });
  assert.deepEqual([groups.stats.completedMembers, groups.stats.recordCount], [2, 5]);
  assert.deepEqual(quota(groups), [[11, 7]]);
  const department = await overview({ filters: { department: '甲部', workGroup: '文案组' } });
  assert.deepEqual(progress(department), { a1: [3, 2, 1, 2], a2: [4, 1, 3, 1] });
  assert.deepEqual([department.stats.completedMembers, department.stats.recordCount], [1, 3]);
  // 只展示三份答卷，累计额度仍包括对应评分人的第四份已交答卷。
  assert.deepEqual(quota(department), [[7, 4]]);
});

test('重叠范围重复命中同一成员时只算一份任务，其他目标仍新增任务', async () => {
  const result = await overview({ overlap: true });
  assert.deepEqual(progress(result), {
    a1: [3, 2, 1, 2], a2: [4, 1, 3, 1], a3: [2, 0, 2, 0], a4: [4, 1, 3, 1],
    b1: [3, 0, 3, 0], b2: [3, 2, 1, 2], b3: [3, 1, 2, 1]
  });
  assert.equal(result.stats.completedMembers, 2);
  assert.equal(result.stats.recordCount, 7);
  assert.equal(reads.questions, 1);
  assert.deepEqual(quota(result), [[11, 7]]);
  assert.deepEqual([...plan.get('a1')], [...weights]);
  assert.deepEqual([...plan.get('a4')], [...weights]);
  assert.equal(result.overviewRows.find(row => row.id === 'a4').hasFinalScore, false);
});

test('仅查看部分目标时仍保留可见成员进度，省略整场累计题量', async () => {
  for (const [hide, visibleCount] of [['b3', 6], ['a3', 7]]) {
    const result = await overview({ hide });
    assert.equal(result.stats.totalMembers, 6);
    assert.equal(result.stats.recordCount, visibleCount);
    assert.equal(reads.questions, 0);
    assert.deepEqual(result.stats.unknownRatio.policies, []);
  }
});
