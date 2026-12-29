<template>
  <AppLoading v-if="pending" />
  <template v-else>
    <div v-if="tabs.length > 1" class="tabs" :class="[secondary ? 'workspace-secondary-tabs' : 'workspace-primary-tabs', { 'objective-tabs': tabs.length === 4 }]" role="tablist">
      <button v-for="item in tabs" :key="item.key" type="button" role="tab" class="tab" :class="{ 'tab-active': tab === item.key }"
        :aria-selected="tab === item.key" :disabled="saving || objectiveBusy" @click="selectTab(item.key)">{{ item.label }}</button>
    </div>
    <slot v-if="tab !== 'objective'" name="activity" />
  <section v-if="readErrors.length" class="card row row-wrap" role="alert">
    <div class="grow stack-tight">
      <div v-for="error in readErrors" :key="error.message" class="stack-tight">
        <div class="row row-wrap"><strong v-for="label in error.labels" :key="label" class="chip ui-static-badge">{{ label }}</strong></div>
        <p class="notice-line">{{ error.message }}</p>
      </div>
    </div>
    <button type="button" class="btn-quiet" :disabled="directoryLoading || saving || objectiveBusy || meritReloading || (loading && !!(resultsError || meritError || discoveryError))"
      @click="retryReads">{{ objectiveFailed && readErrors.length === 1 ? objective.retry : home.reloadProfile }}</button>
  </section>
  <slot v-if="tab === 'objective'" name="objective" :take-initial="takeObjective" :unavailable="hideObjective" :changed="refresh" />
  <slot v-else-if="tab === 'scoring'" name="scoring" />
  <div v-else class="stack publication-panel">
    <section v-if="tab === 'meritList' && savedMeritRefreshFailed" class="card row row-wrap">
      <p class="notice-line" role="status">{{ award.savedNotRefreshed }}</p><button type="button" class="btn-quiet" :disabled="meritReloading" @click="refreshMeritAfterSave">{{ home.reloadProfile }}</button>
    </section>
    <section v-if="loading && !panelData" class="card empty-state"><AppLoading :text="home.loadingDots" /></section>
    <template v-if="tab === 'results' && results?.status === 'success'">
      <section v-if="!memberCount && resultsConfirmed" class="card empty-state">{{ home.noVisibleResults }}</section>
      <section v-else-if="!memberCount && loading && !resultsError && !discoveryError" class="card empty-state"><AppLoading :text="home.loadingDots" /></section>
      <section v-else-if="memberCount" class="card stack results-panel-card">
        <div class="info-head">
          <span class="section-title">{{ objectActivity ? extension.objectResult : home.scoringResults }}</span>
          <span v-if="showTotal" class="chip ui-static-badge">{{ (objectActivity ? home.publicationObjectCount : home.totalPeople).replace('{count}', memberCount) }}</span>
        </div>
        <div class="publication-stats">
          <div class="publication-stat"><strong>{{ publicationStats.count }}</strong><span>{{ showTotal ? home.publicationFilteredCount : (objectActivity ? extension.objectTotal : home.publicationCount) }}</span></div>
          <template v-if="displayMode !== 'grade'">
            <div class="publication-stat"><strong>{{ publicationStats.maxScore }}</strong><span>{{ home.maxScore }}</span></div>
            <div class="publication-stat"><strong>{{ publicationStats.avgScore }}</strong><span>{{ home.averageScore }}</span></div>
          </template>
        </div>
        <div v-if="displayMode === 'grade' && !receivingResults" class="publication-filter-row">
          <span class="field-label">{{ home.grade }}</span>
          <CompactChoiceStrip class="publication-filter-scroll" :filtered="!!filters.grade">
            <button v-for="item in grades" :key="item.grade" type="button" class="btn-quiet compact-choice"
              :aria-pressed="filters.grade === item.grade" @click="toggleFilter('grade', item.grade)">{{ item.grade }} {{ item.overlaps ? '' : countText(item.count) }}</button>
          </CompactChoiceStrip>
        </div>
        <div v-if="!receivingResults" class="stack result-filters">
          <input v-model="filters.search" class="field-input" :placeholder="objectActivity ? extension.objectSearch : home.resultSearchPlaceholder" :aria-label="objectActivity ? extension.objectSearch : home.resultSearchPlaceholder" />
          <span class="field-label">{{ home.filter }}</span>
          <div v-for="field in filterFields" :key="field.key" class="publication-filter-row">
            <span class="field-label">{{ field.label }}</span>
            <CompactChoiceStrip class="publication-filter-scroll" :filtered="!!filters[field.key]">
              <button type="button" class="btn-quiet compact-choice" :aria-pressed="!filters[field.key]" @click="filters[field.key] = ''">{{ home.all }}</button>
              <button v-for="option in options(field.key)" :key="option.id" type="button" class="btn-quiet compact-choice" :aria-pressed="filters[field.key] === option.id"
                @click="toggleFilter(field.key, option.id)">
                <WorkGroupLabel v-if="field.key === 'workGroup'" :name="option.name" :department="option.departmentId" />
                <template v-else>{{ option.name }}</template>
              </button>
            </CompactChoiceStrip>
          </div>
          <button v-if="Object.values(filters).some(Boolean)" type="button" class="btn-quiet" @click="clearFilters">{{ home.clearAllFilters }}</button>
        </div>
        <div v-for="group in visibleGroups" :id="'publication-group-' + group.clauseId" :key="group.clauseId" class="publication-group">
          <button type="button" class="publication-group-head" :aria-expanded="expanded === group.clauseId"
            @click="toggleGroup(group.clauseId)">
            <span class="publication-group-label">{{ group.groupLabel }}</span>
            <span v-if="group.identityLabel" class="chip chip-sky">{{ group.identityLabel }}</span>
            <span class="chip" :class="group.displayMode === 'grade' ? 'chip-orange' : 'chip-blue'">{{ group.displayMode === 'grade' ? home.grade : home.score }}</span>
            <span class="muted">{{ countText(group.memberCount) }}</span><span>{{ expanded === group.clauseId ? '▲' : '▼' }}</span>
          </button>
          <div v-if="expanded === group.clauseId" class="stack publication-group-body">
            <ScoringResultRow v-for="member in group.members" :key="member.assignmentId || member.id || member.rank" :member="member" :rank="member.rank" :mode="group.displayMode" />
            <AppLoading v-if="group.awaitingPage && !resultsError" :text="home.loadingDots" />
            <div v-if="group.hasPrevious || group.hasNext" class="row row-wrap">
              <button class="btn-quiet" type="button" :disabled="!group.hasPrevious" @click="changeResultPage(group, -1)">{{ calendarCopy.previous }}</button>
              <button class="btn-quiet" type="button" :disabled="!group.hasNext || group.awaitingPage" @click="changeResultPage(group, 1)">{{ calendarCopy.next }}</button>
            </div>
          </div>
        </div>
        <div v-if="!groups.length" class="stack">
          <ScoringResultRow v-for="(member, index) in filteredMembers" :key="member.assignmentId || member.id || index" :member="member" :rank="index + 1" :mode="displayMode" />
        </div>
        <p v-if="resultsConfirmed && !filteredMembers.length && Object.values(filters).some(Boolean)" class="empty-state">{{ home.noMatchingResults }}</p>
      </section>
    </template>
    <template v-if="tab === 'meritList' && merit?.status === 'success' && hasMerit">
      <section class="section-control-card stack">
        <div class="info-head"><span class="section-title">{{ objectActivity ? extension.objectAwardList : home.meritList }}</span><span class="chip ui-static-badge">{{ home.totalGroups.replace('{count}', meritGroups.length) }}</span></div>
        <div class="publication-stats">
          <div class="publication-stat"><strong>{{ meritGroups.length }}</strong><span>{{ home.meritGroup }}</span></div>
          <div class="publication-stat merit-saved-stat"><strong>{{ meritSummary.savedCount }}</strong><span>{{ objectActivity ? extension.objectAwardList : home.designatedCount }}</span><span v-if="meritSummary.requiredCount">{{ meritSummary.requiredCount }}</span></div>
          <div class="publication-stat" v-if="!objectActivity"><strong>{{ meritSummary.departmentCount }}</strong><span>{{ home.involvedDepartments }}</span></div>
        </div>
      </section>
      <section v-for="group in meritGroups" :key="group.key" class="card stack merit-group">
        <div class="row row-wrap merit-group-head"><span class="chip chip-blue">{{ group.label }}</span>
          <span v-if="group.quota" class="muted">{{ group.quota }}</span>
          <button v-if="merit.canDesignate === true && group.clauses.length" type="button" class="btn-quiet" :disabled="saving || meritReloading || savedMeritRefreshFailed || !!meritError || !!discoveryError" @click="openPicker(group)">{{ home.edit }}</button>
        </div>
        <div class="row row-wrap merit-group-facts">
          <span class="muted">{{ group.savedCount }}</span><span v-if="group.overCount" class="merit-group-over">{{ group.overCount }}</span>
        </div>
        <div v-if="objectActivity" class="table-wrap"><table class="data-table"><thead><tr><th>{{ extension.objectName }}</th><th>{{ extension.objectGroup }}</th></tr></thead><tbody><tr v-for="item in group.members" :key="item.objectId || item.id"><td>{{ item.name }}</td><td>{{ item.groupName }}</td></tr></tbody></table><p v-if="!group.members.length" class="empty-state">{{ extension.emptyObjects }}</p></div>
        <ReadonlyPersonTable v-else :people="group.people" :empty-text="home.noDesignatedMember" :position-empty-text="calendarCopy.noPosition" />
      </section>
    </template>
  </div>
  <component :is="objectActivity ? ScoringObjectPicker : PersonnelPicker" v-if="picker" :title="objectActivity ? extension.objectAwardList : home.designateMeritList" :options="picker.options" :value="objectActivity ? picker.selected.map(item => item.objectId || item.id) : picker.selected" :busy="saving"
    :confirm-disabled="saveUnknown !== null" emit-selection-change @cancel="picker = null" @confirm="saveDesignations" @selectionchange="clearSaveError">
    <template #default="{ selectedCount }">
      <p>{{ picker.quota }}</p><p v-if="!validationAttempt && (saveError || selectionNotice(selectedCount))" class="notice-line" role="status">{{ saveError || selectionNotice(selectedCount) }}</p>
      <button v-if="saveUnknown !== null" type="button" class="btn-quiet" :disabled="meritReloading" @click="refreshMeritAfterSave">{{ home.reloadProfile }}</button>
    </template>
    <template v-if="validationAttempt" #footerFeedback>
      <p :key="validationAttempt.id" class="notice-line" role="alert">{{ validationAttempt.message }}</p>
    </template>
  </component>
  </template>
