<template>
  <div class="stack" :class="{ page: !embedded }">
    <WorkspaceHero
      v-if="!embedded"
      :page-name="copy.venue.title"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <VenueNav v-slot="{ canViewHistory }" active="pending" :pending-count="loaded && !loadNotice ? items.length : undefined" :embedded="embedded" :embedded-access="embeddedAccess" :blocked="submitting || !!target" @enter="load">

    <section class="card stack">
      <div class="panel-head">
        <div class="stack-tight">
          <span class="section-title">{{ copy.venue.pendingTitle }}</span>
        </div>
        <button v-if="canViewHistory" type="button" class="btn-quiet" @click="router.push({ name: 'venueHistory' })">{{ copy.venue.historyTitle }}</button>
      </div>
      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>
      <button v-if="loadNotice" type="button" class="btn btn-secondary" :disabled="loading" @click="load">{{ native.retryPending }}</button>
      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!items.length && !loadNotice" class="empty-state">{{ venueCopy.copy_a14c4e583b }}</div>
      <div v-else class="list">
        <div v-for="item in items" :key="item.bookingId || item.id" class="list-row" tabindex="0" @click="openDetail(item)" @keydown.enter.self="openDetail(item)">
          <div class="list-row-main stack-tight">
            <span class="list-row-title break-all">{{ item.title || item.venueName }}</span>
            <span class="row row-wrap">
              <span class="chip chip-blue">{{ copy.venue.statusPending }}</span>
              <span v-if="item.venueName" class="chip chip-sky">{{ item.venueName }}</span>
            </span>
            <span v-if="item.userName" class="soft">
              {{ native.copy_ce30bda5a2 }} <PersonLink :name="item.userName" :assignment-id="item.creatorAssignmentId" :hr-id="item.userHrId || item.userId" />
            </span>
            <span v-if="item.creatorSubmissionText" class="muted break-all">{{ item.creatorSubmissionText }}</span>
            <span class="muted">{{ timeRange(item) }}</span>
          </div>
          <div class="list-row-actions" @click.stop @keydown.stop>
            <button type="button" class="btn-quiet" @click="openDetail(item)">
              {{ copy.venue.detailTitle }}
            </button>
            <template v-if="item.canProcessInCurrentContext === true && !loadNotice && loaded">
              <button type="button" class="btn-quiet" @click="openDetail(item, 'approve')">{{ native.copy_1bb7eb3e1a }}</button>
              <button type="button" class="btn-quiet btn-quiet-danger" @click="openDetail(item, 'reject')">{{ native.copy_0c90eb0204 }}</button>
            </template>
            <button v-else-if="item.canProcessInCurrentContext !== true" type="button" class="btn-quiet" @click="goWorkRole">{{ native.switchWorkContext }}</button>
          </div>
        </div>
      </div>
    </section>
    </VenueNav>
    <footer v-if="!embedded" class="page-footer"><div class="footer-name">{{ copy.common.appName }}</div><div class="footer-org">{{ copy.common.organizationName }}</div></footer>
    <GlassDialog v-if="target" :title="target.title || native.copy_48283f4043" :busy="submitting" @close="closeDetail">
      <VenueFlowTimeline :progress="progress" />
      <div class="stack-tight"><span class="soft">{{ native.copy_bbbebc1abf }}</span><span>{{ target.venueName }} {{ target.venueLocation }}</span></div>
      <div class="stack-tight"><span class="soft">{{ native.copy_ce30bda5a2 }}</span><PersonLink :name="target.userName" :assignment-id="target.creatorAssignmentId" :hr-id="target.userHrId || target.userId" /></div>
      <div v-if="target.creatorAssignmentLabel" class="stack-tight"><span class="soft">{{ native.applicantAssignment }}</span><span>{{ target.creatorAssignmentLabel }}</span></div>
      <div class="stack-tight"><span class="soft">{{ native.copy_4202a27ca6 }}</span><span>{{ timeRange(target) }}</span></div>
      <div v-if="target.description" class="stack-tight"><span class="soft">{{ native.copy_c5d9511809 }}</span><span class="break-all">{{ target.description }}</span></div>
      <p v-if="target.canProcessInCurrentContext !== true" class="notice-line">{{ native.requiredContextGeneric }}</p>
      <template v-if="action">
        <div v-if="canDesignate" class="field">
          <span class="field-label">{{ native.copy_3fc6899daa }}</span>
          <ReadonlyPersonTable v-if="selected.length" :people="selectedRows" />
          <button type="button" class="btn btn-secondary" :disabled="submitting || candidatesLoading || needsReview" @click="openPicker">{{ native.copy_6986f4a5fd }}</button>
        </div>
        <label class="field"><span class="field-label">{{ native.copy_bddb855314 }}</span>
          <textarea v-model="comment" class="field-input" rows="3" :disabled="submitting" :placeholder="action === 'approve' ? native.copy_bef4bbef62 : native.copy_a93266a8d4" />
        </label>
      </template>
      <p v-if="actionError" ref="actionFeedback" role="alert" class="notice-line">{{ actionError }}</p>
      <template v-if="action" #footer>
        <button type="button" class="btn btn-secondary" :disabled="submitting" @click="closeDetail">{{ native.copy_06dbb49961 }}</button>
        <button type="button" class="btn" :class="action === 'approve' ? 'btn-primary' : 'btn-danger'" :disabled="submitting || candidatesLoading || needsReview" @click="submitApproval">{{ action === 'approve' ? native.copy_49ef170f0b : native.copy_cd42af3f87 }}</button>
      </template>
    </GlassDialog>
    <PersonnelPicker v-if="pickerVisible" :title="native.copy_1f13a570b9" :options="candidates" :value="selected" @cancel="pickerVisible = false" @confirm="confirmSelection" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import GlassDialog from '@/components/GlassDialog.vue';
