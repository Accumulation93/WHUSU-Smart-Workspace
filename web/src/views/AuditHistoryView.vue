<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.audit.title"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <AuditNav active="history" @enter="load">

    <section class="card stack">
      <div class="stack-tight">
        <div class="panel-head">
          <span class="section-title">{{ copy.audit.tabHistory }}</span>
          <button type="button" class="btn-quiet" :disabled="loading || appending" @click="load">{{ copy.audit.actionRefresh }}</button>
        </div>
        <span class="panel-note">{{ copy.audit.historyNote }}</span>
      </div>

      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>

      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!loadNotice && !rows.length" class="empty-state">{{ copy.audit.emptyHistory }}</div>
      <div v-if="rows.length" class="list">
        <div v-for="row in rows" :key="row.id" class="list-row">
          <div class="list-row-main">
            <div role="button" class="audit-row-open" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" @click="openDetail(row.id)">
              <span class="list-row-title break-all">{{ row.title || row.submissionNumber }}</span>
              <span class="row row-wrap">
                <span class="chip" :class="statusTone(row.status)">{{ statusLabel(row.status) }}</span>
                <span class="chip chip-sky">{{ copy.audit.submitterLabel }} <PersonLink :name="row.submitterName" :hr-id="row.submittedBy" /></span>
              </span>
              <span class="soft">{{ row.submissionNumber }} · {{ myActionText(row) }}</span>
              <span class="list-row-time">{{ listTimeText({ updatedAt: row.myLastActionAt }) }}</span>
            </div>
          </div>
        </div>
      </div>
      <p v-if="moreNotice" class="notice-line" role="status">{{ moreNotice }}</p>
      <button v-if="hasMore" type="button" class="btn btn-secondary" :disabled="loading || appending" @click="loadMore">
        <AppLoading v-if="appending" :text="copy.common.loading" />
        <template v-else>{{ moreNotice ? signing.retry : signing.more }}</template>
      </button>
    </section>
    </AuditNav>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import AuditNav from '@/components/AuditNav.vue';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import nativeCopy from '@/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import signing from '@/locales/zh-CN/shared/auditSigning.js';
import { useAuditList } from '@/runtime/useAuditList.js';
import { listTimeText, statusLabel, statusTone } from '@/runtime/audit.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const router = useRouter();
const { rows, loading, appending, loadNotice, moreNotice, hasMore, load, loadMore } =
  useAuditList('listMyApprovalHistory', 'items');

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

function myActionText(row) {
  const steps = Array.isArray(row.mySteps) ? row.mySteps : [];
  if (!steps.length) return '';
  return steps.map((step) => {
    const action = step.status === 'rejected' ? copy.audit.eventRejected : copy.audit.eventApproved;
    const order = Number(step.sortOrder);
    return Number.isInteger(order) && order > 0 ? nativeCopy.stepNumber(order) + ' ' + action : action;
  }).join('、');
}

function openDetail(id) {
  router.push({ name: 'auditSubmission', params: { id } });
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
