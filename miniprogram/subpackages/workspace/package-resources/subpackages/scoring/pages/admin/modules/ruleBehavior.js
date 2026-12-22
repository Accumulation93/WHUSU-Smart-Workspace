const extension = require('../../../../../locales/zh-CN/scoringExtension');
const ruleCommon = require('../../../../../../../../locales/zh-CN/common');
const OBJECT_SCOPES=[{value:'all_objects',label:extension.allObjects},{value:'object_groups',label:extension.objectGroups},{value:'specific_objects',label:extension.specifiedObjects}];
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const { format: localeFormat } = require('../../../../../locales/runtime');
// Behavior: rule tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const utils = require('./adminUtils');
const { revealScoringEditor } = require('./editorNavigation');
const { RULE_SCOPE_OPTIONS, emptyRuleForm, emptyRuleFilters, buildRuleListItem, buildRuleFilterOptions, markSelectedRules, filterRuleList, normalizeRuleFilters, createSelectedRuleIdMap, getScopeLabel, buildRuleClausesForBatchApply, buildRuleClausesForSave, normalizeClauseForEdit, moveItem, refreshTemplateConfigSortOrder, buildScorerUnknownRatioPolicy } = utils;
const orgSession = require('../../../../../../../../utils/orgSession');
const { createResultError } = require('../../../../../../../../utils/api');
const { navigateToTrustedRoute } = require('../../../../../../../../utils/trustedNavigation');
const relations = require('../../../../../../../../locales/zh-CN/identityNatureRelations');

function canChangeRule(page, action) {
  return !page.data.authorizationEnforced
    || (page.data.actionCapabilities || {})['scoring.rules.' + action] === true;
}

