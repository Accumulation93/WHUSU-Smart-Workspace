// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';
import workGroupLabels from './workGroupLabels.js';
function blankClause(type) {
  if (type === 'self') return { type };
  if (type === 'people') return { type, personIds: [] };
  return { type: 'scope', natureIds: [], departmentIds: [], identityCategoryIds: [], workGroupIds: [] };
}
function blankRule() { return { name: '', enabled: true, audience: [blankClause('people')], targets: [blankClause('self')], fieldIds: [] }; }
function payload(rule) {
  const clean = (list, targets) => list.map(clause => {
    if (clause.type === 'people') return { type: clause.type, personIds: clause.personIds.slice() };
    if (clause.type === 'self') return { type: 'self' };
    const value = { type: 'scope', natureIds: clause.natureIds || [] };
    const keys = ['departmentIds', 'identityCategoryIds', 'workGroupIds'];
    if (targets) keys.push('sameNature', 'sameDepartment', 'sameIdentity', 'sameWorkGroup');
    keys.forEach(key => {
      if (clause[key] !== undefined) value[key] = clause[key];
    });
    return value;
  });
  return { id: rule.id || '', version: rule.version || 0, name: rule.name, enabled: rule.enabled,
    audience: clean(rule.audience, false), targets: clean(rule.targets, true), fieldIds: rule.fieldIds.slice() };
}
function editableRule(rule) {
  if (!rule) return blankRule();
  const draft = payload(rule);
  for (const section of ['audience', 'targets']) {
    rule[section].forEach((clause, index) => {
      if (clause.type === 'scope' && clause.natureIds == null && !clause.sameNature) {
        draft[section][index].legacyNature = true;
      }
    });
  }
  return draft;
}
function legacyNatureSelections(rule, natures, relations) {
  const restricted = rule.audience.concat(rule.targets)
    .filter(clause => clause.legacyNature && (clause.natureIds.length || clause.sameNature));
  const labels = natures.filter(nature => restricted.some(clause => clause.natureIds.includes(nature.id))).map(nature => nature.name);
  if (restricted.some(clause => clause.sameNature)) labels.push(relations.directorySameNatureSummary);
  return labels;
}
function scopeWorkGroups(metadata) {
  const known = new Set((metadata.departments || []).map(item => item.id));
  return (metadata.workGroups || []).filter(item => item.departmentId && known.has(item.departmentId));
}

// 日程和通讯录共用。目录已删除的选项只供取消，原条件不随候选过滤而改变。
function scopeOptions(metadata, clause, dimension, unavailable) {
  const key = dimension.key;
  const options = key === 'workGroupIds' ? scopeWorkGroups(metadata) : metadata[dimension.options] || [];
  if (key !== 'departmentIds' && key !== 'workGroupIds') return options;
  const missing = new Set(clause[key] || []);
  const departments = clause.sameDepartment ? [] : clause.departmentIds || [];
  const result = options.filter(option => {
    const selected = missing.delete(option.id);
    return selected || key === 'departmentIds' || !departments.length || departments.includes(option.departmentId);
  });
  missing.forEach(id => result.push({ id, name: unavailable }));
  return result;
}

// 仅可见部门下的有效组可以新增。已有的目录缺项或跨部门旧组只供移除。
function groupPicker(metadata, clause, labels) {
  if (!clause || clause.type !== 'scope' || clause.sameWorkGroup) return null;
  const { auth, picker, groupMismatch } = labels;
  const departments = metadata.departments || [];
  const names = new Map(departments.map(item => [item.id, item.name]));
  const allowed = new Set(clause.sameDepartment ? [] : clause.departmentIds || []);
  const groups = new Map((metadata.workGroups || []).map(item => [item.id, item]));
  const value = (clause.workGroupIds || []).slice();
  const options = scopeOptions(metadata, clause, { key:'workGroupIds' }, auth.unavailableReference).map(row => {
    const item = groups.get(row.id);
    const name = item && (item.displayName || item.name) || row.name;
    const departmentName = item && names.get(item.departmentId);
    const option = { id:row.id, name, departmentId:item && item.departmentId,
      departmentName:departmentName || auth.dimensionLabel(auth.fieldLabels.departmentId, auth.permissionUnavailable) };
    if (item && (item.originalName || item.name) !== name) option.originalName = item.originalName || item.name;
    if (!departmentName || (allowed.size && !allowed.has(item.departmentId))) {
      option.removeOnly = true;
      if (departmentName) option.unavailableReason = groupMismatch;
    }
    return option;
  });
  const choices = departments.filter(row => !allowed.size || allowed.has(row.id)).map(({ id, name }) => ({ id, name }));
  const filters = choices.length ? [{ key:'departmentId', label:picker.department, options:choices,
    defaultId:allowed.size === 1 ? choices[0].id : '' }] : [];
  return { options, filters, value };
}

