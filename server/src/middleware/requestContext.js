const { randomUUID } = require('crypto');
const { logger } = require('../utils/logger');
const requestWork = require('../utils/requestWork');
const { isRestricted } = require('../utils/operationContext');

function requestContext(req, res, next) {
  const providedRequestId = String(req.get('X-Request-Id') || '').trim();
  req.requestId = /^[A-Za-z0-9._:-]{8,128}$/.test(providedRequestId) ? providedRequestId : randomUUID();
  req.startTime = Date.now();

  res.setHeader('X-Request-Id', req.requestId);

  function write(level, msg, meta) {
    // finish/close 回调不保证保留发起请求的异步上下文。
    if (isRestricted(req.operation)) return logger[level]('restricted', {
      path: req.operation, traceId: res.getHeader('X-Trace-Id')
    });
    return logger[level](msg, { requestId: req.requestId, ...meta });
  }
  req.logger = {
    info: (msg, meta) => write('info', msg, meta),
    warn: (msg, meta) => write('warn', msg, meta),
    error: (msg, meta) => write('error', msg, meta)
  };

  requestWork.run(() => {
    const state = requestWork.getState();
    state.readOnly = /^\/api\/(getMessageOverview|listTodos|getTodoCount|listNotifications|getNotificationUnreadCount)$/.test(req.path);
    let previous = performance.now();
    req.performanceMark = function(name) {
      const now = performance.now();
      state.stages[name] = now - previous;
      previous = now;
    };
    const sendJson = res.json.bind(res);
    res.json = function(value) {
      req.performanceMark('handlerUntilResponse');
      const started = performance.now();
      try { return sendJson(value); } finally { state.stages.responseSerialization = performance.now() - started; }
    };
    res.once('finish', () => {
      if (isRestricted(req.operation)) return;
      const elapsedMs = Date.now() - req.startTime;
      if (elapsedMs < 500 && !/\/(getMessageOverview|listTodos|listNotifications)$/.test(req.path)) return;
      req.logger.info('Request performance', {
        event: 'request.performance', path: req.operation || req.path, traceId: res.getHeader('X-Trace-Id'), elapsedMs,
        sqlCount: state.sqlCount, sqlMs: Math.round(state.sqlMs),
        poolWaitMs: Math.round(state.poolWaitMs), rows: state.rows,
        requestBytes: Number(req.get('content-length') || 0),
        responseBytes: Number(res.getHeader('content-length') || 0),
        stages: Object.fromEntries(Object.entries(state.stages).map(([key, value]) => [key, Math.round(value)]))
      });
    });
    next();
  });
}

module.exports = requestContext;
