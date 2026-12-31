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
const limit = Math.max(1, Math.min(6, Math.floor(poolSize / 3)));
// 小程序默认 15 秒结束请求。等待最多 12 秒，预留至少 3 秒给已获准的写入和回执。
const acquire = createSubmissionQueue(limit, 200, 12000);
const bursts = new Map();

// 只跟踪本进程同组织、同活动的请求。排队时不持有连接，取消、超时和异常都必须注销。
async function acquireSubmission(res, orgId, activityId) {
  const key = JSON.stringify([orgId, activityId]);
  let group = bursts.get(key);
  if (!group) {
    group = { count: 0, listeners: new Set() };
    bursts.set(key, group);
  }
  group.count++;
  let done = false;
  function leave() {
    if (done) return;
    done = true;
    if (--group.count) return;
    bursts.delete(key);
    for (const resolve of group.listeners) resolve();
  }
  let release;
  try { release = await acquire(res); }
  finally { if (!release) leave(); }
  if (!release) return null;
  return () => { release(); leave(); };
}

// 已经排队时才让出计算资源。此处不判断成绩是否有效，跨进程仍依赖数据库版本和权限复核。
function waitForSubmissions(orgId, activityId) {
  const group = bursts.get(JSON.stringify([orgId, activityId]));
  if (!group || group.count <= limit) return;
  return new Promise(resolve => {
    const timer = setTimeout(finish, 8000);
    function finish() {
      clearTimeout(timer);
      group.listeners.delete(finish);
      resolve();
    }
    group.listeners.add(finish);
  });
}

module.exports = { acquireSubmission, createSubmissionQueue, waitForSubmissions };
