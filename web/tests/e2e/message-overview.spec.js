import { expect, test } from '@playwright/test';
import { mockApi, callsOf, NOTIFICATION_ITEM } from './fixtures.js';
import copy from '../../src/locales/zh-CN/shared/messageFacts.js';
import messagesCopy from '../../src/locales/zh-CN/shared/messages.js';

const startTime = '2026-11-10T08:00:00.000Z';
const endTime = '2026-11-10T10:00:00.000Z';
const auditUrl = '/subpackages/audit/pages/submissionDetail/submissionDetail?id=overview';
const notificationCases = [
  ['submission_approved', { event: { roundOrder: 2 } }, copy.auditApproved, [copy.roundNumber(2)]],
  ['submission_progress', { event: { completedStepOrder: 1, completedStepName: 'Historical review', nextStepOrder: 2, nextStepName: 'Historical next review' }, current: { stepOrder: 4, stepName: 'Current review' } }, copy.auditProgressStatus, [copy.stepNameAndOrder(1, 'Historical review'), copy.stepNameAndOrder(2, 'Historical next review'), copy.stepNameAndOrder(4, 'Current review')]],
  ['submission_rejected', { event: { rejectedStepOrder: 3, rejectedStepName: 'Budget review', reason: 'Missing budget attachment' } }, copy.auditRejected, ['Budget review', 'Missing budget attachment']],
  ['booking_approved', { venueName: 'North meeting room', startTime, endTime }, copy.venueApproved, ['North meeting room', '2026年11月10日 16:00-18:00']],
  ['booking_rejected', { venueName: 'South meeting room', event: { reason: 'Room already reserved' } }, copy.venueRejected, ['South meeting room', 'Room already reserved']],
  ['booking_cancelled', { venueName: 'Library room' }, copy.venueCancelled, ['Library room']],
  ['hr_profile_approved', {}, copy.profileApproved, []],
  ['hr_profile_rejected', { event: { reason: 'Please verify the phone number' } }, copy.profileRejected, ['Please verify the phone number']],
  ['hr_profile_migration', { sourceOrganizationName: 'Source organization', targetOrganizationName: 'Receiving organization', current: { status: 'executed' } }, copy.migrationCurrentExecuted, ['Source organization', 'Receiving organization']],
  ['score_activity_started', { deadline: endTime }, copy.scoringStarted, ['2026年11月10日 18:00']],
  ['score_deadline_24h', { deadline: endTime }, null, ['2026年11月10日 18:00']],
  ['score_results_published', {}, copy.scoringPublished, []],
  ['calendar_reminder', { allDay: true, startDate: '2026-11-10', endDateInclusive: '2026-11-12' }, null, ['2026-11-10', '2026-11-12']],
  ['account_security', { event: { subtype: 'wechat_recovered' } }, copy.accountWechatRecovered, []]
];

const assignmentLabel = '活动协调与组织联络办公室 · 全校跨部门日程协调与场地工作负责人';

test('narrow portal previews keep the long role and text clear of the delete action', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await installMessages(page, [{ ...NOTIFICATION_ITEM, assignmentLabel, organizationName: 'Student Union', isCurrentOrganization: true }]);
  await page.goto('/web/portal');
  const row = page.locator('.notification-unread').first();
  await expect(row.locator('.notification-dot')).toBeVisible();
  await expect(row.locator('.portal-identity-meta')).toHaveText(assignmentLabel);
  await expect(row.locator('.portal-organization-name')).toHaveText('Student Union');
  await expect(row.locator('.portal-organization-current')).toBeVisible();
  const layout = await row.evaluate(card => {
    const role = card.querySelector('.portal-identity-meta');
    const text = document.createRange();
    text.selectNodeContents(role);
    const action = card.querySelector('.list-row-actions button').getBoundingClientRect();
    return {
      lines: new Set(Array.from(text.getClientRects(), rect => rect.top)).size,
      belowAction: role.getBoundingClientRect().top >= action.bottom,
      fits: [card, role, card.querySelector('.message-open')].every(node =>
        node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1)
    };
  });
  expect(layout.lines).toBeLessThanOrEqual(2);
  expect(layout.belowAction).toBe(true);
  expect(layout.fits).toBe(true);
});

