<template>
  <SelectionDialog :title="title" :busy="busy" :confirm-disabled="confirmDisabled" :confirm-label="confirmLabel"
    :option-class="optionClass" :browser-class="organizations ? 'copy-organizations' : ''" :filtered="filtered"
    :selected="selected" :chosen="chosen" :single="single" :summary="countLabel(selected.size)"
    :empty-text="options.length ? noMatch : emptyText || noMatch"
    @cancel="emit('cancel')" @toggle="toggle" @remove="remove" @confirm="emit('confirm', [...selected])">
    <template #intro><slot :selected-count="selected.size" /></template>
    <div class="selection-bar">
      <div class="selection-tools">
        <input ref="search" v-model="query" class="field-input" :disabled="busy"
          :placeholder="searchLabel" :aria-label="searchAriaLabel || searchLabel" />
        <label v-for="filter in definitions" :key="filter.key" class="selection-filter">
          <span v-if="!filter.allLabel" class="field-label">{{ filter.label }}</span>
          <WrappingSelect :label="filter.selected?.name || filter.allLabel || ui.all">
            <select :disabled="busy" :aria-label="filter.label" :value="filter.selected?.id ?? ''"
              @change="manual.set(filter.key, $event.target.value)">
              <option value="">{{ filter.allLabel || ui.all }}</option>
              <option v-for="item in filter.options" :key="item.id" :value="item.id">{{ item.name }}</option>
            </select>
          </WrappingSelect>
        </label>
      </div>
      <div class="selection-actions">
        <button v-if="!single" type="button" class="btn-quiet" :disabled="busy || !selectable.length"
          @click="setVisible(!(organizations && allVisible))">{{ organizations && allVisible ? batch.clearVisible : selectLabel }}</button>
        <button v-if="organizations || single" type="button" class="btn-quiet" :disabled="busy || !selected.size"
          @click="update(new Set())">{{ batch.clearSelection }}</button>
        <button v-else type="button" class="btn-quiet" :disabled="busy || !visibleSelected"
          @click="setVisible(false)">{{ batch.clearVisible }}</button>
      </div>
    </div>
    <span v-if="organizations && query.trim()" class="muted">{{ batch.visibleSelectionHelp }}</span>
    <template #detail="{item}">
      <span v-if="item.removeOnly && !item.keepOnConfirm" class="chip chip-orange selection-group">{{ authorization.configurationCopy.draft }}</span>
      <span v-if="showDepartment(item)" class="chip chip-blue selection-group">{{ item.departmentName }}</span>
      <span v-if="item.groupName" class="chip chip-green selection-group">{{ item.groupName }}</span>
      <span v-if="item.description" class="muted object-option-description">{{ item.description }}</span>
    </template>
    <template #summaryDetail="{item}">
      <span v-if="item.removeOnly && !item.keepOnConfirm" class="chip chip-orange selection-group">{{ authorization.configurationCopy.draft }}</span>
      <span v-if="item.departmentName" class="chip chip-blue selection-group">{{ item.departmentName }}</span>
      <span v-if="item.groupName" class="chip chip-green selection-group">{{ item.groupName }}</span>
    </template>
    <template v-if="$slots.footerFeedback" #footerFeedback><slot name="footerFeedback" /></template>
  </SelectionDialog>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watchEffect } from 'vue';
