'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const express = require('express');

// 沿用授权集成测试的部署测试库配置，只允许本机临时实例。业务路由加载前设置专用账号和数据库。
const host = process.env.DEPLOY_TEST_DB_HOST;
const port = Number(process.env.DEPLOY_TEST_DB_PORT);
const readSql = file => readFileSync(path.join(__dirname, '../db', file), 'utf8');
const route = 'getOrganizationPeopleOverview';
const people = 'hr.people.read', review = 'hr.profileReview.read';
const allFields = ['name', 'studentId', 'assignments', 'membershipStatus', 'reviewStatus'];
const departmentScope = departmentId => [{ kind: 'assignmentScope', dimensions: { departmentId: [departmentId] } }];
const orgScope = [{ kind: 'organization' }];

async function prepare(db) {
  await db.query(readSql('init.sql'));
  await db.query(`CREATE TABLE cache_domain_versions(org_id VARCHAR(64),domain VARCHAR(32),version BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY(org_id,domain));
    INSERT INTO organizations(id,name) VALUES ('home','Home'),('away','Away')`);
  for (const file of [
    '20261031160000_unified_authorization.sql', '20261101023000_organization_config_copy.sql',
    '20261124130000_merge_duplicate_authorization_roles.sql', '20261111100000_identity_nature_links.sql',
    '20261031173000_authorization_subject_versions.sql'
  ]) await db.query(readSql('deploy/' + file));
  await db.query(`UPDATE authorization_organizations SET mode='enforced';
    INSERT INTO departments(id,name,org_id) VALUES ('a','Alpha','home'),('b','Beta','home'),
      ('empty','Empty','home'),('foreign','Foreign','away');
    INSERT INTO identities(id,name,org_id) VALUES ('member','Member','home'),('elsewhere','Foreign identity','away');
    INSERT INTO work_groups(id,name,department_id,org_id) VALUES
      ('team-a','Team','a','home'),('team-b','Team','b','home'),('team-away','Foreign team','foreign','away');
    INSERT IGNORE INTO assignment_natures(id,name,org_id) VALUES ('staff','Staff','home'),('staff','Staff','away');
    INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('home','member','staff'),('away','elsewhere','staff')`);
  for (const id of ['actor', 'peer', 'both', 'former', 'outside']) {
    const org = id === 'outside' ? 'away' : 'home';
    const name = 'private-name-' + id, student = 'private-number-' + id;
    await db.query(`INSERT INTO persons(id,name,student_id,normalized_student_id) VALUES (?,?,?,?);
      INSERT INTO hr_info(id,name,student_id,org_id) VALUES (?,?,?,?);
      INSERT INTO organization_memberships(id,person_id,org_id,legacy_hr_id) VALUES (?,?,?,?)`,
    [id, name, student, student, 'row-' + id, name, student, org, 'mem-' + id, id, org, 'row-' + id]);
  }
  await db.query(`INSERT INTO accounts(id,person_id) VALUES ('account-test','actor');
    INSERT INTO hr_info(id,name,student_id,org_id) VALUES ('row-shared','private-name-both','private-number-both','away');
    INSERT INTO organization_memberships(id,person_id,org_id,legacy_hr_id) VALUES ('mem-shared','both','away','row-shared');
    UPDATE organization_memberships SET status='left',departure_batch_id='departure' WHERE id='mem-former';
    INSERT INTO membership_assignments(id,membership_id,org_id,department_id,identity_id,work_group_id) VALUES
      ('job-actor','mem-actor','home','a','member','team-a'),
      ('job-peer','mem-peer','home','a','member','team-a'),
      ('job-one','mem-both','home','a','member','team-a'),
      ('job-two','mem-both','home','b','member','team-b'),
      ('job-repeat','mem-both','home','a','member','team-a'),
      ('job-shared','mem-shared','away','foreign','elsewhere','team-away'),
      ('job-out','mem-outside','away','foreign','elsewhere','team-away');
    INSERT INTO membership_assignments(id,membership_id,org_id,department_id,identity_id,work_group_id,status,revoked_by_departure_id)
      VALUES ('job-former','mem-former','home','a','member','team-a','revoked','departure'),
             ('job-old','mem-former','home','b','member','team-b','revoked','older-departure');
    INSERT INTO auth_sessions(id,account_id,openid_hash,context_id,context_type,context_subject_id,organization_id,role,token_version,expires_at)
      VALUES ('session-test','account-test','','context-test','assignment','job-actor','home','user',1,UTC_TIMESTAMP()+INTERVAL 1 DAY)`);
}

