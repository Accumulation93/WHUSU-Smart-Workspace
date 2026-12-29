import { test, expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import controls from '../../src/locales/zh-CN/shared/controlLayout.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';

const assignments = [{id:'assignment-1',assignmentId:'assignment-1',personId:'person-1',name:'Scorer One',department:'Office',identity:'Member',assignmentLabel:'Member Office'}];
const objects = [{id:'object-1',objectId:'object-1',targetKind:'object',name:'Custom exhibit',groupName:'Exhibits',sourceType:'custom'}];
const runtimeProblems = new WeakMap();
test.beforeEach(async ({ page }) => {
  const problems = [];
  runtimeProblems.set(page, problems);
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || /Failed to resolve component|Unhandled error|Invalid vnode/i.test(message.text())) problems.push(message.text());
  });
});
test.afterEach(async ({ page }) => {
  expect(runtimeProblems.get(page), 'The activity and rule pages must render without component resolution or runtime errors').toEqual([]);
  await expect(page.locator('uiswitch')).toHaveCount(0);
});
async function setup(page, kind, candidates = objects) {
  await mockApi(page,{activeContextId:'ctx-assignment'});
  const capabilities = kind==='activity' ? ['scoring.activities.read','scoring.activities.create','scoring.activities.update'] : ['scoring.rules.read','scoring.rules.create','scoring.rules.update'];
  await page.route('**/api/getCurrentAuthorizationAccess',route=>route.fulfill({json:{status:'success',mode:'enforced',organizationId:'org-1',contextId:'ctx-assignment',role:'user',capabilities,grantedCapabilities:capabilities}}));
  const state={saved:null,rules:[],writes:[],reads:0,candidateRequests:[]};
  await page.route('**/api/listScoreActivities',route=>{state.reads++;return route.fulfill({json:{status:'success',list:state.saved?[state.saved]:[]}});});
  await page.route('**/api/getScoreActivityCandidates',route=>{state.candidateRequests.push(route.request().postDataJSON());return route.fulfill({json:{status:'success',assignments}});});
  await page.route('**/api/getScoreObjectCandidates',route=>route.fulfill({json:{status:'success',types:['hr.departments'],items:route.request().postDataJSON().sourceType?[{sourceType:'hr.departments',sourceId:'department-1',name:'Source department'}]:[],hasMore:false,nextAfter:''}}));
  await page.route('**/api/saveScoreActivity',route=>{const body=route.request().postDataJSON();state.writes.push(body);state.saved={...body,id:'activity-1'};return route.fulfill({json:{status:'success',id:'activity-1'}});});
  await page.route('**/api/listAccessibleScoreActivities',route=>route.fulfill({json:{status:'success',list:[{id:'activity-1',name:'Object activity',targetKind:'object'}]}}));
  await page.route('**/api/listRateRules',route=>{state.reads++;return route.fulfill({json:{status:'success',rules:state.rules,configurationCandidates:{departments:[],identities:[],assignmentNatures:[],templates:[{id:'template-1',name:'Template'}],objects:candidates,assignments}}});});
  await page.route('**/api/saveRateRule',route=>{const body=route.request().postDataJSON();state.writes.push(body);state.rules=[{...body,id:'rule-1'}];return route.fulfill({json:{status:'success'}});});
  return state;
}

