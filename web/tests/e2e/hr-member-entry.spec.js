import { expect, test } from '@playwright/test';
import { mockApi, sessionPayload } from './fixtures.js';
import web from '../../src/locales/zh-CN/shared/web.js';
import admin from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import accountCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior.js';
import portal from '../../src/locales/zh-CN/shared/portal.js';
import authorization from '../../src/locales/zh-CN/shared/authorization.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';

const url = '/web/admin?subApp=hr&tab=hrInfo';
const entry = row => row.getByRole('button', { name: web.admin.memberDetailTitle, exact: true });
const dialog = page => page.getByRole('dialog', { name: web.admin.memberDetailTitle, exact: true });
const save = page => dialog(page).getByRole('button', { name: admin.copy_71db23a36b, exact: true });

async function setup(page, capabilities, rows, accounts = [], start = url) {
  await mockApi(page);
  const requests = [];
  const stub = (name, respond) => page.route('**/api/' + name, route => {
    const body = route.request().postDataJSON();
    requests.push({ name, body });
    return route.fulfill({ json: { status: 'success', ...respond(body) } });
  });
  await stub('getCurrentAuthorizationAccess', () => ({
    mode: 'enforced', revision: 1, organizationId: 'org-1', contextId: 'ctx-assignment',
    role: 'user', capabilities, grantedCapabilities: capabilities
  }));
  await stub('resolvePersonLinks', () => ({ links: [] }));
  await stub('listHrProfileAdminData', () => ({ rows }));
  await stub('listHrGovernance', () => ({ rows: accounts }));
  await stub('listPersonIdentities', () => ({ organizations: [] }));
  const values = new Map();
  await stub('getHrPersonDetail', ({ hrId }) => ({
    profile: rows.find(row => (row.hrId || row.id) === hrId),
    template: { id: 'form', fields: [{ id: 'visible', label: 'Visible', type: 'text' }, { id: 'note', label: 'Note', type: 'text' }] },
    values: { visible: 'Record ' + hrId, note: values.get(hrId) || 'Original' },
    writableFieldIds: capabilities.includes('hr.people.update') ? ['note'] : []
  }));
  await stub('saveHrPersonFull', ({ hrId, profileValues }) => {
    values.set(hrId, profileValues.note);
    return {};
  });
  await stub('admin/auth/security', () => ({ accountExists: true, passphraseSet: true, accountOperations: { read: true } }));
  if (start === '/web/portal' || start.startsWith('/web/hr/profile')) {
    await stub('auth/contexts', () => ({ ...sessionPayload(), identityModel: 'unified' }));
    await stub('getUserHrProfile', () => ({ profile: { name: 'Operator' } }));
  }
  await page.goto(start);
  return name => requests.filter(item => item.name === name).map(item => item.body);
}

test('an ordinary reviewer reaches a member from the personnel management tab without a directory link', async ({ page }) => {
  const calls = await setup(page, ['hr.profileReview.read'], [
    { id: 'one', name: 'Morgan' }, { id: 'target', name: 'Taylor' }
  ], [], '/web/portal');
  await page.getByRole('button', { name: portal.cards.hr, exact: true }).click();
  const management = page.getByRole('tab', { name: authorization.businessManagement, exact: true });
  await management.click();
  const original = page.url();
  const search = page.locator('input[type="search"]');
  await search.fill('Taylor');
  const rows = page.locator('.list-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.getByRole('link')).toHaveCount(0);
  await entry(rows).click();
  await expect(dialog(page)).toContainText('Record target');
  await expect(save(page)).toHaveCount(0);
  expect(page.url()).toBe(original);
  await dialog(page).getByRole('button', { name: picker.close, exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(management).toHaveAttribute('aria-selected', 'true');
  await expect(search).toHaveValue('Taylor');
  await expect(rows).toHaveCount(1);
  expect(page.url()).toBe(original);
  expect(calls('listHrProfileAdminData')).toHaveLength(1);
  expect(calls('getHrPersonDetail')).toEqual([{ hrId: 'target' }]);
  expect(calls('listHrGovernance')).toEqual([]);
});

test('profile readers open the selected namesake without a contact link or account access', async ({ page }, info) => {
  const calls = await setup(page, ['hr.people.read'], [
    { id: 'first', name: 'Morgan' }, { id: 'second', name: 'Morgan' }, { name: 'Missing ID' }
  ]);
  const rows = page.locator('.list-row');
  await expect(rows).toHaveCount(3);
  await expect(entry(rows.last())).toHaveCount(0);
  await page.locator('input[type="search"]').fill('Morgan');
  await expect(rows).toHaveCount(2);
  await expect(rows.getByRole('link')).toHaveCount(0);
  await expect(entry(rows)).toHaveCount(2);
  await expect(rows.locator('.chip, .row.row-wrap')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('read-list.png'), animations: 'disabled' });
  await entry(rows.last()).click();
  await expect(dialog(page)).toContainText('Record second');
  await expect(dialog(page)).not.toContainText('Record first');
  await expect(dialog(page)).not.toContainText(accountCopy.accountStateUnknown);
  await expect(dialog(page).locator('input, select, textarea, .card-actions')).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('read-detail.png'), animations: 'disabled' });
  expect(calls('getHrPersonDetail')).toEqual([{ hrId: 'second' }]);
  expect(calls('listHrGovernance')).toEqual([]);
  expect(calls('admin/auth/security')).toEqual([]);
});

