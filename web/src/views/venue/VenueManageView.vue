<template>
  <div :class="embedded ? 'stack' : 'page stack'">
    <WorkspaceHero v-if="!embedded" :tone="session.context?.role === 'admin' ? 'admin' : 'blue'" :page-name="ui.copy_9ba3b8c8a9 + ' · ' + ui.copy_02719d6557" :person-name="displayName" :identity-name="roleLine" :organization-name="orgName" @switch="goWorkRole" />
    <section v-if="permissionLoading || permissionNotice || !visibleTabs.length" class="card stack">
      <p v-if="permissionLoading" class="muted"><AppLoading :text="copy.common.loading" /></p>
      <template v-else-if="permissionNotice"><p role="alert">{{ permissionNotice }}</p><button type="button" class="btn btn-secondary" @click="loadPermissions">{{ copy.common.retry }}</button></template>
      <p v-else class="muted">{{ ui.copy_0de5656de5 }}</p>
    </section>
    <nav v-if="visibleTabs.length > 1" class="tabs venue-admin-tabs workspace-secondary-tabs">
      <button v-for="tab in visibleTabs" :key="tab.key" type="button" class="tab" :class="{ 'tab-active': activeTab === tab.key }" :aria-pressed="activeTab === tab.key" :disabled="allBusy || permissionLoading || !!permissionNotice" @click="switchTab(tab.key)">{{ tab.label }}</button>
    </nav>
    <section v-if="allowed && activeTab === 'venue'" class="card stack">
      <div class="panel-head">
        <div class="stack-tight">
          <span class="section-title">{{ ui.copy_efffdc0050 }}</span>
          <p v-if="canMaintainVenue" class="muted">{{ ui.copy_257b230e01 }}</p>
        </div>
        <button type="button" v-if="can('venue.resources', 'venue.resources.create')" class="btn btn-primary venue-add" :disabled="blocked" @click="edit()">{{ ui.copy_a78ce83cab }}</button>
      </div>
      <p v-if="loadNotice" role="alert" class="notice-line">{{ loadNotice }}</p>
      <button v-if="loadNotice" type="button" class="btn-quiet" :disabled="loading || busy" @click="load">{{ copy.common.retry }}</button>
      <p v-if="actionNotice && !editing" role="alert" class="notice-line">{{ actionNotice }}</p>
      <div v-if="loading && !venues.length" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!loading && !loadNotice && !venues.length && !additionalVenues.length" class="empty-state">{{ ui.copy_5e9f82c1cf }}</div>
      <div v-if="additionalVenues.length" class="list">
        <article v-for="venue in additionalVenues" :key="venue.id" class="list-row">
          <strong class="list-row-main">{{ venue.name }}</strong>
          <div class="row row-wrap">
            <button v-if="venue.configuration && canConfigureRules" class="btn-quiet" :disabled="blocked" @click="rulesVenue = venue">{{ ui.copy_f10a13b6e1 }}</button>
            <button v-if="venue.schedule" class="btn-quiet" :disabled="blocked" @click="scheduleVenue = venue">{{ ui.copy_391b522838 }}</button>
            <button v-if="venue.schedule && can('venue.bookings', 'venue.bookings.createApproved')" class="btn-quiet btn-quiet-primary" :disabled="blocked" @click="scheduleVenue = venue">{{ authorizationCopy.actions.createApproved }}</button>
          </div>
        </article>
      </div>
      <div class="list">
        <div v-for="venue in venues" :key="venue.id" class="list-row venue-resource">
          <div class="list-row-main stack-tight">
            <span class="list-row-title break-all">{{ venue.name }}</span>
            <span v-if="venue.location" class="muted break-all">{{ venue.location }}</span>
            <span v-if="venue.description" class="muted break-all">{{ venue.description }}</span>
          </div>
          <div class="row row-wrap">
            <button v-if="canConfigureRules" type="button" class="btn-quiet" :disabled="blocked" @click="rulesVenue = venue">{{ ui.copy_f10a13b6e1 }}</button>
            <button type="button" class="btn-quiet" :disabled="blocked" @click="scheduleVenue = venue">{{ ui.copy_391b522838 }}</button>
            <button v-if="can('venue.bookings', 'venue.bookings.createApproved')" type="button" class="btn-quiet btn-quiet-primary" :disabled="blocked" @click="scheduleVenue = venue">{{ authorizationCopy.actions.createApproved }}</button>
            <button type="button" class="btn-quiet" :disabled="blocked" v-if="can('venue.resources', 'venue.resources.update')" @click="edit(venue)">{{ ui.copy_e040ae3016 }}</button>
            <button type="button" class="btn-quiet btn-quiet-danger" :disabled="blocked" v-if="can('venue.resources.delete', 'venue.resources.delete')" @click="remove(venue)">{{ ui.copy_acc985cabc }}</button>
          </div>
        </div>
      </div>
    </section>
    <VenueAdminBookings v-if="activeTab === 'bookings' && tabAllowed('bookings')" :key="scope()" :state="bookingState" :can-approve="can('venue.approvals', 'venue.bookings.approve')" :can-delete="can('venue.bookings_delete', 'venue.bookings.delete')" :disabled="permissionLoading || !!permissionNotice" @busy="childBusy = $event" @editing="bookingEditing = $event" />
    <VenuePurposesPanel v-if="activeTab === 'purposes' && tabAllowed('purposes')" :key="scope()" :state="purposeState" :disabled="permissionLoading || !!permissionNotice" @busy="childBusy = $event" />
    <VenuePendingView v-if="activeTab === 'pending' && tabAllowed('pending') && !permissionLoading && !permissionNotice" :key="scope()" embedded :embedded-access="profile.authorizationAccess" @busy="childBusy = $event" @editing="bookingEditing = $event" />
    <footer v-if="!embedded" class="page-footer"><div class="footer-name">{{ copy.common.appName }}</div><div class="footer-org">{{ copy.common.organizationName }}</div></footer>
  </div>
  <GlassDialog v-if="editing" :title="form.id ? ui.copy_1ba7eec34e : ui.copy_a78ce83cab" :busy="busy" @close="closeEditor">
    <label class="field"><span class="field-label">{{ ui.copy_70ae057f15 }}</span><input v-model="form.name" class="field-input" :placeholder="ui.copy_8ed5dab532" :disabled="blocked" /></label>
    <label class="field"><span class="field-label">{{ ui.copy_b9966da09b }}</span><input v-model="form.location" class="field-input" :placeholder="ui.copy_2cae5f609b" :disabled="blocked" /></label>
    <label class="field"><span class="field-label">{{ ui.copy_25e1199dc3 }}</span><textarea v-model="form.description" class="field-input" rows="3" :placeholder="ui.copy_8516d4b714" :disabled="blocked" /></label>
    <p v-if="actionNotice" role="alert" class="notice-line">{{ actionNotice }}</p>
    <p v-if="loadNotice" role="alert" class="notice-line">{{ loadNotice }}</p>
    <button v-if="loadNotice" type="button" class="btn-quiet" :disabled="loading || busy" @click="load">{{ copy.common.retry }}</button>
    <template #footer><div class="venue-editor-actions"><button type="button" class="btn btn-secondary" :disabled="busy" @click="closeEditor">{{ ui.copy_06dbb49961 }}</button><button type="button" class="btn btn-primary" :disabled="blocked" @click="save">{{ ui.copy_c701dd2fcc }}</button></div></template>
  </GlassDialog>
  <GlassDialog v-if="switchGuard" compact :title="ui.copy_40859eeee7" @close="switchGuard = false"><p>{{ ui.copy_2406186d54 }}</p></GlassDialog>
  <VenueScheduleDialog v-if="scheduleVenue" :key="scope()" :venue="scheduleVenue" admin-mode :can-book="can('venue.bookings', 'venue.bookings.createApproved')" @close="scheduleVenue = null" @busy="childBusy = $event" @editing="bookingEditing = $event" />
  <VenueRulesDialog v-if="rulesVenue" :key="scope()" :venue="rulesVenue" :can-approve="hasAny(['venue.approvals'])" @close="rulesVenue = null" @busy="childBusy = $event" @editing="bookingEditing = $event" />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter, useRoute } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import GlassDialog from '@/components/GlassDialog.vue';
