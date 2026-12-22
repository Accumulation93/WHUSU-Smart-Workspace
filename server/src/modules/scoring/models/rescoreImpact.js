'use strict';

const { safeString } = require('../../../utils/helpers');

async function lockRuleBasis(connection, orgId, ruleId) {
  const [[rule], [clauses], [configs], [policies]] = await Promise.all([
    connection.query(
      'SELECT * FROM rate_target_rules WHERE id = ? AND org_id = ? FOR UPDATE',
      [ruleId, orgId]
    ),
    connection.query(
      'SELECT * FROM rate_rule_clauses WHERE rule_id = ? AND org_id = ? FOR UPDATE',
      [ruleId, orgId]
    ),
    connection.query(
      `SELECT config.* FROM clause_template_configs config
         JOIN rate_rule_clauses clause
           ON clause.id = config.clause_id AND clause.org_id = config.org_id
        WHERE clause.rule_id = ? AND clause.org_id = ?
        FOR UPDATE`,
      [ruleId, orgId]
    ),
    connection.query(
      `SELECT clause_id, scope_type, template_ids_json, max_percent
         FROM score_unknown_ratio_policies
        WHERE rule_id = ? AND org_id = ? FOR UPDATE`,
      [ruleId, orgId]
    )
  ]);
  return { rule, clauses, configs, policies };
}

async function lockTemplateRecords(connection, orgId, templateId) {
  const [ruleRows] = await connection.query(
    `SELECT DISTINCT clause.rule_id
       FROM rate_rule_clauses clause
       JOIN clause_template_configs config
         ON config.clause_id = clause.id AND config.org_id = clause.org_id
      WHERE clause.org_id = ? AND config.template_id = ? FOR SHARE`,
    [orgId, templateId]
  );
  const ruleIds = ruleRows.map(row => safeString(row.rule_id)).filter(Boolean);
  if (!ruleIds.length) return [];
  const [rows] = await connection.query(
    `SELECT id, rule_id, scorer_subject_key, target_subject_key, scorer_person_id, revision_number, calculation_context_snapshot
       FROM score_records
      WHERE org_id = ? AND rule_id IN (${ruleIds.map(() => '?').join(',')})
      ORDER BY id
      FOR UPDATE`,
    [orgId, ...ruleIds]
  );
  return rows;
}

async function lockRuleRecords(connection, orgId, ruleId) {
  const [rows] = await connection.query(
    `SELECT id, rule_id, scorer_subject_key, target_subject_key, scorer_person_id, revision_number
       FROM score_records
      WHERE org_id = ? AND rule_id = ?
      ORDER BY id FOR UPDATE`,
    [orgId, ruleId]
  );
  return rows;
}

async function deleteRecords(connection, orgId, recordIds) {
  const ids = (Array.isArray(recordIds) ? recordIds : []).map(safeString).filter(Boolean);
  for (let offset = 0; offset < ids.length; offset += 500) {
    const batch = ids.slice(offset, offset + 500);
    const [result] = await connection.query(
      `DELETE FROM score_records WHERE org_id = ? AND id IN (${batch.map(() => '?').join(',')})`,
      [orgId, ...batch]
    );
    if (result.affectedRows !== batch.length) throw Object.assign(new Error(), { code: 'rescore_record_count_changed' });
  }
  return ids.length;
}

module.exports = { lockRuleBasis, lockTemplateRecords, lockRuleRecords, deleteRecords };
