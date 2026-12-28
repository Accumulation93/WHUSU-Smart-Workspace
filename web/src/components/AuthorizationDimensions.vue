<template>
  <div class="stack">
    <p class="muted">{{ ui.withinGroup }}</p>
    <p v-if="natureMissing" class="muted">{{ ui.chooseNatureFirst }}</p>
    <details v-for="dimension in dimensions" :key="dimension.key" class="glass-panel">
      <summary class="dimension-summary">
        <strong>{{ dimension.label }}</strong>
        <span class="muted">{{ modelValue[dimension.key] === 'same' ? ui.sameAsViewer : ui.selectionCount((modelValue[dimension.key] || []).length) }}</span>
      </summary>
      <div class="dimension-options">
        <p v-if="dimension.key === 'identityCategoryId' && invalidIdentitySelection" class="muted">{{ ui.ruleInvalidCombination }}</p>
        <button v-if="relative" type="button" class="dimension-option compact-choice" :class="{ selected: modelValue[dimension.key] === 'same' }"
          :aria-pressed="modelValue[dimension.key] === 'same'" :disabled="disabled || dimension.key === 'identityCategoryId' && natureMissing" @click="toggleSame(dimension.key)">{{ ui.sameAsViewer }}</button>
        <button v-for="item in choices(dimension.key)" :key="item.id" type="button" class="dimension-option compact-choice"
          :class="{ selected: isSelected(dimension.key, item.id) }" :aria-pressed="isSelected(dimension.key, item.id)"
          :disabled="disabled" @click="toggle(dimension.key, item.id)">
          <WorkGroupLabel v-if="dimension.key === 'workGroupId'" :name="item.name" :department="department(item)" />
          <span v-else>{{ item.name }}</span>
        </button>
      </div>
    </details>
  </div>
</template>
<script setup>
import { workGroupsForDepartments, directoryWorkGroups } from '@/runtime/objectPickerFilters.js';
import { confirmDepartmentChange } from '@/runtime/workGroupSelection.js';
import WorkGroupLabel from './WorkGroupLabel.vue';
import { computed, onBeforeUnmount } from 'vue';
import { confirmAction } from '@/runtime/notify.js';
import presentation from '@/shared/authorizationPresentation.js';
import ui from '@/locales/zh-CN/shared/authorization.js';
const props = defineProps({ modelValue: { type: Object, required: true }, directory: { type: Object, required: true }, relative: Boolean, fixed: Object, disabled: Boolean, independentNature: Boolean });
const emit = defineEmits(['update:modelValue']);
let disposed = false;
onBeforeUnmount(() => { disposed = true; });
const dimensions = [{ key: 'natureId', label: ui.nature }, { key: 'departmentId', label: ui.department },
  { key: 'identityCategoryId', label: ui.identityCategory }, { key: 'workGroupId', label: ui.workGroup }];
const indexes = computed(() => presentation.makeIndexes(props.directory));
const natureMissing = computed(() => !props.independentNature && props.modelValue.natureId !== 'same'
  && !(Array.isArray(props.modelValue.natureId) && props.modelValue.natureId.length));
function identityAllowed(id) {
  if (props.independentNature) return true;
  const nature = props.modelValue.natureId;
  const identity = (props.directory.dimensions?.identityCategoryId || []).find(item => item.id === id);
  return !natureMissing.value && identity && Array.isArray(identity.natureIds)
    && identity.natureIds.some(value => nature === 'same' || nature.includes(value));
}
const invalidIdentitySelection = computed(() => Array.isArray(props.modelValue.identityCategoryId)
  && props.modelValue.identityCategoryId.some(id => !identityAllowed(id)));
const groups = computed(() => directoryWorkGroups(props.directory));
function department(item) { return indexes.value.workGroupDepartments.get(item.id); }
function choices(key) {
  const items = key === 'workGroupId'
    ? [...workGroupsForDepartments(groups.value, props.modelValue.departmentId)]
    : Array.from(indexes.value.dimensions[key], ([id, name]) => ({ id, name }))
      .filter(item => key !== 'identityCategoryId' || identityAllowed(item.id) || isSelected(key, item.id));
  const selected = props.modelValue[key];
  if ((key === 'departmentId' || key === 'workGroupId') && Array.isArray(selected)) {
    const visible = new Set(items.map(item => item.id));
    for (const id of selected) {
      if (!visible.has(id)) items.push({ id, name: indexes.value.dimensions[key].get(id) || ui.unavailableReference });
    }
  }
  return items;
}
function isSelected(key, id) { return Array.isArray(props.modelValue[key]) && props.modelValue[key].includes(id); }
async function reconcileGroups(departmentIds, selected) {
  const linked = new Set(groups.value.filter(item => item.departmentId).map(item => item.id));
  const known = selected.filter(id => linked.has(id));
  const retained = await confirmDepartmentChange(groups.value, departmentIds, known, department);
  if (!retained) return null;
  const kept = new Set(retained);
  return selected.filter(id => !linked.has(id) || kept.has(id));
}
async function replace(key, selected) {
  if (props.disabled) return;
  if (key === 'identityCategoryId' && natureMissing.value
    && (selected === 'same' || selected.some(id => !isSelected(key, id)))) return;
  const source = props.modelValue;
  const directory = props.directory;
  const current = () => !disposed && !props.disabled && props.modelValue === source && props.directory === directory;
  const next = { ...source };
  if (key === 'workGroupId' && !selected.length && source.workGroupId
    && (props.independentNature ? Object.keys(source).some(name => name !== key && source[name]?.length) : !natureMissing.value)) {
    const accepted = await confirmAction({ title: ui.removeCondition, body: ui.dimensionLabel(ui.workGroup, ui.noLimit),
      confirmText: ui.removeCondition, cancelText: ui.cancel });
    if (!accepted || !current()) return;
  }
  if (key === 'departmentId' && Array.isArray(next.workGroupId) && next.workGroupId.length) {
    const retained = await reconcileGroups(selected, next.workGroupId);
    if (!retained || !current()) return;
    if (retained.length) next.workGroupId = retained;
    else delete next.workGroupId;
  }
  if (key === 'workGroupId' && source.workGroupId === 'same' && Array.isArray(selected) && selected.length) {
    const retained = await reconcileGroups(next.departmentId, selected);
    if (!retained || !current()) return;
    selected = retained;
  }
  if (selected.length) next[key] = selected;
  else delete next[key];
  emit('update:modelValue', next);
}
function toggleSame(key) {
  const previous = props.fixed?.[key];
  replace(key, props.modelValue[key] === 'same' ? (previous || []) : 'same');
}
function toggle(key, id) {
  const values = Array.isArray(props.modelValue[key]) ? props.modelValue[key] : [];
  if (!values.includes(id) && (key === 'workGroupId' || key === 'departmentId')
    && !choices(key).some(item => item.id === id)) return;
  replace(key, values.includes(id) ? values.filter(item => item !== id) : [...values, id]);
}
</script>
<style scoped>
.dimension-summary { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--ui-inline-gap); cursor: pointer; }
.dimension-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-inline-gap); margin-top: var(--ui-list-gap); }
.dimension-option { display: flex; align-items: center; justify-content: center; min-width: 0; min-height: var(--ui-compact-height); padding: var(--ui-control-padding-y) var(--ui-control-padding-x); line-height: var(--ui-leading-control); text-align: center; overflow-wrap: anywhere; cursor: pointer; }

@media (min-width: 900px) { .dimension-options { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
