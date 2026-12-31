'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const db = require.resolve('../src/config/db');
require.cache[db] = { id: db, filename: db, loaded: true, exports: {
  query() { assert.fail('只使用内存样本'); }
} };
const questions = require('../src/modules/scoring/models/scoreQuestion');
const { loadActivityEligiblePlan } = require('../src/modules/scoring/services/activityUnknownBudget');
const { countPendingQuestions } = require('../src/modules/scoring/utils/unknownRatioActivity');

test('未交额度只展开正在统计的评分人，同一目标多条规则冲突时不增加题数', async t => {
  const templates = [{ templateId: 'a' }, { templateId: 'b' }];
  const pairs = Array.from({ length: 760 }, (_, i) => ({
    scorerAssignmentId: 'job-' + i, ruleId: 'peer', templateConfigs: templates
  }));
  pairs.push({ scorerAssignmentId: 'job-4', ruleId: 'second', templateConfigs: templates });
  const reads = t.mock.method(questions, 'countEligibleByTemplate', async (org, ids) => {
    assert.equal(org, 'org');
    assert.deepEqual(ids, ['a', 'b']);
    return new Map([['a', 2], ['b', 3]]);
  });
  const expanded = [];
  function* pendingTargets(scope) {
    expanded.push(scope.scorerAssignmentId);
    if (scope.ruleId === 'second') yield 't3';
    else yield 't1';
    yield 't2';
  }
  const plan = await loadActivityEligiblePlan({ orgId: 'org', expectedPairs: pairs, pendingTargets });
  assert.deepEqual(expanded, []);
  const pending = plan.get('job-4');
  assert.deepEqual(expanded, ['job-4', 'job-4']);
  assert.equal(pending.get('t2'), null);
  assert.equal(countPendingQuestions(pending, new Set()), 10);
  assert.equal(countPendingQuestions(pending, new Set(), 'second', ['a']), 2);
  assert.equal(countPendingQuestions(pending, new Set(['t1']), 'peer', ['b']), 0);
  assert.equal(countPendingQuestions(plan.get('job-705'), new Set()), 10);
  assert.deepEqual(expanded, ['job-4', 'job-4', 'job-705']);
  assert.equal(reads.mock.callCount(), 1);
});

test('单人提交继续返回按任职和目标检索的题量表，缺少题量时不猜测', async t => {
  t.mock.method(questions, 'countEligibleByTemplate', async () => new Map([['a', 4]]));
  const pairs = ['a', 'missing'].map(id => ({
    scorerAssignmentId: 'job', scorerId: 'legacy', targetId: id,
    ruleId: 'peer', templateConfigs: [{ templateId: id }]
  }));
  const plan = await loadActivityEligiblePlan({ orgId: 'org', expectedPairs: new Map(pairs.map(pair => [pair.targetId, pair])) });
  assert.ok(plan instanceof Map);
  assert.equal(plan.has('legacy'), false);
  assert.equal(plan.get('job').get('missing'), null);
  assert.equal(countPendingQuestions(plan.get('job'), new Set()), 4);
});
