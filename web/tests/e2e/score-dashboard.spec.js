import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/shared/scoreDashboard.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import results from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/resultBehavior.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';
import { mockApi } from './fixtures.js';

const all = results.copy_31d4595959;
const controls = page => page.getByRole('group', { name: copy.label });
const tab = (page, key) => controls(page).getByRole('button', { name: copy.tabs[key], exact: true });
const view = page => page.getByLabel(ui.copy_27d5123777, { exact: true });
const summary = page => page.locator('.result-summary .stat-value');
const board = page => page.locator('.score-dashboard');
const dimensions = page => page.getByRole('group', { name: copy.comparison.dimensionLabel, exact: true });
const metrics = page => page.getByRole('group', { name: copy.comparison.metricLabel, exact: true });
const selectDimension = (page, key) => dimensions(page).getByRole('button', { name: copy.comparison[key], exact: true }).click();
const selectMetric = (page, name) => metrics(page).getByRole('button', { name, exact: true }).click();
const readings = page => page.locator('.dashboard-reading strong');
const readResults = 'scoring.results.read';
const readTasks = 'scoring.tasks.read';

async function openResults(page, capabilities = [readResults, readTasks, 'scoring.results.export']) {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  const state = { calls: [], reads: [], exports: [] };
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) state.calls.push(request.url());
  });
  const ok = (route, data) => route.fulfill({ json: { status: 'success', ...data } });
  const changed = route => route.fulfill({ status: 409, json: { status: 'results_changed' } });
  await page.route('**/api/getCurrentAuthorizationAccess', route => ok(route, {
    mode: 'enforced', organizationId: 'org-1', contextId: 'ctx-admin', role: 'admin',
    capabilities, grantedCapabilities: capabilities
  }));
  await page.route('**/api/listAccessibleScoreActivities', route => ok(route, { list: [
    { id: 'members', name: 'Review', targetKind: 'person', isCurrent: true },
    { id: 'projects', name: 'Projects', targetKind: 'object' }
  ] }));
  await page.route('**/api/exportScoreResults', route => {
    state.exports.push(route.request().postDataJSON());
    return changed(route);
  });
  await page.route('**/api/getScoreResults', async route => {
    const data = route.request().postDataJSON();
    state.reads.push(data);
    if (state.gate) await state.gate;
    if (state.changed) return changed(route);
    if (data.dataType === 'targetRecords') {
      return ok(route, { targetRecordRows: [{ scorerKey: 's1', scorerName: 'Alex', status: 'pending' }] });
    }
    if (data.dataType === 'completion') {
      const departments = [
        { groupName: 'Design', memberCount: 4, completedCount: 3, expectedTotal: 20, submittedTotal: 18 },
        { groupName: 'Outreach', memberCount: 6, completedCount: 3, expectedTotal: 20, submittedTotal: 12 }
      ].filter(row => data.filters.department === all || row.groupName === data.filters.department);
      const scorerCompletionRows = departments.flatMap(({ groupName }) => {
        const counts = groupName === 'Design' ? [[5, 5], [5, 5], [5, 5], [3, 5]]
          : [[3, 3], [3, 3], [4, 4], [1, 3], [1, 3], [0, 4]];
        return counts.map(([submittedCount, expectedCount], i) => ({
          department: groupName, scorerKey: groupName + i, identity: i % 2 ? 'Member' : 'Lead',
          personId: state.multi && !i ? 'same' : groupName + i, assignmentId: groupName + i,
          workGroup: i < 2 ? 'News' : 'Media', submittedCount, expectedCount
        }));
      });
      return ok(route, {
        stats: {
          totalMembers: departments.reduce((sum, row) => sum + row.memberCount, 0),
          completedMembers: departments.reduce((sum, row) => sum + row.completedCount, 0)
        },
        completionBoards: { departments },
        scorerCompletionRows
      });
    }
    expect(data.dataType).toBe('overview');
    const objects = data.activityId === 'projects';
    const overviewRows = [100, 95, 90, 89, 76, null].map((score, index) => ({
      targetId: 'p' + index, name: 'P' + index, targetKind: objects ? 'object' : 'person',
      personId: state.multi && index % 3 === 0 ? 'same' : 'person' + index, assignmentId: 'role' + index,
      department: index < 3 ? 'Design' : 'Outreach', groupName: index < 3 ? 'Projects' : 'Clubs', sourceType: 'custom',
      workGroup: index % 3 === 2 ? 'Media' : 'News', identity: index % 3 === 1 ? 'Member' : 'Lead',
      expectedScorerCount: 5, submittedScorerCount: 5 - index,
      finalScore: state.noScores ? null : score,
      objectiveItems: score == null ? [{ score: null }] : [{ score: 0 }]
    })).filter(row => Object.entries(data.filters).every(([key, value]) => value === all || row[key] === value));
    return ok(route, {
      overviewRows,
      filterOptions: { objectGroups: ['Projects', 'Clubs'], sourceTypes: ['custom'] },
      stats: {
        totalMembers: overviewRows.length, scoredMembers: overviewRows.filter(row => row.finalScore != null).length,
        recordCount: overviewRows.reduce((sum, row) => sum + row.submittedScorerCount, 0), completedMembers: 1
      }
    });
  });
  await page.goto('/web/admin?subApp=scoring&tab=results');
  await expect(tab(page, 'summary')).toHaveAttribute('aria-pressed', 'true');
  return state;
}

