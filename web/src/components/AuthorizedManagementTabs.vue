<template>
  <div class="stack">
    <div v-if="showTabs" class="tabs workspace-primary-tabs" role="tablist" :aria-label="businessLabel">
      <button class="tab" :class="{ 'tab-active': mode === 'business' }" role="tab" :aria-selected="mode === 'business'" :disabled="busy || blocked" @click="selectMode('business')">{{ businessLabel }}</button>
      <button class="tab" :class="{ 'tab-active': mode === 'management' }" role="tab" :aria-selected="mode === 'management'" :disabled="busy || blocked" @click="selectMode('management')">{{ managementLabel }}</button>
    </div>
    <div v-if="failed" class="row row-wrap" role="status"><span class="muted">{{ copy.managementUnavailable }}</span><button class="btn-quiet" :disabled="loading" @click="refresh">{{ copy.retry }}</button></div>
    <div v-if="subApp === 'venue' && showManagement && !showTabs" class="section-control-card"><h2 class="section-title">{{ managementLabel }}</h2></div>
    <component :is="subApp === 'venue' ? VenueManagement : AdminConsole" v-if="showManagement" embedded :sub-app="subApp"
      role="region" :aria-label="managementLabel" @busy="busy = $event" />
    <slot v-else-if="canUseBusiness" :has-primary-tabs="showTabs" :access="access" />
    <AppLoading v-else-if="loading" />
    <div v-else-if="!failed" class="card row row-wrap" role="status"><span class="muted">{{ messages.errors.permissionDenied }}</span><button type="button" class="btn-quiet" @click="refresh">{{ copy.retry }}</button></div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, shallowRef, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import messages from '@/locales/zh-CN/index.js';
import AppLoading from './AppLoading.vue';
import copy from '@/locales/zh-CN/shared/authorization.js';
import portalCopy from '@/locales/zh-CN/shared/portal.js';
import { readCurrentAuthorizationAccess } from '@/runtime/authorizationAccess.js';
import { session } from '@/runtime/session.js';
import { adminTabs } from '@/runtime/adminNavigation.js';
import { domainAccess } from '@/shared/authorizationEntryView.js';
import { useRoute } from 'vue-router';

const AdminConsole = defineAsyncComponent({ loader: () => import('@/views/admin/AdminConsoleView.vue'), loadingComponent: AppLoading, delay: 0 });
const VenueManagement = defineAsyncComponent({ loader: () => import('@/views/venue/VenueManageView.vue'), loadingComponent: AppLoading, delay: 0 });
const props = defineProps({ subApp: { type: String, required: true }, businessLabel: { type: String, required: true }, blocked: Boolean,
  businessAvailable: { type: [Boolean, Function], default: true } });
const emit = defineEmits(['access']);
const route = useRoute();
const access = shallowRef(null), loading = ref(true), failed = ref(false), mode = ref('business'), busy = ref(false);
const permissions = computed(() => domainAccess(access.value, props.subApp));
const available = computed(() => permissions.value.management &&
  (props.subApp !== 'hr' || adminTabs('hr', { authorizationAccess: access.value }).length > 0));
const canUseBusiness = computed(() => session.identityModel !== 'unified' || permissions.value.business);
const business = computed(() => canUseBusiness.value &&
  (typeof props.businessAvailable === 'function' ? props.businessAvailable(access.value) : props.businessAvailable));
const showManagement = computed(() => available.value && (business.value === false || mode.value === 'management'));
const showTabs = computed(() => available.value && (business.value === true || (business.value === null && showManagement.value)));
const managementLabel = computed(() => props.subApp === 'venue' && session.identityModel === 'unified' ? portalCopy.cards.venueManage : copy.businessManagement);
let generation = 0, active = false, pageActive = false;
const scope = () => [session.context?.organizationId, session.context?.contextId, props.subApp].join('|');

function selectMode(next) {
  mode.value = next;
  window.history.replaceState({ ...window.history.state, workspaceArea: { scope: scope(), mode: next } }, '');
}

async function refresh() {
  if (!active || document.hidden) return;
  const request = ++generation, expected = scope();
  loading.value = true;
  failed.value = false;
  try {
    const result = await readCurrentAuthorizationAccess();
    if (!active || document.hidden || request !== generation || expected !== scope()) return;
    access.value = result;
    emit('access', result);
    if (!available.value || !canUseBusiness.value) mode.value = 'business';
    else {
      const retained = window.history.state?.workspaceArea;
      if (retained?.scope === expected) mode.value = retained.mode;
      else if (route.query.area === 'management') mode.value = 'management';
    }
  } catch (_) {
    if (active && request === generation && expected === scope()) failed.value = true;
  } finally {
    if (active && request === generation && expected === scope()) loading.value = false;
  }
}
function activate() { if (!pageActive || document.hidden || active) return; active = true; refresh(); }
function deactivate() { active = false; generation++; }
function visibility() { if (document.hidden) deactivate(); else activate(); }
watch(scope, () => { access.value = null; busy.value = false; mode.value = 'business'; generation++; if (active) refresh(); });
onMounted(() => { pageActive = true; document.addEventListener('visibilitychange', visibility); activate(); });
onActivated(() => { pageActive = true; activate(); });
onDeactivated(() => { pageActive = false; deactivate(); });
onBeforeUnmount(() => { pageActive = false; deactivate(); document.removeEventListener('visibilitychange', visibility); });
</script>
