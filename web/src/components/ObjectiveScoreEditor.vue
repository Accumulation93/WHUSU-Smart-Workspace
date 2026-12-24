<template>
  <div class="stack objective-form">
    <section class="stack-tight">
      <label class="field">
        <span class="field-label">{{ ui.categoryName }}</span>
        <input v-model="categoryName" class="field-input" :disabled="busy || !!category" :placeholder="ui.categoryPlaceholder" />
      </label>
      <p class="muted">{{ category ? ui.categoryReadonly : ui.categoryHint }}</p>
      <label v-if="!category" class="field">
        <span class="field-label">{{ ui.importer }}</span>
        <select v-model="kind" class="field-input" :disabled="busy">
          <option value="assignment">{{ ui.member }}</option>
          <option value="admin">{{ ui.admin }}</option>
        </select>
      </label>
      <span class="muted">{{ ui.importerCount(selected.length) }}</span>
      <div class="row row-wrap">
        <span v-for="person in selected" :key="person.kind + person.id" class="chip" :class="person.valid ? 'chip-blue' : 'chip-orange'">{{ person.label || ui.importerUnavailable }}</span>
      </div>
      <p v-if="inactive" class="notice-line">{{ ui.inactiveImporter }}</p>
      <template v-if="!category">
        <span v-if="!importers.length" class="notice-line">{{ ui.noImporters }}</span>
        <button v-if="importers.length || selectedByKind.length" type="button" class="btn btn-secondary" :disabled="busy" @click="picker = 'importer'">{{ ui.chooseImporter }}</button>
      </template>
    </section>
    <p v-if="!category && !item" class="muted">{{ ui.firstRuleHint }}</p>
    <label class="field">
      <span class="field-label">{{ ui.itemName }}</span>
      <input v-model="name" class="field-input" :disabled="busy" :placeholder="ui.itemPlaceholder" />
    </label>
    <label class="field">
      <span class="field-label">{{ ui.weight }}</span>
      <input v-model="weight" class="field-input" inputmode="decimal" :disabled="busy" />
    </label>
    <p class="muted">{{ ui.weightHint }}</p>
    <section class="stack-tight">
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
    <label class="field">
      <span class="field-label">{{ item ? ui.replaceTemplate : ui.template }}</span>
      <select v-model="templateId" class="field-input" :disabled="busy || !templates.length">
        <option value="">{{ !item ? ui.chooseTemplate : item.templateId ? ui.keepTemplate : ui.keepSingleScore }}</option>
        <option v-for="template in templates" :key="template.id" :value="template.id">{{ template.name }}</option>
      </select>
    </label>
    <p class="muted">{{ ui.templateHint }}</p>
    <p v-if="!templates.length" class="notice-line">{{ ui.noTemplates }}</p>
    <p v-if="item && !templateId && !questions.length" class="muted">{{ ui.legacyHint }}</p>
    <div v-if="questions.length" class="row row-wrap">
      <strong class="break-all">{{ chosen?.name || item?.templateName }}</strong>
      <span class="chip chip-blue">{{ ui.questionCount(questions.length) }}</span>
    </div>
    <ObjectiveQuestions :questions="questions" />
    <div class="rule-actions">
      <button type="button" class="btn btn-primary" :disabled="busy" @click="submit">{{ admin.saveScorerCategory }}</button>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ item || category ? admin.createScorerCategory : ui.cancel }}</button>
    </div>
  </div>
  <PersonnelPicker v-if="picker === 'importer'" :title="ui.chooseImporter"
    :mode="kind === 'assignment' ? 'assignment' : 'person'" :options="importers" :value="selectedByKind"
    @cancel="picker = ''" @confirm="selectImporter" />
  <ScoringObjectPicker v-if="picker === 'targets' && activity.targetKind === 'object'" :title="ui.chooseTargets"
    :options="targets" :value="targetIds" @cancel="picker = ''" @confirm="selectTargets" />
  <PersonnelPicker v-else-if="picker === 'targets'" :title="ui.chooseTargets" :options="targets" :value="selectedTargets"
    @cancel="picker = ''" @confirm="selectTargets($event.map(row => row.id))" />
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import ui from '@/locales/zh-CN/shared/objectiveScoring.js';
import { parseDecimal } from '@/shared/objectiveScoreTable.js';
import admin from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import PersonnelPicker from './PersonnelPicker.vue';
import ScoringObjectPicker from './ScoringObjectPicker.vue';
import ObjectiveQuestions from './ObjectiveQuestions.vue';

