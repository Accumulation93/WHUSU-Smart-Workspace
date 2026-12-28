import { expect, test } from '@playwright/test';
import { mockApi, callsOf } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import mineCopy from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/myVenueBookings/myVenueBookings.js';
import messageFacts from '../../src/locales/zh-CN/shared/messageFacts.js';
import calendar from '../../src/locales/zh-CN/shared/calendar.js';

async function mockVenueApi(page) {
  const api = await mockApi(page);
  await page.route('**/api/getCalendarParticipants', route => route.fulfill({ json: {
    status: 'success', id: null, version: 0, canEdit: false, targets: [], participants: []
  } }));
  return api;
}

for (const available of [true, false]) {
  test(`venue notification opens its exact booking and only marks readable content: ${available}`, async ({ page }) => {
    const api = await mockVenueApi(page);
    await page.route('**/api/listNotifications', route => route.fulfill({ json: {
      status: 'success', items: [{ id: 'venue-notification', type: 'booking_approved', title: 'Venue result', isRead: false,
        organizationId: 'org-1', contextId: 'ctx-assignment',
        targetUrl: '/subpackages/venue/pages/myVenueBookings/myVenueBookings?bookingId=booking-target' }]
    } }));
    await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: { status: 'success', bookings: available
      ? [{ id: 'booking-other', title: 'Other booking' }, { id: 'booking-target', title: 'Requested booking', status: 'approved' }] : [] } }));
    await page.goto('/web/portal');
    await expect(page.getByText('Venue result',{exact:true})).toHaveCount(0);
    await page.locator('.notification-item').filter({ hasText: messageFacts.notificationTitles.booking_approved }).click();
    await expect(page).toHaveURL(/\/venue\/mine\?bookingId=booking-target$/);
    if (available) {
      const dialog = page.getByRole('dialog', { name: copy.venue.detailTitle });
      await expect(dialog.getByRole('heading', { name: 'Requested booking' })).toBeVisible();
      await expect(dialog.getByText(calendar.noParticipants, { exact: true })).toBeVisible();
      await expect.poll(() => callsOf(api.calls, 'markNotificationRead').length).toBe(1);
      expect(callsOf(api.calls, 'markNotificationRead')[0].body).toEqual({ id: 'venue-notification', organizationId: 'org-1' });
    } else {
      await expect(page.getByText(mineCopy.bookingNotFound, { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(callsOf(api.calls, 'markNotificationRead')).toHaveLength(0);
    }
    expect(await page.pageErrors()).toEqual([]);
  });
}

for (const exactTarget of [false, true]) {
  test('venue notification waits for a valid response before marking read, exact target ' + exactTarget, async ({ page }) => {
    const api = await mockVenueApi(page);
    const targetUrl = '/subpackages/venue/pages/myVenueBookings/myVenueBookings'
      + (exactTarget ? '?bookingId=booking-target' : '');
    await page.route('**/api/listNotifications', route => route.fulfill({ json: {
      status: 'success', items: [{ id: 'venue-notification', type: 'booking_approved', isRead: false,
        organizationId: 'org-1', contextId: 'ctx-assignment', targetUrl }]
    } }));
    const replies = [
      { status: 'success' },
      { status: 'success', bookings: [null] },
      { status: 'forbidden' },
      { status: 'success', bookings: exactTarget ? [{ id: 'booking-target', title: 'Requested booking', status: 'approved' }] : [] }
    ];
    await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: replies.shift() }));
    await page.goto('/web/portal');
    await page.locator('.notification-item').filter({ hasText: messageFacts.notificationTitles.booking_approved }).click();
    for (const message of [mineCopy.copy_e52119b17e, mineCopy.copy_e52119b17e, feedback.forbidden]) {
      await expect(page.locator('section [role=alert]')).toHaveText(message);
      await expect(page.getByText(copy.venue.emptyBookings, { exact: true })).toHaveCount(0);
      await expect(page.getByText(mineCopy.bookingNotFound, { exact: true })).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(callsOf(api.calls, 'markNotificationRead')).toHaveLength(0);
      await page.getByRole('button', { name: copy.common.retry, exact: true }).click();
    }
    if (exactTarget) {
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Requested booking' })).toBeVisible();
      await expect(page.getByRole('dialog').getByText(calendar.noParticipants, { exact: true })).toBeVisible();
    } else {
      await expect(page.getByText(copy.venue.emptyBookings, { exact: true })).toBeVisible();
    }
    await expect.poll(() => callsOf(api.calls, 'markNotificationRead').length).toBe(1);
    expect(callsOf(api.calls, 'markNotificationRead')[0].body).toEqual({ id: 'venue-notification', organizationId: 'org-1' });
    expect(await page.pageErrors()).toEqual([]);
  });
}
