import { mockScoringActivities, expectScoringLocation } from './scoring-fixtures.js';
import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';

const activity = { id: 'activity', name: 'Current activity', description: 'Activity instructions', isPaused: false };
const targets = [
  { id: 'a1', assignmentId: 'a1', name: 'Member A', identity: 'Group A', department: 'Department A', scoreStatus: 'pending', needsAssignmentDisambiguation: true, assignmentNature: 'staff' },
  { id: 'a2', assignmentId: 'a2', name: 'Member A', identity: 'Group B', department: 'Department B', scoreStatus: 'scored', needsAssignmentDisambiguation: true, assignmentNature: 'liaison' },
  { id: 'a3', assignmentId: 'a3', name: 'Member B', identity: 'Group A', department: 'Department A', scoreStatus: 'scored' }
];
async function setup(page) {
  await mockApi(page);
  await mockScoringActivities(page, activity);
  await page.route('**/api/getCurrentScoreActivity', route => route.fulfill({ json: { status: 'success', activity } }));
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'success', currentActivity: activity, targets } }));
}
test('directory uses grouped whole cards, three counts and only necessary assignment labels', async ({ page }) => {
  await setup(page);
  await page.goto('/web/scoring/tasks?activityId=activity');
  await expect(page.getByText(activity.description)).toBeVisible();
  const descriptionWithinActivity = await page.getByText(activity.description).evaluate(node => {
    const card = node.closest('.card');
    const selector = card.querySelector('.scoring-activity-select');
    return !!selector && selector.getBoundingClientRect().bottom <= node.getBoundingClientRect().top;
  });
  expect(descriptionWithinActivity).toBe(true);
  const selector = page.locator('.scoring-activity-select');
  const selectorLayout = await selector.evaluate(node => {
    const title = node.querySelector('.section-title');
    const input = node.querySelector('select');
    const card = node.closest('.card');
    const titleRect = title.getBoundingClientRect(), inputRect = input.getBoundingClientRect();
    return { gap: inputRect.top - titleRect.bottom, height: inputRect.height,
      accent: getComputedStyle(title, '::before').backgroundImage,
      surface: getComputedStyle(card).backgroundImage,
      nestedCard: node.classList.contains('card') };
  });
  expect(selectorLayout.gap).toBeGreaterThanOrEqual(8);
  expect(selectorLayout.height).toBeGreaterThanOrEqual(40);
  expect(selectorLayout.accent).toContain('gradient');
  expect(selectorLayout.surface).toContain('gradient');
  expect(selectorLayout.nestedCard).toBe(false);
  await expect(page.locator('.stat-value')).toHaveText(['3', '2', '1']);
  await expect(page.locator('.target-group-label')).toHaveText(['Group A', 'Group B']);
  await expect(page.locator('.target-card')).toHaveCount(3);
  await expect(page.locator('.assignment-chip')).toHaveCount(2);
  await expect(page.locator('.target-card button')).toHaveCount(0);
  const geometry = await page.locator('.scoring-stat').evaluateAll(nodes => nodes.map(node => {
    const rect = node.getBoundingClientRect(); return { y: rect.y, width: rect.width };
  }));
  expect(Math.max(...geometry.map(x => x.y)) - Math.min(...geometry.map(x => x.y))).toBeLessThan(1);
  expect(Math.max(...geometry.map(x => x.width)) - Math.min(...geometry.map(x => x.width))).toBeLessThan(1);
  await page.locator('.target-card').filter({ hasText: 'Member B' }).press('Enter');
  await expectScoringLocation(page, '/web/scoring/fill/a3', activity.id);
});
test('returning keeps visible cards while rereading and leaving scoring removes retained private content', async ({ page }) => {
  await setup(page);
  let count = 0;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/getRateTargets', async route => {
    if (++count === 2) await pending;
    await route.fulfill({ json: { status: 'success', currentActivity: activity, targets: count < 3 ? targets : [] } });
  });
  await page.goto('/web/scoring/tasks?activityId=activity');
  await page.locator('.target-card').filter({ hasText: 'Member B' }).click();
  await page.locator('.shell-back').click();
  await expectScoringLocation(page, '/web/scoring/tasks', activity.id);
  await expect(page.locator('.target-card')).toHaveCount(3);
  await expect(page.locator('.target-card').first()).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText(homeCopy.text.loadingTargets)).toHaveCount(0);
  release();
  await expect(page.locator('.target-card').first()).toHaveAttribute('aria-disabled', 'false');
  await page.locator('.workspace-hero button').click();
  await expect(page).toHaveURL(/\/work-role$/);
  await page.locator('.shell-back').click();
  await expect(page.getByText(homeCopy.text.noVisibleTargets)).toBeVisible();
  await expect(page.locator('.target-card')).toHaveCount(0);
});
test('paused activity is a business state with its name and no misleading retry or empty message', async ({ page }) => {
  await setup(page);
  await mockScoringActivities(page, { ...activity, isPaused: true });
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'activity_paused', message: homeCopy.text.activityPaused, currentActivity: activity, targets: [] } }));
  await page.goto('/web/scoring/tasks?activityId=activity');
  await expect(page.getByRole('combobox')).toBeVisible();
  await expect(page.getByRole('combobox')).toHaveValue(activity.id);
  await expect(page.getByRole('combobox').locator('option:checked')).toHaveText(activity.name);
  await expect(page.getByText(homeCopy.text.activityPaused)).toBeVisible();
  await expect(page.getByText(homeCopy.text.noTargets)).toHaveCount(0);
  await expect(page.locator('.targets-card button')).toHaveCount(0);
});

