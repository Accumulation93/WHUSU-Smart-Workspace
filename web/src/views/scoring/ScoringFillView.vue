<template>
  <div class="page stack score-page" :class="{ 'score-page-editable': form && !form.readOnly && !review && !loading }"
    :style="{ '--score-keyboard-height': keyboardHeight + 'px', '--score-inset-bottom': viewportInset + 'px' }">
    <WorkspaceHero
      :page-name="scoreCopy.copy_0c1a3a9fd9 + ' · ' + scoreCopy.copy_1f4d77229c"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />

    <section class="card"><ScoringActivitySelect contained :activities="activities" :value="activity.id || String(route.query.activityId || '')" :disabled="loading || submitting" @change="switchActivity" /></section>

    <section v-if="loading" class="card">
      <div class="empty-state"><AppLoading :text="copy.common.loading" /></div>
    </section>

    <div v-else-if="form" class="score-workspace stack">
      <section class="card score-info-grid">
        <div v-for="(person, index) in [form.scorer || {}, target]" :key="index" class="glass-panel stack-tight">
          <span class="muted">{{ index ? (person.targetKind === 'object' ? extension.targets : scoreCopy.copy_12cd162fda) : scoreCopy.copy_b9b9929aee }}</span>
          <h2 class="score-person-name break-all"><span v-if="person.targetKind === 'object'">{{ person.name }}</span><PersonLink v-else :name="person.name" :assignment-id="person.assignmentId" :person-id="person.personId" /></h2>
          <span v-if="person.targetKind === 'object' && person.groupName" class="chip chip-blue">{{ person.groupName }}</span>
          <span v-if="person.targetKind === 'object' && person.description" class="muted break-all">{{ person.description }}</span>
          <span v-if="person.historicalAssignmentUnavailable" class="chip chip-orange">{{ scoreCopy.historicalAssignmentUnavailable }}</span>
          <AssignmentTags v-else-if="person.targetKind !== 'object'" :assignment="assignmentFor(person)" />
        </div>
      </section>

      <section v-if="form.rule?.unknownRatioPolicies?.length" class="card stack-tight">
        <strong>{{ extension.unknownRatio.results.applicableLimitsTitle }}</strong>
        <div class="row row-wrap"><span v-for="policy in form.rule.unknownRatioPolicies" :key="policy.policyId || policy.scopeType" class="chip chip-blue ui-static-badge">{{ extension.unknownRatio.scopes[policy.scopeType] }} ≤ {{ policy.maxPercent }}%</span></div>
      </section>

      <p v-if="review && !submissionFeedback" class="notice-line" role="status">{{ reviewMessage }}</p>
      <p v-if="form.readOnly" class="notice-line">
        {{ copy.scoring.readOnlyNotice }}
        <span v-if="form.readOnlyReason === 'historical_snapshot_degraded'"> {{ copy.scoring.readOnlyReason }}</span>
      </p>

      <section class="card stack score-question-panel">
        <div class="info-head">
          <span class="section-title">{{ scoreCopy.copy_ad5ba99be4 }}</span>
          <span v-if="form.readOnlyReason === 'historical_snapshot_degraded'" class="chip chip-orange">{{ scoreCopy.historicalReadOnlyShort }}</span>
        </div>
        <p v-if="form.readOnly && !questions.length" class="empty-state">{{ scoreCopy.historicalRecordEmpty }}</p>

        <div v-for="group in questionGroups" :key="group.templateId" class="stack">
          <div class="panel-head">
            <span class="field-label break-all">{{ group.templateName }}</span>
          </div>
          <div v-if="group.unknownRatioRules.length" class="row row-wrap"><span v-for="rule in group.unknownRatioRules" :key="rule.scopeType" class="chip chip-blue ui-static-badge">{{ extension.unknownRatio.scopes[rule.scopeType] }} ≤ {{ rule.maxPercent }}%</span></div>
          <div class="list score-question-list">
            <div v-for="question in group.questions" :key="question.id" :ref="element => questionElements[question.id] = element" class="list-row score-question" :class="{ 'score-question-current': !form.readOnly && !review && !keyboardCollapsed && currentQuestion?.id === question.id }" @click="focusQuestion(question)" @keydown="physicalKey($event, question)">
              <div class="list-row-main stack-tight">
                <span class="ui-question-heading">
                  <span class="ui-static-badge ui-static-badge--index">{{ questions.indexOf(question) + 1 }}</span>
                  <span class="list-row-title ui-question-title">{{ question.question }}</span>
                  <span v-if="!degradedHistory && question.maxValue != null && question.maxValue !== ''" class="ui-static-badge ui-static-badge--score">{{ scoreCopy.scoreValue.replace('{value}', question.maxValue) }}</span>
                </span>
                <span v-if="!degradedHistory && question.scoreLabel" class="soft score-description-text">{{ question.scoreLabel }}</span>
                <span v-if="!degradedHistory" class="soft score-rule-line">
                  <span v-if="question.isDiscrete">{{ extension.scoreOptions.template.preview({ scores: scoreOptionsTool.formatScoreOptions(question.scoreOptions) }) }}</span>
                  <span v-else>{{ scoreCopy.scoreRangeText(question.minValue, question.maxValue) }}</span>
                  <span>{{ extension.unknownRatio.fill.questionWeight }}{{ question.questionWeight }}</span>
                  <template v-if="!question.isDiscrete">
                    <span>{{ scoreCopy.startScore(question.startValue) }}</span>
                    <span>{{ scoreCopy.scoreStep(question.stepValue) }}</span>
                  </template>
                </span>
              </div>
              <div class="score-value-row" @focusin="focusAnswer($event, question)">
              <div v-if="hasConflict(question)" class="row row-wrap score-comparison" role="status">
                <span class="chip chip-orange">{{ reviewCopy.latest }} {{ reviewScore(question, baseline, unknownBaseline) }}</span>
                <span class="chip chip-blue">{{ reviewCopy.draft }} {{ reviewScore(question, answers, unknownAnswers) }}</span>
              </div>
                <span v-if="answerError?.question.id === question.id" class="score-answer-error" role="alert">{{ answerError.message }}</span>
                <div v-if="question.isDiscrete && !form.readOnly" class="discrete-score-options">
                  <button v-for="option in question.scoreOptions" :key="option" type="button" class="btn btn-secondary discrete-score-option compact-choice" :class="{ 'discrete-score-selected': !unknownAnswers[question.id] && answers[question.id] === scoreOptionsTool.formatScoreNumber(option) }" :disabled="editingBlocked" :aria-pressed="!unknownAnswers[question.id] && answers[question.id] === scoreOptionsTool.formatScoreNumber(option)" @click.stop="chooseDiscrete(question, scoreOptionsTool.formatScoreNumber(option))">{{ scoreOptionsTool.formatScoreNumber(option) }}</button>
                </div>
                <span v-if="!form.readOnly && unknownAnswers[question.id]" class="chip chip-sky" :class="{ 'score-unknown-value': !question.isDiscrete }">{{ extension.unknownRatio.fill.selected }}</span>
                <input
                  v-if="!form.readOnly && !question.isDiscrete && !unknownAnswers[question.id]"
                  class="field-input score-input"
                  type="text"
                  inputmode="none"
                  :aria-label="question.question"
                  :aria-invalid="answerError?.question.id === question.id"
                  :min="question.minValue"
                  :max="question.maxValue"
                  :step="question.stepValue"
                  :disabled="form.readOnly || editingBlocked"
                  :value="answers[question.id]"
                  :placeholder="scoreCopy.copy_c30bcbbda9"
                  @input="onAnswerInput(question, $event)"
                />
                <span v-else-if="form.readOnly && unknownAnswers[question.id]" class="value">{{ extension.unknownRatio.fill.selected }}</span>
                <span v-else-if="form.readOnly" class="value">{{ answers[question.id] === '' ? scoreCopy.historicalScoreUnavailable : scoreCopy.scoreValue.replace('{value}', answers[question.id]) }}</span>
                <button
                  v-if="!form.readOnly && question.allowUnknown"
                  type="button"
                  class="btn-quiet unknown-answer-button"
                  :disabled="editingBlocked"
                  :aria-pressed="!!unknownAnswers[question.id]"
                  @click.stop="toggleUnknown(question)"
                >{{ unknownAnswers[question.id] ? extension.unknownRatio.fill.cancel : extension.unknownRatio.fill.select }}</button>
                <span v-if="!form.readOnly && !review && !question.isDiscrete && currentQuestion?.id === question.id && answerError?.question.id !== question.id" class="chip chip-blue">{{ keyboardCollapsed ? scoreCopy.copy_fa906e8178 : scoreCopy.copy_ea2892fd15 }}</span>
              </div>
            </div>
          </div>
          <div v-if="!degradedHistory && questionGroups.length > 1" class="panel-head summary-line">
            <span class="muted">{{ scoreCopy.copy_3e5a801039 }}</span>
            <ScoreSummaryValue :summary="group.summary" />
          </div>
          <div v-if="!degradedHistory && group.summary.unknownCount && group.unknownRatioRules.length" class="panel-head unknown-ratio-line">
            <span class="muted">{{ extension.unknownRatio.fill.ratio }}</span>
            <strong>{{ group.summary.unknownCount }} / {{ group.summary.unknownEligibleCount }}（{{ group.summary.unknownPercent }}%）</strong>
          </div>
        </div>
      </section>

      <section v-if="!degradedHistory && questions.length" class="card stack score-summary">
        <span class="section-title">{{ scoreCopy.copy_b3cbc0c509 }}</span>
        <div v-if="questionGroups.length > 1" class="stack-tight">
          <div v-for="group in questionGroups" :key="group.templateId" class="panel-head summary-line">
            <span class="break-all">{{ group.templateName }}</span>
            <ScoreSummaryValue :summary="group.summary" />
          </div>
        </div>
        <div class="panel-head summary-line">
          <span>{{ scoreCopy.copy_75113404bc }}</span>
          <ScoreSummaryValue :summary="summaries.total" />
        </div>
      </section>

      <button v-if="review" type="button" class="btn btn-primary" :disabled="submitting" @click="reviewAction">
        {{ reviewLabel }}
      </button>
      <button v-else-if="!form.readOnly && questions.length" type="button" class="btn btn-primary" :disabled="editingBlocked" @click="submit">
        {{ submitting ? copy.scoring.submitting : scoreCopy.copy_4d39b37cc5 }}
      </button>
    </div>

    <section v-else class="card stack">
      <div class="empty-state">{{ loadNotice || copy.scoring.loadFailed }}</div>
      <button type="button" class="btn btn-primary" @click="load">{{ scoreCopy.retryLoad }}</button>
      <button type="button" class="btn btn-secondary" @click="goBack">
        {{ copy.scoring.actionBackToTasks }}
      </button>
    </section>
    <GlassDialog v-if="submissionFeedback" compact :title="feedbackTitle" @close="dismissFeedback">
      <p class="dialog-desc break-all" role="alert">{{ submissionFeedback }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="dismissFeedback">{{ review ? copy.common.cancel : copy.common.confirm }}</button>
        <button v-if="review" type="button" class="btn btn-primary" @click="reviewAction">{{ reviewLabel }}</button>
      </template>
    </GlassDialog>
    <ScoreKeyboard v-if="form && !form.readOnly && !review && !loading && currentQuestion" :question="currentQuestion" :value="String(answers[currentQuestion.id] ?? '')" :unknown="!!unknownAnswers[currentQuestion.id]" :index="currentIndex" :count="questions.length" :collapsed="keyboardCollapsed" :disabled="editingBlocked" @height="resizeKeyboard" @collapse="keyboardCollapsed = true" @expand="focusQuestion(currentQuestion)" @navigate="navigateQuestion" @input="inputKey" @quick="chooseQuick" @submit="submit" @keydown="physicalKey" />
    <footer class="page-footer"><div class="footer-name">{{ copy.common.appName }}</div><div class="footer-org">{{ copy.common.organizationName }}</div></footer>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import GlassDialog from '@/components/GlassDialog.vue';
import ScoreKeyboard from '@/components/ScoreKeyboard.vue';
import ScoringActivitySelect from '@/components/ScoringActivitySelect.vue';
import AssignmentTags from '@/components/AssignmentTags.vue';
import { assignmentFor } from '@/runtime/scoringAssignment.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import feedbackCopy from '@/locales/zh-CN/shared/requestFeedback.js';
import { scoreKey } from '@/runtime/scoringInput.js';
import { scoringActivityLocation } from '@/runtime/scoringNavigation.js';
import scoreOptionsTool from '@/shared/scoringScoreOptions.js';
import { scoreFillSummary, unknownLimitReview } from '@/shared/scoreFillSummary.js';
import { reviewScoreRevision, scoreReviewValue } from '@/shared/scoreRevisionReview.js';
import ScoreSummaryValue from '@/components/ScoreSummaryValue.vue';
import copy from '@/locales/zh-CN/index.js';
import scoreCopy from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { formatTemplate } from '@/runtime/audit.js';
import { confirmAction } from '@/runtime/notify.js';
import { roleLabelOf, session } from '@/runtime/session.js';
import { formatAbsoluteDate } from '@/runtime/dateTime.js';

const route = useRoute();
const router = useRouter();

const form = ref(null);
const loading = ref(true);
const submitting = ref(false);
const submissionFeedback = ref('');
let rejectedQuestion = null;
const review = ref(null);
const reviewCopy = extension.scoreReview;
const revisionLoaded = ref(false);
const editingBlocked = computed(() => submitting.value || !!review.value || !!submissionFeedback.value);
const feedbackTitle = computed(() => review.value?.payload ? feedbackCopy.unknownTitle
  : revisionLoaded.value ? copy.common.notice : feedbackCopy.incompleteTitle);
const reviewLabel = computed(() => review.value?.revision ? reviewCopy.check
  : review.value?.payload ? feedbackCopy.refreshAction : copy.scoring.actionBackToTasks);
const reviewMessage = computed(() => !review.value?.payload ? review.value?.message || copy.scoring.revisionConflict
  : submitting.value ? feedbackCopy.checkingWriteResult : feedbackCopy.writeResultUnknown);
const activities = ref([]);
const loadNotice = ref('');
const answers = ref({});
const unknownAnswers = ref({});
const baseline = ref({});
const unknownBaseline = ref({});
const answerError = ref(null);
const keyboardHeight = ref(0);
const viewportInset = ref(0);
const keyboardCollapsed = ref(false);
const currentIndex = ref(0);
const questionElements = {};
const questions = computed(() => form.value?.templateBundle?.questions || []);
const currentQuestion = computed(() => questions.value[currentIndex.value]);
function comparableScore(value) {
  const text = String(value ?? '').trim();
  return text && Number.isFinite(Number(text)) ? Number(text) : text;
}
function isUnknownAnswer(question, selected) {
  return question.allowUnknown === true && !!selected[question.id];
}
function changedAnswer(question) {
  const unknown = isUnknownAnswer(question, unknownAnswers.value);
  return unknown !== isUnknownAnswer(question, unknownBaseline.value)
    || (!unknown && comparableScore(answers.value[question.id]) !== comparableScore(baseline.value[question.id]));
}
const dirty = computed(() => !!form.value && !form.value.readOnly && questions.value.some(changedAnswer));
function hasConflict(question) {
  return question.reviewConflict && changedAnswer(question);
}
function reviewScore(question, scores, unknown) {
  if (isUnknownAnswer(question, unknown)) return extension.unknownRatio.fill.selected;
  return scores[question.id] ? scoreCopy.scoreValue.replace('{value}', scores[question.id]) : '';
}
let generation = 0;
let disposed = false;
const scope = () => [session.context?.organizationId, session.context?.contextId, route.params.id, route.query.activityId].join('|');

const activity = computed(() => (form.value && form.value.currentActivity) || {});
const target = computed(() => (form.value && form.value.target) || {});
const existingRecord = computed(() => (form.value && form.value.existingRecord) || null);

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

const questionGroups = computed(() => {
  const questions = (form.value && form.value.templateBundle && form.value.templateBundle.questions) || [];
  const groups = [];
  const index = new Map();
  questions.forEach((question) => {
    const key = question.templateId || question.templateName || 'default';
    if (!index.has(key)) {
      index.set(key, {
        templateId: key,
        summary: summaries.value.groups.get(key),
        templateName: question.templateName || '',
        weight: question.templateWeight === undefined ? null : question.templateWeight,
        unknownRatioRules: Array.isArray(question.templateUnknownRatioRules) ? question.templateUnknownRatioRules : [],
        questions: []
      });
      groups.push(index.get(key));
    }
    index.get(key).questions.push(question);
  });
  return groups;
});

const degradedHistory = computed(() => form.value?.readOnlyReason === 'historical_snapshot_degraded'
  || !!form.value?.templateBundle?.degraded);
const summaries = computed(() => scoreFillSummary(questions.value, (question, index) => {
  const unknown = !!unknownAnswers.value[question.id];
  const score = answers.value[question.id];
  return { unknown, score: !unknown && (form.value?.readOnly || !answerIssue(question, index, score)) ? score : null };
}, scoreCopy, extension.unknownRatio.fill.notScored, form.value?.readOnly));

let trackedQuestion = null;
let jumpBehavior = 'instant';
let revealFrame = 0;
function currentControl(element, id) {
  return unknownAnswers.value[id]
    ? element?.querySelector('.unknown-answer-button')
    : element?.querySelector('input, .discrete-score-selected') || element?.querySelector('.discrete-score-option');
}

function revealQuestion(element, control) {
  if (!element || !control) return;
  const style = getComputedStyle(element);
  const header = document.querySelector('.shell-bar')?.getBoundingClientRect().bottom || 0;
  const top = Math.max(header, parseFloat(style.scrollMarginTop));
  const available = window.innerHeight - top - parseFloat(style.scrollMarginBottom);
  const content = element.querySelector('.list-row-main');
  const row = control.closest('.score-value-row');
  const options = control.closest('.discrete-score-options');
  if (options && options.scrollHeight > options.clientHeight) {
    const box = options.getBoundingClientRect();
    const choice = control.getBoundingClientRect();
    if (choice.top < box.top) options.scrollTop += choice.top - box.top;
    else if (choice.bottom > box.bottom) options.scrollTop += choice.bottom - box.bottom;
  }
  const room = Math.floor(available - element.offsetHeight + content.offsetHeight);
  element.style.setProperty('--score-question-space', room + 'px');
  if (element.offsetHeight <= available) {
    window.scrollBy({ top: element.getBoundingClientRect().top - top, behavior: jumpBehavior });
    return;
  }
  const anchor = row && row.offsetHeight <= available ? row : control;
  const error = row?.querySelector('.score-answer-error');
  if (anchor === control && error && control.matches('.discrete-score-option')) {
    error.scrollIntoView({ block: 'start', behavior: jumpBehavior });
    return;
  }
  anchor.scrollIntoView({ block: anchor === row ? 'end' : 'nearest', behavior: jumpBehavior });
}

function scheduleReveal() {
  if (revealFrame || !trackedQuestion || disposed) return;
  revealFrame = requestAnimationFrame(() => {
    revealFrame = 0;
    if (!trackedQuestion || disposed || keyboardCollapsed.value || editingBlocked.value || currentQuestion.value !== trackedQuestion) return;
    const element = questionElements[trackedQuestion.id];
    const active = document.activeElement;
    revealQuestion(element, element?.contains(active) ? active : currentControl(element, trackedQuestion.id));
  });
}
function viewportChanged() {
  const screen = window.visualViewport;
  viewportInset.value = screen?.scale === 1 ? Math.max(0, window.innerHeight - screen.height - screen.offsetTop) : 0;
  scheduleReveal();
}
function manualScroll(event) {
  if (!trackedQuestion || event.target?.closest?.('.score-controls')) return;
  trackedQuestion = null;
  if (jumpBehavior === 'smooth') window.scrollTo({ top: window.scrollY, behavior: 'instant' });
}

function focusAnswer(event, question) {
  if (currentQuestion.value === question && !keyboardCollapsed.value) return;
  if (!event.target.matches('input, :focus-visible')) return;
  focusQuestion(question, { scroll: false });
  scheduleReveal();
}

async function focusQuestion(question, { scroll = true, selectScore = false, animate = true } = {}) {
  if (form.value?.readOnly || editingBlocked.value) return;
  const index = questions.value.indexOf(question);
  if (index < 0) return;
  trackedQuestion = question;
  jumpBehavior = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant';
  currentIndex.value = index;
  keyboardCollapsed.value = false;
  if (!scroll) return;
  await nextTick();
  if (disposed || editingBlocked.value || currentQuestion.value !== question || trackedQuestion !== question) return;
  const element = questionElements[question.id];
  element.querySelector('.list-row-main').scrollTop = 0;
  const control = currentControl(element, question.id);
  control?.focus({ preventScroll: true });
  if (selectScore && control?.tagName === 'INPUT') control.select();
  revealQuestion(element, control);
}
function resizeKeyboard(height) {
  keyboardHeight.value = height;
  scheduleReveal();
}
function navigateQuestion(delta) {
  const question = questions.value[currentIndex.value + delta];
  if (question) focusQuestion(question);
}
function clearAnswerError(question) {
  if (answerError.value?.question.id === question.id) {
    answerError.value = null;
    scheduleReveal();
  }
}
function inputKey(key) {
  if (editingBlocked.value || form.value?.readOnly || !currentQuestion.value || currentQuestion.value.isDiscrete) return;
  const id = currentQuestion.value.id;
  clearAnswerError(currentQuestion.value);
  const input = questionElements[id]?.querySelector('input');
  const wasUnknown = unknownAnswers.value[id];
  const replace = wasUnknown || (key !== '-' && input && input.selectionStart === 0 && input.selectionEnd === input.value.length);
  if (input && replace) input.setSelectionRange(input.value.length, input.value.length);
  unknownAnswers.value = { ...unknownAnswers.value, [id]: false };
  answers.value = { ...answers.value, [id]: scoreKey(replace ? '' : answers.value[id], key) };
  if (wasUnknown) focusQuestion(currentQuestion.value);
}
function chooseQuick(value) {
  if (editingBlocked.value || form.value?.readOnly || !currentQuestion.value || currentQuestion.value.isDiscrete) return;
  clearAnswerError(currentQuestion.value);
  unknownAnswers.value = { ...unknownAnswers.value, [currentQuestion.value.id]: false };
  answers.value = { ...answers.value, [currentQuestion.value.id]: value };
  if (currentIndex.value < questions.value.length - 1) navigateQuestion(1);
  else focusQuestion(currentQuestion.value);
}
function chooseDiscrete(question, value) {
  if (editingBlocked.value || form.value?.readOnly || !question.isDiscrete) return;
  unknownAnswers.value = { ...unknownAnswers.value, [question.id]: false };
  answers.value = { ...answers.value, [question.id]: value };
  clearAnswerError(question);
  focusQuestion(question);
}
function physicalKey(event, question = currentQuestion.value) {
  if (editingBlocked.value || form.value?.readOnly || event.ctrlKey || event.metaKey || event.altKey) return;
  const isInput = event.target.tagName === 'INPUT';
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || (isInput && event.key === 'Enter')) {
    if (question !== currentQuestion.value) focusQuestion(question, { scroll: false });
    event.preventDefault();
    if (event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey)) navigateQuestion(-1);
    else if (event.key === 'Enter' && currentIndex.value === questions.value.length - 1) submit();
    else navigateQuestion(1);
  } else if (!isInput && !question.isDiscrete && (/^[\d.-]$/.test(event.key) || event.key === 'Backspace')) {
    if (question !== currentQuestion.value) focusQuestion(question, { scroll: false });
    event.preventDefault(); inputKey(event.key === 'Backspace' ? 'backspace' : event.key);
  }
}

