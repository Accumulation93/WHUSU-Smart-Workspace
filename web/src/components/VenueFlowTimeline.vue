<template>
  <div v-if="steps.length" class="stack">
    <component :is="step.hasDetails ? 'details' : 'div'" v-for="step in steps" :key="step.key" class="list-row flow-step" :class="step.state">
      <component :is="step.hasDetails ? 'summary' : 'div'" class="row">
        <span class="list-row-main stack-tight">
          <strong>
            <PersonLink v-if="!step.hasDetails && step.actor" :name="step.actor" :person-id="step.snapshot.approverPersonId" :assignment-id="step.snapshot.approverAssignmentId" />
            <template v-else>{{ step.name }}</template>
          </strong>
          <span class="row-wrap">{{ step.label }}<span v-if="step.time" class="soft">{{ step.time }}</span></span>
        </span>
        <UiIcon v-if="step.hasDetails" name="chevron-right" class="flow-chevron" size-role="context-trailing" />
      </component>
      <div v-if="step.hasDetails" class="stack-tight flow-expanded">
        <span v-if="step.actor">
          <span class="muted">{{ step.snapshot.directApproval ? directCopy.directApprovalActor : native.copy_866290fa02 }}</span>
          <strong><PersonLink :name="step.actor" :person-id="step.snapshot.approverPersonId" :assignment-id="step.snapshot.approverAssignmentId" /></strong>
        </span>
        <span v-if="step.assignment">
          <span class="muted">{{ native.approverAssignment }}</span>
          <AssignmentTags v-if="step.position" :assignment="step.position" />
          <template v-else>{{ step.assignment }}</template>
        </span>
        <span v-else-if="step.missingAssignment" class="soft">{{ copy.historyAssignmentMissing }}</span>
        <span v-if="step.comment"><span class="muted">{{ native.copy_3b3b392755 }}</span>{{ step.comment }}</span>
      </div>
    </component>
  </div>
</template>
<script setup>
import { computed } from 'vue';
import AssignmentTags, { pickerGroupName } from './AssignmentTags.vue';
import UiIcon from './UiIcon.vue';
import copy from '@/locales/zh-CN/shared/generated/subpackages/venue/utils/flowTimeline.js';
import native from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals.js';
import { formatDetailTime } from '@/runtime/dateTime.js';
import { venueProgress } from '@/runtime/venuePresentation.js';
import factsCopy from '@/locales/zh-CN/shared/venueFacts.js';
import directCopy from '@/locales/zh-CN/shared/approvalDirect.js';
const props = defineProps({ progress: Object });
const clean = value => typeof value === 'string' ? value.trim() : '';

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
  const snapshots = new Map();
  for (const item of progress.snapshots) {
    if (!item || (item.stepIndex ?? item.step_index) == null) continue;
    if (progress.flowId && String(item.flowId || item.flow_id || '') !== progress.flowId) continue;
    snapshots.set(Number(item.stepIndex ?? item.step_index), item);
  }
  const rejectStep = progress.isRejected ? Math.max(0, Number(progress.rejectStep) || 0) : -1;
  return Array.from({ length: progress.totalSteps }, (_, index) => {
    const rejected = index === rejectStep;
    const done = progress.isApproved || index < (progress.isRejected ? rejectStep : progress.currentStep);
    const snapshot = done || rejected ? snapshots.get(index) : null;
    const step = progress.flowSteps?.[index];
    const name = clean(step?.name) || clean(step?.stepName) || clean(snapshot?.stepName) || factsCopy.defaultStepName(index + 1);
    const actor = snapshot?.automatic ? '' : clean(snapshot?.approverName);
    const comment = clean(snapshot?.comment);
    const assignment = snapshot?.automatic ? null : snapshot?.approverAssignmentSnapshot;
    const complete = assignment?.assignmentId && assignment.departmentId && assignment.identityCategoryId;
    const title = complete ? [assignment.identityCategoryName, assignment.departmentName, assignment.workGroupName].filter(clean).join(' · ') : '';
    const label = complete || snapshot?.directApproval ? clean(assignment?.assignmentLabel) || title : '';
    const missingAssignment = !snapshot?.automatic && !snapshot?.directApproval && !label
      && (snapshot?.approverAssignmentId || snapshot?.approverIdentityType === 'user');
    return {
      key: `${progress.flowId || 'legacy'}-${index}`, snapshot, name,
      time: snapshot && formatDetailTime(snapshot.approvedAt, snapshot.approvedAtReviewStatus),
      actor, comment, missingAssignment,
      hasDetails: Boolean((actor && actor !== name) || (label && label !== copy.historyAssignmentMissing) || comment),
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
.flow-step { display: block; overflow-wrap: anywhere; }
.flow-step summary { cursor: pointer; }
.flow-step summary::-webkit-details-marker { display: none; }
.flow-step[open] .flow-chevron { transform: rotate(90deg); }
.flow-step.done { background: var(--ui-chip-green-bg); }
.flow-step.rejected { background: var(--ui-chip-orange-bg); }
.flow-step[open] { background: var(--ui-card-bg); }
.flow-expanded { margin-top: var(--ui-field-gap); font-size: var(--ui-type-meta); }
.flow-expanded .muted { margin-inline-end: var(--ui-label-gap); }
</style>
