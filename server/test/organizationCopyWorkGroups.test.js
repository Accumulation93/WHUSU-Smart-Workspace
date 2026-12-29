'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('组织复制按目标组织回显职能组所属部门及人员工作角色性质，旧客户端名称不变', async () => {
  const file = path.resolve(__dirname, '../src/core/models/organizationConfigCopy.js');
  const directory = {
    async catalog(connection, orgId) {
      assert.equal(orgId, 'target');
      return {
        departments: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'unused', name: 'Unused' }],
        people: [{ personId: 'member', name: 'Member', assignments: [
          { id: 'job', assignmentNatureName: 'Part time', identityCategoryName: 'Leader', departmentName: 'A', private: 1 }
        ] }],
        workGroups: [{ id: 'ga', name: 'Staff', departmentId: 'a', private: 1 },
          { id: 'gb', name: 'Staff', departmentId: 'b' },
          { id: 'orphan', name: 'Archive', departmentId: 'not-in-target' }]
      };
    }
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module, require: key => key === './contactDirectory' ? directory : { createAdapter() { return {}; } }
  });
  const { candidateData } = module.exports.batchSupport;
  const choices = async kind => JSON.parse(JSON.stringify((await candidateData({}, { organizationId: 'target' },
    null, 'calendar.rules', { references: [{ token: 'ref', kind }] })).choices));
  assert.deepEqual(await choices('workGroupIds'), { workGroup: [
    { id: 'ga', name: 'Staff · A', departmentId: 'a', departmentName: 'A', workGroupName: 'Staff' },
    { id: 'gb', name: 'Staff · B', departmentId: 'b', departmentName: 'B', workGroupName: 'Staff' },
    { id: 'orphan', name: 'Archive', departmentId: '', departmentName: '', workGroupName: 'Archive' }
  ] });
  assert.deepEqual(Object.keys(await choices('departmentIds')), ['department']);
  const expected = { id: 'job', assignmentId: 'job', name: 'Member', assignmentNatureName: 'Part time',
    departmentName: 'A', identityCategoryName: 'Leader', assignmentLabel: 'Leader · A' };
  for (const [resource, kind] of [['hr.directoryRules', 'personIds'], ['audit.templates', 'assignments']]) {
    const result = await candidateData({}, { organizationId: 'target' }, null, resource, { references: [{ token: 'ref', kind }] });
    const jobs = kind === 'personIds' ? result.people[0].assignments : result.assignments;
    assert.deepEqual(JSON.parse(JSON.stringify(jobs)), [expected]);
  }
});
