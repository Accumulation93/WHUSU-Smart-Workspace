import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockApi } from './fixtures.js';
import { expectChipActionGap } from './actionSurface.js';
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
const memberColumns = [ui.memberName, ui.department, ui.workGroup, ui.identity, ui.workNature, ui.description, ui.matchCode];
const objectColumns = [ui.entryName, ui.entryType, ui.groupName, ui.description, ui.matchCode];
const codeA = 'R4E63AC5BEF4078A1', codeB = 'R6FD30A26B4F0981B', codeC = 'RF10B0CA718ED923C';
async function expectNamesOnly(surface) {
  await expect(surface).not.toContainText(ui.matchCode);
  await expect(surface).not.toContainText(/R[A-F0-9]{16}/);
}
const simpleA = ['Alex', 'A', '', '', '', '', codeA];
const simpleB = ['Alex', 'B', '', '', '', '', codeB];
const simpleC = ['Bo', '', '', '', '', '', codeC];
const csvRow = (fields, ...scores) => [...fields, ...scores].join(',');
const header = [...memberColumns, ui.score].join(',');
async function downloadTable(page, item) {
  await button(page, ui.download).click();
  const download = page.waitForEvent('download');
  await button(page, files.save).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(ui.templateName(item.name));
  return readFile(await file.path(), 'utf8');
}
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
async function setup(page, { admin = false, manage = false, object = false, locked = false, multi = false, longForm = false, importers } = {}) {
  await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
  const { calls } = await mockApi(page, admin ? { activeContextId: 'ctx-admin' } : {});
  const activity = { id: 'ac', name: 'Activity', targetKind: object ? 'object' : 'assignment', canManage: manage, locked };
  const targets = [
    { id: 'a', label: 'Alex A', name: 'Alex', department: 'A', score: 60, matchCode: codeA },
    { id: 'b', label: 'Alex B', name: 'Alex', department: 'B', score: 71, matchCode: codeB },
    { id: 'c', label: 'Bo', name: 'Bo', score: null, matchCode: codeC }
  ];
  const item = { activityId: activity.id, id: 'item', name: 'Attendance', weight: 1, revision: 3, scope: 'all', targetIds: [],
    importerKind: admin ? 'admin' : 'assignment', importerId: admin ? 'admin1' : 'assignment1', importerLabel: 'Lee',
    importedCount: 2, targetCount: 3, canImport: true, canManage: manage, canDelete: false, locked };
  if (multi) {
    Object.assign(item, { categoryId: 'category1', categoryName: 'Clerks', templateId: template.id, templateSignature: template.signature,
      templateName: template.name, questions, importers: [{ kind: item.importerKind, id: item.importerId, label: 'Lee' }] });
    Object.assign(targets[0], { answers: [20, 40] });
    Object.assign(targets[1], { answers: [30, 40], score: 70 });
    if (longForm) {
      item.questions = [...questions, ...Array.from({ length: 12 }, () => ({ ...questions[0] }))];
      item.questions[0] = { ...item.questions[0], scoreLabel: 'First line\nSecond line' };
      targets[0].answers.push(...Array(12).fill(0));
    }
  }
  if (importers) item.importers = importers;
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
    targets: body.itemId ? targets : targets.map(row => ({ ...row, score: null })), members: [
      { id: 'person', assignmentId: 'assignment1', name: 'Lee', department: 'A', workGroup: 'Events', identity: 'Lead', assignmentNatureLabel: 'Staff', label: 'Lee · A · Events' },
      { id: 'person', assignmentId: 'assignment2', name: 'Lee', department: 'B', workGroup: 'Events', identity: 'Member', assignmentNatureLabel: 'Trainee' }
    ], admins: [{ id: 'admin1', name: 'Lee' }] }));
  await on('saveObjectiveScoreItem', body => {
    state.saved.push(body);
    if (body.itemId) Object.assign(item, body, { revision: item.revision + 1 });
    else state.added = [{ ...item, ...body, id: 'new', categoryId: body.categoryId || 'new-category', revision: 1, questions }];
    return {};
  });
  await on('deleteObjectiveScoreItem', body => { state.deleted.push(body); return {}; });
  await on('importObjectiveScores', body => {
    state.imports.push(body);
    if (state.checkRevision && body.revision !== item.revision) return { status: 'invalid_params', reason: 'changed' };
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
    if (manage) {
      await rules.click();
      await expect(rules).toHaveAttribute('aria-selected', 'true');
    } else {
      await expect(page.locator('.objective-item')).toBeVisible();
      await expect(page.getByRole('tablist')).toHaveCount(0);
    }
    await expect(page.getByRole('tab', { name: ui.categoryTitle })).toHaveCount(0);
    await expect(categoryMode(page)).toHaveCount(0);
    await expect(objectiveTab(page)).toHaveCount(0);
  } else {
    await expect(page.getByRole('tabpanel', { name: ui.title })).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.scoring-activity-select')).toHaveCount(1);
  await expect(page.locator('.targets-card, .publication-panel')).toHaveCount(0);
  await expect(page.locator('.objective-item')).toBeVisible();
  return state;
}

test('objective editing distinguishes incomplete directories, refusal and valid empty arrays', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true });
  const data = { status: 'success', revision: state.item.revision, targets: state.targets, templates: [] };
  let response;
  await page.route('**/api/getObjectiveScoreOptions', route => route.fulfill(response));
  for (const [options, message] of [
    [{ json: { ...data, admins: [] } }, ui.loadFailed],
    [{ json: { ...data, members: [], admins: {} } }, ui.loadFailed],
    [{ status: 403, json: { status: 'forbidden' } }, ui.forbidden]
  ]) {
    response = options;
    await button(page, ui.edit).click();
    await acknowledge(page, message);
    await expect(page.locator('.objective-form')).toHaveCount(0);
    await button(page.locator('.objective-panel'), ui.retry).click();
  }
  response = { json: { ...data, members: [], admins: [] } };
  await button(page, ui.edit).click();
  await expect(page.locator('.objective-form')).toBeVisible();
  expect(state.saved).toHaveLength(0);
});