async function capture(page, info, key) {
  const card = page.locator('.dashboard-card.card');
  await expect(card.locator('.dashboard-controls .section-title')).toBeVisible();
  await expect(card.getByRole('group', { name: copy.label })).toBeVisible();
  await expect(card.locator('.score-dashboard, .result-summary')).toHaveCount(1);
  await expect(card.locator('.card')).toHaveCount(0);
  await card.evaluate(element => element.scrollIntoView({ block: 'center' }));
  const { y, height } = await card.boundingBox();
  const clip = { x: 0, y, width: page.viewportSize().width, height };
  await page.screenshot({ path: info.outputPath(key + '.png'), clip, scale: 'css' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await card.locator('dt, dd, strong').evaluateAll(nodes =>
    nodes.every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
}

test('local dashboard switches preserve the original summary, drill and export filters', async ({ page }, info) => {
  const state = await openResults(page);
  await expect(summary(page)).toHaveText(['6', '5', '15', '1']);
  await capture(page, info, 'summary');
  await expect(controls(page).getByRole('button')).toHaveText(
    ['summary', 'progress', 'scores', 'records', 'objective', 'comparison'].map(key => copy.tabs[key]));
  await page.locator('.result-rank-card').first().click();
  await expect(page.locator('.result-record')).toContainText('Alex');
  const requests = state.calls.length;
  for (const [key, value, metrics, bars] of [
    ['progress', '50%', ['15', '30', '15'], ['1', '4', '1']],
    ['scores', '90', ['100', '90', '76'], ['1', '0', '2', '1', '1']],
    ['records', '15', ['2.5', '5', '1'], ['1', '1', '3', '1']],
    ['objective', '83.33%', ['5', '6', '1'], ['5', '0', '1']]
  ]) {
    await tab(page, key).click();
    await expect(summary(page)).toHaveCount(0);
    await expect(board(page).locator('.dashboard-focus strong')).toHaveText(value);
    await expect(board(page).locator('.dashboard-metrics dd')).toHaveText(metrics);
    await expect(board(page).locator('.dashboard-bars dd')).toHaveText(bars);
    await expect(board(page).locator('svg')).toHaveCount(value.endsWith('%') ? 1 : 0);
    await expect(page.locator('.result-record')).toContainText('Alex');
    await capture(page, info, key);
  }
  await tab(page, 'summary').click();
  await expect(summary(page)).toHaveText(['6', '5', '15', '1']);
  expect(state.calls).toHaveLength(requests);

  await tab(page, 'scores').click();
  await page.getByLabel(ui.copy_7ee1272d5b, { exact: true }).selectOption('Design');
  await expect(board(page).locator('.dashboard-value')).toHaveText('95');
  await expect(tab(page, 'scores')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.result-rank-card')).toHaveCount(3);
  await expect(page.getByText(copy.scope, { exact: true })).toBeVisible();
  await capture(page, info, 'filtered');
  await page.getByRole('button', { name: ui.copy_03f903662b, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: results.copy_7ffcbc33aa }).click();
  await expect(dialog.getByRole('alert')).toHaveText(copy.resultChanged(true));
  expect(state.exports).toHaveLength(1);
  expect(state.exports[0]).toMatchObject({ activityId: 'members', reportType: 'overview',
    filters: { department: 'Design', identity: all, workGroup: all } });
});

test('selection survives a delayed filter, resets across activities and views, and never displays stale results', async ({ page }, info) => {
  const state = await openResults(page);
  await tab(page, 'progress').click();
  let release;
  state.gate = new Promise(resolve => { release = resolve; });
  try {
    await page.getByLabel(ui.copy_7ee1272d5b, { exact: true }).selectOption('Design');
    await expect(board(page)).toHaveCount(0);
    await expect(summary(page)).toHaveCount(0);
  } finally { release(); }
  await expect(board(page).locator('.dashboard-ring')).toHaveText('80%');
  await page.locator('.scoring-activity-select select').selectOption('projects');
  await expect(tab(page, 'summary')).toHaveAttribute('aria-pressed', 'true');
  await tab(page, 'scores').click();
  await expect(board(page)).toContainText(copy.scoreObjects);
  await expect(page.getByText(copy.scope, { exact: true })).toHaveCount(0);
  await capture(page, info, 'objects');
  await view(page).selectOption('completion');
  await expect(summary(page)).toHaveText(['10', '6']);
  await capture(page, info, 'completion');
  await expect(controls(page).getByRole('button')).toHaveText([copy.tabs.summary, copy.tabs.scorers, copy.tabs.tasks, copy.tabs.comparison]);
  const requests = state.calls.length;
  await tab(page, 'scorers').click();
  await expect(board(page).locator('.dashboard-ring')).toHaveText('60%');
  await expect(board(page).locator('.dashboard-bars dd')).toHaveText(['3', '1']);
  await capture(page, info, 'scorers');
  await tab(page, 'tasks').click();
  await expect(board(page).locator('.dashboard-ring')).toHaveText('75%');
  await expect(board(page).locator('.dashboard-bars dd')).toHaveText(['8', '2']);
  await capture(page, info, 'tasks');
  expect(state.calls).toHaveLength(requests);
  await view(page).selectOption('overview');
  await expect(tab(page, 'summary')).toHaveAttribute('aria-pressed', 'true');
  await tab(page, 'scores').click();
  state.changed = true;
  await page.getByRole('button', { name: ui.copy_e15d9ac2ee, exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(copy.resultChanged());
  await expect(board(page)).toHaveCount(0);
  await expect(summary(page)).toHaveCount(0);
  state.changed = false;
  state.noScores = true;
  await page.getByRole('button', { name: personnel.dictionaryRetry }).click();
  await expect(board(page)).toContainText(copy.noScores);
  await expect(board(page).locator('.dashboard-counts dd')).toHaveText(['0', '6']);
  await expect(board(page).locator('.dashboard-chart')).toHaveCount(0);
  await capture(page, info, 'empty');
});

test('task-only access never loads individual results or offers score charts', async ({ page }) => {
  const state = await openResults(page, [readTasks]);
  await expect(view(page)).toHaveValue('completion');
  await expect(tab(page, 'scores')).toHaveCount(0);
  await expect(page.locator('.result-export-actions')).toHaveCount(0);
  await tab(page, 'tasks').click();
  await expect(board(page).locator('.dashboard-ring')).toHaveText('75%');
  await tab(page, 'comparison').click();
  await expect(metrics(page).getByRole('button')).toHaveText([copy.scorerRate, copy.taskRate]);
  expect(state.reads.map(row => row.dataType)).toEqual(['completion']);
});

test('compare departments, namesake groups and identities locally and keep the selected chart after filtering', async ({ page }, info) => {
  const state = await openResults(page);
  const before = state.calls.length;
  await tab(page, 'comparison').click();
  await expect(dimensions(page).getByRole('button')).toHaveText(
    [copy.comparison.department, copy.comparison.workGroup, copy.comparison.identity]);
  await expect(metrics(page).getByRole('button')).toHaveText(
    [copy.mean, copy.progressRate, copy.recordTotal, copy.objectiveRate]);
  await expect(readings(page)).toHaveText(['95', '82.5']);
  await expect(board(page).locator('.dashboard-reading .muted')).toHaveText([3, 2].map(n => copy.comparison.meanSample(n, false)));
  await capture(page, info, 'comparison-department');
  await selectDimension(page, 'workGroup');
  await expect(readings(page)).toHaveText(['97.5', '90', '82.5', copy.missing]);
  await expect(board(page).locator('dt strong')).toHaveText(['News', 'Media', 'News', 'Media']);
  await expect(board(page).locator('dt .muted')).toHaveText(['Design', 'Design', 'Outreach', 'Outreach']);
  await capture(page, info, 'comparison-workgroup');
  await selectDimension(page, 'identity');
  await expect(readings(page)).toHaveText(['93', '85.5']);
  await selectMetric(page, copy.recordTotal);
  await expect(readings(page)).toHaveText(['10', '5']);
  await capture(page, info, 'comparison-identity');
  await selectMetric(page, copy.objectiveRate);
  await expect(readings(page)).toHaveText(['100%', '75%']);
  await capture(page, info, 'comparison-objective');
  await selectMetric(page, copy.progressRate);
  await selectDimension(page, 'workGroup');
  await expect(readings(page)).toHaveText(['90%', '60%', '30%', '0%']);
  await capture(page, info, 'comparison-progress');
  expect(state.calls).toHaveLength(before);

  await page.getByLabel(ui.copy_7ee1272d5b, { exact: true }).selectOption('Design');
  await expect(tab(page, 'comparison')).toHaveAttribute('aria-pressed', 'true');
  await expect(dimensions(page).getByRole('button', { pressed: true })).toHaveText(copy.comparison.workGroup);
  await expect(metrics(page).getByRole('button', { pressed: true })).toHaveText(copy.progressRate);
  await expect(readings(page)).toHaveText(['90%', '60%']);
  await expect(page.getByText(copy.scope, { exact: true })).toBeVisible();
  await expect(page.locator('.result-rank-card')).toHaveCount(3);
  await capture(page, info, 'comparison-filtered');
  await page.getByLabel(ui.copy_c1965e0690, { exact: true }).selectOption('Member');
  await expect(summary(page)).toHaveText(['1', '1', '4', '1']);
  await expect(tab(page, 'comparison')).toHaveCount(0);
  await expect(page.locator('.result-rank-card')).toHaveCount(1);
  expect(state.reads).toHaveLength(3);
});

test('compare object groups and the authorized completion rows independently', async ({ page }, info) => {
  const state = await openResults(page);
  await page.locator('.scoring-activity-select select').selectOption('projects');
  await expect(summary(page)).toHaveText(['6', '5', '15', '1']);
  await capture(page, info, 'object-summary');
  for (const key of ['progress', 'records', 'objective']) {
    await tab(page, key).click();
    await capture(page, info, 'object-' + key);
  }
  await tab(page, 'comparison').click();
  await expect(dimensions(page).getByRole('button')).toHaveText([copy.comparison.groupName]);
  await expect(board(page).locator('dt strong')).toHaveText(['Projects', 'Clubs']);
  await expect(board(page).locator('.dashboard-reading .muted')).toHaveText([3, 2].map(n => copy.comparison.meanSample(n, true)));
  await capture(page, info, 'comparison-object');
  await view(page).selectOption('completion');
  await tab(page, 'comparison').click();
  await expect(metrics(page).getByRole('button')).toHaveText([copy.scorerRate, copy.taskRate]);
  await expect(readings(page)).toHaveText(['75%', '50%']);
  await capture(page, info, 'comparison-scorers');
  await selectMetric(page, copy.taskRate);
  await expect(readings(page)).toHaveText(['90%', '60%']);
  await capture(page, info, 'comparison-tasks');
  await selectDimension(page, 'identity');
  await expect(readings(page)).toHaveText(['90%', '60%']);
  await capture(page, info, 'comparison-task-identity');
  await selectDimension(page, 'workGroup');
  await expect(readings(page)).toHaveText(['100%', '100%', '80%', '42.86%']);
  await capture(page, info, 'comparison-task-groups');
  await page.getByLabel(ui.copy_7ee1272d5b, { exact: true }).selectOption('Design');
  await expect(readings(page)).toHaveText(['100%', '80%']);
  await expect(metrics(page).getByRole('button', { pressed: true })).toHaveText(copy.taskRate);
  await capture(page, info, 'comparison-tasks-filtered');
  expect(state.reads.map(row => row.dataType)).toEqual(['overview', 'overview', 'completion', 'completion']);
});

test('show the multi-role note only for confirmed distinct assignments within the current result set', async ({ page }, info) => {
  const state = await openResults(page);
  const note = page.getByText(copy.multipleRoles, { exact: true });
  const department = page.getByLabel(ui.copy_7ee1272d5b, { exact: true });
  await expect(note).toHaveCount(0);
  state.multi = true;
  await page.getByRole('button', { name: ui.copy_e15d9ac2ee, exact: true }).click();
  await expect(note).toBeVisible();
  await capture(page, info, 'multi-role');
  await department.selectOption('Design');
  await expect(summary(page)).toHaveText(['3', '3', '12', '1']);
  await expect(note).toHaveCount(0);
  await page.locator('.scoring-activity-select select').selectOption('projects');
  await expect(summary(page)).toHaveText(['6', '5', '15', '1']);
  await expect(note).toHaveCount(0);
  await view(page).selectOption('completion');
  await expect(note).toBeVisible();
  await department.selectOption('Design');
  await expect(summary(page)).toHaveText(['4', '3']);
  await expect(note).toHaveCount(0);
});

test('scroll the whole comparison to its last group and display negative scores left of zero', async ({ page }, info) => {
  await openResults(page);
  const overviewRows = [90, 80, 75, 50, 30, 10, 0, -10, null].map((finalScore, i) => ({
    targetId: 'p' + i, name: 'P' + i, department: 'Department ' + i, finalScore
  }));
  await page.route('**/api/getScoreResults', route => route.fulfill({ json: {
    status: 'success', overviewRows, stats: { totalMembers: 9, scoredMembers: 8, recordCount: 0, completedMembers: 0 }
  } }));
  await page.getByRole('button', { name: ui.copy_e15d9ac2ee, exact: true }).click();
  await expect(summary(page)).toHaveText(['9', '8', '0', '0']);
  await tab(page, 'comparison').click();
  await expect(readings(page)).toHaveText(['90', '80', '75', '50', '30', '10', '0', '-10', copy.missing]);
  const rows = page.locator('.dashboard-comparison-rows');
  await expect(rows.locator('.dashboard-track i')).toHaveCount(9);
  await capture(page, info, 'comparison-scroll-top');
  await rows.focus();
  await rows.press('End');
  await expect.poll(() => rows.evaluate(el => el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1)).toBe(true);
  await expect(readings(page).last()).toBeInViewport({ ratio: 1 });
  const negative = rows.locator('.dashboard-track').nth(7);
  const fill = await negative.locator('span').boundingBox();
  const zero = await negative.locator('i').boundingBox();
  expect(Math.abs(fill.x + fill.width - zero.x)).toBeLessThan(1);
  await capture(page, info, 'comparison-scroll-end');
});

test('object group and task department filters update the selected dashboard, list and scope together', async ({ page }, info) => {
  const state = await openResults(page);
  await page.locator('.scoring-activity-select select').selectOption('projects');
  await tab(page, 'records').click();
  const scope = page.locator('.dashboard-controls').getByText(copy.scope, { exact: true });
  const group = page.getByLabel(extension.objectGroup, { exact: true });
  await group.selectOption('Clubs');
  await expect(tab(page, 'records')).toHaveAttribute('aria-pressed', 'true');
  await expect(scope).toBeVisible();
  await expect(board(page).locator('.dashboard-value')).toHaveText('3');
  await expect(page.locator('.result-rank-card')).toHaveCount(3);
  expect(state.reads.at(-1).filters).toEqual({ groupName: 'Clubs', sourceType: all });
  await capture(page, info, 'filtered-objects');
  await group.selectOption(all);
  await expect(board(page).locator('.dashboard-value')).toHaveText('15');
  await expect(scope).toHaveCount(0);
  await view(page).selectOption('completion');
  await tab(page, 'tasks').click();
  const department = page.getByLabel(ui.copy_7ee1272d5b, { exact: true });
  await department.selectOption('Design');
  await expect(tab(page, 'tasks')).toHaveAttribute('aria-pressed', 'true');
  await expect(scope).toBeVisible();
  await expect(board(page).locator('.dashboard-ring')).toHaveText('90%');
  await expect(board(page).locator('.dashboard-metrics dd')).toHaveText(['18', '20', '2']);
  await expect(board(page).locator('.dashboard-bars dt')).toHaveText(['Design']);
  await expect(page.locator('.result-board')).toHaveCount(1);
  expect(state.reads.at(-1).filters).toEqual({ department: 'Design', identity: all, workGroup: all });
  await capture(page, info, 'filtered-tasks');
  await tab(page, 'summary').click();
  await expect(scope).toBeVisible();
  await expect(summary(page)).toHaveText(['4', '3']);
  await capture(page, info, 'filtered-summary');
  await department.selectOption(all);
  await expect(summary(page)).toHaveText(['10', '6']);
  await expect(scope).toHaveCount(0);
});

test('narrow result-only controls keep the last choice in view and discard incomplete charts', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const state = await openResults(page, [readResults]);
  await expect(view(page).locator('option')).toHaveCount(1);
  const last = tab(page, 'comparison');
  await last.click();
  await expect(last).toBeInViewport({ ratio: 1 });
  await capture(page, info, 'narrow-comparison');
  for (const width of [390, 520, 900]) {
    await page.setViewportSize({ width, height: 920 });
    await expect(last).toBeInViewport({ ratio: 1 });
    expect(await controls(page).evaluate(rail => rail.scrollWidth <= rail.clientWidth)).toBe(true);
    if (width === 520) await capture(page, info, 'compact-tablet');
  }
  await page.setViewportSize({ width: 320, height: 720 });
  const objective = tab(page, 'objective');
  await objective.click();
  await expect(objective).toBeInViewport({ ratio: 1 });
  await capture(page, info, 'narrow');
  await page.getByLabel(ui.copy_7ee1272d5b, { exact: true }).selectOption('Design');
  await expect(objective).toHaveAttribute('aria-pressed', 'true');
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(board(page).locator('.dashboard-ring')).toHaveText('100%');
  expect(state.reads.map(row => row.dataType)).toEqual(['overview', 'overview']);
  await page.route('**/api/getScoreResults', route => route.fulfill({ json: {
    status: 'success', stats: { totalMembers: 3, scoredMembers: 2, recordCount: 2, completedMembers: 1 },
    overviewRows: [{ targetId: 'p1', name: 'P1', department: 'Design', finalScore: 50 }]
  } }));
  await page.getByRole('button', { name: ui.copy_e15d9ac2ee, exact: true }).click();
  await expect(summary(page)).toHaveText(['3', '2', '2', '1']);
  await expect(controls(page)).toHaveCount(0);
  await expect(board(page)).toHaveCount(0);
});
