import { expect } from '@playwright/test';

export async function mockScoringActivities(page, activity = { id: 'activity', name: 'Activity' }) {
  for (const endpoint of ['getPublicResults', 'getPublicMeritList']) {
    await page.route('**/api/' + endpoint, route => route.fulfill({ json: { status: 'not_published' } }));
  }
  await page.route('**/api/listAccessibleScoreActivities', route => {
    expect(route.request().postDataJSON()).toEqual({});
    return route.fulfill({ json: { status: 'success', list: [{ targetKind: 'person', ...activity }] } });
  });
}

export async function expectScoringLocation(page, pathname, activityId) {
  await expect(page).toHaveURL(url => url.pathname === pathname && url.searchParams.get('activityId') === activityId);
}
