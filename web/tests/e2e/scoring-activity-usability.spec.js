import { test, expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';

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

test('location cards preserve saved GCJ02 points on denial and save browser WGS84 coordinates',async({page},testInfo)=>{
  const state=await setup(page);
  const original={enabled:true,latitude:30.5,longitude:114.3,radiusMeters:200,coordinateType:'gcj02',name:'',address:''};
  state.rows=[{id:'activity-1',name:'Existing place',locationPolicy:original,visibility:{mode:'all',assignmentIds:[]}}];
  await page.addInitScript(()=>{Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(success,failure){if(window.locationTestSuccess)success({coords:{latitude:30.6,longitude:114.4,accuracy:10}});else failure({code:1});}}});});
  await page.goto('/web/admin?subApp=scoring');
  await edit(page);
  await expect(page.getByLabel(extension.location.latitude,{exact:true})).toHaveCount(0);
  await expect(page.getByLabel(extension.location.longitude,{exact:true})).toHaveCount(0);
  await expect(page.getByText(extension.location.legacyPlaceHelp,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:extension.location.useCurrent,exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(extension.location.setupPermissionDenied);
  await save(page);
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].locationPolicy).toEqual(original);
  await edit(page);
  await page.evaluate(()=>{window.locationTestSuccess=true;});
  await page.getByRole('button',{name:extension.location.useCurrent,exact:true}).click();
  await expect(page.locator('.activity-location').getByText(extension.location.unnamedPlace,{exact:true})).toBeVisible();
  await expect(page.locator('.activity-location').locator('dd')).toHaveCount(0);
  await expect(page.getByText(extension.location.legacyPlaceHelp,{exact:true})).toBeVisible();
  await page.screenshot({path:'../tmp/scoring-location-'+testInfo.project.name+'.png',fullPage:true});
  await page.locator('.activity-location').screenshot({path:'../tmp/scoring-location-card-'+testInfo.project.name+'.png'});
  await save(page);
  await expect.poll(()=>state.writes.length).toBe(2);
  expect(state.writes[1].locationPolicy).toEqual({enabled:true,latitude:30.6,longitude:114.4,radiusMeters:200,coordinateType:'wgs84',name:'',address:''});
  await edit(page);
  await expect(page.locator('.activity-location').getByText(extension.location.unnamedPlace,{exact:true})).toBeVisible();
  await expect(page.locator('.activity-location').locator('dd')).toHaveCount(0);
});

for (const scenario of [
  { key:'name', name:'  Main hall  ', address:'  Campus road  ', values:['Main hall','Campus road'] },
  { key:'address', name:'   ', address:'  Campus road  ', values:['Campus road'] },
  { key:'coordinates', name:' ', address:' ', values:[] },
  { key:'same', name:'  Main hall ', address:'Main hall  ', values:['Main hall'] },
  { key:'long', name:'', address:'Long campus address '.repeat(30), values:['Long campus address '.repeat(30).trim()] }
]) {
  test('location display uses available facts without changing saved fields: '+scenario.key,async({page},testInfo)=>{
    const state=await setup(page);
    const original={enabled:true,latitude:30.5,longitude:114.3,radiusMeters:200,coordinateType:'gcj02',name:scenario.name,address:scenario.address};
    state.rows=[{id:'activity-1',name:'Place metadata',locationPolicy:original,visibility:{mode:'all',assignmentIds:[]}}];
    await page.goto('/web/admin?subApp=scoring');
    await edit(page);
    const card=page.locator('.activity-location');
    await expect(card.locator('dd')).toHaveText(scenario.values);
    if (scenario.values.length) await expect(card.locator('dt').first()).toHaveText(scenario.name.trim() ? extension.location.placeName : extension.location.placeAddress);
    await expect(card.getByText(extension.location.unnamedPlace,{exact:true})).toHaveCount(scenario.values.length ? 0 : 1);
    await expect(card.getByText(extension.location.addressMissing,{exact:true})).toHaveCount(0);
    if (!scenario.values.length) await expect(card.getByText(extension.location.legacyPlaceHelp,{exact:true})).toBeVisible();
    for (const value of await card.locator('dd').all()) expect(await value.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
    await card.screenshot({path:'../tmp/scoring-location-facts-'+scenario.key+'-'+testInfo.project.name+'.png'});
    await save(page);
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0].locationPolicy).toEqual(original);
    await edit(page);
    await expect(card.locator('dd')).toHaveText(scenario.values);
  });
}

test('read-only rule users switch activities inside the scorer section without gaining editor actions',async({page})=>{
  await setup(page,['scoring.rules.read']);
  const reads=[];
  await page.route('**/api/listAccessibleScoreActivities',route=>route.fulfill({json:{status:'success',list:[{id:'first',name:'First'},{id:'second',name:'Second'}]}}));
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
