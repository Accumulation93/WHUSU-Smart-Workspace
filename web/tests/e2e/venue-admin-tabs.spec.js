import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueManage/venueManage.js';
import copy from '../../src/locales/zh-CN/index.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import messages from '../../src/locales/zh-CN/shared/responseMessages.js';

async function setup(page, permissions = { 'venue.resources': true, 'venue.bookings': true, 'venue.approvals': true, 'venue.purposes': true, 'venue.purposes.delete': true }) {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions } }));
  await page.route('**/api/listVenues', route => route.fulfill({ json: { status: 'success', venues: [{ id: 'v1', name: 'Room' }] } }));
}
const tab = (page, label) => page.locator('.venue-admin-tabs').getByRole('button', { name: label, exact: true });

test('purpose editor visual review at narrow and tablet widths', async ({ page }) => {
  await setup(page, { 'venue.purposes': true, 'venue.purposes.delete': true });
  await page.route('**/api/listVenueBookingPurposes', route => route.fulfill({ json: {
    status: 'success', purposes: [{ id: 'visual-purpose', text: ui.copy_a97eb08acb }]
  } }));
  await page.goto('/web/venue/manage');
  await page.locator('.purpose-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(page.getByLabel(ui.copy_a97eb08acb)).toHaveValue(ui.copy_a97eb08acb);
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 1024 });
    await page.screenshot({ path: `../tmp/purpose-editor-web-${width}.png`, fullPage: true });
  }
});

