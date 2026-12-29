'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { submissionEditVersion, editEventId, validEditCheck } = require('../src/modules/audit/services/auditSubmissionVersion');

const draft = { id: 'case', org_id: 'org', title: 't', description: 'd', status: 'withdrawn', type: 'ad_hoc' };
const steps = [
  { id: 's1', round: 1, sort_order: 1, status: 'superseded' },
  { id: 's2', round: 0, sort_order: 1, status: 'draft', step_name: 'review', action_type: 'pass' }
];
const files = [{ id: 'f1', sort_order: 1 }, { id: 'f2', sort_order: 2 }];
const editVersion = submissionEditVersion(draft, steps, files);

test('审核申请详情和加锁查询顺序不同，未修改的申请仍可保存', () => {
  assert.equal(submissionEditVersion({ ...draft, updated_at: new Date() },
    [...steps].reverse(), [...files].reverse()), editVersion);
  assert.deepEqual(steps.map(row => row.id), ['s1', 's2']);
});

test('申请基本信息、轮次、修订步骤及当前附件分别变化都会阻止旧版本覆盖', () => {
  for (const change of [{ title: 'new' }, { description: 'new' }, { type: 'template' },
    { template_id: 'another' }, { status: 'rejected' }, { org_id: 'other' }, { id: 'other' }]) {
    assert.notEqual(submissionEditVersion({ ...draft, ...change }, steps, files), editVersion);
  }
  for (const change of [{ id: 's3' }, { round: 2 }, { action_type: 'sign' }, { sort_order: 2 }]) {
    assert.notEqual(submissionEditVersion(draft, [steps[0], { ...steps[1], ...change }], files), editVersion);
  }
  for (const nextFiles of [[files[0]], [files[0], { ...files[1], id: 'f3' }],
    [files[0], { ...files[1], sort_order: 3 }]]) {
    assert.notEqual(submissionEditVersion(draft, steps, nextFiles), editVersion);
  }
});

test('编辑回执只认同一组织、申请、原有版本和操作', () => {
  const request = { editVersion, editRequestId: 'client-a-change-1' };
  const receipt = editEventId(draft, request);
  assert.equal(validEditCheck(request), true);
  assert.equal(validEditCheck({}), true);
  assert.equal(validEditCheck({ editVersion: '' }), false);
  assert.equal(validEditCheck({ editRequestId: request.editRequestId }), false);
  assert.notEqual(editEventId({ ...draft, org_id: 'other' }, request), receipt);
  assert.notEqual(editEventId({ ...draft, id: 'other' }, request), receipt);
  assert.notEqual(editEventId(draft, { ...request, editVersion: '1'.repeat(64) }), receipt);
  assert.notEqual(editEventId(draft, { ...request, editRequestId: 'client-b-change-1' }), receipt);
});
