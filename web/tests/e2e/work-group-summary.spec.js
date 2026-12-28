import { test, expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import calendar from '../../src/locales/zh-CN/shared/calendar.js';
import directory from '../../src/locales/zh-CN/shared/contactDirectory.js';
import controls from '../../src/locales/zh-CN/shared/controlLayout.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import scoring from '../../src/locales/zh-CN/shared/scoringExtension.js';
import auth from '../../src/locales/zh-CN/shared/authorization.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';

const dimensions = {
  people: [], identities: [], natures: [{ id: 'staff', name: 'Staff' }],
  departments: [{ id: 'd1', name: 'Department A' }, { id: 'd2', name: 'Department B' }],
  workGroups: [
    { id: 'w1', name: 'Planning', departmentId: 'd1' },
    { id: 'w2', name: 'Planning', departmentId: 'd2' },
    { id: 'w3', name: 'An unusually long work group name that must wrap completely', departmentId: 'd2' }
  ]
};
const scope = { type: 'scope', natureIds: ['staff'], departmentIds: [], identityCategoryIds: [], workGroupIds: ['w1', 'w2'] };
const rule = { id: 'r', version: 1, enabled: true, name: 'Rule', audience: [scope], targets: [{ type: 'self' }] };
const reply = (page, name, payload) => page.route('**/api/' + name, route => route.fulfill({ json: { status: 'success', ...payload } }));
const button = (host, name) => host.getByRole('button', { name, exact: true });

async function checkLabels(host) {
  await expect(host.locator('.work-group-label strong')).toHaveText(['Planning', 'Planning']);
  await expect(host.locator('.work-group-label .chip')).toHaveText(['Department A', 'Department B']);
}

async function checkDepartmentB(dialog) {
  await expect(dialog.getByRole('combobox', { name: picker.department })).toHaveValue('d2');
  await expect(dialog.locator('.selection-filter .wrapping-select-value')).toHaveText('Department B');
  await expect(dialog.locator('.dictionary-option .chip-blue')).toHaveCount(0);
}

test('calendar rule summaries distinguish duplicate work groups and preserve cancelled changes', async ({ page }, info) => {
  await mockApi(page);
  await reply(page, 'getCalendarConfiguration', { ...dimensions, permissions: { manage: true, rules: true }, timezoneOffset: 480 });
  await reply(page, 'getCalendar', { items: [] });
  await reply(page, 'getCalendarRules', { ...dimensions, rules: [{ ...rule, actions: ['assign'] }] });
  await page.goto('/web/calendar');
  await button(page, calendar.ruleManage).click();
  await button(page.locator('article .card-actions').first(), calendar.editAudienceGroup).click();
  const conditions = page.locator('.calendar-condition');
  const groups = conditions.nth(2).locator('summary');
  await checkLabels(groups);
  await groups.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('calendar-groups.png'), animations: 'disabled' });
  await conditions.first().locator('summary').click();
  for (const accept of [false, true]) {
    await conditions.first().locator('label.compact-choice').first().click();
    await button(page.getByRole('dialog').last(), accept ? relations.clearIncompatibleSelection : picker.cancelSelection).click();
    if (!accept) await checkLabels(groups);
  }
  await expect(groups.locator('.chip')).toHaveText('Department A');
  await conditions.first().locator('label.compact-choice').first().click();
  await expect(groups.locator('.chip')).toHaveText('Department A');
  await groups.click();
  await button(conditions.nth(2), picker.choose).click();
  await expect(page.getByRole('dialog').locator('.dictionary-option[aria-pressed="true"]')).toHaveCount(1);
});

test('participant source summaries fold larger sets and preserve the group department on reopen', async ({ page }, info) => {
  await mockApi(page);
  await reply(page, 'getCalendarParticipants', { ...dimensions, canEdit: true, version: 1, targets: [scope] });
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  const card = page.locator('.calendar-condition-card');
  await checkLabels(card);
  await button(card, calendar.editParticipantSource).click();
  const groups = card.locator('.calendar-condition').nth(2);
  await groups.locator('summary').click();
  await button(groups, picker.choose).click();
  const groupDialog = page.getByRole('dialog').last();
  await groupDialog.locator('.dictionary-option').last().click();
  await button(groupDialog, controls.confirmSelection).click();
  await expect(groups.locator('summary')).toContainText(controls.selectedItems(3));
  await button(card, calendar.finishParticipantSource).click();
  await card.locator('details summary').click();
  await expect(card.locator('.work-group-label .chip')).toHaveText(['Department A', 'Department B', 'Department B']);
  await expect(card.locator('.work-group-label strong').last()).toHaveText(dimensions.workGroups[2].name);
  expect(await card.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('participant-groups.png'), animations: 'disabled' });
  await button(card, calendar.editParticipantSource).click();
  await groups.locator('summary').click();
  await button(groups, picker.choose).click();
  await expect(groupDialog.locator('.dictionary-option[aria-pressed="true"]')).toHaveCount(3);
});

