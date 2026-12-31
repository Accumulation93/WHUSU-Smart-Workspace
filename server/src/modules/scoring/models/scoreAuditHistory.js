'use strict';

const { timingSafeEqual } = require('node:crypto');
const { generateId } = require('../../../utils/helpers');
const identityCrypto = require('../../../core/services/identityCrypto');
const { currentAudit } = require('../../../utils/operationContext');

// 按固定列顺序签名。只接受以下列，禁止把请求体、题目或业务快照并入历史。
const insert = `INSERT INTO scoring_audit_history
  (id,created_at,trace_id,operation,actor_org_id,actor_account_id,actor_person_id,
   actor_context_id,actor_assignment_id,actor_role,org_id,activity_id,rule_id,
   score_kind,event_type,reason_code,record_id,item_id,scorer_id,scorer_person_id,
   scorer_assignment_id,target_id,target_person_id,target_assignment_id,target_kind,
   before_revision,after_revision,before_answers,after_answers,before_score,after_score,
   before_importer_id,after_importer_id,integrity_hmac)
  VALUES ?`;
const fields = Object.freeze(insert.slice(insert.indexOf('(') + 1, insert.indexOf(',integrity_hmac')).split(/,\s*/));
const timestamp = date => date.toISOString().slice(0, 23).replace('T', ' ');
const parsed = value => typeof value === 'string' ? JSON.parse(value) : value;

function canonical(row) {
  return fields.map(key => {
    const value = row[key];
    if (value == null) return null;
    if (key === 'before_answers' || key === 'after_answers') return JSON.stringify(parsed(value));
    if (key === 'before_score' || key === 'after_score') return Number(value);
    if (key === 'created_at' && value instanceof Date) return timestamp(value);
    return value;
  });
}

function payload(values) {
  return 'scoring-audit:v1:' + JSON.stringify(values);
}

function verify(row) {
  if (!/^[0-9a-f]{64}$/.test(row?.integrity_hmac || '')) return false;
  try {
    const actual = Buffer.from(row.integrity_hmac, 'hex');
    return identityCrypto.hmacCandidates(payload(canonical(row))).some(value =>
      timingSafeEqual(Buffer.from(value, 'hex'), actual));
  } catch {
    return false;
  }
}

// 内部任务没有 HTTP 身份，使用独立服务器追踪号。数据所属组织始终来自已授权的业务行。
function actor() {
  const ctx = currentAudit();
  return {
    trace_id: ctx?.traceId || generateId(), operation: ctx?.operation || 'internal',
    actor_org_id: ctx?.orgId || null, actor_account_id: ctx?.accountId || null,
    actor_person_id: ctx?.personId || null, actor_context_id: ctx?.contextId || null,
    actor_assignment_id: ctx?.assignmentId || null, actor_role: ctx?.role || null
  };
}

async function append(connection, events, operator = actor()) {
  const created = timestamp(new Date());
  try {
    for (let offset = 0; offset < events.length; offset += 250) {
      const rows = events.slice(offset, offset + 250).map(event => {
        const values = canonical({ ...event, ...operator, created_at: created, id: generateId() });
        return [...values, identityCrypto.hmac(payload(values))];
      });
      const [result] = await connection.query(insert, [rows]);
      if (result.affectedRows !== rows.length) throw new Error();
    }
  } catch {
    // 驱动异常可能包含 SQL 和整批答案，不能透传到响应或通用日志。
    const state = currentAudit();
    if (state) state.reason = 'score_history_write_failed';
    throw Object.assign(new Error(), { code: 'SCORING_AUDIT_FAILED' });
  }
}

// 只记录由服务器确认的关联，未通过校验的答案不作为历史分值保存。
async function reject(connection, details, reason) {
  if (!details.org_id || !reason || reason === 'success' || reason === 'error') return;
  const code = details.reason_code || reason;
  const reasonCode = /^[a-zA-Z_]{1,64}$/.test(code) ? code : 'rejected';
  const state = currentAudit();
  if (state) state.reason = reasonCode;
  await append(connection, [{ ...details, event_type: 'reject', reason_code: reasonCode }]);
}

async function rejectOutsideTransaction(details, reason) {
  try {
    await reject(require('../../../config/db'), details, reason);
  } catch {
    // 保留原业务拒绝。写入成功的评分必须在原事务记账，不能走此分支。
    require('../../../utils/logger').logger.error?.('Scoring rejection audit failed');
  }
}

function pair(orgId, activity, scorer, target) {
  return {
    org_id: orgId, activity_id: activity.id, score_kind: 'subjective',
    scorer_id: scorer?.legacy_hr_id || scorer?.id, scorer_person_id: scorer?.person_id || null,
    scorer_assignment_id: scorer?.assignment_id || null,
    target_id: target?.legacy_hr_id || target?.id, target_person_id: target?.person_id || null,
    target_assignment_id: target?.assignment_id || null, target_kind: activity.target_kind || 'person'
  };
}

function recordFields(record) {
  return {
    org_id: record.org_id, activity_id: record.activity_id, score_kind: 'subjective',
    rule_id: record.rule_id, record_id: record.id,
    scorer_id: record.scorer_id, scorer_person_id: record.scorer_person_id,
    scorer_assignment_id: record.scorer_assignment_id, target_id: record.target_id,
    target_person_id: record.target_person_id, target_assignment_id: record.target_assignment_id,
    target_kind: record.target_subject_key?.startsWith('object:') ? 'object' : 'person',
    before_revision: record.revision_number
  };
}

function subjectAnswers(answers) {
  // 对齐 score_answers.score 的 DECIMAL(10,2)，消除合法步长值上的浮点尾差。
  return answers.map(answer => [answer.questionIndex, Number(answer.score.toFixed(2)), answer.isUnknown === true]);
}

