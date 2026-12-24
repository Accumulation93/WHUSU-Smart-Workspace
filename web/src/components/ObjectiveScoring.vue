<template>
  <section v-if="!opened && loadError" class="card row row-wrap">
    <span class="notice-line grow" role="alert">{{ loadError }}</span>
    <button type="button" class="btn-quiet" :disabled="busy || disabled" @click="reload">{{ ui.retry }}</button>
  </section>
  <button v-else-if="activities.length" type="button" class="btn btn-secondary" :disabled="busy || disabled" @click="open">
    {{ title }}
  </button>
  <GlassDialog v-if="opened" :title="title" :busy="busy" @close="opened = false">
    <div class="row row-wrap">
      <ScoringActivitySelect class="grow" contained inline-label :activities="activities" :value="activityId"
        :disabled="busy || !!loadError" @change="activityId = $event" />
      <button type="button" class="btn-quiet" :disabled="busy" @click="reload">{{ loadError ? ui.retry : ui.refresh }}</button>
    </div>
    <AppLoading v-if="busy" :text="ui.loading" />
    <p v-if="loadError" role="alert" class="notice-line">{{ loadError }}</p>
    <template v-else-if="activity">
      <p class="muted">{{ ui.resultHint }}</p>
      <p v-if="activity.locked" class="notice-line">{{ ui.locked }}</p>
      <button v-else-if="activity.canManage" type="button" class="btn btn-primary" :disabled="busy" @click="edit(null)">{{ ui.create }}</button>
      <p v-if="!items.length" class="empty-state">{{ activity.canManage ? ui.noItems : ui.noAssignments }}</p>
      <article v-for="item in items" :key="item.id" class="list-row person-summary-row objective-item">
        <strong class="list-row-title">{{ item.name }}</strong>
        <div class="row row-wrap">
          <span class="chip chip-sky">{{ ui.weight }} {{ item.weight }}</span>
          <span class="chip" :class="item.importedCount === item.targetCount ? 'chip-green' : 'chip-blue'">{{ ui.progress(item.importedCount, item.targetCount) }}</span>
        </div>
        <span v-if="item.importerLabel" class="break-all">{{ ui.importer }} {{ item.importerLabel }}</span>
        <span v-else-if="item.canManage" class="notice-line">{{ ui.importer }} {{ ui.importerUnavailable }}</span>
        <p v-if="item.locked && !activity.locked" class="notice-line">{{ ui.locked }}</p>
        <div v-if="item.canManage && !item.locked && !activity.locked" class="row row-wrap">
          <button type="button" class="btn-quiet" :disabled="busy" @click="edit(item)">{{ ui.edit }}</button>
          <button v-if="item.canDelete !== false" type="button" class="btn-quiet btn-quiet-danger" :disabled="busy" @click="remove(item)">{{ ui.remove }}</button>
        </div>
        <template v-if="item.canImport && !item.locked && !activity.locked">
          <p class="muted">{{ ui.fileHint }}</p>
          <div class="row row-wrap">
            <button type="button" class="btn btn-secondary grow" :disabled="busy" @click="download(item)">{{ ui.download }}</button>
            <button type="button" class="btn btn-primary grow" :disabled="busy" @click="choose(item)">{{ ui.chooseFile }}</button>
          </div>
        </template>
        <button v-if="item.canImport || item.canManage" type="button" class="btn-quiet" :disabled="busy" @click="inspect(item)">{{ ui.currentScore }}</button>
      </article>
      <FileInput ref="fileInput" hidden accept=".csv,.xlsx" :disabled="busy" @change="previewFile" />
    </template>
    <p v-else-if="!busy" class="empty-state">{{ ui.noAssignments }}</p>
  </GlassDialog>
  <ObjectiveScoreEditor v-if="editor" :activity="activity" :item="editor.item" :items="items" :options="editor.options"
    :busy="busy" @notice="notice = $event" @cancel="editor = null" @save="save" />
  <GlassDialog v-if="review" :title="review.payload ? ui.preview : ui.currentScore" :busy="busy" @close="review = null">
    <strong class="break-all">{{ review.item.name }}</strong>
    <p v-if="review.payload" class="dialog-desc">{{ ui.importConfirm(review.item.name, review.rows.length, review.overwritten) }}</p>
    <div v-for="row in review.rows" :key="row.id" class="list-row person-summary-row objective-score">
      <strong class="list-row-title">{{ row.label }}</strong>
      <div class="row row-wrap">
        <span class="chip" :class="row.score == null ? 'chip-orange' : 'chip-sky'">{{ ui.currentScore }} {{ row.score ?? ui.missing }}</span>
        <span v-if="review.payload" class="chip chip-blue">{{ ui.incomingScore }} {{ row.incoming }}</span>
      </div>
    </div>
    <template v-if="review.payload" #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="review = null">{{ ui.cancel }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy" @click="submitImport">{{ review.overwritten ? ui.confirmReplace : ui.confirmImport }}</button>
    </template>
  </GlassDialog>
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
import copy from '@/locales/zh-CN/index.js';
import { callApi, errorText } from '@/runtime/api.js';
import { session } from '@/runtime/session.js';
import { confirmAction } from '@/runtime/notify.js';
import { buildCsv, readTable } from '@/runtime/tableFiles.js';
import { outputFile } from '@/runtime/fileIO.js';
import { buildRows, parseRows } from '@/shared/objectiveScoreTable.js';
import FileInput from './FileInput.vue';
import GlassDialog from './GlassDialog.vue';
import ScoringActivitySelect from './ScoringActivitySelect.vue';
import ObjectiveScoreEditor from './ObjectiveScoreEditor.vue';

