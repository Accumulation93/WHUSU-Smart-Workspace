'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const ledgerDatabase = require('./helpers/operationLedgerDatabase');

function clientBatch() {
  const events = [];
  const client = require('../../miniprogram/utils/operationEvents').create({
    getSnapshot: () => ({ token: 'fixture', orgId: 'home', contextId: 'ctx-a', role: 'user' }),
    isCurrent: () => true
  }, (batch, done) => { events.push(...batch); done(); });
  const page = { route: 'subpackages/main/pages/portal/portal' };
  client.record('enter', 'page_show', page);
  client.record('onCardTap', 'tap', page);
  client.record('leave', 'page_hide', page);
  client.flush(true);
  assert.equal(events.length, 3);
  return events;
}

test('全新库中并发请求的身份、事务结果和客户端上报按追踪号分别落盘', async t => {
  const { db, pool } = await ledgerDatabase(t);
  await db.query(fs.readFileSync(path.resolve(__dirname, '../db/init.sql'), 'utf8'));
  const audit = require('../src/middleware/operationAudit');
  const { apiResponse, unmatchedRequest } = require('../src/middleware/apiResponse');
  const context = require('../src/utils/operationContext');
  const ledger = require('../src/core/models/operationLedger');
  const { getCurrentOrgId } = require('../src/utils/orgContext');
  const app = express();
  app.use(require('../src/middleware/requestContext'));
  app.use(apiResponse);
  app.use(audit.middleware);
  app.use(require('../src/middleware/jsonBodyLimit').parseJsonBody);
  // 用三个固定测试身份代替登录，组织和身份均不从业务参数传入。
  const orgs = { a: 'home', b: 'away', c: 'home' };
  app.use((req, res, next) => {
    const id = req.get('x-fixture');
    if (!Object.hasOwn(orgs, id)) return res.status(401).json({ status: 'auth_failed' });
    req.authAccount = { id: 'account-' + id, personId: 'person-' + id };
    req.authSession = { id: 'session-' + id };
    req.authContext = { role: 'user', contextId: 'ctx-' + id, personId: req.authAccount.personId,
      assignmentId: 'job-' + id, organizationId: orgs[id] };
    req.authTokenSource = 'header';
    context.identify(req.authAccount, req.authContext);
    next();
  });
  app.use(require('../src/middleware/orgContext').orgContextMiddleware);
  app.use('/api', require('../src/core/routes/operationEvents'));
  // 事务夹具既覆盖成功提交，也在实际 INSERT 和变更快照之后抛错，触发连接池的回滚路径。
  app.post('/api/saveDepartment', async (req, res, next) => {
    const { id, name, rollback } = req.body;
    const expected = new Error('fixture_rollback');
    try {
      await pool.withTransaction(async connection => {
        await connection.query('INSERT INTO departments (id,name,org_id) VALUES (?,?,?)', [id, name, await getCurrentOrgId()]);
        context.recordChange({ entity: 'department', action: 'create', id, after: { name, exists: true } }, connection);
        if (rollback) throw expected;
      });
      res.json({ status: 'success', id, name });
    } catch (err) {
      if (err !== expected) return next(err);
      res.status(409).json({ status: 'conflict' });
    }
  });
  app.post('/api/deleteDepartment', (req, res) => {
    context.markReason('fixture_permission_missing');
    res.status(403).json({ status: 'permission_denied', permissionKey: 'fixture.manage',
      message: 'private-denial', data: { name: 'private-value' } });
  });
  app.use('/api', require('../src/core/routes/departments'));
  app.use(unmatchedRequest);
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  const requestId = randomUUID();
  async function post(actor, route, data) {
    const result = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + route, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-fixture': actor,
        'x-request-id': requestId, 'user-agent': 'MicroMessenger', 'x-client-version': '1.2.3' },
      body: JSON.stringify(data)
    });
    const traceId = result.headers.get('x-trace-id');
    assert.ok(traceId && traceId !== requestId);
    return { actor, traceId, code: result.status, result: await result.json() };
  }
  const events = clientBatch();
  const marker = 'private-' + randomUUID();
  const args = Array.from({ length: 60 }, (_, i) => ({
    actor: ['a', 'b', 'c'][i % 3], data: { id: randomUUID(), name: marker + i, rollback: i % 5 === 0 }
  }));
  let requests, lists, uploads, anon, denied, unknown;
  try {
    requests = await Promise.all(args.map(({ actor, data }) => post(actor, 'saveDepartment', data)));
    lists = await Promise.all(['a', 'b'].map(id => post(id, 'listDepartments', {})));
    uploads = [await post('a', 'operationEvents', { events }), await post('a', 'operationEvents', { events })];
    anon = await post('unknown', 'listDepartments', { organizationId: 'home', name: marker });
    [denied, unknown] = await Promise.all([
      post('a', 'deleteDepartment', {}), post('a', 'fixtureNoRoute', {})
    ]);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await audit.drain();
  }
  assert.equal(new Set([...requests, ...lists, ...uploads, anon, denied, unknown].map(r => r.traceId)).size, 67);
  const [rows] = await db.query('SELECT * FROM operation_ledger');
  assert.equal(rows.length, 68);
  assert.ok(rows.every(ledger.verify));
  assert.ok(!JSON.stringify(rows).includes(marker));
  assert.ok(!JSON.stringify(rows.map(row => ledger.decodeDetail(row.detail))).includes(marker));
  const telemetry = rows.filter(row => row.operation === '/api/operationEvents' && row.kind === 'api');
  assert.equal(telemetry.length, 2);
  for (const row of telemetry) {
    assert.deepEqual(ledger.decodeDetail(row.detail), {});
    assert.deepEqual([row.person_id, row.account_id, row.context_id, row.assignment_id, row.role], ['person-a', '', '', '', '']);
  }
  const [[stored]] = await db.query('SELECT COUNT(*) AS total FROM departments');
  assert.equal(stored.total, 48);
  const byOrg = {};
  for (const org of ['home', 'away']) {
    const page = await ledger.listForOrg(org);
    assert.equal(page.nextCursor, null);
    byOrg[org] = page.events;
  }
  for (const [index, { actor, traceId, code }] of requests.entries()) {
    const data = args[index].data;
    const record = byOrg[orgs[actor]].find(item => item.traceId === traceId);
    assert.ok(record);
    assert.deepEqual([record.accountId, record.personId, record.contextId, record.assignmentId],
      ['account-' + actor, 'person-' + actor, 'ctx-' + actor, 'job-' + actor]);
    assert.equal(record.detail.request.id, data.id);
    assert.equal(record.operation, '/api/saveDepartment');
    assert.equal(record.detail.version, '1.2.3');
    assert.equal(record.detail.client, 'wechat');
    assert.equal(record.httpStatus, code);
    if (data.rollback) {
      assert.equal(code, 409);
      assert.equal(record.status, 'conflict');
      assert.equal(record.detail.rolledBack, 1);
      assert.equal(record.detail.writes, undefined);
      assert.equal(record.detail.changes, undefined);
    } else {
      assert.equal(code, 200);
      assert.equal(record.kind, 'critical');
      assert.equal(record.detail.committed, 1);
      assert.deepEqual(record.detail.writes, { 'departments.insert': 1 });
      assert.deepEqual(record.detail.changes, [{ entity: 'department', action: 'create', id: data.id,
        before: null, after: { exists: true } }]);
    }
  }
  for (const { actor, traceId, result } of lists) {
    const expected = actor === 'a' ? 32 : 16;
    assert.equal(result.departments.length, expected);
    const row = byOrg[orgs[actor]].find(item => item.traceId === traceId);
    assert.equal(row.kind, 'api');
    assert.deepEqual(row.detail.result, { departments: expected });
  }
  assert.deepEqual(uploads.map(item => item.result.accepted), [3, 0]);
  const clientRows = byOrg.home.filter(row => row.kind === 'ui');
  assert.equal(clientRows.length, 1);
  assert.equal(clientRows[0].traceId, uploads[0].traceId);
  assert.deepEqual(clientRows[0].detail, { source: 'client', events });
  assert.ok(uploads.every(item => byOrg.home.some(row => row.traceId === item.traceId && row.kind === 'api')));
  const anonymous = (await ledger.listAnonymousByTrace(anon.traceId)).events;
  assert.equal(anonymous.length, 1);
  assert.equal(anonymous[0].orgId, '');
  assert.equal(anonymous[0].httpStatus, 401);
  assert.equal(anonymous[0].detail.request, undefined);
  assert.ok(!byOrg.home.some(row => row.traceId === anon.traceId));
  assert.equal(denied.code, 403);
  assert.equal(unknown.code, 403);
  assert.deepEqual(denied.result, unknown.result);
  assert.deepEqual(Object.keys(denied.result).sort(), ['message', 'requestId', 'status']);
  assert.equal(denied.result.status, 'forbidden');
  const refusal = byOrg.home.find(row => row.traceId === denied.traceId);
  assert.equal(refusal.status, 'permission_denied');
  assert.equal(refusal.detail.reason, 'fixture_permission_missing');
  assert.equal(refusal.detail.permissionKey, 'fixture.manage');
  assert.equal(byOrg.home.find(row => row.traceId === unknown.traceId).status, 'not_found');
  assert.ok(!byOrg.away.some(row => [denied.traceId, unknown.traceId].includes(row.traceId)));
});
