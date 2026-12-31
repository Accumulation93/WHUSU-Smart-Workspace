<template>
  <section class="card stack dashboard-card">
    <header class="stack dashboard-controls">
      <div class="row row-wrap">
        <span class="section-title grow">{{ title }}</span>
        <span v-if="source && filtered" class="chip chip-blue ui-static-badge">{{ copy.scope }}</span>
      </div>
      <slot name="notice" />
      <CompactChoiceStrip v-if="choices.length > 1" role="group" :aria-label="copy.label" :filtered="selected !== 'summary'"
        :class="{ 'dashboard-wide-strip': choices.length > 5, 'dashboard-full-strip': choices.length === 7 }">
        <button v-for="choice in choices" :key="choice.key" class="btn-quiet compact-choice" type="button"
          :aria-pressed="selected === choice.key" @click="active = choice.key">{{ choice.label }}</button>
      </CompactChoiceStrip>
    </header>
    <section v-if="selected === 'comparison'" class="score-dashboard dashboard-comparison" :aria-label="copy.tabs.comparison">
      <div class="dashboard-options">
        <CompactChoiceStrip v-if="dimensions.length > 1" role="group" :aria-label="copy.comparison.dimensionLabel">
          <button v-for="item in dimensions" :key="item.key" class="btn-quiet compact-choice" type="button"
            :aria-pressed="dimension.key === item.key" @click="dimensionKey = item.key">{{ item.label }}</button>
        </CompactChoiceStrip>
        <div v-if="dimensions.length === 1 || dimension.metrics.length === 1" class="row-wrap">
          <strong v-if="dimensions.length === 1">{{ dimension.label }}</strong>
          <strong v-if="dimension.metrics.length === 1">{{ metric.label }}</strong>
        </div>
        <CompactChoiceStrip v-if="dimension.metrics.length > 1" role="group" :aria-label="copy.comparison.metricLabel" class="dashboard-indicators">
          <button v-for="item in dimension.metrics" :key="item.key" class="btn-quiet compact-choice" type="button"
            :aria-pressed="metric.key === item.key" @click="metricKey = item.key">{{ item.label }}</button>
        </CompactChoiceStrip>
      </div>
      <dl :key="dimension.key + ':' + metric.key" class="dashboard-comparison-rows" :aria-label="metric.label" tabindex="0">
        <div v-for="(row, index) in metric.rows" :key="row.key" class="dashboard-comparison-row">
          <dt><strong>{{ row.label }}</strong><span v-if="row.subtitle" class="muted">{{ row.subtitle }}</span></dt>
          <dd>
            <span class="dashboard-track" :class="{ 'is-missing': row.value === copy.missing }" aria-hidden="true">
              <i v-if="metric.zero" :style="{ left: metric.zero + '%' }" />
              <span v-if="row.percent" :class="{ 'ui-metric-rise': index < 6, 'is-negative': row.offset < metric.zero }" :style="barStyle(row, metric.zero)" />
            </span>
            <span class="dashboard-reading">
              <strong>{{ row.value }}</strong>
              <span v-if="row.sample" class="muted">{{ row.sample }}</span>
            </span>
          </dd>
        </div>
      </dl>
    </section>
    <section v-else-if="panel" class="score-dashboard" :class="{ 'with-chart': series.length, 'with-details': panel.details }" :aria-label="panel.label">
      <div v-if="!panel.details || panel.metrics.length" class="dashboard-overview" :class="{ 'metrics-only': panel.details && panel.percent == null }">
        <div v-if="!panel.details || panel.percent != null" class="dashboard-focus">
          <div v-if="panel.percent != null" class="dashboard-ring" :style="panel.details ? null : gradientStyle(panel.percent)">
            <svg :key="panel.key" class="ui-metric-reveal" viewBox="0 0 100 100" aria-hidden="true">
              <defs>
                <linearGradient :id="gradientId" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stop-color="var(--ui-progress-start)" />
                  <stop offset="1" stop-color="var(--ui-progress-end)" />
                </linearGradient>
              </defs>
              <circle cx="50" cy="50" r="45" stroke="var(--ui-chip-blue-bg)" />
              <circle v-if="panel.percent" cx="50" cy="50" r="45" pathLength="100" transform="rotate(-90 50 50)"
                :stroke="'url(#' + gradientId + ')'" :stroke-dasharray="panel.percent + ' 100'" stroke-linecap="round" />
            </svg>
            <strong>{{ panel.value }}</strong>
          </div>
          <strong v-else class="dashboard-value">{{ panel.value }}</strong>
          <span>{{ panel.templateCount === 1 && !panel.headline ? ui.copy_a3c996a525 : panel.headline }}</span>
        </div>
        <dl v-if="panel.metrics.length" class="dashboard-metrics">
          <div v-for="item in panel.metrics" :key="item.label" :class="{ 'is-warning': item.warning }">
            <dt>{{ item.label }}</dt><dd>{{ item.value }}</dd>
          </div>
        </dl>
        <span v-else-if="panel.empty" class="muted">{{ panel.empty }}</span>
        <div v-if="panel.limits?.length" class="unknown-limits row row-wrap">
          <span v-for="limit in panel.limits" :key="limit" class="chip chip-blue ui-static-badge">{{ limit }}</span>
        </div>
      </div>
      <div v-if="series.length" class="dashboard-chart">
        <strong>{{ panel.caption }}</strong>
        <dl class="dashboard-bars">
          <template v-for="(item, index) in series" :key="index">
            <dt>{{ item.label }}</dt>
            <dd class="row">
              <span class="dashboard-track grow" aria-hidden="true"><span v-if="item.percent" :key="panel.key" class="ui-metric-rise" :style="barStyle(item)" /></span>
              <strong>{{ item.value }}</strong>
            </dd>
          </template>
        </dl>
      </div>
      <dl v-if="panel.counts.length" class="dashboard-counts row row-wrap">
        <div v-for="item in panel.counts" :key="item.label" class="row">
          <dt>{{ item.label }}</dt><dd>{{ item.value }}</dd>
        </div>
      </dl>
      <section v-if="panel.details?.length" class="unknown-summary" :aria-label="labels.title">
        <template v-for="(row, index) in visibleDetails" :key="row.key">
          <div v-if="row.position === 1" class="unknown-heading panel-head row-wrap">
            <strong>{{ copy.unknownTemplates }} <span class="unknown-value">{{ panel.templateCount }}</span></strong>
            <button v-if="panel.templateCount > preview" type="button" class="btn-quiet" :aria-expanded="expanded"
              @click="expanded = !expanded">{{ expanded ? ui.copy_5fd0089e2a : ui.copy_0addb950ff }}</button>
          </div>
          <article class="list-row stack-tight" :class="{ 'unknown-activity': row.activity }">
            <div class="panel-head row-wrap">
              <strong>{{ row.name || ui.copy_a3c996a525 }}</strong>
              <strong class="unknown-value">{{ row.value }}</strong>
            </div>
            <div v-if="row.unknownEligibleCount" class="dashboard-track" aria-hidden="true">
              <span :class="{ 'ui-metric-rise': index < 6 && row.progressPercent }"
                :style="{ width: row.progressPercent + '%' }" />
            </div>
            <div class="row row-wrap muted">
              <span>{{ labels.unknownCount }} {{ row.unknownCount }}</span>
              <span>{{ labels.eligibleCount }} {{ row.unknownEligibleCount }}</span>
            </div>
            <div v-if="row.limits.length" class="row row-wrap">
              <span v-for="limit in row.limits" :key="limit" class="chip chip-blue ui-static-badge">{{ limit }}</span>
            </div>
            <span v-if="row.sample" :class="{ 'unknown-warning': row.sampleWarning }">{{ labels.scorerViolationLabel }} {{ row.sample }}</span>
            <span v-if="row.activity" class="muted">{{ copy.unknownActivityNote }}</span>
          </article>
        </template>
      </section>
    </section>
    <slot v-else-if="source" />
    <span v-if="multipleRoles" class="muted dashboard-note">{{ copy.multipleRoles }}</span>
  </section>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue';
