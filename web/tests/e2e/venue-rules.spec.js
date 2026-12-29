import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueManage/venueManage.js';
import copy from '../../src/locales/zh-CN/index.js';
import flowCopy from '../../src/locales/zh-CN/shared/venueFlowManagement.js';
import authorization from '../../src/locales/zh-CN/shared/authorization.js';
import controls from '../../src/locales/zh-CN/shared/controlLayout.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import calendarCopy from '../../src/locales/zh-CN/shared/calendar.js';
import personnelCopy from '../../src/locales/zh-CN/shared/personnelPicker.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import responses from '../../src/locales/zh-CN/shared/responseMessages.js';

async function setup(page, canApprove = true) {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'venue.resources': true, 'venue.resources.delete': true, 'venue.approvals': canApprove, 'venue.approvals.delete': canApprove } } }));
  await page.route('**/api/listVenues', route => route.fulfill({ json: { status: 'success', venues: [{ id: 'v1', name: 'Room' }] } }));
  const state = { open: [], activity: [], rules: [], flows: [], window: null, failRead: false };
  state.participants = { canEdit: true, targets: [], version: 0 };
  await page.route('**/api/getVenueActivityParticipantConfiguration', route => route.fulfill({ json: state.participantFailure ? { status: 'error' } : {
    status: 'success', ...state.participants, people: [{ personId: 'participant-a', name: 'Participant Alice', assignments: [] }],
    natures: [{ id: 'staff', name: 'Staff' }], departments: [], identities: [], workGroups: []
  } }));
  for (const [name, key] of [['listVenueOpenRules', 'open'], ['listVenueActivityRules', 'activity'], ['listVenueBookingRules', 'rules']]) {
    await page.route('**/api/' + name, route => route.fulfill({ json: state.failRead ? { status: 'error', message: 'Read failed' } : { status: 'success', rules: state[key], bookingWindow: state.window } }));
  }
  await page.route('**/api/listVenueApprovalFlows', route => route.fulfill({ json: { status: 'success', flows: state.flows } }));
  await page.route('**/api/listDepartments', route => route.fulfill({ json: { status: 'success', departments: [{ id: 'd1', name: 'Long department name' }] } }));
  await page.route('**/api/listWorkGroups', route => route.fulfill({ json: { status: 'success', workGroups: [{ id: 'w1', name: 'Working group' }] } }));
  await page.route('**/api/listIdentities', route => route.fulfill({ json: { status: 'success', natureOptions:[{id:'staff',name:'Staff'}],identities: [{ id: 'i1', name: 'Identity category',natureIds:['staff'] }] } }));
  await page.route('**/api/getVenueRuleCandidates', route => route.fulfill({ json: { status: 'success',
    identities: [{ id: 'i1', name: 'Identity category' }], departments: [{ id: 'd1', name: 'Department' }],
    workGroups: [{ id: 'w1', name: 'Working group', departmentId: 'd1' }],
    assignments: [{ assignmentId: 'assignment', hrId: 'member', name: 'Reviewer', assignmentLabel: 'Identity category · Department', department: 'Department', identity: 'Identity category' },
      { assignmentId: 'second-assignment', hrId: 'second-member', name: 'Second reviewer', assignmentLabel: 'Second position', assignmentNatureName: 'Staff', department: 'Department', workGroup: 'Working group', identity: 'Identity category' }] } }));
  await page.goto('/web/portal'); await page.getByRole('button', { name: copy.portal.venueManage, exact: true }).click(); await page.getByRole('button', { name: ui.copy_f10a13b6e1, exact: true }).click();
  return state;
}
const ruleTab = (page, label) => page.getByRole('dialog').getByRole('navigation').getByRole('button', { name: label, exact: true });
const save = page => page.getByRole('dialog').last().getByRole('button', { name: ui.copy_f7597cecf5, exact: true }).last();

test('activity creation saves participants with the rule, rereads them, preserves unchanged lists and explicitly clears the last group', async ({ page }, testInfo) => {
  const state = await setup(page); const writes = [];
  await page.route('**/api/saveVenueActivityRule', route => {
    const body = route.request().postDataJSON(); writes.push(body);
    state.activity = [{ id: 'activity-with-people', activity_name: body.activityName, cycle_type: body.cycleType, cycle_values: body.cycleValues, time_start: body.timeStart, time_end: body.timeEnd }];
    if (Object.hasOwn(body, 'participantTargets')) {
      expect(body.participantVersion).toBe(state.participants.version);
      state.participants.targets = body.participantTargets; state.participants.version++;
    }
    return route.fulfill({ json: { status: 'success', id: 'activity-with-people', participantVersion: state.participants.version } });
  });
  await ruleTab(page, ui.rulesTabActivity).click();
  await page.getByRole('button', { name: ui.copy_c38d25de0f, exact: true }).click();
  await page.getByLabel(ui.copy_70ae057f15, { exact: true }).fill('Activity with participants');
  await page.getByRole('dialog').last().locator('select').first().selectOption('daily');
  await page.getByRole('button', { name: calendarCopy.addParticipantPeople, exact: true }).click();
  await page.getByRole('button', { name: calendarCopy.choosePeople, exact: true }).click();
  await page.locator('.personnel-option').filter({ hasText: 'Participant Alice' }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: personnelCopy.confirm, exact: true }).click();
  await expect(page.locator('.activity-participants')).toContainText('Participant Alice');
  await page.getByRole('dialog').last().screenshot({ path: testInfo.outputPath('activity-participants-selected.png') });
  await save(page).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].participantTargets).toEqual([{ type: 'people', personIds: ['participant-a'] }]);
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(page.locator('.activity-participants')).toContainText('Participant Alice');
  await page.getByLabel(ui.copy_70ae057f15, { exact: true }).fill('Renamed activity');
  await save(page).click(); await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).not.toHaveProperty('participantTargets');
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await page.getByRole('button', { name: calendarCopy.removeParticipantSource, exact: true }).click();
  await save(page).click(); await expect.poll(() => writes.length).toBe(3);
  expect(writes[2].participantTargets).toEqual([]);
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(page.locator('.activity-participants .calendar-condition-card')).toHaveCount(0);
});

