<template>
  <div class="scoring-guidance" :class="{ 'scoring-guidance--warning': warning }">
    <svg v-if="warning" class="scoring-guidance-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7v1" /></svg>
    <slot />
  </div>
</template>

<script setup>
defineProps({ warning: Boolean });
</script>

<style scoped>
.scoring-guidance {
  min-width: 0;
  color: var(--ui-text-muted);
  font-size: var(--ui-type-meta);
  line-height: var(--ui-leading-body);
  overflow-wrap: anywhere;
}
.scoring-guidance--warning {
  display: flex;
  align-items: flex-start;
  gap: var(--ui-inline-gap);
  padding: var(--ui-control-padding-y) var(--ui-list-padding-x);
  border: 1px solid var(--ui-chip-orange-border);
  border-radius: var(--ui-field-radius);
  background: var(--ui-chip-orange-bg);
  color: var(--ui-text-body);
}
.scoring-guidance-icon { flex: none; width: var(--ui-type-body); height: var(--ui-type-body); margin-top: var(--ui-label-gap); fill: none; stroke: var(--ui-chip-orange-text); stroke-width: 1.8; stroke-linecap: round; }
</style>