test('concise notification cards show each time and matching step only once', async ({page}, info) => {
  await installMessages(page, [
    {id:'concise-calendar',type:'calendar_reminder',category:'system',targetUrl:auditUrl,displayFacts:{businessTitle:'Team meeting',startTime,endTime,location:'Room A',venueName:'Room A'}},
    {id:'concise-progress',type:'submission_progress',category:'audit',targetUrl:auditUrl,assignmentLabel,displayFacts:{businessTitle:'Budget approval',event:{completedStepOrder:1,completedStepName:'Review',nextStepOrder:2,nextStepName:'Final approval'},current:{stepOrder:2,stepName:'Final approval'}}},
    {id:'concise-unknown',type:'calendar_reminder',category:'system',targetUrl:'',displayFacts:{businessTitle:'Pending schedule'}}
  ]);
  await page.goto('/web/messages?tab=notifications');
  const calendar=page.locator('.notification-item').filter({hasText:'Team meeting'});
  await expect(calendar).not.toContainText(copy.startTimeLabel);
  expect((await calendar.innerText()).match(/16:00/g)).toHaveLength(1);
  expect((await calendar.innerText()).match(/Room A/g)).toHaveLength(1);
  const progress=page.locator('.notification-item').filter({hasText:'Budget approval'});
  expect((await progress.innerText()).match(/Final approval/g)).toHaveLength(1);
  await expect(progress).not.toContainText(copy.currentProgressLabel);
  const context = progress.locator('.portal-identity-meta');
  await expect(context).toHaveText(assignmentLabel);
  expect(await context.evaluate(element => {
    const style = getComputedStyle(element);
    return style.whiteSpace === 'normal' && element.scrollWidth <= element.clientWidth + 1;
  })).toBe(true);
  const unknown=page.locator('.notification-item').filter({hasText:'Pending schedule'});
  await expect(unknown).toContainText(copy.calendarTimeUnavailable);
  await expect(unknown).not.toContainText(copy.calendarTimeUnknown);
  await page.screenshot({path:info.outputPath('concise-notifications.png'),fullPage:true,animations:'disabled'});
});

async function installMessages(page, notifications, todos = []) {
  const api = await mockApi(page, { emptyTodos: true, emptyNotifications: true });
  await page.route('**/api/listNotifications', route => route.fulfill({ json: { status: 'success', items: notifications, total: notifications.length, unreadCount: notifications.length, nextCursor: '' } }));
  await page.route('**/api/listTodos', route => route.fulfill({ json: { status: 'success', items: todos, total: todos.length, nextCursor: '' } }));
  return api;
}