</template>

<script setup>
import WorkGroupLabel from './WorkGroupLabel.vue';
import CompactChoiceStrip from './CompactChoiceStrip.vue';
import { workGroupsForDepartments } from '@/runtime/objectPickerFilters.js';
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute } from 'vue-router';
import PersonnelPicker from './PersonnelPicker.vue';
import ScoringObjectPicker from './ScoringObjectPicker.vue';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import ScoringResultRow from './ScoringResultRow.vue';
import ReadonlyPersonTable from './ReadonlyPersonTable.vue';
import homeCopy from '@/locales/zh-CN/shared/home.js';
import publicationCopy from '@/locales/zh-CN/shared/scoringPublication.js';
import feedback from '@/locales/zh-CN/shared/requestFeedback.js';
import objective from '@/locales/zh-CN/shared/objectiveScoring.js';
import { useObjectiveDirectory } from '@/runtime/objectiveDirectory.js';
import calendarCopy from '@/locales/zh-CN/shared/calendar.js';
import publicationView from '@/shared/scoringPublicationView.js';
import resultStats from '@/shared/scoringPublicationStats.js';
import copy from '@/locales/zh-CN/index.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { session } from '@/runtime/session.js';
import { showToast } from '@/runtime/notify.js';
import { completeMessageReceipt } from '@/runtime/messageReceipt.js';
const props = defineProps({ secondary: Boolean, activityId: { type: String, default: null },
  pending: Boolean, directoryLoading: Boolean, directoryError: String, scoringAvailable: Boolean, objectiveBusy: Boolean });
