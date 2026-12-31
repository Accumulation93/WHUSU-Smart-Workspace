'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { groupRowsBy } = require('../src/modules/scoring/utils/groupRows');

function replace(path, exports) {
  const id = require.resolve('../src/' + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
let item;
const pool = { withTransaction: async run => run(pool) };
replace('config/db', pool);
replace('utils/orgContext', { getCurrentOrgId: async () => 'org' });
replace('core/services/adminRequestContext', { resolveRequestAdmin: async req => req.admin });
replace('core/models/authorizationBusinessRoute', {
  async requireLegacyWrite(connection, orgId) {
    assert.equal(connection, pool);
    assert.equal(orgId, 'org');
  }
});
replace('modules/scoring/models/scoreActivity', { getAll: async () => [item] });
replace('modules/scoring/models/scoreActivityAuthorization', { legacySelected: async () => item });
const router = require('../src/modules/scoring/routes/activities');
const participants = require('../src/modules/scoring/services/participants');
const designations = require('../src/modules/scoring/services/publicationAssignments');
const { buildUnknownRatioSummary } = require('../src/modules/scoring/utils/scoreCalc');

async function read(path) {
  const handler = router.stack.find(layer => layer.route?.path === path).route.stack.at(-1).handle;
  let result;
  await handler({ admin: { id: 'admin' } }, { json(value) { result = value; } });
  assert.equal(result.status, 'success');
  return result;
}

test('旧版活动列表及当前活动都保留本地日期、日期字符串和空值语义', async () => {
  for (const [start, end, expected] of [
    [new Date(2024, 1, 29, 0, 1), new Date(2025, 11, 31, 23, 59), ['2024-02-29', '2025-12-31']],
    ['2026-07-01', '2026-07-02T23:59:00-09:00', ['2026-07-01', '2026-07-02']],
    [null, '', ['', '']],
    ['2025-02-29', '2026-10-01 01:00:00', ['2025-02-29', '2026-10-01']]
  ]) {
    item = { id: 'a', start_date: start, end_date: end, is_current: 1 };
    const list = await read('/listScoreActivities');
    const current = await read('/getCurrentScoreActivity');
    assert.equal(list.currentActivityId, 'a');
    for (const row of [list.list[0], current.activity]) assert.deepEqual([row.startDate, row.endDate], expected);
  }
});

test('评优和评分沿用同一套历史任职判断，指定记录优先使用显式任职，快照只读取一次', () => {
  assert.equal(participants.parseContextSnapshot, designations.parseContextSnapshot);
  const snapshot = { name: '甲', assignmentId: 'old', department: '旧部门' };
  assert.equal(participants.parseContextSnapshot(snapshot), snapshot);
  for (const input of [null, '', '{', 'null', '{}', '{"name":"甲"}', JSON.stringify(snapshot)]) {
    const person = participants.resolveHistoricalParticipant({ target_context_snapshot: input }, 'target', []);
    const presentation = designations.buildDesignationPresentation({ target_context_snapshot: input });
    const missing = input !== JSON.stringify(snapshot);
    assert.equal(person.historicalAssignmentUnavailable, missing);
    assert.equal(presentation.historicalAssignmentUnavailable, missing);
    assert.equal(person.department, missing ? '' : '旧部门');
    assert.equal(presentation.department, person.department);
  }
  let reads = 0;
  const assigned = { target_assignment_id: 'direct', get target_context_snapshot() { reads++; return JSON.stringify(snapshot); } };
  assert.equal(designations.buildDesignationPresentation(assigned).targetAssignmentId, 'direct');
  assert.equal(reads, 1);
  assert.equal(designations.resolveDesignationAssignmentId({ target_context_snapshot: snapshot }), 'old');
});

test('规则、条款和额度分组保留原键类型、重复项和行序，排序不影响原数组', () => {
  for (const field of ['rule_id', 'clause_id', 'ruleId']) {
    const rows = [1, '1', 1, null, undefined, ''].map((key, i) => ({ [field]: key, i }));
    const groups = groupRowsBy(rows, field);
    assert.deepEqual([...groups.keys()], [1, '1', null, undefined, '']);
    assert.deepEqual(groups.get(1), [rows[0], rows[2]]);
    assert.equal(groups.get('1')[0], rows[1]);
    groups.get(1).reverse();
    assert.equal(rows[0].i, 0);
    assert.equal(groupRowsBy([], field).size, 0);
  }
});

test('不了解统计只展示要求按评分人分类的模板，局部授权时隐藏累计限制', () => {
  const groups = ['scorer_category', 'scorer_total', 'all_scorers', 'record'].map(scopeType => ({
    templateId: scopeType, unknownRatioRules: [{ scopeType, maxPercent: 15 }],
    unknownScorerCategoryKey: 'department::identity', recordCount: 1, unknownCount: 1, unknownEligibleCount: 10
  }));
  for (const restricted of [false, true]) {
    const summary = buildUnknownRatioSummary(groups, new Map(), restricted);
    assert.equal(summary.templates.length, 4);
    assert.deepEqual(summary.scorerCategories.map(row => row.templateId),
      restricted ? ['scorer_category'] : ['scorer_category', 'scorer_total']);
    assert(summary.scorerCategories.every(row => row.unknownPercent === 10));
  }
});
