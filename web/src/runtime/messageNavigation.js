import copy from '@/locales/zh-CN/index.js';
import { requireSuccess } from './api.js';
import { activateContext, session } from './session.js';
import { confirmAction, showToast } from './notify.js';
import messageFactsCopy from '@/locales/zh-CN/shared/messageFacts.js';
import { armMessageReceipt, cancelMessageReceipt } from './messageReceipt.js';

const targets = {
  '/subpackages/workspace/pages/calendar/calendar': 'calendar',
  '/subpackages/audit/pages/pendingApprovals/pendingApprovals': 'auditPending',
  '/subpackages/audit/pages/mySubmissions/mySubmissions': 'auditMySubmissions',
  '/subpackages/audit/pages/myApprovalHistory/myApprovalHistory': 'auditHistory',
  '/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals': 'venuePending',
  '/subpackages/venue/pages/myVenueBookings/myVenueBookings': 'venueMyBookings',
  '/subpackages/venue/pages/venueBooking/venueBooking': 'venueBookings',
  '/subpackages/scoring/pages/scorerTasks/scorerTasks': 'scoringTasks'
};

export function messageRoute(item) {
  const target = String(item?.targetUrl || '');
  const [path, query = ''] = target.split('?');
  if (path === '/subpackages/workspace/pages/home/home' || targets[path] === 'scoringTasks') {
    const params = new URLSearchParams(query);
    if (!targets[path] && params.get('subApp') !== 'scoring') return null;
    const activityId = params.get('activityId');
    const results = params.get('tab') === 'results';
    if (results && !activityId) return null;
    return { name: 'scoringTasks', ...(activityId ? { query: { activityId, ...(results ? { tab: 'results' } : {}) } } : {}) };
  }
  if (path === '/subpackages/workspace/pages/calendarDetail/calendarDetail') {
    const params = new URLSearchParams(query);
    return params.get('id') && params.get('date') ? { name:'calendar',query:{id:params.get('id'),date:params.get('date')} } : null;
  }
  if (path === '/subpackages/audit/pages/submissionDetail/submissionDetail') {
    const id = new URLSearchParams(query).get('id');
    return id ? { name: 'auditSubmission', params: { id } } : null;
  }
  if (targets[path] === 'venueMyBookings') {
    const params = new URLSearchParams(query);
    const bookingId = params.get('bookingId') || params.get('id');
    return { name: 'venueMyBookings', ...(bookingId ? { query: { bookingId } } : {}) };
  }
  return targets[path] ? { name: targets[path] } : null;
}

let opening = false;
export async function openMessageTarget(router, item, notification = false) {
  if (opening) return false;
  const destination = messageRoute(item);
  if (!destination) { showToast(notification ? messageFactsCopy.notificationDetailUnavailable : messageFactsCopy.todoDetailUnavailable); return false; }
  opening = true;
  let receipt;
  try {
    const initialContext = session.context?.contextId;
    const differentOrg = item.organizationId && item.organizationId !== session.context?.organizationId;
    const differentContext = item.contextId && item.contextId !== initialContext;
    if (differentOrg || differentContext) {
      const target = session.workContexts.find(context => context.contextId === item.contextId
        && (!item.organizationId || context.organizationId === item.organizationId));
      if (!target) {
        showToast(copy.messages.selectOrganizationOrWorkContext);
        return false;
      }
      const accepted = await confirmAction({
        title: copy.messages.switchWorkContext,
        body: [item.organizationName, target.label || target.assignmentLabel].filter(Boolean).join(' · '),
        confirmText: copy.messages.switchAndView, cancelText: copy.common.cancel
      });
      if (!accepted || initialContext !== session.context?.contextId) return false;
      requireSuccess(await activateContext(target.contextId));
      await router.replace({ name: 'portal' });
    }
    const activeContext = session.context?.contextId;
    if ((item.contextId && item.contextId !== activeContext)
      || (item.organizationId && item.organizationId !== session.context?.organizationId)) {
      showToast(copy.messages.selectOrganizationOrWorkContext);
      return false;
    }
    cancelMessageReceipt();
    if (notification && item.isRead === false) receipt = armMessageReceipt(item, destination);
    const failure = await router.push(destination);
    if (failure || router.currentRoute.value.name !== destination.name
      || session.status !== 'authenticated' || activeContext !== session.context?.contextId) {
      cancelMessageReceipt(receipt);
      return false;
    }
    return true;
  } catch (error) {
    cancelMessageReceipt(receipt);
    throw error;
  } finally { opening = false; }
}
