import { test, expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import { expectChipActionGap, expectSolidAction, expectWhiteGlassAction } from './actionSurface.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import authorization from '../../src/locales/zh-CN/shared/authorization.js';

const dictionaries={natures:[{id:'n1',name:'Staff'}],departments:[{id:'d1',name:'Office'}],identities:[{id:'i1',name:'Member'}],workGroups:[{id:'g1',name:'Group',departmentId:'d1'}]};
async function setup(page, capabilities=['scoring.activities.read','scoring.activities.create','scoring.activities.update','scoring.templates.read']) {
  await mockApi(page,{activeContextId:'ctx-assignment'});
  await page.route('**/api/getCurrentAuthorizationAccess',route=>route.fulfill({json:{status:'success',mode:'enforced',organizationId:'org-1',contextId:'ctx-assignment',role:'user',capabilities,grantedCapabilities:capabilities}}));
  const state={rows:[],writes:[],candidatesFail:false};
  await page.route('**/api/listScoreActivities',route=>route.fulfill({json:{status:'success',list:state.rows}}));
  await page.route('**/api/listScoreTemplates',route=>route.fulfill({json:{status:'success',list:[]}}));
  await page.route('**/api/getScoreActivityCandidates',route=>route.fulfill({json:state.candidatesFail?{status:'error'}:{status:'success',dictionaries,assignments:[{id:'a1',assignmentId:'a1',name:'Person One',department:'Office',identity:'Member'}]}}));
  await page.route('**/api/saveScoreActivity',route=>{const body=route.request().postDataJSON();state.writes.push(body);state.rows=[{...body,id:'activity-1'}];return route.fulfill({json:{status:'success'}});});
  return state;
}
const edit = page => page.locator('article.activity-row').getByRole('button',{name:extension.activityActions.edit,exact:true}).click();
const save = page => page.getByRole('button',{name:ui.copy_189d8358eb,exact:true}).click();

test('object choices keep their emphasis before, during and after selection', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 640 });
  const state = await setup(page);
  state.rows = [{ id: 'a1', name: 'Annual review', description: 'Review the current term', visibility: { mode: 'all', assignmentIds: [] } }];
  await page.goto('/web/admin?subApp=scoring');
  await expect(page.locator('.admin-tabs .tab-active')).toHaveCSS('font-weight', '700');
  await expect(page.locator('article.activity-row .list-row-title')).toHaveCSS('font-weight', '700');
  await expect(page.locator('.activity-list-description')).toHaveCSS('font-weight', '400');
  await page.getByRole('combobox', { name: extension.visibility, exact: true }).selectOption('specified');
  await page.getByRole('button', { name: extension.visibilityGroups.add, exact: true }).click();
  const group = page.locator('.activity-condition-group');
  await expect(page.locator('.visibility-groups .section-title')).toHaveCSS('font-weight', '700');
  await expect(group.locator('details')).toHaveCount(4);
  for (const dimension of await group.locator('details').all()) {
    await dimension.locator('summary').click();
    const choice = dimension.locator('.visibility-choice-grid button').first();
    const name = choice.locator('.work-group-label > strong, :scope > span:not(.work-group-label)');
    await expect(name).toHaveCSS('font-weight', '700');
    const before = await choice.boundingBox();
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await expect(name).toHaveCSS('font-weight', '700');
    expect((await choice.boundingBox()).height).toBeCloseTo(before.height, 1);
    await expectChipActionGap(dimension.locator('.visibility-options > button'));
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'false');
    await expect(name).toHaveCSS('font-weight', '700');
    await dimension.locator('summary').click();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.writes).toHaveLength(0);
});

