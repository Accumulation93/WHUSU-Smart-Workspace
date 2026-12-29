import { expect, test } from '@playwright/test';
import { callsOf, mockApi, CURRENT_CONTEXT, NOTIFICATION_ITEM, sessionPayload, submissionDetail } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';

const author = { ...CURRENT_CONTEXT, contextId: 'second', assignmentId: 'job-2', assignmentLabel: 'B' };
const requestTitle = submissionDetail().submission.title;
const notice = { ...NOTIFICATION_ITEM, type: 'submission_rejected', organizationId: author.organizationId,
  contextId: author.contextId, displayFacts: { businessTitle: requestTitle } };

async function openNotice(page, replies, activate = true) {
  const api = await mockApi(page);
  const detailCalls = [], activations = [];
  let context = CURRENT_CONTEXT;
  function session() {
    const response = sessionPayload({ contextId: context.contextId, contextPatch: context });
    response.workContexts = [CURRENT_CONTEXT, author].map(item => ({ ...response.workContexts[0], ...item,
      label: item.assignmentLabel, isCurrent: item === context }));
    response.contexts = [CURRENT_CONTEXT, author];
    response.organizations[0].contextIds = response.contexts.map(item => item.contextId);
    return response;
  }
  await page.route('**/api/auth/contexts', route => route.fulfill({ json: session() }));
  await page.route('**/api/auth/contexts/activate', route => {
    activations.push(route.request().postDataJSON().contextId);
    if (activate) context = author;
    return route.fulfill({ json: session() });
  });
  await page.route('**/api/listNotifications', route => route.fulfill({ json: {
    status: 'success', items: [notice], total: 1, unreadCount: 1, nextCursor: ''
  } }));
  await page.route('**/api/getSubmissionDetail', async route => {
    detailCalls.push([context.assignmentId, route.request().postDataJSON().submissionId]);
    await route.fulfill({ json: await replies.shift() });
  });
  await page.goto('/web/portal');
  await page.locator('.notification-unread').first().click();
  await page.getByRole('button', { name: copy.messages.switchAndView, exact: true }).click();
  await expect.poll(() => activations).toEqual([author.contextId]);
  return { detailCalls, reads: () => callsOf(api.calls, 'markNotificationRead') };
}

test('rejected submission notification uses the submitting role and waits for a matching detail', async ({ page }, info) => {
  const detail = submissionDetail({ userIsSubmitter: true, userIsApprover: false, canApproveCurrentStep: false });
  const snapshot = { role: 'user', assignmentId: author.assignmentId, assignmentLabel: author.assignmentLabel };
  Object.assign(detail.submission, { status: 'rejected', submittedBy: 'hr-1', submitterName: author.name,
    submittedPersonId: author.personId, submittedAssignmentId: author.assignmentId, submittedContextSnapshot: snapshot });
  Object.assign(detail.events[0], { operatorName: author.name, operatorPersonId: author.personId,
    operatorContextSnapshot: snapshot, operatorAssignmentId: author.assignmentId });
  const processedAt = '2026-03-02T03:00:00.000Z';
  Object.assign(detail.steps[1], { status: 'rejected', processedAt });
  detail.events.push({ id: 'event-3', eventType: 'reject', round: 1, stepIndex: 1,
    operatorName: 'Reviewer', createdAt: processedAt });
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const { reads, detailCalls } = await openNotice(page, [pending, { status: 'forbidden' }, detail]);
  await expect.poll(() => detailCalls).toEqual([[author.assignmentId, notice.targetId]]);
  expect(reads()).toHaveLength(0);
  finish({ ...detail, submission: { ...detail.submission, id: 'unrelated' } });
  const retry = page.getByRole('button', { name: signing.retry, exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByText(detail.submission.title)).toHaveCount(0);
  expect(reads()).toHaveLength(0);
  await retry.click();
  await expect.poll(() => detailCalls.length).toBe(2);
  await expect(retry).toBeVisible();
  expect(reads()).toHaveLength(0);
  await page.screenshot({ path: info.outputPath('rejected-unread.png') });
  await retry.click();
  await expect(page.getByText(detail.submission.title).first()).toBeVisible();
  await expect.poll(() => reads().map(item => item.body)).toEqual([{ id: notice.id, organizationId: notice.organizationId }]);
  await page.screenshot({ path: info.outputPath('rejected-opened.png') });
});

test('a stale switch never opens a notification with the other role', async ({ page }) => {
  const { reads, detailCalls } = await openNotice(page, [], false);
  await expect(page.getByText(copy.messages.selectOrganizationOrWorkContext).first()).toBeVisible();
  expect(detailCalls).toHaveLength(0);
  expect(reads()).toHaveLength(0);
});
