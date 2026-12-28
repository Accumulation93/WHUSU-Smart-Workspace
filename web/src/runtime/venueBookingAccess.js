import { resultCode, STATUS_KEYS } from '@/shared/responseFeedback.js';
import responseMessages from '@/locales/zh-CN/shared/responseMessages.js';

export function canSubmitVenueBooking(context) {
  return Boolean(context && ((context.role === 'user' && context.assignmentId)
    || (context.role === 'admin' && context.adminLevel === 'super_admin')));
}

export function venueWriteNeedsReview(error) {
  if (error?.silent || [401, 403, 426, 429].includes(error?.statusCode)) return false;
  const code = resultCode(error);
  return code === 'request_in_progress' || (!Object.prototype.hasOwnProperty.call(STATUS_KEYS, code)
    && !Object.prototype.hasOwnProperty.call(responseMessages, code));
}
