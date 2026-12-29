<template>
  <AuthorizedManagementTabs v-slot="{ hasPrimaryTabs, access }" sub-app="audit" :business-label="copy.audit.title"
    :business-available="current => entries(current).length > 0">
    <WorkflowTabs :active="active" :secondary="hasPrimaryTabs" :entries="entries(access)" @enter="$emit('enter', allowed(access, 'audit.submissions.read'))">
      <slot :can-create="allowed(access, 'audit.submissions.create')" :can-read="allowed(access, 'audit.submissions.read')" />
    </WorkflowTabs>
  </AuthorizedManagementTabs>
</template>

<script setup>
import AuthorizedManagementTabs from './AuthorizedManagementTabs.vue';
import WorkflowTabs from './WorkflowTabs.vue';
import copy from '@/locales/zh-CN/index.js';
import { auditAllowed as allowed, auditEntries as entries } from '@/runtime/workflowEntries.js';

defineProps({ active: String });
defineEmits(['enter']);

</script>
