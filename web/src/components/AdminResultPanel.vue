<template>
  <div class="stack result-panel">
    <ScoringActivitySelect :activities="activityOptions" :value="activity?.id || ''" :disabled="controlsBlocked" @change="selectActivity" />
    <ScoreDashboard :key="activity?.id + ':' + filters.viewMode" :source="dashboardSource" :filtered="hasResultFilter"
      :title="filters.viewMode === 'completion' || (canReadTasks && !canReadResults) ? ui.copy_9d954432df : ui.copy_1a5cfb71ab">
      <template #notice>
        <div v-if="notice.main" class="stack-tight" role="alert"><span class="notice-line">{{ notice.main }}</span><button type="button" class="btn-quiet" :disabled="loading.main || busy" @click="refresh">{{ personnel.dictionaryRetry }}</button></div>
      </template>
      <div class="result-summary">
        <div v-for="item in statFields" :key="item[0]" class="stack-tight"><span class="muted">{{ item[1] }}</span><strong class="stat-value">{{ stats[item[0]] || 0 }}</strong></div>
      </div>
    </ScoreDashboard>
    <section v-if="unknownSummary.visible" class="card stack unknown-summary">
      <div class="panel-head"><strong>{{ extension.unknownRatio.results.title }}</strong><span v-if="unknownSummary.hasWarning" class="chip chip-orange ui-static-badge">{{ extension.unknownRatio.results.violationLabel }} {{ unknownSummary.violationCount }}</span></div>
      <div class="unknown-summary-metrics">
        <div class="unknown-summary-metric"><strong>{{ unknownSummary.totalUnknownCount }}</strong><span>{{ extension.unknownRatio.results.unknownCount }}</span></div>
        <div class="unknown-summary-metric"><strong>{{ unknownSummary.totalEligibleCount }}</strong><span>{{ extension.unknownRatio.results.eligibleCount }}</span></div>
        <div class="unknown-summary-metric unknown-summary-metric-accent"><strong>{{ unknownSummary.totalPercent }}%</strong><span>{{ extension.unknownRatio.results.percent }}</span></div>
      </div>
      <article v-for="policy in unknownSummary.activityPolicies" :key="policy.policyId" class="list-row stack-tight">
        <div class="panel-head"><strong>{{ policy.label }}</strong><strong class="unknown-summary-percent" :class="`tone-${policy.progressTone}`">{{ policy.unknownPercent }}%</strong></div>
        <div class="unknown-summary-track"><div class="unknown-summary-fill" :class="`tone-${policy.progressTone}`" :style="{ width: policy.progressPercent + '%' }"></div></div>
        <div class="row row-wrap"><span class="muted">{{ extension.unknownRatio.results.unknownCount }} {{ policy.unknownCount }} · {{ extension.unknownRatio.results.eligibleCount }} {{ policy.unknownEligibleCount }}</span><span class="chip chip-blue ui-static-badge">{{ policy.limitText }}</span></div>
        <span v-if="policy.scorerCount" class="muted">{{ extension.unknownRatio.results.scorerViolationLabel }} {{ policy.violatingScorerCount }} / {{ policy.scorerCount }}</span>
      </article>
      <article v-for="row in unknownSummary.rows" :key="row.templateId" class="list-row stack-tight">
        <div class="panel-head"><strong>{{ row.templateName || ui.copy_5a49161fd7 }}</strong><strong class="unknown-summary-percent" :class="`tone-${row.progressTone}`">{{ row.unknownPercent }}%</strong></div>
        <div class="unknown-summary-track"><div class="unknown-summary-fill" :class="`tone-${row.progressTone}`" :style="{ width: row.progressPercent + '%' }"></div></div>
        <div class="row row-wrap"><span class="muted">{{ extension.unknownRatio.results.unknownCount }} {{ row.unknownCount }} · {{ extension.unknownRatio.results.eligibleCount }} {{ row.unknownEligibleCount }}</span><span v-for="limit in row.limits" :key="limit.scopeType + ':' + limit.maxPercent" class="chip chip-blue ui-static-badge">{{ extension.unknownRatio.scopes[limit.scopeType] }} ≤ {{ limit.maxPercent }}%</span></div>
      </article>
    </section>
    <section class="card stack">
      <strong>{{ ui.copy_fa119a1829 }}</strong>
      <div class="result-fields">
        <label v-if="!objectFilters" class="field"><span class="field-label">{{ ui.copy_7ee1272d5b }}</span><WrappingSelect :label="filters.department"><select class="field-input" :aria-label="ui.copy_7ee1272d5b" :value="filters.department" :disabled="controlsBlocked" @change="change('department', $event.target.value)"><option :value="all">{{ all }}</option><option v-for="row in departments" :key="row.id" :value="row.name">{{ row.name }}</option></select></WrappingSelect></label>
        <label v-if="!objectFilters" class="field"><span class="field-label">{{ ui.copy_c1965e0690 }}</span><WrappingSelect :label="filters.identity"><select class="field-input" :aria-label="ui.copy_c1965e0690" :value="filters.identity" :disabled="controlsBlocked" @change="change('identity', $event.target.value)"><option :value="all">{{ all }}</option><option v-for="row in identities" :key="row.id" :value="row.name">{{ row.name }}</option></select></WrappingSelect></label>
        <label v-if="!objectFilters" class="field">
          <span class="field-label">{{ ui.copy_303b7a8611 }}</span>
          <WrappingSelect :label="selectedWorkGroupLabel"><select class="field-input" :aria-label="ui.copy_303b7a8611" :value="filters.workGroup" :disabled="controlsBlocked" @change="changeGroup($event.target.value)">
            <option :value="all">{{ all }}</option>
            <DepartmentOptions :options="groupSelectOptions" />
          </select></WrappingSelect>
        </label>
        <label v-if="objectFilters" class="field"><span class="field-label">{{ extension.objectGroup }}</span><WrappingSelect :label="filters.groupName || all"><select class="field-input" :aria-label="extension.objectGroup" :value="filters.groupName || all" :disabled="controlsBlocked" @change="change('groupName', $event.target.value)"><option :value="all">{{ all }}</option><option v-for="name in objectGroups" :key="name" :value="name">{{ name }}</option></select></WrappingSelect></label>
        <label v-if="objectFilters" class="field"><span class="field-label">{{ extension.objectSource }}</span><WrappingSelect :label="!filters.sourceType || filters.sourceType === all ? all : sourceLabel(filters.sourceType)"><select class="field-input" :aria-label="extension.objectSource" :value="filters.sourceType || all" :disabled="controlsBlocked" @change="change('sourceType', $event.target.value)"><option :value="all">{{ all }}</option><option v-for="type in objectSources" :key="type" :value="type">{{ sourceLabel(type) }}</option></select></WrappingSelect></label>
        <label class="field"><span class="field-label">{{ ui.copy_27d5123777 }}</span><WrappingSelect :label="filters.viewMode === 'overview' ? ui.copy_a6f7e5f124 : ui.copy_9d954432df"><select class="field-input" :aria-label="ui.copy_27d5123777" :value="filters.viewMode" :disabled="controlsBlocked" @change="change('viewMode', $event.target.value)"><option v-if="canReadResults" value="overview">{{ ui.copy_a6f7e5f124 }}</option><option v-if="canReadTasks" value="completion">{{ ui.copy_9d954432df }}</option></select></WrappingSelect></label>
      </div>
      <label v-if="filters.viewMode === 'overview'" class="field">
        <span class="field-label">{{ ui.copy_caeab5d89c }}</span>
        <WrappingSelect :label="selectedSortLabel">
          <select class="field-input" :aria-label="ui.copy_caeab5d89c" :value="filters.sortMode" :disabled="controlsBlocked" @change="change('sortMode', $event.target.value)">
            <option v-for="item in sorts" :key="item[0]" :value="item[0]">{{ item[1] }}</option>
          </select>
        </WrappingSelect>
      </label>
      <button type="button" class="btn btn-secondary" :disabled="props.disabled || loading.main || busy" @click="refresh">{{ ui.copy_e15d9ac2ee }}</button>
      <span v-if="loading.main" class="muted" role="status"><AppLoading :text="ui.copy_be942e85d1" /></span>
    </section>
    <section v-if="visibleReports.length" class="card result-export-actions">
      <button v-for="item in visibleReports" :key="item[0]" type="button" class="btn btn-secondary"
        :disabled="blocked || !activity" @click="exportReport = item">{{ item[1] }}</button>
    </section>
    <section v-if="filters.viewMode === 'overview'" class="card stack">
      <strong>{{ ui.copy_e29aac1957 }}</strong>
      <div class="result-scroll list">
        <ScoringResultRow v-for="(row, index) in sortedRows" :key="row.targetId || row.id" :member="row" :rank="row.displayRank || index + 1" interactive :disabled="blocked" @open="openTarget(row)"><span v-if="!row.hasFinalScore && row.noFinalScoreReason" class="result-no-score-reason">{{ row.noFinalScoreReason }}</span><ScoringProgress v-if="count(row.expectedScorerCount) > 0 || safeSubmitted(row) > 0" :submitted="safeSubmitted(row)" :expected="count(row.expectedScorerCount)" inline /></ScoringResultRow>
        <span v-if="!loading.main && !notice.main && !sortedRows.length" class="empty-state">{{ ui.copy_8a479a4213 }}</span>
      </div>
    </section>
    <section v-if="filters.viewMode === 'overview' && state.target" ref="targetPanel" class="card stack">
      <div class="panel-head"><strong>{{ ui.targetScoresTitle(state.target.name) }} <span v-if="!targetObjectives.length && !loading.target && !notice.target" class="chip chip-blue ui-static-badge">{{ targetRows.length }}</span></strong><button type="button" class="btn-quiet" :disabled="busy" @click="closeTarget">{{ ui.copy_8ec888d575 }}</button></div>
      <div v-if="targetObjectives.length" class="stack objective-results">
        <div class="panel-head"><strong class="section-title break-all">{{ objective.title }}</strong><span class="chip chip-blue ui-static-badge">{{ targetObjectives.length }}</span></div>
        <div v-for="item in targetObjectives" :key="item.itemId" class="list-row person-summary-row">
          <span v-if="item.categoryName" class="chip chip-sky">{{ item.categoryName }}</span>
          <strong class="list-row-title">{{ item.name }}</strong>
          <div class="row row-wrap">
            <span class="chip ui-static-badge" :class="item.score == null ? 'chip-orange' : 'chip-blue'">{{ objective.currentScore }} {{ item.score ?? objective.missing }}</span>
            <span class="chip chip-sky ui-static-badge">{{ objective.weight }} {{ item.weight }}</span>
            <span v-if="item.score != null && item.contributionScore != null" class="chip chip-green ui-static-badge">{{ objective.weightedScore }} {{ item.contributionScore }}</span>
          </div>
        </div>
      </div>
      <div v-if="targetObjectives.length && (notice.target || (!loading.target && targetRows.length))" class="panel-head scorer-results-heading">
        <strong class="section-title">{{ ui.copy_b9b9929aee }}</strong>
        <span v-if="!notice.target" class="chip chip-blue ui-static-badge">{{ targetRows.length }}</span>
      </div>
      <div v-if="notice.target" class="stack-tight" role="alert"><span class="notice-line">{{ notice.target }}</span><button type="button" class="btn-quiet" :disabled="loading.target || busy" @click="retry('target')">{{ personnel.dictionaryRetry }}</button></div>
      <span v-if="loading.target" class="muted"><AppLoading :text="ui.copy_80c4bdb2f5" /></span>
      <div v-if="targetRows.length || (!targetObjectives.length && !loading.target && !notice.target)" class="result-scroll list">
        <div v-for="row in targetRows" :key="row.scorerKey" role="button" class="list-row result-record" :aria-disabled="blocked || loading.target || !!notice.target || !canView(row)" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" @click="!(blocked || loading.target || !!notice.target || !canView(row)) && (openDetail(row.recordId))">
          <span class="list-row-main stack-tight">
            <span class="panel-head">
              <strong><PersonLink :name="row.scorerName" :assignment-id="row.scorerAssignmentId || row.assignmentId" :person-id="row.scorerPersonId || row.personId" /></strong>
              <span class="chip" :class="statusClass(row)">{{ row.statusText }}</span>
            </span>
            <span class="row row-wrap">
              <span v-if="row.departmentText" class="chip chip-blue">{{ row.departmentText }}</span>
              <span v-if="row.workGroupText" class="chip chip-green">{{ row.workGroupText }}</span>
              <span v-if="row.identityText" class="chip chip-sky">{{ row.identityText }}</span>
              <span v-if="canView(row) && row.unknownEligibleCount > 0" class="chip chip-sky ui-static-badge">{{ extension.unknownRatio.results.percent }} {{ row.unknownPercent }}%</span>
            </span>
            <span v-if="canView(row) && row.submittedAt" class="muted">{{ formatListTime(row.submittedAt, row.submittedAtReviewStatus) }}</span>
          </span>
          <UiIcon v-if="canView(row)" name="chevron-right" />
        </div>
        <span v-if="!targetRows.length" class="empty-state">{{ ui.copy_600dad22eb }}</span>
      </div>
    </section>
    <section v-if="filters.viewMode === 'completion'" class="card stack">
      <strong>{{ ui.copy_1a978b0d52 }}</strong>
      <div class="list"><button v-for="row in sortedBoards" :key="row.groupName" type="button" class="list-row result-board" :class="{ selected: state.department === row.groupName }" :disabled="blocked" @click="openDepartment(row.groupName)"><span class="panel-head"><strong>{{ row.groupName }}</strong><strong class="stat-value">{{ Math.round(rate(row.completedCount, row.memberCount)) }}%</strong></span><ScoringProgress :submitted="count(row.completedCount)" :expected="count(row.memberCount)" count-only /></button></div>
      <span v-if="!loading.main && !notice.main && !sortedBoards.length" class="empty-state">{{ ui.copy_c3d0b2b161 }}</span>
    </section>
    <section v-if="filters.viewMode === 'completion' && state.department" ref="departmentPanel" class="card stack">
      <div class="panel-head"><strong>{{ state.department }}{{ ui.copy_49237813f2 }}</strong><button type="button" class="btn-quiet" :disabled="busy" @click="closeDepartment">{{ ui.copy_8ec888d575 }}</button></div>
      <div v-if="notice.department" class="stack-tight" role="alert"><span class="notice-line">{{ notice.department }}</span><button type="button" class="btn-quiet" :disabled="loading.department || busy" @click="retry('department')">{{ personnel.dictionaryRetry }}</button></div>
      <span v-if="loading.department" class="muted"><AppLoading :text="copy.common.loading" /></span>
      <div class="result-table-head"><strong>{{ ui.copy_b9b9929aee }}</strong><strong>{{ ui.copy_4727505bbd }}</strong><strong>{{ ui.copy_12b44cbb96 }}</strong><strong>{{ ui.copy_8aee737e64 }}</strong></div>
      <div v-for="row in departmentRows" :key="row.scorerKey" role="button" class="list-row result-table-row result-data-row" :aria-disabled="blocked || loading.department || !!notice.department" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" @click="!(blocked || loading.department || !!notice.department) && (openScorer(row))">
        <span class="stack-tight"><span class="cell-label">{{ ui.copy_b9b9929aee }}</span><strong><PersonLink :name="row.scorerName" :assignment-id="row.scorerAssignmentId || row.assignmentId" :person-id="row.scorerPersonId || row.personId" /></strong></span><span class="stack-tight"><span class="cell-label">{{ ui.copy_4727505bbd }}</span><AssignmentTags v-if="row.resultRole" :assignment="row.resultRole" :work-group-label="row.resultGroupLabel"><span>{{ messages.copy_2b4df49497 }}</span></AssignmentTags><span v-else>{{ row.detailText }}</span></span><span class="stack-tight"><span class="cell-label">{{ ui.copy_12b44cbb96 }}</span><ScoringProgress :submitted="count(row.submittedCount)" :expected="count(row.expectedCount)" /></span><span class="stack-tight"><span class="cell-label">{{ ui.copy_8aee737e64 }}</span><span class="chip" :class="row.pendingCount ? 'chip-orange' : 'chip-green'">{{ row.statusText }}</span></span>
      </div>
      <span v-if="!loading.department && !notice.department && !departmentRows.length" class="empty-state">{{ ui.copy_9f4c79680e }}</span>
    </section>
    <GlassDialog v-if="state.scorer" :title="messages.copy_abb0a3f46c.replace('{0}', state.scorer.scorerName)" :busy="busy" @close="closeScorer">
      <div class="stack">
        <div v-if="notice.scorer" class="stack-tight" role="alert"><span class="notice-line">{{ notice.scorer }}</span><button type="button" class="btn-quiet" :disabled="loading.scorer || busy" @click="retry('scorer')">{{ personnel.dictionaryRetry }}</button></div>
        <span v-if="loading.scorer" class="muted"><AppLoading :text="copy.common.loading" /></span>
        <div class="scorer-target-head"><strong>{{ objectMode ? extension.targets : ui.copy_00ed459adb }}</strong><strong>{{ ui.copy_4727505bbd }}</strong><strong>{{ ui.copy_8aee737e64 }}</strong></div>
        <div v-for="row in scorerRows" :key="row.targetId" role="button" class="list-row scorer-target-row result-data-row" :aria-disabled="blocked || loading.scorer || !!notice.scorer || !['submitted', 'inactive'].includes(row.status) || !row.recordId" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" @click="!(blocked || loading.scorer || !!notice.scorer || !['submitted', 'inactive'].includes(row.status) || !row.recordId) && (openDetail(row.recordId))"><span class="stack-tight"><span class="cell-label">{{ objectMode ? extension.targets : ui.copy_00ed459adb }}</span><strong><span v-if="objectMode">{{ row.targetName }}</span><PersonLink v-else :name="row.targetName" :assignment-id="row.targetAssignmentId || row.assignmentId" /></strong></span><span class="stack-tight"><span class="cell-label">{{ ui.copy_4727505bbd }}</span><AssignmentTags v-if="row.resultRole" :assignment="row.resultRole" :work-group-label="row.resultGroupLabel"><span>{{ messages.copy_2b4df49497 }}</span></AssignmentTags><span v-else>{{ row.detailText }}</span></span><span class="stack-tight"><span class="cell-label">{{ ui.copy_8aee737e64 }}</span><span class="chip" :class="statusClass(row)">{{ row.statusText }}</span></span></div>
        <span v-if="!loading.scorer && !notice.scorer && !scorerRows.length" class="empty-state">{{ ui.copy_11ca2ae839 }}</span>
      </div>
    </GlassDialog>
    <GlassDialog v-if="recordId" :title="ui.copy_0e17af2227" :busy="busy" @close="closeDetail">
      <div class="stack">
        <div v-if="notice.detail" class="stack-tight" role="alert"><span class="notice-line">{{ notice.detail }}</span><button type="button" class="btn-quiet" :disabled="loading.detail || busy" @click="readDetail">{{ personnel.dictionaryRetry }}</button></div>
        <span v-if="loading.detail" class="muted"><AppLoading :text="copy.common.loading" /></span>
        <template v-if="detail">
          <section class="list-row stack record-summary">
            <div class="result-fields" :class="{ 'record-with-role': detail.scorerRole }">
              <div class="stack-tight">
                <span class="muted">{{ ui.copy_b9b9929aee }}</span>
                <strong><PersonLink :name="detail.scorer.name" :assignment-id="detail.scorer.assignmentId" :person-id="detail.scorer.personId" /></strong>
                <AssignmentTags v-if="detail.scorerRole" :assignment="detail.scorerRole" :work-group-label="detail.scorerRole.workGroup" />
              </div>
              <div class="stack-tight"><span class="muted">{{ objectMode || detail.target.targetKind === 'object' ? extension.objectName : ui.copy_12cd162fda }}</span><strong><span v-if="objectMode || detail.target.targetKind === 'object'">{{ detail.target.name }}</span><PersonLink v-else :name="detail.target.name" :assignment-id="detail.target.assignmentId" :person-id="detail.target.personId" /></strong></div>
            </div>
            <div class="panel-head row-wrap">
              <span class="muted">{{ formatDetailTime(detail.submittedAt, detail.submittedAtReviewStatus) }}</span>
              <button v-if="canRevoke" type="button" class="btn btn-secondary btn-revoke ui-action-compact ui-action-danger" :disabled="blocked || loading.detail || !!notice.detail" @click="revoke">{{ ui.copy_96380cec9a }}</button>
            </div>
            <span v-if="detail.excludedByRequireAll" class="notice-line" role="status">{{ extension.unknownRatio.results.excludedRecordNotice }}</span>
            <span v-if="actionNotice" class="notice-line" role="alert">{{ actionNotice }}</span>
          </section>
          <section v-for="template in detail.templates" :key="template.templateId" class="list-row stack record-template">
            <strong>{{ template.templateName }}</strong>
            <div class="record-metrics">
              <span class="chip chip-blue ui-static-badge">{{ ui.copy_4675a7e226 }}<strong>{{ template.allUnknown ? extension.unknownRatio.fill.notScored : template.score }}</strong></span>
              <span class="chip chip-sky ui-static-badge">{{ ui.copy_30e235fb56 }}<strong>{{ template.weight }}</strong></span>
              <span class="chip chip-green ui-static-badge">{{ ui.copy_01fb465b6e }}<strong>{{ template.allUnknown ? extension.unknownRatio.fill.notScored : template.weightedScore }}</strong></span>
            </div>
            <div v-if="template.unknownEligibleCount" class="row row-wrap">
              <span class="chip chip-sky ui-static-badge">{{ extension.unknownRatio.results.unknownCount }} {{ template.unknownCount }}</span>
              <span class="chip chip-sky ui-static-badge">{{ extension.unknownRatio.results.eligibleCount }} {{ template.unknownEligibleCount }}</span>
              <span class="chip chip-sky ui-static-badge">{{ extension.unknownRatio.results.percent }} {{ template.unknownPercent }}%</span>
              <span v-for="rule in template.unknownRatioRules || []" :key="rule.scopeType" class="chip chip-blue ui-static-badge">{{ extension.unknownRatio.scopes[rule.scopeType] }} ≤ {{ rule.maxPercent }}%</span>
            </div>
            <article v-for="question in template.questions" :key="question.questionIndex" class="detail-question stack-tight">
              <div class="panel-head">
                <strong>{{ question.question }}</strong>
                <span v-if="question.isUnknown" class="chip chip-orange">{{ extension.unknownRatio.results.unknownSelected }}</span>
                <span v-else class="chip chip-blue ui-static-badge ui-static-badge--score">{{ question.score }} / {{ question.maxValue }}</span>
              </div>
              <div class="panel-head row-wrap">
                <span v-if="question.weight != null" class="chip chip-sky ui-static-badge">{{ extension.unknownRatio.results.questionWeight }} {{ question.weight }}</span>
                <button v-if="question.scoreLabel" type="button" class="btn-quiet" :disabled="busy" :aria-expanded="question.expanded" @click="toggleDescription(question, $event.currentTarget)">{{ question.expanded ? ui.copy_1e28fe0260 : ui.copy_b66760c55a }}</button>
              </div>
              <span v-if="question.scoreLabel && question.expanded" class="score-label-box preserve-lines">{{ question.scoreLabel }}</span>
            </article>
          </section>
        </template>
      </div>
    </GlassDialog>
    <GlassDialog v-if="exportReport" :title="exportReport[1]" :busy="busy" compact @close="exportReport = null">
      <div class="result-export-formats">
        <span v-if="exportNotice" class="notice-line" role="alert">{{ exportNotice }}</span>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="download('csv')">{{ messages.copy_7ffcbc33aa }}</button>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="download('excel')">{{ messages.copy_5503123f4c }}</button>
      </div>
    </GlassDialog>
  </div>
