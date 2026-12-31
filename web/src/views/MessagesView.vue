<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.portal.messages"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />

    <div v-if="showTabs" class="tabs workspace-primary-tabs">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          class="tab"
          :class="{ 'tab-active': activeTab === tab.key }"
          @click="selectTab(tab.key)"
        >
          {{ tab.label }}
        </button>
    </div>

    <section class="card stack">
      <label class="field message-scope">
        <span class="field-label">{{ copy.messages.organizationScope }}</span>
        <WrappingSelect :label="organizationId ? organizations.find(org => org.id === organizationId)?.name : copy.messages.allOrganizations">
          <select v-model="organizationId" @change="changeScope">
            <option value="">{{ copy.messages.allOrganizations }}</option>
            <option v-for="org in organizations" :key="org.id" :value="org.id">{{ org.name }}</option>
          </select>
        </WrappingSelect>
      </label>

      <div class="panel-head row-wrap">
        <div class="row row-wrap">
          <span v-if="!isNotificationTab || !showTabs || !listBoard" class="section-title">
            {{ isNotificationTab ? copy.messages.view.notifications : copy.messages.view.todos }}
          </span>
          <MetricBoard v-if="listBoard" :model="listBoard" />
        </div>
        <span v-if="hasNotifications && !notice" class="row row-wrap message-actions">
          <button
            v-if="unreadCount > 0"
            type="button"
            class="btn-quiet"
            :disabled="busy"
            @click="markAllRead"
          >
            {{ copy.messages.view.markAllRead }}
          </button>
          <button
            type="button"
            class="btn-quiet btn-quiet-danger"
            :disabled="busy"
            @click="clearAll"
          >
            {{ copy.messages.view.clearAll }}
          </button>
        </span>
      </div>

      <div v-if="notice" ref="noticeBox" class="notice-line row" role="alert">
        <p class="grow">{{ notice }}</p>
        <button type="button" class="btn-quiet" :disabled="busy" @click="loadList()">
          {{ actionNotice ? copy.common.refresh : copy.common.retry }}
        </button>
      </div>

      <div v-if="loadingEmpty" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!items.length && !notice" class="empty-state">
        {{ activeTab === 'todos' ? copy.messages.view.noTodos : copy.messages.view.noNotifications }}
      </div>
      <div v-else-if="items.length" class="list message-list">
        <MessageRow
          v-for="item in items"
          :key="[item.organizationId, item.id].join(':')"
          :item="item"
          :kind="activeTab === 'notifications' ? 'notification' : 'todo'"
          @open="openMessage"
        >
          <template #actions="{ item: row }">
            <button
              v-if="activeTab === 'notifications'"
              type="button"
              class="btn-quiet btn-quiet-danger"
              :disabled="busy || !!notice"
              @click="removeNotification(row)"
            >
              {{ copy.messages.view.deleteNotification }}
            </button>
          </template>
        </MessageRow>
      </div>

      <button
        v-if="items.length && nextCursor && !notice"
        type="button"
        class="btn btn-secondary"
        :disabled="busy"
        @click="loadList('more')"
      >
        <AppLoading v-if="reading === 'more'" :text="copy.messages.view.loading" />
        <template v-else>{{ copy.common.more }}</template>
      </button>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue';
import { useMessageRefresh } from '@/runtime/messageRefresh.js';
import { useRoute, useRouter } from 'vue-router';
import WrappingSelect from '@/components/WrappingSelect.vue';
import MessageRow from '@/components/MessageRow.vue';
import MetricBoard from '@/components/MetricBoard.vue';
import { messageCounts, todoOverview, notificationOverview } from '@/shared/messageFactsView.js';
import messagesCopy from '@/locales/zh-CN/shared/messages.js';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { confirmAction, showToast } from '@/runtime/notify.js';
import { openMessageTarget } from '@/runtime/messageNavigation.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const PAGE_SIZE = 20;
const MAX_NOTIFICATION_PAGE = 50;

const route = useRoute();
const router = useRouter();

const tabs = [
  { key: 'todos', label: copy.messages.view.todos },
  { key: 'notifications', label: copy.messages.view.notifications }
];

const activeTab = ref(route.query.tab === 'notifications' ? 'notifications' : 'todos');
function newList() {
  return { items: [], nextCursor: '', total: 0, unreadCount: 0, board: null, reading: '', loadNotice: '', actionNotice: '', serial: 0 };
}