test('profile editors save only allowed fields and reread them without account actions', async ({ page }, info) => {
  const calls = await setup(page, ['hr.people.read', 'hr.people.update'], [
    { id: 'other', hrId: 'member', personId: 'person', name: 'Taylor' }
  ]);
  await entry(page.locator('.list-row')).click();
  await expect(dialog(page)).toContainText('Record member');
  await expect(dialog(page).locator('input')).toHaveCount(1);
  const input = dialog(page).getByRole('textbox', { name: 'Note' });
  await input.fill('Edited');
  await save(page).click();
  await expect.poll(() => calls('getHrPersonDetail')).toEqual([{ hrId: 'member' }, { hrId: 'member' }]);
  await expect(input).toHaveValue('Edited');
  await expect(save(page)).toBeEnabled();
  expect(calls('saveHrPersonFull')).toEqual([{ hrId: 'member', profileValues: { note: 'Edited' } }]);
  await expect(dialog(page).locator('.card-actions, input[type="password"]')).toHaveCount(0);
  expect(calls('listHrGovernance')).toEqual([]);
  expect(calls('admin/auth/security')).toEqual([]);
  await page.screenshot({ path: info.outputPath('after-save.png'), animations: 'disabled' });
});

const account = { hrId: 'member', personId: 'person', name: 'Alex', accountId: 'account', accountOperations: { read: true }, auth: { status: 'verified' } };
const embedded = '/web/hr/profile?area=management';

test('account directory network failure allows one explicit in-place retry without a write warning', async ({ page }) => {
  const calls = await setup(page, ['auth.accounts.read'], [], [account], '/web/portal');
  let attempts = 0;
  await page.route('**/api/listHrGovernance', route => ++attempts === 1 ? route.abort('internetdisconnected') : route.fallback());
  await page.getByRole('button', { name: portal.cards.hr, exact: true }).click();
  await page.getByRole('tab', { name: authorization.businessManagement, exact: true }).click();
  const path = page.url();
  await expect(page.getByText(feedback.readFailed, { exact: true })).toBeVisible();
  await expect(page.getByText(feedback.writeResultUnknown, { exact: true })).toHaveCount(0);
  await expect(page.getByText(web.admin.memberEmpty, { exact: true })).toHaveCount(0);
  expect(attempts).toBe(1);
  await page.getByRole('button', { name: personnel.dictionaryRetry, exact: true }).click();
  await expect(page.locator('.list-row')).toContainText(account.name);
  await expect(page.getByText(feedback.readFailed, { exact: true })).toHaveCount(0);
  expect(page.url()).toBe(path);
  expect(attempts).toBe(2);
  expect(calls('listHrProfileAdminData')).toEqual([]);
});

