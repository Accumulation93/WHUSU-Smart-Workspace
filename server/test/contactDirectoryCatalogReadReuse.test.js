'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const directory = require('../src/core/models/contactDirectory');
const policy = require('../src/core/services/contactDirectoryPolicy');

const people = Array.from({ length: 1000 }, (_, i) => ({
  personId: 'p' + String(i).padStart(3, '0'), name: 'Member ' + i, membershipId: 'm' + i, hrId: 'h' + i
}));
const jobs = Array.from({ length: 1100 }, (_, i) => ({
  membershipId: people[i % people.length].membershipId, id: 'a' + i, nature: 'staff', assignmentNatureName: 'Staff',
  departmentId: 'd', departmentName: 'Department', identityCategoryId: 'i1', identityCategoryName: 'Member',
  workGroupId: i % 2 ? 'w' : null, workGroupName: i % 2 ? 'Group' : null
}));
const scope = [{ type: 'scope', departmentIds: ['d'] }];
const base = { id: 'r', name: 'Directory', version: 2, enabled: 1, field_ids_json: ['email'],
  audience_json: scope, targets_json: scope };
const named = { ...base, enabled: 0, audience_json: [{ type: 'people', personIds: ['p099'] }],
  targets_json: [{ type: 'people', personIds: ['p011', 'p099', 'former'] }] };

// 重放同一组织的查询，分别统计返回到模型的成员行和任职行。
async function load(rules, capability, empty = false) {
  const reads = { queries: 0, members: 0, assignments: 0 };
  const connection = { async query(sql, params) {
    reads.queries++;
    assert.equal(params[0], 'org');
    if (sql.startsWith('SELECT a.id,')) {
      if (empty) return [[]];
      reads.assignments += jobs.length;
      return [jobs];
    }
    if (sql.includes('FROM hr_contact_directory_rules')) return [rules];
    if (sql.includes('FROM departments')) return [[{ id: 'd', name: 'Department' }]];
    if (sql.includes('FROM identities')) return [[{ id: 'i1', name: 'Member' }]];
    if (sql.includes('FROM identity_nature_links')) return [[{ identity_id: 'i1', nature_id: 'staff' }]];
    if (sql.includes('FROM identity_nature_states')) return [[{ identity_id: 'i1', version: 2 }]];
    if (sql.includes('FROM assignment_natures')) return [[{ id: 'staff', name: 'Staff' }]];
    if (sql.includes('FROM work_groups')) return [[{ id: 'w', name: 'Group', departmentId: 'd' }]];
    if (sql.includes('FROM org_hr_profile_template_snapshot_fields')) return [[{ id: 'email', label: 'Email', type: 'text' }]];
    if (sql.startsWith('SELECT p.id AS personId')) {
      assert.match(sql, /p.status = 'active'.*m.org_id = \?.*m.status = 'active'.*ORDER BY p.id/s);
      let rows = empty ? [] : people;
      if (sql.includes('p.id IN (')) {
        const ids = params.slice(1).flat();
        assert.deepEqual(ids.sort(), ['former', 'p011', 'p099']);
        rows = rows.filter(person => ids.includes(person.personId));
      }
      reads.members += rows.length;
      return [rows];
    }
    assert.fail(sql);
  } };
  pool.withTransaction = operation => operation(connection);
  const data = await directory.configuration('org', async (db, request) => {
    assert.equal(db, connection);
    assert.deepEqual(request, { action: 'read', ids: [] });
    return { can: action => action === 'read' || action === capability };
  });
  return { data, reads };
}

test('只读配置没有点名时跳过成员和任职查询，空规则仍返回完整字典', async () => {
  for (const rules of [[], [base]]) {
    const { data, reads } = await load(rules);
    assert.deepEqual(data.people, []);
    assert.equal(data.rules.length, rules.length);
    assert.deepEqual(data.identities, [{ id: 'i1', name: 'Member', natureIds: ['staff'], version: 2, configurationStatus: 'ready' }]);
    assert.deepEqual(reads, { queries: 8, members: 0, assignments: 0 });
  }
});

test('旧规则只读回显按人员原顺序去重，保留离任人员的规则引用，不返回额外资料', async () => {
  const { data, reads } = await load([named]);
  assert.deepEqual(data.people, [11, 99].map(i => ({ personId: people[i].personId, name: people[i].name, assignments: [] })));
  assert.deepEqual(data.rules, [{ id: 'r', name: 'Directory', version: 2, enabled: false, fieldIds: ['email'],
    audience: named.audience_json, targets: named.targets_json, canUpdate: false, canDelete: false }]);
  assert.deepEqual(reads, { queries: 9, members: 2, assignments: 0 });
});

test('空目录和有成员的目录同时读取时各自展示规则，不复用其他请求的候选', async () => {
  const [empty, limited, editable] = await Promise.all([load([named], 'read', true), load([named], 'read'), load([named], 'update', true)]);
  assert.deepEqual(empty.data, { ...limited.data, people: [] });
  assert.deepEqual(editable.data, { ...empty.data, rules: [{ ...empty.data.rules[0], canUpdate: true }] });
  assert.equal(limited.data.people.length, 2);
});

test('有创建或修改权限时仍给出完整候选，保留多任职顺序、空职能组和相同展示字段', async () => {
  const { data: summary } = await load([named]);
  const expected = people.map(({ personId, name }) => ({ personId, name, assignments: [] }));
  jobs.forEach(({ membershipId, assignmentNatureName, ...display }, i) => expected[i % people.length].assignments.push(display));
  for (const capability of ['update', 'create']) {
    const { data, reads } = await load([named], capability);
    assert.deepEqual(data, { ...summary, canCreate: capability === 'create', people: expected,
      rules: [{ ...summary.rules[0], canUpdate: capability === 'update' }] });
    assert.deepEqual(reads, { queries: 10, members: 1000, assignments: 1100 });
  }
});

test('多条规则共用一次身份与性质索引，目录更新后重新读取，无组合条件时不建索引', () => {
  let reads = 0;
  const ids = Array.from({ length: 20 }, (_, i) => 'i' + i);
  const rows = people.map((person, i) => ({ ...person, assignments: [jobs[i]] }));
  const catalog = { people: rows, fields: [{ id: 'email' }], natureIds: ['staff'], departmentIds: ['d'],
    identityCategoryIds: ids, workGroupIds: [], identities: ids.map(id => ({ get id() { reads++; return id; }, natureIds: ['staff'] })) };
  const conditions = id => [{ type: 'scope', natureIds: ['staff'], identityCategoryIds: [id] }];
  const rules = ids.slice(0, 12).map((id, i) => ({ id: 'r' + i, version: 1, enabled: true, name: 'Rule', fieldIds: ['email'],
    audience: conditions(id), targets: conditions('i1') }));
  const visible = list => policy.grants(list, rows, { personId: rows[1].personId, assignment: jobs[1] }, catalog);
  const expected = rows.map((person, i) => ({ person, assignment: jobs[i], fieldIds: ['email'] }));
  assert.deepEqual(visible(rules), expected);
  assert.equal(reads, 20);
  catalog.identities[1] = { get id() { reads++; return 'i1'; }, natureIds: ['other'] };
  assert.deepEqual(visible(rules), []);
  assert.equal(reads, 40);
  assert.deepEqual(visible([{ ...rules[0], audience: scope, targets: scope }]), expected);
  assert.equal(reads, 40);
});
