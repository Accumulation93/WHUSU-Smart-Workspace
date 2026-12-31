import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';
import admin from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import web from '../../src/locales/zh-CN/shared/web.js';
import copy from '../../src/locales/zh-CN/shared/workspaceInsights.js';

async function grant(page, capabilities) {
  await mockApi(page);
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', revision: 1,
    organizationId: 'org-1', contextId: 'ctx-assignment', role: 'user',
    capabilities, grantedCapabilities: capabilities
  } }));
}

const url = '/web/admin?subApp=hr&tab=hrInfo';
test('directory comparisons honor the visible assignments, search and same-assignment filters', async ({ page }, info) => {
  await grant(page, ['hr.people.read']);
  const role = (assignmentId, department, identityCategoryName) => ({ assignmentId, department, identityCategoryName });
  const rows = [
    { id: 'a', name: 'Morgan', assignments: [role('1', 'North', 'Lead'), role('2', 'North', 'Lead'), role('3', 'West', 'Member')] },
    { id: 'b', name: 'Taylor', assignments: [role('4', 'West', 'Member')] },
    { id: 'c', name: 'Cameron' }
  ];
  let reads = 0;
  await page.route('**/api/listHrProfileAdminData', route => {
    reads++;
    return route.fulfill({ json: { status: 'success', rows } });
  });
  await page.goto(url);
  const panel = page.getByRole('region', { name: copy.hr.title, exact: true });
  await panel.getByRole('button', { name: copy.open }).click();
  await expect(panel.locator('.insight-number')).toHaveText('3');
  await expect(panel.locator('dd strong')).toHaveText(['2', '1', '1']);
  await expect(panel).toContainText(copy.hr.multiple);
  await expect(panel).not.toContainText('Morgan');
  await panel.screenshot({ path: info.outputPath('member-comparison.png'), animations: 'disabled' });
  await panel.getByRole('button', { name: copy.hr.identity, exact: true }).click();
  await panel.getByRole('button', { name: 'North' }).click();
  await expect(panel.locator('.insight-number')).toHaveText('1');
  await expect(panel).not.toContainText(copy.hr.multiple);
  await panel.getByRole('button', { name: 'Member', exact: true }).click();
  await expect(panel).toContainText(copy.empty);
  await page.getByRole('searchbox').fill('Taylor');
  await expect(panel.locator('.insight-number')).toHaveText('1');
  await expect(panel).not.toContainText('North');
  await page.getByRole('searchbox').clear();
  await expect(panel.locator('.insight-number')).toHaveText('3');
  await page.getByRole('searchbox').fill('Cameron');
  await expect(panel).toHaveCount(0);
  expect(reads).toBe(1);
});

const board = page => page.getByRole('region', { name: personnel.directoryTotal, exact: true });
async function distribution(page, active, left) {
  const panel = board(page);
  await expect(panel.locator('.metric-number')).toHaveText(String(active + left));
  await expect(panel.locator('.metric-label')).toHaveText([admin.hrMembershipActive, admin.hrMembershipLeft]);
  await expect(panel.locator('.metric-count')).toHaveText([String(active), String(left)]);
  await expect(panel.getByRole('button')).toHaveCount(0);
  await expect(panel).not.toContainText('Morgan');
  await expect(page.getByText(web.admin.memberCount(active + left), { exact: true })).toHaveCount(0);
}

test('member distribution uses all filtered people including multiple and empty assignments', async ({ page }, info) => {
  await grant(page, ['hr.people.read']);
  const rows = Array.from({ length: 75 }, (_, i) => ({
    id: String(i), name: (i < 63 ? 'Morgan' : 'Taylor') + i, membershipStatus: i < 63 ? 'active' : 'left',
    assignments: i === 0 ? [{ assignmentId: 'a' }, { assignmentId: 'b' }] : []
  }));
  let reads = 0;
  await page.route('**/api/listHrProfileAdminData', route => {
    reads++;
    return route.fulfill({ json: { status: 'success', rows } });
  });
  await page.goto(url);
  await distribution(page, 63, 12);
  await expect(page.locator('.list-row')).toHaveCount(75);
  const panel = board(page);
  await panel.locator('.metric-track').evaluate(track => Promise.all(track.getAnimations().map(animation => animation.finished)));
  const geometry = await panel.evaluate(node => {
    const track = node.querySelector('.metric-track').getBoundingClientRect();
    return {
      share: node.querySelector('.metric-segment').getBoundingClientRect().width / track.width,
      fits: node.scrollWidth <= node.clientWidth && document.documentElement.scrollWidth <= window.innerWidth,
      beforeRows: node.getBoundingClientRect().bottom < document.querySelector('.list-row').getBoundingClientRect().top
    };
  });
  expect(geometry.share).toBeCloseTo(63 / 75, 2);
  expect(geometry.fits && geometry.beforeRows).toBe(true);
  await page.screenshot({ path: info.outputPath('directory.png'), animations: 'disabled' });
  const search = page.locator('input[type="search"]');
  await search.fill('Taylor');
  await distribution(page, 0, 12);
  await search.fill('missing');
  await expect(board(page)).toHaveCount(0);
  await expect(page.getByText(web.admin.memberCount(0), { exact: true })).toBeVisible();
  await search.clear();
  await distribution(page, 63, 12);
  expect(reads).toBe(1);
});

test('profile visibility takes precedence over an account record and keeps the original totals if status is absent', async ({ page }) => {
  await grant(page, ['hr.people.read', 'auth.accounts.read']);
  const rows = [{ id: '1', name: 'Morgan', membershipStatus: 'active' }, { id: '2', name: 'Alex' }];
  await page.route('**/api/listHrProfileAdminData', route => route.fulfill({ json: { status: 'success', rows } }));
  await page.route('**/api/listHrGovernance', route => route.fulfill({ json: {
    status: 'success', rows: rows.map(row => ({ ...row, hrId: row.id, membershipStatus: 'left',
      assignments: [{ assignmentId: row.id, department: 'Other' }] }))
  } }));
  await page.goto(url);
  await expect(page.getByText(web.admin.memberCount(2), { exact: true })).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: copy.hr.title, exact: true })).toHaveCount(0);
  await page.locator('input[type="search"]').fill('Morgan');
  await distribution(page, 1, 0);
});

test('governance-only distribution stays hidden on a failed or incomplete read and appears after recovery', async ({ page }) => {
  await grant(page, ['auth.accounts.read']);
  const rows = [{ id: '1', name: 'Morgan', membershipStatus: 'left', assignments: [{ assignmentId: '1', department: 'Other' }] }];
  const panel = page.getByRole('region', { name: copy.hr.title, exact: true });
  let result = { status: 'success', rows, totals: { total: 2 } };
  await page.route('**/api/listHrGovernance', route => route.fulfill({ json: result }));
  await page.goto(url);
  await expect(page.getByText(web.admin.memberCount(1), { exact: true })).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  result = { status: 'error' };
  await page.reload();
  const retry = page.getByRole('button', { name: personnel.dictionaryRetry, exact: true });
  await expect(retry).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  result = { status: 'success', rows, totals: { total: 1 } };
  await retry.click();
  await distribution(page, 0, 1);
  await panel.getByRole('button', { name: copy.open }).click();
  await expect(panel.locator('dt')).toHaveText(['Other']);
});