test('contact directory rule and saved draft summaries retain both departments', async ({ page }, info) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await reply(page, 'getMyAdminPermissions', { organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } });
  await reply(page, 'getContactDirectoryConfiguration', { ...dimensions, fields: [], rules: [{ ...rule, fieldIds: [] }] });
  await page.goto('/web/admin?subApp=hr');
  const row = page.locator('article').filter({ hasText: 'Rule' });
  await checkLabels(row);
  await button(row, directory.edit).click();
  const audience = page.locator('form .directory-section').first();
  await checkLabels(audience);
  await button(audience, directory.editAudience).click();
  await checkLabels(audience);
  await button(audience, directory.editGroup).click();
  const options = audience.locator('.directory-filter').nth(2);
  await options.locator('summary').click();
  await button(options, picker.choose).click();
  const dialog = page.getByRole('dialog').last();
  await expect(dialog.locator('.dictionary-option[aria-pressed="true"]')).toHaveCount(2);
  await button(dialog, picker.cancelSelection).click();
  await button(audience, directory.finishGroup).click();
  await checkLabels(audience);
  await page.screenshot({ path: info.outputPath('directory-groups.png'), animations: 'disabled' });
});

for (const contacts of [false, true]) {
  test((contacts ? 'directory' : 'calendar') + ' removes stale scope rows only on confirmation and saves only the chosen group', async ({ page }, info) => {
    const first = { ...scope, departmentIds: ['d1', 'd2'], workGroupIds: ['w1', 'w2', 'gone'] };
    const second = { ...scope, departmentIds: ['old'], workGroupIds: ['w2'] };
    const data = { ...rule, actions: ['assign'], fieldIds: [], audience: [first, second] };
    const config = { ...dimensions, fields: [], rules: [data], permissions: { manage: true, rules: true }, timezoneOffset: 480 };
    const writes = [];
    await mockApi(page, contacts ? { activeContextId: 'ctx-admin' } : {});
    if (contacts) {
      await reply(page, 'getMyAdminPermissions', { organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } });
    } else {
      await reply(page, 'getCalendarConfiguration', config);
      await reply(page, 'getCalendar', { items: [] });
    }
    await page.route('**/api/' + (contacts ? 'getContactDirectoryConfiguration' : 'getCalendarRules'), route =>
      route.fulfill({ json: { status: 'success', ...config } }));
    await page.route('**/api/' + (contacts ? 'saveContactDirectoryRule' : 'saveCalendarRule'), route => {
      const value = route.request().postDataJSON();
      writes.push(value);
      config.rules = [{ ...data, ...value }];
      return route.fulfill({ json: { status: 'success' } });
    });
    await page.goto(contacts ? '/web/admin?subApp=hr' : '/web/calendar');
    if (!contacts) await button(page, calendar.ruleManage).click();
    const editor = page.locator('form').filter({ has: page.locator(contacts ? '.directory-section' : '.calendar-condition-card') });
    const audience = contacts ? editor.locator('.directory-section').first() : editor.locator('.calendar-condition-stack').first();
    const open = async () => {
      const card = page.locator('article').filter({ hasText: 'Rule' }).first();
      await button(card, contacts ? directory.edit : calendar.editAudienceGroup).click();
      if (contacts) {
        await button(audience, directory.editAudience).click();
        await button(audience, directory.editGroup).first().click();
      }
    };
    await open();
    const filters = audience.locator(contacts ? '.directory-filter' : '.calendar-condition');
    const deps = filters.first(), groups = filters.nth(2);
    await deps.locator('summary').click();
    await groups.locator('summary').click();
    const dialog = page.getByRole('dialog').last();
    const show = () => button(groups, picker.choose).click();
    const selected = dialog.locator('.dictionary-option[aria-pressed="true"]');
    const stale = dialog.locator('.selection-chosen button').filter({ hasText: auth.unavailableReference });
    await show();
    await expect(stale).toHaveCount(1);
    await expect(button(dialog, controls.confirmSelection)).toBeDisabled();
    await expect(selected).toHaveCount(3);
    await page.screenshot({ path: info.outputPath('stale-groups.png'), animations: 'disabled' });
    await button(dialog, picker.cancelSelection).click();
    for (const accept of [false, true]) {
      await deps.locator('label.compact-choice').first().click();
      await expect(dialog).toContainText(auth.dimensionLabel(auth.fieldLabels.departmentId, 'Department A'));
      await expect(dialog).not.toContainText('Department B');
      if (!accept) await page.screenshot({ path: info.outputPath('group-conflict.png'), animations: 'disabled' });
      await button(dialog, accept ? relations.clearIncompatibleSelection : picker.cancelSelection).click();
      await show();
      await expect(dialog.locator('.selection-summary')).toContainText(controls.selectedItems(accept ? 2 : 3));
      await expect(stale).toHaveCount(1);
      await expect(button(dialog, controls.confirmSelection)).toBeDisabled();
      await expect(dialog.getByRole('combobox', {name: picker.department})).toHaveValue(accept ? 'd2' : '');
      if (!accept) await button(dialog, picker.cancelSelection).click();
    }
    await stale.click();
    await expect(stale).toHaveCount(0);
    await button(dialog, controls.confirmSelection).click();
    await expect(dialog).toContainText(auth.unavailableReference);
    await button(dialog, picker.confirm).click();
    await expect(groups.locator('summary .work-group-label')).toHaveCount(1);
    const groupB = dialog.locator('.dictionary-option').filter({ hasText: 'Planning' });
    for (const accept of [false, true]) {
      await show();
      await expect(groupB).toHaveAttribute('aria-pressed', 'true');
      await groupB.click();
      await button(dialog, controls.confirmSelection).click();
      await expect(dialog).toContainText(auth.dimensionLabel(picker.workGroup, contacts ? directory.any : calendar.unlimited));
      if (!accept) await page.screenshot({ path: info.outputPath('group-clear.png'), animations: 'disabled' });
      await button(dialog, accept ? picker.confirm : picker.cancelSelection).click();
      await expect(groups.locator('summary .work-group-label')).toHaveCount(accept ? 0 : 1);
    }
    await show();
    await groupB.click();
    await button(dialog, controls.confirmSelection).click();
    const remove = button(audience, contacts ? directory.removeAudience : calendar.delete);
    await remove.last().click();
    if (contacts) {
      await button(audience, directory.editGroup).click();
      await groups.locator('summary').click();
    }
    await expect(groups.locator('summary .work-group-label')).toHaveCount(1);
    await groups.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('cleared-groups.png'), animations: 'disabled' });
    await button(editor, contacts ? directory.save : calendar.save).click();
    await expect(editor).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0].audience).toEqual([{ ...scope, departmentIds: ['d2'], workGroupIds: ['w2'] }]);
    await open();
    await groups.locator('summary').click();
    await show();
    await expect(groupB).toHaveAttribute('aria-pressed', 'true');
    await checkDepartmentB(dialog);
    await button(dialog, picker.expandSelected).click();
    await expect(dialog.locator('.selection-chosen strong')).toHaveText('Planning');
    await expect(dialog.locator('.selection-chosen .selection-group')).toHaveText('Department B');
    await expect(selected).toHaveCount(1);
  });
}