function onAnswerInput(question, event) {
  if (editingBlocked.value || form.value?.readOnly || question.isDiscrete) return;
  clearAnswerError(question);
  unknownAnswers.value = { ...unknownAnswers.value, [question.id]: false };
  answers.value = Object.assign({}, answers.value, { [question.id]: event.target.value });
}

function toggleUnknown(question) {
  if (editingBlocked.value || form.value?.readOnly || question.allowUnknown !== true) return;
  const index = questions.value.indexOf(question);
  if (index < 0) return;
  const selected = !unknownAnswers.value[question.id];
  unknownAnswers.value = { ...unknownAnswers.value, [question.id]: selected };
  clearAnswerError(question);
  const next = selected && questions.value[index + 1];
  focusQuestion(next || question, { selectScore: !selected });
}

function goWorkRole() {
  router.push({ name: 'workRole' });
}

function goBack() {
  router.push({ name: 'scoringTasks', ...scoringActivityLocation(route, activity.value.id || route.query.activityId) });
}

function switchActivity(id) {
  if (loading.value || submitting.value || !activities.value.some(row => row.id === id)) return;
  router.push({ name: 'scoringTasks', ...scoringActivityLocation(route, id) });
}

function seedAnswers(result, comparison) {
  form.value = result;
  answerError.value = null;
  const seeded = {};
  const seededUnknown = {};
  const merged = {};
  const mergedUnknown = {};
  questions.value.forEach((question, index) => {
    const row = comparison?.rows[index];
    const id = question.id;
    question.questionWeight = Number(question.questionWeight) || 1;
    question.isDiscrete = scoreOptionsTool.storedScoreOptions(question.scoreOptions).length > 0;
    question.reviewConflict = !!row?.conflict;
    seeded[id] = question.isUnknown ? '' : String(question.score ?? '');
    seededUnknown[id] = question.isUnknown === true;
    merged[id] = row?.keepDraft ? answers.value[id] : seeded[id];
    mergedUnknown[id] = row?.keepDraft ? unknownAnswers.value[id] : seededUnknown[id];
  });
  answers.value = merged;
  unknownAnswers.value = mergedUnknown;
  baseline.value = seeded;
  unknownBaseline.value = seededUnknown;
  currentIndex.value = comparison ? Math.max(0, comparison.index)
    : Math.max(0, questions.value.findIndex(q => !seededUnknown[q.id] && seeded[q.id] === ''));
  keyboardCollapsed.value = false;
}

