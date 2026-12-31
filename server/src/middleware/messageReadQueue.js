'use strict';

const localeCopy = require('../locales/zh-CN/generated/middleware/rateLimiter');

// 旧版概览会并行取待办和通知，与分开请求的新版占相同份额。
const units = new Map([
  ['/api/getMessageOverview', 2],
  ['/api/listTodos', 1], ['/api/listNotifications', 1],
  ['/api/getTodoCount', 1], ['/api/getNotificationUnreadCount', 1]
]);

function requestBytes(req) {
  const body = req.headers['transfer-encoding'] ? 512 * 1024 : Number(req.headers['content-length'] || 0);
  if (!Number.isSafeInteger(body) || body < 0) return Infinity;
  return 4096 + body + req.rawHeaders.reduce((size, field) => size + 2 * field.length, 0);
}

// 入口限流之后、验证会话及解析正文之前排队。出队后才读取账号、角色和领域版本。
// 最多容纳 128 人同时打开两路消息，不占用数据库连接，不排队评分或其他请求。
function createMessageReadQueue({ timeoutMs = 4000 } = {}) {
  const waiting = [];
  let active = 0;
  let pending = 0;
  let bytes = 0;

  function advance() {
    while (waiting.length && active + waiting[0].cost <= 8) {
      const first = waiting[0];
      active += first.cost;
      first.complete(true);
    }
  }

  return async function messageReadQueue(req, res, next) {
    const cost = units.get(req.operation);
    if (!cost || req.method !== 'POST' || (!req.headers.authorization && !req.headers.cookie)) return next();
    function busy() {
      if (res.destroyed || res.writableEnded) return;
      res.setHeader('Retry-After', '1');
      res.status(429).json({ status: 'rate_limited', message: localeCopy.copy_4482813d2a });
    }
    if (!waiting.length && active + cost <= 8) active += cost;
    else {
      const size = requestBytes(req);
      if (pending + cost > 248 || bytes + size > 4 * 1024 * 1024) return busy();
      // 通过 await 恢复本请求自己的日志上下文，不在上一个请求的 finish 回调内调用 next。
      const admitted = await new Promise(resolve => {
        const cancel = () => entry.complete(false);
        const timer = setTimeout(cancel, timeoutMs);
        const entry = { cost, complete(ok) {
          clearTimeout(timer);
          res.off('close', cancel);
          res.off('finish', cancel);
          waiting.splice(waiting.indexOf(entry), 1);
          pending -= cost;
          bytes -= size;
          resolve(ok);
          if (!ok) advance();
        } };
        pending += cost;
        bytes += size;
        waiting.push(entry);
        res.once('close', cancel);
        res.once('finish', cancel);
      });
      if (!admitted) return busy();
    }
    function release() {
      res.off('close', release);
      res.off('finish', release);
      active -= cost;
      advance();
    }
    if (res.destroyed || res.writableEnded) return release();
    res.once('finish', release);
    res.once('close', release);
    next();
  };
}

module.exports = { createMessageReadQueue };
