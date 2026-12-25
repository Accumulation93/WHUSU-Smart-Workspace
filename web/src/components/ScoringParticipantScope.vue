<template>
  <div class="scope-fields stack-tight">
    <section v-for="field in fields" :key="field.key" class="scope-field stack-tight"
      role="group" :aria-label="field.label" :data-scope="field.key">
      <div class="scope-header">
        <span class="field-label">{{ field.label }}</span>
        <div class="scope-actions">
          <button v-for="choice in choices" :key="choice.value" type="button"
            class="selection-option-card" :class="{ 'selection-option-card-selected': field.mode === choice.value }"
            :aria-pressed="field.mode === choice.value" :disabled="disabled"
            @click="setMode(field, choice.value)">{{ choice.label }}</button>
        </div>
      </div>
      <div v-if="field.mode === 'specified'" class="scope-options">
        <button v-for="item in field.options" :key="item.id" type="button"
          class="selection-option-card" :class="{ 'selection-option-card-selected': item.selected }"
          :aria-pressed="item.selected" :disabled="disabled || (!item.selected && !item.compatible)"
          @click="toggle(field.key, item.id)">{{ item.name }}</button>
        <span v-if="!field.options.length" class="muted">{{ text.empty }}</span>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import { dimensions, optionName } from '@/runtime/scoringParticipantScope.js';

const text = extension.participantScope;
const props = defineProps({
  modelValue: { type: Object, required: true },
  dictionaries: { type: Object, required: true },
  target: Boolean,
  disabled: Boolean
});
const emit = defineEmits(['update:modelValue']);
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
  const options = [];
  if (mode === 'specified') {
    const selected = new Set(Array.isArray(value) ? value : []);
    const catalog = props.dictionaries[key];
    for (const id of new Set([...catalog.keys(), ...selected])) {
      const valid = catalog.has(id) && compatible(key, catalog.get(id));
      if (valid || selected.has(id)) options.push({
        id, selected: selected.has(id), compatible: valid, name: optionName(props.dictionaries, key, id)
      });
    }
  }
  return { key, label, mode, options };
}));

function update(key, value) {
  if (!props.disabled) emit('update:modelValue', { ...props.modelValue, [key]: value });
}
function setMode(field, mode) {
  if (mode !== field.mode) update(field.key, mode === 'any' ? null : mode === 'same' ? 'same' : []);
}
function toggle(key, id) {
  const current = new Set(props.modelValue[key]);
  if (current.has(id)) current.delete(id);
  else current.add(id);
  update(key, [...current]);
}
</script>

<style scoped>
.scope-fields { min-width:0; gap:var(--ui-field-gap); }
.scope-field { min-width:0; }
.scope-header { display:grid; align-items:center; gap:var(--ui-inline-gap); grid-template-columns:minmax(0,1fr) minmax(0,2fr); }
.scope-actions { display:flex; gap:var(--ui-inline-gap); }
.scope-actions button,.scope-options button {
  min-width:0; min-height:var(--ui-control-height); align-items:center; justify-content:center;
  padding:var(--ui-compact-padding-y) var(--ui-compact-padding-x);
  color:var(--ui-text); text-align:center; font-size:var(--ui-type-control); line-height:var(--ui-leading-control);
  overflow-wrap:anywhere;
}
.scope-actions button { flex:1 1 0; }
.scope-actions button:nth-child(2):nth-last-child(2) { flex-grow:2.4; }
.scope-options { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--ui-inline-gap); }
.scope-fields .selection-option-card-selected { border-color:var(--ui-blue-500);color:var(--ui-chip-blue-text);font-weight:600; }
@media (max-width:519px) {
  .scope-header { grid-template-columns:minmax(0,1fr); }
}
@media (min-width:520px) {
  .scope-options { grid-template-columns:repeat(2,minmax(0,1fr));margin-inline-start:calc((100% + var(--ui-inline-gap)) / 3); }
}
@media (min-width:900px) {
  .scope-options { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
</style>