async function grant(db, capability, fields, scopes = orgScope, id = 'test-grant') {
  const policy = { id, organizationId: 'home', effect: 'allow', enabled: true,
    subjects: [{ kind: 'assignments', ids: ['job-actor'] }], capabilities: [capability], scopes, fields };
  await db.query('DELETE FROM authorization_rules WHERE id=?', [policy.id]);
  await db.query('INSERT INTO authorization_rules(id,org_id,name,policy_json) VALUES (?,?,?,?)',
    [policy.id, policy.organizationId, 'Overview ' + id, JSON.stringify(policy)]);
}

async function serve(context, requestScope) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.authAccount = { id: 'account-test', personId: 'actor' };
    req.authSession = { id: 'session-test' };
    req.authContext = { personId: 'actor', contextId: 'context-test', organizationId: 'home', ...context };
    req.logger = { error: (...args) => console.error(...args) };
    require('../src/utils/orgContext').orgStorage.run(requestScope.organizationId, next);
  });
  app.use('/api', require('../src/middleware/adminPermission').adminPermissionMiddleware);
  app.use('/api', require('../src/core/routes/hr'));
  app.use('/api', require('../src/core/routes/hrProfile'));
  return new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
}

function checkAnonymous(payload) {
  assert.equal(payload.status, 'success');
  assert.deepEqual(Object.keys(payload).sort(), ['groups', 'status']);
  assert.ok(Array.isArray(payload.groups));
  for (const group of payload.groups) {
    assert.deepEqual(Object.keys(group).sort(), ['assignments', 'count', 'membershipStatus']);
    assert.ok(Number.isSafeInteger(group.count) && group.count > 0);
    assert.ok(['active', 'left', ''].includes(group.membershipStatus));
    assert.ok(Array.isArray(group.assignments));
    for (const item of group.assignments) {
      assert.deepEqual(Object.keys(item).sort(), ['department', 'identity', 'workGroup']);
      assert.ok(Object.values(item).every(value => typeof value === 'string'));
    }
  }
  assert.doesNotMatch(JSON.stringify(payload), /private-|row-|mem-|job-|Foreign|account-test|context-test/);
  return payload.groups;
}

