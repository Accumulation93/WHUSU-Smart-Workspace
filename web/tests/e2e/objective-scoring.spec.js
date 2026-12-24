import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/objectiveScoring.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import files from '../../src/locales/zh-CN/shared/fileIO.js';
import copy from '../../src/locales/zh-CN/index.js';
import home from '../../src/locales/zh-CN/shared/home.js';
import adminCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';

const button = (parent, name) => parent.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const objectiveTab = page => page.getByRole('tab', { name: ui.title, exact: true });
const categoryMode = page => page.locator('.scoring-mode');
const questions = [
  { question: 'Hours', weight: 1, minValue: 0, maxValue: 100, stepValue: 5, startValue: 0, scoreOptions: [] },
  { question: 'Hours', weight: 1, minValue: 0, maxValue: 50, stepValue: 10, startValue: 0, scoreOptions: [0, 40, 50] }
];
const template = { id: 't1', signature: 'v1', name: 'Hours form', questions };
const header = [ui.targetCode, ui.targetLabel, ui.score].join(',');
async function acknowledge(page, message) {
  const layer = page.getByRole('dialog').filter({ has: page.getByText(message, { exact: true }) }).last();
  await expect(layer).toBeVisible();
  await button(layer, copy.common.confirm).click();
}
async function selectFile(page, values, name = 'data.csv', columns = header) {
  await button(page, ui.chooseFile).click();
  const chooser = page.waitForEvent('filechooser');
  await button(page, files.browse).click();
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from([columns, ...values].join('\r\n')) });
}
async function setup(page, { admin = false, manage = false, object = false, locked = false, multi = false } = {}) {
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
  if (multi) {
    Object.assign(item, { categoryId: 'category1', categoryName: 'Clerks', templateId: template.id, templateSignature: template.signature,
      templateName: template.name, questions, importers: [{ kind: item.importerKind, id: item.importerId, label: 'Lee' }] });
    Object.assign(targets[0], { answers: [20, 40] });
    Object.assign(targets[1], { answers: [30, 40], score: 70 });
  }
  const state = { imports: [], saved: [], deleted: [], conflict: false, failRead: false, dropped: false, calls, targets, item };
  const on = (name, handler) => page.route('**/api/' + name, async route => {
    const data = handler(route.request().postDataJSON());
    if (!data) return route.abort();
    return route.fulfill({ json: { status: 'success', ...data } });
  });
  await on('listAccessibleScoreActivities', () => ({ list: manage ? [activity] : [] }));
  await on('listRateRules', () => ({ rules: [] }));
  await on('listDepartments', () => ({ departments: [] }));
  await on('listIdentities', () => ({ identities: [] }));
  await on('listScoreTemplates', () => ({ list: [] }));
  await on('getMyAdminPermissions', () => ({ adminLevel: 'admin', permissions: manage ? { 'scoring.rules': true, 'scoring.results': true } : {} }));
  await on('listObjectiveScoreItems', () => state.failRead ? null : ({ activities: [activity], items: state.deleted.length ? [] : [item, ...(state.added || [])] }));
  await on('getObjectiveScoreOptions', body => ({ revision: body.itemId ? item.revision : 0, excludedScoreCount: body.itemId ? 1 : 0,
    templates: [template, { ...template, id: 't2', signature: 'v2', name: 'Other', questions: questions.slice(0, 1) }],
    targets: body.itemId ? targets : targets.map(row => ({ ...row, score: null })), members: [{ id: 'person', assignmentId: 'assignment1', name: 'Lee', department: 'A' },
    { id: 'person', assignmentId: 'assignment2', name: 'Lee', department: 'B' }], admins: [{ id: 'admin1', name: 'Lee' }] }));
  await on('saveObjectiveScoreItem', body => {
    state.saved.push(body);
    if (body.itemId) Object.assign(item, body, { revision: item.revision + 1 });
    else state.added = [{ ...item, ...body, id: 'new', categoryId: body.categoryId || 'new-category', revision: 1, questions }];
    return {};
  });
  await on('deleteObjectiveScoreItem', body => { state.deleted.push(body); return {}; });
  await on('importObjectiveScores', body => {
    state.imports.push(body);
    const overwrittenCount = body.rows.filter(row => targets.find(target => target.id === row.targetId).score != null).length;
    if (body.confirm) {
      if (state.conflict) return { status: 'invalid_params', reason: 'changed' };
      if (state.dropped) return null;
      for (const row of body.rows) Object.assign(targets.find(target => target.id === row.targetId), { score: row.score, answers: row.answers });
      item.revision++;
      item.importedCount = targets.filter(target => target.score != null).length;
    }
    return { itemId: item.id, count: body.rows.length, overwrittenCount, revision: item.revision };
  });
  await page.goto(admin ? '/web/admin?subApp=scoring' : '/web/scoring/tasks');
  if (admin) {
    const rules = page.getByRole('tab', { name: adminCopy.copy_9ad6311419, exact: true });
    if (manage) await rules.click();
    await expect(page.getByRole('tab', { name: ui.categoryTitle })).toHaveCount(0);
    await expect(categoryMode(page)).toHaveCount(0);
    await expect(rules).toHaveAttribute('aria-selected', 'true');
    await expect(objectiveTab(page)).toHaveCount(0);
  } else await expect(objectiveTab(page)).toHaveAttribute('aria-selected', 'true');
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
  const form = page.locator('.objective-form');
  await form.locator('input').last().fill('0.125');
  await form.locator('select').first().selectOption('assignment');
  await button(form, ui.chooseImporter).click();
  const importer = dialog(page, ui.chooseImporter);
  await importer.locator('.personnel-option').last().click();
  await button(importer, picker.confirm).click();
  await form.locator('select').nth(1).selectOption('selected');
  await button(form, ui.chooseTargets).click();
  const targets = dialog(page, ui.chooseTargets);
  await targets.locator('.personnel-option').first().click();
  await button(targets, picker.confirm).click();
  await button(form, adminCopy.saveScorerCategory).click();
  await expect(dialog(page, ui.scope)).toContainText(ui.scopeConfirm('Attendance', 2));
  await button(dialog(page, ui.scope), copy.common.cancel).click();
  expect(state.saved).toEqual([]);
  state.item.canDelete = true;
  await button(form, adminCopy.saveScorerCategory).click();
  await button(page, ui.confirmScope).click();
  await acknowledge(page, ui.saved);
  expect(state.saved[0]).toMatchObject({ activityId: 'ac', itemId: 'item', revision: 3, weight: 0.125,
    importers: [{ kind: 'admin', id: 'admin1' }, { kind: 'assignment', id: 'assignment2' }], scope: 'selected', targetIds: ['a'], confirmRemoval: true });
  await button(page, ui.remove).click();
  await button(page, ui.confirmDelete).click();
  await acknowledge(page, ui.deleted);
  await expect(page.getByText(adminCopy.copy_9511306804)).toBeVisible();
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
  for (const label of [ui.chooseFile, ui.createCategory, ui.manualEntry, ui.remove, ui.edit]) await expect(button(page, label)).toHaveCount(0);
});