const importers = [
  { kind: 'assignment', id: 'assignment1', name: 'Lee', department: 'A', workGroup: 'Events', identity: 'Lead', assignmentNatureLabel: 'Staff', label: 'Lee · A · Events' },
  { kind: 'assignment', id: 'assignment2', name: 'Lee', department: 'B', workGroup: 'Events', identity: 'Member', assignmentNatureLabel: 'Trainee', label: 'Lee · B · Events' },
  { kind: 'admin', id: 'admin1', name: 'Lee', label: 'Legacy admin' }
];

test('objective importer tags keep assignments separate from admins and never enter the save payload', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, importers });
  async function checkRows(parent) {
    const rows = parent.locator('.objective-importer');
    await expect(rows.locator('strong')).toHaveText(['Lee', 'Lee', 'Lee']);
    await expect(rows.nth(0).locator('.assignment-tags .chip')).toHaveText(['Staff', 'A', 'Events', 'Lead']);
    await expect(rows.nth(1).locator('.assignment-tags .chip')).toHaveText(['Trainee', 'B', 'Events', 'Member']);
    await expect(rows.nth(2).locator('.assignment-tags')).toHaveCount(0);
    expect(await rows.evaluateAll(nodes => nodes.every(el => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  }
  await checkRows(page.locator('.objective-category'));
  await button(page, ui.edit).click();
  const form = page.locator('.objective-form');
  await checkRows(form);
  await button(form, adminCopy.saveScorerCategory).click();
  await acknowledge(page, ui.saved);
  expect(state.saved[0].importers).toEqual(importers.map(({ kind, id }) => ({ kind, id })));
});

test('objective importer labels support old rows and block saving an unavailable assignment', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true, importers: [{ kind: 'assignment', id: 'retired', label: 'Former clerk' }] });
  await expect(page.locator('.objective-category .objective-importer')).toHaveText('Former clerk');
  await button(page, ui.edit).click();
  const form = page.locator('.objective-form');
  await expect(form.locator('.objective-importer .chip-orange')).toHaveText('Former clerk');
  await button(form, adminCopy.saveScorerCategory).click();
  await acknowledge(page, ui.invalidImporter);
  expect(state.saved).toHaveLength(0);
});

test('objective member template, preview, cancellation, replacement and score readback', async ({ page }) => {
  const state = await setup(page, { importers });
  await expect(page.locator('.objective-importer')).toHaveCount(0);
  await expect(page.locator('.objective-panel')).not.toContainText('Lee');
  await expect(button(page, ui.edit)).toHaveCount(0);
  const templateText = await downloadTable(page, state.item);
  expect(templateText).toBe('\uFEFF' + [header, csvRow(simpleA, ''), csvRow(simpleB, ''), csvRow(simpleC, '')].join('\r\n'));
  expect(templateText).not.toMatch(/T-[abc]\b/);
  const rows = [csvRow(simpleA, 80), csvRow(simpleB, ''), csvRow(simpleC, 0)];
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
  expect(state.imports[2].rows).toEqual([{ targetId: 'a', matchCode: codeA, score: 80, rowNumber: 2 },
    { targetId: 'c', matchCode: codeC, score: 0, rowNumber: 4 }]);
  const scores = dialog(page, ui.currentScore).locator('.objective-score');
  for (const [index, score] of [80, 71, 0].entries()) await expect(scores.nth(index)).toContainText(String(score));
  await expectChipActionGap(button(scores.first(), ui.editScore));
});

test('same-name objective forms keep separate rosters, downloads and previews after a role change', async ({ page }) => {
  const state = await setup(page);
  const { item, targets } = state;
  Object.assign(item, { ruleId: 'rule', scope: 'selected', targetIds: ['a', 'b'], targetCount: 2,
    scopeField: 'identity', scopeLabel: 'Officer', categoryName: 'Recorders' });
  const sibling = { ...item, id: 'other', scopeLabel: 'Student', targetIds: ['c'], targetCount: 1 };
  state.added = [sibling];
  for (const target of targets) target.identity = 'Officer';
  await button(page.locator('.objective-panel'), ui.refresh).click();
  const task = page.locator('.objective-item').filter({ hasText: 'Officer' });
  await expect(task).toHaveCount(1);
  await expect(page.locator('.objective-item').filter({ hasText: 'Student' })).toHaveCount(1);
  targets.splice(1, 1);
  item.targetIds = ['a', 'c'];
  sibling.targetIds = ['b'];
  await button(task, ui.manualEntry).click();
  const scores = dialog(page, ui.currentScore);
  const name = ui.scopedName(item.name, item.scopeLabel);
  await expect(scores).toContainText(name);
  await expect(scores.locator('.objective-score')).toHaveCount(2);
  await expect(scores).toContainText('Bo');
  await button(scores, picker.close).click();
  await button(task, ui.download).click();
  const download = page.waitForEvent('download');
  await button(page, files.save).click();
  const file = await download;
  expect(file.suggestedFilename()).toEqual(ui.templateName(item.name, item.scopeLabel));
  const table = await readFile(await file.path(), 'utf8');
  expect(table).toContain(codeC);
  expect(table).not.toContain(codeB);
  await button(task, ui.chooseFile).click();
  const chooser = page.waitForEvent('filechooser');
  await button(page, files.browse).click();
  await (await chooser).setFiles({ name: 'scores.csv', mimeType: 'text/csv',
    buffer: Buffer.from([header, csvRow(['Bo', '', '', 'Officer', '', '', codeC], 70)].join('\r\n')) });
  await expect(dialog(page, ui.preview)).toContainText(ui.importConfirm(name, 1, 0));
  expect(state.imports[0].rows).toEqual([{ targetId: 'c', matchCode: codeC, rowNumber: 2, score: 70 }]);
});

