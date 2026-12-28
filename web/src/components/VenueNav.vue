<template>
  <slot v-if="embedded" :can-view-history="historyAllowed(embeddedAccess)" />
  <AuthorizedManagementTabs v-else v-slot="{ hasPrimaryTabs, access }" sub-app="venue" :business-label="copy.venue.title" :blocked="blocked"
    :business-available="current => entries(current).length > 0" @access="checkRelated">
    <WorkflowTabs :active="active === 'history' && approvalAvailable(access) ? 'pending' : active" :secondary="hasPrimaryTabs"
      :entries="entries(access)" :blocked="blocked" @enter="$emit('enter', access)">
      <slot :can-view-history="historyAllowed(access)" :can-book="allowed(access, 'venue.bookings.create')" :can-view-schedule="allowed(access, 'venue.schedule.read')" />
    </WorkflowTabs>
  </AuthorizedManagementTabs>
</template>

<script setup>
import { ref, onBeforeUnmount } from 'vue';
import { callApi } from '@/runtime/api.js';
import AuthorizedManagementTabs from './AuthorizedManagementTabs.vue';
import WorkflowTabs from './WorkflowTabs.vue';
import copy from '@/locales/zh-CN/index.js';
import venueCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import { hasCapability } from '@/shared/authorizationAccessView.js';
import { canSubmitVenueBooking } from '@/runtime/venueBookingAccess.js';
import { session } from '@/runtime/session.js';

const props = defineProps({ active: String, blocked: Boolean, embedded: Boolean, embeddedAccess: Object, pendingCount: Number });
defineEmits(['enter']);
const related = ref(false);
let request = 0;
onBeforeUnmount(() => { request++; });
function multipleRoles() {
  return session.workContexts.some(item => item.contextId && item.contextId !== session.context?.contextId);
}
async function checkRelated(access) {
  const current = ++request;
  const context = session.context;
  related.value = false;
  if (!access || props.active === 'pending' || !multipleRoles() || allowed(access, 'venue.bookings.approve')) return;
  try {
    const result = await callApi('listPendingVenueApprovals', {});
    if (current !== request || context !== session.context || document.hidden) return;
    related.value = result.status !== 'success' || !Array.isArray(result.pending) || result.pending.length > 0;
  } catch (_) {
    if (current === request && context === session.context && !document.hidden) related.value = true;
  }
}
function approvalAvailable(access) {
  if (allowed(access, 'venue.bookings.approve')) return true;
  return props.active === 'pending' ? multipleRoles() && props.pendingCount !== 0 : related.value;
}

function allowed(access, key) {
  return session.identityModel !== 'unified' || hasCapability(access, key, false);
}
function historyAllowed(access) {
  return allowed(access, 'venue.bookings.read') && allowed(access, 'venue.approvalHistory.read');
}
function entries(access) {
  const canApprove = session.context?.role === 'admin' || session.context?.assignmentId;
  const history = historyAllowed(access);
  const approval = approvalAvailable(access);
  const pending = canApprove && (history || (props.active !== 'history' && approval));
  return [
    { key: 'browse', label: venueCopy.copy_3ecbe06312, route: 'venueBookings', visible: allowed(access, 'venue.resources.read') },
    { key: 'myBookings', label: copy.venue.mineTitle, route: 'venueMyBookings', visible: canSubmitVenueBooking(session.context) && allowed(access, 'venue.bookings.read') },
    { key: approval ? 'pending' : 'history', label: approval ? copy.venue.pendingTitle : copy.venue.historyTitle, route: approval ? 'venuePending' : 'venueHistory', visible: pending }
  ].filter(entry => entry.visible);
}
</script>
