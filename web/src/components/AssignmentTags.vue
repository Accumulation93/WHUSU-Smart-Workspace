<template>
  <span v-if="tags.length" class="assignment-tags">
    <span v-for="tag in tags" :key="tag.key" class="chip" :class="'chip-' + tag.tone">{{ tag.label }}</span>
  </span>
</template>
<script setup>
import { computed } from 'vue';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';

const props = defineProps({ assignment: { type: Object, required: true }, showMissing: Boolean });
const tags = computed(() => {
  const item = props.assignment;
  const entries = [
    ['nature', 'orange', item.assignmentNatureLabel || item.assignmentNatureName || item.natureName || (props.showMissing ? relations.natureMissing : '')],
    ['department', 'blue', item.departmentName || item.department],
    ['workGroup', 'green', item.workGroupName || item.workGroup],
    ['identity', 'sky', item.identityCategoryName || item.identityCategory || item.identity],
    ['role', 'role', item.positionName || item.roleName || item.assignmentName]
  ];
  const seen = new Set();
  const result = [];
  for (const [key, tone, value] of entries) {
    const label = typeof value === 'string' ? value.trim() : '';
    if (!label || seen.has(label)) continue;
    seen.add(label);
    result.push({ key, tone, label });
  }
  if (props.showMissing && !result.some(tag => tag.key !== 'nature')) {
    const label = item.assignmentLabel || ui.assignmentUnavailable;
    if (!seen.has(label)) result.push({ key: 'fallback', tone: 'blue', label });
  }
  return result;
});
</script>
<style scoped>
.assignment-tags { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ui-inline-gap); min-width: 0; }
.assignment-tags .chip { display: block; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.assignment-tags .chip-role { color: var(--ui-role-label-text); border-color: var(--ui-role-label-border); background: var(--ui-role-label-bg); }
</style>
