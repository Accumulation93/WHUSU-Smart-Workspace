import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/objectiveScoring.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import files from '../../src/locales/zh-CN/shared/fileIO.js';
import copy from '../../src/locales/zh-CN/index.js';
import home from '../../src/locales/zh-CN/shared/home.js';
import adminCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';

const button = (parent, name) => parent.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const objectiveTab = page => page.getByRole('tab', { name: ui.title, exact: true });
const header = [ui.targetCode, ui.targetLabel, ui.score].join(',');
async function acknowledge(page, message) {
  const layer = page.getByRole('dialog').filter({ has: page.getByText(message, { exact: true }) }).last();
  await expect(layer).toBeVisible();
  await button(layer, copy.common.confirm).click();
}
async function selectFile(page, values, name = 'data.csv') {
  await button(page, ui.chooseFile).click();
  const chooser = page.waitForEvent('filechooser');
  await button(page, files.browse).click();
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from([header, ...values].join('\r\n')) });
}
async function setup(page, { admin = false, manage = false, object = false, locked = false } = {}) {
  await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
  const { calls } = await mockApi(page, admin ? { activeContextId: 'ctx-admin' } : {});
  const activity = { id: 'ac', name: 'Activity', targetKind: object ? 'object' : 'assignment', canManage: manage, locked };
  const targets = [
    { id: 'a', label: 'Alex A', name: 'Alex', department: 'A', score: 60 },
    { id: 'b', label: 'Alex B', name: 'Alex', department: 'B', score: 71 },
    { id: 'c', label: 'Bo', name: 'Bo', score: null }
  ];
  const item = { activityId: activity.id, id: 'item', name: 'Attendance', weight: 1, revision: 3, scope: 'all', targetIds: [],
    importerKind: admin ? 'admin' : 'assignment', importerId: admin ? 'admin1' : 'assignment1', importerLabel: 'Lee',
    importedCount: 2, targetCount: 3, canImport: true, canManage: manage, canDelete: false, locked };
  const state = { imports: [], saved: [], deleted: [], conflict: false, failRead: false, dropped: false, calls, targets, item };
  const on = (name, handler) => page.route('**/api/' + name, async route => {
    const data = handler(route.request().postDataJSON());
    if (!data) return route.abort();
    return route.fulfill({ json: { status: 'success', ...data } });
  });
  await on('listAccessibleScoreActivities', () => ({ list: [] }));
  await on('getMyAdminPermissions', () => ({ adminLevel: 'admin', permissions: manage ? { 'scoring.results': true } : {} }));
  await on('listObjectiveScoreItems', () => state.failRead ? null : ({ activities: [activity], items: state.deleted.length ? [] : [item] }));
  await on('getObjectiveScoreOptions', body => ({ revision: body.itemId ? item.revision : 0, excludedScoreCount: body.itemId ? 1 : 0,
    targets: body.itemId ? targets : targets.map(row => ({ ...row, score: null })), members: [{ id: 'person', assignmentId: 'assignment1', name: 'Lee', department: 'A' },
    { id: 'person', assignmentId: 'assignment2', name: 'Lee', department: 'B' }], admins: [{ id: 'admin1', name: 'Lee' }] }));
  await on('saveObjectiveScoreItem', body => {
    state.saved.push(body);
    Object.assign(item, body, { revision: item.revision + 1 });
    return {};
  });
  await on('deleteObjectiveScoreItem', body => { state.deleted.push(body); return {}; });
  await on('importObjectiveScores', body => {
    state.imports.push(body);
    const overwrittenCount = body.rows.filter(row => targets.find(target => target.id === row.targetId).score != null).length;
    if (body.confirm) {
      if (state.conflict) return { status: 'invalid_params', reason: 'changed' };
      if (state.dropped) return null;
      for (const row of body.rows) targets.find(target => target.id === row.targetId).score = row.score;
      item.revision++;
      item.importedCount = targets.filter(target => target.score != null).length;
    }
    return { itemId: item.id, count: body.rows.length, overwrittenCount, revision: item.revision };
  });
  await page.goto(admin ? '/web/admin?subApp=scoring' : '/web/scoring/tasks');
  if (manage && admin) await objectiveTab(page).click();
  await expect(objectiveTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.scoring-activity-select')).toHaveCount(1);
  await expect(page.locator('.targets-card, .publication-panel')).toHaveCount(0);
  await expect(page.locator('.objective-item')).toBeVisible();
  return state;
}

test('objective member template, preview, cancellation, replacement and score readback', async ({ page }) => {
  const state = await setup(page);
  await expect(button(page, ui.edit)).toHaveCount(0);
  await button(page, ui.download).click();
  const download = page.waitForEvent('download');
  await button(page, files.save).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(ui.templateName(state.item.name));
  expect(await readFile(await file.path(), 'utf8')).toBe('\uFEFF' + header + '\r\nT-a,Alex A,\r\nT-b,Alex B,\r\nT-c,Bo,');
  const rows = ['T-a,Alex A,80', 'T-b,Alex B,', 'T-c,Bo,0'];
  await selectFile(page, rows);
  const layer = dialog(page, ui.preview);
  await expect(layer).toContainText(ui.importConfirm(state.item.name, 2, 1));
  await expect(layer.locator('.objective-score').first()).toContainText('60');
  await expect(layer.locator('.objective-score').first()).toContainText('80');
  await button(layer, ui.cancel).click();
  expect(state.imports.map(row => row.confirm)).toEqual([false]);
  await selectFile(page, rows);
  await button(layer, ui.confirmReplace).click();
  await acknowledge(page, ui.imported);
  expect(state.imports[2]).toEqual({ ...state.imports[1], confirm: true });
  expect(state.imports[2].rows).toEqual([{ targetId: 'a', score: 80, rowNumber: 2 }, { targetId: 'c', score: 0, rowNumber: 4 }]);
  const scores = dialog(page, ui.currentScore).locator('.objective-score');
  for (const [index, score] of [80, 71, 0].entries()) await expect(scores.nth(index)).toContainText(String(score));
});

test('objective file validation prevents duplicate, extra, out-of-scope and invalid final rows', async ({ page }) => {
  const state = await setup(page);
  for (const [row, message] of [['T-a,Alex A,89', ui.duplicateRow(4)], ['T-b,Alex B,99,x', ui.invalidRow(4)],
    ['T-b,Alex B,-1', ui.invalidRow(4)], ['T-foreign,No,5', ui.outOfScope(4)]]) {
    await selectFile(page, ['T-a,Alex A,1', '', row]);
    await acknowledge(page, message);
  }
  expect(state.imports).toEqual([]);
});

test('objective assigned admin with no rule access uses the authorized single sheet reader', async ({ page }) => {
  await setup(page, { admin: true });
  let request;
  await page.route('**/api/parseObjectiveScoreFile', route => {
    request = route.request().postDataJSON();
    if (request.fileName === 'multi.xlsx') return route.fulfill({ json: { status: 'invalid_params', reason: 'singleSheet' } });
    return route.fulfill({ json: { status: 'success', sheets: [{ headers: header.split(','), rows: [['T-c', 'Bo', '45.7']] }] } });
  });
  await selectFile(page, [], 'multi.xlsx');
  await acknowledge(page, ui.singleSheet);
  await selectFile(page, [], 'data.xlsx');
  await button(page, ui.confirmImport).click();
  await acknowledge(page, ui.imported);
  expect(request).toMatchObject({ activityId: 'ac', itemId: 'item', fileName: 'data.xlsx' });
  await expect(dialog(page, ui.currentScore)).toContainText('45.7');
});

test('objective save separates assignment and admin keys, confirms exclusion before deletion', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true });
  await expect(button(page, ui.remove)).toHaveCount(0);
  await button(page, ui.edit).click();
  const form = dialog(page, ui.edit);
  await form.locator('input').last().fill('0.125');
  await form.locator('select').first().selectOption('assignment');
  await button(form, ui.save).click();
  await acknowledge(page, ui.invalidImporter);
  await button(form, ui.chooseImporter).click();
  const importer = dialog(page, ui.chooseImporter);
  await importer.locator('.personnel-option').last().click();
  await button(importer, picker.confirm).click();
  await form.locator('select').last().selectOption('selected');
  await button(form, ui.chooseTargets).click();
  const targets = dialog(page, ui.chooseTargets);
  await targets.locator('.personnel-option').first().click();
  await button(targets, picker.confirm).click();
  await button(form, ui.save).click();
  await expect(dialog(page, ui.scope)).toContainText(ui.scopeConfirm('Attendance', 2));
  await button(dialog(page, ui.scope), copy.common.cancel).click();
  expect(state.saved).toEqual([]);
  state.item.canDelete = true;
  await button(form, ui.save).click();
  await button(page, ui.confirmScope).click();
  await acknowledge(page, ui.saved);
  expect(state.saved[0]).toMatchObject({ activityId: 'ac', itemId: 'item', revision: 3, weight: 0.125,
    importerKind: 'assignment', importerId: 'assignment2', scope: 'selected', targetIds: ['a'], confirmRemoval: true });
  await button(page, ui.remove).click();
  await button(page, ui.confirmDelete).click();
  await acknowledge(page, ui.deleted);
  await expect(page.getByText(ui.noItems)).toBeVisible();
  expect(state.deleted[0]).toMatchObject({ activityId: 'ac', itemId: 'item', revision: 4 });
});