test('participant candidate retry keeps the activity draft and missing permission never sends a replacement list', async ({ page }, testInfo) => {
  const state = await setup(page); let writes = 0;
  state.participantFailure = true;
  await page.route('**/api/saveVenueActivityRule', route => {
    expect(route.request().postDataJSON()).not.toHaveProperty('participantTargets'); writes++;
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabActivity).click();
  await page.getByRole('button', { name: ui.copy_c38d25de0f, exact: true }).click();
  await expect(page.getByText(calendarCopy.participantSettingsFailed, { exact: true })).toBeVisible();
  await page.locator('.activity-participants').scrollIntoViewIfNeeded();
  await page.getByRole('dialog').last().screenshot({ path: testInfo.outputPath('activity-participants-failed.png') });
  await page.getByLabel(ui.copy_70ae057f15, { exact: true }).fill('Keep this draft');
  state.participantFailure = false; state.participants.canEdit = false;
  await page.locator('.activity-participants').getByRole('button', { name: calendarCopy.retry, exact: true }).click();
  await expect(page.getByText(calendarCopy.participantSettingsReadOnly, { exact: true })).toBeVisible();
  await page.locator('.activity-participants').scrollIntoViewIfNeeded();
  await page.getByRole('dialog').last().screenshot({ path: testInfo.outputPath('activity-participants-readonly.png') });
  await expect(page.getByLabel(ui.copy_70ae057f15, { exact: true })).toHaveValue('Keep this draft');
  await expect(page.getByRole('button', { name: calendarCopy.addParticipantPeople, exact: true })).toHaveCount(0);
  await page.getByRole('dialog').last().getByRole('button', { name: copy.common.close, exact: true }).click();
  expect(writes).toBe(0);
  await page.getByRole('button', { name: ui.copy_c38d25de0f, exact: true }).click();
  await expect(page.getByText(calendarCopy.participantSettingsReadOnly, { exact: true })).toBeVisible();
  await save(page).click(); await expect.poll(() => writes).toBe(1);
});

test('activity participant scope saves after a rejected write without losing the draft or accepting duplicate writes', async ({ page }) => {
  const state = await setup(page); let release, attempts = 0;
  await page.route('**/api/saveVenueActivityRule', async route => {
    const body = route.request().postDataJSON(); attempts++;
    expect(body.participantTargets).toEqual([{ type: 'scope', natureIds: ['staff'], departmentIds: [], identityCategoryIds: [], workGroupIds: [] }]);
    if (attempts === 1) {
      await new Promise(resolve => { release = resolve; });
      return route.fulfill({ json: { status: 'calendar_invalidRule' } });
    }
    state.activity = [{ id: 'scope-activity', activity_name: body.activityName, cycle_type: body.cycleType, cycle_values: body.cycleValues, time_start: body.timeStart, time_end: body.timeEnd }];
    state.participants.targets = body.participantTargets; state.participants.version = 1;
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabActivity).click();
  await page.getByRole('button', { name: ui.copy_c38d25de0f, exact: true }).click();
  await page.getByLabel(ui.copy_70ae057f15, { exact: true }).fill('Scope activity');
  await page.getByRole('dialog').last().locator('select').first().selectOption('daily');
  await page.getByRole('button', { name: calendarCopy.addParticipantScope, exact: true }).click();
  await page.getByLabel('Staff', { exact: true }).check();
  await save(page).click();
  await expect.poll(() => attempts).toBe(1);
  await expect(page.getByLabel(ui.copy_70ae057f15, { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Staff', { exact: true })).toBeDisabled();
  await expect(save(page)).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel(ui.copy_70ae057f15, { exact: true })).toBeVisible();
  release();
  await expect(page.getByRole('dialog').last().getByRole('alert')).toHaveText(flowCopy.incomplete);
  await expect(page.getByLabel(ui.copy_70ae057f15, { exact: true })).toHaveValue('Scope activity');
  await expect(page.getByLabel('Staff', { exact: true })).toBeChecked();
  await save(page).click(); await expect.poll(() => attempts).toBe(2);
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(page.locator('.activity-participants')).toContainText('Staff');
});

test('incomplete participant candidates fail closed and retry preserves the activity draft', async ({ page }) => {
  await setup(page); let complete = false;
  await page.route('**/api/getVenueActivityParticipantConfiguration', route => route.fulfill({ json: {
    status: 'success', canEdit: true, targets: [], version: 0,
    ...(complete ? { people: [], natures: [], departments: [], identities: [], workGroups: [] } : {})
  } }));
  await ruleTab(page, ui.rulesTabActivity).click();
  await page.getByRole('button', { name: ui.copy_c38d25de0f, exact: true }).click();
  await expect(page.getByText(calendarCopy.participantSettingsFailed, { exact: true })).toBeVisible();
  await page.getByLabel(ui.copy_70ae057f15, { exact: true }).fill('Keep draft on retry');
  await expect(page.getByRole('button', { name: calendarCopy.addParticipantPeople, exact: true })).toHaveCount(0);
  complete = true;
  await page.locator('.activity-participants').getByRole('button', { name: calendarCopy.retry, exact: true }).click();
  await expect(page.getByRole('button', { name: calendarCopy.addParticipantPeople, exact: true })).toBeVisible();
  await expect(page.getByLabel(ui.copy_70ae057f15, { exact: true })).toHaveValue('Keep draft on retry');
});

test('a field-limited approval-flow response renders the name without inventing missing settings', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-assignment' });
  const capabilities = ['venue.approvals.read', 'venue.approvals.update'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', role: 'user', contextId: 'ctx-assignment', organizationId: 'org-1',
    capabilities, grantedCapabilities: capabilities
  } }));
  await page.route('**/api/listVenues', route => route.fulfill({ json: {
    status: 'success', venues: [], configurationVenues: [{ id: 'v1', name: 'Room' }]
  } }));
  await page.route('**/api/listVenueApprovalFlows', route => route.fulfill({ json: {
    status: 'success', flows: [{ id: 'flow-with-limited-fields', name: 'Visible flow' }]
  } }));
  await page.goto('/web/venue/manage');
  await page.getByRole('button', { name: ui.copy_f10a13b6e1, exact: true }).click();
  const row = page.locator('.approval-row').filter({ hasText: 'Visible flow' });
  await expect(row).toHaveText('Visible flow');
  await expect(row.getByRole('switch')).toHaveCount(0);
  await expect(row.getByRole('button', { name: ui.copy_e040ae3016, exact: true })).toHaveCount(0);
});