for (const path of ['calendar', 'directory', 'venue_activity', 'venue_booking']) {
  test(path + ' confirms relative department and work group changes and keeps the other source intact', async ({ page }, info) => {
    const contacts = path === 'directory', source = path.startsWith('venue_');
    const copy = contacts ? directory : calendar;
    const target = { ...scope, departmentIds: ['d1', 'd2'] };
    const other = { ...scope, departmentIds: ['d1'], workGroupIds: ['w1'] };
    const current = { ...rule, targets: [target, other], fieldIds: [], actions: ['assign'] };
    const config = { ...dimensions, rules: [current], fields: [], canEdit: true, version: 1, targets: current.targets,
      timezoneOffset: 480, permissions: { manage: true, rules: true } };
    const writes = [];
    await mockApi(page, contacts ? { activeContextId: 'ctx-admin' } : {});
    if (contacts) {
      await reply(page, 'getMyAdminPermissions', { organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } });
    } else {
      await reply(page, 'getCalendarConfiguration', config);
      await reply(page, 'getCalendar', { items: [] });
    }
    await page.route('**/api/' + (contacts ? 'getContactDirectoryConfiguration' : source ? 'getCalendarParticipants' : 'getCalendarRules'),
      route => route.fulfill({ json: { status: 'success', ...config } }));
    await page.route('**/api/' + (contacts ? 'saveContactDirectoryRule' : source ? 'saveCalendarParticipants' : 'saveCalendarRule'), route => {
      const value = route.request().postDataJSON();
      writes.push(value);
      config.targets = value.targets;
      config.rules = [{ ...current, ...value }];
      return route.fulfill({ json: { status: 'success' } });
    });
    const editor = page.locator('form').filter({ has: page.locator(contacts ? '.directory-section' : '.calendar-condition-card') });
    const targets = contacts ? editor.locator('.directory-section').nth(1) : editor.locator('.calendar-condition-stack').last();
    const open = async () => {
      await page.goto(contacts ? '/web/admin?subApp=hr' : source ? '/web/calendar/edit?sourceKind=' + path + '&sourceId=record' : '/web/calendar');
      if (source) {
        await button(targets, calendar.editParticipantSource).first().click();
      } else {
        if (!contacts) await button(page, calendar.ruleManage).click();
        const card = page.locator('article').filter({ hasText: 'Rule' }).first();
        await button(card, contacts ? directory.edit : calendar.editAudienceGroup).click();
        if (contacts) {
          await button(targets, directory.editTargets).click();
          await button(targets, directory.editGroup).first().click();
        }
      }
    };
    await open();
    const filters = targets.locator(contacts ? '.directory-filter' : '.calendar-condition');
    const dialog = page.getByRole('dialog').last();
    for (const [filter, name, same] of [[filters.nth(2), copy.workGroup, copy.sameWorkGroup], [filters.first(), copy.department, copy.sameDepartment]]) {
      await filter.locator('summary').click();
      const toggle = filter.getByRole('checkbox', { name: same, exact: true });
      const selected = name === copy.workGroup ? filter.locator('summary .work-group-label') : filter.locator('label.compact-choice input:checked');
      await expect(selected).toHaveCount(2);
      for (const enable of [true, false]) {
        for (const accept of [false, true]) {
          await toggle.click();
          await expect(dialog).toContainText(auth.dimensionLabel(name, same));
          if (enable) {
            for (const label of ['Department A', 'Department B']) await expect(dialog).toContainText(label);
          } else {
            await expect(dialog).toContainText(auth.dimensionLabel(name, contacts ? directory.any : calendar.unlimited));
          }
          if (!accept) await page.screenshot({ path: info.outputPath(path + '-' + (name === copy.department ? 'dept' : 'group') + (enable ? '-replace.png' : '-clear.png')), animations: 'disabled' });
          await button(dialog, accept ? picker.confirm : picker.cancelSelection).click();
          await expect(toggle).toBeChecked({ checked: accept ? enable : !enable });
          await expect(selected).toHaveCount(enable && !accept ? 2 : 0);
          expect(writes).toHaveLength(0);
        }
      }
      await toggle.click();
      await expect(toggle).toBeChecked();
      await expect(dialog).toHaveCount(0);
    }
    await button(editor, copy.save).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].targets).toEqual([{ ...target, departmentIds: [], workGroupIds: [], sameDepartment: true, sameWorkGroup: true }, other]);
    if (source) expect(writes[0]).toMatchObject({ sourceKind: path, sourceId: 'record' });
    await open();
    await filters.nth(2).locator('summary').click();
    await expect(filters.nth(2).getByRole('checkbox', { name: copy.sameWorkGroup, exact: true })).toBeChecked();
  });
}