test('existing independent item accepts an administrator and scoped non-person targets', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, object: true });
  await button(page, ui.edit).click();
  const form = page.locator('.objective-form');
  await form.locator('input').first().fill('Clerks');
  await form.locator('input').nth(1).fill('Participation');
  await button(form, ui.chooseImporter).click();
  await dialog(page, ui.chooseImporter).locator('.personnel-option').click();
  await button(dialog(page, ui.chooseImporter), picker.confirm).click();
  await button(form, adminCopy.saveScorerCategory).click();
  await acknowledge(page, ui.invalidImporter);
  await form.locator('select').first().selectOption('admin');
  await button(form, ui.chooseImporter).click();
  await dialog(page, ui.chooseImporter).locator('.personnel-option').click();
  await button(dialog(page, ui.chooseImporter), picker.confirm).click();
  await form.locator('select').last().selectOption('t1');
  await expect(form.locator('.objective-question')).toHaveCount(2);
  await expect(form.locator('.objective-question input')).toHaveCount(0);
  await form.locator('select').nth(1).selectOption('selected');
  await button(form, ui.chooseTargets).click();
  await dialog(page, ui.chooseTargets).locator('.object-option').last().click();
  await button(dialog(page, ui.chooseTargets), picker.confirm).click();
  await button(form, adminCopy.saveScorerCategory).click();
  await button(dialog(page, ui.replaceTemplate), ui.resetTemplate).click();
  await acknowledge(page, ui.saved);
  expect(state.saved[0]).toMatchObject({ activityId: 'ac', revision: 3, weight: 1, name: 'Participation',
    categoryName: 'Clerks', categoryId: '', templateId: 't1', templateSignature: 'v1',
    importers: [{ kind: 'admin', id: 'admin1' }], scope: 'selected', targetIds: ['c'], confirmRemoval: true, confirmReset: true });
  expect(state.saved[0].itemId).toBe('item');
  expect(state.saved[0]).not.toHaveProperty('questions');
  await expect(page.locator('.objective-item').last()).toContainText('Participation');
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

