<template>
  <div class="page stack score-page" :class="{ 'score-page-editable': form && !form.readOnly && !loading }" :style="{ '--score-keyboard-height': keyboardHeight + 'px' }">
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
          <span v-else-if="person.needsAssignmentDisambiguation" class="chip chip-blue break-all">{{ person.assignmentLabel }}</span>
          <span v-if="person.department" class="muted break-all">{{ person.department }}</span>
          <span v-if="person.identity" class="muted break-all">{{ person.identity }}</span>
          <span v-if="person.workGroup" class="muted break-all">{{ person.workGroup }}</span>
        </div>
      </section>

      <section v-if="form.rule?.unknownRatioPolicies?.length" class="card stack-tight">
        <strong>{{ extension.unknownRatio.results.applicableLimitsTitle }}</strong>
        <div class="row row-wrap"><span v-for="policy in form.rule.unknownRatioPolicies" :key="policy.policyId || policy.scopeType" class="chip chip-blue">{{ extension.unknownRatio.scopes[policy.scopeType] }} ≤ {{ policy.maxPercent }}%</span></div>
      </section>

      <p v-if="loadNotice" class="notice-line">{{ loadNotice }}</p>
      <section v-if="activity.locationPolicy?.enabled && !form.readOnly" class="card stack-tight"><span>{{ extension.location.requirement.replace('{radius}', activity.locationPolicy.radiusMeters) }}</span><span class="muted">{{ locating ? extension.location.locating : extension.location.submitHelp }}</span></section>
      <p v-if="form.readOnly" class="notice-line">
        {{ copy.scoring.readOnlyNotice }}
        <span v-if="form.readOnlyReason === 'historical_snapshot_degraded'"> {{ copy.scoring.readOnlyReason }}</span>
      </p>

      <section class="card stack">
        <div class="info-head">
          <span class="section-title">{{ scoreCopy.copy_ad5ba99be4 }}</span>
          <span v-if="form.readOnlyReason === 'historical_snapshot_degraded'" class="chip chip-orange">{{ scoreCopy.historicalReadOnlyShort }}</span>
        </div>
        <p v-if="form.readOnly && !questions.length" class="empty-state">{{ scoreCopy.historicalRecordEmpty }}</p>

        <div v-for="group in questionGroups" :key="group.templateId" class="stack">
          <div class="panel-head">
            <span class="field-label break-all">{{ group.templateName }}</span>
          </div>
          <div v-if="group.unknownRatioRules.length" class="row row-wrap"><span v-for="rule in group.unknownRatioRules" :key="rule.scopeType" class="chip chip-blue">{{ extension.unknownRatio.scopes[rule.scopeType] }} ≤ {{ rule.maxPercent }}%</span></div>
          <span v-if="group.questions.some(question => question.allowUnknown)" class="muted">{{ extension.unknownRatio.fill.scoreHelp }}</span>
          <div class="list">
            <div v-for="question in group.questions" :key="question.id" :ref="element => questionElements[question.id] = element" class="list-row score-question" :class="{ 'score-question-current': !form.readOnly && !question.isDiscrete && !keyboardCollapsed && currentQuestion?.id === question.id }" @click="focusQuestion(question)">
              <div class="list-row-main stack-tight">
                <span class="list-row-title break-all">
                  {{ questions.indexOf(question) + 1 }}. {{ question.question }}
                </span>
                <span v-if="question.isDiscrete" class="soft">
                  <template v-if="question.scoreLabel">{{ question.scoreLabel }} · </template>{{ scoreOptionsTool.formatScoreOptions(question.scoreOptions) ? extension.scoreOptions.template.preview({ scores: scoreOptionsTool.formatScoreOptions(question.scoreOptions) }) : '' }} · {{ extension.unknownRatio.fill.questionWeight }}{{ question.questionWeight }} · {{ extension.scoreOptions.fill.help }}
                </span>
                <span v-else class="soft">
                  <template v-if="question.scoreLabel">{{ question.scoreLabel }} · </template>{{ scoreCopy.copy_c3ec61e536 }}{{ question.minValue }} - {{ question.maxValue }} · {{ extension.unknownRatio.fill.questionWeight }}{{ question.questionWeight }} · {{ scoreCopy.copy_0e686e89bb }}{{ question.startValue }} · {{ scoreCopy.copy_8e8047cbd6 }}{{ question.stepValue }}
                </span>
              </div>
              <div class="score-value-row">
                <span v-if="unknownAnswers[question.id]" class="chip chip-sky">{{ extension.unknownRatio.fill.selected }}</span>
                <div v-if="question.isDiscrete && !form.readOnly" class="discrete-score-options">
                  <button v-for="option in question.scoreOptions" :key="option" type="button" class="btn btn-secondary discrete-score-option" :class="{ 'discrete-score-selected': !unknownAnswers[question.id] && answers[question.id] === scoreOptionsTool.formatScoreNumber(option) }" :disabled="submitting" :aria-pressed="!unknownAnswers[question.id] && answers[question.id] === scoreOptionsTool.formatScoreNumber(option)" @click.stop="chooseDiscrete(question, scoreOptionsTool.formatScoreNumber(option))">{{ scoreOptionsTool.formatScoreNumber(option) }}</button>
                </div>
                <input
                  v-if="!form.readOnly && !question.isDiscrete && !unknownAnswers[question.id]"
                  class="field-input score-input"
                  type="text"
                  inputmode="none"
                  :aria-label="question.question"
                  :min="question.minValue"
                  :max="question.maxValue"
                  :step="question.stepValue"
                  :disabled="form.readOnly || submitting"
                  :value="answers[question.id]"
                  :placeholder="scoreCopy.copy_c30bcbbda9"
                  @focus="focusQuestion(question, false)"
                  @keydown="physicalKey"
                  @input="onAnswerInput(question, $event)"
                />
                <span v-else-if="form.readOnly && unknownAnswers[question.id]" class="value">{{ extension.unknownRatio.fill.selected }}</span>
                <span v-else-if="form.readOnly" class="value">{{ answers[question.id] === '' ? scoreCopy.historicalScoreUnavailable : answers[question.id] + ' ' + scoreCopy.copy_717083eab1 }}</span>
                <button
                  v-if="!form.readOnly && question.allowUnknown"
                  type="button"
                  class="btn-quiet unknown-answer-button"
                  :disabled="submitting"
                  :aria-pressed="!!unknownAnswers[question.id]"
                  @click.stop="toggleUnknown(question)"
                >{{ unknownAnswers[question.id] ? extension.unknownRatio.fill.cancel : extension.unknownRatio.fill.select }}</button>
                <span v-if="!form.readOnly && !question.isDiscrete && currentQuestion?.id === question.id" class="chip chip-blue">{{ keyboardCollapsed ? scoreCopy.copy_fa906e8178 : scoreCopy.copy_ea2892fd15 }}</span>
              </div>
              <p v-if="answerErrors[question.id]" class="score-answer-error" role="alert">{{ answerErrors[question.id] }}</p>
            </div>
          </div>
          <div class="panel-head"><span class="muted">{{ scoreCopy.copy_3e5a801039 }}</span><strong>{{ sumScores(group.questions) }} / {{ sumMax(group.questions) }} {{ scoreCopy.copy_717083eab1 }}</strong></div>
          <div v-if="unknownSummary(group).eligible" class="panel-head unknown-ratio-line"><span class="muted">{{ extension.unknownRatio.fill.ratio }}</span><strong>{{ unknownSummary(group).count }} / {{ unknownSummary(group).eligible }}（{{ unknownSummary(group).percent }}%）<template v-if="group.unknownRatioRules.length"> · {{ group.unknownRatioRules.map(rule => extension.unknownRatio.scopes[rule.scopeType] + ' ' + rule.maxPercent + '%').join(' · ') }}</template></strong></div>
        </div>
      </section>

      <section v-if="questions.length" class="card stack">
        <span class="section-title">{{ scoreCopy.copy_b3cbc0c509 }}</span>
        <div v-if="questionGroups.length > 1" class="stack-tight">
          <div v-for="group in questionGroups" :key="group.templateId" class="panel-head"><span class="break-all">{{ group.templateName }}</span><strong>{{ sumScores(group.questions) }} / {{ sumMax(group.questions) }} {{ scoreCopy.copy_717083eab1 }}</strong></div>
        </div>
        <div class="panel-head"><span>{{ scoreCopy.copy_75113404bc }}</span><strong>{{ totalScore }} / {{ sumMax(questions) }} {{ scoreCopy.copy_717083eab1 }}</strong></div>
      </section>

      <button v-if="!form.readOnly && questions.length" type="button" class="btn btn-primary" :disabled="submitting" @click="submit">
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
    <ScoreKeyboard v-if="form && !form.readOnly && !loading && currentQuestion && !currentQuestion.isDiscrete" :question="currentQuestion" :value="String(answers[currentQuestion.id] ?? '')" :unknown="!!unknownAnswers[currentQuestion.id]" :index="currentIndex" :count="questions.length" :collapsed="keyboardCollapsed" :disabled="submitting" @height="resizeKeyboard" @collapse="keyboardCollapsed = true" @expand="focusQuestion(currentQuestion)" @navigate="navigateQuestion" @input="inputKey" @quick="chooseQuick" @submit="submit" @keydown="physicalKey" />
    <footer class="page-footer"><div class="footer-name">{{ copy.common.appName }}</div><div class="footer-org">{{ copy.common.organizationName }}</div></footer>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import ScoreKeyboard from '@/components/ScoreKeyboard.vue';
