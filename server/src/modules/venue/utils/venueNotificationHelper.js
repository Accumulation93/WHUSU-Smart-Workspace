const notificationModel = require('../../audit/models/notification');
const { createNotification } = require('../../audit/utils/notificationHelper');
const { resolveBookingApplicantAssignment } = require('../services/venueAssignmentContext');

const MY_VENUE_BOOKINGS_ROUTE = '/subpackages/venue/pages/myVenueBookings/myVenueBookings';

function buildVenueBookingTargetUrl(bookingId) {
  const normalizedBookingId = String(bookingId || '').trim();
  return normalizedBookingId
    ? MY_VENUE_BOOKINGS_ROUTE + '?bookingId=' + encodeURIComponent(normalizedBookingId)
    : MY_VENUE_BOOKINGS_ROUTE;
}

// 待办实时计算。业务已提交后仅清理旧记录，清理失败不改变办理结果。
async function clearPendingAfterCommit(bookingId, source, { retryOnce = false } = {}) {
  const attempts = retryOnce ? 2 : 1;
  for (let i = 0; i < attempts; i++) {
    try {
      await notificationModel.deleteByTarget('booking', bookingId);
      return;
    } catch (error) {
      console.error('[' + source + '] pending notification cleanup failed:', error.message);
    }
  }
}

async function createVenueBookingStatusNotification(booking, type, title, description, conn) {
  const applicant = await resolveBookingApplicantAssignment(booking);
  const recipientHrId = applicant && applicant.legacyHrId || booking.user_hr_id;
  const adminGrantId = applicant && applicant.adminGrantId;
  if (!recipientHrId && !adminGrantId) return { created: false };
  return createNotification({
    ...(adminGrantId ? { recipientType: 'admin', recipientId: adminGrantId } : { hrId: recipientHrId }),
    eventKey: [type, booking.id, booking.status || 'status'].join(':'),
    type,
    title,
    description,
    category: 'venue',
    targetType: 'booking',
    targetId: booking.id,
    targetUrl: buildVenueBookingTargetUrl(booking.id)
  }, conn);
}

module.exports = {
  buildVenueBookingTargetUrl,
  clearPendingAfterCommit,
  createVenueBookingStatusNotification
};
