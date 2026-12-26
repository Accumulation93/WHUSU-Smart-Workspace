'use strict';

const assert = require('assert');
const model = require('../miniprogram/components/personnel-picker/personnelPickerModel');

const people = [{
  id: 'person-1',
  personId: 'person-1',
  name: '测试人员',
  studentId: '20260001',
  eligibleAssignments: [
    { assignmentId: 'a-1', assignmentLabel: '负责人 · 部门甲', departmentName: '部门甲', identityCategoryName: '负责人', workGroupName: '甲组' },
    { assignmentId: 'a-2', assignmentLabel: '成员 · 部门乙', departmentName: '部门乙', identityCategoryName: '成员', workGroupName: '乙组' }
  ]
}];

const assignments = model.normalizeOptions(people, 'assignment');
assert.deepStrictEqual(assignments.map(function(item) { return item.selectionKey; }), ['a-1', 'a-2']);
assert.strictEqual(model.filterOptions(assignments, { department: '部门甲', identity: '成员', workGroup: '', keyword: '' }).length, 0,
  '部门和身份必须命中同一岗位元组');
assert.strictEqual(model.filterOptions(assignments, { department: '部门甲', identity: '负责人', workGroup: '甲组', keyword: '测试' }).length, 1);
assert.deepStrictEqual(model.selectedKeys([{ assignmentId: 'a-1' }, 'a-1', { assignmentId: 'a-2' }], 'assignment'), ['a-1', 'a-2']);
assert.deepStrictEqual(model.toggleSelection([], 'a-1', false), ['a-1'], '单选应写入唯一草稿项');
assert.deepStrictEqual(model.toggleSelection(['a-1'], 'a-2', false), ['a-2'], '单选新项应替换旧草稿项');
assert.deepStrictEqual(model.toggleSelection(['a-1'], 'a-2', true), ['a-1', 'a-2'], '多选应追加草稿项');
assert.deepStrictEqual(model.toggleSelection(['a-1', 'a-2'], 'a-1', true), ['a-2'], '再次点击应取消单项');
assert.deepStrictEqual(model.toggleSelection(['a-1'], 'a-1', true), [], '取消最后一项后应允许确认空数组');
assert.strictEqual(
  model.selectionSummary(assignments, '已选 2 项'),
  '已选 2 项 · 测试人员 · 负责人 · 部门甲；测试人员 · 成员 · 部门乙',
  '岗位摘要必须同时展示人数、姓名和岗位'
);

const persons = model.normalizeOptions(people, 'person');
assert.strictEqual(persons.length, 1);
assert.strictEqual(persons[0].assignments.length, 2);
assert.strictEqual(model.filterOptions(persons, { department: '部门乙', identity: '成员', workGroup: '乙组', keyword: '' }).length, 1);

