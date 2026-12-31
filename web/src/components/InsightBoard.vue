<template>
  <section class="insight-board" :aria-labelledby="titleId">
    <header class="panel-head">
      <strong :id="titleId" class="insight-title grow">{{ title }}</strong>
      <slot name="actions" />
      <button type="button" class="btn-quiet insight-toggle" :aria-describedby="titleId"
        :aria-expanded="!!model" :disabled="busy" @click="emit('change', model ? null : {})">
        {{ model ? copy.close : copy.open }}
      </button>
    </header>
    <div v-if="model" class="insight-body glass-panel">
      <slot name="status" />
      <div v-if="model.domains?.length === 1 && model.domains[0].title" class="row-wrap">
        <strong>{{ model.domains[0].label }}</strong>
        <span v-if="model.domains[0].note" class="muted">{{ model.domains[0].note }}</span>
      </div>
      <strong v-if="model.domains?.length > 1 && model.summary">{{ model.summary }}</strong>
      <div v-if="model.domains?.length > 1" class="insight-domains" role="group" :aria-label="copy.admin.domain">
        <button v-for="item in model.domains" :key="item.value" type="button" class="btn-quiet compact-choice"
          :disabled="busy" :aria-pressed="item.value === model.selection.domain"
          :aria-label="item.label" :aria-describedby="item.note ? titleId + '-' + item.value : undefined"
          @click="change('domain', item.value)">
          <template v-if="item.title && item.metric">
            <strong class="insight-domain-name">{{ item.title }}</strong>
            <strong class="insight-domain-value">{{ item.metric }}</strong>
          </template>
          <strong v-else>{{ item.label }}</strong>
          <span v-if="item.note" :id="titleId + '-' + item.value" class="soft">{{ item.note }}</span>
        </button>
      </div>
      <strong v-if="model.caption" class="insight-caption-title">{{ model.caption }}</strong>
      <div v-if="model.controls?.length" class="insight-controls">
        <div class="insight-control" v-for="control in model.controls" :key="control.key">
          <span class="muted">{{ control.label }}</span>
          <WrappingSelect v-if="useSelect(control)" :label="control.options[control.index].label">
            <select :aria-label="control.label" :disabled="busy" :value="control.index"
              @change="choose(control, $event.target.selectedIndex)">
              <option v-for="(option, index) in control.options" :key="option.value" :value="index">{{ option.label }}</option>
            </select>
          </WrappingSelect>
          <CompactChoiceStrip v-else class="insight-options" role="group" :aria-label="control.label" :filtered="control.index !== 0">
            <button v-for="(option, index) in control.options" :key="option.value"
              type="button" class="btn-quiet compact-choice" :aria-pressed="index === control.index"
              :disabled="busy" @click="choose(control, index)">{{ option.label }}</button>
          </CompactChoiceStrip>
        </div>
      </div>
      <div v-if="Number.isFinite(model.total)" class="row-wrap insight-total">
        <strong>{{ model.totalLabel }}</strong>
        <strong class="insight-number">{{ model.total }}</strong>
      </div>
      <MetricBoard v-if="highlights" class="insight-highlights" :model="highlights" />
      <p v-if="model.total === 0" class="muted" role="status">{{ model.empty || copy.empty }}</p>
      <div v-else-if="model.total > 0 && (trend || rows.length)" class="insight-charts">
        <section v-if="trend" class="insight-trend" :aria-label="trend.label">
          <div class="row-wrap insight-caption">
            <strong>{{ trend.label }}</strong>
            <span class="muted">{{ copy.period(trend.start, trend.end) }}</span>
          </div>
          <div ref="plot" :key="selectionKey" class="insight-plot" role="group" :aria-label="trend.label"
            :class="{ 'insight-week': shortDays }" :style="{ gridAutoColumns: columns }">
            <div v-for="(point, index) in trend.points" :key="point.date" class="insight-column">
              <div class="insight-bin" aria-hidden="true">
                <strong>{{ point.value }}</strong>
                <span v-if="point.percent" class="insight-fill ui-metric-reveal" :class="{ 'is-selected': point === selected }"
                  :style="{ height: point.percent + '%' }" />
              </div>
              <button type="button" class="btn-quiet compact-choice" :aria-label="copy.point(point.date, point.value)"
                :aria-pressed="point === selected" :tabindex="point === selected ? 0 : -1" :disabled="busy" @click="day = point.date"
                @keydown.home.prevent="selectDay(0)" @keydown.end.prevent="selectDay(trend.points.length - 1)"
                @keydown.left.prevent="selectDay(index - 1)" @keydown.right.prevent="selectDay(index + 1)">
                {{ shortDays && point.day !== '01' ? point.day : point.label }}
              </button>
            </div>
          </div>
          <div class="row-wrap insight-caption">
            <span v-if="peak?.value && peak !== selected" class="insight-peak">{{ copy.peak(peak.date, peak.value) }}</span>
            <output v-if="selected" class="insight-reading" :class="{ 'insight-peak': isPeak }">
              {{ isPeak ? copy.peak(selected.date, selected.value) : copy.point(selected.date, selected.value) }}
            </output>
          </div>
        </section>
        <section v-if="rows.length" class="insight-comparison" :aria-label="model.comparison.label">
          <div class="panel-head">
            <strong class="grow">{{ model.comparison.label }}</strong>
            <button v-if="rows.length > preview" class="btn-quiet" type="button" :aria-expanded="expanded"
              :disabled="busy" @click="expanded = !expanded">{{ expanded ? copy.less : copy.more }}</button>
          </div>
          <dl :key="selectionKey" :tabindex="expanded ? 0 : undefined" :aria-label="model.comparison.label">
            <div v-for="(row, index) in visibleRows" :key="index" class="insight-group">
              <dt>{{ row.label }}</dt>
              <dd>
                <strong>{{ row.value }}</strong>
                <span class="insight-track" aria-hidden="true">
                  <span v-if="row.percent" :class="{ 'ui-metric-rise': index < 6 }" :style="{ width: row.percent + '%' }" />
                </span>
              </dd>
            </div>
          </dl>
          <p v-if="model.note" class="panel-note">{{ model.note }}</p>
        </section>
      </div>
      <p v-if="model.total > 0 && !rows.length && model.note" class="panel-note">{{ model.note }}</p>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import copy from '@/locales/zh-CN/shared/workspaceInsights.js';
