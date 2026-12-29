import { expect, test } from '@playwright/test';
import { expectCompactAction } from './actionSurface.js';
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
  const labels = await filterBox.locator('.tag-filter-label').evaluateAll(nodes => nodes.map(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getClientRects().length;
  }));
  expect(labels).toEqual([1, 1, 1, 1]);
  const groupChoice = filterBox.getByRole('group', { name: ui.workGroup, exact: true }).locator('.work-group-label');
  await expect(groupChoice.locator('strong')).toHaveText('Student outreach and event coordination');
  await expect(groupChoice.locator('.chip-blue')).toHaveText('Department A');
  const edge = await groupChoice.evaluate(label => {
    const rail = label.closest('.tag-options');
    rail.scrollLeft = rail.scrollWidth;
    const bounds = rail.getBoundingClientRect();
    const group = label.closest('button').getBoundingClientRect();
    return { start: group.left - bounds.left, end: bounds.right - group.right, width: group.width, available: bounds.width };
  });
  expect(edge.start).toBeGreaterThanOrEqual(-1);
  expect(edge.end).toBeGreaterThanOrEqual(-1);
  await groupChoice.click();
  await expect(groupChoice.locator('.chip-blue')).toHaveCSS('color', 'rgb(255, 255, 255)');
  const otherDepartment = filterBox.getByRole('button', {name:'Department B',exact:true});
  await otherDepartment.click();
  await expect(groupChoice).toHaveCount(0);
  await expect(page.locator('.directory-position')).toHaveCount(1);
  await otherDepartment.click();
  await expect(groupChoice.locator('..')).toHaveAttribute('aria-pressed','false');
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
    expect(await action.locator('img').evaluate(async image => {
      await image.decode();
      return image.complete && image.naturalWidth > 0;
    })).toBe(true);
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
    people: [{ personId: 'person-a', name: 'Visible candidate', assignments: [
      { id:'a',departmentId:'d',departmentName:'Department',identityCategoryId:'i',identityCategoryName:'Member',workGroupName:'Music' },
      { id:'b',departmentId:'e',departmentName:'Office',identityCategoryId:'j',identityCategoryName:'Lead',workGroupName:'Dance' }
    ] }],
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
  const departmentFilter = dialog.getByLabel(picker.department, { exact: true });
  const groupFilter = dialog.getByLabel(picker.workGroup, { exact: true });
  const search = dialog.getByRole('textbox');
  const rows = dialog.locator('.personnel-option');
  await departmentFilter.selectOption('Department');
  await groupFilter.selectOption({ label:'Music' });
  await expect(groupFilter.locator('option')).toHaveCount(2);
  await search.fill('Dance');
  await expect(rows).toHaveCount(0);
  await search.fill('Visible');
  await expect(rows).toHaveCount(1);
  await departmentFilter.selectOption('Office');
  await expect(groupFilter).toHaveValue('');
  await search.fill('Dance');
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
  await expectCompactAction(page.getByRole('button',{name:ui.edit,exact:true}));
  await expectCompactAction(page.getByRole('button',{name:ui.copy,exact:true}));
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
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button',{name:ui.save,exact:true}).click();
  await expect.poll(()=>writes).toBe(3);
  expect(saved.audience).toEqual([{type:'scope',natureIds:[],departmentIds:['d'],identityCategoryIds:[],workGroupIds:[]}]);
  await expect(page.getByText('Department rule',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:ui.edit,exact:true}).click();
  await expect(page.getByPlaceholder(ui.namePlaceholder)).toHaveValue('Department rule');
});

