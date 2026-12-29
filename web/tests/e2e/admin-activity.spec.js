import { expect, test } from '@playwright/test';
import { expectCompactAction, expectSolidAction } from './actionSurface.js';
import { mockApi } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import messages from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/activityBehavior.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';
import authorizationCopy from '../../src/locales/zh-CN/shared/authorization.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import responseMessages from '../../src/locales/zh-CN/shared/responseMessages.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';

async function setup(page) {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: {
    status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'scoring.activities': true, 'scoring.activities.delete': true, 'scoring.templates': true }
  } }));
}

test('activity guidance separates visibility from scoring rights and follows conditional settings', async ({ page }, testInfo) => {
  await setup(page);
  await page.route('**/api/listScoreActivities', route => route.fulfill({ json: { status: 'success', list: [] } }));
  await page.route('**/api/getScoreActivityCandidates', route => route.fulfill({ json: { status: 'success', assignments: [], dictionaries: {} } }));
  await page.goto('/web/admin?subApp=scoring');
  const modeLabel = page.getByText(ui.copy_dbeac75f6f, { exact: true }).and(page.locator('.field-label'));
  await expect(modeLabel).toBeVisible();
  await expect(modeLabel.locator('..').locator('.scoring-guidance')).toHaveCount(0);
  await expect(modeLabel.locator('..').locator('.chip')).toHaveCount(0);
  await expect(modeLabel.locator('..')).toContainText(ui.copy_9fc4793280);
  const guidance = page.getByText(extension.visibilityHelp, { exact: true });
  await expect(guidance).toBeVisible();
  await expect(page.locator('.scoring-guidance')).toHaveText([extension.visibilityHelp]);
  await page.getByRole('combobox', { name: extension.visibility, exact: true }).selectOption('specified');
  await expect(page.locator('.scoring-guidance--warning')).toHaveText(extension.visibilityGroups.nobodyHelp);
  const groupHelp = page.getByText(extension.visibilityGroups.groupHelp, { exact: true });
  await expect(groupHelp).toHaveCount(0);
  await page.getByRole('button', { name: extension.visibilityGroups.add, exact: true }).click();
  await expect(groupHelp).toBeVisible();
  await page.getByRole('combobox', { name: extension.visibility, exact: true }).selectOption('all');
  await expect(page.locator('.scoring-guidance--warning')).toHaveCount(0);
  await expect(page.getByRole('switch', { name: extension.location.enabled })).toHaveCount(0);
  await expect(page.getByText(extension.location.centerHelp)).toHaveCount(0);
  for (const help of await page.locator('.scoring-guidance').all()) {
    const layout = await help.evaluate(element => {
      const style = getComputedStyle(element);
      return { border: parseFloat(style.borderLeftWidth), background: style.backgroundColor, overflow: element.scrollWidth > element.clientWidth };
    });
    expect(layout.border).toBe(0);
    expect(layout.background).toBe('rgba(0, 0, 0, 0)');
    expect(layout.overflow).toBe(false);
  }
  await guidance.scrollIntoViewIfNeeded();
  await page.screenshot({ path: '../tmp/scoring-guidance-' + testInfo.project.name + '.png', fullPage: true });
  await page.getByRole('combobox', { name: extension.targetKind, exact: true }).selectOption('object');
  await expect(modeLabel).toHaveCount(0);
  await expect(page.locator('.scoring-guidance').filter({ hasText: extension.objectDraftHelp })).toBeVisible();
});

test('activity editing reveals the form before a slow visibility summary finishes',async({page})=>{
 await setup(page);
 const list=Array.from({length:20},(_,index)=>({id:'a'+index,name:'Activity '+index,visibility:{mode:'specified',assignmentIds:['assignment-1']}}));
 await page.route('**/api/listScoreActivities',route=>route.fulfill({json:{status:'success',list}}));
 let release;await page.route('**/api/getScoreActivityCandidates',async route=>{await new Promise(resolve=>{release=resolve;});await route.fulfill({json:{status:'success',assignments:[]}});});
 await page.goto('/web/admin?subApp=scoring');
 await page.locator('.activity-row').filter({hasText:'Activity 19'}).getByRole('button',{name:extension.activityActions.edit,exact:true}).click();
 try {const name=page.getByLabel(ui.copy_a782814703,{exact:true});await expect(name).toHaveValue('Activity 19');await expect(name).toBeInViewport({ratio:1});await expect.poll(()=>typeof release).toBe('function');}finally{if(release)release();}
});