import CompactChoiceStrip from './CompactChoiceStrip.vue';
import MetricBoard from './MetricBoard.vue';
import WrappingSelect from './WrappingSelect.vue';

const props = defineProps({ title: { type: String, required: true }, model: Object, busy: Boolean });
const emit = defineEmits(['change']);
const titleId = useId();
const preview = 5;
const expanded = ref(false);
const plot = ref(null);
const day = ref('');
const highlights = computed(() => Number.isFinite(props.model?.total) && props.model.highlights?.length && {
  layout: 'inline',
  items: props.model.highlights.map(({ label, value }) => ({ key: label, label, value, tone: 'blue' }))
});
const trend = computed(() => props.model?.trend);
const peak = computed(() => trend.value?.points.reduce((best, point) => !best || point.value > best.value ? point : best, null));
const future = computed(() => trend.value?.future || props.model?.selection?.range < 0);
const selected = computed(() => trend.value?.points.find(point => point.date === day.value)
  ?? trend.value?.points.at(future.value ? 0 : -1));
const isPeak = computed(() => peak.value?.value > 0 && peak.value === selected.value);
const slots = ref(0);
const shortDays = computed(() => slots.value > 0 && slots.value < trend.value?.points.length && trend.value.points.length <= 7);
const columns = computed(() => slots.value && !shortDays.value && slots.value < trend.value?.points.length
  ? `minmax(calc((100% + var(--ui-label-gap)) / ${slots.value} - var(--ui-label-gap)), max-content)` : null);
const rows = computed(() => props.model?.comparison?.items || []);
const visibleRows = computed(() => expanded.value ? rows.value : rows.value.slice(0, preview));
const selectionKey = computed(() => JSON.stringify([props.title, props.model?.selection, trend.value?.start, trend.value?.end]));

