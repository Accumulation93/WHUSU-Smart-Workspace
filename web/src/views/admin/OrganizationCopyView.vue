<template>
  <div class="page copy-page stack authorization-workspace">
    <WorkspaceHero :page-name="text.title" :tone="session.context?.role === 'admin' ? 'admin' : 'blue'"
      :person-name="session.context?.name || session.user?.name || ''" :identity-name="roleLabelOf(session.context)"
      :organization-name="session.context?.organizationName || ''" @switch="router.push({ name: 'workRole' })" />
    <nav class="tabs workspace-primary-tabs" :aria-label="text.title">
      <button v-for="value in tabs" :key="value" type="button" class="tab" :class="{ 'tab-active': tab === value }"
        :disabled="busy || !!composer" :aria-current="tab === value ? 'page' : undefined" @click="changeTab(value)">{{ text[value] }}</button>
    </nav>
    <AppLoading v-if="loading || busy" :text="busy ? text.processing : text.loading" />
    <section v-if="notice" class="card stack" role="alert">
      <p>{{ notice }}</p><button type="button" class="btn btn-secondary" :disabled="busy || loading" @click="retry">{{ ui.retry }}</button>
    </section>
    <section v-if="composer" class="card stack copy-composer">
      <div class="panel-head"><h2 class="section-title">{{ batch.configurations }}</h2><span class="chip chip-blue">{{ batch.itemCount(composer.length) }}</span></div>
      <div class="stack-tight"><div v-for="item in composer" :key="sourceKey(item)" class="list-row copy-content-row"><strong>{{ item.name }}</strong><span class="muted">{{ ui.resources[item.kind] }}</span></div></div>
      <h2 class="section-title">{{ batch.recipients }}</h2>
      <input v-model="organizationSearch" class="field-input" :placeholder="batch.searchOrganizations" :aria-label="batch.searchOrganizations" :disabled="busy" />
      <div class="copy-toolbar">
        <button type="button" class="btn btn-secondary" :disabled="busy || !visibleOrganizations.length" @click="toggleOrganizations">{{ allOrganizationsSelected ? batch.clearVisible : batch.selectVisible }}</button>
        <span class="muted">{{ batch.selectedOrganizations(selectedOrganizations.length) }}</span>
      </div>
      <div class="copy-selection-grid">
        <button v-for="org in visibleOrganizations" :key="org.id" type="button" class="list-row copy-selection" :class="{ 'copy-selection-selected': selectedOrganizations.includes(org.id) }"
          :disabled="busy" :aria-pressed="selectedOrganizations.includes(org.id)" @click="toggleOrganization(org.id)">{{ org.name }}</button>
      </div>
      <p v-if="!visibleOrganizations.length" class="empty-state">{{ batch.emptyOrganizationSearch }}</p>
      <p class="muted">{{ batch.wholeBatchNotice }}</p>
      <div class="copy-actions"><button type="button" class="btn btn-secondary" :disabled="busy" @click="composer = null">{{ ui.cancel }}</button><button type="button" class="btn btn-primary" :disabled="busy || !selectedOrganizations.length" @click="share">{{ batch.confirmShare }}</button></div>
    </section>
    <template v-else-if="detail">
      <section class="card stack">
        <div class="panel-head"><h2 class="section-title">{{ detail.sourceOrganizationName || batch.title }}</h2><span class="chip chip-blue">{{ batch[detail.state] }}</span></div>
        <p class="muted">{{ batch.itemCount(detail.items.length) }} · {{ detail.createdAtText }}</p>
        <p>{{ batch.wholeBatchNotice }}</p><p v-if="detail.legacy" class="muted">{{ batch.legacyNotice }}</p>
        <p v-if="!detail.shareAvailable && detail.state !== 'applied'" class="notice-line">{{ batch.unavailable }}</p>
        <p v-else class="muted">{{ detail.state === 'applied' ? (detail.items.some(item => [text.draftNotice, text.schemeNotice].includes(item.preview.notice)) ? batch.activationNotice : text.independent) : batch.referenceHelp }}</p>
      </section>
      <article v-for="item in detail.items" :key="item.id" class="card stack copy-detail-item" :data-item="item.id">
        <div class="panel-head"><h2 class="section-title">{{ item.name }}</h2><span class="chip chip-blue">{{ ui.resources[item.kind] }}</span></div>
        <div v-if="item.activation" class="stack-tight"><p>{{ text.targetVenue }} · {{ item.activation.venueName }}</p><span class="chip chip-blue">{{ item.activation.enabled ? text.enabled : text.disabled }}</span></div>
        <section v-for="section in item.preview.sections" :key="section.key" class="glass-panel stack-tight"><h3>{{ section.title }}</h3><p v-for="(line,index) in section.lines" :key="index" class="copy-multiline">{{ line }}</p></section>
        <p v-if="detail.state === 'draft'" class="muted">{{ item.preview.notice }}</p>
        <template v-if="detail.state === 'draft' && detail.shareAvailable && editors[item.id]">
          <div v-for="reference in editors[item.id].references" :key="reference.token" class="glass-panel stack-tight">
            <span class="muted">{{ text.sourceOption }}</span><strong>{{ reference.kind === 'nature' ? relations.sourceNature : text.referenceKinds[reference.kind] }} · {{ reference.label }}</strong>
            <span class="muted">{{ text.targetOption }}</span>
            <button v-if="reference.kind === 'person' || reference.kind === 'assignments'" type="button" class="btn btn-secondary" :disabled="busy || !detailReady" @click="openPicker(item, reference)">{{ selectedLabel(item, reference) || text.chooseTargetOption }}</button>
            <select v-else v-model="editors[item.id].mapping[reference.token]" class="field-input" :aria-label="reference.label" :disabled="busy || !detailReady" @change="invalidatePreview">
              <option value="">{{ text.chooseTargetOption }}</option>
              <optgroup :label="batch.existingReference"><option v-for="choice in choicesFor(item, reference).filter(value => !value.batchItemId)" :key="choice.id" :value="choice.id">{{ choice.name }}</option></optgroup>
              <optgroup v-if="choicesFor(item, reference).some(value => value.batchItemId)" :label="batch.batchReference"><option v-for="choice in choicesFor(item, reference).filter(value => value.batchItemId)" :key="choice.id" :value="choice.id">{{ choice.name }}</option></optgroup>
            </select>
          </div>
          <div v-if="item.kind === 'hr.identities' && !editors[item.id].references.length" class="stack-tight"><p>{{ relations.legacyCopyHelp }}</p><button v-for="choice in editors[item.id].candidates.choices?.nature || []" :key="choice.id" type="button" class="list-row copy-selection" :class="{ 'copy-selection-selected': editors[item.id].natureIds.includes(choice.id) }" :aria-pressed="editors[item.id].natureIds.includes(choice.id)" :disabled="busy" @click="toggleNature(item, choice.id)">{{ choice.name }}<span v-if="choice.batchItemId" class="muted"> · {{ batch.batchReference }}</span></button></div>
          <div v-if="mergeFor(item)" class="glass-panel stack-tight">
            <h3>{{ mergeFor(item).mode === 'merge' ? relations.mergeTitle : relations.affectedTitle }}</h3><p v-if="mergeFor(item).mode === 'merge'">{{ relations.copyMergeHelp(item.payload.name) }}</p><p>{{ relations.addedNatureHelp }}</p><p>{{ (mergeFor(item).natureNames || []).join(' · ') }}</p>
            <template v-if="mergeFor(item).descriptionConflict"><strong>{{ relations.descriptionConflictTitle }}</strong>
              <button v-for="choice in ['existing','incoming']" :key="choice" type="button" class="list-row copy-selection stack-tight" :class="{ 'copy-selection-selected': editors[item.id].descriptionChoice === choice }" :aria-pressed="editors[item.id].descriptionChoice === choice" :disabled="busy" @click="chooseDescription(item, choice)"><strong>{{ choice === 'existing' ? relations.keepExisting : relations.useIncoming }}</strong><span class="copy-multiline">{{ (choice === 'existing' ? mergeFor(item).existingDescription : mergeFor(item).incomingDescription) || relations.emptyDescription }}</span></button>
            </template>
          </div>
        </template>
        <div v-if="detail.state === 'applied'" class="card-actions"><button v-if="item.activation && !item.activation.enabled" type="button" class="btn-quiet btn-quiet-primary" :disabled="busy || !detailReady" @click="enableCopy(item)">{{ text.enable }}</button><button v-if="item.destination" type="button" class="btn-quiet" :disabled="busy || !detailReady" @click="editCopy(item)">{{ text.editCopied }}</button></div>
      </article>
      <section class="card stack">
        <p v-if="detail.state === 'draft' && !complete && detailReady" class="muted">{{ batch.chooseAll }}</p>
        <p v-if="batchPreview?.canApply && batchPreview.previewToken" class="muted">{{ batch.previewReady }}</p>
        <div class="copy-actions"><button type="button" class="btn btn-secondary" :disabled="busy" @click="back">{{ text.back }}</button><button v-if="detail.state === 'draft'" type="button" class="btn btn-primary" :disabled="busy || loading || !detailReady || !detail.shareAvailable || !complete" @click="applyDraft">{{ batchPreview?.canApply && batchPreview.previewToken ? batch.apply : batch.preview }}</button></div>
      </section>
    </template>
    <template v-else>
      <section class="card stack copy-controls">
        <p class="muted">{{ text.tabHelp[tab] }}</p>
        <input v-model="search" class="field-input" :placeholder="tab === 'source' ? batch.searchSource : batch.searchBatches" :aria-label="tab === 'source' ? batch.searchSource : batch.searchBatches" :disabled="busy" />
        <template v-if="tab === 'source'">
          <p class="muted">{{ batch.selectionHelp }}</p>
          <div class="copy-toolbar"><button type="button" class="btn btn-secondary" :disabled="!ready || busy || !visibleSources.length" @click="toggleSources(visibleSources)">{{ allSourcesSelected ? batch.clearVisible : batch.selectVisible }}</button><button type="button" class="btn btn-secondary" :disabled="busy || !selectedKeys.length" @click="selectedKeys = []">{{ batch.clearSelection }}</button><button type="button" class="btn btn-primary" :disabled="!ready || busy || !selectedKeys.length" @click="startShare()">{{ batch.shareSelected }}</button><span class="muted">{{ batch.selectedItems(selectedKeys.length) }}</span></div>
        </template>
        <div v-else class="stack-tight"><span>{{ batch.status }}</span><div class="copy-toolbar"><button v-for="status in ['', 'available', 'draft', 'applied', 'revoked']" :key="status" type="button" class="btn-quiet" :class="{ 'btn-quiet-primary': statusFilter === status }" :aria-pressed="statusFilter === status" :disabled="busy" @click="statusFilter = status">{{ status ? batch[status] : batch.allStatuses }}</button></div></div>
      </section>
      <template v-if="tab === 'source'">
        <section v-for="group in sourceGroups" :key="group.kind" class="card stack copy-source-group">
          <div class="panel-head"><h2 class="section-title">{{ ui.resources[group.kind] }}</h2><div class="copy-toolbar"><span class="muted">{{ batch.itemCount(group.items.length) }}</span><button type="button" class="btn-quiet" :disabled="!ready || busy" @click="toggleSources(group.items)">{{ group.items.every(item => selectedKeys.includes(sourceKey(item))) ? batch.clearGroup : batch.selectGroup }}</button></div></div>
          <article v-for="item in group.items" :key="sourceKey(item)" class="list-row copy-source-item" :class="{ 'copy-selection-selected': selectedKeys.includes(sourceKey(item)) }">
            <button type="button" class="copy-source-choice" :aria-pressed="selectedKeys.includes(sourceKey(item))" :disabled="!ready || busy" @click="toggleSource(item)"><strong>{{ item.name }}</strong><span v-if="item.payload?.sourceVenueName" class="muted">{{ item.payload.sourceVenueName }}</span></button>
            <div class="card-actions"><button type="button" class="btn-quiet" :disabled="!ready || busy" @click.stop="startShare(item)">{{ batch.shareSingle }}</button></div>
          </article>
        </section>
        <p v-if="ready && !sourceGroups.length" class="empty-state">{{ search ? batch.emptySourceSearch : text.emptyByTab.source }}</p>
      </template>
      <template v-else>
        <article v-for="item in visibleBatches" :key="batchKey(item)" class="card stack copy-batch">
          <div class="panel-head"><h2 class="section-title">{{ item.sourceOrganizationName || batch.title }}</h2><span class="chip chip-blue">{{ tab === 'outgoing' && item.enabled ? batch.sharing : batch[item.state] }}</span></div>
          <p class="muted">{{ batch.itemCount(item.items.length) }} · {{ item.createdAtText }}</p><span v-if="item.legacy" class="chip chip-sky">{{ batch.legacy }}</span>
          <div class="card-actions"><button type="button" class="btn-quiet" :aria-expanded="!!expanded[batchKey(item)]" :disabled="busy" @click="expanded[batchKey(item)] = !expanded[batchKey(item)]">{{ expanded[batchKey(item)] ? batch.collapse : batch.expand }}</button><button v-if="tab === 'incoming' && item.state === 'available' && item.enabled" type="button" class="btn-quiet btn-quiet-primary" :disabled="busy || !ready" @click="receive(item)">{{ batch.receive }}</button><button v-if="tab === 'drafts' || (tab === 'incoming' && ['draft','applied'].includes(item.state))" type="button" class="btn-quiet" :disabled="busy || !ready" @click="openBatch(item)">{{ text.open }}</button><button v-if="tab === 'outgoing' && item.enabled" type="button" class="btn-quiet btn-quiet-danger" :disabled="busy || !ready" @click="revoke(item)">{{ text.revoke }}</button></div>
          <div v-if="expanded[batchKey(item)]" class="stack copy-batch-contents">
            <section v-for="entry in item.items" :key="entry.id" class="list-row stack-tight"><strong>{{ entry.name }}</strong><span class="muted">{{ ui.resources[entry.kind] }}</span><div v-for="section in entry.preview.sections" :key="section.key" class="stack-tight"><strong>{{ section.title }}</strong><p v-for="(line,index) in section.lines" :key="index" class="copy-multiline">{{ line }}</p></div></section>
            <template v-if="tab === 'outgoing'"><h3>{{ batch.recipients }}</h3><div v-for="org in item.targetOrganizations" :key="org.id" class="list-row copy-content-row"><span>{{ org.name }}</span><span class="chip chip-blue">{{ batch[org.state] }}</span></div></template>
          </div>
        </article>
        <p v-if="ready && !visibleBatches.length" class="empty-state">{{ search || statusFilter ? batch.emptySearch : text.emptyByTab[tab] }}</p>
      </template>
    </template>
    <PersonnelPicker v-if="picker" :title="picker.reference.label" :options="pickerOptions" :value="pickerValue" :multiple="false" :mode="picker.reference.kind === 'assignments' ? 'assignment' : 'person'" @confirm="confirmPicker" @cancel="picker = null" />
  </div>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import AppLoading from '@/components/AppLoading.vue';