// 批量确认时重新核对目录。只有移除异常组或清空最后一个组才额外确认范围的变化。
function groupPickerChange(metadata, clause, ids, labels) {
  const current = groupPicker(metadata, clause, labels);
  if (!current || !Array.isArray(ids)) return null;
  const byId = new Map(current.options.map(row => [row.id, row]));
  const next = [...new Set(ids)];
  if (next.some(id => !byId.has(id) || byId.get(id).removeOnly)) return null;
  const selected = new Set(next);
  if (current.value.length === next.length && current.value.every(id => selected.has(id))) return { patch:null };
  const patch = { workGroupIds:next };
  if (next.length && !current.value.some(id => byId.get(id).removeOnly)) return { patch };
  const { auth, copy, picker } = labels;
  const known = new Set((metadata.departments || []).map(item => item.id));
  const describe = values => values.length ? values.map(id => {
    const row = byId.get(id);
    return [auth.dimensionLabel(picker.workGroup, row.name),
      known.has(row.departmentId) ? auth.dimensionLabel(auth.fieldLabels.departmentId, row.departmentName)
        : row.departmentName].join('\n');
  }).join('\n\n') : auth.dimensionLabel(copy.workGroup, copy.unlimited || copy.any);
  const previous = new Set(current.value);
  const title = next.some(id => !previous.has(id)) ? copy.workGroup : auth.removeCondition;
  return { patch, dialog:{ title, body:[auth.beforeChange, describe(current.value),
    auth.afterChange, describe(next)].join('\n'), confirmText:picker.confirm, cancelText:picker.cancelSelection } };
}

function workGroupLine(item, departments, auth, picker) {
  return [auth.dimensionLabel(picker.workGroup, item ? item.name : auth.unavailableReference),
    auth.dimensionLabel(auth.fieldLabels.departmentId, item && (departments.get(item.departmentId) || item.departmentName) || auth.permissionUnavailable)].join('\n');
}

// 相对范围只改变当前维度。确认覆盖指定项或放宽范围前，记录这次展示的条件。
function relativeScopeChange(metadata, clause, key, enabled, labels) {
  const department = key === 'departmentIds';
  const same = department ? 'sameDepartment' : 'sameWorkGroup';
  if (!clause || clause.type !== 'scope' || (!department && key !== 'workGroupIds') || Boolean(clause[same]) === enabled) return null;
  const values = clause[key] || [];
  const patch = { [same]: enabled, [key]: [] };
  if (enabled && !values.length) return { patch };
  const { copy, auth, picker } = labels;
  const title = department ? copy.department : copy.workGroup;
  const departments = new Map((metadata.departments || []).map(item => [item.id, item.name]));
  const groups = new Map(scopeWorkGroups(metadata).map(item => [item.id, item]));
  const relative = auth.dimensionLabel(title, copy[same]);
  const before = enabled ? values.map(id => department
    ? auth.dimensionLabel(title, departments.get(id) || auth.unavailableReference)
    : workGroupLine(groups.get(id), departments, auth, picker)).join('\n\n') : relative;
  const after = enabled ? relative : auth.dimensionLabel(title, copy.unlimited || copy.any);
  const snapshot = JSON.stringify(clause);
  return { patch, current: value => JSON.stringify(value) === snapshot, dialog: {
    title, body: auth.beforeChange + '\n' + before + '\n\n' + auth.afterChange + '\n' + after,
    confirmText: picker.confirm, cancelText: picker.cancelSelection
  } };
}

