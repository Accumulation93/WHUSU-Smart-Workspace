import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import localeCopy from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/adminUtils.js';
const RULE_SCOPE_OPTIONS = [
  { value: 'same_department_identity', label: localeCopy.copy_e315078ee8 },
  { value: 'same_department_all', label: localeCopy.copy_2603ee59e5 },
  { value: 'same_work_group_identity', label: localeCopy.copy_f9444318ff },
  { value: 'same_work_group_all', label: localeCopy.copy_12771a58c9 },
  { value: 'identity_only', label: localeCopy.copy_22676ecf45 },
  { value: 'all_people', label: localeCopy.copy_76d431a4dc }
];
const RULE_SCOPE_LABEL_MAP = Object.fromEntries(RULE_SCOPE_OPTIONS.map(item => [item.value,item.label]));
function emptyRuleForm(useCriteria = false) {
  return {
    id: '',
    scorerSelection:useCriteria?'criteria':'conditions',scorerAssignmentIds:[],
    ...(useCriteria ? {
      scorerCriteria: { departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null },
      clauseTargetCriteria: { departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null },
      clauseTargetAssignmentIds: []
    } : {}),
    scorerDepartmentId: '',
    scorerDepartment: '',
    scorerIdentityId: '',
    scorerIdentity: '',
    natureIds: [],
    legacyNature: false,
    allowSelfAssessment: true,
    scorerUnknownRatioMaxPercent: '',
    clauseScope: RULE_SCOPE_OPTIONS[0].value,
    clauseScopeLabel: RULE_SCOPE_OPTIONS[0].label,
    clauseObjectIds:[],clauseGroupNames:[],
    clauseTargetIdentityId: '',
    clauseTargetIdentity: '',
    clauseNatureIds: [],
    clauseRequireAllComplete: false,
    clauseUnknownRatioMaxPercent: '',
    clauseUnknownRatioSubsetPolicies: [],
    clauseTemplateId: '',
    clauseTemplateName: '',
    clauseTemplateMode: 'subjective',
    clauseTemplateWeight: '1',
    clauseTemplateOrder: '',
    clauseCalculationMethod: 'weighted_average',
    clauseTrimHighCount: 0,
    clauseTrimLowCount: 0,
    clauseTemplateConfigEditingIndex: -1,
    clauseEditingIndex: -1,
    isRuleClauseEditorVisible: false,
    isTemplateConfigEditorVisible: false,
    clauseTemplateConfigs: [],
    clauses: []
  };
}

function createTemplateConfig(config = {}) {
  const objective = config.mode === 'objective';
  return {
    templateId: config.templateId || '',
    templateName: config.templateName || '',
    weight: config.weight == null ? '1' : String(config.weight),
    sortOrder: config.sortOrder == null ? '' : String(config.sortOrder),
    mode: objective ? 'objective' : 'subjective',
    calculationMethod: objective ? 'weighted_average' : config.calculationMethod || 'weighted_average',
    trimHighCount: objective ? 0 : Number(config.trimHighCount || 0),
    trimLowCount: objective ? 0 : Number(config.trimLowCount || 0)
  };
}

function targetScopeFields(type, criteria, ids) {
  if (type === 'assignments') return { targetAssignmentIds: (ids || []).slice() };
  if (type !== 'criteria') return {};
  return { targetCriteria: Object.fromEntries(Object.entries(criteria || {}).map(([key, value]) =>
    [key, Array.isArray(value) ? value.slice() : value])) };
}

function normalizeClauseForEdit(clause = {}) {
  const templateConfigs = Array.isArray(clause.templateConfigs) && clause.templateConfigs.length
    ? clause.templateConfigs.map((item) => createTemplateConfig(item))
    : [];

  return {
    ...targetScopeFields(clause.scopeType, clause.targetCriteria, clause.targetAssignmentIds),
    scopeType: clause.scopeType || RULE_SCOPE_OPTIONS[0].value,
    scopeLabel: getScopeLabel(clause.scopeType || RULE_SCOPE_OPTIONS[0].value),
    objectIds:Array.isArray(clause.objectIds)?clause.objectIds.slice():[],groupNames:Array.isArray(clause.groupNames)?clause.groupNames.slice():[],
    targetIdentityId: String(clause.targetIdentityId || '').trim(),
    natureIds: Array.isArray(clause.natureIds) ? clause.natureIds.slice() : null,
    targetIdentity: String(clause.targetIdentity || '').trim(),
    requireAllComplete: clause.requireAllComplete === true,
    unknownRatioPolicies: Array.isArray(clause.unknownRatioPolicies)
      ? clause.unknownRatioPolicies.map(policy => ({
        scopeType: policy.scopeType,
        templateIds: Array.isArray(policy.templateIds) ? policy.templateIds.slice() : [],
        maxPercent: Number(policy.maxPercent)
      }))
      : [],
    templateConfigs
  };
}

