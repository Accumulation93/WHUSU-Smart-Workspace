<template>
  <summary class="scope-condition-summary">
    <span class="scope-condition-value"><slot /></span>
    <UiIcon class="scope-condition-arrow" name="chevron-right" size-role="context-trailing" />
  </summary>
</template>

<script setup>
import UiIcon from './UiIcon.vue';
</script>

<style scoped>
.scope-condition-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--ui-inline-gap);
  min-height: var(--ui-control-height);
  cursor: pointer;
  list-style: none;
  line-height: var(--ui-leading-body);
}
.scope-condition-summary::-webkit-details-marker { display: none; }
.scope-condition-value {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-inline-gap);
  min-width: 0;
  overflow-wrap: anywhere;
}
.scope-condition-value > :slotted(*) { min-width: 0; max-width: 100%; }
details[open] > .scope-condition-summary > .scope-condition-arrow { transform: rotate(90deg); }
</style>