test('objective file validation prevents duplicate, extra, out-of-scope and invalid final rows', async ({ page }) => {
  const state = await setup(page);
  for (const [row, message] of [[csvRow(simpleA, 89), ui.duplicateRow(4)], [csvRow(simpleB, 99, 'x'), ui.invalidRow(4)],
    [csvRow(simpleB, -1), ui.invalidRow(4)], [csvRow(['No', ...simpleB.slice(1)], 5), ui.outOfScope(4)]]) {
    await selectFile(page, [csvRow(simpleA, 1), '', row]);
    await acknowledge(page, message);
  }
  expect(state.imports).toEqual([]);
});

test('objective CSV checks all assignment fields and the match code without exposing private identifiers', async ({ page }) => {
  const state = await setup(page);
  const common = { name: 'Alex', department: 'A', workGroup: 'Events', identity: 'Member', assignmentNatureLabel: 'Staff' };
  Object.assign(state.targets[0], common, { assignmentId: 'private-1', personId: 'secret-1', description: 'First shift' });
  Object.assign(state.targets[1], common, { assignmentId: 'private-2', personId: 'secret-2', assignmentNatureLabel: 'Reserve' });
  Object.assign(state.targets[2], common, { assignmentId: 'private-3', personId: 'secret-3', identity: 'Lead' });
  const csv = await downloadTable(page, state.item);
  const first = ['Alex', 'A', 'Events', 'Member', 'Staff', 'First shift', codeA];
  const second = ['Alex', 'A', 'Events', 'Member', 'Reserve', '', codeB];
  const third = ['Alex', 'A', 'Events', 'Lead', 'Staff', '', codeC];
  expect(csv).toBe('\uFEFF' + [header, csvRow(first, ''), csvRow(second, ''), csvRow(third, '')].join('\r\n'));
  expect(csv).not.toMatch(/T-[abc]\b|private-|secret-/);
  const legacy = await readFile(new URL('./fixtures/objective-old.csv', import.meta.url), 'utf8');
  const [oldHeader, oldRow] = legacy.split(/\r?\n/);
  await selectFile(page, [oldRow], 'legacy.csv', oldHeader);
  await acknowledge(page, ui.invalidTable);
  for (const [index, value] of [[0, 'ALEX'], [1, 'Other'], [2, 'Other'], [3, 'Lead'], [4, 'Reserve'], [5, ''],
    [6, codeB], [6, 'R1000000000000001'], [6, '']]) {
    const fields = [...first];
    fields[index] = value;
    await selectFile(page, [csvRow(fields, 5)]);
    await acknowledge(page, ui.outOfScope(2));
  }
  expect(state.imports).toHaveLength(0);
  await selectFile(page, [csvRow(third, 34), csvRow(second, 45)]);
  const preview = dialog(page, ui.preview);
  await expect(preview.locator('.objective-score')).toHaveCount(2);
  await button(preview, ui.confirmReplace).click();
  await acknowledge(page, ui.imported);
  expect(state.imports.at(-1).rows).toEqual([
    { targetId: 'c', matchCode: codeC, rowNumber: 2, score: 34 }, { targetId: 'b', matchCode: codeB, rowNumber: 3, score: 45 }
  ]);
  expect(state.targets.map(target => target.score)).toEqual([60, 45, 34]);
});

test('objective CSV distinguishes identical names and positions without prompting for a person', async ({ page }) => {
  const state = await setup(page);
  Object.assign(state.targets[1], { department: 'A', label: 'Alex A' });
  const twin = [...simpleA.slice(0, -1), codeB];
  const csv = await downloadTable(page, state.item);
  expect(csv).toBe('\uFEFF' + [header, csvRow(simpleA, ''), csvRow(twin, ''), csvRow(simpleC, '')].join('\r\n'));
  await selectFile(page, [csvRow(simpleC, 50), csvRow([...twin.slice(0, -1), codeC], 25)]);
  await acknowledge(page, ui.outOfScope(3));
  expect(state.imports).toHaveLength(0);
  await selectFile(page, [csvRow(twin, 25), csvRow(simpleA, 10), csvRow(simpleC, '')]);
  const preview = dialog(page, ui.preview);
  await expect(preview.locator('.objective-score .list-row-title')).toHaveText(['Alex', 'Alex']);
  await expectNamesOnly(preview);
  await button(preview, ui.confirmReplace).click();
  await acknowledge(page, ui.imported);
  expect(state.imports.at(-1).rows).toEqual([
    { targetId: 'b', matchCode: codeB, rowNumber: 2, score: 25 },
    { targetId: 'a', matchCode: codeA, rowNumber: 3, score: 10 }
  ]);
  expect(state.targets.map(target => target.score)).toEqual([10, 25, null]);
});

test('objective download refuses a directory missing even one match code', async ({ page }) => {
  const state = await setup(page);
  delete state.targets[2].matchCode;
  await button(page, ui.download).click();
  await acknowledge(page, ui.missingMatchCode);
  await expect(button(page, files.save)).toHaveCount(0);
  state.targets[2].matchCode = codeC;
  expect(await downloadTable(page, state.item)).toContain(codeC);
});

test('objective object CSV identifies grouped names and uses the bare title of a single question', async ({ page }) => {
  const state = await setup(page, { object: true, multi: true });
  state.item.questions = [questions[0]];
  Object.assign(state.targets[0], { name: 'Studio', sourceType: 'venue.resources', groupName: 'North', objectId: 'private-1', answers: [60] });
  Object.assign(state.targets[1], { name: 'Studio', sourceType: 'venue.resources', groupName: 'South', description: 'Room 12', objectId: 'private-2', answers: [70] });
  Object.assign(state.targets[2], { name: 'Gallery', groupName: '', objectId: 'private-3' });
  await button(page.locator('.objective-panel'), ui.refresh).click();
  await expect(page.locator('.objective-item')).toContainText(ui.questionCount(1));
  const columns = [...objectColumns, 'Hours'].join(',');
  const csv = await downloadTable(page, state.item);
  const venue = ui.sourceTypes['venue.resources'];
  const north = ['Studio', venue, 'North', '', codeA];
  const south = ['Studio', venue, 'South', 'Room 12', codeB];
  const gallery = ['Gallery', ui.customEntry, '', '', codeC];
  expect(csv).toBe('\uFEFF' + [columns, csvRow(north, ''), csvRow(south, ''), csvRow(gallery, '')].join('\r\n'));
  expect(csv).not.toMatch(/T-[abc]\b|private-|Alex/);
  for (const [index, value] of ['Gallery', ui.customEntry, 'North', 'Room 13', codeA].entries()) {
    const fields = [...south];
    fields[index] = value;
    await selectFile(page, [csvRow(fields, 5)], 'unknown.csv', columns);
    await acknowledge(page, ui.outOfScope(2));
  }
  expect(state.imports).toHaveLength(0);
  await selectFile(page, [csvRow(south, 30), csvRow(gallery, 0)], 'objects.csv', columns);
  await button(dialog(page, ui.preview), ui.confirmReplace).click();
  await acknowledge(page, ui.imported);
  expect(state.imports.at(-1).rows).toEqual([
    { targetId: 'b', matchCode: codeB, rowNumber: 2, score: 30, answers: [30] },
    { targetId: 'c', matchCode: codeC, rowNumber: 3, score: 0, answers: [0] }
  ]);
  expect(state.targets.map(target => target.score)).toEqual([60, 30, 0]);
});