test('directory editor keeps validation below the header and returns to the right rule', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  const people = Array.from({ length: 41 }, (_, i) => ({ personId: 'p' + i, name: 'Member ' + i, assignments: [] }));
  const rules = Array.from({ length: 12 }, (_, i) => ({
    id: 'r' + i, version: 1, name: 'Rule ' + i, enabled: true, fieldIds: [],
    audience: [{ type: 'people', personIds: ['p' + i] }], targets: [{ type: 'self' }]
  }));
  const writes = [];
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } } }));
  await page.route('**/api/getContactDirectoryConfiguration', route => route.fulfill({ json: {
    status: 'success', rules, people, fields: [], departments: [], identities: [], workGroups: []
  } }));
  await page.route('**/api/saveContactDirectoryRule', route => {
    const body = route.request().postDataJSON();
    writes.push(body);
    const rule = { ...body, id: body.id || 'new', version: body.version + 1 };
    if (body.id) rules.splice(rules.findIndex(row => row.id === body.id), 1, rule);
    else rules.push(rule);
    return route.fulfill({ json: { status: 'success', rule } });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const visibleBelowBar = async element => {
    await expect(element).toBeInViewport({ ratio: 1 });
    const header = await page.locator('.shell-bar').boundingBox();
    expect((await element.boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height);
  };
  await page.goto('/web/admin?subApp=hr');
  const edit = button(ui.edit).last();
  await edit.scrollIntoViewIfNeeded();
  const position = await page.evaluate(() => scrollY);
  expect(position).toBeGreaterThan(500);
  await edit.click();
  const label = page.locator('#directory-rule-name .field-label');
  await visibleBelowBar(label);
  await button(ui.cancel).click();
  await expect.poll(async () => Math.abs(await page.evaluate(() => scrollY) - position)).toBeLessThan(2);
  await button(ui.add).click();
  await visibleBelowBar(label);
  const notice = page.getByRole('alert');
  await button(ui.save).click();
  await expect(notice).toHaveText(ui.nameRequired);
  await visibleBelowBar(label);
  const name = page.getByPlaceholder(ui.namePlaceholder);
  await name.fill('a'.repeat(81));
  await expect(notice).toHaveText(ui.nameTooLong);
  await name.fill('New rule');
  await expect(notice).toHaveCount(0);
  await button(ui.save).click();
  await expect(notice).toHaveText(ui.audiencePeopleRequired);
  await visibleBelowBar(page.locator('#directory-clause-audience-0 h4'));
  expect(writes).toHaveLength(0);
  await button(ui.chooseAudience).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('.personnel-option').filter({ hasText: 'Member 40' }).click();
  await dialog.getByRole('button', { name: picker.confirm, exact: true }).click();
  await expect(notice).toHaveCount(0);
  await button(ui.editColumns).click();
  await expect(notice).toHaveCount(0);
  await button(ui.save).click();
  await visibleBelowBar(page.getByText('New rule', { exact: true }));
  expect(writes).toHaveLength(1);
  expect(writes[0].audience).toEqual([{ type: 'people', personIds: ['p40'] }]);
  await button(ui.edit).nth(9).click();
  await name.fill('Edited rule');
  await button(ui.save).click();
  await visibleBelowBar(page.getByText('Edited rule', { exact: true }));
  expect(writes).toHaveLength(2);
  expect(writes[1].id).toBe('r9');
});

test('long assignment natures wrap without stretching short choices in the directory editor', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } } }));
  const names = ['Staff', 'VisitingSummerEventCoordinationAndImplementationWorkingGroup', 'CommunityServiceAndEventsWorkingGroup'];
  await page.route('**/api/getContactDirectoryConfiguration', route => route.fulfill({ json: {
    status: 'success', fields: [], rules: [], natures: names.map((name, i) => ({ id: 'role' + i, name }))
  } }));
  await page.goto('/web/admin?subApp=hr');
  await page.getByRole('button', { name: ui.add, exact: true }).click();
  await page.getByLabel(ui.audience, { exact: true }).selectOption('scope');
  const choices = page.locator('.directory-options').filter({ hasText: names[1] });
  await expect(choices.locator('label')).toHaveText(names);
  expect(await choices.evaluate(node => {
    const container = node.getBoundingClientRect();
    const short = node.querySelector('label');
    return short.offsetHeight <= parseFloat(getComputedStyle(node).getPropertyValue('--ui-control-height')) + 6 &&
      Math.abs(node.lastElementChild.getBoundingClientRect().right - container.right) < 1 &&
      [...node.children].every(option => option.scrollWidth <= option.clientWidth + 1);
  })).toBe(true);
  await choices.getByRole('checkbox', { name: names[1] }).check();
  await expect(choices.getByRole('button', { name: ui.any })).toHaveAttribute('aria-pressed', 'false');
});

