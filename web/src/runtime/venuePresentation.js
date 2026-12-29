import { onBeforeUnmount, shallowRef, watch } from 'vue';
import text from '@/locales/zh-CN/shared/generated/subpackages/venue/utils/venueBookingDetail.js';
import { formatTimeRange } from './dateTime.js';
import { parseAbsoluteTime } from '@/shared/dateTimeFormat.js';
import factsCopy from '@/locales/zh-CN/shared/venueFacts.js';

export function venueApproverDetails(assignment) {
  return {
    assignmentNatureLabel: assignment.assignmentNatureLabel || assignment.assignmentNatureName || assignment.natureName || '',
    departmentId: assignment.departmentId, workGroupId: assignment.workGroupId,
    department: assignment.departmentName || assignment.department,
    identity: assignment.identityCategoryName || assignment.identityName,
    workGroup: assignment.workGroupName || assignment.workGroup
  };
}
export function venueApproverRow(person) {
  return { ...person, positions: [{ ...person, label: person.assignmentLabel || '' }] };
}

function venuePhase(booking, now) {
  if (booking.status !== 'approved') return { status: booking.status || 'pending' };
  const start = parseAbsoluteTime(booking.fullTimeStart || booking.timeStart);
  const end = parseAbsoluteTime(booking.fullTimeEnd || booking.timeEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { status: 'approved' };
  if (now < start) return { status: 'approved', until: start };
  return now >= end ? { status: 'completed' } : { status: 'inUse', until: end };
}
export function venueStatus(booking) {
  return venuePhase(booking, Date.now()).status;
}
export function venueStatusLabel(booking, status = venueStatus(booking)) {
  return ({ pending: text.copy_8f73640107, approved: text.copy_ce171a2581, inUse: text.copy_ad310c8780,
    completed: text.copy_2220286f1c, rejected: text.copy_5d5af942c5, cancelled: text.copy_fd4601c1f9 })[status] || text.copy_4cfdf3f638;
}

export function useVenueStatuses(bookings) {
  const statuses = shallowRef(new WeakMap());
  let timer;
  function refresh() {
    window.clearTimeout(timer);
    if (document.hidden) return;
    const now = Date.now();
    let next = Infinity;
    const current = new WeakMap();
    for (const booking of bookings()) {
      const { status, until } = venuePhase(booking, now);
      current.set(booking, status);
      if (until < next) next = until;
    }
    statuses.value = current;
    if (Number.isFinite(next)) timer = window.setTimeout(refresh, Math.min(next - Date.now(), 2_147_483_647));
  }
  watch(bookings, refresh, { immediate: true });
  document.addEventListener('visibilitychange', refresh);
  onBeforeUnmount(() => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', refresh);
  });
  const statusOf = booking => statuses.value.get(booking) ?? venueStatus(booking);
  return { statusOf, labelOf: booking => venueStatusLabel(booking, statusOf(booking)) };
}
export function venueProgress(raw) {
  if (!raw || !Number(raw.totalSteps)) return null;
  const totalSteps = Math.max(0, Number(raw.totalSteps));
  const flowId = String(raw.flowId || raw.currentFlowId || '');
  const snapshots = Array.isArray(raw.snapshots) ? raw.snapshots : [];
  const completed = snapshots.filter(item => item && (item.stepIndex ?? item.step_index) != null
    && (!flowId || String(item.flowId || item.flow_id || '') === flowId))
    .map(item => Number(item.stepIndex ?? item.step_index)).filter(index => Number.isFinite(index) && index >= 0);
  const isRejected = Boolean(raw.isRejected) || Number(raw.currentStep) < 0;
  const currentStep = isRejected ? -1 : Math.min(totalSteps, Math.max(0, Number(raw.currentStep) || 0, ...completed.map(index => index + 1)));
  const isApproved = !isRejected && (Boolean(raw.isApproved) || currentStep >= totalSteps);
  return { ...raw, flowId, snapshots, totalSteps, currentStep, isRejected, isApproved,
    percent: isRejected ? 0 : isApproved ? 100 : Math.round(currentStep / totalSteps * 100),
    text: isRejected ? text.copy_fb1a45d8be : isApproved ? text.copy_7602388726 : factsCopy.completedSteps(currentStep, totalSteps) };
}
export function venueTimeRange(booking) {
  return formatTimeRange(booking.fullTimeStart || booking.timeStart, booking.fullTimeEnd || booking.timeEnd, {
    startReviewStatus: booking.fullTimeStart ? booking.fullTimeStartReviewStatus : booking.timeStartReviewStatus,
    endReviewStatus: booking.fullTimeEnd ? booking.fullTimeEndReviewStatus : booking.timeEndReviewStatus
  });
}
