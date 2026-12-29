<template>
  <div class="page stack scoring-directory">
    <WorkspaceHero :page-name="copy.scoring.title" :person-name="displayName" :identity-name="roleLine" :organization-name="orgName" @switch="goWorkRole" />
    <AuthorizedManagementTabs v-slot="{ hasPrimaryTabs }" sub-app="scoring" :business-label="copy.scoring.title"
      :business-available="businessAvailable" :blocked="objectiveBusy || publicationBusy">
    <ScoringPublication :secondary="hasPrimaryTabs" :activity-id="activity?.id || ''" :objective-busy="objectiveBusy"
      :directory-loading="loading" :directory-error="loadNotice" :scoring-available="scoringAvailable"
      :pending="businessAvailable === null" @enter="enterDirectory" @reload="load" @availability="businessAvailable = $event" @busy="publicationBusy = $event">
    <template #activity>
      <section class="card stack">
        <ScoringActivitySelect contained :activities="activities" :value="activity?.id || ''" :disabled="loading || publicationBusy" @change="changeActivity" />
        <span v-if="activity?.description" class="muted break-all">{{ activity.description }}</span>
      </section>
    </template>
    <template #objective="{ takeInitial, unavailable, changed }">
      <ObjectiveScoring :activity-id="activity?.id" :take-initial="takeInitial"
        @busy="objectiveBusy = $event" @unavailable="unavailable" @changed="changed" />
    </template>
    <template #scoring>
    <div v-if="!loadNotice && !targetNotice && (!loading || targets.length)" class="scoring-stats">
      <div v-for="stat in stats" :key="stat.label" class="card scoring-stat">
        <span class="stat-value" :class="stat.tone">{{ stat.value }}</span><span class="stat-label">{{ stat.label }}</span>
      </div>
    </div>
    <section v-if="!loadNotice" class="card stack targets-card">
      <div class="info-head"><span class="section-title">{{ activity?.targetKind === 'object' ? extension.targets : home.scoreTarget }}</span>
      </div>
      <p v-if="targetNotice || activityNotice" class="notice-line">{{ targetNotice || activityNotice }}</p>
      <div v-else-if="loading && !targets.length" class="empty-state"><AppLoading :text="home.loadingTargets" /></div>
      <div v-else-if="!targets.length" class="empty-state">{{ home.noVisibleTargets }}</div>
      <div v-for="group in groups" :key="group.identity" class="stack target-group">
        <span v-if="group.identity" class="chip target-group-label">{{ group.identity }}</span>
        <div v-for="target in group.targets" :key="target.id" class="list-row target-card" role="button"
          :tabindex="canOpenScore(target) ? 0 : -1" :aria-disabled="!canOpenScore(target)" @click="openScore(target)"
          @keydown.enter.prevent="openScore(target)" @keydown.space.prevent="openScore(target)">
          <div class="target-main"><span class="target-name break-all">{{ target.name }}</span>
            <span class="target-tags">
              <span class="chip" :class="isScored(target) ? 'chip-green' : 'chip-orange'">{{ isScored(target) ? copy.scoring.scoreStatusScored : copy.scoring.scoreStatusPending }}</span>
            </span>
          </div>
          <span v-if="target.targetKind !== 'object' && target.historicalAssignmentUnavailable" class="chip chip-orange">{{ scoreCopy.historicalAssignmentUnavailable }}</span>
          <AssignmentTags v-else-if="target.targetKind !== 'object'" :class="{ 'assignment-chip': target.needsAssignmentDisambiguation && target.assignmentId }" :assignment="assignmentFor(target)" />
        </div>
      </div>
    </section>
    </template>
    </ScoringPublication>
    </AuthorizedManagementTabs>
    <div class="page-footer"><span class="footer-name">{{ copy.common.appName }}</span><span class="footer-org">{{ copy.common.organizationName }}</span></div>
  </div>
</template>