import VenuePurposesPanel from '@/components/VenuePurposesPanel.vue';
import VenueAdminBookings from '@/components/VenueAdminBookings.vue';
import VenueScheduleDialog from '@/components/VenueScheduleDialog.vue';
import VenueRulesDialog from '@/components/VenueRulesDialog.vue';
import VenuePendingView from './VenuePendingView.vue';
import { provideAdminCapabilities, hasAdminCapability } from '@/runtime/adminCapabilities.js';
import { readCurrentAuthorizationAccess } from '@/runtime/authorizationAccess.js';
import { managementTabAllowed } from '@/shared/authorizationAccessView.js';
import copy from '@/locales/zh-CN/index.js';
import ui from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueManage/venueManage.js';
import authorizationCopy from '@/locales/zh-CN/shared/authorization.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { confirmAction, showToast } from '@/runtime/notify.js';
import { roleLabelOf, session } from '@/runtime/session.js';
const router = useRouter();
const route = useRoute();
defineProps({ embedded: Boolean });
const emit = defineEmits(['busy']);
const venues = ref([]), loading = ref(false), loadNotice = ref(''), actionNotice = ref('');
const configurationVenues = ref([]);
const scheduleVenues = ref([]);
const additionalVenues = computed(() => {
  const known = new Set(venues.value.map(venue => venue.id));
  const extra = new Map();
  for (const { id, name } of configurationVenues.value) {
    if (!known.has(id)) extra.set(id, { id, name, configuration: true });
  }
  for (const { id, name } of scheduleVenues.value) {
    if (!known.has(id)) extra.set(id, { ...extra.get(id), id, name, schedule: true });
  }
  return [...extra.values()];
});
const permissionLoading = ref(true), permissionNotice = ref(''), profile = ref(null);
provideAdminCapabilities(profile);
const editing = ref(false), busy = ref(false), switchGuard = ref(false), savedAwaitingRead = ref(false);
const form = reactive({ id: '', name: '', location: '', description: '' });
const purposeState = reactive({ id: '', text: '', awaitingRead: false });
const bookingState = reactive({ from: '', to: '', status: '', venueId: '', initialized: false });
const activeTab = ref(route.query.copyKind === 'venue.purposes' ? 'purposes' : 'venue'), childBusy = ref(false), bookingEditing = ref(false);
const scheduleVenue = ref(null), rulesVenue = ref(null);
const allBusy = computed(() => busy.value || childBusy.value);
const hasAny = keys => profile.value?.adminLevel === 'super_admin' || keys.some(key => profile.value?.permissions?.[key] === true);
const can = (legacy, capability) => hasAdminCapability(profile.value, legacy, capability);
const tabAllowed = key => visibleTabs.value.some(tab => tab.key === key);
const visibleTabs = computed(() => [
  { key: 'venue', label: ui.copy_ceffdfcdd7, permissions: ['venue.resources', 'venue.approvals', 'venue.approvals.delete'] },
  { key: 'bookings', label: ui.copy_20ba89a1cc, permissions: ['venue.bookings', 'venue.approvals', 'venue.bookings_delete'] },
  { key: 'pending', label: ui.copy_e7f0a24301, permissions: ['venue.approvals'] },
  { key: 'purposes', label: ui.bookingPurposesTab, permissions: ['venue.purposes'] }
].filter(tab => profile.value?.authorizationAccess?.mode === 'enforced'
  ? managementTabAllowed(profile.value.authorizationAccess, tab.key)
  : hasAny(['pending', 'bookings'].includes(tab.key) ? tab.permissions : tab.permissions.concat(tab.permissions.map(key => key + '.delete')))));
