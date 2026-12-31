import fileIO from '../../src/locales/zh-CN/shared/fileIO.js';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import scoreCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import messages from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/resultBehavior.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';
import copy from '../../src/locales/zh-CN/index.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import dashboardCopy from '../../src/locales/zh-CN/shared/scoreDashboard.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
const target = (id, name, score, department = 'Department A') => ({ id, targetId: id, name, finalScore: score, department, identity: 'Identity A', workGroup: department === 'Department A' ? 'Group A' : '', expectedScorerCount: 2, submittedScorerCount: 1 });
async function setup(page) {
  await page.addInitScript(()=>{window.showSaveFilePicker=undefined;});
  await mockApi(page, { activeContextId: 'ctx-admin' });
  const state = { requests: [], writes: [], exports: [], fail: '', reject: false, tooLarge: false, current: 'a1', revoked: false, permissions: { 'scoring.results': true, 'scoring.results_export': true, 'scoring.results_revoke': true, 'scoring.activities': true }, gate: null, readGate: null, count: 2 };
  const fulfill = (route, json) => route.fulfill({ json });
  await page.route('**/api/getMyAdminPermissions', route => fulfill(route, { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: state.permissions }));
  await page.route('**/api/getCurrentScoreActivity', route => fulfill(route, { status: 'success', activity: state.current ? { id: state.current, name: 'Activity ' + state.current } : null }));
  await page.route('**/api/listAccessibleScoreActivities', route => fulfill(route, { status: 'success', list: state.current ? [{ id: state.current, name: 'Activity ' + state.current, isCurrent: true, targetKind: 'person' }] : [] }));
  await page.route('**/api/listDepartments', route => fulfill(route, { status: 'success', departments: [{ id: 'd1', name: 'Department A' }, { id: 'd2', name: 'Department B' }] }));
  await page.route('**/api/listIdentities', route => fulfill(route, { status: 'success', identities: [{ id: 'i1', name: 'Identity A' }] }));
  await page.route('**/api/listWorkGroups', route => fulfill(route, { status: 'success', workGroups: [{ id: 'g1', name: 'Group A', departmentId: 'd1' }, { id: 'g2', name: 'Group B', departmentId: 'd2' }] }));
  await page.route('**/api/getScoreResults', async route => {
    const body = route.request().postDataJSON(); state.requests.push(body); if (state.readGate) await state.readGate;
    if (state.fail === body.dataType) return fulfill(route, { status: 'forbidden', message: 'Result read failed' });
    const stats = { unknownRatio: state.unknownRatio, totalMembers: 2, scoredMembers: state.revoked ? 0 : 1, recordCount: state.revoked ? 0 : 1, completedMembers: state.revoked ? 0 : 1 };
    if (body.dataType === 'overview') return fulfill(route, { status: 'success', stats, overviewRows: state.rows || Array.from({ length: state.count }, (_, index) => target('p' + (index + 1), index ? 'Alice ' + index : 'Zed', index ? 60 : state.revoked ? 0 : 90, index ? 'Department B' : 'Department A')) });
    if (body.dataType === 'targetRecords') return fulfill(route, { status: 'success', targetRecordRows: [{ scorerKey: 's1', scorerName: 'Scorer One', recordId: state.revoked ? '' : 'r1', status: state.revoked ? 'pending' : 'completed', statusText: state.revoked ? messages.copy_8d112a0e5f : messages.copy_2220286f1c, scorerDepartment: 'Department A', scorerIdentityCategory: 'Identity A', scorerWorkGroup: state.roleGroup || 'Group A', submittedAt: state.revoked ? '' : '2026-01-02T03:04:05.000Z' }, { scorerKey: 's2', scorerName: 'Scorer Two', status: 'pending', statusText: messages.copy_8d112a0e5f, scorerHistoricalAssignmentUnavailable: true }] });
    if (body.dataType === 'completion') return fulfill(route, { status: 'success', stats, completionBoards: { departments: [{ groupName: 'Department A', memberCount: 2, completedCount: state.revoked ? 0 : 1 }, { groupName: 'Department B', memberCount: 0, completedCount: 0 }] }, scorerCompletionRows: [{ scorerKey: 's1', scorerName: 'Scorer One', identity: 'Identity A', workGroup: state.roleGroup || 'Group A', expectedCount: 1, submittedCount: state.revoked ? 0 : 1 }] });
    if (body.dataType === 'scorerTargets') return fulfill(route, { status: 'success', scorerTargetRows: [{ targetId: 'p1', targetName: 'Zed', targetDepartment: 'Department A', targetIdentityCategory: 'Identity A', targetWorkGroup: state.roleGroup || 'Group A', recordId: state.revoked ? '' : 'r1', status: state.revoked ? 'pending' : 'submitted', statusText: state.revoked ? messages.copy_8d112a0e5f : messages.copy_2220286f1c }] });
    if (body.dataType === 'recordDetail') return fulfill(route, { status: 'success', recordDetail: { recordId: 'r1', scorer: { name: 'Scorer One' }, target: { name: 'Zed' }, submittedAt: '2026-01-02T03:04:05.000Z', templates: [{ templateId: 't1', templateName: 'Template A', score: 80, weight: 2, weightedScore: 160, unknownCount: 1, questions: Array.from({ length: 18 }, (_, index) => ({ questionIndex: index, question: 'Question ' + (index + 1), score: index === 0 ? 0 : index === 1 ? null : 5, isUnknown: index === 1, allowUnknown: true, weight: 1, maxValue: 10, scoreLabel: 'Description\nwith lines', expanded: false })) }] } });
    throw new Error('Unexpected result request');
  });
  await page.route('**/api/revokeScoreRecord', async route => { state.writes.push(route.request().postDataJSON()); if (state.gate) await state.gate; if (state.reject) return fulfill(route, { status: 'conflict', message: 'Revoke rejected' }); state.revoked = true; return fulfill(route, { status: 'success' }); });
  await page.route('**/api/exportScoreResults', route => { state.exports.push(route.request().postDataJSON()); return fulfill(route, state.tooLarge ? { status: 'too_large', rowCount: 96082, maxAllowed: 50000 } : state.reject ? { status: 'conflict', message: 'Export rejected' } : { status: 'success', fileName: 'Results', fileContent: 'UEsDBAo=', extension: 'xlsx' }); });
  return state;
}
async function open(page) { await page.goto('/web/admin?subApp=scoring&tab=results'); await expect(page.locator('.result-rank-card').first()).toBeEnabled(); }
async function detail(page) { await page.locator('.result-rank-card').filter({ hasText: 'Zed' }).click(); await page.getByRole('button').filter({ hasText: 'Scorer One' }).click(); await expect(page.getByRole('dialog', { name: ui.copy_0e17af2227 })).toBeVisible(); }
const recordDialog = page => page.getByRole('dialog', { name: ui.copy_0e17af2227 });
const refresh = page => page.getByRole('button', { name: ui.copy_e15d9ac2ee, exact: true });