import PersonnelPicker from '@/components/PersonnelPicker.vue';
import ui from '@/locales/zh-CN/shared/authorization.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import { callApi, requireSuccess, errorText, createRequestId, createLocalError } from '@/runtime/api.js';
import { confirmAction, showToast, settleDialog } from '@/runtime/notify.js';
import { session, roleLabelOf } from '@/runtime/session.js';
import { formatDetailTime } from '@/runtime/dateTime.js';
import { describeConfiguration, copiedConfigurationDestination } from '@/shared/organizationCopyPresentation.js';
import { readCurrentAuthorizationAccess } from '@/runtime/authorizationAccess.js';
import { configurationCopyBatchOptions } from '@/shared/authorizationEntryView.js';
import '@/styles/authorization.css';
const router = useRouter(), text = ui.configurationCopy, batch = text.batch;
const tabs = ref([]), tab = ref('source'), items = ref([]), organizations = ref([]);
const maxItems = ref(100), maxTargets = ref(100);
const loading = ref(false), busy = ref(false), ready = ref(false), notice = ref('');
const search = ref(''), statusFilter = ref(''), selectedKeys = ref([]), expanded = ref({});
const composer = ref(null), organizationSearch = ref(''), selectedOrganizations = ref([]);
const shareRecovery = ref(null);
const detail = ref(null), detailReady = ref(false), editors = ref({}), picker = ref(null), batchPreview = ref(null);
const requestIds = new Map();
let generation = 0, operation = 0, disposed = false, ownsConfirmation = false, uncertainMutation = '';
const sourceKey = item => item.kind + ':' + (item.sourceRecordId || item.id);
const batchKey = item => (item.legacy ? 'legacy:' : 'batch:') + item.id;
const keyword = value => String(value || '').trim().toLowerCase();
const matches = (values, value) => !keyword(value) || values.some(part => keyword(part).includes(keyword(value)));
const visibleSources = computed(() => items.value.filter(item => matches([item.name, ui.resources[item.kind], item.payload?.sourceVenueName], search.value)));
const sourceGroups = computed(() => {
  const groups = new Map();
  for (const item of visibleSources.value) { if (!groups.has(item.kind)) groups.set(item.kind, []); groups.get(item.kind).push(item); }
  return Array.from(groups, ([kind, rows]) => ({ kind, items: rows }));
});
const allSourcesSelected = computed(() => visibleSources.value.length > 0 && visibleSources.value.every(item => selectedKeys.value.includes(sourceKey(item))));
const visibleOrganizations = computed(() => organizations.value.filter(org => matches([org.name], organizationSearch.value)));
const allOrganizationsSelected = computed(() => visibleOrganizations.value.length > 0 && visibleOrganizations.value.every(org => selectedOrganizations.value.includes(org.id)));
const visibleBatches = computed(() => items.value.filter(item => matchesStatus(item) && matches([item.sourceOrganizationName, ...(item.targetOrganizations || []).map(org => org.name), ...(item.items || []).map(entry => entry.name)], search.value)));
function matchesStatus(item) {
  if (!statusFilter.value) return true;
  if (tab.value !== 'outgoing' || statusFilter.value === 'revoked') return item.state === statusFilter.value;
  return item.enabled && (item.targetOrganizations || []).some(org => org.state === statusFilter.value);
}
const complete = computed(() => detailReady.value && !!detail.value?.items.length && detail.value.items.every(item => {
  const editor = editors.value[item.id];
  return editor && editor.references.every(reference => choicesFor(item, reference).some(choice => choice.id === editor.mapping[reference.token]))
    && (item.kind !== 'hr.identities' || editor.references.length > 0 || (editor.natureIds.length > 0 && editor.natureIds.every(id => (editor.candidates.choices?.nature || []).some(choice => choice.id === id))));
}));
function toggleSources(rows) {
  if (busy.value || !ready.value) return;
  const keys = rows.map(sourceKey), selected = new Set(selectedKeys.value), remove = keys.every(key => selected.has(key));
  for (const key of keys) { if (remove) selected.delete(key); else selected.add(key); }
  selectedKeys.value = [...selected];
}
function toggleSource(item) { toggleSources([item]); }
function toggleOrganization(id) { if (!busy.value) selectedOrganizations.value = selectedOrganizations.value.includes(id) ? selectedOrganizations.value.filter(value => value !== id) : [...selectedOrganizations.value, id]; }
function toggleOrganizations() {
  if (busy.value) return;
  const selected = new Set(selectedOrganizations.value), remove = allOrganizationsSelected.value;
  for (const org of visibleOrganizations.value) { if (remove) selected.delete(org.id); else selected.add(org.id); }
  selectedOrganizations.value = [...selected];
}
function startShare(item) {
  if (busy.value || !ready.value) return;
  const rows = item ? [item] : items.value.filter(row => selectedKeys.value.includes(sourceKey(row)));
  if (!rows.length) { notice.value = batch.chooseItems; return; }
  if (rows.length > maxItems.value) { notice.value = batch.itemLimit(maxItems.value); return; }
  composer.value = rows.map(row => ({ ...row })); organizationSearch.value = ''; selectedOrganizations.value = []; notice.value = '';
}
function current(id) { return !disposed && !document.hidden && id === generation && session.status === 'authenticated'; }
function clear(keepShare = false) {
  generation++; operation++;
  if (ownsConfirmation) { settleDialog(false); ownsConfirmation = false; }
  items.value = []; organizations.value = []; expanded.value = {}; composer.value = null;
  if (!keepShare) { selectedKeys.value = []; selectedOrganizations.value = []; shareRecovery.value = null; requestIds.clear(); }
  detail.value = null; detailReady.value = false; editors.value = {}; picker.value = null; batchPreview.value = null;
  notice.value = ''; loading.value = false; busy.value = false; ready.value = false; uncertainMutation = '';
}
async function read(name, data) { const result = await callApi(name, data); requireSuccess(result); return result; }
function decorateBatch(value) {
  return { ...value, createdAtText: value.createdAt ? formatDetailTime(value.createdAt, value.createdAtReviewStatus) : '', items: (value.items || []).map(item => {
    const preview = describeConfiguration(item.kind, item.activation?.payload || item.payload, ui);
    return { ...item, name: item.name || preview.name, preview, destination: copiedConfigurationDestination({ ...item, state: value.state }) };
  }) };
}
async function load() {
  if (disposed || document.hidden || session.status !== 'authenticated') return;
  const request = ++generation; loading.value = true; ready.value = false; notice.value = '';
  try {
    const access = await readCurrentAuthorizationAccess(); if (!current(request)) return;
    const options = configurationCopyBatchOptions(access, tab.value); tabs.value = options.tabs; tab.value = options.tab;
    if (!options.tab) throw createLocalError(ui.forbidden);
    const received = [], cursors = new Set(); let after = '', sourceOrganizations = [];
    do {
      const result = await read('getOrganizationConfigurationBatchWorkspace', { tab: tab.value, after });
      if (!current(request)) return;
      received.push(...(result.items || [])); sourceOrganizations = result.organizations || sourceOrganizations;
      if (tab.value === 'source') {
        maxItems.value = Number.isSafeInteger(result.maxItems) && result.maxItems > 0 ? result.maxItems : 100;
        maxTargets.value = Number.isSafeInteger(result.maxTargets) && result.maxTargets > 0 ? result.maxTargets : 100;
      }
      after = result.next || '';
      if (after && cursors.has(after)) throw createLocalError(ui.operationFailed);
      cursors.add(after);
    } while (after);
    if (tab.value !== 'source') received.sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')) || String(right.id).localeCompare(String(left.id)));
    items.value = received.map(item => tab.value === 'source' ? { ...item, name: item.name || describeConfiguration(item.kind, item.payload, ui).name } : decorateBatch(item));
    organizations.value = sourceOrganizations; ready.value = true;
    if (tab.value === 'source') selectedKeys.value = selectedKeys.value.filter(key => items.value.some(item => sourceKey(item) === key));
    if (tab.value === 'source' && shareRecovery.value) {
      composer.value = shareRecovery.value.items; organizationSearch.value = shareRecovery.value.search; shareRecovery.value = null;
    }
  } catch (error) { if (current(request)) notice.value = errorText(error, ui.operationFailed); }
  finally { if (current(request)) loading.value = false; }
}
function changeTab(value) { if (busy.value || composer.value) return; clear(!!shareRecovery.value); search.value = ''; statusFilter.value = ''; tab.value = value; load(); }
function back() { if (busy.value) return; detail.value = null; editors.value = {}; batchPreview.value = null; load(); }
async function openBatch(item, preserve = false) {
  const request = ++generation, oldEditors = preserve ? editors.value : {};
  loading.value = true; detailReady.value = false; notice.value = ''; picker.value = null; batchPreview.value = null;
  try {
    const result = await read('getOrganizationConfigurationBatch', { id: item.id, legacy: !!item.legacy, tab: 'drafts' });
    if (!current(request)) return;
    detail.value = decorateBatch(result);
    const nextEditors = {};
    if (result.state === 'draft' && result.shareAvailable) {
      for (let start = 0; start < result.items.length; start += 4) {
        const rows = result.items.slice(start, start + 4);
        const candidates = await Promise.all(rows.map(entry => read('getOrganizationConfigurationBatchCandidates', { id: result.id, itemId: entry.id, legacy: !!result.legacy })));
        if (!current(request)) return;
        rows.forEach((entry,index) => {
          const options = candidates[index], references = entry.kind === 'hr.identities' ? (entry.payload.natureReferences || []).map(nature => ({ token: 'nature:' + nature.id, kind: 'nature', label: nature.name })) : options.references || [];
          const previous = oldEditors[entry.id];
          nextEditors[entry.id] = { references, candidates: options, mapping: Object.fromEntries(references.map(reference => [reference.token, previous?.mapping[reference.token] || ''])), natureIds: previous?.natureIds || [], descriptionChoice: previous?.descriptionChoice || '' };
        });
      }
    }
    editors.value = nextEditors; detailReady.value = true;
  } catch (error) { if (current(request)) notice.value = errorText(error, ui.operationFailed); }
  finally { if (current(request)) loading.value = false; }
}
function choicesFor(item, reference) {
  const options = editors.value[item.id]?.candidates || {};
  if (reference.kind === 'person') return options.people || [];
  if (reference.kind === 'assignments') return options.assignments || [];
  const rows = options.choices?.[reference.kind] || [];
  return reference.kind === 'field' ? rows.filter(row => row.fieldType === reference.fieldType) : rows;
}
function selectedLabel(item, reference) { const selected = choicesFor(item, reference).find(choice => choice.id === editors.value[item.id].mapping[reference.token]); return selected ? [selected.name, selected.assignmentLabel, selected.batchItemId ? batch.batchReference : ''].filter(Boolean).join(' · ') : ''; }
function invalidatePreview() { batchPreview.value = null; }
function toggleNature(item, id) { if (busy.value) return; const editor = editors.value[item.id]; editor.natureIds = editor.natureIds.includes(id) ? editor.natureIds.filter(value => value !== id) : [...editor.natureIds, id]; invalidatePreview(); }
function mergeFor(item) { return batchPreview.value?.identityPreviews?.find(value => value.itemId === item.id); }
function chooseDescription(item, choice) { if (busy.value) return; editors.value[item.id].descriptionChoice = choice; if (batchPreview.value) batchPreview.value.previewToken = ''; }
function openPicker(item, reference) { if (!busy.value && detailReady.value) picker.value = { item, reference }; }
const pickerOptions = computed(() => picker.value ? choicesFor(picker.value.item, picker.value.reference).map(person => ({ ...person, department: person.departmentName, identity: person.identityCategoryName, workGroup: person.workGroupName, assignments: person.assignments?.map(job => ({ ...job, department: job.departmentName, identity: job.identityCategoryName, workGroup: job.workGroupName })) })) : []);
const pickerValue = computed(() => picker.value ? pickerOptions.value.filter(item => item.id === editors.value[picker.value.item.id].mapping[picker.value.reference.token]) : []);
function confirmPicker(selected) { if (!picker.value || busy.value) return; editors.value[picker.value.item.id].mapping[picker.value.reference.token] = selected[0]?.id || ''; picker.value = null; invalidatePreview(); }
function retry() {
  if (uncertainMutation === 'shareOrganizationConfigurationBatch' && composer.value) {
    shareRecovery.value = { items: composer.value, search: organizationSearch.value };
    composer.value = null; tab.value = 'outgoing'; search.value = ''; statusFilter.value = '';
  }
  if (uncertainMutation === 'receiveOrganizationConfigurationBatch') { tab.value = 'drafts'; search.value = ''; statusFilter.value = ''; }
  uncertainMutation = '';
  if (detail.value) openBatch(detail.value, true); else load();
}
async function mutation(name, data, body, confirmText, success, after, danger = false) {
  if (busy.value || loading.value) return;
  const request = generation, write = ++operation; busy.value = true; notice.value = ''; uncertainMutation = '';
  try {
    if (body) { ownsConfirmation = true; const confirmed = await confirmAction({ title: text.title, body, confirmText, cancelText: ui.cancel, danger }); if (write === operation) ownsConfirmation = false; if (!confirmed) return; }
    if (!current(request)) return;
    const result = await read(name, data); if (!current(request)) return;
    showToast(success); await after(result);
  } catch (error) {
    if (current(request)) {
      const uncertain = !error?.silent && (!error?.status || error.status === 'network_failed' || error.statusCode >= 500);
      uncertainMutation = uncertain ? name : '';
      notice.value = uncertain ? batch.resultUnknown : errorText(error, batch.resultUnknown);
    }
  }
  finally { if (!disposed && write === operation) busy.value = false; }
}
function requestId(key) { if (!requestIds.has(key)) requestIds.set(key, createRequestId()); return requestIds.get(key); }
function share() {
  if (!composer.value?.length || !selectedOrganizations.value.length) return;
  if (composer.value.length > maxItems.value) { notice.value = batch.itemLimit(maxItems.value); return; }
  if (selectedOrganizations.value.length > maxTargets.value) { notice.value = batch.organizationLimit(maxTargets.value); return; }
  const rows = composer.value.map(item => ({ kind: item.kind, sourceRecordId: item.sourceRecordId || item.id, sourceRevision: item.sourceRevision }));
  const targets = organizations.value.filter(org => selectedOrganizations.value.includes(org.id));
  if (targets.length !== selectedOrganizations.value.length) { notice.value = ui.operationFailed; return; }
  const input = { items: rows, targetOrganizationIds: targets.map(org => org.id) };
  mutation('shareOrganizationConfigurationBatch', { ...input, requestId: requestId(JSON.stringify(input)) }, [batch.shareConfirm(rows.length, targets.length), ...composer.value.map(item => item.name), ...targets.map(org => org.name)].join('\n'), batch.confirmShare, text.shared, () => { composer.value = null; selectedKeys.value = []; tab.value = 'outgoing'; search.value = ''; return load(); });
}
function receive(item) { mutation('receiveOrganizationConfigurationBatch', { id: item.id, version: item.version, legacy: !!item.legacy, requestId: requestId(batchKey(item) + ':' + item.version) }, '', batch.receive, batch.received, result => { tab.value = 'drafts'; return openBatch({ ...result, legacy: !!item.legacy }); }); }
function revoke(item) { mutation('revokeOrganizationConfigurationBatch', { id: item.id, version: item.version, legacy: !!item.legacy }, batch.revokeConfirm(item.targetOrganizations?.length || 1), text.revoke, text.revoked, () => load(), true); }
function applicationItems() {
  return detail.value.items.map(item => {
    const editor = editors.value[item.id]; let references = { ...editor.mapping };
    if (item.kind === 'hr.identities') {
      const natureMapping = Object.fromEntries(editor.references.map(reference => [reference.token.slice(7), editor.mapping[reference.token]]));
      references = { natureIds: editor.references.length ? [...new Set(Object.values(natureMapping))] : [...editor.natureIds], natureMapping, descriptionChoice: editor.descriptionChoice };
    }
    return { itemId: item.id, references };
  });
}
async function applyDraft() {
  if (busy.value || loading.value || !complete.value || !detail.value?.shareAvailable) return;
  const input = { id: detail.value.id, version: detail.value.draftVersion, legacy: !!detail.value.legacy, items: applicationItems() }, request = generation;
  if (!batchPreview.value?.previewToken) {
    busy.value = true; notice.value = '';
    try { const result = await read('previewOrganizationConfigurationBatch', input); if (!current(request)) return; batchPreview.value = result; if (!result.canApply || !result.previewToken) { notice.value = relations.chooseDescription; return; } }
    catch (error) { if (current(request)) notice.value = errorText(error, ui.operationFailed); return; }
    finally { if (current(request)) busy.value = false; }
    return;
  }
  if (!current(request) || !batchPreview.value?.canApply || !batchPreview.value?.previewToken) return;
  const mappings = detail.value.items.flatMap(item => [item.name, ...editors.value[item.id].references.map(reference => text.mapping(reference.label, selectedLabel(item, reference)))]);
  mutation('applyOrganizationConfigurationBatch', { ...input, previewToken: batchPreview.value.previewToken }, [batch.applyConfirm(input.items.length), ...mappings].join('\n'), text.confirmCopy, batch.copied, () => openBatch(detail.value));
}
function enableCopy(item) {
  if (!item.activation || item.activation.enabled || !detailReady.value) return;
  mutation('enableOrganizationConfigurationBatchItem', { id: detail.value.id, itemId: item.id, revision: item.activation.revision, legacy: !!detail.value.legacy }, (item.activation.shared ? text.enableSharedConfirm : text.enableConfirm)(item.preview.name, item.activation.venueName), text.enable, text.enabled, () => openBatch(detail.value));
}
function editCopy(item) { if (!busy.value && detailReady.value && item.destination) router.push({ name: item.destination.name, query: item.destination.query }); }
function visibility() { clear(); if (!document.hidden) load(); }
watch(() => [session.status, session.context?.organizationId, session.context?.contextId].join('|'), () => { clear(); load(); }, { immediate: true });
document.addEventListener('visibilitychange', visibility);
onBeforeRouteLeave(() => !busy.value);
onBeforeUnmount(() => { disposed = true; clear(); document.removeEventListener('visibilitychange', visibility); });
</script>
<style scoped>
.copy-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-page-action-gap); }
.copy-actions > button { min-width: 0; width: 100%; }
.copy-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ui-inline-gap); }
.copy-toolbar > button { flex: 0 1 auto; width: auto; min-width: 0; max-width: 100%; }
.copy-controls > .copy-toolbar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.panel-head { flex-wrap: wrap; }
.copy-multiline { white-space: pre-wrap; overflow-wrap: anywhere; }
.copy-content-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--ui-inline-gap); }
.copy-content-row > strong, .copy-content-row > span { min-width: 0; overflow-wrap: anywhere; }
.copy-selection-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ui-field-gap); }
.copy-selection { width: 100%; font: inherit; color: var(--ui-text); text-align: left; cursor: pointer; overflow-wrap: anywhere; }
.copy-selection-selected { border-color: var(--ui-blue-700); background: var(--ui-chip-blue-bg); }
.copy-source-item { display: block; padding: 0; }
.copy-source-item > .card-actions { padding: 0 var(--ui-list-padding-x) var(--ui-list-padding-y); }
.copy-source-choice { display: flex; flex-direction: column; gap: var(--ui-label-gap); width: 100%; min-width: 0; padding: var(--ui-list-padding-y) var(--ui-list-padding-x); border: 0; background: transparent; color: var(--ui-text); font: inherit; line-height: var(--ui-leading-body); text-align: left; cursor: pointer; align-items: flex-start; overflow-wrap: anywhere; }
.copy-detail-item, .copy-batch { min-width: 0; }
@media (min-width: 520px) { .copy-selection-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .copy-controls > .copy-toolbar { display: flex; } }
</style>