import copy from '@/locales/zh-CN/shared/scoreDashboard.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import ui from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import { buildScoreComparisons, buildScoreDashboard, dashboardGradient } from '@/shared/scoreDashboard.js';
import CompactChoiceStrip from './CompactChoiceStrip.vue';

const props = defineProps({ title: String, source: Object, filtered: Boolean });
const labels = extension.unknownRatio.results;
const gradientId = useId();
const active = ref('summary');
const dimensionKey = ref('');
const metricKey = ref('');
const multipleRoles = computed(() => {
  const source = props.source;
  if (!source || (source.objectMode && source.mode !== 'completion')) return false;
  const rows = source.mode === 'completion' ? source.scorerRows : source.rows;
  const seen = new Map();
  for (const row of rows) {
    const person = String(row?.personId ?? '').trim();
    const role = String(row?.assignmentId ?? '').trim();
    if (!person || !role) continue;
    if (seen.has(person) && seen.get(person) !== role) return true;
    seen.set(person, role);
  }
  return false;
});
const panels = computed(() => props.source ? buildScoreDashboard(props.source, copy, extension.unknownRatio) : []);
const dimensions = computed(() => props.source ? buildScoreComparisons(props.source, copy) : []);
const dimension = computed(() => dimensions.value.find(item => item.key === dimensionKey.value) || dimensions.value[0]);
const metric = computed(() => dimension.value?.metrics.find(item => item.key === metricKey.value) || dimension.value?.metrics[0]);
const choices = computed(() => {
  const items = [{ key: 'summary', label: copy.tabs.summary }, ...panels.value];
  if (dimensions.value.length) items.push({ key: 'comparison', label: copy.tabs.comparison });
  return items;
});
watch(choices, items => {
  if (props.source && !items.some(item => item.key === active.value)) active.value = 'summary';
});
const selected = computed(() => props.source ? active.value : 'summary');
const panel = computed(() => panels.value.find(item => item.key === selected.value));
const expanded = ref(false);
const preview = ref(2);
watch(panel, (current, previous, cleanup) => {
  expanded.value = false;
  if (!(current?.templateCount > 2)) return;
  const tablet = window.matchMedia('(min-width: 520px)');
  const update = () => { preview.value = tablet.matches ? 4 : 2; };
  update();
  tablet.addEventListener('change', update);
  cleanup(() => tablet.removeEventListener('change', update));
});
const visibleDetails = computed(() => panel.value?.details?.filter(row =>
  row.activity || expanded.value || row.position <= preview.value));
