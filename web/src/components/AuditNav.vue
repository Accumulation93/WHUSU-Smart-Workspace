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
import portalCopy from '@/locales/zh-CN/shared/portal.js';
import { hasCapability } from '@/shared/authorizationAccessView.js';
import { session } from '@/runtime/session.js';

defineProps({ active: String });
defineEmits(['enter']);

function allowed(access, key) {
  return session.identityModel !== 'unified' || Boolean(session.context?.assignmentId && hasCapability(access, key, false));
}
function entries(access) {
  const read = allowed(access, 'audit.submissions.read');
  return [
    { key: 'mySubmissions', label: copy.audit.tabMySubmissions, route: 'auditMySubmissions', visible: read || allowed(access, 'audit.submissions.create') },
    { key: 'pending', label: copy.audit.tabPending, route: 'auditPending', visible: allowed(access, 'audit.submissions.approve') },
    { key: 'history', label: copy.audit.tabHistory, route: 'auditHistory', visible: read },
    { key: 'verification', label: portalCopy.cards.auditVerification, route: 'auditVerification',
      visible: session.identityModel === 'unified' && hasCapability(access, 'audit.verification.verify', false) }
  ].filter(entry => entry.visible);
}
</script>
