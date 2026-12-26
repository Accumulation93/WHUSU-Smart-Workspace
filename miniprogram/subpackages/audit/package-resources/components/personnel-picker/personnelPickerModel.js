'use strict';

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
    identityCategoryName: text(source.identityCategoryName || source.identity_category_name || source.identity || snapshot.identityCategoryName),
    workGroupId: text(source.workGroupId || source.work_group_id || snapshot.workGroupId),
    workGroupName: text(source.workGroupName || source.work_group_name || source.workGroup || snapshot.workGroupName),
    isCurrent: Boolean(source.isCurrent)
  };
}

function flattenAssignmentOptions(options) {
  const flattened = [];
  for (const person of (Array.isArray(options) ? options : [])) {
    const nestedAssignments = Array.isArray(person.eligibleAssignments) && person.eligibleAssignments.length
      ? person.eligibleAssignments
      : person.assignments;
    const assignments = Array.isArray(nestedAssignments) && nestedAssignments.length
      ? nestedAssignments
      : [person];
    for (const assignment of assignments) {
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
    const nested = Array.isArray(person.assignments) && person.assignments.length
      ? person.assignments : person.eligibleAssignments;
    const assignments = Array.isArray(nested) && nested.length ? nested : [person];
    for (const assignment of assignments) {
      const fields = assignmentFields(person, assignment);
      if (fields.assignmentId) normalized.assignments.push(fields);
    }
  }
  return Array.from(byPerson.values(), function(item) {
    item.assignments = uniqueBy(item.assignments, assignment => assignment.assignmentId);
    return item;
  });
}

function normalizeOptions(options, selectionLevel) {
  return selectionLevel === 'person'
    ? normalizePersonOptions(options)
    : flattenAssignmentOptions(options);
}

function tupleList(item) {
  return Array.isArray(item.assignments) && item.assignments.length ? item.assignments : [item];
}

// 仅剥离明确匹配该岗位部门的前缀，保留组名自身的间隔号和原始搜索字段。
function groupLabel(tuple) {
  const group = text(tuple.workGroupName);
  const department = text(tuple.departmentName);
  if (!department || !group.startsWith(department)) return group;
  const suffix = group.slice(department.length).trim();
  return suffix.startsWith('·') ? text(suffix.slice(1)) || group : group;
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
  const seen = new Set([text(name), text(tuple.name)]);
  function add(kind, value) {
    const label = text(value);
    if (!label || seen.has(label)) return;
    tags.push({ kind, text: label });
    seen.add(label);
  }
  add('nature', tuple.assignmentNatureLabel || missingNature);
  add('department', tuple.departmentName);
  add('workGroup', groupLabel(tuple));
  add('identity', tuple.identityCategoryName);
  add('role', extraRole(text(tuple.assignmentLabel), seen));
  if (!tags.some(tag => tag.kind !== 'nature')) add('role', unavailableRole);
  return tags;
}

function roleRows(item, missingNature, unavailableRole) {
  return tupleList(item).filter(tuple => tuple.assignmentId).map(function(tuple) {
    return { key: tuple.assignmentId, tags: roleTags(tuple, item.name, missingNature, unavailableRole) };
  });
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
      if (labels.has(label)) continue;
      labels.add(label);
      rows.push({ label, departmentName });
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
      : tuple.departmentName === filters.workGroup.departmentName && groupLabel(tuple) === filters.workGroup.label));
}

function filterOptions(options, filters) {
  const query = text(filters && filters.keyword).toLowerCase();
  return (options || []).filter(function(item) {
    const tuples = tupleList(item);
    if (!tuples.some(function(tuple) { return tupleMatches(tuple, filters || {}); })) return false;
    if (!query) return true;
    const haystack = [item.name].concat(tuples.reduce(function(parts, tuple) {
      return parts.concat([
        tuple.assignmentLabel,
        tuple.assignmentNatureLabel,
        tuple.departmentName,
        tuple.identityCategoryName,
        tuple.workGroupName
      ]);
    }, [])).join(' ').toLowerCase();
    return haystack.indexOf(query) >= 0;
  });
}

function optionNames(options, field) {
  const names = [];
  for (const item of (options || [])) {
    for (const tuple of tupleList(item)) {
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
  workGroupOptions,
  selectedKeys,
  toggleSelection,
  selectionSummary
};
