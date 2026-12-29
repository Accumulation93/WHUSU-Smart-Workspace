import { expect, test } from '@playwright/test';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import copy from '../../src/locales/zh-CN/index.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';

async function setup(page, options) {
  await mockApi(page, options);
  const saved = [];
  let request;
  let reads = 0;
  await page.route('**/api/listVenuesForBooking', route => route.fulfill({ json: { status: 'success', venues: [{ id: 'venue-1', name: 'Room A' }] } }));
  await page.route('**/api/getVenueSchedule', route => route.fulfill({ json: { status: 'success', dailySchedules: [{ openSlots: [{ timeStart: '09:00', timeEnd: '18:00' }], bookedSlots: [{ timeStart: '12:00', timeEnd: '13:00' }], activitySlots: [] }] } }));
  await page.route('**/api/getVenueApprovalFlowOptions', route => route.fulfill({ json: { status: 'success', allowUserSelect: true, flows: [{ id: 'flow-1', name: 'Flow A', allowDesignateFirst: true }] } }));
  await page.route('**/api/listVenueBookingPurposes', route => route.fulfill({ json: { status: 'success', purposes: [{ id: 'purpose-1', text: 'Meeting' }] } }));
  await page.route('**/api/listVenueApproverCandidates', route => route.fulfill({ json: { status: 'success', candidates: [
    { name: 'Approver', assignmentId: 'assignment-1', assignmentLabel: 'Role A', assignmentKind: 'unlabelled-kind' },
    { name: 'Approver', assignmentId: 'assignment-2', assignmentLabel: 'Role B',
      assignment: { assignmentId: 'assignment-2', assignmentKind: 'kind-b', assignmentNatureLabel: 'Part time', departmentName: 'Office' } }
  ] } }));
  await page.route('**/api/createVenueBooking', route => {
    request = route.request().postDataJSON(); saved.push({ id: 'new-booking', ...request });
    return route.fulfill({ json: { status: 'success', id: 'new-booking' } });
  });
  await page.route('**/api/listMyVenueBookings', route => { reads++; return route.fulfill({ json: { status: 'success', bookings: saved } }); });
  return { saved, request: () => request, reads: () => reads };
}

test('super administrator can submit an ordinary venue booking without an assignment', async ({ page }) => {
  const state = await setup(page, { activeContextId: 'ctx-admin', contextPatch: { adminLevel: 'super_admin', assignmentId: '' } });
  await page.goto('/web/venue/bookings');
  const create = page.getByRole('button', { name: ui.copy_183fdf9907, exact: true });
  await expect(create).toBeEnabled();
  await create.click();
  const dialog = page.getByRole('dialog', { name: ui.copy_2b262b7940 + ' · Room A' });
  await dialog.getByLabel(ui.copy_39fcaa02ad).fill('2035-10-10');
  await dialog.getByRole('button', { name: 'Meeting', exact: true }).click();
  await dialog.getByLabel(ui.copy_3bc010171a).selectOption('flow-1');
  await dialog.getByRole('button', { name: ui.copy_02ef2f799d }).click();
  await expect.poll(state.reads).toBe(1);
  expect(state.request()).toMatchObject({ venueId: 'venue-1', title: 'Meeting', flowId: 'flow-1' });
});

test('member without a work assignment cannot submit an ordinary venue booking', async ({ page }) => {
  await setup(page, { contextPatch: { assignmentId: '' } });
  await page.goto('/web/venue/bookings');
  await expect(page.getByRole('button', { name: ui.copy_183fdf9907, exact: true })).toBeDisabled();
});

