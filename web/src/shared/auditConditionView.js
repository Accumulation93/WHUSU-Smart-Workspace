// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';
function names(value) { return (Array.isArray(value) ? value : []).filter(item => typeof item === 'string' && item.trim()).join('、'); }
function legacySummary(step, copy) {
  if (step.approverType === 'submitter') return copy.approvalSubmitterCondition;
  if (step.approverType === 'specific_person') return step.approverName ? copy.approvalPeopleCondition(step.approverName) : copy.approverRangeUnavailable;
  const identity = step.approverIdentityName;
  if (!identity) return copy.approverRangeUnavailable;
  if (step.scopeType === 'all') return copy.allIdentityApprovers(identity);
  if (step.scopeType === 'same_department') return copy.sameDepartmentApprovers(identity);
  if (step.scopeType === 'same_work_group') return copy.sameWorkGroupApprovers(identity);
  if (step.scopeType === 'specific_department' && step.scopeDepartmentName) return copy.departmentApprovers(step.scopeDepartmentName,identity);
  if (step.scopeType === 'specific_work_group' && step.scopeDepartmentName && step.scopeWorkGroupName) return copy.workGroupApprovers(step.scopeDepartmentName,step.scopeWorkGroupName,identity);
  return copy.approverRangeUnavailable;
}
function buildConditions(step, copy) {
  const source = step || {};
  const facts = Array.isArray(source.conditionFacts) ? source.conditionFacts : [];
  const groups = facts.map((rawFact,index) => {
    const fact = rawFact && typeof rawFact === 'object' ? rawFact : {};
    const group = { title: copy.approvalConditionGroup(index+1), text:'', rows:[], notice:fact.unresolved ? copy.approvalConditionIncomplete : '' };
    if (fact.conditionType === 'submitter') group.text = copy.approvalSubmitterCondition;
    else if (fact.conditionType === 'person') {
      const selected = names(fact.personNames);
      group.text = selected ? (fact.personKind === 'assignment' ? copy.approvalAssignmentsCondition(selected) : copy.approvalPeopleCondition(selected)) : copy.approverRangeUnavailable;
      if (!selected) group.notice = copy.approvalConditionIncomplete;
    } else if (fact.conditionType === 'identity_scope') {
      group.text = copy.approvalIdentityScopeHint;
      const dimensions = [['department',copy.approvalDepartmentLabel,copy.approvalAllDepartments,copy.approvalOwnDepartment],['identity',copy.approvalIdentityLabel,copy.approvalAllIdentities,copy.approvalOwnIdentity],['workGroup',copy.approvalWorkGroupLabel,copy.approvalAllWorkGroups,copy.approvalOwnWorkGroup]];
      group.rows = dimensions.map(([key,label,all,own]) => {
        const scope = fact[key+'Scope'], selected = names(fact[key+'Names']);
        let value = copy.approvalDimensionUnavailable;
        if (scope === 'all') value = all;
        else if (scope === 'own') value = own;
        else if (scope === 'specific' && selected) value = copy.approvalSpecifiedValues(selected);
        else group.notice = copy.approvalConditionIncomplete;
        return { key,label,value };
      });
      const natureNames=names(fact.natureNames);
      group.rows.unshift({key:'nature',label:copy.approvalNatureLabel,value:fact.natureIds==null?copy.approvalLegacyNature:natureNames||copy.approvalDimensionUnavailable});
      if(fact.natureIds!=null&&(!Array.isArray(fact.natureIds)||!fact.natureIds.length||!Array.isArray(fact.natureNames)||fact.natureNames.length!==fact.natureIds.length))group.notice=copy.approvalConditionIncomplete;
    } else { group.text=copy.approverRangeUnavailable; group.notice=copy.approvalConditionIncomplete; }
    return group;
  });
  const hasMultipleValues = facts.some(fact => fact && fact.conditionType === 'identity_scope' && ['department','identity','workGroup'].some(key => fact[key+'Scope'] === 'specific' && Array.isArray(fact[key+'Names']) && fact[key+'Names'].length > 1));
  return { summary: groups.length ? (groups.length === 1 && !groups[0].rows.length ? groups[0].text : copy.approvalConditionGroupsHint) : legacySummary(source,copy), groups, hint:groups.length > 1 ? copy.approvalConditionGroupsHint : '', valuesHint:hasMultipleValues ? copy.approvalSpecificValuesHint : '' };
}
function buildStarterConditions(step, copy, editable) {
  const source = step || {};
  const original = Array.isArray(source.conditionFacts) ? source.conditionFacts : [];
  const facts = original.map(fact => {
    const item = fact && typeof fact === 'object' ? fact : {};
    const unsupported = !['person','identity_scope'].includes(item.conditionType)
      || (item.conditionType === 'identity_scope' && ['department','identity','workGroup'].some(key => item[key+'Scope'] === 'own'));
    return unsupported ? Object.assign({},item,{conditionType:'unsupported',unresolved:true}) : item;
  });
  const presentationCopy = Object.assign({},copy, {
    approvalConditionGroupsHint: copy.starterConditionGroupsHint,
    approvalConditionGroup: copy.starterConditionGroup,
    approvalIdentityScopeHint: copy.starterIdentityScopeHint,
    approvalPeopleCondition: copy.starterPeopleCondition,
    approvalAssignmentsCondition: copy.starterAssignmentsCondition,
    approvalConditionIncomplete: copy.starterConditionIncomplete,
    approverRangeUnavailable: copy.starterRangeUnavailable
  });
  const view = buildConditions({conditionFacts:facts},presentationCopy);
  view.groups.forEach((group,index) => {
    const fact = facts[index];
    if (fact.conditionType === 'unsupported') group.notice = editable ? copy.starterConditionNeedsReview : copy.starterRangeUnavailable;
    if (fact.conditionType === 'person' && fact.personKind === 'assignment' && names(fact.personNames)) group.text = copy.starterAssignmentsCondition(names(fact.personNames));
  });
  if (view.groups.length === 1 && !view.groups[0].rows.length) view.summary = view.groups[0].text;
  return view;
}
// 与服务端 preserveMissing 的两个独立范围保持一致。不能用正在增删的草稿判断旧模板是否受保护。
function savedAuditConditions(templates, id, starter) {
  if (!id) return [];
  const template = (templates || []).find(item => item.id === id);
  if (!template) return null;
  if (starter) return template.starterConditions || [];
  const conditions = [];
  for (const step of template.steps || []) conditions.push(...(step.conditions || []));
  return conditions;
}