test('directory clears exited selections and only refreshes after rejected or uncertain deletion', async ({ page }) => {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  await page.route('**/api/getMyAdminPermissions', route => route.fulfill({ json: { status: 'success', organizationId: 'org-1', adminLevel: 'admin', permissions: { 'hr.directory.manage': true } } }));
  const rules = Array.from({length: 15}, (_, index) => ({ id: 'r' + index, version: 1, name: 'Rule ' + index,
    enabled: true, canDelete: true, audience: [{ type: 'people', personIds: ['p'] }], targets: [{ type: 'self' }], fieldIds: [] }));
  let reads = 0;
  const writes = [];
  await page.route('**/api/getContactDirectoryConfiguration', route => {
    reads++;
    return route.fulfill({ json: { status: 'success', canCreate: false, rules, people: [{ personId: 'p', name: 'Member', assignments: [] }],
      fields: [], departments: [], identities: [], workGroups: [] } });
  });
  await page.route('**/api/batchContactDirectoryRules', route => {
    writes.push(route.request().postDataJSON());
    return writes.length === 1 ? route.fulfill({ json: { status: 'forbidden' } }) : route.fulfill({ status: 502, body: 'unavailable' });
  });
  await page.goto('/web/admin?subApp=hr');
  const dialog = page.getByRole('dialog');
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  await button(ui.manageSelection).click();
  await button(ui.selectAll).click();
  await button(ui.finishSelection).click();
  await button(ui.manageSelection).click();
  await expect(page.locator('article input:checked')).toHaveCount(0);
  await expect(button(ui.deleteSelected)).toBeDisabled();
  for (const [index, message] of [feedback.forbidden, feedback.writeResultUnknown].entries()) {
    if (index) await button(ui.manageSelection).click();
    await button(ui.selectAll).click();
    await button(ui.deleteSelected).click();
    await dialog.locator('.dialog-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
    await button(ui.remove, dialog).click();
    await expect(dialog.getByRole('alert')).toHaveText(message);
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(button(ui.remove, dialog)).toHaveCount(0);
    if (index) {
      await page.keyboard.press('Escape');
      await expect(button(ui.manageSelection)).toBeDisabled();
    }
    await button(feedback.refreshAction).click();
    await expect(button(ui.manageSelection)).toBeEnabled();
    expect(reads).toBe(index + 2);
    expect(writes).toHaveLength(index + 1);
    expect(writes[index].action).toBe('delete');
    expect(writes[index].rules).toHaveLength(rules.length);
  }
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
    return route.fulfill({json:attempts===2?{status:'error'}:{status:'success',contact}});
  });
  await page.goto('/web/hr/profile'); await page.getByRole('button',{name:ui.title,exact:true}).click();
  await page.locator('#contact-person').click();
  await expect(page.getByText(ui.loadingDetail,{exact:true})).toBeVisible();
  await page.goto('/web/portal');
  await pending(); await expect(page.getByText('Late value',{exact:true})).toHaveCount(0);
  await page.goto('/web/hr/profile'); await page.getByRole('button',{name:ui.title,exact:true}).click();
  await page.locator('#contact-person').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button',{name:ui.retry,exact:true}).click();
  await expect(page.getByRole('button',{name:ui.copyContact,exact:true})).toBeVisible();
  expect(attempts).toBe(3);
});