const emit = defineEmits(['enter', 'busy', 'availability', 'reload']);
const home = homeCopy.text;
const award = computed(() => objectActivity.value ? extension.objectAwardSelection : publicationCopy.awardSelection);
const tab = ref('scoring');
const route = useRoute();
let requestedResults = route.name === 'scoringTasks' && route.query.tab === 'results' ? route.query.activityId : '';
const { available: objectiveAccess, failed: objectiveFailed, loading: objectiveLoading,
  discover: discoverObjective, takeInitial: takeObjective } = useObjectiveDirectory(false);
function hideObjective() { objectiveAccess.value = false; }
const activityId = ref('');
const results = ref(null);
const resultsConfirmed = ref(false);
const merit = ref(null);
const loading = ref(true);
const discoveryError = ref('');
const resultsError = ref('');
const meritError = ref('');
const saving = ref(false);
const meritReloading = ref(false);
const savedMeritRefreshFailed = ref(false);
const picker = ref(null);
const saveError = ref('');
const saveUnknown = ref(null);
const validationAttempt = ref(null);
const expandedMultiClause = ref('');
const singleCollapsed = ref(false);
const filters = reactive({ search: '', identity: '', department: '', workGroup: '', groupName: '', grade: '' });
const groupPages = ref({});
let active = false;
let generation = 0;
let meritGeneration = 0;
let meritReadGeneration = 0;
let validationSequence = 0;
const scope = () => [session.user?.id, session.context?.organizationId, session.context?.contextId].join('|');
const hasMerit = computed(() => merit.value?.canDesignate === true || merit.value?.canViewMeritList === true);
const objectActivity = computed(() => results.value?.targetKind === 'object' || merit.value?.targetKind === 'object');
const countText = count => (objectActivity.value ? home.publicationObjectCountValue : home.peopleCount).replace('{count}', count);
const hasResults = computed(() => results.value?.status === 'success');
const resultUnavailable = {
  no_permission: publicationCopy.noViewPermission, forbidden: publicationCopy.noViewPermission,
  not_published: publicationCopy.notPublished, activity_not_found: extension.activityUnavailable,
  not_bound: feedback.roleUnavailable, auth_failed: feedback.sessionExpired
};
const readErrors = computed(() => {
  const grouped = new Map();
  for (const [label, message] of [
    [home.scoring, props.directoryError], [objective.title, objectiveFailed.value && objective.loadFailed],
    [home.results, discoveryError.value || resultsError.value], [home.meritList, meritError.value]
  ]) {
    if (!message) continue;
    if (!grouped.has(message)) grouped.set(message, { message, labels: [] });
    grouped.get(message).labels.push(label);
  }
  return Array.from(grouped.values());
});
function retryReads() {
  if (props.directoryError) emit('reload');
  if (objectiveFailed.value) discoverObjective();
  if (discoveryError.value) discover();
  else if (resultsError.value || meritError.value) refresh(true);
}
const tabs = computed(() => [
  ...(props.scoringAvailable ? [{ key: 'scoring', label: home.scoring }] : []),
  ...(objectiveAccess.value ? [{ key: 'objective', label: objective.title }] : []),
  ...(hasResults.value ? [{ key: 'results', label: home.results }] : []),
  ...(hasMerit.value ? [{ key: 'meritList', label: home.meritList }] : [])
]);
watch([tabs, () => props.directoryLoading, loading, objectiveLoading, readErrors, resultsConfirmed], () => {
  if (!active || props.directoryLoading) return;
  if (requestedResults && requestedResults === activityId.value && !resultsError.value && !discoveryError.value) {
    if (resultsConfirmed.value) tab.value = 'results';
    else if (Object.hasOwn(resultUnavailable, results.value?.status)) {
      requestedResults = '';
      showToast(resultUnavailable[results.value.status]);
    } else return;
  }
  if (!tabs.value.some(item => item.key === tab.value)) tab.value = tabs.value[0]?.key || 'scoring';
  if (tabs.value.length || readErrors.value.length) emit('availability', true);
  else if (!loading.value && !objectiveLoading.value) emit('availability', false);
});
watch([() => props.pending, tab, resultsConfirmed], () => {
  if (!requestedResults || !active || props.pending || !resultsConfirmed.value || tab.value !== 'results'
    || activityId.value !== requestedResults || route.query.activityId !== requestedResults || route.query.tab !== 'results') return;
  requestedResults = '';
  completeMessageReceipt(route);
}, { flush: 'post' });
const panelData = computed(() => tab.value === 'results' ? results.value : merit.value);
const displayMode = computed(() => {
  const rows = results.value?.groups;
  if (!rows?.length) return results.value?.displayMode || 'score';
  return rows.every(group => group.displayMode === 'grade') ? 'grade' : 'score';
});
const sorted = rows => rows.map(item => ({ ...item, sortScore: typeof item.sortScore === 'number' ? item.sortScore : parseFloat(item.finalScore) || 0 }))
  .sort((a, b) => b.sortScore - a.sortScore);
