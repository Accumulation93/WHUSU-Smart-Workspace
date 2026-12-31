import { expect, test } from '@playwright/test';
import { callsOf, mockApi, NOTIFICATION_ITEM, TODO_ITEM } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import feedbackCopy from '../../src/locales/zh-CN/shared/requestFeedback.js';

const url = '/web/messages?tab=notifications';
const organizations = [{ id: 'org-1', name: 'North' }, { id: 'org-2', name: 'West' }];
const success = { status: 'success' };
const failed = { status: 'error' };
const reply = (route, json) => route.fulfill({ json });
const item = (organizationId, id = 'first') => ({
  ...NOTIFICATION_ITEM, id, organizationId,
  organizationName: organizations.find(org => org.id === organizationId).name
});

function list(scope = '', items = [item(scope || 'org-1')]) {
  return {
    ...success, organizations, selectedOrganizationId: scope, items, nextCursor: '',
    unreadCount: items.filter(row => !row.isRead).length
  };
}

function buttons(page) {
  return {
    scope: page.locator('.message-scope select'),
    mark: page.locator('.panel-head').getByRole('button', { name: copy.messages.markAllRead }),
    clear: page.locator('.panel-head').getByRole('button', { name: copy.messages.clearAll }),
    notice: page.locator('.notice-line'),
    retry: page.locator('.notice-line button'),
    more: page.locator('.message-list + button')
  };
}

test('failed scopes and tabs hide stale writes and empty states, retry reads only the active scope', async ({ page }, info) => {
  const api = await mockApi(page);
  const { scope, mark, clear, notice, retry } = buttons(page);
  let fail = true;
  let read = false;
  const writes = [];
  await page.route('**/api/listNotifications', route => {
    const { organizationId } = route.request().postDataJSON();
    if (!organizationId) return reply(route, list());
    if (fail) return reply(route, failed);
    return reply(route, list(organizationId, [{ ...item(organizationId), isRead: read }]));
  });
  await page.route('**/api/listTodos', route => reply(route, failed));
  await page.route('**/api/markAllNotificationsRead', route => {
    writes.push(route.request().postDataJSON().organizationId);
    read = true;
    return reply(route, success);
  });

  await page.goto(url);
  await expect(mark).toBeVisible();
  await scope.selectOption('org-2');
  await expect(notice).toBeVisible();
  await expect(mark).toHaveCount(0);
  await expect(clear).toHaveCount(0);
  await expect(page.locator('.empty-state, .message-list')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('scope-failed.png'), animations: 'disabled' });

  await page.locator('.tabs .tab').first().click();
  await expect(notice).toBeVisible();
  await expect(page.locator('.empty-state, .message-list')).toHaveCount(0);
  await page.locator('.tabs .tab').last().click();
  await expect(notice).toBeVisible();
  await expect(mark).toHaveCount(0);
  expect(writes).toEqual([]);
  fail = false;
  await retry.click();
  await expect(page.locator('.notification-dot')).toHaveCount(1);
  await expect(page.locator('.message-list')).toContainText('West');
  await mark.click();
  await expect(page.locator('.notification-dot')).toHaveCount(0);
  await expect(mark).toHaveCount(0);
  await expect(clear).toBeEnabled();
  await expect(notice).toHaveCount(0);
  expect(writes).toEqual(['org-2']);
  expect(callsOf(api.calls, 'markNotificationRead')).toHaveLength(0);
});

