import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import authorization from '../../src/locales/zh-CN/shared/authorization.js';
import portal from '../../src/locales/zh-CN/shared/portal.js';

async function openFromPortal(page, withParticipation, pending) {
  await mockApi(page);
  const context = { contextId: 'ctx-assignment', organizationId: 'org-1', role: 'user', accountType: 'user', assignmentId: 'post-1', name: 'Member' };
  const grantedCapabilities = ['scoring.activities.read', 'scoring.activities.create'];
  const capabilities = withParticipation ? [...grantedCapabilities, 'scoring.participation.read'] : grantedCapabilities;
  const reads = [];
  page.on('request', request => {
    if (request.url().includes('/api/')) reads.push(request.url().split('/').pop());
  });
  await page.route('**/api/auth/contexts', route => route.fulfill({ json: { status: 'success', identityModel: 'unified', context, user: context } }));
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', organizationId: context.organizationId, contextId: context.contextId, role: context.role,
    capabilities, grantedCapabilities
  } }));
  await page.route('**/api/listScoreActivities', route => route.fulfill({ json: { status: 'success', list: [] } }));
  await page.route('**/api/listAccessibleScoreActivities', async route => {
    await pending;
    await route.fulfill({ json: { status: 'success', list: [] } });
  });
  await page.goto('/web/portal');
  const entry = page.getByRole('button', { name: copy.portal.scoring, exact: true });
  await expect(entry).toBeVisible();
  await page.evaluate(() => {
    window.scoringEntryFrames = [];
    window.entryMeasurement = { businessFrames: 0, transitionFrames: 0 };
    const record = () => {
      if (document.querySelector('.scoring-directory')) {
        if (document.querySelector('.scoring-directory').getAnimations().length) window.entryMeasurement.transitionFrames++;
        if (document.querySelector('.targets-card')?.getClientRects().length) window.entryMeasurement.businessFrames++;
        for (const selector of ['.targets-card', '.workspace-primary-tabs', '.scoring-stats', '.scoring-activity-select']) {
          if (document.querySelector(selector)?.getClientRects().length && !window.scoringEntryFrames.includes(selector)) {
            window.scoringEntryFrames.push(selector);
          }
        }
      } else if (!document.querySelector('.app-grid-item')) return;
      requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  await entry.click();
  return reads;
}

test('a management-only scoring entrance never requests the personal directory', async ({ page }) => {
  const reads = await openFromPortal(page, false);
  await expect(page.locator('.activity-description-input')).toBeVisible();
  await expect(page.getByRole('region', { name: authorization.businessManagement })).toBeVisible();
  await expect(page.getByRole('heading', { name: authorization.businessManagement, exact: true })).toHaveCount(0);
  expect(reads).not.toContain('listAccessibleScoreActivities');
  expect(await page.evaluate(() => window.scoringEntryFrames)).toEqual([]);
  await page.goBack();
  await expect(page).toHaveURL(/\/portal$/);
});

test('a slow empty task directory never flashes the ordinary scoring page before management', async ({ page }, info) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const reads = await openFromPortal(page, true, pending);
  await expect.poll(() => reads.includes('listObjectiveScoreItems')).toBe(true);
  await page.screenshot({ path: info.outputPath('scoring-waiting.png'), scale: 'css' });
  release();
  await expect(page.locator('.activity-description-input')).toBeVisible();
  await page.screenshot({ path: info.outputPath('scoring-ready.png'), scale: 'css' });
  const measurement = await page.evaluate(() => ({
    ...window.entryMeasurement,
    formTop: document.querySelector('.activity-description-input').closest('.card')?.getBoundingClientRect().top,
    heroBottom: document.querySelector('.workspace-hero').getBoundingClientRect().bottom
  }));
  console.log(info.project.name, JSON.stringify(measurement));
  expect(measurement.businessFrames).toBe(0);
  expect(measurement.transitionFrames).toBe(0);
  expect(await page.evaluate(() => window.scoringEntryFrames)).toEqual([]);
  await page.goBack();
  await expect(page).toHaveURL(/\/portal$/);
});

test('page and nested surfaces do not replay entrance animations', async ({ page }) => {
  await mockApi(page);
  await page.goto('/web/portal');
  await expect(page.locator('.app-grid-item').first()).toBeVisible();
  const frames = await page.locator('.page, .hero, .workspace-hero, .card, .app-grid-item, .tile').evaluateAll(nodes =>
    nodes.filter(node => getComputedStyle(node).animationName !== 'none').map(node => node.className));
  expect(frames).toEqual([]);
});

for (const [label, capability, path, api] of [
  [copy.portal.audit, 'audit.submissions.approve', '/web/audit/pending', 'listPendingApprovals'],
  [portal.cards.venue, 'venue.bookings.read', '/web/venue/mine', 'listMyVenueBookings'],
  [portal.cards.venue, 'venue.bookings.approve', '/web/venue/pending', 'listPendingVenueApprovals']
]) {
  test('portal opens the permitted workflow directly for ' + capability, async ({ page }) => {
    await mockApi(page, { emptyPending: true });
    const context = { contextId: 'ctx-assignment', organizationId: 'org-1', role: 'user', assignmentId: 'post-1' };
    await page.route('**/api/auth/contexts', route => route.fulfill({ json: { status: 'success', identityModel: 'unified', context, user: context } }));
    await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
      status: 'success', mode: 'enforced', organizationId: context.organizationId, contextId: context.contextId, role: context.role,
      capabilities: [capability], grantedCapabilities: []
    } }));
    await page.route('**/api/' + api, route => route.fulfill({ json: { status: 'success', pending: [], bookings: [] } }));
    await page.goto('/web/portal');
    const routes = [];
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) {
        const next = new URL(frame.url()).pathname;
        if (next !== '/web/portal' && next !== routes.at(-1)) routes.push(next);
      }
    });
    const read = page.waitForRequest('**/api/' + api);
    await page.getByRole('button', { name: label, exact: true }).click();
    await read;
    await expect(page).toHaveURL(path);
    expect(routes).toEqual([path]);
  });
}