test('account labels agree in the directory and member dialog when an identifier is empty, present or unavailable', async ({ page }, info) => {
  const cases = [
    ['Empty', { accountId: '' }, 'pending_verification', accountCopy.accountNotCreated],
    ['Existing', { accountId: 'active' }, 'pending_verification', accountCopy.accountPendingVerification],
    ['Missing', {}, 'pending_verification', accountCopy.accountStateUnknown],
    ['Null', { accountId: null }, 'pending_verification', accountCopy.accountStateUnknown],
    ['Unavailable', { accountId: '' }, 'unavailable', accountCopy.accountStateUnknown],
    ['Verified', { accountId: 'verified' }, 'verified', accountCopy.copy_8e4abe3d58],
    ['Frozen', { accountId: 'frozen' }, 'frozen', accountCopy.copy_f6eb285e87],
    ['Recovery', { accountId: 'recover' }, 'recovery_required', accountCopy.copy_16399ef078]
  ];
  const rows = cases.map(([name, identifier, status]) => ({
    name, hrId: name, personId: 'p-' + name, accountOperations: { read: false }, ...identifier, auth: { status }
  }));
  const calls = await setup(page, ['auth.identity.read'], [], rows);
  await expect(page.locator('.list-row')).toHaveCount(rows.length);
  for (const [name, , , expected] of cases) {
    const row = page.locator('.list-row').filter({ hasText: name });
    await expect(row.locator('.chip')).toHaveText(expected);
    if (name === 'Empty') await page.screenshot({ path: info.outputPath('states-list.png'), animations: 'disabled' });
    await entry(row).click();
    await expect(dialog(page).getByText(expected, { exact: true })).toBeVisible();
    if (name === 'Empty') await page.screenshot({ path: info.outputPath('states-detail.png'), animations: 'disabled' });
    await dialog(page).getByRole('button', { name: picker.close, exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
  }
  expect(calls('listHrGovernance')).toHaveLength(1);
  expect(calls('admin/auth/security')).toEqual([]);
});

test('only authorized account states appear alongside each profile, including unknown results', async ({ page }) => {
  const calls = await setup(page, ['hr.people.read', 'auth.accounts.read'], [
    { id: 'member', name: 'Alex' }, { id: 'limited', name: 'Taylor', studentId: 'S0123' },
    { id: 'unknown', name: 'Robin' }, { id: 'missing', name: 'Morgan' }
  ], [
    account,
    { hrId: 'limited', accountOperations: { read: false }, canVerifyIdentity: false, canGlobalAccountManage: false, canRecoverAccount: false },
    { hrId: 'unknown', personId: 'p2', accountOperations: { read: true } }
  ]);
  const rows = page.locator('.list-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0).locator('.chip')).toHaveText(accountCopy.copy_8e4abe3d58);
  await expect(rows.nth(1).locator('.chip')).toHaveCount(0);
  await expect(rows.nth(1)).toContainText('S0123');
  await expect(rows.nth(2).locator('.chip')).toHaveText(accountCopy.accountStateUnknown);
  await expect(rows.nth(3).locator('.chip')).toHaveText(accountCopy.accountStateUnknown);
  await entry(rows.nth(1)).click();
  await expect(dialog(page)).toContainText('Record limited');
  await expect(dialog(page)).not.toContainText(accountCopy.accountStateUnknown);
  expect(calls('admin/auth/security')).toEqual([]);
});

async function resume(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(dialog(page)).toHaveCount(0);
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
}

for (const profiles of [false, true]) {
  test('embedded account dialog preserves the directory and query, profiles=' + profiles, async ({ page }) => {
    const permissions = profiles ? ['auth.accounts.read', 'hr.people.read'] : ['auth.accounts.read'];
    const rows = [account, { ...account, hrId: 'other', personId: 'other-person', name: 'Taylor' }];
    const calls = await setup(page, permissions, rows.map(row => ({ id: row.hrId, name: row.name })), rows, embedded);
    const search = page.locator('input[type="search"]');
    await search.fill('Alex');
    const result = page.locator('.list-row');
    await expect(result).toHaveCount(1);
    await entry(result).click();
    await expect(dialog(page)).toContainText(admin.copy_563acb4455);
    if (profiles) await expect(dialog(page)).toContainText('Record member');
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(embedded);
    await dialog(page).getByRole('button', { name: picker.close, exact: true }).click();
    await expect(search).toHaveValue('Alex');
    await expect(result).toHaveCount(1);
    expect(calls('listHrGovernance')).toHaveLength(1);
    expect(calls('listHrProfileAdminData')).toHaveLength(profiles ? 1 : 0);
    expect(calls('getHrPersonDetail')).toHaveLength(profiles ? 1 : 0);
    expect(calls('admin/auth/security')).toHaveLength(1);
  });
}

test('embedded draft waits for the refreshed directory and is discarded when the member leaves scope', async ({ page }) => {
  const rows = [{ id: 'target', name: 'Taylor' }];
  const calls = await setup(page, ['hr.people.read', 'hr.people.update'], rows, [], embedded);
  const search = page.locator('input[type="search"]');
  await search.fill('Taylor');
  await entry(page.locator('.list-row')).click();
  const input = dialog(page).getByRole('textbox', { name: 'Note' });
  await input.fill('Draft');
  const before = calls('getCurrentAuthorizationAccess').length;
  await resume(page);
  await expect(input).toHaveValue('Draft');
  expect(calls('getCurrentAuthorizationAccess').length).toBeGreaterThan(before);
  expect(calls('listHrProfileAdminData')).toHaveLength(2);
  expect(calls('getHrPersonDetail')).toHaveLength(2);
  const member = rows.pop();
  await resume(page);
  await expect(search).toHaveValue('Taylor');
  await expect.poll(() => calls('listHrProfileAdminData').length).toBe(3);
  await expect(dialog(page)).toHaveCount(0);
  rows.push(member);
  await resume(page);
  const open = entry(page.locator('.list-row'));
  await expect(open).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(calls('getHrPersonDetail')).toHaveLength(2);
  await open.click();
  await expect(input).toHaveValue('Original');
});

test('embedded account access is not restored without the selected person identifier', async ({ page }) => {
  const rows = [{ ...account }];
  const calls = await setup(page, ['auth.accounts.read'], [], rows, embedded);
  await entry(page.locator('.list-row')).click();
  await expect(dialog(page)).toContainText(admin.copy_563acb4455);
  delete rows[0].personId;
  await resume(page);
  await expect(page.locator('.list-row')).toHaveCount(1);
  await expect(dialog(page)).toHaveCount(0);
  expect(calls('admin/auth/security')).toHaveLength(1);
  expect(calls('listHrGovernance')).toHaveLength(2);
});

test('account-only entries require both identifiers and never load profile fields', async ({ page }) => {
  const calls = await setup(page, ['auth.accounts.read'], [], [
    account, { id: 'no-person', name: 'Missing person' }, { personId: 'no-member', name: 'Missing member' }
  ]);
  const rows = page.locator('.list-row');
  await expect(rows).toHaveCount(3);
  await expect(entry(rows)).toHaveCount(1);
  await entry(rows.first()).click();
  await expect(dialog(page)).toContainText(admin.copy_563acb4455);
  await expect(dialog(page).locator('form, .card-actions, input')).toHaveCount(0);
  expect(calls('getHrPersonDetail')).toEqual([]);
  expect(calls('listHrProfileAdminData')).toEqual([]);
  expect(calls('admin/auth/security')).toEqual([{ personId: 'person' }]);
});

test('combined access exposes one entry per member and scopes account actions to the matched row', async ({ page }) => {
  const calls = await setup(page, ['hr.people.read', 'auth.accounts.read', 'auth.accounts.freeze'], [
    { id: 'member', name: 'Alex' }, { id: 'other', name: 'Taylor' }
  ], [account]);
  const rows = page.locator('.list-row');
  await expect(entry(rows.first())).toHaveCount(1);
  await expect(entry(rows.last())).toHaveCount(1);
  await entry(rows.last()).click();
  await expect(dialog(page)).toContainText('Record other');
  await expect(dialog(page)).not.toContainText(admin.copy_563acb4455);
  expect(calls('admin/auth/security')).toEqual([]);
  await dialog(page).getByRole('button', { name: picker.close, exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await entry(rows.first()).click();
  await expect(dialog(page)).toContainText('Record member');
  await expect(dialog(page)).toContainText(admin.copy_563acb4455);
  await expect(dialog(page).getByRole('button', { name: admin.copy_eb1ebe5d11, exact: true })).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  expect(calls('admin/auth/security')).toEqual([{ personId: 'person' }]);
});
