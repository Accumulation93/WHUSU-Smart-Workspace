'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test, beforeEach, after } = require('node:test');
const identityCrypto = require('../src/core/services/identityCrypto');
const { buildRows, parseRows } = require('../src/modules/scoring/utils/objectiveScoreTable');
const copy = require('../src/locales/zh-CN/objectiveScoring');

const previousSecret = process.env.AUTH_IDENTITY_SECRET;
process.env.AUTH_IDENTITY_SECRET = randomBytes(48).toString('hex');
after(() => {
  if (previousSecret === undefined) delete process.env.AUTH_IDENTITY_SECRET;
  else process.env.AUTH_IDENTITY_SECRET = previousSecret;
});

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
let activity, item, canManage, scores, extraItems, extraObjects;
beforeEach(() => {
  extraItems = [];
  extraObjects = [];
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
    if (sql.includes('FROM result_publications')) return [[]];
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
    if (sql.includes('FROM score_objective_items')) return [[item, ...extraItems]];
    if (sql.includes('FROM membership_assignments')) return [members];
    if (sql.includes('FROM assignment_natures')) return [[{ id: 'staff', name: 'Staff' }]];
    if (sql.includes('FROM admin_grants')) return [[{ id: 'manager', name: 'Manager' }]];
    if (sql.includes('FROM score_objective_values')) return [scores];
    if (sql.includes('FROM score_question_templates')) return [[{ source_id: 'template', source_name: 'Template',
      question: 'Question', min_value: 0, start_value: 0, max_value: 100, step_value: 1 }]];
    if (sql.includes('FROM score_activity_objects')) return [[{ id: 'obj', name: 'Object', group_name: 'Group', source_type: 'custom' }, ...extraObjects]];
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
  const questions = (await listing()).items[0].questions;
  const table = buildRows(response.targets, copy, questions);
  assert.match(target.matchCode, /^R[0-9A-F]{16}$/);
  assert.deepEqual(table, [
    [copy.memberName, copy.department, copy.workGroup, copy.identity, copy.workNature, copy.description, copy.matchCode, 'Question'],
    ['Name-target', 'Department', 'Group', 'Identity', 'Staff', '', target.matchCode, '']
  ]);
  table[1][7] = '0';
  assert.deepEqual(parseRows(table, copy, questions, response.targets).rows,
    [{ targetId: 'target', matchCode: target.matchCode, answers: [0], score: 0, rowNumber: 2 }]);
  assert.equal(members[2].student_id, 'PRIVATE-SID-target');
  const raw = await model.options({ organizationId: org }, query);
  assert.doesNotMatch(JSON.stringify(raw), /student_?id|PRIVATE-|person_id|organization_id/i);
});

test('人员表不泄露内部信息，缺姓名或核对码时不回退到内部编号或拼接标签', async () => {
  const [target] = (await options()).targets;
  const privateRow = { ...target, id: 'PRIVATE-ID', assignmentId: 'PRIVATE-ASSIGNMENT',
    personId: 'PRIVATE-PERSON', studentId: 'PRIVATE-STUDENT', label: 'PRIVATE-LABEL', assignmentLabel: 'PRIVATE-ROLE' };
  const table = buildRows([privateRow], copy);
  assert.deepEqual(table[1], ['Name-target', 'Department', 'Group', 'Identity', 'Staff', '', target.matchCode, '']);
  assert.doesNotMatch(JSON.stringify(table), /PRIVATE-|T-|student_?id|对象|编号/i);
  assert.throws(() => buildRows([{ ...privateRow, name: ' ' }], copy), { message: copy.missingName });
  assert.throws(() => buildRows([{ ...privateRow, matchCode: '' }], copy), { message: copy.missingMatchCode });
  const legacy = [['对象编号', '对象说明', copy.score], ['T-target', target.label, '12']];
  assert.deepEqual(parseRows(legacy, copy, [], [target]), { rows: [], error: copy.invalidTable });
});

test('同名同岗仍能按核对码匹配，资料不符、重复或歧义时不保留前面的行', async () => {
  const [first] = (await options()).targets;
  const second = { ...first, id: 'second', assignmentId: 'second', matchCode: 'R1122334455667788' };
  const table = buildRows([first, second], copy);
  table[1][7] = '11';
  table[2][7] = '22';
  const parsed = parseRows(table, copy, [], [second, first]);
  assert.deepEqual(parsed.rows, [
    { targetId: first.id, matchCode: first.matchCode, score: 11, rowNumber: 2 },
    { targetId: second.id, matchCode: second.matchCode, score: 22, rowNumber: 3 }
  ]);
  for (const key of ['name', 'department', 'workGroup', 'identity', 'assignmentNatureLabel', 'description']) {
    assert.deepEqual(parseRows(table, copy, [], [first, { ...second, [key]: 'Other' }]),
      { rows: [], error: copy.outOfScope(3) });
  }
  const third = { ...second, id: 'third', assignmentId: 'third' };
  assert.deepEqual(parseRows(table, copy, [], [first, second, third]), { rows: [], error: copy.ambiguousRow(3) });
  assert.deepEqual(parseRows(table, copy, [], [first]), { rows: [], error: copy.outOfScope(3) });
  assert.deepEqual(parseRows([table[0], table[1], table[1]], copy, [], [first, second]),
    { rows: [], error: copy.duplicateRow(3) });
  table[2][7] = '';
  assert.deepEqual(parseRows(table, copy, [], [first, second, third]).rows, [parsed.rows[0]]);
});