test('objective management shares the rules tab with one activity selector and no standalone launch', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', adminLevel: 'admin',
    permissions: { 'scoring.activities': true, 'scoring.templates': true, 'scoring.rules': true, 'scoring.results': true, 'scoring.publications': true } } }));
  await page.route('**/api/listObjectiveScoreItems', route => route.fulfill({ json: { status: 'success',
    activities: [{ id: 'ac', name: 'Activity', canManage: true }], items: [] } }));
  for (const [name, data] of Object.entries({ listAccessibleScoreActivities: { list: [] }, listDepartments: { departments: [] },
    listScoreTemplates: { list: [] }, listIdentities: { identities: [] }, getObjectiveScoreOptions: { targets: [], members: [], admins: [], templates: [template] } })) {
    await page.route('**/api/' + name, route => route.fulfill({ json: { status: 'success', ...data } }));
  }
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const original = page.url();
  const tabs = page.locator('.admin-tabs').getByRole('tab');
  await expect(tabs).toHaveText([adminCopy.copy_5aa4cb13ec, adminCopy.copy_5a49161fd7, adminCopy.copy_9ad6311419,
    adminCopy.scoringResultsTab, adminCopy.scoringPublicationTab]);
  await expect(categoryMode(page)).toHaveCount(0);
  await expect(page.locator('.scoring-activity-select')).toHaveCount(1);
  await expect(button(page, ui.createCategory)).toHaveCount(0);
  await expect(page.locator('.objective-form')).toHaveCount(0);
  await expect(page.getByText(adminCopy.copy_9511306804)).toBeVisible();
  expect(page.url()).toBe(original);
  expect(await tabs.evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth))).toBe(true);
  const bar = page.locator('.admin-tabs');
  await bar.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await expect(tabs.last()).toBeInViewport({ ratio: 0.99 });
  await tabs.nth(3).click();
  await expect(page.locator('.objective-panel')).toHaveCount(0);
  await expect(page.locator('.result-panel')).toBeVisible();
});