test('objective assigned admin with no rule access uses the authorized single sheet reader', async ({ page }) => {
  const state = await setup(page, { admin: true });
  let request;
  await page.route('**/api/parseObjectiveScoreFile', route => {
    request = route.request().postDataJSON();
    if (request.fileName === 'multi.xlsx') return route.fulfill({ json: { status: 'invalid_params', reason: 'singleSheet' } });
    return route.fulfill({ json: { status: 'success', sheets: [{ headers: header.split(','), rows: [[...simpleC, '45.7']] }] } });
  });
  await selectFile(page, [], 'multi.xlsx');
  await acknowledge(page, ui.singleSheet);
  await selectFile(page, [], 'data.xlsx');
  await button(page, ui.confirmImport).click();
  await acknowledge(page, ui.imported);
  expect(request).toMatchObject({ activityId: 'ac', itemId: 'item', fileName: 'data.xlsx' });
  expect(state.imports.at(-1).rows).toEqual([{ targetId: 'c', matchCode: codeC, score: 45.7, rowNumber: 2 }]);
  await expect(dialog(page, ui.currentScore)).toContainText('45.7');
});

test('objective save separates assignment and admin keys, confirms exclusion before deletion', async ({ page }) => {
  const state = await setup(page, { admin: true, manage: true });
  await expect(button(page, ui.remove)).toHaveCount(0);
  await expect(page.locator('.objective-category')).toContainText('Lee');
  await button(page, ui.edit).click();
  const form = page.locator('.objective-form');
  await form.locator('input').last().fill('0.125');
  await form.locator('select').first().selectOption('assignment');
  await button(form, ui.chooseImporter).click();
  const importer = dialog(page, ui.chooseImporter);
  await importer.locator('.personnel-option').last().click();
  await button(importer, picker.confirm).click();
  await expectChipActionGap(button(form, ui.chooseImporter));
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
    await selectFile(page, [csvRow(simpleA, 5)]);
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

test('objective shared scores preserve input until the recorder confirms again', async ({ page }) => {
  const state = await setup(page);
  state.checkRevision = true;
  const { item, targets, imports } = state;
  const change = (index, score) => {
    targets[index].score = score;
    item.revision++;
  };
  await button(page, ui.manualEntry).click();
  const scores = dialog(page, ui.currentScore);
  await button(scores, ui.enterScore).click();
  const form = dialog(page, ui.openImport);
  await form.locator('input').fill('89');
  change(0, 77);
  await button(form, ui.save).click();
  await acknowledge(page, ui.entryRefreshed);
  await expect(form.locator('input')).toHaveValue('89');
  expect(imports.map(row => row.confirm)).toEqual([false]);
  await button(form, ui.save).click();
  await expect(dialog(page, ui.manualEntry)).toBeVisible();
  change(2, 0);
  await button(dialog(page, ui.manualEntry), ui.confirmSave).click();
  await acknowledge(page, ui.entryRefreshed);
  await expect(form).toContainText(ui.currentScore + ' 0');
  await expect(form.locator('input')).toHaveValue('89');
  expect(imports.map(row => row.confirm)).toEqual([false, false, true]);
  expect(targets[2].score).toBe(0);
  await button(form, ui.save).click();
  await button(dialog(page, ui.manualEntry), ui.confirmReplace).click();
  await acknowledge(page, ui.entrySaved);
  expect(targets.map(row => row.score)).toEqual([77, 71, 89]);
  await button(scores, picker.close).click();
  change(0, 78);
  await selectFile(page, [csvRow(simpleA, 80), csvRow(simpleC, 0)]);
  const preview = dialog(page, ui.preview);
  await expect(preview).toContainText(ui.currentScore + ' 78');
  change(0, 93);
  const before = imports.length;
  await button(preview, ui.confirmReplace).click();
  await acknowledge(page, ui.previewRefreshed);
  expect(imports.length).toBe(before + 1);
  await expect(preview).toContainText(ui.currentScore + ' 93');
  await expect(preview).toContainText(ui.incomingScore + ' 0');
  expect(targets.map(row => row.score)).toEqual([93, 71, 89]);
  await button(preview, ui.confirmReplace).click();
  await acknowledge(page, ui.imported);
  expect(targets.map(row => row.score)).toEqual([80, 71, 0]);
});

test('objective interleaved reads preserve a manual draft and check the saved row', async ({ page }) => {
  const state = await setup(page);
  state.checkRevision = true;
  const { item, targets, imports } = state;
  await button(page, ui.manualEntry).click();
  const scores = dialog(page, ui.currentScore);
  await button(scores, ui.enterScore).click();
  const form = dialog(page, ui.openImport);
  await form.locator('input').fill('39');
  targets[0].score = 22;
  item.revision++;
  const reads = [];
  await page.route('**/api/listObjectiveScoreItems', async route => {
    if (item.revision === 4) { targets[2].score = 0; item.revision++; }
    reads.push(['list', item.revision]);
    await route.fallback();
  });
  await page.route('**/api/getObjectiveScoreOptions', async route => {
    if (item.revision === 6) { targets[1].score = 11; item.revision++; }
    reads.push(['scores', item.revision]);
    await route.fallback();
  });
  await button(form, ui.save).click();
  await acknowledge(page, ui.entryRefreshed);
  expect(reads).toEqual([['scores', 4], ['list', 5], ['scores', 5]]);
  expect(imports.map(row => row.confirm)).toEqual([false]);
  await expect(form.locator('input')).toHaveValue('39');
  await expect(form).toContainText(ui.currentScore + ' 0');
  await button(form, ui.save).click();
  await button(dialog(page, ui.manualEntry), ui.confirmReplace).click();
  await acknowledge(page, ui.entrySaved);
  expect(reads.slice(3)).toEqual([['list', 6], ['scores', 7], ['list', 7]]);
  expect(imports.map(row => [row.revision, row.confirm])).toEqual([[3, false], [5, false], [5, true]]);
  for (const [index, value] of [22, 11, 39].entries()) await expect(scores.locator('.objective-score').nth(index)).toContainText(ui.currentScore + ' ' + value);
});

for (const manual of [false, true]) test('objective interleaved reads pause ' + (manual ? 'manual saves' : 'file imports') + ' until scores match', async ({ page }) => {
  const state = await setup(page);
  state.checkRevision = true;
  const { item, targets, imports } = state;
  const form = dialog(page, manual ? ui.openImport : ui.preview);
  if (manual) {
    await button(page, ui.manualEntry).click();
    await button(dialog(page, ui.currentScore), ui.enterScore).click();
    await form.locator('input').fill('39');
  } else {
    await selectFile(page, [csvRow(simpleC, 39)]);
    await expect(form).toBeVisible();
  }
  const reads = [];
  await page.route('**/api/*ObjectiveScore*', async route => {
    const method = route.request().url().split('/').pop();
    if (method !== 'importObjectiveScores') {
      if (reads.length < 4) {
        targets[0].score++;
        item.revision++;
      }
      reads.push([method, item.revision]);
    }
    await route.fallback();
  });
  targets[1].score = 11;
  item.revision++;
  const submit = () => button(form, manual ? ui.save : ui.confirmImport).click();
  await submit();
  await acknowledge(page, ui.refreshUnstable);
  expect(reads).toEqual([['getObjectiveScoreOptions', 5], ['listObjectiveScoreItems', 6],
    ['getObjectiveScoreOptions', 7], ['listObjectiveScoreItems', 8]]);
  const attempts = manual ? [false] : [false, true];
  expect(imports.map(row => row.confirm)).toEqual(attempts);
  await submit();
  await acknowledge(page, manual ? ui.entryRefreshed : ui.previewRefreshed);
  expect(reads.slice(4)).toEqual([['getObjectiveScoreOptions', 8], ['listObjectiveScoreItems', 8]]);
  expect(imports.map(row => row.confirm)).toEqual(attempts);
  expect(targets[2].score).toBeNull();
  if (manual) await expect(form.locator('input')).toHaveValue('39');
  else await expect(form).toContainText(ui.incomingScore + ' 39');
  await submit();
  if (manual) await button(dialog(page, ui.manualEntry), ui.confirmSave).click();
  await acknowledge(page, manual ? ui.entrySaved : ui.imported);
  expect(imports.map(row => row.confirm)).toEqual([...attempts, ...(manual ? [false] : []), true]);
  expect(targets.map(row => row.score)).toEqual([64, 11, 39]);
});

test('objective shared scores reject a replacement assignee with the same visible details', async ({ page }) => {
  const state = await setup(page);
  state.checkRevision = true;
  await button(page, ui.manualEntry).click();
  await button(dialog(page, ui.currentScore), ui.enterScore).click();
  const form = dialog(page, ui.openImport);
  await form.locator('input').fill('89');
  state.item.revision++;
  state.targets[2].matchCode = 'R1234567890ABCDEF';
  await button(form, ui.save).click();
  await acknowledge(page, ui.changed);
  await expect(form).toHaveCount(0);
  await expect(dialog(page, ui.currentScore)).toHaveCount(0);
  expect(state.imports.map(row => row.confirm)).toEqual([false]);
  expect(state.targets[2].score).toBeNull();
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
    targetId: 'a', name: 'Alex', hasFinalScore: false, finalScore: null,
    expectedScorerCount: 0, submittedScorerCount: 0, objectiveItems: [
      { itemId: 'i1', name: 'A', score: 80, weight: 0.2, contributionScore: 16 },
      { itemId: 'i2', name: 'B', score: 0, weight: 1, contributionScore: 0 },
      { itemId: 'i3', name: 'C', score: null, weight: 1, contributionScore: null }
    ]
  }] });
  await page.goto('/web/admin?subApp=scoring&tab=results');
  await expect(page.locator('.result-rank-card')).toContainText(ui.missingResult);
  await page.locator('.result-rank-card').click();
  await expect(page.locator('.result-rank-card .scoring-progress')).toHaveCount(0);
  const list = page.locator('.objective-results .list-row');
  await expect(list).toHaveCount(3);
  await expect(list.nth(0)).toContainText(ui.weightedScore + ' 16');
  await expect(list.nth(1)).toContainText(ui.currentScore + ' 0');
  await expect(list.nth(2)).toContainText(ui.missing);
  const panel = page.locator('section').filter({ has: page.locator('.objective-results') }).last();
  await expect(panel.getByText(adminCopy.targetScoresTitle('Alex'), { exact: true })).toBeVisible();
  await expect(panel.locator('.objective-results .panel-head .chip')).toHaveText('3');
  await expect(panel.getByText(adminCopy.copy_600dad22eb)).toHaveCount(0);
  await expect(panel.locator('.scorer-results-heading')).toHaveCount(0);
  await button(panel, adminCopy.copy_8ec888d575).click();
  await expect(list).toHaveCount(0);
  await mock('getScoreResults', { targetRecordRows: [
    { scorerKey: 's', scorerName: 'Reviewer', status: 'pending' }
  ] });
  await page.locator('.result-rank-card').click();
  await expect(panel.locator('.scorer-results-heading strong')).toHaveText(adminCopy.copy_b9b9929aee);
  await expect(panel.locator('.scorer-results-heading .chip')).toHaveText('1');
  await expect(panel.locator('.result-record')).toContainText('Reviewer');
});

