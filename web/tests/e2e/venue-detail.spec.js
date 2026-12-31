import { expect, test } from '@playwright/test';
import { mockApi as mockWorkspaceApi, callsOf } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import venueCopy from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import historyCopy from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import labels from '../../src/locales/zh-CN/shared/generated/subpackages/venue/utils/venueBookingDetail.js';
import flowCopy from '../../src/locales/zh-CN/shared/generated/subpackages/venue/utils/flowTimeline.js';

async function mockApi(page) {
  const api = await mockWorkspaceApi(page);
  await page.route('**/api/getCalendarParticipants', route => route.fulfill({
    json: { status: 'success', id: null, version: 0, canEdit: false, targets: [], participants: [] }
  }));
  return api;
}

const booking = {
  id: 'detail-booking', title: 'Saved venue request', venueName: 'Meeting room', status: 'pending',
  orgName: 'Historical organization', userName: 'Applicant', creatorAssignmentLabel: 'Historical assignment',
  displayFacts: { creatorName: 'Applicant', creatorType: 'user', assignmentLabel: 'Historical assignment', venueName: 'Meeting room' },
  userDept: 'Historical department', userIdentity: 'Historical identity', userWorkGroup: 'Historical group',
  description: 'Saved description '.repeat(100), timeStart: '2035-01-01T01:00:00.000Z', timeEnd: '2035-01-01T02:00:00.000Z',
  approvalProgress: { flowId: 'flow-a', currentStep: 0, totalSteps: 3,
    flowSteps: [{ name: 'Step A' }, { name: 'Step B' }, { name: 'Step C' }],
    snapshots: [{ flowId: 'flow-a', stepIndex: 0, automatic: true, approverName: 'System snapshot actor' },
      { flowId: 'flow-a', stepIndex: 1, approverName: 'Historical reviewer', comment: 'Saved opinion',
        approverAssignmentSnapshot: { assignmentId: 'assignment', departmentId: 'dept', identityCategoryId: 'identity',
          departmentName: 'Planning', workGroupName: 'Planning', identityCategoryName: 'Reviewer', assignmentLabel: 'Reviewer · Planning · Planning' } },
      { flowId: 'flow-b', stepIndex: 2, approverName: 'Other route reviewer' }] }
};
test.describe('booking status across time zones', () => {
  test.use({ timezoneId: 'Asia/Shanghai' });
  test('UTC timestamps without a suffix use the same status for cards, details and actions', async ({ page }) => {
    await mockApi(page);
    await page.clock.setFixedTime(new Date('2026-12-31T04:00:00Z'));
    await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: { status: 'success', bookings: [
      { ...booking, status: 'approved', timeStart: '2026-12-31 04:00:00.000', timeEnd: '2026-12-31 05:00:00.000' },
      { ...booking, id: 'next', title: 'Next', status: 'approved', timeStart: '2026-12-31 05:00:00', timeEnd: '2026-12-31 06:00:00' },
      { ...booking, id: 'past', title: 'Past', status: 'approved', timeStart: '2026-12-31 03:00:00', timeEnd: '2026-12-31 04:00:00' }
    ] } }));
    await page.goto('/web/venue/mine');
    const cards = page.locator('.booking-card');
    await expect(cards.nth(0).getByRole('button', { name: copy.venue.endAction, exact: true })).toBeVisible();
    await expect(cards.nth(1).getByRole('button', { name: copy.venue.cancelAction, exact: true })).toBeVisible();
    await expect(cards.nth(2).locator('.booking-actions')).toHaveCount(0);
    await expect(cards.nth(0).locator('.chip')).toHaveText(copy.venue.statusInUse);
    await page.getByRole('button', { name: booking.title, exact: true }).click();
    await expect(page.getByRole('dialog').locator('.booking-fields .chip')).toHaveText(labels.copy_ad310c8780);
  });
});
test('my booking opens shared detail and cancel does not open detail', async ({ page }) => {
  const api = await mockApi(page);
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: { status: 'success', bookings: [booking] } }));
  await page.goto('/web/venue/mine');
  const layout = await page.locator('.booking-card').evaluate(card => ({ body: card.querySelector('.list-row-main').getBoundingClientRect().bottom, actions: card.querySelector('.list-row-actions').getBoundingClientRect().top }));
  expect(layout.actions).toBeGreaterThanOrEqual(layout.body);
  await page.getByRole('button', { name: copy.venue.cancelAction, exact: true }).click();
  await expect(page.getByRole('dialog', { name: copy.venue.detailTitle })).toHaveCount(0);
  const cancelDialog = page.getByRole('dialog', { name: copy.venue.cancelAction, exact: true });
  await expect(cancelDialog.locator('footer button')).toHaveText([venueCopy.keepBooking, copy.venue.cancelAction]);
  await cancelDialog.getByRole('button', { name: venueCopy.keepBooking, exact: true }).click();
  expect(callsOf(api.calls, 'cancelVenueBooking')).toHaveLength(0);
  await page.getByRole('button', { name: booking.title, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: copy.venue.detailTitle });
  await expect(dialog.getByText('Historical organization', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Historical assignment', { exact: true })).toBeVisible();
  await dialog.locator('summary').filter({ hasText: 'Step B' }).click();
  await expect(dialog.getByText('Saved opinion', { exact: false })).toBeVisible();
  const position = dialog.locator('.flow-step[open] .assignment-tags');
  await expect(position.locator('.chip-blue')).toHaveText('Planning');
  await expect(position.locator('.chip-green')).toHaveText('Planning');
  await expect(position.locator('.chip-sky')).toHaveText('Reviewer');
  await expect(dialog.getByText('Reviewer · Planning · Planning', { exact: false })).toHaveCount(0);
  const automaticStep = dialog.locator('.flow-step').filter({ hasText: 'Step A' });
  await expect(automaticStep).toContainText(flowCopy.automaticApproved);
  await expect(dialog.locator('.flow-step summary')).toHaveCount(1);
  for (const step of [automaticStep, dialog.locator('.flow-step').filter({ hasText: 'Step C' })]) {
    await expect(step.locator('summary, [role="button"], [tabindex], .flow-chevron, .flow-expanded')).toHaveCount(0);
    await expect(step.locator('strong')).not.toHaveCSS('cursor', 'pointer');
    await step.click();
    await expect(step).not.toHaveAttribute('open');
  }
  await expect(dialog.getByText('System snapshot actor', { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('value', '67');
  await expect(dialog.getByText('Other route reviewer', { exact: false })).toHaveCount(0);
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});
test('my booking is cancelled once only after explicit confirmation', async ({ page }, testInfo) => {
  await mockApi(page);
  const pending = { ...booking, description: '' };
  const writes = [];
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({
    json: { status: 'success', bookings: [writes.length ? { ...pending, status: 'cancelled' } : pending] }
  }));
  await page.route('**/api/cancelVenueBooking', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/venue/mine');
  const action = page.locator('.booking-card').getByRole('button', { name: copy.venue.cancelAction, exact: true });
  const dialog = page.getByRole('dialog', { name: copy.venue.cancelAction, exact: true });
  await action.click();
  await expect(dialog).toContainText(copy.venue.cancelConfirm);
  const capture = file => page.screenshot({ path: testInfo.outputPath(file), scale: 'css' });
  await capture('cancel-confirm.png');
  await dialog.getByRole('button', { name: venueCopy.keepBooking, exact: true }).click();
  await expect(page.locator('.booking-card .chip')).toHaveText(copy.venue.statusPending);
  expect(writes).toEqual([]);
  await capture('booking-retained.png');
  await action.click();
  await dialog.getByRole('button', { name: copy.venue.cancelAction, exact: true }).click();
  await expect(page.locator('.booking-card .chip')).toHaveText(copy.venue.statusCancelled);
  await expect(action).toHaveCount(0);
  expect(writes).toEqual([{ id: booking.id }]);
  await capture('booking-cancelled.png');
});
test('timeline expands only for additional visible facts in the current flow', async ({ page }, info) => {
  await mockApi(page);
  const snapshots = [
    { approverName: 'Stale actor', stepIndex: 0 },
    { stepIndex: 0, automatic: true, approverName: 'Hidden actor', approvedAt: '2035-01-01T01:00:00Z' },
    { stepIndex: 1, approverName: '  ', comment: '  ', approvedAt: 'invalid' },
    { stepIndex: 2, approverIdentityType: 'user', approverAssignmentId: 'missing' },
    { stepIndex: 3, comment: 'Saved note' },
    { stepIndex: 4, approverName: 'Visible reviewer', approverIdentityType: 'user' },
    { stepIndex: 5, directApproval: true, approverAssignmentSnapshot: { assignmentLabel: 'Direct assignment' } },
    { stepIndex: 6, stepName: 'Named reviewer', approverName: 'Named reviewer' }
  ].map(item => ({ flowId: 'flow-a', ...item }));
  const progress = { ...booking.approvalProgress, totalSteps: 8, currentStep: 7, snapshots };
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: {
    status: 'success', bookings: [{ ...booking, description: '', approvalProgress: progress }]
  } }));
  await page.goto('/web/venue/mine');
  await page.getByRole('button', { name: booking.title, exact: true }).click();
  const steps = page.getByRole('dialog').locator('.flow-step');
  await expect(steps).toHaveCount(8);
  await expect(steps.nth(0)).toContainText('2035-01-01');
  await expect(steps.nth(0)).not.toContainText('actor');
  await expect(steps.nth(2)).not.toContainText(flowCopy.historyAssignmentMissing);
  await expect(steps.nth(6).locator('.person-name')).toHaveText('Named reviewer');
  expect(await steps.evaluateAll(items => items.map(item => item.tagName))).toEqual(
    ['DIV', 'DIV', 'DIV', 'DETAILS', 'DETAILS', 'DETAILS', 'DIV', 'DIV']);
  for (const [i, text] of ['Saved note', 'Visible reviewer', 'Direct assignment'].entries()) {
    const step = steps.nth(i + 3);
    const trigger = step.locator('summary');
    await expect(trigger.locator('.flow-chevron')).toBeVisible();
    await trigger.press('Enter');
    await expect(step.locator('.flow-expanded')).toBeVisible();
    await expect(step.locator('.flow-expanded')).toContainText(text);
    if (i === 1) await expect(step.locator('.flow-expanded')).toContainText(flowCopy.historyAssignmentMissing);
    await trigger.press('Space');
    await expect(step.locator('.flow-expanded')).not.toBeVisible();
  }
  await steps.first().locator('..').screenshot({ path: info.outputPath('venue-steps.png'), animations: 'disabled' });
});
test('a rejection exposes its reason without enabling later steps', async ({ page }) => {
  await mockApi(page);
  const approvalProgress = { ...booking.approvalProgress, currentStep: -1, isRejected: true, rejectStep: 1,
    snapshots: [
      { flowId: 'flow-a', stepIndex: 1, comment: 'Retry tomorrow' },
      { flowId: 'flow-a', stepIndex: 2, comment: 'Not reached' }
    ] };
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: {
    status: 'success', bookings: [{ ...booking, status: 'rejected', description: '', approvalProgress }]
  } }));
  await page.goto('/web/venue/mine');
  await page.getByRole('button', { name: booking.title, exact: true }).click();
  const steps = page.getByRole('dialog').locator('.flow-step');
  await expect(steps.locator('summary')).toHaveCount(1);
  await steps.nth(1).locator('summary').click();
  await expect(steps.nth(1).locator('.flow-expanded')).toContainText('Retry tomorrow');
  await expect(steps.last()).not.toContainText('Not reached');
});
test('a conflicting role ID or extra historical title keeps the original approval text', async ({ page }) => {
  await mockApi(page);
  const historic = booking.approvalProgress.snapshots[1];
  const role = historic.approverAssignmentSnapshot;
  const custom = role.assignmentLabel + ' · Acting';
  const progress = { ...booking.approvalProgress, currentStep: 2, snapshots: [
    { ...historic, stepIndex: 0, approverAssignmentId: 'other' },
    { ...historic, stepIndex: 1, approverAssignmentSnapshot: { ...role, assignmentLabel: custom } }
  ] };
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: { status: 'success', bookings: [
    { ...booking, approvalProgress: progress }
  ] } }));
  await page.goto('/web/venue/mine');
  await page.getByRole('button', { name: booking.title, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: copy.venue.detailTitle });
  for (const [index, text] of [role.assignmentLabel, custom].entries()) {
    const step = dialog.locator('.flow-step').nth(index);
    await step.locator('summary').click();
    await expect(step.locator('.flow-expanded')).toContainText(text);
    await expect(step.locator('.assignment-tags')).toHaveCount(0);
  }
});

