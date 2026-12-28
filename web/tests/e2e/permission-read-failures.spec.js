import { expect, test } from '@playwright/test';
import { CURRENT_CONTEXT, mockApi } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import authorization from '../../src/locales/zh-CN/shared/authorization.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import identity from '../../src/locales/zh-CN/shared/identityCard.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';
import { mockScoringActivities } from './scoring-fixtures.js';

const home = homeCopy.text;

function access(grants) {
  const { organizationId, contextId, role } = CURRENT_CONTEXT;
  return { status: 'success', mode: 'enforced', organizationId, contextId, role,
    capabilities: grants, grantedCapabilities: grants };
}

for (const [path, grant, directory, payload] of [
  ['admin?subApp=scoring&tab=results', 'scoring.results.read', 'listAccessibleScoreActivities', { list: [] }],
  ['venue/manage', 'venue.resources.read', 'listVenues', { venues: [] }]
]) {
  test('incomplete access shows a retry without assuming or granting ' + grant, async ({ page }) => {
    await mockApi(page);
    let reads = 0;
    let response = { ...access([grant]), grantedCapabilities: undefined };
    await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: response }));
    await page.route('**/api/' + directory, route => {
      reads++;
      return route.fulfill({ json: { status: 'success', ...payload } });
    });
    await page.goto('/web/' + path);
    const warning = page.getByText(authorization.managementUnavailable, { exact: true });
    await expect(warning).toBeVisible();
    await expect(page.getByText(copy.errors.permissionDenied, { exact: true })).toHaveCount(0);
    expect(reads).toBe(0);
    response = access([grant]);
    await warning.locator('..').getByRole('button').click();
    await expect.poll(() => reads).toBe(1);
    await expect(warning).toHaveCount(0);
  });
}

test('identity settings distinguish failed access discovery from an empty grant list', async ({ page }) => {
  await mockApi(page);
  let reads = 0;
  let response = { status: 503, json: { status: 'error' } };
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill(response));
  await page.route('**/api/getIdentityCardPolicy', route => {
    reads++;
    return route.fulfill({ json: { status: 'success', canUpdate: false,
      policy: { version: 2, issueEnabled: true, publicVerificationEnabled: false } } });
  });
  await page.goto('/web/identity-card?area=management');
  const panel = page.getByRole('region', { name: identity.management.title });
  await expect(panel).toContainText(identity.management.loadFailed);
  await expect(panel).not.toContainText(authorization.forbidden);
  expect(reads).toBe(0);
  response = { json: access(['identity.cardPolicy.read']) };
  await panel.getByRole('button', { name: identity.retry }).click();
  await expect(panel.getByRole('switch', { name: identity.management.issue })).toBeDisabled();
  expect(reads).toBe(1);
  response = { json: access([]) };
  await page.reload();
  await expect(panel).toContainText(authorization.forbidden);
  await expect(panel.getByRole('switch')).toHaveCount(0);
  expect(reads).toBe(1);
});

test('the system permissions list reports an empty list only after a valid read', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  let response = { status: 500, json: { status: 'error' } };
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill(response));
  await page.goto('/web/system/permissions');
  const refresh = page.getByRole('button', { name: copy.audit.actionRefresh });
  const empty = page.getByText(copy.system.noPermission, { exact: true });
  await expect(page.getByText(feedback.readFailed, { exact: true })).toBeVisible();
  await expect(empty).toHaveCount(0);
  response = { json: { status: 'error' } };
  await refresh.click();
  await expect(page.getByText(authorization.managementUnavailable, { exact: true })).toBeVisible();
  await expect(page.getByText(copy.errors.permissionDenied, { exact: true })).toHaveCount(0);
  await expect(empty).toHaveCount(0);
  response = { json: { status: 'success', adminLevel: 'admin', permissionKeys: [] } };
  await refresh.click();
  await expect(empty).toBeVisible();
  response = { status: 403, json: { status: 'forbidden' } };
  await refresh.click();
  await expect(page.getByText(feedback.forbidden, { exact: true })).toBeVisible();
  await expect(empty).toHaveCount(0);
});

