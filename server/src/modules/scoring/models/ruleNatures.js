'use strict';

const policy = require('../../../core/services/natureRulePolicy');
const associations = require('../../../core/models/identityNatureRule');

async function prepare(connection, orgId, source, clauses) {
  const [existing] = await connection.query(
    `SELECT id, nature_ids FROM rate_target_rules WHERE org_id = ?
      AND ((? <> '' AND id = ?) OR (? = '' AND activity_id = ? AND scorer_key = ?)) FOR UPDATE`,
    [orgId, source.id || '', source.id || '', source.id || '', source.activityId,
      source.scorerKey || source.scorerDepartmentId + '::' + source.scorerIdentityId]
  );
  const previous = existing[0];
  const natureIds = source.scorerSelection === 'criteria' ? null : await associations.validate(connection, orgId,
    source.natureIds == null && previous && (!source.explicit || source.natureIds === undefined) ? previous.nature_ids : source.natureIds,
    [source.scorerIdentityId]);
  if (previous && !source.explicit) {
    const [oldClauses] = await connection.query(
      'SELECT scope_type, target_identity_id, nature_ids FROM rate_rule_clauses WHERE rule_id = ? AND org_id = ? FOR UPDATE',
      [previous.id, orgId]
    );
    policy.preserveMissing(clauses.filter(c => !['criteria','assignments'].includes(c.scopeType)), oldClauses.map(item => ({ scopeType: item.scope_type,
      targetIdentityId: item.target_identity_id || '', natureIds: policy.normalize(item.nature_ids) })),
    item => item.scopeType + '::' + (item.targetIdentityId || ''));
  }
  for (const clause of clauses) {
    clause.natureIds = await associations.validate(connection, orgId, clause.natureIds,
      clause.targetIdentityId ? [clause.targetIdentityId] : []);
  }
  return natureIds;
}

async function persist(connection, orgId, ruleId, natureIds) {
  await connection.query('UPDATE rate_target_rules SET nature_ids = ? WHERE id = ? AND org_id = ?',
    [natureIds === null ? null : JSON.stringify(natureIds), ruleId, orgId]);
}

async function configuredRuleIds(connection, orgId, ids) {
  if (!ids.length) return new Set();
  const [rows] = await connection.query(
    'SELECT rule_id FROM rate_rule_clauses WHERE org_id = ? AND rule_id IN (?) FOR UPDATE', [orgId, ids]);
  return new Set(rows.map(row => row.rule_id));
}

// 只校验实际出现的身份与性质组合，避免按部门反复查同一个身份。
async function validateGenerated(connection, orgId, categories) {
  if (!categories.length) return;
  const identities = [...new Set(categories.map(item => item.identId))];
  const [links] = await connection.query(
    `SELECT l.identity_id, l.nature_id FROM identity_nature_links l
       JOIN assignment_natures n ON n.org_id = l.org_id AND n.id = l.nature_id
      WHERE l.org_id = ? AND l.identity_id IN (?) FOR SHARE`, [orgId, identities]);
  const allowed = new Set(links.map(link => link.identity_id + '::' + link.nature_id));
  for (const category of categories) {
    category.natureIds = policy.normalize(category.natureIds);
    if (!category.natureIds || category.natureIds.some(id => !allowed.has(category.identId + '::' + id))) {
      throw Object.assign(new Error('identity_nature_mismatch'), { code: 'identity_nature_mismatch' });
    }
  }
}

async function writeGenerated(connection, orgId, activityId, category, now) {
  const json = JSON.stringify(category.natureIds);
  if (category.existingId) {
    await connection.query(
      `UPDATE rate_target_rules SET nature_ids = ?, updated_at = ?,
        scorer_criteria = JSON_OBJECT('departmentIds',JSON_ARRAY(scorer_department_id),
          'workGroupIds',NULL,'identityIds',JSON_ARRAY(scorer_identity_id),'natureIds',nature_ids)
        WHERE id = ? AND org_id = ? AND activity_id = ? AND nature_ids IS NULL AND scorer_selection = 'conditions'`,
      [json, now, category.existingId, orgId, activityId]);
    return;
  }
  await connection.query(
    `INSERT INTO rate_target_rules
      (id, activity_id, scorer_department_id, scorer_identity_id, scorer_key,
       nature_ids, is_active, allow_self_assessment, org_id, created_at, updated_at, scorer_criteria)
     VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?)`,
    [category.id, activityId, category.deptId, category.identId, category.scorerKey, json, orgId, now, now,
      JSON.stringify({ departmentIds: [category.deptId], workGroupIds: null,
        identityIds: [category.identId], natureIds: category.natureIds })]);
}

module.exports = { prepare, persist, configuredRuleIds, validateGenerated, writeGenerated };
