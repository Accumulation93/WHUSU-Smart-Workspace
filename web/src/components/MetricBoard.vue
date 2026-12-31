<template>
  <section v-if="model?.layout === 'compact'" class="metric-board metric-compact" :aria-label="model.title">
    <span class="metric-line">
      <span class="section-title metric-title">{{ model.title }}</span>
      <strong class="metric-number">{{ model.value }}</strong>
    </span>
    <span v-if="model.note" class="metric-note">{{ model.note }}</span>
    <span v-if="model.items.length" class="metric-highlights">
      <span v-for="item in model.items" :key="item.key" class="metric-line">
        <span class="metric-label">{{ item.label }}</span>
        <strong class="metric-count">{{ item.value }}</strong>
      </span>
    </span>
  </section>
  <section v-else-if="model?.items?.length" class="metric-board" :class="model.layout === 'inline' ? 'metric-inline' : 'metric-card'" :aria-label="model.title">
    <div v-if="model.title || model.note" class="metric-head">
      <span class="metric-title">{{ model.title }}</span>
      <span v-if="model.note" class="metric-note">{{ model.note }}</span>
      <strong v-if="model.value != null" class="metric-number">{{ model.value }}</strong>
    </div>
    <div v-if="model.layout === 'inline'" class="metric-links">
      <component v-for="item in model.items" :is="item.action ? 'button' : 'div'" :key="item.key"
        :type="item.action ? 'button' : undefined" class="metric-link" :class="['metric-' + item.tone, { 'metric-action btn-quiet': item.action }]"
        :aria-label="item.ariaLabel || undefined" @click="item.action && emit('choose', { key: item.key })">
        <span class="metric-line">
          <span v-if="item.label" class="metric-label">{{ item.label }}</span>
          <strong class="metric-count">{{ item.displayValue ?? item.value }}</strong>
        </span>
        <span v-if="item.total > 0 && item.value != null" class="metric-track" aria-hidden="true">
          <span class="metric-segment ui-metric-rise" :style="{ width: item.value * 100 / item.total + '%' }" />
        </span>
      </component>
    </div>
    <template v-else>
      <div v-if="model.value > 0" class="metric-track ui-metric-rise" aria-hidden="true">
        <span v-for="item in parts" :key="item.key" class="metric-segment" :class="'metric-' + item.tone"
          :style="{ width: item.value * 100 / model.value + '%' }" />
      </div>
      <div class="metric-legend">
        <div v-for="item in parts" :key="item.key" class="metric-line" :class="'metric-' + item.tone">
          <i class="metric-dot" aria-hidden="true" /><span class="metric-label">{{ item.label }}</span>
          <strong class="metric-count">{{ item.value }}</strong>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed } from 'vue';
const props = defineProps({ model: Object });
const emit = defineEmits(['choose']);
const parts = computed(() => props.model.items.length === 2 ? props.model.items : props.model.items.filter(item => item.value > 0));
</script>

<style scoped>
.metric-board {
  --ui-board-ink: var(--ui-blue-700);
  --ui-board-tint: var(--ui-blue-400);
  display: flex;
  min-width: 0;
  box-sizing: border-box;
  color: var(--ui-text);
  font-size: var(--ui-type-body);
  font-variant-numeric: tabular-nums;
  line-height: 1.45;
}
.metric-card {
  flex-direction: column;
  gap: var(--ui-field-gap);
  padding: var(--ui-card-padding-y) var(--ui-card-padding-x);
  border-radius: var(--ui-card-radius);
  border: 1px solid var(--ui-line);
  background: radial-gradient(ellipse at 9% 0%, var(--ui-chip-sky-bg), transparent 76%), var(--ui-card-bg);
  box-shadow: var(--ui-field-shadow);
}
.metric-compact, .metric-highlights {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  gap: var(--ui-label-gap) var(--ui-card-padding-x);
}
.metric-compact .metric-number, .metric-compact .metric-count { margin-left: 0; color: var(--ui-blue-700); }
.metric-compact .metric-note { margin-left: 0; overflow-wrap: anywhere; }
.metric-compact .metric-title { margin: 0; font-size: var(--ui-type-section); }
.metric-compact .metric-line { max-width: 100%; }
.metric-highlights { column-gap: var(--ui-list-gap); }
.metric-highlights .metric-line { gap: var(--ui-label-gap); }
.metric-head, .metric-line {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: var(--ui-inline-gap);
}
.metric-head { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--ui-inline-gap); }
.metric-title { font-weight: 700; font-size: var(--ui-type-emphasis); }
.metric-note { grid-area: 2 / 1 / 3 / -1; color: var(--ui-text-muted); font-size: var(--ui-type-meta); }
.metric-number { margin-left: auto; color: var(--ui-blue-700); font-size: var(--ui-type-section); font-weight: 700; }
.metric-track {
  display: flex;
  width: 100%;
  height: 7px;
  border-radius: var(--ui-compact-radius);
  overflow: hidden;
  background: var(--ui-result-progress-bg);
}
.metric-segment {
  display: block;
  height: 100%;
  background: linear-gradient(100deg, var(--ui-board-ink), var(--ui-board-tint));
}
.metric-segment + .metric-segment { box-shadow: inset 1px 0 var(--ui-line); }
.metric-legend {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-inline-gap) var(--ui-card-padding-x);
}
.metric-legend .metric-line:only-child { grid-column: 1 / -1; }
.metric-legend .metric-count { margin-left: 0; }
.metric-label { color: var(--ui-text-body); min-width: 0; overflow-wrap: anywhere; font-size: var(--ui-type-label); }
.metric-count { margin-left: auto; color: var(--ui-text); font-weight: 700; font-size: var(--ui-type-emphasis); overflow-wrap: anywhere; }
.metric-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--ui-board-tint), var(--ui-board-ink));
}
.metric-inline { align-items: center; max-width: 100%; }
.metric-links { min-width: 0; }
.metric-link {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  min-width: 0;
  gap: var(--ui-label-gap);
  padding: 0;
  line-height: 1.4;
}
.metric-link.metric-action { min-width: var(--ui-control-height); min-height: var(--ui-control-height); }
.metric-link .metric-line { justify-content: center; flex-wrap: wrap; max-width: 100%; }
.metric-link .metric-count { margin-left: 0; color: var(--ui-blue-700); }
.metric-link .metric-track { height: 3px; }
.metric-teal { --ui-board-ink: var(--ui-metric-teal); --ui-board-tint: var(--ui-metric-mint); }
.metric-amber { --ui-board-ink: var(--ui-metric-amber); --ui-board-tint: var(--ui-metric-gold); }
.metric-sky { --ui-board-ink: var(--ui-metric-sky); --ui-board-tint: var(--ui-metric-ice); }
.metric-slate { --ui-board-ink: var(--ui-text-muted); --ui-board-tint: var(--ui-text-soft); }
.metric-indigo { --ui-board-ink: var(--ui-metric-indigo); --ui-board-tint: var(--ui-metric-periwinkle); }
@media (min-width: 520px) {
  .metric-head { display: flex; flex-wrap: wrap; }
  .metric-note { margin-left: var(--ui-inline-gap); }
  .metric-legend { grid-template-columns: repeat(auto-fit, minmax(142px, 1fr)); }
}
@media (min-width: 900px) {
  .metric-legend { grid-template-columns: repeat(auto-fit, minmax(168px, 1fr)); }
}
</style>
