import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import copy from '../../src/locales/zh-CN/shared/workspaceInsights.js';

const admin = copy.admin;
const people = 'hr.people.read';
const scoring = 'scoring.results.read';
const audit = 'audit.submissions.read';
const venue = 'venue.bookings.read';
const stamp = days => new Date(Date.UTC(2035, 0, 15 - days, 3)).toISOString();

function records(size, kind) {
  return Array.from({ length:size }, (_, i) => {
    const day = i % 11 === 0 ? 12 : (i * i) % 7;
    if (kind === 'audit') return {
      id:i + 1, createdAt:stamp(day), status:i % 3 ? 'approved' : 'in_progress',
      type:i % 4 ? 'template' : 'ad_hoc'
    };
    const venueName = ['Room 101', 'Room 202', 'Meeting Hall'][i % 3];
    return {
      id:i + 1, timeStart:stamp(day), visibility:'details', venueId:i % 3 + 1,
      venueName, displayFacts:{ venueName }, status:i % 3 ? 'approved' : 'pending'
    };
  }).sort((a, b) => (b.createdAt || b.timeStart).localeCompare(a.createdAt || a.timeStart));
}

async function portal(page, grants = [audit, venue]) {
  await page.clock.setFixedTime(new Date(stamp(0)));
  const { calls } = await mockApi(page, { activeContextId:'ctx-admin' });
  const data = {
    reads:[], audit:records(55, 'audit'), venue:records(22, 'venue'), calls,
    groups:[
      { count:843, membershipStatus:'active', assignments:[{ department:'North', identity:'Member', workGroup:'Red' }] },
      { count:461, membershipStatus:'active', assignments:[{ department:'South', identity:'Member', workGroup:'Green' }] },
      { count:15, membershipStatus:'active', assignments:[
        { department:'North', identity:'Lead', workGroup:'Red' },
        { department:'South', identity:'Lead', workGroup:'Green' }
      ] },
      { count:36, membershipStatus:'left', assignments:[] }
    ],
    activities:[
      { id:'internal-a', name:'Annual Review', targetKind:'person', activityStatus:'open' },
      { id:'internal-b', name:'Project Review for the Annual Student Conference and Volunteer Programme', targetKind:'object', activityStatus:'ended' }
    ],
    results:[]
  };
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json:{
    status:'success', mode:'enforced', organizationId:'org-1', contextId:'ctx-admin',
    role:'admin', capabilities:grants, grantedCapabilities:grants
  } }));
  await page.route('**/api/getOrganizationPeopleOverview', route => {
    data.reads.push('people');
    return route.fulfill({ json:{ status:'success', groups:data.groups } });
  });
  await page.route('**/api/listAccessibleScoreActivities', route => {
    data.reads.push('scoring');
    return route.fulfill({ json:{ status:'success', list:data.activities } });
  });
  await page.route('**/api/getScoreResults', async route => {
    const body = route.request().postDataJSON();
    data.results.push(body);
    if (data.waitResult) await data.waitResult;
    const activity = data.activities.find(item => item.id === body.activityId);
    const total = data.emptyResult ? 0 : 6;
    return route.fulfill({ json:{
      status:'success', activity, dataType:'overview', overviewRows:[], partial:!!data.partialResult,
      pagination:{ offset:total, nextOffset:total, total, returnedCount:0, hasMore:false },
      stats:{ totalMembers:total, scoredMembers:total ? 4 : 0, recordCount:total ? 15 : 0 }
    } });
  });
  await page.route('**/api/listAllAuditSubmissions', async route => {
    data.reads.push('audit');
    if (data.wait) await data.wait;
    await route.fulfill({ json:{ status:'success', submissions:data.audit, partial:data.partial } });
  });
  await page.route('**/api/listAllVenueBookings', route => {
    data.reads.push('venue');
    return route.fulfill({ json:{ status:'success', bookings:data.venue } });
  });
  await page.goto('/web/portal');
  const panel = page.locator('.insight-board');
  if (grants.length) await expect(panel.locator('.insight-title')).toHaveText(admin.title);
  else await expect(page.locator('.app-grid')).toBeVisible();
  expect(data.reads).toEqual([]);
  expect(data.results).toEqual([]);
  return { panel, data, button:name => panel.getByRole('button', { name, exact:true }) };
}

