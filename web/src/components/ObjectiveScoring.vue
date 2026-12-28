<template>
  <section class="objective-panel" :class="management ? 'list' : 'card stack'" :role="management ? undefined : 'tabpanel'" :aria-label="management ? ui.categoryTitle : ui.title">
    <div v-if="!management" class="row row-wrap">
      <ScoringActivitySelect class="grow" contained inline-label :activities="activities" :value="activityId"
        :disabled="busy || !!loadError" @change="selectedId = $event" />
      <button type="button" class="btn-quiet" :disabled="busy" @click="reload">{{ loadError ? ui.retry : ui.refresh }}</button>
    </div>
    <AppLoading v-if="busy" :text="ui.loading" />
    <div v-if="loadError" class="row row-wrap">
      <p role="alert" class="notice-line">{{ loadError }}</p>
      <button v-if="management" type="button" class="btn-quiet" :disabled="busy" @click="reload">{{ ui.retry }}</button>
    </div>
    <template v-else-if="activity">
      <p v-if="activity.locked" class="notice-line">{{ ui.locked }}</p>
      <p v-if="!management && !items.length" class="empty-state">{{ ui.noAssignments }}</p>
      <template v-for="(group, index) in groups" :key="group.key">
      <strong v-if="management && index === categoryCount" class="list-row-title">{{ ui.myImports }}</strong>
      <article :class="[management && group.first.ruleId ? 'objective-task' : 'objective-category', management ? 'selection-option-card rule-row stack-tight' : 'stack']">
        <div class="row row-wrap">
          <span v-if="management && !group.first.ruleId" class="chip chip-blue">{{ ui.legacyCategoryLabel }}</span>
          <strong class="break-all" :class="{ 'section-title': !management }">{{ group.name }}</strong>
          <span class="chip chip-blue ui-static-badge">{{ ui.ruleCount(group.rules.length) }}</span>
          <button v-if="group.first.categoryId && group.first.canManage && !activity.locked && !group.first.locked"
            type="button" class="btn-quiet" :disabled="busy || disabled" @click="edit(null, group.first)">{{ ui.addRule }}</button>
        </div>
        <div v-if="management && group.first.canManage" class="stack-tight">
          <span class="field-label">{{ ui.importer }}</span>
          <div v-for="person in group.first.importers" :key="person.kind + person.id" class="objective-importer row row-wrap">
            <strong class="break-all">{{ person.name || person.label || ui.importerUnavailable }}</strong>
            <AssignmentTags v-if="person.kind === 'assignment'" :assignment="person" />
          </div>
          <span v-if="!group.first.importers?.length" class="muted break-all">{{ group.first.importerLabel || ui.importerUnavailable }}</span>
        </div>
      <div v-for="item in group.rules" :key="item.id" class="objective-item" :class="management ? 'stack-tight' : 'list-row person-summary-row'">
        <strong class="list-row-title">{{ item.name }}</strong>
        <div class="row row-wrap">
          <span class="chip chip-sky ui-static-badge">{{ ui.weight }} {{ item.weight }}</span>
          <span class="chip chip-blue">{{ item.scope === 'selected' ? ui.selectedTargets : ui.allTargets }}</span>
          <span v-if="item.templateName && (management || !item.ruleId || item.templateName !== item.name)" class="chip chip-sky">{{ item.templateName }}</span>
          <span v-if="item.questions?.length" class="chip chip-sky ui-static-badge">{{ ui.questionCount(item.questions.length) }}</span>
          <span v-if="management || item.targetCount > 0 || item.importedCount > 0" class="chip ui-static-badge" :class="item.importedCount === item.targetCount ? 'chip-green' : 'chip-blue'">{{ ui.progress(item.importedCount, item.targetCount) }}</span>
        </div>
        <p v-if="item.locked && !activity.locked" class="notice-line">{{ ui.locked }}</p>
        <div v-if="item.canManage && !item.locked && !activity.locked" class="row row-wrap">
          <button type="button" class="btn-quiet" :disabled="busy || disabled" @click="edit(item)">{{ ui.edit }}</button>
          <button v-if="item.canDelete !== false" type="button" class="btn-quiet btn-quiet-danger" :disabled="busy || disabled" @click="remove(item, group)">{{ ui.remove }}</button>
        </div>
        <template v-if="item.canImport && !item.locked && !activity.locked">
          <button type="button" class="btn btn-primary" :disabled="busy || disabled" @click="inspect(item)">{{ ui.manualEntry }}</button>
          <strong>{{ ui.batchImport }}</strong>
          <p class="muted">{{ item.questions?.length ? ui.fileHint : ui.singleScoreHint }}</p>
          <div class="row row-wrap">
            <button type="button" class="btn btn-secondary grow" :disabled="busy || disabled" @click="download(item)">{{ ui.download }}</button>
            <button type="button" class="btn btn-primary grow" :disabled="busy || disabled" @click="choose(item)">{{ ui.chooseFile }}</button>
          </div>
        </template>
        <button v-else-if="item.canImport || item.canManage" type="button" class="btn-quiet" :disabled="busy || disabled" @click="inspect(item)">{{ ui.currentScore }}</button>
      </div>
      </article>
      </template>
      <FileInput ref="fileInput" hidden accept=".csv,.xlsx" :disabled="busy" @change="previewFile" />
    </template>
    <p v-else-if="!busy && !management" class="empty-state">{{ ui.noAssignments }}</p>
  </section>
  <GlassDialog v-if="review" :title="review.payload ? ui.preview : ui.currentScore" :busy="busy" @close="review = null">
    <template v-if="!review.payload" #toolbar>
      <input v-model="search" class="field-input" type="search" :placeholder="searchHint" :aria-label="searchHint" />
    </template>
    <strong class="break-all">{{ activity.name }} · {{ review.item.name }}</strong>
    <p v-if="review.payload" class="dialog-desc">{{ ui.importConfirm(review.item.name, review.rows.length, review.overwritten) }}</p>
    <p v-if="!visibleRows.length" class="empty-state">{{ ui.noMatchingEntries }}</p>
    <div v-for="row in visibleRows" :key="row.id" class="list-row person-summary-row objective-score">
      <strong class="list-row-title">{{ row.entryLabel }}</strong>
      <AssignmentTags v-if="row.roleView" :assignment="row.roleView" :work-group-label="row.roleView.workGroupName" />
      <div v-if="row.entryTypeLabel" class="row row-wrap">
        <span class="chip chip-sky ui-static-badge">{{ row.entryTypeLabel }}</span>
        <span v-if="row.groupName" class="chip ui-static-badge">{{ row.groupName }}</span>
      </div>
      <span v-if="row.description" class="field-hint break-all">{{ row.description }}</span>
      <div class="row row-wrap">
        <span class="chip ui-static-badge" :class="row.score == null ? 'chip-orange' : 'chip-sky'">{{ ui.currentScore }} {{ row.score ?? ui.missing }}</span>
        <span v-if="review.payload" class="chip chip-blue ui-static-badge">{{ ui.incomingScore }} {{ row.incoming }}</span>
      </div>
      <details v-if="row.answers?.length || row.incomingAnswers?.length" class="stack-tight">
        <summary>{{ ui.questionCount(review.item.questions.length) }}</summary>
        <div v-for="(q, index) in review.item.questions" :key="index" class="stack-tight">
          <span class="break-all">{{ ui.questionHeader(index + 1, q.question) }}</span>
          <div class="row row-wrap">
            <span class="chip chip-sky ui-static-badge">{{ ui.currentScore }} {{ row.answers?.[index] ?? ui.missing }}</span>
            <span v-if="row.incomingAnswers" class="chip chip-blue ui-static-badge">{{ ui.incomingScore }} {{ row.incomingAnswers[index] }}</span>
          </div>
        </div>
      </details>
      <button v-if="!review.payload && review.item.canImport && !review.item.locked && !activity.locked"
        type="button" class="btn-quiet" :disabled="busy" @click="manual = row">{{ row.score == null ? ui.enterScore : ui.editScore }}</button>
    </div>
    <template v-if="review.payload" #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="review = null">{{ ui.cancel }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy" @click="submitImport">{{ review.overwritten ? ui.confirmReplace : ui.confirmImport }}</button>
    </template>
  </GlassDialog>
  <ObjectiveManualScore v-if="manual && review" :activity="activity" :item="review.item" :target="manual" :busy="busy" :notice-open="!!notice"
    @notice="notice = $event" @cancel="manual = null" @save="submitManual" />
  <GlassDialog v-if="notice" :title="ui.title" compact @close="notice = ''">
    <p class="dialog-desc" role="status">{{ notice }}</p>
    <template #footer>
      <button type="button" class="btn btn-primary" @click="notice = ''">{{ copy.common.confirm }}</button>
    </template>
  </GlassDialog>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue';
