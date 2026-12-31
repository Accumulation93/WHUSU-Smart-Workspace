'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const CACHE_MS = 10000;
const MAX_PATHS = 64;
const UNKNOWN = Object.freeze({ status: 'unknown', availableBytes: null });

async function observe(destination, statfs) {
  let current = destination;
  for (;;) {
    try {
      const { bavail, bsize } = await statfs(current, { bigint: true });
      // bfree 包含普通进程不能使用的保留块。
      if (![bavail, bsize].every(value => typeof value === 'bigint' || Number.isSafeInteger(value))
        || bavail < 0 || bsize <= 0) return UNKNOWN;
      const availableBytes = Number(BigInt(bavail) * BigInt(bsize));
      return Number.isSafeInteger(availableBytes) ? Object.freeze({ status: 'ok', availableBytes }) : UNKNOWN;
    } catch (error) {
      const parent = path.dirname(current);
      if (error?.code !== 'ENOENT' || parent === current) return UNKNOWN;
      current = parent;
    }
  }
}

/**
 * 仅观察当前进程可见的目标文件系统。日志落在本地时传日志路径。
 * 本机数据库须传实际数据目录或已确认的同一挂载点；远程数据库需在数据库端观测。
 * 未知时 availableBytes 为 null，不能推定磁盘已满或空间充足。
 */
function createLogDiskBudgetReader({ statfs = fs.statfs, now = () => performance.now() } = {}) {
  const cache = new Map();
  const pending = new Map();
  return async function readLogDiskBudget(destination) {
    if (typeof destination !== 'string' || !destination.trim() || typeof statfs !== 'function') return UNKNOWN;
    try {
      const key = path.resolve(destination);
      if (pending.has(key)) return pending.get(key);
      const started = now();
      const hit = cache.get(key);
      if (hit && started >= hit.started && started - hit.started < CACHE_MS) return hit.result;
      cache.delete(key);
      if (pending.size >= MAX_PATHS) return UNKNOWN;
      const observation = observe(key, statfs);
      pending.set(key, observation);
      try {
        const result = await observation;
        if (cache.size >= MAX_PATHS) cache.delete(cache.keys().next().value);
        cache.set(key, { started, result });
        return result;
      } finally {
        pending.delete(key);
      }
    } catch {
      return UNKNOWN;
    }
  };
}

module.exports = { createLogDiskBudgetReader, readLogDiskBudget: createLogDiskBudgetReader() };
