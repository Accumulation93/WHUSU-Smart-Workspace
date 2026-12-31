'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { gzipSync, gunzipSync } = require('node:zlib');
const { runBackup } = require('../backup');
const { RESERVE } = require('../src/utils/hourlyBackupBudget');

const sql = 'CREATE TABLE fixture (id INT PRIMARY KEY); INSERT INTO fixture VALUES (1);\n';
const now = Date.parse('2026-12-25T12:00:00Z');
const free = bytes => ({ status: 'ok', availableBytes: RESERVE + bytes });
const unknown = { status: 'unknown', availableBytes: null };
const low = { code: 'BACKUP_LOW_SPACE' };

function setup(t, { dump = 'process.stdout.write(' + JSON.stringify(sql) + ')', archive } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hourly-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, 'backups');
  const uploadDir = path.join(root, 'audit');
  fs.mkdirSync(directory);
  fs.mkdirSync(path.join(uploadDir, '_tmp'), { recursive: true });
  fs.writeFileSync(path.join(uploadDir, '_tmp', 'pending'), 'temporary');
  fs.writeFileSync(path.join(uploadDir, 'sample'), 'original');
  function oldFile(name, ageHours) {
    const file = path.join(directory, name);
    fs.writeFileSync(file, gzipSync(Buffer.alloc(32)));
    const time = new Date(now - ageHours * 3600000);
    fs.utimesSync(file, time, time);
    return file;
  }
  const prefix = 'whusu_smart_workspace-2026-12-24T10-00-00';
  const old = [oldFile(prefix + '.sql.gz', 26), oldFile(prefix + '.uploads.tar.gz', 26)];
  const migration = oldFile('pre-deployment.sql.gz', 48);
  const recent = oldFile('whusu_smart_workspace-2026-12-24T14-00-00.sql.gz', 22);
  const before = fs.readdirSync(directory).sort();
  const commands = [], messages = [];
  const options = {
    directory, uploadDir, db: {}, now,
    readBudget: async () => free(1024 ** 3),
    report: message => messages.push(message),
    spawnProcess(name, args, options) {
      commands.push(name);
      const config = { ...options, windowsHide: true };
      if (name === 'tar' && !archive) return spawn(name, args, config);
      return spawn(process.execPath, ['-e', name === 'tar' ? archive : dump], config);
    }
  };
  function unchanged() {
    assert.deepEqual(fs.readdirSync(directory).sort(), before);
    for (const file of old) assert.deepEqual(gunzipSync(fs.readFileSync(file)), Buffer.alloc(32));
  }
  return { options, commands, messages, unchanged, old, migration, recent };
}

test('预估 SQL 和附件总量不足时，保留 3 GiB、全部旧备份并跳过子进程', async t => {
  assert.equal(RESERVE, 3 * 1024 ** 3);
  const { options, commands, unchanged, old } = setup(t);
  const combined = old.reduce((size, file) => size + fs.statSync(file).size, 0);
  await assert.rejects(runBackup({ ...options, readBudget: async () => free(combined) }), low);
  assert.deepEqual(commands, []);
  unchanged();
});

test('空间不可测时告警并继续，完整备份可还原，过期清理只处理自有文件', async t => {
  const { options, messages, old, migration, recent } = setup(t);
  const result = await runBackup({ ...options, readBudget: async () => unknown });
  assert.equal(result.complete, true);
  assert.equal(messages.filter(message => message.includes('space unknown')).length, 1);
  assert.equal(gunzipSync(fs.readFileSync(result.outFile)).toString(), sql);
  const list = spawnSync('tar', ['-tzf', result.archive], { encoding: 'utf8', windowsHide: true });
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /audit\/sample/);
  assert.doesNotMatch(list.stdout, /_tmp/);
  for (const file of old) assert.equal(fs.existsSync(file), false);
  assert.ok(fs.existsSync(recent) && fs.existsSync(migration));
  assert.equal(fs.readFileSync(path.join(options.uploadDir, 'sample'), 'utf8'), 'original');
  await assert.rejects(runBackup(options), /already in use/);
  assert.equal(gunzipSync(fs.readFileSync(result.outFile)).toString(), sql);
});

test('缺附件目录时保留单独 SQL 和原有成套备份，不执行过期清理', async t => {
  const { options, commands, messages, old } = setup(t);
  const result = await runBackup({ ...options, uploadDir: path.join(options.uploadDir, 'missing') });
  assert.equal(result.complete, false);
  assert.deepEqual(commands, ['mysqldump']);
  assert.equal(gunzipSync(fs.readFileSync(result.outFile)).toString(), sql);
  assert.ok(messages.some(message => message.includes('SQL-only')));
  for (const file of old) assert.ok(fs.existsSync(file));
});

