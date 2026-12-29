'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const state = require('../src/modules/scoring/services/scoreProjectionState');
const { computeValidScoreMap } = require('../src/modules/scoring/utils/scoreCalc');

const plan = [['first::same', 0.11], ['second::same', 0.94], ['first::other', 0.9505]];
const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const empty = { async query() { return [[]]; } };

async function project(entries, previous, { stamp = 'old', mixed = [], objective = 0, complete = true } = {}) {
  const projection = await state.open(empty, 'org', 'activity', true);
  const candidates = plan.map(([key, weight], index) => {
    const [ruleId, templateId] = key.split('::');
    return { recordId: 'record' + index, ruleId, templates: [{ templateId, weight }], targetId: 'target',
      requireAll: true, completion: { missing: !complete } };
  });
  for (const row of candidates) projection.facts.set(row.recordId, { stamp });
  if (previous) projection.previous.set('target', previous);
  projection.dirty = false;
  const weights = new Map(plan);
  weights.objectiveItems = [{ id: 'bonus', targetIds: ['target'], weight: 1, scores: new Map([['target', objective]]) }];
  const expected = new Map(entries);
  projection.plan(candidates, new Set(mixed), weights, new Map([['target', expected]]), true);
  assert.deepEqual([...expected], entries);
  return projection;
}

test('同一应评计划的六种模板顺序都复用原结果，且不改动展示顺序', async () => {
  const first = await project(plan);
  const previous = {
    key: first.dependencies.get('target'),
    row: { hasFinalScore: true, finalScore: 80, contributorCount: 4, expectedComponentCount: 4,
      missingComponentCount: 0, objectiveItems: [{ itemId: 'bonus' }] },
    groups: plan.map(([key]) => {
      const [ruleId, templateId] = key.split('::');
      return { targetId: 'target', ruleId, templateId, averageScore: 80, contributionScore: 20 };
    })
  };
  for (const order of orders) {
    const output = await project(order.map(i => plan[i]), previous);
    assert.equal(output.dirty, false);
    assert.equal(output.reused.get('target'), previous.row);
  }
  // 总权重相同，但两条规则中同名模板的权重互换，不能复用。
  const exchanged = [['first::same', 0.94], ['second::same', 0.11], plan[2]];
  for (const output of [
    await project(exchanged, previous),
    await project(plan.slice(0, 2), previous),
    await project(plan, previous, { stamp: 'edited' }),
    await project(plan, previous, { mixed: ['second::same'] }),
    await project(plan, previous, { objective: null }),
    await project(plan, previous, { complete: false })
  ]) {
    assert.equal(output.dirty, true);
    assert.equal(output.reused.size, 0);
  }
});

test('含客观项的应评权重合计 3.0005 在任意顺序下均舍入为 3.001，缺评仍无总分', async () => {
  const weights = new Map(plan);
  weights.objectiveItems = [{ id: 'bonus', targetIds: ['target'], weight: 1, scores: new Map([['target', 80]]) }];
  for (const order of orders) {
    const result = await computeValidScoreMap('activity', 'org', {
      connection: empty, currentTemplateWeights: weights,
      expectedTemplateWeightsByTarget: new Map([['target', new Map(order.map(i => plan[i]))]])
    });
    const target = result.finalScoreMap.get('target');
    assert.equal(target.expectedWeightTotal, 3.001);
    assert.equal(target.missingComponentCount, 3);
    assert.equal(target.finalScore, null);
  }
});
