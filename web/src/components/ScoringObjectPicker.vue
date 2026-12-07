<template>
  <GlassDialog :title="title || text.chooseObjects" :busy="busy" @close="$emit('cancel')">
    <slot :selected-count="selected.length" />
    <input v-model="query" class="field-input" :disabled="busy" :placeholder="text.objectSearch" :aria-label="text.objectSearch" />
    <label class="field"><span class="field-label">{{ text.objectGroup }}</span><select v-model="group" class="field-input" :disabled="busy"><option value="">{{ text.allGroups }}</option><option v-for="name in groups" :key="name" :value="name">{{ name }}</option></select></label>
    <div class="row row-wrap"><span class="chip chip-blue">{{ text.selectedObjectCount.replace('{count}', selected.length) }}</span></div>
    <div v-if="!filtered.length" class="empty-state">{{ options.length ? text.noMatchingObjects : text.emptyObjects }}</div>
    <button v-for="item in filtered" :key="item.id" type="button" class="list-row object-option" :class="{ 'object-option-selected': selected.includes(item.id) }" :aria-pressed="selected.includes(item.id)" :disabled="busy" @click="toggle(item.id)"><span class="stack-tight object-option-content"><strong class="list-row-title">{{ item.name }}</strong><span v-if="item.groupName" class="chip chip-blue">{{ item.groupName }}</span><span v-if="item.description" class="muted object-option-description">{{ item.description }}</span></span></button>
    <template #footer>
      <div v-if="$slots.footerFeedback" class="object-picker-feedback"><slot name="footerFeedback" /></div>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="$emit('cancel')">{{ ui.cancelSelection }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy || confirmDisabled" @click="$emit('confirm', selected.slice())">{{ ui.confirm }}</button>
    </template>
  </GlassDialog>
</template>
<script setup>
import { computed, ref } from 'vue';
import GlassDialog from './GlassDialog.vue';
import text from '@/locales/zh-CN/shared/scoringExtension.js';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';
const props = defineProps({ title: String, busy: Boolean, confirmDisabled: Boolean, options: { type: Array, default: () => [] }, value: { type: Array, default: () => [] } });
const emit = defineEmits(['cancel', 'confirm', 'selectionchange']);
const selected = ref([...new Set(props.value)].filter(id => props.options.some(item => item.id === id)));
const query = ref('');
const group = ref('');
const groups = computed(() => [...new Set(props.options.map(item => item.groupName).filter(Boolean))]);
const filtered = computed(() => props.options.filter(item => (!group.value || item.groupName === group.value) && [item.name, item.description, item.groupName].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())));
function toggle(id) {
  if (props.busy) return;
  selected.value = selected.value.includes(id) ? selected.value.filter(value => value !== id) : [...selected.value, id];
  emit('selectionchange', { count: selected.value.length });
}
</script>
<style scoped>
.object-option { width: 100%; min-width: 0; text-align: left; color: var(--ui-text); font: inherit; cursor: pointer; }
.object-option-content { width: 100%; min-width: 0; overflow-wrap: anywhere; }
.object-option-content .chip { align-self: flex-start; max-width: 100%; white-space: normal; }
.object-option-description { white-space: pre-wrap; }
.object-option-selected { border-color: var(--ui-blue-700); background: var(--ui-chip-blue-bg); }
.object-picker-feedback { grid-column: 1 / -1; flex: 0 0 100%; }
</style>
