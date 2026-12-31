'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const activityId = 'activity';
const orgId = 'org';
const rule = { id: 'rule', scorer_department_id: 'dept', scorer_identity_id: 'identity',
  allow_self_assessment: 0, is_active: 1 };
const clause = { id: 'clause', rule_id: rule.id, scope_type: 'same_department_all' };
const active = { clause_id: clause.id, template_id: 'known', weight: '0.75', sort_order: 1 };
const members = Array.from({ length: 17 }, (_, i) => ({
  id: 'a' + i, assignment_id: 'a' + i, person_id: 'p' + i, name: '成员' + i,
  department_id: 'dept', identity_id: 'identity'
}));
const weightQueries = [];
const db = require.resolve('../src/config/db');
require.cache[db] = { loaded: true, exports: {
  async query(sql, args) {
    if (sql.includes('FROM clause_template_configs')) {
      assert.deepEqual(args, [clause.id, orgId]);
      return [[active]];
    }
    assert.deepEqual(args, [activityId, orgId]);
    assert.match(sql, /rule_row\.activity_id = \? AND rule_row\.org_id = \? AND rule_row\.is_active = 1/);
    const columns = sql.split('FROM rate_target_rules')[0].trim().slice(7).split(',').map(field => field.trim());
    weightQueries.push(columns);
    const row = { ...rule, ...clause, ...active };
    return [[Object.fromEntries(columns.map(column => {
      const key = column.split(/[. ]/).at(-1);
      return [key, row[key]];
    }))]];
  }
} };
require('../src/utils/orgContext').getCurrentOrgId = async () => orgId;
require('../src/core/models/department').getAll = async () => [{ id: 'dept', name: '部门' }];
require('../src/core/models/identity').getAll = async () => [{ id: 'identity', name: '成员' }];
require('../src/core/models/workGroup').getAll = async () => [];
const scoring = '../src/modules/scoring/';
require(scoring + 'utils/sharedCache').versionedKey = async key => key;
require(scoring + 'models/scoreActivity').selectedForRequest = async () => ({ id: activityId, target_kind: 'person' });
require(scoring + 'models/scoringTargets').listTargets = async () => members;
require(scoring + 'models/rateRule').getByActivity = async () => [rule];
require(scoring + 'models/rateRuleClause').getByRuleIds = async () => [clause];
const { canonicalizeCalculationSnapshot } = require(scoring + 'utils/calculationSnapshotSchema');
const participant = member => ({
  participantId: member.id, assignmentId: member.id, personId: member.person_id, subjectKey: 'assignment:' + member.id,
  context: { assignmentId: member.id, name: member.name, departmentId: 'dept', identityCategoryId: 'identity' }
});
const snapshot = canonicalizeCalculationSnapshot({
  version: 7, activityId, participantGranularity: 'assignment', templateConfigSignature: 'config',
  scorer: participant(members[1]), target: participant(members[0]),
  rule: { id: rule.id, scorerDepartmentId: 'dept', scorerIdentityCategoryId: 'identity', allowSelfAssessment: false },
  clause: { id: clause.id, scopeType: clause.scope_type, requiredTargets: [] },
  templates: ['known', 'former'].map((templateId, i) => ({
    templateId, templateName: templateId, sortOrder: i + 1, weight: 0.5, questions: [
      { id: 'q' + i, questionIndex: 1, globalQuestionIndex: i + 1, minValue: 0, maxValue: 10, stepValue: 1, weight: 1 }
    ]
  }))
});
const record = { id: 'record', activity_id: activityId, template_config_signature: 'config',
  calculation_context_snapshot: JSON.stringify(snapshot) };
const model = require(scoring + 'models/scoreRecord');
model.getById = async () => record;
model.getByTarget = async () => [record];
require(scoring + 'models/scoreAnswer').getByRecordId = async () => [8, 6].map((score, i) => ({
  record_id: record.id, question_index: i + 1, score, is_unknown: 0
}));
const directory = require(scoring + 'utils/taskDirectory');
const compare = directory.comparePendingScorers;
let comparisons = 0;
directory.comparePendingScorers = (a, b) => { comparisons++; return compare(a, b); };
const router = require(scoring + 'routes/results');
const handle = router.stack.find(layer => layer.route?.path === '/getScoreResults').route.stack.at(-1).handle;
async function read(input, scoringAccess) {
  let result;
  await handle({ body: { activityId, ...input }, scoringAccess }, { json(body) { result = body; } });
  assert.equal(result.status, 'success', result.message);
  return result;
}

test('单份明细仅读三列权重，启用模板用现行值，已停用模板保留原值', async () => {
  const { recordDetail } = await read({ dataType: 'recordDetail', recordId: record.id }, { record: id => id === record.id });
  assert.deepEqual(recordDetail.templates.map(t => [t.templateId, t.weight, t.score, t.weightedScore]),
    [['known', 0.75, 8, 6], ['former', 0.5, 6, 3]]);
  assert.deepEqual(weightQueries, [['rule_row.id AS rule_id', 'config_row.template_id', 'config_row.weight']]);
  const weights = await require(scoring + 'models/clauseTemplateConfig')
    .getActiveWeightMapByActivity(activityId, orgId, undefined, false);
  assert.equal(weights.get('rule::known'), 0.75);
  assert.equal(weights.planRows[0].scopeType, clause.scope_type);
  assert.deepEqual(weights.objectiveItems, []);
});

test('单人名单保留待评授权和展示顺序，省去评分人进度表排序', async () => {
  const tasks = [];
  const { stats, targetRecordRows } = await read({ dataType: 'targetRecords', targetId: members[0].id }, {
    target: row => row.id === members[0].id, records: rows => rows,
    task(row) { tasks.push(row.id); return true; }
  });
  assert.deepEqual(tasks, members.slice(2).map(item => item.id));
  assert.deepEqual(stats, { recordCount: 1, expectedScorerCount: 16, pendingScorerCount: 15 });
  assert.equal(targetRecordRows.at(-1).recordId, record.id);
  assert.deepEqual(targetRecordRows.slice(0, -1).map(row => row.scorerName),
    members.slice(2).map(item => item.name).sort((a, b) => a.localeCompare(b, 'zh-CN')));
  assert.equal(comparisons, 0);
});