watch([selectionKey, plot], () => {
  day.value = '';
  expanded.value = false;
  if (plot.value) plot.value.scrollLeft = future.value ? 0 : plot.value.scrollWidth;
}, { flush: 'post' });

watch(plot, (element, previous, onCleanup) => {
  if (!element) return;
  const observer = new ResizeObserver(async ([entry]) => {
    const style = getComputedStyle(element);
    const gap = parseFloat(style.columnGap);
    const width = parseFloat(style.fontSize) * 3.85;
    slots.value = Math.max(1, Math.floor((entry.contentRect.width + gap) / (width + gap)));
    await nextTick();
    if (element !== plot.value) return;
    const active = element.querySelector('[aria-pressed="true"]');
    if (!active) return;
    const viewport = element.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < viewport.left) element.scrollLeft += item.left - viewport.left;
    if (item.right > viewport.right) element.scrollLeft += item.right - viewport.right;
  });
  observer.observe(element);
  onCleanup(() => observer.disconnect());
}, { flush: 'post' });

function change(key, value) {
  if (value !== props.model.selection[key]) emit('change', { ...props.model.selection, [key]: value });
}

function useSelect({ options }) {
  return options.length > 4 || options.some(option => option.label.length > 6);
}

function choose(control, index) {
  change(control.key, control.options[index].value);
}

function selectDay(index) {
  const point = trend.value.points[index];
  if (!point) return;
  day.value = point.date;
  plot.value.children[index].querySelector('button').focus();
}
</script>

