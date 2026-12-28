<template>
  <div class="page copy-page stack authorization-workspace">
    <WorkspaceHero :page-name="text.title" :tone="session.context?.role === 'admin' ? 'admin' : 'blue'"
      :person-name="session.context?.name || session.user?.name || ''" :identity-name="roleLabelOf(session.context)"
      :organization-name="session.context?.organizationName || ''" @switch="router.push({ name: 'workRole' })" />
    <nav v-if="tabs.length > 1" class="tabs workspace-primary-tabs" :aria-label="text.title">
      <button v-for="value in tabs" :key="value" type="button" class="tab" :class="{ 'tab-active': tab === value }"
        :disabled="busy || !!composer" :aria-current="tab === value ? 'page' : undefined" @click="changeTab(value)">{{ text[value] }}</button>
    </nav>
    <AppLoading v-if="loading || (busy && !confirmation && !composer)" :text="busy ? text.processing : text.loading" />
    <section v-if="notice && !composer" class="card stack" role="alert">
      <strong v-if="failedCopyItem">{{ failedCopyItem.name }} · {{ ui.resources[failedCopyItem.kind] }}</strong>
      <p>{{ notice }}</p><button type="button" class="btn btn-secondary" :disabled="busy || loading" @click="retry">{{ ui.retry }}</button>
    </section>
    <template v-if="detail">
      <section class="card stack">
        <div class="panel-head"><h2 class="section-title">{{ text.references }}</h2><span class="chip chip-blue ui-static-badge">{{ batch.itemCount(detail.items.length) }}</span></div>
        <p v-if="!detail.shareAvailable" class="notice-line">{{ batch.unavailable }}</p>
      </section>
      <article v-for="item in unresolvedItems" :key="item.id" class="card stack copy-detail-item" :data-item="item.id">
        <div class="panel-head"><h2 class="section-title">{{ item.name }}</h2><span v-if="item.name !== ui.resources[item.kind]" class="chip chip-blue">{{ ui.resources[item.kind] }}</span></div>
        <div v-for="reference in editors[item.id].references.filter(value => !value.automatic)" :key="reference.token" class="stack-tight">
          <strong>{{ text.referenceKinds[reference.kind] }} · {{ reference.label }}</strong>
          <button v-if="reference.kind === 'person' || reference.kind === 'assignments'" type="button" class="btn btn-secondary copy-dictionary" :disabled="busy || !detailReady" @click="openPicker(item, reference)">
            <template v-for="choice in [selectedPerson(item, reference)]" :key="reference.token">
              <span>{{ choice?.name || text.chooseTargetOption }}</span>
              <span v-if="choice?.batchItemId" class="chip chip-blue">{{ batch.batchReference }}</span>
              <span v-if="choice?.assignments?.length && choice.assignmentLabel">{{ choice.assignmentLabel }}</span>
              <template v-for="job in choice?.positions || []" :key="job.assignmentId || job.id">
                <span v-if="job.originalLabel">{{ job.originalLabel }}</span>
                <AssignmentTags v-else class="copy-assignment" :assignment="job" :work-group-label="job.groupLabel" />
              </template>
            </template>
          </button>
          <button v-else-if="reference.kind === 'department' || reference.kind === 'workGroup'" type="button" class="btn btn-secondary copy-dictionary" :aria-label="reference.label" :disabled="busy || !detailReady" @click="openDictionary(item, reference)">
            <template v-for="choice in [selectedChoice(item, reference)]" :key="reference.token">
              <span>{{ choice?.name || text.chooseTargetOption }}</span>
              <span v-if="choice?.departmentName" class="chip chip-blue">{{ choice.departmentName }}</span>
            </template>
          </button>
          <select v-else v-model="editors[item.id].mapping[reference.token]" class="field-input" :aria-label="reference.label" :disabled="busy || !detailReady">
            <option value="">{{ text.chooseTargetOption }}</option>
            <optgroup :label="batch.existingReference"><option v-for="choice in choicesFor(item, reference).filter(value => !value.batchItemId)" :key="choice.id" :value="choice.id">{{ choice.name }}</option></optgroup>
            <optgroup v-if="choicesFor(item, reference).some(value => value.batchItemId)" :label="batch.batchReference"><option v-for="choice in choicesFor(item, reference).filter(value => value.batchItemId)" :key="choice.id" :value="choice.id">{{ choice.name }}</option></optgroup>
          </select>
        </div>
        <div v-if="editors[item.id].requiresNatureSelection" class="stack-tight"><strong>{{ ui.resources['hr.assignmentNatures'] }}</strong><button v-for="choice in editors[item.id].candidates.choices?.nature || []" :key="choice.id" type="button" class="list-row copy-selection compact-choice" :class="{ 'copy-selection-selected': editors[item.id].natureIds.includes(choice.id) }" :aria-pressed="editors[item.id].natureIds.includes(choice.id)" :disabled="busy" @click="toggleNature(item, choice.id)">{{ choice.name }}<span v-if="choice.batchItemId" class="muted"> · {{ batch.batchReference }}</span></button></div>
      </article>
      <section class="card stack">
        <p v-if="!complete && detailReady" class="muted">{{ batch.chooseAll }}</p>
        <div class="copy-actions"><button type="button" class="btn btn-secondary" :disabled="busy" @click="back">{{ ui.cancel }}</button><button type="button" class="btn btn-primary" :disabled="busy || loading || !detailReady || !detail.shareAvailable || !complete" @click="applyDraft">{{ batch.apply }}</button></div>
      </section>
    </template>
    <template v-else-if="tabs.length">
      <section class="card stack copy-controls">
        <h2 v-if="tabs.length === 1" class="section-title">{{ text[tab] }}</h2>
        <input v-model="search" class="field-input" :placeholder="tab === 'source' ? batch.searchSource : batch.searchBatches" :aria-label="tab === 'source' ? batch.searchSource : batch.searchBatches" :disabled="busy" />
        <template v-if="tab === 'source'">
          <div class="copy-toolbar"><button type="button" class="btn copy-compact-button" :class="allSourcesSelected ? 'btn-secondary' : 'btn-primary'" :disabled="!ready || busy || !visibleSources.length" @click="toggleSources(visibleSources)">{{ allSourcesSelected ? batch.clearVisible : batch.selectVisible }}</button><button type="button" class="btn btn-secondary copy-compact-button" :disabled="busy || !selectedKeys.length" @click="selectedKeys = []">{{ batch.clearSelection }}</button><button type="button" class="btn btn-primary copy-compact-button" :disabled="!ready || busy || !selectedKeys.length" @click="startShare()">{{ batch.shareSelected }}</button><span class="muted">{{ batch.selectedItems(selectedKeys.length) }}</span></div>
          <p v-if="search.trim()" class="muted">{{ batch.visibleSelectionHelp }}</p>
        </template>
        <div v-else class="stack-tight"><span>{{ batch.status }}</span><div class="copy-toolbar"><button v-for="status in ['', 'available', 'applied', 'revoked']" :key="status" type="button" class="btn-quiet" :class="{ 'btn-quiet-primary': statusFilter === status }" :aria-pressed="statusFilter === status" :disabled="busy" @click="statusFilter = status">{{ status ? batch[status] : batch.allStatuses }}</button></div></div>
      </section>
      <template v-if="tab === 'source'">
        <section v-for="group in sourceGroups" :key="group.kind" class="card stack copy-source-group">
          <div class="panel-head"><h2 class="section-title">{{ ui.resources[group.kind] }}</h2><div class="copy-toolbar"><span class="muted">{{ batch.itemCount(group.items.length) }}</span><button type="button" class="btn copy-compact-button" :class="group.items.every(item => selectedKeys.includes(sourceKey(item))) ? 'btn-secondary' : 'btn-primary'" :disabled="!ready || busy" @click="toggleSources(group.items)">{{ group.items.every(item => selectedKeys.includes(sourceKey(item))) ? batch.clearGroup : batch.selectGroup }}</button></div></div>
          <article v-for="item in group.items" :key="sourceKey(item)" class="list-row selection-option-card copy-source-item" :class="{ 'selection-option-card-selected': selectedKeys.includes(sourceKey(item)) }">
            <button type="button" class="copy-source-choice" :aria-pressed="selectedKeys.includes(sourceKey(item))" :disabled="!ready || busy" @click="toggleSource(item)"><strong>{{ item.name }}</strong><span v-if="item.payload?.sourceVenueName" class="muted">{{ item.payload.sourceVenueName }}</span></button>
            <div v-if="sourceExpanded[sourceKey(item)]" class="copy-source-detail"><ConfigurationDetail :sections="item.preview.sections" /></div>
            <div class="card-actions">
              <button type="button" class="btn-quiet copy-source-toggle" :aria-label="sourceExpanded[sourceKey(item)] ? batch.collapseConfiguration(item.name) : batch.expandConfiguration(item.name)" :aria-expanded="!!sourceExpanded[sourceKey(item)]" :disabled="!ready || busy || !!composer" @click.stop="toggleSourceDetails(item)">{{ sourceExpanded[sourceKey(item)] ? batch.collapse : text.open }}<UiIcon name="chevron-right" class="copy-chevron" :class="{ 'copy-chevron-open': sourceExpanded[sourceKey(item)] }" /></button>
              <button type="button" class="btn-quiet" :disabled="!ready || busy" @click.stop="startShare(item)">{{ batch.shareSingle }}</button>
            </div>
          </article>
        </section>
        <p v-if="ready && !sourceGroups.length" class="empty-state">{{ search ? batch.emptySourceSearch : text.emptyByTab.source }}</p>
      </template>
      <template v-else>
        <article v-for="item in visibleBatches" :key="batchKey(item)" class="card stack copy-batch">
          <div class="panel-head"><h2 class="section-title">{{ item.sourceOrganizationName || batch.title }}</h2><span class="chip chip-blue">{{ tab === 'outgoing' && item.enabled ? batch.sharing : batch[item.state === 'draft' ? 'available' : item.state] }}</span></div>
          <p class="muted">{{ batch.itemCount(item.items.length) }} · {{ item.createdAtText }}</p>
          <div v-if="expanded[batchKey(item)]" class="stack copy-batch-contents">
            <section class="stack copy-configurations">
              <h3 class="copy-area-title">{{ batch.configurations }}</h3>
              <section v-for="group in item.groups" :key="group.kind" class="list-row copy-category">
                <button type="button" class="copy-disclosure copy-category-toggle" :aria-expanded="!!expandedCategories[categoryKey(item, group)]" :disabled="busy" @click="expandedCategories[categoryKey(item, group)] = !expandedCategories[categoryKey(item, group)]">
                  <strong>{{ ui.resources[group.kind] }}</strong><span class="chip chip-blue ui-static-badge">{{ batch.itemCount(group.items.length) }}</span><UiIcon name="chevron-right" class="copy-chevron" :class="{ 'copy-chevron-open': expandedCategories[categoryKey(item, group)] }" />
                </button>
                <div v-if="expandedCategories[categoryKey(item, group)]" class="stack-tight copy-category-items">
                  <section v-for="entry in group.items" :key="entry.id" class="copy-configuration">
                    <button type="button" class="copy-disclosure copy-configuration-toggle" :aria-expanded="!!expandedConfigurations[configurationKey(item, entry)]" :disabled="busy" @click="expandedConfigurations[configurationKey(item, entry)] = !expandedConfigurations[configurationKey(item, entry)]"><strong>{{ entry.name }}</strong><UiIcon name="chevron-right" class="copy-chevron" :class="{ 'copy-chevron-open': expandedConfigurations[configurationKey(item, entry)] }" /></button>
                    <div v-if="expandedConfigurations[configurationKey(item, entry)]" class="stack copy-configuration-detail">
                      <ConfigurationDetail :sections="entry.preview.sections" />
                      <div v-if="entry.destination" class="card-actions"><button type="button" class="btn-quiet" :disabled="busy" @click="editCopy(entry)">{{ text.editCopied }}</button></div>
                    </div>
                  </section>
                </div>
              </section>
            </section>
            <section v-if="tab === 'outgoing'" class="stack copy-recipient-status"><div class="panel-head"><h3 class="copy-area-title">{{ batch.recipients }}</h3><span class="chip chip-blue ui-static-badge">{{ batch.organizationCount(item.targetOrganizations.length) }}</span></div><div v-for="org in item.targetOrganizations" :key="org.id" class="list-row copy-content-row"><span>{{ org.name }}</span><span class="chip chip-blue">{{ batch[org.state === 'draft' ? 'available' : org.state] }}</span></div></section>
          </div>
          <div class="card-actions"><button type="button" class="btn-quiet" :aria-expanded="!!expanded[batchKey(item)]" :disabled="busy" @click="expanded[batchKey(item)] = !expanded[batchKey(item)]">{{ expanded[batchKey(item)] ? batch.collapse : batch.expand }}</button><button v-if="tab === 'incoming' && ['available','draft'].includes(item.state) && item.enabled" type="button" class="btn-quiet btn-quiet-primary" :disabled="busy || !ready" @click="receive(item)">{{ batch.receive }}</button><button v-if="tab === 'outgoing' && item.enabled" type="button" class="btn-quiet btn-quiet-danger" :disabled="busy || !ready" @click="revoke(item)">{{ text.revoke }}</button></div>
        </article>
        <p v-if="ready && !visibleBatches.length" class="empty-state">{{ search || statusFilter ? batch.emptySearch : text.emptyByTab[tab] }}</p>
      </template>
    </template>
    <ObjectSelectionDialog v-if="composer && organizationPicker" organizations :title="batch.recipients" :busy="busy"
      :options="organizations" :value="selectedOrganizations" :search-label="batch.searchOrganizations"
      :count-label="batch.selectedOrganizations" :no-match="batch.emptyOrganizationSearch" option-class="copy-selection"
      @cancel="closeOrganizations" @confirm="confirmOrganizations" />
    <GlassDialog v-else-if="composer" :title="text.share" :busy="busy" @close="closeShareDialog">
      <div ref="composerBody" class="stack copy-composer">
        <section class="stack copy-configurations copy-confirmation-section">
          <div class="panel-head"><h3 class="copy-area-title">{{ batch.configurations }}</h3><span class="chip chip-blue ui-static-badge">{{ batch.itemCount(composer.length) }}</span></div>
          <div class="stack-tight"><section v-for="item in composer" :key="sourceKey(item)" class="list-row copy-share-item">
            <button type="button" class="copy-disclosure copy-share-toggle" :aria-label="shareExpanded[sourceKey(item)] ? batch.collapseConfiguration(item.name) : batch.expandConfiguration(item.name)" :aria-expanded="!!shareExpanded[sourceKey(item)]" :disabled="busy" @click="shareExpanded[sourceKey(item)] = !shareExpanded[sourceKey(item)]">
              <span class="copy-share-name"><strong>{{ item.name }}</strong><span class="chip chip-blue">{{ ui.resources[item.kind] }}</span></span>
              <span class="copy-share-action">{{ shareExpanded[sourceKey(item)] ? batch.collapse : text.open }}<UiIcon name="chevron-right" class="copy-chevron" :class="{ 'copy-chevron-open': shareExpanded[sourceKey(item)] }" /></span>
            </button>
            <div v-if="shareExpanded[sourceKey(item)]" class="copy-share-detail"><ConfigurationDetail :sections="item.preview.sections" compact /></div>
          </section></div>
        </section>
        <section class="stack copy-recipients copy-confirmation-section">
          <h3 class="copy-area-title">{{ batch.recipients }}</h3>
          <button ref="organizationField" type="button" class="field-input copy-organization-field" :aria-label="batch.recipients" aria-haspopup="dialog" :disabled="busy || shareUnknown" @click="openOrganizations"><span :class="{ muted: !selectedOrganizations.length }">{{ selectedOrganizations.length ? batch.selectedOrganizations(selectedOrganizations.length) : text.choose }}</span><UiIcon name="chevron-right" /></button>
          <div v-if="chosenOrganizations.length" class="stack-tight copy-selected-organizations"><div v-for="org in chosenOrganizations" :key="org.id" class="list-row copy-content-row"><strong>{{ org.name }}</strong></div></div>
        </section>
        <div v-if="notice" class="stack-tight copy-share-notice" role="alert"><p>{{ notice }}</p><button v-if="shareUnknown" type="button" class="btn btn-secondary" :disabled="busy || loading" @click="retry">{{ ui.retry }}</button></div>
      </div>
      <template #footer><div class="copy-actions">
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="closeShareDialog">{{ ui.cancel }}</button>
        <button type="button" class="btn btn-primary" :disabled="busy || shareUnknown || !selectedOrganizations.length" :aria-busy="busy" @click="share">{{ batch.confirmShare }}</button>
      </div></template>
    </GlassDialog>
    <GlassDialog v-if="confirmation" :title="confirmation.danger ? text.revoke : batch.confirmShare" @close="settleConfirmation(false)">
      <div class="stack copy-confirmation">
        <p v-if="confirmation.danger" class="notice-line">{{ batch.revokeNotice }}</p>
        <section class="stack copy-confirmation-section"><div class="panel-head"><h3 class="copy-area-title">{{ batch.configurations }}</h3><span class="chip chip-blue ui-static-badge">{{ batch.itemCount(confirmation.items.length) }}</span></div><div v-for="entry in confirmation.items" :key="sourceKey(entry)" class="list-row copy-content-row"><strong>{{ entry.name }}</strong><span class="chip chip-blue">{{ ui.resources[entry.kind] }}</span></div></section>
        <section class="stack copy-confirmation-section"><div class="panel-head"><h3 class="copy-area-title">{{ batch.recipients }}</h3><span class="chip chip-blue ui-static-badge">{{ batch.organizationCount(confirmation.organizations.length) }}</span></div><div v-for="org in confirmation.organizations" :key="org.id" class="list-row copy-content-row"><strong>{{ org.name }}</strong></div></section>
      </div>
      <template #footer><div class="copy-actions"><button type="button" class="btn btn-secondary" @click="settleConfirmation(false)">{{ ui.cancel }}</button><button type="button" class="btn" :class="confirmation.danger ? 'btn-danger' : 'btn-primary'" @click="settleConfirmation(true)">{{ confirmation.danger ? text.revoke : batch.confirmShare }}</button></div></template>
    </GlassDialog>
    <DictionaryPicker v-if="picker?.dictionary" :title="text.referenceKinds[picker.reference.kind] + ' · ' + picker.reference.label" single
      :options="dictionaryRows" :filters="dictionaryFilters" :value="dictionaryValue" :busy="busy || loading"
      @confirm="confirmDictionary" @cancel="picker = null" />
    <PersonnelPicker v-else-if="picker" :title="picker.reference.label" :options="pickerOptions" :value="pickerValue" :multiple="false" :mode="picker.reference.kind === 'assignments' ? 'assignment' : 'person'" @confirm="confirmPicker" @cancel="picker = null" />
  </div>
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import AppLoading from '@/components/AppLoading.vue';
import PersonnelPicker from '@/components/PersonnelPicker.vue';
import AssignmentTags from '@/components/AssignmentTags.vue';
import personnelText from '@/locales/zh-CN/shared/personnelPicker.js';
import { groupLabels } from '@/shared/workGroupLabels.js';
import DictionaryPicker from '@/components/DictionaryPicker.vue';
import GlassDialog from '@/components/GlassDialog.vue';
import ConfigurationDetail from '@/components/ConfigurationDetail.vue';
import UiIcon from '@/components/UiIcon.vue';
import ui from '@/locales/zh-CN/shared/authorization.js';
import ObjectSelectionDialog from '@/components/ObjectSelectionDialog.vue';
import natureText from '@/locales/zh-CN/shared/identityNatureRelations.js';
import scoringText from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/templateBehavior.js';
import scoringExtension from '@/locales/zh-CN/shared/scoringExtension.js';
import { callApi, requireSuccess, errorText, createRequestId, createLocalError } from '@/runtime/api.js';
import { showToast } from '@/runtime/notify.js';
import { session, roleLabelOf } from '@/runtime/session.js';
import { formatDetailTime } from '@/runtime/dateTime.js';
import { describeConfiguration, copiedConfigurationDestination, copyReferenceOptions, copyDepartmentOptions } from '@/shared/organizationCopyPresentation.js';
import { readCurrentAuthorizationAccess } from '@/runtime/authorizationAccess.js';
import { configurationCopyBatchOptions } from '@/shared/authorizationEntryView.js';
import '@/styles/authorization.css';
const router = useRouter(), text = ui.configurationCopy, batch = text.batch;
const tabs = ref([]), tab = ref('source'), items = ref([]), organizations = ref([]);
const maxItems = ref(100), maxTargets = ref(100);
const loading = ref(false), busy = ref(false), ready = ref(false), notice = ref(''), failedCopyItem = ref(null);
const search = ref(''), statusFilter = ref(''), selectedKeys = ref([]), expanded = ref({});
const expandedCategories = ref({}), expandedConfigurations = ref({}), confirmation = ref(null);
const composer = ref(null), selectedOrganizations = ref([]);
const organizationPicker = ref(false), shareUnknown = ref(false);
const shareExpanded = ref({}), sourceExpanded = ref({});
const composerBody = ref(null), organizationField = ref(null);
let composerScroll = 0;
const shareRecovery = ref(null);
const detail = ref(null), detailReady = ref(false), editors = ref({}), picker = ref(null);
const copyRecovery = new Map();
const requestIds = new Map();
let generation = 0, operation = 0, disposed = false, resolveConfirmation = null, uncertainMutation = '';
const sourceKey = item => item.kind + ':' + (item.sourceRecordId || item.id);
const batchKey = item => (item.legacy ? 'legacy:' : 'batch:') + item.id;
const categoryKey = (item, group) => batchKey(item) + ':' + group.kind;
const configurationKey = (item, entry) => batchKey(item) + ':' + entry.id;
const keyword = value => String(value || '').trim().toLowerCase();
const matches = (values, value) => !keyword(value) || values.some(part => keyword(part).includes(keyword(value)));
const visibleSources = computed(() => items.value.filter(item => matches([item.name, ui.resources[item.kind], item.payload?.sourceVenueName], search.value)));
const sourceGroups = computed(() => {
  const groups = new Map();
  for (const item of visibleSources.value) { if (!groups.has(item.kind)) groups.set(item.kind, []); groups.get(item.kind).push(item); }
  return Array.from(groups, ([kind, rows]) => ({ kind, items: rows }));
});
const allSourcesSelected = computed(() => visibleSources.value.length > 0 && visibleSources.value.every(item => selectedKeys.value.includes(sourceKey(item))));
const chosenOrganizations = computed(() => organizations.value.filter(org => selectedOrganizations.value.includes(org.id)));
const visibleBatches = computed(() => items.value.filter(item => matchesStatus(item) && matches([item.sourceOrganizationName, ...(item.targetOrganizations || []).map(org => org.name), ...(item.items || []).map(entry => entry.name)], search.value)));
function matchesStatus(item) {
  if (!statusFilter.value) return true;
  if (tab.value !== 'outgoing' || statusFilter.value === 'revoked') return (item.state === 'draft' ? 'available' : item.state) === statusFilter.value;
  return item.enabled && (item.targetOrganizations || []).some(org => (org.state === 'draft' ? 'available' : org.state) === statusFilter.value);
}
const complete = computed(() => detailReady.value && !!detail.value?.items.length && detail.value.items.every(item => {
  const editor = editors.value[item.id];
  return editor && editor.references.every(reference => choicesFor(item, reference).some(choice => choice.id === editor.mapping[reference.token]))
    && (!editor.requiresNatureSelection || (editor.natureIds.length > 0 && editor.natureIds.every(id => (editor.candidates.choices?.nature || []).some(choice => choice.id === id))));
}));
const unresolvedItems = computed(() => (detail.value?.items || []).filter(item => editors.value[item.id]?.references.some(reference => !reference.automatic) || editors.value[item.id]?.requiresNatureSelection));
function toggleSources(rows) {
  if (busy.value || !ready.value || composer.value) return;
  const keys = rows.map(sourceKey), selected = new Set(selectedKeys.value), remove = keys.every(key => selected.has(key));
  for (const key of keys) { if (remove) selected.delete(key); else selected.add(key); }
  selectedKeys.value = [...selected];
}
function toggleSource(item) { toggleSources([item]); }
function toggleSourceDetails(item) {
  if (busy.value || loading.value || !ready.value || composer.value || confirmation.value || !items.value.includes(item)) return;
  const key = sourceKey(item);
  sourceExpanded.value[key] = !sourceExpanded.value[key];
}
function openOrganizations() {
  if (busy.value || !composer.value || shareUnknown.value) return;
  composerScroll = composerBody.value?.closest('.dialog-body')?.scrollTop || 0;
  organizationPicker.value = true;
}
async function closeOrganizations() {
  if (busy.value) return;
  organizationPicker.value = false;
  await nextTick();
  const body = composerBody.value?.closest('.dialog-body'); if (body) body.scrollTop = composerScroll;
  organizationField.value?.focus({ preventScroll: true });
}
function confirmOrganizations(ids) {
  if (busy.value || !organizationPicker.value) return;
  const selected = new Set(ids);
  selectedOrganizations.value = organizations.value.filter(org => selected.has(org.id)).map(org => org.id);
  closeOrganizations();
}
function closeShareDialog() {
  if (busy.value) return;
  if (organizationPicker.value) { closeOrganizations(); return; }
  composer.value = null; shareExpanded.value = {}; selectedOrganizations.value = []; shareUnknown.value = false; shareRecovery.value = null; notice.value = ''; uncertainMutation = '';
}
function startShare(item) {
  if (busy.value || !ready.value || composer.value) return;
  const rows = item ? [item] : items.value.filter(row => selectedKeys.value.includes(sourceKey(row)));
  if (!rows.length) { notice.value = batch.chooseItems; return; }
  if (rows.length > maxItems.value) { notice.value = batch.itemLimit(maxItems.value); return; }
  composer.value = JSON.parse(JSON.stringify(rows)).map(row => ({ ...row, preview: describeConfiguration(row.kind, row.payload, ui, { nature: natureText, scoring: scoringText, unknownRatio: scoringExtension.unknownRatio, scoreOptions: scoringExtension.scoreOptions }) })); shareExpanded.value = {}; selectedOrganizations.value = []; organizationPicker.value = false; shareUnknown.value = false; notice.value = ''; failedCopyItem.value = null;
}
function current(id) { return !disposed && !document.hidden && id === generation && session.status === 'authenticated'; }
function clear(keepShare = false) {
  generation++; operation++;
  settleConfirmation(false);
  items.value = []; organizations.value = []; expanded.value = {}; expandedCategories.value = {}; expandedConfigurations.value = {}; sourceExpanded.value = {}; composer.value = null;
  if (!keepShare) { selectedKeys.value = []; selectedOrganizations.value = []; shareRecovery.value = null; requestIds.clear(); copyRecovery.clear(); }
  detail.value = null; detailReady.value = false; editors.value = {}; picker.value = null; organizationPicker.value = false; shareUnknown.value = false; if (!keepShare) shareExpanded.value = {};
  notice.value = ''; failedCopyItem.value = null; loading.value = false; busy.value = false; ready.value = false; uncertainMutation = '';
}
async function read(name, data) { const result = await callApi(name, data); requireSuccess(result); return result; }
function decorateBatch(value) {
  const entries = (value.items || []).map(item => {
    const preview = describeConfiguration(item.kind, item.activation?.payload || item.payload, ui, { nature: natureText, scoring: scoringText, unknownRatio: scoringExtension.unknownRatio, scoreOptions: scoringExtension.scoreOptions });
    return { ...item, name: item.name || preview.name, preview, destination: copiedConfigurationDestination({ ...item, state: value.state }) };
  });
  const groups = new Map();
  for (const entry of entries) { if (!groups.has(entry.kind)) groups.set(entry.kind, []); groups.get(entry.kind).push(entry); }
  return { ...value, createdAtText: value.createdAt ? formatDetailTime(value.createdAt, value.createdAtReviewStatus) : '', items: entries, groups: Array.from(groups, ([kind, rows]) => ({ kind, items: rows })) };
}
async function load() {
  if (disposed || document.hidden || session.status !== 'authenticated') return;
  const request = ++generation; loading.value = true; ready.value = false; notice.value = ''; failedCopyItem.value = null;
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
    items.value = received.map(item => {
      if (tab.value !== 'source') return decorateBatch(item);
      const preview = describeConfiguration(item.kind, item.payload, ui, { nature: natureText, scoring: scoringText, unknownRatio: scoringExtension.unknownRatio, scoreOptions: scoringExtension.scoreOptions });
      return { ...item, name: item.name || preview.name, preview };
    });
    organizations.value = sourceOrganizations; ready.value = true;
    if (tab.value === 'source') {
      const validKeys = new Set(items.value.map(sourceKey));
      selectedKeys.value = selectedKeys.value.filter(key => validKeys.has(key));
      sourceExpanded.value = Object.fromEntries(Object.entries(sourceExpanded.value).filter(([key]) => validKeys.has(key)));
    }
    if (tab.value === 'source' && shareRecovery.value) {
      composer.value = shareRecovery.value.items; shareRecovery.value = null;
    }
  } catch (error) { if (current(request)) notice.value = errorText(error, ui.operationFailed); }
  finally { if (current(request)) loading.value = false; }
}
function changeTab(value) { if (busy.value || composer.value) return; clear(!!shareRecovery.value); search.value = ''; statusFilter.value = ''; tab.value = value; load(); }
function back() { if (busy.value) return; detail.value = null; editors.value = {}; load(); }
async function openBatch(item, preserve = false) {
  const request = ++generation, oldEditors = preserve ? editors.value : copyRecovery.get(batchKey(item)) || {};
  loading.value = true; detailReady.value = false; notice.value = ''; failedCopyItem.value = null; picker.value = null;
  try {
    const prepared = await read('prepareOrganizationConfigurationBatch', { id: item.id, legacy: !!item.legacy, tab: 'incoming' });
    if (!current(request)) return;
    const result = prepared.batch;
    if (result.state === 'applied') { detail.value = null; await load(); return; }
    const nextEditors = {};
    if (['available', 'draft'].includes(result.state) && result.shareAvailable) {
      for (const entry of result.items) {
        const preparedEditor = (prepared.editors || []).find(value => value.itemId === entry.id);
        if (!preparedEditor) throw createLocalError(ui.operationFailed);
        const options = preparedEditor.candidates, resolved = preparedEditor.references || {};
        const references = entry.kind === 'hr.identities' ? (entry.payload.natureReferences || []).map(nature => ({ token: 'nature:' + nature.id, kind: 'nature', label: nature.name })) : options.references || [];
        const mapping = entry.kind === 'hr.identities' ? Object.fromEntries(Object.entries(resolved.natureMapping || {}).map(([id, value]) => ['nature:' + id, value])) : { ...resolved };
        const editor = { references: [], candidates: options, mapping, natureIds: resolved.natureIds || [], requiresNatureSelection: options.requiresNatureSelection === true };
        const previous = oldEditors[entry.id];
        editor.references = references.map(reference => {
          const choices = candidatesFor(options, reference);
          const automatic = choices.some(choice => choice.id === mapping[reference.token]);
          if (!automatic) mapping[reference.token] = choices.some(choice => choice.id === previous?.mapping[reference.token]) ? previous.mapping[reference.token] : '';
          return { ...reference, automatic };
        });
        if (editor.requiresNatureSelection && previous) editor.natureIds = previous.natureIds.filter(id => (options.choices?.nature || []).some(choice => choice.id === id));
        nextEditors[entry.id] = editor;
      }
    }
    detail.value = decorateBatch(result); editors.value = nextEditors;
    refreshGroupChoices();
    detailReady.value = true;
    copyRecovery.set(batchKey(result), nextEditors);
  } catch (error) { if (current(request)) notice.value = errorText(error, ui.operationFailed); }
  finally { if (current(request)) loading.value = false; }
}
function candidatesFor(options, reference) {
  if (reference.kind === 'person') return options.people || [];
  if (reference.kind === 'assignments') return options.assignments || [];
  const rows = options.choices?.[reference.kind] || [];
  return reference.kind === 'field' ? rows.filter(row => row.fieldType === reference.fieldType) : rows;
}
function choicesFor(item, reference) {
  const editor = editors.value[item.id];
  const rows = candidatesFor(editor?.candidates || {}, reference);
  if (reference.kind !== 'workGroup' && reference.kind !== 'department') return rows;
  return copyReferenceOptions(item.payload, reference, editor.mapping, rows, id => {
    const group = editors.value[id];
    const ref = group?.references.find(row => row.kind === 'department');
    if (!ref) return;
    const department = candidatesFor(group.candidates, ref).find(option => option.id === group.mapping[ref.token]);
    if (department) return { id: department.id, name: (department.batchItemId ? batch.batchReference + ' · ' : '') + department.name };
  }, batch.batchReference, groupLabels, personnelText.groupWithDepartment);
}
function refreshGroupChoices() {
  for (const item of detail.value?.items || []) {
    const editor = editors.value[item.id];
    for (const ref of editor?.references || []) {
      if (ref.kind === 'workGroup' && editor.mapping[ref.token]
        && !choicesFor(item, ref).some(choice => choice.id === editor.mapping[ref.token])) editor.mapping[ref.token] = '';
    }
  }
}
function selectedChoice(item, reference) {
  return choicesFor(item, reference).find(choice => choice.id === editors.value[item.id].mapping[reference.token]);
}
const positionLabels = computed(() => {
  const labels = new Map();
  for (const editor of Object.values(editors.value)) {
    const { people = [], assignments = [] } = editor.candidates || {};
    for (const jobs of [assignments, people.flatMap(person => person.assignments || [])]) {
      const titles = groupLabels(jobs.map(row => ({ name: row.workGroupName, departmentId: row.departmentId,
        departmentName: row.departmentName })), personnelText.groupWithDepartment);
      jobs.forEach((job, index) => labels.set(job, titles[index]));
    }
  }
  return labels;
});
function selectedPerson(item, reference) {
  const choice = selectedChoice(item, reference);
  if (!choice) return null;
  const jobs = reference.kind === 'person' && choice.assignments?.length ? choice.assignments : [choice];
  const positions = jobs.map(job => {
    const label = [job.identityCategoryName, job.departmentName, job.workGroupName].filter(Boolean).join(' · ');
    const originalLabel = job.assignmentLabel && (job.assignmentLabel !== label || (job.name && job.name !== choice.name))
      ? job.assignmentLabel : '';
    return { ...job, originalLabel, groupLabel: positionLabels.value.get(job) };
  });
  return { ...choice, positions };
}
function openDictionary(item, reference) {
  if (!busy.value && detailReady.value) picker.value = { item, reference, dictionary: true };
}
const dictionaryRows = computed(() => picker.value?.dictionary ? choicesFor(picker.value.item, picker.value.reference) : []);
const dictionaryFilters = computed(() => {
  if (!picker.value?.dictionary) return [];
  const { item, reference } = picker.value;
  const editor = editors.value[item.id];
  const department = editor.references.find(row => row.kind === 'department');
  const linked = dictionaryRows.value.filter(row => row.departmentId);
  return copyDepartmentOptions(linked, item.payload, reference, editor.mapping,
    department ? choicesFor(item, department) : [], ui.department);
});
const dictionaryValue = computed(() => {
  const id = picker.value?.dictionary && editors.value[picker.value.item.id].mapping[picker.value.reference.token];
  return id ? [id] : [];
});
function confirmDictionary(ids) {
  if (!picker.value?.dictionary || busy.value || !detailReady.value || ids.length > 1) return;
  if (ids.length && !dictionaryRows.value.some(row => row.id === ids[0])) return;
  const { item, reference } = picker.value;
  editors.value[item.id].mapping[reference.token] = ids[0] || '';
  if (reference.kind === 'department') refreshGroupChoices();
  picker.value = null;
}
function toggleNature(item, id) { if (busy.value) return; const editor = editors.value[item.id]; editor.natureIds = editor.natureIds.includes(id) ? editor.natureIds.filter(value => value !== id) : [...editor.natureIds, id]; }
function openPicker(item, reference) { if (!busy.value && detailReady.value) picker.value = { item, reference }; }
const pickerOptions = computed(() => picker.value ? choicesFor(picker.value.item, picker.value.reference).map(person => ({ ...person, department: person.departmentName, identity: person.identityCategoryName, workGroup: person.workGroupName, assignments: person.assignments?.map(job => ({ ...job, department: job.departmentName, identity: job.identityCategoryName, workGroup: job.workGroupName })) })) : []);
const pickerValue = computed(() => picker.value ? pickerOptions.value.filter(item => item.id === editors.value[picker.value.item.id].mapping[picker.value.reference.token]) : []);
function confirmPicker(selected) { if (!picker.value || busy.value) return; editors.value[picker.value.item.id].mapping[picker.value.reference.token] = selected[0]?.id || ''; picker.value = null; }
function retry() {
  if (uncertainMutation === 'shareOrganizationConfigurationBatch' && composer.value) {
    shareRecovery.value = { items: composer.value };
    composer.value = null; tab.value = 'outgoing'; search.value = ''; statusFilter.value = '';
  }
  if (uncertainMutation === 'copyOrganizationConfigurationBatch') { detail.value = null; editors.value = {}; tab.value = 'incoming'; search.value = ''; statusFilter.value = ''; }
  uncertainMutation = '';
  if (detail.value) openBatch(detail.value, true); else load();
}
async function mutation(name, data, body, confirmText, success, after, danger = false) {
  if (busy.value || loading.value || uncertainMutation) return;
  const request = generation, write = ++operation; busy.value = true; notice.value = ''; failedCopyItem.value = null; uncertainMutation = '';
  try {
    if (body && !await requestConfirmation({ ...body, danger })) return;
    if (!current(request)) return;
    const result = await read(name, data); if (!current(request)) return;
    showToast(success); await after(result);
  } catch (error) {
    if (current(request)) {
      const uncertain = !error?.silent && (name === 'shareOrganizationConfigurationBatch'
        ? !/^config_copy_/.test(error?.code || error?.status || '')
        : !error?.status || ['network_failed', 'error', 'internal_error'].includes(error.status) || error.statusCode >= 500);
      uncertainMutation = uncertain ? name : '';
      if (name === 'shareOrganizationConfigurationBatch') shareUnknown.value = uncertain;
      if (name === 'copyOrganizationConfigurationBatch' && error.copyItem) failedCopyItem.value = detail.value?.items.find(item => item.kind === error.copyItem.kind && item.name === error.copyItem.name) || null;
      notice.value = uncertain ? batch.resultUnknown : errorText(error, batch.resultUnknown);
    }
  }
  finally { if (!disposed && write === operation) busy.value = false; }
}
function requestConfirmation(value) {
  return new Promise(resolve => { resolveConfirmation = resolve; confirmation.value = value; });
}
function settleConfirmation(accepted) {
  const resolve = resolveConfirmation; resolveConfirmation = null; confirmation.value = null;
  if (resolve) resolve(accepted);
}
function requestId(key) { if (!requestIds.has(key)) requestIds.set(key, createRequestId()); return requestIds.get(key); }
function share() {
  if (busy.value || loading.value || organizationPicker.value || shareUnknown.value || !composer.value?.length || !selectedOrganizations.value.length) return;
  if (composer.value.length > maxItems.value) { notice.value = batch.itemLimit(maxItems.value); return; }
  if (selectedOrganizations.value.length > maxTargets.value) { notice.value = batch.organizationLimit(maxTargets.value); return; }
  const rows = composer.value.map(item => ({ kind: item.kind, sourceRecordId: item.sourceRecordId || item.id, sourceRevision: item.sourceRevision }));
  const targets = organizations.value.filter(org => selectedOrganizations.value.includes(org.id));
  if (targets.length !== selectedOrganizations.value.length) { notice.value = ui.operationFailed; return; }
  const input = { items: rows, targetOrganizationIds: targets.map(org => org.id) };
  return mutation('shareOrganizationConfigurationBatch', { ...input, requestId: requestId(JSON.stringify(input)) }, null, batch.confirmShare, text.shared, () => { composer.value = null; selectedKeys.value = []; tab.value = 'outgoing'; search.value = ''; return load(); });
}
async function receive(item) {
  if (busy.value || loading.value || uncertainMutation) return;
  await openBatch(item);
  if (detailReady.value && complete.value && detail.value?.shareAvailable) await applyDraft();
}
function revoke(item) { mutation('revokeOrganizationConfigurationBatch', { id: item.id, version: item.version, legacy: !!item.legacy }, { items: item.items.map(entry => ({ ...entry })), organizations: (item.targetOrganizations || []).map(org => ({ ...org })) }, text.revoke, text.revoked, () => load(), true); }
function applicationItems() {
  return detail.value.items.map(item => {
    const editor = editors.value[item.id]; let references = { ...editor.mapping };
    if (item.kind === 'hr.identities') {
      const natureMapping = Object.fromEntries(editor.references.map(reference => [reference.token.slice(7), editor.mapping[reference.token]]));
      references = { natureIds: editor.references.length ? [...new Set(Object.values(natureMapping))] : [...editor.natureIds], natureMapping };
    }
    return { itemId: item.id, references };
  });
}
async function applyDraft() {
  if (busy.value || loading.value || uncertainMutation || !complete.value || !detail.value?.shareAvailable) return;
  const value = detail.value;
  const input = { id: value.id, version: value.version, legacy: !!value.legacy, requestId: requestId(batchKey(value) + ':' + value.version), items: applicationItems() };
  await mutation('copyOrganizationConfigurationBatch', input, '', batch.apply, batch.copied, () => {
    copyRecovery.delete(batchKey(value)); detail.value = null; editors.value = {}; tab.value = 'incoming'; search.value = ''; statusFilter.value = ''; return load();
  });
}
function editCopy(item) { if (!busy.value && item.destination) router.push({ name: item.destination.name, query: item.destination.query }); }
function visibility() { clear(); if (!document.hidden) load(); }
watch(() => [session.status, session.context?.organizationId, session.context?.contextId].join('|'), () => { clear(); load(); }, { immediate: true });
document.addEventListener('visibilitychange', visibility);
onBeforeRouteLeave(() => !busy.value);
onBeforeUnmount(() => { disposed = true; clear(); document.removeEventListener('visibilitychange', visibility); });
</script>
<style scoped>
.copy-dictionary { flex-wrap: wrap; gap: var(--ui-inline-gap); }
.copy-assignment { flex-basis: 100%; justify-content: center; }
.copy-dictionary > span { min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.copy-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-page-action-gap); width: 100%; }
.copy-actions > button { min-width: 0; width: 100%; }
.copy-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ui-inline-gap); }
.copy-toolbar > button { flex: 0 1 auto; width: auto; min-width: 0; max-width: 100%; }
.copy-controls > .copy-toolbar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.panel-head { flex-wrap: wrap; }
.copy-multiline { white-space: pre-wrap; overflow-wrap: anywhere; }
.copy-content-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--ui-inline-gap); }
.copy-content-row > strong, .copy-content-row > span { min-width: 0; overflow-wrap: anywhere; }
.copy-selection { width: 100%; text-align: left; cursor: pointer; overflow-wrap: anywhere; }

