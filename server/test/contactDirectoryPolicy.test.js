'use strict';
const assert = require('node:assert/strict');
const policy = require('../src/core/services/contactDirectoryPolicy');
const view = require('../../shared/contactDirectoryView');
const copy = require('../../shared/locales/zh-CN/contactDirectory');
const assignment = (id, departmentId, identityCategoryId, workGroupId = '') => ({ id, departmentId, identityCategoryId, workGroupId });
const people = [{ personId: 'viewer', assignments: [assignment('v1', 'd1', 'i1'), assignment('v2', 'd2', 'i2')] },
  { personId: 'a', name: '同名', assignments: [assignment('a1', 'd1', 'i1'), assignment('a2', 'd2', 'i2')] },
  { personId: 'b', name: '同名', assignments: [assignment('b1', 'd2', 'i1')] }, { personId: 'none', assignments: [] }];
const catalog = { people, departmentIds: ['d1', 'd2'], identityCategoryIds: ['i1', 'i2'], workGroupIds: [], fields: [{ id: 'phone' }, { id: 'email' }] };
const viewer = { personId: 'viewer', assignment: people[0].assignments[0] };
const rule = overrides => Object.assign({ name: '规则', enabled: true, audience: [{ type: 'people', personIds: ['viewer'] }], targets: [{ type: 'self' }], fieldIds: [] }, overrides);
const get = rules => policy.grants(rules, people, viewer, catalog);
assert.deepEqual(get([]), []);
assert.equal(get([rule({})]).length, 2);
const separated = get([rule({ targets: [{ type: 'people', personIds: ['a'] }], fieldIds: ['phone'] }), rule({ targets: [{ type: 'people', personIds: ['b'] }], fieldIds: ['email'] })]);
assert.deepEqual(separated.map(item => [item.person.personId, item.assignment.id, item.fieldIds]), [['a','a1',['phone']],['a','a2',['phone']],['b','b1',['email']]]);
assert.equal(get([rule({ audience: [{ type: 'scope', departmentIds: ['d1'], identityCategoryIds: ['i2'] }] })]).length, 0);
assert.equal(get([rule({ targets: [{ type: 'scope', departmentIds: ['d1'], identityCategoryIds: ['i2'] }] })]).length, 0);
assert.deepEqual(get([rule({ targets: [{ type: 'scope', sameDepartment: true }] })]).map(item => item.assignment.id), ['v1', 'a1']);
assert.equal(policy.grants([rule({ targets: [{ type: 'scope', sameDepartment: true }] })], people, { personId: 'viewer', assignment: null }, catalog).length, 0);
assert.equal(get([rule({ audience: [{ type: 'scope', departmentIds: ['d2'] }, { type: 'people', personIds: ['viewer'] }] })]).length, 2);
assert.equal(get([rule({ targets: [{ type: 'people', personIds: ['none'] }] })])[0].assignment, null);
assert.deepEqual(get([rule({ targets: [{ type: 'people', personIds: ['a', 'departed'] }] })]).map(item => item.assignment.id), ['a1', 'a2']);
assert.equal(get([rule({ targets: [{ type: 'people', personIds: ['departed'] }] })]).length, 0);
for (const bad of [rule({ targets: [{ type: 'scope' }] }), rule({ targets: [{ type: 'unknown' }] }), rule({ targets: [{ type: 'scope', departmentIds: ['missing'] }] }), rule({ fieldIds: ['secret'] }), rule({ enabled: false }), rule({ audience: [{ type: 'self' }] })]) assert.equal(get([bad]).length, 0);
const removed = policy.removePerson(rule({ targets: [{ type: 'people', personIds: ['a'] }] }), 'a');
assert.equal(removed.enabled, false); assert.deepEqual(removed.targets, []); assert.equal(get([removed]).length, 0);
const form = view.blankRule(); form.name = '真实表单'; form.audience[0].personIds = ['viewer'];
assert.deepEqual(policy.normalizeRule(view.payload(form)).targets, [{ type: 'self' }]);
assert.throws(() => policy.normalizeRule(rule({ targets: [{ type: 'scope', sameDepartment: true, departmentIds: ['d1'] }] })), policy.DirectoryError);
const tagged = view.decorateGroups([{ key: 'd1', name: '部门甲', items: [
  { key: 'a1', name: '甲', departmentId: 'd1', departmentName: '部门甲', assignmentNature: 'staff', assignmentNatureName: '本会岗位', identityCategoryId: 'i1', identityCategoryName: '成员', workGroupId: 'w1', workGroupName: '文秘组' },
  { key: 'a2', name: '甲', departmentId: 'd2', departmentName: '部门乙', assignmentNature: 'liaison', assignmentNatureName: '学院对接岗位', identityCategoryId: 'i2', identityCategoryName: '负责人', workGroupId: '', workGroupName: '' },
  { key: 'b1', name: '乙', departmentId: 'd1', departmentName: '部门甲', assignmentNature: 'staff', assignmentNatureName: '本会岗位', identityCategoryId: 'i2', identityCategoryName: '负责人', workGroupId: '', workGroupName: '' },
  { key: 'none', name: '无岗', hasAssignment: false, departmentName: '暂无岗位' }
] }], null, copy);
const tagCategories = view.tagGroups(tagged, copy);
assert.deepEqual(tagCategories.map(category => category.key), ['nature', 'department', 'identity', 'workGroup']);
assert.equal(view.tagGroups(tagged, copy, ['nature:staff']).find(category => category.key === 'nature').selectedCount, 1);
assert.equal(view.filterGroups(tagged, '', ['department:d1', 'identity:i2']).flatMap(group => group.items).map(item => item.key).join(','), 'b1', '标签筛选不得跨岗位拼接');
assert.equal(view.filterGroups(tagged, '', ['nature:staff', 'nature:liaison']).flatMap(group => group.items).map(item => item.key).sort().join(','), 'a1,a2,b1', '同类标签按 OR');
assert.equal(view.filterGroups(tagged, '乙', ['department:d1']).flatMap(group => group.items).map(item => item.key).join(','), 'b1');
assert.equal(view.filterGroups(tagged, '', []).flatMap(group => group.items).find(item => item.key === 'none').tags.length, 0);
const qualify = require('../../shared/locales/zh-CN/personnelPicker').groupWithDepartment;
const positions = ['D · M', 'M', 'E · M'].map((workGroupName, index) => ({
  key: 'k' + index, name: 'A', departmentId: index < 2 ? 'd' : 'e', departmentName: index < 2 ? 'D' : 'E',
  assignmentNatureName: 'Staff', identityCategoryName: 'Member', workGroupId: 'g' + index, workGroupName
}));
const groups = view.decorateGroups([{ items: positions }], null, copy, qualify);
assert.deepEqual(groups[0].items.map(item => item.workGroupLabel), [qualify('M', ''), 'M', 'M']);
const groupTags = view.tagGroups(groups, copy).find(category => category.key === 'workGroup').options;
assert.equal(groupTags.find(option => option.id === 'g0').label, qualify('M', ''));
assert.deepEqual(view.filterGroups(groups, 'D · M')[0].items.map(item => item.key), ['k0']);
assert.deepEqual(view.filterGroups(groups, '', ['workGroup:g1'])[0].items.map(item => item.key), ['k1']);
const other = { key: 'k1', departmentName: 'D', identityCategoryName: 'Member', workGroupName: 'M' };
const detail = { ...positions[0], relatedPositions: [other] };
const card = view.decorateContact(detail, null, copy, qualify, groups);
assert.equal(card.workGroupName, 'D · M');
assert.equal(card.workGroupLabel, qualify('M', ''));
assert.equal(card.related[0].assignment.workGroupLabel, 'M');
assert.equal(card.related[0].assignment.assignmentNatureName, 'Staff');
assert.equal(view.decorateContact(positions[0], null, copy, qualify, groups).workGroupLabel, qualify('M', ''));
assert.equal(view.decorateContact(detail, null, copy, qualify).workGroupLabel, qualify('M', ''));
assert.equal(view.decorateContact(detail, null, copy, qualify).related[0].assignment.assignmentNatureName, '');
const moved = { ...detail, relatedPositions: [{ ...other, departmentName: 'E' }] };
assert.equal(view.decorateContact(moved, null, copy, qualify, groups).related[0].assignment.assignmentNatureName, '');
const previous = view.decorateGroups([{ items: positions.slice(0, 1) }], null, copy, qualify);
assert.equal(view.decorateContact(detail, null, copy, qualify, previous).workGroupLabel, qualify('M', ''));
assert.equal(positions[0].workGroupLabel, undefined);
console.log('PASS 通讯录逐岗位授权、逐人逐列隔离、未知条件关闭、无岗人员和前端参数');