for (const contacts of [false, true]) {
  const app = contacts ? 'directory' : 'calendar';
  test(app + ' keeps nature and identity when a scope change is cancelled and picks a group within the chosen department', async ({ page }, info) => {
    const first = { ...scope, departmentIds: ['d2'], identityCategoryIds: ['member'], workGroupIds: ['w2'] };
    const config = {
      ...dimensions, timezoneOffset: 480, permissions: { manage: true, rules: true }, fields: [],
      natures: [...dimensions.natures, { id: 'student', name: 'Student' }],
      identities: [{ id: 'member', name: 'Member', natureIds: ['staff'] }],
      workGroups: [...dimensions.workGroups, ...Array.from({ length: 35 }, (_, i) => ({
        id: 'd2-g' + i, name: 'Department B · Team ' + (i + 1), departmentId: 'd2'
      }))],
      rules: [{ ...rule, audience: [first], actions: ['assign'], fieldIds: [] }]
    };
    await mockApi(page, contacts ? { activeContextId: 'ctx-admin' } : {});
    if (contacts) {
      await reply(page, 'getMyAdminPermissions', { organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } });
      await reply(page, 'getContactDirectoryConfiguration', config);
    } else {
      await reply(page, 'getCalendarConfiguration', config);
      await reply(page, 'getCalendar', { items: [] });
      await reply(page, 'getCalendarRules', config);
    }
    await page.goto(contacts ? '/web/admin?subApp=hr' : '/web/calendar');
    if (!contacts) await button(page, calendar.ruleManage).click();
    await button(page.locator('article').filter({ hasText: 'Rule' }).first(), contacts ? directory.edit : calendar.editAudienceGroup).click();
    const audience = page.locator(contacts ? 'form .directory-section' : 'form .calendar-condition-stack').first();
    if (contacts) {
      await button(audience, directory.editAudience).click();
      await button(audience, directory.editGroup).first().click();
    }
    const fields = audience.locator(contacts ? '.directory-filter' : '.calendar-condition');
    const groups = fields.nth(2);
    await groups.locator('summary').click();
    await groups.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('editor.png'), animations: 'disabled' });
    const geometry = await fields.evaluateAll(items => items.map(item => {
      const rect = item.getBoundingClientRect();
      const parent = item.parentElement;
      const style = getComputedStyle(parent);
      const width = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { fills: Math.abs(rect.width - width) < 2, overflow: item.scrollWidth > item.clientWidth + 1 };
    }));
    expect(geometry).toEqual(Array(3).fill({ fills: true, overflow: false }));
    const staff = audience.getByRole('checkbox', { name: 'Staff', exact: true });
    if (contacts) await audience.getByRole('checkbox', { name: 'Student', exact: true }).click();
    await staff.click();
    const dialog = page.getByRole('dialog').last();
    await expect(dialog).toContainText('Member');
    await button(dialog, picker.cancelSelection).click();
    await expect(staff).toBeChecked();
    await fields.nth(1).locator('summary').click();
    await expect(fields.nth(1).getByRole('checkbox', { name: 'Member' })).toBeChecked();
    await expect(groups.locator('label.compact-choice')).toHaveCount(0);
    await button(groups, picker.choose).click();
    const cards = dialog.locator('.dictionary-option');
    await expect(cards).toHaveCount(37);
    await checkDepartmentB(dialog);
    await expect(cards.filter({ hasText: 'Department A' })).toHaveCount(0);
    await dialog.screenshot({ path: info.outputPath('single-department.png'), scale: 'css' });
    await dialog.getByRole('combobox', { name: picker.department }).selectOption('');
    await expect(cards).toHaveCount(37);
    await expect(cards.locator('.chip-blue')).toHaveText(Array(37).fill('Department B'));
    await expect(cards.locator('strong').first()).toHaveText('Planning');
    await expect(cards.first()).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('textbox').fill('Department B · Team 35');
    await expect(cards).toHaveCount(1);
    await expect(cards.locator('.list-row-title')).toHaveText('Team 35');
    await cards.click();
    await page.screenshot({ path: info.outputPath('picked.png'), animations: 'disabled' });
    await button(dialog, picker.cancelSelection).click();
    await button(groups, picker.choose).click();
    await expect(dialog.getByRole('textbox')).toHaveValue('');
    await checkDepartmentB(dialog);
    await expect(dialog.locator('.dictionary-option[aria-pressed="true"]')).toContainText('Planning');
    await cards.last().click();
    await button(dialog, controls.confirmSelection).click();
    await expect(groups.locator('summary .work-group-label strong')).toHaveText(['Planning', 'Team 35']);
    await expect(groups.locator('summary .work-group-label .chip')).toHaveText(['Department B', 'Department B']);
  });
}