const lists = ref({ todos: newList(), notifications: newList() });
const selected = computed(() => lists.value[activeTab.value]);
const items = computed(() => selected.value.items);
const nextCursor = computed(() => selected.value.nextCursor);
const unreadCount = computed(() => selected.value.unreadCount);
const reading = computed(() => selected.value.reading);
const actionNotice = computed(() => selected.value.actionNotice);
const notice = computed(() => actionNotice.value || selected.value.loadNotice);
const noticeBox = ref(null);
const organizationId = ref('');
const organizations = ref(session.organizations);
const actionBusy = ref(false);
const listBoard = computed(() => !notice.value && !actionBusy.value && reading.value !== 'first' ? selected.value.board : null);
const busy = computed(() => actionBusy.value || reading.value === 'more' || reading.value === 'first');

function available(list) {
  return list.items.length > 0 || list.total > 0 || !!list.nextCursor || !!list.loadNotice || !!list.actionNotice;
}

const otherTab = computed(() => activeTab.value === 'todos' ? 'notifications' : 'todos');
const otherList = computed(() => lists.value[otherTab.value]);
const showTabs = computed(() => available(otherList.value) && (available(selected.value) || reading.value === 'first'));
const loadingEmpty = computed(() => !items.value.length && !notice.value
  && (reading.value === 'first' || otherList.value.reading === 'first'));

const isNotificationTab = computed(() => activeTab.value === 'notifications');
const hasNotifications = computed(() => isNotificationTab.value && items.value.length > 0);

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

function endpointFor(tab) {
  return tab === 'notifications' ? 'listNotifications' : 'listTodos';
}

function beginRequest(tab, list) {
  const serial = ++list.serial;
  const context = session.context;
  return () => list === lists.value[tab] && serial === list.serial && context === session.context && !document.hidden;
}

function isPartial(result) {
  return result.partial || result.failedOrganizations?.length > 0;
}

function showNoticeInView() {
  nextTick(() => noticeBox.value?.scrollIntoView({ block: 'nearest' }));
}

function notificationPageChanged(previous, counts, rows, result) {
  if (!counts) return false;
  if (previous && (previous.total !== counts.total || previous.unreadCount !== counts.unreadCount)) return true;
  const loaded = rows.length + result.items.length;
  if (result.nextCursor) return loaded >= counts.total;
  if (loaded !== counts.total) return true;
  const unread = (count, row) => count + Number(row.isRead === false);
  return rows.reduce(unread, 0) + result.items.reduce(unread, 0) !== counts.unreadCount;
}

async function loadList(mode = 'first', actionMessage = '', target = activeTab.value) {
  const more = mode === 'more';
  const refresh = mode === 'refresh';
  if (more && (busy.value || notice.value || !nextCursor.value)) return;
  const list = lists.value[target];
  const incomplete = target === 'notifications' ? copy.messages.view.notificationsIncomplete : copy.messages.view.todosIncomplete;
  const current = beginRequest(target, list);
  list.reading = mode;
  const org = organizationId.value;
  const requested = Math.max(PAGE_SIZE, list.items.length + (more ? PAGE_SIZE : 0));
  const rebuildSize = Math.ceil(requested / PAGE_SIZE) * PAGE_SIZE;
  const incoming = [];
  let cursor = more ? list.nextCursor : '';
  let counts = more && target === 'notifications' && list.total ? list : null;
  let rebuilding = false;
  let result;
  if (!refresh) {
    list.loadNotice = '';
    list.actionNotice = actionMessage;
  }
  try {
    while (true) {
      result = requireSuccess(await callApi(endpointFor(target), {
        limit: rebuilding ? Math.min(MAX_NOTIFICATION_PAGE, rebuildSize - incoming.length) : PAGE_SIZE,
        organizationId: org,
        ...(cursor ? { cursor } : {}), ...(!more || rebuilding ? { refresh: true } : {})
      }));
      if (!current()) return;
      if (!Array.isArray(result.items) || (result.nextCursor && (!result.items.length || result.nextCursor === cursor))) {
        list.loadNotice = copy.messages.retryLater;
        return;
      }
      if ((result.selectedOrganizationId != null && result.selectedOrganizationId !== org)
        || (org && result.items.some(item => item.organizationId && item.organizationId !== org))) {
        list.loadNotice = copy.messages.selectOrganization;
        return;
      }
      if (isPartial(result) && (refresh || more)) {
        list.loadNotice = incomplete;
        return;
      }
      if (target === 'notifications') {
        const prior = more && !rebuilding ? list.items : incoming;
        const latest = messageCounts(result, true);
        if ((cursor || rebuilding) && notificationPageChanged(counts, latest, prior, result)) {
          if (rebuilding) {
            list.loadNotice = copy.messages.retryLater;
            return;
          }
          rebuilding = true;
          counts = null;
          cursor = '';
          incoming.length = 0;
          continue;
        }
        counts = latest;
      }
      incoming.push(...result.items);
      cursor = result.nextCursor || '';
      if (!cursor || (!refresh && !rebuilding) || incoming.length >= requested) break;
    }

    if (Array.isArray(result.organizations)) organizations.value = result.organizations;
    list.loadNotice = isPartial(result) ? incomplete : '';
    if (more && !rebuilding) list.items.push(...incoming);
    else if (!refresh || JSON.stringify(list.items) !== JSON.stringify(incoming)) list.items = incoming;
    list.nextCursor = cursor;
    list.total = Number(result.total || 0);
    list.unreadCount = Number(result.unreadCount || 0);
    list.board = target === 'notifications'
      ? notificationOverview(counts, messagesCopy)
      : todoOverview(messageCounts(result, false));
  } catch (error) {
    if (!current()) return;
    if (more && error.status === 'cursor_expired') return loadList('first', '', target);
    list.loadNotice = errorText(error, copy.messages.retryLater);
  } finally {
    if (current()) {
      list.reading = '';
      if (!selected.value.reading && !available(selected.value) && available(otherList.value)) selectTab(otherTab.value);
      if (!refresh && target === activeTab.value && notice.value) showNoticeInView();
    }
  }
}

