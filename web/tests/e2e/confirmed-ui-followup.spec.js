import { test, expect } from '@playwright/test';
import { nativeActionClasses, nativeActionSamples } from './actionSurface.js';
import { mockApi } from './fixtures.js';
import venue from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import migration from '../../src/locales/zh-CN/shared/hrProfileMigration.js';
import home from '../../src/locales/zh-CN/shared/home.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

async function assertFits(element) {
  expect(await element.evaluate(node => [...node.querySelectorAll('td,dd,button')].every(child => child.scrollWidth <= child.clientWidth + 1))).toBe(true);
}
async function scrollBottom(dialog, target) {
  await dialog.locator('.dialog-body').evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => target.evaluate(element => {
    const body = element.closest('.dialog-body').getBoundingClientRect(), bounds = element.getBoundingClientRect();
    return bounds.top >= body.top - 1 && bounds.bottom <= body.bottom + 1;
  })).toBe(true);
}

test('first approver rows preserve separate assignments and stable choice action', async ({ page }, testInfo) => {
  await mockApi(page);
  let submitted;
  await page.route('**/api/listVenuesForBooking', route => route.fulfill({ json: { status: 'success', venues: [{ id: 'venue', name: 'Room A' }] } }));
  await page.route('**/api/getVenueSchedule', route => route.fulfill({ json: { status: 'success', dailySchedules: [{ openSlots: [{ timeStart: '09:00', timeEnd: '18:00' }], bookedSlots: [], activitySlots: [] }] } }));
  await page.route('**/api/listVenueBookingPurposes', route => route.fulfill({ json: { status: 'success', purposes: [] } }));
  await page.route('**/api/getVenueApprovalFlowOptions', route => route.fulfill({ json: { status: 'success', allowUserSelect: true, flows: [{ id: 'flow', name: 'Flow A', allowDesignateFirst: true }, { id: 'other', name: 'Flow B', allowDesignateFirst: true }] } }));
  await page.route('**/api/listVenueApproverCandidates', route => route.fulfill({ json: { status: 'success', candidates: [
    { name: '同一位长姓名成员', assignmentId: 'a1', assignmentLabel: '负责人 · 青年发展与校园文化活动联络部门 · 跨部门协调工作组' },
    { name: '同一位长姓名成员', assignmentId: 'a2', assignmentLabel: '成员 · 办公室 · 会议服务组' }
  ] } }));
  await page.route('**/api/createVenueBooking', route => { submitted = route.request().postDataJSON(); return route.fulfill({ json: { status: 'success', id: 'booking' } }); });
  await page.goto('/web/venue/create?venueId=venue');
  const dialog = page.getByRole('dialog', { name: venue.copy_2b262b7940 + ' · Room A' });
  await dialog.getByLabel(venue.copy_39fcaa02ad).fill('2035-10-10');
  await dialog.getByLabel(venue.copy_bbb0cc00c9).fill('Meeting');
  await dialog.getByLabel(venue.copy_3bc010171a).selectOption('flow');
  const choice = dialog.getByRole('button', { name: venue.copy_6986f4a5fd, exact: true });
  const table = dialog.locator('.readonly-person-table');
  await expect(table).toHaveCount(0);
  const selectBoth = async () => {
    await choice.click();
    const selection = page.getByRole('dialog', { name: venue.copy_0522689efc });
    await selection.locator('.personnel-option').nth(0).click();
    await selection.locator('.personnel-option').nth(1).click();
    await selection.getByRole('button', { name: picker.confirm, exact: true }).click();
  };
  await selectBoth();
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(choice).toHaveText(venue.copy_6986f4a5fd);
  await assertFits(table);
  await table.scrollIntoViewIfNeeded();
  await dialog.screenshot({ path: testInfo.outputPath('first-approver-table.png'), animations: 'disabled' });
  await scrollBottom(dialog, choice);
  await dialog.screenshot({ path: testInfo.outputPath('first-approver-bottom.png'), animations: 'disabled' });
  await choice.click();
  let selection = page.getByRole('dialog', { name: venue.copy_0522689efc });
  await selection.locator('.personnel-option').first().click();
  await selection.getByRole('button', { name: picker.cancelSelection, exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await choice.click();
  selection = page.getByRole('dialog', { name: venue.copy_0522689efc });
  await selection.locator('.personnel-option').nth(0).click();
  await selection.locator('.personnel-option').nth(1).click();
  await selection.getByRole('button', { name: picker.confirm, exact: true }).click();
  await expect(table).toHaveCount(0);
  await selectBoth();
  await dialog.getByLabel(venue.copy_3bc010171a).selectOption('other');
  await expect(table).toHaveCount(0);
  await selectBoth();
  await dialog.getByRole('button', { name: venue.copy_02ef2f799d, exact: true }).click();
  await expect.poll(() => submitted?.firstApproverAssignmentIds).toEqual(['a1', 'a2']);
});

for (const direct of [false, true]) {
  test(`migration confirmation separates facts and preserves cancellation (${direct ? 'direct' : 'request'})`, async ({ page }, testInfo) => {
    await mockApi(page);
    const capabilities = ['hr.profileMigration.read', direct ? 'hr.profileMigration.execute' : 'hr.profileMigration.request'];
    await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: { status: 'success', mode: 'enforced', revision: 1, organizationId: 'org-1', contextId: 'ctx-assignment', role: 'user', capabilities, grantedCapabilities: capabilities } }));
    let writes = 0, reads = 0, sent;
    await page.route('**/api/listCrossOrgMigrationRequests', route => { reads++; return route.fulfill({ json: { status: 'success', myRequests: [], pendingForMe: [] } }); });
    await page.route('**/api/getCrossOrgMigrationContext', route => route.fulfill({ json: { status: 'success', canDirect: direct,
      visibleOrgs: [{ id: 'source', name: '武汉大学青年发展与校园文化活动联合协调组织' }],
      members: [{ personId: 'p1', name: '同名成员' }, { personId: 'p2', name: '同名成员' }, { personId: 'p3', name: '姓名较长的成员' }],
      sourceFields: [{ id: 's1', label: '长期联系地址与邮寄信息', type: 'text' }, { id: 's2', label: '本次不复制的资料', type: 'text' }],
      targetFields: [{ id: 't1', label: '联系地址', type: 'text' }]
    } }));
    await page.route('**/api/previewCrossOrgMigration', route => route.fulfill({ json: { status: 'success', switchToken: 'confirmed-token', blockers: [], conflicts: [] } }));
    await page.route(`**/api/${direct ? 'applyCrossOrgMigration' : 'submitCrossOrgMigrationRequest'}`, route => { writes++; sent = route.request().postDataJSON(); return route.fulfill({ json: { status: 'success' } }); });
    await page.goto('/web/admin?subApp=hr&tab=hrInfo');
    await page.getByRole('button', { name: migration.entry, exact: true }).click();
    await page.getByRole('combobox', { name: migration.sourceOrg, exact: true }).selectOption('source');
    await page.getByRole('button', { name: new RegExp('^' + migration.selectMembers) }).click();
    const people = page.getByRole('dialog', { name: migration.selectMembers });
    for (let index = 0; index < 3; index++) await people.locator('.personnel-option').nth(index).click();
    await people.getByRole('button', { name: picker.confirm, exact: true }).click();
    await page.getByRole('combobox', { name: migration.fieldPlanTitle, exact: true }).first().selectOption('copy');
    await page.getByRole('combobox', { name: migration.targetField, exact: true }).selectOption('t1');
    await page.getByRole('combobox', { name: migration.conflictTitle, exact: true }).selectOption('overwrite');
    await page.getByRole('button', { name: migration.preview, exact: true }).click();
    const action = direct ? migration.applyDirect : migration.submitRequest;
    await page.getByRole('button', { name: action, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: migration.confirmTransferTitle, exact: true });
    await expect(dialog.locator('.migration-confirm-section')).toHaveCount(3);
    await expect(dialog.getByRole('region', { name: migration.confirmMembersTitle }).getByRole('columnheader')).toHaveText(home.text.name);
    await expect(dialog.locator('.migration-members-table tbody tr')).toHaveCount(3);
    await expect(dialog.locator('.migration-field-plan').nth(0)).toContainText(migration.overwrite);
    await expect(dialog.locator('.migration-field-plan').nth(1)).toContainText(migration.actionSkip);
    await expect(dialog.locator('.migration-field-plan').nth(1)).not.toContainText(migration.targetField);
    await assertFits(dialog);
    await dialog.screenshot({ path: testInfo.outputPath(`migration-${direct ? 'direct' : 'request'}.png`), animations: 'disabled' });
    await scrollBottom(dialog, dialog.locator('.migration-field-plan').last());
    await dialog.screenshot({ path: testInfo.outputPath(`migration-${direct ? 'direct' : 'request'}-bottom.png`), animations: 'disabled' });
    await dialog.getByRole('button', { name: migration.cancelText, exact: true }).click();
    expect(writes).toBe(0);
    await expect(page.getByRole('button', { name: action, exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: migration.targetField, exact: true })).toHaveValue('t1');
    await page.getByRole('button', { name: action, exact: true }).click();
    await dialog.getByRole('button', { name: action, exact: true }).click();
    await expect.poll(() => writes).toBe(1);
    expect(sent).toMatchObject({ sourceOrgId: 'source', personIds: ['p1', 'p2', 'p3'], switchToken: 'confirmed-token', fieldActions: [
      { sourceFieldId: 's1', action: 'copy', targetTemplateFieldId: 't1', conflictPolicy: 'overwrite' },
      { sourceFieldId: 's2', action: 'skip', targetTemplateFieldId: '', conflictPolicy: 'keep' }
    ] });
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => reads).toBeGreaterThanOrEqual(2);
  });
}

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
function nativeCss(file, width) {
  return read(file).replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => nativeCss(path.join(path.dirname(file), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}
test('native finish-use controls keep their geometry and share the compact surface', async ({ page }, testInfo) => {
  const width = page.viewportSize().width;
  for (const [folder, parent, handler] of [['venueBooking', 'booking-item-foot', 'endMyBooking'], ['myVenueBookings', 'booking-actions', 'endBooking']]) {
    const base = `miniprogram/subpackages/venue/pages/${folder}/${folder}`;
    const sample = nativeActionSamples().find(row => row.source.startsWith(base.slice('miniprogram/'.length) + '.wxml:') && row.classes.includes('booking-end-action'));
    expect(sample.classes).toEqual(expect.arrayContaining(['secondary-btn', 'ui-action-compact']));
    expect(read(base + '.wxml').split('\n')[Number(sample.source.split(':').at(-1)) - 1]).toContain(`catchtap="${handler}"`);
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>page,view{display:block}${nativeCss('miniprogram/app.wxss', width)}${nativeCss(base + '.wxss', width)}</style><page><view class="page"><view class="${parent}"><button class="${nativeActionClasses(sample)}">${venue.copy_591a108272}</button></view></view></page>`);
    const button = page.locator('button');
    await expect(button).toHaveCSS('color', 'rgb(37, 99, 235)');
    const box = await button.evaluate(element => { const rect = element.getBoundingClientRect(), css = getComputedStyle(element); return { height: rect.height, width: rect.width, right: rect.right, align: css.alignItems, justify: css.justifyContent, background: css.backgroundImage }; });
    expect(box.height).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeLessThanOrEqual(52);
    expect(box.width).toBeLessThan(width / 2);
    expect(box.right).toBeLessThanOrEqual(width);
    expect(box.align).toBe('center'); expect(box.justify).toBe('center');
    expect(box.background).toBe('linear-gradient(135deg, rgba(239, 246, 255, 0.92), rgba(219, 234, 254, 0.72))');
    await expect(button).toHaveCSS('border-top-color', 'rgba(147, 197, 253, 0.58)');
    await expect(button).toHaveCSS('box-shadow', /^rgba\(255, 255, 255, 0\.72\) 0px [\d.]+px 0px 0px inset$/);
    await expect(button).toHaveCSS('filter', 'none');
    await page.screenshot({ path: testInfo.outputPath(folder + '-finish-use.png') });
  }
});

test('native next approver table and stable action fit before the final comment', async ({ page }, testInfo) => {
  const width = page.viewportSize().width;
  const base = 'miniprogram/subpackages/venue/pages/venueBooking/venueBooking';
  const source = read(base + '.wxml');
  expect(source).toContain('people="{{nextApproverRows}}"');
  expect(source).toContain('wx:if="{{approvalAction === \'approve\' && canDesignateNext}}"');
  expect(source).not.toContain('nextApproverName');
  const css = nativeCss('miniprogram/app.wxss', width) + nativeCss(base + '.wxss', width)
    + nativeCss('miniprogram/components/readonly-person-table/readonly-person-table.wxss', width);
  const people = [{ name: '同一位长姓名成员', role: '负责人 · 青年发展与校园文化活动联络部门 · 跨部门协调工作组' }, { name: '同一位长姓名成员', role: '成员 · 办公室 · 会议服务组' }];
  const table = `<view class="readonly-person-table"><view class="readonly-person-table-head"><view>${home.text.name}</view><view>${home.text.regularPosition}</view></view>${people.map(person => `<view class="readonly-person-table-row"><view class="readonly-person-table-name">${person.name}</view><view class="readonly-person-table-roles"><view class="readonly-person-table-role">${person.role}</view></view></view>`).join('')}</view>`;
  for (const selected of [false, true]) {
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>page,view,scroll-view{display:block}scroll-view{overflow-y:auto}${css}</style><page><view class="popup-mask ui-overlay"><view class="ui-overlay-blocker"></view><view class="popup-card ui-dialog-shell ui-dialog-shell--complex ui-dialog-shell--grid"><view class="popup-header ui-dialog-header"><view class="popup-title">Booking A</view><text class="popup-close">${venue.copy_09614cef6c}</text></view><scroll-view class="popup-scroll ui-dialog-body ui-dialog-content ui-dialog-scroll--fill ui-dialog-scroll--natural"><view class="detail-body ui-dialog-stack ui-dialog-scroll-content"><view class="detail-row"><text class="detail-key">${venue.copy_c5d9511809}</text><text class="detail-val">${'Long booking description '.repeat(30)}</text></view><view class="approval-action-area"><view class="field"><view class="field-label">${venue.copy_3fc6899daa}</view>${selected ? table : ''}<button class="secondary-btn booking-approver-action">${venue.copy_6986f4a5fd}</button></view><view class="field field--approval-comment"><view class="field-label">${venue.copy_bddb855314}</view><textarea class="field-textarea" placeholder="${venue.copy_bef4bbef62}"></textarea></view></view></view></scroll-view><view class="button-row ui-dialog-footer"><button class="secondary-btn">${venue.copy_06dbb49961}</button><button class="primary-btn">${venue.copy_49ef170f0b}</button></view></view></view></page>`);
    expect(await page.evaluate(() => innerWidth)).toBe(width);
    const action = page.locator('.booking-approver-action');
    await action.scrollIntoViewIfNeeded();
    await expect(action).toHaveText(venue.copy_6986f4a5fd);
    await expect(action).toHaveCSS('color', 'rgb(30, 41, 59)');
    const geometry = await action.evaluate(element => {
      const rect = element.getBoundingClientRect(), body = element.closest('.ui-dialog-body').getBoundingClientRect(), css = getComputedStyle(element);
      return { height: rect.height, visible: rect.top >= body.top - 1 && rect.bottom <= body.bottom + 1, align: css.alignItems, justify: css.justifyContent, overflow: document.documentElement.scrollWidth > innerWidth };
    });
    expect(geometry.height).toBeGreaterThanOrEqual(40);
    expect(geometry.height).toBeLessThanOrEqual(52);
    expect(geometry).toMatchObject({ visible: true, align: 'center', justify: 'center', overflow: false });
    await page.screenshot({ path: testInfo.outputPath(`native-next-approver-${selected ? 'selected' : 'empty'}.png`) });
    await page.locator('.ui-dialog-body').evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect.poll(() => page.locator('textarea').evaluate(element => {
      const rect = element.getBoundingClientRect(), body = element.closest('.ui-dialog-body').getBoundingClientRect();
      return rect.top >= body.top - 1 && rect.bottom <= body.bottom + 1;
    })).toBe(true);
    expect(await page.locator('.ui-dialog-footer').evaluate(element => element.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`native-next-approver-${selected ? 'selected' : 'empty'}-bottom.png`) });
  }
});
