import { expect, test } from '@playwright/test';
import { callsOf, mockApi, NOTIFICATION_ITEM } from './fixtures.js';
import messages from '../../src/locales/zh-CN/shared/messages.js';
import copy from '../../src/locales/zh-CN/index.js';

const organizations = [{ id: 'org-1', name: 'North' }, { id: 'org-2', name: 'West' }];

function notice(id, isRead = true, org = organizations[0]) {
  return {
    ...NOTIFICATION_ITEM, id: String(id), organizationId: org.id, organizationName: org.name,
    displayFacts: { businessTitle: 'Notice ' + id }, isRead
  };
}

function inbox(size) {
  return Array.from({ length: size }, (_, i) => notice(size - i));
}

function windowOf(rows, { organizationId, limit, cursor }) {
  const remaining = cursor ? rows.filter(row => Number(row.id) < Number(cursor)) : rows;
  const items = remaining.slice(0, limit);
  return {
    status: 'success', organizations, selectedOrganizationId: organizationId,
    items, nextCursor: items.length < remaining.length ? items.at(-1).id : '',
    total: rows.length, unreadCount: rows.filter(row => !row.isRead).length
  };
}

async function openInbox(page, respond) {
  const api = await mockApi(page, { emptyTodos: true });
  const reads = [];
  await page.route('**/api/listNotifications', async route => {
    const request = route.request().postDataJSON();
    reads.push(request);
    const json = await respond(request, reads.length);
    await route.fulfill({ json });
  });
  await page.goto('/web/messages?tab=notifications');
  const more = page.locator('.message-list + button');
  await expect(more).toBeEnabled();
  return {
    reads, more, rows: page.locator('.notification-item'), board: page.locator('.panel-head .metric-count'),
    notice: page.locator('.notice-line'), dots: page.locator('.notification-dot'),
    todoReads: () => callsOf(api.calls, 'listTodos').length
  };
}

for (const change of ['stable', 'insert', 'drop', 'read', 'empty']) {
  test('notification counts and rows match after a page boundary: ' + change, async ({ page }, info) => {
    const rows = inbox(21);
    if (change === 'read') rows[0].isRead = false;
    const ui = await openInbox(page, request => windowOf(rows, request));
    if (change === 'insert') rows.unshift(notice(22, false));
    if (change === 'drop') rows.shift();
    if (change === 'read') rows[0].isRead = true;
    if (change === 'empty') rows.length = 0;
    await ui.more.click();
    await expect(ui.more).toHaveCount(0);
    await expect(ui.notice).toHaveCount(0);
    await expect(ui.rows).toHaveCount(rows.length);
    const unread = rows.filter(row => !row.isRead).length;
    await expect(ui.dots).toHaveCount(unread);
    if (rows.length) {
      await expect(ui.board).toHaveText(messages.overview.unreadRatio(unread, rows.length));
      await expect(ui.rows.first()).toContainText(rows[0].displayFacts.businessTitle);
      await expect(ui.rows.last()).toContainText(rows.at(-1).displayFacts.businessTitle);
    } else {
      await expect(page.locator('.empty-state')).toHaveText(copy.messages.noNotifications);
    }
    expect(ui.todoReads()).toBe(1);
    expect(ui.reads.map(request => request.cursor || '')).toEqual(change === 'stable' ? ['', '2'] : ['', '2', '']);
    if (change !== 'stable') expect(ui.reads[2].refresh).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (rows.length) await expect(ui.rows.nth(1)).toBeInViewport();
    await page.screenshot({ path: info.outputPath(change + '.png'), animations: 'disabled' });
  });
}

