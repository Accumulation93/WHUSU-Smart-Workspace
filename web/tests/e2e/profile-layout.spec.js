import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import home from '../../src/locales/zh-CN/shared/home.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';
const ui = home.text;

for (const mode of ['direct', 'audit']) {
  test('profile ' + mode + ' locks pending writes, confirms the actual result and allows a read-only retry', async ({ page }) => {
    await mockApi(page);
    let reads = 0, writes = 0, stored = {};
    let finish;
    const waiting = new Promise(resolve => { finish = resolve; });
    await page.route('**/api/getUserHrProfile', route => {
      if (++reads === 3) return route.abort();
      const audit = mode === 'audit';
      const status = writes ? (audit ? 'pending' : 'approved') : 'none';
      return route.fulfill({ json: {
        status: 'success', template: { editMode: mode, fields: [{ id: 'memo', type: 'text', label: 'Memo' }] },
        values: audit ? {} : stored, pendingValues: audit ? stored : {}, reviewStatus: status, auditStatus: status
      } });
    });
    await page.route('**/api/submitUserHrProfile', async route => {
      writes++;
      stored = route.request().postDataJSON().values;
      await waiting;
      return route.fulfill({ json: { status: 'success', mode, feedbackVersion: 1 } });
    });
    await page.goto('/web/hr/profile');
    const memo = page.getByLabel('Memo');
    const submit = page.locator('form.card button[type=submit]');
    await memo.fill('first');
    await submit.click();
    await expect.poll(() => writes).toBe(1);
    await expect(submit).toBeDisabled();
    await expect(memo).toBeDisabled();
    await submit.evaluate(button => button.form.requestSubmit());
    finish();
    await expect(page.locator('form.card .notice-line[role=status]')).toHaveText(mode === 'audit' ? ui.profileReviewPending : ui.profileReviewApproved);
    expect(writes).toBe(1);
    await expect(memo).toHaveValue('first');
    await expect(page.getByText(ui.saved, { exact: true })).toHaveCount(0);
    await memo.fill('second');
    await expect(page.locator('form.card .notice-line[role=status]')).toHaveCount(0);
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText(mode === 'audit' ? ui.profileSubmittedReadFailed : ui.profileSavedReadFailed);
    await expect(submit).toBeDisabled();
    await page.getByRole('button', { name: ui.reloadProfile }).click();
    await expect(memo).toBeEnabled();
    await expect(memo).toHaveValue('second');
    expect(writes).toBe(2);
  });
}

test('profile changes distinguish correctable input, obsolete form and unconfirmed write', async ({ page }) => {
  await mockApi(page);
  let writes = 0;
  await page.route('**/api/getUserHrProfile', route => route.fulfill({ json: {
    status: 'success', template: { editMode: 'direct', fields: [{ id: 'memo', type: 'text', label: 'Memo' }] }, values: {}
  } }));
  await page.route('**/api/submitUserHrProfile', route => {
    writes++;
    if (writes === 3) return route.abort();
    return route.fulfill({ status: writes === 1 ? 200 : 403, json: {
      status: writes === 1 ? 'invalid_params' : 'forbidden', code: writes === 1 ? 'self_profile_empty' : 'self_profile_form_changed'
    } });
  });
  await page.goto('/web/hr/profile');
  const submit = page.locator('form.card button[type=submit]');
  const memo = page.getByLabel('Memo');
  await submit.click();
  await expect(page.locator('form.card .notice-line[role=status]')).toHaveText(personnel.selfProfileEmpty);
  await memo.fill('draft');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(personnel.selfProfileFormChanged);
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: ui.reloadProfile }).click();
  await memo.fill('latest');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(feedback.writeResultUnknown);
  await expect(submit).toBeDisabled();
  await expect(memo).toHaveValue('latest');
  expect(writes).toBe(3);
});

