'use strict';

const assert = require('node:assert/strict');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const { buildExpectedTemplateWeights } = require('../src/modules/scoring/services/scoreExpectations');

const scorers = [
  {
    id: 'scorer-staff', assignmentId: 'scorer-staff', departmentId: 'dept-a',
    identityId: 'identity-staff', workGroupId: 'group-a', personId: 'person-1', assignmentNature: 'staff'
  },
  {
    id: 'scorer-no-group', assignmentId: 'scorer-no-group', departmentId: 'dept-a',
    identityId: 'identity-staff', workGroupId: '', personId: 'person-2', assignmentNature: 'staff'
  }
];
const targets = [
  {
    id: 'target-a', departmentId: 'dept-a', identityId: 'identity-staff',
    workGroupId: 'group-a', personId: 'person-3', assignmentNature: 'staff'
  },
  {
    id: 'target-no-group', departmentId: 'dept-a', identityId: 'identity-staff',
    workGroupId: '', personId: 'person-4', assignmentNature: 'staff'
  }
];
const weights = new Map([['rule-group::template-1', 1]]);
const expected = buildExpectedTemplateWeights(scorers, targets, [{
  id: 'rule-group',
  scorerDepartmentId: 'dept-a',
  scorerIdentityId: 'identity-staff',
  scorerSelection: 'conditions',
  scorerAssignmentIds: [],
  natureIds: null,
  allowSelfAssessment: false,
  clauses: [{
    scopeType: 'same_work_group_identity',
    targetIdentityId: 'identity-staff',
    natureIds: null,
    templateConfigs: [{ templateId: 'template-1', weight: 1 }]
  }]
}], weights);

assert.deepEqual([...expected.get('target-a').keys()], ['rule-group::template-1']);
assert.deepEqual([...expected.get('target-no-group').keys()], [],
  '没有职能组的对象不能和同样没有职能组的人组成“同职能组”');

const explicit = buildExpectedTemplateWeights(scorers, targets, [{
  id: 'rule-explicit',
  scorerDepartmentId: 'dept-a',
  scorerIdentityId: 'identity-staff',
  scorerSelection: 'assignments',
  scorerAssignmentIds: ['scorer-staff'],
  natureIds: null,
  allowSelfAssessment: true,
  clauses: [{
    scopeType: 'all_people',
    targetIdentityId: '',
    natureIds: ['staff'],
    templateConfigs: [{ templateId: 'template-1', weight: 0.5 }]
  }]
}], new Map([['rule-explicit::template-1', 0.5]]));
assert.deepEqual([...explicit.get('target-a').entries()], [['rule-explicit::template-1', 0.5]]);
assert.deepEqual([...explicit.get('target-no-group').entries()], [['rule-explicit::template-1', 0.5]],
  '指定评分岗位按实际岗位范围计算，不依赖评分人和被评分人是否属于同一个职能组');

console.log('评分应评范围、指定岗位与无职能组边界测试通过');
