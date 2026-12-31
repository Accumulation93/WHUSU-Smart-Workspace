import { expect, test } from '@playwright/test';
import { mockApi, TODO_ITEM, NOTIFICATION_ITEM } from './fixtures.js';
import messages from '../../src/locales/zh-CN/shared/messages.js';
import calendar from '../../src/locales/zh-CN/shared/calendar.js';
import portal from '../../src/locales/zh-CN/shared/portal.js';

const reply = (route, data) => route.fulfill({ json: { status: 'success', ...data } });

test('short organization badges fit the name and long ones wrap without moving the current indicator', async ({ page }, info) => {
  await mockApi(page);
  const names = ['West', 'JointAdministrationCoordinationOffice'.repeat(9)];
  for (const [endpoint, template] of [['listTodos', TODO_ITEM], ['listNotifications', NOTIFICATION_ITEM]]) {
    const items = names.map((organizationName, index) => ({
      ...template, id: template.id + '-' + index, organizationName, isCurrentOrganization: index === 1
    }));
    await page.route('**/api/' + endpoint, route => reply(route, { items, total: 2, unreadCount: 2 }));
  }
  for (const [path, expected] of [['portal', 4], ['messages?tab=notifications', 2], ['messages?tab=todos', 2]]) {
    await page.goto('/web/' + path);
    const badges = page.locator('.portal-organization-meta');
    await expect(badges).toHaveCount(expected);
    const results = await badges.evaluateAll(nodes => nodes.map(node => {
      const label = node.querySelector('.portal-organization-name');
      const current = node.querySelector('.portal-organization-current');
      const card = node.closest('.notification-item');
      const box = node.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(label);
      const lines = Array.from(text.getClientRects());
      return {
        width: Math.round(box.width),
        fits: [card, node, label, current].filter(Boolean).every(part =>
          part.scrollWidth <= part.clientWidth + 1 && part.scrollHeight <= part.clientHeight + 1),
        inside: lines.every(line => line.left >= box.left && line.right <= box.right + 1)
          && (!current || current.getBoundingClientRect().left >= label.getBoundingClientRect().right - 1),
        lineCount: lines.length, current: Boolean(current)
      };
    }));
    if (path === 'portal') {
      console.log(JSON.stringify({ project: info.project.name, badgeWidths: results.map(result => result.width) }));
      await page.screenshot({ path: info.outputPath('organization-badges.png'), animations: 'disabled', fullPage: true, scale: 'css' });
    }
    for (const [index, result] of results.entries()) {
      expect(result.fits && result.inside).toBe(true);
      expect(result.current).toBe(index % 2 === 1);
      if (result.current) expect(result.lineCount).toBeGreaterThan(1);
      else expect(result.width).toBeLessThan(120);
    }
  }
});

