'use strict';

const presentation = require('../services/objectPresentation');
const targets = require('./scoringTargets');
const { authorizationError } = require('../../../core/services/authorizationError');
const SCOPES = ['all_objects', 'object_groups', 'specific_objects'];

async function activity(connection, organizationId, publicationId) {
  const [rows] = await connection.query(`SELECT a.* FROM score_activities a JOIN result_publications p
    ON p.activity_id=a.id AND p.org_id=a.org_id WHERE p.id=? AND p.org_id=? FOR UPDATE`, [publicationId, organizationId]);
  return rows[0] || null;
}

async function validate(connection, organizationId, publicationId, clause) {
  const selected = await activity(connection, organizationId, publicationId);
  if (!selected || (selected.target_kind === 'object') !== SCOPES.includes(clause.scopeType)) throw authorizationError('invalid_params');
  if (selected.target_kind !== 'object') return {};
  const normalized = presentation.clause(clause);
  const objects = await targets.listTargets(organizationId, selected, connection);
  if (normalized.scopeType === 'specific_objects' && (!normalized.objectIds.length
    || normalized.objectIds.some(id => !objects.some(row => row.id === id)))) throw authorizationError('invalid_params');
  if (normalized.scopeType === 'object_groups' && (!normalized.groupNames.length
    || normalized.groupNames.some(group => !objects.some(row => row.groupName === group)))) throw authorizationError('invalid_params');
  return { objectIds: [...new Set(normalized.objectIds)].sort(), groupNames: [...new Set(normalized.groupNames)].sort() };
}

async function persist(connection, orgId, kind, ruleId, clauses) {
  const table = kind === 'view' ? 'pub_view_rule_clauses' : 'pub_merit_rule_clauses';
  for (let i = 0; i < clauses.length; i++) {
    const clause = clauses[i];
    await connection.query(`UPDATE ${table} SET object_ids=?,group_names=? WHERE org_id=? AND rule_id=? AND sort_order=?`,
      [JSON.stringify(clause.objectIds || []), JSON.stringify(clause.groupNames || []), orgId, ruleId, i + 1]);
  }
}

async function lockTargets(connection, orgId, publicationId, rows) {
  const objectRows = rows.filter(targets.isObject);
  if (!objectRows.length) return;
  const [publications] = await connection.query('SELECT activity_id FROM result_publications WHERE org_id=? AND id=? FOR UPDATE', [orgId, publicationId]);
  const selected = await activity(connection, orgId, publicationId);
  const available = await targets.listTargets(orgId, selected, connection);
  for (const row of objectRows) {
    if (!available.some(candidate => candidate.id === (row.objectId || row.id) && candidate.isAvailable !== false)) throw authorizationError('invalid_params');
    const [current] = await connection.query('SELECT id FROM score_activity_objects WHERE org_id=? AND activity_id=? AND id=? FOR UPDATE',
      [orgId, publications[0]?.activity_id, row.objectId || row.id]);
    if (!current.length) throw authorizationError('invalid_params');
  }
}
module.exports = { SCOPES, activity, validate, persist, lockTargets };
