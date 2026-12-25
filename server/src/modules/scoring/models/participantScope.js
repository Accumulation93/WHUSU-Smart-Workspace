'use strict';

const scope = require('../utils/participantScope');
const policy = require('../../../core/models/identityNatureRule');
const participants = require('../services/participants');
const labels = require('../../../locales/zh-CN/scoringExtension').participantScope;

async function validate(connection, orgId, input, reject) {
  const clauses = input.clauses;
  const ranges = clauses.filter(c => c.scopeType === 'criteria').map(c => c.targetCriteria);
  if (input.scorerSelection === 'criteria') ranges.push(input.scorerCriteria);
  const selected = clauses.flatMap(c => c.targetAssignmentIds || []);
  if (!ranges.length && !selected.length) return;
  const collect = key => [...new Set(ranges.flatMap(r => Array.isArray(r[key]) ? r[key] : []))];
  const departments = collect('departmentIds');
  const groups = collect('workGroupIds');
  const identities = collect('identityIds');
  const check = async (sql, keys) => {
    if (!keys.length) return [];
    const [rows] = await connection.query(sql, [orgId, keys]);
    const valid = new Set(rows.map(row => row.id));
    if (keys.some(id => !valid.has(id))) reject('invalid_params', labels.unavailable);
    return rows;
  };
  const departmentRows = await check('SELECT id,name FROM departments WHERE org_id=? AND id IN (?) FOR SHARE', departments);
  const identityRows = await check('SELECT id,name FROM identities WHERE org_id=? AND id IN (?) FOR SHARE', identities);
  const groupRows = await check('SELECT id,name,department_id FROM work_groups WHERE org_id=? AND id IN (?) FOR SHARE', groups);
  const natureRows = await check('SELECT id,name FROM assignment_natures WHERE org_id=? AND id IN (?) FOR SHARE', collect('natureIds'));
  const byId = new Map(groupRows.map(row => [row.id, row.department_id]));
  for (const r of ranges) {
    if (Array.isArray(r.departmentIds) && Array.isArray(r.workGroupIds)
      && r.workGroupIds.some(id => !r.departmentIds.includes(byId.get(id)))) reject('invalid_params', labels.groupMismatch);
    if (Array.isArray(r.natureIds)) {
      await policy.validate(connection, orgId, r.natureIds, Array.isArray(r.identityIds) ? r.identityIds : []);
    }
  }
  const people = await participants.listParticipants(orgId, 'assignment', connection);
  const current = new Set(people.map(p => p.assignment_id));
  if (selected.some(id => !current.has(id))) reject('invalid_params', labels.unavailable);
  const scorers = people.filter(p => scope.matchesScorer(input, p));
  const signatures = new Set();
  for (const clause of clauses) {
    if (!['criteria','assignments'].includes(clause.scopeType)) continue;
    const key = JSON.stringify(scope.targetFields(clause));
    if (signatures.has(key)) reject('duplicate_clause', labels.overlap);
    signatures.add(key);
  }
  const title = input.scorerCriteria && labels.summary([
    ['natureIds',natureRows], ['departmentIds',departmentRows], ['workGroupIds',groupRows], ['identityIds',identityRows]
  ].map(([key,rows]) => labels.values(rows.filter(row => input.scorerCriteria[key]?.includes(row.id)).map(row => row.name))).filter(Boolean));
  if (clauses.length < 2 || input.targetKind === 'object') return title;
  const seen = new Set();
  for (const scorer of scorers) {
    const key = JSON.stringify([scorer.department_id, scorer.identity_id, scorer.work_group_id, scorer.assignment_kind]);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const person of people) {
      let found = false;
      for (const clause of clauses) {
        if (!scope.matchesTarget(clause, scorer, person)) continue;
        if (found) reject('duplicate_clause', labels.overlap);
        found = true;
      }
    }
  }
  return title;
}

async function saveRule(connection, orgId, id, input) {
  const criteria = scope.scorerFields(input).scorerCriteria;
  await connection.query(
    'UPDATE rate_target_rules SET scorer_selection=?,scorer_assignment_ids=?,scorer_criteria=? WHERE id=? AND org_id=?',
    [input.scorerSelection, JSON.stringify(input.scorerAssignmentIds), criteria ? JSON.stringify(criteria) : null, id, orgId]);
}

async function saveClause(connection, orgId, id, ruleId, clause) {
  const fields = scope.targetFields(clause);
  await connection.query(
    `INSERT INTO rate_rule_clauses (id, rule_id, scope_type, target_identity_id, require_all_complete, org_id,
       nature_ids, object_ids, group_names, target_criteria, target_assignment_ids)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, ruleId, clause.scopeType, clause.targetIdentityId || null, clause.requireAllComplete ? 1 : 0, orgId,
      clause.natureIds === null ? null : JSON.stringify(clause.natureIds), JSON.stringify(clause.objectIds || []),
      JSON.stringify(clause.groupNames || []), fields.targetCriteria ? JSON.stringify(fields.targetCriteria) : null,
      fields.targetAssignmentIds ? JSON.stringify(fields.targetAssignmentIds) : null]);
}

async function requireCompatible(connection, orgId, id, version, reject) {
  if (!id || version === 2) return;
  const [rows] = await connection.query(
    `SELECT r.id FROM rate_target_rules r LEFT JOIN rate_rule_clauses c ON c.rule_id=r.id AND c.org_id=r.org_id
      WHERE r.org_id=? AND r.id=? AND (r.scorer_selection='criteria' OR c.scope_type IN ('criteria','assignments'))
      LIMIT 1 FOR UPDATE`, [orgId, id]);
  if (rows.length) reject('invalid_params', labels.legacyClient);
}
module.exports = { validate, saveRule, saveClause, requireCompatible };
