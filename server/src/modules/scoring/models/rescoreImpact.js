'use strict';

const { safeString } = require('../../../utils/helpers');
const scoreAudit = require('./scoreAuditHistory');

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
    await scoreAudit.invalidate(connection, orgId, batch);
    const [result] = await connection.query(
      `DELETE FROM score_records WHERE org_id = ? AND id IN (${batch.map(() => '?').join(',')})`,
      [orgId, ...batch]
    );
    if (result.affectedRows !== batch.length) throw Object.assign(new Error(), { code: 'rescore_record_count_changed' });
  }
  return ids.length;
}

// 调用者已锁住模板。在改题确认和正式保存时都重新读取受影响的规则及最新录入版本。
async function lockEntries(connection, orgId, templateId) {
  const [items] = await connection.query(
    `SELECT i.id,i.revision,i.activity_id,i.rule_id,a.target_kind FROM score_objective_items i
       JOIN score_activities a ON a.org_id=i.org_id AND a.id=i.activity_id
      WHERE i.org_id=? AND JSON_UNQUOTE(JSON_EXTRACT(i.entry_config,'$.templateId'))=?
      ORDER BY i.id FOR UPDATE`, [orgId, templateId]);
  if (!items.length) return { items, records: [] };
  const [published] = await connection.query(
    'SELECT id FROM result_publications WHERE org_id=? AND activity_id IN (?) AND is_published=1 LIMIT 1 FOR UPDATE',
    [orgId, [...new Set(items.map(item => item.activity_id))]]);
  if (published.length) throw Object.assign(new Error(), { code: 'objective_template_locked' });
  return { items, records: await lockEntryRecords(connection, orgId, items) };
}

// 规则编辑和模板改题按相同的自然人和被评岗位（或对象）合并，确认仍逐项核对录入版本。
async function lockEntryRecords(connection, orgId, items) {
  if (!items.length) return [];
  const [values] = await connection.query(
    `SELECT v.item_id,v.target_id,v.imported_by,a.person_id FROM score_objective_values v
       LEFT JOIN accounts a ON a.id=v.imported_by
      WHERE v.org_id=? AND v.activity_id IN (?) AND v.item_id IN (?) ORDER BY v.item_id,v.target_id FOR UPDATE`,
    [orgId, [...new Set(items.map(item => item.activity_id))], items.map(item => item.id)]);
  const byId = new Map(items.map(item => [item.id, item]));
  return values.map(value => {
    const item = byId.get(value.item_id);
    return { id: JSON.stringify(['objective', item.id, value.target_id]), rule_id: item.rule_id || item.id,
      scorer_person_id: value.person_id, scorer_subject_key: 'account:' + value.imported_by,
      target_subject_key: (item.target_kind === 'object' ? 'object:' : 'assignment:') + value.target_id,
      revision_number: item.revision };
  });
}

async function resetEntries(connection, orgId, templateId, count) {
  const captured = await scoreAudit.captureObjectives(connection, orgId, { templateId });
  if (captured !== count) throw Object.assign(new Error(), { code: 'rescore_record_count_changed' });
  const [result] = await connection.query(
    `DELETE v FROM score_objective_values v JOIN score_objective_items i
       ON i.org_id=v.org_id AND i.activity_id=v.activity_id AND i.id=v.item_id
      WHERE i.org_id=? AND JSON_UNQUOTE(JSON_EXTRACT(i.entry_config,'$.templateId'))=?`, [orgId, templateId]);
  if (result.affectedRows !== count) throw Object.assign(new Error(), { code: 'rescore_record_count_changed' });
  await connection.query(
    `UPDATE score_objective_items SET revision=revision+1
      WHERE org_id=? AND JSON_UNQUOTE(JSON_EXTRACT(entry_config,'$.templateId'))=?`, [orgId, templateId]);
}

async function referencesTemplate(connection, orgId, templateId) {
  const [rows] = await connection.query(
    `SELECT id FROM score_objective_items WHERE org_id=? AND JSON_UNQUOTE(JSON_EXTRACT(entry_config,'$.templateId'))=? LIMIT 1 FOR SHARE`,
    [orgId, templateId]);
  return rows.length > 0;
}

module.exports = { lockRuleBasis, lockTemplateRecords, lockRuleRecords, deleteRecords, lockEntries, lockEntryRecords, resetEntries, referencesTemplate };