test('unknown answer limits keep each scope and percentage only once', async ({ page }) => {
  const state = await setup(page);
  const row = { templateId: 'template-a', templateName: 'Template A', unknownCount: 1, unknownEligibleCount: 10 };
  state.unknownRatio = {
    templates: [
      { ...row, scopes: [
        { scopeType: 'all_scorers', maxPercent: 30 },
        { scopeType: 'scorer_category', maxPercent: 20 },
        { scopeType: 'record', maxPercent: 10 }
      ] },
      { ...row, scopes: [
        { scopeType: 'record', maxPercent: '10' },
        { scopeType: 'all_scorers', maxPercent: 20 },
        { scopeType: 'scorer_total', maxPercent: 5 }
      ] }
    ],
    policies: [{ policyId: 'activity', scopeType: 'scorer_activity_total', maxPercent: 15,
      unknownCount: 2, unknownEligibleCount: 20, unknownPercent: 10, scorerCount: 2 }]
  };
  await open(page);
  const { scopes, policy } = extension.unknownRatio;
  const cards = page.locator('.dashboard-card .unknown-summary article');
  await expect(page.locator('.unknown-summary')).toHaveCount(0);
  const requests = state.requests.length;
  await page.getByRole('button', { name: dashboardCopy.tabs.unknown, exact: true }).click();
  await expect(cards).toHaveCount(1);
  const main = page.locator('.dashboard-overview');
  await expect(main.locator('.dashboard-focus span')).toHaveText(row.templateName);
  await expect(main.locator('.dashboard-ring')).toHaveText('10%');
  await expect(main.locator('.dashboard-metrics dd')).toHaveText(['2', '20']);
  await expect(page.locator('.unknown-summary')).not.toContainText(row.templateName);
  await expect(cards.first().locator('.panel-head strong').first()).toHaveText(dashboardCopy.unknownActivity);
  await expect(cards.first().locator('.chip-blue')).toHaveText(policy.summary.scorerActivityTotal({ maxPercent: 15 }));
  await expect(cards.first()).toContainText(dashboardCopy.unknownActivityNote);
  await expect(cards.first()).toContainText(dashboardCopy.comparison.ratioSample(0, 2));
  await expect(main.locator('.chip-blue')).toHaveText([
    scopes.record + ' ≤ 10%', scopes.scorer_category + ' ≤ 20%', scopes.all_scorers + ' ≤ 20%', scopes.all_scorers + ' ≤ 30%'
  ]);
  expect(await cards.last().evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await main.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(state.requests).toHaveLength(requests);
});

test('object results filter and export by source and group without person links', async ({ page }) => {
  const state = await setup(page);
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list: [{ id: 'objects', name: 'Venue review', targetKind: 'object', isCurrent: true }] } }));
  await page.route('**/api/getScoreResults', route => {
    state.requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'success', activity: { id: 'objects', targetKind: 'object' }, stats: { totalMembers: 1, scoredMembers: 1, recordCount: 1, completedMembers: 1 }, overviewRows: [{ id: 'object-1', targetId: 'object-1', objectId: 'object-1', targetKind: 'object', name: 'Hall', groupName: 'Rooms', sourceType: 'venue.resources', finalScore: 90, expectedScorerCount: 1, submittedScorerCount: 1 }], filterOptions: { objectGroups: ['Rooms'], sourceTypes: ['venue.resources'] } } });
  });
  await open(page);
  await expect(page.locator('.result-rank-card .person-link')).toHaveCount(0);
  await expect(page.locator('.result-rank-card')).toContainText('Hall');
  await expect(page.locator('.result-rank-card .progress-count')).toHaveText('1/1 (100%)');
  const sort = page.getByLabel(ui.copy_caeab5d89c, { exact: true });
  await expect(sort.locator('option')).toHaveCount(2);
  await sort.selectOption('name_asc');
  await expect(sort.locator('..').locator('.wrapping-select-value')).toHaveText(ui.copy_99f2be3030);
  await page.getByLabel(extension.objectGroup, { exact: true }).selectOption('Rooms');
  await page.getByLabel(extension.objectSource, { exact: true }).selectOption('venue.resources');
  await expect.poll(() => state.requests.at(-1)?.filters).toEqual({ groupName: 'Rooms', sourceType: 'venue.resources' });
  await page.getByRole('button', { name: ui.copy_03f903662b, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: messages.copy_7ffcbc33aa }).click();
  await expect.poll(() => state.exports.length).toBe(1);
  expect(state.exports[0]).toMatchObject({ activityId: 'objects', reportType: 'overview', filters: { groupName: 'Rooms', sourceType: 'venue.resources' } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const scoped of [false, true]) {
  test('object report exports drop filters hidden by a view change (' + (scoped ? 'scoped' : 'legacy') + ')', async ({ page }) => {
    const state = await setup(page);
    const all = messages.copy_31d4595959;
    if (scoped) {
      const capabilities = ['scoring.results.read', 'scoring.tasks.read', 'scoring.results.export', 'scoring.tasks.export'];
      await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
        status: 'success', mode: 'enforced', organizationId: 'org-1', contextId: 'ctx-admin',
        role: 'admin', capabilities, grantedCapabilities: capabilities
      } }));
    }
    await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: {
      status: 'success', list: [{ id: 'objects', name: 'Venue review', targetKind: 'object', isCurrent: true }]
    } }));
    state.rows = [{ id: 'room', targetId: 'room', name: 'Hall', groupName: 'Rooms', sourceType: 'venue.resources' }];
    await page.route('**/api/getScoreResults', route => {
      const body = route.request().postDataJSON();
      if (body.dataType !== 'completion') return route.fallback();
      state.requests.push(body);
      return route.fulfill({ json: { status: 'success', stats: { totalMembers: 1 },
        scorerCompletionRows: [{ department: 'Department A', identity: 'Identity A', workGroup: 'Group A' }],
        completionBoards: { departments: [{ groupName: 'Department A', memberCount: 1, completedCount: 0 }] }
      } });
    });
    const select = name => page.getByLabel(name, { exact: true });
    const mode = select(ui.copy_27d5123777);
    async function checkExport(label, reportType, filters) {
      await page.getByRole('button', { name: label, exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: messages.copy_7ffcbc33aa }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('dialog', { name: fileIO.output }).getByRole('button', { name: fileIO.save, exact: true }).click();
      await download;
      expect(state.exports.at(-1).reportType).toBe(reportType);
      expect(state.exports.at(-1).filters).toEqual(filters);
    }
    await open(page);
    await select(extension.objectGroup).selectOption('Rooms');
    await select(extension.objectSource).selectOption('venue.resources');
    await checkExport(ui.copy_8b73330188, 'detail', { groupName: 'Rooms', sourceType: 'venue.resources' });
    await mode.selectOption('completion');
    await select(ui.copy_7ee1272d5b).selectOption('Department A');
    await select(ui.copy_c1965e0690).selectOption('Identity A');
    await select(ui.copy_303b7a8611).selectOption('Group A');
    await checkExport(ui.copy_779db553f1, 'completion', { department: 'Department A', identity: 'Identity A', workGroup: 'Group A' });
    await checkExport(ui.copy_03f903662b, 'overview', { groupName: all, sourceType: all });
    await checkExport(ui.copy_8b73330188, 'detail', { groupName: all, sourceType: all });
    await mode.selectOption('overview');
    await expect(select(extension.objectGroup)).toHaveValue(all);
    await expect(select(extension.objectSource)).toHaveValue(all);
    await checkExport(ui.copy_779db553f1, 'completion', { department: all, identity: all, workGroup: all });
    await mode.selectOption('completion');
    await expect(select(ui.copy_7ee1272d5b)).toHaveValue(all);
    await expect(select(ui.copy_c1965e0690)).toHaveValue(all);
    await expect(select(ui.copy_303b7a8611)).toHaveValue(all);
  });
}