async function create(connection, pairFields, recordId, answers) {
  await append(connection, [{ ...pairFields, record_id: recordId, event_type: 'create',
    after_revision: 1, after_answers: subjectAnswers(answers) }]);
}

// 调用方持有评分记录的写锁。当前读旧答案，避免事务外预读与实际被覆盖的版本不一致。
async function captureRecords(connection, orgId, records, eventType, replacement) {
  if (!records.length) return;
  const ids = records.map(row => row.id);
  if (records.some(row => row.org_id !== orgId) || (replacement && ids.length !== 1)) {
    throw Object.assign(new Error(), { code: 'scoring_audit_scope_changed' });
  }
  const [answers] = await connection.query(
    `SELECT record_id, question_index, score, is_unknown FROM score_answers
       WHERE org_id=? AND record_id IN (?) ORDER BY record_id, question_index FOR UPDATE`, [orgId, ids]);
  const grouped = new Map(ids.map(id => [id, []]));
  for (const answer of answers) {
    grouped.get(answer.record_id).push([answer.question_index, Number(answer.score), Boolean(answer.is_unknown)]);
  }
  await append(connection, records.map(record => ({
    ...recordFields(record), event_type: eventType, before_answers: grouped.get(record.id),
    after_revision: replacement?.revision, after_answers: replacement && subjectAnswers(replacement.answers)
  })));
}

async function invalidate(connection, orgId, ids) {
  const [records] = await connection.query(
    `SELECT id, org_id, activity_id, rule_id, scorer_id, scorer_person_id, scorer_assignment_id,
            target_id, target_person_id, target_assignment_id, target_subject_key, revision_number
       FROM score_records WHERE org_id=? AND id IN (?) ORDER BY id FOR UPDATE`, [orgId, ids]);
  if (records.length !== ids.length) throw Object.assign(new Error(), { code: 'rescore_record_count_changed' });
  await captureRecords(connection, orgId, records, 'invalidate');
}

function objectiveAnswers(value) {
  if (value == null) return null;
  return parsed(value).map((score, index) => {
    if (!Number.isFinite(score)) throw Object.assign(new Error(), { code: 'scoring_audit_invalid_answer' });
    return [index + 1, score, false];
  });
}

function objective(item, targetId, targetKind, before, after, eventType, personId) {
  return {
    org_id: item.org_id, activity_id: item.activity_id, rule_id: item.rule_id, item_id: item.id,
    score_kind: 'objective', event_type: eventType, target_kind: targetKind, target_id: targetId,
    target_assignment_id: targetKind === 'object' ? null : targetId, target_person_id: personId,
    before_revision: item.revision, after_revision: eventType === 'remove' ? null : item.revision + 1,
    before_score: before?.score, before_answers: objectiveAnswers(before?.answers),
    before_importer_id: before?.importedBy,
    after_score: after?.score, after_answers: objectiveAnswers(after?.answers), after_importer_id: after?.importedBy
  };
}

async function importScores(connection, ctx, values, existing, candidates) {
  const persons = new Map(candidates.map(row => [row.id, row.person_id || row.personId]));
  const kind = ctx.activity.target_kind || 'person';
  await append(connection, values.map(([, , , targetId, score, answers, importedBy]) => {
    const before = existing.get(targetId);
    return objective(ctx.item, targetId, kind, before, { score, answers, importedBy },
      before ? 'update' : 'create', persons.get(targetId));
  }));
}

async function clearScores(connection, ctx, existing, ids, eventType) {
  await append(connection, ids.map(id => objective(ctx.item, id, ctx.activity.target_kind || 'person',
    existing.get(id), null, eventType)));
}

// 模板改题、删除关联规则和活动可能经外键清空多个客观项。删除前只读出受影响的数值和主键。
async function captureObjectives(connection, orgId, scope) {
  let predicate, key;
  if (scope.templateId) {
    predicate = "JSON_UNQUOTE(JSON_EXTRACT(i.entry_config,'$.templateId'))=?";
    key = scope.templateId;
  } else if (scope.itemIds?.length) {
    predicate = 'i.id IN (?) AND i.rule_id IS NOT NULL';
    key = scope.itemIds;
  } else if (scope.activityId) {
    predicate = 'i.activity_id=?';
    key = scope.activityId;
  } else {
    throw Object.assign(new Error(), { code: 'scoring_audit_invalid_scope' });
  }
  const [rows] = await connection.query(
    `SELECT i.id, i.org_id, i.activity_id, i.rule_id, i.revision, a.target_kind,
            v.target_id, v.imported_by, v.score, v.answers_json
       FROM score_objective_items i
       JOIN score_activities a ON a.org_id=i.org_id AND a.id=i.activity_id
       JOIN score_objective_values v ON v.org_id=i.org_id AND v.activity_id=i.activity_id AND v.item_id=i.id
      WHERE i.org_id=? AND ${predicate} ORDER BY i.id, v.target_id FOR UPDATE`, [orgId, key]);
  const operator = actor();
  for (let offset = 0; offset < rows.length; offset += 250) {
    await append(connection, rows.slice(offset, offset + 250).map(row =>
      objective(row, row.target_id, row.target_kind, {
        score: row.score, answers: row.answers_json, importedBy: row.imported_by
      }, null, scope.templateId ? 'invalidate' : 'remove')), operator);
  }
  return rows.length;
}

module.exports = {
  fields,
  verify, pair, recordFields, create, captureRecords, invalidate, reject, rejectOutsideTransaction,
  importScores, clearScores, captureObjectives
};
