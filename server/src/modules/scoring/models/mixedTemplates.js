'use strict';

const { generateId } = require('../../../utils/helpers');
const objective = require('./objectiveRule');
const extension = require('./activityExtension');
const labels = require('../../../locales/zh-CN/scoringExtension');
const { matchesScorer, matchesTarget } = require('../services/scoreExpectations');

function participant(row) {
  // 规则匹配读取 identityId，活动可见性读取 identityCategoryId。两处必须来自同一岗位。
  const identityId = row.identity_id || row.identityId || row.identityCategoryId;
  return { id: row.id, assignmentId: row.id, personId: row.person_id || row.personId,
    identityId, identityCategoryId: identityId, departmentId: row.department_id || row.departmentId,
    workGroupId: row.work_group_id || row.workGroupId, assignmentNature: row.assignment_kind || row.assignmentNature,
    natureId: row.assignment_kind || row.assignmentNature };
}

// 同组录入人共享同一项，个人读写仍然按本人所在部门、职能组和自评限制缩小范围。
function resolve(item, activity, members, targets, actor) {
  const { scorer, clause } = objective.config(item);
  const eligible = members.map(participant).filter(row =>
    (!actor || (!actor.adminGrantId && row.id === actor.assignment?.id))
    && matchesScorer(scorer, row) && extension.visible(activity, { active: true, assignment: row }));
  const ids = new Set();
  for (const row of targets) {
    if (row.isAvailable === false) continue;
    const target = activity.target_kind === 'object' ? row : participant(row);
    if (eligible.some(person => (activity.target_kind === 'object' || scorer.allowSelfAssessment ||
      person.personId !== target.personId) && matchesTarget(clause, person, target))) ids.add(row.id);
  }
  return { ids, assigned: eligible.length > 0 };
}

async function configs(connection, orgId, ids) {
  if (!ids.length) return [];
  const [rows] = await connection.query(
    'SELECT entry_config,weight FROM score_objective_items WHERE org_id=? AND rule_id IN (?)', [orgId, ids]);
  return rows.map(row => {
    const c = objective.config(row);
    return { clause_id: c.clauseId, template_id: c.templateId, sort_order: c.sortOrder,
      mode: 'objective', weight: row.weight };
  });
}

async function linkedRules(connection, orgId, activityId) {
  const [rows] = await connection.query(
    'SELECT rule_id FROM score_objective_items WHERE org_id=? AND activity_id=? AND rule_id IS NOT NULL FOR UPDATE',
    [orgId, activityId]);
  return rows.map(row => row.rule_id);
}

async function lock(connection, orgId, ruleId) {
  if (!ruleId) return [];
  const [rows] = await connection.query(
    'SELECT * FROM score_objective_items WHERE org_id=? AND rule_id=? ORDER BY id FOR UPDATE', [orgId, ruleId]);
  return rows;
}

async function records(connection, orgId, items) {
  if (!items.length) return [];
  const byId = new Map(items.map(row => [row.id, row]));
  const [rows] = await connection.query(
    'SELECT item_id,target_id,imported_by FROM score_objective_values WHERE org_id=? AND item_id IN (?) ORDER BY item_id,target_id FOR UPDATE',
    [orgId, [...byId.keys()]]);
  return rows.map(row => ({ id: JSON.stringify([row.item_id, row.target_id]), rule_id: byId.get(row.item_id).rule_id,
    scorer_subject_key: row.imported_by, target_subject_key: row.target_id,
    revision_number: byId.get(row.item_id).revision }));
}

function sorted(values) {
  return values ? [...values].sort() : null;
}