test('refresh replaces a personnel-only sort when only object activities remain', async ({ page }) => {
  await setup(page);
  await open(page);
  const sort = page.getByLabel(ui.copy_caeab5d89c, { exact: true });
  await sort.selectOption('workGroup_asc');
  await expect(sort).toBeEnabled();
  const activity = { id: 'objects', name: 'Objects', targetKind: 'object', isCurrent: true };
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list: [activity] } }));
  await page.route('**/api/getScoreResults', route => route.fulfill({ json: {
    status: 'success', activity, stats: { totalMembers: 2, scoredMembers: 2, recordCount: 2, completedMembers: 2 },
    overviewRows: [
      { id: 'a', targetId: 'a', targetKind: 'object', name: 'Alpha', finalScore: 76 },
      { id: 'b', targetId: 'b', targetKind: 'object', name: 'Beta', finalScore: 91 }
    ]
  } }));
  await refresh(page).click();
  await expect(sort.locator('option')).toHaveCount(2);
  await expect(sort).toHaveValue('score_desc');
  await expect(sort.locator('..').locator('.wrapping-select-value')).toHaveText(ui.copy_60c630a885);
  await expect(page.locator('.result-rank-card').first()).toContainText('Beta');
  await sort.selectOption('name_asc');
  await refresh(page).click();
  await expect(sort).toHaveValue('name_asc');
  await expect(page.locator('.result-rank-card').first()).toContainText('Alpha');
});

test('authorized results retain department choices, distinguish same-name groups and drop revoked options on refresh', async ({ page }, info) => {
  const state = await setup(page);
  const all = messages.copy_31d4595959;
  const capabilities = ['scoring.results.read', 'scoring.tasks.read'];
  const dictionaries = [];
  const respond = (route, result) => route.fulfill({ json: { status:'success', ...result } });
  await page.route('**/api/getCurrentAuthorizationAccess', route => respond(route, {
    mode:'enforced', organizationId:'org-1', contextId:'ctx-admin', role:'admin', capabilities, grantedCapabilities:capabilities
  }));
  for (const name of ['listDepartments', 'listIdentities', 'listWorkGroups']) {
    await page.route('**/api/' + name, route => { dictionaries.push(name); return route.abort(); });
  }
  let rows = [
    { ...target('a','Alice',90), workGroup:'Planning' },
    { ...target('b','Bob',88,'Department B'), workGroup:'Planning', identity:'Identity B' },
    { ...target('c','Casey',85,'Department B'), workGroup:'Planning' },
    { ...target('d','Dana',84,'Department B'), workGroup:'Press' }
  ];
  await page.route('**/api/getScoreResults', route => {
    const body = route.request().postDataJSON();
    state.requests.push(body);
    if (state.fail === body.dataType) return respond(route,{ status:'forbidden' });
    const matched = rows.filter(row => Object.entries(body.filters).every(([key,value]) => value === all || row[key] === value));
    const stats = { totalMembers:matched.length, recordCount:77 };
    if (body.dataType === 'completion') return respond(route, { stats, scorerCompletionRows:[{ department:'Scorers', identity:'Reviewer', workGroup:'Team' }], completionBoards:{ departments:[] } });
    return respond(route, { stats, overviewRows:matched });
  });
  await open(page);
  const department = page.getByLabel(ui.copy_7ee1272d5b,{exact:true});
  const group = page.getByLabel(ui.copy_303b7a8611,{exact:true});
  const identity = page.getByLabel(ui.copy_c1965e0690,{exact:true});
  const cards = page.locator('.result-rank-card');
  await expect(group).toBeEnabled();
  await expect(group.locator('optgroup[label="Department A"] option')).toHaveText('Planning');
  await expect(group.locator('optgroup[label="Department B"] option')).toHaveText(['Planning','Press']);
  await group.selectOption(await group.locator('optgroup[label="Department B"] option').first().elementHandle());
  await expect(cards).toHaveCount(2);
  await expect(department).toHaveValue('Department B');
  await expect(group).toHaveValue('Planning');
  await expect(group.locator('..').locator('.wrapping-select-value')).toHaveText('Planning');
  await expect(department.locator('..').locator('.wrapping-select-value')).toHaveText('Department B');
  await expect(group.locator('option')).toHaveText([all,'Planning','Press']);
  await expect(page.locator('.result-summary')).toContainText('77');
  expect(state.requests.at(-1).filters).toEqual({ department:'Department B', identity:all, workGroup:'Planning' });
  expect(state.requests).toHaveLength(2);
  await department.selectOption('Department A');
  await expect(cards).toHaveCount(1);
  await expect(group).toHaveValue(all);
  await expect(identity.locator('option')).toHaveText([all,'Identity A','Identity B']);
  await expect(department.locator('option')).toHaveText([all,'Department A','Department B']);
  await department.selectOption('Department B');
  await expect(cards).toHaveCount(3);
  await group.selectOption('Press');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Dana');
  await page.locator('.result-fields').screenshot({path:info.outputPath('result-group.png'),scale:'css'});
  expect(state.requests).toHaveLength(5);
  await identity.selectOption('Identity B');
  await expect(cards).toHaveCount(0);
  await expect(group).toHaveValue('Press');
  await expect(department).toHaveValue('Department B');
  await identity.selectOption(all);
  await expect(cards).toContainText('Dana');
  await expect(group).toHaveValue('Press');
  rows = rows.slice(0,1);
  await refresh(page).click();
  await expect(cards).toContainText('Alice');
  await expect(department.locator('option')).toHaveText([all,'Department A']);
  await expect(group.locator('option')).toHaveText([all,'Planning']);
  await expect(department).toHaveValue(all);
  await expect(group).toHaveValue(all);
  await page.getByLabel(ui.copy_27d5123777,{exact:true}).selectOption('completion');
  await expect(group.locator('option')).toHaveText([all,'Team']);
  await expect(department.locator('option')).toHaveText([all,'Scorers']);
  state.fail = 'completion';
  await refresh(page).click();
  await expect(page.getByText(feedback.forbidden)).toBeVisible();
  await expect(group.locator('option')).toHaveText([all]);
  await expect(department.locator('option')).toHaveText([all]);
  state.fail = '';
  await refresh(page).click();
  await expect(group.locator('option')).toHaveText([all,'Team']);
  await page.getByLabel(ui.copy_27d5123777,{exact:true}).selectOption('overview');
  await expect(group.locator('option')).toHaveText([all,'Planning']);
  await department.selectOption('Department A');
  await expect(group).toBeEnabled();
  state.current = 'a2';
  rows = [{ ...target('x','Extra',90,'Department X'), workGroup:'New group' }];
  await refresh(page).click();
  await expect(group.locator('option')).toHaveText([all,'New group']);
  await expect(department.locator('option')).toHaveText([all,'Department X']);
  await expect(cards).toContainText('Extra');
  expect(state.requests.at(-1).activityId).toBe('a2');
  expect(state.requests.at(-1).filters.department).toBe(all);
  expect(dictionaries).toEqual([]);
  expect(state.writes).toEqual([]);
});