test('personal objective list hides empty progress and duplicate linked template titles', async ({ page }) => {
  await mockApi(page);
  const activity = { id: 'a1', name: 'Personal objective activity', targetKind: 'assignment' };
  const item = { id: 'empty', ruleId: 'r1', activityId: activity.id, name: 'Hours', templateName: 'Hours',
    canImport: true, targetCount: 0, importedCount: 0, targetIds: [], weight: 1, revision: 1 };
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list: [] } }));
  await page.route('**/api/listObjectiveScoreItems', route => route.fulfill({ json: { status: 'success', activities: [activity], items: [
    item, { ...item, id: 'history', recordedCount: 1 }, { ...item, id: 'pending', targetCount: 2, name: 'Service', templateName: 'Form' },
    { ...item, id: 'done', targetCount: 2, importedCount: 2, name: 'Planning' }
  ] } }));
  await page.route('**/api/getObjectiveScoreOptions', route => route.fulfill({ json: { status: 'success', revision: 1, targets: [] } }));
  await page.goto('/web/scoring/tasks');
  await expect(page.getByRole('tabpanel', { name: ui.title })).toBeVisible();
  await expect(objectiveTab(page)).toHaveCount(0);
  const rows = page.locator('.objective-item');
  await expect(rows).toHaveCount(3);
  const empty = rows.filter({ hasText: 'Hours' }).filter({ hasNotText: 'Planning' });
  await expect(empty.getByText('Hours', { exact: true })).toHaveCount(1);
  await expect(empty).not.toContainText(ui.progress(0, 0));
  const templateName = rows.filter({ hasText: 'Service' }).getByText('Form', { exact: true });
  await expect(templateName).toBeVisible();
  await expect(templateName).not.toHaveClass(/\bchip\b/);
  await expect(templateName).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(rows.locator('.chip-blue').filter({ hasText: ui.progress(0, 2) })).toBeVisible();
  await expect(rows.locator('.chip-green').filter({ hasText: ui.progress(2, 2) })).toBeVisible();
  await button(empty, ui.manualEntry).click();
  await expect(page.getByText(ui.noTargets, { exact: true })).toBeVisible();
});