async function load() {
  const request = ++generation;
  const expected = scope();
  const current = () => !disposed && request === generation && expected === scope();
  loading.value = true;
  loadNotice.value = '';
  try {
    const [directory, result] = await Promise.all([
      callApi('listAccessibleScoreActivities', {}).then(requireSuccess),
      callApi('getScoreFormData', { targetId: route.params.id, activityId: String(route.query.activityId || '') })
    ]);
    if (!current()) return;
    if (!Array.isArray(directory.list)) throw new Error();
    activities.value = directory.list;
    if (result.status !== 'success') {
      form.value = null;
      loadNotice.value = errorText(result, copy.scoring.loadFailed);
      return;
    }
    const endDate = String(result.currentActivity?.endDate || '').slice(0, 10);
    const ended = Boolean(result.existingRecord && /^\d{4}-\d{2}-\d{2}$/.test(endDate)
      && formatAbsoluteDate(new Date()) > endDate);
    seedAnswers(ended ? { ...result, readOnly: true } : result);
  } catch (error) {
    if (!current()) return;
    form.value = null;
    loadNotice.value = errorText(error, copy.scoring.loadFailed);
  } finally {
    if (current()) {
      loading.value = false;
      await nextTick();
      if (current() && currentQuestion.value) focusQuestion(currentQuestion.value, { animate: false });
    }
  }
}

