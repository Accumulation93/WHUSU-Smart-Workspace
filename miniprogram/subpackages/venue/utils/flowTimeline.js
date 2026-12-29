const localeCopy = require('../package-resources/locales/zh-CN/generated/subpackages/venue/utils/flowTimeline');
const factsCopy = require('../../../locales/zh-CN/venueFacts');
const directCopy = require('../package-resources/locales/zh-CN/approvalDirect');
const { formatAssignmentLabel } = require('./workContextPresentation');
const { formatDetailTime } = require('../../../utils/dateTime');
const { roleTags } = require('../package-resources/components/personnel-picker/personnelPickerModel');

// 仅对能由历史字段无损还原的原文使用标签，不拆解旧文字，也不查询现任岗位。
function historicalRoleTags(snapshot, label) {
  const role = snapshot.approverAssignmentSnapshot;
  if (snapshot.approverAssignmentId && snapshot.approverAssignmentId !== role.assignmentId) return [];
  const { identityCategoryName, departmentName, workGroupName } = role;
  if (!identityCategoryName || !departmentName || (role.workGroupId && !workGroupName)) return [];
  const fields = [identityCategoryName, departmentName, workGroupName].filter(Boolean);
  if (fields.some(value => typeof value !== 'string' || !value.trim() || value !== value.trim())) return [];
  if (role.assignmentLabel) {
    if (role.assignmentLabel !== label || label !== fields.join(' · ')) return [];
  } else if (label !== [departmentName, identityCategoryName, workGroupName].filter(Boolean).join(' · ')) {
    return [];
  }
  const tags = roleTags({ identityCategoryName, departmentName, workGroupName });
  return tags.some(tag => tag.kind === 'workGroup' && tag.text !== workGroupName) ? [] : tags;
}

/**
 * Shared utility: builds a full flow timeline array for rendering in WXML.
 * Pre-computes all state classes, icons, labels, expandable detail fields
 * so WXML stays clean (no complex ternaries, no method calls).
 *
 * @param {Object} prog - approvalProgress object from server
 * @returns {Array|null} timeline nodes or null if no valid progress
 */
function buildFlowTimeline(prog) {
  if (!prog || !prog.totalSteps) return null;
  let totalSteps = prog.totalSteps;
  let currentStep = prog.currentStep;
  let rejectStep = prog.isRejected ? (prog.rejectStep >= 0 ? prog.rejectStep : 0) : -1;
  let flowSteps = prog.flowSteps || [];
  let snapshots = prog.snapshots || [];
  let flowId = String(prog.flowId || prog.currentFlowId || '');

  // 并行流程的步骤序号会重复，必须同时使用流程 ID 与步骤序号关联。
  let snapMap = {};
  snapshots.forEach(function(s) {
    let idx = s.stepIndex != null ? s.stepIndex : s.step_index;
    let snapshotFlowId = String(s.flowId || s.flow_id || '');
    if (idx != null && (!flowId || snapshotFlowId === flowId)) {
      snapMap[(flowId || snapshotFlowId) + ':' + idx] = s;
    }
  });

  let timeline = [];
  for (let si = 0; si < totalSteps; si++) {
    let state, icon, label;
    let snap = snapMap[flowId + ':' + si] || null;
    let stepName = (flowSteps[si] && (flowSteps[si].name || flowSteps[si].stepName)) || (snap && snap.stepName)
      || factsCopy.defaultStepName(si + 1);

    if (prog.isRejected) {
      if (si < rejectStep)           { state = 'done';     icon = '✓';     label = localeCopy.copy_2d8cba342c; }
      else if (si === rejectStep)    { state = 'rejected'; icon = '✗';     label = localeCopy.copy_70d7f7f742; }
      else                           { state = 'pending';  icon = String(si + 1); label = localeCopy.copy_9baefe7c49; }
    } else if (prog.isApproved) {
      state = 'done'; icon = '✓'; label = snap && snap.automatic
        ? localeCopy.automaticApproved
        : localeCopy.copy_2d8cba342c;
    } else {
      if (si < currentStep)          { state = 'done';     icon = '✓';     label = localeCopy.copy_2d8cba342c; }
      else if (si === currentStep)   { state = 'active';   icon = String(si + 1); label = localeCopy.copy_532a477356; }
      else                           { state = 'pending';  icon = String(si + 1); label = localeCopy.copy_9baefe7c49; }
    }
    if (state === 'done' && snap && snap.automatic) label = localeCopy.automaticApproved;
    if (state === 'done' && snap && snap.directApproval) label = directCopy.directApprovalEvent;

    const comment = snap && typeof snap.comment === 'string' ? snap.comment.trim() : '';
    const isAutomatic = Boolean(snap && snap.automatic);
    const approverName = !isAutomatic && snap && typeof snap.approverName === 'string' ? snap.approverName.trim() : '';
    const approvedAtText = formatDetailTime(snap && snap.approvedAt, {
      reviewStatus: snap && snap.approvedAtReviewStatus
    });
    // 状态只放标签，副行仅补充本步骤已记录的处理时间。
    const meta = state === 'done' || state === 'rejected' ? approvedAtText : '';
    let approverAssignmentText = '';
    let approverAssignmentTags = [];
    if (snap && !isAutomatic) {
      const assignmentSnapshot = snap.approverAssignmentSnapshot || null;
      const hasImmutableSnapshot = Boolean(
        assignmentSnapshot
        && assignmentSnapshot.assignmentId
        && assignmentSnapshot.departmentId
        && assignmentSnapshot.identityCategoryId
      );
      if (snap.directApproval && assignmentSnapshot && typeof assignmentSnapshot.assignmentLabel === 'string'
        && assignmentSnapshot.assignmentLabel.trim()) {
        approverAssignmentText = assignmentSnapshot.assignmentLabel.trim();
      } else if (hasImmutableSnapshot) {
        approverAssignmentText = formatAssignmentLabel(assignmentSnapshot, localeCopy.historyAssignmentMissing);
      } else if (snap.approverIdentityType === 'user' || snap.approverAssignmentId) {
        approverAssignmentText = localeCopy.historyAssignmentMissing;
      }
      if (hasImmutableSnapshot) approverAssignmentTags = historicalRoleTags(snap, approverAssignmentText);
    }

    // 时间已在摘要展示，缺失提示仅随其他有效记录显示。
    const hasDetails = (state === 'done' || state === 'rejected')
      && Boolean(approverName || comment || (approverAssignmentText && approverAssignmentText !== localeCopy.historyAssignmentMissing));
    timeline.push({
      _key: 'step-' + (flowId || 'legacy') + '-' + si,
      hasDetails,
      state: state,
      nodeClass: 'flow-node flow-node-' + state,
      dotClass: 'flow-dot flow-dot-' + state,
      icon: icon,
      stepName: stepName,
      label: label,
      meta: meta,
      comment: comment,
      approverName: approverName,
      approverLabel: snap && snap.directApproval ? directCopy.directApprovalActor : '',
      approverPersonId: snap && snap.approverPersonId || '',
      approverAssignmentId: snap && snap.approverAssignmentId || '',
      approverAssignmentText: approverAssignmentText,
      approverAssignmentTags: approverAssignmentTags,
      approvedAtText: approvedAtText,
      isAutomatic: isAutomatic,
      isLast: si === totalSteps - 1
    });
  }
  return timeline;
}

module.exports = { buildFlowTimeline: buildFlowTimeline };