const series = computed(() => panel.value?.bins.length ? panel.value.bins : panel.value?.bars || []);
function gradientStyle(percent, tone) {
  const { start, end } = dashboardGradient(percent, tone);
  return { '--ui-progress-start': start, '--ui-progress-end': end };
}
function barStyle({ percent, offset = 0, tone }, zero = 0) {
  const position = offset < zero ? offset : offset + percent;
  return { width: percent + '%', marginLeft: offset + '%', ...gradientStyle(position, tone) };
}
</script>

<style scoped>
.dashboard-card {
  background: radial-gradient(circle at 12% 40%, var(--ui-chip-sky-bg), transparent 58%), var(--ui-card-bg);
}
.dashboard-card, .dashboard-controls { gap: var(--ui-field-gap); }
.score-dashboard, :slotted(.result-summary) {
  padding-block-start: var(--ui-field-gap);
  border-top: var(--ui-field-border);
}
.dashboard-card .compact-choice, .dashboard-controls .ui-static-badge {
  min-height: min(var(--ui-tab-min-height), var(--ui-control-height));
  padding-block: var(--ui-field-gap);
}
.dashboard-card .compact-choice { padding-inline: var(--ui-inline-gap); }
.score-dashboard {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ui-card-gap);
  font-size: var(--ui-type-meta);
  line-height: var(--ui-leading-heading);
  color: var(--ui-text-body);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.score-dashboard dl, .score-dashboard dd { margin: 0; }