function answerIssue(question, index, raw) {
  if (raw == null || String(raw).trim() === '') {
    return question.isDiscrete ? extension.scoreOptions.fill.invalid : copy.scoring.questionRequired;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) return copy.scoring.questionRequired;
  const options = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
  if (options.length) return scoreOptionsTool.scoreMatchesOptions(value, options) ? '' : extension.scoreOptions.fill.invalid;
  const min = Math.max(Number(question.minValue), Number(question.startValue));
  const max = Number(question.maxValue);
  if (Number.isFinite(min) && Number.isFinite(max) && (value < min || value > max)) {
    return formatTemplate(copy.scoring.questionRange, [index + 1, min, max]);
  }
  const step = Number(question.stepValue);
  if (Number.isFinite(step) && step > 0) {
    const diff = (value - (Number(question.startValue) || 0)) / step;
    if (Math.abs(diff - Math.round(diff)) > 1e-8) return formatTemplate(copy.scoring.questionStep, [index + 1, step]);
  }
  return '';
}

function validate() {
  const questions = (form.value && form.value.templateBundle && form.value.templateBundle.questions) || [];
  const list = [];
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    if (isUnknownAnswer(question, unknownAnswers.value)) {
      list.push({ questionIndex: index + 1, score: 0, isUnknown: true });
      continue;
    }
    const raw = answers.value[question.id];
    const message = answerIssue(question, index, raw);
    if (message) return { ok: false, question, message };
    list.push({ questionIndex: index + 1, score: Number(raw), isUnknown: false });
  }
  for (const group of questionGroups.value) {
    const summary = group.summary;
    const recordRule = group.unknownRatioRules.find(rule => rule.scopeType === 'record');
    if (recordRule
      && summary.unknownEligibleCount
      && summary.unknownPercent > Number(recordRule.maxPercent) + 1e-8) {
      return {
        ok: false,
        question: group.questions.find(question => unknownAnswers.value[question.id]) || group.questions[0],
        ratio: true,
        message: extension.unknownRatio.fill.exceeded.record({
          templateName: group.templateName,
          unknownCount: summary.unknownCount,
          eligibleCount: summary.unknownEligibleCount,
          actualPercent: summary.unknownPercent,
          limitPercent: Number(recordRule.maxPercent)
        })
      };
    }
  }
  return { ok: true, answers: list };
}

