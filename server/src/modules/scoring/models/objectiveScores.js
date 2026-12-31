'use strict';

const pool = require('../../../config/db');
const { generateId } = require('../../../utils/helpers');
const { createAuthorizationSession } = require('../../../core/services/authorizationSession');
const identityCrypto = require('../../../core/services/identityCrypto');
const copy = require('../../../locales/zh-CN/objectiveScoring');
const { parseDecimal, parseAnswers } = require('../utils/objectiveScoreTable');
const { applicableIds } = require('./objectiveScorePlan');
const participants = require('../services/participants');
const scoringTargets = require('./scoringTargets');
const extension = require('./activityExtension');

const rules = require('./objectiveRule');
const mixed = require('./mixedTemplates');
const scoreAudit = require('./scoreAuditHistory');
const { reject } = rules;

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
  const kind = actor.adminGrantId ? 'admin' : 'assignment';
  const id = actor.adminGrantId || actor.assignment?.id;
  return Boolean(id && rules.people(item).some(row => row.kind === kind && row.id === id));
}

function member(row) {
  const assignmentLabel = participants.buildAssignmentLabel(row);
  return { id: row.id, assignmentId: row.id, personId: row.person_id, name: row.name,
    departmentId: row.department_id, department: row.department, identity: row.identity,
    identityCategory: row.identity, identityCategoryId: row.identity_id, assignmentLabel,
    workGroupId: row.work_group_id || '', workGroup: row.work_group || '', assignmentNature: row.assignment_kind,
    label: [row.name, assignmentLabel].filter(Boolean).join(' · ') };
}

async function labeledMembers(connection, orgId, rows) {
  if (!rows.length) return [];
  const [natures] = await connection.query('SELECT id,name FROM assignment_natures WHERE org_id=?', [orgId]);
  const labels = new Map(natures.map(nature => [nature.id, nature.name]));
  return rows.map(row => {
    const data = member(row);
    const assignmentNatureLabel = labels.get(row.assignment_kind) || '';
    return { ...data, assignmentNatureLabel, label: [data.label, assignmentNatureLabel].filter(Boolean).join(' · ') };
  });
}

// 派生规则用原始岗位行判定范围，返回候选时只保留录入与表格显示所需的字段。
function entryTarget(row) {
  return { id: row.id, assignmentId: row.assignmentId, name: row.name, label: row.label,
    assignmentLabel: row.assignmentLabel, assignmentNature: row.assignmentNature,
    assignmentNatureLabel: row.assignmentNatureLabel, department: row.department, identity: row.identity,
    identityCategory: row.identityCategory, workGroup: row.workGroup, work_group: row.workGroup };
}

// 核对码只用于表格与当前名单的对应。录入人和分数版本不参与，换岗、换人或改用另一条规则则失效。
function matchCodes(ctx, rows) {
  const codes = new Map();
  const seen = new Set();
  const object = ctx.activity.target_kind === 'object';
  const scope = ['objective-score-entry:v1', ctx.orgId, ctx.activityId, ctx.itemId,
    rules.config(ctx.item).templateId || '', object ? 'object' : 'assignment'];
  for (const row of rows) {
    if (!row.id || (!object && !row.personId)) reject('changed');
    const fields = object
      ? [row.sourceType, row.groupName]
      : [row.personId, row.departmentId, row.department, row.workGroupId, row.workGroup,
        row.identityCategoryId, row.identity, row.assignmentNature, row.assignmentNatureLabel];
    const code = 'R' + identityCrypto.hmac(JSON.stringify([scope, row.id, row.name, row.description || '', fields]))
      .slice(0, 16).toUpperCase();
    if (seen.has(code) || codes.has(row.id)) reject('changed');
    seen.add(code);
    codes.set(row.id, code);
  }
  return codes;
}