const props = defineProps({ activityId: String, disabled: Boolean });
const emit = defineEmits(['changed', 'available']);
const activities = shallowRef([]), allItems = shallowRef([]), activityId = ref('');
const busy = ref(false), opened = ref(false), notice = ref(''), loadError = ref('');
const editor = shallowRef(null), review = shallowRef(null), fileInput = ref(null);
const title = computed(() => activities.value.some(row => row.canManage) ? ui.title : ui.myImports);
const activity = computed(() => activities.value.find(row => row.id === activityId.value));
const items = computed(() => allItems.value.filter(item => item.activityId === activityId.value));
const scope = () => [session.status, session.user?.id, session.context?.organizationId, session.context?.contextId].join('|');
let fileItem, active = false, generation = 0;
const request = () => {
  const expected = scope(), version = ++generation;
  return () => active && version === generation && expected === scope();
};
function reject(message, stale = false) {
  throw Object.assign(new Error(), { feedback: message, stale });
}
function success(result, fallback) {
  if (result?.status === 'success') return result;
  const reason = result?.reason || result?.status;
  const label = Object.hasOwn(ui, reason) && ui[reason];
  const message = ['outOfScope', 'invalidRow', 'duplicateRow'].includes(reason) && result.rowNumber
    ? label(result.rowNumber) : typeof label === 'string' ? label : fallback;
  reject(message, ['changed', 'forbidden', 'locked', 'unavailable'].includes(reason));
}
function invalidate(message) {
  editor.value = null;
  review.value = null;
  fileItem = null;
  allItems.value = [];
  loadError.value = message;
}
async function readList(current) {
  const result = success(await callApi('listObjectiveScoreItems', {}), ui.loadFailed);
  if (!current()) return;
  if (!Array.isArray(result.activities) || !Array.isArray(result.items)) reject(ui.loadFailed);
  activities.value = result.activities;
  allItems.value = result.items;
  if (!activity.value) activityId.value = result.activities[0]?.id || '';
  loadError.value = '';
  emit('available', result.activities.length > 0);
}
async function reload() {
  if (busy.value) return;
  const current = request();
  busy.value = true;
  try { await readList(current); }
  catch (error) { if (current()) invalidate(error.feedback || (error.statusCode === 403 ? ui.forbidden : ui.loadFailed)); }
  finally { if (current()) busy.value = false; }
}
function open() {
  if (activities.value.some(row => row.id === props.activityId)) activityId.value = props.activityId;
  opened.value = true;
  reload();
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
  opened.value = false;
  activities.value = [];
  activityId.value = '';
  notice.value = '';
  invalidate('');
}
onMounted(activate);
onActivated(activate);
onDeactivated(reset);
onBeforeUnmount(reset);
watch(scope, () => { if (active) { reset(); activate(); } });