function savedAnswersMatch(result, payload) {
  const record = result.existingRecord;
  const targetId = result.target?.objectId || result.target?.assignmentId || result.target?.id;
  const scorerId = result.scorer?.assignmentId || result.scorer?.id;
  if (!record?.id || (payload.existingRecordId && payload.existingRecordId !== record.id)
    || !(Number(record.revisionNumber) > Number(payload.existingRecordRevision))
    || !payload.activityId || result.currentActivity?.id !== payload.activityId
    || !targetId || targetId !== payload.targetId
    || !scorerId || scorerId !== (payload.scorerAssignmentId || payload.scorerId)
    || !payload.templateConfigSignature || result.rule?.templateConfigSignature !== payload.templateConfigSignature
    || (record.templateConfigSignature && record.templateConfigSignature !== payload.templateConfigSignature)) return false;
  const saved = result.templateBundle?.questions;
  if (result.templateBundle?.degraded || !Array.isArray(saved) || saved.length !== payload.answers.length) return false;
  return payload.answers.every((answer, index) => {
    const row = saved[index];
    const original = questions.value[index];
    return row && row.templateId === original.templateId && row.questionIndex === original.questionIndex
      && (row.globalQuestionIndex ?? index + 1) === answer.questionIndex
      && row.isUnknown === answer.isUnknown && comparableScore(row.score) === answer.score;
  });
}