test('history card opens the same complete detail without a second hero or refresh action', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/listVenueApprovalHistory', route => route.fulfill({ json: { status: 'success', history: [booking] } }));
  await page.route('**/api/getVenueApprovalHistoryDetail', route => route.fulfill({ json: { status: 'success', detail: booking } }));
  await page.goto('/web/venue/history');
  await expect(page.getByRole('button', { name: copy.audit.actionRefresh, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: booking.title, exact: true }).click();
  await expect(page.getByRole('heading', { name: booking.title })).toBeVisible();
  await expect(page.getByText('Historical group', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '67');
});

test('booking action restrictions hide controls without hiding readable details', async ({ page }) => {
  const api = await mockApi(page);
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: { status: 'success', bookings: [
    { ...booking, canCancel: false },
    { ...booking, id: 'active-booking', title: 'Active booking', status: 'approved', canEnd: false,
      timeStart: new Date(Date.now() - 3600000).toISOString(), timeEnd: new Date(Date.now() + 3600000).toISOString() }
  ] } }));
  await page.goto('/web/venue/mine');
  await expect(page.locator('.booking-card')).toHaveCount(2);
  await expect(page.getByRole('button', { name: copy.venue.cancelAction, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: copy.venue.endAction, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: booking.title, exact: true }).click();
  await expect(page.getByRole('dialog', { name: copy.venue.detailTitle })).toBeVisible();
  expect(callsOf(api.calls, 'cancelVenueBooking')).toHaveLength(0);
  expect(callsOf(api.calls, 'endVenueBooking')).toHaveLength(0);
});

