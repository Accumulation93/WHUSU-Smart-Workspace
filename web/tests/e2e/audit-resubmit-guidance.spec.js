import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';
import { callsOf, mockApi, submissionDetail } from './fixtures.js';

const path = '/web/audit/submission/submission-1';
const button = page => page.getByRole('button', { name: copy.audit.actionWithdraw, exact: true });
function record(status, options = {}) {
  const detail = submissionDetail({ userIsSubmitter: true, canApproveCurrentStep: false,
    userIsApprover: false, canUpdateSubmission: status === 'rejected' || status === 'withdrawn',
    canWithdrawSubmission: status === 'rejected' || status === 'in_progress', ...options });
  detail.submission.status = status;
  if (status === 'rejected') {
    detail.steps[1].status = 'rejected';
    detail.events.push({ id: 'reject', eventType: 'reject', stepIndex: 1, round: 1,
      operatorName: 'Reviewer', createdAt: '2026-03-02T04:00:00.000Z' });
  }
  return detail;
}

async function visit(page, records) {
  const api = await mockApi(page);
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: records.shift() }));
  await page.goto(path);
  await expect(page.getByRole('heading', { name: submissionDetail().submission.title })).toBeVisible();
  return api;
}

test('only an editable rejected application explains the direct path before optional withdrawal', async ({ page }, info) => {
  const api = await visit(page, [record('rejected'), record('withdrawn')]);
  await expect(button(page)).toHaveAccessibleDescription(copy.audit.rejectedResubmitHint);
  await page.locator('#audit-resubmit-hint').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('owner-rejected.png'), scale: 'css' });
  await button(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(copy.audit.withdrawRejectedConfirmBody)).toBeVisible();
  await page.screenshot({ path: info.outputPath('reject-confirm.png'), scale: 'css' });
  await dialog.getByRole('button', { name: copy.common.cancel }).click();
  expect(callsOf(api.calls, 'withdrawSubmission')).toHaveLength(0);
  await button(page).click();
  await button(dialog).click();
  await expect(page.getByText(copy.audit.withdrawnResubmitHint)).toBeVisible();
  await expect(page.getByText(copy.audit.rejectedResubmitHint)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);
  expect(callsOf(api.calls, 'withdrawSubmission').map(call => call.body)).toEqual([{ submissionId: 'submission-1' }]);
  await page.locator('#audit-resubmit-hint').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('owner-withdrawn.png'), scale: 'css' });
});

test('a successful withdrawal with a failed refresh clears the previous guidance', async ({ page }) => {
  const api = await visit(page, [record('rejected'), { status: 'error' }, record('withdrawn', { canUpdateSubmission: false })]);
  await expect(page.getByText(copy.audit.rejectedResubmitHint)).toBeVisible();
  await button(page).click();
  await button(page.getByRole('dialog')).click();
  const retry = page.getByRole('button', { name: signing.retry });
  await expect(retry).toBeVisible();
  await expect(page.locator('#audit-resubmit-hint')).toHaveCount(0);
  await retry.click();
  await expect(button(page)).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await expect(page.locator('#audit-resubmit-hint')).toHaveCount(0);
  expect(callsOf(api.calls, 'withdrawSubmission')).toHaveLength(1);
});

test('an active review explains withdrawal and never offers editing until the fresh detail allows it', async ({ page }, info) => {
  await visit(page, [record('in_progress'), { status: 'error' }, record('withdrawn')]);
  await expect(page.locator('#audit-resubmit-hint')).toHaveCount(0);
  await button(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(copy.audit.withdrawConfirmBody)).toBeVisible();
  await page.screenshot({ path: info.outputPath('active-confirm.png'), scale: 'css' });
  await button(dialog).click();
  const retry = page.getByRole('button', { name: signing.retry });
  await expect(retry).toBeVisible();
  await expect(page.locator('#audit-resubmit-hint')).toHaveCount(0);
  await expect(button(page)).toBeDisabled();
  await retry.click();
  await expect(page.getByText(copy.audit.withdrawnResubmitHint)).toBeVisible();
});

test('update and cancellation permissions are independent and missing permission is never inferred', async ({ page }) => {
  const legacy = record('rejected');
  delete legacy.canUpdateSubmission;
  const api = await visit(page, [
    record('rejected', { userIsSubmitter: false, userIsApprover: true }),
    record('rejected', { canUpdateSubmission: false }), legacy,
    record('withdrawn', { canUpdateSubmission: false }),
    record('rejected', { canWithdrawSubmission: false })
  ]);
  for (const [index, canCancel] of [false, true, true, false, false].entries()) {
    if (index) {
      await page.reload();
      await expect(page.getByRole('heading', { name: submissionDetail().submission.title })).toBeVisible();
    }
    await expect(button(page)).toHaveCount(Number(canCancel));
    if (index === 4) await expect(page.getByText(copy.audit.rejectedResubmitHint)).toBeVisible();
    else await expect(page.locator('#audit-resubmit-hint')).toHaveCount(0);
  }
  expect(callsOf(api.calls, 'withdrawSubmission')).toHaveLength(0);
});