import ScoringActivitySelect from '@/components/ScoringActivitySelect.vue';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import { requestScoringLocation } from '@/runtime/scoringLocation.js';
import { scoreKey } from '@/runtime/scoringInput.js';
import scoreOptionsTool from '@/shared/scoringScoreOptions.js';
import copy from '@/locales/zh-CN/index.js';
import scoreCopy from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { formatTemplate } from '@/runtime/audit.js';
import { confirmAction, showToast } from '@/runtime/notify.js';
import { roleLabelOf, session } from '@/runtime/session.js';
import { formatAbsoluteDate } from '@/runtime/dateTime.js';

const route = useRoute();
const router = useRouter();

const form = ref(null);
const loading = ref(true);
const submitting = ref(false);
const locating = ref(false);
const activities = ref([]);
const loadNotice = ref('');
const answers = ref({});
const unknownAnswers = ref({});
const baseline = ref({});
const unknownBaseline = ref({});
const answerErrors = ref({});
const keyboardHeight = ref(0);
const keyboardCollapsed = ref(false);
const currentIndex = ref(0);
const questionElements = {};
const questions = computed(() => form.value?.templateBundle?.questions || []);
const currentQuestion = computed(() => questions.value[currentIndex.value]);
function comparableScore(value) {
  const text = String(value ?? '').trim();
  return text && Number.isFinite(Number(text)) ? Number(text) : text;
}
const dirty = computed(() => !!form.value && !form.value.readOnly
  && (Object.keys(answers.value).some(key => comparableScore(answers.value[key]) !== comparableScore(baseline.value[key]))
    || Object.keys(unknownAnswers.value).some(key => Boolean(unknownAnswers.value[key]) !== Boolean(unknownBaseline.value[key]))));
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