for (const type of ['datetime_range', 'repeat']) {
  test('legacy ' + type + ' retains cross-day dates and interval after editing and reopening', async ({ page }) => {
    const state = await setup(page); let writes = 0;
    const values = { startDate: '2026-11-02', startTime: '22:00', endDate: '2026-11-04', endTime: '02:00',
      ...(type === 'repeat' ? { intervalUnit: 'week', intervalValue: 2, repeatCount: 3 } : {}) };
    state.activity = [{ id: 'legacy', activity_name: 'Legacy activity', cycle_type: type, cycle_values: values, time_start: '09:00', time_end: '18:00' }];
    await page.route('**/api/saveVenueActivityRule', route => {
      const body = route.request().postDataJSON(); writes++;
      expect(body.cycleType).toBe(type);
      expect(body.cycleValues).toEqual({ ...values, endDate: '2026-11-05' });
      state.activity[0] = { ...state.activity[0], activity_name: body.activityName, cycle_values: body.cycleValues };
      return route.fulfill({ json: { status: 'success' } });
    });
    await ruleTab(page, ui.rulesTabActivity).click();
    await page.locator('.rule-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
    const dialog = page.getByRole('dialog').last();
    await expect(dialog.getByText(type === 'repeat' ? flowCopy.intervalOccupancy : flowCopy.continuousOccupancy, { exact: true })).toBeVisible();
    await expect(dialog.getByLabel(ui.copy_31b34bfc08, { exact: true })).toHaveValue(values.startDate);
    await expect(dialog.getByLabel(ui.copy_2b4cce7bb9, { exact: true })).toHaveValue(values.startTime);
    await dialog.getByLabel(ui.copy_9bec99c980, { exact: true }).fill('2026-11-05');
    if (type === 'repeat') {
      await expect(dialog.getByLabel(flowCopy.intervalUnit, { exact: true })).toHaveValue('week');
      await expect(dialog.getByLabel(flowCopy.intervalValue, { exact: true })).toHaveValue('2');
    }
    await save(page).click();
    await expect.poll(() => writes).toBe(1);
    await page.locator('.rule-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
    await expect(page.getByRole('dialog').last().getByLabel(ui.copy_9bec99c980, { exact: true })).toHaveValue('2026-11-05');
  });
}

for (const type of ['identity', 'person']) {
  test('existing ' + type + ' rule keeps its exact approver and scope when reopened and saved', async ({ page }) => {
    const state = await setup(page); let writes = 0;
    state.rules = [{ id: 'specified', rule_type: type, is_active: 0,
      approver_identity_id: 'i1', approver_hr_id: 'member', approver_assignment_id: 'assignment',
      scope_department_id: 'd1', scope_work_group_id: 'w1', sort_order: 9 }];
    await page.route('**/api/saveVenueBookingRule', route => {
      const body = route.request().postDataJSON(); writes++;
      expect(body).toMatchObject({ id: 'specified', ruleType: type, approverIdentityId: 'i1',
        approverHrId: 'member', approverAssignmentId: 'assignment', scopeDepartmentId: 'd1',
        scopeWorkGroupId: 'w1', sortOrder: 9 });
      return route.fulfill({ json: { status: 'success' } });
    });
    await ruleTab(page, ui.rulesTabApproval).click();
    const row = page.locator('.approval-row');
    await row.getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
    await expect(page.getByLabel(ui.copy_c5ec30e07d)).toHaveValue(type);
    await page.getByLabel(ui.copy_c5ec30e07d).selectOption('admin');
    await page.getByLabel(ui.copy_c5ec30e07d).selectOption(type);
    await save(page).click();
    await expect.poll(() => writes).toBe(1);
    await row.getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
    await expect(page.getByLabel(ui.copy_c5ec30e07d)).toHaveValue(type);
  });
}

test('booking rule retains the correct prefixed group through a department change prompt and reload', async ({ page }, info) => {
  const state = await setup(page);
  const departments = [{ id: 'd1', name: 'North' }, { id: 'd2', name: 'South' }];
  const workGroups = [{ id: 'w1', name: 'North · Planning', departmentId: 'd1' },
    { id: 'w2', name: 'Planning', departmentId: 'd1' }, { id: 'w3', name: 'South · Planning', departmentId: 'd2' }];
  const rule = { id: 'specific', rule_type: 'admin', is_active: 1, scope_department_id: 'd1', scope_work_group_id: 'w1' };
  state.rules = [rule];
  const writes = [];
  await page.route('**/api/getVenueRuleCandidates', route => route.fulfill({ json: {
    status: 'success', assignments: [], identities: [], departments, workGroups
  } }));
  await page.route('**/api/saveVenueBookingRule', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click();
  const edit = page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true });
  const top = page.getByRole('dialog').last();
  const button = name => top.getByRole('button', { name, exact: true });
  const group = button(flowCopy.workGroup), department = button(flowCopy.department);
  const label = personnelCopy.groupWithDepartment('Planning', '');
  await edit.click();
  await expect(group.locator('.chip')).toHaveText('North');
  await page.screenshot({ path: info.outputPath('venue-department-prefix.png') });
  await expect(group.locator('strong')).toHaveText(label);
  await group.click();
  const options = top.locator('.dictionary-option');
  await expect(top.getByLabel(personnelCopy.department, { exact: true })).toHaveValue('d1');
  await expect(options.locator('.list-row-title')).toHaveText([label, 'Planning']);
  const search = top.locator('.selection-tools input');
  for (const term of ['North · Planning', label]) {
    await search.fill(term);
    await expect(options).toHaveCount(1);
    await expect(options).toHaveAttribute('aria-pressed', 'true');
  }
  await button(personnelCopy.expandSelected).click();
  await expect(top.locator('.selection-chosen strong')).toHaveText(label);
  await page.keyboard.press('Escape');
  await department.click();
  await top.locator('.dictionary-option').filter({ hasText: 'South' }).click();
  await button(controls.confirmSelection).click();
  await expect(top).toContainText(authorization.dimensionLabel(personnelCopy.workGroup, label));
  await button(personnelCopy.cancelSelection).click();
  await expect(department).toHaveText('North');
  await save(page).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ scopeDepartmentId: 'd1', scopeWorkGroupId: 'w1' });
  workGroups[0].departmentId = 'd2';
  await edit.click();
  await expect(group).toHaveText(flowCopy.unavailableReference);
  await save(page).click();
  await expect(top.getByRole('alert')).toHaveText(flowCopy.unavailableReference);
  expect(writes).toHaveLength(1);
});

test('booking rule scope preserves compatible choices and confirms changes across same-name groups', async ({ page }, info) => {
  const state = await setup(page);
  state.rules = [{ id: 'specific', rule_type: 'admin', is_active: 1, scope_department_id: 'd1', scope_work_group_id: 'w1' }];
  const departments = [{ id: 'd1', name: 'Department A' }, { id: 'd2', name: 'Department B' }];
  const workGroups = [{ id: 'w1', departmentId: 'd1', name: 'Planning' }, { id: 'w2', departmentId: 'd2', name: 'Planning' }];
  await page.route('**/api/getVenueRuleCandidates', route => route.fulfill({ json: {
    status: 'success', assignments: [], identities: [], departments, workGroups
  } }));
  const writes = [];
  await page.route('**/api/saveVenueBookingRule', route => {
    const body = route.request().postDataJSON();
    writes.push(body);
    state.rules[0].scope_department_id = body.scopeDepartmentId;
    state.rules[0].scope_work_group_id = body.scopeWorkGroupId;
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click();
  const edit = page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true });
  const dialog = page.getByRole('dialog').last();
  const action = name => dialog.getByRole('button', { name, exact: true });
  const department = action(flowCopy.department), group = action(flowCopy.workGroup);
  const confirm = action(controls.confirmSelection), cancel = action(personnelCopy.cancelSelection);
  const clear = action(authorization.configurationCopy.batch.clearSelection);
  const rows = dialog.locator('.dictionary-option');
  async function checkFilteredGroup(name) {
    await expect(dialog.locator('.selection-filter .wrapping-select-value')).toHaveText(name);
    await expect(rows.locator('strong')).toHaveText('Planning');
    await expect(rows.locator('.chip-blue')).toHaveCount(0);
  }
  await edit.click();
  await expect(group).toContainText('Department A');
  await group.click();
  const filter = dialog.getByLabel(personnelCopy.department, { exact: true });
  await expect(filter).toHaveValue('d1');
  await filter.selectOption('');
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  await cancel.click();
  await group.click();
  await expect(filter).toHaveValue('d1');
  await confirm.click();
  await expect(department).toHaveText('Department A');
  await department.click();
  await clear.click();
  await confirm.click();
  await expect(department).toHaveText(flowCopy.allDepartments);
  await expect(group).toContainText('Department A');
  await group.click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(action(authorization.configurationCopy.batch.selectVisible)).toHaveCount(0);
  const singleAction = await clear.evaluate(el => [el.getBoundingClientRect().width, el.parentElement.getBoundingClientRect().width]);
  expect(Math.abs(singleAction[0] - singleAction[1])).toBeLessThan(1);
  await rows.last().click();
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'false');
  await expect(rows.last()).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: info.outputPath('booking-groups.png') });
  await cancel.click();
  await expect(group).toContainText('Department A');
  await group.click();
  await dialog.getByLabel(personnelCopy.department, { exact: true }).selectOption('d2');
  await expect(rows).toHaveCount(1);
  await checkFilteredGroup('Department B');
  await confirm.click();
  await expect(group).toContainText('Department A');
  await department.click();
  await rows.first().click();
  await confirm.click();
  await expect(group).toContainText('Department A');
  await group.click();
  await expect(rows).toHaveCount(1);
  await checkFilteredGroup('Department A');
  await rows.click();
  await expect(rows).toHaveAttribute('aria-pressed', 'false');
  await cancel.click();
  for (const accept of [false, true]) {
    await department.click();
    await rows.last().click();
    await confirm.click();
    await expect(dialog).toContainText(authorization.dimensionLabel(personnelCopy.workGroup, 'Planning'));
    await expect(dialog).toContainText(authorization.dimensionLabel(authorization.fieldLabels.departmentId, 'Department A'));
    await expect(dialog).not.toContainText('Department B');
    await action(accept ? relations.clearIncompatibleSelection : personnelCopy.cancelSelection).click();
    await expect(department).toHaveText(accept ? 'Department B' : 'Department A');
    await expect(group).toContainText(accept ? flowCopy.allWorkGroups : 'Department A');
  }
  await group.click();
  await expect(rows).toHaveCount(1);
  await checkFilteredGroup('Department B');
  await rows.click();
  await confirm.click();
  await expect(group.locator('.work-group-label strong')).toHaveText('Planning');
  await expect(group.locator('.chip')).toHaveText('Department B');
  await save(page).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ id: 'specific', scopeDepartmentId: 'd2', scopeWorkGroupId: 'w2' });
  await edit.click();
  await expect(group).toContainText('Department B');
  await expect(group).toBeEnabled();
  await page.screenshot({ path: info.outputPath('booking-reopened.png') });
  await group.click();
  await clear.click();
  await confirm.click();
  await save(page).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toMatchObject({ scopeDepartmentId: 'd2', scopeWorkGroupId: '' });
});