const componentSource = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/components/personnel-picker/personnel-picker.js'), 'utf8');
assert.match(componentSource, /draftKeys/, '组件必须在内部维护临时选择');
assert.match(componentSource, /triggerEvent\('confirm',[\s\S]*keys:/, '确认事件必须回传 keys 与 items');
assert.match(componentSource, /cancelSelection:[\s\S]*triggerEvent\('cancel'\)/, '取消弹窗不得写回页面值');

// 展开已选区只改变展示状态，不能隐式改写草稿或通知业务页面。
let definition;
require('vm').runInNewContext(componentSource, {
  require: function(id) {
    if (id.includes('personnelPickerModel')) return model;
    if (id.includes('identityNatureRelations')) return require('../miniprogram/locales/zh-CN/identityNatureRelations');
    return require('../miniprogram/locales/zh-CN/personnelPicker');
  },
  Component: function(value) { definition = value; }
  ,setTimeout, clearTimeout
});
const events = [];
const instance = Object.assign({
  data: Object.assign({}, definition.data),
  properties: { value: ['a-1'], options: people, selectionLevel: 'assignment', multiple: true },
  setData: function(patch, callback) { Object.assign(this.data, patch); if (callback) callback.call(this); },
  triggerEvent: function(name, payload) { events.push({ name, payload }); }
}, definition.methods);
instance._resetDraft();
assert.strictEqual(instance.data.selectedExpanded, false);
instance.toggleSelectedExpanded();
assert.strictEqual(instance.data.selectedExpanded, true);
assert.deepStrictEqual(Array.from(instance.data.draftKeys), ['a-1']);
instance.toggleOption({ currentTarget: { dataset: { key: 'a-1' } } });
assert.strictEqual(instance.data.selectedItems.length, 0, '展开列表中取消最后一项应更新摘要');
assert.strictEqual(events.length, 0, '展开与取消单项均不得通知业务保存');
instance._resetDraft();
assert.strictEqual(instance.data.selectedExpanded, false, '重开时恢复紧凑摘要');
assert.deepStrictEqual(Array.from(instance.data.draftKeys), ['a-1'], '未确认的取消不能覆盖外部值');


const markup = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/components/personnel-picker/personnel-picker.wxml'), 'utf8');
assert(!/selection-card-toggle|personnel-picker-avatar|studentId|_initial/.test(markup), '人员卡不得恢复独立勾选、姓氏头像或学号');
assert.strictEqual((markup.match(/catchtap="toggleOption"/g) || []).length, 2, '候选区与已选区均由整卡切换选择');
assert(assignments.every(item => !Object.hasOwnProperty.call(item, 'studentId')));
assert.strictEqual(model.filterOptions(assignments, { keyword: '20260001' }).length, 0, '不得通过学号搜索旁路识别人');
instance.toggleOption({ currentTarget: { dataset: { key: 'a-2' } } });
instance.cancelSelection();
assert.strictEqual(events[0].name, 'cancel');
assert.deepStrictEqual(instance.properties.value, ['a-1'], '取消弹窗不得改写外部值');
instance._resetDraft();
instance.toggleOption({ currentTarget: { dataset: { key: 'a-1' } } });
instance.confirmSelection();
assert.strictEqual(events[1].payload.keys.length, 0, '整卡取消全部后允许确认空数组');

for (const file of ['miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml', 'miniprogram/subpackages/venue/pages/venueManage/venueManagementContent.wxml']) {
  const content = require('fs').readFileSync(require('path').join(__dirname, '..', file), 'utf8');
  assert(!content.includes('selection-card-toggle'), file + ' 不得恢复独立选择控件');
  assert(content.includes('selection-option-card-selected'), file + ' 必须使用整卡选中状态');
}

instance.properties.emitSelectionChange = true;
instance.toggleOption({ currentTarget: { dataset: { key: 'a-2' } } });
assert.strictEqual(events[2].name, 'selectionchange');
assert.strictEqual(events[2].payload.count, 1);
assert.deepStrictEqual(Object.keys(events[2].payload), ['count'], '显式订阅的草稿变化只发送数量');

// 同一人可能来自岗位平铺列表，也可能来自按人聚合的目录。岗位行不得按姓名合并。
const flatRoles = [
  { personId: 'person-1', name: '测试人员', studentId: '20260001', assignmentId: 'job-a',
    assignmentNatureLabel: '常规', departmentName: '部门甲', workGroupName: '部门甲 · 甲·乙组',
    identityCategoryName: '职委', assignmentLabel: '测试人员 · 部门甲 · 甲·乙组 · 职委 · 联络员' },
  { personId: 'person-1', name: '测试人员', assignmentId: 'job-b', assignmentNatureLabel: '专项',
    departmentName: '部门乙', workGroupName: '甲·乙组', identityCategoryName: '学员', assignmentLabel: '学员 · 部门乙 · 甲·乙组' },
  { personId: 'person-2', name: '测试人员', assignmentId: 'job-c', assignmentLabel: '负责人' }
];
const combined = flatRoles.concat(flatRoles[0]);
const byPerson = model.normalizeOptions(combined, 'person');
assert.deepStrictEqual(byPerson.map(person => person.assignments.map(row => row.assignmentId)), [['job-a', 'job-b'], ['job-c']]);
assert.deepStrictEqual(model.optionNames(byPerson, 'workGroupName'), ['甲·乙组']);
const workGroups = model.workGroupOptions(byPerson, '全部');
assert.deepStrictEqual(workGroups, [
  { label: '全部', departmentName: '' }, { label: '甲·乙组', departmentName: '部门甲' },
  { label: '甲·乙组', departmentName: '部门乙' }
]);
assert.strictEqual(model.filterOptions(byPerson, { workGroup: workGroups[1], identity: '学员' }).length, 0);
assert.strictEqual(model.filterOptions(byPerson, { workGroup: workGroups[2], identity: '学员' }).length, 1);
assert.strictEqual(model.filterOptions(byPerson, { department: '部门甲', workGroup: '甲·乙组', identity: '学员' }).length, 0);
assert.strictEqual(model.filterOptions(byPerson, { department: '部门甲', workGroup: '甲·乙组', keyword: '联络员' }).length, 1);
assert.strictEqual(model.filterOptions(byPerson, { keyword: '部门甲 · 甲·乙组' }).length, 1, '整理标签不能改变原始搜索字段');
const expectedRows = [
  { key: 'job-a', tags: [
    { kind: 'nature', text: '常规' }, { kind: 'department', text: '部门甲' },
    { kind: 'workGroup', text: '甲·乙组' }, { kind: 'identity', text: '职委' },
    { kind: 'role', text: '联络员' }
  ] },
  { key: 'job-b', tags: [
    { kind: 'nature', text: '专项' }, { kind: 'department', text: '部门乙' },
    { kind: 'workGroup', text: '甲·乙组' }, { kind: 'identity', text: '学员' }
  ] }
];
assert.deepStrictEqual(model.roleRows(byPerson[0]), expectedRows);
assert.deepStrictEqual(model.roleRows(model.normalizeOptions([{
  personId: 'person-1', name: '测试人员', assignments: flatRoles.slice(0, 2)
}], 'person')[0]), expectedRows);

instance.properties = { value: ['person-1'], options: combined, selectionLevel: 'person', multiple: true };
instance._resetDraft();
const firstCard = instance.data.filteredOptions[0];
assert.deepStrictEqual(Object.keys(firstCard).sort(), ['_displayName', '_roleRows', '_selected', 'selectionKey']);
assert.deepStrictEqual(firstCard._roleRows, expectedRows);
assert.deepStrictEqual(instance.data.selectedItems[0]._roleRows, expectedRows);
assert.strictEqual(firstCard._displayName, '测试人员');
assert(!JSON.stringify(firstCard).includes('20260001'));
assert(JSON.stringify(firstCard).length < JSON.stringify(byPerson[0]).length);
instance.onDepartmentChange({ detail: { value: 2 } });
instance.confirmSelection();
assert.deepStrictEqual(JSON.parse(JSON.stringify(events[3].payload.items)), [byPerson[0]], '筛选和卡片精简不得截掉确认事件中的其他岗位');
instance.properties = { value: ['job-b', 'job-a'], options: combined, selectionLevel: 'assignment', multiple: true };
instance._resetDraft();
assert.deepStrictEqual(instance.data.filteredOptions.map(card => card._roleRows.length), [1, 1, 1]);
assert.deepStrictEqual(instance.data.filteredOptions[0]._roleRows, [expectedRows[0]]);
assert.strictEqual(instance.data.filteredOptions[2]._roleRows[0].tags[0].text, definition.data.relations.natureMissing);
instance.onWorkGroupChange({ detail: { value: 1 } });
assert.deepStrictEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-a']);
instance.onDepartmentChange({ detail: { value: 2 } });
assert.strictEqual(instance.data.workGroupIndex, 0, '切换部门不得误选同名职能组');
assert.deepStrictEqual(instance.data.workGroupOptions, [workGroups[0], workGroups[2]]);
instance.onWorkGroupChange({ detail: { value: 1 } });
instance.onDepartmentChange({ detail: { value: 0 } });
assert.strictEqual(instance.data.workGroupIndex, 2, '切回全部部门时按原部门保留已选职能组');
assert.deepStrictEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-b']);
instance.confirmSelection();
assert.deepStrictEqual(JSON.parse(JSON.stringify(events[4].payload.items)), model.normalizeOptions(combined, 'assignment').slice(0, 2));
assert.deepStrictEqual(events[4].payload.keys, ['job-b', 'job-a']);
instance.properties.options = [flatRoles[1], flatRoles[0]];
instance._refreshOptions(instance.data.draftKeys);
assert.strictEqual(instance.data.workGroupIndex, 1, '候选项重新排序后按部门与组名回显');
assert.deepStrictEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-b']);
instance.properties.options = [flatRoles[0]];
instance._refreshOptions(instance.data.draftKeys);
assert.strictEqual(instance.data.workGroupIndex, 0, '已筛选的组消失后恢复全部');
assert.deepStrictEqual(instance.data.draftKeys, ['job-b', 'job-a'], '筛选变化不得悄悄删减已选草稿');

const tableSource = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/components/readonly-person-table/readonly-person-table.js'), 'utf8');
let table;
require('vm').runInNewContext(tableSource, {
  require(id) { return id.includes('personnelPickerModel') ? model : require('../miniprogram/locales/zh-CN/' + id.split('/').pop()); },
  Component(value) { table = value; }
});
let rows;
table.observers['people, historicalPositionText'].call({ setData(patch) { rows = patch.rows; } }, [
  { name: '测试人员', positions: flatRoles.slice(0, 2) },
  { targetName: '测试人员', targetDepartment: '部门甲', targetWorkGroup: '甲·乙组', targetIdentity: '职委' },
  { name: '测试人员', historicalAssignmentUnavailable: true, positions: [] }
], '历史岗位');
assert.deepStrictEqual(rows[0].positions, expectedRows.map(row => row.tags));
assert.deepStrictEqual(rows[1].positions[0], expectedRows[0].tags.slice(1, 4));
assert.strictEqual(rows[2].positionNotice, '历史岗位');
assert(!JSON.stringify(rows).includes('20260001'));
console.log('共享人员选择器逻辑测试通过');
