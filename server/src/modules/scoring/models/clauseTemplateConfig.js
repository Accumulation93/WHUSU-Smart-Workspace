const pool = require('../../../config/db');
const { getCurrentOrgId } = require('../../../utils/orgContext');

async function getByClauseId(clauseId) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM clause_template_configs WHERE clause_id = ? AND org_id = ? ORDER BY sort_order',
    [clauseId, orgId]
  );
  return rows;
}

async function getByClauseIds(clauseIds, connection = pool, organizationId) {
  if (!clauseIds.length) return [];
  const orgId = organizationId || await getCurrentOrgId();
  const placeholders = clauseIds.map(() => '?').join(',');
  const [rows] = await connection.query(
    `SELECT * FROM clause_template_configs WHERE clause_id IN (${placeholders}) AND org_id = ? ORDER BY clause_id, sort_order${connection === pool ? '' : ' FOR SHARE'}`,
    [...clauseIds, orgId]
  );
  return rows;
}

async function getActiveWeightMapByActivity(activityId, orgId, connection = pool, includeObjectives = true, { weightsOnly = false } = {}) {
  if (!activityId || !orgId) return new Map();
  // 单张答卷已按提交时的范围核验，只需现行权重。汇总和计分仍需完整的应评计划。
  const planColumns = weightsOnly ? '' : `rule_row.scorer_department_id,
            rule_row.scorer_identity_id, rule_row.scorer_selection,
            rule_row.scorer_assignment_ids, rule_row.scorer_criteria, rule_row.nature_ids AS rule_nature_ids,
            rule_row.allow_self_assessment,
            clause_row.id AS clause_id, clause_row.scope_type,
            clause_row.target_identity_id, clause_row.nature_ids AS clause_nature_ids,
            clause_row.target_criteria, clause_row.target_assignment_ids, clause_row.object_ids, clause_row.group_names,`;
  const [rows] = await connection.query(
    `SELECT rule_row.id AS rule_id, ${planColumns}
            config_row.template_id, config_row.weight
       FROM rate_target_rules rule_row
       JOIN rate_rule_clauses clause_row
         ON clause_row.rule_id = rule_row.id AND clause_row.org_id = rule_row.org_id
       JOIN clause_template_configs config_row
         ON config_row.clause_id = clause_row.id AND config_row.org_id = clause_row.org_id
      WHERE rule_row.activity_id = ? AND rule_row.org_id = ? AND rule_row.is_active = 1`,
    [activityId, orgId]
  );
  const weights = new Map();
  rows.forEach(row => {
    weights.set(
      String(row.rule_id || '') + '::' + String(row.template_id || ''),
      Number(row.weight)
    );
  });
  if (weightsOnly) return weights;
  // Map 本身只供计分使用；附带的完整规则范围用于判断一份最终成绩是否缺少评价部分。
  // 旧调用方和旧测试只读取 Map，不会受到额外字段影响。
  Object.defineProperty(weights, 'planRows', {
    value: rows.map(row => ({
      ...require('../utils/participantScope').scorerFields({ ...row, nature_ids: row.rule_nature_ids }),
      ...require('../utils/participantScope').targetFields({ ...row, nature_ids: row.clause_nature_ids }),
      ruleId: String(row.rule_id || ''),
      scorerDepartmentId: String(row.scorer_department_id || ''),
      scorerIdentityId: String(row.scorer_identity_id || ''),
      scorerSelection: String(row.scorer_selection || 'conditions'),
      scorerAssignmentIds: row.scorer_assignment_ids == null ? null : row.scorer_assignment_ids,
      scorerNatureIds: row.rule_nature_ids == null ? null : row.rule_nature_ids,
      allowSelfAssessment: Number(row.allow_self_assessment) !== 0,
      clauseId: String(row.clause_id || ''),
      scopeType: String(row.scope_type || ''),
      targetIdentityId: String(row.target_identity_id || ''),
      clauseNatureIds: row.clause_nature_ids == null ? null : row.clause_nature_ids,
      objectIds: row.object_ids == null ? null : row.object_ids,
      groupNames: row.group_names == null ? null : row.group_names,
      templateId: String(row.template_id || ''),
      weight: Number(row.weight)
    })).filter(row => row.ruleId && row.templateId && row.scopeType),
    enumerable: false
  });
  Object.defineProperty(weights, 'objectiveItems', {
    value: includeObjectives ? await require('./objectiveScorePlan').load(connection, orgId, activityId) : [], enumerable: false
  });
  return weights;
}

async function create(id, clauseId, sortOrder, templateId, weight, calculationMethod, trimHighCount, trimLowCount) {
  const orgId = await getCurrentOrgId();
  await pool.query(
    `INSERT INTO clause_template_configs (id, clause_id, sort_order, template_id, weight, calculation_method, trim_high_count, trim_low_count, org_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, clauseId, sortOrder, templateId, weight != null ? weight : 1,
     calculationMethod || 'weighted_average', trimHighCount || 0, trimLowCount || 0, orgId]
  );
}

async function removeByClauseId(clauseId) {
  const orgId = await getCurrentOrgId();
  await pool.query('DELETE FROM clause_template_configs WHERE clause_id = ? AND org_id = ?', [clauseId, orgId]);
}

module.exports = {
  getByClauseId,
  getByClauseIds,
  getActiveWeightMapByActivity,
  create,
  removeByClauseId
};
