<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.portal.pageName"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="go({ name: 'workRole' })"
    />
    <section v-if="overview.visible" class="card">
      <InsightBoard :title="insightCopy.admin.title" :model="overview.model" @change="management.change">
        <template #actions>
          <button v-if="overview.model && !overview.busy" type="button" class="btn-quiet" @click="management.refresh">
            {{ overview.errors.length ? insightCopy.admin.retry : insightCopy.admin.refresh }}
          </button>
        </template>
        <template #status>
          <div v-if="overview.busy" class="muted"><AppLoading :text="insightCopy.admin.loading" /></div>
          <p v-for="error in overview.errors" :key="error" role="alert" class="notice-line">{{ error }}</p>
        </template>
      </InsightBoard>
    </section>

    <section class="card stack">
      <div class="info-head message-preview-head">
        <div class="row row-wrap message-preview-with-scope">
          <span class="section-title">{{ copy.portal.view.todoTitle }}</span>
          <MetricBoard v-if="messageBoard?.todos" :model="messageBoard.todos" />
          <span v-if="messageBoard?.todos" class="muted message-preview-scope">{{ messageBoard.scope }}</span>
        </div>
        <span class="message-head-actions">
          <button v-if="todos.length || todoTotal > 0 || todoPartial" type="button" class="message-text-action" @click="goMessages('todos')">
            {{ copy.portal.view.viewAll }}
          </button>
        </span>
      </div>
      <div v-if="todoError" class="stack-tight"><p role="alert" class="notice-line">{{ todoError }}</p><button type="button" class="btn-quiet" @click="loadTodos">{{ copy.common.retry }}</button></div>
      <div v-if="todosLoading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!todos.length && !todoError" class="notification-empty">
        <span class="notification-empty-text">{{ copy.portal.view.noTodos }}</span>
      </div>
      <div v-else class="message-preview-scroll">
        <MessageRow
          v-for="item in todos"
          :key="item.id"
          :item="item"
          kind="todo"
          @open="openMessage"
        />
      </div>
    </section>

    <section class="card stack">
      <div class="info-head message-preview-head">
        <div class="row row-wrap" :class="{ 'message-preview-with-scope': messageBoard && !messageBoard.todos }">
          <span class="section-title">{{ copy.portal.view.notificationTitle }}</span>
          <MetricBoard v-if="messageBoard?.notifications" :model="messageBoard.notifications" />
          <span v-if="messageBoard && !messageBoard.todos" class="muted message-preview-scope">{{ messageBoard.scope }}</span>
        </div>
        <span class="message-head-actions">
          <button
            v-if="unreadCount > 0 && !notificationError"
            type="button"
            class="message-text-action"
            :disabled="notificationBusy"
            @click="markAllRead"
          >
            {{ copy.portal.view.markAllRead }}
          </button>
          <button v-if="canViewNotifications" type="button" class="message-text-action" @click="goMessages('notifications')">
            {{ copy.portal.view.viewAll }}
          </button>
        </span>
      </div>
      <div v-if="notificationError" class="stack-tight"><p role="alert" class="notice-line">{{ notificationError }}</p><button type="button" class="btn-quiet" @click="loadNotifications">{{ copy.common.retry }}</button></div>
      <div v-if="notificationsLoading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!notifications.length && !notificationError" class="notification-empty">
        <span class="notification-empty-text">{{ copy.portal.view.noNotifications }}</span>
      </div>
      <div v-else class="message-preview-scroll">
        <MessageRow
          v-for="item in notifications"
          :key="item.id"
          :item="item"
          class="portal-notice"
          kind="notification"
          @open="openMessage"
        >
          <template #actions="{ item: row }">
            <button
              type="button"
              class="btn-quiet btn-quiet-danger"
              :disabled="notificationBusy || !!notificationError"
              @click="removeNotification(row)"
            >
              {{ copy.messages.view.deleteNotification }}
            </button>
          </template>
        </MessageRow>
      </div>
    </section>

    <section class="card stack">
      <div class="info-head">
        <span class="section-title">{{ copy.portal.view.servicesTitle }}</span>
        <span v-if="filteredCards.length" class="compact-segmented">
          <button
            type="button"
            class="compact-segmented-item"
            :class="{ 'compact-segmented-item-active': appViewMode === 'grid' }"
            @click="appViewMode = 'grid'"
          >
            {{ copy.portal.view.grid }}
          </button>
          <button
            type="button"
            class="compact-segmented-item"
            :class="{ 'compact-segmented-item-active': appViewMode === 'list' }"
            @click="appViewMode = 'list'"
          >
            {{ copy.portal.view.list }}
          </button>
        </span>
      </div>

      <div class="app-search-bar">
        <span class="app-search-icon" aria-hidden="true">
          <UiIcon name="search" tone="muted" size-role="row-leading" />
        </span>
        <input
          v-model="appSearchKeyword"
          class="app-search-input"
          type="search"
          :placeholder="copy.portal.view.searchPlaceholder"
        />
        <button
          v-if="appSearchKeyword"
          type="button"
          class="app-search-clear"
          :aria-label="copy.common.cancel"
          @click="appSearchKeyword = ''"
        >
          ×
        </button>
      </div>

      <div v-if="!portalServicesReady" class="notification-empty"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!filteredCards.length" class="notification-empty">
        <span class="notification-empty-text">
          {{ appSearchKeyword ? copy.portal.view.noMatchingApps : copy.portal.view.noApps }}
        </span>
      </div>

      <div v-else-if="appViewMode === 'grid'" class="app-grid">
        <button
          v-for="card in filteredCards"
          :key="card.key"
          type="button"
          class="app-grid-item"
          :class="{ 'app-grid-item-disabled': card.status === 'building' }"
          @click="openCard(card)"
        >
          <span class="app-grid-icon" aria-hidden="true">
            <UiIcon :name="card.iconName" tone="primary" size-role="feature-leading" />
          </span>
          <span class="app-grid-label">{{ card.label }}</span>
          <span v-if="card.status === 'building'" class="app-grid-badge">
            {{ copy.portal.view.developing }}
          </span>
        </button>
      </div>

      <div v-else class="nav-list">
        <button
          v-for="card in filteredCards"
          :key="card.key"
          type="button"
          class="nav-row"
          :class="{ 'tile-disabled': card.status === 'building' }"
          @click="openCard(card)"
        >
          <span class="app-grid-icon" aria-hidden="true">
            <UiIcon :name="card.iconName" tone="primary" size-role="feature-leading" />
          </span>
          <span class="nav-row-body">
            <span class="nav-row-label">{{ card.label }}</span>
          </span>
          <span v-if="card.status === 'building'" class="app-grid-badge app-grid-badge-inline">
            {{ copy.portal.view.developing }}
          </span>
          <UiIcon v-else name="chevron-right" tone="muted" size-role="message-trailing" />
        </button>
      </div>
    </section>

    <div class="portal-session-footer">
      <div class="actions">
        <button type="button" class="btn btn-secondary" @click="go({ name: 'workRole' })">
          {{ copy.portal.workContextSwitch }}
        </button>
        <button type="button" class="btn btn-danger" @click="onLogout">
          {{ copy.common.logout }}
        </button>
      </div>

      <div class="page-footer">
        <span class="footer-name">{{ copy.common.appName }}</span>
        <span class="footer-org">{{ copy.common.organizationName }}</span>
      </div>
    </div>

    <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useMessageRefresh } from '@/runtime/messageRefresh.js';
