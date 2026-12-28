import ui from '../locales/zh-CN/shared/personnelPicker.js';
import feedback from '../locales/zh-CN/shared/requestFeedback.js';
import scoring from '../locales/zh-CN/shared/scoringExtension.js';
import { groupLabels } from '../shared/workGroupLabels.js';

export function canRemoveOption(item) {
  return !item?.disabled && item?.canRemove !== false && item?.removable !== false;
}

export function selectionIssue(chosen, single) {
  const reasons = new Set(chosen.filter(item => item.removeOnly && !item.keepOnConfirm)
    .map(item => item.unavailableReason || scoring.participantScope.unavailable));
  if (reasons.size) return reasons.size === 1 ? reasons.values().next().value : scoring.participantScope.unavailable;
  if (!single || chosen.length <= 1) return '';
  const locked = chosen.filter(item => !canRemoveOption(item));
  const reason = locked.find(item => item.unavailableReason)?.unavailableReason;
  return reason || (locked.length > 1 ? feedback.incompleteHelp : ui.singleSelectionLimit);
}

function departmentSet(ids) {
  const explicit = Array.isArray(ids) ? ids.filter(id => id != null && id !== '') : [];
  return explicit.length ? new Set(explicit.map(String)) : null;
}

export function workGroupFilters(departments = [], allowedIds) {
  const allowed = departmentSet(allowedIds);
  const options = allowed ? departments.filter(item => allowed.has(String(item.id))) : departments;
  return options.length ? [{ key: 'departmentId', label: ui.department, options,
    ...(allowed?.size === 1 ? { defaultId: options[0].id } : {}) }] : [];
}

export function activeFilters(definitions, values) {
  const active = [];
  for (const { key, options } of definitions) {
    const id = values.get(key);
    if (id == null || id === '') continue;
    if (options.some(option => String(option.id) === String(id))) active.push([key, String(id)]);
  }
  return active;
}

export function matchesFilters(item, active) {
  return active.every(([key, id]) => {
    const value = item[key];
    return Array.isArray(value) ? value.some(entry => String(entry) === id) : value != null && String(value) === id;
  });
}


export function workGroupsForDepartments(groups = [], departmentIds) {
  const allowed = departmentSet(departmentIds);
  return allowed ? groups.filter(group => allowed.has(String(group.departmentId))) : groups;
}

export function workGroupIndex(metadata) {
  const departments = new Map((metadata.departments || []).map(item => [String(item.id), item.name]));
  const rows = (metadata.workGroups || []).map(group => ({
    ...group, departmentName: departments.get(String(group.departmentId)) || group.departmentName
  }));
  const labels = groupLabels(rows, ui.groupWithDepartment);
  return new Map(rows.map((group, index) => [group.id, { ...group, displayName: labels[index] }]));
}

export function scoringObjectChoices(rows, groups) {
  const owners = rows.map(row => {
    if (row.sourceType !== 'hr.workGroups' || !row.sourceId || row.isAvailable === false) return null;
    const group = groups ? groups.get(row.sourceId) : row;
    return group?.departmentName && group.departmentId != null && group.departmentId !== '' ? group : null;
  });
  if (!owners.some(Boolean)) return rows;
  const catalog = owners.map((group, index) => group ? {
    name: rows[index].name, departmentId: group.departmentId, departmentName: group.departmentName
  } : {});
  if (groups) {
    const represented = new Set(rows.filter((_, index) => owners[index]).map(row => row.sourceId));
    for (const group of groups.values()) if (!represented.has(group.id)) catalog.push(group);
  }
  const labels = groupLabels(catalog, ui.groupWithDepartment);
  return rows.map((row, index) => {
    const group = owners[index];
    if (!group) return row;
    return { ...row, originalName: row.name, name: labels[index], departmentId: group.departmentId, departmentName: group.departmentName };
  });
}

export function withoutGroupLabels(clause) {
  return clause.type === 'scope' && !clause.sameWorkGroup && clause.workGroupIds?.length
    ? { ...clause, workGroupIds: [] } : clause;
}

export function retainedGroupIds(groups, departmentIds, selected) {
  if (!Array.isArray(selected) || !departmentSet(departmentIds)) return selected;
  const eligible = new Set(workGroupsForDepartments(groups, departmentIds).map(group => String(group.id)));
  return selected.filter(id => eligible.has(String(id)));
}

export function draftGroupIds(groups, departmentIds, selected) {
  const allowed = departmentSet(departmentIds);
  const excluded = new Set(groups
    .filter(group => group.departmentId && !allowed?.has(String(group.departmentId)))
    .map(group => String(group.id)));
  return selected.filter(id => !excluded.has(String(id)));
}

export function directoryWorkGroups(directory) {
  const groups = new Map();
  for (const assignment of directory.assignments || []) {
    if (assignment.workGroupId) groups.set(assignment.workGroupId, {
      id: assignment.workGroupId, name: assignment.workGroupName, departmentId: assignment.departmentId
    });
  }
  for (const group of directory.dimensions?.workGroupId || []) {
    const existing = groups.get(group.id);
    groups.set(group.id, { ...group, departmentId: group.departmentId || existing?.departmentId });
  }
  return [...groups.values()];
}