function moveItem(list, fromIndex, toIndex) {
  const nextList = [...list];
  const [moved] = nextList.splice(fromIndex, 1);
  nextList.splice(toIndex, 0, moved);
  return nextList;
}

function refreshTemplateConfigSortOrder(templateConfigs = []) {
  return templateConfigs.map((item, index) => ({
    ...item,
    sortOrder: String(index + 1)
  }));
}

function getScopeLabel(value) {
  return ({criteria:extension.participantScope.conditions,assignments:extension.participantScope.assignments,all_objects:extension.allObjects,object_groups:extension.objectGroups,specific_objects:extension.specifiedObjects})[value] || RULE_SCOPE_LABEL_MAP[value] || value || '';
}

function normalizeTemplateConfigsForSave(templateConfigs = []) {
  return refreshTemplateConfigSortOrder((templateConfigs || [])
    .map(createTemplateConfig)
    .map((item) => ({
      templateId: String(item.templateId || '').trim(),
      mode: item.mode,
      templateName: String(item.templateName || '').trim(),
      weight: String(item.weight == null ? '1' : item.weight).trim(),
      sortOrder: String(item.sortOrder || '').trim(),
      calculationMethod: item.calculationMethod || 'weighted_average',
      trimHighCount: Number(item.trimHighCount || 0),
      trimLowCount: Number(item.trimLowCount || 0)
    }))
    .filter((item) => item.templateId));
}

function buildPendingTemplateConfigForSave(form = {}) {
  const templateId = String(form.clauseTemplateId || '').trim();
  if (!templateId) {
    return {
      status: 'empty'
    };
  }

  const weight = Number(form.clauseTemplateWeight);
  if (!Number.isFinite(weight) || weight <= 0) {
    return {
      status: 'invalid',
      message: extension.templateWeightInvalid
    };
  }

  const currentConfigs = Array.isArray(form.clauseTemplateConfigs) ? form.clauseTemplateConfigs : [];
  const editingIndex = Number(form.clauseTemplateConfigEditingIndex);
  const sortOrderValue = editingIndex >= 0 && currentConfigs[editingIndex]
    ? Number(currentConfigs[editingIndex].sortOrder) || (editingIndex + 1)
    : currentConfigs.length + 1;

  return {
    status: 'ready',
    config: createTemplateConfig({
      templateId,
      mode: form.clauseTemplateMode,
      templateName: String(form.clauseTemplateName || '').trim(),
      weight: String(weight),
      sortOrder: String(sortOrderValue),
      calculationMethod: form.clauseCalculationMethod || 'weighted_average',
      trimHighCount: Number(form.clauseTrimHighCount || 0),
      trimLowCount: Number(form.clauseTrimLowCount || 0)
    })
  };
}

function mergePendingTemplateConfig(form = {}) {
  const templateConfigs = [...(form.clauseTemplateConfigs || [])];
  const pending = buildPendingTemplateConfigForSave(form);
  if (pending.status !== 'ready') {
    return {
      ok: pending.status !== 'invalid',
      message: pending.message || '',
      templateConfigs: normalizeTemplateConfigsForSave(templateConfigs)
    };
  }

  const editingIndex = Number(form.clauseTemplateConfigEditingIndex);
  if (editingIndex >= 0 && templateConfigs[editingIndex]) {
    templateConfigs[editingIndex] = pending.config;
  } else {
    const exists = templateConfigs.some((item) => (
      String(item.templateId || '') === pending.config.templateId
    ));
    if (!exists) {
      templateConfigs.push(pending.config);
    }
  }

  return {
    ok: true,
    message: '',
    templateConfigs: normalizeTemplateConfigsForSave(templateConfigs)
  };
}

