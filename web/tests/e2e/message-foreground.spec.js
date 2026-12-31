import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import { callsOf, mockApi, NOTIFICATION_ITEM, TODO_ITEM } from './fixtures.js';

function visibility(page, hidden) {
  return page.evaluate(value => {
    if (value) Object.defineProperty(document, 'hidden', { configurable: true, value });
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

for (const view of ['messages', 'portal']) {
  test(view + ' refreshes immediately on return and ignores a late background read', async ({ page }) => {
    await page.clock.install();
    const { calls } = await mockApi(page);
    const delayed = [];
    let reads = 0;
    await page.route('**/api/listTodos', route => {
      const total = ++reads;
      const items = Array.from({ length: total }, (_, i) => ({ ...TODO_ITEM, id: 'venue:' + i }));
      const reply = () => route.fulfill({ json: { status: 'success', items, total } });
      if (total === 2 || total === 3) delayed.push(reply);
      else return reply();
    });
    await page.goto('/web/' + view);
    const total = page.locator('.metric-blue .metric-count').first();
    await expect(total).toHaveText('1');
    const notifications = () => callsOf(calls, 'listNotifications').length;
    await page.clock.fastForward(30100);
    await expect.poll(() => delayed.length).toBe(1);
    await expect.poll(notifications).toBe(2);
    await visibility(page, true);
    await page.clock.fastForward(61000);
    await visibility(page, false);
    await expect.poll(() => delayed.length).toBe(2);
    await expect.poll(notifications).toBe(3);
    await Promise.all([page.waitForResponse('**/api/listTodos'), delayed[0]()]);
    await page.clock.fastForward(30100);
    await expect(total).toHaveText('1');
    await delayed[1]();
    await expect(total).toHaveText('3');
    expect(notifications()).toBe(3);
    await page.clock.fastForward(30100);
    await expect(total).toHaveText('4');
    await expect.poll(notifications).toBe(4);
  });
}

test('portal notifications update independently while the initial task list is pending', async ({ page }) => {
  const { calls } = await mockApi(page);
  let release;
  let reads = 0;
  await page.route('**/api/listTodos', route => {
    reads++;
    release = () => route.fulfill({ json: { status: 'success', items: [TODO_ITEM], total: 1 } });
  });
  let notifications = 0;
  await page.route('**/api/listNotifications', route => {
    notifications++;
    const items = notifications > 2 ? [] : [{ ...NOTIFICATION_ITEM, isRead: notifications === 2 }];
    return route.fulfill({ json: { status: 'success', items, total: items.length, unreadCount: notifications === 1 ? 1 : 0 } });
  });
  await page.goto('/web/portal');
  await page.getByRole('button', { name: copy.portal.view.markAllRead }).click();
  await expect(page.locator('.portal-notice.notification-read')).toHaveCount(1);
  await page.getByRole('button', { name: copy.messages.view.deleteNotification }).click();
  await expect(page.getByText(copy.portal.view.noNotifications, { exact: true })).toBeVisible();
  expect(callsOf(calls, 'markAllNotificationsRead')).toHaveLength(1);
  expect(callsOf(calls, 'deleteNotification')).toHaveLength(1);
  expect(notifications).toBe(3);
  expect(reads).toBe(1);
  await release();
  await expect(page.locator('.metric-blue .metric-count')).toHaveText('1');
});

test('portal retries only the incomplete preview and leaves the other notice intact', async ({ page }) => {
  await mockApi(page);
  const reads = { listTodos: 0, listNotifications: 0 };
  for (const name of Object.keys(reads)) {
    await page.route('**/api/' + name, route => route.fulfill({
      json: { status: 'success', partial: ++reads[name] === 1, items: [], total: 0, unreadCount: 0 }
    }));
  }
  await page.goto('/web/portal');
  const retry = page.getByRole('button', { name: copy.common.retry, exact: true });
  await expect(retry).toHaveCount(2);
  await retry.first().click();
  await expect(page.getByText(copy.portal.view.noTodos, { exact: true })).toBeVisible();
  expect(reads).toEqual({ listTodos: 2, listNotifications: 1 });
  await retry.click();
  await expect(page.getByText(copy.portal.view.noNotifications, { exact: true })).toBeVisible();
  expect(reads).toEqual({ listTodos: 2, listNotifications: 2 });
});

test('returning to a calendar reminder refreshes the list without reopening the dismissed event', async ({ page }) => {
  await mockApi(page);
  const event = { id: 'meeting', title: 'Meeting', occurrenceDate: '2030-01-10', sourceKind: 'manual',
    startAt: '2030-01-10T01:00:00Z', endAt: '2030-01-10T02:00:00Z' };
  const reminder = { ...NOTIFICATION_ITEM, type: 'calendar_reminder', category: 'system', targetType: 'calendar',
    targetId: event.id, targetUrl: '/subpackages/workspace/pages/calendarDetail/calendarDetail?id=meeting&date=' + event.occurrenceDate,
    displayFacts: { businessTitle: event.title, startAt: event.startAt, endAt: event.endAt } };
  const reads = [];
  await page.route('**/api/listNotifications', route => route.fulfill({
    json: { status: 'success', items: [reminder], total: 1, unreadCount: 1 }
  }));
  await page.route('**/api/getCalendarConfiguration', route => route.fulfill({
    json: { status: 'success', timezoneOffset: 480, permissions: { manage: true, rules: true } }
  }));
  await page.route('**/api/getCalendar', route => {
    reads.push(route.request().postDataJSON().detailId || 'list');
    return route.fulfill({ json: { status: 'success', items: [event] } });
  });
  await page.goto('/web/messages?tab=notifications');
  await page.locator('.message-list .notification-unread .message-open').click();
  const dialog = page.getByRole('dialog', { name: event.title });
  await dialog.locator('.dialog-header button').click();
  await expect(dialog).toHaveCount(0);
  await visibility(page, true);
  await visibility(page, false);
  await expect.poll(() => reads.length).toBeGreaterThan(2);
  await expect(page.locator('.calendar-heading button')).toBeEnabled();
  expect(reads).toEqual(['list', event.id, 'list']);
  await expect(dialog).toHaveCount(0);
  await page.locator('.calendar-event').click();
  await expect(dialog).toBeVisible();
});