// 在确认前只生成差异。未知归属不能被联动清空，也不能从旧点击重新选入。
function scopeChange(metadata, clause, key, id, labels) {
  const department = key === 'departmentIds';
  if (clause.type !== 'scope' || (!department && key !== 'workGroupIds') ||
    clause[department ? 'sameDepartment' : 'sameWorkGroup']) return null;
  const departments = new Map((metadata.departments || []).map(item => [item.id, item.name]));
  const groups = new Map(scopeWorkGroups(metadata).map(item => [item.id, item]));
  const values = clause[key] || [];
  const removing = values.includes(id);
  const group = groups.get(id);
  const restricted = !clause.sameDepartment && (clause.departmentIds || []).length;
  const valid = department ? departments.has(id) : group && (!restricted || clause.departmentIds.includes(group.departmentId));
  if (!removing && !valid) return null;
  const next = removing ? values.filter(value => value !== id) : values.concat(id);
  const patch = { [key]: next };
  const selected = clause.sameWorkGroup ? [] : clause.workGroupIds || [];
  const conflicts = [];
  if (department && next.length) {
    const kept = selected.filter(value => {
      const item = groups.get(value);
      if (!item || !item.departmentId || next.includes(item.departmentId)) return true;
      conflicts.push(item);
      return false;
    });
    if (conflicts.length) patch.workGroupIds = kept;
  }
  // 若剩余职能组已限定同一部门，取消这个部门并不会扩大实际范围。
  const implied = department && selected.length && selected.every(value => groups.has(value) && groups.get(value).departmentId === id);
  if (!conflicts.length && (!removing || (valid && (next.length || implied)))) return { patch };
  const { auth, copy, picker, relations } = labels;
  const groupLine = item => workGroupLine(item, departments, auth, picker);
  const unlimited = copy.unlimited || copy.any;
  const lines = conflicts.map(groupLine);
  if (conflicts.length) {
    if (!patch.workGroupIds.length) lines.push(auth.afterChange + '\n' + auth.dimensionLabel(copy.workGroup, unlimited));
  } else {
    const describe = list => list.length ? list.map(value => department
      ? auth.dimensionLabel(copy.department, departments.get(value) || auth.unavailableReference)
      : groupLine(groups.get(value))).join('\n\n') : auth.dimensionLabel(department ? copy.department : copy.workGroup, unlimited);
    lines.push(auth.beforeChange + '\n' + describe(values), auth.afterChange + '\n' + describe(next));
  }
  return { patch, dialog: {
    title: conflicts.length ? relations.clearIncompatibleSelection : auth.removeCondition,
    body: lines.join('\n\n'),
    confirmText: conflicts.length ? relations.clearIncompatibleSelection : picker.confirm,
    cancelText: picker.cancelSelection
  } };
}

function ruleIssue(rule, copy) {
  const length = Array.from(rule.name.trim()).length;
  if (!length || length > 80) return { message: length ? copy.nameTooLong : copy.nameRequired };
  for (const section of ['audience', 'targets']) {
    for (const [index, clause] of rule[section].entries()) {
      if (clause.type === 'people' && !clause.personIds.length) {
        return { section, index, message: copy[section + 'PeopleRequired'] };
      }
      if (clause.type !== 'scope') continue;
      const hasValues = ['natureIds', 'departmentIds', 'identityCategoryIds', 'workGroupIds'].some(key => (clause[key] || []).length);
      const hasSame = section === 'targets' && ['sameNature', 'sameDepartment', 'sameIdentity', 'sameWorkGroup'].some(key => clause[key]);
      if (!hasValues && !hasSame) return { section, index, message: copy.scopeConditionRequired(copy[section + 'GroupTitle'](index + 1)) };
    }
  }
  return null;
}
// 通讯录管理接口只给岗位性质编号。按本次返回的性质表和可选人员目录生成标签，保留检索原名。
function directoryPeople(metadata, qualify) {
  const people = metadata.people || [];
  const natures = new Map((metadata.natures || []).map(row => [row.id, row.name]));
  const labels = workGroupLabels.groupLabels(people.flatMap(person => (person.assignments || []).map(role => ({
    departmentId: role.departmentId, departmentName: role.departmentName, name: role.workGroupName
  }))), qualify);
  let i = 0;
  return people.map(person => !Array.isArray(person.assignments) ? person : { ...person,
    assignments: person.assignments.map(role => ({ ...role, workGroupLabel: labels[i++],
      assignmentNatureLabel: role.assignmentNatureLabel || role.assignmentNatureName || role.natureName || natures.get(role.nature) || ''
    }))
  });
}
function peopleOptions(people) {
  return (people || []).map(person => ({ id: person.personId, personId: person.personId, name: person.name,
    assignments: (person.assignments || []).map(assignment => Object.assign({}, assignment, {
      assignmentId: assignment.id || assignment.assignmentId, department: assignment.departmentName, identity: assignment.identityCategoryName,
      assignmentNatureLabel: assignment.assignmentNatureLabel || assignment.assignmentNatureName || assignment.natureName || '',
      workGroup: assignment.workGroupName
    })) }));
}

