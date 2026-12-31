'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const express = require('express');
const requestContext = require('../src/middleware/requestContext');
const audit = require('../src/middleware/operationAudit');
const { apiResponse, unmatchedRequest } = require('../src/middleware/apiResponse');
const { fallbackForStatus } = require('../src/utils/publicMessage');
const { resultCode } = require('../../shared/responseFeedback');

test('日志先取得原始结果，再生成对外响应。最后才处理未匹配的路径', () => {
  const source = fs.readFileSync(require.resolve('../src/index'), 'utf8');
  let offset = -1;
  for (const entry of ['app.use(requestContext)', 'app.use(apiResponse)', 'app.use(operationAudit.middleware)',
    'app.use(authMiddleware)', 'app.use(adminPermissionMiddleware)', "app.use('/api', require('./modules/venue/routes/venueApprovalAdmin'))",
    'app.use(unmatchedRequest)']) {
    const next = source.indexOf(entry);
    assert.ok(next > offset, entry);
    offset = next;
  }
});

async function fixture(t) {
  const app = express(), log = new Map();
  app.use(requestContext, apiResponse, audit.createMiddleware(event => {
    log.set(event.traceId, event);
    return true;
  }));
  app.post('/api/loginFixture', (req, res) => res.status(401).json({ status: 'invalid_password' }));
  app.use(express.json());
  app.use((req, res, next) => {
    if (req.get('x-fixture') === 'guest') {
      return res.status(401).json({ status: 'auth_failed', reasonCode: 'fixture_missing', data: ['private'] });
    }
    req.authAccount = { id: 'local-only' };
    next();
  });
  app.post('/api/getScoreResults', (req, res) => {
    if (req.get('x-fixture') === 'reader') return res.json({ status: 'success', data: { total: 17 } });
    return res.status(403).json({ status: 'permission_denied', permissionKey: 'scoring.results',
      requestId: 'internal', message: 'private', reasonCode: 'scope_missing', data: { total: 17 } });
  });
  app.post('/api/legacy', (req, res) => res.json({ status: 'forbidden', code: 'private', items: [1] }));
  app.post('/api/role', (req, res) => res.status(403).json({ status: 'admin_role_required', role: 'admin' }));
  app.post('/api/record', (req, res) => res.status(404).json({ status: 'not_found' }));
  app.post('/api/expired', (req, res) => res.status(401).json({ status: 'auth_failed', errorCode: 'private' }));
  app.post('/api/restricted', (req, res) => res.json({ status: 'forbidden', code: 'objective_template_locked' }));
  app.post('/api/workflow', (req, res) => res.status(403).json({
    status: req.get('x-fixture'), permissionKey: 'private', data: ['private']
  }));
  app.use(unmatchedRequest);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return async (name, actor, client = 'mini', input) => {
    const requestId = randomUUID();
    const headers = { 'X-Fixture': actor, 'X-Request-Id': requestId };
    if (client !== 'legacy') headers['X-Response-Format'] = 'codes-v1';
    if (client === 'web') headers['X-Client-Type'] = 'web';
    if (input) headers['Content-Type'] = 'application/json';
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + name,
      { method: 'POST', headers, body: JSON.stringify(input) });
    const body = await response.json();
    assert.equal(body.requestId, requestId);
    delete body.requestId;
    const event = log.get(response.headers.get('x-trace-id'));
    assert.ok(event);
    return { body, status: response.status, cache: response.headers.get('cache-control'), event };
  };
}

test('三种客户端的匿名、过期、无权和未知请求均不返回业务明细，授权读取不变', async t => {
  const call = await fixture(t);
  for (const client of ['mini', 'web', 'legacy']) {
    const read = await call('getScoreResults', 'reader', client);
    assert.equal(read.status, 200);
    assert.deepEqual(read.body.data, { total: 17 });
    const blocked = await Promise.all(['getScoreResults', 'role', 'legacy', 'unmatched']
      .map(name => call(name, 'denied', client)));
    assert.deepEqual(blocked.map(x => x.event.status), ['permission_denied', 'admin_role_required', 'forbidden', 'not_found']);
    assert.equal(blocked[0].event.detail.permissionKey, 'scoring.results');
    assert.equal(blocked[0].event.detail.reasonCode, 'scope_missing');
    for (const result of blocked) {
      assert.equal(result.status, 403);
      assert.equal(result.cache, 'no-store');
      const expected = client === 'legacy'
        ? { status: 'forbidden', message: fallbackForStatus('forbidden') }
        : { status: 'forbidden', feedbackVersion: 1 };
      if (client === 'mini') expected.code = 'authorization_forbidden';
      assert.deepEqual(result.body, expected);
      assert.equal(resultCode(result.body), client === 'mini' ? 'authorization_forbidden' : 'forbidden');
    }
    for (const result of [await call('getScoreResults', 'guest', client), await call('unmatched', 'guest', client),
      await call('expired', 'expired', client)]) {
      assert.equal(result.status, 401);
      assert.equal(result.cache, 'no-store');
      assert.deepEqual(result.body, client === 'legacy'
        ? { status: 'auth_failed', message: fallbackForStatus('auth_failed') }
        : { status: 'auth_failed', feedbackVersion: 1 });
    }
  }
});

test('旧版人事导入回执统一收到作废预览的错误码，不依赖路径是否匹配', async t => {
  const call = await fixture(t);
  for (const route of ['getScoreResults', 'legacy', 'unmatched']) {
    const result = await call(route, 'denied', 'mini', { requestId: 'imp_legacy_123456' });
    assert.equal(result.status, 403);
    assert.deepEqual(result.body, { status: 'forbidden', code: 'permission_denied', feedbackVersion: 1 });
  }
});

test('保留登录、切换角色、来源失效、已授权资源不存在和模板锁定的处置分支', async t => {
  const call = await fixture(t);
  for (const status of ['context_forbidden', 'origin_not_allowed', 'method_disabled', 'account_frozen',
    'org_access_denied', 'org_context_required', 'claim_paused', 'no_context']) {
    const reply = await call('workflow', status);
    assert.equal(reply.status, 403);
    assert.deepEqual(reply.body, { status, feedbackVersion: 1 });
  }
  assert.equal((await call('loginFixture', 'guest')).body.status, 'invalid_password');
  const missing = await call('record', 'reader');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.status, 'not_found');
  const locked = await call('restricted', 'reader');
  assert.equal(locked.status, 200);
  assert.equal(locked.body.code, 'objective_template_locked');
});

test('96 次并发的日志、授权读取和拒绝互不串用', async t => {
  const call = await fixture(t);
  const roles = ['guest', 'reader', 'denied'];
  const results = await Promise.all(Array.from({ length: 96 }, (_, i) => call('getScoreResults', roles[i % 3])));
  assert.equal(new Set(results.map(r => r.event.traceId)).size, results.length);
  for (const [i, reply] of results.entries()) {
    assert.equal(reply.status, [401, 200, 403][i % 3]);
    assert.equal(reply.event.httpStatus, reply.status);
    assert.equal(reply.body.data?.total, reply.status === 200 ? 17 : undefined);
  }
});