test('objective stale revision and unknown write outcome cannot resubmit the preview', async ({ page }) => {
  const state = await setup(page);
  for (const mode of ['conflict', 'dropped', 'failRead']) {
    await selectFile(page, ['T-a,Alex A,5']);
    await expect(dialog(page, ui.preview)).toBeVisible();
    state[mode] = true;
    await button(page, ui.confirmReplace).click();
    await acknowledge(page, { conflict: ui.changed, dropped: ui.importUnknown, failRead: ui.importRefreshFailed }[mode]);
    await expect(dialog(page, ui.preview)).toHaveCount(0);
    state[mode] = false;
    await button(page.locator('.objective-panel'), ui.retry).click();
  }
  expect(state.imports.map(body => body.confirm)).toEqual([false, true, false, true, false, true]);
});

test('objective published activity hides all write actions', async ({ page }) => {
  await setup(page, { admin: true, manage: true, locked: true });
  await expect(page.getByText(ui.locked)).toBeVisible();
  for (const label of [ui.chooseFile, ui.create, ui.remove, ui.edit]) await expect(button(page, label)).toHaveCount(0);
});

test('objective new item accepts an administrator and scoped non-person targets', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, object: true });
  await button(page, ui.create).click();
  const form = dialog(page, ui.create);
  await form.locator('input').first().fill('Participation');
  await form.locator('select').first().selectOption('admin');
  await button(form, ui.chooseImporter).click();
  await dialog(page, ui.chooseImporter).locator('.personnel-option').click();
  await button(dialog(page, ui.chooseImporter), picker.confirm).click();
  await form.locator('select').last().selectOption('selected');
  await button(form, ui.chooseTargets).click();
  await dialog(page, ui.chooseTargets).locator('.object-option').last().click();
  await button(dialog(page, ui.chooseTargets), picker.confirm).click();
  await button(form, ui.save).click();
  await acknowledge(page, ui.saved);
  expect(state.saved[0]).toMatchObject({ activityId: 'ac', revision: 0, weight: 1, name: 'Participation',
    importerKind: 'admin', importerId: 'admin1', scope: 'selected', targetIds: ['c'], confirmRemoval: false });
  expect(state.saved[0]).not.toHaveProperty('itemId');
  await expect(page.locator('.objective-item')).toContainText('Participation');
});

