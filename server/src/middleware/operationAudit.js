'use strict';

const { isIP } = require('node:net');
const { safeString } = require('../utils/helpers');
const routes = require('../config/operationRoutes.json');
const { logger } = require('../utils/logger');
const audit = require('../utils/operationContext');
const { createQueue } = require('../utils/operationQueue');

const paths = new Map(Object.keys(routes).map(path => [path.toLowerCase(), path]));
const identifiers = ['id','activityId','recordId','ruleId','itemId','targetId','templateId','submissionId','bookingId',
  'eventId','requestItemId','stepId','accountId','personId','assignmentId','identityId','departmentId','workGroupId',
  'fileId','organizationId','notificationId','approvalId','applicationId','memberId','schemeId','documentId','fieldId'];
const countable = ['items','rows','list','records','data','answers','results','questions','members','people','users',
  'activities','notifications','files','submissions','bookings','todos','departments','identities','workGroups','templates',
  'changes','errors','contexts','rules','targets','scores','ids','steps','participants','assignments','entries','events',
  'overviewRows','calculationRows','detailRows','recordRows','scorerCompletionRows','scorerTaskRows','targetRecordRows'];
const views = new Set(['overview','detail','calculation','completion','records','recordDetail','targetRecords','scorerTargets']);
const counters = ['total','count','affected','updated','created','deleted','revision','revisionNumber','expectedRevision',
  'unknownCount','maxUnknownCount','limit','offset','page','pageSize','submittedCount','successCount','failedCount','accepted'];
const flags = ['ok','success','hasMore','revoked','changed','confirmed','requiresRescore','canView','hasPermission','duplicate','replayed'];
const actions = new Set(['list','get','eligible','eligible_accounts','freeze','unfreeze','approve','reject','withdraw',
  'submit','save','update','create','delete','revoke','cancel','restore','issue_invites','revoke_invites','issue_code',
  'issue_codes','revoke_codes','enable','disable','confirm','reset','clear','publish','unpublish','import','export','edit']);
const critical = new Set(['write','upload','export','auth']);
const authActions = {
  '/api/admin/auth/accounts': new Set(['list', 'freeze', 'unfreeze']),
  '/api/admin/auth/claims': new Set(['list', 'eligible', 'issue_invites', 'revoke_invites', 'issue_code', 'issue_codes', 'revoke_codes']),
  '/api/admin/auth/recoveries': new Set(['list', 'eligible_accounts', 'issue_codes', 'revoke_codes', 'approve']),
  '/api/admin/auth/policy': new Set(['get', 'save'])
};
const code = v => typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/.test(v) ? v : '';
const id = v => typeof v === 'string' && /^(?:[a-f0-9]{32,64}|(?:ctx|idn)_[a-f0-9]{40}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(v);
function clientFamily(req) {
  const ua = req.get('user-agent') || '';
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/Mozilla/i.test(ua)) return 'browser';
  return ua ? 'other' : 'absent';
}
function clientVersion(req) {
  const version = req.get('X-Client-Version') || '';
  return /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-[a-z]{1,12})?$/i.test(version) ? version : '-';
}

// 不遍历任意键、不复制业务正文。只识别已知标识、数量、状态以及常用集合的长度。
function facts(value) {
  if (!value || typeof value !== 'object') return null;
  if (Array.isArray(value)) return { length: value.length };
  const result = {};
  for (const key of identifiers) if (id(value[key])) result[key] = value[key];
  for (const key of countable) if (Array.isArray(value[key])) result[key] = value[key].length;
  for (const key of counters) if (Number.isSafeInteger(value[key])) result[key] = value[key];
  for (const key of flags) if (typeof value[key] === 'boolean') result[key] = value[key];
  if (actions.has(value.action)) result.action = value.action;
  if (views.has(value.dataType)) result.dataType = value.dataType;
  if (views.has(value.reportType)) result.reportType = value.reportType;
  return Object.keys(result).length ? result : null;
}

function requestKind(req, info) {
  if (info.kind !== 'auth') return info.kind;
  if (req.method === 'GET' || req.method === 'HEAD') return 'read';
  const action = typeof req.body?.action === 'string' ? safeString(req.body.action) : '';
  switch (req.operation) {
    case '/api/admin/auth/claims': if (!action || action === 'list' || action === 'eligible') return 'read'; break;
    case '/api/admin/auth/recoveries': if (!action || action === 'list' || action === 'eligible_accounts') return 'read'; break;
    case '/api/admin/auth/accounts': if (!action || action === 'list') return 'read'; break;
    case '/api/admin/auth/policy': if (action === 'get') return 'read'; break;
  }
  return info.kind;
}

