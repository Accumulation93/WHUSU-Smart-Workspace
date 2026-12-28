import { test, expect } from '@playwright/test';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import scoreCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';
import personnelCopy from '../../src/locales/zh-CN/shared/personnelPicker.js';
import { sessionPayload } from './fixtures.js';
import authorization from '../../src/locales/zh-CN/shared/authorization.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';

const batch = authorization.configurationCopy.batch;
const activities = [{id:'people',name:'人员活动',isCurrent:true,targetKind:'person'}, {id:'objects',name:'场地评价',targetKind:'object'}];
async function mock(page) {
  const calls = [];
  await page.route('**/api/**', async route => {
    const name = new URL(route.request().url()).pathname.replace('/api/', '');
    const body = route.request().postDataJSON() || {};
    calls.push({name,body});
    let result = {status:'success'};
    if(name === 'auth/contexts') result = sessionPayload();
    if(name === 'getMyAdminPermissions') result = {status:'success',organizationId:'org-1',permissions:{}};
    if(name === 'getCurrentAuthorizationAccess') result = {status:'success',mode:'shadow',organizationId:'org-1',contextId:'ctx-assignment',role:'user',capabilities:[],grantedCapabilities:[]};
    if(name === 'listAccessibleScoreActivities') result.list = activities;
    if(name === 'getRateTargets') result = {status:'success',currentActivity:activities.find(item=>item.id===body.activityId),scorer:{id:'scorer'},rule:{id:'rule'},targets:[body.activityId === 'objects' ? {id:'object-1',objectId:'object-1',targetKind:'object',name:'报告厅',groupName:'场地'} : {id:'person-1',assignmentId:'assignment-1',name:'成员甲',identity:'成员'}]};
    if(name === 'getPublicResults' || name === 'getPublicMeritList') result = {status:'not_published'};
    if(name === 'getScoreFormData') result = {status:'success',readOnly:false,scorer:{assignmentId:'assignment',name:'评分人'},target:{id:'object-1',objectId:'object-1',targetKind:'object',name:'报告厅'},currentActivity:{...activities[1],locationPolicy:{enabled:true,radiusMeters:200}},rule:{id:'rule',templateConfigSignature:'sig'},templateBundle:{templates:[],questions:[{id:'t_1',templateId:'t',templateName:'评价',templateWeight:1,questionIndex:1,question:'满意程度',minValue:0,startValue:0,maxValue:10,stepValue:1,score:''}]}};
    await route.fulfill({contentType:'application/json',body:JSON.stringify(result)});
  });
  return calls;
}

test('活动切换只改变浏览活动，对象入口携带活动编号', async ({page}) => {
  const calls = await mock(page);
  await page.goto('/web/scoring/tasks');
  await expect(page.getByText('成员甲', {exact:true})).toBeVisible();
  await page.getByLabel(extension.activitySelect).selectOption('objects');
  await expect(page.getByText('报告厅', {exact:true})).toBeVisible();
  await expect(page.getByText('成员甲', {exact:true})).toHaveCount(0);
  await page.locator('.target-card').click();
  await expect(page).toHaveURL(/activityId=objects/);
  await expect(page.locator('.score-input')).toHaveCount(1);
  expect(calls.some(call=>call.name==='setCurrentScoreActivity')).toBe(false);
  expect(calls.filter(call=>call.name==='getScoreFormData').at(-1).body.activityId).toBe('objects');
});

test('旧活动不读取位置，拒绝时保留答案，重新提交不携带坐标', async ({page}, testInfo) => {
  const calls = await mock(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {get(){ window.locationAttempt++; return undefined; }});
    window.locationAttempt = 0;
  });
  await page.route('**/api/submitScoreRecord', async route => {
    calls.push({name:'submitScoreRecord',body:route.request().postDataJSON()});
    await route.fulfill({json:{status:'scoring_location_required'}});
  }, {times:1});
  await page.goto('/web/scoring/fill/object-1?activityId=objects');
  await page.locator('.score-input').fill('8');
  await page.getByRole('button',{name:scoreCopy.copy_4d39b37cc5,exact:true}).click();
  await expect(page.getByRole('dialog').getByText(feedback.writeRejected,{exact:true})).toBeInViewport();
  await expect(page.getByText(extension.location.submitHelp)).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath('score-without-location.png'),fullPage:true});
  await expect(page.locator('.score-input')).toHaveValue('8');
  expect(calls.filter(call=>call.name==='submitScoreRecord')).toHaveLength(1);
  expect(await page.evaluate(()=>window.locationAttempt)).toBe(0);
  await page.getByRole('dialog').locator('.dialog-footer button').click();
  await page.getByRole('button',{name:scoreCopy.copy_4d39b37cc5,exact:true}).click();
  await expect(page).toHaveURL(/scoring\/tasks/);
  const attempts = calls.filter(call=>call.name==='submitScoreRecord');
  expect(attempts).toHaveLength(2);
  for (const {body} of attempts) expect(body).not.toHaveProperty('location');
  expect(await page.evaluate(()=>window.locationAttempt)).toBe(0);
  const submitted = attempts[1].body;
  expect(submitted.activityId).toBe('objects');
  expect(submitted.answers).toEqual([{questionIndex:1,score:8,isUnknown:false}]);
});

