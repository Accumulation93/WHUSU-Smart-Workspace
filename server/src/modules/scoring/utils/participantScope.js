'use strict';
const nature = require('./natureCondition');
const dimensions = ['departmentIds', 'workGroupIds', 'identityIds', 'natureIds'];
const read = value => typeof value === 'string' ? JSON.parse(value) : value;
const assignment = row => row.assignmentId || row.assignment_id || row.id;
function invalid() {
  throw Object.assign(new Error('invalid_scope'), { code: 'invalid_scope' });
}
function ids(value) {
  if (!Array.isArray(value) || !value.length || value.some(id =>
    typeof id !== 'string' || !id.trim() || id !== id.trim() || id.length > 64)) invalid();
  return [...new Set(value)].sort();
}
function normalize(value, allowSame = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== dimensions.length) invalid();
  const result = {};
  for (const key of dimensions) {
    if (!Object.hasOwn(value, key)) invalid();
    const v = value[key];
    result[key] = v === null || (allowSame && v === 'same') ? v : ids(v);
  }
  return result;
}
function fact(row, key) {
  if (!row) return '';
  if (key === 'departmentIds') return row.departmentId || row.department_id;
  if (key === 'identityIds') return row.identityId || row.identityCategoryId || row.identity_id;
  if (key === 'workGroupIds') return row.workGroupId || row.work_group_id;
  return row.assignmentNature || row.assignmentKind || row.assignment_kind || row.natureId;
}
function matchesCriteria(criteria, participant, scorer) {
  if (!criteria || !participant) return false;
  for (const key of dimensions) {
    const value = criteria[key];
    if (value === null) continue;
    const actual = fact(participant, key);
    if (!actual) return false;
    if (value === 'same') {
      if (actual !== fact(scorer, key)) return false;
      if (key === 'workGroupIds' && (!fact(scorer, 'departmentIds') ||
        fact(scorer, 'departmentIds') !== fact(participant, 'departmentIds'))) return false;
    } else if (!Array.isArray(value) || !value.includes(actual)) return false;
  }
  return true;
}
function scorerFields(row) {
  const mode = row.scorerSelection || row.scorer_selection || 'conditions';
  if (mode === 'criteria') return { scorerCriteria: normalize(read(row.scorerCriteria || row.scorer_criteria)) };
  if (mode !== 'conditions') return {};
  return { scorerCriteria: {
    departmentIds: [row.scorerDepartmentId || row.scorer_department_id],
    workGroupIds: null, identityIds: [row.scorerIdentityId || row.scorer_identity_id],
    natureIds: nature.normalize(row.natureIds ?? row.nature_ids)
  } };
}
function targetFields(row) {
  const type = row.scopeType || row.scope_type;
  if (type === 'criteria') return { targetCriteria: normalize(read(row.targetCriteria || row.target_criteria), true) };
  if (type === 'assignments') return { targetAssignmentIds: ids(read(row.targetAssignmentIds || row.target_assignment_ids)) };
  if (!['same_department_identity','same_department_all','same_work_group_identity','same_work_group_all','all_people','identity_only'].includes(type)) return {};
  const identityId = row.targetIdentityId || row.target_identity_id;
  return { targetCriteria: {
    departmentIds: type.startsWith('same_') ? 'same' : null,
    workGroupIds: type.startsWith('same_work_group_') ? 'same' : null,
    identityIds: type.endsWith('_identity') || type === 'identity_only' ? [identityId] : null,
    natureIds: nature.normalize(row.natureIds ?? row.nature_ids)
  } };
}
function matchesScorer(row, participant) {
  const mode = row.scorerSelection || row.scorer_selection || 'conditions';
  if (mode === 'assignments') return (read(row.scorerAssignmentIds || row.scorer_assignment_ids) || []).includes(assignment(participant));
  if (mode === 'criteria') return matchesCriteria(read(row.scorerCriteria || row.scorer_criteria), participant);
  return mode === 'conditions' && !!fact(participant, 'departmentIds') && !!fact(participant, 'identityIds')
    && fact(participant, 'departmentIds') === (row.scorerDepartmentId || row.scorer_department_id)
    && fact(participant, 'identityIds') === (row.scorerIdentityId || row.scorer_identity_id)
    && nature.matches(row.natureIds ?? row.nature_ids, participant);
}
function targetCriteria(row) {
  return (row.scopeType || row.scope_type) === 'criteria'
    ? read(row.targetCriteria || row.target_criteria) : targetFields(row).targetCriteria;
}

// 同组还要求同部门。应评计划与历史条件使用相同的关联维度。
function isRelative(criteria, key) {
  return criteria[key] === 'same' || (key === 'departmentIds' && criteria.workGroupIds === 'same');
}

// 只有这些维度随评分人变化。排除本人仍需逐个判断，不属于范围分组条件。
function relativeKey(criteria) {
  const relative = criteria ? dimensions.filter(key => isRelative(criteria, key)) : [];
  if (!relative.length) return null;
  return relative.length === 1
    ? row => fact(row, relative[0])
    : row => JSON.stringify(relative.map(key => fact(row, key)));
}

function matchesTarget(row, scorer, target) {
  const mode = row.scopeType || row.scope_type;
  if (mode === 'assignments') return (read(row.targetAssignmentIds || row.target_assignment_ids) || []).includes(assignment(target));
  return matchesCriteria(targetCriteria(row), target, scorer);
}
module.exports = { ids, normalize, dimensions, assignment, fact, matchesCriteria, matchesTarget, matchesScorer, scorerFields, targetFields, targetCriteria, isRelative, relativeKey };
