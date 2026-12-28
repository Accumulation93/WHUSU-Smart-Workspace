'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { selectedPeopleRows } = require('../../shared/contactDirectoryView');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

test('已选名单保持人员顺序、同名人员及每人的全部工作角色', () => {
  const people = [
    { personId: 'a', name: '同名成员', studentId: 'private', assignments: [
      { identityCategoryName: '成员', departmentName: '办公室', workGroupName: '协调组' },
      { identityCategoryName: '负责人', departmentName: '服务部', workGroupName: '' }
    ] },
    { personId: 'b', name: '同名成员', assignments: [] }
  ];
  const rows = selectedPeopleRows(['b', 'a'], people, '资料已变化');
  assert.deepEqual(rows.map(row => row.personId), ['b', 'a']);
  assert.equal(rows[1].positions.length, 2);
  assert.deepEqual(rows[1].positions[1], { identityCategory: '负责人', department: '服务部', workGroup: '', label: '' });
  assert.equal(rows[0].positionNotice, '');
  assert.equal(rows[0].positions.length, 0);
  assert(!JSON.stringify(rows).includes('private'));
  rows[1].positions[0].department = '本地变更';
  assert.equal(people[0].assignments[0].departmentName, '办公室');
});

test('日程已选名单保留性质和完整目录的组名，提交仍使用原人员和岗位', () => {
  const qualify = require('../../shared/locales/zh-CN/personnelPicker').groupWithDepartment;
  const role = { assignmentNatureName: 'Staff', departmentName: 'D', workGroupName: 'D · M', workGroupId: 'g1' };
  const people = [{ personId: 'p', name: 'A', assignments: [role] }];
  const selected = selectedPeopleRows(['p'], people, '', row => row.workGroupId === 'g1' && qualify('M', ''));
  assert.equal(selected[0].positions[0].assignmentNatureName, 'Staff');
  assert.equal(selected[0].positions[0].workGroup, qualify('M', ''));
  assert.equal(role.workGroupName, 'D · M');
});

test('通讯录管理按可见目录补全性质并在单选同名人员后保留组名区分', () => {
  const { directoryPeople, peopleOptions } = require('../../shared/contactDirectoryView');
  const qualify = require('../../shared/locales/zh-CN/personnelPicker').groupWithDepartment;
  const people = ['D · M', 'M', 'E · M'].map((workGroupName, i) => ({
    name: 'A', personId: 'p' + i, assignments: [{ id: 'a' + i, nature: i === 2 ? 'unlisted' : 'n',
      departmentId: i === 2 ? 'e' : 'd', departmentName: i === 2 ? 'E' : 'D', workGroupName }]
  }));
  const source = { people: people.concat([{ personId: 'missing', name: 'A' }]), natures: [{ id: 'n', name: 'Staff' }] };
  const rows = directoryPeople(source, qualify);
  const options = peopleOptions(rows);
  assert.deepEqual(options.slice(0, 3).map(item => item.assignments[0].assignmentNatureLabel), ['Staff', 'Staff', '']);
  assert.equal(options[0].assignments[0].workGroupName, 'D · M');
  assert.equal(selectedPeopleRows(['p0'], rows)[0].positions[0].workGroup, qualify('M', ''));
  assert.equal(selectedPeopleRows(['p1'], rows)[0].positions[0].workGroup, 'M');
  assert.equal(selectedPeopleRows(['p2'], rows)[0].positions[0].workGroup, 'M');
  assert.equal(selectedPeopleRows(['missing'], rows, 'missing')[0].positionNotice, 'missing');
  assert.equal(source.people[0].assignments[0].workGroupLabel, undefined);
});

test('未知人员不造姓名，缺少岗位数据不等同于没有岗位', () => {
  const ids = ['missing', 'known'];
  const rows = selectedPeopleRows(ids, [{ personId: 'known', name: '已知人员' }], '资料已变化');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, '已知人员');
  assert.equal(rows[0].positionNotice, '资料已变化');
  assert.equal(ids.length > rows.length, true);
  assert.deepEqual(selectedPeopleRows([], [], '资料已变化'), []);
});

test('日程条件的真实组件按每组已选ID生成名单，不改保存参数', () => {
  const filename = path.resolve(__dirname, '../../miniprogram/components/calendar-conditions/calendar-conditions.js');
  let definition;
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { Component(value) { definition = value; }, require: createRequire(filename) }, { filename });
  const value = [{ type: 'people', personIds: ['known', 'missing'] }, { type: 'people', personIds: ['other'] }];
  const before = JSON.stringify(value);
  const component = { ...definition.methods, data: JSON.parse(JSON.stringify(definition.data)), properties: {
    value, audience: true, metadata: { people: [
      { personId: 'known', name: '同名', assignments: [{ identityCategoryName: '成员', departmentName: '办公室' }, { identityCategoryName: '负责人', departmentName: '活动部' }] },
      { personId: 'other', name: '同名', assignments: [] }
    ] }
  }, setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback(); } };
  component.rebuild();
  assert.equal(component.data.rows[0].selectedPeople.length, 1);
  assert.equal(component.data.rows[0].selectedPeople[0].positions.length, 2);
  assert.equal(component.data.rows[0].missingPeople, true);
  assert.equal(component.data.rows[0].count, 2);
  assert.equal(component.data.rows[1].selectedPeople[0].personId, 'other');
  assert.equal(component.data.rows[1].missingPeople, false);
  assert.equal(JSON.stringify(value), before);
});