const allowed = computed(() => tabAllowed('venue'));
const canMaintainVenue = computed(() => can('venue.resources', 'venue.resources.update')
  && can('venue.resources', 'venue.openRules.update') && can('venue.approvals', 'venue.approvals.update'));
const canConfigureRules = computed(() => profile.value?.authorizationAccess?.mode !== 'enforced' ||
  ['venue.openRules', 'venue.activityRules', 'venue.approvals', 'venue.bookingRules', 'venue.bookingWindows']
    .some(resource => ['read', 'create', 'update', 'delete'].some(action => can('', resource + '.' + action))));
const blocked = computed(() => busy.value || loading.value || permissionLoading.value || !!permissionNotice.value || !!loadNotice.value || savedAwaitingRead.value || !allowed.value);
const displayName = computed(() => session.context?.name || session.user?.name || '');
const orgName = computed(() => session.context?.organizationName || '');
const roleLine = computed(() => session.context?.assignmentLabel || session.context?.identityName || roleLabelOf(session.context));
const scope = () => [session.context?.organizationId, session.context?.contextId].join('|');
let disposed = false, generation = 0, permissionGeneration = 0;
function goWorkRole() {
  if (allBusy.value) return;
  if (editing.value || bookingEditing.value || purposeState.id || purposeState.text) { switchGuard.value = true; return; }
  router.push({ name: 'workRole' });
}
function switchTab(key) {
  if (allBusy.value || permissionLoading.value || permissionNotice.value || !visibleTabs.value.some(tab => tab.key === key)) return;
  activeTab.value = key;
  if (key === 'venue') load();
}
function edit(row = {}) {
  if (blocked.value || !can('venue.resources', 'venue.resources.' + (row.id ? 'update' : 'create'))) return;
  Object.assign(form, { id: row.id || '', name: row.name || '', location: row.location || '', description: row.description || '' });
  actionNotice.value = ''; editing.value = true;
}
function closeEditor() { if (!busy.value) editing.value = false; }
async function load() {
  if (!allowed.value || permissionNotice.value || permissionLoading.value) return false;
  const request = ++generation, expected = scope();
  const current = () => !disposed && request === generation && expected === scope();
  loading.value = true;
  try {
    const includeSchedule = profile.value.authorizationAccess?.mode === 'enforced'
      && can('venue.bookings', 'venue.bookings.createApproved');
    const [result, schedule] = await Promise.all([
      callApi('listVenues', {}).then(requireSuccess),
      includeSchedule ? callApi('listVenuesForBooking', {}).then(requireSuccess) : { venues: [] }
    ]);
    if (!current()) return false;
    if (!Array.isArray(result.venues) || !Array.isArray(schedule.venues)) throw new Error();
    venues.value = result.venues;
    configurationVenues.value = result.configurationVenues || [];
    scheduleVenues.value = schedule.venues.map(({ id, name }) => ({ id, name }));
    loadNotice.value = '';
    if (savedAwaitingRead.value) { savedAwaitingRead.value = false; editing.value = false; }
    return true;
  } catch (error) { if (current()) loadNotice.value = errorText(error, ui.copy_e52119b17e); return false; }
  finally { if (current()) loading.value = false; }
}
async function loadPermissions() {
  const request = ++permissionGeneration, expected = scope();
  const current = () => !disposed && request === permissionGeneration && expected === scope();
  permissionLoading.value = true; permissionNotice.value = '';
  try {
    const access = await readCurrentAuthorizationAccess();
    if (!current() || !access) return;
    if (access.mode !== 'enforced' && session.context?.role !== 'admin') throw new Error(copy.errors.permissionDenied);
    const result = access.mode === 'enforced' ? { authorizationAccess: access }
      : requireSuccess(await callApi('getMyAdminPermissions', {}));
    if (!current()) return;
    if (result.organizationId && result.organizationId !== session.context?.organizationId) throw new Error(copy.errors.permissionDenied);
    profile.value = result;
    if (!visibleTabs.value.some(tab => tab.key === activeTab.value)) activeTab.value = visibleTabs.value[0]?.key || '';
  } catch (error) { if (current()) permissionNotice.value = errorText(error, copy.errors.permissionDenied); }
  finally { if (current()) permissionLoading.value = false; }
  if (current() && !permissionNotice.value && allowed.value) {
    await load();
    if (current() && /^venue\./.test(String(route.query.copyKind || '')) && route.query.venueId) {
      rulesVenue.value = [...configurationVenues.value, ...venues.value].find(venue => venue.id === route.query.venueId) || null;
    }
  }
}
async function save() {
  if (blocked.value || !can('venue.resources', 'venue.resources.' + (form.id ? 'update' : 'create'))) return;
  if (!form.name.trim()) { actionNotice.value = ui.copy_4514e50856; return; }
  const expected = scope(), expectedGeneration = permissionGeneration;
  const current = () => !disposed && !document.hidden && expectedGeneration === permissionGeneration && expected === scope();
  const payload = { ...form, name: form.name.trim() };
  busy.value = true; actionNotice.value = '';
  try {
    requireSuccess(await callApi('saveVenue', payload));
    if (!current()) return;
    savedAwaitingRead.value = true;
    await load();
    if (current() && loadNotice.value) showToast(ui.venueSaved);
  } catch (error) { if (current()) actionNotice.value = errorText(error, ui.copy_215e3c57da); }
  finally { if (current()) busy.value = false; }
}
async function remove(row) {
  if (blocked.value || !can('venue.resources.delete', 'venue.resources.delete')) return;
  const target = { id: row.id, name: row.name }, expected = scope(), expectedGeneration = permissionGeneration;
  const current = () => !disposed && !document.hidden && expectedGeneration === permissionGeneration && expected === scope();
  busy.value = true; actionNotice.value = '';
  try {
    const confirmed = await confirmAction({ title: ui.copy_7f31eec657, body: target.name + '\n' + ui.copy_8ec6962e84, danger: true, confirmText: copy.common.confirm, cancelText: copy.common.cancel });
    if (!confirmed || !current() || !can('venue.resources.delete', 'venue.resources.delete')) return;
    requireSuccess(await callApi('deleteVenue', { id: target.id }));
    if (!current()) return;
    await load();
    if (current() && loadNotice.value) showToast(ui.copy_5398fec054);
  } catch (error) { if (current()) actionNotice.value = errorText(error, ui.copy_076bb5d383); }
  finally { if (current()) busy.value = false; }
}
function resetAccess() {
  generation++; permissionGeneration++; venues.value = []; configurationVenues.value = []; scheduleVenues.value = []; profile.value = null; editing.value = false; loadNotice.value = ''; actionNotice.value = ''; savedAwaitingRead.value = false;
  activeTab.value = 'venue'; childBusy.value = false; bookingEditing.value = false; busy.value = false; switchGuard.value = false;
  scheduleVenue.value = null;
  rulesVenue.value = null;
  Object.assign(purposeState, { id: '', text: '', awaitingRead: false });
  Object.assign(bookingState, { from: '', to: '', status: '', venueId: '', initialized: false });
}
function visibility() { resetAccess(); if (!document.hidden) loadPermissions(); }
watch(scope, () => {
  resetAccess();
  if (!document.hidden) loadPermissions();
}, { immediate: true });
watch(() => allBusy.value || editing.value || bookingEditing.value, value => emit('busy', value), { flush: 'sync' });
onMounted(() => document.addEventListener('visibilitychange', visibility));
onBeforeUnmount(() => { disposed = true; generation++; permissionGeneration++; document.removeEventListener('visibilitychange', visibility); emit('busy', false); });
onBeforeRouteLeave(() => session.status !== 'authenticated' || !allBusy.value);
onBeforeRouteUpdate(() => session.status !== 'authenticated' || !allBusy.value);
</script>

<style scoped>
.venue-resource { flex-direction: column; align-items: stretch; }
.panel-head > .stack-tight { flex: 1; min-width: 0; }
.venue-add { flex: none; width: auto; white-space: nowrap; }
.venue-editor-actions { display: grid; width: 100%; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-inline-gap); }
</style>