test('the primary action has a solid surface and disables during save', async ({ page }) => {
  const state = await setup(page);
  let complete;
  const response = new Promise(resolve => { complete = resolve; });
  await page.route('**/api/saveScoreActivity', async route => {
    await response;
    await route.fallback();
  });
  await page.goto('/web/admin?subApp=scoring');
  await page.getByLabel(ui.copy_a782814703, { exact: true }).fill('Annual review');
  const action = page.locator('form .btn-primary[type="submit"]');
  await expect(action).toBeEnabled();
  await expectSolidAction(page.locator('.shell-back'));
  const fill = 'rgb(48, 107, 236)';
  await expect(action).toHaveCSS('background-color', fill);
  await expect(action).toHaveCSS('color', 'rgb(248, 250, 255)');
  await expect(action).toHaveCSS('background-origin', 'border-box');
  await expect(action).toHaveCSS('background-clip', 'border-box');
  await expect(action).toHaveCSS('background-repeat', 'no-repeat');
  await expect(action).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  await expectSolidAction(action);
  const secondary = action.locator('..').locator('.btn-secondary');
  await expect(page.locator('.admin-tabs .tab-active')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(page.locator('.admin-tabs .tab-active')).toHaveCSS('background-image', /linear-gradient/);
  await expectWhiteGlassAction(secondary);
  try {
    await action.hover();
    await page.mouse.down();
    await expect(action).toHaveCSS('background-color', 'rgb(42, 97, 220)');
    await expectSolidAction(action);
    await page.mouse.up();
    await expect(action).toBeDisabled();
    await expectSolidAction(action);
    await expect(action).toHaveCSS('background-color', 'rgb(242, 243, 245)');
    await expect(action).toHaveCSS('color', 'rgb(101, 117, 139)');
    await expect(action.locator('.spinner')).toHaveCSS('border-top-color', 'rgb(101, 117, 139)');
  } finally {
    complete();
  }
  await expect.poll(() => state.writes.length).toBe(1);
  await expect(action).toBeEnabled();
  await expectSolidAction(action);
  await expect(action).toHaveCSS('background-color', fill);
});

test('activity fields keep the page font and center short descriptions without clipping long input', async ({ page }) => {
  await setup(page);
  await page.goto('/web/admin?subApp=scoring');
  const description = page.getByLabel(ui.copy_cbdd390194, { exact: true });
  await expect(description).toBeEnabled();
  const snapshot = () => description.evaluate(el => {
    const font = getComputedStyle(document.body).fontFamily;
    const controls = [...el.form.querySelectorAll('input, textarea, select, button, .field-label, .notice-line')];
    const mismatches = controls.filter(node => {
      const style = getComputedStyle(node);
      if (style.fontFamily !== font) return true;
      if (!node.hasAttribute('placeholder')) return false;
      const hint = getComputedStyle(node, '::placeholder');
      return ['fontFamily', 'fontSize', 'fontWeight'].some(key => style[key] !== hint[key]);
    }).map(node => node.tagName);
    const style = getComputedStyle(el);
    return { mismatches, centered: style.alignContent.includes('center'), height: el.clientHeight,
      symmetric: style.paddingTop === style.paddingBottom, size: style.fontSize, weight: style.fontWeight };
  });
  const idle = await snapshot();
  expect(idle).toMatchObject({ mismatches: [], centered: true, symmetric: true });
  await description.focus();
  expect(await snapshot()).toEqual(idle);
  await description.fill('Abc 123');
  expect(await snapshot()).toEqual(idle);
  await description.blur();
  expect(await snapshot()).toEqual(idle);
  await description.fill(Array.from({ length: 18 }, (_, index) => 'Line ' + index).join('\n'));
  for (const key of ['Home', 'End']) {
    await description.press('Control+' + key);
    await expect.poll(() => description.evaluate((el, start) => {
      const style = getComputedStyle(el);
      const edge = start ? el.scrollTop : el.scrollHeight - el.clientHeight - el.scrollTop;
      const padding = parseFloat(start ? style.paddingTop : style.paddingBottom);
      const leading = (parseFloat(style.lineHeight) - parseFloat(style.fontSize)) / 2;
      return el.selectionStart === (start ? 0 : el.value.length) && edge <= padding + leading;
    }, key === 'Home')).toBe(true);
  }
});

test('switching panels during an assignment lookup abandons the picker and restores the selected people', async ({page}, info) => {
  const state = await setup(page);
  state.rows = [{id:'activity-1',name:'Mixed visibility',targetKind:'person',
    visibility:{mode:'specified',assignmentIds:['a1'],conditionGroups:[{departmentIds:['d1']}]}}];
  await page.goto('/web/admin?subApp=scoring');
  await edit(page);
  const selected = page.locator('.readonly-person-table');
  await expect(selected).toContainText('Person One');
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/getScoreActivityCandidates', async route => {
    await pending;
    await route.fulfill({json:{status:'success',dictionaries,assignments:[]}});
  }, {times:1});
  const request = page.waitForRequest('**/api/getScoreActivityCandidates');
  await page.getByRole('button',{name:extension.visibilityGroups.chooseAssignments,exact:true}).click();
  await request;
  await expect(page.getByRole('button',{name:ui.copy_189d8358eb,exact:true})).toBeDisabled();
  await expect(page.getByRole('combobox',{name:extension.visibility,exact:true})).toBeDisabled();
  await page.getByRole('tab',{name:ui.copy_5a49161fd7,exact:true}).click();
  const response = page.waitForResponse('**/api/getScoreActivityCandidates');
  release();
  await response;
  await page.getByRole('tab',{name:ui.copy_5aa4cb13ec,exact:true}).click();
  await expect(page.getByRole('button',{name:ui.copy_189d8358eb,exact:true})).toBeEnabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(selected).toContainText('Person One');
  await selected.screenshot({path:info.outputPath('restored-people.png'),scale:'css'});
  await save(page);
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].visibility).toMatchObject({mode:'specified',assignmentIds:['a1'],conditionGroups:[{departmentIds:['d1']}]});
  expect(state.writes[0]).not.toHaveProperty('objects');
});

