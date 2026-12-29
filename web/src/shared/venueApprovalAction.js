// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

function approvalStep(record) {
  const progress = record.approvalProgress || record;
  const flowId = String(record.currentFlowId || (progress.flowId === undefined
    ? record.approvalFlowId : progress.flowId) || '').trim();
  const step = progress.currentStep === undefined ? record.approvalCurrentStep : progress.currentStep;
  if (!flowId || step == null || !String(step).trim()) return null;
  const expectedStepIndex = Number(step);
  return Number.isSafeInteger(expectedStepIndex) && expectedStepIndex >= 0 ? { flowId, expectedStepIndex } : null;
}

function venueApprovalRequest(target, action, comment) {
  const step = approvalStep(target);
  const approve = action === 'approve';
  const name = step
    ? (approve ? 'approveVenueBookingStep' : 'rejectVenueBookingStep')
    : (approve ? 'approveVenueBooking' : 'rejectVenueBooking');
  return { name, data: Object.assign({ id: target.id, comment }, step) };
}

function venueApprovalOutdated(target, rows) {
  if (!target) return false;
  const row = rows.find(item => item.id === target.id);
  if (!row || (row.status && row.status !== 'pending')
    || row.canProcessInCurrentContext === false || row.userCanApprove === false) return true;
  const previous = approvalStep(target);
  const latest = approvalStep(row);
  if (!previous || !latest) return previous !== latest;
  return latest.flowId !== previous.flowId || latest.expectedStepIndex !== previous.expectedStepIndex;
}

function venueApprovalChanged(result, action) {
  if (!result) return false;
  if (result.code === 'venue_approval_changed' || result.status === 'not_found' || result.idempotent === true) return true;
  if (result.status !== 'success') return false;
  if (action === 'approve' && result.processedStepCount === 0) return true;
  if (!result.bookingStatus) return false;
  return action === 'approve'
    ? result.bookingStatus !== 'pending' && result.bookingStatus !== 'approved'
    : result.bookingStatus !== 'rejected';
}

const sharedModule = Object.freeze({ venueApprovalRequest, venueApprovalOutdated, venueApprovalChanged });

export { venueApprovalRequest, venueApprovalOutdated, venueApprovalChanged };
export default sharedModule;