function finishSubmission() {
  review.value = null;
  baseline.value = { ...answers.value };
  unknownBaseline.value = { ...unknownAnswers.value };
  router.replace({ name: 'scoringTasks', ...scoringActivityLocation(route, activity.value.id),
    state: { submittedScoreTarget: route.params.id } });
}

function revisionConflict(payload) {
  review.value = payload.checkRecordRevision ? { revision: payload, message: reviewCopy.conflict } : {};
  submissionFeedback.value = reviewMessage.value;
}

function reviewLatest(result, payload) {
  if (result.status !== 'success') {
    submissionFeedback.value = reviewCopy.failed;
    return;
  }
  const comparison = reviewScoreRevision(result, payload, questions.value, questions.value.map(scoreReviewValue));
  if (!comparison) {
    review.value = { message: reviewCopy.changed };
    submissionFeedback.value = reviewCopy.changed;
    return;
  }
  seedAnswers(result, comparison);
  review.value = null;
  revisionLoaded.value = true;
  submissionFeedback.value = comparison.index >= 0 ? reviewCopy.ready : reviewCopy.updated;
}

async function checkSubmission(payload, revision = false) {
  const expected = scope();
  const current = () => !disposed && expected === scope() && session.status === 'authenticated';
  if (!revision) review.value = { payload };
  submitting.value = true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const result = await callApi('getScoreFormData', { targetId: payload.targetId, activityId: payload.activityId }, { signal: controller.signal });
    if (!current()) return;
    if (revision) return reviewLatest(result, payload);
    if (result.status === 'success' && savedAnswersMatch(result, payload)) {
      finishSubmission();
      return;
    }
    submissionFeedback.value = feedbackCopy.writeResultUnknown;
  } catch {
    if (current()) submissionFeedback.value = revision ? reviewCopy.failed : feedbackCopy.writeResultUnknown;
  } finally {
    window.clearTimeout(timer);
    if (current()) submitting.value = false;
  }
}

