'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const express = require('express');

const audit = require('../src/utils/operationContext');
const work = require('../src/utils/requestWork');
const requestContext = require('../src/middleware/requestContext');
const { createMiddleware } = require('../src/middleware/operationAudit');
const { logEntry } = require('../src/utils/logger');
const { createQueue } = require('../src/utils/operationQueue');

function actor() {
  audit.identify({ id: 'trusted-account', personId: 'trusted-person' },
    { contextId: 'role-one', role: 'admin', organizationId: 'org-one', assignmentId: 'job-one' });
}

async function http(t, setup) {
  const app = express(), events = [];
  app.use(requestContext, createMiddleware(e => { events.push(e); return true; }), express.json());
  setup(app);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function post(path, body) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': 'private-provided',
        'x-role': 'private-role', 'x-active-org': 'private-org', 'user-agent': 'private-ua', 'x-client-version': 'private-version' },
      body: JSON.stringify(body) });
    await res.text();
    return events.find(e => e.traceId === res.headers.get('x-trace-id'));
  }
  return { post, events };
}

test('消息部分成功独立记账，正常空列表保持成功，不收集出错组织名称', async t => {
  const { post } = await http(t, app => {
    app.post('/api/listTodos', (req, res) => {
      actor();
      const partial = req.body.partial === true;
      res.json({ status: 'success', items: [], partial, failedOrganizations: partial ? [{ organizationName: 'private-name' }] : [] });
    });
  });
  const event = await post('listTodos', { partial: true });
  assert.equal(event.httpStatus, 200);
  assert.equal(event.status, 'partial');
  assert.doesNotMatch(JSON.stringify(event), /private-name/);
  assert.equal((await post('listTodos', { partial: false })).status, 'success');
});

test('HTTP 200 与业务结果分开，空列表、敏感字段、匿名拒绝和未知路径可分辨', async t => {
  const { post, events } = await http(t, app => {
    app.post('/api/getScoreResults', (req, res) => {
      actor();
      res.json({ status: 'success', overviewRows: [], data: { items: [{ name: 'private-name' }] },
        records: [{ studentId: 'private-student' }], message: 'private-message' });
    });
    app.post('/api/submitScoreRecord', (req, res) => {
      actor();
      audit.currentAudit().reason = 'invalid_step';
      res.json({ status: 'invalid_score' });
    });
    app.use((req, res) => res.status(401).json({ status: 'auth_failed' }));
  });
  const input = { id: 'private-subject', dataType: 'overview', activityId: randomBytes(32).toString('hex'),
    password: 'private-password', recoveryCode: 'private-recovery', search: 'private-keyword', answers: [{ value: 123 }] };
  const read = await post('GETscoreresults/?token=private-token', input);
  assert.equal(read.operation, '/api/getScoreResults');
  assert.equal(read.detail.result.overviewRows, 0);
  assert.deepEqual(read.detail.data, { items: 1 });
  assert.deepEqual(read.detail.request, { activityId: input.activityId, answers: 1, dataType: 'overview' });
  assert.equal(read.status, 'success');
  const refused = await post('submitScoreRecord', input);
  assert.equal(refused.httpStatus, 200);
  assert.equal(refused.status, 'invalid_score');
  assert.equal(refused.detail.reason, 'invalid_step');
  const unknown = await post('private-unknown', input);
  assert.equal(unknown.operation, '/api/unknown');
  assert.equal(unknown.accountId, '');
  assert.equal(unknown.httpStatus, 401);
  assert.equal(unknown.detail.request, undefined);
  assert.equal(events.length, 3);
  assert.doesNotMatch(JSON.stringify(events), /private-/);
});