function hasPendingRuleClauseDraft(form = {}) {
  return Number(form.clauseEditingIndex) >= 0
    || String(form.clauseTargetIdentityId || '').trim()
    || form.clauseRequireAllComplete === true
    || String(form.clauseTemplateId || '').trim()
    || (Array.isArray(form.clauseTemplateConfigs) && form.clauseTemplateConfigs.length > 0)
    || (form.isRuleClauseEditorVisible && String(form.clauseScope || RULE_SCOPE_OPTIONS[0].value) !== RULE_SCOPE_OPTIONS[0].value);
}

function buildRuleClausesForSave(form = {}) {
  const clauses = Array.isArray(form.clauses)
    ? form.clauses.map((item) => normalizeClauseForEdit(item))
    : [];
  if (!hasPendingRuleClauseDraft(form)) {
    return {
      ok: true,
      clauses,
      message: ''
    };
  }

  const mergedConfigResult = mergePendingTemplateConfig(form);
  if (!mergedConfigResult.ok) {
    return {
      ok: false,
      clauses,
      message: mergedConfigResult.message
    };
  }

  const clauseScope = String(form.clauseScope || RULE_SCOPE_OPTIONS[0].value);
  const custom = ['criteria', 'assignments'].includes(clauseScope);
  const targetIdentityId = custom ? '' : String(form.clauseTargetIdentityId || '').trim();
  const targetIdentity = custom ? '' : String(form.clauseTargetIdentity || '').trim();
  if (!custom && !['all_objects','object_groups','specific_objects'].includes(clauseScope) && clauseScope !== 'all_people' && clauseScope.indexOf('_all') === -1 && !targetIdentityId) {
    return {
      ok: false,
      clauses,
      message: localeCopy.copy_7151fd51a0
    };
  }

  if(clauseScope==='specific_objects'&&!(form.clauseObjectIds || []).length)return {ok:false,clauses,message:extension.objectsRequired};
  if(clauseScope==='object_groups'&&!(form.clauseGroupNames || []).length)return {ok:false,clauses,message:extension.objectGroupsRequired};
  if (clauseScope === 'assignments' && !form.clauseTargetAssignmentIds?.length) return { ok: false, clauses, message: extension.participantScope.targetsRequired };
  if (clauseScope === 'criteria' && ['natureIds', 'identityIds', 'workGroupIds', 'departmentIds'].some(key => {
    const value = form.clauseTargetCriteria?.[key];
    return value !== null && value !== 'same' && (!Array.isArray(value) || !value.length);
  })) return { ok: false, clauses, message: extension.participantScope.incomplete };
  const nextClause = {
    ...targetScopeFields(clauseScope, form.clauseTargetCriteria, form.clauseTargetAssignmentIds),
    objectIds:clauseScope==='specific_objects'?(form.clauseObjectIds || []).slice():[],groupNames:clauseScope==='object_groups'?(form.clauseGroupNames || []).slice():[],
    natureIds: custom || ['all_objects','object_groups','specific_objects'].includes(clauseScope)?null:(Array.isArray(form.clauseNatureIds) ? form.clauseNatureIds.slice() : null),
    scopeType: clauseScope,
    scopeLabel: getScopeLabel(clauseScope),
    targetIdentityId,
    targetIdentity,
    requireAllComplete: form.clauseRequireAllComplete === true,
    unknownRatioPolicies: [],
    templateConfigs: mergedConfigResult.templateConfigs
  };
  const objectiveIds = new Set(nextClause.templateConfigs.filter(item => item.mode === 'objective').map(item => item.templateId));
  const allTemplateIds = nextClause.templateConfigs.filter(item => item.mode === 'subjective').map(config => config.templateId).sort();
  const allPercentText = String(form.clauseUnknownRatioMaxPercent == null ? '' : form.clauseUnknownRatioMaxPercent).trim();
  if (allPercentText && allTemplateIds.length) {
    const allPercent = Number(allPercentText);
    if (!/^\d+(\.\d{1,2})?$/.test(allPercentText)
      || !Number.isFinite(allPercent) || allPercent < 0 || allPercent > 100) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.invalidPercent };
    }
    nextClause.unknownRatioPolicies.push({
      scopeType: 'clause_all',
      templateIds: allTemplateIds,
      maxPercent: Math.round(allPercent * 100) / 100
    });
  }
  const seenPolicyKeys = new Set(nextClause.unknownRatioPolicies.map(policy => policy.scopeType + '::' + policy.templateIds.slice().sort().join('|')));
  for (const sourcePolicy of Array.isArray(form.clauseUnknownRatioSubsetPolicies) ? form.clauseUnknownRatioSubsetPolicies : []) {
    const percentText = String(sourcePolicy.maxPercent == null ? '' : sourcePolicy.maxPercent).trim();
    const sourceIds = Array.isArray(sourcePolicy.templateIds) ? sourcePolicy.templateIds : [];
    const selectedIds = [...new Set(sourceIds.filter(id => !objectiveIds.has(id)))].sort();
    if (!allTemplateIds.length || (sourceIds.length && !selectedIds.length)) continue;
    if (!percentText && !selectedIds.length) continue;
    const percent = Number(percentText);
    if (!percentText || !/^\d+(\.\d{1,2})?$/.test(percentText)
      || !Number.isFinite(percent) || percent < 0 || percent > 100) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.invalidPercent };
    }
    if (!selectedIds.length) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.templateRequired };
    }
    if (selectedIds.some(id => !allTemplateIds.includes(id))) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.removeTemplateBlocked };
    }
    const scopeType = selectedIds.length === allTemplateIds.length ? 'clause_all' : 'clause_templates';
    const key = scopeType + '::' + selectedIds.join('|');
    if (seenPolicyKeys.has(key)) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.duplicate };
    }
    seenPolicyKeys.add(key);
    nextClause.unknownRatioPolicies.push({
      scopeType,
      templateIds: selectedIds,
      maxPercent: Math.round(percent * 100) / 100
    });
  }
  const editingIndex = Number(form.clauseEditingIndex);
  if (editingIndex >= 0 && clauses[editingIndex]) {
    clauses[editingIndex] = nextClause;
  } else {
    const exists = clauses.some((item) => (
      item.scopeType === nextClause.scopeType
      && JSON.stringify(item.objectIds || []) === JSON.stringify(nextClause.objectIds)
      && JSON.stringify(item.groupNames || []) === JSON.stringify(nextClause.groupNames)
      && JSON.stringify(item.targetCriteria) === JSON.stringify(nextClause.targetCriteria)
      && JSON.stringify(item.targetAssignmentIds) === JSON.stringify(nextClause.targetAssignmentIds)
      && JSON.stringify(item.natureIds) === JSON.stringify(nextClause.natureIds)
      && item.targetIdentityId === nextClause.targetIdentityId
      && item.requireAllComplete === nextClause.requireAllComplete
      && JSON.stringify(item.templateConfigs || []) === JSON.stringify(nextClause.templateConfigs)
    ));
    if (!exists) {
      clauses.push(nextClause);
    }
  }

  return {
    ok: true,
    clauses,
    message: ''
  };
}