test('return restores search, selection and position, and an unavailable contact refreshes the directory', async ({page}) => {
  await mockApi(page);
  const items = Array.from({length:34}, (_, index) => ({
    key:'member' + index, name:'Member ' + index, departmentName:'Department', departmentId:'d1',
    identityCategoryName:index ? 'Ordinary' : 'Lead', identityCategoryId:index ? 'i1' : 'i2', fields:[]
  }));
  let reads = 0, detailReads = 0;
  await page.route('**/api/getContactDirectory', route => {
    const {key} = route.request().postDataJSON();
    if (!key) {
      reads++;
      return route.fulfill({json:{status:'success',groups:[{key:'group',name:'Department',items:reads === 1 ? items : items.slice(0,-1)}]}});
    }
    detailReads++;
    return route.fulfill({json:detailReads === 1 ? {status:'success',contact:items.at(-1)} : {status:'directory_contactUnavailable',message:ui.contactUnavailable}});
  });
  await page.goto('/web/hr/profile?tab=directory');
  const search = page.getByRole('searchbox');
  const filter = page.locator('.tag-options button').filter({hasText:'Ordinary'});
  await search.fill('Member');
  await filter.click();
  const row = page.locator('#contact-member33');
  await row.scrollIntoViewIfNeeded();
  const top = await page.evaluate(() => scrollY);
  expect(top).toBeGreaterThan(0);
  await row.click();
  await expect(page.getByRole('button',{name:ui.copyContact,exact:true})).toBeVisible();
  const back = page.getByRole('button',{name:ui.returnToDirectory,exact:true});
  await back.click();
  await expect(search).toHaveValue('Member');
  await expect(filter).toHaveAttribute('aria-pressed','true');
  await expect(row).toBeInViewport();
  await expect(row).toBeFocused();
  expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThan(2);
  expect(reads).toBe(1);
  await row.click();
  await expect(page.getByRole('alert')).toHaveText(ui.contactUnavailable);
  await expect(page.getByText('Member 33',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:ui.retry,exact:true})).toHaveCount(0);
  await back.click();
  await expect(search).toHaveValue('Member');
  await expect(filter).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.directory-position')).toHaveCount(32);
  await expect(row).toHaveCount(0);
  expect(reads).toBe(2);
  expect(detailReads).toBe(2);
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

test('other positions distinguish matching group names and reveal the selected person through filters', async ({ page }, testInfo) => {
  await mockApi(page);
  const roles = ['A', 'B', 'C'].map(id => ({
    key: id, name: 'Visible person', hasAssignment: true, assignmentNature: 'staff', assignmentNatureName: 'Staff',
    departmentId: id, departmentName: 'Office ' + id, identityCategoryName: 'Lead', identityCategoryId: 'lead',
    workGroupId: 'group-' + id, workGroupName: 'Planning', fields: []
  }));
  const fields = Array.from({ length: 24 }, (_, index) => ({ label: 'Field ' + index, value: 'Value ' + index }));
  await page.route('**/api/getContactDirectory', route => {
    const key = route.request().postDataJSON().key;
    return route.fulfill({ json: key ? { status: 'success', contact: { ...roles[0], fields, relatedPositions: roles.slice(1) } }
      : { status: 'success', groups: roles.map(item => ({ key: 'g-' + item.key, name: item.departmentName, items: [item] })) } });
  });
  await page.goto('/web/hr/profile');
  await page.getByRole('button', { name: ui.title, exact: true }).click();
  const options = page.locator('.tag-filter');
  const staff = options.getByRole('button', { name: 'Staff', exact: true });
  await staff.click();
  await options.getByRole('button', { name: 'Office A', exact: true }).click();
  await options.locator('.work-group-label').click();
  await expect(page.locator('.directory-position')).toHaveCount(1);
  await page.locator('#contact-A').click();
  await expect(page.locator('.directory-identity .chip-green')).toHaveText('Planning');
  await expect(page.locator('.directory-field-value').last()).toHaveText('Value 23');
  await page.getByText(ui.otherPositions, { exact: true }).click();
  const links = page.locator('details button');
  await expect(links.locator('.chip-blue')).toHaveText(['Office B', 'Office C']);
  await expect(links.locator('.chip-green')).toHaveText(['Planning', 'Planning']);
  expect(await links.evaluateAll(nodes => nodes[1].getBoundingClientRect().top > nodes[0].getBoundingClientRect().bottom)).toBe(true);
  await links.last().scrollIntoViewIfNeeded();
  await expect(links.last()).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: testInfo.outputPath('related-positions.png'), animations: 'disabled' });
  await links.last().click();
  await expect(page.locator('#contact-C')).toBeInViewport();
  await expect(staff).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#contact-C .chip-blue')).toHaveText('Office C');
});

