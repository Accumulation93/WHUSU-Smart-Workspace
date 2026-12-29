import { mockScoringActivities } from './scoring-fixtures.js';
import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';
import pickerCopy from '../../src/locales/zh-CN/shared/personnelPicker.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import copy from '../../src/locales/zh-CN/index.js';
import publicationCopy from '../../src/locales/zh-CN/shared/scoringPublication.js';
import calendarCopy from '../../src/locales/zh-CN/shared/calendar.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
const home = homeCopy.text;
const award = publicationCopy.awardSelection;
const candidates = [
  { id: 'assignment-a', assignmentId: 'assignment-a', name: 'Member A', targetIdentityId: 'identity-a', identity: 'Identity A', department: 'Department A', assignmentLabel: 'Identity A · Department A', isSelected: true },
  { id: 'assignment-b', assignmentId: 'assignment-b', name: 'Member A', targetIdentityId: 'identity-a', identity: 'Identity A', department: 'Department B', assignmentLabel: 'Identity A · Department B', isSelected: false }
];
const result = { status: 'success', groups: [
  { clauseId: 'view-a', scopeType: 'same_department_all', groupLabel: 'Published department A', displayMode: 'score', members: [
    { assignmentId: 'assignment-a', name: 'Member A', displayFacts: {identityCategoryName:'Identity A',departmentName:'Department A'}, finalScore: '0.000', sortScore: 0 },
    { assignmentId: 'assignment-b', name: 'Member B', displayFacts: {identityCategoryName:'Identity B',departmentName:'Department B'}, finalScore: '98.125', sortScore: 98.125 }
  ] },
  { clauseId: 'view-b', scopeType: 'all_people', groupLabel: 'Published department B', displayMode: 'grade', members: [
    { assignmentId: 'assignment-c', name: 'Member C', displayFacts: {identityCategoryName:'Identity A',departmentName:'Department C',gradeName:'Excellent'}, sortScore: 99 }
  ] }
] };
function meritResponse(ids = ['assignment-a']) {
  return { status: 'success', canDesignate: true, canViewMeritList: true, publicationId: 'publication-historical',
    clauses: [{ id: 'merit-clause', ruleId: 'rule', targetIdentityId: 'identity-a', targetIdentity: 'Identity A', quotaLimit: 1, requireExactQuota: false }],
    designationCandidates: candidates.map(item => ({ ...item, isSelected: ids.includes(item.id) })),
    meritList: candidates.filter(item => ids.includes(item.id)).map(item => ({ ...item, identityCategoryId: 'identity-a' })) };
}
async function setup(page) {
  const mock = await mockApi(page);
  await mockScoringActivities(page, { id: 'historical', name: 'Historical publication', isCurrent: false });
  await page.route('**/api/getCurrentScoreActivity', route => route.fulfill({ json: { status: 'success', activity: { id: 'current', name: 'Current activity' } } }));
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'success', targets: [] } }));
  await page.route('**/api/getLatestPublishedScoreActivity', route => route.fulfill({ json: { status: 'success', activity: { id: 'historical', name: 'Historical publication' } } }));
  await page.route('**/api/getPublicResults', route => {
    expect(route.request().postDataJSON()).toEqual({ activityId: 'historical', batch: true });
    return route.fulfill({ json: result });
  });
  await page.route('**/api/getPublicMeritList', route => {
    expect(route.request().postDataJSON()).toEqual({ activityId: 'historical' });
    return route.fulfill({ json: meritResponse() });
  });
  return mock;
}
test('long identity group headers keep personal results, counts and disclosure controls visible', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 700 });
  await setup(page);
  const name = 'CrossDepartmentServicesAndCoordination'.repeat(3);
  const groups = [
    { ...result.groups[0], scopeType: 'own_results', members: result.groups[0].members.slice(0, 1) },
    { ...result.groups[1], scopeType: 'same_department_identity', targetIdentityName: name }
  ];
  await page.route('**/api/getPublicResults', route => route.fulfill({ json: { status: 'success', groups } }));
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.results, exact: true }).click();
  const heads = page.locator('.publication-group-head');
  await expect(heads.first()).toContainText(home.publicationGroupOwn);
  await expect(heads.last().locator('.chip-sky')).toHaveText(name);
  for (const head of [heads.first(), heads.last()]) {
    if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(await head.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth && [...node.children].every(item =>
        item.getBoundingClientRect().right <= rect.right + 1 && item.scrollWidth <= item.clientWidth + 1);
    })).toBe(true);
  }
});