.copy-source-item { display: block; padding: 0; cursor: auto; }
.copy-source-choice > * { min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.copy-source-item > .card-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--ui-inline-gap); padding: 0 var(--ui-list-padding-x) var(--ui-list-padding-y); }
.copy-source-item > .card-actions > button { flex: none; min-width: 0; width: auto; }
.copy-source-toggle { gap: var(--ui-label-gap); }
.copy-source-detail { padding: var(--ui-list-padding-y) var(--ui-list-padding-x); border-top: var(--ui-list-border); }
.copy-source-choice { display: flex; flex-direction: column; gap: var(--ui-label-gap); width: 100%; min-width: 0; padding: var(--ui-list-padding-y) var(--ui-list-padding-x); line-height: var(--ui-leading-body); text-align: left; cursor: pointer; align-items: flex-start; overflow-wrap: anywhere; }
.copy-detail-item, .copy-batch { min-width: 0; }
.copy-batch > .card-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--ui-inline-gap); }
.copy-batch > .card-actions > button { flex: none; min-width: 0; width: auto; }
.copy-compact-button { min-height: var(--ui-control-height); padding: var(--ui-control-padding-y) var(--ui-control-padding-x); }
.copy-area-title { margin: 0; color: var(--ui-text); font-size: var(--ui-type-emphasis); line-height: var(--ui-leading-body); }
.copy-batch-contents, .copy-recipient-status, .copy-confirmation-section + .copy-confirmation-section { padding-top: var(--ui-field-gap); border-top: var(--ui-list-border); }
.copy-category { display: block; padding: 0; }
.copy-disclosure { display: flex; align-items: center; gap: var(--ui-inline-gap); width: 100%; min-width: 0; min-height: var(--ui-field-control-height); padding: var(--ui-list-padding-y) var(--ui-list-padding-x); line-height: var(--ui-leading-body); text-align: left; cursor: pointer; }
.copy-disclosure > strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.copy-disclosure > .chip, .copy-chevron { flex: none; }
.copy-chevron-open { transform: rotate(90deg); }
.copy-category-items { padding: 0 var(--ui-list-padding-x) var(--ui-list-padding-y); }
.copy-configuration { min-width: 0; border-top: var(--ui-list-border); }
.copy-configuration-detail { padding: 0 var(--ui-list-padding-x) var(--ui-list-padding-y); }
.copy-preview-section { border-left: var(--ui-list-border); padding-left: var(--ui-list-padding-x); }
.copy-preview-section > strong { color: var(--ui-text-muted); font-size: var(--ui-type-caption); }
.copy-confirmation-section { min-width: 0; }
.copy-share-item { min-width: 0; display: block; padding: 0; }
.copy-share-name { display: flex; flex: 1; flex-direction: column; align-items: flex-start; min-width: 0; gap: var(--ui-label-gap); }
.copy-share-name > strong { overflow-wrap: anywhere; }
.copy-share-action { display: flex; align-items: center; gap: var(--ui-label-gap); flex: none; color: var(--ui-text-muted); font-size: var(--ui-dialog-meta-size); }
.copy-share-detail { padding: var(--ui-list-padding-y) var(--ui-list-padding-x); border-top: var(--ui-list-border); }
.copy-organization-field { display: flex; align-items: center; justify-content: space-between; gap: var(--ui-inline-gap); width: 100%; min-height: var(--ui-field-control-height); text-align: left; cursor: pointer; }
.copy-organization-field > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.copy-organization-field > :last-child { flex: none; }
@media (min-width: 520px) { .copy-controls > .copy-toolbar { display: flex; } }
</style>