for (const targetKind of ['person', 'object']) {
  test('completion uses the activity target label for ' + targetKind, async ({ page }) => {
    await setup(page);
    await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: {
      status: 'success', list: [{ id: 'a1', name: 'Review', targetKind, isCurrent: true }]
    } }));
    await open(page);
    await page.getByLabel(ui.copy_27d5123777, { exact: true }).selectOption('completion');
    await page.locator('.result-board').filter({ hasText: 'Department A' }).click();
    await page.locator('.result-table-row').click();
    const label = targetKind === 'object' ? extension.targets : ui.copy_00ed459adb;
    await expect(page.locator('.scorer-target-head > strong').first()).toHaveText(label);
    await expect(page.locator('.scorer-target-row .cell-label').first()).toHaveText(label);
  });

  test('completion summary follows scorer rows for ' + targetKind + ' activities', async ({ page }) => {
    await setup(page);
    await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: {
      status: 'success', list: [{ id: 'a1', name: 'Review', targetKind, isCurrent: true }]
    } }));
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/getScoreResults', async route => {
      const { dataType } = route.request().postDataJSON();
      if (dataType === 'completion') {
        await gate;
        return route.fulfill({ json: { status: 'success',
          stats: { totalMembers: 2, completedMembers: 1, scoredMembers: 0, recordCount: 0 },
          scorerCompletionRows: [{ scorerKey: 'job-a', scorerName: 'Sam' }, { scorerKey: 'job-b', scorerName: 'Sam' }],
          completionBoards: { departments: [{ groupName: 'Reviewers', memberCount: 2, completedCount: 1 }] }
        } });
      }
      return route.fulfill({ json: { status: 'success',
        stats: { totalMembers: 5, scoredMembers: 3, recordCount: 7, completedMembers: 1 },
        overviewRows: [target('t', 'Target', 88)]
      } });
    });
    await open(page);
    const selector = page.getByLabel(ui.copy_27d5123777, { exact: true });
    const summary = page.locator('.result-summary');
    const labels = summary.locator('.muted');
    const counts = summary.locator('.stat-value');
    const overview = [targetKind === 'object' ? extension.objectTotal : dashboardCopy.targetTotal,
      targetKind === 'object' ? extension.objectScored : dashboardCopy.targetScored, ui.copy_4b11a94d96, dashboardCopy.scoringCompleted];
    await expect(labels).toHaveText(overview);
    await expect(counts).toHaveText(['5', '3', '7', '1']);
    for (const label of [ui.copy_03f903662b, ui.copy_8b73330188, ui.copy_779db553f1]) {
      await expect(page.getByText(label, { exact: true })).toHaveCount(1);
    }
    try {
      await selector.selectOption('completion');
      await expect(counts).toHaveCount(0);
    } finally { release(); }
    await expect(labels).toHaveText([dashboardCopy.scorerTotal, dashboardCopy.scorerDone]);
    await expect(counts).toHaveText(['2', '1']);
    await expect(page.locator('.result-panel').getByText(ui.copy_1a978b0d52, { exact: true })).toBeVisible();
    await expect(page.getByLabel(ui.copy_caeab5d89c, { exact: true })).toHaveCount(0);
    await selector.selectOption('overview');
    await expect(labels).toHaveText(overview);
    await expect(counts).toHaveText(['5', '3', '7', '1']);
    await expect(page.getByLabel(ui.copy_caeab5d89c, { exact: true })).toBeEnabled();
  });
}

test('native result views, sorting and filters use original parameters and preserve statistics layout', async ({ page }) => {
  const state = await setup(page); await open(page);
  await expect(page.locator('.scoring-activity-select')).toHaveCount(1);
  await expect(page.locator('.scoring-activity-select .section-title')).toHaveText(extension.activitySelect);
  await expect(page.getByText(ui.copy_22123f353c, { exact: true })).toHaveCount(0);
  expect(state.requests[0]).toEqual({ activityId: 'a1', timezone: 8, dataType: 'overview', nocache: true, filters: { department: messages.copy_31d4595959, identity: messages.copy_31d4595959, workGroup: messages.copy_31d4595959 } });
  await expect(page.getByLabel(ui.copy_27d5123777).locator('option')).toHaveCount(2);
  const sort = page.getByLabel(ui.copy_caeab5d89c, { exact: true });
  const selected = sort.locator('..').locator('.wrapping-select-value');
  await expect(sort.locator('option')).toHaveCount(4);
  await expect(selected).toHaveText(ui.copy_60c630a885);
  await expect(sort.locator('..').locator('.wrapping-select-arrow')).toBeVisible();
  await sort.selectOption('name_asc');
  await expect(selected).toHaveText(ui.copy_99f2be3030);
  await expect(page.locator('.result-rank-card').first()).toContainText('Alice');
  await page.getByLabel(ui.copy_7ee1272d5b).selectOption('Department A'); await expect(page.locator('.result-rank-card')).toHaveCount(1);
  await page.getByLabel(ui.copy_303b7a8611).selectOption('Group A'); await expect.poll(() => state.requests.at(-1).filters.workGroup).toBe('Group A');
  for (const dataType of ['completion', 'overview']) {
    await page.getByLabel(ui.copy_27d5123777, { exact: true }).selectOption(dataType);
    await expect.poll(() => state.requests.at(-1)).toMatchObject({
      dataType, filters: { department: 'Department A', workGroup: 'Group A' }
    });
  }
  await page.getByLabel(ui.copy_7ee1272d5b).selectOption('Department B'); await expect.poll(() => state.requests.at(-1).filters.workGroup).toBe(messages.copy_31d4595959);
  expect(await page.locator('.result-summary').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(2);
});

test('reorder only the current complete result list, and never extend its age', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-30T00:00:00Z'));
  const state = await setup(page);
  await open(page);
  const sort = page.getByLabel(ui.copy_caeab5d89c, { exact: true });
  const first = page.locator('.result-rank-card').first();
  const reads = () => state.requests.filter(row => row.dataType === 'overview');
  await page.clock.setFixedTime(new Date('2026-12-30T00:00:04Z'));
  for (const mode of ['name_asc', 'department_asc', 'workGroup_asc', 'score_desc']) {
    await sort.selectOption(mode);
    await expect(sort).toHaveValue(mode);
    await expect(first).toContainText(mode === 'name_asc' || mode === 'workGroup_asc' ? 'Alice' : 'Zed');
    await expect(page.locator('.rank-gold')).toContainText('Zed');
    expect(reads()).toHaveLength(1);
  }
  await page.clock.setFixedTime(new Date('2026-12-30T00:00:05Z'));
  state.rows = [target('a', 'Anne', 88), target('b', 'Brian', 78)];
  await sort.selectOption('name_asc');
  await expect(first).toContainText('Anne');
  expect(reads()).toHaveLength(2);
  state.rows = [target('a', 'Anne', 81)];
  await refresh(page).click();
  await expect(first).toContainText('81.000');
  await expect(page.locator('.rank-gold')).toHaveCount(0);
  expect(reads().at(-1).nocache).toBe(true);
  state.rows = [target('a', 'Anne', 81), target('b', 'Brian', 98)];
  await sort.selectOption('score_desc');
  await expect(first).toContainText('Brian');
  expect(reads()).toHaveLength(4);
});

