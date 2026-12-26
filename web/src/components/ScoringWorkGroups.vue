<template>
  <span class="group-scope">
    <WorkGroupLabel v-for="id in criteria.workGroupIds" :key="id"
      :name="optionName(dictionaries, 'workGroupIds', id)" :department="groupDepartment(dictionaries, id)" />
    <span v-for="tag in otherTags" :key="tag.key" class="chip" :class="'chip-' + tag.tone">{{ tag.label }}</span>
  </span>
</template>
<script setup>
import { computed } from 'vue';
import { dimensions, groupDepartment, optionName } from '@/runtime/scoringParticipantScope.js';
import WorkGroupLabel from './WorkGroupLabel.vue';

const props = defineProps({ criteria: { type: Object, required: true }, dictionaries: { type: Object, required: true } });
const tones = { natureIds: 'orange', departmentIds: 'blue', identityIds: 'sky' };
const otherTags = computed(() => {
  const tags = [];
  const departments = new Set(props.criteria.workGroupIds.map(id => props.dictionaries.workGroupIds.get(id)?.departmentId));
  for (const {key, same} of dimensions) {
    const value = props.criteria[key];
    if (key === 'workGroupIds' || value == null) continue;
    if (value === 'same') tags.push({key, label: same, tone: tones[key]});
    else for (const id of value) {
      if (key === 'departmentIds' && departments.has(id)) continue;
      tags.push({key: key + id, label: optionName(props.dictionaries, key, id), tone: tones[key]});
    }
  }
  return tags;
});
</script>
<style scoped>
.group-scope { display: inline-flex; align-items: center; flex-wrap: wrap; min-width: 0; gap: var(--ui-inline-gap); }
.group-scope > .chip { max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
</style>
