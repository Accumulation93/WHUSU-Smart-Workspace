'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const model = require('../src/core/models/calendar');
const actor = { organizationId: 'org', personId: 'p000', assignmentId: 'a0' };
const members = Array.from({ length: 1000 }, (_, i) => ({
  personId: 'p' + String(i).padStart(3, '0'), name: 'Member ' + i, membershipId: 'm' + i
}));
const jobs = Array.from({ length: 1100 }, (_, i) => ({
  id: 'a' + i, membershipId: 'm' + i % members.length, nature: 'staff', departmentId: 'd', identityCategoryId: 'i1'
}));
const department = JSON.stringify([{ type: 'scope', departmentIds: ['d'] }]);
const rules = Array.from({ length: 24 }, (_, i) => ({
  id: 'r' + i, name: 'Rule ' + i, version: 2, enabled: 1, actions_json: '["assign"]',
  audience_json: department, targets_json: department
}));
const named = { ...rules[0], targets_json: JSON.stringify([{ type: 'people', personIds: ['p099', 'p011', 'former'] }]) };

async function read({ rows = rules, action, manage = false, canArrange }) {
  const reads = { queries: 0, rules: 0, members: 0, jobs: 0 };
  const connection = { async query(sql, params) {
    reads.queries++;
    if (sql.includes('FROM system_config')) return [[{ timezone: 5.5 }]];
    assert.equal(params[0], actor.organizationId);
    if (sql.includes('FROM calendar_rules')) {
      assert.deepEqual(params, action ? ['org', 'r0'] : ['org']);
      const result = action ? rows.filter(row => row.id === params[1]) : rows;
      reads.rules += result.length;
      return [result];
    }
    if (sql.startsWith('SELECT p.id AS personId')) {
      const result = sql.includes('p.id IN (') ? members.filter(row => params[1].includes(row.personId)) : members;
      reads.members += result.length;
      return [result];
    }
    if (sql.startsWith('SELECT a.id,')) { reads.jobs += jobs.length; return [jobs]; }
    if (sql.includes('FROM departments')) return [[{ id: 'd' }]];
    if (sql.includes('FROM identities')) return [[{ id: 'i1' }]];
    if (sql.includes('FROM assignment_natures')) return [[{ id: 'staff' }]];
    if (/FROM (work_groups|identity_nature_links|identity_nature_states|org_hr_profile_template_snapshot_fields)/.test(sql)) return [[]];
    assert.fail(sql);
  } };
  pool.withTransaction = operation => operation(connection);
  const data = await model.configuration(actor, async (db, area) => {
    assert.equal(db, connection);
    assert.equal(area, action ? 'rules' : 'read');
    return { manage, rules: Boolean(action),
      eventAuthorization: canArrange == null ? null : { can: () => canArrange },
      ruleAuthorization: { scope: { sql: 'r.id = ?', params: ['r0'] }, can: operation => operation === 'read' || operation === action } };
  }, Boolean(action));
  assert.equal(data.timezoneOffset, 330);
  return { data, reads };
}

test('只读日历规则只回显当前范围点名的有效成员，不读取任职', async () => {
  for (const rows of [[], rules]) {
    const { data, reads } = await read({ action: 'read', rows });
    assert.deepEqual(data.people, []);
    assert.deepEqual(data.rules.map(rule => rule.id), rows.length ? ['r0'] : []);
    assert.deepEqual(reads, { queries: 9, rules: rows.length ? 1 : 0, members: 0, jobs: 0 });
  }
  const { data, reads } = await read({ action: 'read', rows: [{ ...named, enabled: 0 }] });
  assert.equal(data.rules[0].enabled, false);
  assert.deepEqual(data.people, [11, 99].map(i => ({ personId: members[i].personId, name: members[i].name, assignments: [] })));
  assert.deepEqual(reads, { queries: 10, rules: 1, members: 2, jobs: 0 });
});

test('可直接安排时跳过规则读取，编辑规则仍给出相同的完整候选和多任职顺序', async () => {
  const direct = await read({ manage: true });
  assert.deepEqual(direct.data.rules, []);
  assert.deepEqual(direct.data.people.map(person => person.personId), members.map(member => member.personId));
  assert.deepEqual(direct.data.people[0].assignments.map(job => job.id), ['a0', 'a1000']);
  assert.deepEqual(direct.reads, { queries: 10, rules: 0, members: 1000, jobs: 1100 });
  for (const action of ['create', 'update']) {
    const { data, reads } = await read({ action, canArrange: true, rows: [named] });
    assert.equal(data.canCreate, action === 'create');
    assert.equal(data.rules[0].canUpdate, action === 'update');
    assert.deepEqual(data.people, direct.data.people);
    assert.deepEqual(reads, { queries: 11, rules: 1, members: 1000, jobs: 1100 });
  }
});

test('日历管理入口可见但不能直接安排时仍计算普通成员可选范围', async () => {
  const { data, reads } = await read({ manage: true, canArrange: false, rows: [named] });
  assert.deepEqual(data.rules, []);
  assert.deepEqual(data.people.map(person => person.personId), ['p000', 'p011', 'p099']);
  assert.deepEqual(reads, { queries: 11, rules: 1, members: 1000, jobs: 1100 });
});
