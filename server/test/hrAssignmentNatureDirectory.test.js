'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function load(file, dependencies) {
  const entry = path.resolve(__dirname, '../src/core', file + '.js');
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(entry, 'utf8'), {
    module, require: name => dependencies[name] || {}
  }, { filename: entry });
  return module.exports;
}

function fixture(enforced) {
  const routes = {};
  const orgs = ['a', 'b', 'readonly'];
  const assignments = orgs.map(org => ({
    id: 'job-' + org, org_id: org, membership_id: 'm-' + org, assignment_kind: 'kind-' + org,
    department_id: 'department-' + org, identity_id: 'identity-' + org,
    department_name: 'renamed department', identity_name: 'renamed identity', work_group_id: ''
  }));
  const memberships = orgs.map(org => ({ org_id: org, legacy_hr_id: 'hr-' + org,
    membership_id: 'm-' + org, membership_status: 'active' }));
  const person = { id: 'person' };
  const overview = {
    async resolvePersonByLegacyHrId() { return person; },
    async listPersonIdentityData(_, readable, editable) {
      assert.deepEqual(Array.from(readable), orgs);
      assert.deepEqual(Array.from(editable), enforced ? ['a'] : ['a', 'b']);
      const dictionaries = { departments: [], assignmentNatures: [], identities: [], workGroups: [] };
      for (const org of editable) {
        const extra = { org_id: org, privateField: 'private', version: 123, configurationStatus: 'ready' };
        dictionaries.identities.push({ ...extra, id: 'identity-' + org, name: 'renamed identity', natureIds: ['kind-' + org] },
          { ...extra, id: 'other-' + org, name: 'other', natureIds: [] });
        dictionaries.departments.push({ ...extra, id: 'department-' + org, name: 'renamed department', natureIds: ['private'] });
        dictionaries.assignmentNatures.push({ ...extra, id: 'kind-' + org, name: 'renamed nature' });
        dictionaries.workGroups.push({ ...extra, id: 'group-' + org, name: 'renamed group', department_id: 'department-' + org });
      }
      return { dictionaries, person, memberships, assignments, grants: [] };
    }
  };
  const session = {
    mode: 'enforced', actor: { role: 'admin', isSuper: true }, unifiedIdentity: true,
    queryScope() { return { sql: '1', params: [] }; }, hasExplicitEntry() { return false; },
    check({ capability, resource }) {
      if (capability === 'hr.people.read') return { allowed: true, fields: ['assignments'] };
      if (capability === 'hr.assignments.update' && resource.organizationId === 'a') {
        return { allowed: true, fields: ['workGroupId'] };
      }
      return { allowed: false, fields: [] };
    }
  };
  const connection = {
    async query(sql, [org] = []) {
      if (sql.startsWith('SELECT id FROM organizations')) return [orgs.map(id => ({ id }))];
      const job = assignments.find(row => row.org_id === org);
      return [[{ ...memberships.find(row => row.org_id === org), id: 'hr-' + org, person_id: person.id,
        assignment_id: job.id, assignment_kind: job.assignment_kind, assignment_valid: 1, assignment_configured: 1,
        assignment_department_id: job.department_id, assignment_identity_id: job.identity_id,
        assignment_identity_name: job.identity_name, assignment_department_name: job.department_name,
        assignment_work_group_id: job.work_group_id }]];
    }
  };
  const shared = { '../../utils/helpers': { safeString: value => String(value || '').trim() } };
  const authorization = load('models/hrAuthorization', {
    ...shared, '../../config/db': { withTransaction: run => run(connection) },
    '../services/authorizationSession': { createAuthorizationSession: () => session, createActorAuthorizationSession: () => session },
    './personIdentityOverview': overview, './identityNatureEligibility': { assignmentPredicate: () => '1' },
    '../services/authorizationIdentityModel': { superAssignmentId: (_, org) => 'admin-' + org }
  });
  load('routes/hr', {
    ...shared, express: { Router: () => ({ post(route, fn) { routes[route] = fn; } }) },
    '../models/hrAuthorization': authorization, '../models/personIdentityOverview': overview,
    '../models/unifiedIdentity': { buildAssignmentLabel: row => row.identity_name },
    '../services/adminOrganizationAccess': {
      listAdminOrganizationAccess: () => orgs.map(organizationId => ({
        organizationId, canReadAssignments: true, canEditAssignments: organizationId !== 'readonly'
      }))
    }
  });
  return async () => {
    let response;
    await routes['/listPersonIdentities']({ body: { hrId: 'hr-a' }, authContext: { organizationId: 'a' },
      unifiedAuthorization: enforced ? { reference: { organizationId: 'a' } } : null
    }, { json(data) { response = JSON.parse(JSON.stringify(data)); } });
    return response;
  };
}

for (const enforced of [true, false]) {
  test((enforced ? '统一授权' : '旧版授权') + '按组织保留可编辑岗位的身份性质，未关联身份保持为空', async () => {
    const { organizations } = await fixture(enforced)();
    assert.deepEqual(organizations.map(row => row.organizationId), ['a', 'b', 'readonly']);
    for (const row of organizations) {
      const { organizationId: org, dictionaries, assignments } = row;
      const editable = org === 'a' || (!enforced && org === 'b');
      assert.equal(row.canEditAssignments, editable);
      if (enforced) {
        assert.equal(assignments[0].canEdit, editable);
        assert.equal(assignments[0].canDelete, false);
        assert.equal(row.canAddAssignment, false);
        assert.deepEqual(assignments[0].writableFields, editable ? ['workGroupId'] : []);
      }
      if (!editable) {
        assert.ok(Object.values(dictionaries).every(list => !list.length));
        continue;
      }
      assert.deepEqual(dictionaries.identities, [
        { id: 'identity-' + org, name: 'renamed identity', natureIds: ['kind-' + org] },
        { id: 'other-' + org, name: 'other', natureIds: [] }
      ]);
      assert.deepEqual(dictionaries.identityCategories, dictionaries.identities);
      assert.deepEqual(dictionaries.departments, [{ id: 'department-' + org, name: 'renamed department' }]);
      assert.deepEqual(dictionaries.workGroups, [{ id: 'group-' + org, name: 'renamed group', departmentId: 'department-' + org }]);
      assert.deepEqual(dictionaries.assignmentNatures, [{ id: 'kind-' + org, name: 'renamed nature' }]);
    }
  });
}