test('result medals follow filtered scores and only a new list order resets the scroll position', async ({ page }) => {
  await setup(page);
  const capabilities = ['scoring.results.read'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', organizationId: 'org-1', contextId: 'ctx-admin',
    role: 'admin', capabilities, grantedCapabilities: capabilities
  } }));
  const rows = [target('z', 'Zed', 98), target('y', 'Yvonne', 92.4, 'Department B'),
    ...Array.from({ length: 38 }, (_, i) => target('a' + i, 'Alice ' + i, 76.4 - i, i % 2 ? 'Department A' : 'Department B'))];
  await page.route('**/api/getScoreResults', route => {
    const { dataType, filters } = route.request().postDataJSON();
    if (dataType !== 'overview') return route.fallback();
    const visible = rows.filter(row => filters.department === messages.copy_31d4595959 || row.department === filters.department);
    const n = visible.length;
    return route.fulfill({ json: { status: 'success', overviewRows: visible,
      stats: { totalMembers: n, scoredMembers: n, recordCount: n, completedMembers: 0 } } });
  });
  await open(page);
  const list = page.locator('.result-scroll').first();
  const cards = list.locator('.result-rank-card');
  const gold = list.locator('.rank-gold');
  const sort = page.getByLabel(ui.copy_caeab5d89c, { exact: true });
  const top = () => list.evaluate(node => node.scrollTop);
  const bottom = async () => {
    await list.evaluate(node => { node.scrollTop = node.scrollHeight; });
    expect(await top()).toBeGreaterThan(0);
  };
  await expect(cards).toHaveCount(40);
  await expect(gold).toContainText('98.000');
  await bottom();
  await sort.selectOption('name_asc');
  await expect(cards.first()).toContainText('76.400');
  await expect(cards.first()).toHaveClass(/rank-bronze/);
  await expect(gold).toContainText('Zed');
  await expect.poll(top).toBe(0);
  await bottom();
  const before = await top();
  await gold.click();
  await expect(page.getByRole('button').filter({ hasText: 'Scorer One' })).toBeEnabled();
  await page.locator('.result-panel').getByRole('button', { name: ui.copy_8ec888d575, exact: true }).click();
  expect(await top()).toBe(before);
  await refresh(page).click();
  await expect(sort).toBeEnabled();
  expect(await top()).toBe(before);
  await page.getByLabel(ui.copy_7ee1272d5b, { exact: true }).selectOption('Department B');
  await expect(cards).toHaveCount(20);
  await expect(gold).toContainText('92.400');
  await expect.poll(top).toBe(0);
  await bottom();
  await sort.selectOption('score_desc');
  await expect(cards.first()).toHaveClass(/rank-gold/);
  await expect.poll(top).toBe(0);
});

test('no final score explains missing evaluations without treating a non-100 percent weight sum as an error', async ({ page }) => {
  const state = await setup(page);
  state.rows = [
    target('p-score', 'Zed', 90),
    { ...target('p-eval', 'Evaluation Missing', null), hasFinalScore: false, finalScore: null, finalScoreStatus: 'evaluations_incomplete', missingComponentCount: 1 }
  ];
  for (const width of [375, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const evaluationCard = page.locator('.result-rank-card').filter({ hasText: 'Evaluation Missing' });
    await expect(evaluationCard).toContainText(extension.unknownRatio.results.evaluationsIncomplete({ evaluationCount: 1 }));
    await expect(evaluationCard).not.toContainText('权重合计');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('.result-no-score-reason').evaluateAll(elements => elements.every(element => element.scrollWidth <= element.clientWidth))).toBe(true);
  }
});