test('objective business tab keeps the subjective activity and only lists personal imports', async ({ page }) => {
  await mockApi(page);
  const mock = (name, values) => page.route('**/api/' + name, route => route.fulfill({ json: { status: 'success', ...values } }));
  await mock('listAccessibleScoreActivities', { list: [{ id: 'subject', name: 'Subjective activity' }] });
  await mock('getRateTargets', { targets: [{ id: 'existing', name: 'History', scoreStatus: 'scored' }] });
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

test('only assigned items with targets or history open an objective panel', async ({ page }, info) => {
  await mockApi(page);
  const activity = { id: 'visible', name: 'Current activity' };
  const item = { id: 'empty', activityId: activity.id, name: 'Empty', canImport: true, targetCount: 0,
    categoryId: 'service', categoryName: 'Service', weight: 1, revision: 1 };
  const data = { activities: [activity], items: [item, { ...item, id: 'other', canImport: false, canManage: true, targetCount: 1 },
    { ...item, id: 'missing', activityId: 'hidden', targetCount: 1 }] };
  const mock = (name, result) => page.route('**/api/' + name, route => route.fulfill({ json: { status: 'success', ...result } }));
  await mock('listAccessibleScoreActivities', { list: [activity] });
  await mock('getRateTargets', { targets: [{ id: 'member', name: 'Previous rating', scoreStatus: 'scored' }], canScore: false });
  await mock('getPublicResults', { status: 'not_published' });
  await mock('getPublicMeritList', { status: 'no_permission' });
  await mock('listObjectiveScoreItems', data);
  await page.goto('/web/scoring/tasks');
  await expect(page.locator('.target-card')).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.locator('.targets-card')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: info.outputPath('subjective-only.png'), animations: 'disabled' });
  data.items.push({ ...item, id: 'done', name: 'Completed', targetCount: 1, importedCount: 1 });
  await page.reload();
  await expect(page.getByRole('tab')).toHaveText([home.text.scoring, ui.title]);
  const tabY = () => objectiveTab(page).evaluate(async el => {
    const animations = document.getAnimations().filter(animation => animation.effect?.target?.contains(el)
      && Number.isFinite(animation.effect.getComputedTiming().endTime));
    await Promise.allSettled(animations.map(animation => animation.finished));
    return el.getBoundingClientRect().top + scrollY;
  });
  const before = await tabY();
  await objectiveTab(page).click();
  await expect(page.locator('.objective-item')).toHaveCount(1);
  expect(await tabY()).toBeCloseTo(before);
  await expect(page.locator('.objective-item')).toContainText('Completed');
  await expect(page.locator('.objective-panel')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: info.outputPath('completed-objective.png'), animations: 'disabled' });
  await page.route('**/api/listObjectiveScoreItems', route => route.fulfill({ status: 403, json: { status: 'forbidden' } }));
  await button(page.locator('.objective-panel'), ui.refresh).click();
  await expect(page.locator('.target-card')).toBeVisible();
  await expect(page.locator('.objective-panel')).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

test('manual score returns to the first invalid input or select after the warning closes', async ({ page }, info) => {
  const state = await setup(page, { multi: true, longForm: true });
  const scores = dialog(page, ui.currentScore);
  await button(page, ui.manualEntry).click();
  await button(scores.locator('.objective-score').first(), ui.editScore).click();
  const form = dialog(page, ui.openImport);
  const fields = form.locator('.objective-question');
  await expect(fields).toHaveCount(14);
  const note = fields.first().locator('.soft');
  await expect(note).toHaveText(state.item.questions[0].scoreLabel, { useInnerText: true });
  await expect(note).toHaveCSS('white-space', 'pre-wrap');
  await expect(fields.nth(1).locator('.soft')).toHaveCount(0);
  expect(await note.evaluate(el => parseFloat(getComputedStyle(el).fontSize)
    < parseFloat(getComputedStyle(el.previousElementSibling).fontSize))).toBe(true);
  const first = fields.first().locator('input');
  const second = fields.nth(1).locator('select');
  await first.fill('32');
  await second.selectOption('');
  const last = fields.last().locator('input');
  await last.fill('15');
  for (const [index, field] of [first, second].entries()) {
    await last.scrollIntoViewIfNeeded();
    await button(form, ui.save).click();
    await acknowledge(page, ui.invalidAnswer(index + 1, 'Hours'));
    await page.screenshot({ path: info.outputPath('correction-' + index + '.png'), animations: 'disabled' });
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(state.imports).toHaveLength(0);
    if (!index) await first.fill('30');
    else await second.selectOption('50');
    await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  }
  await expect(last).toHaveValue('15');
  await button(form, ui.save).click();
  await button(dialog(page, ui.manualEntry), copy.common.cancel).click();
  expect(state.imports.map(row => row.confirm)).toEqual([false]);
  await expect(first).toHaveValue('30');
});

test('objective search uses the activity type and keeps assignment details in the correct row', async ({ page }, info) => {
  const state = await setup(page, { multi: true });
  Object.assign(state.targets[0], { assignmentId: 'a', department: 'Events', work_group: 'Events · Logistics',
    identityCategory: 'Leader', assignmentNatureLabel: 'Annual', label: 'Alex · Events · Logistics · Leader' });
  Object.assign(state.targets[1], { assignmentId: 'b', department: 'Teams', workGroup: 'Logistics', identity: 'Member' });
  await button(page, ui.manualEntry).click();
  const scores = dialog(page, ui.currentScore);
  const search = scores.getByRole('searchbox', { name: picker.searchPlaceholder });
  await expect(search).toHaveAttribute('placeholder', picker.searchPlaceholder);
  const rows = scores.locator('.objective-score');
  await search.fill('Logistics');
  await expect(rows).toHaveCount(2);
  await search.fill(' annual ');
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('.list-row-title')).toHaveText('Alex');
  await expectNamesOnly(rows);
  await expect(rows.locator('.assignment-tags .chip')).toHaveText(['Annual', 'Events', 'Logistics', 'Leader']);
  await page.screenshot({ path: info.outputPath('objective-role.png'), animations: 'disabled' });
  await button(rows.first(), ui.editScore).click();
  const manual = dialog(page, ui.openImport);
  await expect(manual.locator('.assignment-tags .chip')).toHaveText(['Annual', 'Events', 'Logistics', 'Leader']);
  await button(manual, ui.cancel).click();
  await expect(search).toHaveValue(' annual ');
  expect(state.imports).toHaveLength(0);
});

