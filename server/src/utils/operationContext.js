'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const routes = require('../config/operationRoutes.json');

const requests = new AsyncLocalStorage();
const transactions = new WeakMap();
const code = /^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$/;
const internalId = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/;
const safeId = value => typeof value === 'string' && internalId.test(value) ? value : '';
const fields = () => require('../config/operationChangeFields.json');
const mutableKeys = ['orgId', 'accountId', 'personId', 'contextId', 'assignmentId', 'role'];
// sensitive 还包括普通评分、审批等受保护业务。身份和授权操作只记双方，不取请求或响应摘要。
const dictionaryOperations = new Set([
  'saveDepartment', 'deleteDepartment', 'saveIdentity', 'deleteIdentity', 'saveWorkGroup', 'deleteWorkGroup',
  'saveAssignmentNature', 'deleteAssignmentNature'
]);
const restrictedOperations = new Set([
  'operationEvents', 'getSystemConfig', 'saveSystemConfig', 'manageCalendarSubscription',
  'saveStampGrants', 'saveStampAssignments', 'saveVerificationPermission', 'listVerificationPermissions',
  'saveResultViewPermission', 'deleteResultViewPermission', 'saveMeritListPermission', 'deleteMeritListPermission',
  'savePubViewRule', 'deletePubViewRule', 'batchSavePubViewRules', 'batchDeletePubViewRules', 'generatePubViewRules',
  'savePubMeritRule', 'deletePubMeritRule', 'batchSavePubMeritRules', 'batchDeletePubMeritRules', 'generatePubMeritRules',
  'listPubMeritRules', 'listPubViewRules', 'saveCalendarRule', 'batchCalendarRules', 'getCalendarRules'
]);
const restrictedEntities = new Set([
  'account', 'account_binding', 'account_credential', 'account_recovery', 'administrator',
  'membership', 'membership_assignment', 'authorization_scheme', 'authorization_rule', 'authorization_delegation',
  'hr_profile_review', 'hr_import'
]);
function isRestricted(operation) {
  const route = routes[operation];
  if (!route) return false;
  const name = operation.slice(5);
  return route.module === 'auth' || route.module === 'authorization'
    || (route.module === 'hr' && route.sensitive && !dictionaryOperations.has(name))
    || restrictedOperations.has(name);
}

function currentAudit() {
  return requests.getStore() || null;
}

function markReason(reason) {
  const state = currentAudit();
  if (state && code.test(reason)) state.reason = reason;
}

function currentTransaction(connection) {
  const tx = transactions.get(connection);
  return tx && tx.state === currentAudit() ? tx : null;
}

function runAudit(operation, enqueue, work) {
  return requests.run({
    traceId: randomUUID(), operation, enqueue, started: Date.now(), restricted: isRestricted(operation),
    orgId: '', accountId: '', personId: '', contextId: '', assignmentId: '', role: '',
    changes: [], writes: new Map(), committed: 0, rolledBack: 0, truncated: false, ended: false
  }, work);
}

// 仅传服务端校验后的身份。切换上下文时保留发起者，另外记下新身份。
function identify(account, context, state = currentAudit()) {
  if (!state || !account || !context) return;
  const verified = {
    orgId: safeId(context.organizationId), accountId: safeId(account.id),
    personId: safeId(account.personId || account.person_id || context.personId),
    contextId: safeId(context.contextId), assignmentId: safeId(context.assignmentId),
    role: safeId(context.role)
  };
  if (!verified.accountId || !verified.personId) return;
  if (state.accountId) {
    if (!state.restricted && verified.contextId !== state.contextId && verified.accountId === state.accountId) state.nextContext = verified;
    return;
  }
  Object.assign(state, verified);
}

// 只接收权限复核后由服务端查得的单人编号。拒绝、断线和列表查询都不猜测访问目标。
function markReadTarget(id) {
  const state = currentAudit();
  if (state?.restricted && state.accountId && !state.ended) state.readTarget = safeId(id);
}

function eventOf(state, kind, status, httpStatus, detail) {
  const event = { traceId: state.traceId, operation: state.operation, kind, status, httpStatus, at: Date.now(), detail };
  for (const k of mutableKeys) {
    const keep = !state.restricted || k === 'orgId' || k === 'personId' || (kind === 'ui' && k === 'accountId');
    event[k] = keep ? state[k] : '';
  }
  if (state.restricted && kind !== 'ui') {
    const limited = {};
    if (state.readTarget && status === 'success' && httpStatus === 200) limited.targetId = state.readTarget;
    if (detail.action) limited.action = detail.action;
    if (detail.parentTraceId) limited.parentTraceId = state.traceId;
    if (detail.changes?.length) limited.changes = detail.changes.map(({ entity, action, id }) => ({ entity, action, id }));
    if (detail.truncated) limited.truncated = true;
    event.detail = limited;
  }
  return event;
}