test('visibility groups and assigned roles survive saving and empty groups cannot broaden access',async({page},testInfo)=>{
  const state=await setup(page);
  await page.goto('/web/admin?subApp=scoring');
  await expect(page.locator('.scoring-activity-select')).toHaveCount(0);
  await page.getByLabel(ui.copy_a782814703,{exact:true}).fill('Mixed visibility');
  await page.getByRole('combobox',{name:extension.visibility,exact:true}).selectOption('specified');
  await expect(page.getByText(extension.visibilityGroups.nobodyHelp,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:extension.visibilityGroups.add,exact:true}).click();
  await save(page);
  await expect(page.getByRole('alert')).toContainText(extension.visibilityGroups.emptyGroupError.replace('{index}',1));
  expect(state.writes).toHaveLength(0);
  const group=page.locator('.activity-condition-group');
  await group.locator('summary').filter({hasText:relations.nature}).click();
  await group.getByRole('button',{name:'Staff',exact:true}).click();
  await group.locator('summary').filter({hasText:picker.department}).click();
  await group.getByRole('button',{name:'Office',exact:true}).click();
  await page.getByRole('button',{name:extension.visibilityGroups.chooseAssignments,exact:true}).click();
  await expect(page.getByRole('dialog').locator('.personnel-option .list-row-title')).toHaveCSS('font-weight', '700');
  await page.getByRole('dialog').locator('.personnel-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect(page.getByText(extension.visibilityGroups.nobodyHelp,{exact:true})).toHaveCount(0);
  await save(page);
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].visibility).toEqual({mode:'specified',assignmentIds:['a1'],conditionGroups:[{natureIds:['n1'],departmentIds:['d1'],identityCategoryIds:[],workGroupIds:[]}]});
  await edit(page);
  await expect(page.locator('.readonly-person-table')).toContainText('Person One');
  await expect(page.locator('.activity-condition-group')).toHaveCount(1);
  await group.locator('summary').filter({hasText:relations.nature}).click();
  await expect(group.getByRole('button',{name:'Staff',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'../tmp/scoring-visibility-'+testInfo.project.name+'.png',fullPage:true});
  await page.locator('.visibility-groups').screenshot({path:'../tmp/scoring-visibility-card-'+testInfo.project.name+'.png'});
  await page.getByRole('button',{name:extension.visibilityGroups.add,exact:true}).click();
  await page.getByRole('combobox',{name:extension.visibility,exact:true}).selectOption('all');
  await save(page);
  await expect.poll(()=>state.writes.length).toBe(2);
  expect(state.writes[1].visibility).toEqual({mode:'all',assignmentIds:[],conditionGroups:[]});
  await page.getByRole('tab',{name:ui.copy_5a49161fd7,exact:true}).click();
  await expect(page.locator('.scoring-activity-select')).toHaveCount(0);
});