<style scoped>
.insight-board {
  min-width: 0;
  color: var(--ui-text-body);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.insight-board > header { flex-wrap: wrap; gap: var(--ui-field-gap); }
.insight-title { font-size: var(--ui-type-body); }
.insight-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  margin-block-start: var(--ui-field-gap);
  gap: var(--ui-field-gap);
  font-size: var(--ui-type-label);
  background: radial-gradient(ellipse at 0% 0%, var(--ui-chip-sky-bg), transparent 68%), var(--ui-filter-bg);
}
.insight-domains {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-inline-gap);
}
.insight-domains .compact-choice {
  flex-direction: column;
  text-wrap: balance;
  padding: var(--ui-inline-gap);
}
.insight-domains > :last-child:nth-child(odd) { grid-column: 1 / -1; }
.insight-domain-name, .insight-caption-title { font-size: var(--ui-type-label); }
.insight-domain-value { font-size: var(--ui-type-section); }
.insight-domain-value + .soft { flex: 1 0 auto; }
[aria-pressed="false"] > .insight-domain-value { color: var(--ui-blue-800); }
[aria-pressed="false"]:nth-child(2) > .insight-domain-value { color: var(--ui-metric-indigo); }
[aria-pressed="false"]:nth-child(3) > .insight-domain-value { color: var(--ui-chip-green-text); }
[aria-pressed="false"]:nth-child(4) > .insight-domain-value { color: var(--ui-chip-sky-text); }
.insight-highlights :deep(.metric-links) {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-inline-gap) var(--ui-list-padding-x);
}
.insight-highlights :deep(.metric-line) {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, max-content) auto;
  gap: var(--ui-inline-gap);
  justify-content: start;
  text-align: left;
}
.insight-highlights :deep(.metric-label) {
  font-size: var(--ui-type-meta);
  color: var(--ui-text-muted);
  text-wrap: balance;
}
.insight-highlights :deep(.metric-link:last-child:nth-child(odd)) { grid-column: 1 / -1; }
.insight-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 21em), 1fr));
  gap: var(--ui-inline-gap) var(--ui-list-padding-x);
  align-items: center;
}
.insight-control {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr);
  gap: var(--ui-inline-gap);
  align-items: center;
}
.insight-control > .muted { max-width: 6em; }
.insight-control .insight-options { flex-wrap: wrap; }
.insight-control .compact-choice { padding-block: var(--ui-inline-gap); padding-inline: var(--ui-field-gap); }
.insight-total { gap: var(--ui-inline-gap) var(--ui-field-gap); }
.insight-controls + .insight-total { padding-block-start: var(--ui-field-gap); border-block-start: var(--ui-field-border); }
.insight-number { color: var(--ui-blue-800); font-size: var(--ui-type-page); line-height: var(--ui-leading-heading); }
.insight-charts {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ui-card-gap);
}
.insight-trend, .insight-comparison { min-width: 0; }
.insight-caption { justify-content: space-between; }
.insight-peak, .insight-reading { color: var(--ui-blue-800); font-size: var(--ui-type-meta); }
.insight-peak { font-weight: var(--ui-weight-emphasis); }
.insight-plot {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(max-content, 1fr);
  scroll-snap-type: x mandatory;
  scroll-padding-inline: var(--ui-label-gap);
  gap: var(--ui-label-gap);
  overflow-x: auto;
  padding: var(--ui-field-gap) var(--ui-label-gap);
  font-size: var(--ui-type-caption);
  background: repeating-linear-gradient(to top, var(--ui-line) 0 1px, transparent 1px 25%)
    center var(--ui-field-gap) / 100% calc(100% - 2 * var(--ui-field-gap) - var(--ui-compact-height)) no-repeat;
}
.insight-column {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 3.2em;
  scroll-snap-align: start;
}
.insight-week .insight-column { min-width: 2.5em; }
.insight-bin {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: calc(var(--ui-control-height) * 2);
  margin-block: 1.7em var(--ui-inline-gap);
  width: 100%;
}
.insight-bin strong { flex: none; color: var(--ui-blue-900); }
.insight-fill {
  flex: none;
  width: min(55%, 2em);
  border-radius: var(--ui-inline-gap) var(--ui-inline-gap) 0 0;
  background: linear-gradient(to top, var(--ui-blue-700), var(--ui-blue-400));
}
.insight-fill.is-selected { background: linear-gradient(to top, var(--ui-metric-teal), var(--ui-metric-mint)); }
.insight-column .compact-choice { width: 100%; padding-inline: var(--ui-label-gap); }
.insight-column .compact-choice::after { content: ''; position: absolute; inset: 0; }
.insight-comparison dl {
  display: grid;
  gap: var(--ui-field-gap);
  max-height: var(--ui-result-list-max-height);
  overflow-y: auto;
  margin: var(--ui-field-gap) 0 0;
}
.insight-group {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--ui-label-gap) var(--ui-field-gap);
  align-items: center;
}
.insight-group dd { display: contents; }
.insight-group dt { font-weight: var(--ui-weight-emphasis); }
.insight-group strong { color: var(--ui-blue-800); font-size: var(--ui-type-value); }
.insight-track {
  grid-column: 1 / -1;
  border-radius: var(--ui-compact-radius);
  height: var(--ui-result-progress-height);
  background: var(--ui-result-progress-bg);
}
.insight-track > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(100deg, var(--ui-blue-700), var(--ui-metric-ice));
}
.insight-group:nth-child(4n + 2) .insight-track > span { background: linear-gradient(100deg, var(--ui-metric-teal), var(--ui-metric-mint)); }
.insight-group:nth-child(4n + 3) .insight-track > span { background: linear-gradient(100deg, var(--ui-metric-indigo), var(--ui-metric-periwinkle)); }
.insight-group:nth-child(4n + 4) .insight-track > span { background: linear-gradient(100deg, var(--ui-metric-amber), var(--ui-metric-gold)); }
@media (min-width: 520px) {
  .insight-domains:has(> :nth-child(3):last-child),
  .insight-highlights :deep(.metric-links) {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
  }
  .insight-domains > :last-child:nth-child(odd),
  .insight-highlights :deep(.metric-link:last-child:nth-child(odd)) { grid-column: auto; }
}
@media (min-width: 520px) and (max-width: 899px) {
  .insight-highlights :deep(.metric-link:not(:only-child) .metric-line) {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-label-gap);
  }
}
@media (min-width: 900px) {
  .insight-domains { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
  .insight-trend:not(:only-child) { padding-inline-end: var(--ui-card-gap); border-inline-end: var(--ui-field-border); }
  .insight-charts:has(.insight-trend + .insight-comparison) { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); }
}
</style>