import ui from '@/locales/zh-CN/shared/objectiveScoring.js';
import picker from '@/locales/zh-CN/shared/personnelPicker.js';
import copy from '@/locales/zh-CN/index.js';
import { callApi, errorText } from '@/runtime/api.js';
import { readObjectiveDirectory } from '@/runtime/objectiveDirectory.js';
import { session } from '@/runtime/session.js';
import { confirmAction } from '@/runtime/notify.js';
import { buildCsv, readTable } from '@/runtime/tableFiles.js';
import { outputFile } from '@/runtime/fileIO.js';
import { buildRows, parseRows, entryRows } from '@/shared/objectiveScoreTable.js';
import { objectiveRoleRows, objectiveRoleFilter } from '@/shared/workGroupLabels.js';
import AssignmentTags from './AssignmentTags.vue';
import FileInput from './FileInput.vue';
import GlassDialog from './GlassDialog.vue';
import ScoringActivitySelect from './ScoringActivitySelect.vue';
import ObjectiveManualScore from './ObjectiveManualScore.vue';

const props = defineProps({ activityId: String, management: Boolean, takeInitial: Function, disabled: Boolean, discardEditor: Function });
const emit = defineEmits(['changed', 'busy', 'unavailable', 'edit']);
const activities = shallowRef([]), allItems = shallowRef([]), selectedId = ref('');
const activityId = computed(() => props.management ? props.activityId : selectedId.value);
const busy = ref(false), notice = ref(''), loadError = ref('');
const editor = shallowRef(null), review = shallowRef(null), fileInput = ref(null);
const activity = computed(() => activities.value.find(row => row.id === activityId.value));
const items = computed(() => allItems.value.filter(item => item.activityId === activityId.value));
const manual = shallowRef(null);
const search = ref('');
const isPersonnel = computed(() => activity.value?.targetKind === 'assignment');
const searchHint = computed(() => isPersonnel.value ? picker.searchPlaceholder : ui.entrySearch);
watch(() => review.value?.item.id, () => { search.value = ''; });
const visibleRows = computed(() => {
  const query = search.value.trim().toLowerCase();
  const rows = review.value?.rows || [];
  if (!query || review.value?.payload) return rows;
  if (isPersonnel.value) return rows.filter(objectiveRoleFilter(rows, query));
  return rows.filter(row => [row.name, row.groupName, row.entryTypeLabel, row.description].some(value => String(value || '').toLowerCase().includes(query)));
});
const groups = computed(() => {
  const grouped = new Map();
  for (const item of items.value) {
    const key = item.ruleId ? 'rule:' + item.ruleId : item.categoryId ? 'category:' + item.categoryId : 'legacy:' + item.id;
    if (!grouped.has(key)) grouped.set(key, { key, first: item, name: item.categoryName || item.name, rules: [] });
    grouped.get(key).rules.push(item);
  }
  return [...grouped.values()].sort((a, b) => Number(!!a.first.ruleId) - Number(!!b.first.ruleId));
});
const categoryCount = computed(() => groups.value.filter(group => !group.first.ruleId).length);
const scope = () => [session.status, session.user?.id, session.context?.organizationId, session.context?.contextId].join('|');
let fileItem, active = false, generation = 0;
const request = () => {
  const expected = scope(), version = ++generation;
  return () => active && version === generation && expected === scope();
};
function reject(message, stale = false) {
  throw Object.assign(new Error(), { feedback: message, stale });
}
function success(result, fallback, manualEntry = false) {
  if (result?.status === 'success') return result;
  const reason = result?.reason || result?.status;
  if (manualEntry) {
    const questions = review.value?.item.questions || [];
    if (reason === 'outOfScope') reject(ui.changed, true);
    if (reason === 'invalidRow' || reason === 'invalidAnswers') {
      if (!questions.length) reject(ui.invalidScore);
      const index = result.questionIndex;
      reject(Number.isInteger(index) && questions[index - 1] ? ui.invalidAnswer(index, questions[index - 1].question) : ui.entryFailed);
    }
  }
  const label = Object.hasOwn(ui, reason) && ui[reason];
  const message = ['outOfScope', 'invalidRow', 'duplicateRow', 'invalidAnswers'].includes(reason) && result.rowNumber
    ? label(result.rowNumber, result.questionIndex) : typeof label === 'string' ? label : fallback;
  reject(message, ['changed', 'forbidden', 'locked', 'unavailable'].includes(reason));
}
function invalidate(message) {
  manual.value = null;
  editor.value = null;
  review.value = null;
  fileItem = null;
  allItems.value = [];
  loadError.value = message;
}
async function readList(current) {
  const result = props.takeInitial?.() || await readObjectiveDirectory(props.management);
  if (!current()) return;
  activities.value = result.activities;
  allItems.value = result.items;
  if (!props.management && !activity.value) selectedId.value = result.activities.find(row => row.id === props.activityId)?.id || result.activities[0]?.id || '';
  loadError.value = '';
  if (!result.activities.length) emit('unavailable');
}
async function reload() {
  if (busy.value) return;
  const current = request();
  busy.value = true;
  try { await readList(current); }
  catch (error) {
    if (!current()) return;
    const denied = error.statusCode === 403 || ['forbidden', 'no_permission'].includes(error.status);
    invalidate(error.feedback || (denied ? ui.forbidden : ui.loadFailed));
    if (denied && !props.management) emit('unavailable');
  }
  finally { if (current()) busy.value = false; }
}
function activate() {
  if (active) return;
  active = true;
  reload();
}
function reset() {
  generation++;
  active = false;
  busy.value = false;
  emit('busy', false);
  activities.value = [];
  selectedId.value = '';
  notice.value = '';
  invalidate('');
}
onMounted(activate);
onActivated(activate);
onDeactivated(reset);
onBeforeUnmount(reset);
watch(scope, () => { if (active) { reset(); activate(); } });
watch(busy, value => emit('busy', value), { flush: 'sync' });