for (const scenario of ['occupied', 'retry-occupied', 'retry-free', 'super-admin']) {
  test(`booking from a weekly time slot respects the selected start and role: ${scenario}`, async ({ page }) => {
    const admin = scenario === 'super-admin';
    const state = await setup(page, admin ? { activeContextId: 'ctx-admin', contextPatch: { adminLevel: 'super_admin', assignmentId: '' } } : {});
    await page.clock.setFixedTime(new Date('2035-01-01T00:00:00Z'));
    const occupied = scenario.endsWith('occupied');
    const retry = scenario.startsWith('retry-');
    let failOnce = retry;
    await page.route('**/api/getVenueSchedule', route => {
      const { dateFrom, dateTo } = route.request().postDataJSON();
      const singleDay = dateFrom === dateTo;
      if (failOnce && singleDay) { failOnce = false; return route.abort('failed'); }
      return route.fulfill({ json: { status: 'success', dailySchedules: [{ date: dateFrom,
        openSlots: [{ timeStart: '09:00', timeEnd: '18:00' }], activitySlots: [],
        bookedSlots: singleDay && occupied ? [{ timeStart: '10:30', timeEnd: '11:30', visibility: 'occupancy_only' }] : []
      }] } });
    });
    await page.goto('/web/venue/bookings');
    await page.getByRole('button', { name: ui.copy_391b522838, exact: true }).click();
    const week = page.getByRole('dialog', { name: 'Room A', exact: true });
    await week.getByRole('button', { name: '›', exact: true }).click();
    await week.getByRole('button', { name: '2035-01-08 10:30', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: ui.copy_2b262b7940 + ' · Room A' });
    const submit = dialog.getByRole('button', { name: ui.copy_02ef2f799d });
    if (retry) {
      await expect(submit).toBeDisabled();
      await dialog.getByRole('button', { name: copy.common.retry, exact: true }).click();
    }
    await expect(dialog.getByLabel(ui.copy_39fcaa02ad)).toHaveValue('2035-01-08');
    const start = dialog.locator('.time-display').first();
    const end = dialog.locator('.time-display').last();
    await expect(start).toContainText('10:30');
    await dialog.getByRole('button', { name: 'Meeting', exact: true }).click();
    await dialog.getByLabel(ui.copy_3bc010171a).selectOption('flow-1');
    if (occupied) {
      await expect(dialog.getByRole('alert')).toHaveText(ui.occupiedRange('10:30'));
      await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 0.99 });
      await expect(submit).toBeDisabled();
      await expect(dialog.locator('.time-check')).toHaveCount(0);
      await expect(dialog.locator('.booking-selection')).toHaveCount(0);
      await expect(end.getByRole('button', { name: ui.copy_7bbe7387fa })).toBeDisabled();
      await expect(dialog.getByRole('button', { name: ui.copy_52cc321ea5, exact: true })).toBeDisabled();
      await submit.dispatchEvent('click');
      expect(state.saved).toHaveLength(0);
      await start.getByRole('button', { name: ui.copy_7bbe7387fa }).click();
      const keyboard = dialog.locator('.time-keyboard');
      for (const digit of ['1', '1']) await keyboard.getByRole('button', { name: digit, exact: true }).click();
      await keyboard.getByRole('button', { name: ui.copy_bd24ac5b0c, exact: true }).click();
    }
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(start).toContainText(occupied ? '11:30' : '10:30');
    await expect(end).toContainText(occupied ? '12:30' : '11:30');
    await submit.click();
    await expect.poll(state.reads).toBe(1);
    expect(state.saved).toHaveLength(1);
    expect(state.request()).toMatchObject({ timeStart: occupied ? '2035-01-08T11:30' : '2035-01-08T10:30',
      timeEnd: occupied ? '2035-01-08T12:30' : '2035-01-08T11:30' });
  });
}

