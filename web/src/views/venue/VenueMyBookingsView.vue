<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.venue.title"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <VenueNav active="myBookings" :blocked="busy" @enter="load">

    <section ref="bookingPanel" class="card stack">
      <MetricBoard v-if="bookingBoard" :model="bookingBoard" />
      <div v-else class="panel-head">
        <span class="section-title">{{ venueCopy.copy_decce2c059 }}</span>
      </div>
      <InsightBoard v-if="bookingBoard" :title="insightCopy.venue.title" :model="insights" @change="insightSelection = $event" />

      <p v-if="loadNotice" class="notice-line" role="alert">{{ loadNotice }}</p>
      <button v-if="loadNotice" type="button" class="btn btn-secondary" @click="load">{{ copy.common.retry }}</button>

      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!loadNotice && !bookings.length" class="empty-state">{{ copy.venue.emptyBookings }}</div>
      <div v-else class="list">
        <div v-for="booking in bookings" :key="booking.id" class="list-row booking-card" role="button" tabindex="0" :aria-label="booking.title || booking.venueName" @click="detail = booking" @keydown.enter.self="detail = booking" @keydown.space.self.prevent="detail = booking">
          <div class="list-row-main stack-tight">
            <span class="panel-head">
              <span class="list-row-title break-all">{{ booking.title || copy.venue.createTitle }}</span>
              <span class="chip" :class="statusTone(booking)">{{ statusLabel(booking) }}</span>
            </span>
            <span class="muted">{{ booking.venueName }} · {{ timeRange(booking) }}</span>
            <span v-if="booking.description" class="muted break-all">{{ booking.description }}</span>
            <span v-if="booking.approvalComment" class="muted break-all"><strong class="comment-label">{{ venueCopy.copy_3b3b392755 }}</strong>{{ booking.approvalComment }}</span>
          </div>
          <div v-if="canCancel(booking) || canEnd(booking)" class="list-row-actions booking-actions">
            <button
              v-if="canCancel(booking)"
              type="button"
              class="btn-quiet btn-quiet-danger"
              :disabled="busy || loading || !!loadNotice"
              @click.stop="cancelBooking(booking)"
            >
              {{ copy.venue.cancelAction }}
            </button>
            <button v-if="canEnd(booking)" type="button" class="btn-quiet" :disabled="busy || loading || !!loadNotice" @click.stop="endBooking(booking)">
              {{ copy.venue.endAction }}
            </button>
          </div>
        </div>
      </div>
    </section>
    </VenueNav>
    <footer class="page-footer"><div class="footer-name">{{ copy.common.appName }}</div><div class="footer-org">{{ copy.common.organizationName }}</div></footer>
    <GlassDialog v-if="detail" :title="copy.venue.detailTitle" @close="detail = null"><VenueBookingDetail :booking="detail" :label-of="statusLabel" /></GlassDialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import VenueNav from '@/components/VenueNav.vue';
import MetricBoard from '@/components/MetricBoard.vue';
import InsightBoard from '@/components/InsightBoard.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import GlassDialog from '@/components/GlassDialog.vue';
import VenueBookingDetail from '@/components/VenueBookingDetail.vue';
import copy from '@/locales/zh-CN/index.js';
import venueCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import mineCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/myVenueBookings/myVenueBookings.js';
import detailCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/utils/venueBookingDetail.js';
import boardCopy from '@/locales/zh-CN/shared/workflowBoard.js';
import insightCopy from '@/locales/zh-CN/shared/workspaceInsights.js';
import { bookingInsightSource, buildVenueBoard, venueStatusLabels } from '@/shared/workflowBoard.js';
import { buildInsights } from '@/shared/workspaceInsights.js';
import { completeMessageReceipt } from '@/runtime/messageReceipt.js';
import { callApi, createLocalError, errorText, requireSuccess } from '@/runtime/api.js';
import { formatAbsoluteDate, formatTimeRange } from '@/runtime/dateTime.js';
import { useVenueStatuses, venueStatus } from '@/runtime/venuePresentation.js';
import { confirmAction, showToast } from '@/runtime/notify.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const router = useRouter();
const route = useRoute();
let openedBookingId = '';
const bookings = ref([]);
const bookingPanel = ref(null);
const { statusOf } = useVenueStatuses(() => bookingPanel.value ? bookings.value : []);
const statusLabels = venueStatusLabels(detailCopy);
const detail = ref(null);
const busy = ref(false);
let generation = 0;
const loading = ref(true);
const loadNotice = ref('');
const bookingBoard = computed(() => loading.value || loadNotice.value ? null
  : buildVenueBoard(bookings.value, boardCopy.venue, statusLabels, displayStatus));
const insightSelection = ref(null);
const insights = computed(() => !bookingBoard.value || !insightSelection.value ? null
  : buildInsights(bookingInsightSource(bookings.value, insightCopy, formatAbsoluteDate, statusLabels, displayStatus),
    insightSelection.value, insightCopy));