import { useRouter } from 'vue-router';
import MessageRow from '@/components/MessageRow.vue';
import MetricBoard from '@/components/MetricBoard.vue';
import { messageCounts, messageOverview, shouldPollPortalMessages } from '@/shared/messageFactsView.js';
import UiIcon from '@/components/UiIcon.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import InsightBoard from '@/components/InsightBoard.vue';
import insightCopy from '@/locales/zh-CN/shared/workspaceInsights.js';
import { createManagementInsights } from '@/shared/managementInsights.js';
import { formatAbsoluteDate } from '@/runtime/dateTime.js';
import copy from '@/locales/zh-CN/index.js';
import messagesCopy from '@/locales/zh-CN/shared/messages.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { cardsForContext, cardsForRole } from '@/runtime/modules.js';
import { cardMatches } from '@/shared/authorizationEntryView.js';
import { confirmAction, showToast } from '@/runtime/notify.js';
import { notifyModuleBuilding } from '@/runtime/porting.js';
import { openMessageTarget } from '@/runtime/messageNavigation.js';
import { logout, roleLabelOf, session } from '@/runtime/session.js';
import { readCurrentAuthorizationAccess } from '@/runtime/authorizationAccess.js';
import { canOpenAuthorization, canOpenConfigurationCopy } from '@/shared/authorizationEntryView.js';
import authorizationCopy from '@/locales/zh-CN/shared/authorization.js';

const PORTAL_PREVIEW_LIMIT = 6;

/*
 * 顺序与小程序门户一致：待办与通知排在应用服务之前；
 * 应用服务卡内含搜索栏与宫格/列表二态切换。
 * 模板里不写中文注释，用户可见文案审计会把模板里的中文当成界面文案。
 */