const resultMembers = (rows, mode) => {
  const visible = rows.map(publicationView.memberView);
  return mode === 'grade' ? visible : sorted(visible);
};
const groups = computed(() => (results.value?.groups || []).map(group => ({ ...group,
  groupLabel: publicationView.groupTitle(group, home, extension), identityLabel: publicationView.groupIdentity(group),
  members: resultMembers(group.members || [], group.displayMode) })));
const members = computed(() => groups.value.length ? groups.value.flatMap(group => group.members)
  : resultMembers(results.value?.results || [], displayMode.value));
const fullStats = computed(() => resultStats.summary(groups.value, members.value, displayMode.value, results.value?.page));
const memberCount = computed(() => fullStats.value.count);
const receivingResults = computed(() => Boolean(results.value?.page?.next));
function groupId(row) { return JSON.stringify([row.department || '', row.workGroup]); }
function matches(member) {
  return ['identity', 'department', 'workGroup', 'groupName'].every(key => !filters[key] || (key === 'workGroup' ? groupId(member) : member[key]) === filters[key])
    && (!filters.grade || (member.grade || home.unrated) === filters.grade)
    && ['name', 'identity', 'department', 'workGroup', 'groupName', 'description'].some(key => String(member[key] || '').toLowerCase().includes(filters.search.trim().toLowerCase()));
}
const filteredMembers = computed(() => members.value.filter(matches));
const filteredGroups = computed(() => Object.values(filters).some(Boolean) ? groups.value.map(group => {
  const rows = group.members.filter(matches);
  return { ...group, members: rows, memberCount: rows.length };
}).filter(group => group.memberCount) : groups.value);
const visibleGroups = computed(() => filteredGroups.value.map(group => publicationView.resultPage(group, groupPages.value[group.clauseId])));
const expanded = computed(() => filteredGroups.value.length === 1
  ? (singleCollapsed.value ? '' : filteredGroups.value[0].clauseId) : expandedMultiClause.value);