const slot = (timeStart, timeEnd) => ({ timeStart, timeEnd });
const limited = { openAdvanceMode: 'duration', openAdvanceMinutes: 135, deadlineAdvanceMode: 'duration', deadlineAdvanceMinutes: 134 };
for (const scenario of [
  { name: 'five-minute gap', booked: [slot('09:00', '10:15'), slot('10:20', '12:00')], expected: ['10:15', '10:20'] },
  { name: 'activity and booking', activities: [slot('09:00', '10:15')], booked: [slot('10:45', '12:00')], expected: ['10:15', '10:45'] },
  { name: 'adjacent opening times', open: [slot('10:20', '10:28'), slot('10:15', '10:20')], expected: ['10:15', '10:28'] },
  { name: 'only start inside advance window', window: limited, expected: ['10:15', '11:15'] },
  { name: 'deadline reached', window: limited, open: [slot('10:00', '10:15')] },
  { name: 'window not open', window: limited, open: [slot('10:16', '10:30')] },
  { name: 'cutoff with room to round', window: { deadlineAdvanceMode: 'duration', deadlineAdvanceMinutes: 134 }, expected: ['10:20', '11:20'] },
  { name: 'last minute', open: [slot('23:58', '24:00')], expected: ['23:58', '23:59'] }
]) {
  test('booking minute boundaries: ' + scenario.name, async ({ page }, info) => {
    await page.clock.setFixedTime(new Date('2035-01-15T00:00:00Z'));
    const state = await setup(page);
    await page.route('**/api/listVenuesForBooking', route => route.fulfill({ json: { status: 'success',
      venues: [{ id: 'venue-1', name: 'Room A', bookingWindow: scenario.window }] } }));
    await page.route('**/api/getVenueSchedule', route => route.fulfill({ json: { status: 'success', dailySchedules: [{
      openSlots: scenario.open || [slot('09:00', '12:00')], bookedSlots: scenario.booked || [], activitySlots: scenario.activities || []
    }] } }));
    await page.goto('/web/venue/bookings');
    await page.getByRole('button', { name: ui.copy_183fdf9907, exact: true }).click();
    const dialog = page.getByRole('dialog');
    const submit = dialog.getByRole('button', { name: ui.copy_02ef2f799d });
    const times = dialog.locator('.time-display');
    await expect(times).toHaveCount(2);
    if (!scenario.expected) {
      await expect(dialog.getByRole('alert')).toHaveText(ui.copy_824768a506);
      await expect(submit).toBeDisabled();
      expect(state.saved).toHaveLength(0);
      return;
    }
    const [start, end] = scenario.expected;
    await expect(times.first()).toContainText(start);
    await expect(times.last()).toContainText(end);
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    if (scenario.name === 'five-minute gap') {
      await dialog.screenshot({ path: info.outputPath('five-minute-default.png'), scale: 'css', animations: 'disabled' });
    }
    if (scenario.name === 'last minute') {
      await dialog.getByRole('button', { name: ui.copy_c3a847252e, exact: true }).click();
      await expect(dialog.getByRole('alert')).toHaveText(ui.copy_6491116806);
      await expect(times.last()).toContainText(end);
    }
    await dialog.getByRole('button', { name: 'Meeting', exact: true }).click();
    await dialog.getByLabel(ui.copy_3bc010171a).selectOption('flow-1');
    await submit.click();
    await expect.poll(state.reads).toBe(1);
    expect(state.saved).toHaveLength(1);
    expect(state.request()).toMatchObject({ timeStart: '2035-01-15T' + start, timeEnd: '2035-01-15T' + end });
  });
}

test('booking opens in place with schedule, purpose, flow and first approver', async ({ page }, info) => {
  const state = await setup(page);
  await page.goto('/web/venue/bookings');
  await expect(page.getByRole('button', { name: ui.copy_183fdf9907, exact: true })).toHaveCSS('color', 'rgb(248, 250, 255)');
  await expect(page.getByRole('button', { name: ui.copy_183fdf9907, exact: true })).toHaveCSS('background-color', 'rgb(48, 107, 236)');
  if (page.viewportSize().width < 520) {
    const layout = await page.locator('.venue-card').evaluate(card => ({ body: card.querySelector('.list-row-main').getBoundingClientRect().bottom, actions: card.querySelector('.list-row-actions').getBoundingClientRect().top }));
    expect(layout.actions).toBeGreaterThanOrEqual(layout.body);
  }
  await page.getByRole('button', { name: ui.copy_183fdf9907, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: ui.copy_2b262b7940 + ' · Room A' });
  await dialog.getByLabel(ui.copy_39fcaa02ad).fill('2035-10-10');
  await expect(dialog.locator('.time-display').first().getByRole('button', { name: ui.copy_7bbe7387fa })).toHaveText('09');
  await dialog.getByRole('button', { name: 'Meeting', exact: true }).click();
  await dialog.getByLabel(ui.copy_3bc010171a).selectOption('flow-1');
  await dialog.getByRole('button', { name: ui.copy_6986f4a5fd }).click();
  const selection = page.getByRole('dialog', { name: ui.copy_0522689efc });
  const candidate = selection.locator('.personnel-option');
  await expect(candidate).toHaveCount(2);
  await expect(candidate.first().locator('.chip-orange')).toHaveText(relations.natureMissing);
  await expect(selection).not.toContainText('unlabelled-kind');
  await selection.getByRole('combobox', { name: relations.nature, exact: true }).selectOption('Part time');
  await expect(candidate).toHaveCount(1);
  await expect(candidate.locator('.list-row-title')).toHaveText('Approver');
  await expect(candidate.locator('.chip-orange')).toHaveText('Part time');
  await expect(candidate.locator('.chip-role')).toHaveText('Role B');
  await selection.screenshot({ path: info.outputPath('first-approver-filter.png'), scale: 'css', animations: 'disabled' });
  await candidate.click();
  await expect(candidate).toHaveAttribute('aria-pressed', 'true');
  await selection.getByRole('button', { name: picker.confirm, exact: true }).click();
  const table = dialog.locator('.readonly-person-table');
  await expect(table.locator('.chip-orange')).toHaveText('Part time');
  await expect(table.locator('.chip-blue')).toHaveText('Office');
  await table.screenshot({ path: info.outputPath('first-approver.png'), scale: 'css', animations: 'disabled' });
  await dialog.getByRole('button', { name: ui.copy_02ef2f799d }).click();
  await expect.poll(state.reads).toBe(1);
  expect(state.request()).toMatchObject({ venueId: 'venue-1', title: 'Meeting', timeStart: '2035-10-10T09:00', timeEnd: '2035-10-10T10:00', flowId: 'flow-1', firstApproverAssignmentIds: ['assignment-2'] });
  expect(state.saved).toHaveLength(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/venue\/bookings$/);
});

