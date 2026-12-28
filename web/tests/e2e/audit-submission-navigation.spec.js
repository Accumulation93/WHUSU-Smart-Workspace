import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';
import { mockApi, submissionDetail, callsOf } from './fixtures.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const detailUrl = '/web/audit/submission/submission-1';

test('audit lists keep refresh on one line and return from detail to the source', async ({ page }) => {
  const api = await mockApi(page);
  for (const [tab, method] of [['history', 'listMyApprovalHistory'], ['pending', 'listPendingApprovals'], ['my-submissions', 'listMySubmissions']]) {
    const url = '/web/audit/' + tab;
    await page.goto(url);
    const refresh = button(page, copy.audit.actionRefresh);
    await expect(refresh).toBeEnabled();
    expect(await refresh.evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getClientRects().length;
    })).toBe(1);
    await refresh.click();
    await expect.poll(() => callsOf(api.calls, method).length).toBe(2);
    await page.locator('.audit-row-open').first().click();
    await expect(page).toHaveURL(detailUrl);
    if (tab === 'history') await page.reload();
    await expect(page.locator('.audit-number')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await button(page, copy.audit.actionBackToList).click();
    await expect(page).toHaveURL(url);
    await expect(page.locator('.audit-row-open')).toBeVisible();
  }
});

test('direct entry falls back to applications and a failed read keeps the pending list origin', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: { status: 'forbidden' } }));
  await page.goto(detailUrl + '?from=https://example.invalid');
  await button(page, copy.audit.actionBackToList).click();
  await expect(page).toHaveURL('/web/audit/my-submissions');
  await page.goto('/web/audit/pending');
  await page.locator('.audit-row-open').click();
  await expect(page.getByText(feedback.forbidden)).toBeVisible();
  await button(page, copy.audit.actionBackToList).click();
  await expect(page).toHaveURL('/web/audit/pending');
});

test('admin submissions return to the admin list', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: {
    status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'audit.submissions': true }
  } }));
  await page.route('**/api/listAllAuditSubmissions', route => route.fulfill({ json: {
    status: 'success', submissions: [submissionDetail().submission]
  } }));
  const source = '/web/admin?subApp=audit&tab=auditSubmissions';
  await page.goto(source);
  await page.locator('.audit-submission strong').click();
  await button(page, copy.audit.actionBackToList).click();
  await expect(page).toHaveURL(source);
});

test('returning from the signing workspace preserves the pending list', async ({ page }) => {
  const api = await mockApi(page, { detail: { actionType: 'sign' } });
  await page.goto('/web/audit/pending');
  await page.locator('.audit-row-open').click();
  await button(page, signing.addInk).click();
  await expect(page).toHaveURL('/web/audit/signing');
  await button(page, signing.cancel).click();
  await expect(page).toHaveURL(detailUrl);
  await button(page, copy.audit.actionBackToList).click();
  await expect(page).toHaveURL('/web/audit/pending');
  expect(callsOf(api.calls, 'approveStep')).toHaveLength(0);
});

test('reject validation is visible next to its field, clears on correction, and never reloads a rejected write', async ({ page }) => {
  await mockApi(page);
  const writes = [];
  await page.route('**/api/rejectStep', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'forbidden' } });
  });
  await page.goto(detailUrl);
  const field = page.getByLabel(copy.audit.rejectReasonLabel);
  const reject = button(page, copy.audit.actionReject);
  const alert = page.getByRole('alert');
  await field.fill('  ');
  await reject.evaluate(node => node.scrollIntoView({ block: 'center' }));
  await reject.click();
  await expect(alert).toHaveText(copy.audit.rejectReasonRequired);
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(reject).toBeInViewport({ ratio: 1 });
  await expect(field).toHaveAccessibleDescription(copy.audit.rejectReasonRequired);
  await expect(button(page, signing.retry)).toHaveCount(0);
  expect(writes).toHaveLength(0);
  await field.fill('Missing details');
  await expect(alert).toHaveCount(0);
  await reject.click();
  await expect(alert).toHaveText(feedback.forbidden);
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(reject).toBeInViewport({ ratio: 1 });
  await expect(button(page, signing.retry)).toHaveCount(0);
  await expect(field).toHaveValue('Missing details');
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ submissionId: 'submission-1', stepId: 'step-2', rejectionReason: 'Missing details' });
});

test('retry after a successful rejection only rereads detail', async ({ page }) => {
  const api = await mockApi(page);
  let reads = 0;
  await page.route('**/api/getSubmissionDetail', route => {
    reads++;
    if (reads === 2) return route.fulfill({ json: { status: 'error' } });
    const data = submissionDetail({ canApproveCurrentStep: reads === 1 });
    if (reads > 2) data.submission.status = 'rejected';
    return route.fulfill({ json: data });
  });
  await page.goto(detailUrl);
  await page.getByLabel(copy.audit.rejectReasonLabel).fill('Missing details');
  await button(page, copy.audit.actionReject).click();
  await expect(button(page, copy.audit.actionReject)).toBeDisabled();
  await expect(button(page, signing.retry)).toBeInViewport();
  await button(page, signing.retry).click();
  await expect(page.locator('.hero .chip').first()).toHaveText(copy.audit.statusLabels.rejected);
  await expect(button(page, copy.audit.actionReject)).toHaveCount(0);
  expect(reads).toBe(3);
  expect(callsOf(api.calls, 'rejectStep')).toHaveLength(1);
});