function selectTab(tab) {
  if (tab === activeTab.value) return;
  activeTab.value = tab;
  router.replace({ name: 'messages', query: { tab } });
}

function loadBoth(mode) {
  return Promise.all(tabs.map(({ key }) => {
    if (!lists.value[key].reading) return loadList(mode, '', key);
  }));
}

function changeScope() {
  lists.value = { todos: newList(), notifications: newList() };
  return loadBoth('first');
}

async function openMessage(item) {
  try { await openMessageTarget(router, item, isNotificationTab.value); }
  catch (error) { showToast(errorText(error, copy.messages.notificationReadFailed)); }
}

async function mutateNotifications(endpoint, data = {}, ask) {
  if (busy.value || !hasNotifications.value || notice.value || document.hidden) return;
  const org = organizationId.value;
  const list = lists.value.notifications;
  const current = beginRequest('notifications', list);
  list.reading = '';
  actionBusy.value = true;
  try {
    if (ask && (!(await ask()) || !current() || !isNotificationTab.value)) return;
    const result = requireSuccess(await callApi(endpoint, { organizationId: org, ...data }));
    if (!current()) return;
    await loadList('first', isPartial(result) ? copy.messages.partialBulkAction : '', 'notifications');
  } catch (error) {
    if (current()) {
      list.actionNotice = errorText(error, copy.messages.incomplete);
      if (list.actionNotice && isNotificationTab.value) showNoticeInView();
    }
  } finally {
    actionBusy.value = false;
  }
}

function markAllRead() {
  if (unreadCount.value > 0) return mutateNotifications('markAllNotificationsRead');
}

function removeNotification(item) {
  return mutateNotifications('deleteNotification', { id: item.id, organizationId: item.organizationId || organizationId.value });
}

function clearAll() {
  return mutateNotifications('deleteAllNotifications', {}, () => confirmAction({
    title: copy.messages.clearTitle, body: copy.messages.clearDescription,
    confirmText: copy.messages.clearAll, cancelText: copy.common.cancel, danger: true
  }));
}

function invalidateReads() {
  for (const list of Object.values(lists.value)) {
    list.serial++;
    list.reading = '';
  }
}

onBeforeUnmount(invalidateReads);
onMounted(() => loadBoth('first'));
useMessageRefresh(() => {
  if (!actionBusy.value) return loadBoth('refresh');
}, invalidateReads);
</script>

<style scoped>
.message-actions { margin-left: auto; }
.message-scope {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--ui-field-gap);
}

.notice-line .btn-quiet {
  flex-shrink: 0;
}

.message-list :deep(.notification-item) {
  position: relative;
  padding: var(--ui-list-padding-y) var(--ui-list-padding-x);
}

.message-list :deep(.notification-dot) {
  position: absolute;
  left: calc(var(--ui-list-padding-x) - var(--ui-label-gap));
  top: calc(var(--ui-list-padding-y) - var(--ui-label-gap));
  margin: 0;
}

.message-list :deep(.notification-icon) {
  width: var(--ui-inline-control-height);
  height: var(--ui-inline-control-height);
}

.message-list :deep(.portal-message-context-line) {
  flex-wrap: wrap;
  align-items: center;
}

.message-list :deep(.portal-organization-meta) {
  max-width: max-content;
  gap: var(--ui-inline-gap);
}

.message-list :deep(.notification-title) {
  text-wrap: balance;
}

@media (max-width: 519px) {
  .message-list :deep(.notification-item) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    row-gap: 0;
  }
  .message-list :deep(.notification-body) {
    display: contents;
  }
  .message-list :deep(.list-row-actions) {
    grid-area: 1 / 3;
  }
  .message-list :deep(.message-open) {
    grid-column: 2 / -1;
  }
}
</style>