const reference = item => ({ activityId: activityId.value, itemId: item?.id });
async function options(item, editing = false) {
  const data = success(await callApi('getObjectiveScoreOptions', reference(item)), ui.loadFailed);
  if (!Array.isArray(data.targets)) reject(ui.loadFailed);
  if (item && data.revision !== item.revision) reject(ui.changed, true);
  if (editing) {
    if (!Array.isArray(data.members) || !Array.isArray(data.admins)) reject(ui.forbidden, true);
    return data;
  }
  const ids = new Set(item.targetIds);
  const targets = item.scope === 'selected' ? data.targets.filter(row => ids.has(row.id)) : data.targets;
  if (!targets.length) reject(ui.noTargets);
  return targets;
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
function edit(item) {
  return perform(ui.loadFailed, async current => {
    const data = await options(item, true);
    if (current()) editor.value = { item, options: data };
  });
}
function inspect(item) {
  return perform(ui.loadFailed, async current => {
    const rows = await options(item);
    if (current()) review.value = { item, rows };
  });
}
function download(item) {
  return perform(ui.downloadFailed, async current => {
    const targets = await options(item);
    if (!current()) return;
    const [headers, ...rows] = buildRows(targets, ui);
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
    if (!items.value.includes(item)) reject(ui.changed, true);
    if (!/\.(csv|xlsx)$/i.test(file.name)) reject(ui.invalidTable);
    const sheets = await readTable(file, reference(item)).catch(error => {
      if (error.reason) return success(error, ui.previewFailed);
      throw error;
    });
    if (!current()) return;
    if (sheets.length !== 1) reject(ui.singleSheet);
    const sheet = sheets[0];
    const { rows, error } = parseRows([sheet.headers, ...sheet.rows], ui);
    if (error) reject(error);
    const targets = await options(item);
    if (!current()) return;
    const byId = new Map(targets.map(target => [target.id, target]));
    const comparisons = rows.map(row => {
      const target = byId.get(row.targetId);
      if (!target) reject(ui.outOfScope(row.rowNumber));
      return { ...target, incoming: row.score };
    });
    const payload = { ...reference(item), revision: item.revision, rows };
    const preview = success(await callApi('importObjectiveScores', { ...payload, confirm: false }), ui.previewFailed);
    if (!current()) return;
    if (preview.revision !== payload.revision || preview.count !== rows.length
      || preview.overwrittenCount !== comparisons.filter(row => row.score != null).length) reject(ui.changed, true);
    review.value = { item, rows: comparisons, overwritten: preview.overwrittenCount, payload };
  });
}

const outcomes = {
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
  success(result, failed);
  editor.value = null;
  review.value = null;
  fileItem = null;
  emit('changed');
  try {
    await readList(current);
    if (!current()) return;
    if (kind === 'import') {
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
function save(payload, removed) {
  return perform(ui.saveFailed, async current => {
    if (removed && !await confirmAction({ title: ui.scope, body: ui.scopeConfirm(payload.name, removed), confirmText: ui.confirmScope, danger: true })) return;
    if (current()) await write(current, 'save', () => callApi('saveObjectiveScoreItem', { ...payload, confirmRemoval: removed > 0 }));
  });
}
function remove(item) {
  return perform(ui.deleteFailed, async current => {
    if (!await confirmAction({ title: ui.remove, body: ui.deleteConfirm(item.name), confirmText: ui.confirmDelete, danger: true })) return;
    if (current()) await write(current, 'delete', () => callApi('deleteObjectiveScoreItem', { ...reference(item), revision: item.revision }));
  });
}
function submitImport() {
  const payload = review.value.payload;
  return perform(ui.importFailed, current => write(current, 'import', () => callApi('importObjectiveScores', { ...payload, confirm: true })));
}
</script>
