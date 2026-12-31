'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// 仅替换数据库和登录事实，走实际的管理入口、授权范围、逐字段裁剪与路由。
process.env.JWT_SECRET ||= require('node:crypto').randomBytes(48).toString('hex');
const pool = { withTransaction: run => run(pool) };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const permissions = require('../src/core/services/adminPermissions');
const identity = require('../src/core/models/authorizationIdentity');
const authorization = require('../src/core/models/authorization');
const { orgStorage } = require('../src/utils/orgContext');
const { isReadOnly } = require('../../shared/apiContracts');
const route = '/getOrganizationPeopleOverview';
const org = 'org-current';
require('../src/core/services/adminRequestContext').resolveCurrentAdmin = async req => req.admin;
permissions.loadEffectivePermissions = async admin => admin;
const { adminPermissionMiddleware } = require('../src/middleware/adminPermission');
const handler = require('../src/core/routes/hrProfile').stack.find(layer => layer.route?.path === route).route.stack[0].handle;

function policy(capability, fields, scope = { kind: 'organization' }) {
  return { id: capability, organizationId: org, enabled: true, effect: 'allow',
    subjects: [{ kind: 'assignments', ids: ['reader-job'] }], capabilities: [capability], fields, scopes: [scope] };
}

function member(person, department, identityName, group, status = 'active') {
  return { id: 'file-' + person, person_id: person, membership_status: status, org_id: org,
    assignment_id: department ? person + '-' + department + '-' + identityName : null,
    assignment_valid: status === 'active' ? 1 : 0, assignment_configured: 1, assignment_kind: 'staff',
    assignment_department_id: department, assignment_identity_id: identityName, assignment_work_group_id: group,
    assignment_department_name: department, assignment_identity_name: identityName, assignment_work_group_name: group };
}

async function request(rows, { legacy, rules = [], revisions = [1], currentOrg = org } = {}) {
  let reads = 0;
  let snapshots = 0;
  const queries = [];
  pool.query = async (sql, params) => {
    queries.push({ sql, params });
    if (sql.startsWith('SELECT mode')) return [[{ mode: legacy ? 'shadow' : 'enforced' }]];
    if (sql.includes('FROM org_hr_profile_template_snapshot_fields')) return [[]];
    assert.match(sql, /^WITH c AS/);
    reads++;
    return [rows];
  };
  identity.loadActor = async (_, reference) => ({ ...reference, active: true, role: 'user',
    assignment: { id: 'reader-job', organizationId: org, active: true, personId: 'reader' } });
  authorization.read = async () => {
    const revision = revisions[Math.min(snapshots++, revisions.length - 1)];
    const active = typeof rules === 'function' ? rules(revision) : rules;
    return { mode: 'enforced', revision, rules: active.map(item => ({ policy: item })) };
  };
  const req = { path: route, body: { organizationId: 'ignored', fields: ['studentId'] },
    authAccount: { id: 'account', personId: 'reader' }, authSession: { id: 'session' },
    authContext: { contextId: 'role', organizationId: org, personId: 'reader', role: legacy ? 'admin' : 'user' },
    admin: legacy && { permissions: { [legacy]: true } },
    logger: { error(message, detail) { assert.fail(message + JSON.stringify(detail)); } } };
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.body = data; } };
  await orgStorage.run(currentOrg, () => adminPermissionMiddleware(req, res, () => handler(req, res)));
  for (const { sql, params } of queries) {
    assert.doesNotMatch(sql, /\bh\.(?:\*|name)|student_id|hr_profile_record|field_value|\b(?:INSERT|UPDATE|DELETE|LIMIT)\b/i);
    if (sql.startsWith('WITH')) {
      assert.match(sql, /m\.org_id=h\.org_id/);
      assert.match(sql, /a\.revoked_by_departure_id=m\.departure_batch_id/);
      assert.equal(params[0], org);
      assert.ok(!params.includes('ignored'));
    }
  }
  return { code: res.code, body: res.body, reads, snapshots };
}