for (const scenario of [
  { key:'name', name:'  Main hall  ', address:'  Campus road  ', values:['Main hall','Campus road'] },
  { key:'address', name:'   ', address:'  Campus road  ', values:['Campus road'] },
  { key:'coordinates', name:' ', address:' ', values:[] },
  { key:'same', name:'  Main hall ', address:'Main hall  ', values:['Main hall'] },
  { key:'long', name:'', address:'Long campus address '.repeat(30), values:['Long campus address '.repeat(30).trim()] }
]) {
  test('old locations are never displayed, requested or resubmitted: '+scenario.key,async({page},testInfo)=>{
    const state=await setup(page);
    const original={enabled:true,latitude:30.5,longitude:114.3,radiusMeters:200,coordinateType:'gcj02',name:scenario.name,address:scenario.address};
    state.rows=[{id:'activity-1',name:'Place metadata',locationPolicy:original,visibility:{mode:'all',assignmentIds:[]}}];
    await page.addInitScript(() => {
      window.positionReads = 0;
      Object.defineProperty(navigator, 'geolocation', { get() { window.positionReads++; return undefined; } });
    });
    await page.goto('/web/admin?subApp=scoring');
    await edit(page);
    await expect(page.locator('.activity-location')).toHaveCount(0);
    await expect(page.getByText(extension.location.title,{exact:true})).toHaveCount(0);
    for (const value of scenario.values) await expect(page.getByText(value,{exact:true})).toHaveCount(0);
    if (scenario.key === 'name') await page.screenshot({path:testInfo.outputPath('edit-without-location.png'),fullPage:true});
    await save(page);
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0].locationPolicy).toEqual({enabled:false});
    await edit(page);
    await expect(page.locator('.activity-location')).toHaveCount(0);
    expect(await page.evaluate(() => window.positionReads)).toBe(0);
    expect(state.rows[0].locationPolicy).toEqual({enabled:false});
  });
}

test('read-only rule users switch activities inside the scorer section without gaining editor actions',async({page})=>{
  await setup(page,['scoring.rules.read']);
  const reads=[];
  const longActivity = 'SchoolCommunityAndVolunteerServiceProgramme'.repeat(3);
  await page.route('**/api/listAccessibleScoreActivities',route=>route.fulfill({json:{status:'success',list:[{id:'first',name:'First'},{id:'second',name:longActivity}]}}));
  await page.route('**/api/listRateRules',route=>{reads.push(route.request().postDataJSON().activityId);return route.fulfill({json:{status:'success',rules:[]}});});
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await expect(page.locator('.scoring-activity-select')).toHaveCount(1);
  const section=page.locator('section').filter({has:page.locator('.scoring-activity-select')});
  await expect(section).toContainText(ui.copy_557a7fc9dc);
  await expect(section.locator('.section-title')).toHaveCount(1);
  await expect(section.locator('.scoring-activity-select .field-label')).toHaveText(extension.activitySelect);
  await expect(page.getByRole('button',{name:ui.saveScorerCategory,exact:true})).toHaveCount(0);
  await page.locator('.scoring-activity-select select').selectOption('second');
  await expect.poll(()=>reads.at(-1)).toBe('second');
  await expect(page.locator('.scoring-activity-select select')).toHaveValue('second');
  const label = page.locator('.scoring-activity-select .wrapping-select-value');
  await expect(label).toHaveText(longActivity);
  await expect(label).toHaveCSS('font-weight', '700');
  expect(await label.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().right <= innerWidth)).toBe(true);
});