.dashboard-overview {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: var(--ui-card-gap);
  align-items: center;
}
.dashboard-focus {
  display: grid;
  justify-items: center;
  gap: var(--ui-label-gap);
  color: var(--ui-blue-900);
  text-align: center;
  text-wrap: balance;
  font-weight: var(--ui-weight-emphasis);
}
.dashboard-value { font-size: var(--ui-type-page); color: var(--ui-blue-800); }
.dashboard-ring {
  display: grid;
  place-items: center;
  width: min(100%, 5.7em);
  aspect-ratio: 1;
  font-size: var(--ui-type-section);
  color: var(--ui-blue-800);
}
.dashboard-ring > * { grid-area: 1 / 1; }
.dashboard-ring svg { width: 100%; fill: none; stroke-width: 7; }
.with-details .dashboard-ring {
  --ui-progress-start: var(--ui-blue-400);
  --ui-progress-end: var(--ui-blue-700);
}
.dashboard-metrics { display: grid; gap: var(--ui-inline-gap); }
.dashboard-metrics > div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--ui-inline-gap);
}
.dashboard-metrics dd, .dashboard-counts dd {
  color: var(--ui-blue-900);
  font-size: var(--ui-type-value);
  font-weight: var(--ui-weight-heading);
}
.dashboard-metrics .is-warning dd { color: var(--ui-chip-orange-text); }
.with-details .dashboard-overview.metrics-only { grid-template-columns: minmax(0, 1fr); }
.with-details .dashboard-metrics { grid-auto-columns: minmax(0, 1fr); }
.unknown-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ui-field-gap);
  line-height: var(--ui-leading-body);
}
.unknown-summary .list-row {
  align-items: stretch;
  gap: var(--ui-inline-gap);
  min-width: 0;
}
.unknown-heading, .unknown-summary .panel-head {
  color: var(--ui-text);
  font-size: var(--ui-type-body);
}
.unknown-heading, .unknown-limits, .unknown-activity { grid-column: 1 / -1; }
.unknown-summary .unknown-value { color: var(--ui-blue-700); font-size: var(--ui-type-value); }
.unknown-warning { color: var(--ui-chip-orange-text); font-weight: var(--ui-weight-emphasis); }
.unknown-summary .dashboard-track {
  --ui-progress-start: var(--ui-blue-400);
  --ui-progress-end: var(--ui-blue-700);
}
.dashboard-chart, .dashboard-counts { padding-top: var(--ui-field-gap); border-top: var(--ui-field-border); }
.dashboard-counts { justify-content: space-evenly; grid-column: 1 / -1; }
.dashboard-chart { display: grid; gap: var(--ui-field-gap); }
.dashboard-chart > strong, .dashboard-options strong { color: var(--ui-text); font-size: var(--ui-type-body); }
.dashboard-bars {
  display: grid;
  align-items: center;
  grid-template-columns: fit-content(50%) minmax(0, 1fr);
  gap: var(--ui-inline-gap) var(--ui-list-padding-x);
}
.dashboard-bars dt { padding-block: var(--ui-label-gap); }
.dashboard-bars dd { gap: var(--ui-field-gap); }
.dashboard-bars strong { min-width: 3ch; text-align: right; color: var(--ui-blue-900); }
.dashboard-track {
  height: var(--ui-result-progress-height);
  border-radius: var(--ui-compact-radius);
  background: var(--ui-result-progress-bg);
  box-shadow: var(--ui-result-progress-shadow);
}
.dashboard-track > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--ui-progress-start), var(--ui-progress-end));
}
.dashboard-track > .is-negative { transform-origin: right center; }
.dashboard-track.is-missing {
  border: var(--ui-field-border);
  border-style: dashed;
  background: none;
  box-shadow: none;
}
.dashboard-comparison { gap: var(--ui-field-gap); }
.dashboard-options { display: grid; gap: var(--ui-label-gap); }
.dashboard-options .compact-choice-strip { flex-wrap: wrap; }
.dashboard-comparison-rows {
  --comparison-row: calc(var(--ui-control-height) + var(--ui-field-gap));
  max-height: min(var(--ui-result-list-max-height), calc(var(--comparison-row) * 6));
  overflow-y: auto;
  border-top: var(--ui-field-border);
  scrollbar-width: thin;
}
.dashboard-comparison-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
  align-items: center;
  gap: var(--ui-field-gap);
  min-height: var(--comparison-row);
  padding: var(--ui-inline-gap);
}
.dashboard-comparison-row + .dashboard-comparison-row { border-top: var(--ui-field-border); }
.dashboard-comparison-row dt, .dashboard-reading { display: grid; gap: var(--ui-label-gap); }
.dashboard-comparison-row dt { color: var(--ui-text); font-size: var(--ui-type-body); }
.dashboard-comparison-row dd {
  display: grid;
  align-items: center;
  grid-template-columns: minmax(0, 1fr) minmax(10em, 25%);
  gap: var(--ui-field-gap);
}
.dashboard-reading { text-align: right; }
.dashboard-reading strong { font-size: var(--ui-type-value); color: var(--ui-blue-900); }
.dashboard-comparison-row .muted { font-size: var(--ui-type-meta); }
.dashboard-comparison-row .dashboard-track { position: relative; }
.dashboard-track > i {
  position: absolute;
  inset-block: calc(-1 * var(--ui-label-gap));
  border-left: var(--ui-field-border);
  border-color: var(--ui-text-muted);
}
@media (max-width: 519px) {
  .dashboard-controls .dashboard-wide-strip { gap: var(--ui-label-gap); }
  .dashboard-wide-strip .compact-choice {
    flex-grow: 1;
    padding-inline: var(--ui-label-gap);
  }
  .dashboard-options .compact-choice { flex-grow: 1; }
  .dashboard-indicators .compact-choice { flex-basis: 45%; }
  .dashboard-comparison-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .dashboard-comparison-row dd { display: contents; }
  .dashboard-comparison-row .dashboard-track { grid-column: 1 / -1; grid-row: 2; }
  .dashboard-comparison-rows { --comparison-row: calc(var(--ui-control-height) + var(--ui-card-gap) * 2); }
}
@media (max-width: 389px) {
  .dashboard-controls .compact-choice-strip { gap: var(--ui-label-gap); }
  .dashboard-controls .compact-choice {
    flex-grow: 1;
    padding-inline: var(--ui-label-gap);
  }
  .dashboard-controls .dashboard-wide-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 689px) {
  .dashboard-controls .dashboard-full-strip { display: flex; flex-wrap: wrap; width: 100%; }
  .dashboard-controls .dashboard-full-strip .compact-choice { flex: 1 1 22%; padding-inline: var(--ui-label-gap); min-width: 0; }
}
@media (min-width: 520px) {
  .unknown-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dashboard-controls { flex-flow: row wrap; align-items: center; justify-content: space-between; }
  .dashboard-card .compact-choice { padding-inline: var(--ui-list-padding-x); }
  .dashboard-controls :slotted([role="alert"]) { width: 100%; }
  .dashboard-bars { column-gap: var(--ui-card-padding-x); }
  .dashboard-metrics { gap: var(--ui-field-gap); }
}
@media (min-width: 520px) and (max-width: 899px) {
  .dashboard-controls .compact-choice-strip { gap: var(--ui-label-gap); }
  .dashboard-controls .compact-choice { padding-inline: var(--ui-inline-gap); }
  .dashboard-overview { grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); }
  .dashboard-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; }
  .dashboard-metrics > div {
    justify-content: center;
    flex-direction: column-reverse;
    padding-inline: var(--ui-inline-gap);
    border-left: var(--ui-field-border);
    text-align: center;
    text-wrap: balance;
  }
  .dashboard-metrics dd { font-size: var(--ui-type-section); }
  .with-details .dashboard-metrics { grid-template-columns: none; grid-auto-flow: column; }
  .with-details .dashboard-overview:not(.metrics-only) .dashboard-metrics {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr);
    grid-auto-columns: minmax(0, .9fr);
  }
}
@media (min-width: 900px) {
  .with-details .dashboard-overview { max-width: 36em; width: 100%; margin-inline: auto; }
  .with-chart { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: var(--ui-card-padding-x); }
  .dashboard-chart {
    padding: 0 0 0 var(--ui-card-padding-x);
    border-top: none;
    border-left: var(--ui-field-border);
    align-content: center;
  }
}
</style>
