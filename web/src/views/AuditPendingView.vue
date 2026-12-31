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
          <MetricBoard v-if="pendingBoard" :model="pendingBoard" />
          <span v-else class="section-title">{{ copy.audit.tabPending }}</span>
          <button type="button" class="btn-quiet" :disabled="loading" @click="load">{{ copy.audit.actionRefresh }}</button>
        </div>
        <span class="panel-note">{{ copy.audit.pendingNote }}</span>
      </div>
      <InsightBoard v-if="pendingBoard" :title="insightCopy.audit.title" :model="insights" @change="insightSelection = $event" />

      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>

      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!loadNotice && !rows.length" class="empty-state">{{ copy.audit.emptyPending }}</div>
      <div v-else-if="rows.length" class="list">
        <div v-for="row in rows" :key="row.id" class="list-row">
          <div class="list-row-main">
            <div role="button" class="audit-row-open" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" @click="openDetail(row.submissionId)">
              <span class="list-row-title break-all">{{ row.title || row.submissionNumber }}</span>
              <span class="row row-wrap">
                <span v-if="isResubmitted(row)" class="chip chip-blue">{{ nativeCopy.roundNumber(Number(row.round)) }}</span>
                <span class="chip chip-sky">{{ stepText(row) }}</span>
                <span class="chip" :class="row.actionType === 'pass' ? 'chip-blue' : 'chip-orange'">{{ actionLabels[row.actionType] || boardCopy.audit.other }}</span>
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
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import AuditNav from '@/components/AuditNav.vue';
import MetricBoard from '@/components/MetricBoard.vue';
import InsightBoard from '@/components/InsightBoard.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import nativeCopy from '@/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import pendingCopy from '@/locales/zh-CN/shared/generated/subpackages/audit/pages/pendingApprovals/pendingApprovals.js';
import signingCopy from '@/locales/zh-CN/shared/auditSigning.js';
import boardCopy from '@/locales/zh-CN/shared/workflowBoard.js';
import insightCopy from '@/locales/zh-CN/shared/workspaceInsights.js';
import { auditActionLabels, buildAuditBoard, pendingInsightSource } from '@/shared/workflowBoard.js';
import { buildInsights } from '@/shared/workspaceInsights.js';
import { formatAbsoluteDate } from '@/runtime/dateTime.js';
import { callApi, createLocalError, errorText, requireSuccess } from '@/runtime/api.js';
import { detailTimeText } from '@/runtime/audit.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const router = useRouter();
const rows = ref([]);
const loading = ref(true);
const loadNotice = ref('');
const actionLabels = auditActionLabels(pendingCopy, signingCopy);
const pendingBoard = computed(() => loading.value || loadNotice.value ? null
  : buildAuditBoard(rows.value, boardCopy.audit, pendingCopy));
const insightSelection = ref(null);
const insights = computed(() => !pendingBoard.value || !insightSelection.value ? null
  : buildInsights(pendingInsightSource(rows.value, insightCopy, formatAbsoluteDate, actionLabels, boardCopy.audit.other),
    insightSelection.value, insightCopy));
watch(insights, model => {
  if (model && Object.keys(insightSelection.value).some(key => model.selection[key] !== insightSelection.value[key])) {
    insightSelection.value = model.selection;
  }
});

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

function isResubmitted(row) {
  const round = Number(row.round);
  return Number.isInteger(round) && round > 1;
}

function stepText(row) {
  const order = Number(row.sortOrder);
  return Number.isInteger(order) && order > 0 ? nativeCopy.stepNumber(order) : nativeCopy.copy_265568fe85;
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
    if (!Array.isArray(result.pending) || result.pending.some(row => !row?.id || !row.submissionId)) {
      throw createLocalError(copy.audit.loadFailed);
    }
    rows.value = result.pending;
    if (!rows.value.length) insightSelection.value = null;
  } catch (error) {
    if (!current()) return;
    rows.value = [];
    insightSelection.value = null;
    loadNotice.value = errorText(error, copy.audit.loadFailed);
  } finally {
    if (current()) loading.value = false;
  }
}

function openDetail(submissionId) {
  router.push({ name: 'auditSubmission', params: { id: submissionId } });
}

watch(() => session.context?.contextId, () => {
  generation++;
  rows.value = [];
  insightSelection.value = null;
  loadNotice.value = '';
  loading.value = true;
});
onBeforeUnmount(() => { generation++; });

</script>

<style scoped>
.panel-head > .btn-quiet { flex: none; }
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