test('expanded last score explanation and the scorer group stay readable', async ({page}) => {
  await setup(page);
  await open(page);
  await detail(page);
  const question = recordDialog(page).locator('.detail-question').last();
  await question.getByRole('button').click();
  await expect(question.locator('.score-label-box')).toBeInViewport({ratio:0.99});
  await expect(question.locator('.score-label-box')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Escape');
  await expect(page.locator('.result-record .chip-green').filter({hasText:'Group A'})).toBeVisible();
});

test('detail keeps the selected same-name role and separates all unknown from zero', async ({ page }, info) => {
  await setup(page);
  const rows = ['A', 'B'].map(id => ({
    scorerKey: id, scorerName: 'Alex', recordId: 'r' + id, status: 'completed', statusText: messages.copy_2220286f1c,
    scorerDepartment: 'Department ' + id, scorerWorkGroup: 'Team ' + id, scorerIdentity: 'Role ' + id
  }));
  const unknown = { questionIndex: 1, question: 'First', score: 0, isUnknown: true, allowUnknown: true, weight: 1, maxValue: 10 };
  const zero = { ...unknown, questionIndex: 2, question: 'Second', isUnknown: false };
  const templates = [[[unknown], 1], [[zero], 0], [[unknown, zero], 1], [[unknown], 0], [[zero], 1], [[], 0], [[{ ...zero, weight: 0.75 }, unknown], 1]]
    .map(([questions, unknownCount], index) => ({
      templateId: 't' + index, templateName: 'Form ' + index, score: 0, weightedScore: 0, weight: 0.125,
      unknownCount, unknownEligibleCount: questions.length, questions
    }));
  await page.route('**/api/getScoreResults', route => {
    const { dataType, recordId } = route.request().postDataJSON();
    if (dataType === 'targetRecords') return route.fulfill({ json: { status: 'success', targetRecordRows: rows } });
    if (dataType !== 'recordDetail') return route.fallback();
    return route.fulfill({ json: { status: 'success', recordDetail: {
      recordId, scorer: { name: 'Alex' }, target: { name: 'Zed' }, templates
    } } });
  });
  await open(page);
  await page.locator('.result-rank-card').first().click();
  await page.locator('.result-record').nth(1).click();
  const dialog = recordDialog(page);
  await expect(dialog.locator('.record-summary .assignment-tags .chip')).toHaveText(['Department B', 'Team B', 'Role B']);
  const metrics = dialog.locator('.record-metrics');
  await expect(metrics).toHaveCount(templates.length);
  const ratio = max => scoreCopy.scoreRatio.replace('{value}', '0').replace('{max}', max);
  const fallback = scoreCopy.scoreValue.replace('{value}', '0');
  const scores = [extension.unknownRatio.fill.notScored, ratio(10), ratio(10), fallback, fallback, fallback, ratio(7.5)];
  for (let i = 0; i < templates.length; i++) {
    await expect(metrics.nth(i).locator(':scope > *')).toHaveCount(2);
    await expect(metrics.nth(i).locator('strong')).toHaveText([scores[i], '0.125']);
    const note = metrics.nth(i).locator('.record-score-note');
    if ([0, 2, 6].includes(i)) await expect(note).toHaveText(scoreCopy.unknownCountNote(1));
    else await expect(note).toHaveCount(0);
  }
  await page.screenshot({ path: info.outputPath('record-unknown.png') });
});

test('target and record details retain historical information, minute precision, labels and full scroll reach', async ({ page }, info) => {
  const state = await setup(page); await open(page); await detail(page);
  expect(state.requests.find(row => row.dataType === 'targetRecords')).toEqual({ activityId: 'a1', timezone: 8, dataType: 'targetRecords', targetId: 'p1' });
  expect(state.requests.find(row => row.dataType === 'recordDetail')).toEqual({ activityId: 'a1', timezone: 8, dataType: 'recordDetail', recordId: 'r1' });
  await expect(recordDialog(page).getByText('2026-01-02 11:04', { exact: true })).toBeVisible();
  const templateMetrics = recordDialog(page).locator('.record-metrics');
  await expect(templateMetrics.locator('.chip')).toHaveCount(2);
  await expect(templateMetrics.locator('strong')).toHaveText([scoreCopy.scoreRatio.replace('{value}', 80).replace('{max}', 170), '2']);
  await expect(templateMetrics.locator('.record-score-note')).toHaveText(scoreCopy.unknownCountNote(1));
  await expect(templateMetrics.locator(':scope > *')).toHaveCount(2);
  await expect(templateMetrics.locator(':scope > .chip-blue')).toContainText(ui.copy_4675a7e226);
  await expect(templateMetrics.locator(':scope > .chip-sky')).toContainText(ui.copy_30e235fb56);
  await templateMetrics.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('record-summary.png') });
  await expect(recordDialog(page).locator('.record-summary .assignment-tags')).toHaveCount(0);
  const questions = recordDialog(page).locator('.detail-question');
  await expect(questions.first().locator('.chip-blue')).toHaveText('0 / 10');
  await expect(questions.nth(1).locator('.chip-orange')).toHaveText(extension.unknownRatio.results.unknownSelected);
  await expect(questions.first().locator('.chip-sky')).toContainText(extension.unknownRatio.results.questionWeight);
  expect(await questions.first().evaluate(el => getComputedStyle(el).backgroundImage)).toContain('gradient');
  expect(await recordDialog(page).locator('.dialog-body').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const controls = await recordDialog(page).evaluate(element => { const body = element.querySelector('.dialog-body').getBoundingClientRect(); const revoke = element.querySelector('.btn-secondary').getBoundingClientRect(); const label = element.querySelector('.detail-question button').getBoundingClientRect(); return { body: body.width, revoke: revoke.width, label: label.width }; }); expect(controls.revoke).toBeLessThan(controls.body * 0.8); expect(controls.label).toBeLessThan(controls.body * 0.8);
  await recordDialog(page).getByRole('button', { name: ui.copy_b66760c55a }).first().click(); await expect(recordDialog(page).getByText('Description\nwith lines', { exact: true })).toBeVisible();
  await recordDialog(page).getByText('Question 18', { exact: true }).scrollIntoViewIfNeeded(); await expect(recordDialog(page).getByText('Question 18', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(messages.historicalAssignmentUnavailable, { exact: true })).toBeVisible();
  await expect(page.locator('.result-record').first().locator('.panel-head .chip-green')).toHaveText(messages.copy_2220286f1c);
  await expect(page.locator('.result-record').last().locator('.chip-orange')).toBeVisible();
  await expect(page.getByRole('button').filter({ hasText: 'Scorer Two' })).toBeDisabled();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('completion percentages and drill rows stay readable and clickable with unbroken names', async ({ page }, info) => {
  if (info.project.name === 'tablet') await page.setViewportSize({ width: 520, height: 920 });
  await setup(page);
  const long = 'InternationalCreativeEventPlanningAndCoordination'.repeat(2);
  const department = long + 'Department';
  await page.route('**/api/getScoreResults', route => {
    const { dataType } = route.request().postDataJSON();
    if (dataType === 'completion') return route.fulfill({ json: {
      status:'success', stats:{ totalMembers:2 },
      completionBoards:{ departments:[{ groupName:department, memberCount:2, completedCount:1 }] },
      scorerCompletionRows:[{ scorerKey:'s1', scorerName:long, identity:long, workGroup:long, expectedCount:1, submittedCount:1 }]
    } });
    if (dataType === 'scorerTargets') return route.fulfill({ json: {
      status:'success',
      scorerTargetRows:[{ targetId:'p1', targetName:long, targetDepartment:department, targetIdentityCategory:long,
        targetWorkGroup:long, status:'submitted', statusText:messages.copy_2220286f1c, recordId:'r1' }]
    } });
    return route.fallback();
  });
  await open(page);
  await page.getByLabel(ui.copy_27d5123777).selectOption('completion');
  const board = page.locator('.result-board');
  const percent = board.locator('.stat-value');
  await expect(percent).toHaveText('50%');
  expect(await percent.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  })).toBe(1);
  await board.click();
  for (const selector of ['.result-table-row', '.scorer-target-row']) {
    const row = page.locator(selector);
    await expect(row).toContainText(long);
    expect(await row.evaluate(element => [element, ...element.children].every(cell => cell.scrollWidth <= cell.clientWidth + 1))).toBe(true);
    if (page.viewportSize().width >= 520) {
      expect(await row.evaluate(element => {
        const header = element.parentElement.querySelector('.result-table-head, .scorer-target-head');
        return [...header.children].every((label, i) => {
          const range = document.createRange();
          range.selectNodeContents(label);
          return range.getClientRects().length === 1 && Math.abs(label.getBoundingClientRect().left - element.children[i].getBoundingClientRect().left) < 0.5;
        });
      })).toBe(true);
    }
    await row.click();
  }
  await expect(recordDialog(page).locator('.record-template')).toBeVisible();
});

test('results qualify legacy group labels consistently while filters keep the original value', async ({ page }) => {
  const state = await setup(page);
  const raw = 'Department A · Group A';
  const label = picker.groupWithDepartment('Group A');
  state.roleGroup = raw;
  state.rows = [{ ...target('p1', 'Zed', 90), workGroup: raw }, target('p2','Alice',80)];
  await page.route('**/api/listWorkGroups', route => route.fulfill({ json: { status:'success', workGroups:[
    {id:'g1',name:'Group A',departmentId:'d1'}, {id:'g2',name:raw,departmentId:'d1'}
  ] }}));
  await open(page);
  const group = page.getByLabel(ui.copy_303b7a8611);
  await expect(group.locator('option')).toHaveText([messages.copy_31d4595959, 'Group A', label]);
  await expect(page.locator('.result-rank-card .assignment-tags .chip-green')).toHaveText([label, 'Group A']);
  await page.locator('.result-rank-card').filter({hasText:'Zed'}).click();
  await expect(page.locator('.result-record .chip-green').filter({hasText:label})).toHaveCount(1);
  await group.selectOption({label});
  await expect.poll(() => state.requests.at(-1).filters.workGroup).toBe(raw);
  await expect(group).toHaveValue(raw);
  await page.getByLabel(ui.copy_27d5123777).selectOption('completion');
  await page.locator('.result-board').filter({hasText:'Department A'}).click();
  await expect(page.locator('.result-table-row .assignment-tags .chip-green')).toHaveText(label);
  await page.locator('.result-table-row').click();
  await expect(page.locator('.scorer-target-row .assignment-tags .chip-green')).toHaveText(label);
});

test('completion drills open original scorer target popup and refresh all facts after revoke', async ({ page }) => {
  const state = await setup(page); await open(page); await page.getByLabel(ui.copy_27d5123777).selectOption('completion'); await expect(page.locator('.result-board').first()).toContainText('Department B');
  await page.locator('.result-board').filter({ hasText: 'Department A' }).click();
  await expect(page.locator('.result-table-row .assignment-tags .chip-green')).toHaveText('Group A');
  await expect(page.locator('.result-table-row .assignment-tags .chip-sky')).toHaveText('Identity A');
  await page.locator('.result-table-row').click();
  await expect(page.locator('.scorer-target-row .assignment-tags .chip-blue')).toHaveText('Department A');
  await expect(page.locator('.scorer-target-row .assignment-tags .chip-green')).toHaveText('Group A');
  if (page.viewportSize().width < 520) {
    const tags = page.locator('.scorer-target-row .assignment-tags');
    expect(await tags.evaluate(group => [...group.children].some(child =>
      Math.abs(group.getBoundingClientRect().right - child.getBoundingClientRect().right) < 0.5))).toBe(true);
  }
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.getByRole('dialog').getByRole('button').filter({ hasText: 'Zed' }).click();
  expect(await page.locator('.result-board .progress-track').evaluateAll(elements => elements.every(element => Math.abs(element.getBoundingClientRect().height - 7) < 0.1))).toBe(true); expect(await page.locator('.result-table-row .progress-track').evaluate(element => element.getBoundingClientRect().height)).toBe(7);
  await recordDialog(page).getByRole('button', { name: ui.copy_96380cec9a }).click(); await page.getByRole('dialog', { name: messages.copy_a000713b84 }).getByRole('button', { name: messages.copy_d6c748ac95 }).click();
  await expect(recordDialog(page)).toHaveCount(0); await expect(page.locator('.result-table-row')).toContainText('0/1'); await expect(page.getByRole('dialog').getByRole('button').filter({ hasText: 'Zed' })).toBeDisabled();
  expect(state.writes).toEqual([{ recordId: 'r1' }]); expect(state.requests.filter(row => row.dataType === 'scorerTargets')).toHaveLength(2);
  expect(state.requests.find(row => row.departmentName)).toMatchObject({ departmentName: 'Department A', filters: { department: messages.copy_31d4595959 } });
});

test('revoke cancellation and business rejection preserve the detail and allow a single successful retry', async ({ page }) => {
  const state = await setup(page); await open(page); await detail(page); const revoke = recordDialog(page).getByRole('button', { name: ui.copy_96380cec9a });
  await revoke.click(); await expect(page.getByRole('dialog', { name: messages.copy_a000713b84 })).toContainText('Scorer One → Zed'); await page.getByRole('dialog', { name: messages.copy_a000713b84 }).getByRole('button', { name: messages.copy_4b213fd88a }).click(); expect(state.writes).toHaveLength(0);
  state.reject = true; await revoke.click(); await page.getByRole('dialog', { name: messages.copy_a000713b84 }).getByRole('button', { name: messages.copy_d6c748ac95 }).click(); await expect(recordDialog(page).getByText(feedback.writeResultUnknown)).toBeVisible();await expect(recordDialog(page).getByText('Revoke rejected')).toHaveCount(0);
  state.reject = false; await revoke.click(); await page.getByRole('dialog', { name: messages.copy_a000713b84 }).getByRole('button', { name: messages.copy_d6c748ac95 }).click(); await expect(recordDialog(page)).toHaveCount(0); await expect(page.getByRole('button').filter({ hasText: 'Scorer One' })).toBeDisabled(); expect(state.writes).toHaveLength(2);
});

test('successful revoke with read failure survives tabs, freezes stale actions and retries only reads', async ({ page }) => {
  const state = await setup(page); await open(page); await detail(page); state.fail = 'overview'; await recordDialog(page).getByRole('button', { name: ui.copy_96380cec9a }).click(); await page.getByRole('dialog', { name: messages.copy_a000713b84 }).getByRole('button', { name: messages.copy_d6c748ac95 }).click();
  await expect(page.getByText(feedback.forbidden)).toBeVisible();await expect(page.getByText('Result read failed')).toHaveCount(0); await expect(page.locator('.result-rank-card').first()).toBeDisabled(); await page.getByRole('tab', { name: ui.copy_5aa4cb13ec }).click(); await page.getByRole('tab', { name: ui.scoringResultsTab }).click(); await expect(page.getByText(feedback.forbidden)).toBeVisible();
  state.fail = ''; await page.getByRole('button', { name: personnel.dictionaryRetry }).click(); await expect(page.locator('.result-rank-card').first()).toBeEnabled(); expect(state.writes).toHaveLength(1); await expect(page.getByRole('button').filter({ hasText: 'Scorer One' })).toBeDisabled();
});

test('all three exports respect returned workbook extension and failed export keeps chooser for retry', async ({ page }) => {
  const state = await setup(page); await open(page);
  for (const [reportType, label] of [['overview', ui.copy_03f903662b], ['detail', ui.copy_8b73330188], ['completion', ui.copy_779db553f1]]) {
    await page.getByRole('button', { name: label, exact: true }).click(); if (reportType === 'overview') { state.reject = true; await page.getByRole('dialog').getByRole('button', { name: messages.copy_7ffcbc33aa }).click(); await expect(page.getByText(feedback.writeResultUnknown)).toBeVisible();await expect(page.getByText('Export rejected')).toHaveCount(0); state.reject = false; }
    const download = page.waitForEvent('download'); await page.getByRole('dialog').getByRole('button', { name: messages.copy_7ffcbc33aa }).click(); await page.getByRole('dialog',{name:fileIO.output}).getByRole('button',{name:fileIO.save,exact:true}).click();expect((await download).suggestedFilename()).toBe('Results.xlsx'); await expect(page.getByRole('dialog')).toHaveCount(0); expect(state.exports.at(-1)).toMatchObject({ activityId: 'a1', timezone: 8, reportType, format: 'csv' }); expect(state.exports.at(-1)).not.toHaveProperty('dataType');
  }
});

test('all three score reports download the negotiated CSV bytes without base64 conversion', async ({ page }) => {
  const state = await setup(page);
  const fileContent = '\uFEFFName,Score\r\n"\u5f20,A",0\r\nB,-1.25';
  await page.route('**/api/exportScoreResults', route => {
    state.exports.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'success', fileName: 'Results', fileContent, extension: 'csv' } });
  });
  await open(page);
  for (const [reportType, label] of [['overview', ui.copy_03f903662b], ['detail', ui.copy_8b73330188], ['completion', ui.copy_779db553f1]]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: messages.copy_7ffcbc33aa }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('dialog', { name: fileIO.output }).getByRole('button', { name: fileIO.save, exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('Results.csv');
    expect(await readFile(await file.path(), 'utf8')).toBe(fileContent);
    expect(state.exports.at(-1)).toMatchObject({ reportType, format: 'csv', exportEncoding: 'csv-utf8-bom' });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('oversized score export explains the row limit and keeps the export chooser open', async ({ page }) => {
  const state = await setup(page); state.tooLarge = true; await open(page);
  await page.getByRole('button', { name: ui.copy_03f903662b, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: messages.copy_5503123f4c }).click();
  const notice = extension.exportTooLarge({ rowCount: 96082, maxAllowed: 50000 });
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(notice);
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(state.exports).toHaveLength(1);
  expect(state.exports[0]).toMatchObject({ format: 'excel', exportEncoding: 'xlsx-numeric' });
});

test('one export area respects independent result and task grants and wraps at narrow widths', async ({ page }) => {
  const state = await setup(page);
  const capabilities = ['scoring.results.read', 'scoring.tasks.read'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', organizationId: 'org-1', contextId: 'ctx-admin',
    role: 'admin', capabilities, grantedCapabilities: capabilities
  } }));
  const area = page.locator('.result-export-actions');
  const buttons = area.getByRole('button');
  for (const [results, tasks] of [[false, false], [true, false], [false, true], [true, true]]) {
    capabilities.splice(2);
    if (results) capabilities.push('scoring.results.export');
    if (tasks) capabilities.push('scoring.tasks.export');
    await open(page);
    await expect(area).toHaveCount(results || tasks ? 1 : 0);
    if (!results && !tasks) continue;
    const expected = [...(results ? [ui.copy_03f903662b, ui.copy_8b73330188] : []),
      ...(tasks ? [ui.copy_779db553f1] : [])];
    await expect(buttons).toHaveText(expected);
    for (const width of [320, 520, 768, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await buttons.evaluateAll(nodes => nodes.map(node => {
        const { left, top, right, bottom } = node.getBoundingClientRect();
        const box = node.parentElement.getBoundingClientRect();
        const css = getComputedStyle(node);
        return { left, top, right, bottom,
          contained: left >= box.left && right <= box.right && top >= box.top && bottom <= box.bottom,
          fits: node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1,
          centered: css.alignItems === 'center' && css.justifyContent === 'center' && css.textAlign === 'center' };
      }));
      for (const [index, rect] of layout.entries()) {
        expect(rect.contained && rect.fits && rect.centered).toBe(true);
        if (!index) continue;
        const previous = layout[index - 1];
        expect(rect.top >= previous.bottom || rect.left >= previous.right).toBe(true);
        if (width < 520) expect(rect.top).toBeGreaterThan(previous.bottom);
        if (width >= 768) expect(rect.top).toBeCloseTo(previous.top);
      }
    }
  }
  expect(state.exports).toHaveLength(0);
});

