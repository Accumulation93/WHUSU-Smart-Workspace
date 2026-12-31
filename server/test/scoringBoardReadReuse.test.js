'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const scope = require('../src/modules/scoring/utils/participantScope');
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');

// 按 40 个部门、每部门 19 人构造目录，含同人多任职、跨部门同名组和未分组人员。
const departments = Array.from({ length: 40 }, (_, d) => ({ id: 'd' + d, name: '部门' + d }));
const directory = departments.flatMap(({ id }) => Array.from({ length: 19 }, (_, i) => ({
  id: id + '-' + i, name: id + '-' + i, assignment_id: id + '-' + i, person_id: id + '-p' + (i === 1 ? 0 : i),
  department_id: id, identity_id: 'i' + i % 3, work_group_id: i === 18 ? '' : 'g' + Math.floor(i / 6),
  assignment_kind: i % 2 === 0 ? 'staff' : 'liaison'
})));
const activityId = 'activity';
const unrestricted = { departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null };
const participant = row => ({
  participantId: row.id, subjectKey: 'assignment:' + row.id, assignmentId: row.id, personId: row.person_id,
  context: { assignmentId: row.id, name: row.name, departmentId: row.department_id, identityCategoryId: row.identity_id }
});
const records = departments.map(({ id }, i) => {
  const from = directory[i * 19], to = directory[i * 19 + 2];
  const snapshot = canonicalizeCalculationSnapshot({
    version: 7, activityId, templateConfigSignature: id, scorer: participant(from), target: participant(to),
    rule: { id: 'r', scorerDepartmentId: id, scorerIdentityCategoryId: from.identity_id },
    clause: { id: 'c', scopeType: 'all_people', requiredTargets: [] },
    templates: [{ templateId: 't', weight: 1, questions: [{ id: 'q', questionIndex: 1,
      globalQuestionIndex: 1, minValue: 0, maxValue: 10, stepValue: 1, weight: 1 }] }]
  });
  return { id, template_config_signature: id, calculation_context_snapshot: snapshot };
});
const answers = records.map(r => ({ record_id: r.id, question_index: 1, score: 8 }));

function mock(path, exports) {
  const id = require.resolve('../src/' + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
mock('config/db', {});
mock('utils/orgContext', { getCurrentOrgId: async () => 'org' });
mock('core/models/department', { getAll: async () => departments });
mock('core/models/identity', { getAll: async () => [] });
mock('core/models/workGroup', { getAll: async () => [] });
const replace = (path, value) => mock('modules/scoring/' + path, value);
let criteria, checks;
replace('utils/participantScope', {
  ...scope,
  matchesTarget(clause, scorer, target) {
    if (clause.scopeType === 'criteria') checks++;
    return scope.matchesTarget(clause, scorer, target);
  }
});
replace('models/scoreActivity', { selectedForRequest: async () => ({ id: activityId, target_kind: 'person' }) });
replace('models/scoringTargets', { listTargets: async () => directory, isObject: () => false });
replace('models/scoreRecord', { getByActivity: async () => records });
replace('models/scoreAnswer', { getCalculationScores: async () => answers });
replace('models/rateRule', { getByActivity: async () => [{
  id: 'r', scorer_selection: 'criteria', scorer_criteria: unrestricted, allow_self_assessment: 0
}] });
replace('models/rateRuleClause', { getByRuleIds: async () => [{
  id: 'c', rule_id: 'r', scope_type: 'criteria', target_criteria: JSON.stringify(criteria)
}] });
replace('models/clauseTemplateConfig', { getByClauseIds: async () => [{ clause_id: 'c', template_id: 't', weight: 1 }] });
replace('utils/sharedCache', { versionedKey: async key => key + ':uncached:test' });
const router = require('../src/modules/scoring/routes/results');
const handle = router.stack.find(layer => layer.route?.path === '/getScoreResults').route.stack.at(-1).handle;
async function read() {
  checks = 0;
  let result;
  await handle({
    body: { activityId, dataType: 'completion' },
    scoringAccess: { records: rows => rows, task: () => true, target: () => true }
  }, { json(body) { result = body; } });
  assert.equal(result.status, 'success', result.message);
  assert.equal(result.stats.recordCount, records.length);
  return result;
}

test('完成看板复用组织目录分组，人数、应评、已评和待评均与全量匹配相同', async () => {
  for (const [filter, maxChecks] of [
    [{ departmentIds: 'same' }, 760 * 19],
    [{ workGroupIds: 'same' }, 760 * 6],
    [{ departmentIds: 'same', workGroupIds: ['g0'], identityIds: ['i0', 'i2'], natureIds: 'same' }, 760 * 6],
    [{ departmentIds: ['d0'], workGroupIds: 'same' }, 760 * 6],
    [{ departmentIds: ['d1'], identityIds: 'same' }, 760 * 19],
    [{ departmentIds: ['d0', 'd1'], workGroupIds: ['g0'], natureIds: 'same' }, 760 * 38]
  ]) {
    criteria = { ...unrestricted, ...filter };
    const expected = new Map();
    for (const scorer of directory) {
      const targets = directory.filter(target => target.person_id !== scorer.person_id
        && scope.matchesCriteria(criteria, target, scorer));
      if (!targets.length) continue;
      const submitted = Number(scorer.id === scorer.department_id + '-0'
        && targets.some(row => row.id === scorer.department_id + '-2'));
      expected.set(scorer.id, [targets.length, submitted, targets.length - submitted]);
    }
    const page = await read();
    assert.deepEqual(new Map(page.scorerCompletionRows.map(row =>
      [row.scorerKey, [row.expectedCount, row.submittedCount, row.pendingCount]])), expected);
    assert.equal(page.completionBoards.departments.reduce((sum, row) => sum + row.memberCount, 0), expected.size);
    assert(checks > 0 && checks <= maxChecks, JSON.stringify({ filter, checks, maxChecks }));
  }
});
