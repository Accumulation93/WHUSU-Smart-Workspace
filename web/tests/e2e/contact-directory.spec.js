import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/contactDirectory.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';

test('directory only renders granted values and navigates visible positions', async ({ page }, testInfo) => {
  await mockApi(page);
  let reads = 0, detailReads = 0;
  await page.route('**/api/getContactDirectory', route => {
    const body = route.request().postDataJSON();
    if (body.key) {
      detailReads++;
      return route.fulfill({ json: { status: 'success', contact: { key: 'a', name: 'Same name', departmentId: 'd1', departmentName: 'Department A', assignmentNature: 'staff', assignmentNatureName: 'Staff role', identityCategoryId: 'i1', identityCategoryName: 'Member', workGroupId: '', workGroupName: '', fields: [{ label: 'Phone', type: 'phone', value: '13800138000' }], relatedKeys: ['b'], relatedPositions: [{key:'b',departmentId:'d2',departmentName:'Department B',assignmentNature:'staff',assignmentNatureName:'Staff role',identityCategoryId:'i2',identityCategoryName:'Leader',workGroupName:''}] } } });
    }
    expect(body.summaryOnly).toBe(true);
    reads++;
    return route.fulfill({ json: { status: 'success', groups: [
      { key: 'g1', name: 'Department A', items: [{ key: 'a', name: 'Same name', departmentId: 'd1', departmentName: 'Department A', assignmentNature: 'staff', assignmentNatureName: 'Staff role', identityCategoryId: 'i1', identityCategoryName: 'Member', workGroupId: 'w1', workGroupName: 'Student outreach and event coordination', fields: [], relatedKeys: ['b'] }] },
      { key: 'g2', name: 'Department B', items: [{ key: 'b', name: 'Same name', departmentId: 'd2', departmentName: 'Department B', assignmentNature: 'staff', assignmentNatureName: 'Staff role', identityCategoryId: 'i2', identityCategoryName: 'Leader', workGroupId: '', workGroupName: '', fields: [], relatedKeys: ['a'] }] }
    ] } });
  });
  await page.goto('/web/hr/profile');
  await page.getByRole('button', { name: ui.title, exact: true }).click();
  await expect(page.locator('.directory-position')).toHaveCount(2);
  const memberCard = page.locator('#contact-a');
  await expect(memberCard.locator('.assignment-tags .chip-sky')).toHaveText('Member');
  await expect(memberCard.locator('.assignment-tags .chip-blue')).toHaveText('Department A');
  await expect(memberCard.locator('.assignment-tags .chip-green')).toHaveText('Student outreach and event coordination');
  await expect(memberCard.locator('.assignment-tags .chip-orange')).toHaveText('Staff role');
  await expect(page.locator('#contact-b .assignment-tags .chip-blue')).toHaveText('Department B');
  expect(await memberCard.evaluate(card => {
    const bounds = card.getBoundingClientRect();
    return Array.from(card.querySelectorAll('.chip, img')).every(child => {
      const box = child.getBoundingClientRect();
      return box.left >= bounds.left && box.right <= bounds.right && box.bottom <= bounds.bottom;
    });
  })).toBe(true);
  const searchIcon = page.locator('.directory-search-icon img');
  await expect(searchIcon).toBeVisible();
  await expect(searchIcon).toHaveAttribute('src', /search\.svg/);
  const searchGeometry = await page.locator('.directory-search').evaluate(element => {
    const input = element.querySelector('input'), icon = element.querySelector('img');
    const box = input.getBoundingClientRect(), iconBox = icon.getBoundingClientRect();
    return { centerDelta: Math.abs(box.y + box.height / 2 - iconBox.y - iconBox.height / 2), textGap: box.x + parseFloat(getComputedStyle(input).paddingLeft) - iconBox.right };
  });
  expect(searchGeometry.centerDelta).toBeLessThanOrEqual(1);
  expect(searchGeometry.textGap).toBeGreaterThanOrEqual(8);
  expect(detailReads).toBe(0);
  const filterBox = page.locator('.tag-filter');
  await expect(filterBox.locator('.tag-filter-row')).toHaveCount(4);
  const groupChoice = filterBox.getByRole('group', { name: ui.workGroup, exact: true }).locator('.work-group-label');
  await expect(groupChoice.locator('strong')).toHaveText('Student outreach and event coordination');
  await expect(groupChoice.locator('.chip-blue')).toHaveText('Department A');
  const department = filterBox.getByRole('group', { name: ui.department, exact: true });
  const identity = filterBox.getByRole('group', { name: ui.identity, exact: true });
  const departmentOption = department.getByRole('button', { name: 'Department A', exact: true });
  await expect(departmentOption).toBeVisible();
  const departmentLabel = filterBox.getByText(ui.department, { exact: true });
  expect((await departmentLabel.boundingBox()).x).toBeLessThan((await departmentOption.boundingBox()).x);
  await departmentOption.click();
  await expect(page.locator('.directory-position')).toHaveCount(1);
  const memberFilter = identity.getByRole('button', { name: 'Member', exact: true });
  await memberFilter.click();
  await department.getByRole('button', { name: picker.all, exact: true }).click();
  await expect(departmentOption).toHaveAttribute('aria-pressed', 'false');
  await expect(memberFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.directory-position')).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('directory-tag-filter.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: ui.clearTagFilters }).click();
  await expect(page.locator('.directory-position')).toHaveCount(2);
  await expect(page.getByRole('button', { name: ui.copyBasic })).toHaveCount(0);
  await expect(page.getByRole('link', { name: ui.call })).toHaveCount(0);
  await page.getByRole('searchbox').fill('Member');
  await expect(page.locator('.directory-position')).toHaveCount(1);
  await memberCard.press('Enter');
  const firstDetailChild = await page.locator('.directory-identity').first().evaluate(element => element.parentElement.firstElementChild.className);
  expect(firstDetailChild).toContain('directory-identity');
  await expect(page.getByRole('link', { name: ui.call })).toHaveAttribute('href', 'tel:13800138000');
  expect(detailReads).toBe(1);
  const phoneAction = page.getByRole('link', { name: ui.call });
  await expect(phoneAction).toHaveText('');
  await expect(phoneAction.locator('img')).toHaveAttribute('src', /phone\.svg/);
  const copyAction = page.getByRole('button', { name: ui.copyValue + ' Phone', exact: true });
  await expect(copyAction).toHaveText('');
  await expect(copyAction.locator('img')).toHaveAttribute('src', /copy\.svg/);
  for (const action of [phoneAction, copyAction]) {
    const box = await action.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
    expect(await action.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  }
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new Error('clipboard unavailable')) }));
  await copyAction.click();
  await expect(page.getByRole('status')).toHaveText(ui.copyFailed);
  await expect(phoneAction).toBeVisible();
  await expect(page.getByText('13800138000', { exact: true })).toBeVisible();
  const phoneField = page.locator('.directory-field-phone');
  await expect(phoneField.locator('.directory-field-label')).toHaveCSS('font-weight', '700');
  await expect(phoneField.locator('.directory-field-value')).toHaveCSS('font-weight', '400');
  expect(detailReads).toBe(1);
  await page.screenshot({path:testInfo.outputPath('contact-detail.png'),fullPage:true,animations:'disabled'});
  await expect(page.getByRole('button', { name: ui.copyContact, exact: true })).toHaveCount(1);
  await page.locator('summary').click();
  await page.getByRole('button', { name: 'Department B · Leader', exact: true }).click();
  await expect(page.locator('#contact-b')).toBeInViewport();
  await expect(page.locator('.directory-position')).toHaveCount(2);
  await page.getByRole('button', { name: ui.profile, exact: true }).click();
  await page.getByRole('button', { name: ui.title, exact: true }).click();
  await expect.poll(() => reads).toBe(2);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await expect(page.locator('.directory-position')).toHaveCount(2);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:testInfo.outputPath('directory.png'),fullPage:true,animations:'disabled'});
});

