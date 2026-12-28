// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 仅负责两端展示，不根据候选姓名或客户端状态生成任何授权结论。
const DIMENSIONS = ['natureId', 'departmentId', 'identityCategoryId', 'workGroupId'];
const DIMENSION_LABELS = { natureId: 'nature', departmentId: 'department', identityCategoryId: 'identityCategory', workGroupId: 'workGroup' };
const NAME_KEYS = { natureId: 'natureName', departmentId: 'departmentName', identityCategoryId: 'identityCategoryName', workGroupId: 'workGroupName' };

function makeIndexes(directory) {
  const result = { assignments: new Map(), adminGrants: new Map(), people: new Map(), dimensions: {}, workGroupDepartments: new Map() };
  for (const dimension of DIMENSIONS) result.dimensions[dimension] = new Map();
  for (const item of directory.assignments || []) {
    result.assignments.set(item.assignmentId, item);
    if (item.personId && item.name) result.people.set(item.personId, item.name);
    for (const dimension of DIMENSIONS) {
      if (item[dimension] && item[NAME_KEYS[dimension]]) {
        result.dimensions[dimension].set(item[dimension], item[NAME_KEYS[dimension]]);
        if (dimension === 'workGroupId' && item.departmentName) result.workGroupDepartments.set(item.workGroupId, item.departmentName);
      }
    }
  }
  for (const item of directory.adminGrants || []) result.adminGrants.set(item.adminGrantId, item);
  for (const dimension of DIMENSIONS) {
    for (const item of directory.dimensions && directory.dimensions[dimension] || []) {
      result.dimensions[dimension].set(item.id, item.name);
      if (dimension === 'workGroupId') {
        const department = item.departmentName || result.dimensions.departmentId.get(item.departmentId);
        if (department) result.workGroupDepartments.set(item.id, department);
      }
    }
  }
  return result;
}

function assignmentLabel(item) {
  return [item.natureName, item.identityCategoryName, item.departmentName, item.workGroupName].filter(Boolean).join(' · ');
}

function personnelOptions(directory, role) {
  if (role === 'people') {
    const people = new Map();
    for (const item of directory.assignments || []) {
      if (!item.personId) continue;
      if (!people.has(item.personId)) people.set(item.personId, { id: item.personId, personId: item.personId, name: item.name, assignments: [] });
      people.get(item.personId).assignments.push({ assignmentId: item.assignmentId, assignmentLabel: assignmentLabel(item),
        departmentId: item.departmentId || '', workGroupId: item.workGroupId || '',
        assignmentNatureLabel: item.natureName || '', department: item.departmentName || '', identity: item.identityCategoryName || '', workGroup: item.workGroupName || '' });
    }
    return Array.from(people.values());
  }
  if (role === 'admin') return (directory.adminGrants || []).map(item => ({
    id: item.adminGrantId, adminGrantId: item.adminGrantId, name: item.name, assignments: []
  }));
  return (directory.assignments || []).map(item => ({ assignmentId: item.assignmentId, name: item.name,
    assignmentLabel: [item.identityCategoryName, item.departmentName, item.workGroupName].filter(Boolean).join(' · '),
    natureId: item.natureId || '', natureName: item.natureName || '', assignmentNature: item.natureId || '',
    assignmentNatureLabel: item.natureName || '', departmentId: item.departmentId || '', department: item.departmentName || '',
    identityCategoryId: item.identityCategoryId || '', identity: item.identityCategoryName || '',
    workGroupId: item.workGroupId || '', workGroup: item.workGroupName || '' }));
}

function capabilityLabel(key, catalog, copy) {
  const definition = catalog.find(item => item.key === key);
  if (definition && definition.allocationCapability) return copy.unified.allocationCapabilityName(capabilityLabel(definition.allocationCapability, catalog, copy));
  if (copy.capabilityDisplayNames && Object.prototype.hasOwnProperty.call(copy.capabilityDisplayNames, key)) return copy.capabilityDisplayNames[key];
  if (copy.capabilityNames && Object.prototype.hasOwnProperty.call(copy.capabilityNames, key)) return copy.capabilityNames[key];
  if (!definition || !copy.resources[definition.resourceType] || !copy.actions[definition.action]) return copy.unknownCapability;
  if (definition.classification && copy.unified) return copy.unified.capabilityLabel(copy.resources[definition.resourceType], copy.actions[definition.action]);
  return copy.capabilityLabel(copy.resources[definition.resourceType], copy.actions[definition.action]);
}