test('同一路径的读写按受控动作分类，切换后保留发起身份', async t => {
  const { post } = await http(t, app => app.use((req, res) => {
    actor();
    audit.identify({ id: 'trusted-account', personId: 'trusted-person' },
      { organizationId: 'org-two', contextId: 'role-two', role: 'user' });
    res.json({ status: 'success' });
  }));
  const read = await post('admin/auth/accounts', {});
  const update = await post('admin/auth/accounts', { action: 'freeze' });
  assert.equal(read.kind, 'api');
  assert.equal(update.kind, 'critical');
  assert.deepEqual(update.detail, { action: 'freeze' });
  assert.equal(update.orgId, 'org-one');
  assert.equal(update.personId, 'trusted-person');
  assert.equal(update.contextId, '');
  assert.equal(update.accountId, '');
});

test('客户端已断开时提交应有单独的关联记录，未提交和回滚不报告写入', async () => {
  const events = [];
  await audit.runAudit('/api/saveDepartment', e => events.push(e), async () => {
    actor();
    const state = audit.currentAudit();
    const connection = { async beginTransaction() {}, async commit() {}, async rollback() {} };
    audit.observeTransactions(connection);
    await connection.beginTransaction();
    audit.noteQuery(connection, 'UPDATE departments SET name=? WHERE id=?', { affectedRows: 1 });
    await connection.rollback();
    assert.equal(state.rolledBack, 1);
    assert.equal(state.writes.size, 0);
    await connection.beginTransaction();
    audit.noteQuery(connection, 'UPDATE departments SET name=? WHERE id=?', { affectedRows: 1 });
    audit.recordChange({ entity: 'department', id: 'dep', action: 'update', after: { name: 'private', exists: true } }, connection);
    state.ended = true;
    await connection.commit();
    assert.equal(events.length, 1);
    const [e] = events;
    assert.equal(e.status, 'late_write');
    assert.equal(e.detail.parentTraceId, state.traceId);
    assert.notEqual(e.traceId, state.traceId);
    assert.deepEqual(e.detail.writes, { 'departments.update': 1 });
    assert.deepEqual(e.detail.changes[0].after, { exists: true });
  });
});

test('身份、授权和人事操作只留可信双方，客户端指定的目标及文件日志均不回显内容', async t => {
  const privateId = randomBytes(32).toString('hex');
  const { post, events } = await http(t, app => app.use((req, res) => {
    const state = audit.currentAudit();
    if (req.body.authorized) {
      actor();
      req.authTokenSource = 'header';
      state.receipt = { receiptId: privateId };
      audit.recordChange({ entity: 'entry', action: 'configure', id: 'trusted-target',
        before: { role: 'private-role', configured: false }, after: { role: 'admin', configured: true } });
    }
    res.status(req.body.authorized ? 200 : 403).json({
      status: req.body.authorized ? 'success' : 'permission_denied', permissionKey: 'private-key',
      id: privateId, count: 3, data: { personId: privateId, success: true }
    });
  }));
  const paths = ['admin/auth/security/passphrase', 'auth/password/session', 'auth/recovery/start',
    'saveAuthorizationRule', 'saveAdminPermissions', 'applyPersonIdentityCorrection', 'saveHrPersonFull',
    'saveMembershipAssignment', 'saveVerificationPermission', 'saveStampGrants', 'saveResultViewPermission'];
  for (const path of paths) {
    const input = { personId: privateId, accountId: privateId, password: 'private-secret', action: 'delete' };
    const row = await post(path.toUpperCase() + '/?token=private-token', { ...input, authorized: true });
    assert.equal(row.status, 'success');
    assert.equal(row.kind, 'critical');
    assert.equal(row.personId, 'trusted-person');
    assert.equal(row.orgId, 'org-one');
    assert.deepEqual(row.detail, { changes: [{ entity: 'entry', id: 'trusted-target', action: 'configure' }] });
    const denied = await post(path, input);
    assert.equal(denied.status, 'permission_denied');
    assert.equal(denied.personId, '');
    assert.deepEqual(denied.detail, {});
  }
  assert.ok(!JSON.stringify(events).includes(privateId));
  assert.doesNotMatch(JSON.stringify(events), /private-|job-one|role-one|127\.0\.0\.1/);
});