test('directory-only admin can configure without loading member records, copy and delete with confirmation', async ({ page }, testInfo) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  let memberReads = 0, writes = 0, saved, rules = [];
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } } }));
  await page.route('**/api/listHrGovernance', route => { memberReads++; return route.fulfill({ json: { status: 'forbidden' } }); });
  await page.route('**/api/getContactDirectoryConfiguration', route => route.fulfill({ json: { status: 'success', rules,
    people: [{ personId: 'person-a', name: 'Visible candidate', assignments: [{ id:'a',departmentId:'d',departmentName:'Department',identityCategoryId:'i',identityCategoryName:'Member',workGroupName:'' }] }],
    departments: [{id:'d',name:'Department'}], identities: [{id:'i',name:'Member'}], workGroups: [], fields: [{id:'phone',label:'Phone',type:'phone'}] } }));
  await page.route('**/api/saveContactDirectoryRule', route => {
    writes++; saved = route.request().postDataJSON();
    const row = {...saved,id:'r'+writes,version:1}; rules.push(row);
    return route.fulfill({json:{status:'success',rule:row}});
  });
  await page.route('**/api/batchContactDirectoryRules', route => { const body=route.request().postDataJSON(); rules=rules.filter(rule=>!body.rules.some(row=>row.id===rule.id)); return route.fulfill({json:{status:'success'}}); });
  await page.goto('/web/admin?subApp=hr');
  await page.getByRole('button', {name:ui.add,exact:true}).click();
  await page.getByPlaceholder(ui.namePlaceholder).fill('Contact policy');
  await page.getByRole('button', {name:ui.chooseAudience,exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button').filter({hasText:'Visible candidate'}).click();
  await dialog.getByRole('button',{name:'确认',exact:true}).click();
  await page.getByRole('button',{name:ui.editColumns,exact:true}).click();
  await page.getByLabel('Phone',{exact:true}).check();
  const actions = page.locator('.directory-form-actions');
  const cancelBounds = await actions.getByRole('button', { name: ui.cancel, exact: true }).boundingBox();
  const saveBounds = await actions.getByRole('button', { name: ui.save, exact: true }).boundingBox();
  expect(cancelBounds?.y).toBe(saveBounds?.y);
  expect(cancelBounds.x + cancelBounds.width).toBeLessThan(saveBounds.x);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:testInfo.outputPath('directory-editor.png'),fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:ui.save,exact:true}).click();
  await expect.poll(()=>writes).toBe(1);
  expect(saved.audience).toEqual([{type:'people',personIds:['person-a']}]); expect(saved.targets).toEqual([{type:'self'}]); expect(saved.fieldIds).toEqual(['phone']);
  await page.getByRole('button',{name:ui.copy,exact:true}).click(); expect(writes).toBe(1);
  await page.getByRole('button',{name:ui.save,exact:true}).click(); await expect.poll(()=>writes).toBe(2); expect(saved.id).toBe('');
  await page.getByRole('button',{name:ui.add,exact:true}).click();
  await page.getByLabel(ui.audience,{exact:true}).selectOption('scope');
  const filter = page.locator('.directory-filter').filter({has:page.locator('summary').filter({hasText:ui.department})}).first();
  await expect(filter).not.toHaveAttribute('open','');
  await filter.locator('summary').click();
  const option=filter.locator('.selection-option-card').first();
  const geometry=await option.evaluate(element=>{const style=getComputedStyle(element);return {border:parseFloat(style.borderTopWidth),radius:parseFloat(style.borderTopLeftRadius),height:element.getBoundingClientRect().height};});
  expect(geometry.border).toBeGreaterThan(0); expect(geometry.radius).toBeGreaterThan(0); expect(geometry.height).toBeGreaterThanOrEqual(40);
  await option.click(); await expect(option).toHaveClass(/personnel-option-selected/);
  await filter.locator('summary').click(); await expect(filter).not.toHaveAttribute('open','');
  await page.getByRole('button',{name:ui.cancel,exact:true}).click();
  await page.getByRole('button',{name:ui.manageSelection,exact:true}).click();
  await page.getByRole('button',{name:ui.selectAll,exact:true}).click();
  await page.getByRole('button',{name:ui.deleteSelected,exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('2');
  await page.getByRole('dialog').getByRole('button',{name:ui.cancel,exact:true}).click(); expect(rules.length).toBe(2);
  await page.getByRole('button',{name:ui.deleteSelected,exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:ui.remove,exact:true}).click();
  await expect(page.getByText(ui.noRules,{exact:true})).toBeVisible(); expect(memberReads).toBe(0);
  await page.getByRole('button',{name:ui.add,exact:true}).click();
  await page.getByRole('button',{name:ui.save,exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(ui.nameRequired);
  await page.getByPlaceholder(ui.namePlaceholder).fill('Department rule');
  await page.getByLabel(ui.audience,{exact:true}).selectOption('scope');
  await expect(page.getByRole('button',{name:ui.any,exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:ui.save,exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(ui.scopeConditionRequired(ui.audienceGroupTitle(1)));
  expect(writes).toBe(2);
  const department = page.locator('.directory-filter').filter({has:page.locator('summary').filter({hasText:ui.department})}).first();
  await department.locator('summary').click();
  await department.getByRole('checkbox',{name:'Department',exact:true}).check();
  await page.getByRole('button',{name:ui.save,exact:true}).click();
  await expect.poll(()=>writes).toBe(3);
  expect(saved.audience).toEqual([{type:'scope',natureIds:[],departmentIds:['d'],identityCategoryIds:[],workGroupIds:[]}]);
  await expect(page.getByText('Department rule',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:ui.edit,exact:true}).click();
  await expect(page.getByPlaceholder(ui.namePlaceholder)).toHaveValue('Department rule');
});

test('directory rules show only the granted actions and batch-select only deletable rules', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } } }));
  const rule = { version: 1, enabled: true, audience: [{ type: 'people', personIds: ['p'] }],
    targets: [{ type: 'self' }], fieldIds: [] };
  let rules = [
    { ...rule, id: 'view', name: 'Readable rule', canUpdate: false, canDelete: false },
    { ...rule, id: 'edit', name: 'Editable rule', canUpdate: true, canDelete: false },
    { ...rule, id: 'delete', name: 'Deletable rule', canUpdate: false, canDelete: true }
  ];
  const writes = [];
  await page.route('**/api/getContactDirectoryConfiguration', route => route.fulfill({ json: { status: 'success',
    canCreate: false, rules, people: [{ personId: 'p', name: 'Member', assignments: [] }],
    fields: [], departments: [], identities: [], workGroups: [] } }));
  await page.route('**/api/batchContactDirectoryRules', route => {
    const body = route.request().postDataJSON();
    writes.push(body);
    if (body.action === 'delete') rules = rules.filter(item => !body.rules.some(row => row.id === item.id));
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/admin?subApp=hr');
  const readable = page.locator('article').filter({ hasText: 'Readable rule' });
  const editable = page.locator('article').filter({ hasText: 'Editable rule' });
  await expect(readable.getByRole('button', { name: ui.expand, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: ui.add, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: ui.copy, exact: true })).toHaveCount(0);
  await expect(readable.getByRole('button', { name: ui.edit, exact: true })).toHaveCount(0);
  await expect(readable.getByRole('button', { name: ui.disable, exact: true })).toHaveCount(0);
  await editable.getByRole('button', { name: ui.disable, exact: true }).click();
  await expect.poll(() => writes[0]).toEqual({ action: 'disable', rules: [{ id: 'edit', version: 1 }] });
  await page.getByRole('button', { name: ui.manageSelection, exact: true }).click();
  await expect(page.locator('article').getByRole('checkbox')).toHaveCount(1);
  await page.getByRole('button', { name: ui.selectAll, exact: true }).click();
  await page.getByRole('button', { name: ui.deleteSelected, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Deletable rule', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Readable rule', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: ui.remove, exact: true }).click();
  await expect.poll(() => writes[1]).toEqual({ action: 'delete', rules: [{ id: 'delete', version: 1 }] });
  await expect(page.getByRole('button', { name: ui.manageSelection, exact: true })).toHaveCount(0);
});

test('contact detail shows pending feedback, retries, and discards a response after leaving', async ({page}) => {
  await mockApi(page);
  let pending, attempts=0;
  const contact={key:'person',name:'Contact',departmentName:'Department',identityCategoryName:'Member',fields:[],relatedKeys:[]};
  await page.route('**/api/getContactDirectory', async route=>{
    if (!route.request().postDataJSON().key) return route.fulfill({json:{status:'success',groups:[{key:'group',name:'Department',items:[contact]}]}});
    attempts++;
    if(attempts===1) return new Promise(resolve=>{pending=async()=>{await route.fulfill({json:{status:'success',contact:{...contact,fields:[{label:'Private',type:'text',value:'Late value'}]}}});resolve();};});
    return route.fulfill({json:attempts===2?{status:'directory_contactUnavailable',message:ui.contactUnavailable}:{status:'success',contact}});
  });
  await page.goto('/web/hr/profile'); await page.getByRole('button',{name:ui.title,exact:true}).click();
  await page.locator('#contact-person').click();
  await expect(page.getByText(ui.loadingDetail,{exact:true})).toBeVisible();
  await page.goto('/web/portal');
  await pending(); await expect(page.getByText('Late value',{exact:true})).toHaveCount(0);
  await page.goto('/web/hr/profile'); await page.getByRole('button',{name:ui.title,exact:true}).click();
  await page.locator('#contact-person').click();
  await expect(page.getByRole('alert')).toHaveText(ui.contactUnavailable);
  await page.getByRole('button',{name:ui.retry,exact:true}).click();
  await expect(page.getByRole('button',{name:ui.copyContact,exact:true})).toBeVisible();
  expect(attempts).toBe(3);
});

test('contact detail never restores related positions from an older directory response', async ({page}) => {
  await mockApi(page);
  await page.route('**/api/getContactDirectory', route => {
    const {key} = route.request().postDataJSON();
    const person = {key:'a',name:'Visible person',departmentName:'Department A',identityCategoryName:'Member',fields:[]};
    return route.fulfill({json:key
      ? {status:'success',contact:{...person,relatedKeys:[],relatedPositions:[]}}
      : {status:'success',groups:[{key:'group',name:'Department A',items:[{...person,relatedKeys:['b']},{key:'b',name:'Visible person',departmentName:'Department B',identityCategoryName:'Leader',fields:[],relatedKeys:['a']}]}]}});
  });
  await page.goto('/web/hr/profile');
  await page.getByRole('button',{name:ui.title,exact:true}).click();
  await page.locator('#contact-a').click();
  await expect(page.getByRole('button',{name:ui.copyContact,exact:true})).toBeVisible();
  await expect(page.locator('summary')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Department B · Leader',exact:true})).toHaveCount(0);
});

test('directory load failure offers retry and never retains previous contacts', async ({page}) => {
  await mockApi(page);
  let reads=0;
  await page.route('**/api/getContactDirectory', route=>route.fulfill({json:++reads===1
    ? {status:'directory_failure',message:ui.loadFailed}
    : {status:'success',groups:[]}}));
  await page.goto('/web/hr/profile');
  await page.getByRole('button',{name:ui.title,exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(feedback.readFailed);
  await expect(page.getByText(ui.loadFailed,{exact:true})).toHaveCount(0);
  await expect(page.locator('.directory-position')).toHaveCount(0);
  await page.getByRole('button',{name:ui.retry,exact:true}).click();
  await expect(page.getByText(ui.empty,{exact:true})).toBeVisible();
  expect(reads).toBe(2);
});
