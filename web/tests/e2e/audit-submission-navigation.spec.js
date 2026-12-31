import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';
import nativeCopy from '../../src/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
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
  await expect(alert).toHaveText(feedback.writeRejected);
  await expect(reject).toBeEnabled();
  await expect(field).toBeEditable();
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

for (const reject of [false, true]) {
  const action = reject ? 'rejectStep' : 'approveStep';
  test(action + ' replay shows the other device’s decision and never claims to save the new text', async ({ page }) => {
    await mockApi(page);
    const requests = [];
    const key = reject ? 'rejectionReason' : 'comment';
    const status = reject ? 'rejected' : 'approved';
    let reads = 0;
    await page.route('**/api/getSubmissionDetail', route => {
      reads++;
      if (reject && reads === 2) return route.fulfill({ status: 503, json: { status: 'error' } });
      const data = submissionDetail({ canApproveCurrentStep: reads === 1 });
      if (reads > 1) {
        data.submission.status = data.steps[1].status = status;
        data.steps[1][key] = 'Other device';
      }
      return route.fulfill({ json: data });
    });
    await page.route('**/api/' + action, route => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: 'success', idempotent: true } });
    });
    await page.goto(detailUrl);
    const field = page.getByLabel(reject ? copy.audit.rejectReasonLabel : copy.audit.approveCommentLabel);
    await field.fill('My change');
    await button(page, reject ? copy.audit.actionReject : copy.audit.actionApprove).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText(nativeCopy.approvalAlreadyHandled);
    if (reject) {
      await expect(field).toBeDisabled();
      await button(page, signing.retry).click();
    }
    await expect(alert).toHaveText(nativeCopy.approvalAlreadyHandled);
    await expect(alert).toBeInViewport();
    await expect(button(page, signing.retry)).toHaveCount(0);
    await expect(field).toHaveCount(0);
    await expect(page.getByText('Other device', { exact: true })).toBeVisible();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ submissionId: 'submission-1', stepId: 'step-2', [key]: 'My change' });
    expect(reads).toBe(reject ? 3 : 2);
  });
}

test('approval timeout locks the draft until a detail refresh confirms it is still actionable', async ({ page }) => {
  const api = await mockApi(page);
  let writes = 0;
  await page.route('**/api/approveStep', route => {
    writes++;
    return route.fulfill({ status: 408, json: {} });
  });
  await page.goto(detailUrl);
  const field = page.getByLabel(copy.audit.approveCommentLabel);
  await field.fill('First comment');
  await button(page, copy.audit.actionApprove).click();
  await expect(page.getByRole('alert')).toContainText(nativeCopy.copy_0531ed9e78);
  await expect(field).toBeDisabled();
  await expect(button(page, copy.audit.actionApprove)).toBeDisabled();
  await expect(button(page, copy.audit.actionReject)).toBeDisabled();
  await button(page, signing.retry).click();
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue('First comment');
  expect(writes).toBe(1);
  expect(callsOf(api.calls, 'getSubmissionDetail')).toHaveLength(2);
});

test('a timed-out rejection only retains the reason for the same pending step', async ({ page }) => {
  await mockApi(page);
  const data = submissionDetail();
  const first = data.steps[1];
  data.steps.push({ ...first, id: 'step-3', sortOrder: 2, stepName: 'Next review' });
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: data }));
  let writes = 0;
  await page.route('**/api/rejectStep', route => {
    writes++;
    return route.abort('timedout');
  });
  await page.goto(detailUrl);
  const field = page.getByLabel(copy.audit.rejectReasonLabel);
  await field.fill('Only for this step');
  await button(page, copy.audit.actionReject).click();
  await expect(field).toBeDisabled();
  await button(page, signing.retry).click();
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue('Only for this step');
  await button(page, copy.audit.actionReject).click();
  await expect(field).toBeDisabled();
  first.status = 'approved';
  data.submission.currentStepIndex = 2;
  await button(page, signing.retry).click();
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue('');
  expect(writes).toBe(2);
});

