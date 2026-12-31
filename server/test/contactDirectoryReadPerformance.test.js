'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

// 使用内存行集，保留真实目录规则、分组和跳转键计算。按请求计数，不依赖机器耗时。
const actor = { organizationId: 'org', personId: 'p0', assignmentId: 'a0', contextId: 'ctx' };
const people = Array.from({ length: 1000 }, (_, i) => ({
  personId: 'p' + i, membershipId: 'm' + i, hrId: 'h' + i, name: 'Person ' + i
}));
const jobs = people.map((person, i) => ({
  membershipId: person.membershipId, id: 'a' + i, departmentId: 'd', departmentName: 'Department'
}));
jobs.push({ ...jobs[1], id: 'second', departmentId: 'other', departmentName: 'Other' });
const rule = { id: 'rule', version: 1, enabled: 1, name: 'Directory', field_ids_json: ['email'],
  audience_json: [{ type: 'people', personIds: ['p0'] }], targets_json: [{ type: 'scope', departmentIds: ['d', 'other'] }] };
const connection = {
  async query(sql, params) {
    assert.equal(params[0], actor.organizationId);
    if (sql.includes('FROM hr_contact_directory_rules')) return [[rule]];
    if (sql.includes('FROM departments')) return [[{ id: 'd' }, { id: 'other' }]];
    if (sql.includes('FROM org_hr_profile_template_snapshot_fields')) return [[{ id: 'email', label: 'Email', type: 'text' }]];
    if (sql.includes('SELECT p.id AS personId')) return [people];
    if (sql.includes('SELECT a.id, a.membership_id')) return [jobs];
    if (sql.includes('SELECT a.id, m.person_id')) {
      assert.deepEqual(params, ['org', 'old']);
      return [[{ id: 'old', personId: 'p1' }]];
    }
    if (sql.includes('SELECT m.legacy_hr_id')) return [people.map((p, i) => ({ ...p, assignmentId: 'a' + i }))];
    if (sql.includes('FROM hr_profile_records')) {
      assert.deepEqual(params, ['org', params[1], 'email']);
      return [[{ hrId: params[1], fieldId: 'email', value: params[1] + '@example.org' }]];
    }
    if (/FROM (identities|assignment_natures|work_groups) WHERE/.test(sql)) return [[]];
    assert.fail(sql);
  }
};

test('通讯录读取只为命中的联系人生成跳转键，详情不再次计算全目录', async t => {
  const dbPath = require.resolve('../src/config/db');
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { withTransaction: fn => fn(connection) } };
  process.env.AUTH_IDENTITY_SECRET = crypto.randomBytes(32).toString('hex');
  const hmac = t.mock.method(require('../src/core/services/identityCrypto'), 'hmac');
  const directory = require('../src/core/models/contactDirectory');
  const { personReference } = require('../src/core/services/personReference');
  const calls = {};
  async function count(label, operation) {
    const before = hmac.mock.callCount();
    const result = await operation();
    calls[label] = hmac.mock.callCount() - before;
    return result;
  }
  const { links } = await count('links', () => directory.resolveLinks(actor, [
    { kind: 'person', id: 'p1' }, { kind: 'hr', id: 'h1' }, { kind: 'assignment', id: 'old' },
    { kind: 'assignment', id: 'second' }, { kind: 'person', id: 'missing' }
  ]));
  assert.deepEqual(links.map(link => link.ref), ['person:p1', 'hr:h1', 'assignment:old', 'assignment:second', 'person:missing']);
  assert.deepEqual(links[0].target, links[1].target);
  assert.deepEqual(links[0].target, links[2].target);
  assert.equal(links[4].target, null);
  const { contact } = await count('detail', () => directory.read(actor, { key: links[3].target.key }));
  assert.equal(contact.key, links[3].target.key);
  assert.equal(contact.departmentName, 'Other');
  assert.equal(contact.fields[0].value, 'h1@example.org');
  assert.deepEqual(contact.relatedPositions.map(item => item.key), [links[0].target.key]);

  const refs = [{ kind: 'reference', id: personReference('org', 'p1') }, { kind: 'person', id: 'p1' }];
  const mixed = await count('mixed', () => directory.resolveLinks(actor, refs));
  assert.deepEqual(mixed.links[0].target, mixed.links[1].target);
  assert.notEqual(mixed.links[0].target.key, links[0].target.key);
  const admin = { ...actor, role: 'admin' };
  const authorize = async db => assert.equal(db, connection);
  const direct = await count('admin', () => directory.resolveLinks(admin, [refs[1]], authorize));
  assert.deepEqual(direct.links[0].target, { kind: 'hr', hrId: 'h1' });
  assert.deepEqual((await directory.resolveLinks(admin, refs, authorize)).links[0].target, direct.links[0].target);
  assert.deepEqual(calls, { links: 2, detail: 4, mixed: people.length + 1, admin: 0 });

  await t.test('同时读取不同可见范围时，每次都按当前目录选择工作角色', async () => {
    const keys = await Promise.all(Array.from({ length: 12 }, async (_, index) => {
      const jobId = index % 2 ? 'second' : 'a1';
      const authorizeEntries = async db => {
        assert.equal(db, connection);
        return entries => entries.filter(item => item.assignment.id === jobId);
      };
      const result = await directory.resolveLinks(actor, [refs[1]], undefined, authorizeEntries);
      const key = result.links[0].target.key;
      const detail = await directory.read(actor, { key, authorizeEntries });
      assert.equal(detail.contact.departmentId, index % 2 ? 'other' : 'd');
      assert.deepEqual(detail.contact.relatedPositions, []);
      return key;
    }));
    assert.equal(new Set(keys).size, keys.length);
  });
});
