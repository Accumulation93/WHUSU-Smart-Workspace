'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const filename = path.resolve(__dirname, '../../miniprogram/components/readonly-person-table/readonly-person-table.js');
function render(people, historicalPositionText = '') {
  let component;
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Component(value) { component = value; },
    require(value) { return require(path.resolve(path.dirname(filename), value)); }
  });
  const instance = { data: { ...component.data }, setData(patch) { Object.assign(this.data, patch); } };
  component.observers['people, historicalPositionText'].call(instance, people, historicalPositionText);
  return instance.data;
}
test('readonly personnel table keeps same-name people and each assigned work role as separate rows', () => {
  const people = [{ name: 'Same', targetAssignmentId: 'a', identity: 'Role A', department: 'Department' },
    { name: 'Same', targetAssignmentId: 'b', identity: 'Role B', workGroup: 'Group' }];
  const original = JSON.stringify(people), result = render(people);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].assignmentId, 'a');
  assert.equal(result.rows[1].assignmentId, 'b');
  assert.deepEqual(result.rows[0].positions[0], [
    { kind: 'department', text: 'Department' },
    { kind: 'identity', text: 'Role A' }
  ]);
  assert.deepEqual(result.rows[1].positions[0], [
    { kind: 'workGroup', text: 'Group' },
    { kind: 'identity', text: 'Role B' }
  ]);
  assert.equal(JSON.stringify(people), original);
  assert.equal(result.copy.name, require('../../shared/locales/zh-CN/home').text.name);
  assert.ok(result.copy.workRole);
});
test('readonly personnel table preserves multiple roles, source notices and empty roles', () => {
  const result = render([{ name: 'A', personReference: 'reference', positions: [
    { identityCategory: 'First', department: 'One' }, { identityCategory: 'Second', workGroup: 'Two' }] },
    { targetName: 'B', assignmentId: 'historical', historicalAssignmentUnavailable: true },
    { name: 'C', positions: [], positionNotice: 'Restricted' }, { name: 'D', positions: [] }], 'Unverified');
  assert.equal(result.rows[0].positions.length, 2);
  assert.equal(result.rows[0].personReference, 'reference');
  assert.equal(result.rows[1].positionNotice, 'Unverified');
  assert.equal(result.rows[2].positionNotice, 'Restricted');
  assert.equal(result.rows[3].positions.length, 0);
  assert.ok(render([]).copy.noWorkRole);
});

test('只读人员表只按当前有效岗位区分同一部门带前缀的重名组，保留自定义名称和历史提示', () => {
  const picker = require('../../shared/locales/zh-CN/personnelPicker');
  const group = (row, index = 0) => row.positions[index].find(tag => tag.kind === 'workGroup').text;
  const plain = { departmentName: '部门甲', workGroupName: '联络 · 组' };
  const full = { targetDepartment: '部门甲', targetWorkGroup: '部门甲 · 联络 · 组' };
  const people = [
    { name: '甲', positions: [plain, { ...plain, workGroupLabel: '已有标签' }] },
    { name: '乙', ...full }, { name: '丙', department: '部门乙', workGroup: '部门乙 · 联络 · 组' }
  ];
  const original = JSON.stringify(people);
  const rows = render(people).rows;
  assert.equal(group(rows[0]), '联络 · 组');
  assert.equal(group(rows[0], 1), '已有标签');
  assert.equal(group(rows[1]), picker.groupWithDepartment('联络 · 组', ''));
  assert.equal(group(rows[2]), '联络 · 组');
  assert.equal(JSON.stringify(people), original);
  const history = render([{ name: '甲', ...full },
    { name: '乙', positions: [plain], historicalAssignmentUnavailable: true },
    { name: '丙', positions: [plain], positionNotice: '历史提示' }], '未核实').rows;
  assert.equal(group(history[0]), '联络 · 组');
  assert.equal(history[1].positionNotice, '未核实');
  assert.equal(history[2].positionNotice, '历史提示');
});
