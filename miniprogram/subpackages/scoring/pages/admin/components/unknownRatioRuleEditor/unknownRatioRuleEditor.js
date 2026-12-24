'use strict';

const scoringExtension = require('../../../../../../locales/zh-CN/scoringExtension');

function normalizedPolicies(value) {
  return (Array.isArray(value) ? value : []).map((policy) => ({
    maxPercent: String(policy && policy.maxPercent != null ? policy.maxPercent : ''),
    templateIds: Array.isArray(policy && policy.templateIds) ? policy.templateIds.slice() : []
  }));
}

Component({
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
    policies: { type: Array, value: [], observer() { this.refreshDisplayPolicies(); } },
    templateConfigs: { type: Array, value: [], observer() { this.refreshDisplayPolicies(); } }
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
      const templates = (Array.isArray(this.data.templateConfigs) ? this.data.templateConfigs : []).filter(row => row.mode !== 'objective');
      const displayPolicies = normalizedPolicies(this.data.policies).map((policy) => ({
        maxPercent: policy.maxPercent,
        templates: templates.map((template) => ({
          templateId: template.templateId,
          templateName: template.templateName || template.templateId,
          selected: policy.templateIds.includes(template.templateId)
        }))
      }));
      this.setData({ displayPolicies, hasSubjective: templates.length > 0 });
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
      if (!policy || !templateId || !(this.data.templateConfigs || []).some(row => row.templateId === templateId && row.mode !== 'objective')) return;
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