function toggleGroup(id) {
  if (filteredGroups.value.length === 1) singleCollapsed.value = !singleCollapsed.value;
  else expandedMultiClause.value = expandedMultiClause.value === id ? '' : id;
}
function resetGroupPages() {
  groupPages.value = {};
  singleCollapsed.value = false;
}
watch(filters, resetGroupPages);
const filterFields = computed(() => objectActivity.value ? [{ key: 'groupName', label: extension.objectGroup }] : [{ key: 'identity', label: home.identity }, { key: 'department', label: home.department }, { key: 'workGroup', label: home.workGroup }]);
const workGroups = computed(() => {
  const groups = new Map();
  for (const member of members.value) {
    if (!member.workGroup) continue;
    const id = groupId(member);
    groups.set(id, { id, name: member.workGroup, departmentId: member.department || '' });
  }
  return workGroupsForDepartments([...groups.values()], [filters.department]);
});
watch(workGroups, choices => {
  if (filters.workGroup && !choices.some(group => group.id === filters.workGroup)) filters.workGroup = '';
});
const options = key => key === 'workGroup' ? workGroups.value
  : [...new Set(members.value.map(member => member[key]).filter(Boolean))].sort().map(name => ({ id: name, name }));
const grades = computed(() => resultStats.gradeDistribution(members.value, home.unrated));
const publicationStats = computed(() => Object.values(filters).some(Boolean) && !receivingResults.value
  ? resultStats.summary(filteredGroups.value, filteredMembers.value, displayMode.value) : fullStats.value);
