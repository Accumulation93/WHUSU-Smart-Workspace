'use strict';

const appToast = require('../../../../utils/appToast');
const relations = require('../../../../locales/zh-CN/identityNatureRelations');
const auth = require('../../../../locales/zh-CN/authorization');
const pickerList = require('../../../../utils/pickerList');
const { groupLabels } = require('../../../../utils/workGroupLabels');
const picker = require('../../../../locales/zh-CN/personnelPicker');

function allowed(departmentIds, group) {
  const ids = pickerList(departmentIds);
  return !ids.length || Boolean(group && ids.includes(group.departmentId));
}

// 无法判定归属的历史选择保留，由原表单提示失效，不能把它当成不限。
function conflicts(departmentIds, selected, groups) {
  const departments = pickerList(departmentIds);
  const ids = new Set(pickerList(selected));
  if (!departments.length || !ids.size) return [];
  return pickerList(groups).filter(group => ids.has(group.id) && group.departmentId && !allowed(departments, group));
}

function retain(selected, invalid) {
  if (!invalid.length) return selected;
  const removed = new Set(invalid.map(group => group.id));
  return pickerList(selected).filter(id => !removed.has(id));
}

// 空选项表示不限的表单需先确认，取消时两个维度都不回写。
function reconcile(departmentIds, selected, groups, commit, departments) {
  const invalid = conflicts(departmentIds, selected, groups);
  if (!invalid.length) return commit(selected);
  const names = new Map(pickerList(departments).map(row => [row.id, row.name]));
  const lines = invalid.map(group => [
    auth.dimensionLabel(picker.workGroup, group.name || auth.unavailableReference),
    auth.dimensionLabel(auth.fieldLabels.departmentId, names.get(group.departmentId) || group.departmentName || auth.permissionUnavailable)
  ].join('\n'));
  return appToast.showModal({
    title: relations.clearIncompatibleSelection,
    content: lines.join('\n\n'),
    confirmText: relations.clearIncompatibleSelection,
    cancelText: picker.cancelSelection
  }).then(result => {
    if (result.confirm) return commit(retain(selected, invalid));
  });
}

// 公示和评分任务的旧接口按名称筛选，跨部门同名组需保留部门和组名这一对值。
function namedGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!row.workGroup) continue;
    const departmentName = row.department || '';
    const key = JSON.stringify([departmentName, row.workGroup]);
    if (!groups.has(key)) groups.set(key, { key, label: row.workGroup, departmentName });
  }
  const rowsForDisplay = Array.from(groups.values());
  const labels = groupLabels(rowsForDisplay.map(row => ({ name: row.label, departmentName: row.departmentName })), picker.groupWithDepartment);
  rowsForDisplay.forEach((row, index) => { if (labels[index] !== row.label) row.displayName = labels[index]; });
  return rowsForDisplay.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN')
    || a.departmentName.localeCompare(b.departmentName, 'zh-CN'));
}

function scopedFilter(groups, department, selected, all) {
  const options = [{ label: all, departmentName: '' }].concat(groups.filter(item => department === all || department === item.departmentName));
  const index = selected ? Math.max(0, options.findIndex(item => item.label === selected.label && item.departmentName === selected.departmentName)) : 0;
  return { options, index, selected: options[index] };
}

function directoryGroups(directory) {
  const groups = new Map();
  for (const row of directory.assignments || []) {
    if (row.workGroupId) groups.set(row.workGroupId, { id: row.workGroupId, name: row.workGroupName, departmentId: row.departmentId, departmentName: row.departmentName });
  }
  for (const row of (directory.dimensions || {}).workGroupId || []) {
    groups.set(row.id, Object.assign({}, groups.get(row.id), row));
  }
  return groups;
}

// 摘要把职能组单独排成组名和部门标签，不修改原条件或“与本人相同”的含义。
function summaryProjector(metadata, unavailable) {
  const departments = new Map((metadata.departments || []).map(row => [row.id, row.name]));
  const groups = new Map((metadata.workGroups || []).map(row => [row.id, row]));
  return clause => {
    if (clause.type !== 'scope' || clause.sameWorkGroup || !(clause.workGroupIds || []).length) {
      return { textClause: clause, selectedGroups: [] };
    }
    const selectedGroups = clause.workGroupIds.map(id => {
      const row = groups.get(id);
      return { id, name: row && row.name || unavailable,
        departmentName: row && (departments.get(row.departmentId) || row.departmentName) || '' };
    });
    return { textClause: { ...clause, workGroupIds: [] }, selectedGroups };
  };
}

// 完整目录先区分同部门重名，再生成候选、摘要及变更确认。原始条件只保存编号。
function scopeDirectory(source) {
  const departments = pickerList(source.departments);
  const names = new Map(departments.map(item => [item.id, item.name]));
  const groups = pickerList(source.workGroups).map(item => ({
    ...item, departmentName: names.get(item.departmentId) || item.departmentName || ''
  }));
  const labels = groupLabels(groups, picker.groupWithDepartment);
  return { departments, workGroups: groups.map((item, index) => labels[index] === item.name ? item :
    { ...item, originalName: item.originalName || item.name, name: labels[index] }) };
}

module.exports = { scopeDirectory, allowed, conflicts, retain, reconcile, namedGroups, scopedFilter, directoryGroups, summaryProjector };