function recordUi(events) {
  const state = currentAudit();
  if (!state?.accountId || !state.orgId || state.ended || state.operation !== '/api/operationEvents') return false;
  return state.enqueue(eventOf(state, 'ui', 'accepted', 200, { source: 'client', events }));
}

function snapshot(input) {
  if (!input) return null;
  const out = {};
  for (const key of fields()) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    if (value === null || typeof value === 'boolean' || Number.isFinite(value)) out[key] = value;
    else if (value instanceof Date && Number.isFinite(value.valueOf())) out[key] = value.toISOString();
    else if (typeof value === 'string' && (key.endsWith('Id') ? safeId(value) :
      code.test(value) || /^\d{4}-\d{2}-\d{2}([T ]\d\d:\d\d(:\d\d(\.\d{1,6})?)?Z?)?$/.test(value))) out[key] = value;
  }
  return out;
}

function collect(target, item) {
  if (target.changes.length < 24 && JSON.stringify(item).length <= 640) target.changes.push(item);
  else target.truncated = true;
}

function recordChange(change, connection) {
  const state = currentAudit();
  if (!state || !code.test(change.entity) || !code.test(change.action)) return;
  const tx = transactions.get(connection);
  if (tx && tx.state !== state) return;
  const item = { entity: change.entity, action: change.action, id: safeId(change.id) };
  if (!state.restricted && !restrictedEntities.has(change.entity)) {
    item.before = snapshot(change.before);
    item.after = snapshot(change.after);
  }
  if (tx) collect(tx, item);
  else if (!state.ended) collect(state, item);
  else lateEvent(state, { changes: [item] });
}

function lateEvent(state, detail) {
  // 客户端离开后提交完成的事务另记，不让 HTTP 超时掩盖成功写入。
  const event = eventOf(state, 'critical', 'late_write', 0, { ...detail, parentTraceId: state.traceId });
  event.traceId = randomUUID();
  state.enqueue(event);
}

function addWrite(target, name, count) {
  if (target.writes.size < 48 || target.writes.has(name)) {
    target.writes.set(name, (target.writes.get(name) || 0) + count);
  } else target.truncated = true;
}

// 仅检查预定义 SQL 的操作及表名，不读取占位符的值。affectedRows 是数据库报告的影响行数。
function noteQuery(connection, sql, result) {
  const state = currentAudit();
  if (!state || !result?.affectedRows) return;
  const statement = typeof sql === 'string' ? sql : sql?.sql;
  if (!statement) return;
  const m = /^\s*(INSERT(?:\s+IGNORE)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+IGNORE)?|DELETE\s+FROM)\s+[`]?([a-zA-Z][\w]{0,63})\b/i.exec(statement);
  if (!m) return;
  const table = m[2].toLowerCase();
  if (/^(security_rate_limit_buckets|cache_domain_versions|request_deduplication|operation_ledger|scoring_input_revisions|scoring_audit_history)$/.test(table)) return;
  if (table === 'auth_sessions' && /^\s*UPDATE\s+[`]?auth_sessions[`]?\s+SET\s+last_seen_at\s*=[^,]+\s+WHERE\s/i.test(statement)) return;
  const key = table + '.' + m[1].split(/\s/)[0].toLowerCase();
  const tx = transactions.get(connection);
  if (tx && tx.state !== state) return;
  if (tx) addWrite(tx, key, result.affectedRows);
  else if (state.ended) lateEvent(state, { writes: { [key]: result.affectedRows } });
  else addWrite(state, key, result.affectedRows);
}

function observeTransactions(connection) {
  if (!currentAudit()) return;
  for (const method of ['beginTransaction','commit','rollback']) {
    if (typeof connection[method] !== 'function') continue;
    const original = connection[method].bind(connection);
    connection[method] = async function(...args) {
      const result = await original(...args);
      if (method === 'beginTransaction') {
        transactions.set(connection, { state: currentAudit(), changes: [], writes: new Map(), truncated: false });
      } else {
        const tx = transactions.get(connection);
        transactions.delete(connection);
        if (!tx?.state) return result;
        const state = tx.state;
        if (method === 'rollback') state.rolledBack++;
        else if (tx.writes.size || tx.changes.length) {
          if (state.ended) lateEvent(state, { writes: Object.fromEntries(tx.writes), changes: tx.changes, truncated: tx.truncated });
          else {
            state.committed++;
            for (const [name, count] of tx.writes) addWrite(state, name, count);
            for (const item of tx.changes) collect(state, item);
            if (tx.truncated) state.truncated = true;
          }
        }
      }
      return result;
    };
  }
}

module.exports = { currentAudit, currentTransaction, runAudit, identify, markReadTarget, eventOf, recordUi, recordChange, safeId, noteQuery, observeTransactions, markReason, isRestricted,
  outsideAudit: fn => requests.exit(fn) };