test('object options remain full selection cards and object fields align while long descriptions grow',async({page},testInfo)=>{
  await setup(page,'activity');
  await page.route('**/api/getScoreObjectCandidates',route=>route.fulfill({json:{status:'success',types:['hr.departments'],items:route.request().postDataJSON().sourceType?[{sourceType:'hr.departments',sourceId:'department-1',name:'Long system object name '.repeat(5),groupName:'Exhibition objects',description:'Details describing the object and its purpose. '.repeat(5)}]:[],hasMore:false,nextAfter:''}}));
  await page.goto('/web/admin?subApp=scoring');
  await page.getByRole('combobox',{name:extension.targetKind,exact:true}).selectOption('object');
  await page.getByRole('button',{name:extension.chooseSystemObjects,exact:true}).click();
  await page.getByRole('combobox',{name:extension.chooseSourceType,exact:true}).selectOption('hr.departments');
  const dialog=page.getByRole('dialog');
  const option=dialog.locator('.object-option');
  const normal=await option.evaluate(element=>{const style=getComputedStyle(element);return {border:parseFloat(style.borderLeftWidth),background:style.backgroundColor,borderColor:style.borderLeftColor,width:element.getBoundingClientRect().width,parent:element.parentElement.clientWidth,overflow:element.scrollWidth>element.clientWidth};});
  expect(normal.border).toBeGreaterThanOrEqual(1);
  expect(normal.overflow).toBe(false);
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed','true');
  const selected=await option.evaluate(element=>{const style=getComputedStyle(element);return {background:style.backgroundColor,borderColor:style.borderLeftColor};});
  expect(selected.background).not.toBe(normal.background);
  expect(selected.borderColor).not.toBe(normal.borderColor);
  await dialog.screenshot({path:'../tmp/scoring-object-picker-'+testInfo.project.name+'.png'});
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed','false');
  await option.click();
  await dialog.getByRole('button',{name:picker.confirm,exact:true}).click();
  await page.getByRole('button',{name:extension.createObject,exact:true}).click();
  const object=page.locator('article.activity-row').last();
  const description=object.getByLabel(extension.objectDescription,{exact:true});
  await description.fill(Array.from({length:12},(_,index)=>'Description line '+index).join('\n'));
  const geometry=await object.evaluate(element=>{const rect=element.getBoundingClientRect(),css=getComputedStyle(element);return {available:element.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight),fields:[...element.querySelectorAll('input,textarea')].map(field=>{const box=field.getBoundingClientRect();return {left:box.left-rect.left,width:box.width,top:box.top,bottom:box.bottom};}),textarea:{height:element.querySelector('textarea').clientHeight,content:element.querySelector('textarea').scrollHeight}};});
  for(const field of geometry.fields) expect(field.width).toBeGreaterThanOrEqual(geometry.available-2);
  expect(new Set(geometry.fields.map(field=>Math.round(field.left))).size).toBe(1);
  for(let index=1;index<geometry.fields.length;index++)expect(geometry.fields[index].top).toBeGreaterThan(geometry.fields[index-1].bottom);
  await object.screenshot({path:'../tmp/scoring-object-fields-'+testInfo.project.name+'.png'});
  expect(geometry.textarea.content).toBeLessThanOrEqual(geometry.textarea.height+1);
});

test('temporary custom and system objects survive toggles but stay out of a people activity', async ({ page }, info) => {
  const state = await setup(page, 'activity');
  await page.goto('/web/admin?subApp=scoring');
  const kind = page.getByRole('combobox', { name: extension.targetKind, exact: true });
  await page.getByLabel(ui.copy_a782814703, { exact: true }).fill('People activity');
  await kind.selectOption('object');
  await page.getByRole('button', { name: extension.createObject, exact: true }).click();
  await page.getByLabel(extension.objectName, { exact: true }).fill('Local example');
  await page.getByRole('button', { name: extension.chooseSystemObjects, exact: true }).click();
  await page.getByRole('combobox', { name: extension.chooseSourceType, exact: true }).selectOption('hr.departments');
  await page.getByRole('dialog').locator('.object-option').click();
  await page.getByRole('dialog').getByRole('button', { name: picker.confirm, exact: true }).click();
  await kind.selectOption('person');
  await expect(page.locator('.activity-object-card')).toHaveCount(0);
  await kind.selectOption('object');
  await expect(page.locator('.activity-object-card')).toHaveCount(2);
  await expect(page.locator('.activity-object-card').first()).toContainText('Local example');
  await expect(page.locator('.activity-object-card').last()).toContainText('Source department');
  await kind.selectOption('person');
  await page.getByRole('button', { name: ui.copy_189d8358eb, exact: true }).click();
  await expect(page.locator('.activity-row')).toContainText('People activity');
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({ targetKind: 'person', objects: [] });
  expect(state.reads).toBeGreaterThan(1);
  await page.locator('.activity-row').screenshot({ path: info.outputPath('person.png'), scale: 'css' });
});

