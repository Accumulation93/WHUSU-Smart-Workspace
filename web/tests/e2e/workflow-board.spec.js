import { expect, test } from '@playwright/test';
import { mockApi, PENDING_STEP } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import boardCopy from '../../src/locales/zh-CN/shared/workflowBoard.js';
import insightCopy from '../../src/locales/zh-CN/shared/workspaceInsights.js';
import pending from '../../src/locales/zh-CN/shared/generated/subpackages/audit/pages/pendingApprovals/pendingApprovals.js';
import nativeCopy from '../../src/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';
import detail from '../../src/locales/zh-CN/shared/generated/subpackages/venue/utils/venueBookingDetail.js';
import venue from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';

async function checkLayout(page, name) {
  const board = page.locator('.metric-board');
  await expect(board).toBeVisible();
  await expect(board.locator('.metric-track, .metric-legend')).toHaveCount(0);
  await expect(page.locator('.list-row').first()).toBeInViewport({ ratio: 0.99 });
  if (name.startsWith('venue')) {
    await expect(page.locator('.booking-card').nth(1).locator('.booking-actions button')).toBeInViewport({ ratio: 1 });
  } else {
    const refresh = page.getByRole('button', { name: copy.audit.actionRefresh });
    expect(await refresh.evaluate(button => {
      const range = document.createRange();
      range.selectNodeContents(button);
      return range.getClientRects().length;
    })).toBe(1);
    expect(await page.locator('.audit-row-open .chip').evaluateAll(chips => chips.every(chip => {
      const row = chip.parentElement.getBoundingClientRect();
      const box = chip.getBoundingClientRect();
      return box.left >= row.left - 1 && box.right <= row.right + 1 && chip.scrollWidth <= chip.clientWidth + 1;
    }))).toBe(true);
  }
  const overflow = await board.evaluate(node => {
    const { left, right } = node.getBoundingClientRect();
    return Array.from(node.querySelectorAll('.metric-title, .metric-note, .metric-number, .metric-count, .metric-label')).some(text => {
      const box = text.getBoundingClientRect();
      return box.left < left - 1 || box.right > right + 1 || text.scrollWidth > text.clientWidth + 1;
    }) || document.documentElement.scrollWidth > window.innerWidth + 1;
  });
  expect(overflow).toBe(false);
  if (process.env.WORKFLOW_BOARD_CAPTURE) {
    const measurements = await board.evaluate(node => {
      const cards = node.closest('.card').querySelectorAll('.list-row');
      const end = cards[1]?.querySelector('.booking-actions button');
      const rect = element => {
        const box = element?.getBoundingClientRect();
        return box && [box.top, box.bottom].map(Math.round);
      };
      return { width: innerWidth, height: innerHeight, summary: rect(node), first: rect(cards[0]),
        second: rect(cards[1]), secondAction: rect(end) };
    });
    console.log(name, JSON.stringify(measurements));
    await page.screenshot({ path: test.info().outputPath(name + '.png'), scale: 'css', animations: 'disabled' });
    if (name.startsWith('audit')) {
      for (const index of [2, 5]) {
        await page.locator('.list-row').nth(index).screenshot({
          path: test.info().outputPath(name + '-row-' + (index + 1) + '.png'), scale: 'css', animations: 'disabled'
        });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    }
  }
}

async function checkWidths(page, name) {
  await checkLayout(page, name);
  if (test.info().project.name !== 'phone') return;
  const size = page.viewportSize();
  for (const width of [320, 375]) {
    await page.setViewportSize({ ...size, width });
    await checkLayout(page, name + '-' + width);
  }
  await page.setViewportSize(size);
}

async function openInsights(page, title, total) {
  const panel = page.locator('.insight-board');
  await expect(panel.locator('.insight-title')).toHaveText(title);
  await expect(panel.locator('.insight-body')).toHaveCount(0);
  await panel.getByRole('button', { name: insightCopy.open }).click();
  await expect(panel.locator('.insight-number')).toHaveText(String(total));
  await expect(panel.locator('.insight-column')).toHaveCount(30);
  return panel;
}

async function captureInsights(page, panel, name) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  if (process.env.WORKFLOW_BOARD_CAPTURE) {
    await panel.screenshot({ path: test.info().outputPath(name + '-insights.png'), scale: 'css', animations: 'disabled' });
  }
}

