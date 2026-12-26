<template>
  <GlassDialog :title="title" :busy="busy" @close="emit('cancel')">
    <template #toolbar>
      <div class="selection-summary">
        <span class="chip chip-blue" aria-live="polite">{{ summary }}</span>
        <button v-if="chosen.length" type="button" class="btn-quiet" :disabled="busy"
          :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? ui.collapseSelected : ui.expandSelected }}</button>
      </div>
      <div v-if="expanded && chosen.length" class="selection-chosen">
        <span v-for="item in chosen" :key="keyOf(item)" :class="list ? 'selection-person stack-tight' : 'chip chip-blue'">
          <strong>{{ item.name }}</strong><slot name="summaryDetail" :item="item" />
        </span>
      </div>
    </template>
    <slot name="intro" />
    <div class="selection-browser stack-tight" :class="browserClass">
      <slot />
      <div v-if="filtered.length" class="selection-grid" :class="{ 'selection-list': list }">
        <button v-for="item in filtered" :key="keyOf(item)" type="button" class="list-row selection-option-card"
          :class="[optionClass, {
            'selection-option-card-selected': selected.has(keyOf(item)),
            [optionClass + '-selected']: selected.has(keyOf(item)),
            'compact-choice': !list && !isDetail(item),
            'selection-detail': !list && isDetail(item)
          }]"
          :aria-pressed="selected.has(keyOf(item))" :disabled="busy || (item.removeOnly && !selected.has(keyOf(item)))"
          @click="emit('toggle', item)">
          <span class="selection-option-body stack-tight" :class="{ 'object-option-content': !list }">
            <strong class="list-row-title">{{ item.name }}</strong>
            <slot name="detail" :item="item" />
          </span>
        </button>
      </div>
      <div v-else class="empty-state">{{ emptyText }}</div>
    </div>
    <template #footer>
      <div class="selection-footer stack-tight">
        <div v-if="$slots.footerFeedback" :class="list ? 'personnel-picker-feedback' : 'object-picker-feedback'" class="selection-feedback"><slot name="footerFeedback" /></div>
        <div class="selection-actions">
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ ui.cancelSelection }}</button>
          <button type="button" class="btn btn-primary" :disabled="busy || confirmDisabled"
            @click="emit('confirm')">{{ confirmLabel }}</button>
        </div>
      </div>
    </template>
  </GlassDialog>
</template>

<script setup>
import { ref, watch } from 'vue';
import GlassDialog from './GlassDialog.vue';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';

const props = defineProps({
  title: String,
  busy: Boolean,
  confirmDisabled: Boolean,
  confirmLabel: { type: String, default: ui.confirm },
  list: Boolean,
  browserClass: String,
  optionClass: { type: String, required: true },
  filtered: { type: Array, required: true },
  selected: { type: Set, required: true },
  chosen: { type: Array, required: true },
  keyOf: { type: Function, default: item => item.id },
  summary: String,
  emptyText: String
});
const emit = defineEmits(['cancel', 'confirm', 'toggle']);
const isDetail = item => !!item.description || item.name?.length > 30;
const expanded = ref(false);
watch(() => props.chosen.length, count => { if (!count) expanded.value = false; });
</script>

<style scoped>
.selection-browser, .selection-footer { width: 100%; min-width: 0; }
.selection-browser { padding-bottom: var(--ui-list-gap); gap: var(--ui-list-gap); }
.selection-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-list-gap);
}
.selection-grid > :only-child { grid-column: 1 / -1; }
.selection-option-card { align-items: center; min-height: var(--ui-control-height); font: inherit; }
.selection-detail { grid-column: span 2; align-items: flex-start; }
.selection-list { grid-template-columns: minmax(0, 1fr); }
.selection-person { min-width: 0; width: 100%; overflow-wrap: anywhere; }
.selection-chosen .chip {
  display: block;
  align-self: flex-start;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.selection-summary, .selection-chosen { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ui-inline-gap); }
.selection-chosen { margin-top: var(--ui-inline-gap); }
.selection-summary { justify-content: space-between; min-height: var(--ui-compact-height); }
.selection-chosen, .selection-feedback { overflow-y: auto; max-height: min(15dvh, calc(3 * var(--ui-control-height))); overscroll-behavior: contain; }
.selection-feedback { overflow-wrap: anywhere; }
.selection-feedback :deep(p) { margin: 0; }
@media (min-width: 520px) {
  .selection-grid:not(.selection-list) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .selection-grid:has(.selection-detail) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .selection-detail { grid-column: auto; }
}
@media (min-width: 900px) {
  .selection-grid:not(.selection-list) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .selection-detail { grid-column: span 2; }
}
</style>
