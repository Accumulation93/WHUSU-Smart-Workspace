<template>
  <div class="page stack">
    <WorkspaceHero :tone="session.context?.role === 'admin' ? 'admin' : 'blue'" :page-name="copy.workRole.title" :person-name="session.context?.name || session.user?.name || ''" :identity-name="session.context?.assignmentLabel || session.context?.identityName || roleLabelOf(session.context)" :organization-name="session.context?.organizationName || ''" @switch="organizationPanel?.scrollIntoView({ block: 'start' })" />
    <section ref="organizationPanel" class="card stack organization-panel">
      <div class="card-title">{{ copy.workRole.organizationLabel }}</div>
      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>
      <AppLoading v-if="loading" :text="copy.common.loading" />
      <button v-if="!loading && !loaded" type="button" class="btn btn-secondary" @click="ensureLoaded">{{ copy.common.retry }}</button>
      <label v-if="organizations.length > 4" class="field">
        <span class="field-label">{{ copy.common.search }}</span>
        <input
          v-model="keyword"
          class="field-input"
          type="search"
          :disabled="applying"
          :placeholder="copy.workRole.searchPlaceholder"
        />
      </label>
      <div v-if="loaded && !organizations.length" class="empty-state">{{ copy.workRole.noSelectableOrg }}</div>
      <div v-else-if="loaded && !filteredOrganizations.length" class="empty-state" role="status">{{ copy.workRole.noMatchingOrg }}</div>
      <div v-else-if="organizations.length" class="row row-wrap">
        <button
          v-for="organization in filteredOrganizations"
          :key="organization.id"
          type="button"
          class="btn-quiet organization-option"
          :disabled="applying"
          :aria-pressed="organization.id === draftOrganizationId"
          @click="draftOrganizationId = organization.id"
        >
          <span>{{ organization.name }}</span>
          <span v-if="organization.id === currentOrganizationId" class="soft">· {{ copy.workRole.currentBadge }}</span>
        </button>
      </div>
    </section>

    <section v-if="selectedVisible" class="card stack">
      <div class="card-title">{{ copy.workRole.assignmentTitle }}</div>
      <div v-if="loaded && !assignments.length && !admins.length" class="empty-state">{{ copy.workRole.emptyAssignment }}</div>
      <div v-else class="list">
        <button
          v-for="item in assignments"
          :key="item.contextId"
          type="button"
          class="role-row"
          :class="{ 'role-row-current': item.isCurrent }"
          :disabled="applying"
          @click="apply(item)"
        >
          <span class="grow stack-tight">
            <span class="list-row-title">{{ item.accountType === 'super_admin' ? portalCopy.workContext.superAdmin : item.label }}</span>
            <span class="soft">{{ item.organizationName }}</span>
            <span v-if="session.identityModel === 'unified' && item.accountType === 'user'" class="soft">{{ portalCopy.workContext.user }}</span>
          </span>
          <span v-if="item.isCurrent" class="chip chip-blue">{{ copy.workRole.currentBadge }}</span>
          <span v-else class="chip chip-sky">{{ copy.workRole.apply }}</span>
        </button>
      </div>
      <p class="soft">{{ copy.workRole.selectOrgHint }}</p>
    </section>

    <section v-if="selectedVisible && admins.length" class="card stack">
      <div class="card-title">{{ copy.workRole.adminTitle }}</div>
      <div class="list">
        <button
          v-for="item in admins"
          :key="item.contextId"
          type="button"
          class="role-row"
          :class="{ 'role-row-current': item.isCurrent }"
          :disabled="applying"
          @click="apply(item)"
        >
          <span class="grow stack-tight">
            <span class="list-row-title">{{ item.label }}</span>
            <span class="soft">{{ item.organizationName }}</span>
          </span>
          <span v-if="item.isCurrent" class="chip chip-blue">{{ copy.workRole.currentBadge }}</span>
          <span v-else class="chip chip-sky">{{ copy.workRole.apply }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import copy from '@/locales/zh-CN/index.js';
import { errorText } from '@/runtime/api.js';
import { activateContext, reloadSession, roleLabelOf, session } from '@/runtime/session.js';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import AppLoading from '@/components/AppLoading.vue';
import portalCopy from '@/locales/zh-CN/shared/portal.js';

const router = useRouter();
const organizationPanel = ref(null);
const keyword = ref('');
const draftOrganizationId = ref('');
const applying = ref(false);
const loadNotice = ref('');
const loaded = ref(false);
const loading = ref(false);

const organizations = computed(() => session.organizations || []);
const currentOrganizationId = computed(() => (session.context && session.context.organizationId) || '');

const filteredOrganizations = computed(() => {
  const query = keyword.value.trim().toLowerCase();
  if (!query) return organizations.value;
  return organizations.value.filter((item) => String(item.name || '').toLowerCase().includes(query));
});

const selectedVisible = computed(() => filteredOrganizations.value.some(item => item.id === draftOrganizationId.value));
const draftContexts = computed(() => (session.workContexts || [])
  .filter((item) => item.organizationId === draftOrganizationId.value));

const assignments = computed(() => session.identityModel === 'unified' ? draftContexts.value : draftContexts.value.filter(item => item.role !== 'admin'));
const admins = computed(() => session.identityModel === 'unified' ? [] : draftContexts.value.filter(item => item.role === 'admin'));

async function ensureLoaded() {
  if (loading.value) return;
  loading.value = true;
  loaded.value = false;
  loadNotice.value = '';
  try {
    if (session.status !== 'authenticated') await reloadSession();
    if (session.status !== 'authenticated') {
      loadNotice.value = session.notice || copy.workRole.loadFailed;
      return;
    }
    draftOrganizationId.value = currentOrganizationId.value
      || (organizations.value[0] && organizations.value[0].id)
      || '';
    loaded.value = true;
  } catch (error) {
    loadNotice.value = errorText(error, copy.workRole.loadFailed);
  } finally {
    loading.value = false;
  }
}

async function apply(item) {
  if (applying.value || !selectedVisible.value || item.organizationId !== draftOrganizationId.value || item.isCurrent) return;
  applying.value = true;
  loadNotice.value = '';
  try {
    await activateContext(item.contextId);
    
    // 与小程序一致：切换后回到门户，所有子应用按新角色重新初始化。
    router.replace({ name: 'portal' });
  } catch (error) {
    loadNotice.value = errorText(error, copy.workRole.switchFailed);
  } finally {
    applying.value = false;
  }
}

onMounted(ensureLoaded);
</script>

<style scoped>
.role-row {
  display: flex;
  align-items: center;
  gap: var(--ui-inline-gap);
  width: 100%;
  padding: var(--ui-list-padding-y) var(--ui-list-padding-x);
  text-align: left;
  cursor: pointer;
}

.role-row:disabled {
  cursor: default;
}

.organization-panel { scroll-margin-top: calc(var(--ui-navbar-height) + var(--ui-card-gap)); }
.organization-option { min-width: 0; max-width: 100%; gap: var(--ui-inline-gap); }
.organization-option > span, .role-row .soft { overflow-wrap: anywhere; }
.organization-option > .soft, .role-row > .chip { flex: none; }
</style>
