<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.venue.title"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <VenueNav active="history" @enter="load">

    <section ref="historyPanel" class="card stack">
      <div class="panel-head">
        <div class="stack-tight">
          <span class="section-title">{{ copy.venue.historyTitle }}</span>
          <span class="panel-note">{{ historyCopy.copy_0804df041f }}</span>
        </div>
      </div>
      <p v-if="loadNotice" class="notice-line" role="alert">{{ loadNotice }}</p>
      <button v-if="loadNotice" type="button" class="btn btn-secondary" @click="load">{{ copy.common.retry }}</button>
      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!loadNotice && !items.length" class="empty-state">{{ historyCopy.copy_86accadcca }}</div>
      <div v-else-if="items.length" class="list">
        <div v-for="item in items" :key="item.id" class="list-row" role="button" tabindex="0" :aria-label="item.title || item.venueName" @click="openDetail(item)" @keydown.enter.self="openDetail(item)" @keydown.space.self.prevent="openDetail(item)">
          <div class="list-row-main stack-tight">
            <span class="list-row-title break-all">{{ item.title || item.venueName }}</span>
            <span class="row row-wrap">
              <span v-if="item.venueName" class="chip chip-sky">{{ item.venueName }}</span>
              <span class="chip chip-blue">{{ venueStatusLabel(item) }}</span>
              <span v-if="item.applicantName || item.submitterName" class="chip chip-sky">
                {{ bookingCopy.copy_ce30bda5a2 }} <PersonLink :name="item.applicantName || item.submitterName" :assignment-id="item.applicantAssignmentId" />
              </span>
            </span>
            <span class="muted">{{ timeRange(item) }}</span>
          </div>
        </div>
      </div>
    </section>
    </VenueNav>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import VenueNav from '@/components/VenueNav.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import historyCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory.js';
import bookingCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/components/venueBookingDetail/venueBookingDetail.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { formatTimeRange } from '@/runtime/dateTime.js';
import { roleLabelOf, session } from '@/runtime/session.js';
import { useVenueStatuses } from '@/runtime/venuePresentation.js';

const router = useRouter();
const items = ref([]);
const historyPanel = ref(null);
const { labelOf: venueStatusLabel } = useVenueStatuses(() => historyPanel.value ? items.value : []);
const loading = ref(true);
const loadNotice = ref('');
let generation = 0;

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

function openDetail(item) {
  router.push({ name: 'venueHistoryDetail', params: { id: item.id } });
}

async function load() {
  const request = ++generation;
  loading.value = true;
  loadNotice.value = '';
  try {
    const result = requireSuccess(await callApi('listVenueApprovalHistory', {}), historyCopy.copy_e52119b17e);
    if (request !== generation) return;
    if (!Array.isArray(result.history) || result.history.some(item => !item?.id)) {
      loadNotice.value = historyCopy.copy_e52119b17e;
      return;
    }
    items.value = result.history;
  } catch (error) {
    if (request !== generation) return;
    loadNotice.value = errorText(error, historyCopy.copy_e52119b17e);
  } finally {
    if (request === generation) loading.value = false;
  }
}

watch(() => session.context?.contextId, () => { generation++; items.value = []; });
onBeforeUnmount(() => { generation++; });
</script>