function permissionSearchText(value) {
  return String(value || '').trim().toLowerCase().replace(/\s*·\s*/g, '');
}

function dimensionOption(key, id, name, indexes) {
  return key === 'workGroupId' ? { id, name, departmentName: indexes.workGroupDepartments.get(id) || '' } : { id, name };
}

function lineSearchText(line) {
  return line.workGroups ? line.workGroups.map(group => group.departmentName + group.name).join('、') : line.value;
}

function dimensionLines(dimensions, indexes, copy) {
  const lines = DIMENSIONS.filter(key => Object.prototype.hasOwnProperty.call(dimensions || {}, key)).map(key => {
    const selected = dimensions[key];
    const names = selected === 'same' ? copy.sameAsViewer : Array.isArray(selected) && selected.length
      ? selected.map(id => indexes.dimensions[key].get(id) || copy.unavailableReference).join('、') : copy.unavailableReference;
    const line = { key, label: copy[DIMENSION_LABELS[key]], value: names };
    if (key === 'workGroupId' && Array.isArray(selected) && selected.length) {
      line.workGroups = selected.map(id => dimensionOption(key, id, indexes.dimensions[key].get(id) || copy.unavailableReference, indexes));
    }
    return line;
  });
  if (!Object.prototype.hasOwnProperty.call(dimensions || {}, 'natureId')) {
    lines.unshift({ key: 'natureId', label: copy.nature, value: copy.legacyNatureScope });
  }
  return lines;
}

function policySections(policy, directory, catalog, copy) {
  const indexes = makeIndexes(directory);
  const dynamicFieldLabels = {};
  (catalog || []).forEach(item => {
    if ((policy.capabilities || []).includes(item.key)) Object.assign(dynamicFieldLabels, item.fieldLabels || {});
  });
  Object.assign(dynamicFieldLabels, policy.fieldLabels || {});
  const subjects = (policy.subjects || []).map((subject, index) => {
    let lines;
    if (subject.kind === 'assignments' || subject.kind === 'adminGrants') {
      const source = indexes[subject.kind];
      lines = (subject.ids || []).map(id => {
        const item = source.get(id);
        return { key: id, label: '', value: item
          ? [item.name || copy.unnamed, subject.kind === 'assignments' ? assignmentLabel(item) : copy.adminGrants].filter(Boolean).join(' · ')
          : copy.unavailableReference };
      });
    } else lines = dimensionLines(subject.dimensions, indexes, copy);
    return { key: index, label: subject.kind === 'assignmentScope' ? copy.assignmentScope : copy[subject.kind] || copy.unavailableReference, lines };
  });
  const scopes = (policy.scopes || []).map((scope, index) => ({ key: index,
    label: { organization: copy.currentOrganization, self: copy.ownRecords, people: copy.unified && copy.unified.specifiedPeople,
      records: copy.specifiedCount((scope.ids || []).length), assignmentScope: copy.assignmentScope }[scope.kind] || copy.unavailableReference,
    lines: scope.kind === 'people' ? (scope.ids || []).map(id => ({ key: id, label: '', value: indexes.people.get(id) || copy.unavailableReference }))
      : scope.kind === 'assignmentScope' ? dimensionLines(scope.dimensions, indexes, copy)
      : scope.kind === 'records' ? Array.from(new Set((policy.capabilities || []).map(key => catalog.find(item => item.key === key)).filter(Boolean).map(item => item.resourceType)))
        .map(key => ({ key, label: copy.resources[key] || copy.unknownCapability, value: copy.specifiedCount((scope.ids || []).length) })) : [] }));
  const allocationSubjects = policy.allocationSubjects && policy.allocationSubjects.length
    ? policySections({ subjects: policy.allocationSubjects }, directory, catalog, copy).subjects : [];
  return { subjects, allocationSubjects,
    allocationSubjectsTitle: policy.effect === 'deny' ? copy.unified.allocationDenySubjectsTitle : copy.unified.allocationSubjectsTitle,
    scopes, capabilityLabels: (policy.capabilities || []).map(key => capabilityLabel(key, catalog, copy)),
    fieldLabels: policy.fields == null ? [copy.allFields] : policy.fields.map(key => dynamicFieldLabels[key]
      || copy.fieldLabels && copy.fieldLabels[key] || copy.unavailableReference),
    enabledText: policy.enabled ? copy.enabled : copy.disabled,
    effectText: policy.effect === 'deny' ? copy.deny : copy.allow };
}

