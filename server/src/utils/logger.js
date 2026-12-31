const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const { MAX_IMPORTANT_DAYS } = require('./logRetention');
const { currentAudit, isRestricted } = require('./operationContext');

const logsDir = path.join(__dirname, '..', '..', 'logs');

const { format } = winston;

const jsonFormat = format.combine(
  format.timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.SSSZ' }),
  format.errors({ stack: true }),
  format.json()
);

const sink = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: jsonFormat,
  transports: [
    new DailyRotateFile({
      dirname: logsDir,
      filename: 'combined-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '200m',
      maxFiles: MAX_IMPORTANT_DAYS + 'd',
      level: 'info'
    }),
    new DailyRotateFile({
      dirname: logsDir,
      filename: 'error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '200m',
      maxFiles: MAX_IMPORTANT_DAYS + 'd',
      level: 'error'
    })
  ]
});

if (process.env.NODE_ENV !== 'production') {
  sink.add(new winston.transports.Console({
    format: format.combine(
      format.colorize(),
      format.timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.SSSZ' }),
      format.printf(({ timestamp, level, message, requestId, userId, ...meta }) => {
        const ctx = [requestId && `[${requestId}]`, userId && `[${userId}]`].filter(Boolean).join(' ');
        const metaStr = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
        return `${timestamp} ${level} ${ctx} ${message}${metaStr}`;
      })
    )
  }));
}

// 在交给异步写入器之前处理，避免积压时借用另一条请求的上下文。
function logEntry(message, meta) {
  const state = currentAudit();
  if (!state?.restricted && !isRestricted(meta?.path)) return [message, meta];
  return ['restricted', { path: state?.restricted ? state.operation : meta.path,
    traceId: state?.restricted ? state.traceId : meta.traceId }];
}
const logger = {};
for (const level of ['error', 'warn', 'info', 'debug']) {
  logger[level] = (message, meta) => sink[level](...logEntry(message, meta));
}

/**
 * Create a morgan-compatible write stream that logs HTTP requests at info level.
 */
function createRequestLogger() {
  return {
    write: (message) => {
      const trimmed = message.trim();
      if (trimmed) {
        logger.info(trimmed, { type: 'http' });
      }
    }
  };
}

module.exports = { logger, createRequestLogger, logEntry };
