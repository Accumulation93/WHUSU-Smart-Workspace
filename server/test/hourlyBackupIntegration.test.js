'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { gunzipSync } = require('node:zlib');
const mysql = require('mysql2/promise');
const { runBackup } = require('../backup');

const dataDir = process.env.HOURLY_BACKUP_TEST_DATADIR;
test('本机临时库完成小时备份，恢复操作流水和配套附件', { skip: !dataDir }, async t => {
  const db = {
    host: process.env.DEPLOY_TEST_DB_HOST, port: Number(process.env.DEPLOY_TEST_DB_PORT),
    user: process.env.DEPLOY_TEST_DB_USER, password: process.env.DEPLOY_TEST_DB_PASSWORD || ''
  };
  assert.equal(db.host, '127.0.0.1');
  assert.ok(Number.isInteger(db.port) && db.port > 0 && db.port <= 65535 && db.user);
  const connection = await mysql.createConnection({ ...db, timezone: 'Z' });
  const databases = [];
  t.after(async () => {
    try {
      for (const name of databases) await connection.query('DROP DATABASE ??', [name]);
    } finally { await connection.end(); }
  });
  const [[row]] = await connection.query('SELECT @@datadir AS dir');
  assert.equal(fs.realpathSync(row.dir), fs.realpathSync(dataDir));
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hourly-restore-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const kind of ['source', 'restored']) {
    const name = 'hourly_' + kind + '_' + randomBytes(8).toString('hex');
    await connection.query('CREATE DATABASE ?? CHARACTER SET utf8mb4', [name]);
    databases.push(name);
  }
  const [source, restored] = databases;
  await connection.query('USE ??', [source]);
  await connection.query(fs.readFileSync(path.join(__dirname, '../db/deploy/20261230173600_operation_ledger.sql'), 'utf8'));
  for (const kind of ['ui', 'api', 'critical']) {
    await connection.query('INSERT INTO operation_ledger SET ?', [{
      trace_id: randomBytes(16), kind, created_at: '2026-12-25 12:34:56.789', org_id: 'org',
      account_id: 'account', person_id: 'staff', context_id: 'context', assignment_id: 'assignment',
      role: 'user', operation: '/test', http_status: 200, status: 'success',
      detail: JSON.stringify({ label: '恢复校验', kind }), integrity_hmac: randomBytes(32)
    }]);
  }
  const uploadDir = path.join(directory, 'audit');
  fs.mkdirSync(uploadDir);
  const sample = randomBytes(16000);
  fs.writeFileSync(path.join(uploadDir, 'fixture.pdf'), sample);
  const options = {
    directory, uploadDir, db: { ...db, database: source },
    spawnProcess(command, args, options) {
      return spawn(command, command === 'mysqldump' ? ['--no-defaults', ...args] : args, { ...options, windowsHide: true });
    }
  };
  const now = Date.now();
  const first = await runBackup({ ...options, now });
  const backup = await runBackup({ ...options, now: now + 3600000 });
  assert.equal(backup.complete, true);
  // 不同平台的 tar 可能带有时间戳。独立验证新名字可以恢复，且不依赖第一组文件。
  fs.unlinkSync(first.archive);
  fs.unlinkSync(first.outFile);
  const load = spawnSync('mysql', [
    '--no-defaults', '--protocol=TCP', '--host=' + db.host, '--port=' + db.port, '--user=' + db.user,
    '--binary-mode', '--default-character-set=utf8mb4', restored
  ], { input: gunzipSync(fs.readFileSync(backup.outFile)), env: { ...process.env, MYSQL_PWD: db.password }, windowsHide: true });
  assert.equal(load.status, 0, String(load.stderr));
  const read = async name => (await connection.query('SELECT * FROM ??.operation_ledger ORDER BY id', [name]))[0];
  const result = await read(restored);
  assert.equal(result.length, 3);
  assert.deepEqual(result, await read(source));
  const extract = spawnSync('tar', ['-xOzf', backup.archive, 'audit/fixture.pdf'], { windowsHide: true });
  assert.equal(extract.status, 0, String(extract.stderr));
  assert.deepEqual(extract.stdout, sample);
});
