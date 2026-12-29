import { expect, test } from '@playwright/test';
import { mockApi, callsOf } from './fixtures.js';
import home from '../../src/locales/zh-CN/shared/home.js';
import publication from '../../src/locales/zh-CN/shared/scoringPublication.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';

const current = { id: 'a', name: 'Current A', isCurrent: true };
const target = { id: 'b', name: 'Published B', isCurrent: false, canViewResults: true };
const notice = { id: 'notice-b', type: 'score_results_published', isRead: false, category: 'scoring',
  targetType: 'result_publication', targetId: 'publication-b', organizationId: 'org-1', contextId: 'ctx-assignment',
  targetUrl: '/subpackages/workspace/pages/home/home?subApp=scoring&activityId=b&tab=results',
  displayFacts: { businessTitle: target.name } };
const published = { status: 'success', results: [{ name: 'Published member', finalScore: '91.000' }] };

async function setup(page, replies, list = [current, target], item = notice) {
  const api = await mockApi(page);
  const ids = [];
  await page.route('**/api/listNotifications', route => route.fulfill({ json: {
    status: 'success', items: [item], total: 1, unreadCount: 1, nextCursor: ''
  } }));
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list } }));
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'success',
    targets: [{ id: 'member', name: 'Pending member', scoreStatus: 'pending' }] } }));
  await page.route('**/api/getPublicMeritList', route => route.fulfill({ json: { status: 'not_published' } }));
  await page.route('**/api/getPublicResults', async route => {
    ids.push(route.request().postDataJSON().activityId);
    await route.fulfill({ json: await replies.shift() });
  });
  await page.goto('/web/portal');
  await page.locator('.notification-item').filter({ hasText: target.name }).click();
  await expect(page).toHaveURL(item === notice ? /\/scoring\/tasks\?activityId=b&tab=results$/ : /\/scoring\/tasks\?activityId=b$/);
  return { ids, reads: () => callsOf(api.calls, 'markNotificationRead') };
}

test('publication notification opens only the selected authorized activity and confirms it once after display', async ({ page }, info) => {
  let finish;
  const waiting = new Promise(resolve => { finish = resolve; });
  const { ids, reads } = await setup(page, [waiting, { status: 'not_published' }]);
  await expect.poll(() => ids).toEqual(['b']);
  expect(reads()).toHaveLength(0);
  finish(published);
  await expect(page.getByRole('tab', { name: home.text.results, exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.scoring-activity-select select')).toHaveValue('b');
  await expect(page.getByText('Published member')).toBeVisible();
  await expect.poll(() => reads().map(call => call.body)).toEqual([{ id: notice.id, organizationId: notice.organizationId }]);
  await page.screenshot({ path: info.outputPath('publication-b.png'), fullPage: true });
  await page.locator('.scoring-activity-select select').selectOption('a');
  await expect(page.getByText('Pending member')).toBeVisible();
  await expect(page.getByText('Published member')).toHaveCount(0);
  expect(ids).toEqual(['b', 'a']);
  expect(reads()).toHaveLength(1);
  expect(await page.pageErrors()).toEqual([]);
});

test('withdrawn and restricted publications do not mark the notification read or display partial results', async ({ page }) => {
  const { ids, reads } = await setup(page, [{ ...published, page: { next: 'more', total: 2 } }, { status: 'no_permission' }]);
  await expect(page.getByText(publication.noViewPermission, { exact: true })).toBeVisible();
  await expect(page.getByText('Published member')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: home.text.results, exact: true })).toHaveCount(0);
  expect(ids).toEqual(['b', 'b']);
  expect(reads()).toHaveLength(0);
  expect(await page.pageErrors()).toEqual([]);
});

test('missing publication activity never falls back to the current activity or marks a notification read', async ({ page }) => {
  const { ids, reads } = await setup(page, [], [current]);
  await expect(page.getByText(extension.activityUnavailable, { exact: true })).toBeVisible();
  expect(ids).toHaveLength(0);
  expect(reads()).toHaveLength(0);
  expect(await page.pageErrors()).toEqual([]);
});

for (const [status, message] of [['not_published', publication.notPublished], ['activity_not_found', extension.activityUnavailable]]) {
  test('withdrawal or removal after directory lookup keeps the notification unread: ' + status, async ({ page }, info) => {
    const { ids, reads } = await setup(page, [{ status }]);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath(status + '.png') });
    await expect(page.getByText(publication.noViewPermission, { exact: true })).toHaveCount(0);
    expect(ids).toEqual(['b']);
    expect(reads()).toHaveLength(0);
    expect(await page.pageErrors()).toEqual([]);
  });
}

test('ordinary scoring reminders open the pending task list even when a publication is available', async ({ page }) => {
  const task = { ...notice, id: 'task-b', type: 'score_activity_started', targetId: 'b', targetType: 'score_activity',
    targetUrl: '/subpackages/workspace/pages/home/home?subApp=scoring&activityId=b' };
  const { reads } = await setup(page, [published], [current, target], task);
  await expect(page.locator('.scoring-activity-select select')).toHaveValue('b');
  await expect(page.getByText('Pending member')).toBeVisible();
  await expect(page.getByText('Published member')).toHaveCount(0);
  await expect.poll(() => reads().map(call => call.body)).toEqual([{ id: task.id, organizationId: task.organizationId }]);
  expect(await page.pageErrors()).toEqual([]);
});
