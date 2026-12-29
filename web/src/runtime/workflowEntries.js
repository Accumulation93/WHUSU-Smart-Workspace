import copy from '@/locales/zh-CN/index.js';
import portalCopy from '@/locales/zh-CN/shared/portal.js';
import venueCopy from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import { hasCapability } from '@/shared/authorizationAccessView.js';
import { canSubmitVenueBooking } from './venueBookingAccess.js';
import { session } from './session.js';

export function auditAllowed(access, key) {
  return session.identityModel !== 'unified' || Boolean(session.context?.assignmentId && hasCapability(access, key, false));
}

export function auditEntries(access) {
  const read = auditAllowed(access, 'audit.submissions.read');
  return [
    { key: 'mySubmissions', label: copy.audit.tabMySubmissions, route: 'auditMySubmissions', visible: read || auditAllowed(access, 'audit.submissions.create') },
    { key: 'pending', label: copy.audit.tabPending, route: 'auditPending', visible: auditAllowed(access, 'audit.submissions.approve') },
    { key: 'history', label: copy.audit.tabHistory, route: 'auditHistory', visible: read },
    { key: 'verification', label: portalCopy.cards.auditVerification, route: 'auditVerification',
      visible: session.identityModel === 'unified' && hasCapability(access, 'audit.verification.verify', false) }
  ].filter(entry => entry.visible);
}

export function venueAllowed(access, key) {
  return session.identityModel !== 'unified' || hasCapability(access, key, false);
}

export function historyAllowed(access) {
  return venueAllowed(access, 'venue.bookings.read') && venueAllowed(access, 'venue.approvalHistory.read');
}

export function venueEntries(access, active, approval = venueAllowed(access, 'venue.bookings.approve')) {
  const canApprove = session.context?.role === 'admin' || session.context?.assignmentId;
  const pending = canApprove && (historyAllowed(access) || (active !== 'history' && approval));
  return [
    { key: 'browse', label: venueCopy.copy_3ecbe06312, route: 'venueBookings', visible: venueAllowed(access, 'venue.resources.read') },
    { key: 'myBookings', label: copy.venue.mineTitle, route: 'venueMyBookings', visible: canSubmitVenueBooking(session.context) && venueAllowed(access, 'venue.bookings.read') },
    { key: approval ? 'pending' : 'history', label: approval ? copy.venue.pendingTitle : copy.venue.historyTitle, route: approval ? 'venuePending' : 'venueHistory', visible: pending }
  ].filter(entry => entry.visible);
}