function selectedPeopleRows(personIds, people, unavailableText, groupLabel) {
  const directory = new Map((people || []).map(person => [person.personId, person]));
  return (personIds || []).filter(id => directory.has(id)).map(id => {
    const person = directory.get(id);
    return {
      personId: id,
      name: person.name,
      positionNotice: Array.isArray(person.assignments) ? '' : unavailableText,
      positions: (person.assignments || []).map(assignment => ({
        ...(assignment.assignmentNatureLabel || assignment.assignmentNatureName || assignment.natureName
          ? { assignmentNatureName: assignment.assignmentNatureLabel || assignment.assignmentNatureName || assignment.natureName } : {}),
        identityCategory: assignment.identityCategoryName || '',
        department: assignment.departmentName || '',
        workGroup: (groupLabel && groupLabel(assignment)) || assignment.workGroupLabel || assignment.workGroupName || '',
        label: assignment.identityCategoryName || assignment.departmentName || assignment.workGroupName ? '' : assignment.assignmentLabel || ''
      }))
    };
  });
}

const TAG_CATEGORIES = Object.freeze([
  { key: 'nature', idKey: 'assignmentNature', labelKey: 'nature', displayKey: 'assignmentNatureName' },
  { key: 'department', idKey: 'departmentId', labelKey: 'department', displayKey: 'departmentName' },
  { key: 'identity', idKey: 'identityCategoryId', labelKey: 'identity', displayKey: 'identityCategoryName' },
  { key: 'workGroup', idKey: 'workGroupId', labelKey: 'workGroup', displayKey: 'workGroupName' }
]);

function contactTags(item) {
  return TAG_CATEGORIES.flatMap(category => {
    const id = String(item && item[category.idKey] || '').trim();
    const label = String(item && ((category.key === 'workGroup' && item.workGroupLabel) || item[category.displayKey]) || '').trim();
    return id && label ? [{ key: category.key + ':' + id, category: category.key, id, label }] : [];
  });
}

function tagGroups(groups, copy, selectedTags = []) {
  const selected = new Set((Array.isArray(selectedTags) ? selectedTags : []).map(String));
  const indexed = new Map(TAG_CATEGORIES.map(category => [category.key, {
    key: category.key,
    label: copy[category.labelKey] || '',
    options: []
  }]));
  for (const group of groups || []) {
    for (const item of group.items || []) {
      for (const tag of item.tags || []) {
        const category = indexed.get(tag.category);
        if (category && !category.options.some(option => option.key === tag.key)) {
          category.options.push(tag.category === 'workGroup' ? { ...tag, departmentName:item.departmentName || '' } : tag);
        }
      }
    }
  }
  return Array.from(indexed.values()).filter(category => category.options.length).map(category => Object.assign({}, category, {
    options: category.options.sort((left, right) => left.label.localeCompare(right.label, 'zh-CN'))
      .map(option => Object.assign({}, option, { selected: selected.has(option.key) })),
    selectedCount: category.options.filter(option => selected.has(option.key)).length
  }));
}

function availableTagKeys(groups) {
  return new Set((groups || []).flatMap(group => (group.items || []).flatMap(item => (item.tags || []).map(tag => tag.key))));
}