test('rule editor keeps one section accent and matches the activity label to its other fields',async({page},testInfo)=>{
  await setup(page,['scoring.rules.read','scoring.rules.create']);
  await page.route('**/api/listAccessibleScoreActivities',route=>route.fulfill({json:{status:'success',list:[{id:'first',name:'First activity'}]}}));
  await page.route('**/api/listRateRules',route=>route.fulfill({json:{status:'success',rules:[],configurationCandidates:{assignmentNatures:[],departments:[],identities:[],templates:[]}}}));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const section=page.locator('section').filter({has:page.locator('.scoring-activity-select')});
  await expect(section.locator('.section-title')).toHaveCount(1);
  const activityLabel=section.locator('.scoring-activity-select .field-label');
  await expect(activityLabel).toHaveText(extension.activitySelect);
  const labels=await section.locator('.field-label').evaluateAll(elements=>elements.slice(0,2).map(element=>{const style=getComputedStyle(element);return {fontSize:style.fontSize,color:style.color,fontWeight:style.fontWeight};}));
  expect(labels[0]).toEqual(labels[1]);
  await expect(page.getByRole('button',{name:ui.saveScorerCategory,exact:true})).toBeEnabled();
  await section.screenshot({path:'../tmp/scoring-rule-inline-'+testInfo.project.name+'.png'});
});


test('changing visibility departments requires confirmation before clearing incompatible groups', async ({page}, info) => {
  const state = await setup(page);
  const options = { ...dictionaries, departments: [...dictionaries.departments, {id:'d2',name:'Team'}],
    workGroups: [...dictionaries.workGroups, {id:'g2',name:'Group',departmentId:'d2'}] };
  await page.route('**/api/getScoreActivityCandidates', route => route.fulfill({json:{status:'success',dictionaries:options,assignments:[]}}));
  await page.goto('/web/admin?subApp=scoring');
  await page.getByLabel(ui.copy_a782814703,{exact:true}).fill('Department visibility');
  await page.getByRole('combobox',{name:extension.visibility,exact:true}).selectOption('specified');
  await page.getByRole('button',{name:extension.visibilityGroups.add,exact:true}).click();
  const group = page.locator('.activity-condition-group');
  for (const label of [picker.department,picker.workGroup]) await group.locator('summary').filter({hasText:label}).click();
  const button = name => group.getByRole('button', {name,exact:true});
  await button('Group Office').click();
  await button('Group Team').click();
  await button('Office').click();
  const dialog = page.getByRole('dialog',{name:relations.clearIncompatibleSelection});
  await expect(dialog).toContainText('Group');
  await expect(dialog).toContainText('Team');
  await expect(dialog).not.toContainText('Office');
  await dialog.getByRole('button', {name:picker.cancelSelection,exact:true}).click();
  await expect(button('Group Team')).toHaveAttribute('aria-pressed','true');
  await expect(button('Office')).toHaveAttribute('aria-pressed','false');
  await button('Office').click();
  await dialog.getByRole('button',{name:relations.clearIncompatibleSelection,exact:true}).click();
  await expect(button('Group Team')).toHaveCount(0);
  await expect(button('Group Office')).toHaveAttribute('aria-pressed','true');
  await button('Team').click();
  await expect(button('Group Team')).toHaveAttribute('aria-pressed','false');
  await expect(button('Group Office').locator('.chip-blue')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(button('Group Team').locator('.chip-blue')).not.toHaveCSS('color', 'rgb(255, 255, 255)');
  await group.screenshot({path:info.outputPath('department-intersection.png')});
  await save(page);
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].visibility.conditionGroups[0]).toMatchObject({departmentIds:['d1','d2'],workGroupIds:['g1']});
});

