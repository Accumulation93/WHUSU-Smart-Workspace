import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';
import { mockApi } from './fixtures.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const records = Array.from({ length: 101 }, (_, i) => ({
  id: 'item-' + (i + 1), title: 'Application ' + (i + 1), submissionNumber: 'SP-' + (i + 1),
  status: 'approved', createdAt: '2026-12-24T10:00:00Z', myLastActionAt: '2026-12-24T11:00:00Z',
  submitterName: 'Alex', mySteps: [{ sortOrder: 1, status: 'approved' }]
}));
const rows = page => page.locator('.audit-row-open');
const reply = (route, key, values) => route.fulfill({ json: { status: 'success', [key]: values } });

for (const [tab, api, key] of [
  ['my-submissions', 'listMySubmissions', 'submissions'],
  ['history', 'listMyApprovalHistory', 'items']
]) {
  test(tab + ' opens the 51st record and stops on the last page', async ({ page }) => {
    await mockApi(page);
    const requests = [];
    await page.route('**/api/' + api, route => {
      const { offset = 0, limit = 50 } = route.request().postDataJSON();
      requests.push(offset);
      return reply(route, key, records.slice(0, 51).slice(offset, offset + limit));
    });
    await page.goto('/web/audit/' + tab);
    await expect(rows(page)).toHaveCount(50);
    await button(page, signing.more).click();
    await expect(rows(page)).toHaveCount(51);
    await expect(button(page, signing.more)).toHaveCount(0);
    await expect(rows(page).last()).toContainText(records[50].title);
    expect(requests).toEqual([0, 50]);
    await rows(page).last().click();
    await expect(page).toHaveURL(/\/audit\/submission\/item-51$/);
  });

  test(tab + ' keeps rows on failure and retries the same offset once', async ({ page }) => {
    await mockApi(page);
    const requests = [];
    let resume;
    const pending = new Promise(resolve => { resume = resolve; });
    await page.route('**/api/' + api, async route => {
      const { offset = 0, limit = 50 } = route.request().postDataJSON();
      requests.push(offset);
      if (requests.length === 2) {
        await pending;
        return route.fulfill({ status: 503, json: { status: 'error' } });
      }
      const source = [records[0], ...records];
      return reply(route, key, (offset ? source : records).slice(offset, offset + limit));
    });
    await page.goto('/web/audit/' + tab);
    const more = button(page, signing.more);
    await more.evaluate(node => { node.click(); node.click(); });
    await expect.poll(() => requests.length).toBe(2);
    await expect(rows(page)).toHaveCount(50);
    resume();
    const retry = button(page, signing.retry);
    await expect(retry).toBeVisible();
    await expect(rows(page)).toHaveCount(50);
    expect((await page.locator('.notice-line').boundingBox()).y).toBeGreaterThan((await rows(page).last().boundingBox()).y);
    await retry.click();
    await expect(rows(page)).toHaveCount(99);
    await expect(page.locator('.notice-line')).toHaveCount(0);
    await more.click();
    await expect(rows(page)).toHaveCount(101);
    expect(requests).toEqual([0, 50, 50, 100]);
    await expect(rows(page).last()).toContainText(records[100].title);
    await expect(more).toHaveCount(0);
    await button(page, copy.audit.actionRefresh).click();
    await expect(rows(page)).toHaveCount(50);
    expect(requests.at(-1)).toBe(0);
  });
}

test('changing application status resets the offset and ignores late append responses', async ({ page }) => {
  await mockApi(page);
  let resume;
  const pending = new Promise(resolve => { resume = resolve; });
  const requests = [];
  await page.route('**/api/listMySubmissions', async route => {
    const { offset = 0, limit = 50, status = '' } = route.request().postDataJSON();
    requests.push([offset, status]);
    if (status === 'approved' && offset) await pending;
    const source = status === 'rejected' ? records.slice(0, 50).map(row => ({ ...row, title: 'Other ' + row.id, status })) : records;
    return reply(route, 'submissions', source.slice(offset, offset + limit));
  });
  await page.goto('/web/audit/my-submissions');
  await expect(rows(page)).toHaveCount(50);
  await button(page, copy.audit.statusLabels.approved).click();
  await expect.poll(() => requests.length).toBe(2);
  await button(page, signing.more).click();
  await expect.poll(() => requests.length).toBe(3);
  await button(page, copy.audit.statusLabels.rejected).click();
  await expect(rows(page).first()).toContainText('Other item-1');
  const late = page.waitForResponse(response => response.url().endsWith('/api/listMySubmissions')
    && response.request().postDataJSON().offset === 50);
  resume();
  await (await late).finished();
  await expect(rows(page)).toHaveCount(50);
  await expect(rows(page).first()).toContainText('Other item-1');
  await expect(button(page, signing.more)).toHaveCount(0);
  expect(requests).toEqual([[0, ''], [0, 'approved'], [50, 'approved'], [0, 'rejected']]);
});

test('marking read covers unread submissions from both pages and runs once', async ({ page }) => {
  await mockApi(page);
  let unread = true;
  let writes = 0;
  await page.route('**/api/listMySubmissions', route => {
    const { offset, limit } = route.request().postDataJSON();
    return reply(route, 'submissions', records.slice(0, 51).slice(offset, offset + limit)
      .map(row => ({ ...row, isUnread: unread })));
  });
  await page.route('**/api/markAllSubmissionsRead', route => {
    writes++;
    unread = false;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/audit/my-submissions');
  await button(page, signing.more).click();
  await expect(page.locator('.unread-dot')).toHaveCount(51);
  await button(page, copy.audit.markAllRead).evaluate(node => { node.click(); node.click(); });
  await expect(page.locator('.unread-dot')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(51);
  expect(writes).toBe(1);
  await button(page, copy.audit.actionRefresh).click();
  await button(page, signing.more).click();
  await expect(rows(page)).toHaveCount(51);
  await expect(button(page, copy.audit.markAllRead)).toHaveCount(0);
});