test('objective detail preserves missing scores, zero and weighted contribution without subjective records', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  const mock = (name, values) => page.route('**/api/' + name, route => route.fulfill({ json: { status: 'success', ...values } }));
  await mock('getMyAdminPermissions', { adminLevel: 'admin', permissions: { 'scoring.results': true } });
  await mock('listAccessibleScoreActivities', { list: [{ id: 'act', name: 'Activity' }] });
  await mock('listDepartments', { departments: [] });
  await mock('listIdentities', { identities: [] });
  await mock('listWorkGroups', { workGroups: [] });
  await mock('getScoreResults', { stats: {}, targetRecordRows: [], overviewRows: [{
    targetId: 'a', name: 'Alex', hasFinalScore: false, finalScore: null, objectiveItems: [
      { itemId: 'i1', name: 'A', score: 80, weight: 0.2, contributionScore: 16 },
      { itemId: 'i2', name: 'B', score: 0, weight: 1, contributionScore: 0 },
      { itemId: 'i3', name: 'C', score: null, weight: 1, contributionScore: null }
    ]
  }] });
  await page.goto('/web/admin?subApp=scoring&tab=results');
  await expect(page.locator('.result-rank-card')).toContainText(ui.missingResult);
  await page.locator('.result-rank-card').click();
  const list = page.locator('.objective-results .list-row');
  await expect(list).toHaveCount(3);
  await expect(list.nth(0)).toContainText(ui.weightedScore + ' 16');
  await expect(list.nth(1)).toContainText(ui.currentScore + ' 0');
  await expect(list.nth(2)).toContainText(ui.missing);
});

