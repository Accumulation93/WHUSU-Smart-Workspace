'use strict';

const pool = require('../../../config/db');
const { generateId } = require('../../../utils/helpers');
const { createAuthorizationSession } = require('../../../core/services/authorizationSession');
const { parseDecimal } = require('../utils/objectiveScoreTable');
const { applicableIds } = require('./objectiveScorePlan');
const participants = require('../services/participants');
const scoringTargets = require('./scoringTargets');
const extension = require('./activityExtension');

function reject(reason, rowNumber) {
  throw Object.assign(new Error(reason), { objectiveReason: reason, rowNumber });
}

function identifier(value) {
  return typeof value === 'string' && value.length <= 64 && value.trim() === value ? value : '';
}

async function permissions(connection, reference, lock) {
  if (!reference) reject('forbidden');
  const session = await createAuthorizationSession(connection, reference, { lock });
  const { actor } = session;
  if (!actor || session.mode !== 'enforced') reject('forbidden');
  const orgId = actor.organizationId;
  // 数据项独立于问卷规则，按组织级规则权限管理，不扩大单条问卷的授权。
  const allowed = action => session.check({ capability: 'scoring.rules.' + action,
    resource: { type: 'scoring.rules', organizationId: orgId, id: '' },
    businessAllowed: true, legacyAllowed: false }).allowed;
  const canManage = allowed('create') && allowed('update');
  return { actor, orgId, canManage, canDelete: canManage && allowed('delete') };
}

function assigned(actor, activity, item) {
  if (!item || !extension.visible(activity, actor)) return false;
  return item.importer_kind === 'admin'
    ? Boolean(actor.adminGrantId && actor.adminGrantId === item.importer_id)
    : item.importer_kind === 'assignment' && !actor.adminGrantId && actor.assignment?.id === item.importer_id;
}

function member(row) {
  const assignmentLabel = participants.buildAssignmentLabel(row);
  return { id: row.id, assignmentId: row.id, personId: row.person_id, name: row.name,
    departmentId: row.department_id, department: row.department, identity: row.identity,
    identityCategory: row.identity, identityCategoryId: row.identity_id, assignmentLabel,
    workGroupId: row.work_group_id || '', workGroup: row.work_group || '', assignmentNature: row.assignment_kind,
    label: [row.name, assignmentLabel].filter(Boolean).join(' · ') };
}

async function directory(connection, orgId, actor) {
  const rows = await participants.listParticipants(orgId, 'assignment', connection);
  const [admins] = await connection.query(
    `SELECT g.id, p.name
       FROM admin_grants g JOIN persons p ON p.id = g.person_id AND p.status = 'active'
      WHERE g.status = 'active' AND g.admin_level = 'super_admin' AND (g.org_id = ? OR g.org_id = '' OR ? = 1)
        AND EXISTS (SELECT 1 FROM accounts a WHERE a.person_id = g.person_id AND a.status = 'verified')
      ORDER BY p.name, g.id`, [orgId, actor.unifiedAuthorization ? 1 : 0]);
  const [natures] = await connection.query('SELECT id,name FROM assignment_natures WHERE org_id=?', [orgId]);
  const labels = new Map(natures.map(nature => [nature.id, nature.name]));
  const members = rows.map(row => {
    const data = member(row);
    const assignmentNatureLabel = labels.get(row.assignment_kind) || '';
    return { ...data, assignmentNatureLabel, label: [data.label, assignmentNatureLabel].filter(Boolean).join(' · ') };
  });
  return { members, admins };
}

function eligible(activity, members) {
  return members.filter(row => extension.visible(activity, { active: true, assignment: {
    ...row, natureId: row.assignmentNature
  } }));
}

async function targets(connection, orgId, activity, members) {
  if (activity.target_kind !== 'object') return members;
  const rows = await scoringTargets.listTargets(orgId, activity, connection);
  return rows.filter(row => row.isAvailable !== false).map(row => ({
    id: row.id, name: row.name, objectId: row.id, targetKind: 'object', groupName: row.groupName || '',
    description: row.description || '', sourceType: row.sourceType, label: [row.name, row.groupName].filter(Boolean).join(' · ')
  }));
}

