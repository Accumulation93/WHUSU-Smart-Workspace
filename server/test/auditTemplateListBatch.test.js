'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

// 模拟当前成员和数据库。不连接外部服务，直接调用两个列表的 Express 处理函数。
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const steps = require('../src/modules/audit/models/auditFlowTemplateStep');
const management = require('../src/modules/audit/models/auditManagementAuthorization');
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user' } });
require('../src/modules/audit/services/auditAssignmentContext').resolveActorAssignment = async () => ({ identity_id: 'student' });
const admin = require('../src/modules/audit/routes/auditAdmin');
const user = require('../src/modules/audit/routes/auditUser');
const orgId = 'org-a';
const regular = Array.from({ length: 64 }, (_, i) => ({ id: 'template-' + i, name: 'T' + i, starter_type: 'self', is_active: 1 }));
const unavailable = [
  { id: 'other', is_active: 1, starter_type: 'identity', starter_identity_id: 'staff' },
  { id: 'inactive', is_active: 0, starter_type: 'self' }
];
const noSteps = { id: 'no-steps', is_active: 1, starter_type: 'self' };
const templates = regular.concat(unavailable, noSteps, { id: 'no-conditions', is_active: 1, starter_type: 'self' });

async function list(router, entries) {
  const isAdmin = router === admin;
  const path = isAdmin ? '/listAuditFlowTemplates' : '/listAvailableFlowTemplates';
  const handler = router.stack.find(item => item.route?.path === path).route.stack[0].handle;
  const reads = [];
  const connection = {};
  pool.withTransaction = run => run(connection);
  management.session = async (db, org) => {
    assert.equal(db, connection);
    assert.equal(org, orgId);
    return null;
  };
  connection.query = pool.query = async function(sql, [keys, org]) {
    assert.equal(this, isAdmin ? connection : pool);
    if (sql.includes('FROM audit_flow_templates ')) {
      assert.equal(keys, orgId);
      if (!isAdmin) assert.match(sql, /is_active = 1/);
      return [entries.filter(item => isAdmin || item.is_active)];
    }
    assert.equal(org, orgId);
    assert.match(sql, /org_id = \?/);
    assert.match(sql, /ORDER BY (s\.)?sort_order/);
    const ids = Array.isArray(keys) ? keys : [keys];
    reads.push(ids);
    // 不同模板的同序号步骤、不同步骤的同序号条件交错返回，不能靠相邻位置拼接。
    if (sql.includes('FROM audit_flow_template_steps ')) {
      if (Array.isArray(keys)) assert.match(sql, /t\.org_id = s\.org_id/);
      return [[1, 2, 3].flatMap(sort_order => ids.filter(id => id !== 'no-steps').map(id => ({
        id: id + '-' + sort_order, template_key: id, template_id: id, sort_order, action_type: 'pass'
      })))];
    }
    assert.match(sql, /FROM audit_flow_template_step_conditions /);
    return [[1, 2].flatMap(sort_order => ids.filter(id => !id.startsWith('no-conditions-')).map(id => ({
      id: id + '-' + sort_order, template_step_id: id, sort_order, condition_type: 'submitter'
    })))];
  };
  let response;
  await orgStorage.run(orgId, () => handler({ body: {}, unifiedAuthorization: { reference: { organizationId: orgId } } },
    { json(body) { response = body; } }));
  assert.equal(response.status, 'success', response.message);
  return { response, reads };
}

test('审核模板列表与逐模板读取等价，步骤和条件各查询一次', async t => {
  const previous = t.mock.method(steps, 'getGroupedByTemplateIds', async (ids, db) => {
    const grouped = new Map();
    for (const id of ids) grouped.set(id, await steps.getByTemplateId(id, db));
    return grouped;
  });
  const oldAdmin = await list(admin, templates);
  const oldUser = await list(user, templates);
  previous.mock.restore();
  const currentAdmin = await list(admin, templates);
  const currentUser = await list(user, templates);
  assert.deepEqual(currentAdmin.response, oldAdmin.response);
  assert.deepEqual(currentUser.response, oldUser.response);
  assert.deepEqual([oldAdmin.reads.length, oldUser.reads.length], [135, 131]);
  assert.deepEqual([currentAdmin.reads.length, currentUser.reads.length], [2, 2]);
  assert.deepEqual(currentAdmin.reads[0], templates.map(item => item.id));
  assert.deepEqual(currentUser.reads[0], regular.map(item => item.id).concat('no-steps', 'no-conditions'));
  assert.deepEqual(currentUser.response.templates.map(item => item.id), regular.map(item => item.id));
  assert.deepEqual(currentAdmin.response.templates[1].steps[2].conditions.map(item => item.id),
    ['template-1-3-1', 'template-1-3-2']);
  assert.deepEqual(currentAdmin.response.templates.at(-2).steps, []);
  assert.deepEqual(currentAdmin.response.templates.at(-1).steps[0].conditions, []);
});

test('无可用模板不读步骤，无步骤不读条件', async () => {
  assert.deepEqual((await list(admin, [])).reads, []);
  assert.deepEqual((await list(user, unavailable)).reads, []);
  assert.deepEqual((await list(user, [noSteps])).reads, [['no-steps']]);
});

test('并发读取不同组织的模板时，步骤和条件始终属于当前请求', async () => {
  await Promise.all(Array.from({ length: 32 }, async (_, index) => {
    const org = 'org-' + index % 4;
    const template = 'template-' + index;
    const step = 'step-' + index;
    const db = { async query(sql, [ids, currentOrg]) {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(currentOrg, org);
      assert.equal(orgStorage.getStore(), org);
      if (sql.includes('FROM audit_flow_template_steps ')) {
        assert.deepEqual(ids, [template]);
        return [[{ id: step, template_key: template }]];
      }
      assert.deepEqual(ids, [step]);
      return [[{ template_step_id: step, id: 'condition-' + index }]];
    } };
    const result = await orgStorage.run(org, () => steps.getGroupedByTemplateIds([template], db));
    assert.deepEqual([...result.keys()], [template]);
    assert.deepEqual(result.get(template)[0].conditions, [{ template_step_id: step, id: 'condition-' + index }]);
  }));
});