test('a later scope wins over late success and failure; partial results block bulk actions', async ({ page }) => {
  await mockApi(page);
  const { scope, mark, clear, notice, retry } = buttons(page);
  let release;
  let partial = false;
  await page.route('**/api/listNotifications', async route => {
    const { organizationId } = route.request().postDataJSON();
    if (organizationId === 'org-1') {
      const response = await new Promise(resolve => { release = resolve; });
      return reply(route, response);
    }
    return reply(route, { ...list(organizationId), partial });
  });
  await page.goto(url);
  await expect(mark).toBeVisible();
  for (const stale of [list('org-1'), failed]) {
    release = null;
    await scope.selectOption('org-1');
    await expect.poll(() => !!release).toBe(true);
    await expect(mark).toHaveCount(0);
    await scope.selectOption('org-2');
    await expect(page.locator('.message-list')).toContainText('West');
    const finished = page.waitForResponse(response => response.url().endsWith('/listNotifications')
      && response.request().postDataJSON().organizationId === 'org-1');
    release(stale);
    await (await finished).finished();
    await expect(notice).toHaveCount(0);
    await expect(page.locator('.message-list')).toContainText('West');
  }
  partial = true;
  await scope.selectOption('');
  await expect(notice).toContainText(copy.messages.view.notificationsIncomplete);
  await expect(mark).toHaveCount(0);
  await expect(clear).toHaveCount(0);
  await expect(page.locator('.list-row-actions button')).toBeDisabled();
  partial = false;
  await retry.click();
  await expect(clear).toBeEnabled();
});

test('incomplete lists name the affected panel and preserve rows during a retry', async ({ page }, info) => {
  await mockApi(page);
  let todoPartial = true;
  let notificationPartial = true;
  await page.route('**/api/listTodos', route => reply(route, {
    ...list('', [TODO_ITEM]), failedOrganizations: todoPartial ? [{ organizationId: 'org-2' }] : []
  }));
  await page.route('**/api/listNotifications', route => reply(route, {
    ...list(), partial: notificationPartial
  }));
  await page.goto('/web/portal');
  const alerts = page.locator('.stack-tight [role="alert"]');
  const { todosIncomplete, notificationsIncomplete } = copy.messages.view;
  await expect(alerts).toHaveText([todosIncomplete, notificationsIncomplete]);
  await expect(page.locator('.portal-notice')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('portal-both-incomplete.png'), animations: 'disabled', fullPage: true });
  notificationPartial = false;
  await page.locator('.stack-tight').filter({ hasText: notificationsIncomplete }).getByRole('button').click();
  await expect(alerts).toHaveText([todosIncomplete]);
  await expect(page.locator('.portal-notice')).toHaveCount(1);
  await alerts.first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.screenshot({ path: info.outputPath('portal-todos-incomplete.png'), animations: 'disabled' });
  await page.goto('/web/messages?tab=todos');
  const { notice, retry } = buttons(page);
  await expect(notice).toContainText(todosIncomplete);
  await expect(page.locator('.message-list')).toContainText(TODO_ITEM.displayFacts.businessTitle);
  await page.screenshot({ path: info.outputPath('messages-todos-incomplete.png'), animations: 'disabled' });
  todoPartial = false;
  await retry.click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.message-list')).toContainText(TODO_ITEM.displayFacts.businessTitle);
});

test('an idle next page is actionable, pending pagination shows loading and ends once', async ({ page }, info) => {
  await mockApi(page);
  const { more, clear } = buttons(page);
  const cursors = [];
  let finish;
  await page.route('**/api/listNotifications', async route => {
    const { cursor } = route.request().postDataJSON();
    cursors.push(cursor || '');
    if (!cursor) return reply(route, { ...list(), nextCursor: 'page-two' });
    await new Promise(resolve => { finish = resolve; });
    return reply(route, list('', [item('org-2', 'second')]));
  });
  await page.goto(url);
  await expect(more).toHaveText(copy.common.more);
  await page.screenshot({ path: info.outputPath('pagination.png'), animations: 'disabled' });
  await more.click();
  await expect(more).toBeDisabled();
  await expect(more).toContainText(copy.messages.loading);
  await expect(clear).toBeDisabled();
  await expect.poll(() => !!finish).toBe(true);
  finish();
  await expect(page.locator('.notification-item')).toHaveCount(2);
  await expect(more).toHaveCount(0);
  await expect(clear).toBeEnabled();
  expect(cursors).toEqual(['', 'page-two']);
});