import { activeFilters, canRemoveOption, matchesFilters, workGroupFilters } from '@/runtime/objectPickerFilters.js';
import WrappingSelect from './WrappingSelect.vue';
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
  single: Boolean,
  preserveMissing: { type: Boolean, default: true }
});
const emit = defineEmits(['cancel', 'confirm', 'selectionchange']);
const batch = authorization.configurationCopy.batch;
const search = ref(null);
const query = ref('');
const manual = reactive(new Map());
const catalog = computed(() => new Map(props.options.map(item => [item.id, item])));
const selected = ref(new Set(props.value.filter(id => id != null && (props.preserveMissing || catalog.value.has(id)))));
const chosen = computed(() => {
  const rows = Array.from(selected.value, id => catalog.value.get(id)).filter(Boolean);
  return rows.filter(item => item.removeOnly).concat(rows.filter(item => !item.removeOnly));
});
const filterCatalog = computed(() => {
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
watchEffect(() => {
  if (props.busy) return;
  for (const [key, id] of manual) {
    const filter = filterCatalog.value.find(item => item.key === key);
    if (!filter || (id !== '' && !filter.options.some(option => String(option.id) === id))) manual.delete(key);
  }
});
const values = computed(() => new Map(filterCatalog.value.map(({ key, defaultId }) =>
  [key, manual.get(key) ?? String(defaultId ?? '')])));
const definitions = computed(() => filterCatalog.value.map(filter => ({
  ...filter, selected: filter.options.find(item => String(item.id) === values.value.get(filter.key))
})));
const departmentContext = computed(() => {
  const departments = definitions.value.filter(filter => filter.key === 'departmentId' || filter.key === 'deptId');
  if (departments.length !== 1 || !departments[0].selected) return null;
  const { key, selected, options } = departments[0];
  if (options.some(option => option.name === selected.name && String(option.id) !== String(selected.id))) return null;
  return selected.id != null && selected.id !== '' ? { key, id: String(selected.id), name: selected.name } : null;
});
function showDepartment(item) {
  if (!item.departmentName) return false;
  const department = departmentContext.value;
  if (!department || item.removeOnly || item.isAvailable === false || item.groupName || item.description
    || (item.sourceType && (item.sourceType !== 'hr.workGroups' || !item.sourceId))) return true;
  const owner = item[department.key];
  return owner == null || typeof owner === 'object' || String(owner) !== department.id
    || item.departmentName !== department.name;
}
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  const active = activeFilters(definitions.value, values.value);
  return props.options.filter(item => (!item.removeOnly || selected.value.has(item.id)) && matchesFilters(item, active)
    && (!keyword || [item.name, item.displayName, item.originalName, item.description, item.groupName, item.departmentName].filter(Boolean).join(' ').toLowerCase().includes(keyword)));
});
const canSelect = item => item.id != null && item.id !== '' && !item.removeOnly && !item.disabled;
const selectable = computed(() => filtered.value.filter(canSelect));
const selectableCount = computed(() => props.options.filter(canSelect).length);
const selectLabel = computed(() => selectable.value.length && selectable.value.length < selectableCount.value
  ? ui.selectResults : batch.selectVisible);
const visibleSelected = computed(() => filtered.value.some(item => selected.value.has(item.id) && canRemoveOption(item)));
const allVisible = computed(() => selectable.value.length > 0 && selectable.value.every(item => selected.value.has(item.id)));

function update(next) {
  if (props.busy) return;
  for (const id of selected.value) {
    if (!next.has(id) && !canRemoveOption(catalog.value.get(id))) next.add(id);
  }
  if (props.single && next.size > 1 && next.size >= selected.value.size) return;
  selected.value = next;
  emit('selectionchange', { count: next.size });
}
function remove(id) {
  const next = new Set(selected.value);
  if (next.delete(id)) update(next);
}
function toggle(item) {
  const next = new Set(selected.value);
  if (next.has(item.id)) next.delete(item.id);
  else if (!item.removeOnly) {
    if (props.single) next.clear();
    next.add(item.id);
  }
  update(next);
}
function setVisible(add) {
  const next = new Set(selected.value);
  for (const item of filtered.value) {
    if (!add) next.delete(item.id);
    else if (canSelect(item)) next.add(item.id);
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
.selection-tools > :only-child, .selection-tools:has(.selection-filter + .selection-filter) input,
.selection-actions > button:only-child { grid-column: 1 / -1; }
.selection-tools > * { min-width: 0; margin: 0; }

.selection-filter { display: flex; align-items: center; gap: var(--ui-inline-gap); }
.selection-filter .field-label { flex: none; margin: 0; }
.selection-filter .wrapping-select { flex: 1; min-width: 0; }
.selection-tools:has(.field-label) > :is(input, .selection-filter:only-of-type) { grid-column: 1 / -1; }
.selection-group { display: block; align-self: flex-start; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.object-option-description { white-space: pre-wrap; }


@media (max-width: 519px) {
  .selection-tools:has(.field-label) .selection-filter { grid-column: 1 / -1; }
}
@media (min-width: 520px) {
  .selection-bar:has(.field-label) { align-items: center; }
  .selection-bar:not(:has(.selection-filter + .selection-filter)) { grid-template-columns: minmax(0, 1fr) auto; }
}
</style>
