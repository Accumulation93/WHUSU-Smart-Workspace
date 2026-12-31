'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');

process.env.DB_USER = 'profile_transaction_test';
process.env.DB_PASSWORD = randomBytes(24).toString('hex');
const pool = require('../src/config/db');
const isolation = 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED';

test('资料事务单独设置隔离级别，普通事务保持默认，启动失败不放回连接', async t => {
  const calls = [];
  let failAt;
  function record(step) {
    calls.push(step);
    if (step === failAt) throw new Error('fixture');
  }
  const connection = {
    query: async sql => record(sql),
    beginTransaction: async () => record('begin'),
    commit: async () => record('commit'),
    rollback: async () => record('rollback'),
    release: () => record('release'),
    destroy: () => record('destroy')
  };
  t.mock.method(pool, 'getConnection', async () => connection);
  const work = async conn => { assert.equal(conn, connection); record('work'); };
  await pool.withTransaction(work, { readCommitted: true });
  await pool.withTransaction(work);
  assert.deepEqual(calls.splice(0), [isolation, 'begin', 'work', 'commit', 'release', 'begin', 'work', 'commit', 'release']);
  for (failAt of [isolation, 'begin', 'work']) {
    await assert.rejects(pool.withTransaction(work, { readCommitted: true }), /fixture/);
    if (failAt === isolation) assert.deepEqual(calls.splice(0), [isolation, 'destroy']);
    if (failAt === 'begin') assert.deepEqual(calls.splice(0), [isolation, 'begin', 'destroy']);
    if (failAt === 'work') assert.deepEqual(calls.splice(0), [isolation, 'begin', 'work', 'rollback', 'release']);
  }
});
