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
        <strong v-if="item.templateName && (management || !item.ruleId || item.templateName !== item.name)" class="break-all">{{ item.templateName }}</strong>
        <div class="row row-wrap">
          <span class="chip chip-sky ui-static-badge">{{ ui.weight }} {{ item.weight }}</span>
          <span class="chip chip-blue">{{ item.scopeLabel || (item.scope === 'selected' ? ui.selectedTargets : ui.allTargets) }}</span>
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
    <strong class="break-all">{{ activity.name }} · {{ review.displayName }}</strong>
    <p v-if="review.payload" class="dialog-desc">{{ ui.importConfirm(review.displayName, review.rows.length, review.overwritten) }}</p>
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
import { buildRows, parseRows, entryRows, entryScopeMatches, refreshedEntry, sameEntryTask, reviewEntryRows } from '@/shared/objectiveScoreTable.js';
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
  displayList(result);
}
function displayList(result) {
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
async function readOptions(item, current) {
  const data = success(await callApi('getObjectiveScoreOptions', reference(item)), ui.loadFailed);
  if (!current()) return;
  if (!Array.isArray(data.targets)) reject(ui.loadFailed);
  return data;
}
async function options(item, current, editing = false, directory = null) {
  let data = await readOptions(item, current);
  if (!current()) return {};
  if (editing) {
    if (item && data.revision !== item.revision) reject(ui.changed, true);
    if (!Array.isArray(data.members) || !Array.isArray(data.admins)) reject(ui.loadFailed, true);
    return data;
  }
  if (directory || data.revision !== item.revision || !entryScopeMatches(item, data.targets)) {
    directory ||= await readObjectiveDirectory(props.management);
    if (!current()) return {};
    for (let retry = 0; ; retry++) {
      const next = directory.activities.find(row => row.id === item.activityId);
      const latest = directory.items.find(row => row.id === item.id && row.activityId === item.activityId);
      if (next?.locked || latest?.locked) reject(ui.locked, true);
      if (!next || !latest?.canImport || !Number.isSafeInteger(latest.revision) || !Number.isSafeInteger(data.revision)
        || Math.min(latest.revision, data.revision) < item.revision) reject(ui.changed, true);
      if (latest.revision === data.revision) {
        const valid = latest.revision > item.revision ? sameEntryTask(item, latest, activity.value, next, data)
          : refreshedEntry(directory.items, item, data.targets);
        if (!valid) reject(ui.changed, true);
        displayList(directory);
        item = latest;
        break;
      }
      if (retry === 2) throw Object.assign(new Error(), { feedback: ui.changed, stale: true, unstable: true });
      if (latest.revision > data.revision) data = await readOptions(item, current);
      else directory = await readObjectiveDirectory(props.management);
      if (!current()) return {};
    }
  }
  const ids = !item.ruleId && item.scope === 'selected' ? new Set(item.targetIds) : null;
  const candidates = isPersonnel.value ? objectiveRoleRows(data.targets, picker.groupWithDepartment) : data.targets;
  const targets = ids ? candidates.filter(row => ids.has(row.id)) : candidates;
  if (!targets.length) reject(ui.noTargets);
  return { item, displayName: ui.scopedName(item.name, item.scopeLabel), rows: entryRows(targets, ui, activity.value.targetKind) };
}
const changed = result => result?.status === 'invalid_params' && result.reason === 'changed';
async function recoverEntry(current, item, rows, target = null) {
  try {
    const result = await options(item, current);
    if (!current()) return;
    const checked = result.item.revision > item.revision && reviewEntryRows(rows, result.rows, target);
    if (!checked) reject(ui.changed, true);
    if (target) {
      review.value = result;
      manual.value = checked.entries[0];
      notice.value = ui.entryRefreshed;
    } else {
      const payload = { ...reference(result.item), revision: result.item.revision, rows };
      review.value = { ...result, rows: checked.entries, overwritten: checked.overwritten, payload };
      notice.value = ui.previewRefreshed;
    }
  } catch (error) {
    if (!current()) return;
    if (error.unstable && review.value?.item === item && (target ? manual.value === target : review.value.payload?.rows === rows)) {
      review.value = { ...review.value, pendingReview: true };
      notice.value = ui.refreshUnstable;
      return;
    }
    if (error.stale) throw error;
    reject(error.statusCode === 403 ? ui.forbidden : ui.changed, true);
  }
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
    const data = await options(item, current, true);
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
    const result = await options(item, current);
    if (current()) {
      cancel();
      review.value = result;
    }
  });
}
function download(source) {
  return perform(ui.downloadFailed, async current => {
    const { item, rows: targets } = await options(source, current);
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
    const result = await outputFile({ blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName: ui.templateName(item.name, item.scopeLabel), modes: ['save'] });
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
    const result = await options(item, current);
    if (!current()) return;
    const targets = result.rows;
    const { rows, error } = parseRows([sheet.headers, ...sheet.rows], ui, result.item.questions, targets, activity.value.targetKind);
    if (error) reject(error);
    const checked = reviewEntryRows(rows, targets);
    if (!checked) reject(ui.changed, true);
    const payload = { ...reference(result.item), revision: result.item.revision, rows };
    const preview = await callApi('importObjectiveScores', { ...payload, confirm: false });
    if (!current()) return;
    if (changed(preview)) return recoverEntry(current, result.item, rows);
    success(preview, ui.previewFailed);
    if (preview.revision !== payload.revision || preview.count !== rows.length
      || preview.overwrittenCount !== checked.overwritten) reject(ui.changed, true);
    cancel();
    review.value = { ...result, rows: checked.entries, overwritten: checked.overwritten, payload };
  });
}

