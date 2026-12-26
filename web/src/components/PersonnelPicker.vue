<template>
  <SelectionDialog list :title="title" :busy="busy" :confirm-disabled="confirmDisabled"
    option-class="personnel-option" :filtered="filtered" :key-of="keyOf" :selected="selectedKeys" :chosen="chosen"
    :summary="mode === 'person' ? ui.selectedPeopleCount(selected.length) : ui.selectedAssignmentCount(selected.length)"
    :empty-text="options.length ? (mode === 'person' ? ui.noMatch : ui.noMatchingAssignments) : (mode === 'person' ? ui.empty : ui.emptyAssignments)"
    @cancel="$emit('cancel')" @toggle="toggle(keyOf($event))" @confirm="$emit('confirm', chosen)">
    <template #intro><slot :selected-count="selected.length" /></template>
    <input v-model="query" class="field-input" :disabled="busy" :placeholder="ui.searchPlaceholder" :aria-label="ui.searchPlaceholder" />
    <div class="personnel-filters">
      <label v-for="filter in filterDefinitions" :key="filter.key" class="field">
        <span class="field-label">{{ filter.label }}</span>
        <select v-model="filters[filter.key]" class="field-input" :disabled="busy">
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
      </label>
    </div>
    <p v-if="value.length && !selected.length" class="muted">{{ ui.noSelection }}</p>
    <template #detail="{item}">
      <AssignmentTags v-for="row in tuples(item)" :key="row.assignmentId" :assignment="row" show-missing />
    </template>
    <template #summaryDetail="{item}">
      <AssignmentTags v-for="row in tuples(item)" :key="row.assignmentId" :assignment="row" show-missing />
    </template>
    <template v-if="$slots.footerFeedback" #footerFeedback><slot name="footerFeedback" /></template>
  </SelectionDialog>
</template>
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import AssignmentTags from './AssignmentTags.vue';
import SelectionDialog from './SelectionDialog.vue';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
const props = defineProps({ title: String, busy: Boolean, confirmDisabled: Boolean, emitSelectionChange: Boolean, multiple: {type:Boolean,default:true}, mode: { type: String, default: 'assignment' }, options: { type: Array, default: () => [] }, value: { type: Array, default: () => [] } });
const emit = defineEmits(['cancel', 'confirm', 'selectionchange']);
const query = ref('');
const keyOf = item => props.mode === 'person' ? item.id : item.assignmentId;
const selected = ref(props.value.map(keyOf));
const selectedKeys = computed(() => new Set(selected.value));
const chosen = computed(() => props.options.filter(item => selectedKeys.value.has(keyOf(item))));
const filters = reactive({ assignmentNatureLabel:'', department: '', identity: '', workGroup: '' });
const filterDefinitions = [{key:'assignmentNatureLabel',label:relations.nature},{ key: 'department', label: ui.department }, { key: 'identity', label: ui.identity }, { key: 'workGroup', label: ui.workGroup }];
function natureLabel(item){return item.assignmentNatureLabel||item.assignmentNatureName||item.natureName||'';}
function normalizeAssignments(item) {
  return (props.mode === 'person' ? item.assignments || [] : [item]).map(row => ({
    ...row,
    department: row.departmentName || row.department,
    identity: row.identityCategoryName || row.identityCategory || row.identity,
    workGroup: row.workGroupName || row.workGroup,
    assignmentNatureLabel: natureLabel(row)
  }));
}
const assignments = computed(() => new Map(props.options.map(item => [item, normalizeAssignments(item)])));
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
      departments.get(department).set(groupKey(row), row.workGroup);
    }
  }
  return departments;
});
watch(groupOptions, options => {
  if (filters.workGroup && !Array.from(options.values()).some(groups => groups.has(filters.workGroup))) filters.workGroup = '';
});
function choices(key) { return [...new Set(props.options.flatMap(item => tuples(item).filter(tuple=>key!=='identity'||!filters.assignmentNatureLabel||tuple.assignmentNatureLabel===filters.assignmentNatureLabel).map(tuple => tuple[key])).filter(Boolean))]; }
watch(()=>filters.assignmentNatureLabel,()=>{if(!choices('identity').includes(filters.identity))filters.identity='';});
const filtered = computed(() => props.options.filter(item => ((!Object.values(filters).some(Boolean)) || tuples(item).some(tuple => Object.entries(filters).every(([key, value]) => !value || (key === 'workGroup' ? groupKey(tuple) : tuple[key]) === value)))
  && [item.name, ...tuples(item).flatMap(row => [row.assignmentLabel, row.department, row.workGroup, row.identity, row.assignmentNatureLabel, row.positionName, row.roleName, row.assignmentName])].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())));
function toggle(id) {
  selected.value = selected.value.includes(id) ? selected.value.filter(value => value !== id) : props.multiple ? [...selected.value, id] : [id];
  if (props.emitSelectionChange) emit('selectionchange', { count: selected.value.length });
}
</script>

<style scoped>
.personnel-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-field-gap); }
.personnel-filters > .field { min-width: 0; }
@media (min-width: 520px) {
  .personnel-filters { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
