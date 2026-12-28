<template>
  <strong class="score-summary-value">
    <span>{{ summary.text }}</span><span v-if="summary.note" class="score-summary-note">{{ summary.note }}</span>
  </strong>
</template>

<script setup>
defineProps({ summary: { type: Object, required: true } });
</script>

<style scoped>
.score-summary-value {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: baseline;
  line-height: var(--ui-leading-control);
  font-variant-numeric: tabular-nums;
  min-width: 0;
  max-width: 100%;
  margin-inline-start: auto;
  text-align: right;
  color: var(--ui-blue-700);
  overflow-wrap: anywhere;
  word-break: keep-all;
}
.score-summary-note {
  flex: 0 0 auto;
  max-width: 100%;
  font-size: var(--ui-type-label);
  font-weight: 500;
  color: var(--ui-text-muted);
}
</style>