async function directory(connection, orgId, actor) {
  const rows = await participants.listParticipants(orgId, 'assignment', connection);
  const [admins] = await connection.query(
    `SELECT g.id, p.name
       FROM admin_grants g JOIN persons p ON p.id = g.person_id AND p.status = 'active'
      WHERE g.status = 'active' AND g.admin_level = 'super_admin' AND (g.org_id = ? OR g.org_id = '' OR ? = 1)
        AND EXISTS (SELECT 1 FROM accounts a WHERE a.person_id = g.person_id AND a.status = 'verified')
      ORDER BY p.name, g.id`, [orgId, actor.unifiedAuthorization ? 1 : 0]);
  const members = await labeledMembers(connection, orgId, rows);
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

// 仅比较当前活动、当前录入人实际可见的同名任务。每行都属于同一身份或分组时才用它命名。
function distinguishTasks(items, candidates, object) {
  const groups = new Map();
  for (const item of items) {
    if (!item.ruleId || !item.targetIds.length) continue;
    if (!groups.has(item.name)) groups.set(item.name, []);
    groups.get(item.name).push(item);
  }
  const fields = object ? [['groupName', 'groupName']]
    : [['identity', 'identityCategoryId'], ['department', 'departmentId'], ['workGroup', 'workGroupId']];
  let directory;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    if (!directory) directory = new Map(candidates.map(row => [row.id, row]));
    const lists = group.map(item => item.targetIds.map(id => directory.get(id)));
    for (const [field, key] of fields) {
      const labels = lists.map(rows => {
        const first = rows[0];
        const label = first?.[field]?.trim();
        if (!label || !first[key] || (field === 'workGroup' && label.includes('·'))) return '';
        return rows.every(row => row?.[key] === first[key] && row[field]?.trim() === label) ? label : '';
      });
      if (labels.includes('') || new Set(labels).size !== group.length) continue;
      group.forEach((item, index) => Object.assign(item, { scopeField: field, scopeLabel: labels[index] }));
      break;
    }
    if (!group[0].scopeLabel) group.forEach((item, index) => { item.scopeLabel = copy.listNumber(index + 1); });
  }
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
        AND (rule_id IS NOT NULL OR ?=1 OR (importer_kind=? AND importer_id=?) OR JSON_CONTAINS(entry_config,?, '$.importers'))
        ORDER BY created_at,id`,
      [orgId, activityId, activityId, canManage ? 1 : 0, actor.adminGrantId ? 'admin' : 'assignment',
        actor.adminGrantId || actor.assignment?.id || '', JSON.stringify({
          kind: actor.adminGrantId ? 'admin' : 'assignment', id: actor.adminGrantId || actor.assignment?.id || ''
        })]);
    const result = { activities: [], items: [] };
    const byActivity = new Map();
    for (const item of items) {
      if (!byActivity.has(item.activity_id)) byActivity.set(item.activity_id, []);
      byActivity.get(item.activity_id).push(item);
    }
    const visibleItems = [];
    let people;
    const recorded = new Map();
    if (items.length) {
      people = await directory(connection, orgId, actor);
      for (const activity of activities) {
        const group = (byActivity.get(activity.id) || []).filter(item => item.rule_id
          ? mixed.resolve(item, activity, people.members, [], actor).assigned
          : canManage || assigned(actor, activity, item));
        byActivity.set(activity.id, group);
        visibleItems.push(...group);
      }
    }
    const linked = await rules.linked(connection, orgId, visibleItems.map(row => rules.config(row).templateId));
    if (visibleItems.length) {
      const [values] = await connection.query(
        'SELECT item_id,target_id FROM score_objective_values WHERE org_id=? AND item_id IN (?)',
        [orgId, visibleItems.map(item => item.id)]);
      for (const value of values) {
        if (!recorded.has(value.item_id)) recorded.set(value.item_id, new Set());
        recorded.get(value.item_id).add(value.target_id);
      }
    }
    for (const activity of activities) {
      const group = byActivity.get(activity.id) || [];
      if (!canManage && !group.length) continue;
      const locked = Boolean(activity.locked);
      result.activities.push({ id: activity.id, name: activity.name, isCurrent: Boolean(activity.is_current),
        targetKind: activity.target_kind === 'object' ? 'object' : 'assignment', canManage, locked });
      if (!group.length) continue;
      const candidates = await targets(connection, orgId, activity, people.members);
      const available = new Set(candidates.map(row => row.id));
      const importers = eligible(activity, people.members);
      const offset = result.items.length;
      for (const item of group) {
        const targetIds = item.rule_id ? [...mixed.resolve(item, activity, people.members, candidates, actor).ids]
          : [...applicableIds(item, available)];
        const config = rules.config(item);
        const source = linked.get(config.templateId);
        const assignees = item.rule_id ? [] : rules.people(item).map(row => {
          const subject = (row.kind === 'admin' ? people.admins : importers).find(record => record.id === row.id);
          const entry = { kind: row.kind, id: row.id, label: subject?.label || subject?.name || '' };
          if (!canManage || !subject) return entry;
          if (row.kind === 'admin') return { ...entry, name: subject.name };
          return { ...entry, name: subject.name, department: subject.department, workGroup: subject.workGroup,
            identity: subject.identity, assignmentNatureLabel: subject.assignmentNatureLabel };
        });
        result.items.push({ id: item.id, activityId: activity.id,
          ...(item.rule_id ? { ruleId: item.rule_id, clauseId: config.clauseId } : {}),
          name: item.rule_id ? source.name : item.name, weight: Number(item.weight),
          categoryId: item.rule_id || config.categoryId || '', categoryName: config.categoryName || item.name, importers: assignees,
          templateId: source?.id || '', templateName: source?.name || '', templateSignature: source?.signature || '',
          questions: source?.questions || [], recordedCount: item.rule_id ? targetIds.filter(id => recorded.get(item.id)?.has(id)).length : recorded.get(item.id)?.size || 0,
          importerLabel: assignees[0]?.label || '', importerId: item.importer_id,
          importerKind: item.importer_kind, revision: item.revision, canImport: Boolean(item.rule_id) || assigned(actor, activity, item),
          canManage: !item.rule_id && canManage, canDelete: !item.rule_id && canDelete, locked, scope: item.scope_type, targetIds, targetCount: targetIds.length,
          importedCount: targetIds.filter(id => recorded.get(item.id)?.has(id)).length });
      }
      distinguishTasks(result.items.slice(offset), candidates, activity.target_kind === 'object');
    }
    return result;
  });
}

async function context(connection, reference, input, action, audit) {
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
  if (audit) Object.assign(audit, { org_id: orgId, activity_id: activity.id, target_kind: activity.target_kind });
  const [items] = itemId ? await connection.query(
    'SELECT * FROM score_objective_items WHERE org_id=? AND activity_id=? AND id=?' + lock, [orgId, activityId, itemId]) : [[]];
  const item = items[0];
  if (itemId && (!item || item.id !== itemId)) reject('unavailable');
  if (audit && item) Object.assign(audit, { item_id: item.id, rule_id: item.rule_id, before_revision: item.revision });
  // 派生任务只允许指定评分人在其工作角色下录入，不能从旧的独立规则接口修改、删除或越权读取。
  if (item?.rule_id) {
    if (action === 'save' || action === 'remove') reject('forbidden');
    const members = await participants.listParticipants(orgId, 'assignment', connection);
    const candidates = await targets(connection, orgId, activity, members);
    const scope = mixed.resolve(item, activity, members, candidates, actor);
    if (!scope.assigned) reject('forbidden');
    access.canManage = false;
    access.allowedTargets = scope.ids;
    access.candidates = candidates;
  }
  const canImport = item?.rule_id ? true : assigned(actor, activity, item);
  if (action === 'options' ? !access.canManage && !canImport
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

async function scores(connection, ctx, lock = false) {
  if (!ctx.item) return new Map();
  const [rows] = await connection.query(
    'SELECT target_id, score, answers_json, imported_by FROM score_objective_values WHERE org_id=? AND activity_id=? AND item_id=?'
      + (lock ? ' FOR UPDATE' : ''),
    [ctx.orgId, ctx.activityId, ctx.itemId]);
  return new Map(rows.map(row => [row.target_id, { score: Number(row.score), importedBy: row.imported_by,
    answers: typeof row.answers_json === 'string' ? JSON.parse(row.answers_json) : row.answers_json } ]));
}

async function options(reference, input) {
  return pool.withTransaction(async connection => {
    const ctx = await context(connection, reference, input, 'options');
    const { orgId, activity, actor, item, canManage } = ctx;
    const { members, admins } = ctx.candidates ? {} : await directory(connection, orgId, actor);
    const candidates = ctx.candidates || await targets(connection, orgId, activity, members);
    const ids = new Set(candidates.map(row => row.id));
    const allowed = ctx.allowedTargets || (canManage ? ids : applicableIds(item, ids));
    const values = await scores(connection, ctx);
    const excludedScoreCount = canManage ? [...values.keys()].filter(id => !ids.has(id)).length : 0;
    const permitted = candidates.filter(row => allowed.has(row.id));
    const derivedMembers = ctx.candidates && activity.target_kind !== 'object';
    const labeled = derivedMembers ? await labeledMembers(connection, orgId, permitted) : permitted;
    const codes = item ? matchCodes(ctx, labeled) : null;
    const visible = derivedMembers ? labeled.map(entryTarget) : labeled;
    return { revision: item?.revision || 0, excludedScoreCount,
      targets: visible.map(row => ({ ...row, ...(codes ? { matchCode: codes.get(row.id) } : {}),
        score: values.get(row.id)?.score ?? null, answers: values.get(row.id)?.answers ?? null })),
      templates: canManage ? await rules.choices(connection, reference) : [],
      members: canManage ? eligible(activity, members) : [], admins: canManage ? admins : [] };
  });
}

async function checkParse(reference, input) {
  await pool.withTransaction(connection => context(connection, reference, input, 'parse'));
}

async function write(reference, input, action, callback) {
  const audit = { score_kind: 'objective', org_id: reference?.organizationId };
  try {
    return await pool.withTransaction(async connection => {
      const ctx = await context(connection, reference, input, action, audit);
      return callback(connection, ctx);
    });
  } catch (error) {
    // 整表校验拒绝时，没有任何一行可以记为已覆盖。预览不属于确认录入。
    const reason = error.objectiveReason || (error.code === 'authorization_forbidden' ? 'forbidden' : null);
    if (reason && (action !== 'import' || input.confirm === true)) {
      await scoreAudit.rejectOutsideTransaction(audit, reason);
    }
    throw error;
  }
}

async function save(reference, input) {
  return write(reference, input, 'save', async (connection, ctx) => {
    const { actor, orgId, activityId, activity, item } = ctx;
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || [...name].length > 60 || /[\x00-\x1f]/.test(name)) reject('invalidItem');
    const weight = parseDecimal(input.weight === undefined ? 1 : input.weight, 10000);
    if (!weight) reject('invalidWeight');
    const { scope } = input;
    const { members, admins } = await directory(connection, orgId, actor);
    const eligibleMembers = eligible(activity, members);
    const plan = await rules.prepare(connection, reference, ctx, input, eligibleMembers, admins);
    const { kind: importerKind, id: importerId } = plan.importers[0];
    const choices = importerKind === 'assignment' ? eligibleMembers : importerKind === 'admin' ? admins : [];
    if (!choices.some(row => row.id === importerId)) reject('invalidImporter');
    const available = new Set((await targets(connection, orgId, activity, members)).map(row => row.id));
    if (!available.size || !['all', 'selected'].includes(scope)) reject('invalidScope');
    const ids = scope === 'all' ? [] : input.targetIds;
    if (scope === 'selected' && (!Array.isArray(ids) || !ids.length || ids.length > available.size
      || new Set(ids).size !== ids.length || ids.some(id => !available.has(id)))) reject('invalidScope');
    const fields = [name, weight, importerKind, importerId, scope, JSON.stringify(ids), plan.data ? JSON.stringify(plan.data) : null];
    const itemId = item ? item.id : generateId();
    const key = [orgId, activityId, itemId];
    let removedCount = 0;
    if (item) {
      if (plan.reset) {
        const existing = await scores(connection, ctx, true);
        removedCount = existing.size;
        if (removedCount && input.confirmReset !== true) reject('changed');
        if (removedCount) await scoreAudit.clearScores(connection, ctx, existing, [...existing.keys()], 'clear');
        if (removedCount) await connection.query(
          'DELETE FROM score_objective_values WHERE org_id=? AND activity_id=? AND item_id=?', key);
      } else if (scope === 'selected') {
        const keep = new Set(ids);
        const existing = await scores(connection, ctx, true);
        const excluded = [...existing.keys()].filter(id => !keep.has(id));
        removedCount = excluded.length;
        if (removedCount) {
          if (input.confirmRemoval !== true) reject('changed');
          await scoreAudit.clearScores(connection, ctx, existing, excluded, 'clear');
          await connection.query('DELETE FROM score_objective_values WHERE org_id=? AND activity_id=? AND item_id=? AND target_id IN (?)',
            [...key, excluded]);
        }
      }
      await connection.query(
        `UPDATE score_objective_items SET name=?,weight=?,importer_kind=?,importer_id=?,scope_type=?,target_ids=?,entry_config=?,revision=revision+1
          WHERE org_id=? AND activity_id=? AND id=?`, [...fields, ...key]);
    } else {
      await connection.query(
        `INSERT INTO score_objective_items (org_id,activity_id,id,name,weight,importer_kind,importer_id,scope_type,target_ids,entry_config)
          VALUES (?,?,?,?,?,?,?,?,?,?)`, [...key, ...fields]);
    }
    return { itemId, categoryId: plan.data?.categoryId || '', revision: item ? item.revision + 1 : 1, removedCount };
  });
}

async function importScores(reference, input) {
  return write(reference, input, 'import', async (connection, ctx) => {
    const { orgId, activity, activityId, itemId, item, actor } = ctx;
    if (!Array.isArray(input.rows) || !input.rows.length || typeof input.confirm !== 'boolean') reject('invalidTable');
    const members = (ctx.candidates || activity.target_kind === 'object') ? [] : await participants.listParticipants(orgId, 'assignment', connection);
    const candidates = ctx.candidates || await targets(connection, orgId, activity, members);
    const applicable = ctx.allowedTargets || applicableIds(item, new Set(candidates.map(row => row.id)));
    // 旧版和手动录入不传核对码。新版整表复核，预览和确认各自重新取得有权录入的最新名单。
    let codes;
    if (input.rows.some(row => row && Object.hasOwn(row, 'matchCode'))) {
      const allowed = candidates.filter(row => applicable.has(row.id));
      codes = matchCodes(ctx, activity.target_kind === 'object' ? allowed : await labeledMembers(connection, orgId, allowed));
    }
    const templateId = rules.config(item).templateId;
    const source = (await rules.linked(connection, orgId, [templateId], true)).get(templateId);
    const existing = await scores(connection, ctx, input.confirm);
    const seen = new Set();
    const values = [];
    let overwrittenCount = 0;
    const key = [orgId, activityId, itemId];
    for (const [index, row] of input.rows.entries()) {
      const line = Number.isSafeInteger(row?.rowNumber) && row.rowNumber >= 2 ? row.rowNumber : index + 2;
      const targetId = identifier(row?.targetId);
      if (!targetId) reject('invalidRow', line);
      let score;
      let answers = null;
      if (source) {
        const parsed = parseAnswers(row.answers, source.questions);
        if (parsed.invalidIndex >= 0) reject('invalidAnswers', line, parsed.invalidIndex + 1);
        if (!Number.isFinite(parsed.score) || Math.abs(parsed.score) > 1000000) reject('invalidAnswers', line);
        score = parsed.score;
        answers = JSON.stringify(parsed.answers);
      } else {
        score = parseDecimal(row.score, 1000000);
        if (score === null || row.answers != null) reject('invalidRow', line);
      }
      if (seen.has(targetId)) reject('duplicateRow', line);
      if (!applicable.has(targetId)) reject('outOfScope', line);
      if (codes && codes.get(targetId) !== row.matchCode) reject('changed', line);
      if (existing.has(targetId)) overwrittenCount++;
      seen.add(targetId);
      values.push([...key, targetId, score, answers, actor.accountId]);
    }
    // 先校验整份表。仅写入本次提供的目标，未填写的对象不参与覆盖。
    if (input.confirm) {
      await scoreAudit.importScores(connection, ctx, values, existing, candidates);
      for (let offset = 0; offset < values.length; offset += 250) {
        await connection.query(
          `INSERT INTO score_objective_values (org_id,activity_id,item_id,target_id,score,answers_json,imported_by)
           VALUES ? ON DUPLICATE KEY UPDATE score=VALUES(score), answers_json=VALUES(answers_json), imported_by=VALUES(imported_by), imported_at=CURRENT_TIMESTAMP(3)`,
          [values.slice(offset, offset + 250)]);
      }
      await connection.query('UPDATE score_objective_items SET revision=revision+1 WHERE org_id=? AND activity_id=? AND id=?', key);
    }
    return { itemId, count: values.length, overwrittenCount, removedCount: 0, revision: item.revision + Number(input.confirm) };
  });
}

async function remove(reference, input) {
  return write(reference, input, 'remove', async (connection, ctx) => {
    const { orgId, activityId, itemId, item } = ctx;
    const { categoryId } = rules.config(item);
    if (categoryId) {
      const [siblings] = await connection.query(
        `SELECT id FROM score_objective_items WHERE org_id=? AND activity_id=? AND id<>?
           AND JSON_UNQUOTE(JSON_EXTRACT(entry_config,'$.categoryId'))=? LIMIT 1 FOR UPDATE`,
        [orgId, activityId, itemId, categoryId]);
      if (input.confirmLast !== (siblings.length === 0)) reject('changed');
    }
    const existing = await scores(connection, ctx, true);
    await scoreAudit.clearScores(connection, ctx, existing, [...existing.keys()], 'remove');
    await connection.query('DELETE FROM score_objective_items WHERE org_id=? AND activity_id=? AND id=?', [orgId, activityId, itemId]);
    return { itemId };
  });
}

module.exports = { list, options, save, importScores, remove, checkParse };
