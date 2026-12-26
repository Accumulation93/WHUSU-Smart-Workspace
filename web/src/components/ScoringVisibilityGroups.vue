<template>
  <section class="stack visibility-groups">
    <div class="panel-head"><strong class="section-title">{{ text.visibilityConditions }}</strong><button type="button" class="btn-quiet" :disabled="disabled" @click="add">{{ text.visibilityGroups.add }}</button></div>
    <ScoringGuidance>{{ text.visibilityGroups.groupHelp }}</ScoringGuidance>
    <p v-if="!groups.length" class="empty-state">{{ text.visibilityGroups.empty }}</p>
    <article v-for="(group, index) in groups" :key="index" class="list-row stack activity-condition-group">
      <strong>{{ text.visibilityGroups.title.replace('{index}', index + 1) }}</strong>
      <details v-for="dimension in dimensions" :key="dimension.key" class="visibility-dimension">
        <summary class="field-input"><span class="field-label">{{ dimension.label }}</span><span class="chip chip-blue">{{ group[dimension.key]?.length ? picker.selectedCount(group[dimension.key].length) : text.visibilityGroups.noRestriction }}</span></summary>
        <div class="stack-tight visibility-options">
          <div v-if="group[dimension.key]?.length" class="row row-wrap"><span v-for="item in selectedOptions(group, dimension)" :key="item.id" class="chip chip-blue"><WorkGroupLabel v-if="dimension.key === 'workGroupIds'" :name="item.name" :department="department(item)" /><template v-else>{{ item.name }}</template></span></div>
          <button type="button" class="selection-option-card compact-choice" :class="{ 'selection-option-card-selected': !group[dimension.key]?.length }" :aria-pressed="!group[dimension.key]?.length" :disabled="disabled" @click="setValues(index, dimension.key, [])">{{ text.visibilityGroups.noRestriction }}</button>
          <div class="visibility-choice-grid">
            <button v-for="item in dimensionOptions(group, dimension)" :key="item.id" type="button" class="selection-option-card compact-choice" :class="{ 'selection-option-card-selected': group[dimension.key]?.includes(item.id) }" :aria-pressed="!!group[dimension.key]?.includes(item.id)" :disabled="disabled" @click="toggle(index, dimension.key, item.id)">
              <WorkGroupLabel v-if="dimension.key === 'workGroupIds'" :name="item.name" :department="department(item)" />
              <span v-else>{{ item.name }}</span>
            </button>
          </div>
        </div>
      </details>
      <div class="card-actions"><button type="button" class="btn-quiet btn-quiet-danger" :disabled="disabled" @click="emit('update:groups', groups.filter((_, rowIndex) => rowIndex !== index))">{{ text.visibilityGroups.remove }}</button></div>
    </article>
  </section>
</template>

<script setup>
import WorkGroupLabel from './WorkGroupLabel.vue';
import ScoringGuidance from './ScoringGuidance.vue';
import text from '@/locales/zh-CN/shared/scoringExtension.js';
import picker from '@/locales/zh-CN/shared/personnelPicker.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
const props = defineProps({ groups: { type: Array, default: () => [] }, dictionaries: { type: Object, default: () => ({}) }, disabled: Boolean });
const emit = defineEmits(['update:groups']);
const dimensions = [
  { key: 'natureIds', dictionary: 'natures', label: relations.nature },
  { key: 'departmentIds', dictionary: 'departments', label: picker.department },
  { key: 'identityCategoryIds', dictionary: 'identities', label: picker.identity },
  { key: 'workGroupIds', dictionary: 'workGroups', label: picker.workGroup }
];
function department(item) { return item.departmentName || props.dictionaries.departments?.find(row => row.id === item.departmentId)?.name; }
function add() { if (!props.disabled) emit('update:groups', [...props.groups, Object.fromEntries(dimensions.map(item => [item.key, []]))]); }
function setValues(index, key, values) { if (!props.disabled) emit('update:groups', props.groups.map((group, current) => current === index ? { ...group, [key]: values } : group)); }
function toggle(index, key, id) { const selected = props.groups[index][key] || []; setValues(index, key, selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id]); }
function dimensionOptions(group, dimension) { const known=props.dictionaries[dimension.dictionary] || []; return known.concat((group[dimension.key] || []).filter(id=>!known.some(item=>item.id===id)).map(id=>({id,name:text.visibilityGroups.unavailableOption}))); }
function selectedOptions(group, dimension) { return dimensionOptions(group, dimension).filter(item => (group[dimension.key] || []).includes(item.id)); }
</script>

<style scoped>
.activity-condition-group { align-items: stretch; flex-direction: column; }
.visibility-dimension { min-width: 0; }
.visibility-dimension > summary { display: flex; align-items: center; justify-content: space-between; gap: var(--ui-inline-gap); cursor: pointer; }
.visibility-dimension > summary::after { content: '⌄'; color: var(--ui-blue-700); }
.visibility-options { padding-top: var(--ui-inline-gap); }
.visibility-choice-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-inline-gap); }
.visibility-choice-grid .selection-option-card { min-width: 0; overflow-wrap: anywhere; }
</style>