const router = useRouter();
const todos = ref([]);
const notifications = ref([]);
const todoTotal = ref(0);
const todoPartial = ref(false);
const canViewNotifications = ref(false);
const unreadCount = ref(0);
const todosLoading = ref(true);
const notificationsLoading = ref(true);
const loadNotice = ref('');
const todoError = ref('');
const notificationError = ref('');
const notificationBusy = ref(false);
const todoCounts = ref(null);
const notificationCounts = ref(null);
const messageBoard = computed(() => messageOverview(
  todoError.value || todosLoading.value ? null : todoCounts.value,
  notificationError.value || notificationsLoading.value || notificationBusy.value ? null : notificationCounts.value,
  messagesCopy
));
const reads = { todos: 0, notifications: 0 };
let disposed = false;
const appViewMode = ref('grid');
const appSearchKeyword = ref('');

const portalAccess = ref(null);
const overview = ref({ visible: false });
const management = createManagementInsights({
  read: callApi, dateOf: formatAbsoluteDate, copy: insightCopy,
  publish: value => { overview.value = value; }
});
const portalServicesReady = ref(false);
const shadowPermissionEntry = ref(false);
let accessGeneration = 0;
const cards = computed(() => {
  if (!portalServicesReady.value) return [];
  if (session.identityModel === 'unified') return cardsForContext(session.activeRole, session.identityModel, portalAccess.value);
  const result = cardsForRole(session.activeRole).filter(card => card.key !== 'permissions');
  if (shadowPermissionEntry.value || canOpenAuthorization(portalAccess.value)) {
    result.push(cardsForRole('admin').find(card => card.key === 'permissions'));
  }
  if (canOpenConfigurationCopy(portalAccess.value)) result.push({ key: 'organizationCopy',
    label: authorizationCopy.configurationCopy.title, iconName: 'org-transfer', status: 'ready', route: { name: 'organizationCopy' } });
  return result;
});
async function loadPortalAccess() {
  const request = ++accessGeneration;
  try {
    const access = await readCurrentAuthorizationAccess();
    if (disposed || document.hidden || request !== accessGeneration) return;
    portalAccess.value = access;
    shadowPermissionEntry.value = false;
    if (access?.mode === 'shadow' && session.activeRole === 'admin') {
      const profile = requireSuccess(await callApi('getMyAdminPermissions', {}));
      if (disposed || document.hidden || request !== accessGeneration) return;
      shadowPermissionEntry.value = profile.canAccessPermissionSystem === true;
      management.setScope(access, profile);
    } else management.setScope(access);
  } catch (error) {
    if (disposed || document.hidden || request !== accessGeneration) return;
    management.clear();
    if (!['authorization_forbidden', 'forbidden'].includes(error.code || error.status)) return;
    portalAccess.value = null;
    shadowPermissionEntry.value = false;
  } finally {
    if (!disposed && !document.hidden && request === accessGeneration) portalServicesReady.value = true;
  }
}

const filteredCards = computed(() => {
  const keyword = appSearchKeyword.value.trim().toLowerCase();
  if (!keyword) return cards.value;
  return cards.value.filter(card => cardMatches(card, keyword));
});

const displayName = computed(() => {
  const context = session.context || {};
  return context.name || (session.user && session.user.name) || '';
});

const orgName = computed(() => (session.context && session.context.organizationName) || session.activeOrg.name || '');

const roleLine = computed(() => {
  const context = session.context;
  if (!context) return '';
  return context.assignmentLabel || context.identityName || roleLabelOf(context);
});

function go(target) {
  router.push(target);
}

function goMessages(tab) {
  router.push({ name: 'messages', query: { tab } });
}

function openCard(card) {
  if (card.status === 'building') {
    notifyModuleBuilding();
    return;
  }
  go(card.route);
}

function beginRead(key) {
  const request = ++reads[key];
  const context = session.context;
  return () => !disposed && !document.hidden && request === reads[key] && context === session.context;
}

async function loadTodos() {
  const current = beginRead('todos');
  todosLoading.value = !todos.value.length;
  if (!todos.value.length) todoError.value = '';
  try {
    const result = requireSuccess(await callApi('listTodos', { limit: PORTAL_PREVIEW_LIMIT }));
    if (!current()) return;
    todos.value = Array.isArray(result.items) ? result.items : [];
    todoTotal.value = Number(result.total ?? todos.value.length);
    todoCounts.value = messageCounts(result, false);
    todoPartial.value = !!result.partial || !!result.failedOrganizations?.length;
    todoError.value = todoPartial.value ? copy.messages.view.todosIncomplete : '';
  } catch (error) { if (current()) todoError.value = errorText(error, copy.portal.retryLater); }
  finally { if (current()) todosLoading.value = false; }
}