const reference = item => ({ activityId: activityId.value, itemId: item?.id });
async function options(item, editing = false) {
  const data = success(await callApi('getObjectiveScoreOptions', reference(item)), ui.loadFailed);
  if (!Array.isArray(data.targets)) reject(ui.loadFailed);
  if (item && data.revision !== item.revision) reject(ui.changed, true);
  if (editing) {
    if (!Array.isArray(data.members) || !Array.isArray(data.admins)) reject(ui.loadFailed, true);
    return data;
  }
  const ids = new Set(item.targetIds);
  const directory = isPersonnel.value ? objectiveRoleRows(data.targets, picker.groupWithDepartment) : data.targets;
  const targets = item.scope === 'selected' ? directory.filter(row => ids.has(row.id)) : directory;
  if (!targets.length) reject(ui.noTargets);
  return entryRows(targets, ui, activity.value.targetKind);
}
async function perform(fallback, operation) {
  if (busy.value) return;
  const current = request();
  busy.value = true;
  try { await operation(current); }
  catch (error) {
    if (!current()) return;
    const message = error.feedback || (error.statusCode === 403 ? ui.forbidden : fallback);
    if (error.stale || error.statusCode === 403) invalidate(message);
    notice.value = message;
  } finally { if (current()) busy.value = false; }
}
function edit(item, category = null) {
  if (!(item || category)?.canManage || (item || category)?.ruleId) return;
  if (props.disabled || !activity.value?.canManage || activity.value.locked || (item && !item.canManage)) return;
  return perform(ui.loadFailed, async current => {
    if (editor.value && (!await props.discardEditor() || !current())) return;
    const selected = activityId.value;
    const data = await options(item, true);
    if (current() && selected === activityId.value) {
      editor.value = { item, category, options: data };
      emit('edit');
    }
  });
}
function cancel() { editor.value = null; }
watch(activityId, cancel);
defineExpose({ activities, activity, categoryCount, editor, items, busy, loadError, notice, reload, save, cancel });
function inspect(item) {
  return perform(ui.loadFailed, async current => {
    if (editor.value && (!await props.discardEditor() || !current())) return;
    const rows = await options(item);
    if (current()) {
      cancel();
      review.value = { item, rows };
    }
  });
}
function download(item) {
  return perform(ui.downloadFailed, async current => {
    const targets = await options(item);
    if (!current()) return;
    let table;
    try {
      table = buildRows(targets, ui, item.questions, activity.value.targetKind);
    } catch (error) {
      if ([ui.missingName, ui.missingMatchCode].includes(error.message)) reject(error.message);
      throw error;
    }
    const [headers, ...rows] = table;
    const csv = buildCsv(headers.map((label, key) => ({ label, key })), rows);
    const result = await outputFile({ blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName: ui.templateName(item.name), modes: ['save'] });
    if (!['success', 'download_started', 'cancelled'].includes(result.status)) reject(ui.downloadFailed);
  });
}
function choose(item) {
  fileItem = item;
  fileInput.value.click();
}
function previewFile(event) {
  const file = event.target.files[0], item = fileItem;
  fileItem = null;
  if (!file || !item) return;
  return perform(ui.previewFailed, async current => {
    if (editor.value && (!await props.discardEditor() || !current())) return;
    if (!items.value.includes(item)) reject(ui.changed, true);
    if (!/\.(csv|xlsx)$/i.test(file.name)) reject(ui.invalidTable);
    const sheets = await readTable(file, reference(item)).catch(error => {
      if (error.reason) return success(error, ui.previewFailed);
      throw error;
    });
    if (!current()) return;
    if (sheets.length !== 1) reject(ui.singleSheet);
    const sheet = sheets[0];
    const targets = await options(item);
    if (!current()) return;
    const { rows, error } = parseRows([sheet.headers, ...sheet.rows], ui, item.questions, targets, activity.value.targetKind);
    if (error) reject(error);
    const byId = new Map(targets.map(target => [target.id, target]));
    const comparisons = rows.map(row => {
      const target = byId.get(row.targetId);
      if (!target) reject(ui.outOfScope(row.rowNumber));
      return { ...target, incoming: row.score, incomingAnswers: row.answers };
    });
    const payload = { ...reference(item), revision: item.revision, rows };
    const preview = success(await callApi('importObjectiveScores', { ...payload, confirm: false }), ui.previewFailed);
    if (!current()) return;
    if (preview.revision !== payload.revision || preview.count !== rows.length
      || preview.overwrittenCount !== comparisons.filter(row => row.score != null).length) reject(ui.changed, true);
    cancel();
    review.value = { item, rows: comparisons, overwritten: preview.overwrittenCount, payload };
  });
}

