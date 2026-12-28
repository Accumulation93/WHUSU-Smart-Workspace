import { shortGroupName } from '../shared/workGroupLabels.js';

export function auditSnapshotTags(snapshot, assignmentId, personId, actorId) {
  if (!snapshot || typeof snapshot !== 'object' || !assignmentId || snapshot.assignmentId !== assignmentId) return null;
  if (new Set([snapshot.personId, personId, actorId].filter(Boolean)).size > 1) return null;
  const { identityCategory, department, workGroup } = snapshot;
  if ((snapshot.identityCategoryName && snapshot.identityCategoryName !== identityCategory)
    || (snapshot.identity && snapshot.identity !== identityCategory)
    || (snapshot.departmentName && snapshot.departmentName !== department)
    || (snapshot.workGroupName && snapshot.workGroupName !== workGroup)) return null;
  const fields = [identityCategory, department, workGroup];
  if (fields.some(value => typeof value !== 'string' || !value || value.trim() !== value)
    || fields.join(' · ') !== snapshot.assignmentLabel || auditAssignmentLabel(snapshot) !== snapshot.assignmentLabel
    || shortGroupName(workGroup, department) !== workGroup) return null;
  return { identityCategory, scope: { department, workGroup } };
}

export function auditAssignmentLabel(snapshot) {
  let source = snapshot;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch (_) { return ''; }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return '';
  const text = value => typeof value === 'string' ? value.trim() : '';
  const direct = text(source.assignmentLabel) || text(source.assignmentName);
  if (direct) return direct;
  return [
    text(source.identityCategoryName) || text(source.identityCategory) || text(source.identity),
    text(source.departmentName) || text(source.department),
    text(source.workGroupName) || text(source.workGroup)
  ].filter(Boolean).join(' · ');
}

export function isAuditAdministrativeContext(snapshot) {
  let source = snapshot;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch (_) { return false; }
  }
  return Boolean(source && source.role === 'admin' && !source.assignmentId && !auditAssignmentLabel(source));
}