test('ended activity keeps authorized targets visible for review and disables scoring', async ({ page }) => {
  await setup(page);
  const ended = { ...activity, startDate: '2026-01-01', endDate: '2026-02-01' };
  await mockScoringActivities(page, ended);
  await page.route('**/api/getCurrentScoreActivity', route => route.fulfill({ json: { status: 'success', activity: ended } }));
  await page.route('**/api/getRateTargets', route => route.fulfill({
    json: { status: 'success', currentActivity: ended, activityStatus: 'activity_ended', canScore: false, targets }
  }));
  await page.goto('/web/scoring/tasks?activityId=activity');
  await expect(page.getByText(homeCopy.text.activityEndedReadOnly)).toBeVisible();
  await expect(page.locator('.target-card')).toHaveCount(3);
  await expect(page.locator('.target-card').first()).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.targets-card button')).toHaveCount(0);
  const reviewed = page.locator('.target-card').filter({ hasText: 'Member B' });
  await expect(reviewed).toHaveAttribute('aria-disabled', 'false');
  await reviewed.press('Enter');
  await expectScoringLocation(page, '/web/scoring/fill/a3', activity.id);
});

test('retained directory does not reload management permissions while a scoring form is active', async ({ page }) => {
  await setup(page);
  let accessReads = 0;
  await page.route('**/api/getCurrentAuthorizationAccess', route => {
    accessReads++;
    return route.fulfill({ json: { status: 'success', mode: 'shadow', revision: 1,
      organizationId: 'org-1', contextId: 'ctx-assignment', role: 'user', capabilities: [], grantedCapabilities: [] } });
  });
  await page.goto('/web/scoring/tasks?activityId=activity');
  await expect.poll(() => accessReads).toBe(1);
  await page.locator('.target-card').filter({ hasText: 'Member B' }).click();
  await expectScoringLocation(page, '/web/scoring/fill/a3', activity.id);
  await page.evaluate(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  expect(accessReads).toBe(1);
  await page.locator('.shell-back').click();
  await expectScoringLocation(page, '/web/scoring/tasks', activity.id);
  await expect.poll(() => accessReads).toBe(2);
});
