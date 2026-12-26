<template>
  <span class="work-group-label">
    <strong>{{ name }}</strong>
    <span v-if="department" class="chip chip-blue">{{ department }}</span>
  </span>
</template>
<script setup>
defineProps({ name: String, department: String });
</script>
<style scoped>
.work-group-label { display: inline-flex; flex-wrap: wrap; align-items: center; min-width: 0; max-width: 100%; gap: var(--ui-inline-gap); }
.work-group-label > * { min-width: 0; max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
</style>