test('an assigned work role uses explicit activity actions without borrowing administrator permissions', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-assignment' });
  let legacyReads = 0;
  let saved = null;
  await page.route('**/api/getMyAdminPermissions', route => { legacyReads++; return route.fulfill({ status: 403, json: { status: 'forbidden' } }); });
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', revision: 1, organizationId: 'org-1', contextId: 'ctx-assignment', role: 'user',
    capabilities: ['scoring.activities.read', 'scoring.activities.create', 'venue.bookings.read'],
    grantedCapabilities: ['scoring.activities.read', 'scoring.activities.create']
  } }));
  await page.route('**/api/listScoreActivities', route => route.fulfill({ json: { status: 'success', list: saved ? [saved] : [] } }));
  await page.route('**/api/saveScoreActivity', route => {
    saved = { ...route.request().postDataJSON(), id: 'created' };
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/admin?subApp=scoring');
  await expect(page.getByLabel(ui.copy_a782814703)).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.getByLabel(ui.copy_a782814703).fill('Assigned activity');
  await page.getByRole('button', { name: ui.copy_189d8358eb, exact: true }).click();
  await expect(page.locator('.activity-row')).toContainText('Assigned activity');
  await expect(page.locator('.activity-row button')).toHaveCount(0);
  expect(legacyReads).toBe(0);
});

test('a response from another work role cannot expose management controls', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-assignment' });
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', revision: 1, organizationId: 'org-1', contextId: 'ctx-admin', role: 'admin',
    capabilities: ['scoring.activities.create'], grantedCapabilities: ['scoring.activities.create']
  } }));
  await page.goto('/web/admin?subApp=scoring');
  await expect(page.getByText(copy.errors.permissionDenied, { exact: true })).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(0);
});