async function capture(panel, name) {
  expect(await panel.evaluate(root => document.documentElement.scrollWidth <= innerWidth + 1 &&
    [...root.querySelectorAll('button,dt,.wrapping-select-value,.metric-label')].every(el =>
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1))).toBe(true);
  if (process.env.INSIGHT_BOARD_CAPTURE) {
    const page = panel.page();
    const viewport = page.viewportSize();
    const height = Math.ceil((await panel.boundingBox()).height) + 120;
    if (height > viewport.height) await page.setViewportSize({ ...viewport, height });
    await panel.evaluate(root => root.scrollIntoView({ block:'center' }));
    await panel.screenshot({ path:test.info().outputPath(name + '.png'), scale:'css', animations:'disabled' });
    if (height > viewport.height) await page.setViewportSize(viewport);
  }
}

test('portal omits insights without management permissions', async ({ page }) => {
  const { panel } = await portal(page, []);
  await expect(panel).toHaveCount(0);
});

test('portal loads only on demand and switches local ranges, filters and groups without scoring reads', async ({ page }) => {
  const { panel, data, button } = await portal(page);
  const total = panel.locator('.insight-number');
  await button(copy.open).click();
  await expect(total).toHaveText('50');
  await expect(panel.getByText(admin.summary(7))).toBeVisible();
  await expect(panel.locator('.insight-column')).toHaveCount(7);
  await expect(panel.getByText(admin.auditTab(50))).toBeVisible();
  await expect(panel.getByText(admin.venueTab(20))).toBeVisible();
  await capture(panel, 'overview');
  await button(admin.auditStatuses.approved).click();
  await expect(total).toHaveText('33');
  await expect(panel.getByText(admin.auditTab(50))).toBeVisible();
  await button(admin.type).click();
  await expect(panel.locator('.insight-comparison > .panel-head strong')).toHaveText(admin.type);
  await button(copy.days30).click();
  await expect(panel.locator('.insight-column')).toHaveCount(30);
  await expect(total).toHaveText('36');
  await expect(panel.getByText(admin.summary(30))).toBeVisible();
  await panel.getByText(admin.venueTab(22)).click();
  await expect(total).toHaveText('22');
  await button(admin.site).click();
  await expect(panel.locator('.insight-group')).toHaveCount(3);
  await expect(panel.locator('.insight-group dt')).toHaveText(['Room 101', 'Room 202', 'Meeting Hall']);
  await capture(panel, 'venues');
  expect(data.reads.toSorted()).toEqual(['audit', 'venue']);
  expect(data.results).toEqual([]);
  expect(data.calls.filter(call => /score|scoring/i.test(call.name))).toEqual([]);
  await button(copy.close).click();
  await expect(total).toHaveCount(0);
});

test('portal keeps readable data separate from incomplete reads, then retries', async ({ page }) => {
  const { panel, data, button } = await portal(page);
  data.partial = true;
  await button(copy.open).click();
  await expect(panel.getByRole('alert')).toHaveText(admin.failure(admin.audit, admin.incomplete));
  await expect(panel.locator('.insight-domains')).toHaveCount(0);
  await expect(panel.locator('.insight-total')).toContainText(admin.venueCount);
  await expect(panel.locator('.insight-number')).toHaveText('20');
  data.partial = false;
  await button(admin.retry).click();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.getByText(admin.auditTab(50))).toBeVisible();
  expect(data.reads.toSorted()).toEqual(['audit', 'audit', 'venue', 'venue']);
});

test('one permitted source can be closed during loading and distinguishes empty data', async ({ page }) => {
  const { panel, data, button } = await portal(page, [audit]);
  let release;
  data.wait = new Promise(resolve => { release = resolve; });
  const response = page.waitForResponse('**/api/listAllAuditSubmissions');
  await button(copy.open).click();
  await expect(panel.getByRole('status')).toHaveText(admin.loading);
  await expect(panel.locator('.insight-total')).toHaveCount(0);
  await button(copy.close).click();
  release();
  await response;
  await expect(panel.locator('.insight-body')).toHaveCount(0);
  data.audit = [];
  await button(copy.open).click();
  await expect(panel.locator('.insight-domains')).toHaveCount(0);
  await expect(panel.locator('.insight-total')).toContainText(admin.auditCount);
  await expect(panel.locator('.insight-number')).toHaveText('0');
  await expect(panel.getByRole('status')).toHaveText(copy.empty);
  expect(data.reads).toEqual(['audit', 'audit']);
});