test('pending requirements match each row and refresh clears inaccessible counts', async ({ page }) => {
  await mockApi(page);
  await page.clock.setFixedTime(new Date('2035-01-15T10:00:00+08:00'));
  let reads = 0;
  const types = ['pass', 'sign', 'estamp', 'both', 'either', 'pass', 'pass', 'both', 'sign', 'pass'];
  const rows = types.map((actionType, index) => ({
    ...PENDING_STEP, actionType, id: 'step-' + index, submissionId: 'form-' + index,
    createdAt: new Date(Date.parse('2035-01-15T10:00:00+08:00') - (index % 6) * 86400000).toISOString(),
    submissionNumber: 'SP-' + (1001 + index), round: index === 2 ? 2 : index === 5 ? '3' : 1
  }));
  let result = { status: 'success', pending: rows };
  await page.route('**/api/listPendingApprovals', route => {
    reads++;
    return route.fulfill({ json: result });
  });
  await page.goto('/web/audit/pending');
  const board = page.locator('.metric-board');
  await expect(page.locator('.panel-head > .metric-compact')).toBeVisible();
  await expect(board.locator('.metric-title')).toHaveText(pending.copy_5aaf844f1e);
  await expect(board.locator('.metric-number')).toHaveText('10');
  await expect(board.locator('.metric-note')).toHaveText(boardCopy.audit.resubmitted(2));
  await expect(board.locator('.metric-label')).toHaveCount(0);
  const actions = {
    pass: pending.reviewOnly, sign: pending.copy_49cbf30d6b, estamp: pending.copy_7e6630535d,
    both: pending.copy_a63d02480e, either: signing.either
  };
  for (const [index, row] of rows.entries()) {
    const labels = [nativeCopy.stepNumber(row.sortOrder), actions[row.actionType]];
    if (index === 2) labels.unshift(nativeCopy.roundNumber(2));
    if (index === 5) labels.unshift(nativeCopy.roundNumber(3));
    await expect(page.locator('.audit-row-open').nth(index).locator('.chip')).toHaveText(labels);
  }
  expect(reads).toBe(1);
  await checkWidths(page, 'audit');
  const panel = await openInsights(page, insightCopy.audit.title, rows.length);
  await panel.getByRole('button', { name: insightCopy.days7 }).click();
  await expect(panel.locator('.insight-column')).toHaveCount(7);
  await panel.getByRole('button', { name: insightCopy.audit.round }).click();
  await expect(panel.locator('.insight-group strong')).toHaveText(['8', '2']);
  await captureInsights(page, panel, 'audit');
  await panel.getByRole('button', { name: insightCopy.audit.repeated }).click();
  await expect(panel.locator('.insight-number')).toHaveText('2');
  await panel.getByRole('combobox', { name: insightCopy.audit.action }).selectOption({ label: actions.pass });
  await expect(panel.locator('.insight-number')).toHaveText('1');
  await expect(page.locator('.list-row')).toHaveCount(10);
  expect(reads).toBe(1);
  const refresh = page.getByRole('button', { name: copy.audit.actionRefresh });
  result = { status: 'success', pending: [{ ...rows[2], round: 1.5, actionType: 'future' }] };
  await refresh.click();
  await expect(board.locator('.metric-number')).toHaveText('1');
  await expect(panel.locator('.insight-number')).toHaveText('1');
  await expect(page.locator('.audit-row-open .chip')).toHaveText([nativeCopy.stepNumber(1), boardCopy.audit.other]);
  await expect(board.locator('.metric-note')).toHaveCount(0);
  result = { status: 'forbidden' };
  await refresh.click();
  await expect(page.locator('.notice-line')).toBeVisible();
  await expect(board).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  result = { status: 'success', pending: [] };
  await refresh.click();
  await expect(page.getByText(copy.audit.emptyPending, { exact: true })).toBeVisible();
  await expect(board).toHaveCount(0);
  expect(reads).toBe(4);
});