const showTotal = computed(() => publicationStats.value.count !== memberCount.value);
const meritGroups = computed(() => publicationView.awardGroups(merit.value || {}, homeCopy, award.value, extension).map(group => ({ ...group,
  people: group.members.map(member => ({ name: member.name, assignmentId: member.targetAssignmentId || member.assignmentId, hrId: member.targetHrId,
    positions: [{ identityCategory: member.identity, department: member.department, workGroup: member.workGroup }] })) })));
const meritSummary = computed(() => publicationView.awardSummary(meritGroups.value, merit.value?.meritList || [], homeCopy, objectActivity.value ? extension : null));
function clearFilters() { for (const key of Object.keys(filters)) filters[key] = ''; }
function toggleFilter(key, value) { filters[key] = filters[key] === value ? '' : value; }
async function changeResultPage(group, step) {
  groupPages.value[group.clauseId] = group.page + step;
  await nextTick();
  document.getElementById('publication-group-' + group.clauseId)?.scrollIntoView({ block: 'start' });
}
function selectTab(key) {
  if (saving.value || props.objectiveBusy) return;
  requestedResults = '';
  tab.value = key;
}
async function discover() {
  const request = ++generation;
  const expected = scope();
  const current = () => active && request === generation && expected === scope();
  loading.value = true;
  resultsConfirmed.value = false;
  try {
    const response = props.activityId === null ? requireSuccess(await callApi('getLatestPublishedScoreActivity', {}))
      : { activity: props.activityId ? { id: props.activityId } : null };
    if (!current()) return;
    if (!Object.hasOwn(response, 'activity')) throw new Error();
    const id = response.activity?.id || '';
    if (id !== activityId.value) { results.value = null; merit.value = null; savedMeritRefreshFailed.value = false; clearFilters(); expandedMultiClause.value = ''; }
    activityId.value = id; discoveryError.value = ''; resultsError.value = ''; meritError.value = '';
    if (id) { await refresh(); return; }
  } catch (error) {
    if (current()) discoveryError.value = errorText(error, copy.scoring.loadFailed);
  } finally {
    if (current()) loading.value = false;
  }
}
async function refresh(retryOnly = false) {
  if (!activityId.value) return;
  const request = ++generation;
  const expected = scope();
  const id = activityId.value;
  const current = () => active && request === generation && expected === scope() && id === activityId.value;
  loading.value = true;
  await Promise.allSettled([
    ['getPublicResults', results, resultsError], ['getPublicMeritList', merit, meritError]
  ].filter(([, , notice]) => !retryOnly || notice.value).map(async ([name, value, notice]) => {
    try {
      const isResults = name === 'getPublicResults';
      if (isResults) resultsConfirmed.value = false;
      let response = await callApi(name, isResults ? { activityId: id, batch: true } : { activityId: id });
      if (!current()) return;
      if (!['no_permission', 'not_published'].includes(response.status)) requireSuccess(response);
      if (response.status === 'success' && (name === 'getPublicResults' ? !Array.isArray(response.groups) && !Array.isArray(response.results) : !Array.isArray(response.meritList))) throw new Error();
      value.value = response; notice.value = '';
      if (!isResults) savedMeritRefreshFailed.value = false;
      if (isResults) resetGroupPages();
      while (isResults && response.page?.next) {
        const next = await callApi(name, { activityId: id, batch: true, cursor: response.page.next });
        if (!current()) return;
        if (['no_permission', 'not_published'].includes(next.status)) { value.value = next; break; }
        requireSuccess(next);
        if (next.page && !next.page.offset) { resetGroupPages(); clearFilters(); }
        response = publicationView.appendResultBatch(response, next);
        value.value = response;
      }
      if (isResults) resultsConfirmed.value = value.value.status === 'success';
    } catch (error) {
      if (!current()) return;
      if (error.statusCode === 403 || Object.hasOwn(resultUnavailable, error.status)) {
        value.value = { status: Object.hasOwn(resultUnavailable, error.status) ? error.status : 'no_permission' };
        notice.value = '';
      } else {
        notice.value = errorText(error, copy.scoring.loadFailed);
      }
    }
  }));
  if (current()) loading.value = false;
}
function openPicker(group) {
  if (saving.value || meritReloading.value || savedMeritRefreshFailed.value || meritError.value || discoveryError.value || merit.value?.canDesignate !== true) return;
  picker.value = { ...group, ...publicationView.awardPicker(group, merit.value.designationCandidates || []), publicationId: merit.value.publicationId };
  saveError.value = '';
  saveUnknown.value = null;
  validationAttempt.value = null;
}
function selectionNotice(count) {
  if (objectActivity.value && picker.value) {
    if (picker.value.limit && count > picker.value.limit) return extension.selectFewerObjects.replace('{count}', count - picker.value.limit);
    if (picker.value.exact && count < picker.value.limit) return extension.selectMoreObjects.replace('{count}', picker.value.limit - count);
    return '';
  }
  return publicationView.awardSelectionNotice(picker.value, count, award.value);
}
function clearSaveError() {
  validationAttempt.value = null;
  if (saveUnknown.value === null) saveError.value = '';
}
async function refreshMeritAfterSave() {
  if (meritReloading.value || !activityId.value) return;
  const expected = scope();
  const id = activityId.value;
  const request = ++meritReadGeneration;
  const current = () => active && expected === scope() && id === activityId.value && request === meritReadGeneration;
  const unknown = saveUnknown.value;
  const editor = picker.value;
  meritReloading.value = true;
  try {
    const response = await callApi('getPublicMeritList', { activityId: id });
    if (!current()) return;
    if (!['no_permission', 'not_published'].includes(response.status)) requireSuccess(response);
    if (response.status === 'success' && !Array.isArray(response.meritList)) throw new Error();
    merit.value = response;
    meritError.value = '';
    savedMeritRefreshFailed.value = false;
    if (unknown && editor && editor === picker.value) {
      const group = meritGroups.value.find(item => item.key === editor.key);
      if (!group || response.canDesignate !== true || response.publicationId !== editor.publicationId) picker.value = null;
      else if (publicationView.awardSavedMatches(group, unknown)) {
        picker.value = null;
        showToast(award.value.saveSuccess);
      } else {
        Object.assign(editor, group, { clauseIds: group.clauses.map(clause => clause.id) });
        saveError.value = award.value.savedListDiffers;
      }
      saveUnknown.value = null;
    }
  } catch (error) {
    if (!current()) return;
    if (['forbidden', 'no_permission'].includes(error.status)) {
      merit.value = { status: 'no_permission' };
      savedMeritRefreshFailed.value = false;
      picker.value = null;
      saveUnknown.value = null;
    } else if (!unknown) savedMeritRefreshFailed.value = true;
  } finally { if (current()) meritReloading.value = false; }
}
async function saveDesignations(selected) {
  const editor = picker.value;
  if (saving.value || saveUnknown.value !== null || !editor?.publicationId) return;
  const designationAssignmentIds = [...new Set(objectActivity.value ? selected : selected.map(item => item.assignmentId))];
  const mismatch = selectionNotice(designationAssignmentIds.length);
  if (mismatch) {
    saveError.value = '';
    validationAttempt.value = { id: ++validationSequence, message: mismatch };
    return;
  }
  const expected = scope();
  const id = activityId.value;
  const request = ++meritGeneration;
  const current = () => active && expected === scope() && id === activityId.value && request === meritGeneration;
  const { clauseIds, publicationId } = editor;
  saving.value = true;
  try {
    const result = await callApi('submitMeritListDesignations', { clauseIds, clauseId: clauseIds[0], publicationId, ...(objectActivity.value ? { designationObjectIds: designationAssignmentIds } : { designationAssignmentIds }) });
    if (!current()) return;
    if (result.status !== 'success') { saveError.value = publicationView.awardSaveNotice(result, editor, designationAssignmentIds.length, award.value); return; }
    picker.value = null;
    await refreshMeritAfterSave();
  } catch (error) {
    if (current() && !error.silent) {
      if (publicationView.awardSaveIsUnknown(error)) {
        saveUnknown.value = designationAssignmentIds;
        saveError.value = award.value.saveResultUnknown;
      } else saveError.value = publicationView.awardSaveNotice(error, editor, designationAssignmentIds.length, award.value);
    }
  }
  finally { if (current()) saving.value = false; }
}
function clearMeritEditor() {
  meritGeneration++;
  meritReadGeneration++;
  picker.value = null;
  saveUnknown.value = null;
  validationAttempt.value = null;
  saving.value = false;
  meritReloading.value = false;
}
watch(scope, () => {
  requestedResults = '';
  clearMeritEditor();
  results.value = null;
  merit.value = null;
  activityId.value = '';
  if (active) discover();
});
watch(() => props.activityId, id => {
  if (id !== requestedResults) requestedResults = '';
  generation++; clearMeritEditor(); results.value = null; merit.value = null;
  if (active) discover();
});
watch(() => saving.value || !!picker.value || meritReloading.value, value => emit('busy', value), { flush: 'sync' });
onBeforeRouteLeave(() => session.status !== 'authenticated' || (!saving.value && !props.objectiveBusy));
function activate() { if (!active) { active = true; emit('enter'); discover(); } }
onMounted(activate);
onActivated(activate);
onDeactivated(() => { active = false; requestedResults = ''; generation++; clearMeritEditor(); });
onBeforeUnmount(() => { active = false; generation++; clearMeritEditor(); results.value = null; merit.value = null; });
</script>