test('unavailable details explain only after clicking without navigation or read writes', async ({ page }) => {
  const api = await installMessages(page,
    [{ id: 'unavailable-notice', type: 'booking_approved', isRead: false, targetUrl: '', displayFacts: { businessTitle: 'Unavailable notice', startTime, endTime } }],
    [{ id: 'unavailable-todo', sourceType: 'audit_approval', targetUrl: '', displayFacts: { businessTitle: 'Unavailable todo' } }]);
  for (const path of ['/web/portal', '/web/messages?tab=notifications']) {
    await page.goto(path);
    const row = page.locator('.notification-item').filter({ hasText: 'Unavailable notice' });
    await expect(row).not.toContainText(copy.notificationDetailUnavailable);
    await row.locator('.message-open').click();
    await expect(page.getByText(copy.notificationDetailUnavailable, { exact: true })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(path.split('?')[0]);
    expect(callsOf(api.calls, 'markNotificationRead')).toHaveLength(0);
  }
  await page.goto('/web/messages?tab=todos');
  const todo = page.locator('.notification-item').filter({ hasText: 'Unavailable todo' });
  await expect(todo).not.toContainText(copy.todoDetailUnavailable);
  await todo.locator('.message-open').click();
  await expect(page.getByText(copy.todoDetailUnavailable, { exact: true })).toBeVisible();
  expect(callsOf(api.calls, 'markNotificationRead')).toHaveLength(0);
});

test('calendar reminders have their own category in portal and messages while security remains system', async ({ page }) => {
  await installMessages(page, [
    { id: 'calendar-category', type: 'calendar_reminder', category: 'system', displayFacts: { businessTitle: 'Schedule category check', startTime, endTime } },
    { id: 'security-category', type: 'account_security', category: 'system', displayFacts: { event: { subtype: 'wechat_recovered' } } }
  ]);
  for (const path of ['/web/portal', '/web/messages?tab=notifications']) {
    await page.goto(path);
    const calendar = page.locator('.notification-item').filter({ hasText: 'Schedule category check' });
    await expect(calendar).toContainText(messagesCopy.categoryLabels.calendar);
    await expect(calendar).not.toContainText(messagesCopy.categoryLabels.system);
    await expect(page.locator('.notification-item').filter({ hasText: copy.accountWechatRecovered })).toContainText(messagesCopy.categoryLabels.system);
  }
});

test('all fourteen notification kinds retain business overview independently of opening details', async ({ page }) => {
  const items = notificationCases.map(([type, facts], index) => ({ id: `overview-${index}`, type, isRead: false,
    title: 'SERVER GENERATED TITLE MUST NOT RENDER', description: 'SERVER GENERATED DESCRIPTION MUST NOT RENDER',
    targetUrl: index % 2 ? '' : auditUrl, displayFacts: { businessTitle: `Business record ${index}`, ...facts } }));
  const api = await installMessages(page, items);
  await page.goto('/web/messages?tab=notifications');
  await expect(page.locator('.notification-item')).toHaveCount(14);
  for (const [index, entry] of notificationCases.entries()) {
    const row = page.locator('.notification-item').filter({ has: page.locator('.notification-title', { hasText: new RegExp(`^Business record ${index}$`) }) });
    await row.scrollIntoViewIfNeeded();
    if (entry[2]) await expect(row).toContainText(entry[2]);
    for (const fact of entry[3]) await expect(row).toContainText(fact);
    if (index % 2) {
      await expect(row.locator('.message-open')).toBeEnabled();
      await expect(row).not.toContainText(copy.notificationDetailUnavailable);
    }
  }
  const progress = page.locator('.notification-item').filter({ hasText: 'Business record 1' }).first();
  await expect(progress).not.toContainText(copy.auditProgress(4, 5));
  await expect(page.getByText('SERVER GENERATED TITLE MUST NOT RENDER')).toHaveCount(0);
  await expect(page.getByText('SERVER GENERATED DESCRIPTION MUST NOT RENDER')).toHaveCount(0);
  expect(callsOf(api.calls, 'markNotificationRead')).toHaveLength(0);
});

test('all four todo kinds expose the actual applicant task count step and schedule', async ({ page }) => {
  const cases = [
    ['audit_approval', { submitterName: 'Applicant A', currentStepOrder: 2, currentStepName: 'Finance review' }, copy.auditTodoFrom('Applicant A'), ['Finance review']],
    ['venue_approval', { applicantName: 'Applicant B', venueName: 'East hall', startTime, endTime, currentStepOrder: 1 }, copy.venueTodoFrom('Applicant B'), ['East hall', '16:00', '18:00']],
    ['scoring_task', { pendingCount: 7, deadline: endTime }, copy.scoringTodo(7), ['18:00']],
    ['hr_profile_review', { memberName: 'Member C' }, copy.profileTodo('Member C'), ['Member C']]
  ];
  await installMessages(page, [], cases.map(([sourceType, facts], index) => ({ id: `todo-${index}`, type: 'todo', sourceType, targetUrl: auditUrl, displayFacts: { businessTitle: `Requested work ${index}`, ...facts } })));
  await page.goto('/web/messages');
  await expect(page.locator('.notification-item')).toHaveCount(4);
  for (const [index, entry] of cases.entries()) {
    const row = page.locator('.notification-item').filter({ hasText: `Requested work ${index}` });
    await expect(row).toContainText(entry[2]);
    for (const fact of entry[3]) await expect(row).toContainText(fact);
  }
});

test('portal preserves long business names and complete details without horizontal clipping', async ({ page }, testInfo) => {
  const title = 'Annual joint organization conference and venue coordination '.repeat(5);
  await installMessages(page, [{ id: 'long-overview', type: 'booking_approved', isRead: false, targetUrl: '', displayFacts: { businessTitle: title, venueName: 'North building multipurpose conference hall', startTime, endTime } }]);
  await page.goto('/web/portal');
  const row = page.locator('.notification-item').filter({ hasText: title.trim() });
  await expect(row).toContainText(copy.venueApproved);
  await expect(row).toContainText('18:00');
  await expect(row).not.toContainText(copy.notificationDetailUnavailable);
  const geometry = await row.evaluate(element => [...element.querySelectorAll('.notification-title, .notification-desc')].map(node => ({
    width: node.clientWidth, scrollWidth: node.scrollWidth, height: node.clientHeight, scrollHeight: node.scrollHeight,
    overflow: getComputedStyle(node).textOverflow, whiteSpace: getComputedStyle(node).whiteSpace
  })));
  for (const line of geometry) {
    expect(line.scrollWidth).toBeLessThanOrEqual(line.width + 1);
    expect(line.scrollHeight).toBeLessThanOrEqual(line.height + 1);
    expect(line.whiteSpace).not.toBe('nowrap');
  }
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('message-overview.png'), fullPage: true, animations: 'disabled' });
  await row.evaluate(element => { const scroller = element.closest('.message-preview-scroll'); scroller.scrollTop = scroller.scrollHeight; });
  const lastLine = row.locator('.notification-desc').last();
  await expect(lastLine).toBeInViewport();
  const bottom = await lastLine.evaluate(element => ({ line: element.getBoundingClientRect().bottom, viewport: element.closest('.message-preview-scroll').getBoundingClientRect().bottom }));
  expect(bottom.line).toBeLessThanOrEqual(bottom.viewport + 1);
  await page.screenshot({ path: testInfo.outputPath('message-overview-bottom.png'), fullPage: true, animations: 'disabled' });
});