test('booking reveals missing fields and a rejected save without losing the draft', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2035-01-01T00:00:00Z'));
  const state = await setup(page);
  const writes = [];
  await page.route('**/api/createVenueBooking', route => {
    writes.push(route.request().postDataJSON());
    if (writes.length === 1) return route.fulfill({ json: { status: 'invalid_params' } });
    return route.fallback();
  });
  await page.goto('/web/venue/bookings');
  await page.getByRole('button', { name: ui.copy_183fdf9907, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const title = dialog.getByLabel(ui.copy_bbb0cc00c9);
  const flow = dialog.getByLabel(ui.copy_3bc010171a);
  const submit = dialog.getByRole('button', { name: ui.copy_02ef2f799d });
  const alert = dialog.getByRole('alert');
  const body = dialog.locator('.dialog-body');
  await title.fill('   ');
  await dialog.getByLabel(ui.copy_5b5ccadb74).fill('Retained description');
  for (let attempt = 0; attempt < 2; attempt++) {
    await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await submit.click();
    await expect(alert).toHaveText(ui.copy_7db68605c6);
    await expect(alert).toBeInViewport({ ratio: 0.99 });
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport({ ratio: 0.99 });
  }
  await title.fill('Weekly meeting');
  await expect(alert).toHaveCount(0);
  await submit.click();
  await expect(flow).toBeFocused();
  await expect(flow).toBeInViewport({ ratio: 0.99 });
  await expect(alert).toHaveText(ui.copy_29ea17e75c);
  await expect(alert).toBeInViewport({ ratio: 0.99 });
  expect(writes).toHaveLength(0);
  await flow.selectOption('flow-1');
  await expect(alert).toHaveCount(0);
  await body.evaluate(node => { node.scrollTop = 0; });
  await submit.click();
  await expect(alert).toHaveText(feedback.invalidInput);
  await expect(alert).toBeInViewport({ ratio: 0.99 });
  await expect(submit).toBeInViewport({ ratio: 0.99 });
  expect(writes).toHaveLength(1);
  await expect(title).toHaveValue('Weekly meeting');
  await title.fill('Weekly review');
  await submit.click();
  await expect.poll(state.reads).toBe(1);
  expect(writes).toHaveLength(2);
  expect(state.saved).toHaveLength(1);
  expect(state.request()).toMatchObject({ title: 'Weekly review', description: 'Retained description', flowId: 'flow-1' });
  await expect(dialog).toHaveCount(0);
});

test('an unconfirmed booking stays open for review and cannot be sent again', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2035-01-01T00:00:00Z'));
  const state = await setup(page);
  let writes = 0;
  await page.route('**/api/createVenueBooking', route => {
    writes++;
    return route.fulfill({ json: { status: 'error' } });
  });
  await page.goto('/web/venue/create?venueId=venue-1');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Meeting', exact: true }).click();
  await dialog.getByLabel(ui.copy_3bc010171a).selectOption('flow-1');
  const submit = dialog.getByRole('button', { name: ui.copy_02ef2f799d });
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText(feedback.writeResultUnknown);
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 0.99 });
  await expect(submit).toBeDisabled();
  await dialog.getByRole('button', { name: ui.copy_c3a847252e, exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(feedback.writeResultUnknown);
  await expect(submit).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(1);
  expect(state.saved).toHaveLength(0);
});

