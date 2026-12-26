<template>
  <div class="scope-fields stack-tight">
    <section v-for="field in fields" :key="field.key" class="scope-field stack-tight"
      role="group" :aria-label="field.label" :data-scope="field.key">
      <div class="scope-header">
        <span class="field-label">{{ field.label }}</span>
        <div class="scope-actions">
          <button v-for="choice in choices" :key="choice.value" type="button"
            class="selection-option-card compact-choice" :class="{ 'selection-option-card-selected': field.mode === choice.value }"
            :aria-pressed="field.mode === choice.value" :disabled="disabled"
            :aria-haspopup="choice.value === 'specified' ? 'dialog' : undefined"
            @click="setMode(field, choice.value)">{{ choice.label }}</button>
        </div>
      </div>
      <button v-if="field.mode === 'specified'" class="btn-quiet scope-summary" type="button"
        aria-haspopup="dialog" :aria-label="field.department ? undefined : field.summary" :disabled="disabled" @click="open(field)">
        <WorkGroupLabel v-if="field.department" :name="field.summary" :department="field.department" />
        <span v-else>{{ field.summary }}</span>
      </button>
    </section>
  </div>
  <DictionaryPicker v-if="picker" :title="picker.label" :options="picker.options"
    :value="picker.ids" :filters="picker.filters" :empty-text="text.empty" @cancel="close" @confirm="confirm" />
</template>

<script setup>
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';
import { workGroupFilters } from '@/runtime/objectPickerFilters.js';
import WorkGroupLabel from './WorkGroupLabel.vue';
import DictionaryPicker from './DictionaryPicker.vue';
import controls from '@/locales/zh-CN/shared/controlLayout.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import { dimensions, optionName, groupDepartment } from '@/runtime/scoringParticipantScope.js';

const text = extension.participantScope;
const props = defineProps({
  modelValue: { type: Object, required: true },
  dictionaries: { type: Object, required: true },
  target: Boolean,
  disabled: Boolean
});
const emit = defineEmits(['update:modelValue', 'picking']);
const picker = shallowRef(null);
const choices = computed(() => (props.target ? ['any', 'same', 'specified'] : ['any', 'specified'])
  .map(value => ({ value, label: text[value] })));

function compatible(key, item) {
  const { departmentIds, natureIds } = props.modelValue;
  if (key === 'workGroupIds' && Array.isArray(departmentIds) && departmentIds.length) {
    return departmentIds.includes(item.departmentId);
  }
  if (key === 'identityIds' && Array.isArray(natureIds) && natureIds.length) {
    return item.natureIds?.some(id => natureIds.includes(id));
  }
  return true;
}

const fields = computed(() => dimensions.map(({ key, label }) => {
  const value = props.modelValue[key];
  const mode = value === null ? 'any' : value === 'same' ? 'same' : 'specified';
  const ids = Array.isArray(value) ? value : [];
  const summary = ids.length === 1 ? optionName(props.dictionaries, key, ids[0]) : controls.selectedItems(ids.length);
  const department = key === 'workGroupIds' && ids.length === 1 ? groupDepartment(props.dictionaries, ids[0]) : '';
  return { key, label, mode, ids, summary, department };
}));

function update(key, value) {
  if (!props.disabled) emit('update:modelValue', { ...props.modelValue, [key]: value });
}
function setMode(field, mode) {
  if (mode === 'specified') open(field);
  else if (mode !== field.mode) update(field.key, mode === 'any' ? null : 'same');
}

function open({ key, label, ids }) {
  if (props.disabled || picker.value) return;
  const catalog = props.dictionaries[key];
  const selected = new Set(ids);
  const options = [];
  for (const id of new Set([...catalog.keys(), ...selected])) {
    const selectable = catalog.has(id) && compatible(key, catalog.get(id));
    if (selectable || selected.has(id)) options.push({
      id, name: optionName(props.dictionaries, key, id), removeOnly: !selectable, departmentId: catalog.get(id)?.departmentId,
      departmentName: key === 'workGroupIds' ? groupDepartment(props.dictionaries, id) : ''
    });
  }
  const filters = key === 'workGroupIds'
    ? workGroupFilters([...props.dictionaries.departmentIds.values()], props.modelValue.departmentIds)
    : [];
  picker.value = { key, label, ids: ids.slice(), options, filters };
  emit('picking', true);
}
function close() {
  if (!picker.value) return;
  picker.value = null;
  emit('picking', false);
}
function confirm(ids) {
  const field = picker.value;
  close();
  if (field) update(field.key, ids.slice());
}
watch([() => props.disabled, () => props.modelValue, () => props.dictionaries], close);
onBeforeUnmount(close);
</script>

<style scoped>
.scope-fields { min-width:0; gap:var(--ui-field-gap); }
.scope-field { min-width:0; }
.scope-header { display:grid; align-items:center; gap:var(--ui-inline-gap); grid-template-columns:minmax(0,1fr) minmax(0,2fr); }
.scope-actions { display:flex; gap:var(--ui-inline-gap); }
.scope-actions button {
  min-width:0; min-height:var(--ui-control-height); align-items:center; justify-content:center;
  padding:var(--ui-compact-padding-y) var(--ui-compact-padding-x);
  color:var(--ui-text); text-align:center; font-size:var(--ui-type-control); line-height:var(--ui-leading-control);
  overflow-wrap:anywhere;
}
.scope-actions button { flex:1 1 0; }
.scope-actions button:nth-child(2):nth-last-child(2) { flex-grow:2.4; }

.scope-summary { flex-wrap:wrap; align-self:flex-start; min-width:0; max-width:100%; overflow-wrap:anywhere; }
.scope-summary::after { content:'⌄'; }

@media (max-width:519px) {
  .scope-header { grid-template-columns:minmax(0,1fr); }
}
@media (min-width:520px) {
  .scope-summary { margin-inline-start:calc((100% + var(--ui-inline-gap)) / 3);max-width:calc((100% - var(--ui-inline-gap)) * 2 / 3); }
}
</style>
