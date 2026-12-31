'use strict';

// 调用真实结果路由和快照、答卷校验器。只替代数据库与分组计分入口，计数不包含计分引擎内部操作。
const assert = require('node:assert/strict');
const { test } = require('node:test');

const org = 'org-a';
const activityId = 'activity-a';
const members = Array.from({ length: 16 }, (_, i) => ({
  id: 'm' + i, assignment_id: 'm' + i, person_id: 'p' + i,
  name: '成员' + i, department_id: 'd', identity_id: 'i'
}));
const records = [];
const answers = [];
const questions = Array.from({ length: 10 }, (_, i) => ({
  id: 'q' + i, questionIndex: i + 1, globalQuestionIndex: i + 1,
  minValue: 0, maxValue: 10, stepValue: 1, weight: 0.35, allowUnknown: true
}));
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const participant = row => ({
  participantId: row.id, subjectKey: 'assignment:' + row.id, assignmentId: row.id, personId: row.person_id,
  context: { assignmentId: row.id, name: row.name, departmentId: 'd', identityCategoryId: 'i' }
});
for (const scorer of members) {
  for (const target of members) {
    const id = scorer.id + '-' + target.id;
    const snapshot = canonicalizeCalculationSnapshot({
      version: 7, activityId, participantGranularity: 'assignment', templateConfigSignature: id,
      scorer: participant(scorer), target: participant(target),
      rule: { id: 'rule', scorerDepartmentId: 'd', scorerIdentityCategoryId: 'i', allowSelfAssessment: true },
      clause: { id: 'clause', scopeType: 'all_people', requiredTargets: [] },
      templates: [{ templateId: 't', templateName: '原题', sortOrder: 1, weight: 1, questions }]
    });
    records.push({ id, template_config_signature: id, calculation_context_snapshot: JSON.stringify(snapshot) });
    questions.forEach((q, i) => answers.push({ record_id: id, question_index: i + 1, score: i, is_unknown: i === 0 }));
  }
}

