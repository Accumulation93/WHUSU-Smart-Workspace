<template>
  <section class="stack-tight audit-preview">
    <div class="section-title">{{ detail.templateStepPreviewTitle }}</div>
    <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
    <div v-else-if="error" class="notice-line row-wrap" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="btn-quiet" :disabled="disabled" @click="$emit('retry')">{{ signing.retry }}</button>
    </div>
    <ol v-else class="list audit-preview-steps">
      <li v-for="step in steps" :key="step.number" class="list-row audit-preview-step">
        <div class="row-wrap audit-preview-head">
          <span class="chip chip-blue ui-static-badge">{{ step.number }}</span>
          <strong v-if="step.name" class="list-row-title">{{ step.name }}</strong>
          <span v-if="step.action" class="chip chip-sky ui-static-badge">{{ step.action }}</span>
        </div>
        <div v-if="step.groups.length > 1" class="muted">{{ labels.approvalAnyGroup }}</div>
        <div v-for="group in step.groups" :key="group.title" class="stack-tight audit-preview-group">
          <strong v-if="step.groups.length > 1">{{ group.title }}</strong>
          <div v-if="group.people.length" class="row-wrap">
            <span class="muted">{{ group.kind }}</span>
            <strong v-for="(name, index) in group.people" :key="index" class="audit-approver">{{ name }}</strong>
          </div>
          <template v-else-if="group.rows.length">
            <div v-if="group.combined" class="soft">{{ labels.approvalSameRole }}</div>
            <div class="audit-preview-scope">
              <div v-for="row in group.rows" :key="row.key" class="audit-preview-rule">
                <span class="muted">{{ row.label }}</span>
                <strong>{{ row.value }}</strong>
              </div>
            </div>
          </template>
          <div v-else>{{ group.text }}</div>
          <div v-if="group.notice" class="notice-line">{{ group.notice }}</div>
        </div>
        <div v-if="!step.groups.length" class="muted">{{ step.summary }}</div>
      </li>
    </ol>
    <p v-if="steps.some(step => step.valuesHint)" class="soft">{{ labels.approvalSpecificValuesHint }}</p>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import copy from '@/locales/zh-CN/index.js';
import signing from '@/locales/zh-CN/shared/auditSigning.js';
import labels from '@/locales/zh-CN/shared/auditConditions.js';
import detail from '@/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import { buildConditions } from '@/shared/auditConditionView.js';

const props = defineProps({ items: { type: Array, required: true }, loading: Boolean, error: String, disabled: Boolean });
defineEmits(['retry']);

const actions = new Map([
  ['pass', detail.copy_c9695bb971],
  ['sign', detail.copy_49cbf30d6b],
  ['stamp', detail.copy_7e6630535d],
  ['estamp', detail.copy_7e6630535d],
  ['both', detail.copy_a63d02480e],
  ['either', signing.either]
]);

function groupView(group, fact = {}) {
  const people = fact.conditionType === 'person' && Array.isArray(fact.personNames)
    ? fact.personNames.filter(name => typeof name === 'string' && name.trim()) : [];
  const limits = group.rows.filter(row => row.key === 'nature'
    ? fact.natureIds != null : fact[row.key + 'Scope'] !== 'all');
  const rows = (limits.length ? limits : group.rows).map(row => {
    const names = fact[row.key + 'Names'];
    return fact[row.key + 'Scope'] === 'specific' && Array.isArray(names) && names.length
      ? { ...row, value: names.join('、') } : row;
  });
  const kind = fact.personKind === 'assignment'
    ? (people.length > 1 ? labels.approvalAnyAssignment : detail.copy_759682a69b)
    : (people.length > 1 ? labels.approvalAnyPerson : detail.copy_e31ec452dd);
  return { ...group, people, kind, combined: limits.length > 1, rows };
}

const steps = computed(() => props.items.map((step, index) => {
  const number = detail.stepNumber(step.stepIndex || step.sortOrder || index + 1);
  const model = buildConditions(step, labels);
  return {
    number, name: step.name === number ? '' : step.name, action: actions.get(step.actionType),
    summary: model.summary, valuesHint: model.valuesHint,
    groups: model.groups.map((group, i) => groupView(group, step.conditionFacts[i] || {}))
  };
}));
</script>

<style scoped>
.audit-preview-steps { margin: 0; padding: 0; list-style: none; }
.audit-preview-step { flex-direction: column; align-items: stretch; overflow-wrap: anywhere; }
.audit-preview-head .list-row-title { flex: 1 1 auto; min-width: 0; }
.audit-preview-head .chip:last-child { margin-inline-start: auto; }
.audit-preview-group + .audit-preview-group { border-top: var(--ui-list-border); padding-top: var(--ui-list-gap); }
.audit-preview-scope { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15em), 1fr)); gap: var(--ui-label-gap) var(--ui-inline-gap); }
.audit-preview-rule { display: flex; align-items: baseline; gap: var(--ui-inline-gap); }
.audit-preview-rule .muted { flex-shrink: 0; }
.audit-preview strong { font-weight: var(--ui-weight-emphasis); }
</style>
