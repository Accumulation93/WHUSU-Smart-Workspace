'use strict';

function addIds(set, value) {
  if (!value) return;
  for (const id of String(value).split(',')) {
    const key = id.trim();
    if (key) set.add(key);
  }
}

function collectConditionReferences(conditionsByStep) {
  const allHrIds = new Set(), identityIds = new Set(), deptIdSet = new Set(), wgIdSet = new Set();
  let needsNatures = false;
  for (const conditions of conditionsByStep) {
    for (const item of conditions) {
      if (!item) continue;
      if (Array.isArray(item.natureIds) && item.natureIds.length) needsNatures = true;
      if (item.conditionType === 'person' && item.personHrIds) {
        addIds(allHrIds, item.personHrIds);
      } else {
        addIds(identityIds, item.specificIdentityId);
        addIds(deptIdSet, item.specificDepartmentId);
        addIds(wgIdSet, item.specificWorkGroupId);
      }
    }
  }
  return { allHrIds, identityIds, deptIdSet, wgIdSet, needsNatures, conditionsByStep };
}

// 仅供详情展示。普通详情兼容旧步骤中的多选编号，管理进度沿用原来的单值读取。
function collectDisplayReferences(steps, { legacyCsv = false } = {}) {
  const refs = collectConditionReferences(steps.map(step => {
    const raw = step.step_conditions_json;
    if (!raw) return [];
    try {
      const conditions = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(conditions) ? conditions : [];
    } catch (_) { return []; }
  }));
  const addLegacy = legacyCsv ? addIds : (set, id) => { if (id) set.add(id); };
  for (const step of steps) {
    addLegacy(refs.allHrIds, step.approver_hr_id);
    addLegacy(refs.identityIds, step.approver_identity_id);
    addLegacy(refs.deptIdSet, step.scope_department_id);
    addLegacy(refs.wgIdSet, step.scope_work_group_id);
  }
  return refs;
}

// 将已经获准展示的条件引用解析为事实；不生成句子，也不公开未解析编号。
function conditionFacts(conditions, maps) {
  const source = maps || {};
  function names(value, directory) {
    const ids = Array.isArray(value) ? value : String(value || '').split(',');
    const keys = ids.map(id => String(id).trim()).filter(Boolean);
    const found = keys.map(id => directory && directory[id]).filter(value => typeof value === 'string' && value);
    return { values: found, unresolved: keys.length !== found.length };
  }
  return (Array.isArray(conditions) ? conditions : []).map(condition => {
    const item = condition || {};
    const people = names(item.personHrIds, source.hrMap);
    const departments = names(item.specificDepartmentId, source.deptMap);
    const identities = names(item.specificIdentityId, source.identityMap);
    const groups = names(item.specificWorkGroupId, source.wgMap);
    const natureIds = item.natureIds == null ? null : Array.isArray(item.natureIds) ? item.natureIds : [];
    const natures = names(natureIds, source.natureMap);
    return {
      natureIds,
      natureNames: natures.values,
      conditionType: String(item.conditionType || ''),
      personNames: people.values,
      departmentScope: String(item.departmentScope || ''),
      departmentNames: departments.values,
      identityScope: String(item.identityScope || ''),
      identityNames: identities.values,
      workGroupScope: String(item.workGroupScope || ''),
      workGroupNames: groups.values,
      unresolved: people.unresolved || departments.unresolved || identities.unresolved || groups.unresolved || natures.unresolved || (natureIds !== null && !natureIds.length)
    };
  });
}

module.exports = { collectConditionReferences, collectDisplayReferences, conditionFacts };
