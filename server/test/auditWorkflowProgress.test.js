'use strict';

const assert = require('assert');
const { calculateWorkflowProgress } = require('../../miniprogram/subpackages/audit/utils/workflowProgress');
const { groupAuditRounds } = require('../../shared/auditStepView');

let state = calculateWorkflowProgress([
  { sortOrder: 1, round: 1, status: 'approved' },
  { sortOrder: 2, round: 1, status: 'rejected' },
  { sortOrder: 3, round: 1, status: 'pending' },
  { sortOrder: 2, round: 2, status: 'approved' },
  { sortOrder: 3, round: 2, status: 'pending' }
]);
assert.strictEqual(state.stepsPerRound, 3);
assert.strictEqual(state.approvedCount, 2,
  '从驳回步骤继续时必须保留前序轮次已经通过的步骤进度');
assert.strictEqual(state.rejectedStep, null, '新轮次覆盖后的旧驳回状态不得继续作为当前状态');

state = calculateWorkflowProgress([
  { sortOrder: 1, round: 1, status: 'approved' },
  { sortOrder: 2, round: 1, status: 'rejected' },
  { sortOrder: 1, round: 2, status: 'pending' },
  { sortOrder: 2, round: 2, status: 'pending' }
]);
assert.strictEqual(state.approvedCount, 0, '从头重提必须以完整新轮次状态覆盖旧进度');

const previous = [
  { sortOrder: 1, round: 1, status: 'approved' },
  { sortOrder: 2, round: 1, status: 'rejected' }
];
for (const status of ['pending', 'approved']) {
  state = calculateWorkflowProgress([{ sortOrder: 1, round: 2, status }, ...previous]);
  assert.strictEqual(state.stepsPerRound, 1, '新轮次缩短时不能带回旧轮次的末尾步骤');
  assert.strictEqual(state.approvedCount, status === 'approved' ? 1 : 0);
  assert.strictEqual(state.rejectedStep, null);
}

const history = [
  ...previous, { sortOrder: 2, round: 2, status: 'approved' },
  { sortOrder: 3, round: 2, status: 'rejected' }, { sortOrder: 3, round: 3, status: 'pending' }
];
state = calculateWorkflowProgress(history.slice().reverse());
assert.deepStrictEqual(state.effectiveSteps.map(step => step.round), [1, 2, 3]);
assert.strictEqual(state.approvedCount, 2, '连续两次续审要保留每次驳回前已经通过的步骤');
assert.strictEqual(calculateWorkflowProgress([previous[0], history[2]]).approvedCount, 1,
  '没有驳回记录时不能按序号拼接旧轮次');

for (const round of [0, '0']) {
  const draft = { round, status: 'draft', sortOrder: 1 };
  const rows = [draft, ...previous];
  const events = [{ round: 1, eventType: 'edit' }];
  const grouped = groupAuditRounds({ status: 'rejected' }, rows, events);
  assert.strictEqual(grouped.length, 1);
  assert.deepStrictEqual(grouped[0].steps, previous, '待重提的草稿不能混入审批历史');
  assert.deepStrictEqual(grouped[0].events, events, '仍需保留真实的编辑记录');
  assert.strictEqual(calculateWorkflowProgress(rows).approvedCount, 1);
}

console.log('审核驳回重提进度合并测试通过');
