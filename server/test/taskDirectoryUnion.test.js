'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createTaskDirectory } = require('../src/modules/scoring/utils/taskDirectory');
const scope = require('../src/modules/scoring/utils/participantScope');

// 目录按原姓名顺序交错排列。两人分别兼任两职，跨部门复用组号，另有未分组成员。
const members = [
  ['b1', 'other', 'b', 'g1', 'lead', 'staff'],
  ['a1', 'self', 'a', 'g1', 'lead', 'staff'],
  ['c1', 'p3', 'c', 'g2', 'member', 'staff'],
  ['b2', 'self', 'b', 'g2', 'member', 'liaison'],
  ['a2', 'other', 'a', 'g2', 'member', 'liaison'],
  ['a3', 'p6', 'a', 'g1', 'member', 'staff'],
  ['b3', 'p7', 'b', 'g1', 'member', 'liaison'],
  ['a4', 'p8', 'a', '', 'member', 'staff'],
  ['c2', 'p9', 'c', 'g1', 'lead', 'liaison'],
  ['b4', 'p10', 'b', '', 'lead', 'staff'],
  ['a5', 'p11', 'a', 'g2', 'lead', 'staff'],
  ['c3', 'p12', 'c', '', 'member', 'liaison']
].map(([id, personId, departmentId, workGroupId, identityId, assignmentNature]) => ({
  id, assignmentId: id, personId, departmentId, workGroupId, identityId, assignmentNature
}));
const directory = createTaskDirectory(members.slice());

function clause(scopeType, fields = {}) {
  return { scopeType, ...fields, ...scope.targetFields({ scopeType, ...fields }) };
}
const criteria = filters => clause('criteria', {
  targetCriteria: { departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null, ...filters }
});
const assigned = (...targetAssignmentIds) => clause('assignments', { targetAssignmentIds });

function verify(title, scorerId, clauses, ids) {
  test(title, () => {
    const scorer = members.find(row => row.id === scorerId);
    const matches = target => clauses.some(rule => scope.matchesTarget(rule, scorer, target));
    const expected = members.filter(matches);
    assert.deepEqual(expected.map(row => row.id), ids);
    // 允许候选集含有额外人员。完成逐人匹配后必须无遗漏、无重复且仍按目录排序。
    for (const order of [clauses, [...clauses].reverse()]) {
      const candidates = directory.forClauses(scorer, order);
      assert.deepEqual(candidates.filter(matches), expected);
      const notSelf = target => scorer.personId !== target.personId;
      assert.deepEqual(candidates.filter(notSelf).filter(matches), expected.filter(notSelf));
    }
  });
}

verify('不同部门交错合并，保留同一个人的两份任职', 'a1', [
  clause('same_department_all'), criteria({ departmentIds: ['b'] })
], ['b1', 'a1', 'b2', 'a2', 'a3', 'b3', 'a4', 'b4', 'a5']);

verify('同组与指定组并列，跨部门同组号分别匹配', 'a1', [
  criteria({ workGroupIds: 'same' }),
  criteria({ departmentIds: ['b'], workGroupIds: ['g1'] }),
  criteria({ departmentIds: 'same', workGroupIds: ['g2'], natureIds: 'same' })
], ['b1', 'a1', 'a3', 'b3', 'a5']);

verify('身份、同部门与同组范围重叠，多次命中只保留一次', 'a1', [
  clause('same_work_group_all'), clause('identity_only', { targetIdentityId: 'lead' }),
  criteria({ departmentIds: 'same', identityIds: ['lead'] })
], ['b1', 'a1', 'a3', 'c2', 'b4', 'a5']);

verify('同一部门内不同条件复用分组后仍按身份和工作性质匹配', 'a1', [
  clause('same_department_identity', { targetIdentityId: 'member', natureIds: ['staff'] }),
  criteria({ departmentIds: ['a'], identityIds: 'same' })
], ['a1', 'a3', 'a4', 'a5']);

verify('指定人员与原有同组条件合并，兼任按任职区分', 'a1', [
  assigned('a3', 'b2', 'a2'), clause('same_work_group_identity', { targetIdentityId: 'member' }),
  assigned('b1', 'a2')
], ['b1', 'b2', 'a2', 'a3']);

verify('多部门与多组同时筛选，未分组成员仍可通过指定范围入选', 'a1', [
  criteria({ departmentIds: ['b', 'c'], workGroupIds: ['g1', 'g2'], natureIds: ['liaison'] }),
  assigned('c3')
], ['b2', 'b3', 'c2', 'c3']);

verify('未分组时同组范围为空，其他范围照常入选', 'a4', [
  clause('same_work_group_all'), criteria({ workGroupIds: 'same' }),
  criteria({ departmentIds: ['c'], identityIds: ['lead'] })
], ['c2']);

verify('未分组时多个同组条件都不会匹配其他未分组者', 'a4', [
  clause('same_work_group_all'), criteria({ workGroupIds: 'same' })
], []);

verify('全员与局部范围并列，任何排列都返回完整目录', 'a1', [
  assigned('a2'), clause('all_people'), criteria({ workGroupIds: 'same' })
], members.map(row => row.id));

test('同一批条件连续切换评分人，稀疏范围仍按原目录交错排列', () => {
  const rows = members.flatMap(member => Array.from({ length: 32 }, (_, i) => {
    const id = member.id + '-' + i;
    return { ...member, id, assignmentId: id, personId: member.personId + '-' + i,
      departmentId: member.departmentId + '-' + i };
  }));
  const index = createTaskDirectory(rows.slice());
  const clauses = [
    criteria({ departmentIds: ['b-9'] }), clause('same_work_group_all'),
    criteria({ departmentIds: ['b-9'], workGroupIds: ['g1'] }),
    criteria({ departmentIds: 'same', identityIds: ['member'], natureIds: 'same' })
  ];
  for (const scorer of rows) {
    const matches = target => clauses.some(rule => scope.matchesTarget(rule, scorer, target));
    assert.deepEqual(index.forClauses(scorer, clauses).filter(matches), rows.filter(matches), scorer.id);
  }
});