</template>
<script setup>
import ScoringActivitySelect from './ScoringActivitySelect.vue';
import ScoreDashboard from './ScoreDashboard.vue';
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import ui from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import messages from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/resultBehavior.js';
import dashboardCopy from '@/locales/zh-CN/shared/scoreDashboard.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import personnel from '@/locales/zh-CN/shared/adminPersonnel.js';
import copy from '@/locales/zh-CN/index.js';
import GlassDialog from './GlassDialog.vue';
import WrappingSelect from './WrappingSelect.vue';
import DepartmentOptions from './DepartmentOptions.vue';
import ScoringResultRow from './ScoringResultRow.vue';
import AssignmentTags from './AssignmentTags.vue';
import pickerMessages from '@/locales/zh-CN/shared/personnelPicker.js';
import { groupLabels } from '@/shared/workGroupLabels.js';
import objective from '@/locales/zh-CN/shared/objectiveScoring.js';
import ScoringProgress from './ScoringProgress.vue';
import UiIcon from './UiIcon.vue';
import { callApi, createLocalError, errorText, requireSuccess } from '@/runtime/api.js';
import feedback from '@/locales/zh-CN/shared/requestFeedback.js';
import { session } from '@/runtime/session.js';
import { hasAdminCapability } from '@/runtime/adminCapabilities.js';
import { formatListTime, formatDetailTime, getSystemTimezoneConfig } from '@/runtime/dateTime.js';
import { confirmAction, showToast } from '@/runtime/notify.js';
import { downloadTable } from '@/runtime/tableFiles.js';
const props = defineProps({ state: { type: Object, required: true }, profile: Object, disabled: Boolean });
const emit = defineEmits(['busy']);
const state = props.state, filters = state.filters, all = messages.copy_31d4595959;
const activity = ref(null), departments = ref([]), identities = ref([]), groups = ref([]), stats = ref({}), rows = ref([]), boards = ref([]);
const completionRows = ref([]), targetRows = ref([]), departmentRows = ref([]), scorerRows = ref([]), recordId = ref(''), detail = ref(null);
const targetPanel = ref(null), departmentPanel = ref(null), busy = ref(false), actionNotice = ref(''), exportReport = ref(null), exportNotice = ref('');
const loading = reactive({ main: false, target: false, department: false, scorer: false, detail: false });
const notice = reactive({ main: '', target: '', department: '', scorer: '', detail: '' });
const seq = { main: 0, target: 0, department: 0, scorer: 0, detail: 0 };
const requests = new Set();
let disposed = false, initialized = false;
const scope = () => [session.context?.organizationId, session.context?.contextId].join('|');
const stamp = channel => scope() + JSON.stringify([activity.value?.id, filters, { target: state.target?.id, department: state.department, scorer: state.scorer?.scorerKey, detail: recordId.value }[channel]]);
const controlsBlocked = computed(() => props.disabled || loading.main || busy.value || !!notice.main || state.pending);
const blocked = computed(() => controlsBlocked.value || Object.values(notice).some(Boolean));
const canExport = computed(() => hasAdminCapability(props.profile, 'scoring.results_export', 'scoring.results.export'));
const canExportTasks = computed(() => hasAdminCapability(props.profile, 'scoring.results_export', 'scoring.tasks.export'));
const canReadResults = computed(() => hasAdminCapability(props.profile, 'scoring.results', 'scoring.results.read'));
const canReadTasks = computed(() => hasAdminCapability(props.profile, 'scoring.results', 'scoring.tasks.read'));
const canRevoke = computed(() => hasAdminCapability(props.profile, 'scoring.results_revoke', 'scoring.results.revoke'));
const objectMode = computed(() => activity.value?.targetKind === 'object');
const objectFilters = computed(() => objectMode.value && filters.viewMode !== 'completion');
const objectGroups = ref([]), objectSources = ref([]);
const sourceLabel = value => extension.sourceTypes[value] || extension.customObjects;
const statFields = computed(() => filters.viewMode === 'completion'
  ? [['totalMembers', dashboardCopy.scorerTotal], ['completedMembers', dashboardCopy.scorerDone]]
  : [['totalMembers', objectMode.value ? extension.objectTotal : dashboardCopy.targetTotal],
    ['scoredMembers', objectMode.value ? extension.objectScored : dashboardCopy.targetScored],
    ['recordCount', ui.copy_4b11a94d96], ['completedMembers', dashboardCopy.scoringCompleted]]);