test('对象公示与评优使用对象表格，选择只提交对象编号', async ({page}, testInfo) => {
  const calls = await mock(page);
  const object = {id:'object-1',objectId:'object-1',targetKind:'object',name:'报告厅',groupName:'场地',clauseIds:['merit'],finalScore:'80.000'};
  let selected = false;
  await page.route('**/api/getPublicResults', route => route.fulfill({json:{status:'success',targetKind:'object',groups:[{clauseId:'view',scopeType:'all_objects',displayMode:'score',members:[object]}]}}));
  await page.route('**/api/getPublicMeritList', route => route.fulfill({json:{status:'success',targetKind:'object',canDesignate:true,canViewMeritList:true,publicationId:'pub',clauses:[{id:'merit',ruleId:'rule',scopeType:'all_objects',quotaLimit:1}],designationCandidates:[object],meritList:selected?[{...object,clauseId:'merit'}]:[]}}));
  await page.route('**/api/submitMeritListDesignations', async route => {const body=route.request().postDataJSON();calls.push({name:'submitMeritListDesignations',body});selected=true;await route.fulfill({json:{status:'success'}});});
  await page.goto('/web/scoring/tasks?activityId=objects');
  await page.getByRole('tab',{name:homeCopy.text.results,exact:true}).click();
  await expect(page.locator('.result-member strong')).toHaveText('报告厅');
  await expect(page.locator('.result-member .person-link')).toHaveCount(0);
  await page.getByRole('tab',{name:homeCopy.text.meritList,exact:true}).click();
  await page.getByRole('button',{name:homeCopy.text.edit,exact:true}).click();
  await page.locator('.object-option').click();
  await page.getByRole('button',{name:personnelCopy.confirm,exact:true}).click();
  await expect(page.locator('.data-table tbody')).toContainText('报告厅');
  const submitted=calls.find(call=>call.name==='submitMeritListDesignations').body;
  expect(submitted.designationObjectIds).toEqual(['object-1']);expect(submitted.designationAssignmentIds).toBeUndefined();
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath('object-award.png'),fullPage:true});
});

test('ungrouped objects omit group headings and result summaries while table cells stay blank',async({page})=>{
  await mock(page);
  const objects=[{id:'ungrouped',objectId:'ungrouped',targetKind:'object',name:'Ungrouped object',groupName:'',finalScore:80},{id:'grouped',objectId:'grouped',targetKind:'object',name:'Named object',groupName:'Gallery',finalScore:90}];
  await page.route('**/api/getRateTargets',route=>route.fulfill({json:{status:'success',currentActivity:activities[1],scorer:{id:'scorer'},rule:{id:'rule'},targets:objects}}));
  await page.route('**/api/getPublicResults',route=>route.fulfill({json:{status:'success',targetKind:'object',groups:[{clauseId:'view',scopeType:'all_objects',displayMode:'score',members:objects}]}}));
  await page.route('**/api/getPublicMeritList',route=>route.fulfill({json:{status:'success',targetKind:'object',canDesignate:false,canViewMeritList:true,publicationId:'pub',clauses:[{id:'merit',ruleId:'rule',scopeType:'all_objects',quotaLimit:2}],meritList:objects.map(item=>({...item,clauseId:'merit'}))}}));
  await page.goto('/web/scoring/tasks?activityId=objects');
  await expect(page.locator('.target-card')).toHaveCount(2);
  await expect(page.locator('.target-group-label')).toHaveText('Gallery');
  await expect(page.getByText(extension.noGroup,{exact:true})).toHaveCount(0);
  await page.getByRole('tab',{name:homeCopy.text.results,exact:true}).click();
  const ungrouped=page.locator('.result-member').filter({hasText:'Ungrouped object'});
  await expect(ungrouped.locator(':scope > span')).toHaveCount(0);
  await expect(page.locator('.result-member').filter({hasText:'Named object'})).toContainText('Gallery');
  await page.getByRole('tab',{name:homeCopy.text.meritList,exact:true}).click();
  await expect(page.locator('.data-table tbody tr').filter({hasText:'Ungrouped object'}).locator('td').nth(1)).toHaveText('');
  await expect(page.locator('.data-table tbody tr').filter({hasText:'Named object'}).locator('td').nth(1)).toHaveText('Gallery');
  await expect(page.getByText(extension.noGroup,{exact:true})).toHaveCount(0);
});

