'use strict';

// 每个 API 进程单独限流。等待时不占数据库连接，跨进程的正确性仍由事务保证。
function createSubmissionQueue(limit, maxWaiting, waitMs) {
  let active = 0;
  const waiting = new Set();

  function grant() {
    active++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active--;
      const next = waiting.values().next().value;
      if (next) next();
    };
  }

  return function acquire(res) {
    if (res.destroyed || res.writableEnded) return null;
    if (active < limit) return grant();
    if (waiting.size >= maxWaiting) return null;
    return new Promise(resolve => {
      function finish(ready) {
        if (!waiting.delete(start)) return;
        clearTimeout(timer);
        res.off('close', cancel);
        resolve(ready ? grant() : null);
      }
      const cancel = () => finish(false);
      const start = () => finish(true);
      const timer = setTimeout(cancel, waitMs);
      res.once('close', cancel);
      waiting.add(start);
    });
  };
}

// 常规池有 20 个连接，评分预读会并行查询。给其他业务留出余量并早于客户端超时结束排队。
const poolSize = Number.parseInt(process.env.DB_POOL_LIMIT || '20', 10);
const acquireSubmission = createSubmissionQueue(Math.max(1, Math.min(6, Math.floor(poolSize / 3))), 200, 8000);

module.exports = { acquireSubmission, createSubmissionQueue };
