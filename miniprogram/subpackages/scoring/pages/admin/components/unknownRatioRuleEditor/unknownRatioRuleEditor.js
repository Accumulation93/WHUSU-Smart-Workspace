'use strict';
const { pageKeyboardBehavior } = require('../../../../../../utils/pageKeyboard');

const pickerList = require('../../../../../../utils/pickerList');
const scoringExtension = require('../../../../../../locales/zh-CN/scoringExtension');

function normalizedPolicies(value) {
  return pickerList(value).map((policy) => ({
    maxPercent: String(policy && policy.maxPercent != null ? policy.maxPercent : ''),
    templateIds: pickerList(policy && policy.templateIds).slice()
  }));
}

function subjectiveTemplates(data) {
  return pickerList(data.templateConfigs).filter((row, index) =>
    (index === data.templateEditingIndex ? data.templateMode : row.mode) !== 'objective');
}

Component({
  behaviors: [require('../../../../../../utils/operationEvents').use('addPolicy removePolicy saveActivity toggleTemplate'), pageKeyboardBehavior],
  options: {
    styleIsolation: 'apply-shared'
  },
  properties: {
    activityAllowed: { type: Boolean, value: true },
    activityTotalPercent: { type: String, value: '' },
    activitySaving: { type: Boolean, value: false },
    scorerTotalPercent: { type: String, value: '' },
    showClause: { type: Boolean, value: false },
    clauseAllPercent: { type: String, value: '' },
    clauses: { type: Array, value: [] },
    clauseEditingIndex: { type: Number, value: -1 },
    templateEditingIndex: { type: Number, value: -1 },
    templateId: { type: String, value: '' },
    templateMode: { type: String, value: 'subjective' },
    policies: { type: Array, value: [] },
    templateConfigs: { type: Array, value: [] }
  },
  observers: {
    'clauses, clauseEditingIndex, templateEditingIndex, templateId, templateMode, policies, templateConfigs'() {
      this.refreshDisplayPolicies();
    }
  },
  data: {
    scoringExtension,
    displayPolicies: []
  },
  lifetimes: {
    attached() {
      this.refreshDisplayPolicies();
    }
  },
  methods: {
    refreshDisplayPolicies() {
      // 当前范围和正在改的模板都以草稿为准，不能再把被替换的旧主观模板算进去。
      const { clauseEditingIndex, templateMode, templateId } = this.data;
      const clauses = pickerList(this.data.clauses).filter((_, index) => index !== clauseEditingIndex);
      const configs = pickerList(this.data.templateConfigs);
      const templates = subjectiveTemplates(this.data);
      const hasSubjectiveScoring = templates.length > 0 ||
        clauses.some(clause => pickerList(clause.templateConfigs).some(row => row.mode !== 'objective')) ||
        (templateId ? templateMode !== 'objective' : !clauses.length && !configs.length);
      const displayPolicies = normalizedPolicies(this.data.policies).map((policy) => ({
        maxPercent: policy.maxPercent,
        templates: templates.map((template) => ({
          templateId: template.templateId,
          templateName: template.templateName || template.templateId,
          selected: policy.templateIds.includes(template.templateId)
        }))
      }));
      this.setData({ displayPolicies, hasSubjective: templates.length > 0, hasSubjectiveScoring });
    },
    onActivityTotalInput(e) {
      this.triggerEvent('update', { field: 'activityTotal', value: String(e.detail.value || '').trim() });
    },
    saveActivity() {
      if (this.data.activitySaving) return;
      this.triggerEvent('saveactivity');
    },
    onClauseAllInput(e) {
      this.triggerEvent('update', { field: 'clauseAll', value: String(e.detail.value || '').trim() });
    },
    onScorerTotalInput(e) {
      if (this.data.hasSubjectiveScoring === false) return;
      this.triggerEvent('update', { field: 'scorerTotal', value: String(e.detail.value || '').trim() });
    },
    onPolicyPercentInput(e) {
      const index = Number(e.currentTarget.dataset.index);
      const policies = normalizedPolicies(this.data.policies);
      if (!Number.isInteger(index) || !policies[index]) return;
      policies[index].maxPercent = String(e.detail.value || '').trim();
      this.triggerEvent('update', { field: 'policies', value: policies });
    },
    toggleTemplate(e) {
      const policyIndex = Number(e.currentTarget.dataset.policyIndex);
      const templateId = String(e.currentTarget.dataset.templateId || '');
      const policies = normalizedPolicies(this.data.policies);
      const policy = policies[policyIndex];
      if (!policy || !templateId || !subjectiveTemplates(this.data).some(row => row.templateId === templateId)) return;
      const selected = new Set(policy.templateIds);
      if (selected.has(templateId)) selected.delete(templateId);
      else selected.add(templateId);
      policy.templateIds = [...selected];
      this.triggerEvent('update', { field: 'policies', value: policies });
    },
    addPolicy() {
      const policies = normalizedPolicies(this.data.policies);
      if (policies.length >= 20) return;
      policies.push({ maxPercent: '', templateIds: [] });
      this.triggerEvent('update', { field: 'policies', value: policies });
    },
    removePolicy(e) {
      const index = Number(e.currentTarget.dataset.index);
      const policies = normalizedPolicies(this.data.policies);
      if (!Number.isInteger(index) || !policies[index]) return;
      policies.splice(index, 1);
      this.triggerEvent('update', { field: 'policies', value: policies });
    }
  }
});