test('directory distinguishes moved groups from read-only, unknown and relative scopes', async ({ page }, info) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await reply(page, 'getMyAdminPermissions', { organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } });
  const moved = { ...scope, departmentIds: ['d1'] };
  const subject = { ...rule, fieldIds: [], name: 'Editable', audience: [moved] };
  const department = auth.dimensionLabel(auth.fieldLabels.departmentId, 'Department B');
  const mismatch = scoring.participantScope.groupMismatch;
  const other = { ...subject, id: 'free', name: 'Unrestricted', audience: [scope,
    { ...moved, workGroupIds: ['missing','orphan'] }, { ...moved, departmentIds: ['d1','d2'] }],
    targets: [{ ...moved, sameDepartment: true }, { ...moved, sameWorkGroup: true }] };
  await reply(page, 'getContactDirectoryConfiguration', {
    ...dimensions, fields: [], workGroups: [...dimensions.workGroups, { id: 'orphan', name: 'Orphan', departmentId: 'gone', departmentName: 'Old' }],
    rules: [subject, { ...subject, id: 'fixed', name: 'Static', canUpdate: false, audience: [{ ...moved, workGroupIds: ['w1','w2','w3'] }] }, other]
  });
  await page.goto('/web/admin?subApp=hr');
  const row = name => page.locator('article').filter({ hasText: name });
  const editable = row('Editable'), fixed = row('Static');
  await expect(editable).toBeVisible();
  await editable.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('directory-status.png'), animations: 'disabled' });
  await expect(editable.getByText(mismatch, { exact: true })).toHaveCount(1);
  await expect(editable.locator('.work-group-label .chip-orange')).toHaveText('Department B');
  await expect(fixed.locator('details')).not.toHaveAttribute('open');
  await expect(fixed.locator('.chip-orange:visible')).toHaveText(department);
  await fixed.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('directory-status-readonly.png'), animations: 'disabled' });
  await fixed.locator('summary').click();
  await expect(fixed.locator('.work-group-label .chip-orange')).toHaveText([department, department]);
  await expect(fixed.locator('.work-group-label .chip-orange').first()).toBeVisible();
  await expect(fixed).not.toContainText(mismatch);
  await expect(row('Unrestricted')).not.toContainText(mismatch);
  await expect(row('Unrestricted').locator('.work-group-label .chip-orange')).toHaveCount(0);
  await button(editable, directory.edit).click();
  const audience = page.locator('form .directory-section').first();
  await expect(audience).toContainText(mismatch);
  await button(audience, directory.editAudience).click();
  await expect(audience).toContainText(mismatch);
  await button(audience, directory.editGroup).click();
  const group = audience.locator('.directory-filter').nth(2);
  await expect(group.locator('summary')).toContainText(mismatch);
  await group.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('directory-status-editor.png'), animations: 'disabled' });
  expect(await group.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const dept = audience.locator('.directory-filter').first();
  await dept.locator('summary').click();
  await dept.locator('label.compact-choice').last().click();
  await expect(group.locator('summary')).not.toContainText(mismatch);
  await checkLabels(group.locator('summary'));
});

