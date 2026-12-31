import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import mine from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/myVenueBookings/myVenueBookings.js';
import labels from '../../src/locales/zh-CN/shared/generated/subpackages/venue/utils/venueBookingDetail.js';

const start = Date.parse('2035-01-15T10:00:00+08:00');
const hour = 3600000;
const booking = {
  id: 'booking', venueId: 'room', venueName: 'Hall', title: 'Meeting', status: 'approved',
  timeStart: new Date(start).toISOString(), timeEnd: new Date(start + hour).toISOString(),
  displayFacts: { creatorName: 'Applicant', creatorType: 'user', assignmentLabel: 'Member', venueName: 'Hall' },
  approvalProgress: { currentStep: 1, totalSteps: 1, isApproved: true, flowSteps: [{ name: 'Review' }] }
};

async function scenario(page, view, records = [booking]) {
  await mockApi(page, view === 'manage' ? { activeContextId: 'ctx-admin' } : {});
  const events = { reads: 0, writes: [] };
  const reply = (name, read) => page.route('**/api/' + name, route =>
    route.fulfill({ json: { status: 'success', ...read(route.request().postDataJSON()) } }));
  await reply('getCalendarParticipants', () => ({ participants: [], canEdit: false }));
  await reply('getMyAdminPermissions', () => ({ organizationId: 'org-1', adminLevel: 'admin', permissions: { 'venue.bookings': true } }));
  await reply('listVenues', () => ({ venues: [{ id: 'room', name: 'Hall' }] }));
  await reply('listAllVenueBookings', body => { events.reads++; return { bookings: body.status === 'pending' ? [] : records }; });
  await reply('listMyVenueBookings', () => { events.reads++; return { bookings: records }; });
  await reply('listVenueApprovalHistory', () => { events.reads++; return { history: records }; });
  await reply('getVenueApprovalHistoryDetail', () => { events.reads++; return { detail: records[0] }; });
  for (const name of ['cancelVenueBooking', 'endVenueBooking']) {
    await reply(name, data => { events.writes.push({ name, data }); return {}; });
  }
  await page.clock.install({ time: new Date(start - 100000) });
  await page.clock.pauseAt(new Date(start - 10000));
  await page.goto('/web/venue/' + view);
  await expect(page.getByText(booking.title, { exact: true })).toBeVisible();
  return events;
}

test('personal list, actions and open detail change together without new reads', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const events = await scenario(page, 'mine', [booking, { ...booking, id: 'restricted', title: 'Training', canEnd: false, canCancel: false }]);
  const row = page.locator('.booking-card').first();
  const restricted = page.locator('.booking-card').last();
  const summary = page.locator('.metric-board .metric-label');
  await expect(summary).toHaveText(labels.copy_ce171a2581);
  await expect(row.locator('.booking-actions button')).toHaveText(copy.venue.cancelAction);
  await expect(restricted.locator('.booking-actions')).toHaveCount(0);
  await row.click();
  const detail = page.locator('.booking-fields .chip');
  await expect(detail).toHaveText(labels.copy_ce171a2581);
  await page.clock.runFor(9999);
  await expect(row.locator('.chip')).toHaveText(copy.venue.statusApproved);
  await page.clock.runFor(1);
  await expect(detail).toHaveText(labels.copy_ad310c8780);
  await expect(summary).toHaveText(labels.copy_ad310c8780);
  await expect(row.locator('.booking-actions button')).toHaveText(copy.venue.endAction);
  await expect(restricted.locator('.booking-actions')).toHaveCount(0);
  await page.clock.fastForward(hour);
  await expect(detail).toHaveText(labels.copy_2220286f1c);
  await expect(summary).toHaveCount(0);
  await expect(page.locator('.metric-board .metric-number')).toHaveText('2');
  await expect(row.locator('.chip')).toHaveText(labels.copy_2220286f1c);
  await expect(row.locator('.booking-actions')).toHaveCount(0);
  expect(events).toEqual({ reads: 1, writes: [] });
  expect(errors).toEqual([]);
});

test('a confirmation that outlives its action cannot cancel or end a booking', async ({ page }) => {
  const events = await scenario(page, 'mine');
  const action = page.locator('.booking-actions button');
  const confirm = page.getByRole('dialog').locator('footer button').last();
  await action.click();
  await expect(confirm).toBeVisible();
  await page.clock.runFor(10000);
  await confirm.click();
  await expect(page.getByText(mine.cancelInUse, { exact: true })).toBeVisible();
  await action.click();
  await expect(confirm).toBeVisible();
  await page.clock.fastForward(hour);
  await confirm.click();
  await expect(page.getByText(mine.endUnavailable, { exact: true })).toBeVisible();
  expect(events).toEqual({ reads: 1, writes: [] });
});

test('returning to the foreground restores the current action and allows a valid end', async ({ page }) => {
  const records = [{ ...booking }];
  const events = await scenario(page, 'mine', records);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(20000);
  await expect(page.locator('.booking-card .chip')).toHaveText(copy.venue.statusApproved);
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  const action = page.locator('.booking-actions button');
  await expect(action).toHaveText(copy.venue.endAction);
  await action.click();
  records[0].timeEnd = new Date(start + 10000).toISOString();
  await page.getByRole('dialog').getByRole('button', { name: copy.venue.endAction, exact: true }).click();
  await expect(page.locator('.booking-card .chip')).toHaveText(labels.copy_2220286f1c);
  expect(events.writes).toEqual([{ name: 'endVenueBooking', data: { id: booking.id } }]);
});

test('history and its standalone detail follow the clock without changing approval progress', async ({ page }) => {
  const events = await scenario(page, 'history');
  await page.clock.runFor(10000);
  const row = page.getByRole('button', { name: booking.title, exact: true });
  await expect(row.locator('.chip-blue')).toHaveText(labels.copy_ad310c8780);
  await row.click();
  const detail = page.locator('.booking-fields .chip');
  await expect(detail).toHaveText(labels.copy_ad310c8780);
  await page.clock.fastForward(hour);
  await expect(detail).toHaveText(labels.copy_2220286f1c);
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '100');
  expect(events.reads).toBe(2);
});

test('an active admin filter admits and removes bookings without closing details', async ({ page }) => {
  const events = await scenario(page, 'manage');
  const rows = page.locator('.booking-row');
  await page.locator('.filter-scroll').first().getByRole('button', { name: labels.copy_ad310c8780, exact: true }).click();
  await expect(rows).toHaveCount(0);
  const reads = events.reads;
  await page.clock.runFor(10000);
  await expect(rows.locator('.panel-head .chip')).toHaveText(labels.copy_ad310c8780);
  await rows.click();
  const detail = page.locator('.booking-fields .chip');
  await expect(detail).toHaveText(labels.copy_ad310c8780);
  await page.clock.fastForward(hour);
  await expect(rows).toHaveCount(0);
  await expect(detail).toHaveText(labels.copy_2220286f1c);
  expect(events.reads).toBe(reads);
});
