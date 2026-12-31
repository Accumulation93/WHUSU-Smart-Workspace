<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.audit.title"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <AuditNav v-slot="{ canCreate, canRead }" active="mySubmissions" @enter="enter">

    <section class="card stack">
      <div class="panel-head">
        <div class="stack-tight">
          <span class="section-title">{{ copy.audit.tabMySubmissions }}</span>
          <span class="panel-note">{{ copy.audit.mySubmissionsNote }}</span>
        </div>
      </div>
      <div class="row row-wrap">
        <button v-if="canCreate" type="button" class="btn-quiet" @click="goCreate">{{ copy.audit.actionCreate }}</button>
        <button type="button" class="btn-quiet" @click="goSignatures">{{ copy.audit.signatureTitle }}</button>
        <button v-if="canRead" type="button" class="btn-quiet" :disabled="loading || appending || marking" @click="load">{{ copy.audit.actionRefresh }}</button>
      </div>

      <template v-if="canRead">
      <div class="row row-wrap">
        <button
          v-for="option in statusOptions"
          :key="option.value"
          type="button"
          class="btn-quiet compact-choice"
          :aria-pressed="status === option.value"
          @click="selectStatus(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>

      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!loadNotice && !rows.length" class="empty-state">{{ copy.audit.emptySubmissions }}</div>
      <div v-if="rows.length" ref="list" class="list">
        <div v-for="(row, index) in rows" :key="row.id" class="list-row">
          <span v-if="row.isUnread" class="unread-dot" aria-hidden="true"></span>
          <div class="list-row-main">
            <button type="button" class="audit-row-open" @click="openDetail(row.id, index)">
              <span class="list-row-title break-all">{{ row.title || row.submissionNumber }}</span>
              <span v-if="row.description" class="muted break-all">{{ row.description }}</span>
              <span class="row row-wrap">
                <span class="chip" :class="statusTone(row.status)">{{ statusLabel(row.status) }}</span>
                <span class="soft">{{ row.submissionNumber }}</span>
                <span class="list-row-time">{{ listTimeText(row) }}</span>
              </span>
            </button>
          </div>
        </div>
      </div>

      <p v-if="moreNotice" class="notice-line" role="status">{{ moreNotice }}</p>
      <button v-if="hasMore" type="button" class="btn btn-secondary" :disabled="loading || appending || marking" @click="loadMore">
        <AppLoading v-if="appending" :text="copy.common.loading" />
        <template v-else>{{ moreNotice ? signing.retry : signing.more }}</template>
      </button>
      <button
        v-if="rows.length && unreadCount > 0"
        type="button"
        class="btn btn-secondary"
        :disabled="loading || appending || marking"
        @click="markAllRead"
      >
        {{ copy.audit.markAllRead }}
      </button>
      </template>
    </section>
    </AuditNav>
  </div>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';
import { useRouter } from 'vue-router';
import AuditNav from '@/components/AuditNav.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import signing from '@/locales/zh-CN/shared/auditSigning.js';
import { openMySubmission, useAuditList } from '@/runtime/useAuditList.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { listTimeText, statusLabel, statusTone } from '@/runtime/audit.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const router = useRouter();
const list = ref(null);
const status = ref('');
const marking = ref(false);
const { rows, loading, appending, loadNotice, moreNotice, hasMore, load, loadMore, restore } =
  useAuditList('listMySubmissions', 'submissions', status);

const statusOptions = computed(() => [
  { value: '', label: copy.audit.statusAll },
  { value: 'in_progress', label: copy.audit.statusLabels.in_progress },
  { value: 'approved', label: copy.audit.statusLabels.approved },
  { value: 'rejected', label: copy.audit.statusLabels.rejected },
  { value: 'withdrawn', label: copy.audit.statusLabels.withdrawn }
]);

const unreadCount = computed(() => rows.value.filter((row) => row.isUnread).length);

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

function selectStatus(value) {
  if (status.value === value) return;
  status.value = value;
  load();
}

function goCreate() {
  router.push({ name: 'auditCreate' });
}

function goSignatures() {
  router.push({ name: 'auditSignatures' });
}

function openDetail(id, index) {
  openMySubmission(router, { id, index, status: status.value, count: rows.value.length });
}

async function enter(canRead) {
  const { meta } = router.currentRoute.value;
  const origin = meta.applicationReturn;
  delete meta.applicationReturn;
  if (!canRead) return;
  if (!origin) return load();
  status.value = origin.status;
  if (!await restore(origin.count)) return;
  await nextTick();
  const found = rows.value.findIndex(row => row.id === origin.id);
  const index = found >= 0 ? found : Math.min(origin.index, rows.value.length - 1);
  list.value?.children[index]?.scrollIntoView({ block: 'nearest' });
}

async function markAllRead() {
  if (marking.value || loading.value || appending.value) return;
  const originalRows = rows.value;
  const context = session.context;
  marking.value = true;
  loadNotice.value = '';
  try {
    requireSuccess(await callApi('markAllSubmissionsRead', {}), copy.audit.loadFailed);
    if (originalRows !== rows.value || context !== session.context) return;
    rows.value = rows.value.map((row) => Object.assign({}, row, { isUnread: false }));
  } catch (error) {
    if (originalRows === rows.value && context === session.context) loadNotice.value = errorText(error, copy.audit.loadFailed);
  } finally {
    marking.value = false;
  }
}

</script>

<style scoped>
.audit-row-open {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 0;
  text-align: left;
  cursor: pointer;
}
</style>
