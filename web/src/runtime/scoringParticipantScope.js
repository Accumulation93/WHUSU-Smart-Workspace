import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';

const text = extension.participantScope;
export const dimensions = [
  { key: 'natureIds', label: text.nature, same: text.sameNature },
  { key: 'departmentIds', label: text.department, same: text.sameDepartment },
  { key: 'workGroupIds', label: text.workGroup, same: text.sameWorkGroup },
  { key: 'identityIds', label: text.identity, same: text.sameIdentity }
];

export function blankCriteria() {
  return Object.fromEntries(dimensions.map(({ key }) => [key, null]));
}

export function cloneCriteria(criteria) {
  return Object.fromEntries(dimensions.map(({ key }) => {
    const value = criteria?.[key];
    return [key, Array.isArray(value) ? value.slice() : value];
  }));
}

export function forScorer(rule) {
  if (rule.scorerSelection === 'criteria') return cloneCriteria(rule.scorerCriteria);
  if (rule.scorerSelection === 'assignments') return blankCriteria();
  return { ...blankCriteria(), natureIds: rule.natureIds?.slice() ?? null,
    departmentIds: [rule.scorerDepartmentId], identityIds: [rule.scorerIdentityId] };
}

export function forTarget(clause) {
  if (clause.scopeType === 'criteria') return cloneCriteria(clause.targetCriteria);
  if (clause.scopeType === 'assignments') return blankCriteria();
  const { scopeType, targetIdentityId } = clause;
  return {
    natureIds: clause.natureIds?.slice() ?? null,
    departmentIds: scopeType.startsWith('same_') ? 'same' : null,
    workGroupIds: scopeType.startsWith('same_work_group_') ? 'same' : null,
    identityIds: scopeType.endsWith('_identity') || scopeType === 'identity_only'
      ? (targetIdentityId ? [targetIdentityId] : []) : null
  };
}

export function validateCriteria(criteria, dictionaries, target = false) {
  for (const { key } of dimensions) {
    const value = criteria?.[key];
    if (value === null || (target && value === 'same')) continue;
    if (!Array.isArray(value) || !value.length) return text.incomplete;
    if (value.some(id => !dictionaries[key].has(id))) return text.unavailable;
  }
  const { natureIds, identityIds, departmentIds, workGroupIds } = criteria;
  if (Array.isArray(departmentIds) && Array.isArray(workGroupIds) &&
      workGroupIds.some(id => !departmentIds.includes(dictionaries.workGroupIds.get(id).departmentId))) {
    return text.groupMismatch;
  }
  if (Array.isArray(natureIds) && Array.isArray(identityIds) &&
      identityIds.some(id => !dictionaries.identityIds.get(id).natureIds?.some(nature => natureIds.includes(nature)))) {
    return relations.incompatible;
  }
  return '';
}

export function optionName(dictionaries, key, id) {
  const item = dictionaries[key].get(id);
  if (!item) return extension.visibilityGroups.unavailableOption;
  return key === 'workGroupIds' && item.displayName || item.name;
}

export function groupDepartment(dictionaries, id) {
  const item = dictionaries.workGroupIds.get(id);
  return item?.departmentName || dictionaries.departmentIds.get(item?.departmentId)?.name || '';
}

export function criteriaSummary(criteria, dictionaries) {
  const parts = [];
  for (const { key, same } of dimensions) {
    const value = criteria[key];
    if (value === null) continue;
    if (value === 'same') parts.push(same);
    else if (Array.isArray(value) && value.length) {
      parts.push(text.values(value.map(id => {
        const name = optionName(dictionaries, key, id);
        const department = key === 'workGroupIds' && groupDepartment(dictionaries, id);
        return department ? name + '（' + department + '）' : name;
      })));
    } else return text.incomplete;
  }
  return parts.length ? text.summary(parts) : text.all;
}

export function scorerPayload(rule) {
  const scorerSelection = rule.scorerSelection || 'conditions';
  const base = { id: rule.id, scopeVersion: 2, scorerSelection, allowSelfAssessment: rule.allowSelfAssessment !== false };
  if (scorerSelection === 'assignments') return { ...base, scorerAssignmentIds: rule.scorerAssignmentIds.slice() };
  if (scorerSelection === 'criteria') return { ...base, scorerCriteria: cloneCriteria(rule.scorerCriteria) };
  return { ...base, scorerDepartmentId: rule.scorerDepartmentId, scorerIdentityId: rule.scorerIdentityId,
    natureIds: rule.natureIds?.slice() ?? null };
}