function substitute(path, exports) {
  const id = require.resolve('../src/' + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
let calls;
let activityPolicy = null;
let calculationGroups = null;
const pendingQueries = [];
substitute('config/db', {
  async query(sql, args) {
    pendingQueries.push({ sql, args });
    return [[{ id: 't', eligible: questions.length }]];
  }
});
substitute('utils/orgContext', { getCurrentOrgId: async () => org });
substitute('core/models/department', { getAll: async () => [{ id: 'd', name: '部门' }] });
substitute('core/models/identity', { getAll: async () => [{ id: 'i', name: '身份' }] });
substitute('core/models/workGroup', { getAll: async () => [] });
const replace = (path, value) => substitute('modules/scoring/' + path, value);
replace('models/scoreActivity', { selectedForRequest: async () => ({ id: activityId, target_kind: 'person' }) });
replace('models/scoringTargets', { listTargets: async () => { calls.directory++; return members; }, isObject: () => false });
substitute('core/models/systemConfig', { get: async () => ({ timezone: 8 }) });
substitute('utils/dateTime', {
  ...require('../src/utils/dateTime'),
  formatListTime() { calls.formatted++; return ''; }
});
replace('utils/scoreExport', {
  async buildScoringExport(_name, _headers, rows) {
    calls.exports++;
    return { extension: 'csv', fileContent: String(rows.length) };
  }
});
replace('models/scoreTemplate', { async getAll() { calls.catalog++; return [{ id: 't' }]; } });
replace('models/scoreQuestion', {
  ...require('../src/modules/scoring/models/scoreQuestion'),
  async getByTemplateIds() { calls.catalog++; return []; }
});
replace('models/scoreRecord', {
  async getByActivity(activity, ids) {
    assert.equal(activity, activityId);
    const rows = ids ? records.filter(row => ids.includes(row.id)) : records;
    calls.readSizes.push(rows.length);
    return rows;
  }
});
const getAnswers = async ids => {
  calls.answers++;
  calls.answerIds = ids.slice();
  const visible = new Set(ids);
  return answers.filter(a => visible.has(a.record_id));
};
replace('models/scoreAnswer', { async getCalculationScores(ids, orgId) {
  assert.equal(orgId, org);
  return (await getAnswers(ids)).reverse();
} });
replace('models/activityUnknownRatioPolicy', { async getByActivity() { calls.policy++; return activityPolicy; } });
replace('models/rateRule', { getByActivity: async () => [{ id: 'rule', scorer_department_id: 'd', scorer_identity_id: 'i', allow_self_assessment: 1 }] });
replace('models/rateRuleClause', { getByRuleIds: async () => [{ id: 'clause', rule_id: 'rule', scope_type: 'all_people' }] });
replace('models/clauseTemplateConfig', {
  getByClauseIds: async () => [{ clause_id: 'clause', template_id: 't', weight: 0.5 }],
  async getActiveWeightMapByActivity() { calls.weights++; return new Map([['rule::t', 0.5]]); }
});
replace('utils/sharedCache', { versionedKey: async key => key + ':uncached:test' });
const math = require('../src/modules/scoring/utils/scoreArithmetic');
const participants = require('../src/modules/scoring/services/participants');
replace('services/participants', {
  ...participants,
  buildAssignmentLabel(row) { calls.labels++; return participants.buildAssignmentLabel(row); }
});
replace('utils/scoreArithmetic', {
  ...math,
  createScoreSum() { calls.sums++; return math.createScoreSum(); }
});
const calc = require('../src/modules/scoring/utils/scoreCalc');
replace('utils/scoreCalc', {
  ...calc,
  validateCalculationSnapshot(...args) { calls.snapshots++; return calc.validateCalculationSnapshot(...args); },
  async listScoreCalculationGroups(id, orgId, options) {
    assert.equal(id, activityId);
    assert.equal(orgId, org);
    assert.equal(options.expectedTemplateWeightsByTarget.get('m0').get('rule::t'), 0.5);
    return { groups: calculationGroups || [{ targetId: 'm0', templateId: 't', scorerGroupKey: 'd::i', weight: 0.5, contributionScore: 7.875 }] };
  }
});
const signatures = require('../src/modules/scoring/utils/calculationSnapshotSignature');
replace('utils/calculationSnapshotSignature', {
  ...signatures,
  createCompletionPolicyKeyResolver() {
    const keyFor = signatures.createCompletionPolicyKeyResolver();
    return snapshot => { calls.completionKeys++; return keyFor(snapshot); };
  }
});
const router = require('../src/modules/scoring/routes/results');
const handle = router.stack.find(layer => layer.route?.path === '/getScoreResults').route.stack.at(-1).handle;
async function read(dataType, select = rows => rows, extra = {}, scorerRecordIds) {
  calls = { directory: 0, catalog: 0, answers: 0, policy: 0, weights: 0, labels: 0, sums: 0, snapshots: 0, completionKeys: 0, tasks: [], readSizes: [] };
  let result;
  await handle({
    body: { activityId, dataType, scorerKey: 'm0', pageSize: 5, ...extra },
    scoringAccess: { scorerRecordIds, records: select, task: row => { calls.tasks.push(row.scorerKey); return true; }, target: () => true }
  }, { json(body) { result = body; } });
  assert.equal(result.status, 'success', result.message);
  return result;
}

test('256 份十题答卷只校验一遍，列表与计分分组不重复逐卷求和', async () => {
  for (const view of ['detail', 'records', 'calculation', 'completion', 'scorerTargets']) {
    const result = await read(view);
    const progress = ['completion', 'scorerTargets'].includes(view);
    assert.equal(calls.snapshots, records.length, view);
    assert.equal(calls.catalog, 0, view);
    assert.equal(calls.labels, members.length, view);
    assert.equal(calls.answers, Number(view !== 'scorerTargets'), view);
    assert.equal(calls.weights, Number(!progress), view);
    assert.equal(calls.policy, Number(!progress), view);
    assert.equal(calls.sums, view === 'detail' ? records.length : 0, view);
    if (view === 'scorerTargets') {
      assert.equal(result.scorerTargetRows.length, members.length);
      assert(result.scorerTargetRows.every(row => row.status === 'submitted'));
      continue;
    }
    assert.equal(result.stats.recordCount, records.length);
    assert.equal(result.stats.completedMembers, members.length);
    if (progress) continue;
    const [summary] = result.stats.unknownRatio.templates;
    assert.deepEqual([summary.unknownCount, summary.unknownEligibleCount, summary.unknownPercent], [256, 2560, 10]);
    if (view === 'detail') {
      assert.equal(result.detailRows.length, 5);
      assert(result.detailRows.every(row => row.templateScore === 15.75 && row.weightedScore === 7.875));
    }
    if (view === 'records') {
      assert.equal(result.recordRows.length, 5);
      assert(result.recordRows.every(row => row.templateSummary === '原题 × 0.5'));
    }
    if (view === 'calculation') assert.equal(result.calculationRows[0].contributionScore, 7.875);
  }
});

test('计分分组在全量排序后只展开当页，首次模板名和筛选统计不受分页影响', async () => {
  let reads = 0;
  const original = records[0].calculation_context_snapshot;
  const first = JSON.parse(original);
  first.templates[0].templateName = '首次名称';
  records[0].calculation_context_snapshot = JSON.stringify(canonicalizeCalculationSnapshot(first));
  calculationGroups = members.map(({ id }, i) => ({
    targetId: id, templateId: 't', scorerGroupKey: 'd::i', weight: 0.5, contributionScore: i,
    get averageScore() { reads++; return i * 2; }
  }));
  try {
    for (const [offset, indexes] of [[0, [15, 14, 13, 12, 11]], [7, [8, 7, 6, 5, 4]], [15, [0]], [16, []]]) {
      reads = 0;
      const result = await read('calculation', undefined, { offset });
      assert.equal(reads, indexes.length);
      assert.equal(result.stats.calculationItemCount, members.length);
      assert.equal(result.stats.totalMembers, members.length);
      assert.equal(result.pagination.total, members.length);
      assert.deepEqual(result.calculationRows.map(row => row.targetId), indexes.map(i => members[i].id));
      assert.deepEqual(result.calculationRows.map(row => row.averageScore), indexes.map(i => i * 2));
      assert.ok(result.calculationRows.every(row => row.templateName === '首次名称'));
    }
    reads = 0;
    const empty = await read('calculation', undefined, { filters: { department: '未参与部门' } });
    assert.equal(reads, 0);
    assert.equal(empty.pagination.total, 0);
    assert.equal(empty.stats.calculationItemCount, members.length);
    assert.deepEqual(empty.calculationRows, []);
  } finally {
    records[0].calculation_context_snapshot = original;
    calculationGroups = null;
  }
});

test('有待评任务时仅按当前组织和所需模板查询支持不了解的题数', async () => {
  const pending = records.pop();
  activityPolicy = { id: 'quota', maxPercent: 15 };
  try {
    const view = await read('records');
    assert.equal(calls.catalog, 0);
    assert.equal(view.stats.completedMembers, members.length - 1);
    assert.equal(pendingQueries.length, 1);
    assert.match(pendingQueries[0].sql, /WHERE t\.org_id = \? AND t\.id IN \(\?\)/);
    assert.deepEqual(pendingQueries[0].args, [org, ['t']]);
    assert.equal(view.stats.unknownRatio.policies[0].scopeType, 'scorer_activity_total');
  } finally {
    records.push(pending);
    activityPolicy = null;
  }
});

test('部门进度保留按未评数量降序、同数按姓名排列的顺序', async () => {
  const missing = records.splice(-2);
  try {
    const result = await read('completion', undefined, { departmentName: '部门' });
    const rows = result.scorerCompletionRows;
    assert.equal(rows.length, members.length);
    assert.equal(rows[0].pendingCount, 2);
    assert.equal(rows[0].scorerKey, members.at(-1).id);
    assert.deepEqual(rows.slice(1).map(row => row.scorerName),
      members.slice(0, -1).map(row => row.name).sort((a, b) => a.localeCompare(b, 'zh-CN')));
  } finally {
    records.push(...missing);
  }
});

test('局部可见和答案缺失时只校验一次历史资料，明细只计可见且合法的答卷', async () => {
  const partial = await read('detail', rows => rows.slice(0, 1));
  assert.equal(calls.snapshots, records.length);
  assert.deepEqual(calls.answerIds, [records[0].id]);
  assert.equal(partial.stats.completedMembers, members.length);
  assert.equal(partial.stats.recordCount, 1);
  assert.equal(partial.detailRows.length, 1);
  assert.equal(partial.stats.unknownRatio.templates[0].unknownCount, 1);
  const missing = answers.pop();
  try {
    const incomplete = await read('detail');
    assert.equal(calls.snapshots, records.length);
    assert.equal(incomplete.skippedRecords.count, 1);
    assert.equal(incomplete.stats.completedMembers, members.length);
    assert.equal(incomplete.stats.recordCount, records.length - 1);
    assert.equal(incomplete.stats.unknownRatio.templates[0].unknownCount, records.length - 1);
  } finally {
    answers.push(missing);
  }
});

test('受限结果、完成度和计算分组共用整场任务核对，查询答案不越过选定范围', async () => {
  const select = rows => rows.filter((_, i) => i % 4);
  for (const view of ['records', 'detail', 'calculation', 'completion']) {
    const partial = await read(view, select);
    assert.equal(calls.snapshots, records.length, view);
    assert.deepEqual(calls.answerIds, select(records).map(row => row.id), view);
    assert.equal(partial.stats.recordCount, select(records).length, view);
    assert.equal(partial.stats.completedMembers, members.length, view);
  }
});

test('不要求全评的答卷仍逐份校验，列表不再准备整组生效判断', async () => {
  for (const view of ['detail', 'records', 'calculation', 'completion', 'scorerTargets']) {
    await read(view);
    assert.equal(calls.snapshots, records.length, view);
    assert.equal(calls.completionKeys, 0, view);
  }
});

test('展开一名评分人的任务，单独检查其当前任务范围', async () => {
  const result = await read('scorerTargets', undefined, { scorerKey: 'm7' });
  assert.equal(result.scorerName, members[7].name);
  assert.equal(result.scorerTargetRows.length, members.length);
  assert.ok(result.scorerTargetRows.every(row => row.recordId === 'm7-' + row.targetId));
  assert.deepEqual(calls.tasks, ['m7']);
});

test('个人任务只读该评分人的计分资料，全部失效时按整场可见答卷核实异常', async () => {
  const mine = records.filter(row => row.id.startsWith('m0-'));
  const ids = mine.map(row => row.id);
  const snapshots = mine.map(row => row.calculation_context_snapshot);
  const full = await read('scorerTargets');
  assert.deepEqual(await read('scorerTargets', undefined, {}, ids), full);
  assert.deepEqual(calls.readSizes, [16]);
  assert.equal(calls.snapshots, 16);
  try {
    for (const row of mine) row.calculation_context_snapshot = null;
    const previous = await read('scorerTargets');
    assert.deepEqual(await read('scorerTargets', undefined, {}, ids), previous);
    assert.deepEqual(calls.readSizes, [16, 256]);
    assert.ok(previous.scorerTargetRows.every(row => row.status !== 'submitted'));
  } finally {
    mine.forEach((row, i) => { row.calculation_context_snapshot = snapshots[i]; });
  }
});

test('导出按答卷先筛选再核对 5 万行上限，超限不展开题目，临界值允许下载', async () => {
  const handleExport = router.stack.find(layer => layer.route?.path === '/exportScoreResults').route.stack.at(-1).handle;
  const original = records.splice(0);
  const previousAnswers = answers.splice(0);
  const snapshot = JSON.parse(original[0].calculation_context_snapshot);
  const exportData = async filters => {
    calls = { readSizes: [], directory: 0, answers: 0, snapshots: 0, weights: 0, formatted: 0, exports: 0, sums: 0 };
    let response;
    await handleExport({
      body: { activityId, reportType: 'detail', filters },
      scoringAccess: { records: rows => rows }
    }, { json(body) { response = body; } });
    assert.equal(calls.directory, 0);
    assert.equal(calls.sums, 0);
    assert.equal(calls.snapshots, 5001);
    return response;
  };
  try {
    for (let i = 0; i <= 5000; i++) {
      const id = 'r' + i;
      snapshot.target.context.department = i === 5000 ? 'B' : 'A';
      records.push({ ...original[0], id, calculation_context_snapshot: JSON.stringify(snapshot) });
      for (const a of previousAnswers.slice(0, 10)) answers.push({ ...a, record_id: id });
    }
    const over = await exportData({});
    assert.deepEqual([over.status, over.rowCount, over.maxAllowed], ['too_large', 50010, 50000]);
    assert.deepEqual([calls.formatted, calls.exports, calls.weights], [0, 0, 0]);
    const exact = await exportData({ department: 'A' });
    assert.equal(exact.status, 'success', exact.message);
    assert.deepEqual([exact.fileContent, calls.formatted, calls.exports, calls.weights], ['50000', 5000, 1, 1]);
    const selected = await exportData({ department: 'B' });
    assert.deepEqual([selected.fileContent, calls.formatted, calls.exports], ['10', 1, 1]);
  } finally {
    records.splice(0, records.length, ...original);
    answers.splice(0, answers.length, ...previousAnswers);
  }
});
