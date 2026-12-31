'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const express = require('express');

// 本地 HTTP 验证只注入已认证会话、固定时钟和内存接收器。无数据库连接，无文件日志。
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: {} };
const { orgContextMiddleware, ORG_CONTEXT_BYPASS_PATHS } = require('../src/middleware/orgContext');
const { parseJsonBody } = require('../src/middleware/jsonBodyLimit');
const { runAudit, identify } = require('../src/utils/operationContext');
const route = require.resolve('../src/core/routes/operationEvents');
const local = createRequire(route);
const url = '/api/operationEvents';
const page = 'subpackages/main/pages/portal/portal';
const time = Date.UTC(2027, 0, 1);
const fixed = { enter: 'page_show', leave: 'page_hide', showDialog: 'change', confirmDialog: 'confirm',
  cancelDialog: 'cancel', requestRejected: 'failure', networkFailure: 'failure' };
const event = (n, changes = {}) => {
  const at = changes.at ?? time;
  return { eventId: 'mp-' + at.toString(36) + '-abcdefgh-' + n, at, kind: 'tap', page, action: 'onCardTap', ...changes };
};

async function harness(t, manifest) {
  const ctx = { now: time, sink: true, records: [], queued: [], tokenSource: 'header', account: 'user', person: 'one',
    context: { role: 'user', contextId: 'role-a', personId: 'one', organizationId: 'org-a' }, session: 'active' };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(route, 'utf8'), {
    module, Date: { now: () => ctx.now },
    require(name) {
      if (name === '../../config/operationActions.json' && manifest !== undefined) {
        if (!manifest) throw Error('missing fixture');
        return manifest;
      }
      return local(name);
    }
  }, { filename: route });
  const app = express();
  app.use((req, res, next) => {
    req.authAccount = { id: ctx.account, personId: ctx.person };
    req.authSession = { id: ctx.session };
    req.authTokenSource = ctx.tokenSource;
    req.authContext = { ...ctx.context };
    next();
  });
  app.use(parseJsonBody);
  app.use(orgContextMiddleware);
  app.use((req, res, next) => {
    if (ctx.switched) req.authContext.organizationId = 'org-b';
    runAudit(url, row => {
      if (ctx.sink instanceof Error) throw ctx.sink;
      if (ctx.sink) {
        ctx.queued.push(row);
        ctx.records.push(JSON.parse(JSON.stringify(row.detail.events)));
      }
      return ctx.sink;
    }, () => {
      identify(req.authAccount, req.authContext);
      next();
    });
  });
  app.use('/api', module.exports);
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  ctx.base = 'http://127.0.0.1:' + server.address().port;
  ctx.post = async (body, path = url, type = 'application/json') => {
    const response = await fetch(ctx.base + path, {
      method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body)
    });
    return { code: response.status, body: await response.json(), retry: response.headers.get('retry-after') };
  };
  return ctx;
}

test('小程序实际参数贯通 HTTP、静态清单、服务端身份与接收器，操作仅标为客户端申报', async t => {
  const { create } = require('../../miniprogram/utils/operationEvents');
  const ctx = await harness(t);
  const events = [];
  const client = create({
    getSnapshot: () => ({ token: 'local', orgId: 'org-a', contextId: 'role-a', role: 'user' }),
    isCurrent: () => true
  }, (items, done) => { events.push(...items); done(); });
  client.record('enter', 'page_show', { route: page });
  client.record('onCardTap', 'tap', { route: page });
  client.record('leave', 'page_hide', { route: page });
  client.flush(true);
  assert.equal(events.length, 3);
  ctx.now = Date.now();
  assert.deepEqual((await ctx.post({ events })).body, { status: 'success', accepted: 3 });
  assert.equal(ctx.queued.length, 1);
  const row = ctx.queued[0];
  assert.deepEqual([row.kind, row.operation, row.accountId, row.personId, row.orgId, row.contextId, row.role],
    ['ui', url, 'user', 'one', 'org-a', '', '']);
  assert.deepEqual(JSON.parse(JSON.stringify(row.detail)), { source: 'client', events });
});

test('已认证成员与管理员均能上报，支持七类事件和同批、跨批去重', async t => {
  assert.equal(ORG_CONTEXT_BYPASS_PATHS.has(url), false);
  const ctx = await harness(t);
  const rows = Object.entries(fixed).map(([action, kind], i) => event(i + 1, { action, kind }));
  rows.push(event(8), event(9, { kind: 'change', action: 'onSelect' }));
  const first = await ctx.post({ events: [...rows, rows[0]] });
  assert.equal(first.code, 200);
  assert.deepEqual(first.body, { status: 'success', accepted: rows.length });
  assert.deepEqual(ctx.records, [rows]);
  assert.equal((await ctx.post({ events: rows })).body.accepted, 0);
  assert.equal((await ctx.post({ events: [rows[0], event(10)] })).body.accepted, 1);
  ctx.context = { ...ctx.context, role: 'admin', contextId: 'role-b' };
  assert.equal((await ctx.post({ events: rows })).body.accepted, rows.length);
  assert.deepEqual(ctx.records, [rows, [event(10)], rows]);
});