test('objective business tab keeps the subjective activity and only lists personal imports', async ({ page }) => {
  await mockApi(page);
  const mock = (name, values) => page.route('**/api/' + name, route => route.fulfill({ json: { status: 'success', ...values } }));
  await mock('listAccessibleScoreActivities', { list: [{ id: 'subject', name: 'Subjective activity' }] });
  await mock('getRateTargets', { targets: [] });
  await mock('getPublicResults', { groups: [] });
  await mock('getPublicMeritList', { canDesignate: true, meritList: [] });
  await mock('listObjectiveScoreItems', {
    activities: [{ id: 'ac', name: 'Assigned', canManage: true }, { id: 'empty', name: 'Other', canManage: true }],
    items: [{ id: 'mine', name: 'Assigned item', activityId: 'ac', canManage: true, canImport: true, locked: true },
      { id: 'others', name: 'Other item', activityId: 'ac', canManage: true, canImport: false }]
  });
  await page.goto('/web/scoring/tasks');
  const original = page.url();
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText([home.text.scoring, ui.title, home.text.results, home.text.meritList]);
  expect(await tabs.evaluateAll(nodes => nodes.every(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getClientRects().length === 1 && node.scrollWidth <= node.clientWidth;
  }))).toBe(true);
  await objectiveTab(page).click();
  await expect(page.getByRole('tabpanel', { name: ui.title })).toBeVisible();
  await expect(page.locator('.objective-item')).toHaveCount(1);
  await expect(page.locator('.objective-item')).toContainText('Assigned item');
  await expect(page.locator('.scoring-activity-select select option')).toHaveText(['Assigned']);
  await expect(page.locator('.targets-card, .publication-panel')).toHaveCount(0);
  await expect(button(page, ui.create)).toHaveCount(0);
  await expect(button(page, ui.chooseFile)).toHaveCount(0);
  await tabs.first().click();
  await expect(page.locator('.scoring-activity-select select')).toHaveValue('subject');
  await expect(page.locator('.objective-panel')).toHaveCount(0);
  expect(page.url()).toBe(original);
});

test('objective management tab is inline after rules, with a single activity selector', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', adminLevel: 'admin',
    permissions: { 'scoring.activities': true, 'scoring.templates': true, 'scoring.rules': true, 'scoring.results': true, 'scoring.publications': true } } }));
  await page.route('**/api/listObjectiveScoreItems', route => route.fulfill({ json: { status: 'success',
    activities: [{ id: 'ac', name: 'Activity', canManage: true }], items: [] } }));
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list: [] } }));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const original = page.url();
  const tabs = page.locator('.admin-tabs').getByRole('tab');
  await expect(tabs).toHaveText([adminCopy.copy_5aa4cb13ec, adminCopy.copy_5a49161fd7, adminCopy.copy_9ad6311419,
    ui.title, adminCopy.scoringResultsTab, adminCopy.scoringPublicationTab]);
  await objectiveTab(page).click();
  await expect(page.locator('.scoring-activity-select')).toHaveCount(1);
  await expect(button(page, ui.create)).toBeVisible();
  await expect(page.getByText(ui.noItems)).toBeVisible();
  expect(page.url()).toBe(original);
  expect(await tabs.evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth))).toBe(true);
  const bar = page.locator('.admin-tabs');
  await bar.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await expect(tabs.last()).toBeInViewport({ ratio: 0.99 });
  await tabs.nth(4).click();
  await expect(page.locator('.objective-panel')).toHaveCount(0);
  await expect(page.locator('.result-panel')).toBeVisible();
});

test('objective unavailable to unassigned members, failed discovery retries independently', async ({ page }) => {
  await mockApi(page);
  let reads = 0;
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list: [] } }));
  await page.route('**/api/listObjectiveScoreItems', route => {
    if (++reads === 1) return route.abort();
    return route.fulfill({ json: { status: 'success', activities: [{ id: 'ac', name: 'Admin', canManage: true }], items: [] } });
  });
  await page.goto('/web/scoring/tasks');
  await expect(page.getByText(ui.loadFailed)).toBeVisible();
  await button(page, ui.retry).click();
  await expect.poll(() => reads).toBe(2);
  await expect(page.getByText(ui.loadFailed)).toHaveCount(0);
  await expect(objectiveTab(page)).toHaveCount(0);
  await expect(button(page, ui.title)).toHaveCount(0);
  await expect(page.locator('.objective-panel')).toHaveCount(0);
});

test('objective tab closes with the session when the role expires', async ({ page }) => {
  await setup(page);
  await page.route('**/api/listObjectiveScoreItems', route => route.fulfill({ status: 401, json: { status: 'session_expired' } }));
  await button(page.locator('.objective-panel'), ui.refresh).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('.objective-panel, .objective-item')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