test('核对码不依赖学号，岗位换人时预览与确认均拒绝旧表，旧客户端无核对码仍可预览', async () => {
  const [target] = (await options()).targets;
  const submit = (row, confirm = false) => invoke('importObjectiveScores', {
    ...query, revision: item.revision, confirm, rows: [row]
  });
  const legacy = { targetId: target.id, answers: [4] };
  const current = { ...legacy, matchCode: target.matchCode };
  assert.equal((await submit(legacy)).status, 'success');
  assert.equal((await submit(current)).status, 'success');
  const original = members[2];
  try {
    members[2] = { ...original, student_id: 'different' };
    assert.equal((await options()).targets[0].matchCode, target.matchCode);
    members[2] = { ...original, person_id: 'replacement' };
    assert.notEqual((await options()).targets[0].matchCode, target.matchCode);
    for (const confirm of [false, true]) assert.equal((await submit(current, confirm)).reason, 'changed');
    members[2] = { ...original, person_id: '' };
    assert.equal((await options()).reason, 'changed');
  } finally { members[2] = original; }
});

test('不同岗位生成相同核对码时拒绝返回名单', async t => {
  standalone();
  item.target_ids = ['target', 'outside'];
  t.mock.method(identityCrypto, 'hmac', () => 'a'.repeat(64));
  assert.equal((await options()).reason, 'changed');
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
  const [first] = response.targets;
  const second = { ...first, id: 'second', objectId: 'second', groupName: 'Other', matchCode: 'R1234567890ABCDEF',
    sourceType: 'hr.departments', description: 'Detail' };
  const entries = [first, second];
  const table = buildRows(entries, copy, [], 'object');
  assert.deepEqual(table, [
    [copy.entryName, copy.entryType, copy.groupName, copy.description, copy.matchCode, copy.score],
    ['Object', copy.customEntry, 'Group', '', first.matchCode, ''],
    ['Object', copy.sourceTypes['hr.departments'], 'Other', 'Detail', second.matchCode, '']
  ]);
  table[2][5] = '1';
  assert.deepEqual(parseRows(table, copy, [], entries, 'object').rows,
    [{ targetId: 'second', matchCode: second.matchCode, score: 1, rowNumber: 3 }]);
  assert.deepEqual(parseRows(table, copy, [], [first], 'object'), { rows: [], error: copy.outOfScope(3) });
  assert.deepEqual(parseRows(table, copy, [], entries, 'assignment'), { rows: [], error: copy.invalidTable });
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

test('同名客观任务仅按当前可见全体成员区分，不泄露未获授权名单或内部编号', async () => {
  const other = members[3];
  const initial = { ...other };
  const sibling = { ...item, id: 'second', entry_config: { ...item.entry_config,
    clause: { scopeType: 'assignments', targetAssignmentIds: [other.id] } } };
  const hidden = { ...sibling, id: 'hidden', entry_config: { ...sibling.entry_config,
    scorer: { scorerSelection: 'assignments', scorerAssignmentIds: ['other-role'] } } };
  extraItems.push(hidden);
  assert.equal((await listing()).items[0].scopeLabel, undefined);
  extraItems.push(sibling);
  try {
    Object.assign(other, { identity_id: 'second-type', identity: 'Student', department: 'Other' });
    const named = (await listing()).items;
    assert.deepEqual(named.map(row => [row.name, row.scopeField, row.scopeLabel]),
      [['Template', 'identity', 'Identity'], ['Template', 'identity', 'Student']]);
    assert.doesNotMatch(JSON.stringify(named), /student_?id|PRIVATE-|second-type|hidden/i);
    other.identity = initial.identity;
    assert.deepEqual((await listing()).items.map(row => row.scopeLabel), ['Department', 'Other']);
    Object.assign(other, { department: initial.department, work_group_id: 'second-group', work_group: 'Group B' });
    assert.deepEqual((await listing()).items.map(row => row.scopeLabel), ['Group', 'Group B']);
    sibling.entry_config.clause.targetAssignmentIds = ['target', other.id];
    assert.deepEqual((await listing()).items.map(row => row.scopeLabel), [copy.listNumber(1), copy.listNumber(2)]);
  } finally {
    Object.assign(other, initial);
  }
});

test('同名对象录入任务以可见的对象组区分', async () => {
  activity.target_kind = 'object';
  item.entry_config.clause = { scopeType: 'object_groups', groupNames: ['Group'] };
  extraObjects.push({ id: 'obj2', name: 'Other', group_name: 'North', source_type: 'custom' });
  extraItems.push({ ...item, id: 'second', entry_config: { ...item.entry_config,
    clause: { scopeType: 'object_groups', groupNames: ['North'] } } });
  assert.deepEqual((await listing()).items.map(row => [row.scopeLabel, row.targetIds]),
    [['Group', ['obj']], ['North', ['obj2']]]);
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