test('a single filtered group can collapse and clearing restores the previous open group', async ({ page }, info) => {
  await setup(page);
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.results, exact: true }).click();
  const groups = page.locator('.publication-group');
  const head = groups.locator('.publication-group-head');
  await expect(head).toHaveCount(2);
  await head.first().click();
  await page.getByPlaceholder(home.resultSearchPlaceholder).fill('Department C');
  await expect(head).toHaveCount(1);
  for (const [step, open] of [true, false, true].entries()) {
    if (step) await head.click();
    await expect(head).toHaveAttribute('aria-expanded', String(open));
    await expect(head.locator('span').last()).toHaveText(open ? '▲' : '▼');
    await expect(groups.locator('.publication-group-body')).toHaveCount(open ? 1 : 0);
    if (open) await expect(groups.locator('.result-member strong')).toHaveText('Member C');
    if (step) await page.locator('.results-panel-card').screenshot({
      path: info.outputPath(open ? 'expanded.png' : 'collapsed.png'), animations: 'disabled', scale: 'css'
    });
  }
  await page.getByRole('button', { name: home.clearAllFilters }).click();
  await expect(head).toHaveCount(2);
  await expect(head.first()).toHaveAttribute('aria-expanded', 'true');
  await expect(head.last()).toHaveAttribute('aria-expanded', 'false');
  await expect(groups.locator('.result-member strong')).toHaveText(['Member B', 'Member A']);
});