test('delayed clear pauses polling, respects cancel and resumes after exactly one scoped delete', async ({ page }, info) => {
  await page.clock.install({ time: new Date('2026-12-26T10:00:00Z') });
  await mockApi(page);
  const { scope, clear } = buttons(page);
  const reads = [];
  const deletes = [];
  await page.route('**/api/listNotifications', route => {
    const { organizationId } = route.request().postDataJSON();
    reads.push(organizationId);
    return reply(route, deletes.length ? list(organizationId, []) : list(organizationId));
  });
  await page.route('**/api/deleteAllNotifications', route => {
    deletes.push(route.request().postDataJSON().organizationId);
    return reply(route, success);
  });
  await page.goto(url);
  await expect(clear).toBeEnabled();
  await scope.selectOption('org-2');
  await expect(page.locator('.message-list')).toContainText('West');
  const dialog = page.getByRole('dialog');
  await clear.click();
  await page.clock.fastForward(31000);
  await dialog.getByRole('button', { name: copy.common.cancel }).click();
  await expect(clear).toBeEnabled();
  expect(deletes).toEqual([]);
  await clear.click();
  await page.clock.fastForward(31000);
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: info.outputPath('confirmation.png'), animations: 'disabled' });
  expect(reads).toEqual(['', 'org-2']);
  await dialog.getByRole('button', { name: copy.messages.clearAll }).click();
  await expect(page.locator('.message-list')).toContainText(TODO_ITEM.displayFacts.businessTitle);
  await expect(page.locator('.workspace-primary-tabs')).toHaveCount(0);
  await expect(page).toHaveURL(/messages\?tab=todos$/);
  await expect(scope).toHaveValue('org-2');
  await expect(clear).toHaveCount(0);
  expect(deletes).toEqual(['org-2']);
  await page.clock.fastForward(31000);
  await expect.poll(() => reads).toEqual(['', 'org-2', 'org-2', 'org-2']);
});

test('a lost write reply and a partial bulk action both recover by reading without resubmission', async ({ page }) => {
  await mockApi(page);
  const { mark, clear, notice, retry } = buttons(page);
  let reads = 0;
  const writes = [];
  await page.route('**/api/listNotifications', route => {
    reads++;
    return reply(route, list());
  });
  await page.route('**/api/markAllNotificationsRead', route => {
    writes.push('mark');
    return route.abort();
  });
  await page.route('**/api/deleteAllNotifications', route => {
    writes.push('delete');
    return reply(route, { ...success, partial: true, failedOrganizations: [{ organizationId: 'org-2' }] });
  });
  await page.goto(url);
  await mark.click();
  await expect(notice).toContainText(feedbackCopy.writeResultUnknown);
  await expect(retry).toHaveText(copy.common.refresh);
  await expect(mark).toHaveCount(0);
  await retry.click();
  await expect(clear).toBeEnabled();
  expect(reads).toBe(2);
  await clear.click();
  await page.getByRole('dialog').getByRole('button', { name: copy.messages.clearAll }).click();
  await expect(notice).toContainText(copy.messages.partialBulkAction);
  await expect(retry).toBeEnabled();
  expect(reads).toBe(3);
  await retry.click();
  await expect(clear).toBeEnabled();
  expect(reads).toBe(4);
  expect(writes).toEqual(['mark', 'delete']);
});