function conditionNature(form, original, saved, jobs, natures, submitterNatures, copy) {
  if (form.conditionType === 'identity_scope') return { natureIds: form.natureIds };
  if (!saved) return { missing: true };
  const restricted = saved.some(item => item.natureIds != null);
  const locked = original && !original._draftNature && original.natureIds && original.natureIds.length;
  const person = form.conditionType === 'person';
  const same = item => item.conditionType === form.conditionType && (!person ||
    (item.assignmentIds === form.assignmentIds && item.personHrIds === form.personHrIds));
  let natureIds = locked ? original.natureIds : null;
  if (!locked && restricted) {
    // 服务端按原顺序匹配。若只调换了岗位顺序，仍需保留同一批岗位的旧限制。
    let matches = saved.filter(same);
    const reordered = person && !matches.length;
    if (reordered) {
      const key = value => [...new Set(String(value || '').split(',').map(id => id.trim()).filter(Boolean))].sort().join(',');
      const assignments = key(form.assignmentIds), people = key(form.personHrIds);
      matches = saved.filter(item => item.conditionType === 'person' &&
        key(item.assignmentIds) === assignments && key(item.personHrIds) === people);
    }
    const values = new Set(matches.map(item =>
      JSON.stringify(item.natureIds == null ? null : [...new Set(item.natureIds)].sort())));
    if (values.size === 1) {
      natureIds = JSON.parse([...values][0]);
      if (reordered && natureIds == null) natureIds = [];
    }
    else if (!person) {
      const chosen = submitterNatures || [];
      const available = new Set((natures || []).map(item => item.id));
      return { choose: true, natureIds: chosen.length && chosen.every(id => available.has(id)) ? chosen : null };
    } else if (values.size) return { error: copy.assignmentNatureConflict };
    else natureIds = [];
  }
  if (!person || natureIds == null) return { natureIds };
  const ids = String(form.assignmentIds || '').split(',').map(id => id.trim()).filter(Boolean);
  const kinds = ids.map(id => jobs.get(id)).map(item => item && item.assignmentNature);
  const unchanged = locked && same(original) && saved.some(same);
  if (kinds.some(id => !id) && !unchanged) return { error: copy.assignmentNatureUnknown };
  if (natureIds.length) {
    if (kinds.some(id => id && !natureIds.includes(id)) && (!unchanged || !kinds.some(id => natureIds.includes(id)))) {
      return { error: copy.assignmentNatureMismatch };
    }
    return { natureIds };
  }
  const available = new Set((natures || []).map(item => item.id));
  if (kinds.some(id => !available.has(id))) return { error: copy.assignmentNatureUnknown };
  return { natureIds: [...new Set(kinds)].sort(), derived: true };
}
const sharedModule = Object.freeze({ buildConditions, buildStarterConditions, savedAuditConditions, conditionNature });

export { buildConditions, buildStarterConditions, savedAuditConditions, conditionNature };
export default sharedModule;
