'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DB_USER = 'local-test';
process.env.DB_PASSWORD = 'local-test';

const schema = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const { validateCalculationSnapshot } = require('../src/modules/scoring/utils/scoreCalc');

function member(id) {
  return {
    participantId: id, assignmentId: id, subjectKey: 'assignment:' + id, personId: 'p-' + id,
    context: { assignmentId: id, name: id, departmentId: 'd', identityCategoryId: 'i' }
  };
}

function sample(version, id = 'b', title = 'Q') {
  return schema.canonicalizeCalculationSnapshot({
    version, activityId: 'act', templateConfigSignature: 'template', capturedAt: '2026-12-01',
    scorer: member('a'), target: member(id),
    rule: { id: 'r', scorerDepartmentId: 'd', scorerIdentityCategoryId: 'i', allowSelfAssessment: false },
    clause: { id: 'c', scopeType: 'all_people', requireAllComplete: true, requiredTargets: [member('b'), member('c')] },
    templates: [{ templateId: 't', weight: 1, questions: [
      { id: 'q', question: title, weight: 1, minValue: 0, maxValue: 10, stepValue: 1 }
    ] }]
  });
}

function record(snapshot, object = false) {
  return {
    template_config_signature: 'template',
    calculation_context_snapshot: object ? snapshot : JSON.stringify(snapshot)
  };
}

function compare(row, batch, activityId = 'act') {
  const one = validateCalculationSnapshot(row, activityId);
  const many = validateCalculationSnapshot(row, activityId, batch);
  assert.deepEqual(many, one);
  return many;
}

test('同一批历史答卷共享计算规则时仍保留逐人资料，兼容数据库重排属性和旧版本', () => {
  const batch = new Map();
  for (const version of [2, 3, 4, 5, 6, 7, 8]) {
    const first = sample(version);
    const next = sample(version, 'c');
    assert.equal(first.version, version);
    assert.equal(first.calculationPolicySignature, next.calculationPolicySignature);
    assert.equal(compare(record(first), batch).ok, true);
    const policy = batch.get(first.calculationPolicySignature);
    assert.ok(policy);
    next.capturedAt = '2026-12-02';
    next.templates[0] = Object.fromEntries(Object.entries(next.templates[0]).reverse());
    const result = compare(record(next, true), batch);
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.snapshot.target.participantId, 'c');
    assert.equal(result.snapshot.capturedAt, '2026-12-02');
    assert.strictEqual(batch.get(first.calculationPolicySignature), policy);
  }
});

test('关联答卷依次核对题目、权重、名单、版本与任职，坏行不影响前后答卷', () => {
  const original = sample(8);
  const batch = new Map();
  const valid = record(original);
  assert.equal(compare(valid, batch).ok, true);
  for (const change of [
    row => { row.templates[0].questions[0].question = 'Changed'; },
    row => { row.templates[0].weight = 0.5; },
    row => { row.clause.requiredTargets.pop(); },
    row => { row.clause.requiredTargets.reverse(); },
    row => { row.rule.unknownRatioPolicies.push({}); },
    row => { row.rule.scorerDepartmentId = 'd2'; },
    row => { row.scorer.context.departmentId = 'other'; },
    row => { row.target.context.assignmentId = 'different'; },
    row => { row.version = 7; },
    row => { row.target.context.workGroup = ' group '; },
    row => { row.capturedAt = ' 2026-12-01'; },
    row => { row.target.context.unexpected = true; }
  ]) {
    const changed = structuredClone(original);
    change(changed);
    assert.equal(compare(record(changed), batch).ok, false);
  }
  assert.equal(compare(valid, batch, 'other').reason, 'snapshot_activity_mismatch');
  assert.equal(compare({ ...valid, template_config_signature: 'changed' }, batch).reason, 'template_signature_mismatch');
  assert.equal(compare(valid, batch).ok, true);
  assert.equal(batch.size, 1);
});

test('人员和非人员目标交替读取，保留不同的历史资料结构', () => {
  const batch = new Map();
  const person = sample(4);
  const object = schema.canonicalizeCalculationSnapshot({ ...person, target: {
    participantId: 'item', subjectKey: 'object:item',
    context: { targetKind: 'object', objectId: 'item', name: 'item', groupName: 'g' }
  } });
  for (const snapshot of [person, object, object, person]) {
    const read = compare(record(snapshot), batch);
    assert.equal(read.ok, true, read.reason);
    assert.deepEqual(read.snapshot.target, snapshot.target);
  }
});

test('同批大量不同规则只保留最近装入的 32 份，越过上限后可重新核对', () => {
  const batch = new Map();
  const first = sample(7);
  assert.equal(compare(record(first), batch).ok, true);
  for (let n = 0; n < 48; n++) {
    assert.equal(compare(record(sample(7, 'c', 'Q' + n)), batch).ok, true);
    assert.ok(batch.size <= 32);
  }
  assert.equal(batch.has(first.calculationPolicySignature), false);
  assert.equal(compare(record(first), batch).ok, true);
  assert.equal(batch.size, 32);
});