function reviewAction() {
  if (submitting.value || !review.value) return;
  submissionFeedback.value = '';
  if (review.value.revision) checkSubmission(review.value.revision, true);
  else if (review.value.payload) checkSubmission(review.value.payload);
  else goBack();
}

function rejectionMessage(result, submittedAnswers) {
  if (String(result.code || result.status).startsWith('scoring_location_')) return feedbackCopy.writeRejected;
  const limit = unknownLimitReview(result, questions.value, submittedAnswers, extension.unknownRatio.fill.exceeded);
  if (limit) {
    rejectedQuestion = questions.value[limit.index];
    return limit.message;
  }
  return errorText(result, copy.scoring.submitFailed);
}

function dismissFeedback() {
  const question = rejectedQuestion || currentQuestion.value;
  rejectedQuestion = null;
  revisionLoaded.value = false;
  submissionFeedback.value = '';
  if (!review.value && question) focusQuestion(question);
}

async function submit() {
  if (editingBlocked.value || loading.value || !form.value || form.value.readOnly) return;
  const expected = scope();
  const current = () => !disposed && expected === scope() && session.status === 'authenticated';
  const validation = validate();
  if (!validation.ok) {
    answerError.value = validation.ratio ? null : validation;
    focusQuestion(validation.question, { scroll: !validation.ratio });
    if (validation.ratio) submissionFeedback.value = validation.message;
    return;
  }
  submitting.value = true;
  answerError.value = null;
  const record = existingRecord.value;
  const conflicts = questions.value.filter(hasConflict).length;
  if (conflicts) {
    const accepted = await confirmAction({ title: reviewCopy.check,
      body: reviewCopy.confirm.replace('{count}', String(conflicts)),
      confirmText: copy.common.confirm, cancelText: copy.common.cancel });
    if (!current()) return;
    if (!accepted) {
      submitting.value = false;
      return;
    }
  }
  const payload = {
    scorerId: (form.value.scorer && form.value.scorer.id) || '',
    scorerAssignmentId: (form.value.scorer && form.value.scorer.assignmentId) || '',
    targetId: target.value.assignmentId || route.params.id,
    activityId: activity.value.id,
    activityName: activity.value.name,
    templateConfigSignature: form.value.rule && form.value.rule.templateConfigSignature,
    answers: validation.answers,
    ...(record ? { checkRecordRevision: true } : {}),
    existingRecordId: record ? record.id : '',
    existingRecordRevision: record ? record.revisionNumber : 0
  };
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30000);
  try {
    const result = await callApi('submitScoreRecord', payload, { signal: controller.signal });
    if (!current()) return;
    if (result.status === 'success') finishSubmission();
    else if (result.status === 'score_revision_conflict' || result.code === 'score_revision_conflict') {
      revisionConflict(payload);
    } else if (!result.status || ['error', 'unrecognized_response', 'request_in_progress'].includes(result.status)) {
      await checkSubmission(payload);
    } else submissionFeedback.value = rejectionMessage(result, payload.answers);
  } catch (error) {
    if (!current() || (error.silent && !controller.signal.aborted)) return;
    if (error.code === 'score_revision_conflict') {
      revisionConflict(payload);
    } else if (!error.statusCode || error.statusCode === 408 || error.statusCode >= 500) await checkSubmission(payload);
    else submissionFeedback.value = errorText(error, copy.scoring.submitFailed);
  } finally {
    window.clearTimeout(timer);
    if (current()) submitting.value = false;
  }
}

function warnBeforeUnload(event) {
  if (!dirty.value) return;
  event.preventDefault();
  event.returnValue = '';
}
onBeforeRouteLeave(() => {
  if (session.status !== 'authenticated') return true;
  if (submitting.value) return false;
  if (!dirty.value) return true;
  return confirmAction({ title: copy.common.notice, body: scoreCopy.unsavedScoreLeaveWarning,
    confirmText: copy.common.confirm, cancelText: copy.common.cancel });
});
window.addEventListener('beforeunload', warnBeforeUnload);
window.addEventListener('resize', viewportChanged);
window.visualViewport?.addEventListener('resize', viewportChanged);
window.addEventListener('wheel', manualScroll, { passive: true });
window.addEventListener('touchmove', manualScroll, { passive: true });
viewportChanged();
watch(scope, () => { review.value = null; revisionLoaded.value = false; rejectedQuestion = null; submissionFeedback.value = ''; form.value = null; answers.value = {}; unknownAnswers.value = {}; baseline.value = {}; unknownBaseline.value = {}; answerError.value = null; submitting.value = false; load(); }, { immediate: true });
onBeforeUnmount(() => {
  disposed = true;
  generation++;
  cancelAnimationFrame(revealFrame);
  window.removeEventListener('beforeunload', warnBeforeUnload);
  window.removeEventListener('resize', viewportChanged);
  window.visualViewport?.removeEventListener('resize', viewportChanged);
  window.removeEventListener('wheel', manualScroll);
  window.removeEventListener('touchmove', manualScroll);
});
</script>

