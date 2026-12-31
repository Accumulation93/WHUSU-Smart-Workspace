const appToast = require('../../../../../utils/appToast');
const workGroupScope = require('../../../../../utils/workGroupScope');
const { groupLabels } = require('../../../../../utils/workGroupLabels');
const showActionIssue = require('../../../../../utils/actionFeedback');
const extension = require('../../../../../locales/zh-CN/scoringExtension');
const ruleCommon = require('../../../../../locales/zh-CN/common');
const ruleFeedback = require('../../../../../locales/zh-CN/objectiveScoring');
const OBJECT_SCOPES=[{value:'all_objects',label:extension.allObjects},{value:'object_groups',label:extension.objectGroups},{value:'specific_objects',label:extension.specifiedObjects}];
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const { format: localeFormat } = require('../../../../../locales/runtime');
// Behavior: rule tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const utils = require('./adminUtils');
const { revealScoringEditor } = require('./editorNavigation');
const { RULE_SCOPE_OPTIONS, emptyRuleForm, emptyRuleFilters, buildRuleListItem, buildRuleFilterOptions, markSelectedRules, filterRuleList, normalizeRuleFilters, createSelectedRuleIdMap, getScopeLabel, buildRuleClausesForBatchApply, buildRuleClausesForSave, normalizeClauseForEdit, moveItem, refreshTemplateConfigSortOrder, buildScorerUnknownRatioPolicy } = utils;
const orgSession = require('../../../../../utils/orgSession');
const { createResultError } = require('../../../../../utils/api');
const { navigateToTrustedRoute } = require('../../../../../utils/trustedNavigation');
const relations = require('../../../../../locales/zh-CN/identityNatureRelations');

const scopeCopy = extension.participantScope;
const pickerList = require('../../../../../utils/pickerList');
const pickerCopy = require('../../../../../locales/zh-CN/personnelPicker');
const { objectChoiceFilters, sameDepartmentChoices } = require('../../../../../utils/scoringObjectChoices');
const dimensions = [
  ['natureIds', 'ruleNatureList', scopeCopy.nature, scopeCopy.sameNature],
  ['departmentIds', 'departmentList', scopeCopy.department, scopeCopy.sameDepartment],
  ['workGroupIds', 'ruleWorkGroups', scopeCopy.workGroup, scopeCopy.sameWorkGroup],
  ['identityIds', 'identityList', scopeCopy.identity, scopeCopy.sameIdentity]
];
const userScopes = [{value:'criteria',label:scopeCopy.conditions},{value:'assignments',label:scopeCopy.assignments}].concat(RULE_SCOPE_OPTIONS || []);

function notifyRuleChange(page) {
  if (typeof page.invalidateScoreResultsCache === 'function') page.invalidateScoreResultsCache();
  if (page.data.embeddedWorkbench) page.triggerEvent('ruleschanged');
}

function scorerCriteria(form) {
  if (form.scorerCriteria) return form.scorerCriteria;
  if (form.scorerSelection === 'criteria') return {};
  if (form.scorerSelection === 'assignments') return emptyRuleForm(true).scorerCriteria;
  return {
    natureIds:form.natureIds && form.natureIds.length ? form.natureIds : null,
    departmentIds:form.scorerDepartmentId ? [form.scorerDepartmentId] : null,
    workGroupIds:null, identityIds:form.scorerIdentityId ? [form.scorerIdentityId] : null
  };
}

// 旧版“全体成员”仍可能按工作性质限制。只调整选择框回显，编辑其他字段时保留原规则。
function displayClauseScope(form) {
  return form.clauseScope === 'all_people' && Array.isArray(form.clauseNatureIds) && form.clauseNatureIds.length
    ? 'criteria' : form.clauseScope;
}

function targetCriteria(form) {
  if (form.clauseScope === 'criteria') return form.clauseTargetCriteria || {};
  const group = form.clauseScope && form.clauseScope.indexOf('same_work_group') === 0;
  const dept = group || form.clauseScope && form.clauseScope.indexOf('same_department') === 0;
  const specific = ['same_department_identity','same_work_group_identity','identity_only'].includes(form.clauseScope);
  return {
    natureIds:form.clauseNatureIds && form.clauseNatureIds.length ? form.clauseNatureIds : null,
    departmentIds:dept ? 'same' : null, workGroupIds:group ? 'same' : null,
    identityIds:specific ? (form.clauseTargetIdentityId ? [form.clauseTargetIdentityId] : []) : null
  };
}

function criterionName(key, item) {
  if (!item) return extension.visibilityGroups.unavailableOption;
  return key === 'workGroupIds' ? item.groupLabel || item.name : item.displayName || item.name;
}

function criterionOptions(data, criteria, key, ids) {
  const field = dimensions.find(entry => entry[0] === key);
  const selected = new Set(ids);
  const options = [];
  const departments = new Map(pickerList(data.departmentList).map(row => [row.id,row.name]));
  for (const item of pickerList(data[field[1]])) {
    const checked = selected.delete(item.id);
    const groupMismatch = key === 'workGroupIds' && !workGroupScope.allowed(criteria.departmentIds, item);
    const identityMismatch = key === 'identityIds' && Array.isArray(criteria.natureIds)
      && criteria.natureIds.length > 0 && item.natureIds && !item.natureIds.some(id => criteria.natureIds.includes(id));
    const removeOnly = !!(groupMismatch || identityMismatch);
    if (!checked && removeOnly) continue;
    const option = {id:item.id,name:criterionName(key,item),removeOnly};
    if (groupMismatch && item.departmentId) option.unavailableReason = scopeCopy.groupMismatch;
    if (identityMismatch && item.natureIds.length) option.unavailableReason = relations.incompatible;
    if (key === 'workGroupIds') {
      if (option.name !== item.name) option.originalName = item.name;
      option.departmentId = item.departmentId;
      option.departmentName = departments.get(item.departmentId) || item.departmentName || '';
    }
    options.push(option);
  }
  for (const id of selected) options.push({id,name:extension.visibilityGroups.unavailableOption,removeOnly:true});
  return options;
}

function criterionRows(data, criteria, target) {
  const modes = [scopeCopy.any,scopeCopy.specified];
  if (target) modes.push(scopeCopy.same);
  return dimensions.map(([key,list,label]) => {
    const selected = criteria[key];
    const mode = selected === null ? 0 : selected === 'same' && target ? 2 : 1;
    const ids = Array.isArray(selected) ? selected : [];
    const single = ids.length === 1 && pickerList(data[list]).find(item => item.id === ids[0]);
    const summary = mode !== 1 ? '' : ids.length === 1 ? criterionName(key,single) : pickerCopy.selectedCount(ids.length);
    const departmentName = key === 'workGroupIds' && single ? single.departmentName || '' : '';
    return {key,label,modes,mode,summary,departmentName};
  });
}

function applyRuleCriterion(page, target, key, value, extra) {
  const form = page.data.ruleForm;
  const updated = {...(target ? targetCriteria(form) : scorerCriteria(form)),[key]:value};
  if (key === 'departmentIds' && Array.isArray(updated.workGroupIds)) {
    const invalid = workGroupScope.conflicts(value, updated.workGroupIds, pickerList(page.data.ruleWorkGroups));
    updated.workGroupIds = workGroupScope.retain(updated.workGroupIds, invalid);
  }
  const field = target ? 'ruleTargetRows' : 'ruleScorerRows';
  const patch = {...extra,[field]:criterionRows(page.data,updated,target)};
  page.setData(target ? {
    'ruleForm.clauseScope':'criteria','ruleForm.clauseScopeLabel':scopeCopy.conditions,
    ruleScopeDisplay:'criteria',ruleScopeDisplayLabel:scopeCopy.conditions,
    'ruleForm.clauseTargetCriteria':updated,...patch
  } : {'ruleForm.scorerSelection':'criteria','ruleForm.scorerCriteria':updated,...patch});
}

const closeOptions = {ruleObjectPicker:false,ruleCriterionTitle:'',ruleObjectOptions:[],ruleObjectValue:[],ruleObjectFilters:null};

function scopeError(data, criteria, target) {
  for (const [key,list] of dimensions) {
    const ids = criteria && criteria[key];
    if (criteria && (ids === null || target && ids === 'same')) continue;
    if (!Array.isArray(ids) || !ids.length) return scopeCopy.incomplete;
    for (const id of ids) {
      const item = pickerList(data[list]).find(row => row.id === id);
      if (!item) return scopeCopy.unavailable;
      if (key === 'workGroupIds' && Array.isArray(criteria.departmentIds)
        && !criteria.departmentIds.includes(item.departmentId)) return scopeCopy.groupMismatch;
      if (key === 'identityIds' && Array.isArray(criteria.natureIds)
        && item.natureIds && !item.natureIds.some(value => criteria.natureIds.includes(value))) return relations.incompatible;
    }
  }
  return '';
}

function assignmentError(data, ids, required) {
  if (!ids || !ids.length) return required;
  return data.rulesLoadedFor && ids.some(id => !data.ruleAssignments.some(row => row.assignmentId === id)) ? scopeCopy.unavailable : '';
}

function validateScopes(data, form, clauses) {
  let error = '';
  if (form && form.scorerSelection === 'criteria') error = scopeError(data, form.scorerCriteria, false);
  if (form && form.scorerSelection === 'assignments') error = assignmentError(data, form.scorerAssignmentIds, extension.scorersRequired);
  for (const clause of clauses) {
    if (error) break;
    if (clause.scopeType === 'criteria') error = scopeError(data, clause.targetCriteria, true);
    if (clause.scopeType === 'assignments') error = assignmentError(data, clause.targetAssignmentIds, scopeCopy.targetsRequired);
  }
  if (error) appToast.showToast({ title:error, icon:'none' });
  return !error;
}