test('压缩写入按累计字节扣减，后续余量未知时仍不能超预算', async t => {
  const { options, unchanged } = setup(t);
  fs.writeFileSync(path.join(options.uploadDir, 'sample'), randomBytes(16000));
  let reads = 0;
  await assert.rejects(runBackup({ ...options, readBudget: async () => ++reads === 1 ? free(1024) : unknown }), low);
  unchanged();
});

test('数据库输出超过 4 MiB 时重新检测，不足就中止并清理残片', async t => {
  const { options, unchanged, commands } = setup(t, { dump: 'process.stdout.write(require("node:crypto").randomBytes(6*1024**2))' });
  let reads = 0;
  await assert.rejects(runBackup({ ...options, readBudget: async () => free(++reads === 1 ? 10 * 1024 ** 2 : 0) }), low);
  assert.equal(reads, 2);
  assert.deepEqual(commands, ['mysqldump']);
  unchanged();
});

test('附件输出超过 4 MiB 时重新检测，附件和新 SQL 同时撤销', async t => {
  const { options, unchanged, commands } = setup(t);
  fs.writeFileSync(path.join(options.uploadDir, 'sample'), randomBytes(5 * 1024 ** 2));
  let reads = 0;
  await assert.rejects(runBackup({ ...options, readBudget: async () => free(++reads <= 2 ? 10 * 1024 ** 2 : 0) }), low);
  assert.equal(reads, 3);
  assert.deepEqual(commands, ['mysqldump', 'tar']);
  unchanged();
});

test('附件进程失败、空导出和正常停机都保留旧组，不留本轮残片', async t => {
  const failure = setup(t, { archive: 'process.stdout.write("partial"); process.exitCode=2' });
  await assert.rejects(runBackup(failure.options), /exited with code 2/);
  failure.unchanged();
  const empty = setup(t, { dump: 'process.exitCode=0' });
  await assert.rejects(runBackup(empty.options), /Empty SQL/);
  empty.unchanged();
  const stopping = setup(t, { dump: 'setTimeout(() => {}, 5000)' });
  const controller = new AbortController();
  const pending = runBackup({ ...stopping.options, signal: controller.signal });
  setImmediate(() => controller.abort());
  await assert.rejects(pending, { name: 'AbortError' });
  stopping.unchanged();
});

test('相同附件只占一份空间，SQL 各自独立，淘汰旧组后新组仍可读取', async t => {
  const { options } = setup(t, { archive: 'process.stdout.write("same")' });
  const first = await runBackup(options);
  const second = await runBackup({ ...options, now: now + 3600000 });
  assert.equal(fs.statSync(first.archive).ino, fs.statSync(second.archive).ino);
  assert.equal(fs.statSync(second.archive).nlink, 2);
  assert.notEqual(fs.statSync(first.outFile).ino, fs.statSync(second.outFile).ino);
  const expired = new Date(now - 26 * 3600000);
  fs.utimesSync(first.outFile, expired, expired);
  const third = await runBackup({ ...options, now: now + 7200000 });
  assert.equal(fs.existsSync(first.archive), false);
  assert.equal(fs.existsSync(first.outFile), false);
  assert.equal(fs.statSync(second.archive).nlink, 2);
  assert.equal(fs.readFileSync(third.archive, 'utf8'), 'same');
  assert.equal(gunzipSync(fs.readFileSync(second.outFile)).toString(), sql);
});

test('等长不同内容不能合并，硬链接不可用时保留新旧完整副本', async t => {
  const { options, messages } = setup(t, { archive: 'process.stdout.write("abcd")' });
  const first = await runBackup(options);
  fs.writeFileSync(first.archive, 'wxyz');
  const second = await runBackup({ ...options, now: now + 3600000 });
  assert.equal(fs.readFileSync(first.archive, 'utf8'), 'wxyz');
  assert.equal(fs.readFileSync(second.archive, 'utf8'), 'abcd');
  assert.equal(fs.statSync(first.archive).nlink, 1);
  t.mock.method(fs.promises, 'link', async () => { throw Object.assign(new Error(), { code: 'ENOTSUP' }); });
  const third = await runBackup({ ...options, now: now + 7200000 });
  assert.equal(fs.statSync(second.archive).nlink, 1);
  assert.equal(fs.readFileSync(third.archive, 'utf8'), 'abcd');
  assert.ok(messages.some(m => m.includes('ENOTSUP')));
  assert.ok(!fs.readdirSync(options.directory).some(name => name.includes('.partial')));
});
