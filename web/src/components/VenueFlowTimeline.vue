<template>
  <div v-if="steps.length" class="stack">
    <details v-for="step in steps" :key="step.key" class="list-row flow-step" :class="step.state">
      <summary class="stack-tight"><strong>{{ step.name }}</strong><span>{{ step.label }}</span></summary>
      <div v-if="step.snapshot" class="stack-tight flow-expanded">
        <span v-if="!step.snapshot.automatic && step.snapshot.approverName"><strong>{{ step.snapshot.directApproval ? directCopy.directApprovalActor : native.copy_866290fa02 }}</strong><PersonLink :name="step.snapshot.approverName" :person-id="step.snapshot.approverPersonId" :assignment-id="step.snapshot.approverAssignmentId" /></span>
        <span v-if="!step.snapshot.automatic && step.assignment">
          <strong>{{ native.approverAssignment }}</strong>
          <AssignmentTags v-if="step.position" :assignment="step.position" />
          <template v-else>{{ step.assignment }}</template>
        </span>
        <span v-if="step.snapshot.approvedAt"><strong>{{ native.copy_dcadcebf08 }}</strong>{{ formatDetailTime(step.snapshot.approvedAt, step.snapshot.approvedAtReviewStatus) }}</span>
        <span v-if="step.snapshot.comment"><strong>{{ native.copy_3b3b392755 }}</strong>{{ step.snapshot.comment }}</span>
      </div>
    </details>
  </div>
</template>
<script setup>
import { computed } from 'vue';
import AssignmentTags, { pickerGroupName } from './AssignmentTags.vue';
import copy from '@/locales/zh-CN/shared/generated/subpackages/venue/utils/flowTimeline.js';
import native from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals.js';
import { formatDetailTime } from '@/runtime/dateTime.js';
import { venueProgress } from '@/runtime/venuePresentation.js';
import factsCopy from '@/locales/zh-CN/shared/venueFacts.js';
import directCopy from '@/locales/zh-CN/shared/approvalDirect.js';
const props = defineProps({ progress: Object });

function historicalPosition(snapshot, title) {
  const role = snapshot?.approverAssignmentSnapshot;
  if (!title || snapshot.automatic || (role.assignmentLabel && role.assignmentLabel !== title)) return null;
  if (snapshot.approverAssignmentId && snapshot.approverAssignmentId !== role.assignmentId) return null;
  const { identityCategoryName, departmentName, workGroupName } = role;
  if (!identityCategoryName || !departmentName || (role.workGroupId && !workGroupName)) return null;
  const names = [identityCategoryName, departmentName, workGroupName].filter(Boolean);
  if (names.some(value => typeof value !== 'string' || !value.trim() || value.trim() !== value)) return null;
  const position = { identityCategoryName, departmentName, workGroupName };
  return pickerGroupName(position) === (workGroupName || '') ? position : null;
}

const steps = computed(() => {
  const progress = venueProgress(props.progress);
  if (!progress) return [];
  return Array.from({ length: Number(progress.totalSteps) || 0 }, (_, index) => {
    const snapshot = [...(progress.snapshots || [])].reverse().find(item => Number(item.stepIndex ?? item.step_index) === index
      && (!progress.flowId || String(item.flowId || item.flow_id || '') === String(progress.flowId)));
    const rejected = progress.isRejected && index === Number(progress.rejectStep);
    const done = !rejected && (progress.isApproved || index < Number(progress.isRejected ? progress.rejectStep : progress.currentStep));
    const assignment = snapshot?.approverAssignmentSnapshot;
    const complete = assignment?.assignmentId && assignment.departmentId && assignment.identityCategoryId;
    const title = complete ? [assignment.identityCategoryName, assignment.departmentName, assignment.workGroupName].filter(Boolean).join(' · ') : '';
    const label = snapshot?.directApproval ? assignment?.assignmentLabel || '' : complete
      ? assignment.assignmentLabel || title
      : snapshot?.approverAssignmentId || snapshot?.approverIdentityType === 'user' ? copy.historyAssignmentMissing : '';
    return {
      key: `${progress.flowId || 'legacy'}-${index}`, snapshot,
      name: progress.flowSteps?.[index]?.name || progress.flowSteps?.[index]?.stepName || snapshot?.stepName || factsCopy.defaultStepName(index + 1),
      state: rejected ? 'rejected' : done ? 'done' : 'pending',
      label: rejected ? copy.copy_70d7f7f742 : done ? (snapshot?.directApproval ? directCopy.directApprovalEvent : snapshot?.automatic ? copy.automaticApproved : copy.copy_2d8cba342c)
        : index === Number(progress.currentStep) && !progress.isRejected ? copy.copy_532a477356 : copy.copy_9baefe7c49,
      assignment: label,
      position: label ? historicalPosition(snapshot, title) : null
    };
  });
});
</script>
<style scoped>
.flow-step { display: block; }
.flow-step summary { cursor: pointer; }
.flow-step.done { background: var(--ui-chip-green-bg); }
.flow-step.rejected { background: var(--ui-chip-orange-bg); }
.flow-step[open] { background: var(--ui-card-bg); }
.flow-expanded { margin-top: var(--ui-field-gap); font-size: var(--ui-type-meta); }
.flow-expanded > span { overflow-wrap: anywhere; }
.flow-expanded > span > strong { margin-inline-end: var(--ui-label-gap); }
</style>