function filterPairs(row, data) {
  if (row.scorerSelection === 'conditions') return [[row.scorerDepartment,row.scorerIdentity]];
  const selected = row.scorerSelection === 'assignments' ? new Set(row.scorerAssignmentIds) : null;
  const c = row.scorerCriteria;
  const pairs = new Map();
  for (const task of data.ruleAssignments || []) {
    if (selected ? !selected.has(task.assignmentId) : !c
      || (Array.isArray(c.natureIds) && !c.natureIds.includes(task.assignmentNature))
      || (Array.isArray(c.departmentIds) && !c.departmentIds.includes(task.departmentId))
      || (Array.isArray(c.identityIds) && !c.identityIds.includes(task.identityCategoryId))
      || (Array.isArray(c.workGroupIds) && !c.workGroupIds.includes(task.workGroupId))) continue;
    pairs.set(task.departmentId + '/' + task.identityCategoryId,[task.department,task.identityCategory]);
  }
  return [...pairs.values()];
}

function scopeSummary(data, item, target) {
  const groups = [];
  const type = target ? item.scopeType : item.scorerSelection;
  if (type === 'assignments') {
    const ids = target ? item.targetAssignmentIds : item.scorerAssignmentIds;
    const rows = (ids || []).map(id => (data.ruleAssignments || []).find(row => row.assignmentId === id));
    const names = rows.slice(0,3).map(row => row && row.name || extension.unavailableAssignment);
    return {text:scopeCopy.summary([scopeCopy.assignmentCount(rows.length),scopeCopy.values(names)]),groups};
  }
  const criteria = target ? item.targetCriteria || targetCriteria({
    clauseScope:item.scopeType, clauseNatureIds:item.natureIds, clauseTargetIdentityId:item.targetIdentityId
  }) : scorerCriteria(item);
  const parts = [];
  for (const [key,list,,same] of dimensions) {
    const values = criteria && criteria[key];
    if (values === null) continue;
    if (values === 'same') { parts.push(same); continue; }
    if (!Array.isArray(values) || !values.length) return {text:scopeCopy.unavailable,groups:[]};
    if (key === 'workGroupIds') {
      for (const id of values) {
        const row = pickerList(data[list]).find(candidate => candidate.id === id);
        groups.push({id,name:criterionName(key,row),departmentName:row && row.departmentName || ''});
      }
      continue;
    }
    parts.push(scopeCopy.values(values.map(id => {
      const row = pickerList(data[list]).find(candidate => candidate.id === id);
      return criterionName(key,row);
    })));
  }
  return {text:parts.length || groups.length ? scopeCopy.summary(parts) : scopeCopy.all,groups};
}

function ruleObjectFilters(rows, departments) {
  return objectChoiceFilters(pickerList(rows), pickerCopy.department, extension, pickerList(departments)) || null;
}

function scopeConfirmation(summary) {
  const names = summary.groups.map(group => group.departmentName
    ? group.name + '（' + group.departmentName + '）' : group.name);
  return scopeCopy.summary([summary.text,scopeCopy.values(names)].filter(Boolean));
}

function scorerFields(form) {
  const selection = form.scorerSelection || 'conditions';
  if (selection === 'criteria') return {scopeVersion:2,scorerSelection:selection,scorerCriteria:form.scorerCriteria};
  if (selection === 'assignments') return {
    scopeVersion:2,scorerSelection:selection,scorerAssignmentIds:form.scorerAssignmentIds || [],natureIds:null
  };
  return {scopeVersion:2,scorerSelection:selection,natureIds:form.natureIds,
    scorerDepartmentId:form.scorerDepartmentId,scorerIdentityId:form.scorerIdentityId};
}

function emptyTemplateDraft() {
  return {
    clauseTemplateId: '', clauseTemplateName: '', clauseTemplateMode: 'subjective',
    clauseTemplateWeight: '1', clauseTemplateOrder: '', clauseTemplateConfigEditingIndex: -1,
    clauseCalculationMethod: 'weighted_average', clauseTrimHighCount: 0, clauseTrimLowCount: 0
  };
}

function revealInlineTemplateEditor(page) {
  const { clauseTemplateInlineEditIndex: index, ruleForm } = page.data;
  revealScoringEditor(page, '.template-config-inline-edit', null, (rect, inset) => {
    // 表单关闭或列表重排后，旧坐标不再对应当前草稿。
    if (page.data.clauseTemplateInlineEditIndex !== index || page.data.ruleForm !== ruleForm) return false;
    const height = wx.getWindowInfo && (wx.getWindowInfo() || {}).windowHeight;
    return !(rect.top >= inset && rect.bottom <= height);
  });
}

function includesSavedRules(rows, ids) {
  if (!ids || !ids.length) return true;
  const present = new Set((rows || []).map(row => row.id));
  return ids.every(id => present.has(id));
}

function canChangeRule(page, action) {
  return !page.data.authorizationEnforced
    || (page.data.actionCapabilities || {})['scoring.rules.' + action] === true;
}

