<template>
  <span v-if="tags.length" class="assignment-tags" v-bind="$attrs">
    <span v-for="tag in tags" :key="tag.key" class="chip" :class="'chip-' + tag.tone">{{ tag.label }}</span>
  </span>
  <slot v-else />
</template>
<script>
import { shortGroupName } from '@/shared/workGroupLabels.js';
export function pickerGroupName(item) {
  return shortGroupName(item.workGroupName || item.workGroup, item.departmentName || item.department);
}
</script>
<script setup>
import { computed } from 'vue';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';

defineOptions({ inheritAttrs: false });
const props = defineProps({ assignment: { type: Object, required: true }, showMissing: Boolean, personName: String, workGroupLabel: String });
function legacyRole(item, labels) {
  const value = item.assignmentLabel || (props.personName ? item.label : '');
  if (typeof value !== 'string' || !value.trim()) return '';
  const label = value.trim();
  const known = [props.personName, item.name, ...labels].filter(text => typeof text === 'string' && text.trim())
    .map(text => text.trim().split(/\s*·\s*/)).sort((a,b) => b.length - a.length);
  const parts = label.split(/\s*·\s*/);
  const extra = [];
  for (let index = 0; index < parts.length;) {
    const match = known.find(tokens => tokens.every((part, offset) => parts[index + offset] === part));
    if (match) index += match.length;
    else extra.push(parts[index++]);
  }
  if (extra.length === parts.length) return label;
  return [...new Set(extra)].filter(Boolean).join(' · ');
}
const tags = computed(() => {
  const item = props.assignment;
  const entries = [
    ['nature', 'orange', item.assignmentNatureLabel || item.assignmentNatureName || item.natureName || (props.showMissing ? relations.natureMissing : '')],
    ['department', 'blue', item.departmentName || item.department],
    ['workGroup', 'green', props.workGroupLabel || pickerGroupName(item)],
    ['identity', 'sky', item.identityCategoryName || item.identityCategory || item.identity]
  ];
  const result = [];
  for (const [key, tone, value] of entries) {
    const label = typeof value === 'string' ? value.trim() : '';
    if (label) result.push({ key, tone, label });
  }
  const labels = result.filter(tag => tag.label !== relations.natureMissing).map(tag => tag.label);
  if (props.workGroupLabel) labels.push(pickerGroupName(item));
  const explicit = item.positionName || item.roleName || item.assignmentName;
  const role = typeof explicit === 'string' && explicit.trim() ? explicit.trim() : legacyRole(item, labels);
  if (role && !(item.roleName === role && role === result.find(tag => tag.key === 'identity')?.label)) result.push({ key: 'role', tone: 'role', label: role });
  if (props.showMissing && !result.some(tag => tag.key !== 'nature')) {
    result.push({ key: 'fallback', tone: 'blue', label: ui.assignmentUnavailable });
  }
  return result;
});
</script>
<style scoped>
.assignment-tags { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ui-inline-gap); min-width: 0; }
.assignment-tags .chip { display: block; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.assignment-tags .chip-role { color: var(--ui-role-label-text); border-color: var(--ui-role-label-border); background: var(--ui-role-label-bg); }
</style>
