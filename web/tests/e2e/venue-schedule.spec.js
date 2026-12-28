import { expect, test } from '@playwright/test';
import { mockApi, callsOf } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import copy from '../../src/locales/zh-CN/index.js';
import labels from '../../src/locales/zh-CN/shared/generated/subpackages/venue/utils/venueBookingDetail.js';

test('weekly schedule preserves privacy, opens details and carries selected free time into booking', async ({ page }, info) => {
  const api = await mockApi(page);
  await page.clock.setFixedTime(new Date('2035-01-01T00:00:00Z'));
  const requests = [];
  await page.route('**/api/listVenuesForBooking', route => route.fulfill({ json: { status: 'success', venues: [{ id: 'venue', name: 'Room A', approvalType: 'direct' }] } }));
  await page.route('**/api/getVenueSchedule', route => {
    const body = route.request().postDataJSON(); requests.push(body);
    return route.fulfill({ json: { status: 'success', dailySchedules: [{ date: body.dateFrom,
      openSlots: [{ timeStart: '09:00', timeEnd: '18:00' }],
      bookedSlots: [
        { title: 'Occupied slot', timeStart: '12:00', timeEnd: '13:00', visibility: 'occupancy_only', userName: 'Must not reveal' },
        { title: 'Visible booking', timeStart: '14:00', timeEnd: '15:00', fullTimeStart: body.dateFrom + ' 14:00', fullTimeEnd: body.dateFrom + ' 15:00', visibility: 'details', userName: 'Allowed applicant', displayFacts:{creatorType:'user',creatorName:'Allowed applicant',assignmentLabel:'Member · Department',venueName:'Room A'}, description: 'Booking details', status: 'approved' }
      ], activitySlots: [{ ruleName: 'Planned activity', timeStart: '16:00', timeEnd: '17:00', activity: { name: 'Planned activity', occurrenceStart: body.dateFrom + ' 16:00', occurrenceEnd: body.dateFrom + ' 17:00', cycleType: 'daily', cycleValues: { repeatCount: 3 } } }]
    }] } });
  });
  await page.route('**/api/getVenueApprovalFlowOptions', route => route.fulfill({ json: { status: 'success', flows: [] } }));
  await page.route('**/api/listVenueBookingPurposes', route => route.fulfill({ json: { status: 'success', purposes: [] } }));
  await page.goto('/web/venue/bookings');
  await expect(page.getByText(ui.submissionOpenUnlimited, { exact: true })).toBeVisible();
  await expect(page.getByText(ui.submissionDeadlineAtStart, { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('venue-application-hints.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: ui.copy_391b522838, exact: true }).click();
  const schedule = page.getByRole('dialog', { name: 'Room A', exact: true });
  await expect(schedule).toBeVisible();
  const navigation = await schedule.locator('.schedule-nav > span').boundingBox();
  expect(navigation.height).toBeLessThan(32);
  const headings = await schedule.locator('.schedule-heading').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().bottom));
  expect(Math.max(...headings) - Math.min(...headings)).toBeLessThan(1);
  expect(await schedule.locator('.schedule-heading, .event, .event > span').evaluateAll(nodes =>
    nodes.every(node => node.scrollHeight <= node.clientHeight + 1))).toBe(true);
  expect(await schedule.locator('.schedule-target').evaluateAll(nodes =>
    nodes.every(node => node.getBoundingClientRect().height >= 24))).toBe(true);
  const scroll = schedule.locator('.schedule-scroll');
  const originalSize = page.viewportSize();
  if (originalSize.width < 520) await page.setViewportSize({width:320,height:568});
  const narrow = await scroll.evaluate(node => node.scrollWidth > node.clientWidth + 1);
  await expect(schedule.locator('.schedule-more-days')).toHaveCount(narrow ? 1 : 0);
  const wrapping = await schedule.locator('.schedule-hours .schedule-heading span').evaluate(node => {
    const lines = new Map();
    for (let index = 0; index < node.textContent.length; index++) {
      const range = new Range();
      range.setStart(node.firstChild, index);
      range.setEnd(node.firstChild, index + 1);
      const top = range.getBoundingClientRect().top;
      lines.set(top, (lines.get(top) || 0) + 1);
    }
    return Array.from(lines.values());
  });
  expect(wrapping).toEqual([2,2]);
  await scroll.evaluate(node => { node.scrollTop = node.scrollHeight; node.scrollLeft = node.scrollWidth; });
  await expect(schedule.locator('.schedule-more-days')).toHaveCount(0);
  const pinned = await scroll.evaluate(node => {
    const frame = node.getBoundingClientRect();
    const headings = [...node.querySelectorAll('.schedule-heading')].map(item => item.getBoundingClientRect());
    const hours = node.querySelector('.schedule-hours').getBoundingClientRect();
    const last = node.querySelector('.schedule-hour:last-child').getBoundingClientRect();
    const sunday = headings.at(-1);
    const hit = document.elementFromPoint(sunday.left + sunday.width / 2, sunday.top + sunday.height / 2);
    return node.scrollTop > 0 && headings.every(rect => Math.abs(rect.top - frame.top) <= 1)
      && Math.abs(hours.left - frame.left) <= 1 && last.bottom <= frame.bottom + 1
      && last.top >= headings[0].bottom && sunday.right <= frame.right + 1
      && hit?.closest('.schedule-heading') === node.querySelector('.schedule-grid > :last-child .schedule-heading');
  });
  expect(pinned).toBe(true);
  await page.screenshot({path:info.outputPath('schedule-last-day.png'),scale:'css'});
  await page.setViewportSize(originalSize);
  await scroll.evaluate(node => { node.scrollLeft = 0; });
  expect(requests[0]).toMatchObject({ dateFrom: '2035-01-01', dateTo: '2035-01-07' });
  await expect(schedule.getByRole('button',{name:'Occupied slot',exact:true})).toHaveCount(0);
  await schedule.getByRole('button', { name: ui.copy_a1f843d887, exact: true }).click();
  const occupied = page.getByRole('dialog', { name: ui.copy_a1f843d887 });
  await expect(occupied).toBeVisible();
  await expect(page.getByText('Must not reveal')).toHaveCount(0);
  await occupied.getByRole('button', { name: ui.copy_09614cef6c, exact: true }).click();
  await schedule.getByRole('button', { name: 'Visible booking', exact: true }).click();
  const detail = page.getByRole('dialog', { name: ui.copy_40d594ac66 });
  await expect(detail.getByText('Allowed applicant')).toBeVisible();
  await expect(detail.getByText('2035年1月1日 14:00-15:00', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: ui.copy_09614cef6c, exact: true }).click();
  await schedule.getByRole('button', { name: 'Planned activity', exact: true }).click();
  const activity = page.getByRole('dialog', { name: ui.copy_c4df6642e3 });
  await expect(activity.getByText('Planned activity')).toBeVisible();
  await expect(activity.getByText('2035年1月1日 16:00-17:00', { exact: true })).toBeVisible();
  await expect(activity.locator('.chip-sky')).toHaveText('Room A');
  const bounds = await activity.locator('.activity-detail').evaluate(element => ({width:element.clientWidth,scroll:element.scrollWidth}));
  expect(bounds.scroll).toBeLessThanOrEqual(bounds.width + 1);
  await page.screenshot({path:info.outputPath('activity-detail.png'),fullPage:true,animations:'disabled'});
  await activity.getByRole('button', { name: ui.copy_09614cef6c, exact: true }).click();
  await schedule.getByRole('button', { name: '›', exact: true }).click();
  await expect.poll(() => requests.at(-1).dateFrom).toBe('2035-01-08');
  await schedule.getByRole('button', { name: '2035-01-08 10:30', exact: true }).click();
  const booking = page.getByRole('dialog', { name: ui.copy_2b262b7940 + ' · Room A' });
  await expect(booking.getByLabel(ui.copy_39fcaa02ad)).toHaveValue('2035-01-08');
  await expect(booking.locator('.time-display').first().getByRole('button', { name: ui.copy_7bbe7387fa })).toHaveText('10');
  await expect(booking.locator('.time-display').first().getByRole('button', { name: ui.copy_9feed17479 })).toHaveText('30');
  expect(callsOf(api.calls, 'createVenueBooking')).toHaveLength(0);
  await booking.getByRole('button', { name: ui.copy_09614cef6c, exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('booking details keep second boundaries when the schedule is rounded to minutes', async ({ page }) => {
  await mockApi(page);
  await page.clock.setFixedTime(new Date('2035-01-01T07:00:00Z'));
  await page.route('**/api/listVenuesForBooking', route => route.fulfill({ json: { status: 'success', venues: [{ id: 'venue', name: 'Room A' }] } }));
  await page.route('**/api/getVenueSchedule', route => route.fulfill({ json: { status: 'success', systemTimezoneOffset: 8,
    dailySchedules: [{ date: '2035-01-01', openSlots: [], activitySlots: [], bookedSlots: [{
      title: 'Boundary', status: 'approved', visibility: 'details', timeStart: '14:00', timeEnd: '15:01',
      fullTimeStart: '2035-01-01 14:00', fullTimeEnd: '2035-01-01 15:00',
      timeStartInstant: '2035-01-01T06:00:59.000Z', timeEndInstant: '2035-01-01T07:00:01.000Z'
    }] }] } }));
  await page.goto('/web/venue/bookings');
  await page.getByRole('button', { name: ui.copy_391b522838, exact: true }).click();
  const schedule = page.getByRole('dialog', { name: 'Room A', exact: true });
  await schedule.getByRole('button', { name: 'Boundary', exact: true }).click();
  const detail = page.getByRole('dialog', { name: ui.copy_40d594ac66 });
  await expect(detail.locator('.booking-fields .chip')).toHaveText(labels.copy_ad310c8780);
});

test.describe('activity instants follow the system timezone', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });
  for (const offset of [-12, 0, 8, 12]) {
    test('absolute and legacy schedule times remain readable at UTC ' + offset, async ({ page }) => {
      await mockApi(page);
      await page.clock.setFixedTime(new Date('2035-01-01T12:00:00Z'));
      await page.route('**/api/listVenuesForBooking', route => route.fulfill({ json: { status: 'success', venues: [{ id: 'venue', name: 'Room A', approvalType: 'direct' }] } }));
      await page.route('**/api/getVenueSchedule', route => route.fulfill({ json: {
        status: 'success', systemTimezoneOffset: offset, dailySchedules: [{ date: '2035-01-01', openSlots: [], bookedSlots: [], activitySlots: [
          { ruleName: 'Absolute activity', timeStart: '09:00', timeEnd: '10:00', activity: { name: 'Absolute activity', occurrenceStart: '2026-12-31T18:20:37Z', occurrenceEnd: '2027-01-01T00:40:58Z', cycleType: 'daily', cycleValues: {} } },
          { ruleName: 'Legacy activity', timeStart: '12:00', timeEnd: '13:00', activity: { name: 'Legacy activity', occurrenceStart: '2035-01-01 12:00', occurrenceEnd: '2035-01-01 13:00', cycleType: 'daily', cycleValues: {} } },
          { ruleName: 'Fallback activity', timeStart: '16:00', timeEnd: '17:00' }
        ] }]
      } }));
      await page.goto('/web/venue/bookings');
      await page.getByRole('button', { name: ui.copy_391b522838, exact: true }).click();
      const schedule = page.getByRole('dialog', { name: 'Room A', exact: true });
      const detail = page.getByRole('dialog', { name: ui.copy_c4df6642e3 });
      const shifted = value => {
        const date = new Date(Date.parse(value) + offset * 3600000);
        return [date.getUTCFullYear() + '年' + (date.getUTCMonth() + 1) + '月' + date.getUTCDate() + '日', date.toISOString().slice(11, 16)];
      };
      const from = shifted('2026-12-31T18:20:37Z'), to = shifted('2027-01-01T00:40:58Z');
      const absoluteRange = from[0] + ' ' + from[1] + '-' + (from[0] === to[0] ? '' : to[0] + ' ') + to[1];
      for (const [name, expected] of [
        ['Absolute activity', absoluteRange],
        ['Legacy activity', '2035年1月1日 12:00-13:00'],
        ['Fallback activity', '2035年1月1日 16:00-17:00']
      ]) {
        await schedule.getByRole('button', { name, exact: true }).click();
        await expect(detail.getByText(expected, { exact: true })).toBeVisible();
        await expect(detail).not.toContainText(/\d{4}-\d{2}-\d{2}T/);
        await detail.getByRole('button', { name: ui.copy_09614cef6c, exact: true }).click();
      }
    });
  }
});
