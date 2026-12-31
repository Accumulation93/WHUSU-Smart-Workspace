'use strict';

const stable = require('../../utils/sortedJsonValue');
const { encodeDetail, decodeDetail } = require('../../utils/operationDetailCodec');

const { timingSafeEqual } = require('node:crypto');
const pool = require('../../config/db');
const { parseAbsoluteTime, toMysqlUtc } = require('../../utils/dateTime');
const { hmac, hmacCandidates } = require('../services/identityCrypto');

const { MIN_LOG_DAYS, MAX_IMPORTANT_DAYS } = require('../../utils/logRetention');
const days = Object.freeze({ api: MIN_LOG_DAYS, critical: MAX_IMPORTANT_DAYS, ui: MIN_LOG_DAYS });
const cutoff = (now, count) => toMysqlUtc(now - count * 86400000);
const batchSize = 50;
const pruneSize = 250;
const pruneRounds = 6;
const identityFields = ['orgId', 'accountId', 'personId', 'contextId', 'assignmentId', 'role'];
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function requireValid(condition) {
  if (!condition) throw Object.assign(new TypeError(), { code: 'invalid_operation_ledger_input' });
}

function traceBytes(value) {
  requireValid(typeof value === 'string' && uuid.test(value));
  return Buffer.from(value.replaceAll('-', ''), 'hex');
}

function text(value, max = 96) {
  requireValid(typeof value === 'string' && value.length <= max && value.trim() === value);
  return value;
}

// MySQL 的 JSON 对象可能改变键顺序，数组必须保留原序。校验每条事件的内容，不依赖前一条记录。

function payload(values) {
  return 'operation-ledger:v1:' + JSON.stringify(values);
}

function encode(event) {
  requireValid(event && typeof event.kind === 'string' && Object.hasOwn(days, event.kind) && Number.isSafeInteger(event.at)
    && event.at >= 0 && event.at <= 253402300799999 && Number.isInteger(event.httpStatus)
    && event.httpStatus >= 0 && event.httpStatus <= 599 && event.operation
    && event.detail && typeof event.detail === 'object' && !Array.isArray(event.detail));
  const detail = encodeDetail(event.detail);
  requireValid(Buffer.byteLength(detail) <= 32768);
  const fields = [traceBytes(event.traceId), event.kind, toMysqlUtc(event.at),
    ...identityFields.map(key => text(event[key] ?? '')), text(event.operation, 128),
    event.httpStatus, text(event.status), detail];
  return [...fields, Buffer.from(hmac(payload(fields)), 'hex')];
}

async function insertBatch(events) {
  requireValid(Array.isArray(events));
  const rows = events.map(encode);
  for (let start = 0; start < rows.length; start += batchSize) {
    // 收到同一批次的重试时保留首次内容，不更新已记录的操作。
    const sql = `INSERT INTO operation_ledger
      (trace_id,kind,created_at,org_id,account_id,person_id,context_id,assignment_id,role,
       operation,http_status,status,detail,integrity_hmac)
      VALUES ? ON DUPLICATE KEY UPDATE id=id`;
    const params = [rows.slice(start, start + batchSize)];
    try {
      await pool.query(sql, params);
    } catch (error) {
      // 单条自动提交的写入已因死锁整体回滚。仅重试同一批次一次，其他错误留给外层队列。
      if (error.code !== 'ER_LOCK_DEADLOCK') throw error;
      await pool.query(sql, params);
    }
  }
}

function verify(row) {
  if (!Buffer.isBuffer(row?.integrity_hmac) || row.integrity_hmac.length !== 32) return false;
  try {
    const fields = [row.trace_id, row.kind, toMysqlUtc(row.created_at), row.org_id, row.account_id,
      row.person_id, row.context_id, row.assignment_id, row.role, row.operation, row.http_status,
      row.status, JSON.stringify(stable(row.detail))];
    return hmacCandidates(payload(fields)).some(candidate =>
      timingSafeEqual(Buffer.from(candidate, 'hex'), row.integrity_hmac));
  } catch {
    return false;
  }
}

