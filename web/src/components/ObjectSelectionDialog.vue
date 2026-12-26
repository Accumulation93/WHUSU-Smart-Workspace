<template>
  <SelectionDialog :title="title" :busy="busy" :confirm-disabled="confirmDisabled" :confirm-label="confirmLabel"
    :option-class="optionClass" :browser-class="organizations ? 'copy-organizations' : ''" :filtered="filtered"
    :selected="selected" :chosen="chosen" :summary="countLabel(selected.size)"
    :empty-text="options.length ? noMatch : emptyText || noMatch"
    @cancel="emit('cancel')" @toggle="toggle" @confirm="emit('confirm', [...selected])">
    <template #intro><slot :selected-count="selected.size" /></template>
    <div class="selection-bar">
      <div class="selection-tools">
        <input ref="search" v-model="query" class="field-input" :disabled="busy"
          :placeholder="searchLabel" :aria-label="searchAriaLabel || searchLabel" />
        <label v-for="filter in definitions" :key="filter.key" class="selection-filter">
          <span v-if="!filter.allLabel" class="field-label">{{ filter.label }}</span>
          <select class="field-input" :disabled="busy" :aria-label="filter.label" :value="values.get(filter.key) ?? ''"
            @change="values.set(filter.key, $event.target.value)">
            <option value="">{{ filter.allLabel || ui.all }}</option>
            <option v-for="item in filter.options" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
      </div>
      <div class="selection-actions">
        <button type="button" class="btn-quiet" :disabled="busy || !selectable.length"
          @click="setVisible(!(organizations && allVisible))">{{ organizations && allVisible ? batch.clearVisible : batch.selectVisible }}</button>
        <button v-if="organizations" type="button" class="btn-quiet" :disabled="busy || !selected.size"
          @click="update(new Set())">{{ batch.clearSelection }}</button>
        <button v-else type="button" class="btn-quiet" :disabled="busy || !visibleSelected"
          @click="setVisible(false)">{{ batch.clearVisible }}</button>
      </div>
    </div>
    <span v-if="organizations && query.trim()" class="muted">{{ batch.visibleSelectionHelp }}</span>
    <template #detail="{item}">
      <span v-if="item.groupName || item.departmentName" class="chip chip-blue selection-group">{{ item.groupName || item.departmentName }}</span>
      <span v-if="item.description" class="muted object-option-description">{{ item.description }}</span>
    </template>
    <template #summaryDetail="{item}">
      <span v-if="item.groupName || item.departmentName" class="chip chip-blue selection-group">{{ item.groupName || item.departmentName }}</span>
    </template>
    <template v-if="$slots.footerFeedback" #footerFeedback><slot name="footerFeedback" /></template>
  </SelectionDialog>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { activeFilters, matchesFilters, workGroupFilters } from '@/runtime/objectPickerFilters.js';
import SelectionDialog from './SelectionDialog.vue';
import authorization from '@/locales/zh-CN/shared/authorization.js';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';
import scoring from '@/locales/zh-CN/shared/scoringExtension.js';

const props = defineProps({
  title: { type: String, required: true },
  busy: Boolean,
  confirmDisabled: Boolean,
  confirmLabel: { type: String, default: ui.confirm },
  options: { type: Array, default: () => [] },
  value: { type: Array, default: () => [] },
  departments: { type: Array, default: () => [] },
  filters: { type: Array, default: () => [] },
  withGroups: Boolean,
  searchLabel: String,
  searchAriaLabel: String,
  emptyText: String,
  noMatch: String,
  countLabel: { type: Function, required: true },
  optionClass: String,
  organizations: Boolean,
  preserveMissing: Boolean
});
const emit = defineEmits(['cancel', 'confirm', 'selectionchange']);
const batch = authorization.configurationCopy.batch;
const search = ref(null);
const query = ref('');
const values = reactive(new Map());
const catalog = computed(() => new Map(props.options.map(item => [item.id, item])));
const selected = ref(new Set(props.value.filter(id => props.preserveMissing || catalog.value.has(id))));
const chosen = computed(() => Array.from(selected.value, id => catalog.value.get(id)).filter(Boolean));
const definitions = computed(() => {
  const filters = props.filters.filter(filter => filter.key && filter.options?.length);
  if (props.departments.length && !filters.some(filter => filter.key === 'departmentId')) {
    filters.push(...workGroupFilters(props.departments));
  }
  if (props.withGroups && !filters.some(filter => filter.key === 'groupName')) {
    const names = new Set(props.options.map(item => item.groupName).filter(Boolean));
    if (names.size) filters.push({ key: 'groupName', label: scoring.objectGroup, allLabel: scoring.allGroups,
      options: Array.from(names, id => ({ id, name: id })) });
  }
  return filters;
});
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  const active = activeFilters(definitions.value, values);
  return props.options.filter(item => matchesFilters(item, active)
    && (!keyword || [item.name, item.description, item.groupName, item.departmentName].filter(Boolean).join(' ').toLowerCase().includes(keyword)));
});
const selectable = computed(() => filtered.value.filter(item => !item.removeOnly));
const visibleSelected = computed(() => filtered.value.some(item => selected.value.has(item.id)));
const allVisible = computed(() => selectable.value.length > 0 && selectable.value.every(item => selected.value.has(item.id)));

function update(next) {
  if (props.busy) return;
  selected.value = next;
  emit('selectionchange', { count: next.size });
}
function toggle(item) {
  const next = new Set(selected.value);
  if (next.has(item.id)) next.delete(item.id);
  else if (!item.removeOnly) next.add(item.id);
  update(next);
}
function setVisible(add) {
  const next = new Set(selected.value);
  for (const item of filtered.value) {
    if (!add) next.delete(item.id);
    else if (!item.removeOnly) next.add(item.id);
  }
  if (next.size !== selected.value.size) update(next);
}
onMounted(async () => {
  if (!props.organizations) return;
  await nextTick();
  search.value?.focus({ preventScroll: true });
});
</script>

<style scoped>
.selection-bar { display: grid; gap: var(--ui-list-gap); grid-template-columns: minmax(0, 1fr); }
.selection-tools { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-list-gap); }
.selection-tools:has(.selection-filter:only-of-type) { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); }
.selection-tools > :only-child, .selection-tools:has(.selection-filter + .selection-filter) input { grid-column: 1 / -1; }
.selection-tools > * { min-width: 0; margin: 0; }

.selection-filter { display: flex; align-items: center; gap: var(--ui-inline-gap); }
.selection-filter .field-label { flex: none; margin: 0; }
.selection-filter select { flex: 1; min-width: 0; }
.selection-group { display: block; align-self: flex-start; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.object-option-description { white-space: pre-wrap; }


@media (min-width: 520px) {
  .selection-bar:not(:has(.selection-filter + .selection-filter)) { grid-template-columns: minmax(0, 1fr) auto; }
}
</style>