test('fine permissions independently hide export and revoke actions', async ({ page }) => {
  const state = await setup(page); delete state.permissions['scoring.results_export']; delete state.permissions['scoring.results_revoke']; await open(page); await expect(page.getByRole('button', { name: ui.copy_03f903662b })).toHaveCount(0); await detail(page); await expect(recordDialog(page).getByRole('button', { name: ui.copy_96380cec9a })).toHaveCount(0); expect(state.writes).toHaveLength(0);
});

test('CSV and Excel export choices stay on one row after an export rejection', async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 320, height: 720 });
  await open(page);
  await page.getByRole('button', { name: ui.copy_03f903662b, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const csv = dialog.getByRole('button', { name: messages.copy_7ffcbc33aa });
  const excel = dialog.getByRole('button', { name: messages.copy_5503123f4c });
  async function verifyRow() {
    const first = await csv.boundingBox();
    const second = await excel.boundingBox();
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(Math.abs(first.y - second.y)).toBeLessThan(1);
    expect(second.x).toBeGreaterThan(first.x + first.width);
    expect(second.x + second.width).toBeLessThan(320);
  }
  await verifyRow();
  state.reject = true;
  await csv.click();
  await expect(dialog.getByRole('alert')).toHaveText(feedback.writeResultUnknown);
  await verifyRow();
});