function buildScorerUnknownRatioPolicy(maxPercentValue) {
  const raw = String(maxPercentValue == null ? '' : maxPercentValue).trim();
  if (!raw) return { ok: true, policy: null };
  const maxPercent = Number(raw);
  if (!/^\d+(\.\d{1,2})?$/.test(raw)
    || !Number.isFinite(maxPercent) || maxPercent < 0 || maxPercent > 100) {
    return { ok: false, policy: null, message: extension.unknownRatio.policy.validation.invalidPercent };
  }
  return { ok: true, policy: { scopeType: 'scorer_total', maxPercent: Math.round(maxPercent * 100) / 100 } };
}

function buildRuleClausesForBatchApply(form = {}) {
  const clauses = Array.isArray(form.clauses)
    ? form.clauses.map((item) => normalizeClauseForEdit(item))
    : [];
  return {
    ok: clauses.length > 0,
    clauses,
    message: clauses.length ? '' : localeCopy.copy_30a324d851
  };
}

export { RULE_SCOPE_OPTIONS, emptyRuleForm, createTemplateConfig, normalizeClauseForEdit, refreshTemplateConfigSortOrder, getScopeLabel, normalizeTemplateConfigsForSave, buildPendingTemplateConfigForSave, mergePendingTemplateConfig, buildRuleClausesForSave, buildRuleClausesForBatchApply, buildScorerUnknownRatioPolicy };