for (const change of ['read', 'insert']) {
  test('polling replaces all visible notification pages together after a concurrent ' + change, async ({ page }) => {
    await page.clock.install();
    const rows = inbox(41);
    rows[0].isRead = change !== 'read';
    const ui = await openInbox(page, (request, index) => {
      if (index === 5) {
        if (change === 'read') rows[0].isRead = true;
        else rows.unshift(notice(42, false));
      }
      return windowOf(rows, request);
    });
    await ui.more.click();
    await expect(ui.rows).toHaveCount(40);
    await ui.more.click();
    await expect(ui.rows).toHaveCount(41);
    await page.clock.fastForward(31000);
    const unread = change === 'read' ? 0 : 1;
    const total = change === 'read' ? 41 : 42;
    await expect(ui.board).toHaveText(messages.overview.unreadRatio(unread, total));
    await expect(ui.rows).toHaveCount(total);
    await expect(ui.dots).toHaveCount(unread);
    await expect(ui.rows.first()).toContainText(rows[0].displayFacts.businessTitle);
    await expect(ui.more).toHaveCount(0);
    expect(ui.reads.map(request => request.cursor || '')).toEqual(['', '22', '2', '', '22', '']);
    expect(ui.todoReads()).toBe(2);
  });
}

test('a second change during a multi-page replacement keeps the last consistent rows and stops', async ({ page }) => {
  const rows = inbox(61);
  const ui = await openInbox(page, (request, index) => {
    if (index === 3 || index === 5) rows.unshift(notice(62 + index, false));
    return windowOf(rows, request);
  });
  await ui.more.click();
  await expect(ui.rows).toHaveCount(40);
  await ui.more.click();
  await expect(ui.notice).toContainText(copy.messages.retryLater);
  await expect(ui.rows).toHaveCount(40);
  await expect(ui.rows.first()).toContainText('Notice 61');
  await expect(ui.board).toHaveCount(0);
  await expect(ui.rows.first().getByRole('button', { name: copy.messages.view.deleteNotification })).toBeDisabled();
  expect(ui.reads.map(r => r.limit)).toEqual([20, 20, 20, 50, 10]);
  await ui.notice.getByRole('button').click();
  await expect(ui.board).toHaveText(messages.overview.unreadRatio(2, 63));
  await expect(ui.rows.first()).toContainText('Notice 67');
  expect(ui.reads).toHaveLength(6);
  expect(ui.todoReads()).toBe(1);
});

test('a delayed replacement cannot overwrite the next organization', async ({ page }) => {
  const rows = inbox(21);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const ui = await openInbox(page, async (request, index) => {
    if (index === 3) await pending;
    return windowOf(request.organizationId === 'org-2' ? [notice(80, false, organizations[1])] : rows, request);
  });
  rows.shift();
  await ui.more.click();
  await expect.poll(() => ui.reads.length).toBe(3);
  await expect(ui.board).toHaveText(messages.overview.unreadRatio(0, 21));
  await expect(ui.rows).toHaveCount(20);
  await page.locator('.message-scope select').selectOption('org-2');
  await expect(ui.board).toHaveText(messages.overview.unreadRatio(1, 1));
  const response = page.waitForResponse(res => res.url().endsWith('/listNotifications')
    && !res.request().postDataJSON().organizationId);
  release();
  await (await response).finished();
  await expect(ui.rows).toHaveCount(1);
  await expect(ui.rows.first()).toContainText('Notice 80');
  await expect(ui.dots).toHaveCount(1);
  expect(ui.todoReads()).toBe(2);
});

test('a partial replacement keeps the original notifications and scope until a user retry', async ({ page }) => {
  const rows = inbox(21);
  const ui = await openInbox(page, (request, index) => {
    if (index === 3) rows.shift();
    return { ...windowOf(rows, request), partial: index === 4 };
  });
  await page.locator('.message-scope select').selectOption('org-1');
  await expect(ui.more).toBeEnabled();
  await ui.more.click();
  await expect(ui.notice).toContainText(copy.messages.view.notificationsIncomplete);
  await expect(ui.rows.first()).toContainText('Notice 21');
  await expect(ui.board).toHaveCount(0);
  await ui.notice.getByRole('button').click();
  await expect(ui.rows.first()).toContainText('Notice 20');
  await expect(ui.board).toHaveText(messages.overview.unreadRatio(0, 20));
  expect(ui.reads.map(request => request.organizationId)).toEqual(['', 'org-1', 'org-1', 'org-1', 'org-1']);
  expect(ui.todoReads()).toBe(2);
});