<script setup>
import AssignmentTags from '@/components/AssignmentTags.vue';
import { assignmentFor } from '@/runtime/scoringAssignment.js';
import { scoringActivityLocation } from '@/runtime/scoringNavigation.js';
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
import { onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import ScoringPublication from '@/components/ScoringPublication.vue';
import ObjectiveScoring from '@/components/ObjectiveScoring.vue';
import ScoringActivitySelect from '@/components/ScoringActivitySelect.vue';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import AuthorizedManagementTabs from '@/components/AuthorizedManagementTabs.vue';
import copy from '@/locales/zh-CN/index.js';
import homeCopy from '@/locales/zh-CN/shared/home.js';
import feedback from '@/locales/zh-CN/shared/requestFeedback.js';
import scoreCopy from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { formatAbsoluteDate } from '@/runtime/dateTime.js';
import { showToast } from '@/runtime/notify.js';
import { completeMessageReceipt } from '@/runtime/messageReceipt.js';
import { roleLabelOf, session } from '@/runtime/session.js';

defineOptions({ name: 'ScoringTasksView' });
const home = homeCopy.text;
const router = useRouter();
const route = useRoute();
const targets = ref([]);
const activity = ref(null);
const activities = ref([]);
const publicationBusy = ref(false);
const objectiveBusy = ref(false);
const activityNotice = ref('');
const targetNotice = ref('');
const loading = ref(true);
const loadNotice = ref('');
const canScore = ref(false);
const businessAvailable = ref(null);
const scoringAvailable = computed(() => Boolean(targets.value.length || loadNotice.value || activityNotice.value || activities.value.length > 1));
let generation = 0;
let active = false;
let loadedScope = '';
const scope = () => [session.user?.id, session.context?.organizationId, session.context?.contextId].join('|');
const displayName = computed(() => session.context?.name || session.user?.name || '');
const orgName = computed(() => session.context?.organizationName || '');
const roleLine = computed(() => session.context?.assignmentLabel || session.context?.identityName || roleLabelOf(session.context));
const isScored = target => target.scoreStatus ? target.scoreStatus === 'scored' : target.isScored === true;
const canOpenScore = target => Boolean(target.id && !loading.value && !loadNotice.value && (isScored(target) || canScore.value));
const stats = computed(() => {
  const scored = targets.value.filter(isScored).length;
  return [{ label: activity.value?.targetKind === 'object' ? extension.objectTotal : home.totalTargets, value: targets.value.length }, { label: home.completed, value: scored, tone: 'stat-completed' },
    { label: home.pendingScore, value: targets.value.length - scored, tone: 'stat-pending' }];
});
const groups = computed(() => {
  const result = new Map();
  for (const target of targets.value) {
    const assignment = target.historicalAssignmentUnavailable ? {} : assignmentFor(target);
    const identity = target.targetKind === 'object' ? target.groupName || ''
      : assignment.identityCategoryName || assignment.identityCategory || assignment.identity || home.unclassified;
    if (!result.has(identity)) result.set(identity, []);
    result.get(identity).push(target);
  }
  return Array.from(result, ([identity, items]) => ({ identity, targets: items }));
});
function goWorkRole() { router.push({ name: 'workRole' }); }
function changeActivity(id) {
  if (loading.value || publicationBusy.value || !activities.value.some(row => row.id === id)) return;
  router.replace(scoringActivityLocation(route, id));
}
function selectActivity(id) {
  const list = activities.value;
  const selected = id ? list.find(row => row.id === id) : list.find(row => row.isCurrent) || list[0];
  if (activity.value?.id !== selected?.id) targets.value = [];
  activity.value = selected || null;
}
async function load(submittedTarget = '') {
  const request = ++generation;
  const expected = scope();
  const requestedId = String(route.query.activityId || '');
  const current = () => active && request === generation && expected === scope();
  loading.value = true;
  canScore.value = false;
  targetNotice.value = '';
  activityNotice.value = '';
  selectActivity(requestedId);
  try {
    const info = requireSuccess(await callApi('listAccessibleScoreActivities', {}));
    if (!current()) return;
    if (!Array.isArray(info.list)) throw new Error();
    activities.value = info.list;
    selectActivity(requestedId);
    if (!activity.value) { targets.value = []; loadNotice.value = requestedId ? extension.activityUnavailable : ''; return; }
    const result = await callApi('getRateTargets', { activityId: activity.value.id }).catch(error => {
      if (error.statusCode === 403) return { status: 'forbidden' };
      throw error;
    });
    if (!current()) return;
    if (['missing_rule', 'invalid_scorer', 'invalid_role', 'forbidden', 'no_permission'].includes(result.status)) {
      if (result.status === 'forbidden' || result.status === 'no_permission') targetNotice.value = home.scoreTargetsDenied;
      if (result.status === 'invalid_role') targetNotice.value = feedback.roleUnavailable;
      if (result.status === 'invalid_scorer') targetNotice.value = home.scorerUnavailable;
      targets.value = []; loadNotice.value = ''; return;
    }
    if (['activity_paused', 'activity_not_started', 'activity_ended'].includes(result.status)) {
      activityNotice.value = ({ activity_paused: home.activityPaused, activity_not_started: home.activityNotStarted, activity_ended: home.activityEnded })[result.status];
      targets.value = []; loadNotice.value = ''; return;
    }
    requireSuccess(result);
    if (!Array.isArray(result.targets)) throw new Error();
    if (activity.value?.id && result.currentActivity?.id && activity.value.id !== result.currentActivity.id) throw new Error();
    if (!activity.value && result.currentActivity) throw new Error();
    targets.value = result.targets;
    const today = formatAbsoluteDate(new Date());
    activityNotice.value = activity.value?.isPaused ? home.activityPaused
      : result.activityStatus === 'activity_ended' || (activity.value?.endDate && today > activity.value.endDate)
        ? home.activityEndedReadOnly : '';
    canScore.value = result.canScore ?? !activityNotice.value;
    loadNotice.value = '';
  } catch (error) {
    if (current()) { targets.value = []; loadNotice.value = errorText(error, copy.scoring.loadFailed); }
  } finally {
    if (current()) {
      loading.value = false;
      if (submittedTarget && !targets.value.some(row => String(row.id) === submittedTarget && isScored(row))) {
        showToast(copy.scoring.submitDone);
      }
    }
  }
}
function openScore(target) {
  if (!canOpenScore(target)) return;
  router.push({ name: 'scoringFill', params: { id: target.id }, ...scoringActivityLocation(route, activity.value.id) });
}
function enterDirectory() {
  active = true;
  if (loadedScope !== scope()) {
    businessAvailable.value = null;
    activities.value = []; activity.value = null; targets.value = []; loadedScope = scope();
  }
  const submittedTarget = window.history.state?.submittedScoreTarget;
  if (submittedTarget) window.history.replaceState({ ...window.history.state, submittedScoreTarget: null }, '');
  load(submittedTarget);
}
onBeforeRouteUpdate((to, from) => to.query.activityId === from.query.activityId || (!objectiveBusy.value && !publicationBusy.value));
watch([() => route.name, () => route.query.activityId], ([name], [from]) => {
  if (active && name === 'scoringTasks' && from === name) load();
});
watch([loading, businessAvailable], () => {
  if (!active || loading.value || !businessAvailable.value || route.name !== 'scoringTasks' || route.query.tab === 'results'
    || !activity.value || route.query.activityId !== activity.value.id || !targets.value.length || !canScore.value) return;
  completeMessageReceipt(route);
}, { flush: 'post' });
onDeactivated(() => { active = false; generation++; loading.value = true; });
onBeforeUnmount(() => { active = false; generation++; targets.value = []; activity.value = null; });
</script>

<style scoped>
.scoring-directory { max-width: var(--ui-score-page-width); }
.activity-name { font-size: var(--ui-type-value); font-weight: 700; line-height: var(--ui-leading-heading); }
.scoring-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ui-list-gap); }
.scoring-stat { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; min-width: 0; padding: var(--ui-list-padding-y) var(--ui-list-padding-x); }
.stat-value { font-size: var(--ui-type-page); font-weight: 800; line-height: var(--ui-leading-heading); }
.stat-label { color: var(--ui-text-muted); font-size: var(--ui-type-meta); }
.stat-completed { color: var(--ui-chip-orange-text); background: var(--ui-stat-completed-bg); background-clip: text; -webkit-text-fill-color: transparent; }
.stat-pending { color: var(--ui-blue-700); }
.target-group-label, .assignment-chip { align-self: flex-start; justify-self: start; }
.target-group-label { max-width: 100%; white-space: normal; overflow-wrap: anywhere; text-wrap: balance; background: var(--ui-target-group-bg); border: var(--ui-target-group-border); color: var(--ui-target-group-text); }
.target-card { display: flex; flex-direction: column; align-items: stretch; gap: var(--ui-label-gap); cursor: pointer; }
.target-card[aria-disabled="true"] { cursor: default; }
.target-main { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ui-list-gap); }
.target-name { min-width: 0; font-size: var(--ui-type-value); font-weight: 700; text-wrap: balance; }
.target-tags { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ui-inline-gap); min-width: 0; }
</style>