test('calendar scope warns once for a moved group even when the list is folded', async ({ page }) => {
  await mockApi(page);
  const source = { ...scope, departmentIds: ['d1'], workGroupIds: ['w1','w2','w3'] };
  await reply(page, 'getCalendarParticipants', { ...dimensions, canEdit: true, version: 1, targets: [source] });
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  const card = page.locator('.calendar-condition-card');
  const alert = card.getByText(scoring.participantScope.groupMismatch, { exact: true });
  await expect(alert).toBeVisible();
  await expect(card.locator('details')).not.toHaveAttribute('open');
  await button(card, calendar.editParticipantSource).click();
  await expect(alert).toBeVisible();
  const header = card.locator('.calendar-condition').nth(2).locator('summary');
  await expect(header).toContainText(controls.selectedItems(3));
  await expect(header).toContainText(scoring.participantScope.groupMismatch);
  expect(await header.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
});

test('a read-only folded group keeps a long current department inside the rule card', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await reply(page, 'getMyAdminPermissions', { organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } });
  const owner = 'DepartmentB'.repeat(9);
  const moved = { ...scope, departmentIds: ['d1'], workGroupIds: ['w1','w2','w3'] };
  await reply(page, 'getContactDirectoryConfiguration', {
    ...dimensions, fields: [], departments: [dimensions.departments[0], { id: 'd2', name: owner }],
    rules: [{ ...rule, fieldIds: [], canUpdate: false, audience: [moved] }]
  });
  await page.goto('/web/admin?subApp=hr');
  const card = page.locator('article').filter({ hasText: 'Rule' }).first();
  await expect(card.locator('.chip-orange:visible')).toHaveText(auth.dimensionLabel(auth.fieldLabels.departmentId, owner));
  expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test('editing a participant source keeps a single group list with the current owner', async ({ page }, info) => {
  await mockApi(page);
  const source = { ...scope, departmentIds: ['d1'] };
  await reply(page, 'getCalendarParticipants', { ...dimensions, canEdit: true, version: 1, targets: [source] });
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  const card = page.locator('.calendar-condition-card');
  await button(card, calendar.editParticipantSource).click();
  const header = card.locator('.calendar-condition').nth(2).locator('summary');
  await expect(header).toBeVisible();
  await header.scrollIntoViewIfNeeded();
  await card.screenshot({ path: info.outputPath('single-summary.png'), animations: 'disabled' });
  await expect(header.locator('.chip-orange')).toHaveText('Department B');
  await expect(card.getByText(scoring.participantScope.groupMismatch, { exact: true })).toHaveCount(1);
  await expect(card.locator('.work-group-label:visible')).toHaveCount(2);
});

test('read-only expanded directory removes the collapsed badge and does not trust an old owner', async ({ page }, info) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await reply(page, 'getMyAdminPermissions', { organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } });
  const source = { ...scope, departmentIds: ['d1'], workGroupIds: ['w1', 'w2', 'w3', 'lost'] };
  const unknown = auth.dimensionLabel(auth.fieldLabels.departmentId, auth.permissionUnavailable);
  const owner = auth.dimensionLabel(auth.fieldLabels.departmentId, 'Department B');
  await reply(page, 'getContactDirectoryConfiguration', {
    ...dimensions, fields: [], workGroups: [...dimensions.workGroups, { id: 'lost', name: 'Office', departmentId: 'gone', departmentName: 'Stale owner' }],
    rules: [{ ...rule, canUpdate: false, audience: [source], fieldIds: [] }]
  });
  await page.goto('/web/admin?subApp=hr');
  const card = page.locator('article').filter({ hasText: 'Rule' }).first();
  await expect(card.locator('.chip-orange:visible')).toHaveText(owner);
  await card.locator('summary').click();
  await card.screenshot({ path: info.outputPath('actual-owners.png'), animations: 'disabled' });
  await expect(card).not.toContainText(scoring.participantScope.groupMismatch);
  await expect.soft(card.locator('.chip-orange:visible')).toHaveText([owner, owner]);
  await expect.soft(card).not.toContainText('Stale owner');
  await expect(card.locator('.work-group-label').last()).toContainText(unknown);
  await card.locator('summary').click();
  await expect(card.locator('.chip-orange:visible')).toHaveText(owner);
});

