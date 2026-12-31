'use strict';

// 验证真实模型向请求日志提交的变动。数据库与权限依赖使用内存替身，不代替数据库集成测试。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const { randomUUID } = require('node:crypto');
const audit = require('../src/utils/operationContext');

function load(relative, dependencies) {
  const filename = require.resolve('../src/core/' + relative);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  const originalRequire = loaded.require.bind(loaded);
  loaded.require = name => Object.hasOwn(dependencies, name) ? dependencies[name] : originalRequire(name);
  loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
  return loaded.exports;
}

function run(query, work) {
  return audit.runAudit('/api/local-test', () => assert.fail('unexpected late write'), async () => {
    const state = audit.currentAudit();
    const connection = {
      async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
      async query(statement, params) {
        const sql = statement.trim().replace(/\s+/g, ' ');
        const rows = query(sql, params);
        if (rows !== undefined) return [rows];
        if (sql.startsWith('SELECT org_id FROM organization_dictionary_locks')) return [[{ org_id: 'org-a' }]];
        if (sql.startsWith('SELECT')) assert.fail(sql);
        return [{ affectedRows: 1 }];
      }
    };
    audit.observeTransactions(connection);
    const pool = {
      query: connection.query,
      async getConnection() { return connection; },
      async withTransaction(callback) {
        const count = state.changes.length;
        await connection.beginTransaction();
        try {
          const result = await callback(connection);
          assert.equal(state.changes.length, count, '提交之前不能产生已生效的操作记录');
          await connection.commit();
          return result;
        } catch (error) {
          await connection.rollback();
          throw error;
        }
      }
    };
    const auth = { async requireWrite(conn, kind, action, id, org) {
      assert.equal(conn, connection);
      assert.equal(org, 'org-a');
    } };
    const common = { '../../config/db': pool, './dictionaryAuthorization': auth, '../models/dictionaryAuthorization': auth };
    const usage = load('services/dictionaryUsage', common);
    const model = (name, overrides = {}) => load('models/' + name, { ...common, '../services/dictionaryUsage': usage, ...overrides });
    await work({ state, pool, model, usage });
    assert.doesNotMatch(JSON.stringify(state.changes), /private|hr\.people|reviewer/);
    return state;
  });
}

const actor = { organizationId: 'org-a', contextId: 'private-context' };
const policy = { id: 'rule-a', organizationId: actor.organizationId, enabled: true, effect: 'allow',
  subjects: [{ kind: 'assignments', ids: ['private-position'] }], capabilities: ['hr.people.read'],
  scopes: [{ kind: 'organization' }], fields: null, startsAt: null, endsAt: null };

function authorization(model) {
  return model('authorization', {
    './authorizationCandidates': {}, './authorizationGrantSources': {}, './authorizationLegacyVerification': {},
    './authorizationRoleBackfill': { activeRole: () => '1=1' }, './authorizationRelationshipRole': { read: async () => null },
    './authorizationAllocationCompatibility': { sync: async () => {} }
  });
}

test('两份授权日志均只保留经办人和关联编号，回滚不进入请求日志', async () => {
  const statements = [];
  const state = await run((sql, params) => {
    assert.match(sql, /^INSERT INTO authorization_changes/);
    assert.doesNotMatch(sql, /before_json|after_json/);
    statements.push(params);
  }, async ({ model, pool }) => {
    const { recordChange } = authorization(model);
    const rule = { version: 2, name: 'private-name', policy };
    await pool.withTransaction(async conn => {
      const emit = (action, before, after) => recordChange(conn, actor, 'org-a', action, 'rule-a', before, after);
      await emit('rule_create', null, rule);
      await emit('rule_update', rule, { ...rule, version: 3, policy: { ...policy, effect: 'deny', enabled: false } });
      await emit('rule_delete', rule, null);
      await emit('scheme_draft', { version: 1, published_version: 0, draft_capabilities_json: 'private-broken' },
        { version: 2, publishedVersion: 0, capabilities: [] });
      await emit('delegation_update', null, { ...rule, policy: null, envelope: policy, subjects: policy.subjects, enabled: false });
    });
    await assert.rejects(pool.withTransaction(async conn => {
      await recordChange(conn, actor, 'org-a', 'rule_delete', 'rolled-back', rule, null);
      throw new Error('rollback');
    }), /rollback/);
  });
  assert.equal(statements.length, 6);
  assert.ok(statements.every(row => row.length === 5 && row[1] === 'org-a' && row[2] === actor.contextId));
  assert.doesNotMatch(JSON.stringify(statements), /private-name|private-position|hr\.people/);
  assert.equal(state.rolledBack, 1);
  assert.equal(state.changes.length, 5);
  assert.deepEqual(state.changes, [
    { entity: 'authorization_rule', id: 'rule-a', action: 'rule_create' },
    { entity: 'authorization_rule', id: 'rule-a', action: 'rule_update' },
    { entity: 'authorization_rule', id: 'rule-a', action: 'rule_delete' },
    { entity: 'authorization_scheme', id: 'rule-a', action: 'scheme_draft' },
    { entity: 'authorization_delegation', id: 'rule-a', action: 'delegation_update' }
  ]);
});

