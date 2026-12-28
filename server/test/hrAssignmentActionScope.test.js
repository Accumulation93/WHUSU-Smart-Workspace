'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { CATALOG } = require('../src/core/services/authorizationCatalog');
const { evaluate } = require('../src/core/services/authorizationPolicy');

function load(name, dependencies) {
  const filename = path.resolve(__dirname, '../src/core', name + '.js');
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { module, require: key => dependencies[key] || {} }, { filename });
  return module.exports;
}

// 同一操作者有两个本组织岗位和一个跨组织岗位。只模拟目录数据，授权规则仍按实际角色计算。
function fixture(active) {
  const positions = ['reader','editor','visitor'].map(id => ({
    identityType: 'assignment', assignmentId: id, contextId: id, role: 'user',
    organizationId: id === 'visitor' ? 'other' : 'home', assignmentNature: 'staff'
  }));
  const actor = positions.find(row => row.assignmentId === active);
  const reference = { organizationId: actor.organizationId, contextId: active, personId: 'operator', accountId: 'account' };
  function session(current) {
    const org = current.organizationId;
    const policy = (id, ids, capabilities, fields = null) => ({ id, organizationId: org, effect: 'allow',
      enabled: true, subjects: [{ kind: 'assignments', ids }], capabilities, scopes: [{ kind: 'organization' }], fields });
    const policies = [
      policy('directory', ['reader','editor','visitor'], ['hr.people.read'], ['name','assignments']),
      policy('limited', ['reader'], ['hr.assignments.update'], ['workGroupId']),
      policy('maintenance', ['editor','visitor'], ['hr.assignments.create','hr.assignments.update','hr.assignments.delete'])
    ];
    const check = input => evaluate({ actor: current, catalog: CATALOG, policies, now: Date.now(), ...input });
    return { mode: 'enforced', unifiedIdentity: true, actor: current, queryScope: () => ({ sql: '1', params: [] }), check,
      hasExplicitEntry: capability => check({ capability, resource: { organizationId: org, type: 'hr.assignments' }, businessAllowed: true }).allowed };
  }
  const current = session({ ...reference, active: true, unifiedAuthorization: true, role: 'user',
    assignment: { id: active, active: true, organizationId: reference.organizationId, personId: reference.personId } });
  const connection = { async query(sql, [org] = []) {
    if (sql.includes('authorization_identity_assignment_links') || sql.includes('identity_nature_links')) return [[]];
    assert.match(sql, /WITH c AS/);
    return [[{ id: 'hr-' + org, name: 'Member', membership_id: 'm-' + org, membership_status: 'active', person_id: 'target',
      assignment_id: 'job-' + org, assignment_kind: 'staff', assignment_valid: 1, assignment_configured: 1,
      assignment_identity_id: 'i', assignment_department_id: 'd', assignment_work_group_id: 'g' }]];
  } };
  const dependencies = {
    '../../utils/helpers': { safeString: value => String(value || '') },
    '../../config/db': { withTransaction: run => run(connection) },
    '../services/authorizationError': { authorizationError: code => Object.assign(new Error(code), { code }) },
    '../services/authorizationSession': { createAuthorizationSession: () => current, createActorAuthorizationSession: (_, row) => session(row) },
    './identityNatureEligibility': { assignmentPredicate: () => '1', isEnabled: () => false },
    './unifiedIdentity': { listContexts: () => positions },
    './personIdentityOverview': {
      resolvePersonByLegacyHrId: () => ({ id: 'target' }),
      listPersonIdentityData: (_, readable) => ({ memberships: readable.map(org_id => ({ org_id, legacy_hr_id: 'hr-' + org_id,
        membership_id: 'm-' + org_id })), dictionaries: {}, grants: [] })
    }
  };
  const hr = load('models/hrAuthorization', dependencies);
  const writer = load('models/assignmentAuthorization', dependencies);
  return {
    async read() {
      return JSON.parse(JSON.stringify((await hr.personIdentities(reference, 'hr-' + reference.organizationId)).organizations));
    },
    async verify(org) {
      return writer.prepare(connection, reference, org);
    }
  };
}

test('跨组织可查询的任职仍完整显示，操作只在当前组织开放', async () => {
  for (const active of ['editor', 'visitor']) {
    const { read, verify } = fixture(active);
    const rows = await read();
    assert.deepEqual(rows.map(row => row.assignments[0].id), ['job-home','job-other']);
    for (const row of rows) {
      const here = row.organizationId === (active === 'editor' ? 'home' : 'other');
      if (here) assert.equal(typeof await verify(row.organizationId), 'function');
      else await assert.rejects(verify(row.organizationId), { code: 'authorization_forbidden' });
      const job = row.assignments[0];
      assert.deepEqual([row.canAddAssignment,row.canEditAssignments,job.canEdit,job.canDelete],Array(4).fill(here));
      if (!here) assert.deepEqual(job.writableFields, []);
    }
  }
});

test('同组织另一工作角色可撤销和新增，当前角色仍只能改职能组', async () => {
  const { read, verify } = fixture('reader');
  const [home] = await read();
  const check = await verify('home');
  const original = { id: 'job-home', assignment_kind: 'staff', department_id: 'd', identity_id: 'i', work_group_id: 'g' };
  const member = { person_id: 'target' };
  check(original, { ...original, work_group_id: 'g2' }, member);
  assert.throws(() => check(original, { ...original, department_id: 'd2' }, member), { code: 'authorization_forbidden' });
  assert.throws(() => check(null, original, member), { code: 'authorization_forbidden' });
  assert.throws(() => check(original, null, member), { code: 'authorization_forbidden' });
  assert.equal(home.canAddAssignment,false);
  assert.equal(home.canEditAssignments,true);
  assert.equal(home.assignments[0].canEdit,true);
  assert.equal(home.assignments[0].canDelete,false);
  assert.deepEqual(home.assignments[0].writableFields,['workGroupId']);
});
