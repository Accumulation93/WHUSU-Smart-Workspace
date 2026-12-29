import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import manage from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueManage/venueManage.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import directCopy from '../../src/locales/zh-CN/shared/approvalDirect.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';

const pending = { id: 'booking-1', title: 'Booking A', venueName: 'Room A', userName: 'Applicant', description: 'Long booking description '.repeat(40),
  creatorAssignmentLabel: 'Saved role', timeStart: '2026-10-10T01:00:00Z', timeEnd: '2026-10-10T02:00:00Z',
  displayFacts: { creatorType: 'user', creatorName: 'Applicant', assignmentLabel: 'Saved role', venueName: 'Room A' },
  canProcessInCurrentContext: true, approvalFlowId: 'flow-1', currentFlowId: 'flow-1', approvalCurrentStep: 0,
  approvalTotalSteps: 2, flowSteps: [{ name: 'First step' }, { name: 'Next step' }],
  flowSummary: [{ flowId: 'flow-1', allowDesignateNext: true, stepIndex: 0, totalSteps: 2 }], snapshots: [] };

for (const admin of [false, true]) {
test(`pending venue approval saves and rereads in ${admin ? 'management tab' : 'member page'}`, async ({ page }, testInfo) => {
  await mockApi(page, admin ? { activeContextId: 'ctx-admin' } : {});
  if (admin) {
    await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', adminLevel: 'admin', permissions: { 'venue.approvals': true } } }));
    await page.route('**/api/listVenues', route => route.fulfill({ json: { status: 'success', venues: [] } }));
  }
  let rows = [pending];
  let submitted;
  let reads = 0;
  await page.route('**/api/listPendingVenueApprovals', route => { reads++; return route.fulfill({ json: { status: 'success', pending: rows } }); });
  await page.route('**/api/listVenueApproverCandidates', route => route.fulfill({ json: { status: 'success', candidates: [
    { name: 'Person A', assignmentId: 'assignment-1', assignmentLabel: 'Role A', assignment: { assignmentId: 'assignment-1', departmentName: 'Department A' } },
    { name: 'Person A', assignmentId: 'assignment-2', assignmentLabel: 'Role B', assignment: { assignmentId: 'assignment-2', departmentName: 'Department B', assignmentKind: 'kind-b', assignmentNatureLabel: 'Part time' } }
  ] } }));
  await page.route('**/api/approveVenueBookingStep', route => { submitted = route.request().postDataJSON(); rows = []; return route.fulfill({ json: { status: 'success' } }); });
  await page.goto(admin ? '/web/venue/manage' : '/web/venue/pending');
  if (admin) {
    await page.locator('.venue-admin-tabs').getByRole('button', { name: manage.copy_e7f0a24301, exact: true }).click();
    await expect(page.locator('.workspace-hero')).toHaveCount(1);
    await expect(page.locator('.workspace-hero')).toHaveClass(/admin/);
  }
  await expect(page.getByText('以『Saved role』提交', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: ui.copy_1bb7eb3e1a, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Booking A' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(admin ? /\/venue\/manage$/ : /\/venue\/pending$/);
  await dialog.getByRole('button', { name: ui.copy_6986f4a5fd }).click();
  const selection = page.getByRole('dialog', { name: ui.copy_1f13a570b9 });
  async function chooseAssignment(department) {
    const row = selection.locator('.personnel-option').filter({ has: page.getByText(department, { exact: true }) });
    await expect(row.locator('.list-row-title')).toHaveText('Person A');
    await expect(row.locator('.chip-orange')).toHaveText(department === 'Department B' ? 'Part time' : relations.natureMissing);
    await expect(row.locator('.chip-blue')).toHaveText(department);
    await row.click();
    await expect(row).toHaveAttribute('aria-pressed', 'true');
  }
  await selection.getByRole('combobox', { name: relations.nature, exact: true }).selectOption('Part time');
  await expect(selection.locator('.personnel-option')).toHaveCount(1);
  await chooseAssignment('Department B');
  await selection.getByRole('button', { name: picker.confirm, exact: true }).click();
  const choice = dialog.getByRole('button', { name: ui.copy_6986f4a5fd, exact: true });
  const table = dialog.locator('.readonly-person-table');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table.locator('.chip-orange')).toHaveText('Part time');
  await expect(table).toContainText('Role B');
  await expect(choice).toHaveText(ui.copy_6986f4a5fd);
  await choice.click();
  await chooseAssignment('Department A');
  await selection.getByRole('button', { name: picker.confirm, exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await choice.scrollIntoViewIfNeeded();
  await dialog.screenshot({ path: testInfo.outputPath('next-approvers.png'), animations: 'disabled' });
  await choice.click();
  await selection.locator('.personnel-option').first().click();
  await selection.getByRole('button', { name: picker.cancelSelection, exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await choice.click();
  await selection.locator('.personnel-option').nth(0).click();
  await selection.locator('.personnel-option').nth(1).click();
  await selection.getByRole('button', { name: picker.confirm, exact: true }).click();
  await expect(table).toHaveCount(0);
  await choice.click();
  await chooseAssignment('Department B');
  await selection.getByRole('button', { name: picker.confirm, exact: true }).click();
  await dialog.getByLabel(ui.copy_bddb855314).fill('Approved by current role');
  await expect(dialog.getByLabel(ui.copy_bddb855314)).not.toHaveCSS('border-radius', '0px');
  await dialog.locator('.dialog-body').evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => dialog.getByLabel(ui.copy_bddb855314).evaluate(element => {
    const bounds = element.getBoundingClientRect(), body = element.closest('.dialog-body').getBoundingClientRect();
    return bounds.top >= body.top - 1 && bounds.bottom <= body.bottom + 1;
  })).toBe(true);
  await dialog.screenshot({ path: testInfo.outputPath('next-approvers-comment-bottom.png'), animations: 'disabled' });
  const geometry = await dialog.evaluate(element => {
    const footer = element.querySelector('.dialog-footer').getBoundingClientRect();
    const body = element.querySelector('.dialog-body').getBoundingClientRect();
    return { inside: footer.bottom <= window.innerHeight, overlap: body.bottom > footer.top + 1,
      overflow: document.documentElement.scrollWidth > window.innerWidth };
  });
  expect(geometry).toEqual({ inside: true, overlap: false, overflow: false });
  await dialog.getByRole('button', { name: ui.copy_49ef170f0b }).click();
  await expect.poll(() => reads).toBe(2);
  expect(submitted).toEqual({ id: 'booking-1', comment: 'Approved by current role', flowId: 'flow-1', expectedStepIndex: 0, nextApproverAssignmentIds: ['assignment-2'] });
  await expect(page.getByText(ui.copy_a14c4e583b, { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});
}

for (const result of [
  { status: 'invalid_state', code: 'venue_approval_changed', bookingStatus: 'pending' },
  { status: 'success', idempotent: true, bookingStatus: 'cancelled' }
]) {
  test(`venue approval blocks resubmission after a ${result.bookingStatus} conflict`, async ({ page }) => {
    await mockApi(page);
    let writes = 0;
    await page.route('**/api/listPendingVenueApprovals', route => route.fulfill({ json: { status: 'success', pending: writes ? [] : [pending] } }));
    await page.route('**/api/approveVenueBookingStep', route => {
      writes++;
      expect(route.request().postDataJSON()).toMatchObject({ id: pending.id, flowId: 'flow-1', expectedStepIndex: 0 });
      return route.fulfill({ json: result });
    });
    await page.goto('/web/venue/pending');
    await page.getByRole('button', { name: ui.copy_1bb7eb3e1a, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: pending.title });
    const submit = dialog.getByRole('button', { name: ui.copy_49ef170f0b });
    await submit.click();
    await expect(dialog.getByRole('alert')).toHaveText(directCopy.directApproveChanged);
    await expect(submit).toBeDisabled();
    await expect(page.getByText(ui.stepApproved)).toHaveCount(0);
    await dialog.getByRole('button', { name: ui.copy_06dbb49961 }).click();
    await expect(page.getByText(ui.copy_a14c4e583b, { exact: true })).toBeVisible();
    expect(writes).toBe(1);
  });
}

test('venue rejection preserves the dialog on failure and permits retry', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/listPendingVenueApprovals', route => route.fulfill({ json: { status: 'success', pending: [pending] } }));
  let count = 0;
  await page.route('**/api/rejectVenueBookingStep', route => {
    count++;
    return route.fulfill({ json: count === 1 ? { status: 'forbidden', message: 'Rejected request' } : { status: 'success' } });
  });
  await page.goto('/web/venue/pending');
  await page.getByRole('button', { name: ui.copy_0c90eb0204, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Booking A' });
  await expect(dialog.getByRole('button', { name: ui.copy_6986f4a5fd, exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: ui.copy_cd42af3f87 }).click();
  await expect(dialog.getByRole('alert')).toHaveText(feedback.forbidden);
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByText('Rejected request', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: ui.copy_cd42af3f87 }).click();
  await expect(dialog).toHaveCount(0);
  expect(count).toBe(2);
});

test('unconfirmed venue rejection reveals the outcome inside a long detail dialog without resending', async ({ page }) => {
  await mockApi(page);
  let reads = 0;
  await page.route('**/api/listPendingVenueApprovals', route => {
    reads++;
    return route.fulfill({ json: { status: 'success', pending: reads === 1 ? [pending] : [] } });
  });
  const writes = [];
  await page.route('**/api/rejectVenueBookingStep', route => {
    writes.push(route.request().postDataJSON());
    return route.abort('failed');
  });
  await page.goto('/web/venue/pending');
  await page.getByRole('button', { name: ui.copy_0c90eb0204, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: pending.title });
  const comment = dialog.getByLabel(ui.copy_bddb855314);
  await comment.fill('Scheduling conflict');
  await dialog.locator('.dialog-body').evaluate(node => { node.scrollTop = 0; });
  await dialog.getByRole('button', { name: ui.copy_cd42af3f87 }).click();
  await expect(dialog.getByRole('alert')).toHaveText(feedback.writeResultUnknown);
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 0.99 });
  await expect(dialog.getByRole('button', { name: ui.copy_cd42af3f87 })).toBeDisabled();
  await expect(comment).toHaveValue('Scheduling conflict');
  await expect(comment).toBeEditable();
  const cancel = dialog.getByRole('button', { name: ui.copy_06dbb49961 });
  await expect(cancel).toBeInViewport({ ratio: 0.99 });
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => reads).toBe(2);
  await expect(page.getByText(ui.copy_a14c4e583b, { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ id: pending.id, comment: 'Scheduling conflict', flowId: 'flow-1', expectedStepIndex: 0 });
});

test('last venue approval step cannot designate another approver', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/listPendingVenueApprovals', route => route.fulfill({ json: { status: 'success', pending: [{ ...pending,
    approvalCurrentStep: 1, flowSummary: [{ flowId: 'flow-1', allowDesignateNext: true, stepIndex: 1, totalSteps: 2 }]
  }] } }));
  await page.goto('/web/venue/pending');
  await page.getByRole('button', { name: ui.copy_1bb7eb3e1a, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Booking A' });
  await expect(dialog.getByRole('button', { name: ui.copy_6986f4a5fd, exact: true })).toHaveCount(0);
  await expect(dialog.locator('.readonly-person-table')).toHaveCount(0);
  await dialog.getByRole('button', { name: ui.copy_06dbb49961, exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test('venue detail is readonly when a different work role is required', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/listPendingVenueApprovals', route => route.fulfill({ json: { status: 'success', pending: [{ ...pending, canProcessInCurrentContext: false }] } }));
  await page.goto('/web/venue/pending');
  await expect(page.getByRole('button', { name: ui.copy_1bb7eb3e1a, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: ui.copy_48283f4043, exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(ui.requiredContextGeneric);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});


test('refreshed approvers keep hidden selections and require explicit removal of missing assignments', async ({page}, info) => {
  await mockApi(page);
  const all = ['A','B','C'].map(name => ({name, assignmentId:'job-'+name, assignmentLabel:'Role '+name}));
  let candidates = all;
  await page.route('**/api/listPendingVenueApprovals', route => route.fulfill({json:{status:'success',pending:[pending]}}));
  await page.route('**/api/listVenueApproverCandidates', route => route.fulfill({json:{status:'success',candidates}}));
  await page.goto('/web/venue/pending');
  const button = (root,name) => root.getByRole('button',{name,exact:true});
  await button(page,ui.copy_1bb7eb3e1a).click();
  const form = page.getByRole('dialog',{name:pending.title});
  const dialog = page.getByRole('dialog',{name:ui.copy_1f13a570b9});
  const open = () => button(form,ui.copy_6986f4a5fd).click();
  const confirm = button(dialog,picker.confirm);
  await open();
  await dialog.locator('.personnel-option').nth(0).click();
  await dialog.locator('.personnel-option').nth(1).click();
  await dialog.getByRole('textbox').fill('Role C');
  await expect(dialog.locator('.selection-missing')).toHaveCount(0);
  await confirm.click();
  candidates = all.slice(1);
  await open();
  await expect(dialog.getByRole('alert')).toHaveText(extension.participantScope.unavailable);
  await expect(dialog).not.toContainText('Role A');
  await expect(confirm).toBeDisabled();
  await dialog.screenshot({path:info.outputPath('unavailable-approver.png'),scale:'css'});
  await button(dialog,picker.cancelSelection).click();
  candidates = all;
  await open();
  await expect(dialog.locator('.personnel-option[aria-pressed=true]')).toHaveCount(2);
  await confirm.click();
  candidates = [];
  await open();
  const remove = button(dialog,extension.visibilityGroups.remove);
  await expect(remove).toHaveCount(2);
  await remove.first().click();
  await expect(confirm).toBeDisabled();
  await remove.click();
  await confirm.click();
  await expect(form.locator('.readonly-person-table')).toHaveCount(0);
});
