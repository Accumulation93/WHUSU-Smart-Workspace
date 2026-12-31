'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');

const dataDir = process.env.HOURLY_BACKUP_TEST_DATADIR;
test('隔离库空间不足时，日志迁移在创建任何表之前退出', { skip: !dataDir }, async t => {
  const config = {
    host: process.env.DEPLOY_TEST_DB_HOST,
    port: Number(process.env.DEPLOY_TEST_DB_PORT),
    user: process.env.DEPLOY_TEST_DB_USER, password: process.env.DEPLOY_TEST_DB_PASSWORD || ''
  };
  assert.equal(config.host, '127.0.0.1');
  assert.ok(Number.isInteger(config.port) && config.port > 0 && config.port <= 65535 && config.user);
  const connection = await mysql.createConnection(config);
  let created;
  t.after(async () => {
    try {
      if (created) await connection.query('DROP DATABASE ??', [created]);
    } finally { await connection.end(); }
  });
  const [[row]] = await connection.query('SELECT @@datadir AS dir');
  assert.equal(fs.realpathSync(row.dir), fs.realpathSync(dataDir));
  const name = 'log_space_' + randomUUID().replaceAll('-', '');
  await connection.query('CREATE DATABASE ??', [name]);
  created = name;
  const directory = fs.mkdtempSync(path.join(__dirname, 'log-capacity-'));
  const file = '20261230173600_operation_ledger.sql';
  const sql = path.join(directory, file);
  t.after(() => {
    fs.rmSync(sql, { force: true });
    fs.rmdirSync(directory);
  });
  fs.copyFileSync(path.join(__dirname, '../db/deploy', file), sql);
  Object.assign(process.env, {
    DB_HOST: config.host, DB_PORT: String(config.port), DB_NAME: name,
    DB_USER: config.user, DB_PASSWORD: config.password,
    BACKUP_DIR: directory, BACKUP_RETENTION_HOURS: '1000000'
  });
  const { planMigrations, applyMigrations } = require('../scripts/runDeploymentMigrations');
  assert.equal((await planMigrations(directory)).pendingCount, 1);
  await assert.rejects(applyMigrations({ directory }), /log_capacity_insufficient/);
  const tables = async () => (await connection.query('SHOW TABLES FROM ??', [name]))[0].map(x => Object.values(x)[0]).sort();
  assert.deepEqual(await tables(), []);
  process.env.BACKUP_RETENTION_HOURS = '24';
  const { checkLogCapacity } = require('../scripts/preflightLogCapacity');
  try {
    await checkLogCapacity(connection);
  } catch (error) {
    if (!error.message.startsWith('log_capacity_insufficient')) throw error;
    t.diagnostic('本机实际余量不足，已验证拒绝建表。');
    return;
  }
  await applyMigrations({ directory });
  assert.deepEqual(await tables(), ['operation_ledger', 'schema_migrations']);
  process.env.BACKUP_RETENTION_HOURS = '1000000';
  assert.equal((await applyMigrations({ directory })).pendingCount, 0);
});
