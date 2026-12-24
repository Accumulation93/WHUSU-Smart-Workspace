<template>
  <GlassDialog :title="item ? ui.edit : ui.create" :busy="busy" @close="emit('cancel')">
    <strong class="break-all">{{ activity.name }}</strong>
    <label class="field">
      <span class="field-label">{{ ui.itemName }}</span>
      <input v-model="name" class="field-input" :disabled="busy" :placeholder="ui.itemPlaceholder" />
    </label>
    <label class="field">
      <span class="field-label">{{ ui.weight }}</span>
      <input v-model="weight" class="field-input" inputmode="decimal" :disabled="busy" />
    </label>
    <p class="muted">{{ ui.weightHint }}</p>
    <section class="list-row person-summary-row">
      <label class="field">
        <span class="field-label">{{ ui.importer }}</span>
        <select v-model="kind" class="field-input" :disabled="busy" @change="importerId = ''">
          <option value="assignment">{{ ui.member }}</option>
          <option value="admin">{{ ui.admin }}</option>
        </select>
      </label>
      <strong v-if="selectedImporter" class="break-all">{{ selectedImporter.name }}</strong>
      <span v-if="selectedImporter?.assignmentLabel" class="muted break-all">{{ selectedImporter.assignmentLabel }}</span>
      <span v-if="!importers.length" class="notice-line">{{ ui.noImporters }}</span>
      <button v-else type="button" class="btn btn-secondary" :disabled="busy" @click="picker = 'importer'">{{ ui.chooseImporter }}</button>
    </section>
    <section class="list-row person-summary-row">
      <label class="field">
        <span class="field-label">{{ ui.scope }}</span>
        <select v-model="scope" class="field-input" :disabled="busy">
          <option value="all">{{ ui.allTargets }}</option>
          <option value="selected">{{ ui.selectedTargets }}</option>
        </select>
      </label>
      <p v-if="!targets.length" class="notice-line">{{ ui.noTargets }}</p>
      <template v-else-if="scope === 'selected'">
        <span class="muted">{{ ui.targetCount(selectedTargets.length) }}</span>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="picker = 'targets'">{{ ui.chooseTargets }}</button>
      </template>
    </section>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ ui.cancel }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy" @click="submit">{{ ui.save }}</button>
    </template>
  </GlassDialog>
  <PersonnelPicker v-if="picker === 'importer'" :title="ui.chooseImporter" :multiple="false"
    :mode="kind === 'assignment' ? 'assignment' : 'person'" :options="importers" :value="selectedImporter ? [selectedImporter] : []"
    @cancel="picker = ''" @confirm="selectImporter" />
  <ScoringObjectPicker v-if="picker === 'targets' && activity.targetKind === 'object'" :title="ui.chooseTargets"
    :options="targets" :value="targetIds" @cancel="picker = ''" @confirm="selectTargets" />
  <PersonnelPicker v-else-if="picker === 'targets'" :title="ui.chooseTargets" :options="targets" :value="selectedTargets"
    @cancel="picker = ''" @confirm="selectTargets($event.map(row => row.id))" />
</template>

<script setup>
import { computed, ref } from 'vue';
import ui from '@/locales/zh-CN/shared/objectiveScoring.js';
import { parseDecimal } from '@/shared/objectiveScoreTable.js';
import GlassDialog from './GlassDialog.vue';
import PersonnelPicker from './PersonnelPicker.vue';
import ScoringObjectPicker from './ScoringObjectPicker.vue';

const props = defineProps({ activity: Object, options: Object, item: Object, busy: Boolean, items: Array });
const emit = defineEmits(['save', 'cancel', 'notice']);
const name = ref(props.item?.name || '');
const weight = ref(String(props.item?.weight ?? 1));
const kind = ref(props.item?.importerKind || 'assignment');
const importerId = ref(props.item?.importerId || '');
const scope = ref(props.item?.scope || 'all');
const targetIds = ref(props.item?.scope === 'selected' ? props.item.targetIds.slice() : []);
const picker = ref('');
const assignment = row => ({
  ...row,
  assignmentId: row.assignmentId || row.id,
  assignmentLabel: row.assignmentLabel || [row.department, row.identity, row.workGroup].filter(Boolean).join(' · ') || row.label
});
const keyOf = row => kind.value === 'assignment' ? row.assignmentId : row.id;
const importers = computed(() => kind.value === 'assignment' ? props.options.members.map(assignment) : props.options.admins);
const selectedImporter = computed(() => importers.value.find(row => keyOf(row) === importerId.value));
const targets = computed(() => props.activity.targetKind === 'object' ? props.options.targets : props.options.targets.map(assignment));
const selectedTargets = computed(() => {
  const ids = new Set(targetIds.value);
  return targets.value.filter(row => ids.has(row.id));
});
function selectImporter(rows) {
  importerId.value = rows.length ? keyOf(rows[0]) : '';
  picker.value = '';
}
function selectTargets(ids) {
  targetIds.value = ids;
  picker.value = '';
}
function submit() {
  document.activeElement?.blur();
  const title = name.value.trim();
  const value = parseDecimal(weight.value, 10000);
  if (!title || Array.from(title).length > 60) return emit('notice', ui.invalidItem);
  if (props.items.some(row => row.name === title && row.id !== props.item?.id)) return emit('notice', ui.duplicateName);
  if (!value) return emit('notice', ui.invalidWeight);
  if (!selectedImporter.value) return emit('notice', ui.invalidImporter);
  if (!targets.value.length) return emit('notice', ui.noTargets);
  const ids = scope.value === 'all' ? [] : selectedTargets.value.map(row => row.id);
  if (scope.value === 'selected' && (!ids.length || ids.length !== targetIds.value.length)) return emit('notice', ui.invalidScope);
  const included = new Set(ids);
  const removed = scope.value === 'all' ? 0 : Number(props.options.excludedScoreCount || 0)
    + targets.value.filter(row => row.score != null && !included.has(row.id)).length;
  emit('save', {
    activityId: props.activity.id, itemId: props.item?.id, revision: props.item?.revision ?? 0,
    name: title, weight: value, importerKind: kind.value, importerId: importerId.value,
    scope: scope.value, targetIds: ids
  }, removed);
}
</script>