import PersonnelPicker from '@/components/PersonnelPicker.vue';
import ReadonlyPersonTable from '@/components/ReadonlyPersonTable.vue';
import VenueFlowTimeline from '@/components/VenueFlowTimeline.vue';
import VenueNav from '@/components/VenueNav.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import venueCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import native from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { venueWriteNeedsReview } from '@/runtime/venueBookingAccess.js';
import { completeMessageReceipt } from '@/runtime/messageReceipt.js';
import { showToast } from '@/runtime/notify.js';
import { formatListTime, formatTimeRange } from '@/runtime/dateTime.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const props = defineProps({ embedded: Boolean, embeddedAccess: Object });
const emit = defineEmits(['busy', 'editing']);
const router = useRouter();
const route = useRoute();
const items = ref([]);
const loading = ref(true);
const loadNotice = ref('');
const loaded = ref(false);
const target = ref(null);
const action = ref('');
const comment = ref('');
const actionError = ref('');
const actionFeedback = ref(null);
const needsReview = ref(false);
const submitting = ref(false);
const candidatesLoading = ref(false);
const pickerVisible = ref(false);
const candidates = ref([]);
const selected = ref([]);
const selectedRows = computed(() => selected.value.map(person => ({ ...person, positions: [{
  label: person.assignmentLabel || '', identityCategory: person.identity || '', department: person.department || '', workGroup: person.workGroup || ''
}] })));
let generation = 0;
let polling;
let disposed = false;
watch(submitting, value => emit('busy', value), { flush: 'sync' });
watch(target, value => emit('editing', Boolean(value)), { flush: 'sync' });
watch(actionError, () => actionFeedback.value?.scrollIntoView({ block: 'nearest' }), { flush: 'post' });
const progress = computed(() => target.value ? {
  totalSteps: target.value.approvalTotalSteps, currentStep: target.value.approvalCurrentStep,
  flowId: target.value.currentFlowId, flowSteps: target.value.flowSteps, snapshots: target.value.snapshots
} : null);
const canDesignate = computed(() => {
  const flow = target.value?.flowSummary?.find(item => item.flowId === target.value.currentFlowId);
  return action.value === 'approve' && Boolean(flow?.allowDesignateNext) && Number(flow.stepIndex) + 1 < Number(flow.totalSteps);
});

const displayName = computed(() => {
  const context = session.context || {};
  return context.name || (session.user && session.user.name) || '';
});
const orgName = computed(() => (session.context && session.context.organizationName) || '');
const roleLine = computed(() => {
  const context = session.context;
  if (!context) return '';
  return context.assignmentLabel || context.identityName || roleLabelOf(context);
});

function timeRange(item) {
  return formatTimeRange(item.timeStart, item.timeEnd, { startReviewStatus: item.timeStartReviewStatus, endReviewStatus: item.timeEndReviewStatus });
}

function goWorkRole() {
  router.push({ name: 'workRole' });
}