test('方案发布和恢复返回准确版本和联动总数，日志超出上限时仍保留方案编号', async () => {
  for (const restore of [false, true]) {
    const state = await run(sql => {
      if (sql.includes('FROM organizations ')) return [{ id: 'org-a' }];
      if (sql.includes('FROM authorization_organizations ')) return [{ revision: 5 }];
      if (sql.includes('FROM authorization_schemes ')) return [{ id: 'scheme-a', version: 3, published_version: 2,
        draft_capabilities_json: JSON.stringify(policy.capabilities) }];
      if (sql.includes('FROM authorization_scheme_versions ')) return [{ capabilities_json: policy.capabilities }];
      if (sql.includes('FROM authorization_rules ')) return Array.from({ length: 26 }, (_, i) =>
        ({ id: 'rule-' + i, version: 8, policy_json: { ...policy, id: 'rule-' + i } }));
    }, async ({ model }) => {
      const result = await authorization(model).publishScheme({ id: 'scheme-a', version: 3, expectedRevision: 5,
        ...(restore ? { restoreVersion: 1 } : {}) }, 'org-a', {
        authorize: async () => actor, validateChange: async () => {}, validateReferences: async () => {}
      });
      assert.deepEqual(result, { id: 'scheme-a', version: 4, publishedVersion: 3, affectedRules: 26 });
    });
    assert.equal(state.truncated, true);
    assert.equal(state.changes.length, 24);
    assert.deepEqual(state.changes[0], { entity: 'authorization_scheme', id: 'scheme-a',
      action: restore ? 'scheme_restore' : 'scheme_publish' });
    assert.deepEqual(state.changes[1], { entity: 'authorization_rule', id: 'rule-0', action: 'scheme_rule_update' });
    assert.ok(state.changes.every(item => !('before' in item) && !('after' in item)));
  }
});

const definition = { name: 'private-name', description: 'private-description', organizationId: 'org-a' };
test('部门和职能组记录改名、说明和归属变动，使用已锁定的数据', async () => {
  const state = await run(sql => {
    if (sql.includes('name=? FOR UPDATE') || sql.includes('WHERE department_id = ?')) return [];
    if (sql.startsWith('SELECT id,name,description FROM departments')) return [{ id: 'dep-a', name: 'old', description: definition.description }];
    if (sql.startsWith('SELECT id FROM departments')) return [{ id: 'dep-b' }];
    if (sql.startsWith('SELECT id, department_id, name, description')) return [{ id: 'group-a', name: definition.name, department_id: 'dep-a' }];
    if (sql.includes('FROM membership_assignments')) return [];
  }, async ({ model, usage }) => {
    const department = model('dictionaryDefinition');
    await department.save('department', { ...definition, newId: 'dep-b' });
    await department.save('department', { ...definition, id: 'dep-a' });
    await usage.saveWorkGroupDefinition({ ...definition, newId: 'group-b', departmentId: 'dep-b' });
    await usage.saveWorkGroupDefinition({ ...definition, id: 'group-a', departmentId: 'dep-b' });
  });
  assert.deepEqual(state.changes.map(item => item.id), ['dep-b', 'dep-a', 'group-b', 'group-a']);
  assert.deepEqual(state.changes[0].before, { exists: false });
  assert.deepEqual(state.changes[1].after, { exists: true, nameChanged: true, descriptionChanged: false });
  assert.deepEqual(state.changes[2].after, { exists: true, departmentId: 'dep-b' });
  assert.deepEqual(state.changes[3].before, { exists: true, departmentId: 'dep-a' });
  assert.deepEqual(state.changes[3].after, { exists: true, nameChanged: false, descriptionChanged: true,
    departmentChanged: true, departmentId: 'dep-b' });
});