test('a moved visibility group stays removable without admitting other groups or changing saved ids', async ({page}, info) => {
  const state = await setup(page);
  const options = { ...dictionaries, departments: [...dictionaries.departments, { id:'d2', name:'Team' }],
    workGroups: [...dictionaries.workGroups, { id:'legacy', name:'Office · Group', departmentId:'d1' },
      { id:'moved', name:'Team · Group', departmentId:'d2' }, { id:'excluded', name:'Other', departmentId:'d2' }] };
  const group = { natureIds:['n1'], departmentIds:['d1'], identityCategoryIds:[], workGroupIds:['legacy','moved'] };
  state.rows = [{ id:'activity-1', name:'Moved group', visibility:{ mode:'specified', assignmentIds:['a1'], conditionGroups:[group] } }];
  await page.route('**/api/getScoreActivityCandidates', route => route.fulfill({ json:{ status:'success', dictionaries:options, assignments:[] } }));
  await page.goto('/web/admin?subApp=scoring');
  await edit(page);
  const field = page.locator('.visibility-dimension').filter({ hasText:picker.workGroup });
  await field.locator('summary').click();
  const title = picker.groupWithDepartment('Group', '');
  const button = name => field.getByRole('button', { name, exact:true });
  await expect(field.locator('summary')).toContainText(picker.selectedCount(2));
  await expect(field.locator('.row .work-group-label strong')).toHaveText([title, 'Group']);
  await expect(button(title + ' Office')).toHaveAttribute('aria-pressed','true');
  await expect(button('Group Office')).toHaveAttribute('aria-pressed','false');
  await expect(button('Group Team')).toHaveAttribute('aria-pressed','true');
  await expect(button('Other Team')).toHaveCount(0);
  await field.screenshot({ path:info.outputPath('moved-selection.png') });
  await button('Group Team').click();
  await expect(field.locator('summary')).toContainText(picker.selectedCount(1));
  await expect(button('Group Team')).toHaveCount(0);
  await save(page);
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].visibility).toEqual({ mode:'specified', assignmentIds:['a1'], conditionGroups:[{ ...group, workGroupIds:['legacy'] }] });
  await edit(page);
  await field.locator('summary').click();
  await expect(button(title + ' Office')).toHaveAttribute('aria-pressed','true');
  await expect(button('Group Team')).toHaveCount(0);
});

test('missing work group in a department change is named without exposing the old id', async ({page}, info) => {
  const state = await setup(page);
  const group = { natureIds: ['n1'], departmentIds: [], identityCategoryIds: [], workGroupIds: ['g1', 'retired-group'] };
  state.rows = [{ id: 'activity-1', name: 'Missing group', visibility: { mode: 'specified', assignmentIds: [], conditionGroups: [group] } }];
  await page.goto('/web/admin?subApp=scoring');
  await edit(page);
  const card = page.locator('.activity-condition-group');
  for (const label of [picker.department, picker.workGroup]) await card.locator('summary').filter({ hasText: label }).click();
  const office = card.getByRole('button', { name: 'Office', exact: true });
  const missing = card.getByRole('button', { name: extension.visibilityGroups.unavailableOption, exact: true });
  for (const accept of [false, true]) {
    await office.click();
    const dialog = page.getByRole('dialog', { name: relations.clearIncompatibleSelection });
    await expect(dialog).toContainText(authorization.dimensionLabel(picker.workGroup, authorization.unavailableReference));
    await expect(dialog).toContainText(authorization.dimensionLabel(authorization.fieldLabels.departmentId, authorization.permissionUnavailable));
    await expect(dialog).not.toContainText(extension.participantScope.unavailable);
    await expect(dialog).not.toContainText('retired-group');
    if (!accept) await page.screenshot({ path: info.outputPath('missing-group-confirm.png'), animations: 'disabled' });
    await dialog.getByRole('button', { name: accept ? relations.clearIncompatibleSelection : picker.cancelSelection, exact: true }).click();
    if (accept) await expect(missing).toHaveCount(0);
    else await expect(missing).toHaveAttribute('aria-pressed', 'true');
    await expect(office).toHaveAttribute('aria-pressed', String(accept));
    await expect(card.getByRole('button', { name: 'Group Office', exact: true })).toHaveAttribute('aria-pressed','true');
    expect(state.writes).toHaveLength(0);
  }
  await save(page);
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].visibility.conditionGroups).toEqual([{ ...group, departmentIds: ['d1'], workGroupIds: ['g1'] }]);
});
