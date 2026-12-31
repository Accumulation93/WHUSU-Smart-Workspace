'use strict';

const { performance } = require('node:perf_hooks');
const { readLogDiskBudget } = require('./logDiskBudget');

const GiB = 1024 ** 3;
const SAMPLE_MS = 10000;
const REMINDER_MS = 300000;

// 恢复时多留半 GiB，避免小时备份写入和轮换期间来回切换。
function level(bytes, previous) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return 'unknown';
  if (bytes < 3 * GiB || (previous === 'critical' && bytes < 3.5 * GiB)) return 'critical';
  if (bytes < 4 * GiB || (previous === 'low' || previous === 'critical') && bytes < 4.5 * GiB) return 'low';
  return 'normal';
}

function emit(event) {
  // 不通过文件日志输出磁盘告警，避免触发自身。
  process.stderr.write(JSON.stringify(event) + '\n');
}

function createDiskPressure({ destination, source, read = readLogDiskBudget, now = () => performance.now(), report = emit }) {
  let state = 'unknown';
  let nextSample = -Infinity;
  let lastAlert = -Infinity;
  let pending;
  let availableBytes = null;

  function observe() {
    if (pending) return pending;
    const started = now();
    if (started < nextSample) return Promise.resolve(state);
    nextSample = started + SAMPLE_MS;
    pending = Promise.resolve().then(() => read(destination)).catch(() => null).then(sample => {
      availableBytes = sample?.status === 'ok' ? sample.availableBytes : null;
      const previous = state;
      state = level(availableBytes, previous);
      if ((previous !== state && (previous !== 'unknown' || lastAlert !== -Infinity))
        || (state !== 'normal' && started - lastAlert >= REMINDER_MS)) {
        lastAlert = started;
        try { report({ event: 'log.disk', source, state, availableBytes }); } catch { /* 不影响业务请求 */ }
      }
      return state;
    }).finally(() => { pending = null; });
    return pending;
  }

  return { observe, get availableBytes() { return availableBytes; } };
}

module.exports = { createDiskPressure };
