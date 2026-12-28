<template>
  <GlassDialog :title="title" :busy="busy" compact-heading :scroll-toolbar="scrollSelection" @close="emit('cancel')">
    <template #toolbar>
      <div ref="summaryBar" class="selection-summary" role="group" :aria-label="summary" tabindex="-1">
        <span class="chip chip-blue" aria-live="polite">{{ summary }}</span>
        <button v-if="chosen.length" type="button" class="btn-quiet" :disabled="busy"
          :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? ui.collapseSelected : ui.expandSelected }}</button>
      </div>
      <p v-if="unavailableReason && !missing.length" class="notice-line" role="alert">{{ unavailableReason }}</p>
      <div v-if="expanded && chosen.length" ref="chosenList" class="selection-chosen" :class="{ 'selection-flow': scrollSelection }">
        <button v-for="item in chosen" :key="keyOf(item)" type="button"
          :class="list ? 'selection-person list-row selection-option-card-selected' : 'chip chip-blue'"
          :disabled="busy || !canRemoveOption(item)"
          @click="removeSelected($event, keyOf(item))">
          <span class="selection-identity stack-tight">
            <strong>{{ optionTitle(item) }}</strong><slot name="summaryDetail" :item="item" />
          </span>
          <UiIcon v-if="canRemoveOption(item)"
            name="x" size-role="context-trailing" :aria-label="scoring.visibilityGroups.remove" />
        </button>
      </div>
    </template>
    <div v-if="missing.length" class="selection-missing stack-tight">
      <p class="notice-line" role="alert">{{ scoring.participantScope.unavailable }}</p>
      <div v-for="id in missing" :key="id" class="selection-missing-row">
        <span>{{ scoring.visibilityGroups.unavailableOption }}</span>
        <button type="button" class="btn-quiet btn-quiet-danger" @click="removeSelected($event, id)">{{ scoring.visibilityGroups.remove }}</button>
      </div>
    </div>
    <slot name="intro" />
    <div data-dialog-anchor class="selection-browser stack-tight" :class="browserClass" @change="revealControl"
      @focusin="revealControl" @input="revealControl" @click.capture="retainKeyboardFocus">
      <slot />
      <div v-if="filtered.length" class="selection-grid" :class="{ 'selection-list': list, 'selection-simple': simpleGrid }">
        <button v-for="item in filtered" :key="keyOf(item)" type="button" class="list-row selection-option-card"
          :class="[optionClass, {
            'selection-option-card-selected': selected.has(keyOf(item)),
            [optionClass + '-selected']: selected.has(keyOf(item)),
            'compact-choice': !list && !isDetail(item),
            'selection-detail': !list && isDetail(item),
            'selection-long': !list && isLong(item)
          }]"
          :aria-pressed="selected.has(keyOf(item))" :disabled="busy || (selected.has(keyOf(item)) ? !canRemoveOption(item) : item.disabled || item.removeOnly || fixedChoice)"
          @click="emit('toggle', item)">
          <span class="selection-option-body stack-tight" :class="{ 'object-option-content': !list }">
            <strong class="list-row-title">{{ optionTitle(item) }}</strong>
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
          <button type="button" class="btn btn-primary" :disabled="busy || confirmDisabled || missing.length > 0 || !!unavailableReason"
            @click="emit('confirm')">{{ confirmLabel }}</button>
        </div>
      </div>
    </template>
  </GlassDialog>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { canRemoveOption, selectionIssue } from '@/runtime/objectPickerFilters.js';
import scoring from '@/locales/zh-CN/shared/scoringExtension.js';
import UiIcon from './UiIcon.vue';
import GlassDialog from './GlassDialog.vue';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';

const props = defineProps({
  title: String,
  busy: Boolean,
  confirmDisabled: Boolean,
  confirmLabel: { type: String, default: ui.confirm },
  list: Boolean,
  single: Boolean,
  browserClass: String,
  optionClass: { type: String, required: true },
  filtered: { type: Array, required: true },
  selected: { type: Set, required: true },
  chosen: { type: Array, required: true },
  keyOf: { type: Function, default: item => item.id },
  summary: String,
  emptyText: String
});
const emit = defineEmits(['cancel', 'confirm', 'toggle', 'remove']);
const missing = computed(() => {
  if (props.busy || !props.selected.size) return [];
  const available = new Set(props.chosen.map(props.keyOf));
  return Array.from(props.selected).filter(id => !available.has(id));
});
const fixedChoice = computed(() => props.single && props.chosen.some(item => !canRemoveOption(item)));
const optionTitle = item => !props.list && item.departmentName && item.displayName || item.name;
const isLong = item => [optionTitle(item), item.departmentName, item.groupName].some(value => value?.length > 30);
const isDetail = item => !!item.description || isLong(item);
const simpleGrid = computed(() => !props.list && !props.filtered.some(isDetail));
const summaryBar = ref(null);