test('expanded compact scopes distinguish unknown and moved groups from the selected department', async ({ page }, info) => {
  await mockApi(page);
  const source = { ...scope, departmentIds: ['d1'], workGroupIds: ['w1','w2','w3','lost'] };
  const unknown = auth.dimensionLabel(auth.fieldLabels.departmentId, auth.permissionUnavailable);
  const owner = 'Office'.repeat(14);
  await reply(page, 'getCalendarParticipants', {
    ...dimensions, departments:[dimensions.departments[0], { id:'d2', name:owner }],
    workGroups: [...dimensions.workGroups, { id:'lost', name:'Office', departmentId:'gone', departmentName:'Stale owner' }],
    canEdit:true, version:1, targets:[source]
  });
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  const card = page.locator('.calendar-condition-card');
  await button(card, calendar.editParticipantSource).click();
  const group = card.locator('.calendar-condition').nth(2);
  const header = group.locator('summary');
  await expect(header).toContainText(controls.selectedItems(4));
  await header.click();
  await group.screenshot({ path: info.outputPath('compact-owners.png'), animations: 'disabled' });
  await expect(card.getByText(scoring.participantScope.groupMismatch,{ exact:true })).toHaveCount(1);
  await expect.soft(group.locator('.work-group-label .chip-orange:visible')).toHaveText([owner, owner]);
  await expect.soft(group.locator('.work-group-label:visible').last()).toContainText(unknown);
  await expect.soft(card).not.toContainText('Stale owner');
  expect(await group.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
});

test('mixed work group cards fill each row in the original order before and after filtering', async ({ page }, info) => {
  await mockApi(page);
  const short = Array.from({ length: 13 }, (_, i) => 'Group ' + (i + 1));
  const names = ['Team A', 'Team A with a name that needs the full row', ...short.slice(0, 3),
    'Another team with a very long unbroken name', ...short.slice(3)];
  const source = { ...scope, departmentIds: ['d2'], workGroupIds: [] };
  await reply(page, 'getCalendarParticipants', {
    ...dimensions, canEdit: true, version: 1, targets: [source],
    workGroups: names.map((name, index) => ({ id: 'group' + index, name, departmentId: 'd2' }))
  });
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  const card = page.locator('.calendar-condition-card');
  await button(card, calendar.editParticipantSource).click();
  const group = card.locator('.calendar-condition').nth(2);
  await group.locator('summary').click();
  await button(group, picker.choose).click();
  const dialog = page.getByRole('dialog').last();
  const rows = dialog.locator('.dictionary-option');
  const packed = nodes => {
    const grid = nodes[0].parentElement.getBoundingClientRect();
    const boxes = nodes.map(node => node.getBoundingClientRect());
    return boxes.every((box, index) => {
      const before = boxes[index - 1], after = boxes[index + 1];
      const start = before && before.top === box.top ? box.left > before.right : Math.abs(box.left - grid.left) < 1;
      const end = after && after.top === box.top || Math.abs(grid.right - box.right) < 1;
      return start && end && (!before || box.top >= before.top) && nodes[index].scrollWidth <= nodes[index].clientWidth + 1;
    });
  };
  await expect(rows.locator('.list-row-title')).toHaveText(names);
  expect.soft(await rows.evaluateAll(packed)).toBe(true);
  await rows.last().click();
  await dialog.getByRole('textbox').fill('Group');
  await expect(rows.locator('.list-row-title')).toHaveText(short);
  expect(await rows.evaluateAll(packed)).toBe(true);
  const columns = await rows.evaluateAll(nodes => nodes.filter(node => node.offsetTop === nodes[0].offsetTop).length);
  const width = page.viewportSize().width;
  expect(columns).toBe(width < 520 ? 2 : width < 900 ? 3 : 4);
  await dialog.getByRole('textbox').fill('Team A');
  await expect(rows).toHaveCount(2);
  await dialog.screenshot({ path: info.outputPath('mixed-groups.png'), animations: 'disabled', scale: 'css' });
  expect.soft(await rows.evaluateAll(packed)).toBe(true);
  await rows.first().click();
  await dialog.getByRole('textbox').clear();
  await expect(rows.locator('.list-row-title')).toHaveText(names);
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.last()).toHaveAttribute('aria-pressed', 'true');
});