test('mixed categories share the original list, preserve drafts and isolate filters and selection', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, multi: true });
  state.added = [{ ...state.item, id: 'second', name: 'Other' },
    { ...state.item, id: 'assigned', ruleId: 'A', clauseId: 'c1', name: 'Assigned', canManage: false }];
  const rules = ['A', 'B'].map(name => ({ id: name, scorerDepartment: name, scorerIdentity: name, clauses: [] }));
  await page.route('**/api/listRateRules', route => route.fulfill({ json: { status: 'success', rules } }));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const mode = categoryMode(page);
  await expect(mode).toHaveCount(0);
  await expect(page.locator('.category-count')).toHaveText('3 / 3');
  await expect(page.locator('.objective-category')).toHaveCount(1);
  await expect(page.locator('.objective-category .objective-item')).toHaveCount(2);
  await expect(page.locator('.objective-task')).toContainText('Assigned');
  await expect(button(page.locator('.objective-task'), ui.manualEntry)).toBeVisible();
  await expect(button(page.locator('.objective-task'), ui.edit)).toHaveCount(0);
  await button(page, adminCopy.copy_e1d94e445d).click();
  await expect(page.locator('.rule-row[aria-checked=true]')).toHaveCount(2);
  await expect(page.locator('.objective-category[aria-checked]')).toHaveCount(0);
  await page.getByLabel(adminCopy.copy_1a978b0d52, { exact: true }).selectOption('A');
  await page.getByLabel(adminCopy.copy_12367d56b7, { exact: true }).selectOption('B');
  await expect(page.getByText(ui.noMatchingSubjective)).toBeVisible();
  await expect(page.locator('.category-count')).toHaveText('1 / 3');
  await button(page, adminCopy.copy_cec32bdb96).click();
  await button(page.locator('.objective-item').first(), ui.edit).click();
  const name = page.locator('.objective-form input').first();
  await name.fill('Draft');
  await expect(page.locator('.category-count')).toHaveText('3 / 3');
  await button(page.locator('.objective-item').first(), ui.edit).click();
  await button(page.getByRole('dialog'), copy.common.cancel).click();
  await expect(name).toHaveValue('Draft');
  await button(page.locator('.rule-row[role=checkbox]').first(), adminCopy.copy_e040ae3016).click();
  await button(page.getByRole('dialog'), ui.confirmDiscard).click();
  await expect(name).toHaveCount(0);
  await expect(mode).toHaveCount(0);
  await button(page, adminCopy.createScorerCategory).click();
  await button(page.locator('.objective-item').first(), ui.edit).click();
  await expect(name).toHaveValue('Clerks');
  await expect(mode).toHaveCount(0);
  expect(state.saved).toHaveLength(0);
});

test('shared activity switch never reuses a draft and a failed rule list leaves authorized imports usable', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true });
  const activities = [{ id: 'ac', name: 'First', canManage: true }, { id: 'other', name: 'Second', canManage: true }];
  await page.route('**/api/listObjectiveScoreItems', route => route.fulfill({ json: { status: 'success', activities, items: [state.item] } }));
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list: activities } }));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const activity = page.locator('.scoring-activity-select select');
  const name = page.locator('.objective-form input').first();
  await button(page, ui.edit).click();
  await name.fill('Draft');
  await activity.selectOption('other');
  await button(dialog(page, extension.switchActivityTitle), extension.cancelSwitch).click();
  await expect(activity).toHaveValue('ac');
  await expect(name).toHaveValue('Draft');
  await activity.selectOption('other');
  await button(dialog(page, extension.switchActivityTitle), extension.confirmSwitch).click();
  await expect(activity).toHaveValue('other');
  await expect(page.getByText(adminCopy.copy_9511306804)).toBeVisible();
  await expect(page.locator('.objective-item')).toHaveCount(0);
  await page.route('**/api/listRateRules', route => route.fulfill({ json: { status: 'forbidden' } }));
  await activity.selectOption('ac');
  await expect(page.locator('.objective-item')).toBeVisible();
  await expect(page.locator('.objective-form')).toHaveCount(0);
  await expect(page.getByText(adminCopy.copy_9511306804)).toHaveCount(0);
  await expect(page.locator('.category-count')).toHaveCount(0);
  await button(page, ui.manualEntry).click();
  await expect(dialog(page, ui.currentScore)).toBeVisible();
  expect(state.saved).toHaveLength(0);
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