const outcomes = {
  entry: [ui.entrySaved, ui.entryFailed, ui.entryUnknown, ui.entryRefreshFailed],
  save: [ui.saved, ui.saveFailed, ui.saveUnknown, ui.saveRefreshFailed],
  import: [ui.imported, ui.importFailed, ui.importUnknown, ui.importRefreshFailed],
  delete: [ui.deleted, ui.deleteFailed, ui.deleteUnknown, ui.deleteRefreshFailed]
};
async function write(current, kind, send, rows) {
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
  const source = review.value?.item, target = manual.value;
  if (changed(result) && rows) return recoverEntry(current, source, rows, target);
  success(result, failed, kind === 'entry');
  manual.value = null;
  editor.value = null;
  review.value = null;
  fileItem = null;
  emit('changed');
  try {
    if (rows) {
      const directory = await readObjectiveDirectory(props.management);
      if (!current()) return;
      const stored = await options(source, current, false, directory);
      if (!current()) return;
      const checked = reviewEntryRows(rows, stored.rows, target);
      if (!checked || result.itemId !== source.id || !Number.isSafeInteger(result.revision)
        || result.revision <= source.revision || stored.item.revision < result.revision
        || rows.some((row, index) => checked.entries[index].score !== row.score
          || (row.answers && JSON.stringify(checked.entries[index].answers) !== JSON.stringify(row.answers)))) reject(refreshFailed);
      review.value = stored;
    } else await readList(current);
    if (!current()) return;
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
    if (review.value.pendingReview) return recoverEntry(current, item, payload.rows, target);
    const preview = await callApi('importObjectiveScores', { ...payload, confirm: false });
    if (!current()) return;
    if (changed(preview)) return recoverEntry(current, item, payload.rows, target);
    success(preview, ui.entryFailed, true);
    const overwritten = target.score != null;
    if (preview.revision !== item.revision || preview.count !== 1 || preview.overwrittenCount !== Number(overwritten)) reject(ui.changed, true);
    if (!await confirmAction({ title: ui.manualEntry, body: ui.manualConfirm(target.entryLabel, overwritten),
      confirmText: overwritten ? ui.confirmReplace : ui.confirmSave })) return;
    if (current()) await write(current, 'entry', () => callApi('importObjectiveScores', { ...payload, confirm: true }), payload.rows);
  });
}
function submitImport() {
  const payload = review.value.payload;
  return perform(ui.importFailed, current => review.value.pendingReview
    ? recoverEntry(current, review.value.item, payload.rows)
    : write(current, 'import', () => callApi('importObjectiveScores', { ...payload, confirm: true }), payload.rows));
}
</script>
<style scoped>
.objective-panel .chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.objective-panel .rule-row { flex-direction: column; align-items: stretch; min-width: 0; flex: none; cursor: default; }
.objective-item { gap: var(--ui-list-gap); }
.objective-score:has(> .btn-quiet) { gap: var(--ui-field-gap); }
</style>