test('总体概览通过真实人事授权链只返回本组织可见的匿名组合', async t => {
  assert.ok(host === '127.0.0.1' && Number.isInteger(port) && port > 0 && port <= 65535,
    '请指定本机隔离库的 DEPLOY_TEST_DB_HOST 和 DEPLOY_TEST_DB_PORT');
  const suffix = process.pid + '_' + randomBytes(4).toString('hex');
  const database = 'overview_' + suffix, user = 'ov_' + suffix;
  const password = randomBytes(24).toString('hex');
  const db = await mysql.createConnection({ host, port, user: process.env.TEST_DB_ADMIN_USER || 'root',
    password: process.env.TEST_DB_ADMIN_PASSWORD || '', multipleStatements: true });
  let pool, listener, createdDb = false, createdUser = false;
  t.after(async () => {
    try {
      if (listener) await new Promise(resolve => listener.close(resolve));
      if (pool) await pool.end();
      if (createdDb) await db.query('DROP DATABASE ??', [database]);
      if (createdUser) await db.query("DROP USER ?@'%'", [user]);
    } finally {
      await db.end();
    }
  });
  await db.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
  createdDb = true;
  await db.query("CREATE USER ?@'%' IDENTIFIED BY ?", [user, password]);
  createdUser = true;
  await db.query("GRANT ALL PRIVILEGES ON ??.* TO ?@'%'", [database, user]);
  await db.query('USE ??', [database]);
  await prepare(db);
  Object.assign(process.env, { DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: user,
    DB_PASSWORD: password, AUTH_IDENTITY_SECRET: randomBytes(48).toString('hex'), JWT_SECRET: randomBytes(48).toString('hex') });
  pool = require('../src/config/db');
  const context = { role: 'user', assignmentId: 'job-actor' };
  const requestScope = { organizationId: 'home' };
  listener = await serve(context, requestScope);
  async function request(body = {}, endpoint = route) {
    const response = await fetch('http://127.0.0.1:' + listener.address().port + '/api/' + endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    });
    return { code: response.status, data: await response.json() };
  }
  async function groups() {
    const { code, data } = await request();
    assert.equal(code, 200, JSON.stringify(data));
    return checkAnonymous(data);
  }
  const alpha = { department: 'Alpha', identity: 'Member', workGroup: 'Team' };
  const beta = { ...alpha, department: 'Beta' };
  await t.test('没有人事或资料审核读取权限时不能展示零人结果', async () => {
    const result = await request();
    assert.equal(result.code, 403);
    assert.equal(result.data.groups, undefined);
  });
  await t.test('仅有资料审核读取权限按任职范围查看，兼任与重复任职不重复计数', async () => {
    await grant(db, review, allFields, departmentScope('a'));
    assert.deepEqual(await groups(), [{ membershipStatus: 'active', assignments: [alpha], count: 3 }]);
  });
  await t.test('两项授权分别覆盖不同部门，可见字段不能跨任职串用', async () => {
    await grant(db, people, ['assignments'], departmentScope('a'));
    await grant(db, review, ['membershipStatus'], departmentScope('b'), 'review-grant');
    try {
      const rows = await groups();
      assert.equal(rows.length, 2);
      assert.deepEqual(rows.find(row => row.count === 2), { membershipStatus: '', assignments: [alpha], count: 2 });
      assert.deepEqual(rows.find(row => row.count === 1), { membershipStatus: 'active', assignments: [alpha], count: 1 });
      const directory = await request({}, 'listHrInfo');
      assert.equal(directory.code, 200);
      assert.equal(directory.data.list.length, 3);
      assert.ok(directory.data.list.every(row => !row.name && !row.membershipStatus && !row.studentId
        && row.assignments.every(item => item.department === 'Alpha')));
    } finally {
      await db.query('DELETE FROM authorization_rules WHERE id=?', ['review-grant']);
    }
  });
  await t.test('只读授权内未匹配任何人，成功返回空集合', async () => {
    await grant(db, people, allFields, departmentScope('empty'));
    assert.deepEqual(await groups(), []);
  });
  await t.test('只授予姓名时不返回姓名、状态或任职，只保留匿名人数', async () => {
    await grant(db, people, ['name']);
    assert.deepEqual(await groups(), [{ membershipStatus: '', assignments: [], count: 4 }]);
  });
  await t.test('只授予成员状态时，离任和在职人数分别汇总，任职不外发', async () => {
    await grant(db, review, ['membershipStatus']);
    const rows = await groups();
    assert.equal(rows.length, 2);
    assert.deepEqual(Object.fromEntries(rows.map(row => [row.membershipStatus, row.count])), { active: 3, left: 1 });
    assert.ok(rows.every(row => !row.assignments.length));
  });
  await t.test('按人合并同名组与多部门任职，离任成员只展示离任当时的任职，不包含其他组织', async () => {
    await grant(db, people, allFields);
    const rows = await groups();
    assert.equal(rows.length, 3);
    assert.equal(rows.reduce((sum, row) => sum + row.count, 0), 4);
    assert.deepEqual(rows.find(row => row.count === 2), { membershipStatus: 'active', assignments: [alpha], count: 2 });
    assert.deepEqual(rows.find(row => row.membershipStatus === 'left'), { membershipStatus: 'left', assignments: [alpha], count: 1 });
    const both = rows.find(row => row.membershipStatus === 'active' && row.count === 1);
    assert.deepEqual(both.assignments.sort((a, b) => a.department.localeCompare(b.department)), [alpha, beta]);
    const other = await request({ organizationId: 'away' });
    if (other.code === 200) {
      const result = checkAnonymous(other.data);
      assert.equal(result.reduce((sum, row) => sum + row.count, 0), 4);
    } else {
      assert.ok([400, 403].includes(other.code));
      assert.equal(other.data.groups, undefined);
    }
  });
  await t.test('撤销授权后的下一次读取立即拒绝，不复用旧统计', async () => {
    await db.query('DELETE FROM authorization_rules WHERE id=?', ['test-grant']);
    const result = await request();
    assert.equal(result.code, 403);
    assert.equal(result.data.groups, undefined);
  });
  await t.test('旧模式中普通成员不能读取，超级管理员仍限当前组织的四人', async () => {
    await db.query("UPDATE authorization_organizations SET mode='shadow' WHERE org_id='home'");
    assert.equal((await request()).code, 403);
    await db.query(`INSERT INTO admin_grants(id,person_id,org_id,admin_level)
      VALUES ('test-super','actor','','super_admin');
      UPDATE auth_sessions SET role='admin',context_type='admin',context_subject_id='test-super' WHERE id='session-test'`);
    delete context.assignmentId;
    Object.assign(context, { role: 'admin', adminLevel: 'super_admin', adminGrantId: 'test-super' });
    const rows = await groups();
    assert.equal(rows.reduce((sum, row) => sum + row.count, 0), 4);
    assert.equal(rows.filter(row => row.membershipStatus === 'left').length, 1);
  });
  await t.test('切换组织时请求范围与已认证组织不一致，中止统计，恢复后能重新读取', async () => {
    requestScope.organizationId = 'away';
    const result = await request();
    assert.equal(result.code, 403);
    assert.equal(result.data.groups, undefined);
    requestScope.organizationId = 'home';
    assert.equal((await groups()).reduce((sum, row) => sum + row.count, 0), 4);
  });
});