test('a late refresh never restores a deleted row, even with duplicate ids in different organizations', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-26T10:00:00Z') });
  await mockApi(page);
  const rows = [item('org-1'), item('org-2')];
  const writes = [];
  let reads = 0;
  let release;
  await page.route('**/api/listNotifications', async route => {
    const snapshot = list('', writes.length ? rows.slice(0, 1) : rows);
    if (++reads === 2) await new Promise(resolve => { release = resolve; });
    return reply(route, snapshot);
  });
  await page.route('**/api/deleteNotification', route => {
    const { id, organizationId } = route.request().postDataJSON();
    writes.push({ id, organizationId });
    return reply(route, success);
  });
  await page.goto(url);
  const cards = page.locator('.notification-item');
  await expect(cards).toHaveCount(2);
  await page.clock.fastForward(31000);
  await expect.poll(() => !!release).toBe(true);
  await cards.filter({ hasText: 'West' }).getByRole('button', { name: copy.messages.deleteNotification }).click();
  await expect(cards).toHaveCount(1);
  expect(writes).toEqual([{ id: 'first', organizationId: 'org-2' }]);
  const delayed = page.waitForResponse('**/api/listNotifications');
  release();
  await (await delayed).finished();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('North');
});

test('expired todo pagination replaces the list once instead of appending stale results', async ({ page }) => {
  await mockApi(page);
  const { more } = buttons(page);
  const cursors = [];
  await page.route('**/api/listTodos', route => {
    const { cursor } = route.request().postDataJSON();
    cursors.push(cursor || '');
    if (cursor) return reply(route, { status: 'cursor_expired' });
    if (cursors.length === 1) return reply(route, { ...list(), nextCursor: 'old' });
    return reply(route, list('', [item('org-2')]));
  });
  await page.goto('/web/messages');
  await expect(page.locator('.message-list')).toContainText('North');
  await more.click();
  await expect(page.locator('.notification-item')).toHaveCount(1);
  await expect(page.locator('.message-list')).toContainText('West');
  await expect(more).toHaveCount(0);
  expect(cursors).toEqual(['', 'old', '']);
});

test('a single read notification remains available and its last deletion leaves the selected empty state', async ({ page }, info) => {
  const api = await mockApi(page, { emptyTodos: true });
  await page.route('**/api/listNotifications', route => reply(route, list('',
    callsOf(api.calls, 'deleteNotification').length ? [] : [{ ...item('org-2'), isRead: true }])));
  await page.goto('/web/messages');
  await expect(page).toHaveURL(/messages\?tab=notifications$/);
  await expect(page.locator('.workspace-primary-tabs')).toHaveCount(0);
  await expect(page.locator('.message-list')).toContainText('West');
  await expect(buttons(page).mark).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('only-read-notices.png'), animations: 'disabled' });
  await page.locator('.message-list').getByRole('button', { name: copy.messages.view.deleteNotification }).click();
  await expect(page.locator('.empty-state')).toHaveText(copy.messages.noNotifications);
  await expect(page.locator('.workspace-primary-tabs, .message-list')).toHaveCount(0);
  await expect(page.locator('.panel-head')).toHaveText(copy.messages.view.notifications);
  await expect(buttons(page).scope).toBeVisible();
  expect(callsOf(api.calls, 'deleteNotification')).toHaveLength(1);
  expect(callsOf(api.calls, 'listTodos')).toHaveLength(1);
});

test('a delayed preferred inbox does not block a ready tab or replace a manual selection', async ({ page }) => {
  const api = await mockApi(page);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  let reads = 0;
  await page.route('**/api/listTodos', async route => {
    reads++;
    await waiting;
    await reply(route, list('', [TODO_ITEM]));
  });
  await page.goto('/web/messages');
  const tabs = page.locator('.workspace-primary-tabs button');
  await expect(tabs).toHaveCount(2);
  await tabs.last().click();
  await expect(buttons(page).clear).toBeEnabled();
  const response = page.waitForResponse('**/api/listTodos');
  release();
  await response;
  await expect(page).toHaveURL(/messages\?tab=notifications$/);
  await tabs.first().click();
  await expect(page.locator('.message-list')).toContainText(TODO_ITEM.displayFacts.businessTitle);
  await tabs.last().click();
  await expect(buttons(page).clear).toBeEnabled();
  expect(reads).toBe(1);
  expect(callsOf(api.calls, 'listNotifications')).toHaveLength(1);
});