test('personal bookings follow the existing clock with one read', async ({ page }) => {
  await mockApi(page);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/getCalendarParticipants', route =>
    route.fulfill({ json: { status: 'success', participants: [], canEdit: false } }));
  const start = Date.parse('2035-01-15T10:00:00+08:00');
  const minute = 60000;
  const time = offset => new Date(start + offset * minute).toISOString();
  const rows = ['approved', 'approved', 'pending', 'approved', 'rejected', 'cancelled', 'approved'].map((status, index) => ({
    id: 'booking-' + index, status, title: 'Workshop ' + (index + 1), venueName: 'Room 201',
    venueId: index % 2 ? 'east' : 'west', venueLocation: index % 2 ? 'East' : 'West',
    displayFacts: { creatorName: 'Applicant', creatorType: 'user', assignmentLabel: 'Member', venueName: 'Room 201' },
    timeStart: time([0, -29, 1440, -90, 4320, 8640, -180][index]),
    timeEnd: time([60, 1, 1500, -30, 4380, 8700, -160][index])
  }));
  let reads = 0;
  await page.route('**/api/listMyVenueBookings', route => {
    reads++;
    return route.fulfill({ json: { status: 'success', bookings: rows } });
  });
  await page.clock.install({ time: new Date(start - minute) });
  await page.clock.pauseAt(new Date(start - 10000));
  await page.goto('/web/venue/mine');
  const board = page.locator('.metric-board');
  await expect(board.locator('.metric-title')).toHaveText(boardCopy.venue.title);
  await expect(board.locator('.metric-number')).toHaveText('7');
  await expect(board.locator('.metric-label')).toHaveText([detail.copy_ad310c8780, detail.copy_ce171a2581, detail.copy_8f73640107]);
  await expect(board.locator('.metric-count')).toHaveText(['1', '1', '1']);
  await expect(page.locator('.booking-card .chip')).toHaveText([detail.copy_ce171a2581, detail.copy_ad310c8780,
    detail.copy_8f73640107, detail.copy_2220286f1c, detail.copy_5d5af942c5, detail.copy_fd4601c1f9, detail.copy_2220286f1c]);
  await expect(page.getByText(venue.copy_decce2c059, { exact: true })).toHaveCount(0);
  await checkWidths(page, 'venue');
  const panel = await openInsights(page, insightCopy.venue.title, rows.length);
  await expect(panel.locator('.insight-column').first().getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('.insight-reading')).toHaveText(insightCopy.peak('2035-01-15', 4));
  await panel.getByRole('combobox', { name: insightCopy.range }).selectOption({ label: insightCopy.venue.next7 });
  await expect(panel.locator('.insight-column')).toHaveCount(7);
  await expect(panel.locator('.insight-bin strong')).toHaveText(['4', '1', '0', '1', '0', '0', '1']);
  await panel.getByRole('button', { name: insightCopy.venue.site, exact: true }).click();
  await expect(panel.locator('.insight-group strong')).toHaveText(['4', '3']);
  await captureInsights(page, panel, 'venue');
  await panel.getByRole('combobox', { name: insightCopy.venue.site }).selectOption({ label: insightCopy.siteAt('Room 201', 'West') });
  await expect(panel.locator('.insight-number')).toHaveText('4');
  await panel.getByRole('button', { name: insightCopy.venue.status, exact: true }).click();
  await expect(panel.locator('.insight-group').filter({ hasText: detail.copy_ce171a2581 }).locator('strong')).toHaveText('1');
  await expect(page.locator('.booking-card')).toHaveCount(7);
  expect(reads).toBe(1);
  await page.locator('.booking-card').first().click();
  await expect(page.locator('.booking-fields .chip')).toHaveText(detail.copy_ce171a2581);
  await page.clock.runFor(10000);
  await expect(page.locator('.booking-fields .chip')).toHaveText(detail.copy_ad310c8780);
  await expect(panel.locator('.insight-group').filter({ hasText: detail.copy_ad310c8780 }).locator('strong')).toHaveText('1');
  await expect(board.locator('.metric-count')).toHaveText(['2', '1']);
  await expect(board.locator('.metric-label')).toHaveText([detail.copy_ad310c8780, detail.copy_8f73640107]);
  await page.clock.runFor(minute);
  await expect(board.locator('.metric-count')).toHaveText(['1', '1']);
  await expect(board.locator('.metric-number')).toHaveText('7');
  expect(reads).toBe(1);
  expect(errors).toEqual([]);
});

test('personal bookings retain the section title when access fails or the list is empty', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/getCalendarParticipants', route =>
    route.fulfill({ json: { status: 'success', participants: [], canEdit: false } }));
  let result = { status: 'forbidden' };
  await page.route('**/api/listMyVenueBookings', route => route.fulfill({ json: result }));
  await page.goto('/web/venue/mine');
  const title = page.getByText(venue.copy_decce2c059, { exact: true });
  await expect(page.locator('.notice-line')).toBeVisible();
  await expect(title).toBeVisible();
  await expect(page.locator('.metric-board, .insight-board')).toHaveCount(0);
  result = { status: 'success', bookings: [] };
  await page.getByRole('button', { name: copy.common.retry, exact: true }).click();
  await expect(page.getByText(copy.venue.emptyBookings, { exact: true })).toBeVisible();
  await expect(title).toBeVisible();
  await expect(page.locator('.metric-board, .insight-board')).toHaveCount(0);
});