test('booking rule with unavailable scope cannot silently save broader access', async ({ page }) => {
  const state = await setup(page);
  state.rules = [{ id: 'stale', rule_type: 'admin', is_active: 1, scope_department_id: 'd1', scope_work_group_id: 'gone' }];
  const writes = [];
  await page.route('**/api/saveVenueBookingRule', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click();
  await page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const dialog = page.getByRole('dialog').last();
  const group = dialog.getByRole('button', { name: flowCopy.workGroup, exact: true });
  await expect(group).toHaveText(flowCopy.unavailableReference);
  await save(page).click();
  await expect(dialog.getByRole('alert')).toHaveText(flowCopy.unavailableReference);
  expect(writes).toHaveLength(0);
  await group.click();
  await expect(dialog.getByRole('button', { name: controls.confirmSelection })).toBeDisabled();
  await dialog.locator('.dictionary-option').click();
  await dialog.getByRole('button', { name: controls.confirmSelection }).click();
  await save(page).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ scopeDepartmentId: 'd1', scopeWorkGroupId: 'w1' });
});

test('inactive copied flow stays editable without confirming a change to the live approval method', async ({ page }) => {
  const state = await setup(page); let writes = 0;
  state.rules = [{ id: 'live', rule_type: 'direct', is_active: 1 }];
  state.flows = [{ id: 'draft', name: 'Copied flow', is_active: 0, steps: [{ name: 'Review', approval_mode: 'admin_any', rules: [] }] }];
  await page.route('**/api/listVenueApprovalFlows', route => {
    expect(route.request().postDataJSON().includeInactive).toBe(true);
    return route.fulfill({ json: { status: 'success', flows: state.flows } });
  });
  await page.route('**/api/saveVenueApprovalWholeFlow', route => {
    const body = route.request().postDataJSON(); writes++;
    expect(body.flowId).toBe('draft');
    expect(body).not.toHaveProperty('bookingWindow');
    expect(body.steps[0].approvalMode).toBe('admin_any');
    expect(body).not.toHaveProperty('isActive');
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click();
  const row = page.locator('.approval-row').filter({ hasText: 'Copied flow' });
  await expect(row).toContainText(flowCopy.disabled);
  await row.getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await save(page).click();
  await expect.poll(() => writes).toBe(1);
  await expect(page.getByText(flowCopy.directToFlow, { exact: true })).toHaveCount(0);
  await expect(row).toContainText(flowCopy.disabled);
  await expect(page.locator('.approval-row').filter({ hasText: ui.copy_4f15bb9939 })).toHaveCount(1);
  await row.getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('Review');
});

test('unavailable approver survives cancel and cannot save without replacement', async ({ page }) => {
  const state = await setup(page);
  state.rules = [{ id: 'rule', rule_type: 'person', is_active: 0, approver_hr_id: 'old', approver_assignment_id: 'gone' }];
  const writes = [];
  await page.route('**/api/getVenueRuleCandidates', route => route.fulfill({ json: { status: 'error', message: 'Directory failed' } }), { times: 1 });
  await page.route('**/api/saveVenueBookingRule', route => {
    const data = route.request().postDataJSON();
    writes.push(data);
    state.rules[0].approver_assignment_id = data.approverAssignmentId;
    state.rules[0].approver_hr_id = data.approverHrId;
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click();
  const edit = page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true });
  const top = page.getByRole('dialog').last();
  const chosen = page.locator('.rule-approver');
  const confirm = top.locator('.selection-footer .btn-primary');
  await edit.click();
  await expect(top.getByRole('alert')).toHaveText(feedback.readFailed);
  await expect(save(page)).toBeDisabled();
  await expect(top).not.toContainText(flowCopy.unavailableReference);
  await top.getByRole('button', { name: copy.common.retry, exact: true }).click();
  await expect(chosen).toHaveText(flowCopy.unavailableReference);
  await save(page).click();
  await expect(top.getByRole('alert')).toHaveText(flowCopy.unavailableReference);
  await chosen.click();
  await expect(confirm).toBeDisabled();
  await top.locator('.selection-missing-row button').click();
  await expect(confirm).toBeEnabled();
  await page.keyboard.press('Escape');
  await chosen.click();
  await expect(confirm).toBeDisabled();
  await top.locator('.selection-missing-row button').click();
  await confirm.click();
  await save(page).click();
  await expect(top.getByRole('alert')).toHaveText(flowCopy.chooseApprover);
  expect(writes).toHaveLength(0);
  await chosen.click();
  await top.locator('.personnel-option').first().click();
  await confirm.click();
  await save(page).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ approverAssignmentId: 'assignment', approverHrId: 'member' });
  await edit.click();
  await expect(chosen.locator('strong')).toHaveText('Reviewer');
});