function sumScores(items) {
  return Math.round(items.reduce((sum, question) => {
    if (unknownAnswers.value[question.id]) return sum;
    const weight = Number(question.questionWeight || 1);
    return sum + (Number.isFinite(Number(answers.value[question.id])) ? Number(answers.value[question.id]) * weight : 0);
  }, 0) * 1000) / 1000;
}
function sumMax(items) {
  return Math.round(items.reduce((sum, question) => sum + (Number(question.maxValue) || 0) * Number(question.questionWeight || 1), 0) * 1000) / 1000;
}
function unknownSummary(group) {
  const eligible = group.questions.filter(question => question.allowUnknown === true);
  const count = eligible.filter(question => unknownAnswers.value[question.id]).length;
  return {
    count,
    eligible: eligible.length,
    percent: eligible.length ? Math.round(count / eligible.length * 100000) / 1000 : 0
  };
}
const totalScore = computed(() => sumScores(questions.value));

async function focusQuestion(question, scroll = true) {
  if (form.value?.readOnly || submitting.value) return;
  const index = questions.value.indexOf(question);
  if (index < 0) return;
  currentIndex.value = index;
  keyboardCollapsed.value = question.isDiscrete === true;
  if (scroll) {
    await nextTick();
    if (!disposed) {
      const element = questionElements[question.id];
      if (!question.isDiscrete) element?.querySelector('input')?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: 'nearest' });
    }
  }
}
async function resizeKeyboard(height) {
  keyboardHeight.value = height;
  await nextTick();
  const element = questionElements[currentQuestion.value?.id];
  if (!disposed && !keyboardCollapsed.value && element?.contains(document.activeElement)) element.scrollIntoView({ block: 'nearest' });
}
function navigateQuestion(delta) {
  const question = questions.value[currentIndex.value + delta];
  if (question) focusQuestion(question);
}
function inputKey(key) {
  if (submitting.value || form.value?.readOnly || !currentQuestion.value) return;
  const id = currentQuestion.value.id;
  unknownAnswers.value = { ...unknownAnswers.value, [id]: false };
  answers.value = { ...answers.value, [id]: scoreKey(answers.value[id], key) };
}
function chooseQuick(value) {
  if (submitting.value || form.value?.readOnly || !currentQuestion.value) return;
  unknownAnswers.value = { ...unknownAnswers.value, [currentQuestion.value.id]: false };
  answers.value = { ...answers.value, [currentQuestion.value.id]: value };
  navigateQuestion(1);
}
function chooseDiscrete(question, value) {
  if (submitting.value || form.value?.readOnly || !question.isDiscrete) return;
  unknownAnswers.value = { ...unknownAnswers.value, [question.id]: false };
  answers.value = { ...answers.value, [question.id]: value };
  answerErrors.value = { ...answerErrors.value, [question.id]: '' };
  currentIndex.value = questions.value.indexOf(question);
  keyboardCollapsed.value = true;
}
function physicalKey(event) {
  if (keyboardCollapsed.value || submitting.value || form.value?.readOnly || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'Enter') {
    event.preventDefault();
    if (event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey)) navigateQuestion(-1);
    else if (event.key === 'Enter' && currentIndex.value === questions.value.length - 1) submit();
    else navigateQuestion(1);
  } else if (event.target.tagName !== 'INPUT' && (/^[\d.-]$/.test(event.key) || event.key === 'Backspace')) {
    event.preventDefault(); inputKey(event.key === 'Backspace' ? 'backspace' : event.key);
  }
}