test('switching to people cannot silently erase an existing activity object', async ({ page }, info) => {
  const state = await setup(page, 'activity');
  state.saved = { id:'activity-1', name:'Exhibits', targetKind:'object', objects, visibility:{mode:'all',assignmentIds:[]} };
  await page.goto('/web/admin?subApp=scoring');
  await page.getByRole('button', { name: extension.activityActions.edit, exact: true }).click();
  const kind = page.getByRole('combobox', { name: extension.targetKind, exact: true });
  await kind.selectOption('person');
  const submit = page.getByRole('button', { name: ui.copy_189d8358eb, exact: true });
  await submit.click();
  await expect(page.getByText(extension.removeObjectsBeforePerson, { exact: true })).toBeVisible();
  expect(state.writes).toHaveLength(0);
  await submit.locator('xpath=ancestor::form').screenshot({ path: info.outputPath('keep-object.png'), scale: 'css' });
  await kind.selectOption('object');
  await expect(page.getByText(extension.removeObjectsBeforePerson, { exact: true })).toHaveCount(0);
  await expect(page.locator('.activity-object-card')).toContainText('Custom exhibit');
  await submit.click();
  await expect(page.locator('.activity-object-card')).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({ targetKind: 'object', objects });
});

test('object activity saves custom and system targets, selected visibility without location then rereads',async({page},testInfo)=>{
  const state=await setup(page,'activity');
  await page.goto('/web/admin?subApp=scoring');
  await page.getByLabel(ui.copy_a782814703,{exact:true}).fill('Object activity');
  await page.getByRole('combobox',{name:extension.targetKind,exact:true}).selectOption('object');
  await page.getByRole('button',{name:extension.createObject,exact:true}).click();
  await page.getByLabel(extension.objectName,{exact:true}).fill('Custom exhibit');
  await page.getByLabel(extension.objectGroupOptional,{exact:true}).fill('Exhibits');
  await page.getByRole('button',{name:extension.chooseSystemObjects,exact:true}).click();
  await page.getByRole('combobox',{name:extension.chooseSourceType,exact:true}).selectOption('hr.departments');
  await page.getByRole('dialog').locator('.object-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  const systemCard=page.locator('.activity-object-card').filter({hasText:'Source department'});
  await expect(systemCard.locator('input')).toHaveCount(0);
  await systemCard.getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(systemCard.getByLabel(extension.objectName,{exact:true})).toBeDisabled();
  await page.getByRole('combobox',{name:extension.visibility,exact:true}).selectOption('specified');
  await page.getByRole('button',{name:extension.visibilityGroups.chooseAssignments,exact:true}).click();
  await page.getByRole('dialog').locator('.personnel-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect(page.getByRole('switch',{name:extension.location.enabled,exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:ui.copy_189d8358eb,exact:true}).click();
  await expect(page.locator('.activity-row').filter({has:page.getByRole('button',{name:extension.activityActions.edit,exact:true})})).toContainText('Object activity');
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({targetKind:'object',objects:[{name:'Custom exhibit',groupName:'Exhibits'},{name:'Source department',sourceType:'hr.departments',sourceId:'department-1'}],visibility:{mode:'specified',assignmentIds:['assignment-1']},locationPolicy:{enabled:false}});
  await page.locator('.activity-row').getByRole('button',{name:extension.activityActions.edit,exact:true}).click();
  await expect(page.locator('.activity-object-fields')).toHaveCount(0);
  await page.locator('.activity-object-card').first().getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(page.getByLabel(extension.objectName,{exact:true}).first()).toHaveValue('Custom exhibit');
  await expect(page.getByLabel(extension.location.radius,{exact:true})).toHaveCount(0);
  await expect(page.getByRole('combobox',{name:extension.visibility,exact:true})).toHaveValue('specified');
  await expect(page.locator('.readonly-person-table')).toContainText('Scorer One');
  await expect(page.locator('.readonly-person-table')).toContainText('Member');
  await expect(page.locator('.readonly-person-table')).toContainText('Office');
  expect(state.candidateRequests.at(-1)).toEqual({activityId:'activity-1'});
  expect(state.reads).toBeGreaterThanOrEqual(2);
  const widths = await page.getByLabel(extension.objectName,{exact:true}).evaluateAll(inputs => inputs.map(input => {
    const article = input.closest('article');
    const style = getComputedStyle(article);
    const available = article.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { width:input.getBoundingClientRect().width, available };
  }));
  expect(widths).toHaveLength(1);
  for (const item of widths) expect(item.width).toBeGreaterThanOrEqual(item.available - 2);
  await page.screenshot({path:testInfo.outputPath('activity-object-editor.png'),fullPage:true});
});

test('rule-only work role selects scoring assignments and object scope and rereads saved rule',async({page},testInfo)=>{
  const state=await setup(page,'rules');
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await page.getByRole('combobox',{name:extension.scorerScope,exact:true}).selectOption('assignments');
  await page.getByRole('button',{name:extension.chooseScorers,exact:true}).click();
  await page.getByRole('dialog').locator('.personnel-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await page.getByRole('button',{name:extension.addObjectScopeRule,exact:true}).click();
  await page.getByLabel(extension.objectScopeField,{exact:true}).selectOption('specific_objects');
  await expect(page.getByRole('switch',{name:ui.copy_6a286f4221,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:extension.addObjectScope,exact:true})).toBeVisible();
  await expect(page.getByText(ui.copy_7616809fea,{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:extension.chooseObjects,exact:true}).click();
  await page.getByRole('dialog').locator('.object-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await page.getByRole('button',{name:ui.copy_104a8f33bb,exact:true}).click();
  await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7,{exact:true}).selectOption('template-1');
  await page.getByRole('button',{name:ui.saveScorerCategory,exact:true}).click();
  await expect(page.locator('article[role="checkbox"]')).toHaveCount(1);
  await expect(page.locator('.category-list .category-role')).toHaveText([ui.copy_b9b9929aee, extension.targets]);
  await expect(page.locator('.category-list .category-scope strong').filter({ hasText: extension.specifiedObjects })).toHaveText(extension.specifiedObjects);
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({activityId:'activity-1',scorerSelection:'assignments',scorerAssignmentIds:['assignment-1'],clauses:[{scopeType:'specific_objects',objectIds:['object-1'],templateConfigs:[{templateId:'template-1'}]}]});
  await page.locator('article[role="checkbox"]').getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(page.getByRole('combobox',{name:extension.scorerScope,exact:true})).toHaveValue('assignments');
  await expect(page.getByText('Scorer One',{exact:true}).first()).toBeVisible();
  await expect(page.locator('.readonly-person-table').first()).toContainText('Member');
  await expect(page.locator('.readonly-person-table').first()).toContainText('Office');
  await expect(page.getByText('Custom exhibit',{exact:true}).first()).toBeVisible();
  expect(state.reads).toBeGreaterThanOrEqual(2);
  await expect(page.locator('article[role="checkbox"]')).toContainText(extension.objectScopeRuleCount.replace('{count}',1));
  await expect(page.getByText(ui.copy_ec62916da5,{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:ui.copy_80708ed559,exact:true})).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath('rule-object-editor.png'),fullPage:true});
});

test('object editors open one at a time and collapsed cards preserve draft fields through save and reread',async({page},testInfo)=>{
  const state=await setup(page,'activity');
  state.saved={id:'activity-1',name:'Objects',targetKind:'object',objects:[{id:'first',sourceType:'custom',name:'First object',groupName:'',description:'First description'},{id:'second',sourceType:'custom',name:'Second object',groupName:'Gallery',description:'Second description'}],visibility:{mode:'all',assignmentIds:[]},locationPolicy:{enabled:false}};
  await page.goto('/web/admin?subApp=scoring');
  await page.locator('article.activity-row:not(.activity-object-card)').getByRole('button',{name:extension.activityActions.edit,exact:true}).click();
  const cards=page.locator('.activity-object-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('input,textarea')).toHaveCount(0);
  await expect(cards.first().locator('.chip')).toHaveCount(0);
  await expect(cards.nth(1).locator('.chip')).toHaveText('Gallery');
  await cards.first().screenshot({path:'../tmp/scoring-object-summary-'+testInfo.project.name+'.png'});
  await cards.first().getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await cards.first().getByLabel(extension.objectDescription,{exact:true}).fill('Changed description');
  await cards.nth(1).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(cards.first().locator('textarea')).toHaveCount(0);
  await expect(page.locator('.activity-object-fields')).toHaveCount(1);
  await cards.first().getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(cards.first().getByLabel(extension.objectDescription,{exact:true})).toHaveValue('Changed description');
  await cards.first().getByRole('button',{name:ui.copy_5fd0089e2a,exact:true}).click();
  await expect(page.locator('.activity-object-fields')).toHaveCount(0);
  await page.getByRole('button',{name:ui.copy_189d8358eb,exact:true}).click();
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].objects[0].description).toBe('Changed description');
  await page.locator('article.activity-row:not(.activity-object-card)').getByRole('button',{name:extension.activityActions.edit,exact:true}).click();
  await expect(page.locator('.activity-object-fields')).toHaveCount(0);
  await cards.first().getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(cards.first().getByLabel(extension.objectDescription,{exact:true})).toHaveValue('Changed description');
});

test('object group selection keeps the ungrouped key in a saved scoring rule',async({page},info)=>{
  const state=await setup(page,'rules',[...objects,{id:'object-2',name:'Other',groupName:''}]);
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await page.getByRole('combobox',{name:extension.scorerScope,exact:true}).selectOption('assignments');
  await page.getByRole('button',{name:extension.chooseScorers,exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.locator('.personnel-option').click();
  await expect(dialog.locator('.personnel-option')).toHaveCSS('border-top-color','rgb(37, 99, 235)');
  await dialog.getByRole('button',{name:picker.expandSelected,exact:true}).click();
  await expect(dialog.locator('.selection-chosen')).toContainText('Scorer One');
  await dialog.screenshot({path:info.outputPath('personnel-selected.png'),scale:'css'});
  await dialog.getByRole('button',{name:picker.confirm,exact:true}).click();
  await page.getByRole('button',{name:extension.addObjectScopeRule,exact:true}).click();
  await page.getByLabel(extension.objectScopeField,{exact:true}).selectOption('object_groups');
  await page.getByRole('button',{name:extension.chooseObjectGroups,exact:true}).click();
  await dialog.getByRole('button',{name:extension.noGroup,exact:true}).click();
  await dialog.getByRole('button',{name:picker.expandSelected,exact:true}).click();
  await dialog.screenshot({path:info.outputPath('empty-group.png'),scale:'css'});
  await dialog.getByRole('button',{name:controls.confirmSelection,exact:true}).click();
  await page.getByRole('button',{name:ui.copy_104a8f33bb,exact:true}).click();
  await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7,{exact:true}).selectOption('template-1');
  await page.getByRole('button',{name:ui.saveScorerCategory,exact:true}).click();
  await expect(page.locator('article[role="checkbox"]')).toHaveCount(1);
  expect(state.writes[0].clauses[0]).toMatchObject({scopeType:'object_groups',groupNames:['']});
  expect(state.reads).toBeGreaterThan(1);
});


test('retired objects remain individually removable without losing live selections', async ({page}) => {
  const state = await setup(page,'rules');
  state.rules = [{ id:'rule-1',scorerSelection:'assignments',scorerAssignmentIds:['assignment-1'],
    clauses:[{scopeType:'specific_objects',objectIds:['retired-object','object-1'],templateConfigs:[{templateId:'template-1',templateName:'Template',weight:1}]}] }];
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const edit = page.getByRole('button',{name:ui.copy_e040ae3016,exact:true});
  await edit.last().click();
  await edit.first().click();
  await page.getByRole('button',{name:extension.chooseObjects,exact:true}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toHaveText(extension.participantScope.unavailable);
  await expect(dialog).not.toContainText('retired-object');
  const confirm = dialog.getByRole('button',{name:picker.confirm,exact:true});
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('no matches');
  await dialog.getByRole('button',{name:extension.visibilityGroups.remove,exact:true}).click();
  await expect(confirm).toBeEnabled();
  await dialog.getByRole('textbox').clear();
  await expect(dialog.locator('.object-option')).toHaveAttribute('aria-pressed','true');
  await confirm.click();
  await expect(page.getByRole('button',{name:extension.chooseObjects,exact:true}).locator('..').locator('.rule-scroll .chip')).toHaveText(['Custom exhibit']);
  await page.getByRole('button',{name:extension.saveObjectScope,exact:true}).click();
  await page.getByRole('button',{name:ui.saveScorerCategory,exact:true}).click();
  await expect.poll(() => state.writes[0]?.clauses[0]?.objectIds).toEqual(['object-1']);
  await expect(page.locator('.rule-scroll').getByText(extension.targetUnavailable,{exact:true})).toHaveCount(0);
});

const sourceDepartments = [{id:'d',name:'East'},{id:'e',name:'West'},{id:'f',name:'North'}];
const sourceGroups = sourceDepartments.map(row=>({id:'g-'+row.id,name:'Team',departmentId:row.id}));
const groupSources = sourceGroups.slice(0,2).map(group=>({sourceType:'hr.workGroups',sourceId:group.id,name:group.name}));

test('system groups from a newer source list remain visible without a department constraint',async({page})=>{
  const state=await setup(page,'activity');
  state.saved={id:'activity-1',name:'Object activity',targetKind:'object',objects:[
    {...groupSources[0],id:'a',description:'',groupName:'Exhibits'}
  ]};
  await page.route('**/api/getScoreActivityCandidates',route=>route.fulfill({json:{status:'success',assignments:[],
    dictionaries:{departments:sourceDepartments,workGroups:sourceGroups.slice(0,1)}}}));
  await page.route('**/api/getScoreObjectCandidates',route=>route.fulfill({json:{status:'success',
    types:['hr.workGroups'],items:route.request().postDataJSON().sourceType?groupSources:[],hasMore:false}}));
  await page.goto('/web/admin?subApp=scoring');
  await page.getByRole('button',{name:extension.activityActions.edit,exact:true}).click();
  await expect(page.locator('.activity-object-card').first()).toContainText('East');
  await page.getByRole('button',{name:extension.chooseSystemObjects,exact:true}).click();
  const source=page.getByRole('combobox',{name:extension.chooseSourceType,exact:true});
  const dialog=page.getByRole('dialog');
  const filter=dialog.locator('.selection-filter select');
  const cards=dialog.locator('.object-option');
  for (let i=0;i<2;i++) {
    await source.selectOption('hr.workGroups');
    await expect(filter).toHaveValue('');
    await expect(cards).toHaveCount(2);
    await filter.selectOption('d');
    await expect(cards).toHaveCount(1);
    await expect(dialog.locator('.selection-filter .wrapping-select-value')).toHaveText('East');
    await expect(cards.locator('.list-row-title')).toHaveText('Team');
    await expect(cards.locator('.chip-blue')).toHaveCount(0);
    await dialog.locator('.dialog-footer .btn-secondary').click();
    await expect(dialog).toHaveCount(0);
  }
});

test('activity work group sources retain their department without changing the saved object group',async({page})=>{
  const state=await setup(page,'activity');
  const workGroups=[{...sourceGroups[0],name:'East · Team'}, {...sourceGroups[0],id:'plain'}, {...sourceGroups[1],name:'West · Team'}];
  const sources=workGroups.map(row=>({sourceType:'hr.workGroups',sourceId:row.id,name:row.name}));
  const qualified=picker.groupWithDepartment('Team','');
  state.saved={id:'activity-1',name:'Object activity',targetKind:'object',objects:[
    {...sources[0],id:'a',description:'',groupName:'Exhibits'}
  ]};
  await page.route('**/api/getScoreActivityCandidates',route=>route.fulfill({json:{status:'success',assignments:[],
    dictionaries:{departments:sourceDepartments,workGroups}}}));
  await page.route('**/api/getScoreObjectCandidates',route=>route.fulfill({json:{status:'success',
    types:['hr.workGroups'],items:route.request().postDataJSON().sourceType?sources:[],hasMore:false}}));
  await page.goto('/web/admin?subApp=scoring');
  await page.getByRole('button',{name:extension.activityActions.edit,exact:true}).click();
  const draft=page.locator('.activity-object-card');
  await expect(draft.first()).toContainText('East');
  await expect(draft.first().locator('.list-row-title')).toHaveText(qualified);
  await page.getByRole('button',{name:extension.chooseSystemObjects,exact:true}).click();
  const source=page.getByRole('combobox',{name:extension.chooseSourceType,exact:true});
  await source.selectOption('hr.workGroups');
  const dialog=page.getByRole('dialog');
  const filter=dialog.locator('.selection-filter select');
  await expect(filter.locator('option')).toHaveCount(3);
  await filter.selectOption('e');
  const cards=dialog.locator('.object-option');
  await expect(cards).toHaveCount(1);
  await expect(dialog.locator('.selection-filter .wrapping-select-value')).toHaveText('West');
  await expect(cards.locator('.list-row-title')).toHaveText('Team');
  await expect(cards.locator('.chip-blue')).toHaveCount(0);
  await cards.click();
  await dialog.locator('.dialog-footer .btn-secondary').click();
  await expect(draft).toHaveCount(1);
  await source.selectOption('hr.workGroups');
  await expect(cards.locator('.list-row-title')).toHaveText([qualified,'Team','Team']);
  await dialog.getByRole('textbox').fill(sources[2].name);
  await expect(cards).toHaveCount(1);
  await expect(cards.last()).toHaveAttribute('aria-pressed','false');
  await cards.last().click();
  await dialog.getByRole('button',{name:picker.expandSelected,exact:true}).click();
  await expect(dialog.locator('.selection-chosen strong')).toHaveText('Team');
  await expect(dialog.locator('.selection-chosen .selection-group.chip-blue')).toHaveText('West');
  await dialog.getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect(draft).toHaveCount(2);
  await expect(draft.first()).toContainText('Exhibits');
  await expect(draft.last()).toContainText('West');
  await expect(draft.last().locator('.list-row-title')).toHaveText('Team');
  await page.locator('form button[type=submit]').click();
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].objects[0].groupName).toBe('Exhibits');
  expect(state.writes[0].objects[0].name).toBe(sources[0].name);
  expect(state.writes[0].objects[1]).toEqual({...sources[2],description:'',groupName:''});
});

test('long department and group filters keep the first object visible on a narrow screen', async ({ page }) => {
  await setup(page, 'rules');
  const department = 'PlanningAndPublicityCommunicationsAndEventsDepartment';
  const choices = groupSources.map((row, i) => ({ ...row, id: 'o' + i, objectId: 'o' + i, groupName: i ? 'B' : 'A' }));
  await page.route('**/api/listRateRules', route => route.fulfill({ json: { status: 'success', rules: [], configurationCandidates: {
    departments: [{ id: 'd', name: department }, sourceDepartments[1]], workGroups: sourceGroups, identities: [], assignmentNatures: [], assignments,
    templates: [{ id: 'template-1', name: 'Template' }], objects: [...choices, ...objects] } } }));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await page.getByRole('button', { name: extension.addObjectScopeRule, exact: true }).click();
  await page.getByLabel(extension.objectScopeField, { exact: true }).selectOption('specific_objects');
  const open = page.getByRole('button', { name: extension.chooseObjects, exact: true });
  await open.click();
  const dialog = page.getByRole('dialog');
  const filters = dialog.locator('.selection-filter select');
  const cards = dialog.locator('.object-option');
  await filters.first().selectOption('d');
  await filters.last().selectOption('A');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.chip-blue')).toHaveText(department);
  await expect(cards).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('textbox').fill('Team');
  const buttons = dialog.locator('.selection-bar .selection-actions button');
  await buttons.first().focus();
  await page.keyboard.press('Enter');
  await expect(cards).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(buttons.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cards).toHaveAttribute('aria-pressed', 'false');
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cards).toBeFocused();
  await cards.click();
  await dialog.locator('.selection-footer .btn-primary').click();
  await open.click();
  await expect(dialog.getByRole('textbox')).toHaveValue('');
  await expect(filters.first()).toHaveValue('');
  await expect(filters.last()).toHaveValue('');
  await expect(cards.first()).toHaveAttribute('aria-pressed', 'true');
});

