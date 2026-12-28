'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createSubmissionQueue } = require('../src/modules/scoring/services/submissionQueue');

test('等待不占执行名额，先到先处理，重复释放不会超额', async () => {
  const acquire = createSubmissionQueue(1, 2, 2000);
  const release = await acquire(new EventEmitter());
  const first = new EventEmitter();
  const second = new EventEmitter();
  const a = acquire(first);
  const b = acquire(second);
  assert.equal(await acquire(new EventEmitter()), null);
  release();
  release();
  const next = await a;
  assert.equal(first.listenerCount('close'), 0);
  assert.equal(second.listenerCount('close'), 1);
  next();
  (await b)();
  assert.equal(second.listenerCount('close'), 0);
});

test('排队断线、超时或已结束均不进入写入，后续请求仍可提交', async () => {
  const acquire = createSubmissionQueue(1, 1, 20);
  const release = await acquire(new EventEmitter());
  const client = new EventEmitter();
  const wait = acquire(client);
  client.emit('close');
  assert.equal(await wait, null);
  const timeout = new EventEmitter();
  assert.equal(await acquire(timeout), null);
  assert.equal(timeout.listenerCount('close'), 0);
  release();
  assert.equal(await acquire({ destroyed: true }), null);
  assert.equal(await acquire({ writableEnded: true }), null);
  const again = await acquire(new EventEmitter());
  assert.equal(typeof again, 'function');
  again();
});
