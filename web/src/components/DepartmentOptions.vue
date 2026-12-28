<template>
  <template v-for="[department, items] in sections" :key="department">
    <optgroup v-if="department" :label="department">
      <option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option>
    </optgroup>
    <template v-else>
      <option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option>
    </template>
  </template>
</template>
<script setup>
import { computed } from 'vue';

const props = defineProps({ options: { type: Array, required: true } });
const sections = computed(() => {
  const grouped = new Map();
  for (const item of props.options) {
    const department = item.departmentName || '';
    if (!grouped.has(department)) grouped.set(department, []);
    grouped.get(department).push(item);
  }
  return grouped;
});
</script>
