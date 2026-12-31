'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const GiB = 1024 ** 3;
const MIN_LOG_DAYS = 7;
const MAX_IMPORTANT_DAYS = 90;
const applicationLogs = path.resolve(__dirname, '../../logs');

// 只使用普通进程实际可用的空间。某处无法确认时，不能据此提前清理。
function importantDays({ application, database, backup }) {
  const bytes = [application, database, backup];
  if (!bytes.every(value => Number.isSafeInteger(value) && value >= 0)) return MAX_IMPORTANT_DAYS;
  const free = Math.min(...bytes);
  if (free >= 10 * GiB) return MAX_IMPORTANT_DAYS;
  if (free >= 7 * GiB) return 30;
  if (free >= 5 * GiB) return 14;
  return MIN_LOG_DAYS;
}

// 一次临时备份可能短暂占用额外空间。连续两轮都处于较低档位，才缩短保留期。
function createLogRetention() {
  let previous = MAX_IMPORTANT_DAYS;
  return function retentionDays(readings) {
    const current = importantDays(readings);
    const days = Math.max(previous, current);
    previous = current;
    return days;
  };
}

// 本版本的 Winston 文件按最后写入时间轮换。不跟随链接，不递归，不处理归档或部署记录。
async function pruneApplicationLogs(days, io = fs) {
  if (!Number.isInteger(days) || days < MIN_LOG_DAYS || days > MAX_IMPORTANT_DAYS) throw new RangeError();
  const now = Date.now();
  let removed = 0;
  try {
    if (await io.realpath(applicationLogs) !== applicationLogs) return 0;
    const entries = await io.readdir(applicationLogs, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !/^(combined|error)-\d{4}-\d{2}-\d{2}\.log(?:\.[1-9]\d*)?$/.test(entry.name)) continue;
      const keep = entry.name.startsWith('error-') ? days : MIN_LOG_DAYS;
      const file = path.join(applicationLogs, entry.name);
      try {
        const stat = await io.lstat(file);
        if (stat.isFile() && stat.nlink === 1 && stat.mtimeMs < now - keep * 86400000) {
          await io.unlink(file);
          if (++removed === 64) break;
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return removed;
}

// 通知失败时仍须轮换。慢查询不追加下一轮，退出前等待当前批次结束。
function scheduleLogPruning(prune, report) {
  let pending;
  const timer = setInterval(() => {
    if (pending) return;
    pending = Promise.resolve().then(prune).catch(report).finally(() => { pending = null; });
  }, 5 * 60 * 1000);
  return async function stop() {
    clearInterval(timer);
    await pending;
  };
}

module.exports = { MIN_LOG_DAYS, MAX_IMPORTANT_DAYS, createLogRetention, scheduleLogPruning, pruneApplicationLogs };