function summarize(req, res, state, closed) {
  const info = routes[state.operation] || { module: 'unknown', kind: 'unknown' };
  const kind = requestKind(req, info);
  const http = closed && !res.headersSent ? 0 : res.statusCode;
  const status = closed ? 'disconnected' : state.status || (http >= 400 ? 'http_error' : 'http_only');
  const changed = state.writes.size || state.changes.length;
  const retain = changed || (state.accountId && critical.has(kind) && http >= 200 && http < 400);
  if (state.restricted) {
    const action = typeof req.body?.action === 'string' ? safeString(req.body.action) : '';
    return audit.eventOf(state, retain ? 'critical' : 'api', status, http, {
      action: state.accountId && authActions[state.operation]?.has(action) ? action : '',
      changes: state.changes, truncated: state.truncated
    });
  }
  const detail = { module: info.module, kind, method: req.method, ms: Math.max(0, Date.now() - state.started),
    ip: isIP(req.ip) ? req.ip : '', client: clientFamily(req), version: clientVersion(req),
    requestBytes: Number(req.get('content-length')) || 0, responseBytes: Number(res.getHeader('content-length')) || 0 };
  if (req.authTokenSource) detail.credential = req.authTokenSource;
  if (info.sensitive) detail.sensitive = true;
  if (state.reason) detail.reason = code(state.reason);
  if (state.receipt) detail.receipt = state.receipt;
  if (state.nextContext) detail.nextContext = state.nextContext;
  if (state.accountId && kind !== 'telemetry') {
    const input = facts(req.body) || (req.method === 'GET' && facts(req.query));
    if (input) detail.request = input;
  }
  if (state.output) Object.assign(detail, state.output);
  if (state.committed) detail.committed = state.committed;
  if (state.rolledBack) detail.rolledBack = state.rolledBack;
  if (state.writes.size) detail.writes = Object.fromEntries(state.writes);
  if (state.changes.length) detail.changes = state.changes;
  if (state.truncated) detail.truncated = true;
  if (closed) detail.disconnected = true;
  if (Buffer.byteLength(JSON.stringify(detail)) > 32768) {
    delete detail.request;
    delete detail.data;
    delete detail.result;
    detail.truncated = true;
  }
  return audit.eventOf(state, retain ? 'critical' : 'api', status, http, detail);
}

function warn(reason, events) {
  logger.error('Operation ledger write incomplete', { event: 'operation.' + reason, count: events.length,
    traces: events.map(e => e.traceId) });
}

const queue = createQueue(batch => require('../core/models/operationLedger').insertBatch(batch), warn);
function createMiddleware(enqueue) {
  return function operationAudit(req, res, next) {
    req.operation = paths.get(req.path.replace(/\/$/, '').toLowerCase()) || '/api/unknown';
    if (req.operation === '/api/health' || req.operation === '/api/ping') return next();
    audit.runAudit(req.operation, enqueue, () => {
      const state = audit.currentAudit();
      res.setHeader('X-Trace-Id', state.traceId);
      const json = res.json.bind(res);
      res.json = function(body) {
        if (!state.ended) {
          state.status = code(body?.status);
          if (state.restricted) return json(body);
          // 兼容旧端的部分成功响应。只区分消息读取的完整性，不改变返回给客户端的状态。
          if (state.status === 'success' && body.partial === true &&
              routes[state.operation]?.module === 'messages' && routes[state.operation].kind === 'read') {
            state.status = 'partial';
          }
          state.output = {};
          const result = facts(body);
          const data = facts(body?.data);
          if (result) state.output.result = result;
          if (data) state.output.data = data;
          const reason = code(body?.reasonCode) || code(body?.errorCode);
          if (reason) state.output.reasonCode = reason;
          if (code(body?.permissionKey)) state.output.permissionKey = body.permissionKey;
        }
        return json(body);
      };
      function finish(closed) {
        if (state.ended) return;
        state.ended = true;
        try { enqueue(summarize(req, res, state, closed)); }
        catch { warn('capture_failed', [state]); }
      }
      res.once('finish', () => finish(false));
      res.once('close', () => finish(!res.writableFinished));
      next();
    });
  };
}

module.exports = { createMiddleware, middleware: createMiddleware(queue.enqueue), drain: queue.drain, clientFamily, clientVersion,
  isRestricted: audit.isRestricted };
