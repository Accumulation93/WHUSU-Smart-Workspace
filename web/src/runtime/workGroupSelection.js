import { confirmAction } from './notify.js';
import { retainedGroupIds } from './objectPickerFilters.js';
import auth from '../locales/zh-CN/shared/authorization.js';
import personnel from '../locales/zh-CN/shared/personnelPicker.js';
import relations from '../locales/zh-CN/shared/identityNatureRelations.js';

export async function confirmDepartmentChange(groups, departmentIds, selected = [], department = group => group.departmentName) {
  const next = retainedGroupIds(groups, departmentIds, selected);
  if (!Array.isArray(next) || next.length === selected.length) return next;
  const kept = new Set(next);
  const byId = new Map(groups.map(group => [String(group.id), group]));
  const conflicts = selected.filter(id => !kept.has(id)).map(id => {
    const group = byId.get(String(id));
    return [auth.dimensionLabel(personnel.workGroup, group?.displayName || group?.name || auth.unavailableReference),
      auth.dimensionLabel(auth.fieldLabels.departmentId, (group && department(group)) || auth.permissionUnavailable)].join('\n');
  });
  const accepted = await confirmAction({
    title: relations.clearIncompatibleSelection,
    body: conflicts.join('\n\n'),
    confirmText: relations.clearIncompatibleSelection,
    cancelText: personnel.cancelSelection
  });
  return accepted ? next : null;
}