for (const state of ['approved', 'rejected', 'bypassed', 'withdrawn', 'denied', 'next']) {
  test('a refused decision checks the original step once and renders ' + state, async ({ page }) => {
    await mockApi(page);
    const data = submissionDetail();
    const original = data.steps[1];
    let reads = 0, writes = 0;
    await page.route('**/api/getSubmissionDetail', route => {
      reads++;
      return route.fulfill({ json: data });
    });
    const reject = state === 'rejected' || state === 'denied';
    await page.route('**/api/' + (reject ? 'rejectStep' : 'approveStep'), route => {
      writes++;
      data.canApproveCurrentStep = state === 'next';
      if (state === 'next') {
        data.steps.push({ ...original, id: 'next', stepName: 'Next review', sortOrder: 2 });
        data.submission.currentStepIndex = 2;
        original.status = 'approved';
      } else if (state === 'withdrawn') data.submission.status = 'withdrawn';
      else if (state !== 'denied') {
        data.submission.status = original.status = state === 'rejected' ? 'rejected' : 'approved';
        if (state === 'bypassed') original.processedContextSnapshot = { bypassedStep: true };
      }
      return route.fulfill({ json: { status: 'forbidden' } });
    });
    await page.goto(detailUrl);
    const comment = page.getByLabel(copy.audit.approveCommentLabel);
    const reason = page.getByLabel(copy.audit.rejectReasonLabel);
    await comment.fill('Original comment');
    await reason.fill('Original reason');
    await button(page, reject ? copy.audit.actionReject : copy.audit.actionApprove).click();
    if (state === 'next') {
      await expect(comment).toBeEnabled();
      await expect(comment).toHaveValue('');
      await expect(reason).toHaveValue('');
    } else {
      await expect(button(page, copy.audit.actionApprove)).toHaveCount(0);
      await expect(button(page, copy.audit.actionReject)).toHaveCount(0);
    }
    const alert = page.getByRole('alert');
    if (state === 'denied') await expect(alert).toHaveText(feedback.forbidden);
    else if (state === 'withdrawn' || state === 'bypassed') await expect(alert).toHaveCount(0);
    else if (state === 'next') {
      await expect(alert.locator('strong')).toHaveText(original.stepName);
      await expect(alert.locator('span')).toHaveText(nativeCopy.approvalAlreadyHandled);
    }
    else await expect(alert).toHaveText(nativeCopy.approvalAlreadyHandled);
    if (state !== 'withdrawn' && state !== 'bypassed') {
      await expect(alert).toBeInViewport({ ratio: 1 });
      await expect.poll(() => alert.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + 2));
      })).toBe(true);
    }
    expect(writes).toBe(1);
    expect(reads).toBe(2);
  });
}

test('an inconclusive decision check retries only the read and hides detail if access is lost', async ({ page }) => {
  await mockApi(page);
  let reads = 0, writes = 0;
  await page.route('**/api/getSubmissionDetail', route => {
    reads++;
    if (reads === 2) return route.abort('timedout');
    if (reads === 3) return route.fulfill({ json: { status: 'forbidden' } });
    return route.fulfill({ json: submissionDetail() });
  });
  await page.route('**/api/rejectStep', route => {
    writes++;
    return route.fulfill({ json: { status: 'forbidden' } });
  });
  await page.goto(detailUrl);
  const reason = page.getByLabel(copy.audit.rejectReasonLabel);
  await reason.fill('Original reason');
  await button(page, copy.audit.actionReject).click();
  await expect(page.getByRole('alert')).toContainText(copy.audit.loadFailed);
  await expect(reason).toBeDisabled();
  await expect(button(page, copy.audit.actionApprove)).toBeDisabled();
  await button(page, signing.retry).click();
  await expect(page.getByText(feedback.resourceUnavailable)).toBeVisible();
  await expect(page.locator('.audit-number')).toHaveCount(0);
  await expect(reason).toHaveCount(0);
  await button(page, signing.retry).click();
  await expect(reason).toBeEnabled();
  await expect(reason).toHaveValue('Original reason');
  await expect(page.getByRole('alert')).toHaveText(feedback.writeRejected);
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
  await expect(button(page, signing.retry)).toHaveCount(0);
  expect(reads).toBe(4);
  expect(writes).toBe(1);
});
