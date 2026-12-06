<template>
  <div class="scoring-guidance" :class="{ 'scoring-guidance--warning': warning, 'scoring-guidance--table': rows.length }">
    <template v-if="rows.length">
      <div v-for="row in rows" :key="row.label" class="scoring-guidance-row">
        <span class="scoring-guidance-label">{{ row.label }}</span>
        <span>{{ row.value }}</span>
      </div>
    </template>
    <template v-else>
      <svg class="scoring-guidance-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7v1" /></svg>
      <div class="scoring-guidance-content"><slot /></div>
    </template>
  </div>
</template>

<script setup>
defineProps({ rows: { type: Array, default: () => [] }, warning: Boolean });
</script>

<style scoped>
.scoring-guidance {
  display: flex;
  align-items: flex-start;
  gap: var(--ui-inline-gap);
  min-width: 0;
  padding: var(--ui-control-padding-y) var(--ui-list-padding-x);
  border: 1px solid var(--ui-line-blue);
  border-radius: var(--ui-field-radius);
  background: var(--ui-option-selected-bg);
  color: var(--ui-text-body);
  font-size: var(--ui-type-meta);
  line-height: var(--ui-leading-body);
  overflow-wrap: anywhere;
}
.scoring-guidance-icon { flex: none; width: var(--ui-type-body); height: var(--ui-type-body); margin-top: var(--ui-label-gap); fill: none; stroke: var(--ui-blue-700); stroke-width: 1.8; stroke-linecap: round; }
.scoring-guidance-content { flex: 1; min-width: 0; }
.scoring-guidance--warning { background: var(--ui-chip-orange-bg); border-color: var(--ui-chip-orange-border); }
.scoring-guidance--warning .scoring-guidance-icon { stroke: var(--ui-chip-orange-text); }
.scoring-guidance--table { display: grid; gap: var(--ui-inline-gap); }
.scoring-guidance-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); gap: var(--ui-inline-gap); }
.scoring-guidance-label { font-weight: 700; color: var(--ui-blue-800); }
</style>