test('object merit feedback and expanded selection leave both actions clear and reachable',async({page},info)=>{
  await mock(page);
  const objects=Array.from({length:19},(_,index)=>({
    id:'item-'+index,objectId:'item-'+index,targetKind:'object',name:'Artwork '+index,clauseIds:['merit'],
    groupName:index===0?'Hall':'Gallery',description:index===0?'External reference '.repeat(6):''
  }));
  const writes=[];
  await page.route('**/api/getPublicMeritList',route=>route.fulfill({json:{
    status:'success',targetKind:'object',canDesignate:true,canViewMeritList:true,publicationId:'pub',
    clauses:[{id:'merit',ruleId:'rule',scopeType:'all_objects',quotaLimit:1}],designationCandidates:objects,
    meritList:writes.length?[{...objects[0],clauseId:'merit'}]:[]
  }}));
  await page.route('**/api/submitMeritListDesignations',route=>{
    writes.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'success'}});
  });
  await page.goto('/web/scoring/tasks?activityId=objects');
  await page.getByRole('tab',{name:homeCopy.text.meritList,exact:true}).click();
  await page.getByRole('button',{name:homeCopy.text.edit,exact:true}).click();
  const dialog=page.getByRole('dialog');
  const confirm=dialog.getByRole('button',{name:personnelCopy.confirm,exact:true});
  await dialog.locator('.object-option').first().click();
  await dialog.getByLabel(extension.objectGroup).selectOption('Gallery');
  await expect(dialog.locator('.selection-filter .wrapping-select-value')).toHaveText('Gallery');
  await expect(dialog.locator('.object-option .chip-green').first()).toHaveText('Gallery');
  await dialog.getByRole('button',{name:personnelCopy.selectResults,exact:true}).click();
  await dialog.getByRole('button',{name:personnelCopy.expandSelected,exact:true}).click();
  await expect(dialog.locator('.selection-chosen > .chip')).toHaveCount(19);
  await confirm.click();
  await expect(dialog.getByRole('alert')).toHaveText(extension.selectFewerObjects.replace('{count}',18));
  expect(writes).toHaveLength(0);
  await dialog.locator('.dialog-body').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await expect(dialog.locator('.object-option').last()).toBeInViewport({ratio:1});
  await expect(confirm).toBeInViewport({ratio:1});
  expect(await dialog.evaluate(node=>{
    const [cancel,confirm]=[...node.querySelectorAll('.selection-footer .btn')].map(el=>el.getBoundingClientRect());
    const feedback=node.querySelector('[role=alert]').getBoundingClientRect();
    const body=node.querySelector('.dialog-body').getBoundingClientRect();
    return node.scrollWidth<=node.clientWidth && body.bottom<=feedback.top && feedback.bottom<cancel.top
      && cancel.right<confirm.left && confirm.right<=node.getBoundingClientRect().right && cancel.top===confirm.top;
  })).toBe(true);
  await dialog.screenshot({path:info.outputPath('object-quota-footer.png'),scale:'css'});
  const size = page.viewportSize();
  await page.setViewportSize({width:568,height:320});
  await expect(dialog.locator('.dialog-body .selection-chosen')).toBeVisible();
  await dialog.locator('.dialog-body').evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(dialog.locator('.object-option').last()).toBeInViewport({ratio:1});
  await expect(confirm).toBeInViewport({ratio:1});
  await page.screenshot({path:info.outputPath('short-picker.png')});
  await page.setViewportSize(size);
  await expect(dialog.locator('.dialog-body .selection-chosen')).toHaveCount(0);
  await dialog.getByRole('button',{name:batch.clearVisible,exact:true}).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.locator('.selection-chosen > .chip')).toHaveCount(1);
  await confirm.click();
  await expect(page.locator('.data-table tbody')).toContainText('Artwork 0');
  expect(writes).toMatchObject([{designationObjectIds:['item-0']}]);
});
