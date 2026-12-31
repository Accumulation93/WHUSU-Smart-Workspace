'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { options, query } = require('../scripts/readOperationLedger');
const { createLogRetention, scheduleLogPruning, pruneApplicationLogs } = require('../src/utils/logRetention');
const { createDiskPressure } = require('../src/utils/logDiskPressure');
const db = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: db };
process.env.AUTH_IDENTITY_SECRET = randomBytes(48).toString('hex');
const ledger = require('../src/core/models/operationLedger');

const sample = () => ({
  traceId: randomUUID(), kind: 'api', at: Date.now(), operation: '/api/summary',
  orgId: 'org-a', status: 'success', httpStatus: 200, detail: { count: 1 }
});

test('参数先整批校验，最多每 50 条写一次，失败不吞错', async () => {
  const calls = [];
  db.query = async (sql, [values]) => {
    assert.match(sql, /INSERT INTO operation_ledger/);
    assert.doesNotMatch(sql, /\/api\/summary|org-a/);
    calls.push(values.length);
  };
  await ledger.insertBatch([]);
  await assert.rejects(ledger.insertBatch([...Array.from({ length: 50 }, sample), { ...sample(), kind: 'unknown' }]));
  await assert.rejects(ledger.insertBatch([{ ...sample(), detail: { value: 'x'.repeat(32768) } }]));
  assert.deepEqual(calls, []);
  await ledger.insertBatch(Array.from({ length: 101 }, sample));
  assert.deepEqual(calls, [50, 50, 1]);
  db.query = async () => { throw new Error('unavailable'); };
  await assert.rejects(ledger.insertBatch([sample()]), /unavailable/);
});