const props = defineProps({ activity: Object, options: Object, item: Object, category: Object, busy: Boolean, items: Array });
const emit = defineEmits(['save', 'cancel', 'notice', 'picking']);
const name = ref(props.item?.name || '');
const weight = ref(String(props.item?.weight ?? 1));
const source = props.item || props.category;
const categoryName = ref(source?.categoryName || source?.name || '');
const original = source?.importers || (source?.importerId ? [{ kind: source.importerKind, id: source.importerId, label: source.importerLabel }] : []);
const kind = ref(original[0]?.kind || 'assignment');
const chosenIds = ref(original);
const templateId = ref('');
const templates = computed(() => props.options.templates || []);
const chosen = computed(() => templates.value.find(row => row.id === templateId.value));
const questions = computed(() => chosen.value?.questions || props.item?.questions || []);
const scope = ref(props.item?.scope || 'all');
const targetIds = ref(props.item?.scope === 'selected' ? props.item.targetIds.slice() : []);
const draft = () => JSON.stringify([categoryName.value, chosenIds.value, name.value, weight.value, scope.value, targetIds.value, templateId.value]);
const initialDraft = draft();
defineExpose({ dirty: computed(() => draft() !== initialDraft) });
const picker = ref('');
watch(picker, value => emit('picking', !!value), { flush: 'sync' });
onBeforeUnmount(() => emit('picking', false));
const assignment = row => ({
  ...row,
  assignmentId: row.assignmentId || row.id,
  assignmentLabel: row.assignmentLabel || [row.department, row.identity, row.workGroup].filter(Boolean).join(' · ') || row.label
});
const members = computed(() => props.options.members.map(assignment));
const importers = computed(() => kind.value === 'assignment' ? members.value : props.options.admins);
const directory = computed(() => ({
  assignment: new Map(members.value.map(row => [row.assignmentId, row])),
  admin: new Map(props.options.admins.map(row => [row.id, row]))
}));
const selected = computed(() => chosenIds.value.map(person => {
  const row = directory.value[person.kind]?.get(person.id);
  return { ...person, valid: !!row, label: row?.label || (row ? [row.name, row.assignmentLabel].filter(Boolean).join(' · ') : person.label) };
}));
const inactive = computed(() => selected.value.some(row => !row.valid));
const selectedByKind = computed(() => selected.value.filter(row => row.kind === kind.value)
  .map(row => directory.value[row.kind].get(row.id) || { id: row.id, assignmentId: row.id }));
const targets = computed(() => props.activity.targetKind === 'object' ? props.options.targets : props.options.targets.map(assignment));
const selectedTargets = computed(() => {
  const ids = new Set(targetIds.value);
  return targets.value.filter(row => ids.has(row.id));
});
function selectImporter(rows) {
  chosenIds.value = chosenIds.value.filter(person => person.kind !== kind.value)
    .concat(rows.map(row => ({ kind: kind.value, id: kind.value === 'assignment' ? row.assignmentId : row.id })));
  picker.value = '';
}
function selectTargets(ids) {
  targetIds.value = ids;
  picker.value = '';
}
function submit() {
  document.activeElement?.blur();
  const title = name.value.trim();
  const categoryTitle = categoryName.value.trim();
  if (!categoryTitle || Array.from(categoryTitle).length > 60) return emit('notice', ui.invalidCategory);
  if (props.items.some(row => row.categoryName === categoryTitle && row.id !== source?.id &&
    (!source?.categoryId || row.categoryId !== source.categoryId))) return emit('notice', ui.duplicateCategory);
  const value = parseDecimal(weight.value, 10000);
  if (!title || Array.from(title).length > 60) return emit('notice', ui.invalidItem);
  if (props.items.some(row => row.name === title && row.id !== props.item?.id)) return emit('notice', ui.duplicateName);
  if (!value) return emit('notice', ui.invalidWeight);
  if (!selected.value.length || inactive.value) return emit('notice', ui.invalidImporter);
  if ((!props.item || templateId.value) && (!chosen.value?.signature || !chosen.value.questions?.length)) return emit('notice', ui.invalidTemplate);
  if (!targets.value.length) return emit('notice', ui.noTargets);
  const ids = scope.value === 'all' ? [] : selectedTargets.value.map(row => row.id);
  if (scope.value === 'selected' && (!ids.length || ids.length !== targetIds.value.length)) return emit('notice', ui.invalidScope);
  const included = new Set(ids);
  const removed = scope.value === 'all' ? 0 : Number(props.options.excludedScoreCount || 0)
    + targets.value.filter(row => row.score != null && !included.has(row.id)).length;
  const count = props.item ? props.options.targets.filter(row => row.score != null).length + Number(props.options.excludedScoreCount || 0) : 0;
  const resetCount = chosen.value && props.item?.templateSignature !== chosen.value.signature ? count : 0;
  emit('save', {
    activityId: props.activity.id, itemId: props.item?.id, revision: props.item?.revision ?? 0,
    categoryId: source?.categoryId || '',
    ...(props.category ? { categoryItemId: props.category.id, categoryRevision: props.category.revision }
      : { categoryName: categoryTitle, importers: selected.value.map(({ kind, id }) => ({ kind, id })) }),
    ...(chosen.value ? { templateId: chosen.value.id, templateSignature: chosen.value.signature } : {}),
    name: title, weight: value,
    scope: scope.value, targetIds: ids
  }, removed, resetCount);
}
</script>
<style scoped>
.rule-actions { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: var(--ui-inline-gap); }
.objective-form .chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
</style>
