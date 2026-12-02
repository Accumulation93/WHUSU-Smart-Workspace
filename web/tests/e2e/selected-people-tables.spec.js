import { test, expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import calendar from '../../src/locales/zh-CN/shared/calendar.js';
import directory from '../../src/locales/zh-CN/shared/contactDirectory.js';

const people = [
  { personId: 'p1', name: '同名成员', assignments: [
    { id: 'a1', identityCategoryName: '成员', departmentName: '办公室', workGroupName: '会议服务组' },
    { id: 'a2', identityCategoryName: '负责人', departmentName: '青年发展与校园文化活动联络部门', workGroupName: '跨部门活动协调工作组' }
  ] },
  { personId: 'p2', name: '同名成员', assignments: [] },
  { personId: 'p3', name: '岗位资料待补齐人员' }
];
const personIds = ['p1', 'p2', 'p3', 'missing'];
const metadata = { status: 'success', people, departments: [], identities: [], workGroups: [], natures: [], fields: [] };

async function inspect(page, table, copy, testInfo, name) {
  await expect(table).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(3);
  await expect(table.locator('tbody tr').first().locator('.readonly-person-position')).toHaveCount(2);
  await expect(table.locator('tbody tr').nth(1)).toContainText(copy.noPosition);
  await expect(table.locator('tbody tr').nth(2)).toContainText(copy.staleReferences);
  await table.scrollIntoViewIfNeeded();
  await page.locator('main').first().evaluate(async element => {
    await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
  });
  expect(await table.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return Array.from(element.querySelectorAll('th,td')).every(cell => {
      const box = cell.getBoundingClientRect();
      return box.left >= bounds.left - 1 && box.right <= bounds.right + 1 && cell.scrollWidth <= cell.clientWidth + 1;
    });
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await table.screenshot({ path: testInfo.outputPath(name + '.png'), animations: 'disabled' });
}

test('calendar selected people use complete multi-role rows and retain missing selections', async ({ page }, testInfo) => {
  await mockApi(page);
  const rule = { id: 'rule', version: 1, name: '人员表规则', enabled: true, audience: [{ type: 'people', personIds }], targets: [{ type: 'self' }], actions: ['assign'] };
  await page.route('**/api/getCalendarConfiguration', route => route.fulfill({ json: { ...metadata, permissions: { manage: true, rules: true }, timezoneOffset: 480 } }));
  await page.route('**/api/getCalendarRules', route => route.fulfill({ json: { ...metadata, canCreate: true, rules: [rule] } }));
  await page.route('**/api/getCalendar', route => route.fulfill({ json: { status: 'success', items: [] } }));
  await page.goto('/web/calendar?copyKind=calendar.rules&copyId=rule');
  const table = page.locator('.calendar-condition-card .readonly-person-table');
  await inspect(page, table, calendar, testInfo, 'calendar-selected-people');
  await expect(page.getByText(calendar.participantPeopleCount.replace('{count}', '4'), { exact: true })).toBeVisible();
  await expect(page.locator('.calendar-condition-card').first()).toContainText(calendar.staleReferences);
});

test('directory selected people keep condition groups separate and retain all roles', async ({ page }, testInfo) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'super_admin', permissions: { 'hr.directory.manage': true } } }));
  const rule = { id: 'rule', version: 1, name: '通讯录人员表规则', enabled: true, audience: [{ type: 'people', personIds }], targets: [{ type: 'people', personIds: ['p2'] }], fieldIds: [] };
  await page.route('**/api/getContactDirectoryConfiguration', route => route.fulfill({ json: { ...metadata, rules: [rule], canCreate: true } }));
  await page.goto('/web/admin?subApp=hr&copyKind=hr.directoryRules&copyId=rule');
  await page.getByRole('button', { name: directory.editAudience, exact: true }).click();
  await page.getByRole('button', { name: directory.editGroup, exact: true }).click();
  const firstGroup = page.locator('#directory-clause-audience-0');
  await inspect(page, firstGroup.locator('.readonly-person-table'), directory, testInfo, 'directory-selected-people');
  await expect(firstGroup).toContainText(directory.selected.replace('{count}', '4'));
  await page.getByRole('button', { name: directory.editTargets, exact: true }).click();
  await page.getByRole('button', { name: directory.editGroup, exact: true }).click();
  const secondGroup = page.locator('#directory-clause-targets-0 .readonly-person-table');
  await expect(secondGroup.locator('tbody tr')).toHaveCount(1);
  await expect(secondGroup).not.toContainText('负责人');
});
