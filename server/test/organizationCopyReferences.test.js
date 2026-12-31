'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const dbPath = require.resolve('../src/config/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {} };
const { adapter } = require('../src/core/models/organizationConfigCopy').batchSupport;
const directory = require('../src/core/models/contactDirectory');
const invalid = { code: 'config_copy_reference' };

test('无引用的配置接受省略、空值和空对象，不能携带额外映射', () => {
  for (const kind of ['authorization.schemes', 'venue.purposes', 'scoring.templates', 'hr.departments', 'hr.assignmentNatures']) {
    const { references } = adapter(kind);
    for (const value of [undefined, null, {}]) assert.deepEqual(references(value), {});
    for (const value of [[], '', 0, { a: 'target' }]) assert.throws(() => references(value), invalid);
    assert.notEqual(references({}), references({}));
  }
  assert.deepEqual(adapter('hr.workGroups').references({ departmentId: 'd' }), { departmentId: 'd' });
});

for (const [kind, limit] of [['audit.templates', 20000], ['venue.approvals', 1000]]) {
  const model = adapter(kind);
  test(kind + ' 按键排序，保留各自的引用上限', () => {
    const raw = { z: 'd2', a: 'd1' };
    assert.deepEqual(Object.entries(model.references(raw)), [['a', 'd1'], ['z', 'd2']]);
    assert.deepEqual(Object.keys(raw), ['z', 'a']);
    for (const value of [null, [], { a: 2 }, { 'bad key': 'd' }, { a: 'd'.repeat(65) }]) {
      assert.throws(() => model.references(value), invalid);
    }
    const full = Object.fromEntries(Array.from({ length: limit }, (_, i) => ['r' + i, 'target']));
    assert.equal(Object.keys(model.references(full)).length, limit);
    assert.throws(() => model.references({ ...full, more: 'target' }), invalid);
  });

  test(kind + ' 仅从目标组织对应类型解析映射，保留各自的条件顺序', async t => {
    const venue = kind === 'venue.approvals';
    const references = ['z', 'a'].map(token => ({ token, kind: 'department', label: token }));
    const scope = { departmentScope: 'specific', specificDepartmentId: 'z,a', identityScope: 'all', workGroupScope: 'all' };
    const condition = { ...scope, conditionType: 'identity_scope' };
    const payload = venue ? {
      name: 'Flow', venueReference: 'v', allowUserSelect: false, allowDesignateFirst: false, allowDesignateNext: false,
      references: [{ token: 'v', kind: 'venue', label: 'Room' }, ...references],
      steps: [{ name: 'Step', approvalMode: 'hr_rule', rules: [scope] }]
    } : {
      name: 'Template', description: '', references, starterConditions: [condition],
      steps: [{ name: 'Step', actionType: 'pass', allowApproverDesignation: false, conditions: [condition] }]
    };
    const mapping = model.references({ z: 'd2', a: 'd1', ...(venue ? { v: 'room' } : {}) });
    const inserted = [];
    const connection = { async query(sql, params) {
      if (sql.includes('FROM venues WHERE')) {
        assert.deepEqual(params, ['room']);
        return [[{ id: 'room' }]];
      }
      if (sql.startsWith('INSERT INTO ')) {
        assert.equal(params[1], 'target-org');
        inserted.push(params);
      } else assert.equal(params[0], 'target-org');
      return [[]];
    } };
    t.mock.method(directory, 'catalog', async (db, orgId, lock) => {
      assert.equal(db, connection);
      assert.equal(orgId, 'target-org');
      assert.equal(lock, true);
      return { departments: [{ id: 'd1' }, { id: 'd2' }], identities: [{ id: 'i1' }], workGroups: [], people: [] };
    });
    const create = values => model.create(connection, 'target-org', payload, values, { contextId: 'ctx' });
    await assert.rejects(create({ ...mapping, z: 'i1' }), invalid);
    assert.equal(inserted.length, 0);
    await create(mapping);
    assert.equal(inserted.length, 3);
    assert.equal(inserted[2][venue ? 5 : 8], venue ? 'd2,d1' : 'd1,d2');
  });
}