test('a failed related position reached from a direct link retries that exact contact', async ({page}) => {
  await mockApi(page);
  const first = 'a'.repeat(96), second = 'b'.repeat(96), reads = [];
  await page.route('**/api/getContactDirectory', route => {
    const key = route.request().postDataJSON().key;
    reads.push(key);
    if (reads.length === 2) return route.fulfill({json:{status:'error'}});
    const contact = { key, name:'Person', departmentName:key === first ? 'Office A' : 'Office B', fields:[],
      relatedPositions:key === first ? [{key:second,departmentName:'Office B'}] : [] };
    return route.fulfill({json:{status:'success',contact}});
  });
  await page.goto('/web/hr/profile?tab=directory&contactKey=' + first);
  await page.getByText(ui.otherPositions, { exact:true }).click();
  await page.getByRole('button', {name:'Office B',exact:true}).click();
  await page.getByRole('button', {name:ui.retry,exact:true}).click();
  await expect(page.locator('.directory-identity .chip-blue')).toHaveText('Office B');
  expect(reads).toEqual([first,second,second]);
});

test('long position filters select the middle pair and locate the other position', async ({page})=>{
  await mockApi(page);
  const groups=Array.from({length:28},(_,i)=>{
    const name='Department '+String(i+1).padStart(2,'0');
    const items=Array.from({length:4},(_,j)=>({key:'p'+i+'-'+j,name:j===1&&(i===14||i===20)?'Same Name':'Contact '+i+'-'+j,
     departmentId:'d'+i,departmentName:name,assignmentNature:'staff',assignmentNatureName:'Staff role',
     identityCategoryId:'i'+j,identityCategoryName:'Role '+j,workGroupId:'w'+i+'-'+j,workGroupName:'Unit '+j,
     relatedKeys:j===1&&(i===14||i===20)?[i===14?'p20-1':'p14-1']:[],fields:[]}));
    return {key:'d'+i,name,items};
  });
  const all=groups.flatMap(group=>group.items);
  const details=[];
  await page.route('**/api/getContactDirectory',route=>{
    const body=route.request().postDataJSON();
    if(!body.key)return route.fulfill({json:{status:'success',groups}});
    details.push(body.key);
    const row=all.find(item=>item.key===body.key);
    return route.fulfill({json:{status:'success',contact:{...row,relatedPositions:all.filter(item=>row.relatedKeys.includes(item.key))}}});
  });
  await page.goto('/web/hr/profile');
  await page.getByRole('button',{name:ui.title,exact:true}).click();
  const people=page.locator('.directory-position');
  await expect(people).toHaveCount(112);
  const filters=page.locator('.tag-filter');
  const department=filters.getByRole('group',{name:ui.department,exact:true});
  const wg=filters.getByRole('group',{name:ui.workGroup,exact:true});
  const dept=n=>department.getByRole('button',{name:'Department '+n,exact:true});
  const units=()=>wg.locator('button').filter({hasText:'Unit 1'}).filter({hasText:'Department 15'});
  const choices = wg.getByRole('button');
  const last = choices.last();
  await choices.nth(-2).focus();
  await page.keyboard.press('Tab');
  await expect(last).toBeFocused();
  const inView = button => {
    const rail = button.parentElement.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    return rect.left > rail.left && rect.right < rail.right;
  };
  expect(await last.evaluate(inView)).toBe(true);
  await page.keyboard.press('Space');
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await expect(last.locator('.chip-blue')).toHaveCSS('color', 'rgb(255, 255, 255)');
  expect(await last.evaluate(inView)).toBe(true);
  await filters.getByRole('button', { name: ui.clearTagFilters, exact: true }).click();
  await expect(choices.first()).toHaveAttribute('aria-pressed', 'true');
  expect(await choices.first().evaluate(inView)).toBe(true);
  await dept(15).click();
  await expect(wg.locator('.work-group-label')).toHaveCount(4);
  await units().click();
  await expect(people).toHaveCount(1);
  await expect(people).toHaveAttribute('id','contact-p14-1');
  await page.getByRole('searchbox').fill('zzzzz');
  await expect(people).toHaveCount(0);
  await expect(page.getByText(ui.tagNoResults,{exact:true})).toBeVisible();
  await page.getByRole('searchbox').fill('');
  await department.getByRole('button',{name:picker.all,exact:true}).click();
  await expect(people).toHaveCount(1);
  await expect(wg.locator('.work-group-label')).toHaveCount(112);
  expect(await wg.evaluate(row=>{
    const rect=row.getBoundingClientRect(), current=row.querySelector('[aria-pressed=true]').getBoundingClientRect();
    return current.left >= rect.left-1 && current.right <= rect.right+1;
  })).toBe(true);
  await wg.evaluate(row=>{row.scrollLeft=200;});
  await page.getByRole('searchbox').fill('Same Name');
  expect(await wg.evaluate(row=>row.scrollLeft)).toBeCloseTo(200,0);
  await page.getByRole('searchbox').fill('');
  await dept(21).click();
  await expect(people).toHaveCount(4);
  await expect(wg.locator('.work-group-label')).toHaveCount(4);
  await wg.locator('button').filter({hasText:'Unit 1'}).click();
  await expect(people).toHaveAttribute('id','contact-p20-1');
  await people.click();
  await expect(page.locator('.directory-identity')).toContainText('Department 21');
  await page.locator('summary').filter({hasText:ui.otherPositions}).click();
  await page.locator('.related-position').first().click();
  await expect(page.locator('#contact-p14-1')).toBeInViewport();
  await page.locator('#contact-p14-1').click();
  await expect(page.locator('.directory-identity')).toContainText('Department 15');
  await expect.poll(()=>details.join(',')).toBe('p20-1,p14-1');
});