module.exports = Behavior({
  data: { ruleCommon, ruleActivityUnknownRatioMaxPercent:'', ruleScorerSelectionOptions:[extension.scorerByConditions,extension.scorerByAssignments],ruleScorerPicker:false,ruleObjectPicker:false,ruleAssignments:[],ruleScorerOptions:[],ruleScorerValue:[],ruleScorerPeople:[],ruleObjectOptions:[],ruleObjectValue:[],ruleObjectNames:[],ruleGroupOptions:[],ruleObjects:[], ruleRelations: relations, ruleNatureList: [], ruleScorerNatureOptions: [], ruleTargetNatureOptions: [], ruleScorerIdentities: [], ruleTargetIdentities: [] },
  methods: {
    onRuleScorerSelection(e){this.setData({'ruleForm.scorerSelection':Number(e.detail.value)===1?'assignments':'conditions'});this.refreshRuleNatureChoices();},
    openRuleScorerPicker(){if(this.data.loadingMap.saveRule)return;this.refreshRuleNatureChoices();this.setData({ruleScorerPicker:true,ruleScorerValue:this.data.ruleScorerPeople});},
    closeRuleScorerPicker(){this.setData({ruleScorerPicker:false});},
    confirmRuleScorerPicker(e){this.setData({'ruleForm.scorerAssignmentIds':(e.detail.items || []).map(row=>row.assignmentId),ruleScorerPicker:false});this.refreshRuleNatureChoices();},
    openRuleObjectPicker(){this.setData({ruleObjectPicker:true,ruleObjectOptions:this.data.ruleObjects,ruleObjectValue:(this.data.ruleForm.clauseObjectIds || []).slice()});},
    closeRuleObjectPicker(){this.setData({ruleObjectPicker:false});},
    confirmRuleObjectPicker(e){this.setData({'ruleForm.clauseObjectIds':e.detail.ids || [],ruleObjectPicker:false});this.refreshRuleNatureChoices();},
    toggleRuleObjectGroup(e){const name=e.currentTarget.dataset.name,values=this.data.ruleForm.clauseGroupNames || [];this.setData({'ruleForm.clauseGroupNames':values.includes(name)?values.filter(value=>value!==name):values.concat(name)});this.refreshRuleNatureChoices();},
    refreshRuleNatureChoices() {
      const scorer = this.data.ruleForm.natureIds || [], target = this.data.ruleForm.clauseNatureIds || [];
      const identities = this.data.identityList || [], natures = this.data.ruleNatureList || [];
      const selectedPeople=(this.data.ruleForm.scorerAssignmentIds || []).map(id=>{
        const row=(this.data.ruleAssignments || []).find(item=>item.assignmentId===id)||{assignmentId:id,name:extension.unavailableAssignment};
        const position={identityCategory:row.identityCategoryName || row.identityCategory || row.identity || '',department:row.departmentName || row.department || '',workGroup:row.workGroupName || row.workGroup || ''};
        const known=position.identityCategory || position.department || position.workGroup;
        return Object.assign({},row,{positions:known?[position]:[],positionNotice:known?'':extension.unavailableAssignmentHelp});
      });
      const objectNames={};(this.data.ruleObjects || []).forEach(row=>{objectNames[row.id]=row.name;});
      this.setData({
        scopeOptions:this.data.currentActivityTargetKind==='object'?OBJECT_SCOPES:RULE_SCOPE_OPTIONS,
        ruleScorerPeople:selectedPeople,ruleScorerOptions:(this.data.ruleAssignments || []).concat(selectedPeople.filter(row=>!(this.data.ruleAssignments || []).some(item=>item.assignmentId===row.assignmentId))),
        ruleObjectNameMap:objectNames,ruleObjectNames:(this.data.ruleForm.clauseObjectIds || []).map(id=>({id,name:objectNames[id] || extension.targetUnavailable})),
        ruleGroupOptions:[...new Set((this.data.ruleObjects || []).map(row=>row.groupName || ''))].map(name=>({name,label:name || extension.noGroup,selected:(this.data.ruleForm.clauseGroupNames || []).includes(name)})),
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
        const result = await wx.showModal({ title: relations.incompatibleSelectionTitle,
          content: [relations.incompatibleSelectionHelp, chosen.name].join('\n'), confirmText: relations.clearIncompatibleSelection });
        if (!result.confirm || !orgSession.isRequestCurrent(this, request) || baseline !== JSON.stringify(this.data.ruleForm)) return;
        patch['ruleForm.' + identityField] = ''; patch['ruleForm.' + nameField] = '';
      }
      this.setData(patch);
      this.refreshRuleNatureChoices();
    },
    async confirmRuleNatureScope(values) {
      const request = orgSession.beginRequest(this, 'ruleNatureConfirmation');
      const baseline = JSON.stringify(this.data.ruleForm);
      const result = await wx.showModal({ title: relations.legacyScopeChangeTitle,
        content: relations.legacyScopeChangeHelp((this.data.ruleNatureList || []).filter(item => values.indexOf(item.id) >= 0).map(item => item.name)),
        confirmText: relations.confirmScopeChange });
      return result.confirm && orgSession.isRequestCurrent(this, request) && baseline === JSON.stringify(this.data.ruleForm);
    },
    async validateRuleNatures(clauses) {
      const form = this.data.ruleForm;
      if ((form.scorerSelection!=='assignments'&&(!form.natureIds || !form.natureIds.length)) || (this.data.currentActivityTargetKind!=='object'&&clauses.some(clause => !clause.natureIds || !clause.natureIds.length))) {
        wx.showToast({ title: relations.selectNatureRequired, icon: 'none' }); return false;
      }
      if (form.scorerSelection!=='assignments' && form.legacyNature && !await this.confirmRuleNatureScope(form.natureIds)) return false;
      const previous = form.clauseEditingIndex >= 0 && form.clauses[form.clauseEditingIndex];
      if (this.data.currentActivityTargetKind!=='object' && previous && previous.natureIds == null && form.clauseNatureIds && form.clauseNatureIds.length
        && !await this.confirmRuleNatureScope(form.clauseNatureIds)) return false;
      return true;
    },
    setRuleListState(ruleList = [], selectedRuleIds = this.data.selectedRuleIds, filters = this.data.ruleFilters) {
      const normalizedList = (ruleList || []).map((item) => { const row=buildRuleListItem(item);return Object.assign({},row,{objectRuleCountText:extension.objectScopeRuleCount.replace('{count}',row.ruleCount || 0)}); });
      const ruleIdSet = new Set(normalizedList.map((item) => item.id).filter(Boolean));
      const safeSelectedRuleIds = (selectedRuleIds || [])
        .map((item) => String(item || '').trim())
        .filter((id, index, list) => id && ruleIdSet.has(id) && list.indexOf(id) === index);
      const filterOptions = buildRuleFilterOptions(normalizedList);
      const nextFilters = normalizeRuleFilters(filters || emptyRuleFilters(), filterOptions);
      const selectedRuleIdMap = createSelectedRuleIdMap(safeSelectedRuleIds);
      const markedRuleList = markSelectedRules(normalizedList, safeSelectedRuleIds);
      const ruleListView = markSelectedRules(filterRuleList(normalizedList, nextFilters), safeSelectedRuleIds);
      const visibleRuleAllSelected = ruleListView.length > 0
        && ruleListView.every((item) => selectedRuleIdMap[String(item.id || '')]);

      this.setData({
        ruleList: markedRuleList,
        ruleListView,
        selectedRuleIds: safeSelectedRuleIds,
        selectedRuleIdMap,
        visibleRuleAllSelected,
        ruleFilters: nextFilters,
        ruleFilterOptions: filterOptions
      });
    },

    async loadRuleList(options = {}) {
      const request = orgSession.beginRequest(this, 'ruleList');
      const silent = !!options.silent;
      if (!silent) {
        this.setLoading('rules', true);
      }
      try {
        if (!this.data.currentActivityId) {
          this.setRuleListState([], [], emptyRuleFilters());
          return;
        }

        const result = await this.callCloud('listRateRules', {
          activityId: this.data.currentActivityId
        });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status && result.status !== 'success') {
          throw createResultError(result, localeCopy.copy_58d149dfbb);
        }
        if (this.data.authorizationEnforced) this.setData({ departmentList: (result.configurationCandidates || {}).departments || [], identityList: (result.configurationCandidates || {}).identities || [], ruleTemplateList: (result.configurationCandidates || {}).templates || [] });
        const activityRatioPolicy = result.activityUnknownRatioPolicy;
        this.setData({
          ruleNatureList: (result.configurationCandidates || {}).assignmentNatures || [],
          ruleObjects: (result.configurationCandidates || {}).objects || [],
          ruleAssignments: (result.configurationCandidates || {}).assignments || [],
          ruleActivityUnknownRatioMaxPercent: activityRatioPolicy
            ? String(activityRatioPolicy.maxPercent)
            : ''
        });
        this.refreshRuleNatureChoices();
        this.setRuleListState(result.rules || [], this.data.selectedRuleIds, this.data.ruleFilters);
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || (error && error.silent)) return;
        if (!silent) {
          wx.showToast({
            title: localeCopy.copy_58d149dfbb,
            icon: 'none'
          });
        }
      } finally {
        if (!silent && orgSession.isRequestCurrent(this, request)) {
          this.setLoading('rules', false);
        }
      }
    },

    async reloadRuleListWithRetry(expectedMinimum = 0) {
      const retryDelays = [0, 200, 500];
      for (let i = 0; i < retryDelays.length; i += 1) {
        if (retryDelays[i] > 0) {
          await this.wait(retryDelays[i]);
        }

        await this.loadRuleList();
        if ((this.data.ruleList || []).length >= expectedMinimum) {
          return;
        }
      }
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
        || (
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

    async reloadRuleListAfterSave(savedRule) {
      if (typeof this.invalidateScoreResultsCache === 'function') this.invalidateScoreResultsCache();
      this.upsertRuleListItem(savedRule);
      const expectedId = String((savedRule && savedRule.id) || '').trim();
      const expectedDepartment = String((savedRule && savedRule.scorerDepartment) || '').trim();
      const expectedIdentity = String((savedRule && savedRule.scorerIdentity) || '').trim();
      const retryDelays = [120, 300, 600];
      for (let i = 0; i < retryDelays.length; i += 1) {
        await this.wait(retryDelays[i]);
        await this.loadRuleList({ silent: true });
        const matched = (this.data.ruleList || []).find((item) => (
          (expectedId && String(item.id || '') === expectedId)
          || (
            String(item.scorerDepartment || '') === expectedDepartment
            && String(item.scorerIdentity || '') === expectedIdentity
          )
        ));
        if (matched && (matched.clauses || []).length) {
          return;
        }
      }
      this.upsertRuleListItem(savedRule);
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
      const options=this.data.currentActivityTargetKind==='object'?OBJECT_SCOPES:RULE_SCOPE_OPTIONS;
      const clauseScope = options[e.detail.value].value;
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauseScope,
          clauseScopeLabel: options[e.detail.value].label
        }
      });
    },

    openScorerTaskPage() {
      if (!this.data.currentActivityId) {
        wx.showToast({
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

    openNewRuleClauseEditor() {
      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauseNatureIds: [],
          clauseScope: this.data.currentActivityTargetKind==='object'?'all_objects':RULE_SCOPE_OPTIONS[0].value,clauseObjectIds:[],clauseGroupNames:[],
          clauseScopeLabel: this.data.currentActivityTargetKind==='object'?extension.allObjects:RULE_SCOPE_OPTIONS[0].label,
          clauseTargetIdentityId: '',
          clauseTargetIdentity: '',
          clauseRequireAllComplete: false,
          clauseUnknownRatioMaxPercent: '',
          clauseUnknownRatioSubsetPolicies: [],
          clauseTemplateId: '',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseTemplateConfigEditingIndex: -1,
          clauseEditingIndex: -1,
          clauseTemplateConfigs: [],
          isRuleClauseEditorVisible: true,
          isTemplateConfigEditorVisible: false
        }
      });
      this.refreshRuleNatureChoices();
      revealScoringEditor(this, '#scoring-rule-clause-editor');
    },

    openTemplateConfigEditor() {
      this.setData({
        clauseTemplateInlineEditIndex: this.data.ruleForm.clauseTemplateConfigs.length,
        ruleForm: {
          ...this.data.ruleForm,
          clauseTemplateId: '',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseCalculationMethod: 'weighted_average',
          clauseTrimHighCount: 0,
          clauseTrimLowCount: 0,
          clauseTemplateConfigEditingIndex: -1
        }
      });
    },

    startCreateRuleCategory() {
      this.setData({
        ruleForm: emptyRuleForm(),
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
      if (!targetId) {
        return;
      }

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
      if (!canChangeRule(this, 'update')) return;
      const selectedRules = (this.data.ruleList || []).filter((item) => (this.data.selectedRuleIds || []).includes(item.id));
      const clauseResult = buildRuleClausesForBatchApply(this.data.ruleForm);
      const clauses = clauseResult.clauses || [];
      if (selectedRules.some(rule => rule.scorerSelection!=='assignments'&&(!rule.natureIds || !rule.natureIds.length))
        || (this.data.currentActivityTargetKind!=='object'&&clauses.some(clause => !clause.natureIds || !clause.natureIds.length))) {
        wx.showToast({ title: relations.selectNatureRequired, icon: 'none' }); return;
      }
      const currentActivity = (this.data.activityList || []).find((item) => item.id === this.data.currentActivityId);

      if (!this.data.currentActivityId || !currentActivity) {
        wx.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }

      if (!selectedRules.length) {
        wx.showToast({
          title: localeCopy.copy_78e3986a7f,
          icon: 'none'
        });
        return;
      }

      if (!clauseResult.ok) {
        wx.showToast({
          title: clauseResult.message || localeCopy.copy_30a324d851,
          icon: 'none'
        });
        return;
      }
      this.setLoading('batchSaveRules', true);
      wx.showLoading({ title: localeCopy.copy_20c9187fe4, mask: true });
      try {
        const rules = selectedRules.map((rule) => ({
            id: rule.id,
            natureIds: rule.scorerSelection==='assignments'?null:rule.natureIds,scorerSelection:rule.scorerSelection || 'conditions',scorerAssignmentIds:rule.scorerAssignmentIds || [],
            activityId: this.data.currentActivityId,
            activityName: currentActivity.name || '',
            scorerDepartmentId: rule.scorerDepartmentId,
            scorerIdentityId: rule.scorerIdentityId,
            allowSelfAssessment: rule.allowSelfAssessment !== false,
            clauses,
            mode: 'replace'
          }));
        const result = await this.callRuleSaveWithRescore('batchSaveRateRules', { rules });
        if (!result) {
          wx.hideLoading();
          return;
        }
        if (result.status === 'success' && typeof this.invalidateScoreResultsCache === 'function') {
          this.invalidateScoreResultsCache();
        }
        await this.loadRuleList({ silent: true });
        wx.hideLoading();
        wx.showToast({
          title: result.status === 'success'
            ? localeCopy.copy_3bf6e80d99
            : (result.message || localeCopy.copy_78ad9dc82c),
          icon: result.status === 'success' ? 'success' : 'none'
        });
      } catch (error) {
        await this.loadRuleList({ silent: true });
        wx.hideLoading();
        wx.showToast({
          title: localeCopy.copy_78ad9dc82c,
          icon: 'none'
        });
      } finally {
        this.setLoading('batchSaveRules', false);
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
        wx.showToast({
          title: localeCopy.copy_0752b95158,
          icon: 'none'
        });
        return;
      }

      const weight = Number(clauseTemplateWeight);
      if (!Number.isFinite(weight) || weight <= 0) {
        wx.showToast({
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
        calculationMethod: this.data.ruleForm.clauseCalculationMethod || 'weighted_average',
        trimHighCount: Number(this.data.ruleForm.clauseTrimHighCount || 0),
        trimLowCount: Number(this.data.ruleForm.clauseTrimLowCount || 0)
      };

      const exists = clauseTemplateConfigs.some((item, index) => (
        index !== clauseTemplateConfigEditingIndex &&
        item.templateId === nextConfig.templateId
      ));

      if (exists) {
        wx.showToast({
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
          clauseTemplateConfigs: normalizedNextConfigs,
          clauseTemplateId: '',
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
          clauseTemplateName: targetConfig.templateName || '',
          clauseTemplateWeight: String(targetConfig.weight || '1'),
          clauseTemplateOrder: String(targetConfig.sortOrder || ''),
          clauseCalculationMethod: targetConfig.calculationMethod || 'weighted_average',
          clauseTrimHighCount: Number(targetConfig.trimHighCount || 0),
          clauseTrimLowCount: Number(targetConfig.trimLowCount || 0),
          clauseTemplateConfigEditingIndex: index
        }
      });
    },

    removeClauseTemplateConfig(e) {
      const index = Number(e.currentTarget.dataset.index);
      const removedTemplateId = String(
        (this.data.ruleForm.clauseTemplateConfigs[index] || {}).templateId || ''
      );
      const nextConfigs = this.data.ruleForm.clauseTemplateConfigs.filter((_, configIndex) => configIndex !== index);
      const nextEditingIndex = this.data.ruleForm.clauseTemplateConfigEditingIndex === index
        ? -1
        : (this.data.ruleForm.clauseTemplateConfigEditingIndex > index
          ? this.data.ruleForm.clauseTemplateConfigEditingIndex - 1
          : this.data.ruleForm.clauseTemplateConfigEditingIndex);

      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauseTemplateConfigs: refreshTemplateConfigSortOrder(nextConfigs),
          clauseUnknownRatioSubsetPolicies: (this.data.ruleForm.clauseUnknownRatioSubsetPolicies || [])
            .map(policy => ({
              ...policy,
              templateIds: (policy.templateIds || []).filter(id => id !== removedTemplateId)
            }))
            .filter(policy => policy.templateIds.length),
          clauseTemplateConfigEditingIndex: nextEditingIndex,
        }
      });
    },

    moveClauseTemplateConfigUp(e) {
      const index = Number(e.currentTarget.dataset.index);
      if (Number.isNaN(index) || index <= 0) return;
      const configs = refreshTemplateConfigSortOrder(
        moveItem(this.data.ruleForm.clauseTemplateConfigs, index, index - 1)
      );
      this.setData({
        ruleForm: { ...this.data.ruleForm, clauseTemplateConfigs: configs }
      });
    },

    moveClauseTemplateConfigDown(e) {
      const index = Number(e.currentTarget.dataset.index);
      const configs = this.data.ruleForm.clauseTemplateConfigs;
      if (Number.isNaN(index) || index >= configs.length - 1) return;
      const nextConfigs = refreshTemplateConfigSortOrder(
        moveItem(configs, index, index + 1)
      );
      this.setData({
        ruleForm: { ...this.data.ruleForm, clauseTemplateConfigs: nextConfigs }
      });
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
        wx.showToast({ title: localeCopy.copy_0752b95158, icon: 'none' });
        return;
      }

      const weight = Number(clauseTemplateWeight);
      if (!Number.isFinite(weight) || weight <= 0) {
        wx.showToast({ title: extension.templateWeightToast, icon: 'none' });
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
        calculationMethod: this.data.ruleForm.clauseCalculationMethod || 'weighted_average',
        trimHighCount: Number(this.data.ruleForm.clauseTrimHighCount || 0),
        trimLowCount: Number(this.data.ruleForm.clauseTrimLowCount || 0)
      };

      const exists = clauseTemplateConfigs.some((item, idx) => (
        idx !== editIndex && item.templateId === nextConfig.templateId
      ));

      if (exists) {
        wx.showToast({ title: localeCopy.copy_6a36edd369, icon: 'none' });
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
          clauseTemplateConfigs: normalizedNextConfigs,
          clauseTemplateId: '',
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
        ruleForm: {
          ...this.data.ruleForm,
          clauseTemplateId: '',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseCalculationMethod: 'weighted_average',
          clauseTrimHighCount: 0,
          clauseTrimLowCount: 0,
          clauseTemplateConfigEditingIndex: -1
        }
      });
    },

    cancelClauseTemplateConfigEdit() {
      this.cancelClauseTemplateConfigInline();
    },

    async addRuleClause() {
      const {
        clauseScope,
        clauseTargetIdentityId,
        clauseTargetIdentity,
        clauseRequireAllComplete,
        clauseEditingIndex,
        clauseTemplateConfigs,
        clauses
      } = this.data.ruleForm;
      if (this.data.currentActivityTargetKind!=='object'&&(!this.data.ruleForm.clauseNatureIds || !this.data.ruleForm.clauseNatureIds.length)) {
        wx.showToast({ title: relations.selectNatureRequired, icon: 'none' }); return;
      }
      if (this.data.currentActivityTargetKind!=='object'&&clauseEditingIndex >= 0 && clauses[clauseEditingIndex].natureIds == null
        && !await this.confirmRuleNatureScope(this.data.ruleForm.clauseNatureIds)) return;
      if (this.data.currentActivityTargetKind!=='object'&&clauseScope !== 'all_people' && !clauseTargetIdentityId && clauseScope.indexOf('_all') === -1) {
        wx.showToast({
          title: localeCopy.copy_7151fd51a0,
          icon: 'none'
        });
        return;
      }

      if(clauseScope==='specific_objects'&&!(this.data.ruleForm.clauseObjectIds || []).length){wx.showToast({title:extension.objectsRequired,icon:'none'});return;}
      if(clauseScope==='object_groups'&&!(this.data.ruleForm.clauseGroupNames || []).length){wx.showToast({title:extension.objectGroupsRequired,icon:'none'});return;}
      if(!clauseTemplateConfigs.length){wx.showToast({title:localeCopy.copy_0752b95158,icon:'none'});return;}
      const nextClause = {
        objectIds:clauseScope==='specific_objects'?(this.data.ruleForm.clauseObjectIds || []).slice():[],groupNames:clauseScope==='object_groups'?(this.data.ruleForm.clauseGroupNames || []).slice():[],
        natureIds: this.data.currentActivityTargetKind==='object'?null:this.data.ruleForm.clauseNatureIds.slice(),
        scopeType: clauseScope,
        scopeLabel: getScopeLabel(clauseScope),
        targetIdentityId: clauseTargetIdentityId,
        targetIdentity: clauseTargetIdentity,
        requireAllComplete: !!clauseRequireAllComplete,
        templateConfigs: [...clauseTemplateConfigs].sort((a, b) => Number(a.sortOrder) - Number(b.sortOrder))
      };

      const exists = clauses.some((item, index) => (
        index !== clauseEditingIndex &&
        item.scopeType === nextClause.scopeType &&
        item.targetIdentityId === nextClause.targetIdentityId &&
        JSON.stringify(item.objectIds || [])===JSON.stringify(nextClause.objectIds) && JSON.stringify(item.groupNames || [])===JSON.stringify(nextClause.groupNames) &&
        JSON.stringify(item.templateConfigs || []) === JSON.stringify(nextClause.templateConfigs)
      ));

      if (exists) {
        wx.showToast({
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

      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: {
          ...this.data.ruleForm,
          clauses: nextClauses,
          clauseNatureIds: [],
          clauseScope: this.data.currentActivityTargetKind==='object'?'all_objects':RULE_SCOPE_OPTIONS[0].value,clauseObjectIds:[],clauseGroupNames:[],
          clauseScopeLabel: this.data.currentActivityTargetKind==='object'?extension.allObjects:RULE_SCOPE_OPTIONS[0].label,
          clauseTargetIdentityId: '',
          clauseTargetIdentity: '',
          clauseRequireAllComplete: false,
          clauseUnknownRatioMaxPercent: '',
          clauseUnknownRatioSubsetPolicies: [],
          clauseTemplateId: '',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseTemplateConfigEditingIndex: -1,
          clauseEditingIndex: -1,
          clauseTemplateConfigs: [],
          isRuleClauseEditorVisible: false,
          isTemplateConfigEditorVisible: false
        }
      });
    },

    removeRuleClause(e) {
      const index = Number(e.currentTarget.dataset.index);
      const nextClauses = this.data.ruleForm.clauses.filter((_, clauseIndex) => clauseIndex !== index);
      const nextEditingIndex = this.data.ruleForm.clauseEditingIndex === index
        ? -1
        : (this.data.ruleForm.clauseEditingIndex > index
          ? this.data.ruleForm.clauseEditingIndex - 1
          : this.data.ruleForm.clauseEditingIndex);

      this.setData({
        ruleForm: {
          ...this.data.ruleForm,
          clauses: nextClauses,
          clauseTemplateConfigs: this.data.ruleForm.clauseEditingIndex === index ? [] : this.data.ruleForm.clauseTemplateConfigs,
          clauseTemplateId: this.data.ruleForm.clauseEditingIndex === index ? '' : this.data.ruleForm.clauseTemplateId,
          clauseTemplateName: this.data.ruleForm.clauseEditingIndex === index ? '' : this.data.ruleForm.clauseTemplateName,
          clauseTemplateWeight: this.data.ruleForm.clauseEditingIndex === index ? '1' : this.data.ruleForm.clauseTemplateWeight,
          clauseTemplateOrder: this.data.ruleForm.clauseEditingIndex === index ? '' : this.data.ruleForm.clauseTemplateOrder,
          clauseTemplateConfigEditingIndex: this.data.ruleForm.clauseEditingIndex === index ? -1 : this.data.ruleForm.clauseTemplateConfigEditingIndex,
          clauseEditingIndex: nextEditingIndex,
          isRuleClauseEditorVisible: nextEditingIndex >= 0,
          isTemplateConfigEditorVisible: this.data.ruleForm.clauseEditingIndex === index ? false : this.data.ruleForm.isTemplateConfigEditorVisible
        }
      });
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
        ruleForm: {
          ...this.data.ruleForm,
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
      this.setData({
        clauseTemplateInlineEditIndex: -1,
        ruleForm: {
          ...this.data.ruleForm,
          clauseNatureIds: [],
          clauseScope: this.data.currentActivityTargetKind==='object'?'all_objects':RULE_SCOPE_OPTIONS[0].value,clauseObjectIds:[],clauseGroupNames:[],
          clauseScopeLabel: this.data.currentActivityTargetKind==='object'?extension.allObjects:RULE_SCOPE_OPTIONS[0].label,
          clauseTargetIdentityId: '',
          clauseTargetIdentity: '',
          clauseRequireAllComplete: false,
          clauseUnknownRatioMaxPercent: '',
          clauseUnknownRatioSubsetPolicies: [],
          clauseTemplateId: '',
          clauseTemplateName: '',
          clauseTemplateWeight: '1',
          clauseTemplateOrder: '',
          clauseTemplateConfigEditingIndex: -1,
          clauseTemplateConfigs: [],
          clauseEditingIndex: -1,
          isRuleClauseEditorVisible: false,
          isTemplateConfigEditorVisible: false
        }
      });
    },

    editRule(e) {
      if (!canChangeRule(this, 'update')) return;
      const { id, index } = e.currentTarget.dataset;
      const targetId = String(id || '').trim();
      const target = targetId
        ? (this.data.ruleList || []).find((item) => String(item.id || '') === targetId)
        : this.data.ruleList[Number(index)];
      if (!target) {
        return;
      }

      this.setData({
        ruleForm: {
          id: target.id,scorerSelection:target.scorerSelection || 'conditions',scorerAssignmentIds:(target.scorerAssignmentIds || []).slice(),
          natureIds: target.natureIds || [],
          legacyNature: target.natureIds == null,
          clauseNatureIds: [],
          scorerDepartmentId: target.scorerDepartmentId || '',
          scorerDepartment: target.scorerDepartment || '',
          scorerIdentityId: target.scorerIdentityId || '',
          scorerIdentity: target.scorerIdentity || '',
          allowSelfAssessment: target.allowSelfAssessment !== false,
          scorerUnknownRatioMaxPercent: target.scorerUnknownRatioPolicy
            ? String(target.scorerUnknownRatioPolicy.maxPercent)
            : '',
          clauseScope: this.data.currentActivityTargetKind==='object'?'all_objects':RULE_SCOPE_OPTIONS[0].value,clauseObjectIds:[],clauseGroupNames:[],
          clauseScopeLabel: this.data.currentActivityTargetKind==='object'?extension.allObjects:RULE_SCOPE_OPTIONS[0].label,
          clauseTargetIdentity: '',
          clauseRequireAllComplete: false,
          clauseUnknownRatioMaxPercent: '',
          clauseUnknownRatioSubsetPolicies: [],
          clauseTemplateId: '',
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
      let payload = request;
      while (true) {
        const result = await this.callCloud(name, payload);
        if (!orgSession.isRequestCurrent(this, session)) return null;
        if (result.status !== 'rescore_required') {
          if (result.status === 'success' && typeof this.invalidateScoreResultsCache === 'function') {
            this.invalidateScoreResultsCache();
          }
          return result;
        }
        wx.hideLoading();
        const impact = result.impact || {};
        const confirmed = await new Promise((resolve) => {
          wx.showModal({
            title: extension.rescoreRequiredTitle,
            content: extension.rescoreRequiredBody(impact),
            confirmText: extension.rescoreRequiredConfirm,
            cancelText: ruleCommon.actions.cancel,
            success: (modalResult) => resolve(!!modalResult.confirm),
            fail: () => resolve(false)
          });
        });
        if (!confirmed || !orgSession.isRequestCurrent(this, session)) return null;
        payload = {
          ...request,
          confirmRescore: true,
          rescoreToken: impact.rescoreToken
        };
      }
    },

    async saveRuleCategory() {
      if (!canChangeRule(this, this.data.ruleForm.id ? 'update' : 'create')) return;
      const { id, scorerDepartmentId, scorerDepartment, scorerIdentityId, scorerIdentity } = this.data.ruleForm;
      const clauseResult = buildRuleClausesForSave(this.data.ruleForm);
      const clauses = clauseResult.clauses || [];
      if (!await this.validateRuleNatures(clauses)) return;
      const currentActivity = (this.data.activityList || []).find((item) => item.id === this.data.currentActivityId);
      if (!this.data.currentActivityId || !currentActivity) {
        wx.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }

      if(this.data.ruleForm.scorerSelection==='assignments'&&!(this.data.ruleForm.scorerAssignmentIds || []).length){wx.showToast({title:extension.scorersRequired,icon:'none'});return;}
      if (this.data.ruleForm.scorerSelection!=='assignments'&&(!scorerDepartmentId || !scorerIdentityId)) {
        wx.showToast({
          title: localeCopy.copy_f6ace868f2,
          icon: 'none'
        });
        return;
      }

      if (!clauseResult.ok) {
        wx.showToast({
          title: clauseResult.message || localeCopy.copy_b9e48da987,
          icon: 'none'
        });
        return;
      }
      const scorerRatioResult = buildScorerUnknownRatioPolicy(this.data.ruleForm.scorerUnknownRatioMaxPercent);
      if (!scorerRatioResult.ok) {
        wx.showToast({ title: scorerRatioResult.message, icon: 'none' });
        return;
      }

      this.setLoading('saveRule', true);
      try {
        const result = await this.callRuleSaveWithRescore('saveRateRule', {
          id,
          natureIds: this.data.ruleForm.scorerSelection==='assignments'?null:this.data.ruleForm.natureIds,scorerSelection:this.data.ruleForm.scorerSelection || 'conditions',scorerAssignmentIds:this.data.ruleForm.scorerAssignmentIds || [],
          activityId: this.data.currentActivityId,
          activityName: currentActivity.name || '',
          scorerDepartmentId,
          scorerIdentityId,
          allowSelfAssessment: this.data.ruleForm.allowSelfAssessment,
          scorerUnknownRatioPolicy: scorerRatioResult.policy,
          clauses
        });
        if (!result) return;
        if (result.status !== 'success') {
          wx.showToast({
            title: result.message || localeCopy.copy_215e3c57da,
            icon: 'none'
          });
          return;
        }

        await this.reloadRuleListAfterSave(result.rule || {
          id: result.id || id,
          activityId: this.data.currentActivityId,
          activityName: currentActivity.name || '',
          scorerDepartmentId,
          scorerIdentityId,
          clauses
        });
        this.setData({ ruleForm: emptyRuleForm() });
        this.refreshRuleNatureChoices();
        wx.showToast({
          title: localeCopy.copy_d2758f01a6,
          icon: 'success'
        });
      } catch (error) {
        wx.showToast({
          title: localeCopy.copy_215e3c57da,
          icon: 'none'
        });
      } finally {
        this.setLoading('saveRule', false);
      }
    },

    async saveActivityUnknownRatioPolicy() {
      if (!canChangeRule(this, 'update') && !canChangeRule(this, 'create')) return;
      if (!this.data.currentActivityId || this.data.loadingMap.saveActivityUnknownRatioPolicy) return;
      const ratio = buildScorerUnknownRatioPolicy(this.data.ruleActivityUnknownRatioMaxPercent);
      if (!ratio.ok) {
        wx.showToast({ title: ratio.message, icon: 'none' });
        return;
      }
      this.setLoading('saveActivityUnknownRatioPolicy', true);
      try {
        const result = await this.callCloud('saveActivityUnknownRatioPolicy', {
          activityId: this.data.currentActivityId,
          maxPercent: ratio.policy ? ratio.policy.maxPercent : null
        });
        if (result.status !== 'success') {
          wx.showToast({ title: result.message || localeCopy.copy_215e3c57da, icon: 'none' });
          return;
        }
        const policy = result.policy || null;
        this.setData({
          ruleActivityUnknownRatioMaxPercent: policy ? String(policy.maxPercent) : ''
        });
        if (typeof this.invalidateScoreResultsCache === 'function') {
          this.invalidateScoreResultsCache();
        }
        wx.showToast({ title: localeCopy.copy_d2758f01a6, icon: 'success' });
      } catch (error) {
        wx.showToast({ title: localeCopy.copy_215e3c57da, icon: 'none' });
      } finally {
        this.setLoading('saveActivityUnknownRatioPolicy', false);
      }
    },

    async generateRuleCategories() {
      if (!canChangeRule(this, 'create')) return;
      if (!this.data.currentActivityId) {
        wx.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }

      this.setLoading('generateRules', true);
      try {
        const result = await this.callCloud('generateRateTargetRules', {
          activityId: this.data.currentActivityId
        });

        if (result.status !== 'success') {
          wx.showToast({
            title: result.message || localeCopy.copy_9662ceba48,
            icon: 'none'
          });
          return;
        }

        if (typeof this.invalidateScoreResultsCache === 'function') this.invalidateScoreResultsCache();
        await this.reloadRuleListWithRetry(result.ruleCount || 0);
        wx.showToast({
          title: result.ruleCount ? localeCopy.copy_7ca6a5ec8a : localeCopy.copy_7ef5d3f1ee,
          icon: 'success'
        });
      } catch (error) {
        wx.showToast({
          title: localeCopy.copy_9662ceba48,
          icon: 'none'
        });
      } finally {
        this.setLoading('generateRules', false);
      }
    },

    async generateRuleCategoriesSafe() {
      if (!canChangeRule(this, 'create')) return;
      if (!this.data.currentActivityId) {
        wx.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }

      this.setLoading('generateRules', true);
      let result = null;
      try {
        result = await this.callCloud('generateRateTargetRules', {
          activityId: this.data.currentActivityId
        });

        if (!result || result.status !== 'success') {
          wx.showToast({
            title: (result && result.message) || localeCopy.copy_9662ceba48,
            icon: 'none'
          });
          return;
        }
        if (typeof this.invalidateScoreResultsCache === 'function') this.invalidateScoreResultsCache();

        for (const delay of [0, 200, 500]) {
          if (delay > 0) {
            await this.wait(delay);
          }
          try {
            const listResult = await this.callCloud('listRateRules', {
              activityId: this.data.currentActivityId
            });
            this.setRuleListState(listResult.rules || [], this.data.selectedRuleIds, this.data.ruleFilters);
            break;
          } catch (refreshError) {}
        }

        wx.showToast({
          title: localeCopy.copy_7ca6a5ec8a,
          icon: 'success'
        });
        return;
      } catch (error) {
        if (result && result.status === 'success') {
          wx.showToast({
            title: localeCopy.copy_7ca6a5ec8a,
            icon: 'success'
          });
          return;
        }

        wx.showToast({
          title: localeCopy.copy_9662ceba48,
          icon: 'none'
        });
      } finally {
        this.setLoading('generateRules', false);
      }
    },

    async generateRuleCategoriesFinal() {
      if (!canChangeRule(this, 'create')) return;
      if (!this.data.currentActivityId) {
        wx.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }

      this.setLoading('generateRules', true);
      wx.showLoading({ title: localeCopy.copy_bb6f1ef281, mask: true });
      let result = null;
      try {
        result = await this.callCloud('generateRateTargetRules', {
          activityId: this.data.currentActivityId
        });
      } catch (error) {
        wx.hideLoading();
        wx.showToast({
          title: localeCopy.copy_9662ceba48,
          icon: 'none'
        });
        this.setLoading('generateRules', false);
        return;
      }

      if (!result || result.status !== 'success') {
        wx.hideLoading();
        wx.showToast({
          title: (result && result.message) || localeCopy.copy_9662ceba48,
          icon: 'none'
        });
        this.setLoading('generateRules', false);
        return;
      }
      if (typeof this.invalidateScoreResultsCache === 'function') this.invalidateScoreResultsCache();

      for (const delay of [0, 200, 500]) {
        if (delay > 0) {
          await this.wait(delay);
        }

        try {
          const listResult = await this.callCloud('listRateRules', {
            activityId: this.data.currentActivityId
          });
          this.setRuleListState(listResult.rules || [], this.data.selectedRuleIds, this.data.ruleFilters);
          break;
        } catch (refreshError) {}
      }

      wx.hideLoading();
      this.setLoading('generateRules', false);
      wx.showToast({
        title: localeFormat(localeCopy.copy_2143a01760, [result.ruleCount || 0]),
        icon: 'none',
        duration: 2000
      });
    },

    async saveRule() {
      if (!canChangeRule(this, this.data.ruleForm.id ? 'update' : 'create')) return;
      const { id, scorerDepartmentId, scorerDepartment, scorerIdentityId, scorerIdentity, clauses } = this.data.ruleForm;
      if (!await this.validateRuleNatures(clauses)) return;
      const currentActivity = (this.data.activityList || []).find((item) => item.id === this.data.currentActivityId);
      if (!this.data.currentActivityId || !currentActivity) {
        wx.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }
      if(this.data.ruleForm.scorerSelection==='assignments'&&!(this.data.ruleForm.scorerAssignmentIds || []).length){wx.showToast({title:extension.scorersRequired,icon:'none'});return;}
      if (this.data.ruleForm.scorerSelection!=='assignments'&&(!scorerDepartmentId || !scorerIdentityId)) {
        wx.showToast({
          title: localeCopy.copy_aee0e7df2d,
          icon: 'none'
        });
        return;
      }
      const scorerRatioResult = buildScorerUnknownRatioPolicy(this.data.ruleForm.scorerUnknownRatioMaxPercent);
      if (!scorerRatioResult.ok) {
        wx.showToast({ title: scorerRatioResult.message, icon: 'none' });
        return;
      }

      this.setLoading('saveRule', true);
      try {
        const result = await this.callRuleSaveWithRescore('saveRateRule', {
          id,
          natureIds: this.data.ruleForm.scorerSelection==='assignments'?null:this.data.ruleForm.natureIds,scorerSelection:this.data.ruleForm.scorerSelection || 'conditions',scorerAssignmentIds:this.data.ruleForm.scorerAssignmentIds || [],
          activityId: this.data.currentActivityId,
          activityName: currentActivity.name || '',
          scorerDepartmentId,
          scorerIdentityId,
          allowSelfAssessment: this.data.ruleForm.allowSelfAssessment,
          scorerUnknownRatioPolicy: scorerRatioResult.policy,
          clauses
        });
        if (!result) return;
        if (result.status !== 'success') {
          wx.showToast({
            title: result.message || localeCopy.copy_215e3c57da,
            icon: 'none'
          });
          return;
        }

        this.setData({ ruleForm: emptyRuleForm() });
        this.refreshRuleNatureChoices();
        await this.loadRuleList();
        wx.showToast({
          title: localeCopy.copy_d2758f01a6,
          icon: 'success'
        });
      } catch (error) {
        wx.showToast({
          title: localeCopy.copy_215e3c57da,
          icon: 'none'
        });
      } finally {
        this.setLoading('saveRule', false);
      }
    },

    deleteRule(e) {
      if (!canChangeRule(this, 'delete')) return;
      const { id } = e.currentTarget.dataset;
      const request = orgSession.beginRequest(this, 'deleteRuleConfirmation');
      wx.showModal({
        title: localeCopy.copy_492761e445,
        content: localeCopy.copy_06219d4706,
        success: async (res) => {
          if (!res.confirm || !orgSession.isRequestCurrent(this, request) || !canChangeRule(this, 'delete')) {
            return;
          }
          try {
            await this.callCloud('deleteRateRule', { id });
            if (typeof this.invalidateScoreResultsCache === 'function') this.invalidateScoreResultsCache();
            await this.loadRuleList();
            wx.showToast({
              title: localeCopy.copy_5398fec054,
              icon: 'success'
            });
          } catch (error) {
            wx.showToast({
              title: localeCopy.copy_076bb5d383,
              icon: 'none'
            });
          }
        }
      });
    },

    async generateDefaultRules() {
      if (!canChangeRule(this, 'create')) return;
      if (!this.data.currentActivityId) {
        wx.showToast({
          title: localeCopy.copy_4e36c10a9e,
          icon: 'none'
        });
        return;
      }

      this.setLoading('generateRules', true);
      try {
        const result = await this.callCloud('generateRateTargetRules', {
          activityId: this.data.currentActivityId
        });
        if (result.status === 'success' && typeof this.invalidateScoreResultsCache === 'function') {
          this.invalidateScoreResultsCache();
        }
        wx.showToast({
          title: result.ruleCount ? localeCopy.copy_7ca6a5ec8a : localeCopy.copy_7ef5d3f1ee,
          icon: 'none'
        });
        await this.loadRuleList();
      } catch (error) {
        wx.showToast({
          title: localeCopy.copy_9662ceba48,
          icon: 'none'
        });
      } finally {
        this.setLoading('generateRules', false);
      }
    }
  }
});
