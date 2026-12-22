'use strict';

const crypto = require('crypto');
const pool = require('../../../config/db');
const { generateId } = require('../../../utils/helpers');

const ACTIVITY_TOTAL_SCOPE = 'scorer_activity_total';

function buildPolicyKey(activityId) {
  return crypto.createHash('sha256')
    .update('a:' + String(activityId || '') + ':' + ACTIVITY_TOTAL_SCOPE)
    .digest('hex');
}

function normalizeRow(row) {
  if (!row) return null;
  return {
    id: String(row.id || ''),
    activityId: String(row.activity_id || ''),
    scopeType: String(row.scope_type || ''),
    maxPercent: Number(row.max_percent),
    policyKey: String(row.policy_key || '')
  };
}

async function getByActivity(orgId, activityId, { connection = pool } = {}) {
  if (!orgId || !activityId) return null;
  const [rows] = await connection.query(
    `SELECT id, activity_id, scope_type, max_percent, policy_key
       FROM score_activity_unknown_ratio_policies
      WHERE org_id = ? AND activity_id = ? AND scope_type = ?
      LIMIT 1`,
    [orgId, activityId, ACTIVITY_TOTAL_SCOPE]
  );
  return normalizeRow(rows[0]);
}

async function replaceForActivity(connection, orgId, activityId, maxPercent) {
  if (maxPercent === null || maxPercent === undefined || maxPercent === '') {
    await connection.query(
      `DELETE FROM score_activity_unknown_ratio_policies
        WHERE org_id = ? AND activity_id = ? AND scope_type = ?`,
      [orgId, activityId, ACTIVITY_TOTAL_SCOPE]
    );
    return null;
  }
  const [rows] = await connection.query(
    `SELECT id FROM score_activity_unknown_ratio_policies
      WHERE org_id = ? AND activity_id = ? AND scope_type = ?
      FOR UPDATE`,
    [orgId, activityId, ACTIVITY_TOTAL_SCOPE]
  );
  if (rows[0]) {
    await connection.query(
      `UPDATE score_activity_unknown_ratio_policies
          SET max_percent = ?, policy_key = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ? AND org_id = ?`,
      [maxPercent, buildPolicyKey(activityId), rows[0].id, orgId]
    );
    return {
      id: rows[0].id,
      activityId,
      scopeType: ACTIVITY_TOTAL_SCOPE,
      maxPercent: Number(maxPercent),
      policyKey: buildPolicyKey(activityId)
    };
  }
  const id = generateId();
  const policyKey = buildPolicyKey(activityId);
  await connection.query(
    `INSERT INTO score_activity_unknown_ratio_policies
       (id, policy_key, activity_id, scope_type, max_percent, org_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, policyKey, activityId, ACTIVITY_TOTAL_SCOPE, maxPercent, orgId]
  );
  return {
    id,
    activityId,
    scopeType: ACTIVITY_TOTAL_SCOPE,
    maxPercent: Number(maxPercent),
    policyKey
  };
}

module.exports = {
  ACTIVITY_TOTAL_SCOPE,
  buildPolicyKey,
  getByActivity,
  replaceForActivity
};
