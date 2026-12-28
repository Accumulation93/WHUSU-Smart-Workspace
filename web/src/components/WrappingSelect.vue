<template>
  <span class="field-input wrapping-select">
    <span class="wrapping-select-value" aria-hidden="true"><slot name="value">{{ label }}</slot></span>
    <UiIcon class="wrapping-select-arrow" name="chevron-right" size-role="context-trailing" />
    <slot />
  </span>
</template>

<script setup>
import UiIcon from './UiIcon.vue';
defineProps({ label: String });
</script>

<style scoped>
.wrapping-select {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--ui-inline-gap);
  min-width: 0;
}
.wrapping-select-value { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.wrapping-select-arrow { flex: none; transform: rotate(90deg); }
.wrapping-select > :slotted(select) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  font: inherit;
  cursor: pointer;
}
.wrapping-select:focus-within { outline: 2px solid var(--ui-line-blue); }
.wrapping-select:has(select:disabled) { color: var(--ui-disabled-text); background: var(--ui-disabled-bg); }
.wrapping-select > :slotted(select:disabled) { cursor: default; }
</style>
