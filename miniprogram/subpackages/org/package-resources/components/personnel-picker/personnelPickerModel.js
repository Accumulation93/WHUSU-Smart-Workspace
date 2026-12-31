'use strict';
const pickerList = require('../../../../../utils/pickerList');
const { groupLabels, shortGroupName, buildAssignmentLabelSearch } = require('../../../../../utils/workGroupLabels');
const personnelPicker = require('../../../../../locales/zh-CN/personnelPicker');

function text(value) {
  return String(value === undefined || value === null ? '' : value).trim();
}

function uniqueBy(items, keyOf) {
  const seen = new Set();
  return (items || []).filter(function(item) {
    const key = keyOf(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function assignmentFields(person, assignment) {
  const source = assignment || {};
  const snapshot = source.assignment || {};
  return {
    personId: text(person.personId || person.person_id || source.personId || source.person_id),
    id: text(person.id || person.hrId || source.hrId || source.legacyHrId),
    hrId: text(person.hrId || person.id || source.hrId || source.legacyHrId),
    name: text(person.name || person.personName || source.name || source.personName),
    assignmentId: text(source.assignmentId || source.assignment_id || source.id),
    assignmentNature: text(source.assignmentNature || source.assignmentKind || source.natureId || snapshot.assignmentKind),
    assignmentNatureLabel: text(source.assignmentNatureLabel || source.assignmentNatureName || source.natureName || snapshot.assignmentNatureLabel || snapshot.assignmentNatureName),
    assignmentLabel: text(source.assignmentLabel || source.assignment_label || source._eligibleAssignmentText || source._selectionText || snapshot.assignmentLabel),
    departmentId: text(source.departmentId || source.department_id || snapshot.departmentId),
    departmentName: text(source.departmentName || source.department_name || source.department || snapshot.departmentName),
    identityCategoryId: text(source.identityCategoryId || source.identity_category_id || snapshot.identityCategoryId),
    identityCategoryName: text(source.identityCategoryName || source.identity_category_name || source.identityCategory || source.identity || snapshot.identityCategoryName),
    workGroupId: text(source.workGroupId || source.work_group_id || snapshot.workGroupId),
    workGroupName: text(source.workGroupName || source.work_group_name || source.workGroup || snapshot.workGroupName),
    isCurrent: Boolean(source.isCurrent)
  };
}

function flattenAssignmentOptions(options) {
  const flattened = [];
  for (const person of (Array.isArray(options) ? options : [])) {
    // 明确给出的可选岗位限制优先，空列表不能回退到完整目录或人员 ID。
    const nested = person.eligibleAssignments == null ? person.assignments : person.eligibleAssignments;
    const assignments = nested == null ? [person] : pickerList(nested);
    for (const assignment of assignments) {
      if (!assignment) continue;
      const option = assignmentFields(person, assignment);
      if (!option.assignmentId) continue;
      option.selectionKey = option.assignmentId;
      flattened.push(option);
    }
  }
  return uniqueBy(flattened, function(item) { return item.selectionKey; });
}

function normalizePersonOptions(options) {
  const byPerson = new Map();
  for (const person of (Array.isArray(options) ? options : [])) {
    const personId = text(person.personId || person.person_id || person.id || person.hrId);
    if (!personId) continue;
    if (!byPerson.has(personId)) byPerson.set(personId, {
      selectionKey: personId,
      personId,
      id: text(person.id || person.hrId),
      hrId: text(person.hrId || person.id),
      name: text(person.name || person.personName),
      assignmentId: '',
      assignmentLabel: '',
      departmentId: '',
      departmentName: '',
      identityCategoryId: '',
      identityCategoryName: '',
      workGroupId: '',
      workGroupName: '',
      assignments: []
    });
    const normalized = byPerson.get(personId);
    const roles = pickerList(person.assignments);
    const assignments = roles.length || person.eligibleAssignments == null
      ? (person.assignments == null ? [person] : roles)
      : pickerList(person.eligibleAssignments);
    for (const assignment of assignments) {
      if (!assignment) continue;
      const fields = assignmentFields(person, assignment);
      // 仅含姓名的人员目录中，顶层 id 是人员键。仍兼容带岗位字段的旧平铺记录。
      if (assignment === person && !person.assignmentId && !person.assignment_id &&
          !fields.assignmentNature && !fields.assignmentNatureLabel && !fields.assignmentLabel &&
          !fields.departmentId && !fields.departmentName && !fields.identityCategoryId &&
          !fields.identityCategoryName && !fields.workGroupId && !fields.workGroupName) continue;
      if (fields.assignmentId) normalized.assignments.push(fields);
    }
  }
  return Array.from(byPerson.values(), function(item) {
    item.assignments = uniqueBy(item.assignments, assignment => assignment.assignmentId);
    return item;
  });
}

function normalizeOptions(options, selectionLevel) {
  const normalized = selectionLevel === 'person'
    ? normalizePersonOptions(options)
    : flattenAssignmentOptions(options);
  retainDistinctGroupNames(normalized);
  return normalized;
}

function tupleList(item) {
  return Array.isArray(item.assignments) && item.assignments.length ? item.assignments : [item];
}

// 显示名只关联本次目录中的任职，不随确认事件回传。
const distinctGroupLabels = new WeakMap();
function retainDistinctGroupNames(options) {
  const tuples = [];
  for (const item of options) {
    for (const tuple of tupleList(item)) if (tuple.workGroupName) tuples.push(tuple);
  }
  const labels = groupLabels(tuples.map(tuple => ({
    name: tuple.workGroupName, departmentName: tuple.departmentName, departmentId: tuple.departmentId
  })), personnelPicker.groupWithDepartment);
  tuples.forEach((tuple, index) => {
    if (labels[index] !== shortGroupLabel(tuple)) distinctGroupLabels.set(tuple, labels[index]);
  });
}

function shortGroupLabel(tuple) {
  return shortGroupName(tuple.workGroupName, tuple.departmentName);
}

function groupLabel(tuple) {
  return distinctGroupLabels.get(tuple) || shortGroupLabel(tuple);
}

// 旧摘要可能已拼接姓名和多个岗位维度。只删除完整已知字段，保留组名内部的间隔号。
function extraRole(label, seen) {
  const parts = text(label).split(/\s*·\s*/);
  const known = Array.from(seen).filter(Boolean).map(value => value.split(/\s*·\s*/))
    .sort((a, b) => b.length - a.length);
  const extra = [];
  for (let i = 0; i < parts.length;) {
    const match = known.find(tokens => tokens.every((token, offset) => token === parts[i + offset]));
    if (match) i += match.length;
    else extra.push(parts[i++]);
  }
  return extra.length === parts.length ? label : uniqueBy(extra, part => part).join(' · ');
}

function roleTags(tuple, name, missingNature, unavailableRole) {
  const tags = [];
  const known = new Set([text(name), text(tuple.name)]);
  function add(kind, value) {
    const label = text(value);
    if (!label || tags.some(tag => tag.kind === kind && tag.text === label)) return;
    tags.push({ kind, text: label });
    known.add(label);
  }
  add('nature', tuple.assignmentNatureLabel || missingNature);
  add('department', tuple.departmentName);
  add('workGroup', groupLabel(tuple));
  if (distinctGroupLabels.has(tuple)) {
    known.add(text(tuple.workGroupName));
    known.add(shortGroupLabel(tuple));
  }
  add('identity', tuple.identityCategoryName);
  add('role', extraRole(text(tuple.assignmentLabel), known));
  if (!tags.some(tag => tag.kind !== 'nature')) add('role', unavailableRole);
  return tags;
}

function roleRows(item, missingNature, unavailableRole) {
  return tupleList(item).filter(tuple => tuple.assignmentId).map(function(tuple) {
    return { key: tuple.assignmentId, tags: roleTags(tuple, item.name, missingNature, unavailableRole) };
  });
}

// 仅当当前部门名称唯一对应同一个有效编号时，筛选行才可省去重复标签。
// 目录缺少编号、同名部门和全部部门都保留标签，不改变原始筛选条件。
function uniqueDepartmentId(options, department) {
  if (!department) return '';
  let id = '';
  for (const item of options || []) {
    for (const tuple of tupleList(item)) {
      if (tuple.departmentName !== department) continue;
      if (!tuple.departmentId || (id && tuple.departmentId !== id)) return '';
      id = tuple.departmentId;
    }
  }
  return id;
}

function knownGroupDepartment(options, department) {
  return uniqueDepartmentId(options, department) ? department : '';
}

// 目录更新后，只在原编号仍能唯一定位时跟随改名。旧接口无编号时沿用名称匹配。
function restoredDepartment(previous, options, department) {
  const id = uniqueDepartmentId(previous, department);
  if (!id) return department;
  let name = '';
  for (const item of options) {
    for (const tuple of tupleList(item)) {
      if (tuple.departmentId !== id) continue;
      if (!tuple.departmentName || (name && name !== tuple.departmentName)) return '';
      name = tuple.departmentName;
    }
  }
  return uniqueDepartmentId(options, name) === id ? name : '';
}

function workGroupOptions(options, allLabel, department) {
  const rows = [{ label: allLabel, departmentName: '' }];
  const groups = new Map();
  for (const item of options || []) {
    for (const tuple of tupleList(item)) {
      const departmentName = text(tuple.departmentName);
      if (department && departmentName !== department) continue;
      const label = groupLabel(tuple);
      if (!label) continue;
      if (!groups.has(departmentName)) groups.set(departmentName, new Set());
      const labels = groups.get(departmentName);
      // 展示会去掉历史部门前缀，两个不同的组不能因为去前缀而互相命中。
      const workGroupId = text(tuple.workGroupId);
      const key = workGroupId ? 'id:' + workGroupId : 'name:' + tuple.workGroupName;
      if (labels.has(key)) continue;
      labels.add(key);
      const row = { label, departmentName };
      if (workGroupId) row.workGroupId = workGroupId;
      if (label !== tuple.workGroupName) row.originalName = tuple.workGroupName;
      rows.push(row);
    }
  }
  return rows;
}

function tupleMatches(tuple, filters) {
  return (!filters.nature || tuple.assignmentNatureLabel === filters.nature)
    && (!filters.department || tuple.departmentName === filters.department)
    && (!filters.identity || tuple.identityCategoryName === filters.identity)
    && (!filters.workGroup || (typeof filters.workGroup === 'string'
      ? tuple.workGroupName === filters.workGroup || groupLabel(tuple) === filters.workGroup
      : tuple.departmentName === filters.workGroup.departmentName &&
        (filters.workGroup.workGroupId ? tuple.workGroupId === filters.workGroup.workGroupId
          : !tuple.workGroupId && tuple.workGroupName === (filters.workGroup.originalName || filters.workGroup.label))));
}

function filterOptions(options, filters) {
  const query = text(filters && filters.keyword).toLowerCase();
  const searchLabel = buildAssignmentLabelSearch(query.includes('·') ? (options || []).flatMap(tupleList) : [], query);
  return (options || []).filter(function(item) {
    return tupleList(item).some(function(tuple) {
      if (!tupleMatches(tuple, filters || {})) return false;
      if (!query) return true;
      return [item.name, searchLabel(tuple), tuple.assignmentNatureLabel, tuple.departmentName,
        tuple.identityCategoryName, tuple.workGroupName, distinctGroupLabels.get(tuple)].join(' ').toLowerCase().indexOf(query) >= 0;
    });
  });
}

function optionNames(options, field, nature) {
  const names = [];
  for (const item of (options || [])) {
    for (const tuple of tupleList(item)) {
      if (nature && tuple.assignmentNatureLabel !== nature) continue;
      const value = field === 'workGroupName' ? groupLabel(tuple) : text(tuple[field]);
      if (value) names.push(value);
    }
  }
  return uniqueBy(names, function(value) { return value; });
}

function selectedKeys(value, selectionLevel) {
  return uniqueBy((Array.isArray(value) ? value : []).map(function(item) {
    if (typeof item === 'string') return text(item);
    return selectionLevel === 'person'
      ? text(item.selectionKey || item.personId || item.id || item.hrId)
      : text(item.selectionKey || item.assignmentId || item.assignment_id || item.id);
  }), function(key) { return key; });
}

function toggleSelection(keys, key, multiple) {
  const next = selectedKeys(keys, 'assignment');
  const target = text(key);
  if (!target) return next;
  const index = next.indexOf(target);
  if (index >= 0) next.splice(index, 1);
  else if (multiple) next.push(target);
  else next.splice(0, next.length, target);
  return next;
}

function selectionSummary(items, countText) {
  const list = Array.isArray(items) ? items : [];
  const details = list.map(function(item) {
    const assignment = text(item.assignmentLabel || item._eligibleAssignmentText || item._assignmentText);
    return [text(item.name), assignment].filter(Boolean).join(' · ');
  }).filter(Boolean);
  return [text(countText), details.join('；')].filter(Boolean).join(' · ');
}

module.exports = {
  filterOptions,
  normalizeOptions,
  optionNames,
  roleRows,
  roleTags,
  knownGroupDepartment,
  restoredDepartment,
  workGroupOptions,
  selectedKeys,
  toggleSelection,
  selectionSummary
};