test('统计与目录登记相同的旧管理读取权限，账号权限不扩大为资料权限', async () => {
  assert.equal(isReadOnly(route.slice(1)), true);
  assert.deepEqual(permissions.ROUTE_RULES.get(route), permissions.ROUTE_RULES.get('/listHrProfileAdminData'));
  const rows = [member('person', 'A', 'B')];
  for (const legacy of ['hr.people', 'hr.profile_review', 'hr.people.delete']) {
    const result = await request(rows, { legacy });
    assert.deepEqual(result.body, { status: 'success', groups: [{ count: 1, membershipStatus: 'active',
      assignments: [{ department: 'A', identity: 'B', workGroup: '' }] }] });
    assert.equal(result.reads, 1);
  }
  assert.equal((await request(rows, { legacy: 'auth.accounts.global_manage' })).code, 403);
});

test('同一人任职去重，组合可逆序合并，离任与无任职成员仍计入', async () => {
  const rows = [
    member('first', 'A', 'I', 'G'), member('first', 'A', 'J', 'G'), member('first', 'B', 'K'),
    { ...member('first', 'A', 'I', 'G'), id: 'older-file', assignment_id: 'other-assignment' },
    member('second', 'B', 'K'), member('second', 'A', 'J', 'G'), member('second', 'A', 'I', 'G'),
    member('third'), member('fourth', 'B', 'K', '', 'left')
  ];
  const rules = [policy('hr.people.read', ['membershipStatus', 'assignments'])];
  const { code, body, reads, snapshots } = await request(rows, { rules });
  assert.equal(code, 200);
  assert.equal(reads, 1);
  assert.equal(snapshots, 2);
  const B = { department: 'B', identity: 'K', workGroup: '' };
  assert.deepEqual(body, { status: 'success', groups: [
    { count: 2, membershipStatus: 'active', assignments: [
      { department: 'A', identity: 'I', workGroup: 'G' }, { department: 'A', identity: 'J', workGroup: 'G' }, B] },
    { count: 1, membershipStatus: 'active', assignments: [] },
    { count: 1, membershipStatus: 'left', assignments: [B] }
  ] });
  assert.deepEqual((await request(rows.reverse(), { rules })).body, body);
});

test('只有审核读取权时按任职逐行裁剪，不从同一个人的另一份任职补入不可见信息', async () => {
  const rows = [member('one', 'A', 'I'), member('one', 'B', 'J'), member('two', 'B', 'J')];
  const rules = [policy('hr.profileReview.read', ['assignments'],
    { kind: 'assignmentScope', dimensions: { departmentId: ['A'] } })];
  assert.deepEqual((await request(rows, { rules })).body, { status: 'success', groups: [
    { count: 1, membershipStatus: '', assignments: [{ department: 'A', identity: 'I', workGroup: '' }] }
  ] });
  rules.push(policy('hr.people.read', ['name']));
  assert.deepEqual((await request(rows, { rules })).body.groups, [
    { count: 1, membershipStatus: '', assignments: [{ department: 'A', identity: 'I', workGroup: '' }] },
    { count: 1, membershipStatus: '', assignments: [] }
  ]);
});

test('无读取权及组织不符均在读取人员前拒绝，已授权但无人可见返回空组', async () => {
  const rows = [member('one', 'A', 'I')];
  const rules = [policy('hr.people.read', ['name'], { kind: 'records', ids: ['not-present'] })];
  for (const config of [{}, { rules, currentOrg: 'other' }, { legacy: 'hr.people', currentOrg: 'other' }]) {
    const result = await request(rows, config);
    assert.equal(result.code, 403);
    assert.equal(result.reads, 0);
  }
  assert.deepEqual((await request(rows, { rules })).body, { status: 'success', groups: [] });
});

test('版本变化后按新字段权限重算，撤销后停止，连续变化不返回先前结果', async () => {
  const rows = [member('person', 'A', 'I')];
  const rules = revision => [policy('hr.people.read', revision === 1 ? ['assignments'] : ['name'])];
  const changed = await request(rows, { rules, revisions: [1, 2] });
  assert.equal(changed.reads, 2);
  assert.deepEqual(changed.body, { status: 'success', groups: [{ count: 1, membershipStatus: '', assignments: [] }] });
  const revoked = await request(rows, { rules: revision => revision === 1 ? rules(1) : [], revisions: [1, 2] });
  assert.equal(revoked.code, 403);
  assert.equal(revoked.body.groups, undefined);
  const busy = await request(rows, { rules, revisions: [1, 2, 2, 3] });
  assert.equal(busy.code, 409);
  assert.equal(busy.body.groups, undefined);
});