test('short directory pickers keep the changed filter and first match in view', async ({ page }, info) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  const departments = [{ id:'a', name:'East' }, { id:'b', name:'CommunicationsDepartment' }];
  const workGroups = departments.flatMap(({ id }) => Array.from({ length:18 }, (_, i) => ({
    id:id+i, departmentId:id, name:i ? 'Team '+i : 'Planning'
  })));
  const people = workGroups.map(row => ({ personId:row.id, name:'Member '+row.id, assignments:[{
    id:row.id, departmentId:row.departmentId, departmentName:departments.find(d=>d.id===row.departmentId).name,
    workGroupId:row.id, workGroupName:row.name, identityCategoryName:'Lead', assignmentNatureName:'Staff'
  }] }));
  await reply(page, 'getMyAdminPermissions', { organizationId:'org-1', adminLevel:'admin', permissions:{ 'hr.directory.manage':true } });
  await reply(page, 'getContactDirectoryConfiguration', { ...dimensions, departments, workGroups, people, fields:[], rules:[] });
  await page.setViewportSize({ width:568, height:320 });
  await page.goto('/web/admin?subApp=hr');
  await button(page,directory.add).click();
  const dialog=page.getByRole('dialog');
  const search=dialog.getByRole('textbox');
  const department=dialog.getByLabel(picker.department, { exact:true });
  const cards=dialog.locator('.selection-option-card');
  const visible = node => {
    const body = node.closest('.dialog-body').getBoundingClientRect(), box = node.getBoundingClientRect();
    return box.top >= body.top - 1 && box.bottom <= body.bottom + 1;
  };
  await button(page,directory.chooseAudience).click();
  await search.fill('Member');
  await department.selectOption('East');
  await dialog.locator('.dialog-body').evaluate(node=>node.scrollTop=node.scrollHeight);
  await cards.last().click();
  await department.selectOption(departments[1].name);
  await expect(search).toHaveValue('Member');
  await expect(cards.first()).toContainText('Member b0');
  await page.screenshot({path:info.outputPath('hr-switch.png'),animations:'disabled'});
  expect(await department.evaluate(visible)).toBe(true);
  expect(await cards.first().locator('strong').evaluate(visible)).toBe(true);
  await button(dialog,picker.cancelSelection).click();
  await page.getByLabel(directory.audience,{exact:true}).selectOption('scope');
  const groups=page.locator('.directory-filter').nth(2);
  await groups.locator('summary').click();
  await button(groups,picker.choose).click();
  await search.fill('Planning');
  await expect(cards).toHaveCount(2);
  await page.screenshot({path:info.outputPath('hr-search.png'),animations:'disabled'});
  expect(await search.evaluate(visible)).toBe(true);
  expect(await cards.first().evaluate(visible)).toBe(true);
  await button(dialog,picker.cancelSelection).click();
});
