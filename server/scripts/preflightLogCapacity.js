'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { databaseVolume } = require('../src/core/models/logStorage');
const { createLogDiskBudgetReader } = require('../src/utils/logDiskBudget');
const { RESERVE, DEFAULT_BACKUP_DIR, MIN_RETENTION_HOURS } = require('../src/utils/hourlyBackupBudget');

const { MIN_LOG_DAYS } = require('../src/utils/logRetention');
const GiB = 1024 ** 3;
const logMigrations = new Set([
  '20261230173500_scoring_audit_history.sql',
  '20261230173600_operation_ledger.sql'
]);

// 以实际压测中较大的 25,000 条样本估算。接口与操作轨迹按七天计算。
// 为重要记录按 90 天、每条四倍体量预留空间，再加 25% 浮动。运行时随三处实际余量分档。
function requirements(hours) {
  if (!Number.isSafeInteger(hours) || hours < 1) throw new Error('log_capacity_retention_unknown');
  const routine = (20000 + 40000) * MIN_LOG_DAYS;
  const important = 2000 * 4 * 90;
  const factor = (routine + important) * 1.25 / 25000;
  // 以未去重时的全量估算，包含轮换边界和正在写入的副本。
  const backup = Math.ceil(6348792 * factor * (Math.max(MIN_RETENTION_HOURS, hours) + 2));
  const database = Math.ceil(30031872 * factor) + GiB;
  const application = GiB / 2;
  if (!Number.isSafeInteger(backup + database + application + RESERVE)) throw new Error('log_capacity_retention_unknown');
  return { database, backup, application };
}

async function validateVolumes(destinations, hours, { stat = fs.stat, read = createLogDiskBudgetReader() } = {}) {
  const groups = new Map();
  for (const [kind, bytes] of Object.entries(requirements(hours))) {
    const directory = destinations[kind];
    if (!directory || !path.isAbsolute(directory)) throw new Error('log_capacity_path_unknown:' + kind);
    // 校验真实目录，不能将未挂载或不存在的数据库目录折算到父目录。
    const target = path.resolve(directory);
    const info = await stat(target);
    if (!info.isDirectory() || info.dev == null) throw new Error('log_capacity_volume_unknown:' + kind);
    const reading = await read(target);
    if (reading.status !== 'ok' || !Number.isSafeInteger(reading.availableBytes)) {
      throw new Error('log_capacity_free_space_unknown:' + kind);
    }
    const group = groups.get(info.dev) || { volumes: [], required: RESERVE, free: reading.availableBytes };
    group.volumes.push(kind);
    group.required += bytes;
    group.free = Math.min(group.free, reading.availableBytes);
    groups.set(info.dev, group);
  }
  const volumes = [...groups.values()];
  for (const group of volumes) {
    if (group.free < group.required) {
      throw new Error('log_capacity_insufficient ' + JSON.stringify(group));
    }
  }
  return volumes;
}

async function checkLogCapacity(connection, environment = process.env) {
  const database = await databaseVolume(connection, environment.DB_HOST);
  if (!database) throw new Error('log_capacity_remote_database_unverified');
  const hours = String(environment.BACKUP_RETENTION_HOURS || MIN_RETENTION_HOURS).trim();
  if (!/^\d+$/.test(hours)) throw new Error('log_capacity_retention_unknown');
  return validateVolumes({
    application: path.resolve(__dirname, '..'),
    database,
    backup: environment.BACKUP_DIR || DEFAULT_BACKUP_DIR
  }, Number(hours));
}

async function main() {
  const { createDatabaseConfig } = require('./runDeploymentMigrations');
  const connection = await require('mysql2/promise').createConnection(createDatabaseConfig());
  try {
    console.log(JSON.stringify(await checkLogCapacity(connection)));
  } finally { await connection.end(); }
}

if (require.main === module) main().catch(error => {
  console.error('[log-capacity]', error.message.startsWith('log_capacity_') ? error.message : 'log_capacity_unverified');
  process.exitCode = 1;
});

module.exports = { requiresLogCapacity: pending => pending.some(item => logMigrations.has(item.name)),
  checkLogCapacity, validateVolumes, requirements };