function onAnswerInput(question, event) {
  unknownAnswers.value = { ...unknownAnswers.value, [question.id]: false };
  answers.value = Object.assign({}, answers.value, { [question.id]: event.target.value });
}

function toggleUnknown(question) {
  if (submitting.value || form.value?.readOnly || question.allowUnknown !== true) return;
  unknownAnswers.value = {
    ...unknownAnswers.value,
    [question.id]: !unknownAnswers.value[question.id]
  };
  answerErrors.value = { ...answerErrors.value, [question.id]: '' };
}

function goWorkRole() {
  router.push({ name: 'workRole' });
}

function goBack() {
  router.push({ name: 'scoringTasks', query: { activityId: activity.value.id || route.query.activityId } });
}

function switchActivity(id) {
  if (loading.value || submitting.value || !activities.value.some(row => row.id === id)) return;
  router.push({ name: 'scoringTasks', query: { activityId: id } });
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
    form.value = ended ? { ...result, readOnly: true } : result;
    answerErrors.value = {};
    const questions = (result.templateBundle && result.templateBundle.questions) || [];
    questions.forEach(question => {
      question.questionWeight = Number(question.questionWeight) || 1;
      question.isDiscrete = scoreOptionsTool.storedScoreOptions(question.scoreOptions).length > 0;
    });
    const seeded = {};
    const seededUnknown = {};
    questions.forEach((question) => {
      seeded[question.id] = question.score === undefined || question.score === null || question.score === ''
        ? ''
        : String(question.score);
      seededUnknown[question.id] = question.isUnknown === true;
    });
    answers.value = seeded;
    unknownAnswers.value = seededUnknown;
    baseline.value = { ...seeded };
    unknownBaseline.value = { ...seededUnknown };
    currentIndex.value = Math.max(0, questions.findIndex(question => !seededUnknown[question.id] && seeded[question.id] === ''));
    keyboardCollapsed.value = false;
  } catch (error) {
    if (!current()) return;
    form.value = null;
    loadNotice.value = errorText(error, copy.scoring.loadFailed);
  } finally {
    if (current()) {
      loading.value = false;
      await nextTick();
      if (current() && currentQuestion.value) focusQuestion(currentQuestion.value);
    }
  }
}