const outcomes = {
  entry: [ui.entrySaved, ui.entryFailed, ui.entryUnknown, ui.entryRefreshFailed],
  save: [ui.saved, ui.saveFailed, ui.saveUnknown, ui.saveRefreshFailed],
  import: [ui.imported, ui.importFailed, ui.importUnknown, ui.importRefreshFailed],
  delete: [ui.deleted, ui.deleteFailed, ui.deleteUnknown, ui.deleteRefreshFailed]
};
async function write(current, kind, send) {
  const [done, failed, unknown, refreshFailed] = outcomes[kind];
  let result;
  try { result = await send(); }
  catch (error) {
    if (!current()) return;
    if (error.statusCode === 403) reject(ui.forbidden, true);
    if (error.statusCode >= 400 && error.statusCode < 500) reject(errorText(error, failed));
  }
  if (!current()) return;
  if (!result?.status || ['error', 'unrecognized_response', 'request_in_progress'].includes(result.status)) reject(unknown, true);
  success(result, failed, kind === 'entry');
  manual.value = null;
  editor.value = null;
  review.value = null;
  fileItem = null;
  emit('changed');
  try {
    await readList(current);
    if (!current()) return;
    if (kind === 'import' || kind === 'entry') {
      const item = items.value.find(row => row.id === result.itemId);
      if (!item) reject(refreshFailed);
      const rows = await options(item);
      if (!current()) return;
      review.value = { item, rows };
    }
    notice.value = done;
  } catch (_) {
    if (current()) reject(refreshFailed, true);
  }
}
function save(payload, removed, resetCount) {
  return perform(ui.saveFailed, async current => {
    if (resetCount && !await confirmAction({ title: ui.replaceTemplate, body: ui.confirmReset(payload.name, resetCount), confirmText: ui.resetTemplate, danger: true })) return;
    if (!resetCount && removed && !await confirmAction({ title: ui.scope, body: ui.scopeConfirm(payload.name, removed), confirmText: ui.confirmScope, danger: true })) return;
    if (current()) await write(current, 'save', () => callApi('saveObjectiveScoreItem', { ...payload, confirmRemoval: removed > 0, confirmReset: resetCount > 0 }));
  });
}
function remove(item, group) {
  return perform(ui.deleteFailed, async current => {
    if (editor.value && (!await props.discardEditor() || !current())) return;
    const last = Boolean(item.categoryId && group.rules.length === 1);
    const body = last ? ui.deleteLastConfirm(item.name, group.name) : ui.deleteConfirm(item.name);
    if (!await confirmAction({ title: ui.remove, body, confirmText: ui.confirmDelete, danger: true })) return;
    if (current()) await write(current, 'delete', () => callApi('deleteObjectiveScoreItem', {
      ...reference(item), revision: item.revision, ...(item.categoryId ? { confirmLast: last } : {})
    }));
  });
}
function submitManual(row) {
  const item = review.value.item, target = manual.value;
  const payload = { ...reference(item), revision: item.revision, rows: [row] };
  return perform(ui.entryFailed, async current => {
    const preview = success(await callApi('importObjectiveScores', { ...payload, confirm: false }), ui.entryFailed, true);
    if (!current()) return;
    const overwritten = target.score != null;
    if (preview.revision !== item.revision || preview.count !== 1 || preview.overwrittenCount !== Number(overwritten)) reject(ui.changed, true);
    if (!await confirmAction({ title: ui.manualEntry, body: ui.manualConfirm(target.entryLabel, overwritten),
      confirmText: overwritten ? ui.confirmReplace : ui.confirmSave })) return;
    if (current()) await write(current, 'entry', () => callApi('importObjectiveScores', { ...payload, confirm: true }));
  });
}
function submitImport() {
  const payload = review.value.payload;
  return perform(ui.importFailed, current => write(current, 'import', () => callApi('importObjectiveScores', { ...payload, confirm: true })));
}
</script>
<style scoped>
.objective-panel .chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.objective-panel .rule-row { flex-direction: column; align-items: stretch; min-width: 0; flex: none; cursor: default; }
.objective-item { gap: var(--ui-list-gap); }
.objective-score:has(> .btn-quiet) { gap: var(--ui-field-gap); }
</style>
