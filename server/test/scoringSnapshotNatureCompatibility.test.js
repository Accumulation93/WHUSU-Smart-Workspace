'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const schema = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const signature = require('../src/modules/scoring/utils/calculationSnapshotSignature');

test('旧 v2 快照保持原字段及签名，不添加空性质条件', () => {
  const snapshot = schema.canonicalizeCalculationSnapshot({ rule: { id: 'r' }, clause: { id: 'c' } });
  assert.equal(snapshot.version, 2);
  assert.equal(Object.hasOwn(snapshot.rule, 'natureIds'), false);
  assert.equal(Object.hasOwn(snapshot.clause, 'natureIds'), false);
  const originalProjection = {
    rule: { id: 'r', scorerDepartmentId: '', scorerIdentityCategoryId: '', allowSelfAssessment: false },
    clause: { id: 'c', scopeType: '', targetIdentityCategoryId: '', requireAllComplete: false, requiredTargets: [] },
    templates: []
  };
  const digest = crypto.createHash('sha256').update(JSON.stringify(originalProjection)).digest('hex');
  assert.equal(snapshot.calculationPolicySignature, 'v2:' + digest);
  assert.equal(schema.isCanonicalCalculationSnapshot(snapshot), true);
});

test('新性质条件使用 v3 并绑定双方范围，JSON 重排不影响验证', () => {
  const snapshot = schema.canonicalizeCalculationSnapshot({ rule: { natureIds: ['staff', 'liaison'] }, clause: { natureIds: ['staff'] } });
  assert.equal(snapshot.version, 3);
  assert.deepEqual(snapshot.rule.natureIds, ['liaison', 'staff']);
  assert.equal(signature.validateCalculationPolicySignature(snapshot, snapshot.calculationPolicySignature), true);
  const order = value => Array.isArray(value) ? value.map(order) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).reverse().map(key => [key, order(value[key])])) : value;
  assert.equal(schema.isCanonicalCalculationSnapshot(order(snapshot)), true);
  assert.equal(signature.validateCalculationPolicySignature(order(snapshot), snapshot.calculationPolicySignature), true);
  snapshot.clause.natureIds = ['liaison'];
  assert.equal(signature.validateCalculationPolicySignature(snapshot, snapshot.calculationPolicySignature), false);
});

test('v3 非法或被删除的性质集合无法通过规范校验', () => {
  const snapshot = schema.canonicalizeCalculationSnapshot({ rule: { natureIds: ['staff'] } });
  snapshot.rule.natureIds = [];
  assert.equal(schema.isCanonicalCalculationSnapshot(snapshot), false);
  assert.equal(schema.isSupportedCalculationSnapshotVersion(3), true);
  assert.equal(schema.isSupportedCalculationSnapshotVersion(4), true);
  assert.equal(schema.isSupportedCalculationSnapshotVersion(5), true);
});

const criteria = { departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null };

test('v7 原范围在读取时附带换算条件也不改写历史摘要', () => {
  const original = { version: 7, rule: { scorerSelection: 'conditions' }, clause: { scopeType: 'all_people' } };
  const before = schema.canonicalizeCalculationSnapshot(original);
  original.rule.scorerCriteria = criteria;
  original.clause.targetCriteria = criteria;
  assert.equal(before.version, 7);
  assert.deepEqual(schema.canonicalizeCalculationSnapshot(original), before);
  assert.equal(signature.validateCalculationPolicySignature(before, before.calculationPolicySignature), true);
});

test('v8 固化四维范围，编号去重排序，重排 JSON 键不改变签名', () => {
  const value = schema.canonicalizeCalculationSnapshot({
    version: 7,
    rule: { scorerSelection: 'criteria', scorerCriteria: { ...criteria, identityIds: ['b', 'a', 'b'] } },
    clause: { scopeType: 'criteria', targetCriteria: { ...criteria, workGroupIds: 'same' } }
  });
  assert.equal(value.version, 8);
  assert.deepEqual(value.rule.scorerCriteria.identityIds, ['a', 'b']);
  assert.equal(value.clause.targetCriteria.workGroupIds, 'same');
  const reorder = row => Object.fromEntries(Object.entries(row).reverse());
  value.rule.scorerCriteria = reorder(value.rule.scorerCriteria);
  value.clause.targetCriteria = reorder(value.clause.targetCriteria);
  assert.equal(schema.isCanonicalCalculationSnapshot(value), true);
  assert.equal(signature.validateCalculationPolicySignature(value, value.calculationPolicySignature), true);
  const mutated = structuredClone(value);
  mutated.rule.scorerCriteria.departmentIds = ['dept'];
  assert.equal(signature.validateCalculationPolicySignature(mutated, value.calculationPolicySignature), false);
  value.clause.targetCriteria.workGroupIds = null;
  assert.equal(signature.validateCalculationPolicySignature(value, value.calculationPolicySignature), false);
  assert.equal(schema.isCanonicalCalculationSnapshot(value), false);
});

test('v8 指定岗位绑定被评岗位 ID，拒绝缺项、空集合和评分人相对条件', () => {
  const value = schema.canonicalizeCalculationSnapshot({
    rule: { scorerSelection: 'assignments', scorerAssignmentIds: ['s'] },
    clause: { scopeType: 'assignments', targetAssignmentIds: ['t', 'b', 't'] }
  });
  assert.equal(value.version, 8);
  assert.deepEqual(value.clause.targetAssignmentIds, ['b', 't']);
  assert.equal(schema.isCanonicalCalculationSnapshot(value), true);
  value.clause.targetAssignmentIds = ['other'];
  assert.equal(signature.validateCalculationPolicySignature(value, value.calculationPolicySignature), false);
  assert.throws(() => schema.canonicalizeCalculationSnapshot({ clause: { scopeType: 'assignments', targetAssignmentIds: [] } }));
  assert.throws(() => schema.canonicalizeCalculationSnapshot({ clause: { scopeType: 'criteria', targetCriteria: {} } }));
  assert.throws(() => schema.canonicalizeCalculationSnapshot({
    rule: { scorerSelection: 'criteria', scorerCriteria: { ...criteria, natureIds: 'same' } }
  }));
});
