'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createLogDiskBudgetReader } = require('../src/utils/logDiskBudget');
const unknown = { status: 'unknown', availableBytes: null };
const stats = { bsize: 4096n, bavail: 3n, bfree: 100n };
const ok = { status: 'ok', availableBytes: 12288 };
const missing = () => { throw Object.assign(new Error(), { code: 'ENOENT' }); };

test('按普通用户可用块计算，零可用空间与检测失败不同', async () => {
  const read = createLogDiskBudgetReader({ statfs: async (file, options) => {
    assert.deepEqual(options, { bigint: true });
    return file.endsWith('empty') ? { ...stats, bavail: 0n } : stats;
  } });
  assert.deepEqual(await read('logs/full.log'), ok);
  assert.deepEqual(await read('empty'), { status: 'ok', availableBytes: 0 });
});

test('缺失路径逐级回退到最近的现有父目录，根目录也不存在则停止', async () => {
  const parent = path.resolve('logs');
  const paths = [];
  const read = createLogDiskBudgetReader({ statfs: async file => {
    paths.push(file);
    return file === parent ? stats : missing();
  } });
  assert.deepEqual(await read('logs/today/item.log'), ok);
  assert.deepEqual(paths, [path.join(parent, 'today', 'item.log'), path.join(parent, 'today'), parent]);
  assert.deepEqual(await read(path.parse(parent).root), unknown);
  assert.equal(paths.length, 4);
});

test('拒绝访问不改测父目录，接口不可用、异常和无效读数均返回未知', async () => {
  let attempts = 0;
  const read = createLogDiskBudgetReader({ statfs() {
    attempts++;
    throw Object.assign(new Error(), { code: 'EACCES' });
  } });
  for (const input of [null, '', '  ', {}, 'logs']) assert.deepEqual(await read(input), unknown);
  assert.equal(attempts, 1);
  for (const statfs of [null, async () => { throw new Error(); }, async () => ({}),
    async () => ({ bsize: 0n, bavail: 1n }), async () => ({ ...stats, bavail: -1n }),
    async () => ({ ...stats, bavail: 1n << 60n })]) {
    assert.deepEqual(await createLogDiskBudgetReader({ statfs })('logs'), unknown);
  }
});

test('同一路径合并并发，10 秒有效期从观测开始计算，各路径独立', async () => {
  let clock = 0;
  let calls = 0;
  let finish;
  const first = new Promise(resolve => { finish = resolve; });
  const read = createLogDiskBudgetReader({ now: () => clock, statfs: async () => {
    calls++;
    return calls === 1 ? first : { ...stats, bavail: 1n };
  } });
  const results = Array.from({ length: 64 }, (_, i) => read(i % 2 ? './logs' : path.resolve('logs')));
  assert.equal(calls, 1);
  assert.equal((await read('elsewhere')).availableBytes, 4096);
  clock = 4000;
  finish(stats);
  for (const result of await Promise.all(results)) assert.deepEqual(result, ok);
  clock = 9999;
  assert.deepEqual(await read('logs'), ok);
  assert.equal(calls, 2);
  clock = 10000;
  assert.equal((await read('logs')).availableBytes, 4096);
  assert.equal(calls, 3);
});

test('失败后可恢复，缓存路径数量有上限', async () => {
  let clock = 0;
  let calls = 0;
  const read = createLogDiskBudgetReader({ now: () => clock, statfs: async () => {
    if (++calls === 1) throw new Error();
    return stats;
  } });
  assert.deepEqual(await read('logs'), unknown);
  clock = 10000;
  assert.deepEqual(await read('logs'), ok);
  for (let i = 0; i < 64; i++) await read('logs/' + i);
  assert.deepEqual(await read('logs'), ok);
  assert.equal(calls, 67);
});
