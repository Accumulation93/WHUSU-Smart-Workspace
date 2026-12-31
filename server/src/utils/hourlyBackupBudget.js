'use strict';

const { Transform } = require('node:stream');
const { createLogDiskBudgetReader } = require('./logDiskBudget');

const MiB = 1024 ** 2;
const RESERVE = 3 * 1024 ** 3;
const CHECK_INTERVAL = 4 * MiB;
const DEFAULT_BACKUP_DIR = '/home/ubuntu/backups/whusu-smart-workspace';
const MIN_RETENTION_HOURS = 24;

// 首轮没有历史大小时先按数据库 128 MiB、附件 64 MiB 估算。实际写入仍逐块计费。
function estimateBytes(groups, hasUploads) {
  const latest = groups.find(group => group.sql && group.uploads);
  const sql = latest?.sql.size || groups.find(group => group.sql)?.sql.size || 128 * MiB;
  const uploads = hasUploads ? latest?.uploads.size || 64 * MiB : 0;
  return { sql: Math.ceil(sql * 1.1), uploads: Math.ceil(uploads * 1.1) };
}

// 普通日志读取器有 10 秒缓存。大文件每写入 4 MiB 重新观测，不重用上一次结果。
function freshReading(directory) {
  return createLogDiskBudgetReader()(directory);
}

function createBackupBudget(directory, log, read = freshReading) {
  let remaining = Infinity;
  let written = 0;
  let warned = false;

  function check(bytes) {
    if (bytes > remaining) throw Object.assign(new Error(
      'Not enough space for hourly backup while reserving 3 GiB. Required bytes: ' + bytes
        + ', remaining budget: ' + Math.max(0, remaining)), { code: 'BACKUP_LOW_SPACE' });
  }

  async function refresh(required) {
    const sample = await read(directory);
    if (sample.status === 'ok') {
      // 不能把尚在文件系统缓冲区的输出当成下一阶段可复用的空间。
      remaining = Math.min(remaining, sample.availableBytes - RESERVE);
    } else if (!warned) {
      log('WARNING: backup disk space unknown. Continuing with the last known budget, if available.');
      warned = true;
    }
    written = 0;
    check(required);
  }

  function guard() {
    return new Transform({
      transform(chunk, encoding, next) {
        function accept() {
          try { check(chunk.length); } catch (error) { next(error); return; }
          remaining -= chunk.length;
          written += chunk.length;
          next(null, chunk);
        }
        if (written + chunk.length > CHECK_INTERVAL) refresh(chunk.length).then(accept, next);
        else accept();
      }
    });
  }

  return { refresh, guard };
}

module.exports = { createBackupBudget, estimateBytes, RESERVE, DEFAULT_BACKUP_DIR, MIN_RETENTION_HOURS };