watch(insights, model => {
  if (model && Object.keys(insightSelection.value).some(key => model.selection[key] !== insightSelection.value[key])) {
    insightSelection.value = model.selection;
  }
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

function displayStatus(booking) {
  return booking.status ? statusOf(booking) : '';
}

function statusLabel(booking) {
  return statusLabels[displayStatus(booking)] || statusLabels.other;
}

function statusTone(booking) {
  const status = displayStatus(booking);
  if (status === 'rejected' || status === 'cancelled') return 'chip-orange';
  if (status === 'inUse') return 'chip-green';
  if (status === 'completed') return 'chip-sky';
  return 'chip-blue';
}

function timeRange(booking) {
  return formatTimeRange(booking.timeStart, booking.timeEnd, { startReviewStatus: booking.timeStartReviewStatus, endReviewStatus: booking.timeEndReviewStatus });
}

function canCancel(booking, status = displayStatus(booking)) {
  return booking.canCancel !== false && (status === 'pending' || status === 'approved');
}

function canEnd(booking, status = displayStatus(booking)) {
  return booking.canEnd !== false && status === 'inUse';
}

function actionAvailable(booking, action) {
  if (busy.value || loading.value || loadNotice.value || document.hidden) return false;
  const status = venueStatus(booking);
  const cancel = action === 'cancel';
  if (bookings.value.includes(booking) && (cancel ? canCancel(booking, status) : canEnd(booking, status))) return true;
  if (!cancel) showToast(mineCopy.endUnavailable);
  else showToast(canEnd(booking, status) ? mineCopy.cancelInUse : mineCopy.cancelUnavailable);
  return false;
}

function goWorkRole() {
  router.push({ name: 'workRole' });
}

async function load() {
  const request = ++generation;
  loading.value = true;
  loadNotice.value = '';
  try {
    const result = requireSuccess(await callApi('listMyVenueBookings', {}), mineCopy.copy_e52119b17e);
    if (request !== generation) return;
    if (!Array.isArray(result.bookings) || result.bookings.some(item => !item?.id)) {
      throw createLocalError(mineCopy.copy_e52119b17e);
    }
    bookings.value = result.bookings;
    if (!bookings.value.length) insightSelection.value = null;
    const bookingId = String(route.query.bookingId || '');
    if (bookingId && openedBookingId !== bookingId) {
      const booking = bookings.value.find(item => String(item.id) === bookingId);
      if (!booking) { showToast(mineCopy.bookingNotFound); return; }
      detail.value = booking;
      openedBookingId = bookingId;
    }
    await nextTick();
    if (request === generation) await completeMessageReceipt(route);
  } catch (error) {
    if (request !== generation) return;
    bookings.value = [];
    insightSelection.value = null;
    detail.value = null;
    loadNotice.value = errorText(error, mineCopy.copy_e52119b17e);
  } finally {
    if (request === generation) loading.value = false;
  }
}

async function cancelBooking(booking) {
  if (!actionAvailable(booking, 'cancel')) return;
  const context = session.context?.contextId;
  const request = generation;
  const confirmed = await confirmAction({
    title: copy.venue.cancelAction,
    body: copy.venue.cancelConfirm,
    confirmText: copy.venue.cancelAction,
    cancelText: venueCopy.keepBooking,
    danger: true
  });
  if (!confirmed || request !== generation || context !== session.context?.contextId || !actionAvailable(booking, 'cancel')) return;
  busy.value = true;
  try {
    requireSuccess(await callApi('cancelVenueBooking', { id: booking.id }));
    if (context !== session.context?.contextId) return;
    await load();
  } catch (error) {
    if (context === session.context?.contextId) loadNotice.value = errorText(error, copy.venue.cancelFailed);
  } finally { busy.value = false; }
}

async function endBooking(booking) {
  if (!actionAvailable(booking, 'end')) return;
  const context = session.context?.contextId;
  const request = generation;
  const confirmed = await confirmAction({
    title: copy.venue.endConfirmTitle,
    body: copy.venue.endConfirmContent,
    confirmText: copy.venue.endAction,
    cancelText: copy.common.cancel
  });
  if (!confirmed || request !== generation || context !== session.context?.contextId || !actionAvailable(booking, 'end')) return;
  busy.value = true;
  try {
    requireSuccess(await callApi('endVenueBooking', { id: booking.id }));
    if (context !== session.context?.contextId) return;
    await load();
    if (context === session.context?.contextId && loadNotice.value) showToast(copy.venue.endSuccess);
  } catch (error) {
    if (context === session.context?.contextId) loadNotice.value = errorText(error, mineCopy.operationFailed);
  } finally { busy.value = false; }
}

watch(() => route.query.bookingId, () => { openedBookingId = ''; bookings.value = []; insightSelection.value = null; detail.value = null; load(); });
watch(() => session.context?.contextId, () => { generation++; openedBookingId = ''; bookings.value = []; insightSelection.value = null; detail.value = null; });
onBeforeUnmount(() => { generation++; });
</script>

<style scoped>
.booking-card { flex-direction: column; align-items: stretch; }
.comment-label { margin-inline-end: var(--ui-label-gap); }
.booking-actions { justify-content: flex-end; }
</style>
