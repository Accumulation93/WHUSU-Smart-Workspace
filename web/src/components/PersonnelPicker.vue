<template>
  <SelectionDialog list :single="!multiple" :title="title" :busy="busy" :confirm-disabled="confirmDisabled"
    option-class="personnel-option" :filtered="filtered" :key-of="keyOf" :selected="selectedKeys" :chosen="chosen"
    :summary="mode === 'person' ? ui.selectedPeopleCount(selected.length) : ui.selectedAssignmentCount(selected.length)"
    :empty-text="options.length ? (mode === 'person' ? ui.noMatch : ui.noMatchingAssignments) : (mode === 'person' ? ui.empty : ui.emptyAssignments)"
    @cancel="$emit('cancel')" @toggle="toggle(keyOf($event))" @remove="remove" @confirm="$emit('confirm', chosen)">
    <template #intro><slot :selected-count="selected.length" /></template>
    <input v-model="query" class="field-input" :disabled="busy" :placeholder="ui.searchPlaceholder" :aria-label="ui.searchPlaceholder" />
    <div class="personnel-filters" :class="{ 'personnel-long-values': wideFilters }">
      <label v-for="filter in filterDefinitions" :key="filter.key" class="field">
        <span class="field-label">{{ filter.label }}</span>
        <WrappingSelect :label="filters[filter.key] || ui.all">
          <template v-if="filter.key === 'workGroup'" #value>
            <WorkGroupLabel v-if="selectedGroup" :name="selectedGroup.name" :department="groupDepartmentLabel" />
            <template v-else>{{ ui.all }}</template>
          </template>
          <select v-model="filters[filter.key]" :disabled="busy" :aria-label="filter.label"
            :aria-description="filter.key === 'workGroup' ? selectedGroup?.department : undefined">
            <option value="">{{ ui.all }}</option>
            <template v-if="filter.key === 'workGroup'">
              <template v-for="[department, groups] in groupOptions" :key="department">
                <optgroup v-if="department" :label="department">
                  <option v-for="[id, name] in groups" :key="id" :value="id">{{ name }}</option>
                </optgroup>
                <template v-else>
                  <option v-for="[id, name] in groups" :key="id" :value="id">{{ name }}</option>
                </template>
              </template>
            </template>
            <template v-else>
              <option v-for="value in choices(filter.key)" :key="value" :value="value">{{ value }}</option>
            </template>
          </select>
        </WrappingSelect>
      </label>
    </div>
    <p v-if="value.length && !selected.length" class="muted">{{ ui.noSelection }}</p>
    <template #detail="{item}">
      <AssignmentTags v-for="row in tuples(item)" :key="row.assignmentId" :assignment="row" :work-group-label="row.groupLabel" show-missing />
    </template>
    <template #summaryDetail="{item}">
      <AssignmentTags v-for="row in tuples(item)" :key="row.assignmentId" :assignment="row" :work-group-label="row.groupLabel" show-missing />
    </template>
    <template v-if="$slots.footerFeedback" #footerFeedback><slot name="footerFeedback" /></template>
  </SelectionDialog>