test('敏感事务在客户端断开后提交，文件、异常和关联记录都不保留快照或设备信息', async () => {
  const events = [];
  const path = '/api/admin/auth/security/passphrase';
  const meta = { ip: '127.0.0.1', requestId: 'client-id', error: 'private-text', stack: 'private-trace' };
  await audit.runAudit(path, e => events.push(e), async () => {
    actor();
    const state = audit.currentAudit();
    assert.deepEqual(logEntry('private-message', meta), ['restricted', { path, traceId: state.traceId }]);
    const conn = { async beginTransaction() {}, async commit() {}, async rollback() {} };
    audit.observeTransactions(conn);
    for (const commit of [false, true]) {
      await conn.beginTransaction();
      audit.noteQuery(conn, 'UPDATE accounts SET status=? WHERE id=?', { affectedRows: 1 });
      audit.recordChange({ entity: 'account_credential', id: 'target', action: 'configure',
        before: { configured: false }, after: { configured: true } }, conn);
      state.ended = true;
      if (commit) await conn.commit();
      else await conn.rollback();
    }
    assert.equal(events.length, 1);
    assert.equal(events[0].status, 'late_write');
    assert.deepEqual(events[0].detail, { parentTraceId: state.traceId,
      changes: [{ entity: 'account_credential', id: 'target', action: 'configure' }] });
  });
  const traceId = events[0].traceId;
  assert.deepEqual(logEntry('private-message', { ...meta, path, traceId }), ['restricted', { path, traceId }]);
  assert.deepEqual(logEntry('score', { path: '/api/getScoreResults' }), ['score', { path: '/api/getScoreResults' }]);
});

test('单人资料查阅只在已认证成功返回后关联可信编号，不把申请目标当作已查看', async t => {
  const { post } = await http(t, app => app.use((req, res) => {
    actor();
    audit.markReadTarget('verified-target');
    if (req.body.denied) return res.json({ status: 'permission_denied' });
    return res.json({ status: 'success', name: 'private-name' });
  }));
  const personId = randomBytes(32).toString('hex');
  assert.deepEqual((await post('admin/auth/security', { personId })).detail, { targetId: 'verified-target' });
  assert.deepEqual((await post('admin/auth/security', { personId, denied: true })).detail, {});
});

test('写入延迟时分批重试，排队不占用原请求的缓存和身份', async () => {
  const attempted = [], written = [], alerts = [];
  const queue = createQueue(async batch => {
    assert.equal(audit.currentAudit(), null);
    assert.equal(work.getState(), undefined);
    attempted.push(batch.length);
    if (attempted.length === 1) throw new Error('database_busy');
    written.push(...batch);
  }, reason => alerts.push(reason), { wait: 1, retry: 1 });
  work.run(() => audit.runAudit('/api/getScoreResults', queue.enqueue, () => {
    for (let i = 0; i < 101; i++) queue.enqueue({ kind: 'api', i });
  }));
  for (let i = 0; i < 200 && attempted.length < 2; i++) await delay(5);
  await queue.drain();
  assert.deepEqual(attempted, [50, 50, 50, 1]);
  assert.deepEqual(alerts, ['retry']);
  assert.deepEqual(written.map(e => e.i), Array.from({ length: 101 }, (_, i) => i));
});

test('队列保留关键操作位置，过载及持久化失败产生明确告警', async () => {
  const alerts = [];
  const queue = createQueue(async () => { throw new Error('db_busy'); },
    (reason, events) => alerts.push([reason, events.length]), { limit: 8, wait: 200 });
  for (let i = 0; i < 7; i++) assert.equal(queue.enqueue({ kind: 'api' }), true);
  assert.equal(queue.enqueue({ kind: 'ui' }), false);
  assert.equal(queue.enqueue({ kind: 'critical' }), true);
  await queue.drain();
  assert.deepEqual(alerts, [['capacity', 1], ['retry', 8], ['failed', 8]]);
});