function validate() {
  const questions = (form.value && form.value.templateBundle && form.value.templateBundle.questions) || [];
  const list = [];
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    if (question.allowUnknown === true && unknownAnswers.value[question.id]) {
      list.push({ questionIndex: index + 1, score: 0, isUnknown: true });
      continue;
    }
    const raw = answers.value[question.id];
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return { ok: false, question, message: copy.scoring.questionRequired };
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) return { ok: false, question, message: copy.scoring.questionRequired };
    const scoreOptions = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
    if (scoreOptions.length) {
      if (!scoreOptionsTool.scoreMatchesOptions(value, scoreOptions)) {
        return { ok: false, question, message: extension.scoreOptions.fill.invalid, discrete: true };
      }
      list.push({ questionIndex: index + 1, score: value, isUnknown: false });
      continue;
    }
    const min = Math.max(Number(question.minValue), Number(question.startValue));
    const max = Number(question.maxValue);
    if (Number.isFinite(min) && Number.isFinite(max) && (value < min || value > max)) {
      return {
        ok: false, question,
        message: formatTemplate(copy.scoring.questionRange, [index + 1, min, max])
      };
    }
    const step = Number(question.stepValue);
    if (Number.isFinite(step) && step > 0) {
      const start = Number(question.startValue) || 0;
      const diff = (value - start) / step;
      if (Math.abs(diff - Math.round(diff)) > 1e-8) {
        return {
          ok: false, question,
          message: formatTemplate(copy.scoring.questionStep, [index + 1, step])
        };
      }
    }
    list.push({ questionIndex: index + 1, score: value, isUnknown: false });
  }
  for (const group of questionGroups.value) {
    const summary = unknownSummary(group);
    const recordRule = group.unknownRatioRules.find(rule => rule.scopeType === 'record');
    if (recordRule
      && summary.eligible
      && summary.percent > Number(recordRule.maxPercent) + 1e-8) {
      return {
        ok: false,
        question: group.questions.find(question => unknownAnswers.value[question.id]) || group.questions[0],
        message: extension.unknownRatio.fill.exceeded.record({
          templateName: group.templateName,
          unknownCount: summary.count,
          eligibleCount: summary.eligible,
          actualPercent: summary.percent,
          limitPercent: Number(recordRule.maxPercent)
        })
      };
    }
  }
  return { ok: true, answers: list };
}