const allSorts = [['score_desc', ui.copy_60c630a885], ['name_asc', ui.copy_99f2be3030], ['department_asc', ui.copy_d379421477], ['workGroup_asc', ui.copy_8438adbb77]];
const sorts = computed(() => objectFilters.value ? allSorts.slice(0, 2) : allSorts);
const selectedSortLabel = computed(() => sorts.value.find(([mode]) => mode === filters.sortMode)?.[1] || '');
const reports = [['overview', ui.copy_03f903662b], ['detail', ui.copy_8b73330188], ['completion', ui.copy_779db553f1]];
const visibleReports = computed(() => reports.filter(([type]) => type === 'completion' ? canExportTasks.value : canExport.value));
const count = value => Math.max(0, Math.floor(Number(value) || 0));
const noFinalScoreReason = (row, hasFinalScore) => {
  if (hasFinalScore) return '';
  if (row.objectiveItems?.some(item => item.score == null)) return objective.missingResult;
  if (row.finalScoreStatus === 'evaluations_incomplete') return extension.unknownRatio.results.evaluationsIncomplete({ evaluationCount: Math.max(1, Math.floor(Number(row.missingComponentCount) || 1)) });
  return '';
};
const rate = (submitted, expected) => Math.max(0, Math.min(100, expected ? submitted / expected * 100 : 100));
const safeSubmitted = row => count(row.expectedScorerCount) ? Math.min(count(row.expectedScorerCount), count(row.submittedScorerCount)) : count(row.submittedScorerCount);
const canView = row => canReadResults.value && ['completed', 'inactive'].includes(row.status) && !!row.recordId;
const statusClass = row => ['completed', 'submitted'].includes(row.status) ? 'chip-green' : row.status === 'inactive' ? 'chip-sky' : 'chip-orange';
const scoped = computed(() => props.profile?.authorizationAccess?.mode === 'enforced');
const departmentGroups = computed(() => {
  const names = new Map(departments.value.map(row => [row.id, row.name]));
  return groups.value.map(row => ({ name: row.name, departmentName: names.get(row.departmentId) || row.departmentName }));
});
function withResultGroups(items, groupOf) {
  const options = departmentGroups.value;
  const labels = groupLabels(options.concat(items.map(groupOf)), pickerMessages.groupWithDepartment);
  return items.map((row, index) => ({ ...row, resultGroupLabel: labels[options.length + index] }));
}
const groupOptions = computed(() => {
  const options = new Map();
  for (const { name, departmentName } of departmentGroups.value) {
    if (!departmentName || !name || (filters.department !== all && departmentName !== filters.department)) continue;
    const id = filters.department === all ? JSON.stringify([departmentName, name]) : name;
    options.set(id, { id, name, departmentName });
  }
  return [...options.values()];
});
const groupSelectOptions = computed(() => {
  const labels = groupLabels(groupOptions.value, pickerMessages.groupWithDepartment);
  return groupOptions.value.map((row, index) => ({ ...row, name: labels[index] }));
});
const selectedWorkGroupLabel = computed(() => groupSelectOptions.value.find(item => item.id === filters.workGroup)?.name || filters.workGroup);
function changeGroup(id) {
  if (controlsBlocked.value) return;
  if (id === all) return change('workGroup', all);
  const group = groupOptions.value.find(item => item.id === id);
  if (!group) return;
  filters.department = group.departmentName;
  return change('workGroup', group.name);
}
const targetObjectives = computed(() => {
  if (!state.target || !canReadResults.value || notice.main || loading.main) return [];
  const current = rows.value.find(row => (row.targetId || row.id) === state.target.id);
  return Array.isArray(current?.objectiveItems) ? current.objectiveItems : [];
});
const resultFilterKeys = computed(() => objectFilters.value ? ['groupName', 'sourceType'] : ['department', 'identity', 'workGroup']);
const hasResultFilter = computed(() => resultFilterKeys.value.some(key => filters[key] && filters[key] !== all));
const sortedRows = computed(() => {
  const members = objectFilters.value ? rows.value : withResultGroups(rows.value, row => ({ name: row.workGroup, departmentName: row.department }));
  const list = members.filter(row => resultFilterKeys.value.every(key => !filters[key] || filters[key] === all || (row[key] || '') === filters[key])).slice().sort((a, b) => {
    if (filters.sortMode === 'score_desc') {
      const aHas = a.hasFinalScore !== false && a.finalScore != null && Number.isFinite(Number(a.finalScore));
      const bHas = b.hasFinalScore !== false && b.finalScore != null && Number.isFinite(Number(b.finalScore));
      if (aHas !== bHas) return aHas ? -1 : 1;
      return (Number(b.finalScore) || 0) - (Number(a.finalScore) || 0);
    }
    const key = { name_asc: 'name', department_asc: 'department', workGroup_asc: 'workGroup' }[filters.sortMode] || 'name';
    return String(a[key] || '').localeCompare(String(b[key] || ''), 'zh-CN') || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
  });
  let rank = 0;
  return list.map(row => ({ ...row, displayRank: row.hasFinalScore === false ? 0 : ++rank }));
});
const dashboardSource = computed(() => {
  const mode = filters.viewMode;
  if (!activity.value || props.disabled || loading.main || notice.main || stats.value.totalMembers == null) return null;
  if (mode === 'completion' ? !canReadTasks.value : !canReadResults.value) return null;
  return {
    mode, objectMode: objectMode.value, stats: stats.value,
    rows: mode === 'overview' ? sortedRows.value : [],
    departments: mode === 'completion' ? boards.value : [],
    scorerRows: mode === 'completion' ? completionRows.value : []
  };
});
function numberValue(value) { const number = Number(value); return Number.isFinite(number) ? number : 0; }
function percentValue(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }
function buildUnknownSummary(sourceValue) {
  const source = sourceValue && typeof sourceValue === 'object' ? sourceValue : {};
  const templateLevelScopes = ['record', 'scorer_category', 'all_scorers'];
  const byTemplate = new Map();
  for (const group of Array.isArray(source.templates) ? source.templates : []) {
    const templateId = String(group.templateId || '').trim();
    if (!templateId) continue;
    if (!byTemplate.has(templateId)) {
      byTemplate.set(templateId, { templateId, templateName: String(group.templateName || '').trim(), recordCount: 0, unknownCount: 0, unknownEligibleCount: 0, recordsAboveRecordLimit: 0, limits: new Map(), violated: false });
    }
    const row = byTemplate.get(templateId);
    row.recordCount += numberValue(group.recordCount);
    row.unknownCount += numberValue(group.unknownCount);
    row.unknownEligibleCount += numberValue(group.unknownEligibleCount);
    row.recordsAboveRecordLimit += numberValue(group.recordsAboveRecordLimit);
    for (const scope of Array.isArray(group.scopes) ? group.scopes : []) {
      const scopeType = String(scope?.scopeType || '');
      if (!templateLevelScopes.includes(scopeType)) continue;
      const limit = numberValue(scope.maxPercent);
      if (limit > 0) row.limits.set(scopeType + ':' + limit, { scopeType, maxPercent: limit });
    }
    if (row.recordsAboveRecordLimit > 0) row.violated = true;
  }
  const policyList = Array.isArray(source.policies) ? source.policies : [];
  const rows = Array.from(byTemplate.values()).filter(row => row.unknownEligibleCount > 0).map(row => {
    const percent = row.unknownEligibleCount ? percentValue(row.unknownCount / row.unknownEligibleCount * 100) : 0;
    const limits = Array.from(row.limits.values()).sort((left, right) =>
      left.maxPercent - right.maxPercent || templateLevelScopes.indexOf(left.scopeType) - templateLevelScopes.indexOf(right.scopeType));
    const minimumLimit = limits.length ? limits[0].maxPercent : 0;
    const overLimit = row.violated || (minimumLimit > 0 && percent > minimumLimit);
    const nearLimit = !overLimit && minimumLimit > 0 && percent >= minimumLimit * 0.8;
    return {
      templateId: row.templateId,
      templateName: row.templateName,
      unknownCount: row.unknownCount,
      unknownEligibleCount: row.unknownEligibleCount,
      unknownPercent: percent,
      progressPercent: percentValue(minimumLimit > 0 ? Math.max(0, Math.min(100, percent / minimumLimit * 100)) : Math.max(0, Math.min(100, percent))),
      progressTone: overLimit ? 'danger' : (nearLimit ? 'warning' : 'normal'),
      limits
    };
  }).sort((left, right) => left.templateName.localeCompare(right.templateName, 'zh-CN'));
  const activityPolicies = policyList.filter(item => item && item.scopeType === 'scorer_activity_total').map(item => {
    const percent = numberValue(item.unknownPercent);
    const limit = numberValue(item.maxPercent);
    const violating = numberValue(item.violatingScorerCount);
    return {
      policyId: String(item.policyId || 'scorer_activity_total'),
      label: extension.unknownRatio.scopes.all_scorers,
      unknownCount: numberValue(item.unknownCount),
      unknownEligibleCount: numberValue(item.unknownEligibleCount),
      unknownPercent: percentValue(percent),
      limitText: extension.unknownRatio.policy.summary.scorerActivityTotal({ maxPercent: limit }),
      scorerCount: numberValue(item.scorerCount),
      violatingScorerCount: violating,
      progressPercent: percentValue(limit > 0 ? Math.max(0, Math.min(100, percent / limit * 100)) : Math.max(0, Math.min(100, percent))),
      progressTone: violating > 0 ? 'danger' : (limit > 0 && percent >= limit * 0.8 ? 'warning' : 'normal')
    };
  });
  const totals = rows.reduce((result, row) => ({
    unknownCount: result.unknownCount + row.unknownCount,
    unknownEligibleCount: result.unknownEligibleCount + row.unknownEligibleCount
  }), { unknownCount: 0, unknownEligibleCount: 0 });
  const policyViolations = policyList
    .filter(item => item && ['scorer_total', 'scorer_activity_total'].includes(item.scopeType))
    .reduce((sum, item) => sum + Math.max(0, numberValue(item.violatingScorerCount)), 0);
  const policyRecordViolations = policyList
    .filter(item => item && !['scorer_total', 'scorer_activity_total'].includes(item.scopeType))
    .reduce((sum, item) => sum + Math.max(0, numberValue(item.recordsAboveLimit)), 0);
  const legacyRecordViolations = Array.from(byTemplate.values()).reduce((sum, row) => sum + row.recordsAboveRecordLimit, 0);
  const violationCount = policyViolations + policyRecordViolations + legacyRecordViolations;
  return {
    visible: rows.length > 0 || activityPolicies.length > 0,
    rows,
    activityPolicies,
    totalUnknownCount: totals.unknownCount,
    totalEligibleCount: totals.unknownEligibleCount,
    totalPercent: totals.unknownEligibleCount ? percentValue(totals.unknownCount / totals.unknownEligibleCount * 100) : 0,
    violationCount,
    hasWarning: violationCount > 0
  };
}
const unknownSummary = computed(() => buildUnknownSummary(stats.value.unknownRatio));
const sortedBoards = computed(() => boards.value.slice().sort((a, b) => rate(b.completedCount, b.memberCount) - rate(a.completedCount, a.memberCount) || String(a.groupName).localeCompare(String(b.groupName), 'zh-CN')));
function payload(dataType, extra = {}, withFilters = true) { return { activityId: activity.value.id, timezone: getSystemTimezoneConfig().offset, dataType, ...(withFilters ? { filters: objectMode.value && dataType !== 'completion' && extra.reportType !== 'completion' ? { groupName: filters.groupName || all, sourceType: filters.sourceType || all } : { department: filters.department, identity: filters.identity, workGroup: filters.workGroup } } : {}), ...extra }; }
async function request(name, data, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  const entry = { controller, timer }; requests.add(entry);
  try { const result = await callApi(name, data, { signal: controller.signal }); return options.acceptFailure ? result : requireSuccess(result); }
  catch (error) {
    if (!disposed && controller.signal.aborted) throw createLocalError(feedback.readTimeout);
    if ((name === 'getScoreResults' || name === 'exportScoreResults') && error?.statusCode === 409 && error.code === 'results_changed') {
      throw createLocalError(dashboardCopy.resultChanged(name === 'exportScoreResults'));
    }
    throw error;
  }
  finally { clearTimeout(timer); requests.delete(entry); }
}
async function read(channel, data, apply) {
  const id = ++seq[channel], expected = stamp(channel); loading[channel] = true;
  const current = () => !disposed && id === seq[channel] && expected === stamp(channel);
  try { const result = await request('getScoreResults', data); if (!current()) return false; apply(result); notice[channel] = ''; return true; }
  catch (error) {
    if (current()) {
      if (channel === 'main' && scoped.value) clearScopedChoices();
      notice[channel] = errorText(error, messages.copy_c59ab1ce4a);
    }
    return false;
  }
  finally { if (current()) loading[channel] = false; }
}
function array(value) { if (!Array.isArray(value)) throw new Error(); return value; }
function clearChannel(channel) { seq[channel]++; loading[channel] = false; notice[channel] = ''; }
function closeDetail() { if (busy.value) return; clearChannel('detail'); recordId.value = ''; detail.value = null; actionNotice.value = ''; }
function closeScorer() { if (busy.value) return; closeDetail(); clearChannel('scorer'); state.scorer = null; scorerRows.value = []; }
function closeTarget() { if (busy.value) return; closeDetail(); clearChannel('target'); state.target = null; targetRows.value = []; }
function closeDepartment() { if (busy.value) return; closeScorer(); clearChannel('department'); state.department = ''; departmentRows.value = []; }
const activityOptions = ref([]);
async function selectActivity(id){if(controlsBlocked.value || id===activity.value?.id)return;closeTarget();closeDepartment();state.activityId=id;rows.value=[];boards.value=[];stats.value={};objectGroups.value=[];objectSources.value=[];Object.assign(filters,{department:all,identity:all,workGroup:all,groupName:all,sourceType:all,sortMode:'score_desc'});await refresh();}
let choicesReady = false;
function clearScopedChoices() {
  choicesReady = false;
  departments.value = []; identities.value = []; groups.value = [];
  rows.value = []; boards.value = []; stats.value = {};
}
function collectScopedChoices(result) {
  const sources = filters.viewMode === 'overview' ? array(result.overviewRows) : array(result.scorerCompletionRows || []);
  const values = key => Array.from(new Set(sources.map(row => row[key]).filter(Boolean)));
  departments.value = Array.from(new Set([...values('department'), ...(result.completionBoards?.departments || []).map(row => row.groupName).filter(Boolean)]))
    .map(name => ({ id: name, name }));
  identities.value = values('identity').map(name => ({ id: name, name }));
  groups.value = sources.filter(row => row.workGroup).map(row => ({ name: row.workGroup, departmentName: row.department }));
  choicesReady = true;
}
async function initialize() {
  const id = ++seq.main, expected = scope(); loading.main = true;
  if (scoped.value) clearScopedChoices();
  try {
    const results = await Promise.all(scoped.value
      ? [request('listAccessibleScoreActivities', {purpose:canReadResults.value?'results':'tasks'}), { departments: [] }, { identities: [] }, { workGroups: [] }]
      : [request('listAccessibleScoreActivities',{purpose:canReadResults.value?'results':'tasks'}),...['listDepartments','listIdentities','listWorkGroups'].map(name=>request(name,{}))]);
    if (disposed || id !== seq.main || expected !== scope()) return false;
    const [directory, dep, identity, group] = results;
    activityOptions.value=array(directory.list);const current={activity:directory.list.find(row=>row.id===state.activityId) || directory.list.find(row=>row.isCurrent) || directory.list[0] || null};
    const nextDepartments = array(dep.departments), nextIdentities = array(identity.identities), nextGroups = array(group.workGroups);
    if (current.activity !== null && (!current.activity?.id || !current.activity.name)) throw new Error();
    if (state.activityId && state.activityId !== current.activity?.id) { Object.assign(filters,{department:all,identity:all,workGroup:all,groupName:all,sourceType:all}); state.target = null; state.department = ''; state.scorer = null; rows.value = []; boards.value = []; stats.value = {}; targetRows.value = []; departmentRows.value = []; scorerRows.value = []; recordId.value = ''; detail.value = null; for (const channel of ['target', 'department', 'scorer', 'detail']) clearChannel(channel); }
    state.activityId = current.activity?.id || '';
    activity.value = current.activity; departments.value = nextDepartments; identities.value = nextIdentities; groups.value = nextGroups;
    initialized = true; notice.main = ''; return true;
  } catch (error) { if (!disposed && id === seq.main && expected === scope()) notice.main = errorText(error, messages.copy_c59ab1ce4a); return false; }
  finally { if (!disposed && id === seq.main && expected === scope()) loading.main = false; }
}
async function readMain(nocache = false) {
  if (!canReadResults.value && !canReadTasks.value) return true;
  if (filters.viewMode === 'overview' && !canReadResults.value) filters.viewMode = 'completion';
  if (filters.viewMode === 'completion' && !canReadTasks.value) filters.viewMode = 'overview';
  if (!sorts.value.some(([mode]) => mode === filters.sortMode)) filters.sortMode = sorts.value[0][0];
  if (!activity.value) { rows.value = []; boards.value = []; stats.value = {}; notice.main = ''; state.pending = false; return true; }
  const scopedPeople = scoped.value && !objectFilters.value;
  const unfiltered = { department: all, identity: all, workGroup: all };
  const narrowed = () => Object.keys(unfiltered).some(key => filters[key] !== all);
  if (scopedPeople && narrowed() && (!choicesReady || nocache)) {
    const ok = await read('main', payload(filters.viewMode, { nocache, filters: unfiltered }), collectScopedChoices);
    if (!ok || disposed) return false;
    if (!departments.value.some(row => row.name === filters.department)) filters.department = all;
    if (!identities.value.some(row => row.name === filters.identity)) filters.identity = all;
    if (filters.department === all || !groupOptions.value.some(row => row.name === filters.workGroup)) filters.workGroup = all;
  }
  return read('main', payload(filters.viewMode, { nocache }), result => {
    const next = filters.viewMode === 'overview' ? array(result.overviewRows) : array(result.completionBoards?.departments);
    if (!result.stats || typeof result.stats !== 'object') throw new Error();
    if (filters.viewMode === 'overview') rows.value = next.map(row => {
      const hasFinalScore = row.hasFinalScore !== false && row.finalScore != null && Number.isFinite(Number(row.finalScore));
      return { ...row, hasFinalScore, finalScore: hasFinalScore ? Number(row.finalScore) : null, noFinalScoreReason: noFinalScoreReason(row, hasFinalScore) };
    }); else boards.value = next;
    completionRows.value = filters.viewMode === 'completion' && Array.isArray(result.scorerCompletionRows) ? result.scorerCompletionRows : [];
    stats.value = result.stats;
    if (objectMode.value) { objectGroups.value = result.filterOptions?.objectGroups || Array.from(new Set(next.map(row => row.groupName).filter(Boolean))); objectSources.value = result.filterOptions?.sourceTypes || Array.from(new Set(next.map(row => row.sourceType || 'custom'))); }
    if (scopedPeople && !narrowed()) collectScopedChoices(result);
  });
}
async function readTarget() {
  if (!canReadResults.value || !state.target || !activity.value) return true;
  return read('target', payload('targetRecords', { targetId: state.target.id }, false), result => {
    targetRows.value = withResultGroups(array(result.targetRecordRows), row => ({
      name: row.scorerHistoricalAssignmentUnavailable ? '' : row.scorerWorkGroup || row.workGroup,
      departmentName: row.scorerDepartment
    })).map(row => ({
      ...row,
      status: row.excludedByRequireAll ? 'inactive' : row.status,
      departmentText: row.scorerHistoricalAssignmentUnavailable ? messages.historicalAssignmentUnavailable : row.scorerDepartment || messages.copy_0fe86822a1,
      identityText: row.scorerHistoricalAssignmentUnavailable ? '' : row.scorerIdentityCategory || row.scorerIdentity || messages.copy_ad183b164d,
      workGroupText: row.resultGroupLabel
    }));
  });
}
async function readDepartment() {
  if (!canReadTasks.value || !state.department || !activity.value) return true;
  return read('department', payload('completion', { departmentName: state.department }), result => {
    departmentRows.value = withResultGroups(array(result.scorerCompletionRows), row => ({
      name: row.scorerHistoricalAssignmentUnavailable ? '' : row.workGroup, departmentName: row.department || state.department
    })).map(row => {
      const pendingCount = Math.max(count(row.expectedCount) - count(row.submittedCount), 0);
      return {
        ...row, pendingCount,
        resultRole: row.scorerHistoricalAssignmentUnavailable ? null : { identity: row.identity, workGroup: row.workGroup },
        detailText: messages.historicalAssignmentUnavailable,
        statusText: pendingCount ? messages.copy_8d112a0e5f : messages.copy_2220286f1c
      };
    });
  });
}
async function readScorer() {
  if (!canReadTasks.value || !state.scorer || !activity.value) return true;
  return read('scorer', payload('scorerTargets', { scorerKey: state.scorer.scorerKey }, false), result => {
    const items = array(result.scorerTargetRows);
    const targets = objectMode.value ? items : withResultGroups(items, row => ({
      name: row.targetHistoricalAssignmentUnavailable ? '' : row.targetWorkGroup, departmentName: row.targetDepartment
    }));
    scorerRows.value = targets.map(row => ({
      ...row,
      resultRole: objectMode.value || row.targetHistoricalAssignmentUnavailable ? null : {
        department: row.targetDepartment, identity: row.targetIdentityCategory || row.targetIdentity, workGroup: row.targetWorkGroup
      },
      detailText: objectMode.value ? [row.targetGroupName || row.groupName, sourceLabel(row.targetSourceType || row.sourceType)].filter(Boolean).join(' / ') : messages.historicalAssignmentUnavailable
    }));
  });
}
async function toggleDescription(question, button) {
  question.expanded = !question.expanded;
  if (!question.expanded) return;
  await nextTick();
  if (button.isConnected && question.expanded) button.closest('.detail-question')?.scrollIntoView({ block: 'nearest' });
}
async function readDetail() {
  if (!canReadResults.value || !recordId.value || !activity.value) return false;
  return read('detail', payload('recordDetail', { recordId: recordId.value }, false), result => {
    const value = result.recordDetail;
    if (value?.recordId !== recordId.value || !value.scorer || !value.target) throw new Error();
    const row = targetRows.value.find(item => item.recordId === value.recordId);
    const showRole = row && row.scorerName && targetRows.value.some(other =>
      other.scorerKey !== row.scorerKey && other.scorerName === row.scorerName);
    detail.value = {
      ...value,
      scorerRole: showRole ? { department: row.departmentText, identity: row.identityText, workGroup: row.workGroupText } : null,
      templates: array(value.templates).map(template => {
        const questions = array(template.questions).map(question => ({ ...question, expanded: false }));
        const allUnknown = questions.length > 0 && template.unknownCount === questions.length
          && questions.every(question => question.isUnknown === true);
        return { ...template, questions, allUnknown };
      })
    };
  });
}
async function refresh() {
  if (busy.value || loading.main || props.disabled) return;
  if (!await initialize()) return;
  const ok = await readMain(true); if (!ok || disposed) return;
  const target = await readTarget(), department = await readDepartment(), scorer = await readScorer();
  if (!disposed && target && department && scorer) state.pending = false;
}
async function retry(channel) { if (state.pending) return refresh(); return { target: readTarget, department: readDepartment, scorer: readScorer }[channel]?.(); }
async function change(key, value) {
  if (controlsBlocked.value) return; closeTarget(); closeDepartment(); filters[key] = value;
  if (key === 'department') filters.workGroup = all;
  if (key === 'viewMode' && scoped.value) clearScopedChoices();
  else stats.value = {};
  await readMain();
}
async function openTarget(row) {
  if (blocked.value) return; closeTarget(); state.target = { id: row.targetId || row.id, name: row.name }; await readTarget(); await nextTick(); if (!disposed) targetPanel.value?.scrollIntoView({ block: 'nearest' });
}
async function openDepartment(name) {
  if (blocked.value) return; if (state.department === name) { closeDepartment(); return; } closeDepartment(); state.department = name; await readDepartment(); await nextTick(); if (!disposed) departmentPanel.value?.scrollIntoView({ block: 'nearest' });
}
async function openScorer(row) { if (blocked.value) return; closeScorer(); state.scorer = { scorerKey: row.scorerKey, scorerName: row.scorerName }; await readScorer(); }
async function openDetail(id) { if (blocked.value || !id || !canReadResults.value) return; closeDetail(); recordId.value = id; await readDetail(); }
async function download(format) {
  if (busy.value || blocked.value || !activity.value || !exportReport.value || !(exportReport.value[0] === 'completion' ? canExportTasks.value : canExport.value)) return;
  const expected = scope(), report = exportReport.value[0]; busy.value = true; exportNotice.value = '';
  try {
    const { dataType, nocache, ...data } = payload('', { reportType: report, format });
    const result = await request('exportScoreResults', data, { acceptFailure: true });
    if (disposed || expected !== scope()) return;
    if (result?.status === 'too_large') { exportNotice.value = extension.exportTooLarge({ rowCount: Math.max(0, Math.floor(Number(result.rowCount) || 0)), maxAllowed: Math.max(0, Math.floor(Number(result.maxAllowed) || 0)) }); return; }
    requireSuccess(result);
    if (typeof result.fileContent !== 'string' || !result.fileContent || typeof result.fileName !== 'string' || !result.fileName || !['xlsx', 'csv'].includes(result.extension)) throw new Error();
    downloadTable(result.fileContent, result.fileName, result.extension); exportReport.value = null;
  } catch (error) { if (!disposed && expected === scope()) exportNotice.value = errorText(error, messages.copy_2b61466286); }
  finally { if (!disposed && expected === scope()) busy.value = false; }
}
async function revoke() {
  if (blocked.value || loading.detail || notice.detail || !canRevoke.value || !detail.value?.recordId) return;
  const expected = scope(), target = { id: detail.value.recordId, scorer: detail.value.scorer.name, name: detail.value.target.name };
  const current = () => !disposed && expected === scope(); busy.value = true; actionNotice.value = '';
  try {
    const accepted = await confirmAction({ title: messages.copy_a000713b84, body: target.scorer + ' → ' + target.name + '\n' + messages.copy_7647264e2a, confirmText: messages.copy_d6c748ac95, cancelText: messages.copy_4b213fd88a, danger: true });
    if (!accepted || !current() || props.disabled || !canRevoke.value) return;
    await request('revokeScoreRecord', { recordId: target.id }); if (!current()) return;
    state.pending = true; recordId.value = ''; detail.value = null; clearChannel('detail');
    const main = await readMain(true), targetOk = await readTarget(), department = await readDepartment(), scorer = await readScorer();
    if (!current()) return;
    if (main && targetOk && department && scorer) state.pending = false;
    else showToast(messages.copy_d08849e510);
  } catch (error) { if (current()) actionNotice.value = errorText(error, messages.copy_8351ecc192); }
  finally { if (current()) busy.value = false; }
}
watch(busy, value => emit('busy', value), { flush: 'sync' });
watch(() => props.disabled, value => { if (!value && !initialized) refresh(); }, { immediate: true });
onBeforeUnmount(() => { disposed = true; for (const channel of Object.keys(seq)) seq[channel]++; for (const entry of requests) { clearTimeout(entry.timer); entry.controller.abort(); } requests.clear(); emit('busy', false); });
</script>
<style scoped>
.result-summary, .result-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-field-gap); width: 100%; }
.result-summary { column-gap: 0; text-align: center; font-variant-numeric: tabular-nums; }
.result-summary > div { padding-inline: var(--ui-inline-gap); overflow-wrap: anywhere; }
.result-summary > div:nth-child(even) { border-left: var(--ui-field-border); }
.result-summary .stat-value { font-size: var(--ui-type-section); line-height: var(--ui-leading-heading); }
.result-export-actions { display: flex; flex-wrap: wrap; gap: var(--ui-inline-gap); }
.result-export-actions > .btn { flex: 1 1 100%; min-width: 0; }
@media (min-width: 520px) {
  .result-export-actions > .btn {
    flex-basis: calc(8em + var(--ui-control-padding-x) + var(--ui-control-padding-x) + var(--ui-inline-gap));
    width: auto;
  }
}
.result-export-formats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-inline-gap); }
.result-export-formats > .notice-line { grid-column: 1 / -1; }
.unknown-summary-metrics { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--ui-inline-gap); }
.unknown-summary-metric { display:flex;flex-direction:column;gap:var(--ui-label-gap);padding:var(--ui-compact-padding-y) var(--ui-compact-padding-x);border:var(--ui-field-border);border-radius:var(--ui-field-radius);background:var(--ui-field-bg); }
.unknown-summary-metric strong { font-size:var(--ui-type-section);line-height:var(--ui-leading-heading);font-variant-numeric:tabular-nums; }
.unknown-summary-metric span { color:var(--ui-text-muted);font-size:var(--ui-type-meta);line-height:var(--ui-leading-body); }
.unknown-summary-metric-accent { border-color:var(--ui-blue-400);background:var(--ui-chip-blue-bg); }
.unknown-summary-metric-accent strong { color:var(--ui-blue-800); }
.unknown-summary-percent { color:var(--ui-blue-700);font-size:var(--ui-type-value);font-variant-numeric:tabular-nums; }
.unknown-summary-percent.tone-warning { color:var(--ui-chip-orange-text); }
.unknown-summary-percent.tone-danger { color:var(--ui-danger); }
.unknown-summary-track { width:100%;height:6px;flex:none;overflow:hidden;border-radius:999px;background:var(--ui-field-border); }
.unknown-summary-fill { height:100%;border-radius:inherit;background:var(--ui-compact-primary-bg); }
.unknown-summary-fill.tone-warning { background:linear-gradient(90deg,var(--ui-chip-orange-border),var(--ui-chip-orange-text)); }
.unknown-summary-fill.tone-danger { background:linear-gradient(90deg,var(--ui-chip-orange-border),var(--ui-danger)); }
.result-export-formats > .btn { min-width: 0; }
.stat-value { font-size: var(--ui-type-dialog); color: var(--ui-blue-700); }
.result-scroll { max-height: var(--ui-result-list-max-height); overflow-y: auto; overscroll-behavior: contain; }
.result-record, .result-board, .result-data-row { width: 100%; text-align: left; cursor: pointer; }
.result-record[aria-disabled="true"], .result-data-row[aria-disabled="true"] { cursor: default; }
.result-record { align-items: center; }
.result-record[aria-disabled="false"]:is(:hover, :focus-visible) { background: var(--ui-option-selected-bg); border-color: var(--ui-blue-400); }
.result-board { flex-direction: column; align-items: stretch; }
.result-board .stat-value { flex: none; white-space: nowrap; }
.panel-head { gap: var(--ui-inline-gap); margin: 0; min-width: 0; overflow-wrap: anywhere; }
.panel-head > .btn-quiet, .panel-head > .chip { flex: none; }
.result-table-head, .scorer-target-head { display: none; }
.result-data-row { display: block; overflow-wrap: anywhere; }
.result-data-row > .stack-tight { display: grid; grid-template-columns: minmax(0, 0.7fr) minmax(0, 1.3fr); gap: var(--ui-field-gap); width: 100%; min-width: 0; align-items: center; text-align: right; padding-block: var(--ui-field-gap); border-bottom: var(--ui-list-border); }
.result-data-row > .stack-tight:last-child { border-bottom: 0; }
.result-data-row .cell-label { text-align: left; }
.result-data-row .chip { justify-self: end; align-self: flex-start; }
.cell-label { font-size: var(--ui-type-caption); color: var(--ui-text-muted); }
.result-no-score-reason { color: var(--ui-text-muted); font-size: var(--ui-type-caption); line-height: var(--ui-leading-relaxed); overflow-wrap: anywhere; }
.record-summary, .record-template { overflow-wrap: anywhere; background: var(--ui-card-bg); border-color: var(--ui-line-blue); }
.record-summary .result-fields > div, .detail-question { padding: var(--ui-list-padding-y) var(--ui-list-padding-x); border-radius: var(--ui-list-radius); border: var(--ui-field-border); background: var(--ui-field-bg); }
.record-summary .result-fields > div { background: var(--ui-option-selected-bg); color: var(--ui-blue-800); }
.record-summary .record-with-role { grid-template-columns: minmax(0, 1fr); }
.record-summary .record-with-role > div { flex-flow: row wrap; align-items: center; column-gap: var(--ui-inline-gap); }
.record-with-role .assignment-tags { flex-basis: 100%; }
.record-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ui-inline-gap); }
.record-metrics strong { font-size: var(--ui-type-value); font-variant-numeric: tabular-nums; }
.record-metrics .chip { flex-direction: column; gap: var(--ui-label-gap); text-align: center; }
.record-template .chip, .result-record .chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.record-summary .assignment-tags :deep(.chip), .result-data-row .assignment-tags :deep(.chip),
.result-data-row .stack-tight > strong, .result-record .chip, .record-template > strong { text-wrap: balance; }
.detail-question .panel-head > strong, .result-record .panel-head > strong { min-width: 0; }
.detail-question .panel-head:first-child { align-items: flex-start; }
.detail-question .panel-head > .chip, .result-record .panel-head > .chip { flex-shrink: 0; max-width: 55%; }
.preserve-lines { white-space: pre-wrap; }
.score-label-box { padding: var(--ui-list-padding-y) var(--ui-list-padding-x); border-radius: var(--ui-compact-radius); color: var(--ui-text-body); background: var(--ui-result-label-bg); border: var(--ui-result-label-border); font-size: var(--ui-type-meta); line-height: var(--ui-leading-relaxed); }
.list-row.stack { align-items: stretch; }
.record-summary .btn-secondary { width: auto; min-width: var(--ui-result-revoke-min-width); min-height: var(--ui-compact-height); padding: var(--ui-compact-padding-y) var(--ui-compact-padding-x); }
.detail-question .btn-quiet { width: auto; }
.result-record .list-row-main { min-width: 0; overflow-wrap: anywhere; }
.result-fields .field-input { min-width: 0; width: 100%; }
section { scroll-margin-top: var(--ui-navbar-height); }
@media (max-width: 519px) {
  .result-data-row .assignment-tags { justify-content: flex-end; }
  .record-metrics { display: flex; flex-wrap: wrap; }
  .record-metrics .chip { flex: 1 0 auto; padding-inline: var(--ui-label-gap); }
  .record-metrics strong { max-width: 100%; }
}
@media (min-width: 520px) {
  .result-table-head, .result-table-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) minmax(calc(7.5 * var(--ui-type-body)), 1.2fr) minmax(calc(4 * var(--ui-type-body)), 0.7fr); gap: var(--ui-inline-gap); }
  .scorer-target-head, .scorer-target-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.7fr) minmax(0, 0.7fr); gap: var(--ui-inline-gap); }
  .result-table-head, .scorer-target-head { padding-inline: var(--ui-list-padding-x); border-inline: 1px solid transparent; }
  .result-data-row > .stack-tight { display: flex; flex-direction: column; align-items: stretch; border: 0; padding: 0; text-align: left; }
  .result-data-row .cell-label { display: none; }
}
</style>