async function revealControl(event) {
  const field = event.target;
  const filter = field instanceof HTMLSelectElement;
  const search = field instanceof HTMLInputElement && event.type !== 'change';
  if (!search && !(filter && event.type === 'change')) return;
  const browser = event.currentTarget;
  await nextTick();
  const body = field.closest('.dialog-body');
  if (!body || !field.isConnected || (search && field !== document.activeElement)) return;
  const bounds = body.getBoundingClientRect();
  const control = field.closest('.wrapping-select') || field;
  const rect = control.getBoundingClientRect();
  const changed = filter || event.type === 'input';
  const first = changed && browser.querySelector('.selection-option-card, .empty-state')?.getBoundingClientRect();
  const bottom = first ? Math.min(first.bottom, rect.top + bounds.height) : rect.bottom;
  if (rect.top < bounds.top || rect.height > bounds.height) body.scrollTop += rect.top - bounds.top;
  else if (bottom > bounds.bottom) body.scrollTop += bottom - bounds.bottom;
}

function retainKeyboardFocus(event) {
  if (event.detail !== 0) return;
  const button = event.target.closest('button');
  if (!button || document.activeElement !== button) return;
  const browser = event.currentTarget;
  requestAnimationFrame(() => {
    if (!browser.isConnected || (button.isConnected && !button.disabled)
      || (document.activeElement !== document.body && document.activeElement !== button)) return;
    const adjacent = button.closest('.selection-actions')?.querySelector('button:enabled');
    (adjacent || browser.querySelector('input:enabled'))?.focus();
  });
}

async function removeSelected(event, id) {
  const button = event.currentTarget;
  if (props.busy || button.disabled || !props.selected.has(id)) return;
  const list = event.detail === 0 && button.closest('.selection-chosen, .selection-missing');
  const index = list ? [...list.querySelectorAll('button:enabled')].indexOf(button) : -1;
  emit('remove', id);
  if (index < 0) return;
  await nextTick();
  if (!summaryBar.value?.isConnected || document.activeElement !== document.body) return;
  const remaining = list.isConnected ? list.querySelectorAll('button:enabled') : [];
  (remaining[index] || remaining[remaining.length - 1] || summaryBar.value).focus();
}

const unavailableReason = computed(() => props.busy || missing.value.length ? '' : selectionIssue(props.chosen, props.single));
const expanded = ref(false);
watch(unavailableReason, reason => { if (reason) expanded.value = true; }, { immediate: true });
const chosenList = ref(null);
const scrollSelection = ref(false);
watch([chosenList, () => props.chosen], ([list], previous, onCleanup) => {
  if (!list) { scrollSelection.value = false; return; }
  if (scrollSelection.value) return;
  const observer = new ResizeObserver(() => {
    if (list.isConnected && [...list.children].some(row => row.offsetHeight > list.clientHeight + 1)) {
      scrollSelection.value = true;
      observer.disconnect();
    }
  });
  observer.observe(list);
  for (const row of list.children) observer.observe(row);
  onCleanup(() => observer.disconnect());
}, { flush: 'post' });
watch(() => props.chosen.length, count => { if (!count) expanded.value = false; });
</script>

<style scoped>
.selection-missing p { margin: 0; }
.selection-missing-row { display: flex; align-items: center; justify-content: space-between; gap: var(--ui-inline-gap); }
.selection-missing-row .btn-quiet { flex: none; }
.selection-browser, .selection-footer { width: 100%; min-width: 0; }
.selection-browser { padding-bottom: var(--ui-list-gap); gap: var(--ui-list-gap); }
.glass-dialog-short .selection-browser { padding-bottom: var(--ui-label-gap); gap: var(--ui-label-gap); }
.selection-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ui-list-gap);
}
.selection-option-card { flex: 1 0 calc((100% - var(--ui-list-gap)) / 2); align-items: center; min-height: var(--ui-control-height); }
.selection-detail { align-items: flex-start; }
.selection-list { display: grid; grid-template-columns: minmax(0, 1fr); }
.selection-grid > .selection-long { flex-basis: 100%; }
.selection-chosen > button,
.selection-chosen > button.chip {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: var(--ui-inline-gap);
  cursor: pointer;
  text-align: left;
}
.selection-chosen > button:disabled { cursor: default; }
.selection-identity { min-width: 0; flex: 1; overflow-wrap: anywhere; }
.selection-person { width: 100%; }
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
.selection-chosen.selection-flow, .glass-dialog-short .selection-chosen { max-height: none; overflow-y: visible; }
.selection-feedback { overflow-wrap: anywhere; }
.selection-feedback :deep(p) { margin: 0; }
@media (max-width: 519px) {
  .selection-detail { flex-basis: 100%; }
}
@media (min-width: 520px) and (max-width: 899px) {
  .selection-simple > .selection-option-card { flex-basis: calc((100% - 2 * var(--ui-list-gap)) / 3); }
}
@media (min-width: 900px) {
  .selection-option-card:not(.selection-detail) { flex-basis: calc((100% - 3 * var(--ui-list-gap)) / 4); }
}
</style>