test('polling reveals a new tab, keeps a failed tab retryable, and then removes a confirmed empty tab', async ({ page }) => {
  await page.clock.install();
  await mockApi(page);
  let result = list('', []);
  await page.route('**/api/listNotifications', route => reply(route, result));
  await page.goto(url);
  const tabs = page.locator('.workspace-primary-tabs button');
  await expect(page).toHaveURL(/messages\?tab=todos$/);
  await expect(tabs).toHaveCount(0);
  result = list();
  await page.clock.fastForward(31000);
  await expect(tabs).toHaveCount(2);
  await tabs.last().click();
  const { clear, notice, retry } = buttons(page);
  await expect(clear).toBeEnabled();
  result = failed;
  await page.clock.fastForward(31000);
  await expect(notice).toBeVisible();
  await expect(clear).toHaveCount(0);
  await expect(tabs).toHaveCount(2);
  result = list('', []);
  await retry.click();
  await expect(page).toHaveURL(/messages\?tab=todos$/);
  await expect(tabs).toHaveCount(0);
  await expect(notice).toHaveCount(0);
});

test('notification cards isolate the delete button and support opening from the keyboard once', async ({ page }) => {
  const api = await mockApi(page);
  await page.route('**/api/listNotifications', route => {
    const rows = callsOf(api.calls, 'deleteNotification').length ? [NOTIFICATION_ITEM]
      : [{ ...NOTIFICATION_ITEM, id: 'remove-this' }, NOTIFICATION_ITEM];
    return reply(route, list('', rows));
  });
  await page.goto('/web/portal');
  const row = page.locator('.portal-notice');
  await expect(row).toHaveCount(2);
  await expect(row.locator('button button')).toHaveCount(0);
  await row.first().getByRole('button', { name: copy.messages.deleteNotification }).click();
  await expect(row).toHaveCount(1);
  expect(callsOf(api.calls, 'deleteNotification').map(call => call.body.id)).toEqual(['remove-this']);
  await expect(page).toHaveURL(/\/portal$/);
  expect(callsOf(api.calls, 'markNotificationRead')).toHaveLength(0);
  await row.locator('.message-open').press('Enter');
  await expect(page).toHaveURL(/\/audit\/submission\/submission-1$/);
  await expect.poll(() => callsOf(api.calls, 'markNotificationRead').length).toBe(1);
  expect(callsOf(api.calls, 'getSubmissionDetail')).toHaveLength(1);
});

test('portal reduces idle reads, keeps permission checks and restarts on visibility', async ({ page }) => {
  await page.clock.install();
  const api = await mockApi(page);
  const count = name => callsOf(api.calls, name).length;
  await page.goto('/web/portal');
  await expect.poll(() => count('listNotifications')).toBe(1);
  await expect.poll(() => count('listTodos')).toBe(1);
  const access = count('getCurrentAuthorizationAccess');
  for (let i = 0; i < 6; i++) {
    const response = page.waitForResponse('**/api/getCurrentAuthorizationAccess');
    await page.clock.fastForward(30000);
    await response;
    if (i !== 4) await expect.poll(() => count('listTodos')).toBe(i === 5 ? 6 : i + 2);
  }
  await expect.poll(() => count('listNotifications')).toBe(6);
  expect(count('getCurrentAuthorizationAccess')).toBeGreaterThanOrEqual(access + 6);
  const visibility = hidden => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await visibility(true);
  await page.clock.fastForward(300000);
  expect(count('listTodos')).toBe(6);
  const resumed = ['listTodos', 'listNotifications', 'getCurrentAuthorizationAccess']
    .map(name => page.waitForResponse('**/api/' + name));
  await visibility(false);
  const responses = await Promise.all(resumed);
  expect(responses.every(response => response.ok())).toBe(true);
  await Promise.all(responses.map(response => response.finished()));
  await page.evaluate(() => { delete document.hidden; });
  await expect.poll(() => count('listTodos')).toBe(7);
  await expect.poll(() => count('listNotifications')).toBe(7);
});