test('four visible domains keep full counts and read results only after choosing one activity', async ({ page }) => {
  const { panel, data, button } = await portal(page, [people, scoring, audit, venue]);
  const domains = panel.locator('.insight-domains');
  const total = panel.locator('.insight-number');
  const metrics = panel.locator('.insight-highlights .metric-count');
  await button(copy.open).click();
  await expect(domains.locator('.insight-domain-name')).toHaveText([admin.people, admin.scoring, admin.audit, admin.venue]);
  await expect(domains.locator('.insight-domain-value')).toHaveText([
    copy.hr.metric(1355), copy.scoring.metric(2), admin.auditMetric(50), admin.venueMetric(20)
  ]);
  await expect(panel.getByText(admin.scope)).toBeVisible();
  await expect(panel.getByText(admin.summary(7))).toHaveCount(0);
  await expect(total).toHaveText('1355');
  await expect(metrics).toHaveText(['1319', '36', '2', '2']);
  await expect(panel.locator('.insight-column')).toHaveCount(0);
  await expect(panel.getByText(copy.hr.multiple)).toBeVisible();
  await capture(panel, 'people');
  if (test.info().project.name === 'phone') {
    const viewport = page.viewportSize();
    await page.setViewportSize({ ...viewport, width:320 });
    await capture(panel, 'people-small');
    await page.setViewportSize(viewport);
  }
  await button('North').click();
  await expect(total).toHaveText('858');
  await expect(metrics).toHaveText(['858', '0', '1', '1']);
  await expect(button(copy.hr.tab(1355))).toHaveAttribute('aria-pressed', 'true');
  await button(admin.auditTab(50)).click();
  await button(copy.days30).click();
  await expect(total).toHaveText('55');
  await expect(domains.locator('.insight-domain-value')).toHaveText([
    copy.hr.metric(1355), copy.scoring.metric(2), admin.auditMetric(55), admin.venueMetric(22)
  ]);
  await expect(domains.getByText(admin.venuePeriod(30))).toBeVisible();
  await button(copy.scoring.tab(2)).click();
  await expect(total).toHaveText('2');
  await expect(panel.locator('.insight-column')).toHaveCount(0);
  await button(copy.scoring.kindLabel).click();
  await expect(panel.locator('.insight-group dt')).toHaveText([copy.scoring.kinds.person, copy.scoring.kinds.object]);
  await capture(panel, 'activities');
  expect(data.results).toEqual([]);
  const activity = panel.getByRole('combobox', { name:copy.scoring.activity });
  await activity.selectOption({ label:data.activities[0].name });
  await expect(total).toHaveText('6');
  await expect(panel.locator('.insight-total')).toContainText(copy.scoring.people.totalByRole);
  await expect(metrics).toHaveText('15');
  await expect(panel.locator('.insight-comparison > .panel-head strong')).toHaveText(copy.scoring.comparison);
  await expect(panel.locator('.insight-group dt')).toHaveText([copy.scoring.receivedShare(66.67), copy.scoring.missingShare(33.33)]);
  await expect(panel.locator('.insight-group dd strong')).toHaveText(['4', '2']);
  const fractions = await panel.locator('.insight-track').evaluateAll(tracks =>
    tracks.map(track => track.firstElementChild.offsetWidth / track.clientWidth));
  expect(fractions[0]).toBeCloseTo(4 / 6, 2);
  expect(fractions[1]).toBeCloseTo(2 / 6, 2);
  await expect(panel).not.toContainText('internal-');
  await capture(panel, 'result');
  expect(data.results).toEqual([{ activityId:'internal-a', dataType:'overview', offset:Number.MAX_SAFE_INTEGER, pageSize:5 }]);
  await activity.selectOption({ label:data.activities[1].name });
  await expect(panel.locator('.insight-total')).toContainText(copy.scoring.objects.total);
  await expect(panel.locator('.wrapping-select-value')).toHaveText(data.activities[1].name);
  await capture(panel, 'object-result');
  expect(data.results.map(r => [r.activityId, r.dataType])).toEqual([['internal-a', 'overview'], ['internal-b', 'overview']]);
  await button(admin.venueTab(22)).click();
  await expect(panel.locator('.insight-column')).toHaveCount(30);
  expect(data.reads.toSorted()).toEqual(['audit', 'people', 'scoring', 'venue']);
  expect(data.calls.filter(call => /score|scoring|listHrProfileAdminData/i.test(call.name))).toEqual([]);
});

