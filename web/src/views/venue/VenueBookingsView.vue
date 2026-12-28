<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="session.identityModel === 'unified' ? portalCopy.cards.venue : copy.venue.title"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <VenueNav v-slot="{ canBook, canViewSchedule }" active="browse" :blocked="!!bookingVenue" @enter="enterBrowse">

    <section class="card stack">
      <div class="panel-head">
        <span class="section-title">{{ venueCopy.copy_b210c95498 }}</span>
      </div>
      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>
      <button v-if="loadNotice" type="button" class="btn btn-secondary" @click="load">{{ copy.common.retry }}</button>
      <div v-if="!canSubmitBooking" class="notice-line"><p>{{ venueCopy.noActiveAssignmentNotice }}</p><button type="button" class="btn-quiet" @click="goWorkRole">{{ venueCopy.switchWorkContext }}</button></div>
      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!venues.length && !loadNotice" class="empty-state">{{ venueCopy.copy_a60fcec226 }}</div>
      <div v-else class="list">
        <div v-for="venue in venues" :key="venue.id" class="list-row venue-card">
          <div class="list-row-main stack-tight">
            <span class="list-row-title break-all">{{ venue.name }}</span>
            <span v-if="venue.location" class="muted break-all">{{ venue.location }}</span>
            <div class="row row-wrap"><span class="chip" :class="venue.approvalType === 'direct' ? 'chip-green' : 'chip-blue'">{{ venue.approvalType === 'direct' ? venueCopy.copy_4f15bb9939 : venueCopy.copy_761b97e0d4 }}</span><span v-for="(label, index) in bookingWindowLabels(venue.bookingWindow)" :key="index" class="chip" :class="index ? 'chip-orange' : 'chip-sky'">{{ label }}</span></div>
          </div>
          <div class="list-row-actions">
            <button v-if="canViewSchedule" type="button" class="btn-quiet" @click="scheduleVenue = venue">{{ venueCopy.copy_391b522838 }}</button>
            <button v-if="canBook" type="button" class="btn-quiet btn-quiet-primary" :disabled="loading || !!loadNotice || !canSubmitBooking" @click="goCreate(venue)">
              {{ venueCopy.copy_183fdf9907 }}
            </button>
          </div>
        </div>
      </div>
    </section>
    <VenueScheduleDialog v-if="scheduleVenue && canViewSchedule" :venue="scheduleVenue" :can-book="canBook && canSubmitBooking" @close="scheduleVenue = null" @book="bookFromSchedule" />
    <VenueBookingDialog v-if="bookingVenue && canBook" :venue="bookingVenue" :initial-date="bookingSelection.date" :initial-time="bookingSelection.time" @close="closeBooking" @saved="bookingSaved" />
    </VenueNav>
    <footer class="page-footer"><div class="footer-name">{{ copy.common.appName }}</div><div class="footer-org">{{ copy.common.organizationName }}</div></footer>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import VenueBookingDialog from '@/components/VenueBookingDialog.vue';
import VenueScheduleDialog from '@/components/VenueScheduleDialog.vue';
import VenueNav from '@/components/VenueNav.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import portalCopy from '@/locales/zh-CN/shared/portal.js';
import copy from '@/locales/zh-CN/index.js';
import venueCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { roleLabelOf, session } from '@/runtime/session.js';
import { hasCapability } from '@/shared/authorizationAccessView.js';
import { canSubmitVenueBooking } from '@/runtime/venueBookingAccess.js';
import { bookingWindowLabels } from '@/runtime/venueTime.js';

const router = useRouter();
const route = useRoute();
const bookingVenue = ref(null);
const scheduleVenue = ref(null);
const bookingSelection = ref({});
let generation = 0;
const venues = ref([]);
const loading = ref(true);
const loadNotice = ref('');
const canSubmitBooking = computed(() => canSubmitVenueBooking(session.context));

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

function goWorkRole() {
  router.push({ name: 'workRole' });
}

function goCreate(venue) {
  if (!canSubmitBooking.value || loading.value || loadNotice.value) return;
  bookingSelection.value = {};
  bookingVenue.value = venue;
}
function bookFromSchedule(selection) {
  if (!canSubmitBooking.value || loading.value || loadNotice.value) return;
  bookingSelection.value = selection;
  bookingVenue.value = scheduleVenue.value;
  scheduleVenue.value = null;
}
function closeBooking() {
  bookingVenue.value = null;
  if (route.name === 'venueBookingCreate') router.replace({ name: 'venueBookings' });
}
async function bookingSaved() {
  closeBooking();
  try { requireSuccess(await callApi('listMyVenueBookings', {})); await load(); }
  catch (error) { loadNotice.value = errorText(error); }
}

async function load() {
  const request = ++generation;
  const context = session.context?.contextId;
  loading.value = true;
  loadNotice.value = '';
  try {
    const result = requireSuccess(await callApi('listVenuesForBooking', {}), venueCopy.venueListLoadFailed);
    if (request !== generation || context !== session.context?.contextId) return;
    venues.value = Array.isArray(result.venues) ? result.venues : [];
  } catch (error) {
    if (request !== generation || context !== session.context?.contextId) return;
    loadNotice.value = errorText(error, venueCopy.venueListLoadFailed);
  } finally {
    if (request === generation) loading.value = false;
  }
}

async function enterBrowse(access) {
  const context = session.context;
  await load();
  if (context !== session.context) return;
  if (route.name === 'venueBookingCreate' && canSubmitBooking.value && (session.identityModel !== 'unified' || hasCapability(access, 'venue.bookings.create', false))) bookingVenue.value = venues.value.find(venue => String(venue.id) === String(route.query.venueId)) || null;
}
watch(() => session.context?.contextId, () => { generation++; bookingVenue.value = null; scheduleVenue.value = null; venues.value = []; });
onBeforeUnmount(() => { generation++; });
</script>

<style scoped>
@media (max-width: 519px) {
  .venue-card { flex-direction: column; align-items: stretch; }
  .venue-card > .list-row-actions { justify-content: flex-end; }
}
</style>