function openDetail(item, requestedAction = '') {
  if (requestedAction && (loading.value || loadNotice.value || !loaded.value)) return;
  if (requestedAction && item.canProcessInCurrentContext !== true) return;
  target.value = item;
  action.value = requestedAction;
  comment.value = '';
  actionError.value = '';
  needsReview.value = false;
  selected.value = [];
}
function closeDetail() {
  if (submitting.value) return;
  target.value = null;
  pickerVisible.value = false;
  if (needsReview.value) load();
}
function confirmSelection(items) { selected.value = items; pickerVisible.value = false; }
async function openPicker() {
  if (!canDesignate.value || submitting.value || candidatesLoading.value || needsReview.value) return;
  const current = target.value;
  const context = session.context?.contextId;
  candidatesLoading.value = true;
  actionError.value = '';
  try {
    const result = requireSuccess(await callApi('listVenueApproverCandidates', { bookingId: current.id, flowId: current.currentFlowId }));
    if (disposed || target.value !== current || context !== session.context?.contextId) return;
    candidates.value = (result.candidates || []).flatMap(person => (person.assignments?.length ? person.assignments : [person.assignment || person]).map(assignment => ({
      assignmentId: assignment.assignmentId || person.assignmentId,
      name: person.name, assignmentLabel: assignment.assignmentLabel || person.assignmentLabel,
      departmentId: assignment.departmentId, workGroupId: assignment.workGroupId,
      department: assignment.departmentName || assignment.department,
      identity: assignment.identityCategoryName || assignment.identityName,
      workGroup: assignment.workGroupName || assignment.workGroup
    }))).filter(item => item.assignmentId);
    pickerVisible.value = true;
  } catch (error) { if (!disposed && target.value === current && context === session.context?.contextId) actionError.value = errorText(error); }
  finally { candidatesLoading.value = false; }
}
async function submitApproval() {
  const current = target.value;
  if (submitting.value || candidatesLoading.value || needsReview.value || loading.value || loadNotice.value || !loaded.value || !action.value || current?.canProcessInCurrentContext !== true) return;
  const request = generation;
  const context = session.context?.contextId;
  const flow = Boolean(current.approvalFlowId) && current.approvalCurrentStep !== null
    && current.approvalCurrentStep !== undefined && Number.isInteger(Number(current.approvalCurrentStep)) && Number(current.approvalCurrentStep) >= 0;
  const endpoint = (action.value === 'approve' ? 'approveVenueBooking' : 'rejectVenueBooking') + (flow ? 'Step' : '');
  submitting.value = true;
  actionError.value = '';
  try {
    requireSuccess(await callApi(endpoint, { id: current.id, comment: comment.value,
      flowId: current.currentFlowId, nextApproverAssignmentIds: canDesignate.value ? selected.value.map(item => item.assignmentId) : [] }));
    if (request !== generation || context !== session.context?.contextId) return;
    const approved = action.value === 'approve';
    target.value = null;
    await load();
    if (disposed || context !== session.context?.contextId) return;
    if (approved && flow) showToast(native.stepApproved);
    else if (loadNotice.value) showToast(approved ? native.approvalPassed : native.approvalRejected);
  } catch (error) {
    if (request !== generation || context !== session.context?.contextId) return;
    needsReview.value = venueWriteNeedsReview(error);
    actionError.value = errorText(error);
  }
  finally { submitting.value = false; }
}

async function load() {
  const request = ++generation;
  const context = session.context?.contextId;
  loading.value = true;
  loadNotice.value = '';
  try {
    const result = requireSuccess(await callApi('listPendingVenueApprovals', {}), native.copy_e52119b17e);
    if (request !== generation || context !== session.context?.contextId) return;
    items.value = Array.isArray(result.pending) ? result.pending : [];
    loaded.value = true;
    await completeMessageReceipt(route);
  } catch (error) {
    if (request !== generation || context !== session.context?.contextId) return;
    loadNotice.value = errorText(error, native.copy_e52119b17e);
  } finally {
    if (request === generation) loading.value = false;
  }
}

watch(() => session.context?.contextId, () => { generation++; loaded.value = false; target.value = null; pickerVisible.value = false; items.value = []; if (props.embedded) load(); });
function updatePolling() {
  window.clearInterval(polling);
  if (!document.hidden) polling = window.setInterval(() => { if (!target.value && !loading.value) load(); }, 30000);
}
onMounted(() => { if (props.embedded) load(); updatePolling(); document.addEventListener('visibilitychange', updatePolling); });
onBeforeUnmount(() => { disposed = true; generation++; target.value = null; pickerVisible.value = false; candidates.value = []; selected.value = []; items.value = []; window.clearInterval(polling); document.removeEventListener('visibilitychange', updatePolling); emit('busy', false); emit('editing', false); });
</script>

<style scoped>
.notice-line[role="alert"] { overflow-wrap: anywhere; text-wrap: balance; }
</style>