test('historical publication uses original tabs, grouped scores, filters and zero-result count', async ({ page }) => {
  await setup(page);
  await page.goto('/web/scoring/tasks');
  await expect(page.getByRole('tab')).toHaveText([home.results, home.meritList]);
  await page.getByRole('tab', { name: home.results, exact: true }).click();
  const total = page.locator('.results-panel-card > .info-head .chip');
  const label = page.locator('.publication-stat span').first();
  await expect(total).toHaveCount(0);
  await expect(label).toHaveText(home.publicationCount);
  await page.getByRole('button', { name: new RegExp(home.publicationGroupDepartment) }).click();
  await expect(page.locator('.result-member strong')).toHaveText(['Member B', 'Member A']);
  await expect(page.locator('.result-score strong')).toHaveText(['98.125', '0.000']);
  await page.getByPlaceholder(home.resultSearchPlaceholder).fill('Department C');
  await expect(total).toHaveText(home.totalPeople.replace('{count}', 3));
  await expect(label).toHaveText(home.publicationFilteredCount);
  await expect(page.locator('.result-member strong')).toHaveText(['Member C']);
  await expect(page.locator('.result-score strong')).toHaveText(['Excellent']);
  await page.getByPlaceholder(home.resultSearchPlaceholder).fill('no matching person');
  await expect(page.getByText(home.noMatchingResults)).toBeVisible();
  await expect(page.locator('.publication-stat strong').first()).toHaveText('0');
  await expect(total).toHaveText(home.totalPeople.replace('{count}', 3));
  await page.getByRole('button', { name: home.clearAllFilters }).click();
  await expect(total).toHaveCount(0);
  await expect(label).toHaveText(home.publicationCount);
  const department = page.locator('.publication-filter-row').filter({ has: page.locator('.field-label', { hasText: home.department }) });
  await department.getByRole('button', { name: 'Department A', exact: true }).click();
  await expect(page.locator('.result-score strong')).toHaveText(['0.000']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('publication totals follow distinct assignments before and after a second batch and filtering', async ({ page }, info) => {
  await setup(page);
  const members = ['100.000', '20.000'].map((finalScore, i) => ({
    assignmentId: 'role-' + i, personId: 'same', name: 'Member A', finalScore,
    displayFacts: { identityCategoryName: i ? 'Trainee' : 'Committee', departmentName: 'Department' }
  }));
  const cursor = { revision: 'overlap', offset: 2 };
  const unique = { count: 2, maxScore: '100.0', avgScore: '60.0' };
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route('**/api/getPublicResults', async route => {
    const { cursor: requested } = route.request().postDataJSON();
    if (requested) { expect(requested).toEqual(cursor); await wait; }
    const groups = [
      { clauseId: 'd', scopeType: 'same_department_all', displayMode: 'score', memberCount: 2,
        members: requested ? members.slice(1) : members.slice(0, 1) },
      { clauseId: 's', scopeType: 'own_results', displayMode: 'score', memberCount: 1,
        members: requested ? [] : members.slice(0, 1) }
    ];
    await route.fulfill({ json: { status: 'success', groups, page: requested ? { total: 3, offset: 2, next: null }
      : { total: 3, offset: 0, next: cursor, stats: { count: 3, maxScore: '100.0', avgScore: '60.0', unique } } } });
  });
  const stats = page.locator('.publication-stat strong');
  const total = page.locator('.results-panel-card > .info-head .chip');
  const heads = page.locator('.publication-group-head .muted');
  const count = n => home.peopleCount.replace('{count}', n);
  try {
    await page.goto('/web/scoring/tasks');
    await page.getByRole('tab', { name: home.results, exact: true }).click();
    await expect(stats).toHaveText(['2', '100.0', '60.0']);
    await expect(total).toHaveCount(0);
    await expect(heads).toHaveText([count(2), count(1)]);
  } finally { release(); }
  await page.getByRole('button', { name: 'Committee', exact: true }).click();
  await expect(stats).toHaveText(['1', '100.0', '100.0']);
  await expect(total).toHaveText(home.totalPeople.replace('{count}', 2));
  await expect(heads).toHaveText([count(1), count(1)]);
  await page.screenshot({ path: info.outputPath('filtered-overlap.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: home.clearAllFilters }).click();
  await expect(stats).toHaveText(['2', '100.0', '60.0']);
  await expect(total).toHaveCount(0);
  await expect(heads).toHaveText([count(2), count(1)]);
  await page.screenshot({ path: info.outputPath('unfiltered-overlap.png'), fullPage: true, animations: 'disabled' });
});

test('overlapping grades remain selectable without presenting conflicting labels as separate people', async ({ page }, info) => {
  await setup(page);
  const grade = (assignmentId, gradeName) => ({ assignmentId, name: assignmentId, displayFacts: { gradeName } });
  const groups = [
    { clauseId: 'd', scopeType: 'same_department_all', displayMode: 'grade', members: [grade('One', 'Excellent'), grade('Two', 'Good')] },
    { clauseId: 's', scopeType: 'own_results', displayMode: 'grade', members: [grade('One', 'Pass')] }
  ];
  await page.route('**/api/getPublicResults', route => route.fulfill({ json: { status: 'success', groups,
    page: { total: 3, offset: 0, next: null, stats: { count: 3, maxScore: '--', avgScore: '--' } } } }));
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.results, exact: true }).click();
  const filters = page.locator('.publication-filter-scroll').first();
  await expect(filters.getByRole('button')).toHaveText(['Excellent', 'Good', 'Pass']);
  await expect(page.locator('.publication-stat strong')).toHaveText(['2']);
  await filters.getByRole('button', { name: 'Pass', exact: true }).click();
  await expect(page.locator('.publication-stat strong')).toHaveText(['1']);
  await expect(page.locator('.result-score strong')).toHaveText(['Pass']);
  await expect(page.locator('.result-member strong')).toHaveText(['One']);
  await page.screenshot({ path: info.outputPath('overlapping-grades.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: home.clearAllFilters }).click();
  await expect(page.locator('.publication-stat strong')).toHaveText(['2']);
});

test('published object totals and filtered counts use distinct labels for grades and groups', async ({ page }) => {
  await setup(page);
  const members = ['North', 'South'].map(name => ({ targetKind: 'object', id: name, name, displayFacts: { gradeName: 'Excellent' } }));
  const groups = [{ clauseId: 'all', scopeType: 'all_objects', displayMode: 'grade', members }];
  await page.route('**/api/getPublicResults', route => route.fulfill({ json: { status: 'success', targetKind: 'object', groups } }));
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.results, exact: true }).click();
  const total = page.locator('.results-panel-card > .info-head .chip');
  const label = page.locator('.publication-stat span').first();
  await expect(total).toHaveCount(0);
  await expect(label).toHaveText(extension.objectTotal);
  await expect(page.locator('.publication-filter-scroll button').first()).toContainText(home.publicationObjectCountValue.replace('{count}', 2));
  await page.getByPlaceholder(extension.objectSearch).fill('North');
  await expect(total).toHaveText(home.publicationObjectCount.replace('{count}', 2));
  await expect(label).toHaveText(home.publicationFilteredCount);
  await expect(page.locator('.publication-group-head .muted')).toHaveText(home.publicationObjectCountValue.replace('{count}', 1));
  await page.getByRole('button', { name: home.clearAllFilters }).click();
  await expect(total).toHaveCount(0);
  await expect(label).toHaveText(extension.objectTotal);
});

test('grade-only publication uses the group mode, waits for all pages and keeps every grade selectable', async ({ page }, info) => {
  await setup(page);
  const longGrade = 'Excellent'.repeat(10);
  const grade = (id, departmentName, gradeName) => ({
    assignmentId: id, name: id, displayFacts: { departmentName, workGroupName: 'Studio', gradeName }
  });
  const rows = [grade('Alpha', 'One', longGrade), grade('Beta', 'Two', 'Good'), grade('Gamma', 'Two', '')];
  const group = { clauseId: 'grades', scopeType: 'all_people', displayMode: 'grade', memberCount: rows.length };
  const cursor = { revision: 'grades', offset: 1 };
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route('**/api/getPublicResults', async route => {
    const { cursor: requested } = route.request().postDataJSON();
    if (requested) {
      expect(requested).toEqual(cursor);
      await wait;
    }
    return route.fulfill({ json: { status: 'success', groups: [{ ...group, members: requested ? rows.slice(1) : rows.slice(0, 1) }],
      page: { total: rows.length, offset: requested ? 1 : 0, next: requested ? null : cursor,
        stats: { count: rows.length, maxScore: '--', avgScore: '--' } } } });
  });
  const filters = page.locator('.publication-filter-scroll');
  const gradeButton = name => filters.getByRole('button').filter({ hasText: name });
  try {
    await page.goto('/web/scoring/tasks');
    await page.getByRole('tab', { name: home.results, exact: true }).click();
    await expect(page.locator('.result-member strong')).toHaveText(['Alpha']);
    await expect(gradeButton(longGrade)).toHaveCount(0);
  } finally { release(); }
  await expect(page.locator('.publication-stat strong')).toHaveText(['3']);
  await expect(page.locator('.result-score strong')).toHaveText([longGrade, 'Good', home.unrated]);
  await expect(page.locator('.result-rank-badge')).toHaveCount(0);
  await gradeButton('Good').click();
  await expect(gradeButton('Good')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.result-member strong')).toHaveText(['Beta']);
  await gradeButton(home.unrated).click();
  await expect(page.locator('.result-member strong')).toHaveText(['Gamma']);
  await gradeButton(longGrade).click();
  await expect(page.locator('.result-member strong')).toHaveText(['Alpha']);
  await expect(gradeButton(longGrade)).toHaveAttribute('aria-pressed', 'true');
  expect(await gradeButton(longGrade).evaluate(button => {
    const rail = button.parentElement.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    return rect.left > rail.left && rect.right < rail.right && button.scrollWidth <= button.clientWidth + 1;
  })).toBe(true);
  await filters.getByRole('button', { name: 'Studio Two', exact: true }).click();
  await expect(page.locator('.publication-stat strong')).toHaveText(['0']);
  await page.getByRole('button', { name: home.clearAllFilters }).click();
  await expect(page.locator('.publication-stat strong')).toHaveText(['3']);
  await expect(gradeButton(longGrade)).toHaveAttribute('aria-pressed', 'false');
  expect(await filters.first().evaluate(rail => rail.scrollLeft)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('published-grades.png'), fullPage: true, animations: 'disabled' });
});

test('first result page and merit are usable before the next result batch returns', async ({ page }) => {
  await setup(page);
  const rows = Array.from({ length: 20 }, (_, index) => ({ assignmentId: 'member-' + index, name: 'Member ' + index,
    finalScore: String(100 - index), displayFacts: { identityCategoryName: 'Identity A' } }));
  const group = { clauseId: 'view-a', scopeType: 'all_people', displayMode: 'score', memberCount: rows.length };
  const cursor = { revision: 'publication-1', offset: 16 };
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  let secondRequested = false;
  await page.route('**/api/getPublicResults', async route => {
    const data = route.request().postDataJSON();
    if (!data.cursor) return route.fulfill({ json: { status: 'success', groups: [{ ...group, members: rows.slice(0, 16) }],
      page: { offset: 0, total: 20, next: cursor, stats: { count: 20, maxScore: '100.0', avgScore: '90.5' } } } });
    expect(data.cursor).toEqual(cursor);
    secondRequested = true;
    await delayed;
    return route.fulfill({ json: { status: 'success', groups: [{ ...group, members: rows.slice(16) }], page: { offset: 16, total: 20, next: null } } });
  });
  try {
    await page.goto('/web/scoring/tasks');
    await page.getByRole('tab', { name: home.results, exact: true }).click();
    await expect(page.locator('.result-member strong')).toHaveCount(16);
    await expect(page.locator('.publication-stat strong').first()).toHaveText('20');
    await expect.poll(() => secondRequested).toBe(true);
    await page.getByRole('tab', { name: home.meritList, exact: true }).click();
    await expect(page.locator('.merit-group .readonly-person-table tbody tr')).toHaveCount(1);
    await page.getByRole('tab', { name: home.results, exact: true }).click();
    await page.getByRole('button', { name: calendarCopy.next, exact: true }).click();
    await expect(page.locator('.result-member strong')).toHaveCount(0);
    const head = page.locator('.publication-group-head');
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await head.click();
    release();
    await expect(page.getByPlaceholder(home.resultSearchPlaceholder)).toBeVisible();
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.publication-group-body')).toHaveCount(0);
    await head.click();
    await expect(page.locator('.result-member strong')).toHaveText(rows.slice(16).map(member => member.name));
  } finally {
    release();
  }
});

test('merit picker filters by assignment nature, preserves business rejection, submits assignment IDs, reads saved list and can clear it', async ({ page }, info) => {
  await setup(page);
  let ids = ['assignment-a'];
  let writes = 0;
  let reject = true;
  await page.route('**/api/getPublicMeritList', route => {
    const json = meritResponse(ids);
    Object.assign(json.designationCandidates[0], { assignmentNature: 'staff', assignmentNatureName: 'Full-time' });
    Object.assign(json.designationCandidates[1], { assignmentNature: 'liaison', assignmentNatureName: 'Part-time' });
    return route.fulfill({ json });
  });
  await page.route('**/api/submitMeritListDesignations', route => {
    writes++;
    const body = route.request().postDataJSON();
    expect(body).toEqual({ clauseIds: ['merit-clause'], clauseId: 'merit-clause', publicationId: 'publication-historical', designationAssignmentIds: writes < 3 ? ['assignment-b'] : [] });
    if (reject) { reject = false; return route.fulfill({ json: { status: 'designation_conflict', message: 'Private backend data' } }); }
    ids = body.designationAssignmentIds;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.meritList, exact: true }).click();
  await page.getByRole('button', { name: home.edit, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const options = dialog.locator('.personnel-option');
  await expect(options).toContainText(['Full-time', 'Part-time']);
  await dialog.screenshot({ path: info.outputPath('merit-nature.png'), animations: 'disabled' });
  await options.first().click();
  await dialog.getByRole('combobox', { name: relations.nature, exact: true }).selectOption('Part-time');
  await expect(options).toHaveCount(1);
  await expect(options).toContainText('Department B');
  await options.click();
  await dialog.getByRole('button', { name: pickerCopy.confirm, exact: true }).click();
  await expect(dialog.getByText(award.saveAlreadyAssigned)).toBeVisible();
  await expect(dialog.getByText('Private backend data')).toHaveCount(0);
  await expect(dialog.locator('.personnel-option').last()).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: pickerCopy.confirm, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.merit-group .readonly-person-table tbody tr')).toContainText('Department B');
  await page.getByRole('button', { name: home.edit, exact: true }).click();
  await dialog.locator('.personnel-option').last().click();
  await dialog.getByRole('button', { name: pickerCopy.confirm, exact: true }).click();
  await expect(page.getByText(home.noDesignatedMember)).toBeVisible();
  expect(writes).toBe(3);
});
test('successful save followed by failed read blocks edits and retries without a second write', async ({ page }) => {
  await setup(page);
  let saved = false;
  let failRead = false;
  let writes = 0;
  await page.route('**/api/getPublicMeritList', route => route.fulfill({ json: failRead ? { status: 'error', message: 'Read failed' } : meritResponse(saved ? ['assignment-b'] : ['assignment-a']) }));
  await page.route('**/api/submitMeritListDesignations', route => { writes++; saved = true; failRead = true; return route.fulfill({ json: { status: 'success' } }); });
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.meritList, exact: true }).click();
  await page.getByRole('button', { name: home.edit, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: pickerCopy.confirm, exact: true }).click();
  await expect(page.getByRole('button', { name: home.edit, exact: true })).toBeDisabled();
  await expect(page.getByRole('status').getByText(award.savedNotRefreshed)).toBeVisible();
  await expect(page.locator('.merit-group .readonly-person-table tbody tr')).toContainText('Department A');
  await expect(page.getByRole('button', { name: home.reloadProfile, exact: true })).toBeEnabled();
  failRead = false;
  await page.getByRole('button', { name: home.reloadProfile, exact: true }).click();
  await expect(page.getByRole('button', { name: home.edit, exact: true })).toBeEnabled();
  await expect(page.locator('.merit-group .readonly-person-table tbody tr')).toContainText('Department B');
  expect(writes).toBe(1);
});

test('legacy over-quota roster retains all 14 records and edits only the chosen clause group', async ({ page }, testInfo) => {
  await setup(page);
  const slots = [{ id: 'clause-x', ruleId: 'rule', targetIdentityId: 'identity-x', targetIdentity: 'Same label', quotaLimit: 8, requireExactQuota: true },
    { id: 'clause-y', ruleId: 'rule', targetIdentityId: 'identity-y', targetIdentity: 'Same label', quotaLimit: 3, requireExactQuota: true }];
  let roster = slots.flatMap((clause, index) => Array.from({ length: index ? 3 : 11 }, (_, row) => ({
    id: clause.id + '-' + row, assignmentId: clause.id + '-' + row, clauseId: clause.id,
    name: clause.id + ' member ' + row, department: 'Department ' + index, identity: 'Current category'
  })));
  const choices = roster.map(item => ({ ...item, clauseIds: [item.clauseId] }));
  let ratingReads = 0;
  await page.route('**/api/getPublicResults', route => { ratingReads++; return route.fulfill({ json: result }); });
  await page.route('**/api/getPublicMeritList', route => route.fulfill({ json: { ...meritResponse([]), clauses: slots, meritList: roster, designationCandidates: choices } }));
  let writes = 0;
  await page.route('**/api/submitMeritListDesignations', route => {
    writes++;
    const payload = route.request().postDataJSON();
    expect(payload.clauseIds).toEqual(['clause-x']);
    expect(payload.designationAssignmentIds).toHaveLength(8);
    roster = roster.filter(item => item.clauseId === 'clause-y' || payload.designationAssignmentIds.includes(item.assignmentId));
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.meritList, exact: true }).click();
  const groups = page.locator('.merit-group');
  const first = groups.first();
  await expect(groups).toHaveCount(2);
  await expect(page.locator('.merit-group .readonly-person-table tbody tr')).toHaveCount(14);
  await expect(page.locator('.merit-saved-stat strong')).toHaveText('14');
  await expect(first.getByText(award.savedOverCount.replace('{extra}', '3'))).toBeVisible();
  await expect(first.getByText(homeCopy.format.exactQuota(8))).toBeVisible();
  await expect(groups.last().getByText(homeCopy.format.exactQuota(3))).toBeVisible();
  await first.getByRole('button', { name: home.edit, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const options = dialog.locator('.personnel-option');
  await expect(options).toHaveCount(11);
  const confirm = dialog.getByRole('button', { name: pickerCopy.confirm, exact: true });
  const excessNotice = award.selectFewer.replace('{extra}', '3');
  await expect(dialog.getByText(excessNotice)).toBeVisible();
  await confirm.click();
  await confirm.click();
  await expect(page.locator('.toast-layer').getByText(excessNotice)).toHaveCount(0);
  const warning = dialog.getByRole('alert');
  await expect(warning).toHaveText(excessNotice);
  await expect(dialog.getByText(excessNotice, { exact: true })).toHaveCount(1);
  await expect(warning).toBeInViewport({ ratio: 1 });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('quota-feedback.png'), animations: 'disabled' });
  expect(writes).toBe(0);
  for (let index = 0; index < 3; index++) await options.nth(index).click();
  await confirm.click();
  await expect(page.locator('.merit-group .readonly-person-table tbody tr')).toHaveCount(11);
  await expect(page.locator('.toast-layer').getByText(award.saveSuccess)).toHaveCount(0);
  expect(writes).toBe(1);
  expect(ratingReads).toBe(1);
});

test('a dropped save response preserves the selection and reloads the authoritative list without writing twice', async ({ page }) => {
  await setup(page);
  let ids = ['assignment-a'];
  let writes = 0;
  await page.route('**/api/getPublicMeritList', route => route.fulfill({ json: meritResponse(ids) }));
  await page.route('**/api/submitMeritListDesignations', route => {
    writes++;
    ids = route.request().postDataJSON().designationAssignmentIds;
    return route.abort('failed');
  });
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', { name: home.meritList, exact: true }).click();
  await page.getByRole('button', { name: home.edit, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('.personnel-option').first().click();
  await dialog.locator('.personnel-option').last().click();
  const confirm = dialog.getByRole('button', { name: pickerCopy.confirm, exact: true });
  await confirm.click();
  await expect(dialog.getByText(award.saveResultUnknown)).toBeVisible();
  await expect(confirm).toBeDisabled();
  await expect(dialog.locator('.personnel-option').last()).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: home.reloadProfile, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.toast-layer').getByText(award.saveSuccess)).toBeVisible();
  await expect(page.locator('.merit-group .readonly-person-table tbody tr')).toContainText('Department B');
  expect(writes).toBe(1);
});
test('revoked permissions remove tabs, while a temporary independent read failure keeps retry visible', async ({ page }) => {
  await setup(page);
  let forbidden = false;
  let meritReads = 0;
  await page.route('**/api/getPublicResults', route => route.fulfill({ json: forbidden ? { status: 'no_permission' } : { status: 'error', message: 'Unavailable' } }));
  await page.route('**/api/getPublicMeritList', route => {
    meritReads++;
    return route.fulfill({ json: { status: 'no_permission' } });
  });
  await page.goto('/web/scoring/tasks');
  await expect(page.getByRole('tab', { name: home.meritList, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: home.reloadProfile })).toBeVisible();
  await expect(page.getByText(home.noVisibleTargets)).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
  forbidden = true;
  await page.getByRole('button', { name: home.reloadProfile }).click();
  await expect(page.getByRole('button', { name: home.reloadProfile })).toHaveCount(0);
  expect(meritReads).toBe(1);
  await expect(page.getByText(home.noVisibleTargets)).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

test('unverified publications never flash and a late prior activity cannot re-open them', async ({ page }) => {
  await mockApi(page);
  const list = [{ id: 'a', name: 'First' }, { id: 'b', name: 'Second' }];
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list } }));
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'success', targets: [
    { id: 'x', name: route.request().postDataJSON().activityId === 'a' ? 'Old task' : 'Current task' }] } }));
  let release;
  const deferred = new Promise(resolve => { release = resolve; });
  let reads = 0;
  for (const [key, data] of [['getPublicResults', result], ['getPublicMeritList', meritResponse()]]) {
    await page.route('**/api/' + key, async route => {
      const prior = route.request().postDataJSON().activityId === 'a';
      if (prior) await deferred;
      await route.fulfill({ json: prior ? data : { status: 'no_permission' } });
      reads++;
    });
  }
  try {
    await page.goto('/web/scoring/tasks');
    await expect(page.locator('.target-card')).toContainText('Old task');
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await page.locator('.scoring-activity-select select').selectOption('b');
    await expect(page.locator('.target-card')).toContainText('Current task');
    await expect.poll(() => reads).toBe(2);
  } finally { release(); }
  await expect.poll(() => reads).toBe(4);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.locator('.target-card')).toContainText('Current task');
});
test('saving blocks cancel, selection, tab and route changes until authoritative reread', async ({ page }) => {
  await setup(page);
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route('**/api/submitMeritListDesignations', async route => { await wait; await route.fulfill({ json: { status: 'success' } }); });
  await page.goto('/web/portal');
  await page.getByRole('button', { name: copy.portal.scoring, exact: true }).click();
  await page.getByRole('tab', { name: home.meritList, exact: true }).click();
  await page.getByRole('button', { name: home.edit, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: pickerCopy.confirm, exact: true }).click();
  await expect(page.getByRole('dialog').locator('.personnel-option').first()).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/scoring\/tasks$/);
  release();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});


