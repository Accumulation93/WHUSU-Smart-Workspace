<template>
  <span class="work-group-label">
    <strong>{{ name }}</strong>
    <span v-if="department" class="chip" :class="warning ? 'chip-orange' : 'chip-blue'">{{ department }}</span>
  </span>
</template>
<script setup>
defineProps({ name: String, department: String, warning: Boolean });
</script>
<style scoped>
.work-group-label { display: inline-flex; flex-wrap: wrap; align-items: center; min-width: 0; max-width: 100%; gap: var(--ui-inline-gap); }
.work-group-label > * { min-width: 0; max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
button.compact-choice > .work-group-label { justify-content: inherit; }
button.compact-choice[aria-pressed="true"] > .work-group-label > .chip-blue {
  border: var(--ui-hero-context-border);
  background: transparent;
  color: inherit;
}
</style>