test('objective objects retain their name and description search', async ({ page }) => {
  const state = await setup(page, { object: true });
  Object.assign(state.targets[1], { description: 'Unique object description' });
  await button(page, ui.manualEntry).click();
  const scores = dialog(page, ui.currentScore);
  const search = scores.getByRole('searchbox', { name: ui.entrySearch });
  await expect(search).toHaveAttribute('placeholder', ui.entrySearch);
  await search.fill('missing');
  await expect(scores).toContainText(ui.noMatchingEntries);
  await search.fill('unique object');
  await expect(scores.locator('.objective-score')).toHaveCount(1);
  await expect(scores.locator('.objective-score .list-row-title')).toHaveText('Alex');
  await expectNamesOnly(scores);
  await expect(scores.locator('.objective-score')).toContainText('Unique object description');
  await expect(scores.locator('.assignment-tags')).toHaveCount(0);
});

test('objective manual and table entries replace one shared answer set with a single progress count', async ({ page }) => {
  const state = await setup(page, { multi: true });
  const scores = dialog(page, ui.currentScore);
  await button(page, ui.manualEntry).click();
  await scores.getByRole('searchbox').fill('missing');
  await expect(scores).toContainText(ui.noMatchingEntries);
  await scores.getByRole('searchbox').fill('Alex A');
  await expect(scores.locator('.objective-score')).toHaveCount(1);
  await button(scores.locator('.objective-score').first(), ui.editScore).click();
  const form = dialog(page, ui.openImport);
  await expect(form).toContainText('Alex');
  await expectNamesOnly(form);
  await expect(form.locator('input')).toHaveValue('20');
  await expect(form.locator('select')).toHaveValue('40');
  await form.locator('input').fill('32');
  await button(form, ui.save).click();
  await acknowledge(page, ui.invalidAnswer(1, 'Hours'));
  expect(state.imports).toHaveLength(0);
  await form.locator('input').fill('30');
  await form.locator('select').selectOption('50');
  await button(form, ui.save).click();
  await expect(dialog(page, ui.manualEntry)).toContainText(ui.manualConfirm('Alex', true));
  await expectNamesOnly(dialog(page, ui.manualEntry));
  await button(dialog(page, ui.manualEntry), copy.common.cancel).click();
  expect(state.imports.map(row => row.confirm)).toEqual([false]);
  await button(form, ui.save).click();
  await button(dialog(page, ui.manualEntry), ui.confirmReplace).click();
  await acknowledge(page, ui.entrySaved);
  expect(state.imports.at(-1).rows).toEqual([{ targetId: 'a', rowNumber: 2, answers: [30, 50], score: 80 }]);
  await expect(scores.locator('.objective-score').first()).toContainText('80');
  await button(scores, picker.close).click();
  const columns = [...memberColumns, ...questions.map((q, i) => ui.questionHeader(i + 1, q.question))].join(',');
  expect(await downloadTable(page, state.item)).toBe('\uFEFF' + [columns, csvRow(simpleA, '', ''),
    csvRow(simpleB, '', ''), csvRow(simpleC, '', '')].join('\r\n'));
  await selectFile(page, [csvRow(simpleA, 30, 40), csvRow(simpleB, 10, '')], 'empty.csv', columns);
  await acknowledge(page, ui.invalidAnswers(3, 2));
  await selectFile(page, [csvRow(simpleA, 30, 40), csvRow(simpleB, '', '')], 'second.csv', columns);
  await button(dialog(page, ui.preview), ui.confirmReplace).click();
  await acknowledge(page, ui.imported);
  expect(state.imports.at(-1).rows).toEqual([{ targetId: 'a', matchCode: codeA, rowNumber: 2, answers: [30, 40], score: 70 }]);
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

test('short dialog preserves toolbar focus, manual answer and both scroll positions', async ({ page }) => {
  const state = await setup(page, { multi: true });
  state.item.questions = Array.from({ length: 12 }, (_, index) => ({ ...questions[0], question:'Input '+index }));
  state.targets.unshift(...Array.from({ length: 12 }, (_, i) => ({ ...state.targets[0], id:'prior-'+i, label:'Previous '+i,
    matchCode: 'R' + String(i + 1).padStart(16, '0') })));
  await page.setViewportSize({ width: 568, height: 660 });
  await page.reload();
  await button(page, ui.manualEntry).click();
  const list = dialog(page, ui.currentScore);
  const search = list.getByRole('searchbox');
  await search.fill('o');
  const node = await search.elementHandle();
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(list.locator('.dialog-body .dialog-toolbar input')).toBeVisible();
  await expect(search).toBeFocused();
  expect(await node.evaluate(input => input.isConnected)).toBe(true);
  await expect(search).toHaveValue('o');
  await page.setViewportSize({ width: 568, height: 660 });
  await expect(list.locator('.dialog-body .dialog-toolbar input')).toHaveCount(0);
  await expect(search).toBeFocused();
  await search.fill('');
  await button(page, ui.enterScore).click();
  const form = dialog(page, ui.openImport);
  const input = form.locator('input').last();
  await expect(form.locator('input')).toHaveCount(12);
  await input.fill('35');
  const scroll = () => list.locator('.dialog-body').evaluate(el => el.scrollTop);
  const previousScroll = await scroll();
  expect(previousScroll).toBeGreaterThan(0);
  const body = form.locator('.dialog-body');
  const height = () => body.evaluate(el => el.clientHeight);
  const initial = await height();
  await page.setViewportSize({ width: 568, height: 320 });
  await expect.poll(height).toBeLessThan(initial);
  await expect.poll(() => input.evaluate(node => {
    const bounds = node.closest('.dialog-body').getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    return rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
  })).toBe(true);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('35');
  await expect(button(form, ui.cancel)).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 568, height: 660 });
  await expect.poll(height).toBe(initial);
  await expect.poll(scroll).toBe(previousScroll);
  await expect(input).toHaveValue('35');
  await button(form, ui.cancel).click();
  await expect(form).toHaveCount(0);
  await expect.poll(scroll).toBe(previousScroll);
  await expect(button(list, ui.enterScore)).toBeFocused();
  await list.locator('.dialog-header button').click();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  expect(state.imports).toHaveLength(0);
});