async function checkWidths(page, board) {
  const overflow = await board.evaluate(root => {
    const faults = [];
    for (const row of [root, ...root.querySelectorAll('.metric-link, .metric-line, .metric-head, .calendar-date, .calendar-month-summary')]) {
      if (row.scrollWidth - row.clientWidth > 1 || row.scrollHeight - row.clientHeight > 1) faults.push(row.className);
    }
    const labels = root.querySelectorAll('.metric-label, .metric-count, .message-preview-scope, .section-title, .calendar-date strong, .calendar-month-summary span');
    for (const label of labels) {
      const box = label.parentElement.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(label);
      const rects = range.getClientRects();
      if (label.textContent && !rects.length) faults.push(label.textContent);
      for (const rect of rects) {
        if (rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < box.top - 1 || rect.bottom > box.bottom + 1) faults.push(label.textContent);
      }
    }
    return faults;
  });
  expect(overflow).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

test('portal shows both scopes independently and notification counts follow scope and read changes', async ({ page }, info) => {
  await mockApi(page);
  const organizations = [{ id: 'org-1', name: 'North' }, { id: 'org-2', name: 'West' }];
  let unread = 2;
  const writes = [];
  await page.route('**/api/listTodos', route => reply(route, { items: [TODO_ITEM], total: 153, organizations }));
  await page.route('**/api/listNotifications', route => {
    const scope = route.request().postDataJSON().organizationId || '';
    return reply(route, {
      items: [{ ...NOTIFICATION_ITEM, organizationId: scope || 'org-1', isRead: scope === 'org-2' && unread === 0 }],
      organizations, selectedOrganizationId: scope, total: scope ? 7 : 105, unreadCount: scope ? unread : 42
    });
  });
  await page.route('**/api/markAllNotificationsRead', route => {
    writes.push(route.request().postDataJSON().organizationId);
    unread = 0;
    return reply(route, { unreadCount: 0 });
  });
  await page.goto('/web/portal');
  const previews = page.locator('.message-preview-head');
  const todo = previews.first(), notifications = previews.last();
  await expect(todo.locator('.metric-count')).toHaveText('153');
  await expect(page.getByText(messages.overview.scope)).toHaveCount(1);
  await expect(notifications.locator('.metric-count')).toHaveText(messages.overview.unreadRatio(42, 105));
  await expect(previews.locator('.metric-board button')).toHaveCount(0);
  await expect(notifications.locator('.metric-track')).toBeVisible();
  await expect.poll(async () => notifications.locator('.metric-track').evaluate(track =>
    Math.round(100 * track.firstElementChild.getBoundingClientRect().width / track.getBoundingClientRect().width)
  )).toBe(40);
  await checkWidths(page, todo);
  await checkWidths(page, notifications);
  const previewTops = await page.locator('.message-preview-scroll').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
  await page.screenshot({ path: info.outputPath('portal.png'), animations: 'disabled', scale: 'css' });
  await notifications.getByRole('button', { name: portal.view.viewAll, exact: true }).click();
  await expect(page).toHaveURL(/messages\?tab=notifications/);
  const board = page.locator('.panel-head');
  await expect(board.locator('.metric-count')).toHaveText(messages.overview.unreadRatio(42, 105));
  await expect(board.locator('.section-title')).toHaveCount(0);
  await page.locator('.message-scope select').selectOption('org-2');
  await expect(board.locator('.metric-count')).toHaveText(messages.overview.unreadRatio(2, 7));
  await checkWidths(page, board);
  const messagesTop = await page.locator('.message-list').evaluate(node => Math.round(node.getBoundingClientRect().top));
  console.log(JSON.stringify({ project: info.project.name, previewTops, messagesTop }));
  await page.screenshot({ path: info.outputPath('messages.png'), animations: 'disabled', scale: 'css' });
  await page.getByRole('button', { name: messages.view.markAllRead, exact: true }).click();
  await expect(board.locator('.metric-count')).toHaveText(messages.overview.unreadRatio(0, 7));
  await expect(board).toContainText(messages.overview.unread);
  expect(writes).toEqual(['org-2']);
  await page.locator('.tabs').getByRole('button', { name: messages.view.todos, exact: true }).click();
  await expect(board.locator('.metric-count')).toHaveText('153');
  await expect(board.locator('.metric-track')).toHaveCount(0);
  await checkWidths(page, board);
  await page.screenshot({ path: info.outputPath('todos.png'), animations: 'disabled', scale: 'css' });
});

test('no phantom portal totals on empty or partially loaded data', async ({ page }, info) => {
  await mockApi(page);
  let partial = true;
  await page.route('**/api/listTodos', route => reply(route, { items: [], total: partial ? 7 : 0, partial }));
  await page.route('**/api/listNotifications', route => reply(route, {
    items: partial ? [{ ...NOTIFICATION_ITEM, isRead: true }] : [], total: partial ? 3 : 0, unreadCount: 0
  }));
  await page.goto('/web/portal');
  const board = page.locator('.metric-board');
  await expect(board.locator('.metric-count')).toHaveText(messages.overview.unreadRatio(0, 3));
  await expect(page.locator('.portal-notice.notification-read')).toHaveCount(1);
  await expect(page.locator('.portal-notice .notification-dot')).toHaveCount(0);
  await expect(page.locator('.message-preview-head').first().locator('.metric-board')).toHaveCount(0);
  await expect(page.locator('.message-preview-head').last().getByText(messages.overview.scope)).toBeVisible();
  await expect(page.getByText(messages.overview.scope)).toHaveCount(1);
  await checkWidths(page, page.locator('.message-preview-head').last());
  await page.screenshot({ path: info.outputPath('partial-portal.png'), animations: 'disabled', scale: 'css' });
  partial = false;
  await page.reload();
  await expect(page.getByText(portal.view.noTodos, { exact: true })).toBeVisible();
  await expect(page.getByText(portal.view.noNotifications, { exact: true })).toBeVisible();
  await expect(board).toHaveCount(0);
});

test('narrow screens and breakpoints keep large message totals inside the card', async ({ page }, info) => {
  await mockApi(page);
  const width = { phone: 320, tablet: 520, computer: 900 }[info.project.name] || 320;
  await page.setViewportSize({ width, height: 740 });
  await page.route('**/api/listTodos', route => reply(route, { items: [TODO_ITEM], total: 12405 }));
  await page.route('**/api/listNotifications', route => reply(route, {
    items: [NOTIFICATION_ITEM], total: 12033, unreadCount: 3735
  }));
  await page.goto('/web/portal');
  const previews = page.locator('.message-preview-head');
  await expect(previews.locator('.metric-count')).toHaveText(['12405', messages.overview.unreadRatio(3735, 12033)]);
  await checkWidths(page, previews.first());
  await checkWidths(page, previews.last());
  await page.screenshot({ path: info.outputPath('narrow-portal.png'), animations: 'disabled', scale: 'css' });
  await previews.last().getByRole('button', { name: portal.view.viewAll, exact: true }).click();
  const board = page.locator('.panel-head');
  await expect(board.locator('.metric-count')).toHaveText(messages.overview.unreadRatio(3735, 12033));
  await checkWidths(page, board);
  await board.screenshot({ path: info.outputPath('narrow-messages.png'), animations: 'disabled', scale: 'css' });
});

test('month counts, density and selection update from the displayed range without refetching', async ({ page }, info) => {
  await mockApi(page);
  const calls = [];
  const events = [];
  for (const [day, quantity] of [[1, 2], [2, 4], [3, 1], [5, 3], [9, 2], [10, 1], [11, 3], [16, 1], [17, 2], [18, 4], [22, 1], [28, 2]]) {
    const date = '2026-11-' + String(day).padStart(2, '0');
    for (let event = 0; event < quantity; event++) events.push({
      id: date + '-' + event, title: event ? 'Workshop' : 'Meeting', occurrenceDate: date,
      startAt: date + 'T02:00:00Z', endAt: date + 'T03:00:00Z', sourceKind: 'manual'
    });
  }
  await page.route('**/api/getCalendarConfiguration', route => reply(route, { permissions: {}, timezoneOffset: 480 }));
  await page.route('**/api/getCalendar', route => {
    calls.push(route.request().postDataJSON());
    return reply(route, { items: events });
  });
  await page.goto('/web/calendar?date=2026-11-02');
  const grid = page.locator('.calendar-grid');
  const summary = grid.locator('.calendar-month-summary');
  const dayLabel = (date, count) => calendar.calendarDayLabel.replace('{date}', date).replace('{count}', String(count));
  const date = (date, count) => grid.getByRole('button', { name: dayLabel(date, count), exact: true });
  const selectedDay = summary.locator('.calendar-selected-summary');
  await expect(summary).toContainText(calendar.monthScheduleDays.replace('{month}', '2026-11').replace('{days}', '12').replace('{total}', '30'));
  await expect(selectedDay).toContainText('11-02');
  await expect(selectedDay.locator('.calendar-count')).toHaveText(calendar.scheduleCount.replace('{count}', '4'));
  await expect(grid.locator('.calendar-marker')).toHaveCount(12);
  expect((await date('2026-11-01', 2).locator('.calendar-marker').boundingBox()).width)
    .toBeLessThan((await date('2026-11-02', 4).locator('.calendar-marker').boundingBox()).width);
  await checkWidths(page, grid);
  await grid.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('calendar.png'), animations: 'disabled', scale: 'css' });
  await date('2026-11-05', 3).click();
  await expect(selectedDay).toContainText('11-05');
  await expect(date('2026-11-05', 3)).toHaveAttribute('aria-pressed', 'true');
  await expect(date('2026-11-02', 4)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.calendar-count')).toHaveText(calendar.scheduleCount.replace('{count}', '3'));
  await page.screenshot({ path: info.outputPath('calendar-selected.png'), animations: 'disabled', scale: 'css' });
  await date('2026-11-04', 0).click();
  await expect(selectedDay).toContainText('11-04');
  await expect(selectedDay.locator('.calendar-count')).toHaveText(calendar.scheduleCount.replace('{count}', '0'));
  await date('2026-11-05', 3).click();
  await page.getByPlaceholder(calendar.search).fill('Meeting');
  await expect(selectedDay).toContainText('11-05');
  await expect(page.locator('.calendar-count')).toHaveText(calendar.scheduleCount.replace('{count}', '1'));
  expect(calls.length).toBe(1);
  await date('2026-12-01', 0).click();
  await expect(selectedDay).toContainText('12-01');
  await expect(selectedDay.locator('.calendar-count')).toHaveText(calendar.scheduleCount.replace('{count}', '0'));
  expect(calls.length).toBe(2);
  await page.setViewportSize({ width: 320, height: 740 });
  const navigation = page.locator('.calendar-navigation');
  const controls = await navigation.evaluate(root => Array.from(root.children, child => {
    const { top, width } = child.getBoundingClientRect();
    return { top, width, overflow: child.scrollWidth - child.clientWidth };
  }));
  expect(controls[1].width).toBeGreaterThanOrEqual(120);
  expect(controls.every(control => Math.abs(control.top - controls[0].top) < 1 && control.overflow <= 1)).toBe(true);
  await checkWidths(page, grid);
  await navigation.screenshot({ path: info.outputPath('narrow-calendar.png'), animations: 'disabled', scale: 'css' });
});