test('objective manual and table entries replace one shared answer set with a single progress count', async ({ page }) => {
  const state = await setup(page, { multi: true });
  const scores = dialog(page, ui.currentScore);
  await button(page, ui.manualEntry).click();
  await scores.getByRole('searchbox').fill('missing');
  await expect(scores).toContainText(extension.noMatchingObjects);
  await scores.getByRole('searchbox').fill('Alex A');
  await expect(scores.locator('.objective-score')).toHaveCount(1);
  await button(scores.locator('.objective-score').first(), ui.editScore).click();
  const form = dialog(page, ui.openImport);
  await expect(form).toContainText('Alex A');
  await expect(form.locator('input')).toHaveValue('20');
  await expect(form.locator('select')).toHaveValue('40');
  await form.locator('input').fill('32');
  await button(form, ui.save).click();
  await acknowledge(page, ui.invalidAnswer(1, 'Hours'));
  expect(state.imports).toHaveLength(0);
  await form.locator('input').fill('30');
  await form.locator('select').selectOption('50');
  await button(form, ui.save).click();
  await expect(dialog(page, ui.manualEntry)).toContainText(ui.manualConfirm('Alex A', true));
  await button(dialog(page, ui.manualEntry), copy.common.cancel).click();
  expect(state.imports.map(row => row.confirm)).toEqual([false]);
  await button(form, ui.save).click();
  await button(dialog(page, ui.manualEntry), ui.confirmReplace).click();
  await acknowledge(page, ui.entrySaved);
  expect(state.imports.at(-1).rows).toEqual([{ targetId: 'a', rowNumber: 2, answers: [30, 50], score: 80 }]);
  await expect(scores.locator('.objective-score').first()).toContainText('80');
  await button(scores, picker.close).click();
  const columns = [ui.targetCode, ui.targetLabel, ...questions.map((q, i) => ui.questionHeader(i + 1, q.question))].join(',');
  await selectFile(page, ['T-a,Alex A,30,40', 'T-b,Alex B,10,'], 'empty.csv', columns);
  await acknowledge(page, ui.invalidAnswers(3, 2));
  await selectFile(page, ['T-a,Alex A,30,40', 'T-b,Alex B,,'], 'second.csv', columns);
  await button(dialog(page, ui.preview), ui.confirmReplace).click();
  await acknowledge(page, ui.imported);
  expect(state.imports.at(-1).rows).toEqual([{ targetId: 'a', rowNumber: 2, answers: [30, 40], score: 70 }]);
  await expect(scores.locator('.objective-score').first()).toContainText('70');
  await expect(page.locator('.objective-item')).toContainText(ui.progress(2, 3));
  await button(scores.locator('.objective-score').first(), ui.editScore).click();
  await expect(form.locator('input')).toHaveValue('30');
  await expect(form.locator('select')).toHaveValue('40');
  await button(form, ui.cancel).click();
  await button(scores, ui.enterScore).click();
  const empty = dialog(page, ui.openImport);
  await expect(empty).toContainText('Bo');
  await expect(empty.locator('input')).toHaveValue('');
  await empty.locator('input').fill('0');
  await empty.locator('select').selectOption('0');
  await button(empty, ui.save).click();
  await button(dialog(page, ui.manualEntry), ui.confirmSave).click();
  await acknowledge(page, ui.entrySaved);
  await expect(page.locator('.objective-item')).toContainText(ui.progress(3, 3));
  expect(state.targets.map(row => row.score)).toEqual([70, 70, 0]);
});

test('objective existing category adds another rule with the category revision and linked template', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, multi: true });
  await button(page, ui.addRule).click();
  const form = page.locator('.objective-form');
  await expect(form.locator('input').first()).toBeDisabled();
  await expect(form.locator('input').first()).toHaveValue('Clerks');
  await expect(button(form, ui.chooseImporter)).toHaveCount(0);
  await form.locator('input').nth(1).fill('Events');
  await form.locator('select').last().selectOption('t2');
  await expect(form.locator('.objective-question')).toHaveCount(1);
  await button(form, adminCopy.saveScorerCategory).click();
  await acknowledge(page, ui.saved);
  expect(state.saved[0]).toMatchObject({ categoryItemId: 'item', categoryId: 'category1', categoryRevision: 3,
    templateId: 't2', templateSignature: 'v2', name: 'Events' });
  expect(state.saved[0]).not.toHaveProperty('questions');
  expect(state.saved[0]).not.toHaveProperty('importers');
  expect(state.saved[0]).not.toHaveProperty('categoryName');
  await expect(page.locator('.objective-category')).toHaveCount(1);
  await expect(page.locator('.objective-item')).toHaveCount(2);
  await expect(page.locator('.objective-category')).toContainText(ui.ruleCount(2));
});