function readEvent(row) {
  if (!verify(row)) return { verified: false };
  const hex = row.trace_id.toString('hex');
  return { verified: true,
    traceId: [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-'),
    kind: row.kind, at: parseAbsoluteTime(row.created_at), orgId: row.org_id, accountId: row.account_id,
    personId: row.person_id, contextId: row.context_id, assignmentId: row.assignment_id, role: row.role,
    operation: row.operation, httpStatus: row.http_status, status: row.status, detail: decodeDetail(row.detail) };
}

// 每五分钟执行一次，每类每次最多处理 1500 行，单条删除独立提交。
async function pruneExpired(importantDays = MAX_IMPORTANT_DAYS) {
  requireValid(Number.isInteger(importantDays) && importantDays >= MIN_LOG_DAYS && importantDays <= MAX_IMPORTANT_DAYS);
  const now = Date.now();
  const importantCutoff = cutoff(now, importantDays);
  const ordinaryCutoff = cutoff(now, MIN_LOG_DAYS);
  const counts = {};
  for (const kind of [...Object.keys(days), 'scoring']) {
    const scoring = kind === 'scoring';
    const sql = scoring
      ? 'DELETE FROM scoring_audit_history WHERE created_at < ? ORDER BY created_at,id LIMIT 250'
      : 'DELETE FROM operation_ledger WHERE kind=? AND created_at < ? ORDER BY created_at,id LIMIT 250';
    const params = scoring ? [importantCutoff] : [kind, kind === 'critical' ? importantCutoff : ordinaryCutoff];
    counts[kind] = 0;
    for (let round = 0; round < pruneRounds; round++) {
      const [result] = await pool.query(sql, params);
      counts[kind] += result.affectedRows;
      if (result.affectedRows < pruneSize) break;
    }
  }
  return counts;
}

const eventFilters = { kind: 'kind', accountId: 'account_id', personId: 'person_id',
  contextId: 'context_id', assignmentId: 'assignment_id', operation: 'operation', status: 'status' };
const scoreFilters = { accountId: 'actor_account_id', personId: 'actor_person_id', contextId: 'actor_context_id',
  assignmentId: 'actor_assignment_id', operation: 'operation', activityId: 'activity_id', recordId: 'record_id',
  scorerPersonId: 'scorer_person_id', targetId: 'target_id', eventType: 'event_type' };

function readScore(row) {
  if (!require('../../modules/scoring/models/scoreAuditHistory').verify(row)) return { verified: false };
  const { integrity_hmac, ...entry } = row;
  return { ...entry, verified: true };
}

async function list(orgId, filters, scoring, anonymous = false) {
  requireValid(anonymous ? orgId === '' : text(orgId) !== '');
  const limit = filters.limit ?? 50;
  requireValid(Number.isInteger(limit) && limit > 0 && limit <= 50);
  const now = Date.now();
  const where = ['org_id=?', 'CAST(org_id AS BINARY)=CAST(? AS BINARY)', 'created_at>=?'];
  const params = [orgId, orgId, cutoff(now, days.critical)];
  if (anonymous) {
    requireValid(filters.traceId);
    where.push("account_id='' AND person_id='' AND context_id='' AND assignment_id='' AND role=''");
  }
  if (!scoring) {
    where.push("(kind='critical' OR (kind='api' AND created_at>=?) OR (kind='ui' AND created_at>=?))");
    params.push(cutoff(now, days.api), cutoff(now, days.ui));
  }
  if (filters.traceId !== undefined) {
    where.push('trace_id=?');
    params.push(scoring ? text(filters.traceId, 64) : traceBytes(filters.traceId));
  }
  const allowed = scoring ? scoreFilters : eventFilters;
  for (const key of Object.keys(filters)) {
    if (['limit', 'cursor', 'traceId', 'from', 'to'].includes(key)) continue;
    requireValid(Object.hasOwn(allowed, key) && filters[key] && (key !== 'kind' || Object.hasOwn(days, filters[key])));
    where.push(allowed[key] + '=?');
    params.push(text(filters[key], key === 'operation' ? 128 : 96));
  }
  for (const key of ['from', 'to']) {
    if (filters[key] === undefined) continue;
    requireValid(Number.isSafeInteger(filters[key]) && filters[key] >= 0 && filters[key] <= 253402300799999);
    where.push(key === 'from' ? 'created_at>=?' : 'created_at<?');
    params.push(toMysqlUtc(filters[key]));
  }
  if (filters.cursor !== undefined) {
    const match = /^(\d{1,15}):([0-9a-zA-Z_-]{1,64})$/.exec(text(filters.cursor));
    requireValid(match && Number(match[1]) <= 253402300799999 && (scoring || /^\d{1,20}$/.test(match[2])));
    const date = toMysqlUtc(Number(match[1]));
    where.push('(created_at<? OR (created_at=? AND id<?))');
    params.push(date, date, match[2]);
  }
  const source = scoring
    ? require('../../modules/scoring/models/scoreAuditHistory').fields.join(',') + ',integrity_hmac FROM scoring_audit_history'
    : '*,CAST(id AS CHAR) AS cursor_id FROM operation_ledger';
  const [rows] = await pool.query(`SELECT ${source} WHERE ${where.join(' AND ')}
    ORDER BY created_at DESC,id DESC LIMIT ?`, [...params, limit + 1]);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = rows.length > limit ? parseAbsoluteTime(last.created_at) + ':' + (scoring ? last.id : last.cursor_id) : null;
  return { events: page.map(scoring ? readScore : readEvent), nextCursor };
}

module.exports = {
  insertBatch, pruneExpired, verify, decodeDetail,
  listForOrg: (orgId, filters = {}) => list(orgId, filters, false),
  listScoringForOrg: (orgId, filters = {}) => list(orgId, filters, true),
  listAnonymousByTrace: traceId => list('', { traceId }, false, true)
};