test('time selection refuses occupied spans and legacy create URL uses the same dialog', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/web/venue/create?venueId=venue-1');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(ui.copy_39fcaa02ad).fill('2035-10-10');
  const end = dialog.locator('.time-display').last();
  await expect(end.getByRole('button', { name: ui.copy_7bbe7387fa })).toHaveText('10');
  await dialog.locator('.time-display').first().getByRole('button', { name: ui.copy_7bbe7387fa }).click();
  const keyboard = dialog.locator('.time-keyboard');
  await keyboard.getByRole('button', { name: '1', exact: true }).click();
  await keyboard.getByRole('button', { name: '0', exact: true }).click();
  await keyboard.getByRole('button', { name: '⌫', exact: true }).click();
  await expect(keyboard.getByRole('button', { name: ui.copy_9feed17479 })).toHaveText('00');
  await keyboard.getByRole('button', { name: ui.copy_9feed17479 }).click();
  await keyboard.getByRole('button', { name: '3', exact: true }).click();
  await keyboard.getByRole('button', { name: '0', exact: true }).click();
  await keyboard.getByRole('button', { name: ui.copy_bd24ac5b0c, exact: true }).click();
  await dialog.getByRole('button', { name: ui.copy_d5973d50ff, exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(ui.occupiedRange('12:00'));
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 0.99 });
  await expect(end.getByRole('button', { name: ui.copy_7bbe7387fa })).toHaveText('11');
  await expect(end.getByRole('button', { name: ui.copy_9feed17479 })).toHaveText('30');
  await end.getByRole('button', { name: ui.copy_7bbe7387fa }).click();
  await keyboard.getByRole('button', { name: '1', exact: true }).click();
  await expect(keyboard.getByRole('button', { name: '3', exact: true })).toBeDisabled();
  await keyboard.press('Escape');
  await expect(keyboard).toHaveCount(0);
  expect(state.saved).toHaveLength(0);
  await dialog.getByRole('button', { name: ui.copy_09614cef6c, exact: true }).click();
  await expect(page).toHaveURL(/\/venue\/bookings$/);
});

const retryCases = [
  ['getVenueSchedule', { status: 'success', dailySchedules: [{ openSlots: [{ timeStart: '09:00', timeEnd: '18:00' }], bookedSlots: [], activitySlots: [] }] }],
  ['getVenueApprovalFlowOptions', { status: 'success', allowUserSelect: true, flows: [{ id: 'flow-1', name: 'Flow A', allowDesignateFirst: true }] }],
  ['listVenueBookingPurposes', { status: 'success', purposes: [{ id: 'purpose-1', text: 'Meeting' }] }]
];
for (const [endpoint, response] of retryCases) {
  test(`booking retries ${endpoint} without losing the form and then saves and rereads`, async ({ page }) => {
    const state = await setup(page);
    let failed = true;
    await page.route(`**/api/${endpoint}`, route => route.fulfill({ json: failed ? { status: 'error', message: 'Temporarily unavailable' } : response }));
    await page.goto('/web/venue/create?venueId=venue-1');
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(ui.copy_bbb0cc00c9).fill('Preserved meeting');
    await dialog.getByLabel(ui.copy_5b5ccadb74).fill('Preserved explanation');
    await dialog.getByLabel(ui.copy_39fcaa02ad).fill('2035-10-10');
    await expect(dialog.getByRole('alert')).toContainText(feedback.readFailed);
    await expect(dialog.getByText('Temporarily unavailable',{exact:true})).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: ui.copy_02ef2f799d })).toBeDisabled();
    if (endpoint === 'getVenueSchedule') await expect(dialog.getByText(ui.copy_824768a506, { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: copy.common.retry, exact: true })).toBeEnabled();
    failed = false;
    await dialog.getByRole('button', { name: copy.common.retry, exact: true }).click();
    await expect(dialog.getByRole('button', { name: copy.common.retry, exact: true })).toHaveCount(0);
    await expect(dialog.getByLabel(ui.copy_bbb0cc00c9)).toHaveValue('Preserved meeting');
    await expect(dialog.getByLabel(ui.copy_5b5ccadb74)).toHaveValue('Preserved explanation');
    await dialog.getByLabel(ui.copy_3bc010171a).selectOption('flow-1');
    await dialog.getByRole('button', { name: ui.copy_02ef2f799d }).click();
    await expect.poll(state.reads).toBe(1);
    expect(state.request()).toMatchObject({ title: 'Preserved meeting', description: 'Preserved explanation', timeStart: '2035-10-10T09:00', timeEnd: '2035-10-10T10:00', flowId: 'flow-1' });
    expect(state.saved).toHaveLength(1);
  });
}
