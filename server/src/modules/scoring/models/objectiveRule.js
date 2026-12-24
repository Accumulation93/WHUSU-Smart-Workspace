'use strict';

const { createHash } = require('node:crypto');
const { generateId } = require('../../../utils/helpers');
const { questionBasisSignature } = require('../utils/questionBasis');
const templates = require('./scoreTemplateAuthorization');

function reject(reason, rowNumber, questionIndex) {
  throw Object.assign(new Error(reason), { objectiveReason: reason, rowNumber, questionIndex });
}

function config(item) {
  const data = item?.entry_config;
  return (typeof data === 'string' ? JSON.parse(data) : data) || {};
}

function people(item) {
  return config(item).importers || [{ kind: item.importer_kind, id: item.importer_id }];
}

function template(id, name, rows) {
  const basis = questionBasisSignature(rows);
  const questions = JSON.parse(basis);
  return { id, name, questions, signature: createHash('sha256').update(basis).digest('hex') };
}

async function choices(connection, reference) {
  const rows = await templates.list(reference, connection);
  return rows.filter(row => row.name && row.questions?.length)
    .map(row => template(row.id, row.name, row.questions));
}

// 已分派的录入人只能读取自己任务内的题目，不授予模板管理权限。
async function linked(connection, orgId, ids, lock = false) {
  const unique = [...new Set(ids.filter(Boolean))].sort();
  const result = new Map();
  if (!unique.length) return result;
  const [rows] = await connection.query(
    `SELECT t.id AS source_id,t.name AS source_name,q.* FROM score_question_templates t
       JOIN score_questions q ON q.template_id=t.id
      WHERE t.org_id=? AND t.id IN (?) ORDER BY t.id,q.sort_order` + (lock ? ' FOR SHARE' : ''), [orgId, unique]);
  const byId = new Map();
  for (const row of rows) {
    if (!byId.has(row.source_id)) byId.set(row.source_id, []);
    byId.get(row.source_id).push(row);
  }
  for (const [id, questions] of byId) result.set(id, template(id, questions[0].source_name, questions));
  for (const id of unique) if (!result.has(id)) reject('invalidTemplate');
  return result;
}

async function prepare(connection, reference, ctx, input, eligibleMembers, admins) {
  const { item, activityId, orgId } = ctx;
  const before = config(item);
  if (input.questions !== undefined) reject('invalidTemplate');
  if (!input.categoryName && !input.categoryId && !input.importers && !input.templateId && !before.categoryId) {
    if (input.categoryName !== undefined || input.importers !== undefined || input.templateId !== undefined) reject('invalidCategory');
    return { importers: [{ kind: input.importerKind, id: input.importerId }], legacy: true };
  }
  // 活动行已锁定，类别改名、增添规则、改派和并发录入均按同一活动串行复核。
  const [rows] = await connection.query(
    'SELECT id,revision,entry_config FROM score_objective_items WHERE org_id=? AND activity_id=? ORDER BY id FOR UPDATE',
    [orgId, activityId]);
  if (item && (input.categoryId || '') !== (before.categoryId || '')) reject('changed');
  const categoryId = before.categoryId || input.categoryId || generateId();
  const siblings = rows.filter(row => config(row).categoryId === categoryId);
  let categoryName = typeof input.categoryName === 'string' ? input.categoryName.trim() : '';
  let importers = input.importers;
  if (!item && input.categoryId) {
    const source = siblings.find(row => row.id === input.categoryItemId);
    if (!source || source.revision !== input.categoryRevision) reject('changed');
    ({ categoryName, importers } = config(source));
  }
  if (!categoryName || [...categoryName].length > 60 || /[\x00-\x1f]/.test(categoryName)) reject('invalidCategory');
  if (rows.some(row => {
    const other = config(row);
    return other.categoryId && other.categoryId !== categoryId && other.categoryName.toLowerCase() === categoryName.toLowerCase();
  })) reject('duplicateCategory');
  if (!Array.isArray(importers) || !importers.length || importers.length > eligibleMembers.length + admins.length) reject('invalidImporter');
  const candidates = new Set(eligibleMembers.map(row => 'assignment:' + row.id).concat(admins.map(row => 'admin:' + row.id)));
  importers = importers.map(row => {
    if (typeof row?.kind !== 'string' || typeof row.id !== 'string' || !candidates.delete(row.kind + ':' + row.id)) reject('invalidImporter');
    return { kind: row.kind, id: row.id };
  });
  const templateId = input.templateId || before.templateId;
  if (!templateId && (!item || before.templateId)) reject('invalidTemplate');
  let reset = false;
  if (input.templateId) {
    if (typeof templateId !== 'string' || templateId.length > 64) reject('invalidTemplate');
    const sources = await linked(connection, orgId, [before.templateId, templateId], true);
    const selected = sources.get(templateId);
    const available = (await choices(connection, reference)).find(row => row.id === templateId);
    if (!available) reject('invalidTemplate');
    if (selected.signature !== input.templateSignature || available.signature !== selected.signature) reject('changed');
    reset = Boolean(item && sources.get(before.templateId)?.signature !== selected.signature);
  }
  const data = { categoryId, categoryName, importers, templateId: templateId || '' };
  if (item && before.categoryId && (categoryName !== before.categoryName ||
    JSON.stringify(importers.map(p => [p.kind, p.id])) !== JSON.stringify(before.importers.map(p => [p.kind, p.id])))) {
    for (const sibling of siblings) {
      if (sibling.id === item.id) continue;
      await connection.query(
        `UPDATE score_objective_items SET entry_config=?,importer_kind=?,importer_id=?,revision=revision+1
         WHERE org_id=? AND activity_id=? AND id=?`,
        [JSON.stringify({ ...config(sibling), categoryName, importers }), importers[0].kind, importers[0].id,
          orgId, activityId, sibling.id]);
    }
  }
  return { data, importers, reset };
}

module.exports = { config, people, linked, choices, prepare, reject };