test('specified approver picker saves the chosen assignment and reopens the saved selection', async ({ page }) => {
  const state = await setup(page); let writes = 0;
  state.rules = [{ id: 'person-rule', rule_type: 'person', is_active: 0,
    approver_hr_id: 'member', approver_assignment_id: 'assignment' }];
  await page.route('**/api/saveVenueBookingRule', route => {
    const body = route.request().postDataJSON(); writes++;
    expect(body.approverAssignmentId).toBe('second-assignment');
    expect(body).not.toHaveProperty('bookingWindow');
    expect(body.approverHrId).toBe('second-member');
    state.rules[0].approver_assignment_id = body.approverAssignmentId;
    state.rules[0].approver_hr_id = body.approverHrId;
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click();
  await page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const chosen = page.locator('.rule-approver');
  await expect(chosen.locator('strong')).toHaveText('Reviewer');
  await expect(chosen.locator('.chip-blue')).toHaveText('Department');
  await expect(chosen.locator('.chip-sky')).toHaveText('Identity category');
  await chosen.click();
  const picker = page.getByRole('dialog').last();
  const reviewer = picker.locator('.personnel-option').filter({ has: page.getByText('Second reviewer', { exact: true }) });
  await expect(reviewer.locator('.chip-blue')).toHaveText('Department');
  await expect(reviewer.locator('.chip-sky')).toHaveText('Identity category');
  await reviewer.click();
  await expect(reviewer).toHaveAttribute('aria-pressed', 'true');
  await picker.locator('.dialog-footer').getByRole('button').last().click();
  async function expectSavedRole() {
    await expect(chosen.locator('strong')).toHaveText('Second reviewer');
    await expect(chosen.locator('.chip-orange')).toHaveText('Staff');
    await expect(chosen.locator('.chip-blue')).toHaveText('Department');
    await expect(chosen.locator('.chip-green')).toHaveText('Working group');
    await expect(chosen.locator('.chip-sky')).toHaveText('Identity category');
    expect(await chosen.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
  await expectSavedRole();
  await save(page).click();
  await expect.poll(() => writes).toBe(1);
  await page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expectSavedRole();
});

test('open rules use native cycle fields and preserve rejection before save and reread', async ({ page }) => {
  const state = await setup(page, false); let saves = 0;
  await expect(page.getByRole('dialog').getByRole('navigation').getByRole('button')).toHaveText([ui.rulesTabOpen, ui.rulesTabActivity]);
  await page.route('**/api/saveVenueOpenRule', route => {
    saves++; const body = route.request().postDataJSON();
    expect(body).toEqual({ id: '', venueId: 'v1', name: 'Office hours', cycleType: 'weekly', cycleValues: [1, 3], timeStart: '09:00', timeEnd: '18:00' });
    if (saves === 1) return route.fulfill({ json: { status: 'forbidden', message: 'Rejected rule' } });
    state.open = [{ id: 'o1', name: body.name, cycle_type: body.cycleType, cycle_values: body.cycleValues, time_start: body.timeStart, time_end: body.timeEnd }];
    return route.fulfill({ json: { status: 'success', id: 'o1' } });
  });
  await page.getByRole('button', { name: ui.copy_61960b0ff3, exact: true }).click();
  await page.getByLabel(ui.copy_70ae057f15).fill('Office hours');
  await page.getByRole('button', { name: ui.copy_92af9d9017, exact: true }).click(); await page.getByRole('button', { name: ui.copy_2f48862253, exact: true }).click();
  await save(page).click(); await expect(page.getByRole('alert')).toHaveText(feedback.forbidden); await expect(page.getByText('Rejected rule',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel(ui.copy_70ae057f15)).toHaveValue('Office hours');
  await save(page).click(); await expect(page.locator('.rule-row')).toContainText('Office hours');
  expect(saves).toBe(2);
  await page.getByRole('dialog').getByRole('button', { name: ui.copy_09614cef6c, exact: true }).click();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});

test('activity count and time range are mutually exclusive and save native values with clickable detail', async ({ page }) => {
  const state = await setup(page); let writes = 0;
  await page.route('**/api/saveVenueActivityRule', route => {
    const body = route.request().postDataJSON(); writes++;
    expect(body.activityName).toBe('Recurring meeting'); expect(body.cycleType).toBe('monthly');
    expect(body.cycleValues).toEqual({ values: [5], periodMode: 'count', periodStartDate: '2026-10-01', periodStartTime: '08:00', periodEndDate: '', periodEndTime: '23:59', repeatCount: 3 });
    state.activity = [{ id: 'a1', activity_name: body.activityName, cycle_type: body.cycleType, cycle_values: body.cycleValues, time_start: body.timeStart, time_end: body.timeEnd }];
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabActivity).click(); await page.getByRole('button', { name: ui.copy_c38d25de0f, exact: true }).click();
  await page.getByLabel(ui.copy_70ae057f15).fill('Recurring meeting'); await page.getByLabel(ui.copy_5c507fbab7).selectOption('monthly');
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: ui.copy_ebc28de1cf, exact: true }).click();
  await expect(page.getByLabel(ui.copy_9bec99c980)).toBeVisible();
  await page.getByRole('button', { name: ui.copy_6cf453f19a, exact: true }).click();
  await expect(page.getByLabel(ui.copy_9bec99c980)).toHaveCount(0);
  await page.getByLabel(ui.copy_31b34bfc08, { exact: true }).fill('2026-10-01'); await page.getByLabel(ui.copy_2b4cce7bb9, { exact: true }).fill('08:00');
  await page.getByRole('spinbutton').fill('3'); await save(page).click();
  await expect(page.locator('.rule-row')).toContainText('Recurring meeting');
  await page.locator('.rule-row').click(); await expect(page.getByRole('dialog').last()).toContainText('2026-10-01 08:00'); expect(writes).toBe(1);
});

test('saved rule reread failure keeps the draft and blocks a duplicate write and close until retry', async ({ page }) => {
  const state = await setup(page); let saves = 0;
  await page.route('**/api/saveVenueOpenRule', route => {
    saves++; const body = route.request().postDataJSON(); state.open = [{ id: 'o1', name: body.name, cycle_type: 'daily', cycle_values: [], time_start: body.timeStart, time_end: body.timeEnd }]; state.failRead = true;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.getByRole('button', { name: ui.copy_61960b0ff3, exact: true }).click(); await page.getByLabel(ui.copy_70ae057f15).fill('Saved once'); await page.getByLabel(ui.copy_5c507fbab7).selectOption('daily');
  await save(page).click(); await expect(page.getByRole('dialog').last().getByRole('alert')).toHaveText(feedback.readFailed); await expect(page.getByText('Read failed',{exact:true})).toHaveCount(0); await expect(save(page)).toBeDisabled();
  await page.keyboard.press('Escape'); await expect(page.getByLabel(ui.copy_70ae057f15)).toHaveValue('Saved once');
  state.failRead = false; await page.getByRole('dialog').last().getByRole('button', { name: copy.common.retry, exact: true }).click(); await expect(page.locator('.rule-row')).toContainText('Saved once'); expect(saves).toBe(1);
});

test('booking window retains independent modes, validates order and rereads the saved policy', async ({ page }, info) => {
  const state = await setup(page); let writes = 0;
  state.window = { openAdvanceMode: 'days', openAdvanceDays: 7, openAdvanceMinutes: 10080, deadlineAdvanceMode: 'duration', deadlineAdvanceMinutes: 90 };
  await page.route('**/api/saveVenueBookingWindow', route => {
    const body = route.request().postDataJSON(); writes++;
    expect(body).toEqual({ venueId: 'v1', bookingWindow: { open: { mode: 'days', days: 2, hours: 0, minutes: 0 }, deadline: { mode: 'duration', days: 0, hours: 1, minutes: 30 } } });
    state.window.openAdvanceDays = 2; state.window.openAdvanceMinutes = 2880; return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabWindow).click(); await expect(page.getByLabel(ui.copy_4c3db5642e)).toHaveValue('days');
  await page.screenshot({ path: info.outputPath('venue-window-hints.png'), fullPage: true, animations: 'disabled' });
  const day = page.getByLabel(ui.openAdvanceDays, { exact: true });
  await expect(page.getByLabel(ui.deadlineAdvanceHours, { exact: true })).toHaveValue('1');
  const minutes = page.getByLabel(ui.deadlineAdvanceMinutes, { exact: true });
  await expect(minutes.locator('option').first()).toHaveText(ui.advanceMinuteOption('00'));
  await expect(minutes.locator('option').last()).toHaveText(ui.advanceMinuteOption('59'));
  await day.fill('0');
  await page.getByRole('button', { name: ui.copy_ac9827b75d, exact: true }).click(); await expect(page.getByRole('alert')).toHaveText(ui.copy_b1545efd70); expect(writes).toBe(0);
  await day.fill('2'); await page.getByRole('button', { name: ui.copy_ac9827b75d, exact: true }).click(); await expect(day).toHaveValue('2'); expect(writes).toBe(1);
});

test('venue flow describes alternatives once and only for steps with multiple groups', async ({ page }, info) => {
  const state = await setup(page);
  const rule = { natureIds: ['staff'], department_scope: 'all', work_group_scope: 'all', identity_scope: 'all' };
  state.flows = [{ id: 'flow', name: 'Flow', steps: [
    { name: 'Review A', approval_mode: 'hr_rule', rules: [rule] },
    { name: 'Review B', approval_mode: 'hr_rule', rules: [rule, { ...rule, department_scope: 'specific', specific_department_id: 'd1' }] }
  ] }];
  await ruleTab(page, ui.rulesTabApproval).click();
  await page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const cards = page.getByRole('dialog').last().locator('.step-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.first().locator('.condition-summary')).toHaveCount(1);
  await expect(cards.first()).not.toContainText(ui.copy_96aab98a23);
  await expect(cards.last().locator('.condition-summary')).toHaveCount(2);
  await expect(cards.last().getByText(ui.copy_96aab98a23, { exact: true })).toHaveCount(1);
  await expect(cards.last().locator('.condition-summary').last()).toContainText('Long department name');
  for (const [index, card] of (await cards.all()).entries()) {
    await card.screenshot({ path: info.outputPath('condition-groups-' + (index + 1) + '.png'), animations: 'disabled', scale: 'css' });
  }
});

test('flow steps and specific conditions write back only after confirmation and save exact rule IDs', async ({ page }, testInfo) => {
  const state = await setup(page); let writes = 0;
  await page.route('**/api/saveVenueApprovalWholeFlow', route => {
    const body = route.request().postDataJSON(); writes++;
    expect(body.steps).toEqual([{ name: 'Review', sortOrder: 1, approvalMode: 'hr_rule', rules: [{ natureIds:['staff'],departmentScope: 'specific', specificDepartmentId: 'd1', workGroupScope: 'all', specificWorkGroupId: '', identityScope: 'all', specificIdentityId: '' }] }]);
    expect(body.flowId).toBe(''); expect(body.allowDesignateFirst).toBe(false); expect(body.allowDesignateNext).toBe(false);
    state.flows = [{ id: 'f1', name: body.flowName, steps: [{ name: 'Review', approval_mode: 'hr_rule', rules: [{ department_scope: 'specific', specific_department_id: 'd1', work_group_scope: 'all', specific_work_group_id: '', identity_scope: 'all', specific_identity_id: '' }] }] }]; return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click(); await page.getByRole('button', { name: '+ ' + ui.copy_1aba371667, exact: true }).click();
  const addStep = page.getByRole('button', { name: '+ ' + ui.copy_7963fb24a5, exact: true });
  await expect(addStep).toBeVisible();
  expect((await addStep.boundingBox()).width).toBeLessThan((await page.getByRole('dialog').last().locator('.dialog-body').boundingBox()).width * 0.8);
  await addStep.click(); await page.getByLabel(ui.copy_c5dd070c37).fill('Review');
  const addCondition = page.getByRole('button', { name: '+ ' + ui.copy_e36c6c6875, exact: true });
  await expect(addCondition).toBeVisible();
  expect((await addCondition.boundingBox()).width).toBeLessThan((await page.getByRole('dialog').last().locator('.step-card').last().boundingBox()).width * 0.8);
  await addCondition.click(); await expect(page.getByLabel(ui.copy_c5dd070c37)).toHaveCount(0);
  await page.getByRole('button',{name:'Staff',exact:true}).click();
  await page.getByLabel(ui.copy_02419589be, { exact: true }).selectOption('specific'); await page.getByRole('button', { name: ui.copy_42c145fb7a, exact: true }).click();
  await page.getByRole('button', { name: 'Long department name', exact: true }).click(); await page.getByRole('dialog').last().getByRole('button', { name: controls.confirmSelection, exact: true }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: ui.copy_f7597cecf5, exact: true }).first().click();
  await expect(page.getByLabel(ui.copy_c5dd070c37)).toHaveValue('Review'); await page.getByRole('button', { name: ui.copy_2fda3d6579, exact: true }).click();
  await expect(page.locator('.step-card').first()).toContainText('Long department name'); await page.screenshot({ path: testInfo.outputPath('venue-flow-editor.png'), fullPage: false }); await save(page).click(); await expect(page.locator('.approval-row')).toContainText(ui.copy_9835b165c7); expect(writes).toBe(1);
});

test('flow flags stay independent and switching to direct approval requires confirmation', async ({ page }) => {
  const state = await setup(page); state.flows = [{ id: 'f1', name: 'Review flow', steps: [], allow_user_select: 0, allow_designate_first: 1, allow_designate_next: 0 }]; let metaWrites = 0, directWrites = 0;
  await page.route('**/api/saveVenueApprovalFlowMeta', route => {
    metaWrites++; expect(route.request().postDataJSON()).toEqual({ venueId: 'v1', flowId: 'f1', name: 'Review flow', allowUserSelect: false, allowDesignateFirst: true, allowDesignateNext: true }); state.flows[0].allow_designate_next = 1; return route.fulfill({ json: { status: 'success' } });
  });
  await page.route('**/api/saveVenueBookingRule', route => { directWrites++; expect(route.request().postDataJSON().ruleType).toBe('direct'); state.flows = []; state.rules = [{ id: 'b1', rule_type: 'direct' }]; return route.fulfill({ json: { status: 'success' } }); });
  await ruleTab(page, ui.rulesTabApproval).click(); await page.getByRole('switch', { name: ui.allowDesignateNextApprover, exact: true }).check(); await expect(page.getByRole('switch', { name: ui.allowDesignateNextApprover, exact: true })).toBeEnabled(); expect(metaWrites).toBe(1);
  await page.getByRole('button', { name: ui.copy_c013e80e7c, exact: true }).click(); await page.getByLabel(ui.copy_c5ec30e07d).selectOption('direct'); await save(page).click();
  await expect(page.getByRole('dialog').last()).toContainText(flowCopy.flowToDirect); await page.getByRole('dialog').last().getByRole('button', { name: copy.common.cancel, exact: true }).click(); expect(directWrites).toBe(0);
  await save(page).click(); await page.getByRole('dialog').last().getByRole('button', { name: copy.common.confirm, exact: true }).click(); await expect(page.locator('.approval-row')).toContainText(ui.copy_4f15bb9939); expect(directWrites).toBe(1);
});

test('yearly date ranges and explicit open dates use native payloads and deletion freezes its target', async ({ page }) => {
  const state = await setup(page); let writes = 0, deletes = 0;
  await page.route('**/api/saveVenueOpenRule', route => {
    const body = route.request().postDataJSON(); writes++;
    if (writes === 1) expect(body.cycleValues).toEqual([{ m: 1, dStart: 1, dEnd: 1 }]);
    else expect(body.cycleValues).toEqual({ startDate: '2026-10-13', endDate: '2026-10-20' });
    state.open = [{ id: 'o1', name: body.name, cycle_type: body.cycleType, cycle_values: body.cycleValues, time_start: body.timeStart, time_end: body.timeEnd }]; return route.fulfill({ json: { status: 'success' } });
  });
  await page.route('**/api/deleteVenueOpenRule', route => { deletes++; expect(route.request().postDataJSON()).toEqual({ id: 'o1' }); if (deletes === 1) return route.fulfill({ json: { status: 'forbidden', message: 'Deletion forbidden' } }); state.open = []; return route.fulfill({ json: { status: 'success' } }); });
  await page.getByRole('button', { name: ui.copy_61960b0ff3, exact: true }).click(); await page.getByLabel(ui.copy_70ae057f15).fill('Annual hours'); await page.getByLabel(ui.copy_5c507fbab7).selectOption('yearly');
  await page.getByRole('button', { name: ui.copy_9aa3c3673c, exact: true }).click(); await save(page).click(); await expect(page.locator('.rule-row')).toContainText('Annual hours');
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click(); await page.getByLabel(ui.copy_5c507fbab7).selectOption('range');
  await page.getByLabel(ui.copy_31b34bfc08, { exact: true }).fill('2026-10-13'); await page.getByLabel(ui.copy_9bec99c980, { exact: true }).fill('2026-10-20'); await save(page).click();
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_acc985cabc, exact: true }).click(); await expect(page.getByRole('dialog').last()).toContainText('Annual hours'); await page.getByRole('dialog').last().getByRole('button', { name: copy.common.cancel, exact: true }).click(); expect(deletes).toBe(0);
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_acc985cabc, exact: true }).click(); await page.getByRole('dialog').last().getByRole('button', { name: copy.common.confirm, exact: true }).click(); await expect(page.getByRole('alert')).toHaveText(feedback.forbidden); await expect(page.getByText('Deletion forbidden',{exact:true})).toHaveCount(0);
  await page.locator('.rule-row').getByRole('button', { name: ui.copy_acc985cabc, exact: true }).click(); await page.getByRole('dialog').last().getByRole('button', { name: copy.common.confirm, exact: true }).click(); await expect(page.locator('.rule-row')).toHaveCount(0); expect(deletes).toBe(2);
});

test('pending rule save freezes editor and navigation while narrow tabs and footer remain complete', async ({ page }) => {
  await setup(page); let release;
  await page.route('**/api/saveVenueOpenRule', async route => { await new Promise(resolve => { release = resolve; }); await route.fulfill({ json: { status: 'success' } }); });
  const viewport = page.viewportSize(); await page.setViewportSize({ width: 310, height: 844 });
  await expect(page.getByRole('dialog').getByRole('navigation').getByRole('button')).toHaveCount(4);
  const geometry = await page.getByRole('dialog').getByRole('navigation').getByRole('button').evaluateAll(elements => elements.map(element => { const box = element.getBoundingClientRect(), style = getComputedStyle(element), range = document.createRange(); range.selectNodeContents(element); return { width: box.width, text: range.getBoundingClientRect().width, padding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight), lines: range.getClientRects().length }; }));
  for (const item of geometry) { expect(item.lines).toBe(1); expect(item.text + item.padding).toBeLessThanOrEqual(item.width); }
  await page.setViewportSize(viewport);
  await page.getByRole('button', { name: ui.copy_61960b0ff3, exact: true }).click(); await page.getByLabel(ui.copy_70ae057f15).fill('Pending rule'); await save(page).click(); await expect(page.getByLabel(ui.copy_70ae057f15)).toBeDisabled();
  await page.keyboard.press('Escape'); await expect(page.getByLabel(ui.copy_70ae057f15)).toBeVisible(); await page.goBack(); await expect(page).toHaveURL(/\/venue\/manage$/); release(); await expect(page.getByLabel(ui.copy_70ae057f15)).toHaveCount(0);
});

test('dictionary choices cancel their draft and work groups follow selected departments with filtered bulk selection', async ({ page }) => {
  await setup(page);
  await page.route('**/api/listDepartments', route => route.fulfill({ json: { status: 'success', departments: [{ id: 'd1', name: 'Department one' }, { id: 'd2', name: 'Department two' }] } }));
  await page.route('**/api/listWorkGroups', route => route.fulfill({ json: { status: 'success', workGroups: [{ id: 'w1', name: 'Group one', departmentId: 'd1', departmentName: 'Department one' }, { id: 'w2', name: 'Group two', departmentId: 'd2', departmentName: 'Department two' }] } }));
  await ruleTab(page, ui.rulesTabApproval).click(); await page.getByRole('button', { name: '+ ' + ui.copy_1aba371667, exact: true }).click(); await page.getByRole('button', { name: '+ ' + ui.copy_7963fb24a5, exact: true }).click(); await page.getByLabel(ui.copy_c5dd070c37).fill('Draft step'); await page.getByRole('button', { name: '+ ' + ui.copy_e36c6c6875, exact: true }).click();
  await page.getByLabel(ui.copy_02419589be, { exact: true }).selectOption('specific'); await page.getByRole('button', { name: ui.copy_42c145fb7a, exact: true }).click(); await page.getByRole('button', { name: 'Department two', exact: true }).click(); await page.getByRole('dialog').last().getByRole('button', { name: ui.copy_06dbb49961, exact: true }).click(); await expect(page.getByRole('button', { name: ui.copy_42c145fb7a, exact: true })).toBeVisible();
  await page.getByRole('button', { name: ui.copy_42c145fb7a, exact: true }).click();
  const choices = page.getByRole('dialog').last().locator('.dictionary-option');
  await choices.first().click();
  await choices.last().click();
  await expect(page.getByRole('dialog').last().locator('.dictionary-option[aria-pressed="true"]')).toHaveCount(2);
  await page.getByRole('button', { name: authorization.configurationCopy.batch.clearVisible, exact: true }).click();
  const search = page.getByLabel(ui.copy_cea1da7603, { exact:true });
  const selectAll = page.getByRole('dialog').last().getByRole('button', { name:ui.copy_00c8a8f256, exact:true });
  await search.fill('Department');
  await expect(selectAll).toBeEnabled();
  await search.fill('absent');
  await expect(selectAll).toBeDisabled();
  await search.fill('one');
  await page.getByRole('button', { name: personnelCopy.selectResults, exact: true }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: controls.confirmSelection, exact: true }).click();
  await page.getByLabel(ui.copy_303b7a8611, { exact: true }).selectOption('specific'); await page.getByRole('button', { name: ui.copy_e5b5701d94, exact: true }).click(); const dialog = page.getByRole('dialog').last(); await expect(dialog).toContainText('Group one'); await expect(dialog).not.toContainText('Group two');
  await dialog.getByRole('button', { name: ui.copy_00c8a8f256, exact: true }).click(); await expect(dialog.locator('.dictionary-option')).toHaveAttribute('aria-pressed', 'true'); await dialog.getByRole('button', { name: authorization.configurationCopy.batch.clearVisible, exact: true }).click(); await expect(dialog.locator('.dictionary-option')).toHaveAttribute('aria-pressed', 'false'); await dialog.getByRole('button', { name: controls.confirmSelection, exact: true }).click(); await expect(page.getByRole('button', { name: ui.copy_e5b5701d94, exact: true })).toBeVisible();
});

test('venue flow keeps raw group ids while hiding redundant department prefixes', async ({ page }) => {
  const state = await setup(page);
  const departments = [{ id: 'd1', name: 'North' }, { id: 'd2', name: 'South' }];
  const workGroups = [{ id: 'g1', departmentId: 'd1', name: 'North · Planning' }, { id: 'g2', departmentId: 'd2', name: 'Planning' }];
  await page.route('**/api/listDepartments', route => route.fulfill({ json: { status: 'success', departments } }));
  await page.route('**/api/listWorkGroups', route => route.fulfill({ json: { status: 'success', workGroups } }));
  const rule = { natureIds: ['staff'], department_scope: 'specific', specific_department_id: 'd1',
    work_group_scope: 'specific', specific_work_group_id: 'g1', identity_scope: 'all' };
  state.flows = [{ id: 'flow', name: 'Flow', steps: [{ name: 'Review', approval_mode: 'hr_rule', rules: [rule] }] }];
  const writes = [];
  await page.route('**/api/saveVenueApprovalWholeFlow', route => {
    writes.push(route.request().postDataJSON().steps[0].rules[0]);
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page,ui.rulesTabApproval).click();
  await page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const top = page.getByRole('dialog').last();
  const first = top.locator('.step-card').first(), last = top.locator('.step-card').last();
  await expect(first.locator('.work-group-label .chip')).toHaveText('North');
  await expect(first.locator('.work-group-label strong')).toHaveText('Planning');
  await first.locator('.btn-quiet').first().click();
  await last.locator('.condition-summary .btn-quiet').first().click();
  const group = top.locator('.scope-picker').last();
  await expect(group.locator('.work-group-label strong')).toHaveText('Planning');
  await group.click();
  await expect(top.getByLabel(personnelCopy.department, { exact: true })).toHaveValue('d1');
  await expect(top.locator('.dictionary-option')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await last.locator('.editor-actions .btn-primary').click();
  await last.locator('.editor-actions .btn-primary').click();
  await save(page).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ specificDepartmentId: 'd1', specificWorkGroupId: 'g1' });
});

test('venue flow retains a missing group across department confirmation until explicit removal', async ({ page }) => {
  const state = await setup(page);
  const rule = { natureIds: ['staff'], department_scope: 'specific', specific_department_id: 'd1',
    work_group_scope: 'specific', specific_work_group_id: 'w1,gone', identity_scope: 'all' };
  state.flows = [{ id: 'f1', name: 'Flow', steps: [{ name: 'Review', approval_mode: 'hr_rule', rules: [rule] }] }];
  await page.route('**/api/listWorkGroups', route => route.fulfill({ json: {
    status: 'success', workGroups: [{ id: 'w1', departmentId: 'd1', name: 'Group' }]
  } }));
  await ruleTab(page, ui.rulesTabApproval).click();
  await page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const top = page.getByRole('dialog').last();
  const last = top.locator('.step-card').last();
  const group = top.locator('.scope-picker').last();
  const confirm = top.locator('.selection-footer .btn-primary');
  await top.locator('.step-card').first().locator('.btn-quiet').first().click();
  await last.locator('.condition-summary .btn-quiet').first().click();
  await top.locator('.scope-picker').first().click();
  await confirm.click();
  await expect(group.locator('.work-group-label')).toHaveCount(2);
  await group.click();
  await expect(confirm).toBeDisabled();
  await top.locator('.selection-missing-row button').click();
  await page.keyboard.press('Escape');
  await group.click();
  await expect(confirm).toBeDisabled();
  await top.locator('.selection-missing-row button').click();
  await confirm.click();
  await expect(group.locator('.work-group-label')).toHaveCount(1);
  await last.locator('.editor-actions .btn-primary').click();
  await last.locator('.condition-summary .btn-quiet').first().click();
  await group.click();
  await expect(confirm).toBeEnabled();
  await expect(top.locator('.dictionary-option')).toHaveAttribute('aria-pressed', 'true');
});

test('existing flow keeps each same-name group with its department through clear, cancel, validation and reopen', async ({ page }, info) => {
  const state = await setup(page);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', line => { if (line.type() === 'error' && line.text().includes('TypeError')) errors.push(line.text()); });
  const departments = [{ id: 'd1', name: 'North' }, { id: 'd2', name: 'South' }, { id: 'd3', name: 'Empty' }];
  const workGroups = [{ id: 'g1', departmentId: 'd1', name: 'Planning' }, { id: 'g2', departmentId: 'd2', name: 'Planning' }];
  await page.route('**/api/listDepartments', route => route.fulfill({ json: { status: 'success', departments } }));
  await page.route('**/api/listWorkGroups', route => route.fulfill({ json: { status: 'success', workGroups } }));
  const rule = { natureIds: ['staff'], department_scope: 'specific', specific_department_id: 'd1,d2',
    work_group_scope: 'specific', specific_work_group_id: 'g1,g2', identity_scope: 'all' };
  state.flows = [{ id: 'f1', name: 'Flow', steps: [{ name: 'Review', approval_mode: 'hr_rule', rules: [rule] }] }];
  const writes = [];
  await page.route('**/api/saveVenueApprovalWholeFlow', route => {
    const saved = route.request().postDataJSON().steps[0].rules[0];
    writes.push(saved);
    rule.specific_department_id = saved.specificDepartmentId;
    rule.specific_work_group_id = saved.specificWorkGroupId;
    return route.fulfill({ json: { status: 'success' } });
  });
  await ruleTab(page, ui.rulesTabApproval).click();
  const edit = page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true });
  const top = page.getByRole('dialog').last();
  const first = top.locator('.step-card').first(), last = top.locator('.step-card').last();
  const condition = last.locator('.condition-summary .btn-quiet').first();
  const department = top.locator('.scope-picker').first(), group = top.locator('.scope-picker').last();
  const rows = top.locator('.dictionary-option');
  const confirm = top.getByRole('button', { name: controls.confirmSelection, exact: true });
  const chips = root => root.locator('.work-group-label .chip');
  await edit.click();
  await expect(chips(first)).toHaveText(['North', 'South']);
  await page.screenshot({ path: info.outputPath('venue-same-name-flow.png') });
  await first.locator('.btn-quiet').first().click();
  await expect(chips(last)).toHaveText(['North', 'South']);
  await condition.click();
  await department.click();
  await rows.first().click();
  await top.getByRole('button', { name: personnelCopy.cancelSelection, exact: true }).click();
  await expect(chips(group)).toHaveText(['North', 'South']);
  await department.locator('..').locator('.btn-quiet').click();
  await expect(group).toHaveText(ui.copy_e5b5701d94);
  await group.click();
  await expect(rows).toHaveCount(0);
  await expect(top.getByRole('alert')).toHaveText(responses.work_group_department_required);
  await last.locator('.editor-actions .btn-secondary').click();
  await condition.click();
  await department.click();
  await top.getByRole('button', { name: authorization.configurationCopy.batch.clearVisible, exact: true }).click();
  await confirm.click();
  await expect(group).toHaveText(ui.copy_e5b5701d94);
  await last.locator('.editor-actions .btn-secondary').click();
  await condition.click();
  await group.click();
  await rows.first().click();
  await confirm.click();
  await last.locator('.editor-actions .btn-primary').click();
  await expect(top.getByRole('alert')).toHaveText(ui.departmentWorkGroupRequired('North'));
  expect(writes).toHaveLength(0);
  await department.click();
  await rows.first().click();
  await rows.last().click();
  await confirm.click();
  await group.click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('South');
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  await confirm.click();
  await last.locator('.editor-actions .btn-primary').click();
  await expect(chips(last)).toHaveText(['South']);
  await last.locator('.editor-actions .btn-primary').click();
  await save(page).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ specificDepartmentId: 'd2,d3', specificWorkGroupId: 'g2' });
  await edit.click();
  await expect(chips(first)).toHaveText(['South']);
  expect(errors).toEqual([]);
});