test('三类字典只记录实际删除的条目，删除落空不产生变动', async () => {
  for (const kind of ['department', 'work_group', 'identity']) {
    const state = await run((sql, params) => {
      if (/^SELECT id FROM (departments|work_groups|identities) WHERE id = \?/.test(sql)) return [{ id: params[0] }];
      if (sql.startsWith('SELECT')) return [];
      if (sql.startsWith('DELETE') && params[0] === 'missing') return { affectedRows: 0 };
    }, async ({ usage }) => {
      assert.equal((await usage.deleteUnused(kind, 'missing', 'org-a')).status, 'not_found');
      assert.equal((await usage.deleteUnused(kind, 'target-a', 'org-a')).status, 'success');
    });
    assert.deepEqual(state.changes, [{ entity: kind, id: 'target-a', action: 'delete',
      before: { exists: true }, after: { exists: false } }]);
  }
});

test('身份预览无写入，合并记录配置数和真实版本，兼容未创建版本行的旧身份', async () => {
  const original = process.env.AUTH_IDENTITY_SECRET;
  process.env.AUTH_IDENTITY_SECRET = randomUUID();
  try {
    for (const version of [null, 4]) {
      const state = await run(sql => {
        if (sql.includes('FROM identities')) return [{ ...definition, id: 'identity-a' }];
        if (sql.includes('FROM identity_nature_states')) return version ? [{ version }] : [];
        if (sql.includes('FROM identity_nature_links')) return [{ nature_id: 'private-a' }];
        if (sql.includes('FROM assignment_natures')) return [{ id: 'private-a' }, { id: 'private-b' }];
        if (sql.includes('FROM authorization_organizations')) return [{ revision: 1 }];
      }, async ({ model, state }) => {
        const identity = model('identityNature', { './identityNatureEligibility': { isEnabled: async () => true },
          './identityNatureImpact': { collect: async () => ({ usages: [], affectedAssignmentIds: [], records: [] }) } });
        const input = { ...definition, natureIds: ['private-b'], newId: 'ignored' };
        const { preview } = await identity.save({ ...input, preview: true });
        assert.deepEqual(state.changes, []);
        await identity.save({ ...input, impactToken: preview.impactToken });
      });
      assert.deepEqual(state.changes, [{ entity: 'identity', id: 'identity-a', action: 'merge',
        before: { exists: true, version, natureCount: 1 }, after: { exists: true, version: (version ?? 0) + 1,
          natureCount: 2, nameChanged: false, descriptionChanged: false } }]);
    }
  } finally {
    if (original === undefined) delete process.env.AUTH_IDENTITY_SECRET;
    else process.env.AUTH_IDENTITY_SECRET = original;
  }
});

const table = {
  headers: ['name', 'studentId', 'department', 'identity', 'workGroup', 'profile'],
  rows: [['private-name', 'private-student', 'private-department', 'private-identity', 'private-group', 'private-value']],
  basicMapping: { name: 0, studentId: 1, department: 2, identity: 3, workGroup: 4 },
  extensionMapping: [{ fieldId: 'field-a', columnIndex: 5 }]
};
const importer = { ...actor, personId: 'private-reviewer' };

function importQueries(sql) {
  if (sql.includes('FROM org_hr_profile_template_snapshots')) return [{ id: 'template-a' }];
  if (sql.includes('FROM org_hr_profile_template_snapshot_fields')) return [{ id: 'field-a', label: 'profile', type: 'text' }];
  if (sql.includes('FROM assignment_natures')) return [{ id: 'staff', name: 'staff' }];
  if (sql.includes('FROM organization_dictionary_locks')) return [{ org_id: 'org-a' }];
  if (sql.startsWith('SELECT')) return [];
}

