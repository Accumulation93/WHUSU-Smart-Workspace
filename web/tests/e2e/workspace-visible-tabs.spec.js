import { test, expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import directory from '../../src/locales/zh-CN/shared/contactDirectory.js';
import venue from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';

async function authorize(page, capabilities, grantedCapabilities = [], workContexts = [], role = 'user') {
  await mockApi(page, { emptySubmissions: true, emptyPending: true, emptyHistory: true });
  const context = { contextId: 'ctx-assignment', organizationId: 'org-1', role,
    accountType: role, assignmentId: role === 'user' ? 'post-1' : '', name: 'Member' };
  const reads = [];
  page.on('request', request => {
    if (request.url().includes('/api/')) reads.push(request.url().split('/').pop());
  });
  await page.route('**/api/auth/contexts', route => route.fulfill({ json: { status: 'success', identityModel: 'unified', context, user: context, workContexts } }));
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', organizationId: context.organizationId, contextId: context.contextId, role: context.role,
    capabilities, grantedCapabilities
  } }));
  return reads;
}

async function refreshPermissions(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

test('approval-only access opens a usable audit list without the submissions request', async ({ page }) => {
  const reads = await authorize(page, ['audit.submissions.approve']);
  await page.goto('/web/audit/my-submissions');
  await expect(page).toHaveURL(/audit\/pending$/);
  await expect(page.locator('.section-title')).toContainText(copy.audit.tabPending);
  await expect(page.locator('.tabs')).toHaveCount(0);
  await expect.poll(() => reads.includes('listPendingApprovals')).toBe(true);
  expect(reads).not.toContain('listMySubmissions');
});

test('submission read access preserves empty history and removes creation and pending', async ({ page }, info) => {
  const grants = ['audit.submissions.read'];
  const reads = await authorize(page, grants);
  await page.goto('/web/audit/pending');
  await expect(page).toHaveURL(/audit\/my-submissions$/);
  await expect(page.locator('.tabs button')).toHaveText([copy.audit.tabMySubmissions, copy.audit.tabHistory]);
  await expect(page.getByRole('button', { name: copy.audit.actionCreate, exact: true })).toHaveCount(0);
  expect(reads).not.toContain('listPendingApprovals');
  await page.getByRole('button', { name: copy.audit.tabHistory, exact: true }).click();
  await expect(page.getByText(copy.audit.emptyHistory, { exact: true })).toBeVisible();
  await page.screenshot({ animations: 'disabled', scale: 'css', path: info.outputPath('audit-read-only.png') });
  grants.splice(0, 1, 'audit.submissions.approve');
  await refreshPermissions(page);
  await expect(page).toHaveURL(/audit\/pending$/);
  await expect(page.locator('.tabs')).toHaveCount(0);
});

test('venue history requires both permissions and cannot force the approval queue to load', async ({ page }, info) => {
  const grants = ['venue.bookings.read'];
  const reads = await authorize(page, grants);
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: { status: 'success', bookings: [] } }));
  await page.route('**/api/listVenueApprovalHistory', route => route.fulfill({ json: { status: 'success', history: [] } }));
  await page.goto('/web/venue/history');
  await expect(page).toHaveURL(/venue\/mine$/);
  await expect(page.locator('.section-title')).toContainText(venue.copy_decce2c059);
  expect(reads).not.toContain('listVenueApprovalHistory');
  grants.push('venue.approvalHistory.read');
  await refreshPermissions(page);
  await page.getByRole('button', { name: copy.venue.historyTitle, exact: true }).click();
  await expect(page).toHaveURL(/venue\/history$/);
  await expect(page.locator('.section-title')).toContainText(copy.venue.historyTitle);
  await expect.poll(() => reads.includes('listVenueApprovalHistory')).toBe(true);
  expect(reads).not.toContain('listPendingVenueApprovals');
  await page.screenshot({ animations: 'disabled', scale: 'css', path: info.outputPath('venue-history-only.png') });
});

test('member directory loses access without losing the profile', async ({ page }) => {
  const grants = ['contacts.entries.read'];
  await authorize(page, grants);
  await page.route('**/api/getUserHrProfile', route => route.fulfill({ json: { status: 'success', profile: { name: 'Member' } } }));
  await page.goto('/web/hr/profile?tab=directory');
  await expect(page.getByRole('button', { name: directory.title, exact: true })).toBeVisible();
  grants.pop();
  await refreshPermissions(page);
  await expect(page.locator('form')).toBeVisible();
  await expect(page.locator('.tabs')).toHaveCount(0);
});

test('a stale directory rule link falls back to the only accessible personnel panel', async ({ page }, info) => {
  const grants = ['hr.people.read'];
  await authorize(page, grants, grants);
  await page.route('**/api/listHrProfileAdminData', route => route.fulfill({ json: { status: 'success', rows: [{ id: 'member', name: 'Visible profile' }] } }));
  await page.goto('/web/admin?subApp=hr&tab=hrInfo&copyKind=hr.directoryRules');
  await expect(page.getByText('Visible profile', { exact: true })).toBeVisible();
  await expect(page.locator('.tabs')).toHaveCount(0);
  await page.screenshot({ animations: 'disabled', scale: 'css', path: info.outputPath('single-personnel-panel.png') });
});

test('import-only grants do not open a personnel management area without a usable panel', async ({ page }) => {
  const grants = ['hr.import.read'];
  await authorize(page, grants, grants);
  await page.route('**/api/getUserHrProfile', route => route.fulfill({ json: { status: 'success', profile: { name: 'Member' } } }));
  await page.goto('/web/hr/profile?area=management');
  await expect(page.locator('form')).toBeVisible();
  await expect(page.locator('.tabs')).toHaveCount(0);
});

test('cross-role venue approvals remain discoverable and vanish when the last pending item is cleared', async ({ page }) => {
  await authorize(page, ['venue.resources.read'], [], [{ contextId: 'other-role' }]);
  let pending = [{ id: 'item', title: 'Another role', canProcessInCurrentContext: false }];
  await page.route('**/api/listVenuesForBooking', route => route.fulfill({ json: { status: 'success', venues: [] } }));
  await page.route('**/api/listPendingVenueApprovals', route => route.fulfill({ json: { status: 'success', pending } }));
  await page.goto('/web/venue/bookings');
  await page.getByRole('button', { name: copy.venue.pendingTitle, exact: true }).click();
  await expect(page.getByText('Another role', { exact: true })).toBeVisible();
  pending = [];
  await page.reload();
  await expect(page).toHaveURL(/venue\/bookings$/);
  await expect(page.locator('.tabs')).toHaveCount(0);
});

test('a management role without an assignment skips ordinary audit tabs', async ({ page }) => {
  const grants = ['audit.submissions.read'];
  const reads = await authorize(page, grants, grants, [], 'admin');
  await page.route('**/api/listAllAuditSubmissions', route => route.fulfill({ json: {
    status: 'success', submissions: [{ id: 's1', title: 'Visible submission', status: 'approved', submissionNumber: 'A001' }]
  } }));
  await page.goto('/web/audit/my-submissions');
  await expect(page.locator('.audit-submission')).toContainText('Visible submission');
  await expect(page.locator('.tabs')).toHaveCount(0);
  expect(reads).not.toContain('listMySubmissions');
});