async function list(reference, input) {
  return pool.withTransaction(async connection => {
    const { actor, orgId, canManage, canDelete } = await permissions(connection, reference, false);
    const activityId = identifier(input.activityId);
    if (input.activityId && !activityId) reject('invalidItem');
    const [activities] = await connection.query(
      `SELECT a.*, EXISTS(SELECT 1 FROM result_publications p
          WHERE p.org_id=a.org_id AND p.activity_id=a.id AND p.is_published=1) AS locked
         FROM score_activities a WHERE a.org_id=? AND (?='' OR a.id=?)
        ORDER BY a.is_current DESC,a.created_at DESC,a.id`, [orgId, activityId, activityId]);
    const [items] = await connection.query(
      `SELECT * FROM score_objective_items WHERE org_id=? AND (?='' OR activity_id=?)
        AND (?=1 OR (importer_kind=? AND importer_id=?)) ORDER BY created_at,id`,
      [orgId, activityId, activityId, canManage ? 1 : 0, actor.adminGrantId ? 'admin' : 'assignment',
        actor.adminGrantId || actor.assignment?.id || '']);
    const result = { activities: [], items: [] };
    const byActivity = new Map();
    for (const item of items) {
      if (!byActivity.has(item.activity_id)) byActivity.set(item.activity_id, []);
      byActivity.get(item.activity_id).push(item);
    }
    let people;
    const recorded = new Map();
    if (items.length) {
      people = await directory(connection, orgId, actor);
      const [values] = await connection.query(
        'SELECT item_id,target_id FROM score_objective_values WHERE org_id=? AND item_id IN (?)',
        [orgId, items.map(item => item.id)]);
      for (const value of values) {
        if (!recorded.has(value.item_id)) recorded.set(value.item_id, new Set());
        recorded.get(value.item_id).add(value.target_id);
      }
    }
    for (const activity of activities) {
      const group = (byActivity.get(activity.id) || []).filter(item => canManage || assigned(actor, activity, item));
      if (!canManage && !group.length) continue;
      const locked = Boolean(activity.locked);
      result.activities.push({ id: activity.id, name: activity.name, isCurrent: Boolean(activity.is_current),
        targetKind: activity.target_kind === 'object' ? 'object' : 'assignment', canManage, locked });
      if (!group.length) continue;
      const available = new Set((await targets(connection, orgId, activity, people.members)).map(row => row.id));
      const importers = eligible(activity, people.members);
      for (const item of group) {
        const targetIds = [...applicableIds(item, available)];
        const importer = (item.importer_kind === 'admin' ? people.admins : importers).find(row => row.id === item.importer_id);
        result.items.push({ id: item.id, activityId: activity.id, name: item.name, weight: Number(item.weight),
          importerLabel: importer?.label || importer?.name || '', importerId: item.importer_id,
          importerKind: item.importer_kind, revision: item.revision, canImport: assigned(actor, activity, item),
          canManage, canDelete, locked, scope: item.scope_type, targetIds, targetCount: targetIds.length,
          importedCount: targetIds.filter(id => recorded.get(item.id)?.has(id)).length });
      }
    }
    return result;
  });
}

async function context(connection, reference, input, action) {
  const write = ['save', 'remove', 'import'].includes(action);
  const lock = write ? ' FOR UPDATE' : '';
  const access = await permissions(connection, reference, write);
  const { orgId, actor, canManage, canDelete } = access;
  const activityId = identifier(input.activityId);
  const itemId = identifier(input.itemId);
  if (!activityId || (input.itemId && !itemId)) reject('invalidItem');
  const [activities] = await connection.query('SELECT * FROM score_activities WHERE org_id=? AND id=?' + lock, [orgId, activityId]);
  const activity = activities[0];
  if (!activity || activity.id !== activityId) reject('forbidden');
  const [items] = itemId ? await connection.query(
    'SELECT * FROM score_objective_items WHERE org_id=? AND activity_id=? AND id=?' + lock, [orgId, activityId, itemId]) : [[]];
  const item = items[0];
  if (itemId && (!item || item.id !== itemId)) reject('unavailable');
  const canImport = assigned(actor, activity, item);
  if (action === 'options' ? !canManage && !canImport
    : action === 'save' ? !canManage
      : action === 'remove' ? !canDelete || !item : !canImport) reject('forbidden');
  if (action !== 'options') {
    const [published] = await connection.query(
      'SELECT id FROM result_publications WHERE org_id=? AND activity_id=? AND is_published=1' + lock, [orgId, activityId]);
    if (published.length) reject('locked');
    if (item && action !== 'parse' && item.revision !== input.revision) reject('changed');
  }
  return { ...access, activity, activityId, itemId, item };
}

async function scores(connection, ctx) {
  if (!ctx.item) return new Map();
  const [rows] = await connection.query(
    'SELECT target_id, score FROM score_objective_values WHERE org_id=? AND activity_id=? AND item_id=?',
    [ctx.orgId, ctx.activityId, ctx.itemId]);
  return new Map(rows.map(row => [row.target_id, Number(row.score)]));
}

async function options(reference, input) {
  return pool.withTransaction(async connection => {
    const ctx = await context(connection, reference, input, 'options');
    const { orgId, activity, actor, item, canManage } = ctx;
    const { members, admins } = await directory(connection, orgId, actor);
    const candidates = await targets(connection, orgId, activity, members);
    const ids = new Set(candidates.map(row => row.id));
    const allowed = canManage ? ids : applicableIds(item, ids);
    const values = await scores(connection, ctx);
    const excludedScoreCount = canManage ? [...values.keys()].filter(id => !ids.has(id)).length : 0;
    return { revision: item?.revision || 0, excludedScoreCount, targets: candidates.filter(row => allowed.has(row.id)).map(row => ({ ...row, score: values.get(row.id) ?? null })),
      members: canManage ? eligible(activity, members) : [], admins: canManage ? admins : [] };
  });
}

async function checkParse(reference, input) {
  await pool.withTransaction(connection => context(connection, reference, input, 'parse'));
}

