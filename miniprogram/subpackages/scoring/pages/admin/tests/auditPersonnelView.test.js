'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { normalizeOptions, optionNames, filterOptions } = require('../../../../../components/personnel-picker/personnelPickerModel');

const people = [{
  id: 'person-1',
  name: '多岗位成员',
  studentId: '20260001',
  department: '旧部门快照',
  identity: '旧身份快照',
  workGroup: '旧职能组快照',
  assignments: [
    {
      assignmentId: 'assignment-1',
      departmentId: 'dept-a',
      department: '秘书处',
      identityCategoryId: 'identity-member',
      identityCategoryName: '普通成员',
      workGroupId: 'group-writing',
      workGroup: '文案组'
    },
    {
      assignmentId: 'assignment-2',
      assignmentLabel: '部门负责人 · 权益部 · 调研组',
      departmentId: 'dept-b',
      department: '权益部',
      identityCategoryId: 'identity-leader',
      identityCategoryName: '部门负责人',
      workGroupId: 'group-research',
      workGroup: '调研组'
    }
  ]
}];

test('自然人授权候选展示全部岗位并提供三类岗位筛选', () => {
  const options = normalizeOptions(people, 'person');
  assert.deepEqual(optionNames(options, 'departmentName'), ['秘书处', '权益部']);
  assert.deepEqual(optionNames(options, 'identityCategoryName'), ['普通成员', '部门负责人']);
  assert.deepEqual(optionNames(options, 'workGroupName'), ['文案组', '调研组']);
  const result = filterOptions(options, {department: '权益部', identity: '部门负责人', workGroup: '调研组'});
  assert.equal(result.length, 1);
  assert.equal(result[0].assignments.length, 2);
  assert.equal(result[0].assignments[1].assignmentLabel, '部门负责人 · 权益部 · 调研组');
  assert.equal('studentId' in result[0], false);
});

test('部门、身份类别、职能组必须由同一岗位共同满足', () => {
  const options = normalizeOptions(people, 'person');
  assert.equal(filterOptions(options, {department: '秘书处', identity: '部门负责人'}).length, 0);
  assert.equal(filterOptions(options, {workGroup: '调研组', keyword: '调研组'}).length, 1);
  assert.equal(filterOptions(options, {keyword: '旧职能组快照'}).length, 0);
});