test('result read and detail failures are retriable without false empty state or stale record actions', async ({ page }) => {
  const state = await setup(page); state.fail = 'overview'; await page.goto('/web/admin?subApp=scoring&tab=results'); await expect(page.getByText(feedback.forbidden)).toBeVisible();await expect(page.getByText('Result read failed')).toHaveCount(0); await expect(page.getByText(ui.copy_8a479a4213)).toHaveCount(0); state.fail = ''; await refresh(page).click(); await expect(page.locator('.result-rank-card').first()).toBeEnabled();
  state.fail = 'recordDetail'; await page.locator('.result-rank-card').filter({ hasText: 'Zed' }).click(); await page.getByRole('button').filter({ hasText: 'Scorer One' }).click(); await expect(recordDialog(page).getByText(feedback.forbidden)).toBeVisible(); await expect(recordDialog(page).getByRole('button', { name: ui.copy_96380cec9a })).toHaveCount(0); state.fail = ''; await recordDialog(page).getByRole('button', { name: personnel.dictionaryRetry }).click(); await expect(recordDialog(page).getByText('Question 1', { exact: true })).toBeVisible();
});

test('no current activity avoids result requests and long result list stays inside its original scroll area', async ({ page }) => {
  const state = await setup(page); state.current = ''; await page.goto('/web/admin?subApp=scoring&tab=results'); await expect(page.locator('.scoring-activity-select select')).toContainText(extension.noVisibleActivities); await expect(refresh(page)).toBeEnabled(); expect(state.requests).toHaveLength(0);
  state.current = 'a1'; state.count = 40; await refresh(page).click(); await expect(page.locator('.result-rank-card')).toHaveCount(40); const scroll = page.locator('.result-scroll').first(); expect(await scroll.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true); await page.locator('.result-rank-card').last().scrollIntoViewIfNeeded(); await expect(page.locator('.result-rank-card').last()).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('narrow controls remain complete and busy revoke blocks return, tabs and closing without repeated writes', async ({ page }) => {
  const state = await setup(page); await page.setViewportSize({ width: 310, height: 720 }); await page.goto('/web/portal'); await page.getByRole('button', { name: ui.copy_33a502217d, exact: true }).click(); await page.getByRole('tab', { name: ui.scoringResultsTab, exact: true }).click(); await expect(page.locator('.result-rank-card').first()).toBeEnabled(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await detail(page); let release; state.gate = new Promise(resolve => { release = resolve; }); await recordDialog(page).getByRole('button', { name: ui.copy_96380cec9a }).click(); await page.getByRole('dialog', { name: messages.copy_a000713b84 }).getByRole('button', { name: messages.copy_d6c748ac95 }).click(); await expect.poll(() => state.writes.length).toBe(1); await expect(page.getByRole('tab').first()).toBeDisabled(); await page.goBack(); await expect(page).toHaveURL(/tab=results/); await page.keyboard.press('Escape'); await expect(recordDialog(page)).toBeVisible(); release(); await expect(recordDialog(page)).toHaveCount(0); expect(state.writes).toHaveLength(1);
});

test('closing an inline drill during refresh does not strand the main loading state', async ({ page }) => {
  const state = await setup(page); await open(page); await page.locator('.result-rank-card').filter({ hasText: 'Zed' }).click(); await expect(page.getByRole('button').filter({ hasText: 'Scorer One' })).toBeEnabled();
  let release; state.readGate = new Promise(resolve => { release = resolve; }); const count = state.requests.length; await refresh(page).click(); await expect.poll(() => state.requests.length).toBe(count + 1); await page.locator('.result-panel').getByRole('button', { name: ui.copy_8ec888d575, exact: true }).click(); state.readGate = null; release(); await expect(refresh(page)).toBeEnabled(); await expect(page.locator('.result-rank-card').first()).toBeEnabled(); await expect(page.getByRole('button').filter({ hasText: 'Scorer One' })).toHaveCount(0);
});

test('switching current activity removes old drills and initial dictionary failure does not show empty results', async ({ page }) => {
  const state = await setup(page); await page.route('**/api/listDepartments', route => route.fulfill({ json: { status: 'forbidden', message: 'Dictionary read failed' } })); await page.goto('/web/admin?subApp=scoring&tab=results'); await expect(page.getByText(feedback.forbidden)).toBeVisible();await expect(page.getByText('Dictionary read failed')).toHaveCount(0); await expect(page.getByText(ui.copy_8a479a4213)).toHaveCount(0); expect(state.requests).toHaveLength(0);
  await page.unroute('**/api/listDepartments'); await page.route('**/api/listDepartments', route => route.fulfill({ json: { status: 'success', departments: [{ id: 'd1', name: 'Department A' }] } })); await refresh(page).click(); await expect(page.locator('.result-rank-card').first()).toBeEnabled(); await page.locator('.result-rank-card').filter({ hasText: 'Zed' }).click(); await expect(page.getByRole('button').filter({ hasText: 'Scorer One' })).toBeEnabled();
  state.current = 'a2'; await refresh(page).click(); await expect(page.locator('.scoring-activity-select select')).toHaveValue('a2'); await expect(page.locator('.scoring-activity-select select')).toContainText('Activity a2'); await expect(page.getByRole('button').filter({ hasText: 'Scorer One' })).toHaveCount(0); expect(state.requests.at(-1).activityId).toBe('a2');
});

test('a timed out result request offers explicit retry and cannot be misreported as no results', async ({ page }) => {
  await page.clock.install(); const state = await setup(page); state.readGate = new Promise(() => {}); await page.goto('/web/admin?subApp=scoring&tab=results'); await expect.poll(() => state.requests.length).toBe(1); await page.clock.fastForward(30001); await expect(page.getByText(feedback.readTimeout, { exact: true })).toBeVisible(); await expect(page.getByText(ui.copy_8a479a4213)).toHaveCount(0); state.readGate = null; await refresh(page).click(); await expect(page.locator('.result-rank-card').first()).toBeEnabled(); expect(state.writes).toHaveLength(0);
});