test('specific objects keep independent department and activity group filters for same-name sources',async({page})=>{
  await setup(page,'rules');
  const choices=groupSources.map((row,index)=>({...row,name:sourceDepartments[index].name+' · Team',id:'o'+index,objectId:'o'+index,groupName:index?'B':'A'}));
  await page.route('**/api/listRateRules',route=>route.fulfill({json:{status:'success',rules:[],configurationCandidates:{
    departments:sourceDepartments,workGroups:sourceGroups,identities:[],assignmentNatures:[],assignments,
    templates:[{id:'template-1',name:'Template'}],objects:[...choices,...objects]}}}));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await page.getByRole('button',{name:extension.addObjectScopeRule,exact:true}).click();
  await page.getByLabel(extension.objectScopeField,{exact:true}).selectOption('specific_objects');
  const open=page.getByRole('button',{name:extension.chooseObjects,exact:true});
  await open.click();
  const dialog=page.getByRole('dialog');
  const filters=dialog.locator('.selection-filter select');
  const cards=dialog.locator('.object-option');
  await expect(filters).toHaveCount(2);
  await expect(filters.first().locator('option')).toHaveCount(3);
  await filters.first().selectOption('e');
  await filters.last().selectOption('A');
  await expect(cards).toHaveCount(0);
  await filters.last().selectOption('B');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('West');
  await cards.click();
  await dialog.getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect(open.locator('..')).toContainText('West');
  await expect(open.locator('..').locator('.work-group-label strong')).toHaveText('Team');
  await open.click();
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(1)).toHaveAttribute('aria-pressed','true');
  await dialog.locator('.dialog-footer .btn-secondary').click();
});
