'use strict';

const pool = require('../../../config/db');
const { getRevision } = require('./scoreProjection');
const { createAuthorizationSession } = require('../../../core/services/authorizationSession');
const { authorizationError } = require('../../../core/services/authorizationError');

// 仅首次结果复核冲突时使用。多个管理员共用等待，不持有数据库连接、事务或授权结果。
const settling = new Map();
async function waitForWrites(orgId) {
  if (settling.has(orgId)) return settling.get(orgId);
  const pending = (async () => {
    const deadline = Date.now() + 4500;
    let before = await getRevision(pool, orgId);
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 160));
      const after = await getRevision(pool, orgId);
      if (before.org === after.org && before.global === after.global) break;
      before = after;
    }
  })();
  settling.set(orgId, pending);
  try { await pending; } finally { settling.delete(orgId); }
}

function object(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; }
  catch (_) { return {}; }
}

function assignment(source, organizationId) {
  const row = object(source);
  return { active: row.organizationId === organizationId && Boolean(row.assignmentId), organizationId,
    id: row.assignmentId || '', natureId: row.assignmentNature || row.assignmentKind || '',
    departmentId: row.departmentId || '', identityCategoryId: row.identityCategoryId || row.identityId || '',
    workGroupId: row.workGroupId || '' };
}

function taskResource(row, organizationId) {
  const id = row.assignmentId || row.scorerAssignmentId || row.scorerId || row.scorerKey || row.id || '';
  return { id, type: 'scoring.tasks', organizationId, ownerPersonId: row.personId || row.scorerPersonId,
    assignment: assignment({ ...row, assignmentId: id, organizationId }, organizationId) };
}

// 每次请求读取权威授权；整场计算仍用全部原始评分，授权只决定可返回的结果。
async function read(reference, activityId, action) {
  if (!['read', 'export'].includes(action)) throw authorizationError('authorization_forbidden');
  return pool.withTransaction(async connection => {
    const session = await createAuthorizationSession(connection, reference, { lock: true });
    if (session.mode !== 'enforced') throw authorizationError('authorization_forbidden');
    const organizationId = reference.organizationId;
    const inputs = await getRevision(connection, organizationId);
    const [records] = await connection.query(`SELECT id,revision_number,target_assignment_id,target_person_id,target_context_snapshot,
      scorer_assignment_id,scorer_person_id,scorer_context_snapshot FROM score_records WHERE org_id=? AND activity_id=?`, [organizationId, activityId]);
    const allowedRecords = new Set(), targets = new Map();
    const versions = new Map(records.map(row => [row.id, Number(row.revision_number)]));
    let exportTasks;
    const permitted = (resource, capability, source = session) => source.check({ capability, resource, businessAllowed: true, legacyAllowed: false }).allowed;
    for (const record of records) {
      const allowed = permitted({ id: record.id, type: 'scoring.results', organizationId,
        ownerPersonId: record.target_person_id, assignment: assignment(record.target_context_snapshot, organizationId) }, 'scoring.results.' + action);
      if (allowed) allowedRecords.add(record.id);
      const frozen = object(record.target_context_snapshot);
      const key = frozen.targetKind === 'object' ? frozen.objectId : record.target_assignment_id;
      if (key) targets.set(key, (targets.has(key) ? targets.get(key) : true) && allowed);
    }
    return {
      revision: session.revision,
      inputRevision: inputs,
      waitForWrites: () => waitForWrites(organizationId),
      beginTaskExport() {
        if (action !== 'export' || !session.hasExplicitEntry('scoring.tasks.export')) return false;
        exportTasks = [];
        return true;
      },
      diagnosticRecordIds: new Set(allowedRecords),
      record: id => allowedRecords.has(id),
      records: rows => rows.filter(row => allowedRecords.has(row.id || row.recordId)),
      target: row => {
        const id = row.objectId || row.targetObjectId || row.assignmentId || row.targetAssignmentId || row.id || row.targetId;
        if (targets.has(id)) return targets.get(id);
        return permitted({ id: '', type: 'scoring.results', organizationId,
          ...(row.targetKind === 'object' ? {} : { ownerPersonId: row.personId || row.targetPersonId, assignment: assignment({ ...row, assignmentId: id, organizationId }, organizationId) }) }, 'scoring.results.' + action);
      },
      task(row) {
        const resource = taskResource(row, organizationId);
        const allowed = permitted(resource, 'scoring.tasks.' + action);
        if (allowed && exportTasks) exportTasks.push(resource);
        return allowed;
      },
      async confirm() {
        return pool.withTransaction(async currentConnection => {
          const current = await createAuthorizationSession(currentConnection, reference, { lock: true });
          if (current.mode !== 'enforced'
            || !current.hasExplicitEntry('scoring.results.' + action) && !current.hasExplicitEntry('scoring.tasks.' + action)) {
            throw authorizationError('authorization_forbidden');
          }
          // 生成表格期间授权可能到期或有拒绝规则开始生效，不能仅检查版本和成绩导出权限。
          if (exportTasks && (!current.hasExplicitEntry('scoring.tasks.export')
            || exportTasks.some(resource => !permitted(resource, 'scoring.tasks.export', current)))) {
            throw authorizationError('authorization_forbidden');
          }
          const [latest] = await currentConnection.query('SELECT id,revision_number FROM score_records WHERE org_id=? AND activity_id=?', [organizationId, activityId]);
          // 组织级版本也会因无关授权变动而推进。旧结果一律丢弃，用新权限从头计算。
          if (current.revision !== session.revision) return false;
          // 客观分、模板权重、任职或答案单独修改时，主观记录的 revision_number 可以完全不变。
          const now = await getRevision(currentConnection, organizationId);
          if (now.org !== inputs.org || now.global !== inputs.global) return false;
          // 权限复核通过后，再独立判断计算所用的记录是否仍然一致。
          return latest.length === versions.size && latest.every(row => versions.get(row.id) === Number(row.revision_number));
        });
      }
    };
  });
}

module.exports = { read, assignment, taskResource };
