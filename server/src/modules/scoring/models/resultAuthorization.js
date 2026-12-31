'use strict';

const pool = require('../../../config/db');
const cacheVersions = require('../../../core/models/cacheVersions');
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

// 单人名单和单张答卷只核对命中的历史记录。授权范围由路由指定，不能由导出或其他接口借用。
async function authorizationRows(connection, orgId, activityId, scope) {
  if (scope?.targetId) {
    return require('./scoreRecord').getTargetAuthorizationRecords(connection, orgId, activityId, scope.targetId);
  }
  const scorerColumns = scope?.scorerKey ? ',scorer_assignment_id,scorer_subject_key' : '';
  const [rows] = scope?.recordId
    ? await connection.query(`SELECT id,revision_number,target_assignment_id,target_person_id,target_context_snapshot
        FROM score_records WHERE org_id=? AND activity_id=? AND id=?`, [orgId, activityId, scope.recordId])
    : await connection.query(`SELECT id,revision_number,target_assignment_id,target_person_id,target_context_snapshot${scorerColumns}
        FROM score_records WHERE org_id=? AND activity_id=?`, [orgId, activityId]);
  return rows;
}

// 每次请求读取权威授权；整场计算仍用全部原始评分，授权只决定可返回的结果。
async function read(reference, activityId, action, scope) {
  if (!['read', 'export'].includes(action)) throw authorizationError('authorization_forbidden');
  // 在占用事务连接前检查触发器。旧库没有完整的事务版本保护时保留逐条复核。
  const versioned = await cacheVersions.ensureReady().then(() => true, () => false);
  return pool.withTransaction(async connection => {
    const session = await createAuthorizationSession(connection, reference, { lock: true });
    if (session.mode !== 'enforced') throw authorizationError('authorization_forbidden');
    const organizationId = reference.organizationId;
    const inputs = await getRevision(connection, organizationId);
    const useRevision = versioned && inputs.org !== '0';
    const detailScope = useRevision && action === 'read' ? scope : null;
    const records = await authorizationRows(connection, organizationId, activityId, detailScope);
    let scorerRecordIds = detailScope?.scorerKey ? [] : null;
    const allowedRecords = new Set(), targets = new Map();
    const versions = useRevision ? null : new Map(records.map(row => [row.id, Number(row.revision_number)]));
    const decisions = [];
    let exportTasks = false;
    const check = (source, resource, capability) => source.check({ capability, resource, businessAllowed: true, legacyAllowed: false }).allowed;
    function permitted(resource, capability) {
      const allowed = check(session, resource, capability);
      decisions.push({ resource, capability, allowed });
      return allowed;
    }
    for (const record of records) {
      // 只有统一按任职保存的整场记录才可按任职缩小业务读取。旧人事键或缺失关联仍逐份核对。
      if (scorerRecordIds) {
        if (!record.scorer_assignment_id || record.scorer_subject_key !== 'assignment:' + record.scorer_assignment_id) {
          scorerRecordIds = null;
        } else if (record.scorer_assignment_id === detailScope.scorerKey) {
          scorerRecordIds.push(record.id);
        }
      }
      const frozen = object(record.target_context_snapshot);
      const allowed = permitted({ id: record.id, type: 'scoring.results', organizationId,
        ownerPersonId: record.target_person_id, assignment: assignment(frozen, organizationId) }, 'scoring.results.' + action);
      if (allowed) allowedRecords.add(record.id);
      const key = frozen.targetKind === 'object' ? frozen.objectId : record.target_assignment_id;
      if (key) targets.set(key, (targets.has(key) ? targets.get(key) : true) && allowed);
    }
    // 未提交时仍要区分「无记录」与「整场可见答卷都不可用」。抽取一份可见答卷，
    // 若它不能证明有有效记录，由结果路由恢复全场诊断。该记录不属于这名评分人的任务。
    if (scorerRecordIds && allowedRecords.size && !scorerRecordIds.some(id => allowedRecords.has(id))) {
      scorerRecordIds.push(allowedRecords.values().next().value);
    }
    return {
      scorerRecordIds,
      revision: session.revision,
      inputRevision: inputs,
      waitForWrites: () => waitForWrites(organizationId),
      beginTaskExport() {
        if (action !== 'export' || !session.hasExplicitEntry('scoring.tasks.export')) return false;
        exportTasks = true;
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
      task: row => permitted(taskResource(row, organizationId), 'scoring.tasks.' + action),
      async confirm() {
        return pool.withTransaction(async currentConnection => {
          const current = await createAuthorizationSession(currentConnection, reference, { lock: true });
          if (current.mode !== 'enforced'
            || !current.hasExplicitEntry('scoring.results.' + action) && !current.hasExplicitEntry('scoring.tasks.' + action)) {
            throw authorizationError('authorization_forbidden');
          }
          if (exportTasks && !current.hasExplicitEntry('scoring.tasks.export')) throw authorizationError('authorization_forbidden');
          // 授权到期或禁止规则生效可能不改变版本，仍要按本次实际使用的历史范围逐项确认。
          let changed = current.revision !== session.revision;
          for (const { resource, capability, allowed } of decisions) {
            if (check(current, resource, capability) !== allowed) {
              if (action === 'export' && allowed) throw authorizationError('authorization_forbidden');
              changed = true;
            }
          }
          // 组织级版本也会因无关授权变动而推进。旧结果一律丢弃，用新权限从头计算。
          if (changed) return false;
          // 客观分、模板权重、任职或答案单独修改时，主观记录的 revision_number 可以完全不变。
          const now = await getRevision(currentConnection, organizationId);
          if (now.org !== inputs.org || now.global !== inputs.global) return false;
          if (useRevision) return true;
          const [latest] = await currentConnection.query('SELECT id,revision_number FROM score_records WHERE org_id=? AND activity_id=?', [organizationId, activityId]);
          return latest.length === versions.size && latest.every(row => versions.get(row.id) === Number(row.revision_number));
        });
      }
    };
  });
}

module.exports = { read, assignment, taskResource };