test('profile follows native field grid and keeps the submitted values when reread fails', async ({ page }) => {
  await mockApi(page);
  let reads = 0;
  await page.route('**/api/getUserHrProfile', route => {
    reads++;
    return route.fulfill({ json: reads === 2 ? { status: 'unavailable', message: 'Profile reload failed' } : {
      status: 'success', profile: { name: 'Profile owner', studentId: 'TEST12345', department: 'Historical department', identity: 'Member' },
      template: { editMode: 'direct', modeText: 'Editable mode', fields: [{ id: 'email', label: 'Email', type: 'email' }] }, values: { email: 'saved@example.com' }
    } });
  });
  await page.route('**/api/submitUserHrProfile', route => route.fulfill({ json: { status: 'success' } }));
  await page.goto('/web/hr/profile');
  await expect(page.getByText('TEST12345', { exact: true })).toBeVisible();
  await expect(page.locator('form.card')).toHaveCount(1);
  const [first, second, third] = await page.locator('.profile-fields > .list-row').evaluateAll(cards => cards.map(card => {
    const rect = card.getBoundingClientRect();
    return { y: rect.y, width: rect.width };
  }));
  expect(Math.abs(first.y - second.y)).toBeLessThan(1);
  expect(third.y).toBeGreaterThan(first.y);
  expect(third.width).toBeGreaterThan(first.width + second.width);
  await page.getByLabel('Email').fill('draft@example.com');
  await page.getByRole('button', { name: ui.saveProfile, exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(feedback.readFailed);
  await expect(page.locator('form.card .notice-line[role=status]')).toHaveText(ui.profileSent);
  await expect(page.getByText('Profile reload failed')).toHaveCount(0);
  await expect(page.getByLabel('Email')).toHaveValue('draft@example.com');
  await expect(page.getByRole('button', { name: ui.saveProfile, exact: true })).toBeDisabled();
  await expect(page.getByText(ui.noExtraProfile, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: ui.reloadProfile, exact: true }).click();
  await expect(page.getByLabel('Email')).toHaveValue('saved@example.com');
});

test('members with no applicable supplemental fields still see their profile and directory', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/getUserHrProfile', route => route.fulfill({ json: {
    status: 'success',
    profile: { name: 'Profile owner', studentId: 'TEST12345', department: 'My department', identity: 'Member' },
    profileFieldsNotApplicable: true,
    template: { description: 'Supplement instructions', editMode: 'audit', fields: [] },
    auditStatus: 'pending',
    values: {}, pendingValues: {}
  } }));
  await page.goto('/web/hr/profile');
  await expect(page.getByText('TEST12345', { exact: true })).toBeVisible();
  await expect(page.getByText('Supplement instructions', { exact: true })).toHaveCount(0);
  await expect(page.getByText(ui.noExtraProfile, { exact: true })).toHaveCount(0);
  await expect(page.getByText(ui.profilePending, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: ui.submitReview, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: ui.saveProfile, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '通讯录', exact: true }).click();
  await expect(page.getByText('TEST12345', { exact: true })).toHaveCount(0);
});


test('long profile options wrap without losing required validation or the selected value', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({width:320,height:568});
  await mockApi(page);
  const value = 'AppliedInterdisciplinaryResearchGroup'.repeat(3);
  await page.route('**/api/getUserHrProfile',route=>route.fulfill({json:{
    status:'success',profile:{name:'Profile owner'},template:{editMode:'direct',description:value,
      fields:[{id:'group',type:'sequence',required:true,label:value,hint:value,options:[value]}]},values:{group:''}
  }}));
  await page.goto('/web/hr/profile');
  const select = page.getByRole('combobox',{name:value});
  await expect(select).toBeEnabled();
  expect(await select.evaluate(e=>e.validity.valueMissing)).toBe(true);
  await select.selectOption(value);
  await expect(page.locator('.wrapping-select-value')).toHaveText(value);
  expect(await select.evaluate(e=>e.validity.valid && e.value===e.parentElement.querySelector('.wrapping-select-value').textContent)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