function describe(input, clause, config) {
  const scorer = { ...(input.scorerSelection === 'criteria' ? { scorerCriteria: input.scorerCriteria } : {}),
    scorerSelection: input.scorerSelection, scorerAssignmentIds: sorted(input.scorerAssignmentIds),
    scorerDepartmentId: input.scorerDepartmentId, scorerIdentityId: input.scorerIdentityId,
    natureIds: sorted(input.natureIds), allowSelfAssessment: input.allowSelfAssessment };
  const target = { ...require('../utils/participantScope').targetFields(clause), scopeType: clause.scopeType, targetIdentityId: clause.targetIdentityId,
    natureIds: sorted(clause.natureIds), objectIds: sorted(clause.objectIds), groupNames: sorted(clause.groupNames) };
  return { scorer, clause: target, templateId: config.templateId, sortOrder: config.sortOrder,
    categoryName: input.scorerSelection === 'assignments' ? labels.scorerByAssignments
      : input.scorerSelection === 'criteria' ? input.scorerLabel || labels.participantScope.all
        : [input.scorerDepartmentName, input.scorerIdentityName].filter(Boolean).join(' / ') };
}

function key(data) {
  const c = data.clause;
  return JSON.stringify([data.templateId, c.scopeType, c.targetIdentityId, c.natureIds, c.objectIds, c.groupNames,
    c.scopeType === 'criteria' ? require('../utils/participantScope').normalize(c.targetCriteria, true) : null, c.targetAssignmentIds]);
}

async function prepare(connection, orgId, ruleId, input, reject) {
  const old = await lock(connection, orgId, ruleId);
  const pending = [];
  const keep = new Map(old.map(row => [key(objective.config(row)), row]));
  for (const clause of input.clauses) {
    for (const [index, config] of clause.templateConfigs.entries()) {
      if (config.mode !== 'objective') continue;
      const data = describe(input, clause, config);
      data.sortOrder = index + 1;
      const previous = keep.get(key(data));
      keep.delete(key(data));
      pending.push({ clause, config, data, previous });
    }
  }
  if (!pending.length && !old.length) return;
  if (old.some(row => row.activity_id !== input.activityId)) reject('changed');
  if (old.length && input.missingMode) reject('modeMissing');
  const [published] = await connection.query(
    'SELECT id FROM result_publications WHERE org_id=? AND activity_id=? AND is_published=1 LIMIT 1 FOR UPDATE',
    [orgId, input.activityId]);
  if (published.length) reject('locked');
  const sources = await objective.linked(connection, orgId, pending.map(row => row.config.templateId), true);
  // 成绩读取保留规则保存时的名称，不能再查当前题库。
  for (const row of pending) row.data.templateName = sources.get(row.config.templateId).name;
  const removed = [...keep.values()];
  const affected = await records(connection, orgId, removed);
  return { pending, removed, affected };
}

async function remove(connection, orgId, rows) {
  if (rows.length) await connection.query(
    'DELETE FROM score_objective_items WHERE org_id=? AND id IN (?) AND rule_id IS NOT NULL',
    [orgId, rows.map(row => row.id)]);
}

async function persist(connection, orgId, input, ruleId, clauseIds) {
  const plan = input.mixedPlan;
  if (!plan) return;
  await remove(connection, orgId, plan.removed);
  for (const { clause, config, data, previous } of plan.pending) {
    const id = previous?.id || generateId();
    const payload = JSON.stringify({ ...data, clauseId: clauseIds[input.clauses.indexOf(clause)] });
    const ids = JSON.stringify(data.clause.objectIds || []);
    if (previous) {
      await connection.query(
        'UPDATE score_objective_items SET weight=?,target_ids=?,entry_config=?,revision=revision+1 WHERE org_id=? AND rule_id=? AND activity_id=? AND id=?',
        [config.weight, ids, payload, orgId, ruleId, input.activityId, id]);
    } else {
      // 内部唯一名不向客户端展示，模板名称和类别名分别从模板及配置读取。
      await connection.query(
        `INSERT INTO score_objective_items (org_id,activity_id,rule_id,id,name,weight,importer_kind,importer_id,scope_type,target_ids,entry_config)
          VALUES (?,?,?,?,?,?,'rule',?,'selected',?,?)`,
        [orgId, input.activityId, ruleId, id, id.slice(0, 48), config.weight, ruleId, ids, payload]);
    }
  }
}

module.exports = { configs, linkedRules, lock, records, resolve, prepare, persist, remove };