<style scoped>
@media (max-width: 519px) {
  .tabs.objective-tabs > .tab {
    min-width: 0;
    padding-inline: var(--ui-admin-tab-padding-x);
  }
}
.publication-panel { min-width: 0; }
.publication-stats { display: flex; justify-content: space-around; gap: var(--ui-list-gap); }
.publication-stat { display: flex; flex-direction: column; align-items: center; text-align: center; min-width: 0; }
.publication-stat strong { font-size: var(--ui-type-page); color: var(--ui-blue-700); }
.publication-stat span { color: var(--ui-text-muted); font-size: var(--ui-type-meta); }
.publication-filter-row { display: flex; align-items: center; gap: var(--ui-inline-gap); min-width: 0; }
.publication-filter-row > .field-label { flex: none; }

.publication-group { border: var(--ui-card-border); border-radius: var(--ui-card-radius); background: var(--ui-card-bg); box-shadow: var(--ui-card-shadow); }
.publication-group-head { width: 100%; display: flex; align-items: center; gap: var(--ui-inline-gap); padding: var(--ui-list-padding-y) var(--ui-list-padding-x); cursor: pointer; text-align: left; }
.publication-group-label { flex: 1; min-width: 0; overflow-wrap: anywhere; font-weight: 700; }
.publication-group-head > .chip, .publication-group-head > .muted { flex: none; }
.publication-group-head > .chip-sky { max-width: 40%; white-space: normal; overflow-wrap: anywhere; text-wrap: balance; }
@media (max-width: 519px) {
  .publication-group-head { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; }
  .publication-group-head > .chip-sky { grid-area: 2 / 1 / 3 / -1; justify-self: start; max-width: 100%; }
}
.publication-group-body { padding: 0 var(--ui-inline-gap) var(--ui-list-padding-y); }
.publication-group-body :deep(.result-member > strong) { text-wrap: balance; }
.merit-group-head > button { margin-left: auto; }
.merit-group-facts { font-size: var(--ui-type-meta); }
.merit-group-over { color: var(--ui-chip-orange-text); }
.table-wrap { min-width: 0; overflow: hidden; border: var(--ui-result-label-border); border-radius: var(--ui-field-radius); background: var(--ui-result-label-bg); }
.data-table { width: 100%; table-layout: fixed; border-collapse: collapse; text-align: left; font-size: var(--ui-type-meta); line-height: var(--ui-leading-body); }
.data-table th, .data-table td { padding: var(--ui-list-padding-y) var(--ui-list-padding-x); vertical-align: top; overflow-wrap: anywhere; }
.data-table th { color: var(--ui-blue-900); background: var(--ui-chip-blue-bg); }
.data-table td { border-top: 1px solid var(--ui-line-blue); }
</style>