// 定位同一联系人的另一岗位时，只移除会挡住目标的筛选类别，保留其他多选。
function tagsForPosition(item, selectedTags) {
  const selected = new Set(selectedTags);
  const matching = new Set((item.tags || []).filter(tag => selected.has(tag.key)).map(tag => tag.category));
  return selectedTags.filter(key => matching.has(key.split(':', 1)[0]));
}

function filterGroups(groups, query, selectedTags = []) {
  const needle = String(query || '').trim().toLocaleLowerCase();
  const selected = new Set((Array.isArray(selectedTags) ? selectedTags : []).map(String));
  const selectedByCategory = new Map();
  selected.forEach(key => {
    const category = key.split(':', 1)[0];
    if (!selectedByCategory.has(category)) selectedByCategory.set(category, new Set());
    selectedByCategory.get(category).add(key);
  });
  return (groups || []).map(group => Object.assign({}, group, { items: group.items.filter(item => {
    const matchesSearch = [item.name, item.departmentName, item.assignmentNatureName, item.identityCategoryName, item.workGroupName]
      .join(' ').toLocaleLowerCase().includes(needle);
    if (!matchesSearch && !String(item.workGroupLabel || '').toLocaleLowerCase().includes(needle)) return false;
    return Array.from(selectedByCategory.values()).every(keys => (item.tags || []).some(tag => keys.has(tag.key)));
  }) }))
    .filter(group => group.items.length);
}
function decorateGroups(groups, dateFormatter, copy, qualify) {
  if (qualify) {
    const labels = workGroupLabels.groupLabels(groups.flatMap(group => group.items.map(item => ({
      name: item.workGroupName, departmentId: item.departmentId, departmentName: item.departmentName
    }))), qualify);
    let i = 0;
    groups = groups.map(group => ({ ...group, items: group.items.map(item => ({ ...item, workGroupLabel: labels[i++] })) }));
  }
  const position = item => item.hasAssignment === false ? copy.noPosition : [item.departmentName, item.identityCategoryName, item.workGroupName].filter(Boolean).join(' · ');
  const link = related => ({
    key: related.key, label: position({ ...related, workGroupName: related.workGroupLabel || related.workGroupName }),
    assignment: related.hasAssignment === false ? null : {
      assignmentNatureName: related.assignmentNatureName || '', departmentName: related.departmentName || '',
      identityCategoryName: related.identityCategoryName || '', workGroupName: related.workGroupName || '',
      workGroupLabel: related.workGroupLabel || related.workGroupName || ''
    }
  });
  const index = new Map();
  groups.forEach(group => group.items.forEach(item => index.set(item.key, item)));
  return groups.map(group => Object.assign({}, group, { name: group.hasAssignment === false ? copy.noPosition : group.name, items: group.items.map(item => Object.assign({}, item, {
    departmentName: item.hasAssignment === false ? copy.noPosition : item.departmentName,
    positionText: position(item),
    basicText: [item.name, position(item)].filter(Boolean).join(' · '),
    tags: contactTags(item),
    fields: (item.fields || []).map(field => Object.assign({}, field, {
      value: dateFormatter && field.type === 'date' ? dateFormatter.formatDateTextOnly(field.value)
        : dateFormatter && field.type === 'datetime' ? dateFormatter.formatDateTimeText(field.value) : field.value,
      phone: field.type === 'phone' && /^\+?[\d ()-]{3,30}$/.test(field.value) ? field.value : '' })),
    related: Array.isArray(item.relatedPositions) ? item.relatedPositions.map(link) : (item.relatedKeys || []).filter(key => index.has(key)).map(key => link(index.get(key)))
  })) }));
}
function decorateContact(contact, dateFormatter, copy, qualify, groups = []) {
  // 详情只返回其他岗位的显示名。仅复用同一可见岗位键且名称一致的摘要，不从同名人员推断。
  const known = new Map(groups.flatMap(group => group.items.map(item => [item.key, item])));
  const positions = [contact, ...(contact.relatedPositions || [])];
  const labels = qualify && workGroupLabels.groupLabels(positions.map(item => ({
    departmentName: item.departmentName, name: item.workGroupName
  })), qualify);
  const matched = positions.map(row => {
    const prior = known.get(row.key);
    return prior && prior.departmentName === row.departmentName && prior.identityCategoryName === row.identityCategoryName
      && prior.workGroupName === row.workGroupName && (!row.departmentId || row.departmentId === prior.departmentId)
      && (!row.workGroupId || row.workGroupId === prior.workGroupId) ? prior : null;
  });
  const stable = matched.every(Boolean);
  const decorated = positions.map((row, i) => ({ ...row,
    assignmentNatureName: row.assignmentNatureName == null && i > 0 && matched[i] ? matched[i].assignmentNatureName : row.assignmentNatureName,
    workGroupLabel: (stable && matched[i].workGroupLabel) || (labels && labels[i]) || row.workGroupName
  }));
  const item = decorateGroups([{ items: [{ ...decorated[0], relatedPositions: decorated.slice(1) }] }], dateFormatter, copy)[0].items[0];
  item.copyText = [item.basicText].concat(item.fields.filter(field => field.value).map(field => field.label + '：' + field.value)).join('\n');
  return item;
}
function ruleSections(rule, metadata, copy, relations) {
  const clauseLines = (clause, section) => {
    if (clause.type === 'self') return [copy.self];
    if (clause.type === 'people') return [clause.personIds.length ? copy.specifiedPeopleLine(clause.personIds.length, (metadata.people || []).filter(person => clause.personIds.includes(person.personId)).map(person => person.name).join('、')) : section === 'audience' ? copy.audienceEmpty : copy.targetsEmpty];
    const nature = !relations ? '' : clause.sameNature ? relations.directorySameNatureSummary : !(clause.natureIds || []).length ? copy.any : clause.natureIds.map(id => ((metadata.natures || []).find(item => item.id === id) || {}).name || copy.unnamed).join('、');
    return [relations ? copy.scopeFieldLine(relations.nature, nature) : nature].concat([['departmentIds', 'departments', 'sameDepartment', 'department'], ['identityCategoryIds', 'identities', 'sameIdentity', 'identity'], ['workGroupIds', 'workGroups', 'sameWorkGroup', 'workGroup']]
      .filter(([key, options, same]) => clause[same] || (clause[key] || []).length)
      .map(([key, options, same, label]) => copy.scopeFieldLine(copy[label], (clause[same] ? copy[same] : (clause[key] || []).map(id => {
        const option = (metadata[options] || []).find(item => item.id === id);
        if (!option) return copy.unnamed;
        return option.name;
      }).join('、')))));
  };
  return ['audience', 'targets'].map(key => ({ key, title: copy[key], hint: copy[key + 'Help'], groups: rule[key].map((clause, index) => ({
    key: index, title: copy[key + 'GroupTitle'](index + 1), hint: clause.type === 'self' ? copy.selfHelp : copy[key + (clause.type === 'scope' ? 'ScopeHelp' : 'PeopleHelp')], lines: clauseLines(clause, key)
  })) })).concat([{ key: 'fields', title: copy.columns, groups: [{ key: 'fields', title: '', hint: '',
    lines: [rule.fieldIds.map(id => (metadata.fields.find(field => field.id === id) || {}).label || copy.unnamed).join('、') || copy.baseOnly] }] }]);
}
function ruleSummary(rule, metadata, copy, relations) {
  return ruleSections(rule, metadata, copy, relations).map(section => copy.summarySection(section.title, section.groups.map(group => group.lines)));
}
const sharedModule = Object.freeze({ scopeOptions, scopeChange, relativeScopeChange, groupPicker, groupPickerChange, blankClause, blankRule, payload, editableRule, legacyNatureSelections, ruleIssue, directoryPeople, peopleOptions, selectedPeopleRows, contactTags, tagGroups, availableTagKeys, tagsForPosition, filterGroups,
  decorateGroups, decorateContact, ruleSummary, ruleSections });

export { scopeOptions, scopeChange, relativeScopeChange, groupPicker, groupPickerChange, blankClause, blankRule, payload, editableRule, legacyNatureSelections, ruleIssue, directoryPeople, peopleOptions, selectedPeopleRows, contactTags, tagGroups, availableTagKeys, tagsForPosition, filterGroups, decorateGroups, decorateContact, ruleSummary, ruleSections };
export default sharedModule;