</template>
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import AssignmentTags from './AssignmentTags.vue';
import { groupLabels, buildAssignmentLabelSearch } from '@/shared/workGroupLabels.js';
import WrappingSelect from './WrappingSelect.vue';
import WorkGroupLabel from './WorkGroupLabel.vue';
import SelectionDialog from './SelectionDialog.vue';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
const props = defineProps({ title: String, busy: Boolean, confirmDisabled: Boolean, emitSelectionChange: Boolean, multiple: {type:Boolean,default:true}, mode: { type: String, default: 'assignment' }, options: { type: Array, default: () => [] }, value: { type: Array, default: () => [] } });
const emit = defineEmits(['cancel', 'confirm', 'selectionchange']);
const query = ref('');
const keyOf = item => props.mode === 'person' ? item.id : item.assignmentId;
const selected = ref([...new Set(props.value.map(keyOf).filter(id => id != null && id !== ''))]);
const selectedKeys = computed(() => new Set(selected.value));
const chosen = computed(() => {
  const rows = new Map();
  for (const item of props.options) {
    const key = keyOf(item);
    if (selectedKeys.value.has(key)) rows.set(key, item);
  }
  return [...rows.values()];
});
const filters = reactive({ assignmentNatureLabel:'', department: '', identity: '', workGroup: '' });
const filterDefinitions = [{key:'assignmentNatureLabel',label:relations.nature},{ key: 'department', label: ui.department }, { key: 'identity', label: ui.identity }, { key: 'workGroup', label: ui.workGroup }];
function natureLabel(item){return item.assignmentNatureLabel||item.assignmentNatureName||item.natureName||'';}
function normalizeAssignments(item) {
  return (props.mode === 'person' ? item.assignments || [] : [item]).map(row => ({
    ...row,
    name: row.name || item.name,
    department: row.departmentName || row.department,
    identity: row.identityCategoryName || row.identityCategory || row.identity,
    workGroup: row.workGroupName || row.workGroup,
    assignmentNatureLabel: natureLabel(row)
  }));
}
const assignments = computed(() => {
  const rows = new Map(props.options.map(item => [item, normalizeAssignments(item)]));
  const roles = Array.from(rows.values()).flat();
  const labels = groupLabels(roles.map(row => ({
    name: row.workGroup, departmentName: row.department, departmentId: row.departmentId
  })), ui.groupWithDepartment);
  roles.forEach((row, index) => { row.groupLabel = labels[index]; });
  return rows;
});
const tuples = item => assignments.value.get(item) || [];
function groupKey(row) {
  return JSON.stringify([row.departmentId || row.department || '', row.workGroupId || row.workGroup]);
}
const groupOptions = computed(() => {
  const departments = new Map();
  for (const rows of assignments.value.values()) {
    for (const row of rows) {
      const department = row.department || '';
      if (!row.workGroup || (filters.department && department !== filters.department)) continue;
      if (!departments.has(department)) departments.set(department, new Map());
      departments.get(department).set(groupKey(row), row.groupLabel);
    }
  }
  return departments;
});
const selectedGroup = computed(() => {
  if (!filters.workGroup) return null;
  for (const [department, groups] of groupOptions.value) {
    if (groups.has(filters.workGroup)) return { department, name: groups.get(filters.workGroup) };
  }
  return null;
});
function departmentOwner(department) {
  if (!department) return '';
  let owner = '';
  for (const rows of assignments.value.values()) {
    for (const row of rows) {
      if (row.department !== department) continue;
      if (!row.departmentId || (owner && owner !== row.departmentId)) return '';
      owner = row.departmentId;
    }
  }
  return owner;
}
const groupDepartmentLabel = computed(() => {
  const department = selectedGroup.value?.department;
  return department && filters.department === department && departmentOwner(department) ? '' : department;
});
let departmentId = '';
watch(() => filters.department, name => { departmentId = departmentOwner(name); }, { flush: 'sync' });
function currentDepartmentName(id) {
  let name = '';
  for (const rows of assignments.value.values()) {
    for (const row of rows) {
      if (row.departmentId !== id) continue;
      if (!row.department || (name && row.department !== name)) return '';
      name = row.department;
    }
  }
  return departmentOwner(name) === id ? name : '';
}
const wideFilters = computed(() => [filters.department, filters.identity, filters.assignmentNatureLabel,
  selectedGroup.value?.name, groupDepartmentLabel.value].some(value => value?.length > 12));
watch([groupOptions, () => props.busy], ([, busy]) => {
  if (busy) return;
  if (departmentId) filters.department = currentDepartmentName(departmentId);
  for (const key of ['assignmentNatureLabel', 'department', 'identity']) {
    if (filters[key] && !choices(key).includes(filters[key])) filters[key] = '';
  }
  if (filters.workGroup && !Array.from(groupOptions.value.values()).some(groups => groups.has(filters.workGroup))) filters.workGroup = '';
});
function choices(key) { return [...new Set(props.options.flatMap(item => tuples(item).filter(tuple=>key!=='identity'||!filters.assignmentNatureLabel||tuple.assignmentNatureLabel===filters.assignmentNatureLabel).map(tuple => tuple[key])).filter(Boolean))]; }
watch(()=>filters.assignmentNatureLabel,()=>{if(!props.busy&&!choices('identity').includes(filters.identity))filters.identity='';});
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  const active = Object.entries(filters).filter(([, value]) => value);
  if (!keyword && !active.length) return props.options;
  const searchLabel = buildAssignmentLabelSearch(keyword.includes('·') ? Array.from(assignments.value.values()).flat() : [], keyword);
  return props.options.filter(item => {
    const byName = !keyword || String(item.name || '').toLowerCase().includes(keyword);
    if (byName && !active.length) return true;
    return tuples(item).some(row => active.every(([key, value]) => (key === 'workGroup' ? groupKey(row) : row[key]) === value)
      && (byName || [item.name, searchLabel(row), row.department, row.workGroup, row.groupLabel, row.identity, row.assignmentNatureLabel,
        row.positionName, row.roleName, row.assignmentName].join(' ').toLowerCase().includes(keyword)));
  });
});
function remove(id) {
  if (selectedKeys.value.has(id)) toggle(id);
}
function toggle(id) {
  if (props.busy) return;
  selected.value = selected.value.includes(id) ? selected.value.filter(value => value !== id) : props.multiple ? [...selected.value, id] : [id];
  if (props.emitSelectionChange) emit('selectionchange', { count: selected.value.length });
}
</script>

<style scoped>
.personnel-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-field-gap); }
.personnel-filters > .field { min-width: 0; }
@media (max-width: 519px) {
  .personnel-long-values { grid-template-columns: minmax(0, 1fr); }
  .personnel-long-values > .field { flex-direction: row; align-items: center; }
  .personnel-long-values .field-label { flex: none; min-width: calc(4 * var(--ui-type-label)); }
  .personnel-long-values .wrapping-select { flex: 1; }
}
@media (min-width: 520px) and (max-width: 899px) {
  .personnel-filters.personnel-long-values { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 520px) {
  .personnel-filters { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
