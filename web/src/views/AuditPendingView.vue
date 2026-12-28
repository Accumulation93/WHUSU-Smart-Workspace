<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.audit.title"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <AuditNav active="pending" @enter="load">

    <section class="card stack">
      <div class="stack-tight">
        <div class="panel-head">
          <span class="section-title">{{ copy.audit.tabPending }}</span>
          <button type="button" class="btn-quiet" :disabled="loading" @click="load">{{ copy.audit.actionRefresh }}</button>
        </div>
        <span class="panel-note">{{ copy.audit.pendingNote }}</span>
      </div>

      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>

      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!loadNotice && !rows.length" class="empty-state">{{ copy.audit.emptyPending }}</div>
      <div v-else-if="rows.length" class="list">
        <div v-for="row in rows" :key="row.id" class="list-row">
          <div class="list-row-main">
            <div role="button" class="audit-row-open" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" @click="openDetail(row.submissionId)">
              <span class="list-row-title break-all">{{ row.title || row.submissionNumber }}</span>
              <span class="row row-wrap">
                <span class="chip chip-sky">{{ stepText(row) }}</span>
                <span v-if="isSignatureStep(row)" class="chip chip-orange">{{ copy.audit.actionLabels.sign }}</span>
              </span>
              <span class="soft">
                {{ copy.audit.submitterLabel }} <PersonLink :name="row.submitterName" :hr-id="row.submittedBy" /> · {{ row.submissionNumber }}
              </span>
              <span class="list-row-time">{{ detailTimeText(row.createdAt, row.createdAtReviewStatus) }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
    </AuditNav>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import AuditNav from '@/components/AuditNav.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import nativeCopy from '@/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { detailTimeText } from '@/runtime/audit.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const router = useRouter();
const rows = ref([]);
const loading = ref(true);
const loadNotice = ref('');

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

function stepText(row) {
  const order = Number(row.sortOrder);
  return Number.isInteger(order) && order > 0 ? nativeCopy.stepNumber(order) : nativeCopy.copy_265568fe85;
}

function isSignatureStep(row) {
  return row.actionType === 'sign';
}

let generation = 0;
async function load() {
  const request = ++generation;
  const context = session.context;
  const current = () => request === generation && context === session.context;
  loading.value = true;
  loadNotice.value = '';
  try {
    const result = requireSuccess(await callApi('listPendingApprovals', {}), copy.audit.loadFailed);
    if (!current()) return;
    rows.value = Array.isArray(result.pending) ? result.pending : [];
  } catch (error) {
    if (!current()) return;
    rows.value = [];
    loadNotice.value = errorText(error, copy.audit.loadFailed);
  } finally {
    if (current()) loading.value = false;
  }
}

function openDetail(submissionId) {
  router.push({ name: 'auditSubmission', params: { id: submissionId } });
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