<style scoped>
.score-page { max-width: var(--ui-score-page-width); }
.score-page-editable { padding-bottom: calc(var(--ui-page-padding-bottom) + var(--score-keyboard-height) + var(--score-inset-bottom)); }
.score-info-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-field-gap); text-align: center; }
.score-info-full { grid-column: 1 / -1; }
.score-info-grid .glass-panel { min-width: 0; }
.score-person-name { margin: 0; font-size: var(--ui-type-value); line-height: var(--ui-leading-heading); }
.score-question-list { gap: calc(var(--ui-list-gap) + var(--ui-inline-gap)); }
.score-description-text { font-size: var(--ui-type-caption); white-space: pre-wrap; overflow-wrap: anywhere; }
.score-rule-line { display: flex; flex-wrap: wrap; column-gap: var(--ui-field-gap); }
.score-rule-line > span { max-width: 100%; overflow-wrap: anywhere; }
.score-question { flex-direction: column; align-items: stretch; cursor: pointer; }
.score-question-current > .list-row-main { max-height: max(1lh, var(--ui-static-badge-height), var(--score-question-space, 100dvh)); overflow-y: auto; }
.score-question-current > .list-row-main > * { flex-shrink: 0; }
.score-question .ui-question-heading { align-items: flex-start; }
.score-question .ui-question-title { min-height: var(--ui-static-badge-height); align-content: center; }
.score-question, .score-value-row, .score-value-row :is(input, button) { scroll-margin-top: calc(var(--ui-navbar-height) + var(--ui-card-gap)); scroll-margin-bottom: calc(var(--score-keyboard-height) + var(--ui-card-gap) + var(--score-inset-bottom)); }
.score-value-row { display: flex; align-items: center; gap: var(--ui-inline-gap); flex-wrap: wrap; }
.score-comparison { flex: 1 1 100%; min-width: 0; }
.discrete-score-options { display: flex; flex-wrap: wrap; gap: var(--ui-score-key-gap); flex: 1 1 100%; min-width: 0; }
.score-question-current .discrete-score-options { overflow-y: auto; max-height: max(var(--ui-field-control-height), calc((100dvh - var(--ui-navbar-height) - var(--score-inset-bottom)) / 3)); }
.discrete-score-option { flex: 1 1 var(--ui-field-control-height); min-width: min-content; max-width: 100%; padding-inline: var(--ui-label-gap); }

.score-answer-error { flex: 1 1 100%; min-width: 0; text-align: center; overflow-wrap: anywhere; color: var(--ui-danger); font-size: var(--ui-type-meta); line-height: var(--ui-leading-control); scroll-margin-top: inherit; }
.unknown-answer-button { flex: none; order: 1; margin-inline-start: auto; min-height: var(--ui-inline-control-height); white-space: nowrap; }
.summary-line, .unknown-ratio-line { flex-wrap: wrap; row-gap: var(--ui-label-gap); }
.summary-line > .break-all { flex: 1 1 9em; min-width: 0; text-wrap: balance; }
.score-summary .stack-tight { gap: var(--ui-field-gap); }
.score-summary .stack-tight .score-summary-value,
.score-summary .stack-tight + .summary-line .score-summary-value { flex-direction: column; align-items: flex-end; }
.score-summary .summary-line + .summary-line,
.score-summary .stack-tight + .summary-line { padding-top: var(--ui-field-gap); border-top: var(--ui-list-border); }
.unknown-ratio-line { margin-top: calc(var(--ui-inline-gap) * -0.5); }
.unknown-ratio-line > strong { margin-inline-start: auto; text-align: right; overflow-wrap: anywhere; }
@media (max-width: 519px) {
  .score-value-row { align-items: stretch; }
  .unknown-answer-button { align-self: center; }
}
@media (max-width: 519px) and (max-height: 390px) {
  .score-value-row:has(.score-answer-error) { row-gap: var(--ui-label-gap); }
  .score-value-row:has(.score-answer-error) .score-input { flex-basis: calc(8em + 2 * var(--ui-control-padding-x) + var(--ui-inline-gap)); padding-block: var(--ui-compact-padding-y); }
  .score-value-row:has(.score-answer-error) .unknown-answer-button { order: 0; }
  .score-value-row:has(.score-answer-error) .score-input:not(:placeholder-shown) { flex-basis: 5em; }
  .score-value-row:has(.score-input) .score-answer-error { flex-basis: 6em; order: 1; align-self: center; }
  .score-question, .score-value-row, .score-value-row :is(input, button) {
    scroll-margin-top: calc(var(--ui-navbar-height) + var(--ui-inline-gap));
    scroll-margin-bottom: calc(var(--score-keyboard-height) + var(--ui-inline-gap) + var(--score-inset-bottom));
  }
}
.score-input, .score-unknown-value { flex: 1 1 100%; min-width: 0; text-align: center; }
.score-unknown-value { min-height: var(--ui-field-control-height); padding: var(--ui-control-padding-y) var(--ui-control-padding-x); border-radius: var(--ui-field-radius); font-size: var(--ui-type-body); line-height: var(--ui-leading-body); }
.score-input { width: 0; appearance: textfield; }
.score-input::placeholder { text-align: center; color: var(--ui-text-muted); }
.score-input::-webkit-inner-spin-button, .score-input::-webkit-outer-spin-button { appearance: none; margin: 0; }
@media (min-width: 900px), (min-width: 520px) and (max-height: 560px) and (min-aspect-ratio: 3/2) {
  .score-page-editable { display: grid; grid-template-columns: minmax(0, 1fr) var(--ui-score-keyboard-width); align-items: start; gap: var(--ui-card-gap); padding-bottom: var(--ui-page-padding-bottom); }
  .score-page-editable > :first-child { grid-column: 1 / -1; }
  .score-workspace, .page-footer { grid-column: 1; min-width: 0; }
  .score-question, .score-value-row, .score-value-row :is(input, button) { scroll-margin-bottom: calc(var(--ui-card-gap) + var(--score-inset-bottom)); }
}
@media (min-width: 520px) and (max-width: 899px) and (max-height: 560px) and (min-aspect-ratio: 3/2) {
  .score-page-editable { grid-template-columns: minmax(0, 1fr) 44%; }
}
</style>
