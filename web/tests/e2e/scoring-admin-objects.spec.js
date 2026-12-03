import { test, expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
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
async function setup(page, kind) {
  await mockApi(page,{activeContextId:'ctx-assignment'});
  const capabilities = kind==='activity' ? ['scoring.activities.read','scoring.activities.create','scoring.activities.update'] : ['scoring.rules.read','scoring.rules.create','scoring.rules.update'];
  await page.route('**/api/getCurrentAuthorizationAccess',route=>route.fulfill({json:{status:'success',mode:'enforced',organizationId:'org-1',contextId:'ctx-assignment',role:'user',capabilities,grantedCapabilities:capabilities}}));
  const state={saved:null,rules:[],writes:[],reads:0,candidateRequests:[]};
  await page.route('**/api/listScoreActivities',route=>{state.reads++;return route.fulfill({json:{status:'success',list:state.saved?[state.saved]:[]}});});
  await page.route('**/api/getScoreActivityCandidates',route=>{state.candidateRequests.push(route.request().postDataJSON());return route.fulfill({json:{status:'success',assignments}});});
  await page.route('**/api/getScoreObjectCandidates',route=>route.fulfill({json:{status:'success',types:['hr.departments'],items:route.request().postDataJSON().sourceType?[{sourceType:'hr.departments',sourceId:'department-1',name:'Source department'}]:[],hasMore:false,nextAfter:''}}));
  await page.route('**/api/saveScoreActivity',route=>{const body=route.request().postDataJSON();state.writes.push(body);state.saved={...body,id:'activity-1'};return route.fulfill({json:{status:'success',id:'activity-1'}});});
  await page.route('**/api/listAccessibleScoreActivities',route=>route.fulfill({json:{status:'success',list:[{id:'activity-1',name:'Object activity',targetKind:'object'}]}}));
  await page.route('**/api/listRateRules',route=>{state.reads++;return route.fulfill({json:{status:'success',rules:state.rules,configurationCandidates:{departments:[],identities:[],assignmentNatures:[],templates:[{id:'template-1',name:'Template'}],objects,assignments}}});});
  await page.route('**/api/saveRateRule',route=>{const body=route.request().postDataJSON();state.writes.push(body);state.rules=[{...body,id:'rule-1'}];return route.fulfill({json:{status:'success'}});});
  return state;
}

test('object activity saves custom and system targets, selected visibility and location then rereads',async({page},testInfo)=>{
  const state=await setup(page,'activity');
  await page.goto('/web/admin?subApp=scoring');
  await page.getByLabel(ui.copy_a782814703,{exact:true}).fill('Object activity');
  await page.getByRole('combobox',{name:extension.targetKind,exact:true}).selectOption('object');
  await page.getByRole('button',{name:extension.createObject,exact:true}).click();
  await page.getByLabel(extension.objectName,{exact:true}).fill('Custom exhibit');
  await page.getByLabel(extension.objectGroup,{exact:true}).fill('Exhibits');
  await page.getByRole('button',{name:extension.chooseSystemObjects,exact:true}).click();
  await page.getByRole('combobox',{name:extension.chooseSourceType,exact:true}).selectOption('hr.departments');
  await page.getByRole('dialog').locator('.object-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect(page.getByLabel(extension.objectName,{exact:true}).nth(1)).toBeDisabled();
  await page.getByRole('combobox',{name:extension.visibility,exact:true}).selectOption('specified');
  await page.getByRole('button',{name:extension.visibilityAssignments,exact:true}).click();
  await page.getByRole('dialog').locator('.personnel-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await page.getByRole('switch',{name:extension.location.enabled,exact:true}).check();
  await page.getByLabel(extension.location.latitude,{exact:true}).fill('30');
  await page.getByLabel(extension.location.longitude,{exact:true}).fill('114');
  await page.getByLabel(extension.location.radius,{exact:true}).fill('250');
  await page.getByRole('button',{name:ui.copy_189d8358eb,exact:true}).click();
  await expect(page.locator('.activity-row').filter({has:page.getByRole('button',{name:ui.copy_e040ae3016,exact:true})})).toContainText('Object activity');
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({targetKind:'object',objects:[{name:'Custom exhibit',groupName:'Exhibits'},{name:'Source department',sourceType:'hr.departments',sourceId:'department-1'}],visibility:{mode:'specified',assignmentIds:['assignment-1']},locationPolicy:{enabled:true,latitude:30,longitude:114,radiusMeters:250}});
  await page.locator('.activity-row').getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(page.getByLabel(extension.objectName,{exact:true}).first()).toHaveValue('Custom exhibit');
  await expect(page.getByLabel(extension.location.radius,{exact:true})).toHaveValue('250');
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
  expect(widths).toHaveLength(2);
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
  await expect(page.getByText(extension.objectCompleteRequiredHelp,{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:extension.addObjectScope,exact:true})).toBeVisible();
  await expect(page.getByText(ui.copy_4cf8cbfee4,{exact:true})).toHaveCount(0);
  await expect(page.getByText(ui.copy_7616809fea,{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:extension.chooseObjects,exact:true}).click();
  await page.getByRole('dialog').locator('.object-option').click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await page.getByRole('button',{name:ui.copy_104a8f33bb,exact:true}).click();
  await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7,{exact:true}).selectOption('template-1');
  await page.getByRole('button',{name:ui.saveScorerCategory,exact:true}).click();
  await expect(page.locator('article[role="checkbox"]')).toHaveCount(1);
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