test('仅接收已验证的请求头会话，账号、个人与组织上下文保持一致', async t => {
  const ctx = await harness(t);
  assert.equal((await fetch(ctx.base + url)).status, 404);
  const body = { events: [event(1)] };
  for (const [key, value] of [['account', ''], ['person', 'two'], ['session', ''], ['tokenSource', 'cookie'], ['switched', true]]) {
    const before = ctx[key];
    ctx[key] = value;
    assert.equal((await ctx.post(body)).code, 403);
    ctx[key] = before;
  }
  assert.equal(ctx.records.length, 0);
});

test('相同标识按组织和账号隔离，五分钟后去重到期', async t => {
  const ctx = await harness(t);
  const body = { events: [event(1)] };
  assert.equal((await ctx.post(body)).body.accepted, 1);
  ctx.context.organizationId = 'org-b';
  assert.equal((await ctx.post(body)).body.accepted, 1);
  ctx.account = 'other';
  assert.equal((await ctx.post(body)).body.accepted, 1);
  ctx.now += 299999;
  assert.equal((await ctx.post(body)).body.accepted, 0);
  ctx.now += 1;
  assert.equal((await ctx.post(body)).body.accepted, 1);
  assert.deepEqual(ctx.queued.map(row => [row.orgId, row.accountId]), [
    ['org-a', 'user'], ['org-b', 'user'], ['org-b', 'other'], ['org-b', 'other']
  ]);
});

test('整批校验字段、标识、时间、动作和数量，异常内容不入队也不回显', async t => {
  const ctx = await harness(t);
  const ok = event(1);
  const invalid = [
    null, { ...ok, accountId: 'client-text' }, { ...ok, detail: 'client-text' },
    { ...ok, personId: 'client-text' }, { ...ok, source: 'server' }, { ...ok, action: 'client-text' },
    { ...ok, kind: 'input' }, { ...ok, action: null }, { ...ok, action: 'enter' },
    { ...ok, kind: 'page_show' }, { ...ok, kind: 'failure' }, { ...ok, action: 'requestRejected' },
    { ...ok, page: page + '?q=client-text' }, { ...ok, page: 'subpackages/other/other' },
    { ...ok, eventId: 'client-text' }, { ...ok, at: time - 1 }, { ...ok, at: String(time) },
    event(2, { at: time - 86400001 }), event(2, { at: time + 300001 })
  ];
  for (const body of [
    {}, { events: {} }, { events: [] }, { events: [ok], role: 'admin' },
    { events: Array(17).fill(ok) }, ...invalid.map(row => ({ events: [ok, row] }))
  ]) {
    const result = await ctx.post(body);
    assert.equal(result.code, 400);
    assert.deepEqual(result.body, { status: 'invalid_params' });
  }
  assert.equal((await ctx.post({ events: [ok] }, url + '?extra=1')).code, 400);
  assert.equal((await ctx.post({ events: [ok] }, url, 'text/plain')).code, 400);
  assert.equal(ctx.records.length, 0);
  const rows = Array.from({ length: 16 }, (_, i) => event(i + 1));
  assert.equal((await ctx.post({ events: rows })).body.accepted, 16);
  assert.deepEqual(ctx.records, [rows]);
});

test('操作上报单独限制为 8 KiB，大小写和末尾斜线一致', async t => {
  const ctx = await harness(t);
  for (const path of [url, url + '/', url.toLowerCase()]) {
    const response = await ctx.post({ events: [event(1)], extra: 'x'.repeat(8192) }, path);
    assert.equal(response.code, 413);
    assert.equal(response.body.status, 'payload_too_large');
  }
  assert.equal(ctx.records.length, 0);
});

test('缺失或格式错误的生成清单只暂停上报，不放行自由文本', async t => {
  for (const source of [null, { pages: [], actions: [] }, { pages: [page], actions: ['onCardTap'] },
    { pages: [page], actions: [...Object.keys(fixed), 'unsafe text'] }]) {
    const ctx = await harness(t, source);
    assert.equal((await ctx.post({ events: [event(1)] })).code, 503);
    assert.equal(ctx.records.length, 0);
  }
});

test('接收器忙或失败时不标成已接受，恢复后只接受一次', async t => {
  const ctx = await harness(t);
  const body = { events: [event(1)] };
  for (const sink of [false, Error('internal-only')]) {
    ctx.sink = sink;
    const response = await ctx.post(body);
    assert.equal(response.code, 503);
    assert.deepEqual(response.body, { status: 'unavailable' });
  }
  ctx.sink = true;
  assert.equal((await ctx.post(body)).body.accepted, 1);
  assert.equal((await ctx.post(body)).body.accepted, 0);
  assert.equal(ctx.records.length, 1);
});

test('账号限频覆盖切换角色，进程总量独立受限，时间窗结束后恢复', async t => {
  const ctx = await harness(t);
  for (let i = 1; i <= 60; i++) assert.equal((await ctx.post({ events: [event(i)] })).code, 200);
  ctx.context.contextId = 'another';
  const limited = await ctx.post({ events: [event(61)] });
  assert.equal(limited.code, 429);
  assert.equal(limited.retry, '60');
  ctx.account = 'other';
  for (let i = 1; i <= 59; i++) assert.equal((await ctx.post({ events: [event(i)] })).code, 200);
  assert.equal((await ctx.post({ events: [event(60)] })).code, 429);
  ctx.now += 1000;
  assert.equal((await ctx.post({ events: [event(60)] })).code, 200);
  ctx.account = 'user';
  ctx.now += 60000;
  assert.equal((await ctx.post({ events: [event(61)] })).code, 200);
  assert.equal(ctx.records.length, 121);
});
