'use strict';

const assert = require('node:assert/strict');
const { test, beforeEach } = require('node:test');
const { buildRows } = require('../src/modules/scoring/utils/objectiveScoreTable');
const copy = require('../src/locales/zh-CN/objectiveScoring');

const org = 'test-org';
const activityId = 'test-activity';
const actor = { active: true, organizationId: org, assignment: { id: 'scorer' } };
function member(id, extra = {}) {
  return {
    id, assignment_id: id, person_id: 'person-' + id, name: 'Name-' + id, assignment_kind: 'staff',
    identity_id: 'i', identity: 'Identity', department_id: 'd', department: 'Department',
    work_group_id: 'g', work_group: 'Group', organization_id: org,
    student_id: 'PRIVATE-SID-' + id, membership_id: 'PRIVATE-MEM-' + id, legacy_hr_id: 'PRIVATE-HR-' + id,
    ...extra
  };
}
const members = [
  member('scorer'), member('other-role', { person_id: 'person-scorer' }),
  member('target'), member('outside', { department_id: 'different' })
];
const operators = [{ kind: 'assignment', id: 'scorer' }, { kind: 'admin', id: 'manager' }, { kind: 'assignment', id: 'inactive' }];
let activity, item, canManage, scores;
beforeEach(() => {
  activity = { id: activityId, org_id: org, name: 'Activity', target_kind: 'person' };
  item = { id: 'item', activity_id: activityId, rule_id: 'derived', revision: 2, weight: 1, importer_kind: 'rule',
    entry_config: { templateId: 'template', scorer: { scorerSelection: 'assignments', scorerAssignmentIds: ['scorer'] },
      clause: { scopeType: 'same_work_group_all' } } };
  scores = [{ item_id: item.id, target_id: 'target', score: 0, answers_json: '[0]' }];
  canManage = false;
});
function stub(name, exports) {
  const id = require.resolve('../src/' + name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
const db = {
  withTransaction(fn) { return fn(this); },
  async query(sql, args) {
    assert.match(sql, /^\s*SELECT/);
    assert.match(sql, /org_id\s*=\s*\?/);
    const orgIndex = sql.split(/org_id\s*=\s*\?/, 1)[0].split('?').length - 1;
    assert.equal(args[orgIndex], org);
    if (sql.includes('FROM score_activities')) return [args.includes(activityId) ? [activity] : []];
    if (sql.includes('FROM rate_target_rules rule_row') || sql.includes('FROM score_records')) return [[]];
    if (sql.includes('FROM score_objective_items i')) {
      const common = { visibility_json: activity.visibility_json, target_kind: activity.target_kind };
      return [[
        { ...common, id: 'base', scope_type: 'selected', target_ids: ['target'], weight: 1, scores: { target: 40 } },
        { ...common, ...item, scores: Object.fromEntries(scores.map(row => [row.target_id, row.score])) }
      ]];
    }
    if (sql.includes('FROM scoring_publication_materializations')) return [[{ payload: {
      scores: [['target', { finalScore: 40, hasFinalScore: true }]], historicalTargets: [], diagnostics: {}
    } }]];
    if (sql.includes('FROM score_objective_items')) return [[item]];
    if (sql.includes('FROM membership_assignments')) return [members];
    if (sql.includes('FROM assignment_natures')) return [[{ id: 'staff', name: 'Staff' }]];
    if (sql.includes('FROM admin_grants')) return [[{ id: 'manager', name: 'Manager' }]];
    if (sql.includes('FROM score_objective_values')) return [scores];
    if (sql.includes('FROM score_question_templates')) return [[{ source_id: 'template', source_name: 'Template',
      question: 'Question', min_value: 0, start_value: 0, max_value: 100, step_value: 1 }]];
    if (sql.includes('FROM score_activity_objects')) return [[{ id: 'obj', name: 'Object', group_name: 'Group', source_type: 'custom' }]];
    throw new Error(sql);
  }
};
stub('config/db', db);
stub('utils/logger', { logger: { debug() {}, info() {}, warn() {} } });
stub('core/models/cacheVersions', { ensureReady: async () => true });
stub('modules/scoring/utils/pubCache', { open: async () => ({ key: 'test' }), get: async () => null, set: async () => {} });
stub('core/services/authorizationSession', { async createAuthorizationSession(connection, reference) {
  assert.equal(reference.organizationId, org);
  return { actor, mode: 'enforced', check: () => ({ allowed: canManage }) };
} });
const router = require('../src/modules/scoring/routes/objectiveScores');
const model = require('../src/modules/scoring/models/objectiveScores');
const query = { activityId, itemId: 'item' };
async function invoke(route, body = query) {
  const layer = router.stack.find(row => row.route.path === '/' + route);
  const req = { body, authSession: { id: 'session' }, authAccount: { id: 'account', personId: 'person-scorer' },
    authContext: { role: 'user', contextId: 'ctx', personId: 'person-scorer', organizationId: org } };
  const res = { status() { return this; }, json(value) { return value; } };
  return layer.route.stack[0].handle(req, res);
}
const options = () => invoke('getObjectiveScoreOptions');
const listing = () => invoke('listObjectiveScoreItems');
function standalone() {
  item = { ...item, rule_id: null, name: 'Item', scope_type: 'selected', target_ids: ['target'],
    importer_kind: 'assignment', importer_id: 'scorer', entry_config: { importers: operators } };
}

test('派生规则只返回有权录入的岗位，含零分、答案和旧表格所需的标签', async () => {
  const response = await options();
  assert.equal(response.status, 'success');
  assert.deepEqual(response.targets.map(row => row.id), ['target']);
  const target = response.targets[0];
  assert.doesNotMatch(JSON.stringify(response), /student_?id|PRIVATE-|person_id|organization_id/i);
  assert.deepEqual([response.members, response.admins, response.templates], [[], [], []]);
  assert.deepEqual([target.name, target.assignmentId, target.assignmentNatureLabel, target.workGroup, target.identity],
    ['Name-target', 'target', 'Staff', 'Group', 'Identity']);
  assert.equal(target.score, 0);
  assert.deepEqual(target.answers, [0]);
  assert(target.label.includes(target.name));
  assert.equal(buildRows(response.targets, copy)[1][1], target.label);
  assert.equal(members[2].student_id, 'PRIVATE-SID-target');
  const raw = await model.options({ organizationId: org }, query);
  assert.doesNotMatch(JSON.stringify(raw), /student_?id|PRIVATE-|person_id|organization_id/i);
});

test('管理者只收到有效录入人的显示字段，保留旧版标签与不可用记录', async () => {
  standalone();
  canManage = true;
  const response = await listing();
  assert.equal(response.status, 'success');
  const [job, admin, missing] = response.items[0].importers;
  assert.deepEqual(job, { ...operators[0], name: 'Name-scorer', identity: 'Identity', department: 'Department',
    workGroup: 'Group', assignmentNatureLabel: 'Staff', label: 'Name-scorer · Identity · Department · Group · Staff' });
  assert.deepEqual(admin, { ...operators[1], name: 'Manager', label: 'Manager' });
  assert.deepEqual(missing, { ...operators[2], label: '' });
  assert.equal(response.items[0].importerLabel, job.label);
});

test('普通录入人的录入人列表保留原有三个字段，旧版独立任务继续可用', async () => {
  standalone();
  const response = await listing();
  assert.equal(response.status, 'success');
  for (const row of response.items[0].importers) assert.deepEqual(Object.keys(row).sort(), ['id', 'kind', 'label']);
  item.entry_config = null;
  const targets = await options();
  assert.equal(targets.status, 'success');
  assert.deepEqual(targets.targets.map(row => row.id), ['target']);
  assert.doesNotMatch(JSON.stringify(targets), /student_?id|PRIVATE-/i);
});

test('对象录入只返回对象，跨组织活动和隐藏活动拒绝读取', async () => {
  activity.target_kind = 'object';
  item.entry_config.clause = { scopeType: 'all_objects' };
  const response = await options();
  assert.equal(response.status, 'success');
  assert.deepEqual(response.targets.map(row => [row.id, row.label]), [['obj', 'Object · Group']]);
  assert.equal((await invoke('getObjectiveScoreOptions', { ...query, activityId: 'foreign' })).status, 'forbidden');
  activity.visibility_json = { mode: 'specified', assignmentIds: [] };
  assert.equal((await options()).status, 'forbidden');
});

test('按岗位身份限定的派生任务，目录与录入候选范围一致，其他身份不可见', async () => {
  item.entry_config.scorer = { scorerSelection: 'conditions', scorerDepartmentId: 'd', scorerIdentityId: 'i' };
  item.entry_config.clause = { scopeType: 'same_department_identity', targetIdentityId: 'i' };
  const response = await listing();
  assert.equal(response.status, 'success');
  assert.deepEqual((await options()).targets.map(row => row.id), ['target']);
  assert.deepEqual(response.items.map(row => row.targetIds), [['target']]);
  item.entry_config.scorer.scorerIdentityId = 'missing';
  assert.deepEqual((await listing()).items, []);
  assert.equal((await options()).status, 'forbidden');
});

test('评分标准响应删除嵌套学号，源数据保持不变', async () => {
  scores[0].answers_json = [{ studentIdHash: 'PRIVATE-HASH', score: 0 }];
  const response = await options();
  assert.equal(response.status, 'success');
  assert.deepEqual(response.targets[0].answers, [{ score: 0 }]);
  assert.equal(scores[0].answers_json[0].studentIdHash, 'PRIVATE-HASH');
});

test('派生任务要求同一岗位同时满足身份、性质、部门和职能组，不能借用其他岗位', async () => {
  const dimensions = { identityCategoryIds: ['i'], natureIds: ['staff'], departmentIds: ['d'], workGroupIds: ['g'] };
  activity.visibility_json = { mode: 'specified', assignmentIds: [], conditionGroups: [dimensions] };
  assert.deepEqual((await listing()).items.map(row => row.targetIds), [['target']]);
  assert.deepEqual((await options()).targets.map(row => row.id), ['target']);
  for (const key of Object.keys(dimensions)) {
    activity.visibility_json.conditionGroups = [{ ...dimensions, [key]: ['unmatched'] }];
    assert.deepEqual((await listing()).items, []);
    assert.equal((await options()).status, 'forbidden');
  }
  item.entry_config.scorer.scorerAssignmentIds = ['scorer', 'other-role'];
  const alternate = members[1];
  try {
    alternate.identity_id = 'alternate';
    activity.visibility_json.conditionGroups = [{ ...dimensions, identityCategoryIds: ['alternate'] }];
    assert.deepEqual((await listing()).items, []);
    assert.equal((await options()).status, 'forbidden');
  } finally { alternate.identity_id = 'i'; }
});

test('身份限制对录入、实时计分、按需计算和公示重建一致，已有公示命中时沿用原值', async () => {
  const summary = require('../src/modules/scoring/services/publicationSummary');
  const { computeValidScoreMap } = require('../src/modules/scoring/utils/scoreCalc');
  activity.visibility_json = { mode: 'specified', assignmentIds: [], conditionGroups: [{ identityCategoryIds: ['i'] }] };
  item.weight = 0.5;
  for (const [input, total] of [[60, 70], [0, 40], [null, null]]) {
    scores = input === null ? [] : [{ ...scores[0], score: input, answers_json: [input] }];
    const before = JSON.stringify([activity, item, members, scores]);
    const selected = await options();
    assert.equal(selected.status, 'success');
    assert.equal(selected.targets[0].score, input);
    const live = (await computeValidScoreMap(activityId, org, { connection: db })).finalScoreMap.get('target');
    assert.equal(live.expectedComponentCount, 2);
    assert.equal(live.missingComponentCount, Number(input === null));
    assert.equal(live.expectedWeightTotal, 1.5);
    assert.equal(live.finalScore, total);
    assert.equal(live.hasFinalScore, total !== null);
    assert.equal((await summary.readPrepared(activityId, org)).finalScoreMap.get('target').finalScore, 40);
    const onDemand = (await summary.calculateOnDemand(activityId, org)).finalScoreMap.get('target');
    const rebuilt = new Map((await summary.calculate(db, activityId, org)).scores).get('target');
    assert.deepEqual(onDemand, { finalScore: total, hasFinalScore: total !== null });
    assert.deepEqual(rebuilt, onDemand);
    assert.equal(JSON.stringify([activity, item, members, scores]), before);
  }
});

test('无符合身份的录入人时，历史分数不计入派生项，独立项保持原值', async () => {
  const summary = require('../src/modules/scoring/services/publicationSummary');
  activity.visibility_json = { mode: 'specified', assignmentIds: [], conditionGroups: [{ identityCategoryIds: ['other'] }] };
  scores[0].score = 60;
  assert.equal((await options()).status, 'forbidden');
  const rebuilt = new Map((await summary.calculate(db, activityId, org)).scores);
  assert.deepEqual(rebuilt.get('target'), { finalScore: 40, hasFinalScore: true });
});