test('historical notifications without event facts do not invent completed steps or parse old text', async ({ page }) => {
  await installMessages(page, [
    { id: 'history-current', type: 'submission_progress', targetUrl: auditUrl, description: 'Previously completed step 99', displayFacts: { businessTitle: 'Current authorized record', current: { stepOrder: 4, stepName: 'Final review' } } },
    { id: 'history-missing', type: 'submission_progress', targetUrl: '', title: 'Private obsolete title', description: 'Previously completed step 99', displayFacts: {} },
    { id: 'migration-event', type: 'hr_profile_migration', targetUrl: '', displayFacts: { businessTitle: 'Migration history', event: { status: 'pending' }, current: { status: 'executed' } } }
  ]);
  await page.goto('/web/messages?tab=notifications');
  const current = page.locator('.notification-item').filter({ hasText: 'Current authorized record' });
  await expect(current).toContainText(copy.auditProgressStatus);
  await expect(current).toContainText(copy.stepNameAndOrder(4, 'Final review'));
  await expect(current).not.toContainText(copy.completedStepLabel);
  const unknown = page.locator('.notification-item').filter({ hasText: copy.auditProgressUnavailable });
  await expect(unknown).toContainText(copy.notificationTitles.submission_progress);
  await expect(unknown).not.toContainText(copy.notificationDetailUnavailable);
  await expect(unknown).not.toContainText(copy.currentProgressLabel);
  const migration = page.locator('.notification-item').filter({ hasText: 'Migration history' });
  await expect(migration).toContainText(copy.migrationPending);
  await expect(migration).not.toContainText(copy.migrationCurrentExecuted);
  await expect(page.getByText('Private obsolete title')).toHaveCount(0);
  await expect(page.getByText('Previously completed step 99')).toHaveCount(0);
});

test('three todos and notifications share spacing surfaces and preserve their complete last card', async ({ page }) => {
  const facts = { businessTitle: 'Conference preparation', venueName: 'North meeting room', startTime, endTime };
  await installMessages(page,
    [0, 1, 2].map(index => ({ id: `spacing-notification-${index}`, type: 'booking_approved', isRead: index === 1, targetUrl: auditUrl, displayFacts: { ...facts, businessTitle: `${facts.businessTitle} ${index}` } })),
    [0, 1, 2].map(index => ({ id: `spacing-todo-${index}`, type: 'todo', sourceType: 'venue_approval', targetUrl: auditUrl, displayFacts: { ...facts, businessTitle: `${facts.businessTitle} ${index}`, applicantName: 'Applicant B' } })));
  await page.goto('/web/portal');
  await expect(page.locator('.notification-item')).toHaveCount(6);
  const lists = page.locator('.message-preview-scroll');
  const measurements = [];
  for (let index = 0; index < 2; index += 1) {
    const list = lists.nth(index);
    await list.scrollIntoViewIfNeeded();
    measurements.push(await list.evaluate(element => {
      const cards = [...element.querySelectorAll('.notification-item')];
      const rectangles = cards.map(card => card.getBoundingClientRect());
      const style = getComputedStyle(cards[0]);
      return { gaps: rectangles.slice(1).map((rect, i) => rect.top - rectangles[i].bottom),
        surface: [style.backgroundImage, style.borderColor, style.borderRadius, style.padding],
        cards: cards.map(card => { const s = getComputedStyle(card); return { client: card.clientHeight, scroll: card.scrollHeight, surface: [s.backgroundImage, s.borderColor, s.borderRadius, s.padding], opacity: s.opacity }; }) };
    }));
    await list.evaluate(element => { element.scrollTop = element.scrollHeight; });
    const last = list.locator('.notification-item').last();
    const bounds = await last.evaluate(element => ({ card: element.getBoundingClientRect().bottom, viewport: element.closest('.message-preview-scroll').getBoundingClientRect().bottom }));
    expect(bounds.card).toBeLessThanOrEqual(bounds.viewport + 1);
    await expect(last).toContainText('18:00');
  }
  expect(measurements[0].surface).toEqual(measurements[1].surface);
  for (const result of measurements) {
    for (const gap of result.gaps) expect(gap).toBeCloseTo(8, 1);
    for (const card of result.cards) { expect(card.scroll).toBeLessThanOrEqual(card.client + 1); expect(card.surface).toEqual(measurements[0].surface); expect(card.opacity).toBe('1'); }
  }
});
