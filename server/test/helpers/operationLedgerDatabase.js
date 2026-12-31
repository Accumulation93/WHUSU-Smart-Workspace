'use strict';

const { randomBytes } = require('node:crypto');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');

// 两组测试各自只用本机新建的随机库。初始化和增量迁移分别验证，不共享历史表。
module.exports = async function ledgerDatabase(t) {
  const host = process.env.DEPLOY_TEST_DB_HOST;
  const port = Number(process.env.DEPLOY_TEST_DB_PORT);
  assert.ok(host === '127.0.0.1' && Number.isInteger(port) && port > 0 && port <= 65535);
  const tag = randomBytes(6).toString('hex');
  const database = 'ledger_test_' + tag, user = 'lg_' + tag, password = randomBytes(32).toString('hex');
  const db = await mysql.createConnection({ host, port, user: process.env.DEPLOY_TEST_DB_USER || 'root',
    password: process.env.DEPLOY_TEST_DB_PASSWORD || '', timezone: 'Z', multipleStatements: true });
  let pool, createdDb = false, createdUser = false;
  t.after(async () => {
    try {
      if (pool) await pool.end();
      if (createdDb) await db.query('DROP DATABASE ??', [database]);
      if (createdUser) await db.query("DROP USER ?@'%'", [user]);
    } finally { await db.end(); }
  });
  await db.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
  createdDb = true;
  await db.query("CREATE USER ?@'%' IDENTIFIED BY ?", [user, password]);
  createdUser = true;
  await db.query("GRANT ALL ON ??.* TO ?@'%'", [database, user]);
  await db.query('USE ??', [database]);
  Object.assign(process.env, { DB_HOST: host, DB_PORT: String(port), DB_USER: user, DB_PASSWORD: password,
    DB_NAME: database, AUTH_IDENTITY_SECRET: randomBytes(48).toString('hex') });
  pool = require('../../src/config/db');
  return { db, pool };
};
