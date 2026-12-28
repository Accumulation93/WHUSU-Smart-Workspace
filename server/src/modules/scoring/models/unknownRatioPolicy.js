'use strict';

const crypto = require('crypto');
const pool = require('../../../config/db');
const { generateId } = require('../../../utils/helpers');

const VALID_SCOPES = new Set(['clause_all', 'clause_templates', 'scorer_total']);

function uniqueTextList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(item => String(item || '').trim()).filter(Boolean))].sort();
}

function buildPolicyKey(ruleId, clauseId, scopeType, templateIds) {
  const target = scopeType === 'scorer_total' ? 'r:' + String(ruleId) : 'c:' + String(clauseId);
  return crypto.createHash('sha256')
    .update(target + ':' + scopeType + ':' + uniqueTextList(templateIds).join('|'))
    .digest('hex');
}

function normalizeRow(row) {
  let templateIds = [];
  try {
    const parsed = typeof row.template_ids_json === 'string'
      ? JSON.parse(row.template_ids_json) : row.template_ids_json;
    templateIds = uniqueTextList(parsed);
  } catch (_) {
    templateIds = [];
  }
  return {
    id: String(row.id || ''),
    ruleId: String(row.rule_id || ''),
    clauseId: String(row.clause_id || ''),
    scopeType: String(row.scope_type || ''),
    templateIds,
    maxPercent: Number(row.max_percent),
    policyKey: String(row.policy_key || '')
  };
}

async function getByRuleIds(ruleIds, orgId, connection = pool, lock = false) {
  if (!Array.isArray(ruleIds) || !ruleIds.length) return [];
  const [rows] = await connection.query(
    `SELECT id, rule_id, clause_id, scope_type, template_ids_json, max_percent, policy_key
       FROM score_unknown_ratio_policies
      WHERE org_id = ? AND rule_id IN (${ruleIds.map(() => '?').join(',')})
      ORDER BY rule_id, CASE WHEN clause_id IS NULL THEN 0 ELSE 1 END, clause_id, id${lock ? ' FOR SHARE' : ''}`,
    [orgId, ...ruleIds]
  );
  return rows.map(normalizeRow);
}

async function removeByRuleId(connection, ruleId, orgId) {
  await connection.query(
    'DELETE FROM score_unknown_ratio_policies WHERE rule_id = ? AND org_id = ?',
    [ruleId, orgId]
  );
}

async function replaceForRule(connection, orgId, ruleId, policies) {
  await removeByRuleId(connection, ruleId, orgId);
  for (const policy of policies || []) {
    if (!VALID_SCOPES.has(policy.scopeType)) continue;
    const templateIds = uniqueTextList(policy.templateIds);
    const policyId = policy.id || generateId();
    await connection.query(
      `INSERT INTO score_unknown_ratio_policies
         (id, policy_key, rule_id, clause_id, scope_type, template_ids_json, max_percent, org_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        policyId,
        buildPolicyKey(ruleId, policy.clauseId, policy.scopeType, templateIds),
        ruleId,
        policy.clauseId || null,
        policy.scopeType,
        JSON.stringify(templateIds),
        policy.maxPercent,
        orgId
      ]
    );
  }
}

module.exports = {
  VALID_SCOPES,
  buildPolicyKey,
  uniqueTextList,
  getByRuleIds,
  removeByRuleId,
  replaceForRule
};