test('three domains share the available width, and an empty activity list stays distinct from result data', async ({ page }) => {
  const { panel, data, button } = await portal(page, [people, scoring, venue]);
  data.activities = [];
  await button(copy.open).click();
  const choices = panel.locator('.insight-domains button');
  await expect(choices).toHaveCount(3);
  const boxes = await choices.evaluateAll(elements => elements.map(el => el.getBoundingClientRect().toJSON()));
  if (page.viewportSize().width < 520) {
    expect(boxes[2].top).toBeGreaterThan(boxes[0].bottom);
    expect(boxes[2].left).toBeCloseTo(boxes[0].left);
    expect(boxes[2].right).toBeCloseTo(boxes[1].right);
  } else {
    expect(boxes[2].top).toBeCloseTo(boxes[0].top);
  }
  await button(copy.scoring.tab(0)).click();
  await expect(panel.getByRole('status')).toHaveText(copy.scoring.noActivities);
  await capture(panel, 'empty-activities');
  expect(data.reads.toSorted()).toEqual(['people', 'scoring', 'venue']);
  expect(data.results).toEqual([]);
});

test('single activity reads never show incomplete counts and retry by activity ID after a reorder', async ({ page }) => {
  const { panel, data, button } = await portal(page, [scoring]);
  await button(copy.open).click();
  await expect(panel.getByText(copy.scoring.tab(2))).toBeVisible();
  await expect(panel.locator('.insight-domains')).toHaveCount(0);
  expect(data.results).toEqual([]);
  data.partialResult = true;
  const selected = data.activities[0];
  const activity = panel.getByRole('combobox', { name:copy.scoring.activity });
  await activity.selectOption({ label:selected.name });
  await expect(panel.getByRole('alert')).toHaveText(admin.resultIncomplete(selected.name));
  await expect(panel.locator('.insight-highlights')).toHaveCount(0);
  await expect(panel.locator('.insight-number')).toHaveText('2');
  data.activities.reverse();
  data.partialResult = false;
  await button(admin.retry).click();
  await expect(panel.locator('.insight-number')).toHaveText('6');
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.locator('.wrapping-select-value')).toHaveText(selected.name);
  expect(data.results.map(r => r.activityId)).toEqual([selected.id, selected.id]);
  expect(data.reads).toEqual(['scoring', 'scoring']);
});

test('no visible recipients does not display a coverage chart or an empty activity directory', async ({ page }) => {
  const { panel, data, button } = await portal(page, [scoring]);
  data.emptyResult = true;
  await button(copy.open).click();
  const activity = panel.getByRole('combobox', { name:copy.scoring.activity });
  for (const [index, empty] of [copy.scoring.noPeople, copy.scoring.noObjects].entries()) {
    await activity.selectOption({ label:data.activities[index].name });
    await expect(panel.getByRole('status')).toHaveText(empty);
    await expect(panel.locator('.insight-number')).toHaveText('0');
    await expect(panel.locator('.insight-highlights, .insight-comparison')).toHaveCount(0);
  }
  expect(data.results).toHaveLength(2);
});

test('leaving a pending activity for another domain does not attach late results to that domain', async ({ page }) => {
  const { panel, data, button } = await portal(page, [scoring, audit]);
  let release;
  data.waitResult = new Promise(resolve => { release = resolve; });
  await button(copy.open).click();
  const response = page.waitForResponse('**/api/getScoreResults');
  await panel.getByRole('combobox', { name:copy.scoring.activity }).selectOption({ label:data.activities[0].name });
  await expect(panel.getByText(admin.loading)).toBeVisible();
  await expect(panel.locator('.insight-number')).toHaveCount(0);
  await button(admin.auditTab(50)).click();
  await expect(panel.locator('.insight-number')).toHaveText('50');
  release();
  await response;
  await expect(button(admin.refresh)).toBeVisible();
  await expect(panel.locator('.insight-number')).toHaveText('50');
  await expect(panel.locator('.insight-highlights')).toHaveCount(0);
  expect(data.results).toHaveLength(1);
});
