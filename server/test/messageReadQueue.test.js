'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { AsyncLocalStorage } = require('node:async_hooks');
const { createMessageReadQueue } = require('../src/middleware/messageReadQueue');

function submit(queue, name, next = () => {}, headers = { authorization: 'fixture' }) {
  const req = { method: 'POST', operation: '/api/' + name, headers, rawHeaders: Object.entries(headers).flat() };
  const res = Object.assign(new EventEmitter(), {
    setHeader(key, value) { this[key] = value; },
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; this.finish(); },
    finish() { this.writableEnded = true; this.emit('finish'); },
    close() { this.destroyed = true; this.emit('close'); }
  });
  res.done = queue(req, res, () => { res.entered = true; next(res); });
  return res;
}

function fill(queue) {
  return Array.from({ length: 4 }, () => submit(queue, 'getMessageOverview'));
}

test('72 人同时加载两路消息时最多同时执行 8 份，排队保留各自的追踪上下文', async () => {
  const queue = createMessageReadQueue();
  const store = new AsyncLocalStorage();
  let active = 0, peak = 0;
  const tasks = Array.from({ length: 144 }, (_, i) => store.run(i, () =>
    submit(queue, i % 2 ? 'listTodos' : 'listNotifications', res => {
      assert.equal(store.getStore(), i);
      peak = Math.max(peak, ++active);
      setImmediate(() => { active--; res.finish(); });
    })));
  await Promise.all(tasks.map(r => r.done));
  assert.equal(peak, 8);
  assert(tasks.every(r => r.entered));
});

test('待办、通知、旧版概览按相同份额排队，断线和完成不会重复放行', async () => {
  const queue = createMessageReadQueue();
  const active = fill(queue);
  const cancelled = submit(queue, 'getMessageOverview');
  const first = submit(queue, 'getTodoCount');
  const second = submit(queue, 'getNotificationUnreadCount');
  const behind = submit(queue, 'getMessageOverview');
  cancelled.close();
  active[0].close();
  active[0].finish();
  await Promise.all([cancelled.done, first.done, second.done]);
  assert(!cancelled.entered && !cancelled.body);
  assert(first.entered && second.entered && !behind.entered);
  first.finish();
  assert(!behind.entered);
  second.close();
  await behind.done;
  assert(behind.entered);
  behind.finish();
  active.slice(1).forEach(r => r.finish());
});

test('超量和超时均为 429，其他业务和未携带凭据的请求继续原链路', async () => {
  const queue = createMessageReadQueue({ timeoutMs: 20 });
  const active = fill(queue);
  const pending = Array.from({ length: 124 }, () => submit(queue, 'getMessageOverview'));
  for (const name of ['submitScoreRecord', 'getTimeConfig', 'markNotificationRead']) {
    assert(submit(queue, name).entered);
  }
  assert(submit(queue, 'listTodos', () => {}, {}).entered);
  const excess = submit(queue, 'listTodos');
  assert.equal(excess.statusCode, 429);
  pending.slice(1).forEach(r => r.close());
  await pending[0].done;
  for (const r of [pending[0], excess]) {
    assert.equal(r.statusCode, 429);
    assert.equal(r['Retry-After'], '1');
    assert.equal(r.body.status, 'rate_limited');
    assert(!r.entered);
  }
  active.forEach(r => r.finish());
  assert(submit(queue, 'listTodos').entered);
});

test('排队计入未解析正文和头部开销，取消释放预算，出队之后才取会话和版本', async () => {
  const queue = createMessageReadQueue();
  const active = fill(queue);
  const headers = { cookie: 'fixture', 'content-length': String(512 * 1024) };
  const pending = Array.from({ length: 7 }, () => submit(queue, 'listTodos', () => {}, headers));
  assert.equal(submit(queue, 'listNotifications', () => {}, headers).statusCode, 429);
  pending.forEach(r => r.close());
  let revision = 1, allowed = true, actual;
  const delayed = submit(queue, 'listNotifications', () => { actual = { revision, allowed }; }, headers);
  assert.equal(actual, undefined);
  revision++;
  allowed = false;
  active.forEach(r => r.finish());
  await delayed.done;
  assert.deepEqual(actual, { revision: 2, allowed: false });
  delayed.finish();
});