test('directory searches both displayed and original group names without merging same-name assignments', async ({ page }, info) => {
  await mockApi(page);
  const rows = [['a','One','One · M'], ['b','One','M'], ['c','Two','Two · M']].map(([key,departmentName,workGroupName]) => ({
    key, departmentId:departmentName, departmentName, name:'Member '+key,
    workGroupName, workGroupId:'g-'+key, identityCategoryName:'Lead', assignmentNatureName:'Staff',
    fields:[], relatedKeys:[]
  }));
  await page.route('**/api/getContactDirectory', route => route.fulfill({ json:{
    status:'success', groups:['One','Two'].map(name=>({key:name,name,items:rows.filter(row=>row.departmentName===name)}))
  }}));
  await page.goto('/web/hr/profile');
  await page.getByRole('button', {name:ui.title,exact:true}).click();
  const label=picker.groupWithDepartment('M','');
  const cards=page.locator('.directory-position');
  await expect(cards).toHaveCount(3);
  await expect(page.locator('#contact-a .chip-green')).toHaveText(label);
  await expect(page.locator('#contact-b .chip-green')).toHaveText('M');
  const query=page.getByRole('searchbox');
  for(const text of [label,'One · M']){
    await query.fill(text);
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute('id','contact-a');
  }
  await query.fill(label);
  await page.screenshot({path:info.outputPath('displayed-label.png'),animations:'disabled'});
  await query.clear();
  await expect(cards).toHaveCount(3);
});