test('objective entry keeps role details and group labels stable through filtering', async ({ page }, info) => {
  const state = await setup(page, { multi: true });
  const raw = 'Events · Logistics';
  const distinct = picker.groupWithDepartment('Logistics', '');
  for (const [index, workGroup] of [raw, 'Logistics'].entries()) {
    const row = state.targets[index];
    const label = ['Alex', 'Leader', 'Events', workGroup].join(' · ');
    Object.assign(row, { assignmentId: row.id, department: 'Events', identity: 'Leader', workGroup,
      label, assignmentLabel: ['Leader', 'Events', workGroup, index ? 'Reserve' : 'Primary'].join(' · ') });
  }
  await button(page, ui.manualEntry).click();
  const scores = dialog(page, ui.currentScore);
  const search = scores.getByRole('searchbox');
  const rows = scores.locator('.objective-score');
  await search.fill('Alex');
  await expect(rows).toHaveCount(2);
  await scores.screenshot({ path: info.outputPath('group-directory.png') });
  await expect(rows.locator('.chip-green')).toHaveText([distinct, 'Logistics']);
  await expect(rows.locator('.chip-role')).toHaveText(['Primary', 'Reserve']);
  await search.fill(raw);
  await expect(rows).toHaveCount(1);
  await search.fill('primary');
  await expect(rows.locator('.chip-green')).toHaveText(distinct);
  await button(rows, ui.editScore).click();
  const form = dialog(page, ui.openImport);
  await expect(form.locator('.chip-green')).toHaveText(distinct);
  await expect(form.locator('.chip-role')).toHaveText('Primary');
  await form.screenshot({ path: info.outputPath('group-manual.png') });
  await button(form, ui.save).click();
  await button(dialog(page, ui.manualEntry), copy.common.cancel).click();
  expect(state.imports[0].rows[0].targetId).toBe('a');
});

test('objective preview keeps the full directory title and the custom label for a single imported row', async ({ page }, info) => {
  const state = await setup(page);
  const raw = 'Events · Logistics';
  const marked = picker.groupWithDepartment('Logistics', '');
  Object.assign(state.targets[0], { assignmentId: 'a', department: 'Events', workGroup: raw,
    label: 'Alex · Events · Logistics · Captain', assignmentLabel: 'Events · Logistics' });
  Object.assign(state.targets[1], { assignmentId: 'b', department: 'Events', workGroup: 'Logistics',
    label: 'Alex · Events · Logistics' });
  await selectFile(page, [csvRow(['Alex', 'Events', raw, '', '', '', codeA], 90)]);
  const preview = dialog(page, ui.preview);
  await expect(preview.locator('.objective-score')).toHaveCount(1);
  await expect(preview.locator('.assignment-tags .chip')).toHaveText(['Events', marked, 'Captain']);
  await preview.screenshot({ path: info.outputPath('group-preview.png') });
  expect(state.imports[0].rows).toEqual([{ targetId: 'a', matchCode: codeA, rowNumber: 2, score: 90 }]);
});