test('objective template replacement asks before resetting scores and retains multiple assignees', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, multi: true });
  await button(page, ui.edit).click();
  const form = page.locator('.objective-form');
  await form.locator('select').first().selectOption('assignment');
  await button(form, ui.chooseImporter).click();
  const people = dialog(page, ui.chooseImporter);
  await people.locator('.personnel-option').first().click();
  await people.locator('.personnel-option').last().click();
  await button(people, picker.confirm).click();
  await expect(form).toContainText(ui.importerCount(3));
  await form.locator('select').last().selectOption('t2');
  await button(form, adminCopy.saveScorerCategory).click();
  const confirmation = dialog(page, ui.replaceTemplate);
  await expect(confirmation).toContainText(ui.confirmReset('Attendance', 3));
  await button(confirmation, copy.common.cancel).click();
  expect(state.saved).toHaveLength(0);
  await button(form, adminCopy.saveScorerCategory).click();
  await button(confirmation, ui.resetTemplate).click();
  await acknowledge(page, ui.saved);
  expect(state.saved[0]).toMatchObject({ itemId: 'item', revision: 3, confirmReset: true, templateId: 't2', templateSignature: 'v2',
    importers: [{ kind: 'admin', id: 'admin1' }, { kind: 'assignment', id: 'assignment1' }, { kind: 'assignment', id: 'assignment2' }] });
  expect(state.saved[0]).not.toHaveProperty('questions');
});

test('objective legacy single score accepts zero but not an empty field', async ({ page }) => {
  const state = await setup(page);
  await button(page, ui.manualEntry).click();
  await button(page, ui.enterScore).click();
  const form = dialog(page, ui.openImport);
  await button(form, ui.save).click();
  await acknowledge(page, ui.invalidScore);
  await form.locator('input').fill('0');
  await button(form, ui.save).click();
  await button(dialog(page, ui.manualEntry), ui.confirmSave).click();
  await acknowledge(page, ui.entrySaved);
  expect(state.imports.at(-1).rows).toEqual([{ targetId: 'c', rowNumber: 2, score: 0 }]);
});

test('objective deletion distinguishes the last rule from one of several', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, multi: true });
  state.item.canDelete = true;
  const panel = page.locator('.objective-panel');
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await button(panel, ui.remove).click();
  await expect(dialog(page, ui.remove)).toContainText(ui.deleteLastConfirm('Attendance', 'Clerks'));
  await button(dialog(page, ui.remove), ui.confirmDelete).click();
  await acknowledge(page, ui.deleted);
  expect(state.deleted[0]).toMatchObject({ itemId: 'item', confirmLast: true });
  state.deleted = [];
  state.added = [{ ...state.item, id: 'another', name: 'Events' }];
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await expect(panel.locator('.objective-item')).toHaveCount(2);
  await button(panel, ui.remove).first().click();
  await expect(dialog(page, ui.remove)).toContainText(ui.deleteConfirm('Attendance'));
  await button(dialog(page, ui.remove), ui.confirmDelete).click();
  await acknowledge(page, ui.deleted);
  expect(state.deleted[0]).toMatchObject({ itemId: 'item', confirmLast: false });
});

test('objective manual server rejection names the question instead of a spreadsheet row', async ({ page }) => {
  await setup(page, { multi: true });
  await button(page, ui.manualEntry).click();
  await button(page, ui.editScore).first().click();
  const form = dialog(page, ui.openImport);
  let reason = 'invalidAnswers';
  await page.route('**/api/importObjectiveScores', route => route.fulfill({
    json: { status: 'invalid_params', reason, questionIndex: 2, rowNumber: 2 }
  }));
  await button(form, ui.save).click();
  await acknowledge(page, ui.invalidAnswer(2, 'Hours'));
  await expect(form.locator('input')).toHaveValue('20');
  reason = 'outOfScope';
  await button(form, ui.save).click();
  await acknowledge(page, ui.changed);
  await expect(form).toHaveCount(0);
});