function ruleCards(rules, directory, catalog, copy, query = '') {
  const needle = permissionSearchText(query);
  return rules.map(rule => ({ ...rule, ...policySections(rule.policy, directory, catalog, copy) })).filter(rule => {
    if (!needle) return true;
    const words = [rule.name].concat(rule.capabilityLabels);
    for (const subject of rule.subjects) for (const line of subject.lines) words.push(lineSearchText(line));
    return permissionSearchText(words.join(' ')).includes(needle);
  });
}

function allocationOptions(management, directory, copy) {
  const all = [{ id: '', name: copy.allocation.all }];
  const catalog = management.catalog || [];
  const modules = [...new Set(catalog.map(item => item.resourceType === 'contacts.entries' ? 'hr' : item.resourceType.split('.')[0]))];
  const result = {
    schemeId: all.concat((management.schemes || []).map(item => ({ id: item.id, name: item.name }))),
    application: all.concat(modules.map(id => ({ id, name: copy.businessGroups[id] || copy.unknownCapability }))),
    state: all.concat([{ id: 'enabled', name: copy.enabled }, { id: 'disabled', name: copy.disabled }]),
    scope: all.concat(Object.entries(copy.allocation.scopeTypes).map(([id, name]) => ({ id, name }))),
    effect: all.concat([{ id: 'allow', name: copy.allow }, { id: 'deny', name: copy.deny }])
  };
  const indexes = makeIndexes(directory);
  for (const key of DIMENSIONS) result[key] = all.concat([...indexes.dimensions[key]].map(([id, name]) => dimensionOption(key, id, name, indexes)));
  return result;
}

function allocationCards(management, directory, copy, query = '', selection = {}) {
  const filters = typeof selection === 'object' && selection || {};
  const indexes = makeIndexes(directory);
  const labels = copy.allocation;
  const schemes = new Map((management.schemes || []).map(item => [item.id, item]));
  const legacy = management.legacyRecipientAssignments || {};
  const catalog = management.catalog || [];
  const rows = ruleCards(management.rules || [], directory, catalog, copy).map(rule => {
    const recipients = new Map();
    const matchedAssignments = new Map();
    for (const [index, subject] of (rule.policy.subjects || []).entries()) {
      if (subject.kind === 'assignmentScope') {
        recipients.set('condition:' + index, { key: 'condition:' + index, name: copy.assignmentScope, lines: rule.subjects[index].lines });
        for (const item of directory.assignments || []) {
          if (Object.entries(subject.dimensions || {}).every(([key, values]) => Array.isArray(values) && values.includes(item[key]))) matchedAssignments.set(item.assignmentId, item);
        }
        continue;
      }
      for (const id of subject.ids || []) {
        const matches = subject.kind === 'assignments' ? [id] : (legacy[id] || []);
        const known = matches.map(key => indexes.assignments.get(key)).filter(Boolean);
        for (const item of known) {
          matchedAssignments.set(item.assignmentId, item);
          recipients.set('work:' + item.assignmentId, { key: 'work:' + item.assignmentId, name: item.name || copy.unnamed,
            detail: [...new Set([item.natureName, item.departmentName, item.identityCategoryName, item.workGroupName].filter(Boolean))].join(' · ') });
        }
        if (known.length && known.length === matches.length) continue;
        const historical = subject.kind === 'adminGrants' ? indexes.adminGrants.get(id) : null;
        const historicalName = historical && historical.name;
        const key = subject.kind + ':' + id;
        recipients.set(key, { key, name: historicalName || labels.unknownRecipient, detail: historicalName ? labels.unknownRecipient : '' });
      }
    }
    const scheme = schemes.get(rule.schemeId);
    return { ...rule, roleName: scheme && scheme.name || (rule.schemeId ? labels.unknownRole : rule.name || copy.customAuthorization),
      custom: !rule.schemeId, recipientRows: [...recipients.values()], matchedAssignments: [...matchedAssignments.values()],
      scopeNames: [...new Set(rule.scopes.map(scope => scope.label))], statusText: rule.enabledText };
  });
  const needle = permissionSearchText(query);
  return rows.filter(row => {
    if (filters.schemeId && row.schemeId !== filters.schemeId) return false;
    if (filters.state && row.policy.enabled !== (filters.state === 'enabled')) return false;
    if (filters.effect && row.policy.effect !== filters.effect) return false;
    if (filters.scope && !row.policy.scopes.some(scope => scope.kind === filters.scope)) return false;
    if (filters.application && !row.policy.capabilities.some(key => {
      const definition = catalog.find(item => item.key === key);
      return definition && (definition.resourceType === 'contacts.entries' ? 'hr' : definition.resourceType.split('.')[0]) === filters.application;
    })) return false;
    const dimensions = DIMENSIONS.filter(key => filters[key]);
    if (dimensions.length && !row.matchedAssignments.some(item => dimensions.every(key => item[key] === filters[key]))) return false;
    if (!needle) return true;
    const values = [row.roleName, row.name, ...row.scopeNames, ...(row.capabilityLabels || [])];
    for (const recipient of row.recipientRows) values.push(recipient.name, recipient.detail, ...(recipient.lines || []).map(lineSearchText));
    for (const subject of row.allocationSubjects) for (const line of subject.lines) values.push(line.label, lineSearchText(line));
    for (const scope of row.scopes) for (const line of scope.lines) values.push(line.label, lineSearchText(line));
    return permissionSearchText(values.join(' ')).includes(needle);
  });
}