test('ordinary scoring work role manages activities in the same application tab and keeps one hero', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-assignment' });
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', revision: 1, organizationId: 'org-1', contextId: 'ctx-assignment', role: 'user',
    capabilities: ['scoring.activities.read', 'scoring.activities.create'], grantedCapabilities: ['scoring.activities.read', 'scoring.activities.create']
  } }));
  let list = [];
  await page.route('**/api/listScoreActivities', route => route.fulfill({ json: { status: 'success', list } }));
  await page.route('**/api/saveScoreActivity', route => {
    list = [{ ...route.request().postDataJSON(), id: 'embedded-activity' }];
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: authorizationCopy.businessManagement, exact: true }).click();
  await expect(page).toHaveURL(/\/web\/scoring\/tasks$/);
  await expect(page.locator('.workspace-hero')).toHaveCount(1);
  await expect(page.locator('.workspace-hero-admin')).toHaveCount(0);
  await page.getByLabel(ui.copy_a782814703).fill('Embedded activity');
  await page.getByRole('button', { name: ui.copy_189d8358eb, exact: true }).click();
  await expect(page.locator('.activity-row')).toContainText('Embedded activity');
  await expect(page.locator('.activity-row button')).toHaveCount(0);
  await expect(page).toHaveURL(/\/web\/scoring\/tasks$/);
  await page.locator('.workspace-context-card').click();
  await expect(page).not.toHaveURL(/\/web\/scoring\/tasks$/);
  await page.goBack();
  await expect(page.getByRole('tab', { name: authorizationCopy.businessManagement, exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.activity-row')).toContainText('Embedded activity');
});

test('activity saves native parameters, rereads results and keeps an unfinished draft across tabs', async ({ page }) => {
  await setup(page);
  let list = [];
  let writes = 0;
  await page.route('**/api/listScoreActivities', route => route.fulfill({ json: { status: 'success', list } }));
  await page.route('**/api/saveScoreActivity', route => {
    const body = route.request().postDataJSON();
    writes++;
    expect(body).toMatchObject({ id: '', name: 'Activity', description: 'Description', startDate: '2026-10-09', endDate: '2026-10-10' });
    expect(body).not.toHaveProperty('participantGranularity');
    expect(body).not.toHaveProperty('isPaused');
    if (writes === 1) return route.fulfill({ json: { status: 'duplicate', code: 'scoring_activity_duplicate', message: 'Rejected activity' } });
    list = [{ ...body, id: 'a1', isCurrent: false, isPaused: false }];
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/admin?subApp=scoring');
  const styles = await page.locator('form input:not([type="date"]), form textarea').evaluateAll(elements => elements.map(element => {
    const css = getComputedStyle(element); return { font: css.fontFamily, radius: css.borderRadius, background: css.backgroundImage };
  }));
  expect(styles[0]).toEqual(styles[1]);
  await page.getByLabel(ui.copy_a782814703).fill('Activity');
  await page.getByLabel(ui.copy_cbdd390194).fill('Description');
  await page.getByLabel(ui.copy_296051824f).fill('2026-10-09');
  await page.getByLabel(ui.copy_932ce40cfb).fill('2026-10-10');
  await page.getByRole('tab', { name: ui.copy_5a49161fd7 }).click();
  await page.getByRole('tab', { name: ui.copy_5aa4cb13ec }).click();
  await expect(page.getByLabel(ui.copy_a782814703)).toHaveValue('Activity');
  await page.getByRole('button', { name: ui.copy_189d8358eb }).click();
  await expect(page.getByText(responseMessages.scoring_activity_duplicate)).toBeVisible();
  await expect(page.getByText('Rejected activity')).toHaveCount(0);
  await expect(page.getByLabel(ui.copy_a782814703)).toHaveValue('Activity');
  await page.getByRole('button', { name: ui.copy_189d8358eb }).click();
  await expect(page.locator('.activity-row')).toContainText('Activity');
  await expect(page.locator('.activity-date-facts dt')).toHaveText([ui.copy_296051824f, ui.copy_932ce40cfb]);
  await expect(page.locator('.activity-date-facts dd')).toHaveText(['2026.10.09', '2026.10.10']);
  const activityHierarchy = await page.locator('.activity-row .list-row-main').evaluate(node => ({
    name: node.firstElementChild.textContent,
    description: node.firstElementChild.nextElementSibling.textContent
  }));
  expect(activityHierarchy).toEqual({ name: 'Activity', description: 'Description' });
  await expect(page.getByLabel(ui.copy_a782814703)).toHaveValue('');
  expect(writes).toBe(2);
  await page.locator('.activity-row').getByRole('button', { name: extension.activityActions.edit }).click();
  await expect(page.getByLabel(ui.copy_a782814703)).toHaveValue('Activity');
  await expect(page.getByLabel(ui.copy_296051824f)).toHaveValue('2026-10-09');
});

test('current activity and deletion require confirmation while pause and restore reread authoritative state', async ({ page }, testInfo) => {
  await setup(page);
  let row = { id: 'a1', name: 'Existing activity', isCurrent: false, isPaused: false };
  let deleted = false;
  const calls = [];
  await page.route('**/api/listScoreActivities', route => route.fulfill({ json: { status: 'success', list: deleted ? [] : [row] } }));
  await page.route('**/api/setCurrentScoreActivity', route => {
    calls.push('current'); expect(route.request().postDataJSON().id).toBe('a1'); row.isCurrent = true;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.route('**/api/toggleActivityPause', route => {
    calls.push('pause'); expect(route.request().postDataJSON().id).toBe('a1'); row.isPaused = !row.isPaused;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.route('**/api/deleteScoreActivity', route => {
    calls.push('delete');
    if (calls.filter(name => name === 'delete').length === 1) return route.fulfill({ json: { status: 'conflict', code: 'scoring_activity_referenced', message: 'Historical records prevent deletion' } });
    deleted = true; return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/admin?subApp=scoring');
  const card = page.locator('.activity-row');
  for (const name of ['current', 'edit', 'pause', 'delete']) {
    await expectCompactAction(card.getByRole('button', { name: extension.activityActions[name], exact: true }), name === 'delete');
  }
  await card.screenshot({ path: testInfo.outputPath('compact-activity-actions.png'), animations: 'disabled' });
  await card.getByRole('button', { name: extension.activityActions.current }).click();
  await expect(page.getByRole('dialog')).toContainText('Existing activity');
  await page.getByRole('dialog').getByRole('button', { name: copy.common.cancel, exact: true }).click();
  expect(calls).toEqual([]);
  await card.getByRole('button', { name: extension.activityActions.current }).click();
  await page.getByRole('dialog').getByRole('button', { name: copy.common.confirm, exact: true }).click();
  await expect(card).toContainText(ui.copy_22123f353c);
  await card.getByRole('button', { name: extension.activityActions.pause }).click();
  await expect(card).toContainText(ui.copy_82a3e85f96);
  await card.getByRole('button', { name: extension.activityActions.resume }).click();
  await expect(card.getByText(ui.copy_82a3e85f96)).toHaveCount(0);
  await card.getByRole('button', { name: extension.activityActions.delete }).click();
  await expect(page.getByRole('dialog')).toContainText(messages.copy_1d38f8a471);
  const confirm = page.getByRole('dialog').getByRole('button', { name: copy.common.confirm, exact: true });
  await expectSolidAction(confirm);
  await expect(confirm).toHaveCSS('background-color', 'rgb(239, 68, 68)');
  await page.getByRole('dialog').getByRole('button', { name: copy.common.confirm, exact: true }).click();
  await expect(page.getByText(responseMessages.scoring_activity_referenced)).toBeVisible();
  await expect(page.getByText('Historical records prevent deletion')).toHaveCount(0);
  await expect(card).toContainText('Existing activity');
  expect(calls).toEqual(['current', 'pause', 'pause', 'delete']);
  await card.getByRole('button', { name: extension.activityActions.delete }).click();
  await page.getByRole('dialog').getByRole('button', { name: copy.common.confirm, exact: true }).click();
  await expect(card).toHaveCount(0);
});

test('successful activity save followed by failed reread cannot create a duplicate after tab switching', async ({ page }) => {
  await setup(page);
  let saved = false;
  let recover = false;
  let writes = 0;
  await page.route('**/api/listScoreActivities', route => route.fulfill({ json: saved && !recover
    ? { status: 'unavailable', message: 'Read unavailable' }
    : { status: 'success', list: saved ? [{ id: 'a1', name: 'Saved activity' }] : [] } }));
  await page.route('**/api/saveScoreActivity', route => { saved = true; writes++; return route.fulfill({ json: { status: 'success' } }); });
  await page.goto('/web/admin?subApp=scoring');
  await page.getByLabel(ui.copy_a782814703).fill('Saved activity');
  await page.getByRole('button', { name: ui.copy_189d8358eb }).click();
  await expect(page.getByText(feedback.readFailed)).toBeVisible();
  await expect(page.getByText('Read unavailable')).toHaveCount(0);
  await expect(page.getByRole('button', { name: ui.copy_189d8358eb })).toBeDisabled();
  await page.getByRole('tab', { name: ui.copy_5a49161fd7 }).click();
  await page.getByRole('tab', { name: ui.copy_5aa4cb13ec }).click();
  await expect(page.getByLabel(ui.copy_a782814703)).toHaveValue('Saved activity');
  await expect(page.getByRole('button', { name: ui.copy_189d8358eb })).toBeDisabled();
  recover = true;
  await page.getByRole('button', { name: personnel.dictionaryRetry }).click();
  await expect(page.getByLabel(ui.copy_a782814703)).toHaveValue('');
  await expect(page.locator('.activity-row')).toContainText('Saved activity');
  expect(writes).toBe(1);
});