test('并发重复写入遇到死锁只重试原批次一次，持续失败仍会上报', async () => {
  const calls = [];
  db.query = async (sql, params) => {
    calls.push(params);
    if (calls.length !== 2) throw Object.assign(new Error('deadlock'), { code: 'ER_LOCK_DEADLOCK' });
  };
  await ledger.insertBatch([sample()]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
  await assert.rejects(ledger.insertBatch([sample()]), { code: 'ER_LOCK_DEADLOCK' });
  assert.equal(calls.length, 4);
});

test('三类操作和评分历史分别限制清理轮数，单次每类最多 1500 条', async () => {
  const calls = [];
  db.query = async (sql, params) => {
    assert.match(sql, /ORDER BY created_at,id LIMIT 250$/);
    assert.equal(params.length, sql.includes('scoring_audit_history') ? 1 : 2);
    calls.push(sql);
    return [{ affectedRows: 250 }];
  };
  assert.deepEqual(await ledger.pruneExpired(), { api: 1500, critical: 1500, ui: 1500, scoring: 1500 });
  assert.equal(calls.length, 24);
});

test('按最小磁盘余量确定重要记录期限，边界、短暂下降和读取失败不提前清理', async () => {
  const GiB = 1024 ** 3;
  const ample = { application: 24 * GiB, database: 24 * GiB, backup: 24 * GiB };
  for (const source of Object.keys(ample)) {
    for (const [bytes, expected] of [
      [10 * GiB, 90], [10 * GiB - 1, 30], [7 * GiB, 30], [7 * GiB - 1, 14],
      [5 * GiB, 14], [5 * GiB - 1, 7], [0, 7]
    ]) {
      const days = createLogRetention();
      const low = { ...ample, [source]: bytes };
      assert.equal(days(low), 90);
      assert.equal(days(low), expected);
      assert.equal(days(ample), 90);
    }
  }
  const days = createLogRetention();
  const low = { ...ample, backup: 0 };
  for (const unknown of [null, undefined, NaN, -1, '0']) {
    assert.equal(days(low), 90);
    assert.equal(days({ ...low, database: unknown }), 90);
  }
  let ms = 0;
  const monitor = createDiskPressure({ now: () => ms, report: () => {}, read: async () => {
    if (ms > 0) throw new Error('offline');
    return { status: 'ok', availableBytes: 0 };
  } });
  await monitor.observe();
  assert.equal(monitor.availableBytes, 0);
  ms += 300000;
  await monitor.observe();
  assert.equal(monitor.availableBytes, null);
});

test('非法重要日志保留期不会执行任何删除', async () => {
  db.query = async () => assert.fail('不得清理');
  for (const value of [-1, 0, 6, 7.5, 91, NaN, '7', null]) {
    await assert.rejects(ledger.pruneExpired(value), { code: 'invalid_operation_ledger_input' });
    await assert.rejects(require('../src/core/models/authLogRetention').pruneAuthLogs(value), RangeError);
    await assert.rejects(pruneApplicationLogs(value), RangeError);
  }
});

test('仅轮换本应用过期普通与错误文件，完整保留最后七日并跳过链接、目录和无关文件', async t => {
  const path = require('node:path');
  const fs = require('node:fs/promises');
  const root = path.resolve(__dirname, '../logs');
  const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'application-logs-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = name => path.join(dir, name);
  const now = Date.UTC(2026, 11, 31);
  const day = 86400000;
  t.mock.method(Date, 'now', () => now);
  const io = {
    realpath: async name => { assert.equal(name, root); return name; },
    readdir: async (name, options) => { assert.equal(name, root); return fs.readdir(dir, options); },
    lstat: async name => fs.lstat(file(path.basename(name))),
    unlink: async name => { assert.equal(path.dirname(name), root); await fs.unlink(file(path.basename(name))); }
  };
  for (const [name, age] of [
    ['combined-2026-12-21.log.1', 10], ['combined-2026-12-22.log', 7],
    ['error-2026-12-15.log', 16], ['error-2026-09-01.log', 100],
    ['deploy-2026-09-01.log', 100], ['combined-2026-09-01.log', 100]
  ]) {
    await fs.writeFile(file(name), 'test');
    await fs.utimes(file(name), new Date(now), new Date(now - age * day));
  }
  await fs.link(file('combined-2026-09-01.log'), file('hard-link'));
  await fs.mkdir(file('combined-2026-09-02.log'));
  assert.equal(await pruneApplicationLogs(7, { ...io, realpath: async () => dir }), 0);
  assert.equal(await pruneApplicationLogs(90, io), 2);
  assert.equal(await pruneApplicationLogs(14, io), 1);
  assert.equal(await pruneApplicationLogs(7, io), 0);
  assert.deepEqual((await fs.readdir(dir)).sort(), ['combined-2026-09-01.log', 'combined-2026-09-02.log',
    'combined-2026-12-22.log', 'deploy-2026-09-01.log', 'hard-link']);
});

test('清理独立定时，失败后恢复，慢任务不重入，停机等待末批', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let calls = 0;
  let finish;
  const failed = [];
  const stop = scheduleLogPruning(async () => {
    calls++;
    if (calls === 1) throw new Error('offline');
    await new Promise(resolve => { finish = resolve; });
  }, error => failed.push(error.message));
  const step = async ms => {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };
  await step(299999);
  assert.equal(calls, 0);
  await step(1);
  assert.deepEqual(failed, ['offline']);
  await step(300000);
  await step(300000);
  assert.equal(calls, 2);
  let stopped = false;
  const stopping = stop().then(() => { stopped = true; });
  await step(300000);
  assert.equal(stopped, false);
  finish();
  await stopping;
  await step(300000);
  assert.equal(calls, 2);
});

test('本机查询要求单一组织，匿名只按跟踪号，限制每页条数与接受的筛选字段', async () => {
  const trace = randomUUID();
  for (const args of [[], ['--org', ''], ['--anonymous'], ['--anonymous', '--trace', trace, '--org', 'a'],
    ['--org', 'a', '--org', 'b'], ['--scoring'], ['--org', 'a', '--limit', '51'], ['--org', 'a', '--from', '2026-12-30']]) {
    assert.throws(() => options(args));
  }
  assert.deepEqual(options(['--anonymous', '--trace', trace]), { anonymous: true, traceId: trace });
  db.query = async () => assert.fail('不应发出查询');
  const invalid = { code: 'invalid_operation_ledger_input' };
  await assert.rejects(ledger.listForOrg(''), invalid);
  await assert.rejects(ledger.listAnonymousByTrace(''), invalid);
  await assert.rejects(ledger.listForOrg('one', { limit: 51 }), invalid);
  await assert.rejects(ledger.listForOrg('one', { ignored: true }), invalid);
  await assert.rejects(ledger.listScoringForOrg('one', { cursor: 'missing' }), invalid);
  const selected = options(['--org', 'one', '--scoring', '--record', 'r', '--from', '2026-01-02T00:00:00Z', '--limit', '7']);
  const result = await query({ listScoringForOrg: (org, filters) => [org, filters] }, selected);
  assert.deepEqual(result, ['one', { recordId: 'r', from: Date.UTC(2026, 0, 2), limit: 7 }]);
});