function checkImported(changes) {
  assert.deepEqual(changes.map(item => item.entity), ['department', 'identity', 'work_group', 'hr_profile_review']);
  assert.equal(changes[2].after.departmentId, changes[0].id);
  for (const item of changes.slice(0, 3)) {
    assert.equal(item.action, 'create');
    assert.equal(item.before.exists, false);
    assert.equal(item.after.exists, true);
  }
  assert.equal(changes[3].action, 'maintained');
  assert.ok(changes[3].id);
  assert.deepEqual(Object.keys(changes[3]).sort(), ['action', 'entity', 'id']);
}

test('旧版导入保留原响应，日志仅含三类新增字典和资料状态', async () => {
  const state = await run(importQueries, async ({ model }) => {
    const legacy = model('hrTableImport', {
      './hrProfileReviewEvent': model('hrProfileReviewEvent'),
      './authorizationBusinessRoute': { requireLegacyWrite: async () => {} },
      './unifiedIdentity': { normalizeStudentId: value => value, syncLegacyHrRecords: async () => {} }
    });
    const result = await legacy.importHrTable(table, 'org-a', importer);
    assert.equal(result.status, 'success');
    assert.equal(result.count, 1);
  });
  checkImported(state.changes);
});

test('新版导入区分预览、执行、重复读取，已提交的记录不重复计入', async () => {
  let preview;
  let person;
  let membership;
  const state = await run((sql, params) => {
    if (sql.startsWith('INSERT INTO hr_import_previews')) {
      preview = { id: params[0], input_json: params[4], plan_json: params[5], context_hash: params[6], status: 'preview' };
    }
    if (sql.startsWith('SELECT * FROM hr_import_previews')) return [preview];
    if (sql.startsWith('UPDATE hr_import_previews')) Object.assign(preview, { status: 'done', result_json: params[1] });
    if (sql.startsWith('INSERT INTO persons')) person = { id: params[0], name: params[1], student_id: params[2], status: 'active' };
    if (sql.startsWith('INSERT INTO organization_memberships')) membership = {
      id: params[0], person_id: params[1], legacy_hr_id: params[3], status: 'active'
    };
    if (person && sql.includes('FROM persons WHERE')) return [person];
    if (membership && sql.includes('FROM organization_memberships WHERE')) return [membership];
    return importQueries(sql);
  }, async ({ model, state }) => {
    const current = model('hrImportV2', {
      './hrProfileReviewEvent': model('hrProfileReviewEvent'), '../../utils/excelFile': {},
      './identityNature': { assertAssignment: async () => {} },
      './unifiedIdentity': { lockActiveBusinessSubjects: async () => {}, normalizeStudentId: value => value,
        validateAssignmentReferences: async () => {}, appendAuditEvent: async () => {}, refreshLegacyHrCompatibilitySnapshot: async () => {} }
    });
    const authorize = async () => ({ effective: { keys: ['hr.import', 'hr.people', 'hr.departments', 'hr.identities', 'hr.work_groups'] } });
    const input = { ...table, schemaVersion: 2, defaultNature: 'staff', decisions: { rows: { 2: { mode: 'new' } } } };
    await current.preview(input, importer, authorize);
    input.decisions.dictionaries = JSON.parse(preview.plan_json).dictionaries.map(item => item.key);
    const confirmed = await current.preview(input, importer, authorize);
    assert.equal(confirmed.summary.canExecute, true);
    assert.deepEqual(state.changes.map(item => item.action), ['preview', 'preview']);
    const request = { previewId: confirmed.previewId, requestId: 'private-request-id' };
    const result = await current.execute(request, importer, authorize);
    assert.equal(result.status, 'success');
    assert.equal(result.saved[0].hrId, membership.legacy_hr_id);
    assert.deepEqual(await current.execute(request, importer, authorize), result);
  });
  assert.equal(state.changes[2].id, preview.id);
  assert.deepEqual(state.changes[2], { entity: 'hr_import', id: preview.id, action: 'execute' });
  checkImported(state.changes.slice(3));
  assert.equal(state.changes[4].after.natureCount, 1);
});