test('native venue tabs preserve purpose drafts and successful writes reread without duplication across tabs', async ({ page }) => {
  await setup(page);
  let purposes = [], saves = 0, failRead = false;
  await page.route('**/api/listVenueBookingPurposes', route => route.fulfill({ json: failRead ? { status: 'error', message: 'Read failed' } : { status: 'success', purposes } }));
  await page.route('**/api/saveVenueBookingPurpose', route => {
    saves++; const body = route.request().postDataJSON();
    expect(body).toEqual({ id: '', text: 'Meeting' });
    if (saves === 1) return route.fulfill({ json: { status: 'duplicate', code: 'venue_purpose_duplicate', message: 'Rejected purpose' } });
    purposes = [{ id: 'p1', text: body.text }]; failRead = true;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/venue/manage');
  await expect(page.locator('.venue-admin-tabs button')).toHaveText([ui.copy_ceffdfcdd7, ui.copy_20ba89a1cc, ui.copy_e7f0a24301, ui.bookingPurposesTab]);
  await expect(page.getByText(ui.copy_257b230e01, { exact: true })).toBeVisible();
  const originalViewport = page.viewportSize();
  await page.setViewportSize({ width: 310, height: 844 });
  const tabGeometry = await page.locator('.venue-admin-tabs button').evaluateAll(elements => elements.map(element => {
    const box = element.getBoundingClientRect(), style = getComputedStyle(element), range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    return { width: box.width, textWidth: text.width, padding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight), lines: range.getClientRects().length, top: box.top };
  }));
  for (const item of tabGeometry) {
    expect(item.lines).toBe(1);
    expect(item.textWidth + item.padding).toBeLessThanOrEqual(item.width);
  }
  expect(Math.max(...tabGeometry.map(item => item.top)) - Math.min(...tabGeometry.map(item => item.top))).toBeLessThan(1);
  await page.setViewportSize(originalViewport);
  await tab(page, ui.bookingPurposesTab).click();
  await page.getByLabel(ui.copy_a97eb08acb).fill(' Meeting ');
  await tab(page, ui.copy_ceffdfcdd7).click();
  await tab(page, ui.bookingPurposesTab).click();
  await expect(page.getByLabel(ui.copy_a97eb08acb)).toHaveValue(' Meeting ');
  await page.getByRole('button', { name: ui.copy_4f9ebda03b, exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(messages.venue_purpose_duplicate);
  await page.getByRole('button', { name: ui.copy_4f9ebda03b, exact: true }).click();
  await expect(page.getByRole('button', { name: copy.common.retry, exact: true })).toBeEnabled();
  await expect(page.locator('.toast')).toHaveText(ui.purposeSaved);
  await tab(page, ui.copy_ceffdfcdd7).click();
  await tab(page, ui.bookingPurposesTab).click();
  await expect(page.getByLabel(ui.copy_a97eb08acb)).toHaveValue(' Meeting ');
  await expect(page.getByRole('button', { name: ui.copy_4f9ebda03b, exact: true })).toBeDisabled();
  failRead = false;
  await page.getByRole('button', { name: copy.common.retry, exact: true }).click();
  await expect(page.getByLabel(ui.copy_a97eb08acb)).toHaveValue('');
  await expect(page.locator('.purpose-row')).toContainText('Meeting');
  expect(saves).toBe(2);
});

test('purpose edit accepts 200 unicode codepoints, rejects 201 and delete confirms target and preserves conflicts', async ({ page }) => {
  await setup(page, { 'venue.purposes': true, 'venue.purposes.delete': true });
  let purposes = [{ id: 'p1', text: 'Original' }], saves = 0, deletes = 0;
  await page.route('**/api/listVenueBookingPurposes', route => route.fulfill({ json: { status: 'success', purposes } }));
  await page.route('**/api/saveVenueBookingPurpose', route => {
    const body = route.request().postDataJSON(); saves++;
    expect(body).toEqual({ id: 'p1', text: '😀'.repeat(200) }); purposes = [{ ...body }];
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.route('**/api/deleteVenueBookingPurpose', route => {
    deletes++; expect(route.request().postDataJSON()).toEqual({ id: 'p1' });
    if (deletes === 1) return route.fulfill({ json: { status: 'conflict', code: 'venue_purpose_referenced', message: 'Referenced purpose' } });
    purposes = []; return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/venue/manage');
  await expect(page.getByText(ui.copy_d37b64cc9d, { exact: true })).toBeVisible();
  await expect(page.locator('.venue-admin-tabs')).toHaveCount(0);
  await page.getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const input = page.getByLabel(ui.copy_a97eb08acb);
  await input.fill('😀'.repeat(201));
  await page.getByRole('button', { name: ui.copy_27e5395986, exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(ui.bookingPurposeTooLong); expect(saves).toBe(0);
  await input.fill('😀'.repeat(200));
  const originalViewport = page.viewportSize();
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.locator('.purpose-input-row').evaluate(element => {
      const outer = element.getBoundingClientRect();
      const input = element.querySelector('input').getBoundingClientRect();
      const buttons = [...element.querySelectorAll('button')].map(button => button.getBoundingClientRect());
      return { outerWidth: outer.width, inputWidth: input.width, inputBottom: input.bottom,
        buttons: buttons.map(rect => ({ top: rect.top, right: rect.right, width: rect.width, height: rect.height })),
        outerRight: outer.right, pageWidth: document.documentElement.scrollWidth, viewport: innerWidth };
    });
    expect(Math.abs(layout.outerWidth - layout.inputWidth)).toBeLessThan(1);
    expect(layout.inputWidth).toBeGreaterThan(200);
    expect(layout.buttons[0].top).toBeGreaterThan(layout.inputBottom);
    expect(Math.abs(layout.buttons[0].top - layout.buttons[1].top)).toBeLessThan(1);
    expect(Math.abs(layout.buttons[0].width - layout.buttons[1].width)).toBeLessThan(1);
    for (const button of layout.buttons) {
      expect(button.right).toBeLessThanOrEqual(layout.outerRight + 1);
      expect(button.height).toBeGreaterThanOrEqual(38);
    }
    expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewport);
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole('button', { name: ui.copy_27e5395986, exact: true }).click();
  await expect(input).toHaveValue(''); await expect(page.locator('.purpose-row')).toContainText('😀'.repeat(200));
  await expect(page.locator('.toast')).toHaveCount(0);
  const remove = page.locator('.purpose-row').getByRole('button', { name: ui.copy_acc985cabc, exact: true });
  await remove.click();
  await expect(page.getByRole('dialog')).toContainText('😀'.repeat(200));
  await page.getByRole('dialog').getByRole('button', { name: ui.copy_06dbb49961, exact: true }).click(); expect(deletes).toBe(0);
  await remove.click(); await page.getByRole('dialog').getByRole('button', { name: ui.copy_acc985cabc, exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(messages.venue_purpose_referenced);
  await expect(page.locator('.purpose-row')).toHaveCount(1);
  await remove.click(); await page.getByRole('dialog').getByRole('button', { name: ui.copy_acc985cabc, exact: true }).click();
  await expect(page.getByText(ui.copy_b55eac70b1, { exact: true })).toBeVisible(); expect(deletes).toBe(2);
});

test('purpose saving blocks tabs and navigation then leaving clears the unsaved draft', async ({ page }) => {
  await setup(page);
  let release, started = false;
  await page.route('**/api/listVenueBookingPurposes', route => route.fulfill({ json: { status: 'success', purposes: [] } }));
  await page.route('**/api/saveVenueBookingPurpose', async route => {
    started = true; await new Promise(resolve => { release = resolve; }); await route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/portal'); await page.getByRole('button', { name: copy.portal.venueManage, exact: true }).click();
  await tab(page, ui.bookingPurposesTab).click(); await page.getByLabel(ui.copy_a97eb08acb).fill('Pending');
  await page.getByRole('button', { name: ui.copy_4f9ebda03b, exact: true }).click(); await expect.poll(() => started).toBe(true);
  await expect(tab(page, ui.copy_ceffdfcdd7)).toBeDisabled(); await page.goBack(); await expect(page).toHaveURL(/venue\/manage$/);
  release(); await expect(page.getByLabel(ui.copy_a97eb08acb)).toHaveValue('');
  await page.getByLabel(ui.copy_a97eb08acb).fill('Unsaved'); await page.goBack(); await expect(page).toHaveURL(/portal$/);
  await page.goForward(); await tab(page, ui.bookingPurposesTab).click(); await expect(page.getByLabel(ui.copy_a97eb08acb)).toHaveValue('');
});

test('management list merges pending outside date range, filters computed status and opens the shared detail', async ({ page }) => {
  await setup(page);
  const requests = [];
  const pending = { id: 'old', title: 'Older pending', status: 'pending', venueName: 'Room', userName: 'Applicant', creatorAssignmentLabel: 'Original role' };
  const completed = { id: 'done', title: 'Completed booking', status: 'approved', venueName: 'Room', timeStart: '2020-01-01T01:00:00Z', timeEnd: '2020-01-01T02:00:00Z', description: 'Saved description' };
  await page.route('**/api/listAllVenueBookings', route => {
    const body = route.request().postDataJSON(); requests.push(body);
    return route.fulfill({ json: { status: 'success', bookings: body.timeFrom ? [pending, completed] : [pending] } });
  });
  await page.goto('/web/venue/manage'); await tab(page, ui.copy_20ba89a1cc).click();
  await expect(page.locator('.booking-row')).toHaveCount(2);
  await expect(page.getByText(ui.copy_644b2a280c, { exact: true })).toBeVisible();
  expect(requests.some(request => request.status === 'pending' && !request.timeFrom && !request.timeTo)).toBe(true);
  expect(requests.some(request => / 00:00$/.test(request.timeFrom) && / 23:59$/.test(request.timeTo))).toBe(true);
  await page.getByRole('button', { name: ui.copy_dc59906817, exact: true }).click();
  await expect(page.locator('.booking-row')).toHaveCount(1);
  expect(requests.at(-1).status).toBe('approved');
  await page.locator('.booking-row').click(); await expect(page.getByRole('dialog')).toContainText('Saved description');
  await page.getByRole('dialog').press('Escape');
  const dates = await page.locator('.booking-dates').evaluate(element => [...element.children].map(child => ({ height: child.getBoundingClientRect().height, top: child.getBoundingClientRect().top })));
  expect(Math.abs(dates[0].height - dates[2].height)).toBeLessThan(1);
  expect(Math.abs(dates[0].height - dates[3].height)).toBeLessThan(1);
  await tab(page, ui.copy_e7f0a24301).click();
  await expect(page).toHaveURL(/venue\/manage$/);
  await expect(tab(page, ui.copy_e7f0a24301)).toHaveAttribute('aria-pressed', 'true');
});

test('booking filters match displayed status and keep out-of-range pending rows only in all or pending', async ({ page }) => {
  await setup(page, { 'venue.bookings': true });
  await page.clock.setFixedTime(new Date('2026-12-31T04:00:00Z'));
  const pending = [{ id: 'old', title: 'Outside', status: 'pending' }, { id: 'recent', title: 'Inside', status: 'pending' }];
  const timed = [pending[1],
    { id: 'next', title: 'Upcoming', status: 'approved', timeStart: '2026-12-31T05:00:00Z', timeEnd: '2026-12-31T06:00:00Z' },
    { id: 'now', title: 'Active', status: 'approved', timeStart: '2026-12-31T04:00:00Z', timeEnd: '2026-12-31T05:00:00Z' },
    { id: 'past', title: 'Past', status: 'approved', timeStart: '2026-12-31T03:00:00Z', timeEnd: '2026-12-31T04:00:00Z' },
    { id: 'utc', title: 'Legacy', status: 'approved', timeStart: '2026-12-31 04:00:00.000', timeEnd: '2026-12-31 05:00:00.000' },
    { id: 'no', title: 'Rejected', status: 'rejected' }, { id: 'gone', title: 'Cancelled', status: 'cancelled' }];
  const requests = [];
  await page.route('**/api/listAllVenueBookings', route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const bookings = body.timeFrom ? timed.filter(row => !body.status || row.status === body.status) : pending;
    return route.fulfill({ json: { status: 'success', bookings } });
  });
  await page.goto('/web/venue/manage');
  const titles = page.locator('.booking-row .list-row-title');
  const all = ['Outside', 'Inside', 'Upcoming', 'Active', 'Past', 'Legacy', 'Rejected', 'Cancelled'];
  await expect(titles).toHaveText(all);
  for (const [label, status, expected] of [
    [ui.copy_858ac5210a, 'approved', ['Upcoming']], [ui.copy_e168d7f67e, 'approved', ['Active', 'Legacy']],
    [ui.copy_dc59906817, 'approved', ['Past']], [ui.copy_b7adca39ec, 'rejected', ['Rejected']],
    [ui.copy_6ba7eb982c, 'cancelled', ['Cancelled']], [ui.copy_310d71700e, 'pending', ['Outside', 'Inside']],
    [ui.copy_835048fcaf, undefined, all]
  ]) {
    requests.length = 0;
    await page.locator('.filter-scroll').first().getByRole('button', { name: label, exact: true }).click();
    await expect(titles).toHaveText(expected);
    expect(requests).toContainEqual({ status: 'pending' });
    const range = requests.find(body => body.timeFrom);
    expect(range.status).toBe(status);
    expect(range.timeFrom).toMatch(/ 00:00$/);
    expect(range.timeTo).toMatch(/ 23:59$/);
  }
});

test('revoked booking access clears the previous list and retry reloads read-only data', async ({ page }) => {
  await setup(page, { 'venue.bookings': true, 'venue.approvals': true });
  let denied = 0;
  const writes = [];
  page.on('request', request => { if (/\/(?:approve|reject|directApprove|delete)VenueBooking/.test(request.url())) writes.push(request.url()); });
  await page.route('**/api/listAllVenueBookings', route => {
    const body = route.request().postDataJSON();
    if (denied && body.timeFrom) return route.fulfill({ status: denied, json: { status: 'forbidden' } });
    return route.fulfill({ json: { status: 'success', bookings: [{ id: 'private', title: 'Private', status: 'pending', userCanApprove: true }] } });
  });
  await page.goto('/web/venue/manage');
  await tab(page, ui.copy_20ba89a1cc).click();
  const approve = page.locator('.booking-row').getByRole('button', { name: ui.copy_1bb7eb3e1a, exact: true });
  for (const http of [200, 403]) {
    await expect(approve).toBeEnabled();
    denied = http;
    await page.locator('.filter-scroll').first().getByRole('button', { name: ui.copy_310d71700e, exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('.booking-row')).toHaveCount(0);
    await expect(page.locator('.filter-scroll').last().getByText('Room', { exact: true })).toHaveCount(0);
    denied = 0;
    await page.getByRole('button', { name: copy.common.retry, exact: true }).click();
    await expect(approve).toBeEnabled();
  }
  expect(writes).toEqual([]);
});

test('management approval keeps failed comments and uses step endpoint with native parameters before rereading', async ({ page }) => {
  await setup(page, { 'venue.approvals': true });
  let saved = false, writes = 0, failRead = false;
  const booking = { id: 'b1', title: 'Flow booking', status: 'pending', venueName: 'Room', userCanApprove: true,
    approvalProgress: { flowId: 'f1', currentStep: 0, totalSteps: 1, flowSteps: [], snapshots: [] } };
  await page.route('**/api/listAllVenueBookings', route => route.fulfill({ json: failRead ? { status: 'error', message: 'Read failed' } : { status: 'success', bookings: saved ? [] : [booking] } }));
  await page.route('**/api/approveVenueBookingStep', route => {
    writes++; expect(route.request().postDataJSON()).toEqual({ id: 'b1', comment: 'Approved comment', flowId: 'f1', expectedStepIndex: 0 });
    if (writes === 1) return route.fulfill({ json: { status: 'conflict', code: 'venue_approval_time_conflict', message: 'Approval rejected' } });
    saved = true; failRead = true; return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/venue/manage'); await tab(page, ui.copy_20ba89a1cc).click();
  await page.locator('.booking-row').getByRole('button', { name: ui.copy_1bb7eb3e1a, exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel(ui.copy_bddb855314).fill('Approved comment');
  await dialog.getByRole('button', { name: ui.copy_49ef170f0b, exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(messages.venue_approval_time_conflict); await expect(dialog.getByLabel(ui.copy_bddb855314)).toHaveValue('Approved comment');
  await dialog.getByRole('button', { name: ui.copy_49ef170f0b, exact: true }).click();
  await expect(dialog).toHaveCount(0); await expect(page.getByRole('alert')).toHaveText(feedback.readFailed);
  await expect(page.locator('.booking-row').getByRole('button', { name: ui.copy_1bb7eb3e1a, exact: true })).toBeDisabled();
  failRead = false; await page.getByRole('button', { name: copy.common.retry, exact: true }).click();
  await expect(page.locator('.booking-row')).toHaveCount(0); expect(writes).toBe(2);
});

test('booking permission alone shows no approvals and independent read failures retain the latest list', async ({ page }) => {
  await setup(page, { 'venue.bookings': true });
  let fail = false;
  await page.route('**/api/listAllVenueBookings', route => {
    const body = route.request().postDataJSON();
    return route.fulfill({ json: fail && !body.timeFrom ? { status: 'error', message: 'Pending read failed' } : { status: 'success', bookings: [{ id: 'b1', title: 'Retained', status: 'pending', userCanApprove: true }] } });
  });
  await page.goto('/web/venue/manage'); await expect(page.locator('.booking-row')).toHaveCount(1);
  await expect(page.getByText(ui.copy_6f2d641ad8, { exact: true })).toBeVisible();
  await expect(page.locator('.venue-admin-tabs')).toHaveCount(0);
  await expect(page.getByText(ui.copy_644b2a280c, { exact: true })).toHaveCount(0);
  await expect(page.locator('.booking-actions')).toHaveCount(0);
  fail = true; await page.getByRole('button', { name: ui.copy_dc59906817, exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(feedback.readFailed); await expect(page.locator('.booking-row')).toContainText('Retained');
  await page.locator('.booking-row').click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  fail = false; await page.getByRole('button', { name: copy.common.retry, exact: true }).click(); await expect(page.locator('.booking-row')).toHaveCount(0);
});

test('venue descriptions only promise actions held by the active management role', async ({ page }, testInfo) => {
  await setup(page);
  const read = ['venue.resources.read', 'venue.bookings.read'];
  const updates = ['venue.resources.update', 'venue.openRules.update', 'venue.approvals.update'];
  const approve = 'venue.bookings.approve';
  const full = [...read, ...updates, approve];
  let granted = read;
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', role: 'admin', contextId: 'ctx-admin', organizationId: 'org-1',
    capabilities: full, grantedCapabilities: granted
  } }));
  await page.route('**/api/listAllVenueBookings', route => route.fulfill({ json: {
    status: 'success', bookings: [{ id: 'b', title: 'Schedule', venueName: 'Room', venueLocation: 'Building A',
      displayFacts: { venueName: 'Room', creatorName: 'Member', creatorType: 'user', assignmentLabel: 'Role' },
      status: 'pending', userCanApprove: true }]
  } }));
  for (const [name, permissions, manages, approves] of [
    ['read', read, false, false],
    ['partial', [...read, updates[0], updates[1], approve], false, true],
    ['rules', [...read, ...updates], true, false],
    ['full', full, true, true]
  ]) {
    granted = permissions;
    await page.goto('/web/venue/manage');
    await expect(page.locator('.venue-resource')).toHaveCount(1);
    await expect(page.getByText(ui.copy_efffdc0050, { exact: true })).toBeVisible();
    if (name === 'read' || name === 'full') await page.locator('section').filter({ has: page.locator('.venue-resource') }).last()
      .screenshot({ path: testInfo.outputPath(name + '-venues.png') });
    await expect(page.getByText(ui.copy_257b230e01, { exact: true })).toHaveCount(manages ? 1 : 0);
    await expect(page.getByRole('button', { name: ui.copy_e040ae3016, exact: true })).toHaveCount(permissions.includes(updates[0]) ? 1 : 0);
    await tab(page, ui.copy_20ba89a1cc).click();
    await expect(page.locator('.booking-row')).toContainText('Room · Building A');
    await expect(page.getByText(ui.copy_6f2d641ad8, { exact: true }).last()).toBeVisible();
    if (name === 'read' || name === 'full') await page.locator('section').filter({ has: page.locator('.booking-row') }).last()
      .screenshot({ path: testInfo.outputPath(name + '-bookings.png') });
    await expect(page.getByText(ui.copy_644b2a280c, { exact: true })).toHaveCount(approves ? 1 : 0);
    await expect(page.locator('.booking-actions button')).toHaveCount(approves ? 2 : 0);
  }
});