test('task denial is specific to the selected activity and never fabricates zero counts', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  const responses = {
    denied: { status: 403, json: { status: 'forbidden' } },
    forbidden: { json: { status: 'forbidden' } },
    none: { json: { status: 'no_permission' } },
    role: { json: { status: 'invalid_role' } },
    scorer: { json: { status: 'invalid_scorer' } },
    missing: { json: { status: 'missing_rule' } },
    empty: { json: { status: 'success', targets: [] } },
    ended: { json: { status: 'success', canScore: false, activityStatus: 'activity_ended',
      targets: [{ id: 'previous', name: 'Previous score', scoreStatus: 'scored' }] } }
  };
  const list = Object.keys(responses).map(id => ({ id, name: id, canScore: false }));
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list } }));
  await page.route('**/api/getRateTargets', route => route.fulfill(responses[route.request().postDataJSON().activityId]));
  await page.goto('/web/scoring/tasks');
  const select = page.locator('.scoring-activity-select select');
  const panel = page.locator('.targets-card');
  await expect(panel).toBeVisible();
  await expect(page.locator('.scoring-stats')).toHaveCount(0);
  for (const [id, label] of [['denied', home.scoreTargetsDenied], ['forbidden', home.scoreTargetsDenied],
    ['none', home.scoreTargetsDenied], ['role', feedback.roleUnavailable], ['scorer', home.scorerUnavailable]]) {
    if (id !== 'denied') await select.selectOption(id);
    await expect(select).toHaveValue(id);
    await expect(select).toBeEnabled();
    await expect(panel).toContainText(label);
    await expect(panel).not.toContainText(home.noVisibleTargets);
    await expect(page.locator('.scoring-stats')).toHaveCount(0);
  }
  for (const id of ['missing', 'empty']) {
    await select.selectOption(id);
    await expect(select).toBeEnabled();
    await expect(panel).toContainText(home.noVisibleTargets);
    await expect(panel).not.toContainText(home.scoreTargetsDenied);
  }
  await select.selectOption('ended');
  await expect(page.locator('.target-card')).toHaveAttribute('aria-disabled', 'false');
  await expect(page.locator('.stat-value')).toHaveText(['1', '1', '0']);
});

test('a failed publication refresh cannot confirm a previously empty result', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: {
    status: 'success', targets: [{ id: 'target', name: 'Target', scoreStatus: 'pending' }]
  } }));
  let reads = 0;
  let resume;
  const pending = new Promise(resolve => { resume = resolve; });
  await page.route('**/api/getPublicResults', async route => {
    reads++;
    if (reads === 1) return route.fulfill({ json: { status: 'success', results: [] } });
    if (reads === 2) {
      await pending;
      return route.fulfill({ status: 503, json: { status: 'error' } });
    }
    return route.fulfill({ json: { status: 'no_permission' } });
  });
  await page.goto('/web/scoring/tasks');
  const results = page.getByRole('tab', { name: home.results, exact: true });
  const empty = page.getByText(home.noVisibleResults, { exact: true });
  await results.click();
  await expect(empty).toBeVisible();
  await page.getByRole('tab', { name: home.scoring, exact: true }).click();
  await page.locator('.target-card').click();
  await expect(page).toHaveURL(/scoring\/fill\/target/);
  await page.locator('.shell-back').click();
  await results.click();
  await expect(page.locator('.publication-panel')).toContainText(home.loadingDots);
  await expect(empty).toHaveCount(0);
  resume();
  await expect(page.getByRole('alert')).toContainText(feedback.readFailed);
  await expect(empty).toHaveCount(0);
  await page.getByRole('button', { name: home.reloadProfile, exact: true }).click();
  await expect(results).toHaveCount(0);
  await expect(page.locator('.target-card')).toContainText('Target');
  expect(reads).toBe(3);
});

test('a changed HR permission revision asks for a refresh and retries the member directory', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: access(['hr.people.read']) }));
  let reads = 0;
  await page.route('**/api/listHrProfileAdminData', route => {
    reads++;
    if (reads === 1) return route.fulfill({ status: 409, json: { status: 'authorization_conflict' } });
    return route.fulfill({ json: { status: 'success', rows: [{ id: 'member', name: 'Member' }] } });
  });
  await page.goto('/web/admin?subApp=hr&tab=hrInfo');
  const conflict = page.getByText(authorization.conflict, { exact: true });
  await expect(conflict).toBeVisible();
  await expect(page.getByText(feedback.forbidden, { exact: true })).toHaveCount(0);
  await expect(page.getByText(copy.admin.memberEmpty, { exact: true })).toHaveCount(0);
  expect(reads).toBe(1);
  await page.getByRole('button', { name: personnel.dictionaryRetry, exact: true }).click();
  await expect(page.locator('.list-row').filter({ hasText: 'Member' })).toHaveCount(1);
  await expect(conflict).toHaveCount(0);
  expect(reads).toBe(2);
});