async function loadNotifications() {
  const current = beginRead('notifications');
  notificationsLoading.value = !notifications.value.length;
  if (!notifications.value.length) notificationError.value = '';
  try {
    const result = requireSuccess(await callApi('listNotifications', { limit: PORTAL_PREVIEW_LIMIT }));
    if (!current()) return;
    notifications.value = Array.isArray(result.items) ? result.items : [];
    unreadCount.value = Number(result.unreadCount || 0);
    notificationCounts.value = messageCounts(result, true);
    const partial = !!result.partial || !!result.failedOrganizations?.length;
    canViewNotifications.value = notifications.value.length > 0 || result.total > 0 || partial;
    notificationError.value = partial ? copy.messages.view.notificationsIncomplete : '';
  } catch (error) { if (current()) notificationError.value = errorText(error, copy.portal.retryLater); }
  finally { if (current()) notificationsLoading.value = false; }
}

let portalTick = 0;
function refreshPortal(periodic = false) {
  if (document.hidden) return;
  loadPortalAccess();
  if (!periodic) portalTick = 0;
  else if (!shouldPollPortalMessages(++portalTick)) return;
  return Promise.all([loadTodos(), loadNotifications()]);
}

async function openMessage(item) {
  try {
    await openMessageTarget(router, item, notifications.value.includes(item));
  } catch (error) {
    showToast(errorText(error, copy.messages.notificationReadFailed));
  }
}

async function updateNotifications(write) {
  if (notificationBusy.value || document.hidden) return;
  notificationBusy.value = true;
  loadNotice.value = '';
  const context = session.context;
  const current = () => !disposed && context === session.context;
  try {
    const result = requireSuccess(await write());
    if (!current()) return;
    if (result.partial) loadNotice.value = copy.messages.partialBulkAction;
    if (!document.hidden) await loadNotifications();
  } catch (error) {
    if (current()) loadNotice.value = errorText(error, copy.messages.messages.notificationReadFailed);
  } finally { if (current()) notificationBusy.value = false; }
}

function markAllRead() {
  return updateNotifications(() => callApi('markAllNotificationsRead', {}));
}

function removeNotification(item) {
  return updateNotifications(() => callApi('deleteNotification', { id: item.id, organizationId: item.organizationId }));
}

async function onLogout() {
  const confirmed = await confirmAction({
    title: copy.common.logoutConfirmTitle,
    body: copy.common.logoutConfirmBody,
    confirmText: copy.common.logout,
    cancelText: copy.common.cancel,
    danger: true
  });
  if (!confirmed) return;
  await logout();
  router.replace({ name: 'login' });
}

onMounted(refreshPortal);
useMessageRefresh(refreshPortal, () => {
  reads.todos++;
  reads.notifications++;
  accessGeneration++;
  management.clear();
}, () => refreshPortal(true));
watch(() => [session.user?.id, session.context?.organizationId, session.context?.contextId, session.activeRole], () => {
  management.clear();
  portalServicesReady.value = false;
  portalAccess.value = null;
  shadowPermissionEntry.value = false;
  todos.value = []; notifications.value = []; todoTotal.value = 0; unreadCount.value = 0;
  todoCounts.value = null; notificationCounts.value = null;
  todoPartial.value = false; canViewNotifications.value = false;
  notificationBusy.value = false; loadNotice.value = '';
  refreshPortal();
});
onBeforeUnmount(() => { disposed = true; portalAccess.value = null; management.clear(); });
</script>

<style scoped>
.message-preview-head { margin-bottom: 0; }
.message-preview-head > .message-head-actions { margin-left: auto; }
.message-preview-with-scope { flex: 1; min-width: 0; }
.message-preview-scope { font-size: var(--ui-type-meta); }
.message-preview-scroll :deep(.portal-organization-meta) {
  justify-self: start;
  max-width: max-content;
}
.message-preview-scroll :deep(.portal-organization-name) { overflow-wrap: anywhere; }
/* 列表视图里的「制作中」气泡按内容收缩，不像宫格那样固定在右上角。 */
.app-grid-badge-inline {
  position: static;
  flex: 0 0 auto;
}

@media (max-width: 519px) {
  .portal-notice {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    row-gap: var(--ui-label-gap);
  }
  .portal-notice :deep(.notification-dot) {
    position: absolute;
    inset: var(--ui-label-gap) auto auto var(--ui-label-gap);
    margin: 0;
  }
  .portal-notice :deep(.notification-body),
  .portal-notice :deep(.portal-message-metadata),
  .portal-notice :deep(.portal-message-context-line) {
    display: contents;
  }
  .portal-notice :deep(.notification-tag) {
    place-self: center start;
  }
  .portal-notice :deep(.list-row-actions) {
    grid-area: 1 / 3;
  }
  .portal-notice :deep(.portal-identity-meta),
  .portal-notice :deep(.portal-organization-meta),
  .portal-notice :deep(.message-open) {
    grid-column: 2 / -1;
    justify-self: start;
  }
}
</style>