test('a temporary directory failure does not mark a saved venue role invalid before retry', async ({ page }) => {
  const state = await setup(page);
  state.flows = [{ id: 'f1', name: 'Flow', steps: [{ name: 'Review', approval_mode: 'hr_rule', rules: [{
    natureIds: ['staff'], department_scope: 'all', work_group_scope: 'all', identity_scope: 'all'
  }] }] }];
  let failed = true;
  await page.route('**/api/listIdentities', route => route.fulfill({ json: failed ? { status: 'error' } : {
    status: 'success', natureOptions: [{ id: 'staff', name: 'Staff' }], identities: []
  } }));
  await ruleTab(page, ui.rulesTabApproval).click();
  await page.locator('.approval-row').getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const dialog = page.getByRole('dialog').last();
  await expect(dialog.getByRole('alert')).toHaveText(feedback.readFailed);
  await expect(dialog).not.toContainText(relations.mappingInvalid);
  await expect(save(page)).toBeDisabled();
  failed = false;
  await dialog.getByRole('button', { name: copy.common.retry, exact: true }).click();
  await expect(dialog.locator('.condition-summary')).toContainText('Staff');
  await expect(save(page)).toBeEnabled();
});

test('malformed flow conditions fail closed and reference failures retain the draft with a working retry', async ({ page }) => {
  const state = await setup(page); state.flows = [{ id: 'f1', name: 'Malformed flow', steps: [{ name: 'Review', approval_mode: 'hr_rule', rules: [{ department_scope: 'unknown', work_group_scope: 'all', identity_scope: 'all' }] }] }];
  await ruleTab(page, ui.rulesTabApproval).click(); await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByRole('button', { name: '+ ' + ui.copy_1aba371667, exact: true })).toBeDisabled();
  state.flows = []; await page.getByRole('button', { name: copy.common.retry, exact: true }).click();
  let failed = true; await page.route('**/api/listDepartments', route => route.fulfill({ json: failed ? { status: 'error', message: 'Directory failed' } : { status: 'success', departments: [] } }));
  await page.getByRole('button', { name: '+ ' + ui.copy_1aba371667, exact: true }).click(); await expect(page.getByRole('dialog').last().getByRole('alert')).toHaveText(feedback.readFailed); await expect(page.getByText('Directory failed',{exact:true})).toHaveCount(0); await expect(save(page)).toBeDisabled();
  await page.getByRole('button', { name: '+ ' + ui.copy_7963fb24a5, exact: true }).click(); await page.getByLabel(ui.copy_c5dd070c37).fill('Keep draft'); failed = false; await page.getByRole('dialog').last().getByRole('button', { name: copy.common.retry, exact: true }).click(); await expect(page.getByLabel(ui.copy_c5dd070c37)).toHaveValue('Keep draft');
});