async function submit() {
  if (submitting.value || loading.value || !form.value || form.value.readOnly) return;
  const expected = scope();
  const current = () => !disposed && expected === scope();
  const validation = validate();
  if (!validation.ok) {
    if (validation.discrete) {
      answerErrors.value = { ...answerErrors.value, [validation.question.id]: validation.message };
    }
    loadNotice.value = validation.message;
    focusQuestion(validation.question);
    return;
  }
  submitting.value = true;
  loadNotice.value = '';
  try {
    const record = existingRecord.value;
    let location;
    if (activity.value.locationPolicy?.enabled) {
      locating.value = true;
      location = await requestScoringLocation();
      if (!current()) return;
      locating.value = false;
    }
    const result = await callApi('submitScoreRecord', {
      scorerId: (form.value.scorer && form.value.scorer.id) || '',
      scorerAssignmentId: (form.value.scorer && form.value.scorer.assignmentId) || '',
      targetId: target.value.assignmentId || route.params.id,
      activityId: activity.value.id,
      activityName: activity.value.name,
      ...(location ? { location } : {}),
      templateConfigSignature: form.value.rule && form.value.rule.templateConfigSignature,
      answers: validation.answers,
      existingRecordId: record ? record.id : '',
      existingRecordRevision: record ? record.revisionNumber : 0
    });
    if (!current()) return;
    if (result.status !== 'success') {
      const locationKey = { scoring_location_required: 'required', scoring_location_expired: 'expired', scoring_location_inaccurate: 'inaccurate', scoring_location_outside: 'outside' }[result.code || result.status];
      loadNotice.value = locationKey ? extension.location[locationKey] : errorText(result, copy.scoring.submitFailed);
      if (result.status === 'unknown_ratio_exceeded') {
        const format = extension.unknownRatio.fill.exceeded[result.scopeType];
        if (typeof format === 'function') {
          loadNotice.value = format({
            templateName: String(result.templateName || ''),
            unknownCount: Number(result.unknownCount || 0),
            eligibleCount: Number(result.unknownEligibleCount || 0),
            actualPercent: Number(result.unknownPercent || 0),
            limitPercent: Number(result.unknownRatioLimit || 0)
          });
        }
      }
      if (result.status === 'score_revision_conflict') {
        loadNotice.value = copy.scoring.revisionConflict;
        await load();
      }
      return;
    }
    showToast(copy.scoring.submitDone);
    baseline.value = { ...answers.value };
    unknownBaseline.value = { ...unknownAnswers.value };
    router.replace({ name: 'scoringTasks', query: { activityId: activity.value.id } });
  } catch (error) {
    const locationKey = { location_unsupported: 'unsupported', location_denied: 'permissionDenied', location_timeout: 'timedOut', location_unavailable: 'unavailable' }[error.code];
    if (current()) loadNotice.value = locationKey ? extension.location[locationKey] : errorText(error, copy.scoring.submitFailed);
  } finally {
    if (current()) { submitting.value = false; locating.value = false; }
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
watch(scope, () => { form.value = null; answers.value = {}; unknownAnswers.value = {}; baseline.value = {}; unknownBaseline.value = {}; answerErrors.value = {}; submitting.value = false; load(); }, { immediate: true });
onBeforeUnmount(() => { disposed = true; generation++; window.removeEventListener('beforeunload', warnBeforeUnload); });
</script>

<style scoped>
.score-page { max-width: var(--ui-score-page-width); animation: none; }
.score-page-editable { padding-bottom: calc(var(--ui-page-padding-bottom) + var(--score-keyboard-height)); }
.score-info-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-field-gap); text-align: center; }
.score-info-full { grid-column: 1 / -1; }
.score-info-grid .glass-panel { min-width: 0; }
.score-person-name { margin: 0; font-size: var(--ui-type-value); line-height: var(--ui-leading-heading); }
.score-question { flex-direction: column; align-items: stretch; cursor: pointer; scroll-margin-top: calc(var(--ui-navbar-height) + var(--ui-card-gap)); scroll-margin-bottom: calc(var(--score-keyboard-height) + var(--ui-card-gap)); }
.score-question-current { border-color: var(--ui-blue-500); }
.score-value-row { display: flex; align-items: center; gap: var(--ui-inline-gap); flex-wrap: wrap; }
.discrete-score-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(58px, 1fr)); gap: var(--ui-score-key-gap); flex: 1 1 100%; min-width: 0; }
.discrete-score-option { min-width: 0; }
.discrete-score-selected { color: var(--ui-blue-700); background: var(--ui-chip-blue-bg); border-color: var(--ui-blue-500); }
.score-answer-error { margin: 0; color: var(--ui-danger); font-size: var(--ui-type-meta); line-height: var(--ui-leading-body); }
.unknown-answer-button { flex: none; min-height: var(--ui-compact-action-height); white-space: nowrap; }
.unknown-ratio-line { margin-top: calc(var(--ui-inline-gap) * -0.5); }
@media (max-width: 519px) {
  .score-value-row { align-items: stretch; }
  .unknown-answer-button { align-self: flex-end; }
}
.score-input { flex: 1; min-width: 0; width: 0; text-align: center; appearance: textfield; }
.score-input::-webkit-inner-spin-button, .score-input::-webkit-outer-spin-button { appearance: none; margin: 0; }
@media (min-width: 900px) {
  .score-page-editable { display: grid; grid-template-columns: minmax(0, 1fr) var(--ui-score-keyboard-width); align-items: start; gap: var(--ui-card-gap); padding-bottom: var(--ui-page-padding-bottom); }
  .score-page-editable > :first-child { grid-column: 1 / -1; }
  .score-workspace, .page-footer { grid-column: 1; min-width: 0; }
  .score-question { scroll-margin-bottom: var(--ui-card-gap); }
}
</style>