async function save(reference, input) {
  return pool.withTransaction(async connection => {
    const ctx = await context(connection, reference, input, 'save');
    const { actor, orgId, activityId, activity, item } = ctx;
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || [...name].length > 60 || /[\x00-\x1f]/.test(name)) reject('invalidItem');
    const weight = parseDecimal(input.weight === undefined ? 1 : input.weight, 10000);
    if (!weight) reject('invalidWeight');
    const { importerKind, importerId, scope } = input;
    const { members, admins } = await directory(connection, orgId, actor);
    const choices = importerKind === 'assignment' ? eligible(activity, members) : importerKind === 'admin' ? admins : [];
    if (!choices.some(row => row.id === importerId)) reject('invalidImporter');
    const available = new Set((await targets(connection, orgId, activity, members)).map(row => row.id));
    if (!available.size || !['all', 'selected'].includes(scope)) reject('invalidScope');
    const ids = scope === 'all' ? [] : input.targetIds;
    if (scope === 'selected' && (!Array.isArray(ids) || !ids.length || ids.length > available.size
      || new Set(ids).size !== ids.length || ids.some(id => !available.has(id)))) reject('invalidScope');
    const fields = [name, weight, importerKind, importerId, scope, JSON.stringify(ids)];
    const itemId = item ? item.id : generateId();
    const key = [orgId, activityId, itemId];
    let removedCount = 0;
    if (item) {
      if (scope === 'selected') {
        const keep = new Set(ids);
        const excluded = [...(await scores(connection, ctx)).keys()].filter(id => !keep.has(id));
        removedCount = excluded.length;
        if (removedCount) {
          if (input.confirmRemoval !== true) reject('changed');
          await connection.query('DELETE FROM score_objective_values WHERE org_id=? AND activity_id=? AND item_id=? AND target_id IN (?)',
            [...key, excluded]);
        }
      }
      await connection.query(
        `UPDATE score_objective_items SET name=?,weight=?,importer_kind=?,importer_id=?,scope_type=?,target_ids=?,revision=revision+1
          WHERE org_id=? AND activity_id=? AND id=?`, [...fields, ...key]);
    } else {
      await connection.query(
        `INSERT INTO score_objective_items (org_id,activity_id,id,name,weight,importer_kind,importer_id,scope_type,target_ids)
          VALUES (?,?,?,?,?,?,?,?,?)`, [...key, ...fields]);
    }
    return { itemId, revision: item ? item.revision + 1 : 1, removedCount };
  });
}

async function importScores(reference, input) {
  return pool.withTransaction(async connection => {
    const ctx = await context(connection, reference, input, 'import');
    const { orgId, activity, activityId, itemId, item, actor } = ctx;
    if (!Array.isArray(input.rows) || !input.rows.length || typeof input.confirm !== 'boolean') reject('invalidTable');
    const members = activity.target_kind === 'object' ? [] : await participants.listParticipants(orgId, 'assignment', connection);
    const candidates = await targets(connection, orgId, activity, members);
    const applicable = applicableIds(item, new Set(candidates.map(row => row.id)));
    const existing = await scores(connection, ctx);
    const seen = new Set();
    const values = [];
    let overwrittenCount = 0;
    const key = [orgId, activityId, itemId];
    for (const [index, row] of input.rows.entries()) {
      const line = Number.isSafeInteger(row?.rowNumber) && row.rowNumber >= 2 ? row.rowNumber : index + 2;
      const targetId = identifier(row?.targetId);
      const score = parseDecimal(row?.score, 1000000);
      if (!targetId || score === null) reject('invalidRow', line);
      if (seen.has(targetId)) reject('duplicateRow', line);
      if (!applicable.has(targetId)) reject('outOfScope', line);
      if (existing.has(targetId)) overwrittenCount++;
      seen.add(targetId);
      values.push([...key, targetId, score, actor.accountId]);
    }
    // 先校验整份表。仅写入本次提供的目标，未填写的对象不参与覆盖。
    if (input.confirm) {
      for (let offset = 0; offset < values.length; offset += 250) {
        await connection.query(
          `INSERT INTO score_objective_values (org_id,activity_id,item_id,target_id,score,imported_by)
           VALUES ? ON DUPLICATE KEY UPDATE score=VALUES(score), imported_by=VALUES(imported_by), imported_at=CURRENT_TIMESTAMP(3)`,
          [values.slice(offset, offset + 250)]);
      }
      await connection.query('UPDATE score_objective_items SET revision=revision+1 WHERE org_id=? AND activity_id=? AND id=?', key);
    }
    return { itemId, count: values.length, overwrittenCount, removedCount: 0, revision: item.revision + Number(input.confirm) };
  });
}

async function remove(reference, input) {
  return pool.withTransaction(async connection => {
    const { orgId, activityId, itemId } = await context(connection, reference, input, 'remove');
    await connection.query('DELETE FROM score_objective_items WHERE org_id=? AND activity_id=? AND id=?', [orgId, activityId, itemId]);
    return { itemId };
  });
}

module.exports = { list, options, save, importScores, remove, checkParse };