function requireRuleSelection(page) {
  const data = page.data;
  if (data.loadingMap && data.loadingMap.rules) return false;
  const allowed = data.authorizationEnforced ? canChangeRule(page, 'update')
    : data.isSuperAdmin || (data.user && data.user.permissions || {})['scoring.rules'] === true;
  if (!allowed) showActionIssue('forbidden');
  return allowed;
}

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('!addClauseTemplateConfig buildClauseTemplateListPatch callRuleSaveWithRescore cancelClauseTemplateConfigEdit closeRuleObjectPicker closeRuleScorerPicker confirmRuleNatureScope confirmRuleObjectPicker confirmRuleScorerPicker editRule generateDefaultRules generateRuleCategories generateRuleCategoriesSafe loadRuleList onRuleFieldInput onRuleFilterChange onRuleScorerDepartmentChange onRuleScorerIdentityChange onRuleTargetIdentityChange onUnknownRatioRuleEditorUpdate openScorerTaskPage refreshRuleNatureChoices reloadRuleListAfterSave reloadRuleListWithRetry resetRuleClauseDraft saveActivityUnknownRatioPolicy setRuleListState toggleRuleNature upsertRuleListItem validateRuleNatures')],
  data: { ruleTemplateModes: ['subjective', 'objective'], ruleCommon, ruleActivityUnknownRatioMaxPercent:'', ruleScorerSelectionOptions:[scopeCopy.conditions,scopeCopy.assignments],ruleWorkGroups:[],rulePickingTarget:false,ruleTargetPeople:[],ruleScorerRows:[],ruleTargetRows:[],ruleTargetSummaries:[],ruleScorerPicker:false,ruleObjectPicker:false,ruleCriterionTitle:'',ruleAssignments:[],ruleScorerOptions:[],ruleScorerValue:[],ruleScorerPeople:[],ruleObjectOptions:[],ruleObjectValue:[],ruleObjectNames:[],ruleGroupSummary:'',ruleObjects:[], ruleRelations: relations, ruleNatureList: [], ruleScorerNatureOptions: [], ruleTargetNatureOptions: [], ruleScorerIdentities: [], ruleTargetIdentities: [] },
  methods: {
    onRuleScorerSelection(e) {
      if (this.data.loadingMap.saveRule) return;
      const form = this.data.ruleForm;
      const assignments = Number(e.detail.value) === 1;
      if (assignments === (form.scorerSelection === 'assignments')) return;
      this.setData({'ruleForm.scorerSelection':assignments?'assignments':'criteria','ruleForm.scorerCriteria':scorerCriteria(form)});
      this.refreshRuleNatureChoices();
    },
    updateRuleCriterion(e) {
      if (this.data.loadingMap.saveRule || this.data.ruleObjectPicker) return;
      const {side,key} = e.currentTarget.dataset;
      const target = side === 'target';
      const row = (target ? this.data.ruleTargetRows : this.data.ruleScorerRows).find(item => item.key === key);
      if (!row) return;
      const mode = Number(e.detail.value);
      if (mode === 1) return this.openRuleCriterion(e);
      if (mode !== row.mode && row.modes[mode]) applyRuleCriterion(this,target,key,mode === 2 ? 'same' : null,{});
    },
    openRuleCriterion(e) {
      if (this.data.loadingMap.saveRule || this.data.ruleObjectPicker) return;
      const {key,side} = e.currentTarget.dataset;
      const form = this.data.ruleForm, target = side === 'target';
      const row = (target ? this.data.ruleTargetRows : this.data.ruleScorerRows).find(item => item.key === key);
      if (!row) return;
      const criteria = target ? targetCriteria(form) : scorerCriteria(form);
      const ids = Array.isArray(criteria[key]) ? criteria[key].slice() : [];
      this._ruleCriterion = {
        key,target,activity:this.data.currentActivityId,rule:form.id,index:form.clauseEditingIndex,
        request:orgSession.beginRequest(this,'ruleCriterion')
      };
      const options = criterionOptions(this.data,criteria,key,ids);
      const departments = pickerList(this.data.departmentList);
      const inherited = key === 'workGroupIds' && target && criteria.departmentIds === 'same'
        && form.scorerSelection !== 'assignments'
        && sameDepartmentChoices(options, departments, pickerList(scorerCriteria(form).departmentIds), pickerCopy.department, scopeCopy.same);
      // 指定的部门即使没有职能组也保留筛选项，名称只从当前可见部门目录读取。
      const departmentIds = pickerList(criteria.departmentIds);
      const allowed = new Set(departmentIds.length ? departmentIds : options.filter(item => !item.removeOnly).map(item => item.departmentId));
      const filters = key === 'workGroupIds' ? [{
        key:'departmentId', label:pickerCopy.department,
        defaultId:departmentIds.length === 1 ? departmentIds[0] : '',
        options:departments.filter(dept => allowed.has(dept.id)).map(({id,name}) => ({id,name}))
      }] : [];
      this.setData({
        ruleCriterionTitle:row.label,ruleObjectOptions:inherited ? inherited.options : options,
        ruleObjectFilters:inherited ? inherited.filters : filters,
        ruleObjectValue:ids,ruleObjectPicker:true
      });
    },
    openRuleScorerPicker(e) {
      if (this.data.loadingMap.saveRule) return;
      const target = e.currentTarget.dataset.side === 'target';
      const selected = target ? this.data.ruleTargetPeople : this.data.ruleScorerPeople;
      const rows = this.data.ruleAssignments;
      this._rulePickerRequest = orgSession.beginRequest(this,'rulePeople');
      this._rulePickerActivity = this.data.currentActivityId;
      this.setData({ruleScorerPicker:true,rulePickingTarget:target,ruleScorerValue:selected,
        ruleScorerOptions:rows});
    },
    closeRuleScorerPicker(){
      this._rulePickerRequest = null;
      this.setData({ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
    },
    confirmRuleScorerPicker(e) {
      if (!this._rulePickerRequest || this._rulePickerActivity !== this.data.currentActivityId
        || !orgSession.isRequestCurrent(this,this._rulePickerRequest)) return this.closeRuleScorerPicker();
      const field = this.data.rulePickingTarget ? 'clauseTargetAssignmentIds' : 'scorerAssignmentIds';
      this._rulePickerRequest = null;
      this.setData({['ruleForm.'+field]:(e.detail.items || []).map(row=>row.assignmentId),
        ruleScorerPicker:false,ruleScorerOptions:[],ruleScorerValue:[]});
      this.refreshRuleNatureChoices();
    },
    openRuleObjectPicker() {
      if (this.data.loadingMap.saveRule || this.data.ruleObjectPicker) return;
      const form = this.data.ruleForm;
      const groups = form.clauseScope === 'object_groups';
      const choices = groups
        ? utils.objectGroupChoices(pickerList(this.data.ruleObjects).map(row => row.groupName || ''), form.clauseGroupNames)
        : {options: pickerList(this.data.ruleObjects), value: pickerList(form.clauseObjectIds).slice()};
      this._ruleCriterion = {
        scope: form.clauseScope, activity: this.data.currentActivityId, rule: form.id, index: form.clauseEditingIndex,
        request: orgSession.beginRequest(this, 'ruleCriterion')
      };
      this.setData({ruleCriterionTitle: groups ? extension.chooseObjectGroups : '', ruleObjectPicker: true,
        ruleObjectOptions: choices.options, ruleObjectValue: choices.value,
        ruleObjectFilters:groups ? null : ruleObjectFilters(choices.options,this.data.departmentList)});
    },
    closeRuleObjectPicker() {
      const context = this._ruleCriterion;
      this._ruleCriterion = null;
      if (!context || context.scope) return this.setData(closeOptions);
      const field = context.target ? 'ruleTargetRows' : 'ruleScorerRows';
      this.setData({...closeOptions,[field]:this.data[field]});
    },
    confirmRuleObjectPicker(e) {
      const context = this._ruleCriterion;
      if (!context) return;
      const form = this.data.ruleForm;
      if (!this.data.ruleObjectPicker || context.activity !== this.data.currentActivityId || context.rule !== form.id
        || context.index !== form.clauseEditingIndex || !orgSession.isRequestCurrent(this,context.request)) {
        this.closeRuleObjectPicker();
        return;
      }
      if (!e.detail || !Array.isArray(e.detail.ids)) return showActionIssue('changed');
      const ids = [...new Set(e.detail.ids)];
      if (context.scope) {
        if (context.scope !== form.clauseScope || this.data.currentActivityTargetKind !== 'object') return this.closeRuleObjectPicker();
        const groups = context.scope === 'object_groups';
        const values = groups ? utils.objectGroupNames(pickerList(this.data.ruleObjectOptions), ids) : ids;
        if (!values) return showActionIssue('changed');
        this._ruleCriterion = null;
        this.setData({...closeOptions, [groups ? 'ruleForm.clauseGroupNames' : 'ruleForm.clauseObjectIds']: values});
        this.refreshRuleNatureChoices();
        return;
      }
      const candidates = new Set(pickerList(this.data.ruleObjectOptions).map(item => item.id));
      if (ids.some(id => !candidates.has(id))) {
        this.closeRuleObjectPicker();
        appToast.showToast({title:scopeCopy.unavailable,icon:'none'});
        return;
      }
      this._ruleCriterion = null;
      applyRuleCriterion(this,context.target,context.key,ids,closeOptions);
    },
    refreshRuleNatureChoices() {
      const scorer = this.data.ruleForm.natureIds || [], target = this.data.ruleForm.clauseNatureIds || [];
      const identities = this.data.identityList || [], natures = this.data.ruleNatureList || [];
      const form = this.data.ruleForm;
      const byId = new Map((this.data.ruleAssignments || []).map(row => [row.assignmentId,row]));
      const people = (ids) => (ids || []).map(id=>{
        const row=byId.get(id)||{assignmentId:id,name:extension.unavailableAssignment};
        const position={assignmentLabel:row.assignmentLabel || '',assignmentNatureLabel:row.assignmentNatureLabel || row.assignmentNatureName || row.natureName || '',identityCategory:row.identityCategoryName || row.identityCategory || row.identity || '',department:row.departmentName || row.department || '',workGroup:row.workGroupName || row.workGroup || ''};
        const known=position.identityCategory || position.department || position.workGroup;
        return Object.assign({},row,{positions:known?[position]:[],positionNotice:known?'':extension.unavailableAssignmentHelp});
      });
      const objectNames = {}, objectDepartments = {};
      for (const row of pickerList(this.data.ruleObjects)) {
        objectNames[row.id] = row.name;
        if (row.departmentName) objectDepartments[row.id] = row.departmentName;
      }
      const ruleScopeDisplay = displayClauseScope(form);
      this.setData({
        scopeOptions:this.data.currentActivityTargetKind==='object'?OBJECT_SCOPES:userScopes,
        ruleScopeDisplay, ruleScopeDisplayLabel:getScopeLabel(ruleScopeDisplay),
        ruleScorerPeople:people(form.scorerAssignmentIds),ruleTargetPeople:people(form.clauseTargetAssignmentIds),
        ruleScorerCount:scopeCopy.assignmentCount((form.scorerAssignmentIds || []).length),
        ruleTargetCount:scopeCopy.assignmentCount((form.clauseTargetAssignmentIds || []).length),
        ruleScorerRows:criterionRows(this.data,scorerCriteria(form),false),
        ruleTargetRows:criterionRows(this.data,targetCriteria(form),true),
        ruleTargetSummaries:(form.clauses || []).map(item => scopeSummary(this.data,item,true)),
        ruleObjectNameMap:objectNames,ruleObjectDepartmentMap:objectDepartments,
        ruleObjectNames:pickerList(this.data.ruleForm.clauseObjectIds).map(id=>({
          id,name:objectNames[id] || extension.targetUnavailable,departmentName:objectDepartments[id] || ''
        })),
        ruleGroupSummary: utils.objectGroupSummary(form.clauseGroupNames),
        ruleNatureNameMap: natures.reduce((names, item) => { names[item.id] = item.name; return names; }, {}),
        ruleScorerNatureOptions: (natures || []).map(item => ({ ...item, selected: scorer.indexOf(item.id) >= 0 })),
        ruleTargetNatureOptions: (natures || []).map(item => ({ ...item, selected: target.indexOf(item.id) >= 0 })),
        ruleScorerIdentities: (identities || []).filter(item => (item.natureIds || []).some(id => scorer.indexOf(id) >= 0)),
        ruleTargetIdentities: (identities || []).filter(item => (item.natureIds || []).some(id => target.indexOf(id) >= 0))
      });
    },
    async toggleRuleNature(e) {
      const request = orgSession.beginRequest(this, 'ruleNatureSelection');
      const baseline = JSON.stringify(this.data.ruleForm);
      const target = e.currentTarget.dataset.target === 'clause';
      const field = target ? 'clauseNatureIds' : 'natureIds';
      const identityField = target ? 'clauseTargetIdentityId' : 'scorerIdentityId';
      const nameField = target ? 'clauseTargetIdentity' : 'scorerIdentity';
      const selected = this.data.ruleForm[field] || [], id = e.currentTarget.dataset.id;
      const next = selected.indexOf(id) >= 0 ? selected.filter(value => value !== id) : selected.concat(id);
      const chosen = (this.data.identityList || []).find(item => item.id === this.data.ruleForm[identityField]);
      const patch = { ['ruleForm.' + field]: next };
      if (chosen && !(chosen.natureIds || []).some(value => next.indexOf(value) >= 0)) {
        const result = await appToast.showModal({
          title: relations.incompatibleSelectionTitle,
          content: [relations.incompatibleSelectionHelp, chosen.name].join('\n')
        });
        if (!result.confirm || !orgSession.isRequestCurrent(this, request) || baseline !== JSON.stringify(this.data.ruleForm)) return;
        patch['ruleForm.' + identityField] = ''; patch['ruleForm.' + nameField] = '';
      }
      this.setData(patch);
      this.refreshRuleNatureChoices();
    },
    async confirmRuleNatureScope(values) {
      const request = orgSession.beginRequest(this, 'ruleNatureConfirmation');
      const baseline = JSON.stringify(this.data.ruleForm);
      const result = await appToast.showModal({
        title: relations.legacyScopeChangeTitle,
        content: relations.legacyScopeChangeHelp((this.data.ruleNatureList || []).filter(item => values.indexOf(item.id) >= 0).map(item => item.name))
      });
      return result.confirm && orgSession.isRequestCurrent(this, request) && baseline === JSON.stringify(this.data.ruleForm);
    },
    async validateRuleNatures(clauses) {
      const form = this.data.ruleForm;
      if (!validateScopes(this.data,form,clauses)) return false;
      if ((!form.scorerSelection || form.scorerSelection === 'conditions') && form.legacyNature
        && form.natureIds && form.natureIds.length && !await this.confirmRuleNatureScope(form.natureIds)) return false;
      if ((!form.scorerSelection || form.scorerSelection === 'conditions') && Array.isArray(form.natureIds) && !form.natureIds.length) {
        appToast.showToast({ title: relations.selectNatureRequired, icon: 'none' }); return false;
      }
      return true;
    },
    setRuleListState(ruleList = [], selectedRuleIds = this.data.selectedRuleIds, filters = this.data.ruleFilters) {
      const normalizedList = ruleList === this.data.ruleList ? ruleList : (ruleList || []).map((item) => {
        const row = buildRuleListItem(item);
        return {...row,filterPairs:filterPairs(row,this.data),scorerSummary:scopeSummary(this.data,row,false),
          objectRuleCountText:extension.objectScopeRuleCount.replace('{count}',row.ruleCount || 0)};
      });
      const ruleIdSet = new Set(normalizedList.map((item) => item.id).filter(Boolean));
      const safeSelectedRuleIds = (selectedRuleIds || [])
        .map((item) => String(item || '').trim())
        .filter((id, index, list) => id && ruleIdSet.has(id) && list.indexOf(id) === index);
      const filterOptions = buildRuleFilterOptions(normalizedList);
      const nextFilters = normalizeRuleFilters(filters || emptyRuleFilters(), filterOptions);
      const current = this.data.ruleFilters || emptyRuleFilters();
      const changed = current.department !== nextFilters.department || current.identity !== nextFilters.identity;
      const selectedRuleIdMap = createSelectedRuleIdMap(safeSelectedRuleIds);
      const markedRuleList = markSelectedRules(normalizedList, safeSelectedRuleIds);
      const ruleListView = markSelectedRules(filterRuleList(normalizedList, nextFilters), safeSelectedRuleIds);
      const visibleRuleAllSelected = ruleListView.length > 0
        && ruleListView.every((item) => selectedRuleIdMap[String(item.id || '')]);

      this.setData({
        // 手势滚动不会更新绑定值。筛选改变时交替发送两个顶端位置，勾选仍留在原行。
        ...(changed ? { ruleCategoryScrollTop: this.data.ruleCategoryScrollTop ? 0 : 0.1 } : {}),
        ruleList: markedRuleList,
        ruleListView,
        selectedRuleIds: safeSelectedRuleIds,
        selectedRuleIdMap,
        visibleRuleAllSelected,
        ruleFilters: nextFilters,
        ruleFiltersActive: nextFilters.department !== localeCopy.copy_31d4595959 || nextFilters.identity !== localeCopy.copy_31d4595959,
        ruleFilterOptions: filterOptions
      });
    },

    async loadRuleList(options = {}) {
      const request = orgSession.beginRequest(this, 'ruleList');
      const activityId = this.data.currentActivityId;
      this.setData({ rulesLoadedFor: '' });
      const silent = !!options.silent;
      // 后发的后台读取也要负责关闭被它替代的前台加载层。
      if (!silent || this._visibleRuleLoad) this._visibleRuleLoad = request;
      if (!silent) this.setLoading('rules', true);
      try {
        if (!this.data.currentActivityId) {
          this.setRuleListState([], [], emptyRuleFilters());
          return;
        }

        const result = await this.callCloud('listRateRules', {
          activityId: this.data.currentActivityId
        });
        if (!orgSession.isRequestCurrent(this, request) || this.data.currentActivityId !== activityId) return;
        if (!result || (result.status && result.status !== 'success') || !Array.isArray(result.rules)) {
          throw createResultError(result, localeCopy.copy_58d149dfbb);
        }
        if (!includesSavedRules(result.rules, options.expectedIds)) return false;
        const candidates = result.configurationCandidates || {};
        const departments = pickerList(candidates.departments);
        const departmentMap = new Map(departments.map(item => [item.id,item.name]));
        const groups = pickerList(candidates.workGroups).map(row => ({...row,departmentName:departmentMap.get(row.departmentId) || row.departmentName || ''}));
        const titles = groupLabels(groups, pickerCopy.groupWithDepartment);
        groups.forEach((row,index) => { if (titles[index] !== row.name) row.groupLabel = titles[index]; });
        const groupMap = new Map(groups.map(row => [row.id,row]));
        const objects = pickerList(candidates.objects).map(row => {
          const source = row.sourceType === 'hr.workGroups' && groupMap.get(row.sourceId);
          return source && source.departmentName
            ? { ...row, departmentId:source.departmentId, departmentName:source.departmentName } : row;
        });
        const activityRatioPolicy = result.activityUnknownRatioPolicy;
        this.setData({
          rulesLoadedFor: activityId, ruleWorkGroups:groups,
          departmentList:departments, identityList:candidates.identities || [],
          ruleTemplateList:candidates.templates || [],
          ruleNatureList: (result.configurationCandidates || {}).assignmentNatures || [],
          ruleObjects:objects,
          ruleAssignments: (result.configurationCandidates || {}).assignments || [],
          ruleActivityUnknownRatioMaxPercent: activityRatioPolicy
            ? String(activityRatioPolicy.maxPercent)
            : ''
        });
        this.refreshRuleNatureChoices();
        this.setRuleListState(result.rules, this.data.selectedRuleIds, this.data.ruleFilters);
        return true;
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || (error && error.silent)) return;
        if (!silent) {
          appToast.showToast({
            title: localeCopy.copy_58d149dfbb,
            icon: 'none'
          });
        }
        return false;
      } finally {
        if (this._visibleRuleLoad === request) {
          this._visibleRuleLoad = null;
          this.setLoading('rules', false);
        }
      }
    },

    // 只重试读取。失败期间保留旧列表，不以旧行数判断本次是否加载成功。
    async reloadRuleListWithRetry(current, expectedIds) {
      for (const delay of [0, 200, 500]) {
        if (delay) await this.wait(delay);
        if (!current()) return null;
        const loaded = await this.loadRuleList({ silent: true, expectedIds });
        if (!current()) return null;
        if (loaded === true) return true;
        if (loaded == null && this.data.rulesLoadedFor === this.data.currentActivityId
          && includesSavedRules(this.data.ruleList, expectedIds)) return true;
      }
      return false;
    },

    upsertRuleListItem(rule) {
      const item = buildRuleListItem(rule);
      if (!item.id && (!item.scorerDepartment || !item.scorerIdentity)) {
        return;
      }

      const selectedRuleIds = this.data.selectedRuleIds || [];
      const nextList = [...(this.data.ruleList || [])];
      const index = nextList.findIndex((current) => (
        (item.id && String(current.id || '') === item.id)
        || (!item.id && item.scorerDepartment && item.scorerIdentity &&
          String(current.scorerDepartment || '') === item.scorerDepartment
          && String(current.scorerIdentity || '') === item.scorerIdentity
        )
      ));
      if (index >= 0) {
        nextList[index] = {
          ...nextList[index],
          ...item
        };
      } else {
        nextList.push(item);
      }

      nextList.sort((a, b) => {
        if (a.scorerDepartment !== b.scorerDepartment) {
          return String(a.scorerDepartment || '').localeCompare(String(b.scorerDepartment || ''), 'zh-CN');
        }
        return String(a.scorerIdentity || '').localeCompare(String(b.scorerIdentity || ''), 'zh-CN');
      });

      this.setRuleListState(nextList, selectedRuleIds, this.data.ruleFilters);
    },

    async reloadRuleListAfterSave(savedRule, current = () => true) {
      if (!current()) return null;
      // 首次重读前仍有等待时间，先作废提交前的读取，避免旧列表盖住刚保存的行。
      orgSession.beginRequest(this, 'ruleList');
      this.upsertRuleListItem(savedRule);
      const expectedId = String((savedRule && savedRule.id) || '').trim();
      const expectedDepartment = String((savedRule && savedRule.scorerDepartment) || '').trim();
      const expectedIdentity = String((savedRule && savedRule.scorerIdentity) || '').trim();
      const retryDelays = [120, 300, 600];
      for (let i = 0; i < retryDelays.length; i += 1) {
        await this.wait(retryDelays[i]);
        if (!current()) return null;
        const loaded = await this.loadRuleList({ silent: true });
        if (!current()) return null;
        // 新行可能来自本地预先写入。只有本次读取成功才能认定已经刷新。
        if (loaded !== true) continue;
        const matched = (this.data.ruleList || []).find((item) => (
          (expectedId && String(item.id || '') === expectedId)
          || (!expectedId && expectedDepartment && expectedIdentity &&
            String(item.scorerDepartment || '') === expectedDepartment
            && String(item.scorerIdentity || '') === expectedIdentity
          )
        ));
        if (matched && (matched.clauses || []).length) return true;
      }
      if (!current()) return null;
      this.upsertRuleListItem(savedRule);
      return false;
    },

    onRuleFieldInput(e) {
      const { field } = e.currentTarget.dataset;
      const value = e.detail.value.trim();
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          [field]: value
        }
      });
    },

    onUnknownRatioRuleEditorUpdate(e) {
      if (this.data.loadingMap.saveRule) return;
      const detail = e.detail || {};
      if (detail.field === 'clauseAll') {
        this.setData({
          ruleForm: {
            ...this.data.ruleForm,
            clauseUnknownRatioMaxPercent: String(detail.value || '').trim()
          }
        });
        return;
      }
      if (detail.field === 'scorerTotal') {
        this.setData({
          ruleForm: {
            ...this.data.ruleForm,
            scorerUnknownRatioMaxPercent: String(detail.value || '').trim()
          }
        });
        return;
      }
      if (detail.field === 'activityTotal') {
        this.setData({
          ruleActivityUnknownRatioMaxPercent: String(detail.value || '').trim()
        });
        return;
      }
      if (detail.field === 'policies' && Array.isArray(detail.value)) {
        this.setData({
          ruleForm: {
            ...this.data.ruleForm,
            clauseUnknownRatioSubsetPolicies: detail.value
          }
        });
      }
    },

    onClauseScopeChange(e) {
      const option = this.data.scopeOptions[Number(e.detail.value)];
      const form = this.data.ruleForm;
      if (!option || displayClauseScope(form) === option.value) return;
      this.setData({
        'ruleForm.clauseScope':option.value,
        'ruleForm.clauseScopeLabel':option.label,
        'ruleForm.clauseTargetCriteria':form.clauseScope === 'assignments'
          ? form.clauseTargetCriteria || emptyRuleForm(true).clauseTargetCriteria : targetCriteria(form),
        'ruleForm.clauseTargetIdentityId':'','ruleForm.clauseTargetIdentity':'',
        'ruleForm.clauseNatureIds':null
      });
      this.refreshRuleNatureChoices();
    },

    openScorerTaskPage() {
      if (!this.data.currentActivityId) {
        appToast.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }
      navigateToTrustedRoute(`/subpackages/scoring/pages/scorerTasks/scorerTasks?activityId=${encodeURIComponent(this.data.currentActivityId)}&activityName=${encodeURIComponent(this.data.currentActivityName || '')}`);
    },

    onClauseRequireAllCompleteChange(e) {
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauseRequireAllComplete: !!e.detail.value
        }
      });
    },

    onAllowSelfAssessmentChange(e) {
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          allowSelfAssessment: !!e.detail.value
        }
      });
    },

    onTemplateModeChange(event) {
      const mode = event.currentTarget.dataset.mode;
      if (!['subjective', 'objective'].includes(mode) || this.data.loadingMap.saveRule || this.data.loadingMap.batchSaveRules) return;
      if (!canChangeRule(this, this.data.ruleForm.id ? 'update' : 'create')) return showActionIssue('forbidden');
      this.setData({ 'ruleForm.clauseTemplateMode': mode });
    },

    onCalculationMethodChange(e) {
      const methods = ['weighted_average', 'trim_extremes'];
      const method = methods[e.detail.value];
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauseCalculationMethod: method
        }
      });
    },

    resetRuleClauseDraft(clauses, visible) {
      const object = this.data.currentActivityTargetKind === 'object';
      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: {
          ...this.data.ruleForm, ...emptyTemplateDraft(), clauses,
          clauseNatureIds: null, clauseTargetCriteria: emptyRuleForm(true).clauseTargetCriteria,
          clauseTargetAssignmentIds: [], clauseObjectIds: [], clauseGroupNames: [],
          clauseScope: object ? 'all_objects' : 'criteria',
          clauseScopeLabel: object ? extension.allObjects : scopeCopy.conditions,
          clauseTargetIdentityId: '', clauseTargetIdentity: '', clauseRequireAllComplete: false,
          clauseUnknownRatioMaxPercent: '', clauseUnknownRatioSubsetPolicies: [],
          clauseEditingIndex: -1, clauseTemplateConfigs: [],
          isRuleClauseEditorVisible: visible, isTemplateConfigEditorVisible: false
        }
      });
      this.refreshRuleNatureChoices();
    },

    openNewRuleClauseEditor() {
      this.resetRuleClauseDraft(this.data.ruleForm.clauses, true);
      revealScoringEditor(this, '#scoring-rule-clause-editor');
    },

    openTemplateConfigEditor() {
      this.setData({
        clauseTemplateInlineEditIndex: this.data.ruleForm.clauseTemplateConfigs.length,
        ruleForm: { ...this.data.ruleForm, ...emptyTemplateDraft() }
      });
      revealInlineTemplateEditor(this);
    },

    startCreateRuleCategory() {
      this._ruleEditorVersion = (this._ruleEditorVersion || 0) + 1;
      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: emptyRuleForm(true),
        draggingClauseTemplateIndex: -1
      });
      this.refreshRuleNatureChoices();
      revealScoringEditor(this, '#scoring-rule-editor');
    },

    onRuleScorerDepartmentChange(e) {
      const index = Number(e.detail.value);
      const departmentObj = this.data.departmentList[index] || {};
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          scorerDepartmentId: departmentObj.id || '',
          scorerDepartment: departmentObj.name || ''
        }
      });
    },

    onRuleScorerIdentityChange(e) {
      const index = Number(e.detail.value);
      const identityObj = this.data.ruleScorerIdentities[index] || {};
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          scorerIdentityId: identityObj.id || '',
          scorerIdentity: identityObj.name || ''
        }
      });
    },

    onRuleTargetIdentityChange(e) {
      const index = Number(e.detail.value);
      const identityObj = this.data.ruleTargetIdentities[index] || {};
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauseTargetIdentityId: identityObj.id || '',
          clauseTargetIdentity: identityObj.name || ''
        }
      });
    },

    onRuleFilterChange(e) {
      const { field } = e.currentTarget.dataset;
      const optionKey = field === 'identity' ? 'identities' : 'departments';
      const options = (this.data.ruleFilterOptions || {})[optionKey] || [localeCopy.copy_31d4595959];
      const value = options[Number(e.detail.value)] || localeCopy.copy_31d4595959;
      const nextFilters = {
        ...(this.data.ruleFilters || emptyRuleFilters()),
        [field]: value
      };
      this.setRuleListState(this.data.ruleList, this.data.selectedRuleIds, nextFilters);
    },

    resetRuleFilters() {
      this.setRuleListState(this.data.ruleList, this.data.selectedRuleIds, emptyRuleFilters());
    },

    toggleRuleSelection(e) {
      const { id } = e.currentTarget.dataset;
      const targetId = String(id || '').trim();
      if (!targetId || !requireRuleSelection(this)) return;
      if (!this.data.ruleListView.some(row => String(row.id) === targetId)) return showActionIssue('changed');

      const selectedRuleIds = new Set((this.data.selectedRuleIds || []).map((item) => String(item)));
      if (selectedRuleIds.has(targetId)) {
        selectedRuleIds.delete(targetId);
      } else {
        selectedRuleIds.add(targetId);
      }

      const nextSelectedRuleIds = [...selectedRuleIds];
      this.setRuleListState(this.data.ruleList, nextSelectedRuleIds, this.data.ruleFilters);
    },

    toggleSelectAllRules() {
      if (!requireRuleSelection(this)) return;
      const visibleRuleIds = (this.data.ruleListView || []).map((item) => item.id).filter(Boolean);
      if (!visibleRuleIds.length) {
        return;
      }

      const selectedSet = new Set((this.data.selectedRuleIds || []).map((item) => String(item)));
      const isVisibleAllSelected = visibleRuleIds.every((id) => selectedSet.has(String(id)));
      visibleRuleIds.forEach((id) => {
        if (isVisibleAllSelected) {
          selectedSet.delete(String(id));
        } else {
          selectedSet.add(String(id));
        }
      });
      this.setRuleListState(this.data.ruleList, [...selectedSet], this.data.ruleFilters);
    },

    reverseSelectVisibleRules() {
      if (!requireRuleSelection(this)) return;
      const visibleRuleIds = (this.data.ruleListView || []).map((item) => item.id).filter(Boolean);
      if (!visibleRuleIds.length) {
        return;
      }

      const selectedSet = new Set((this.data.selectedRuleIds || []).map((item) => String(item)));
      visibleRuleIds.forEach((id) => {
        const textId = String(id);
        if (selectedSet.has(textId)) {
          selectedSet.delete(textId);
        } else {
          selectedSet.add(textId);
        }
      });
      this.setRuleListState(this.data.ruleList, [...selectedSet], this.data.ruleFilters);
    },

    async applyClausesToSelectedRules() {
      const busy = this.data.loadingMap || {};
      if (busy.saveRule || busy.batchSaveRules || busy.generateRules) return;
      if (this._savingCategory && orgSession.isRequestCurrent(this, this._savingCategory)) return;
      if (!canChangeRule(this, 'update')) return showActionIssue('forbidden');
      const selectedRules = (this.data.ruleList || []).filter((item) => (this.data.selectedRuleIds || []).includes(item.id));
      const clauseResult = buildRuleClausesForBatchApply(this.data.ruleForm);
      const clauses = clauseResult.clauses || [];
      if (!validateScopes(this.data,null,clauses)
        || selectedRules.some(rule => !validateScopes(this.data,rule,[]))) return;
      const currentActivity = (this.data.activityList || []).find((item) => item.id === this.data.currentActivityId);

      if (!this.data.currentActivityId || !currentActivity) {
        appToast.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }

      if (!selectedRules.length) {
        appToast.showToast({
          title: localeCopy.copy_78e3986a7f,
          icon: 'none'
        });
        return;
      }

      if (!clauseResult.ok) {
        appToast.showToast({
          title: clauseResult.message || localeCopy.copy_30a324d851,
          icon: 'none'
        });
        return;
      }
      const request = orgSession.beginRequest(this, 'batchSaveRules');
      this._savingBatch = request;
      const activityId = currentActivity.id;
      const current = () => this.data.currentActivityId === activityId && orgSession.isRequestCurrent(this, request);
      let committed = false;
      this.setLoading('batchSaveRules', true);
      appToast.showLoading({ title: localeCopy.copy_20c9187fe4, mask: true });
      try {
        const hasSubjective = utils.hasSubjectiveRuleClause(clauses);
        const rules = selectedRules.map((rule) => ({
            id: rule.id,
            ...scorerFields(rule),
            activityId,
            activityName: currentActivity.name || '',
            scorerUnknownRatioPolicy: hasSubjective ? rule.scorerUnknownRatioPolicy || null : null,
            allowSelfAssessment: rule.allowSelfAssessment !== false,
            clauses,
            mode: 'replace'
          }));
        const result = await this.callRuleSaveWithRescore('batchSaveRateRules', { rules });
        if (!current() || result === null) return;
        if (!result || !result.status) return showActionIssue('unknown');
        if (result.status !== 'success') {
          return appToast.showToast({ title: result.message || localeCopy.copy_78ad9dc82c, icon: 'none' });
        }
        const ids = new Set(rules.map(rule => rule.id));
        if (result.count !== rules.length || !Array.isArray(result.ids) || result.ids.length !== rules.length
            || !result.ids.every(id => ids.delete(id))) return showActionIssue('unknown');
        committed = true;
        const loaded = await this.reloadRuleListWithRetry(current, result.ids);
        if (!current()) return;
        if (loaded !== true) return appToast.showModal({ content: ruleFeedback.saveRefreshFailed, showCancel: false });
        appToast.showToast({ title: localeCopy.copy_3bf6e80d99, icon: 'success' });
      } catch (error) {
        if (!current() || (error && error.silent)) return;
        if (committed) return appToast.showModal({ content: ruleFeedback.saveRefreshFailed, showCancel: false });
        showActionIssue('unknown');
      } finally {
        if (this._savingBatch === request) {
          this._savingBatch = null;
          appToast.hideLoading();
          this.setLoading('batchSaveRules', false);
        }
      }
    },

    onRuleTemplateChange(e) {
      const index = Number(e.detail.value);
      const template = this.data.ruleTemplateList[index];
      if (!template) {
        return;
      }

      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauseTemplateId: template.id,
          clauseTemplateName: template.name
        }
      });
    },

    addClauseTemplateConfig() {
    const {
      clauseTemplateId,
      clauseTemplateName,
      clauseTemplateWeight,
      clauseTemplateConfigEditingIndex,
      clauseTemplateConfigs
    } = this.data.ruleForm;

      if (!clauseTemplateId) {
        appToast.showToast({
          title: localeCopy.copy_0752b95158,
          icon: 'none'
        });
        return;
      }

      const weight = Number(clauseTemplateWeight);
      if (!Number.isFinite(weight) || weight <= 0) {
        appToast.showToast({
          title: extension.templateWeightToast,
          icon: 'none'
        });
        return;
      }

      const sortOrderValue = clauseTemplateConfigEditingIndex >= 0 && clauseTemplateConfigs[clauseTemplateConfigEditingIndex]
        ? Number(clauseTemplateConfigs[clauseTemplateConfigEditingIndex].sortOrder) || (clauseTemplateConfigEditingIndex + 1)
        : clauseTemplateConfigs.length + 1;

      const nextConfig = {
        templateId: clauseTemplateId,
        templateName: clauseTemplateName,
        weight: String(weight),
        sortOrder: String(sortOrderValue),
        ...utils.templateDraftFields(this.data.ruleForm)
      };

      const exists = clauseTemplateConfigs.some((item, index) => (
        index !== clauseTemplateConfigEditingIndex &&
        item.templateId === nextConfig.templateId
      ));

      if (exists) {
        appToast.showToast({
          title: localeCopy.copy_6a36edd369,
          icon: 'none'
        });
        return;
      }

      const nextConfigs = [...clauseTemplateConfigs];
      if (clauseTemplateConfigEditingIndex >= 0 && nextConfigs[clauseTemplateConfigEditingIndex]) {
        nextConfigs[clauseTemplateConfigEditingIndex] = nextConfig;
      } else {
        nextConfigs.push(nextConfig);
      }

      nextConfigs.sort((a, b) => Number(a.sortOrder) - Number(b.sortOrder));
      const normalizedNextConfigs = refreshTemplateConfigSortOrder(nextConfigs);

      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          ...utils.templatePolicyPatch(this.data.ruleForm, normalizedNextConfigs),
          clauseTemplateConfigs: normalizedNextConfigs,
          clauseTemplateId: '',
          clauseTemplateMode: 'subjective',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseTemplateConfigEditingIndex: -1,
          isTemplateConfigEditorVisible: false
        }
      });
    },

    editClauseTemplateConfig(e) {
      const index = Number(e.currentTarget.dataset.index);
      const targetConfig = this.data.ruleForm.clauseTemplateConfigs[index];
      if (!targetConfig) {
        return;
      }

      this.setData({
        clauseTemplateInlineEditIndex: index,
        ruleForm: {
          ...this.data.ruleForm,
          clauseTemplateId: targetConfig.templateId || '',
          clauseTemplateMode: targetConfig.mode === 'objective' ? 'objective' : 'subjective',
          clauseTemplateName: targetConfig.templateName || '',
          clauseTemplateWeight: String(targetConfig.weight || '1'),
          clauseTemplateOrder: String(targetConfig.sortOrder || ''),
          clauseCalculationMethod: targetConfig.calculationMethod || 'weighted_average',
          clauseTrimHighCount: Number(targetConfig.trimHighCount || 0),
          clauseTrimLowCount: Number(targetConfig.trimLowCount || 0),
          clauseTemplateConfigEditingIndex: index
        }
      });
      revealInlineTemplateEditor(this);
    },

    // 先用原行引用跟踪正在编辑的模板，再重建序号。草稿本身可能已经换选了另一份模板。
    buildClauseTemplateListPatch(next) {
      const form = this.data.ruleForm;
      const configs = form.clauseTemplateConfigs;
      const editing = configs[form.clauseTemplateConfigEditingIndex];
      const index = editing ? next.indexOf(editing) : -1;
      const adding = !editing && this.data.clauseTemplateInlineEditIndex === configs.length;
      return {
        clauseTemplateInlineEditIndex: adding ? next.length : index,
        ruleForm: {
          ...form,
          ...(editing && index < 0 ? emptyTemplateDraft() : {}),
          clauseTemplateConfigs: refreshTemplateConfigSortOrder(next),
          clauseTemplateConfigEditingIndex: index,
          clauseTemplateOrder: index < 0 ? '' : String(index + 1)
        }
      };
    },

    removeClauseTemplateConfig(e) {
      const index = Number(e.currentTarget.dataset.index);
      const configs = this.data.ruleForm.clauseTemplateConfigs;
      if (!configs[index]) return;
      const patch = this.buildClauseTemplateListPatch(configs.filter((_, i) => i !== index));
      Object.assign(patch.ruleForm, utils.templatePolicyPatch(this.data.ruleForm, patch.ruleForm.clauseTemplateConfigs));
      this.setData(patch);
    },

    moveClauseTemplateConfigUp(e) {
      const index = Number(e.currentTarget.dataset.index);
      const configs = this.data.ruleForm.clauseTemplateConfigs;
      if (!configs[index] || index <= 0) return;
      this.setData(this.buildClauseTemplateListPatch(moveItem(configs, index, index - 1)));
    },

    moveClauseTemplateConfigDown(e) {
      const index = Number(e.currentTarget.dataset.index);
      const configs = this.data.ruleForm.clauseTemplateConfigs;
      if (!configs[index] || index >= configs.length - 1) return;
      this.setData(this.buildClauseTemplateListPatch(moveItem(configs, index, index + 1)));
    },

    saveClauseTemplateConfigInline() {
      const {
        clauseTemplateId,
        clauseTemplateName,
        clauseTemplateWeight,
        clauseTemplateConfigs
      } = this.data.ruleForm;
      const editIndex = this.data.clauseTemplateInlineEditIndex;

      if (!clauseTemplateId) {
        appToast.showToast({ title: localeCopy.copy_0752b95158, icon: 'none' });
        return;
      }

      const weight = Number(clauseTemplateWeight);
      if (!Number.isFinite(weight) || weight <= 0) {
        appToast.showToast({ title: extension.templateWeightToast, icon: 'none' });
        return;
      }

      const isAdd = editIndex >= clauseTemplateConfigs.length;
      const sortOrderValue = isAdd
        ? clauseTemplateConfigs.length + 1
        : Number(clauseTemplateConfigs[editIndex].sortOrder) || (editIndex + 1);

      const nextConfig = {
        templateId: clauseTemplateId,
        templateName: clauseTemplateName,
        weight: String(weight),
        sortOrder: String(sortOrderValue),
        ...utils.templateDraftFields(this.data.ruleForm)
      };

      const exists = clauseTemplateConfigs.some((item, idx) => (
        idx !== editIndex && item.templateId === nextConfig.templateId
      ));

      if (exists) {
        appToast.showToast({ title: localeCopy.copy_6a36edd369, icon: 'none' });
        return;
      }

      const nextConfigs = [...clauseTemplateConfigs];
      if (isAdd) {
        nextConfigs.push(nextConfig);
      } else {
        nextConfigs[editIndex] = nextConfig;
      }

      nextConfigs.sort((a, b) => Number(a.sortOrder) - Number(b.sortOrder));
      const normalizedNextConfigs = refreshTemplateConfigSortOrder(nextConfigs);

      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: {
          ...this.data.ruleForm,
          ...utils.templatePolicyPatch(this.data.ruleForm, normalizedNextConfigs),
          clauseTemplateConfigs: normalizedNextConfigs,
          clauseTemplateId: '',
          clauseTemplateMode: 'subjective',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseTemplateConfigEditingIndex: -1
        }
      });
    },

    cancelClauseTemplateConfigInline() {
      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: { ...this.data.ruleForm, ...emptyTemplateDraft() }
      });
    },

    cancelClauseTemplateConfigEdit() {
      this.cancelClauseTemplateConfigInline();
    },

    async addRuleClause() {
      const {
        clauseScope,
        clauseEditingIndex,
        clauseTemplateConfigs,
        clauses
      } = this.data.ruleForm;
      if(clauseScope==='specific_objects'&&!(this.data.ruleForm.clauseObjectIds || []).length){appToast.showToast({title:extension.objectsRequired,icon:'none'});return;}
      if(clauseScope==='object_groups'&&!(this.data.ruleForm.clauseGroupNames || []).length){appToast.showToast({title:extension.objectGroupsRequired,icon:'none'});return;}
      if (!clauseTemplateConfigs.length && !this.data.ruleForm.clauseTemplateId) {
        appToast.showToast({ title: localeCopy.copy_0752b95158, icon: 'none' });
        return;
      }
      const built = buildRuleClausesForSave({ ...this.data.ruleForm, clauses: [], clauseEditingIndex: -1 });
      if (!built.ok || !built.clauses.length) {
        appToast.showToast({ title: built.message || localeCopy.copy_0752b95158, icon: 'none' });
        return;
      }
      const nextClause = built.clauses[0];
      if (!validateScopes(this.data,null,[nextClause])) return;

      const exists = clauses.some((item, index) => (
        index !== clauseEditingIndex &&
        item.scopeType === nextClause.scopeType &&
        JSON.stringify(item.targetCriteria) === JSON.stringify(nextClause.targetCriteria) &&
        JSON.stringify(item.targetAssignmentIds) === JSON.stringify(nextClause.targetAssignmentIds) &&
        JSON.stringify(item.natureIds) === JSON.stringify(nextClause.natureIds) &&
        item.targetIdentityId === nextClause.targetIdentityId &&
        JSON.stringify(item.objectIds || [])===JSON.stringify(nextClause.objectIds) && JSON.stringify(item.groupNames || [])===JSON.stringify(nextClause.groupNames) &&
        JSON.stringify(item.templateConfigs || []) === JSON.stringify(nextClause.templateConfigs)
      ));

      if (exists) {
        appToast.showToast({
          title: localeCopy.copy_7aed7111ba,
          icon: 'none'
        });
        return;
      }

      const nextClauses = [...clauses];
      if (clauseEditingIndex >= 0 && nextClauses[clauseEditingIndex]) {
        nextClauses[clauseEditingIndex] = nextClause;
      } else {
        nextClauses.push(nextClause);
      }

      this.resetRuleClauseDraft(nextClauses, false);
    },

    removeRuleClause(e) {
      const index = Number(e.currentTarget.dataset.index);
      const form = this.data.ruleForm;
      if (!form.clauses[index]) return;
      const clauses = form.clauses.filter((_, i) => i !== index);
      if (form.clauseEditingIndex === index) return this.resetRuleClauseDraft(clauses, false);
      const nextIndex = form.clauseEditingIndex > index ? form.clauseEditingIndex - 1 : form.clauseEditingIndex;
      this.setData({ ruleForm: { ...form, clauses, clauseEditingIndex: nextIndex } });
      this.refreshRuleNatureChoices();
    },

    editRuleClause(e) {
      const index = Number(e.currentTarget.dataset.index);
      const targetClause = this.data.ruleForm.clauses[index];
      if (!targetClause) {
        return;
      }
      const normalizedClause = normalizeClauseForEdit(targetClause);
      const clauseRatioPolicies = normalizedClause.unknownRatioPolicies || [];
      const clauseAllPolicy = clauseRatioPolicies.find(policy => policy.scopeType === 'clause_all');

      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: {
          ...this.data.ruleForm,
          clauseTargetCriteria:targetClause.targetCriteria || emptyRuleForm(true).clauseTargetCriteria,
          clauseTargetAssignmentIds:(targetClause.targetAssignmentIds || []).slice(),
          clauseScope: targetClause.scopeType || RULE_SCOPE_OPTIONS[0].value,
          clauseNatureIds: targetClause.natureIds || null,clauseObjectIds:(targetClause.objectIds || []).slice(),clauseGroupNames:(targetClause.groupNames || []).slice(),
          clauseScopeLabel: getScopeLabel(targetClause.scopeType),
          clauseTargetIdentityId: targetClause.targetIdentityId || '',
          clauseTargetIdentity: targetClause.targetIdentity || '',
          clauseRequireAllComplete: targetClause.requireAllComplete === true,
          clauseUnknownRatioMaxPercent: clauseAllPolicy ? String(clauseAllPolicy.maxPercent) : '',
          clauseUnknownRatioSubsetPolicies: clauseRatioPolicies
            .filter(policy => policy.scopeType === 'clause_templates')
            .map(policy => ({
              maxPercent: String(policy.maxPercent),
              templateIds: (policy.templateIds || []).slice()
            })),
          clauseTemplateId: '',
          clauseTemplateMode: 'subjective',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseTemplateConfigEditingIndex: -1,
          clauseTemplateConfigs: refreshTemplateConfigSortOrder(normalizedClause.templateConfigs),
          clauseEditingIndex: index,
          isRuleClauseEditorVisible: true,
          isTemplateConfigEditorVisible: false
        }
      });
      this.refreshRuleNatureChoices();
      revealScoringEditor(this, '#scoring-rule-clause-editor');
    },

    cancelRuleClauseEdit() {
      this.resetRuleClauseDraft(this.data.ruleForm.clauses, false);
    },

    editRule(e) {
      if (!canChangeRule(this, 'update')) return showActionIssue('forbidden');
      this._ruleEditorVersion = (this._ruleEditorVersion || 0) + 1;
      const { id, index } = e.currentTarget.dataset;
      const targetId = String(id || '').trim();
      const target = targetId
        ? (this.data.ruleList || []).find((item) => String(item.id || '') === targetId)
        : this.data.ruleList[Number(index)];
      if (!target) {
        return;
      }

      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: {
          id: target.id,scorerSelection:target.scorerSelection || 'conditions',scorerAssignmentIds:(target.scorerAssignmentIds || []).slice(),
          scorerCriteria:scorerCriteria(target),
          natureIds: target.natureIds || null,
          legacyNature: target.natureIds == null,
          clauseNatureIds:null,clauseTargetCriteria:emptyRuleForm(true).clauseTargetCriteria,clauseTargetAssignmentIds:[],
          scorerDepartmentId: target.scorerDepartmentId || '',
          scorerDepartment: target.scorerDepartment || '',
          scorerIdentityId: target.scorerIdentityId || '',
          scorerIdentity: target.scorerIdentity || '',
          allowSelfAssessment: target.allowSelfAssessment !== false,
          scorerUnknownRatioMaxPercent: target.scorerUnknownRatioPolicy
            ? String(target.scorerUnknownRatioPolicy.maxPercent)
            : '',
          clauseScope: this.data.currentActivityTargetKind==='object'?'all_objects':'criteria',clauseObjectIds:[],clauseGroupNames:[],
          clauseScopeLabel: this.data.currentActivityTargetKind==='object'?extension.allObjects:scopeCopy.conditions,
          clauseTargetIdentity: '',
          clauseRequireAllComplete: false,
          clauseUnknownRatioMaxPercent: '',
          clauseUnknownRatioSubsetPolicies: [],
          clauseTemplateId: '',
          clauseTemplateMode: 'subjective',
          clauseTemplateName: '',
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
          clauses: (target.clauses || []).map((item) => normalizeClauseForEdit(item))
        },
        activeTab: 'rules'
      });
      this.refreshRuleNatureChoices();
      revealScoringEditor(this, '#scoring-rule-editor');
    },

    async callRuleSaveWithRescore(name, request) {
      const session = orgSession.beginRequest(this, 'ruleSave');
      const activityId = this.data.currentActivityId;
      const current = () => this.data.currentActivityId === activityId && orgSession.isRequestCurrent(this, session);
      const action = name === 'batchSaveRateRules' || request.id ? 'update' : 'create';
      let payload = request;
      while (true) {
        const result = await this.callCloud(name, payload);
        if (!current()) return null;
        if (!result) return undefined;
        if (result.status !== 'rescore_required') {
          if (result.status === 'success') notifyRuleChange(this);
          return result;
        }
        appToast.hideLoading();
        const impact = result.impact || {};
        const confirmed = await new Promise((resolve) => {
          appToast.showModal({
            title: extension.rescoreRequiredTitle,
            content: extension.rescoreRequiredBody(impact),
            confirmText: extension.rescoreRequiredConfirm,
            cancelText: ruleCommon.actions.cancel,
            success: (modalResult) => resolve(!!modalResult.confirm),
            fail: () => resolve(false)
          });
        });
        if (!confirmed || !current()) return null;
        if (!canChangeRule(this, action)) {
          showActionIssue('forbidden');
          return null;
        }
        payload = {
          ...request,
          confirmRescore: true,
          rescoreToken: impact.rescoreToken
        };
      }
    },

    async saveRuleCategory() {
      if (!canChangeRule(this, this.data.ruleForm.id ? 'update' : 'create')) return showActionIssue('forbidden');
      const busy = this.data.loadingMap || {};
      if (busy.saveRule || busy.batchSaveRules || busy.generateRules || this.data.ruleScorerPicker || this.data.ruleObjectPicker) return;
      if (this._savingCategory && orgSession.isRequestCurrent(this, this._savingCategory)) return;

      // 在异步校验之前占用本次保存，避免双击产生两次新建。
      const request = orgSession.beginRequest(this, 'saveRuleCategory');
      this._savingCategory = request;
      const activityId = this.data.currentActivityId;
      const draft = JSON.stringify(this.data.ruleForm);
      const editor = this._ruleEditorVersion;
      const current = () => this.data.currentActivityId === activityId && orgSession.isRequestCurrent(this, request);
      const sameDraft = () => this._ruleEditorVersion === editor && JSON.stringify(this.data.ruleForm) === draft;
      let sending = false;
      let committed = false;
      try {
        const { id, scorerDepartmentId, scorerIdentityId } = this.data.ruleForm;
        const clauseResult = buildRuleClausesForSave(this.data.ruleForm);
        const clauses = clauseResult.clauses || [];
        if (!await this.validateRuleNatures(clauses) || !current()) return;
        if (!sameDraft()) return showActionIssue('changed');
        const currentActivity = (this.data.activityList || []).find((item) => item.id === this.data.currentActivityId);
        if (!this.data.currentActivityId || !currentActivity) {
          appToast.showToast({
            title: localeCopy.copy_4e36c10a9e,
            icon: 'none'
          });
          return;
        }

        if ((!this.data.ruleForm.scorerSelection || this.data.ruleForm.scorerSelection === 'conditions') && (!scorerDepartmentId || !scorerIdentityId)) {
          appToast.showToast({
            title: localeCopy.copy_f6ace868f2,
            icon: 'none'
          });
          return;
        }

        if (!clauseResult.ok) {
          appToast.showToast({
            title: clauseResult.message || localeCopy.copy_b9e48da987,
            icon: 'none'
          });
          return;
        }
        const scorerRatioResult = buildScorerUnknownRatioPolicy(
          this.data.ruleForm.scorerUnknownRatioMaxPercent, clauses);
        if (!scorerRatioResult.ok) {
          appToast.showToast({ title: scorerRatioResult.message, icon: 'none' });
          return;
        }
        if (!canChangeRule(this, id ? 'update' : 'create')) return showActionIssue('forbidden');
        const payload = {
          id,
          ...scorerFields(this.data.ruleForm),
          activityId,
          activityName: currentActivity.name || '',
          allowSelfAssessment: this.data.ruleForm.allowSelfAssessment,
          scorerUnknownRatioPolicy: scorerRatioResult.policy,
          clauses
        };
        this.setLoading('saveRule', true);
        sending = true;
        const result = await this.callRuleSaveWithRescore('saveRateRule', payload);
        if (!current() || result === null) return;
        if (!result || !result.status) return showActionIssue('unknown');
        if (result.status !== 'success') {
          return appToast.showToast({ title: result.message || localeCopy.copy_215e3c57da, icon: 'none' });
        }
        committed = true;
        const saved = result.rule || { ...payload, id: result.id || id };
        let refreshed;
        try {
          refreshed = await this.reloadRuleListAfterSave(saved, current);
        } catch (error) {
          refreshed = false;
        }
        if (!current()) return;
        // 只清空这次已提交的草稿，新建、切换和继续编辑的内容都要保留。
        if (sameDraft() && !this.data.ruleObjectPicker && !this.data.ruleScorerPicker) {
          this.setData({ clauseTemplateInlineEditIndex: -1, ruleForm: emptyRuleForm(true) });
          this.refreshRuleNatureChoices();
        } else if (!id && saved.id && editor === this._ruleEditorVersion && !this.data.ruleForm.id) {
          // 同一份新建草稿已得到编号，后续修改必须更新该条。另开的草稿保持独立。
          this.setData({ 'ruleForm.id': saved.id });
        }
        if (refreshed === false) return appToast.showModal({ content: ruleFeedback.saveRefreshFailed, showCancel: false });
        appToast.showToast({ title: localeCopy.copy_d2758f01a6, icon: 'success' });
      } catch (error) {
        if (!current() || (error && error.silent)) return;
        if (committed) return appToast.showModal({ content: ruleFeedback.saveRefreshFailed, showCancel: false });
        showActionIssue(sending ? 'unknown' : 'changed');
      } finally {
        if (this._savingCategory === request) {
          this._savingCategory = null;
          // 页面临时隐藏会使原请求失效，仍需释放它自己的按钮，不能解锁后一次保存。
          if (sending) this.setLoading('saveRule', false);
        }
      }
    },

    async saveActivityUnknownRatioPolicy() {
      if (this.data.loadingMap.saveActivityUnknownRatioPolicy) return;
      if (!canChangeRule(this, 'update') && !canChangeRule(this, 'create')) return showActionIssue('forbidden');
      if (!this.data.currentActivityId) return showActionIssue('changed');
      const ratio = buildScorerUnknownRatioPolicy(this.data.ruleActivityUnknownRatioMaxPercent);
      if (!ratio.ok) {
        appToast.showToast({ title: ratio.message, icon: 'none' });
        return;
      }
      this.setLoading('saveActivityUnknownRatioPolicy', true);
      try {
        const result = await this.callCloud('saveActivityUnknownRatioPolicy', {
          activityId: this.data.currentActivityId,
          maxPercent: ratio.policy ? ratio.policy.maxPercent : null
        });
        if (result.status !== 'success') {
          appToast.showToast({ title: result.message || localeCopy.copy_215e3c57da, icon: 'none' });
          return;
        }
        const policy = result.policy || null;
        this.setData({
          ruleActivityUnknownRatioMaxPercent: policy ? String(policy.maxPercent) : ''
        });
        if (typeof this.invalidateScoreResultsCache === 'function') {
          this.invalidateScoreResultsCache();
        }
        appToast.showToast({ title: localeCopy.copy_d2758f01a6, icon: 'success' });
      } catch (error) {
        appToast.showToast({ title: localeCopy.copy_215e3c57da, icon: 'none' });
      } finally {
        this.setLoading('saveActivityUnknownRatioPolicy', false);
      }
    },

    generateRuleCategories() {
      return this.generateRuleCategoriesFinal();
    },

    generateRuleCategoriesSafe() {
      return this.generateRuleCategoriesFinal();
    },

    async generateRuleCategoriesFinal() {
      if (!canChangeRule(this, 'create')) return showActionIssue('forbidden');
      const busy = this.data.loadingMap || {};
      if (busy.saveRule || busy.batchSaveRules || busy.generateRules) return;
      const activityId = this.data.currentActivityId;
      if (!activityId) return appToast.showToast({ title: localeCopy.copy_4e36c10a9e, icon: 'none' });
      const request = orgSession.beginRequest(this, 'generateRules');
      const current = () => orgSession.isRequestCurrent(this, request) && this.data.currentActivityId === activityId;
      this.setLoading('generateRules', true);
      appToast.showLoading({ title: localeCopy.copy_bb6f1ef281, mask: true });
      let generated = '';
      try {
        const result = await this.callCloud('generateRateTargetRules', { activityId });
        if (!current()) return;
        if (!result || result.status !== 'success') {
          if (!result || !result.status) return showActionIssue('unknown');
          return appToast.showModal({ content: result.message || localeCopy.copy_9662ceba48, showCancel: false });
        }
        generated = result.createdCount == null ? localeCopy.copy_7ca6a5ec8a
          : localeFormat(localeCopy.copy_2143a01760, [result.createdCount]);
        notifyRuleChange(this);
        const loaded = await this.reloadRuleListWithRetry(current);
        if (!current() || loaded == null) return;
        if (loaded) appToast.showToast({ title: generated, icon: 'success' });
        else appToast.showModal({ title: generated, content: localeCopy.copy_58d149dfbb, showCancel: false });
      } catch (error) {
        if (!current() || (error && error.silent)) return;
        if (generated) appToast.showModal({ title: generated, content: localeCopy.copy_58d149dfbb, showCancel: false });
        else showActionIssue('unknown');
      } finally {
        if (orgSession.isRequestCurrent(this, request)) {
          appToast.hideLoading();
          this.setLoading('generateRules', false);
        }
      }
    },

    async saveRule() {
      return this.saveRuleCategory();
    },

    deleteRule(e) {
      if (!canChangeRule(this, 'delete')) return showActionIssue('forbidden');
      const { id } = e.currentTarget.dataset;
      const request = orgSession.beginRequest(this, 'deleteRuleConfirmation');
      const row = (this.data.ruleList || []).find(rule => rule.id === id);
      appToast.showModal({
        title: localeCopy.copy_492761e445,
        content: [row && scopeConfirmation(row.scorerSummary),localeCopy.copy_06219d4706].filter(Boolean).join('\n'),
        success: async (res) => {
          if (!res.confirm || !orgSession.isRequestCurrent(this, request)) return;
          if (!canChangeRule(this, 'delete')) return showActionIssue('forbidden');
          try {
            const deleted = await this.callCloud('deleteRateRule', { id });
            if (!orgSession.isRequestCurrent(this, request)) return;
            if (!deleted || deleted.status !== 'success') {
              appToast.showToast({title:deleted && deleted.message || localeCopy.copy_076bb5d383,icon:'none'});
              return;
            }
            notifyRuleChange(this);
            await this.loadRuleList();
            appToast.showToast({
              title: localeCopy.copy_5398fec054,
              icon: 'success'
            });
          } catch (error) {
            appToast.showToast({
              title: localeCopy.copy_076bb5d383,
              icon: 'none'
            });
          }
        }
      });
    },

    generateDefaultRules() {
      return this.generateRuleCategoriesFinal();
    }
  }
});