test('designated merit roster uses shared rows and keeps same name assignments separate',async({page},info)=>{
  await setup(page);
  await page.route('**/api/getPublicMeritList',route=>route.fulfill({json:meritResponse(['assignment-a','assignment-b'])}));
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab',{name:home.meritList,exact:true}).click();
  const table=page.locator('.merit-group .readonly-person-table');
  await expect(table.getByRole('columnheader')).toHaveText([home.name,home.regularPosition]);
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.getByText('Member A',{exact:true})).toHaveCount(2);
  await expect(table.locator('tbody tr').nth(0)).toContainText('Department A');
  await expect(table.locator('tbody tr').nth(1)).toContainText('Department B');
  expect(await table.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  await table.scrollIntoViewIfNeeded();
  await expect(table).toHaveCSS('opacity','1');
  await page.screenshot({path:info.outputPath('merit-readonly-table.png'),fullPage:true,animations:'disabled'});
});


test('published work groups stay distinct across departments and shed stale filters', async ({page}) => {
  await setup(page);
  const response = structuredClone(result);
  for (const member of response.groups[0].members) member.displayFacts.workGroupName = 'Studio';
  await page.route('**/api/getPublicResults', route => route.fulfill({json:response}));
  await page.goto('/web/scoring/tasks');
  await page.getByRole('tab', {name:home.results,exact:true}).click();
  const filters = page.locator('.publication-filter-scroll');
  const filter = name => filters.getByRole('button',{name,exact:true});
  await filter('Studio Department A').click();
  await expect(filter('Studio Department A').locator('.chip-blue')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(page.locator('.result-member strong')).toHaveText(['Member A']);
  await filter('Department B').click();
  await expect(filter('Studio Department A')).toHaveCount(0);
  await expect(filter('Studio Department B')).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('.result-member strong')).toHaveText(['Member B']);
  await filter('Department B').click();
  await expect(filter('Studio Department A')).toBeVisible();
});
