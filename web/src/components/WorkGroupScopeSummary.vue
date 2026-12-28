<template>
  <span v-for="(line, index) in lines" :key="index" class="muted">{{ line }}</span>
  <template v-if="rows.length">
    <span v-if="owners.length && !readOnly" class="notice-line">{{ scoring.participantScope.groupMismatch }}</span>
    <component :is="fold ? 'details' : 'span'" class="stack-tight">
      <component v-if="rows.length > 2" :is="fold ? 'summary' : 'span'">
        <template v-if="fold">{{ picker.workGroup }} </template><span class="muted">{{ controls.selectedItems(rows.length) }}</span>
        <span v-if="owners.length || hasUnknown" class="scope-preview row row-wrap">
          <span v-for="label in owners" :key="label" class="chip chip-orange scope-owner">{{ label }}</span>
          <span v-if="hasUnknown" class="chip chip-blue scope-owner">{{ unknownOwner }}</span>
        </span>
      </component>
      <span class="row row-wrap" :class="{ 'scope-compact-list': compact && rows.length > 2 }">
        <span v-if="!compact && !fold" class="muted">{{ picker.workGroup }}</span>
        <WorkGroupLabel v-for="item in rows" :key="item.id" :name="item.name"
          :department="readOnly && item.moved ? item.moved : item.department" :warning="!!item.moved" />
      </span>
    </component>
  </template>
</template>

<script setup>
import { computed } from 'vue';
import WorkGroupLabel from './WorkGroupLabel.vue';
import controls from '@/locales/zh-CN/shared/controlLayout.js';
import picker from '@/locales/zh-CN/shared/personnelPicker.js';
import scoring from '@/locales/zh-CN/shared/scoringExtension.js';
import auth from '@/locales/zh-CN/shared/authorization.js';
const props = defineProps({
  clause: Object, groups: { type: Map, required: true }, compact: Boolean, lines: Array,
  departments: Array, readOnly: Boolean
});
const ownerLabel = name => auth.dimensionLabel(auth.fieldLabels.departmentId, name);
const unknownOwner = ownerLabel(auth.permissionUnavailable);
const rows = computed(() => {
  const clause = props.clause;
  if (clause?.type !== 'scope' || clause.sameWorkGroup || !clause.workGroupIds?.length) return [];
  const allowed = new Set(clause.sameDepartment ? [] : (clause.departmentIds || []).map(String));
  const departments = new Map((props.departments || []).map(row => [String(row.id), row.name]));
  return clause.workGroupIds.map(id => {
    const group = props.groups.get(id);
    const key = String(group?.departmentId ?? '');
    const owner = key && departments.get(key);
    return {
      id, name: group?.displayName || group?.name || scoring.visibilityGroups.unavailableOption,
      department: owner || unknownOwner, unknown: !owner,
      moved: owner && allowed.size && !allowed.has(key) ? ownerLabel(owner) : ''
    };
  });
});
const fold = computed(() => !props.compact && rows.value.length > 2);
const owners = computed(() => [...new Set(rows.value.map(item => item.moved).filter(Boolean))]);
const hasUnknown = computed(() => rows.value.some(item => item.unknown));
</script>
<style scoped>
.scope-owner { min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
details[open] > summary .scope-preview,
details:not([open]) > summary .scope-compact-list { display: none; }
</style>