test('venue history only shows the empty state after a confirmed empty list', async ({ page }) => {
  await mockApi(page);
  const replies = [
    { status: 'success' },
    { status: 'success', history: [null] },
    { status: 'forbidden' },
    { status: 'success', history: [] }
  ];
  await page.route('**/api/listVenueApprovalHistory', route => route.fulfill({ json: replies.shift() }));
  await page.goto('/web/venue/history');
  const retry = page.getByRole('button', { name: copy.common.retry, exact: true });
  for (const message of [historyCopy.copy_e52119b17e, historyCopy.copy_e52119b17e, feedback.forbidden]) {
    await expect(page.locator('section [role=alert]')).toHaveText(message);
    await expect(page.getByText(historyCopy.copy_86accadcca, { exact: true })).toHaveCount(0);
    await retry.click();
  }
  await expect(page.getByText(historyCopy.copy_86accadcca, { exact: true })).toBeVisible();
  await expect(retry).toHaveCount(0);
});

test('venue history detail distinguishes a missing reply from denied or unavailable records', async ({ page }) => {
  await mockApi(page);
  const replies = [
    { status: 'success' },
    { status: 'not_found' },
    { status: 'forbidden' },
    { status: 'success', detail: booking }
  ];
  await page.route('**/api/getVenueApprovalHistoryDetail', route => route.fulfill({ json: replies.shift() }));
  await page.goto('/web/venue/history/' + booking.id);
  for (const message of [feedback.readFailed, feedback.resourceUnavailable, feedback.forbidden]) {
    await expect(page.locator('section [role=alert]')).toHaveText(message);
    await expect(page.getByRole('heading', { name: booking.title })).toHaveCount(0);
    await page.getByRole('button', { name: copy.common.retry, exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: booking.title })).toBeVisible();
  await expect(page.locator('section [role=alert]')).toHaveCount(0);
});
