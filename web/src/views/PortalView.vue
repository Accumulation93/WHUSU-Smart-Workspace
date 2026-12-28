<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.portal.pageName"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="go({ name: 'workRole' })"
    />

    <section class="card stack">
      <div class="info-head">
        <span class="section-title">{{ copy.portal.view.todoTitle }}</span>
        <span class="message-head-actions">
          <span v-if="todoTotal > 0" class="todo-count ui-static-badge">
            {{ portalCopy.view.todoCount(todoTotal > 99 ? '99+' : todoTotal) }}
          </span>
          <button v-if="todos.length || todoTotal > 0 || todoPartial" type="button" class="message-text-action" @click="goMessages('todos')">
            {{ copy.portal.view.viewAll }}
          </button>
        </span>
      </div>
      <div v-if="todoError" class="stack-tight"><p role="alert" class="notice-line">{{ todoError }}</p><button type="button" class="btn-quiet" @click="loadPreview">{{ copy.common.retry }}</button></div>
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
      <div class="info-head">
        <span class="section-title">{{ copy.portal.view.notificationTitle }}</span>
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
          <span v-if="unreadCount > 0" class="notification-badge">
            {{ unreadCount > 99 ? '99+' : unreadCount }}
          </span>
          <button v-if="canViewNotifications" type="button" class="message-text-action" @click="goMessages('notifications')">
            {{ copy.portal.view.viewAll }}
          </button>
        </span>
      </div>
      <div v-if="notificationError" class="stack-tight"><p role="alert" class="notice-line">{{ notificationError }}</p><button type="button" class="btn-quiet" @click="loadPreview">{{ copy.common.retry }}</button></div>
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
import UiIcon from '@/components/UiIcon.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import portalCopy from '@/locales/zh-CN/shared/portal.js';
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
let generation = 0;
let disposed = false;
const appViewMode = ref('grid');
const appSearchKeyword = ref('');

const portalAccess = ref(null);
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
      if (!disposed && !document.hidden && request === accessGeneration) shadowPermissionEntry.value = profile.canAccessPermissionSystem === true;
    }
  } catch (error) {
    if (disposed || document.hidden || request !== accessGeneration
      || !['authorization_forbidden', 'forbidden'].includes(error.code || error.status)) return;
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

async function loadPreview() {
  const request = ++generation;
  const context = session.context?.contextId;
  const current = () => !disposed && request === generation && context === session.context?.contextId;
  todosLoading.value = !todos.value.length;
  notificationsLoading.value = !notifications.value.length;
  if (!todos.value.length) todoError.value = '';
  if (!notifications.value.length) notificationError.value = '';
  await Promise.all([
    (async () => {
      try {
        const result = requireSuccess(await callApi('listTodos', { limit: PORTAL_PREVIEW_LIMIT }));
        if (!current()) return;
        todos.value = Array.isArray(result.items) ? result.items : [];
        todoTotal.value = Number(result.total ?? todos.value.length);
        todoPartial.value = !!result.partial || !!result.failedOrganizations?.length;
        todoError.value = todoPartial.value ? copy.portal.partialOrganizationLoading : '';
      } catch (error) { if (current()) todoError.value = errorText(error, copy.portal.retryLater); }
      finally { if (current()) todosLoading.value = false; }
    })(),
    (async () => {
      try {
        const result = requireSuccess(await callApi('listNotifications', { limit: PORTAL_PREVIEW_LIMIT }));
        if (!current()) return;
        notifications.value = Array.isArray(result.items) ? result.items : [];
        unreadCount.value = Number(result.unreadCount || 0);
        const partial = !!result.partial || !!result.failedOrganizations?.length;
        canViewNotifications.value = notifications.value.length > 0 || result.total > 0 || partial;
        notificationError.value = partial ? copy.portal.partialOrganizationLoading : '';
      } catch (error) { if (current()) notificationError.value = errorText(error, copy.portal.retryLater); }
      finally { if (current()) notificationsLoading.value = false; }
    })()
  ]);
}

async function openMessage(item) {
  try {
    await openMessageTarget(router, item, notifications.value.includes(item));
  } catch (error) {
    showToast(errorText(error, copy.messages.notificationReadFailed));
  }
}

async function markAllRead() {
  if (notificationBusy.value) return;
  notificationBusy.value = true;
  const context = session.context?.contextId;
  try {
    const result = requireSuccess(await callApi('markAllNotificationsRead', {}));
    if (disposed || context !== session.context?.contextId) return;
    await loadPreview();
    if (result.partial) loadNotice.value = copy.messages.partialBulkAction;
  } catch (error) {
    loadNotice.value = errorText(error, copy.messages.messages.notificationReadFailed);
  } finally { notificationBusy.value = false; }
}

async function removeNotification(item) {
  // 小程序门户的删除通知是滑动即删、不再弹确认层，网页端保持同一交互语言。
  if (notificationBusy.value) return;
  notificationBusy.value = true;
  const context = session.context?.contextId;
  try {
    requireSuccess(await callApi('deleteNotification', { id: item.id, organizationId: item.organizationId }));
    if (disposed || context !== session.context?.contextId) return;
    await loadPreview();
  } catch (error) {
    loadNotice.value = errorText(error, copy.messages.messages.notificationReadFailed);
  } finally { notificationBusy.value = false; }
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

onMounted(() => { loadPreview(); loadPortalAccess(); });
useMessageRefresh(() => { loadPortalAccess(); return notificationBusy.value ? undefined : loadPreview(); }, () => { generation++; accessGeneration++; });
watch(() => [session.user?.id, session.context?.organizationId, session.context?.contextId], () => {
  portalServicesReady.value = false;
  portalAccess.value = null;
  shadowPermissionEntry.value = false;
  todos.value = []; notifications.value = []; todoTotal.value = 0; unreadCount.value = 0;
  todoPartial.value = false; canViewNotifications.value = false;
  loadPreview(); loadPortalAccess();
});
onBeforeUnmount(() => { disposed = true; generation++; accessGeneration++; portalAccess.value = null; });
</script>

<style scoped>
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
  .portal-notice :deep(.portal-organization-meta) {
    max-width: max-content;
  }
}
</style>