function allocationPage(rows, page = 1) {
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const offset = (currentPage - 1) * pageSize;
  return { currentPage, totalPages, rows: rows.slice(offset, offset + pageSize) };
}

function permissionStatus(item, copy) {
  if (item.grantState === 'blocked') return copy.permissionDenied;
  if (item.grantState === 'not_granted') return copy.permissionNotAssigned;
  if (item.grantState !== 'granted') return copy.permissionUnavailable;
  if (item.grantBasis === 'super_admin') return copy.permissionSuperAdmin;
  return item.hasRestrictions ? copy.permissionRestricted : copy.permissionAllowed;
}

function inspectionGroups(capabilities, catalog, copy, range = 'granted', query = '') {
  const groups = new Map();
  const needle = permissionSearchText(query);
  for (const item of capabilities || []) {
    if (item.systemControlled || (range !== 'all' && item.grantState !== 'granted')) continue;
    const label = capabilityLabel(item.capability, catalog, copy);
    if (needle && !permissionSearchText(label).includes(needle)) continue;
    const definition = catalog.find(entry => entry.key === item.capability);
    if (definition && definition.businessOnly) continue;
    const key = definition ? definition.resourceType.split('.')[0] : item.capability.split('.')[0];
    if (!groups.has(key)) groups.set(key, { key, label: copy.businessGroups[key] || copy.unknownCapability, items: [] });
    const classification = item.classification || definition && definition.classification;
    const categoryLabel = copy.unified ? (classification === 'special' ? copy.unified.categorySpecial : copy.unified.categoryGeneral) : '';
    const statusText = classification && item.grantState === 'not_granted' && copy.unified
      ? copy.unified.permissionNotAssigned : permissionStatus(item, copy);
    groups.get(key).items.push({ ...item, label, categoryLabel, statusText });
  }
  return Array.from(groups.values()).map(group => ({ ...group, countText: copy.effectiveCount(group.items.length) }));
}

const sharedModule = Object.freeze({ makeIndexes, assignmentLabel, personnelOptions, capabilityLabel, permissionSearchText, dimensionLines, policySections, ruleCards, allocationOptions, allocationCards, allocationPage, permissionStatus, inspectionGroups });

export { makeIndexes, assignmentLabel, personnelOptions, capabilityLabel, permissionSearchText, dimensionLines, policySections, ruleCards, allocationOptions, allocationCards, allocationPage, permissionStatus, inspectionGroups };
export default sharedModule;
