import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import authorization from '../../src/locales/zh-CN/shared/authorization.js';

test('identity merge previews and binds the chosen description before saving and reading back', async ({page}) => {
  await mockApi(page,{activeContextId:'ctx-admin'});
  await page.route('**/api/getMyAdminPermissions',r=>r.fulfill({json:{status:'success',organizationId:'org-1',adminLevel:'admin',permissions:{'hr.identities':true}}}));
  let rows=[{id:'i1',name:'Leader',description:'Original',natureIds:['staff'],version:3}],reads=0;
  const requests=[];
  await page.route('**/api/listIdentities',r=>{reads++;return r.fulfill({json:{status:'success',relationEnabled:true,identities:rows,natureOptions:[{id:'staff',name:'Staff'},{id:'liaison',name:'Liaison'}]}});});
  await page.route('**/api/listAssignmentNatures',r=>r.fulfill({json:{status:'success',list:[{id:'staff',name:'Staff'},{id:'liaison',name:'Liaison'}]}}));
  await page.route('**/api/saveIdentity',r=>{const body=r.request().postDataJSON();requests.push(body);if(body.preview)return r.fulfill({json:{status:'success',preview:{id:'i1',version:3,mode:'merge',natureIds:['staff','liaison'],addedNatureIds:['liaison'],removedNatureIds:[],descriptionConflict:true,existingDescription:'Original',incomingDescription:'Incoming',usages:[],impactToken:'frozen-preview'}}});rows=[{...rows[0],description:'Incoming',natureIds:['staff','liaison'],version:4}];return r.fulfill({json:{status:'success',id:'i1'}});});
  await page.goto('/web/admin?subApp=hr&tab=identities');
  await page.getByRole('button',{name:'Liaison',exact:true}).click();
  await page.getByLabel(ui.copy_827d50f428,{exact:true}).fill('Leader');
  await page.getByLabel(ui.copy_07d8551536,{exact:true}).fill('Incoming');
  await page.getByRole('button',{name:ui.copy_637d8a9907,exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog).toContainText(relations.mergeTitle);
  await expect(dialog.getByRole('button',{name:relations.mergeConfirm,exact:true})).toBeDisabled();
  expect(requests).toHaveLength(1);
  await dialog.getByRole('button',{name:new RegExp(relations.useIncoming)}).click();
  await dialog.getByRole('button',{name:relations.mergeConfirm,exact:true}).click();
  await expect.poll(()=>reads).toBe(2);
  expect(requests[1]).toMatchObject({natureIds:['liaison'],impactToken:'frozen-preview',mergeVersion:3,descriptionChoice:'incoming',forceDetach:false});
  await expect(page.locator('article')).toContainText('Incoming');
  await expect(page.locator('article')).toContainText('Staff · Liaison');
});

test('identity copy requires every nature mapping and rejects duplicates without merging', async ({page})=>{
  await mockApi(page,{activeContextId:'ctx-admin'});
  const text=authorization.configurationCopy,calls=[],preparations=[],retiredCalls=[];let state='available',reads=0;
  const capabilities=['hr.identities.receive','hr.identities.create','hr.departments.receive','hr.departments.create'];
  await page.route('**/api/getCurrentAuthorizationAccess',r=>r.fulfill({json:{status:'success',mode:'enforced',organizationId:'org-1',contextId:'ctx-admin',role:'admin',capabilities,grantedCapabilities:capabilities}}));
  const items=[{id:'identity',kind:'hr.identities',name:'Leader',payload:{name:'Leader',description:'Description',natureReferences:[{id:'source-staff',name:'Source staff'},{id:'source-liaison',name:'Source liaison'}]}},
    {id:'department',kind:'hr.departments',name:'Office',payload:{name:'Office'}}];
  const record=()=>({id:'batch',version:1,state,enabled:true,shareAvailable:true,sourceOrganizationName:'Source',items:items.map(item=>({...item,resultId:state==='applied'?'result-'+item.id:undefined}))});
  await page.route('**/api/getOrganizationConfigurationBatchWorkspace',r=>{reads++;return r.fulfill({json:{status:'success',items:[record()]}});});
  await page.route('**/api/prepareOrganizationConfigurationBatch',r=>{preparations.push(r.request().postDataJSON());return r.fulfill({json:{status:'success',batch:record(),editors:[
    {itemId:'identity',candidates:{references:[],choices:{nature:[{id:'target-staff',name:'Target staff'},{id:'target-liaison',name:'Target liaison'}]}},references:{}},
    {itemId:'department',candidates:{references:[],choices:{}},references:{}}
  ]}});});
  await page.route('**/api/copyOrganizationConfigurationBatch',r=>{
    calls.push(r.request().postDataJSON());
    if(calls.length===1)return r.fulfill({status:409,json:{status:'config_copy_duplicate',code:'config_copy_duplicate',copyItem:{kind:'hr.identities',name:'Leader'}}});
    state='applied';return r.fulfill({json:{status:'success',id:'batch'}});
  });
  for(const endpoint of ['receiveOrganizationConfigurationBatch','previewOrganizationConfigurationBatch','applyOrganizationConfigurationBatch','saveIdentity']) {
    await page.route('**/api/'+endpoint,r=>{retiredCalls.push(endpoint);return r.fulfill({status:400,json:{status:'invalid_request'}});});
  }
  await page.goto('/web/admin/organization-copy?kind=hr.identities');
  await expect(page.getByRole('heading',{name:text.incoming,exact:true})).toBeVisible();
  await expect(page.locator('nav.tabs')).toHaveCount(0);
  await page.locator('.copy-batch').getByRole('button',{name:text.batch.receive,exact:true}).click();
  const apply=page.getByRole('button',{name:text.batch.apply,exact:true});
  await expect(apply).toBeDisabled();
  await expect(page.getByRole('button',{name:text.batch.preview,exact:true})).toHaveCount(0);
  expect(calls).toHaveLength(0);
  await page.getByLabel('Source staff',{exact:true}).selectOption('target-staff');
  await expect(apply).toBeDisabled();
  expect(calls).toHaveLength(0);
  await page.getByLabel('Source liaison',{exact:true}).selectOption('target-liaison');
  await expect(apply).toBeEnabled();
  await page.getByLabel('Source staff',{exact:true}).selectOption('');
  await expect(apply).toBeDisabled();
  await page.getByLabel('Source staff',{exact:true}).selectOption('target-staff');
  await apply.click();
  await expect(page.getByRole('alert')).toContainText('Leader');
  await expect(page.getByRole('alert')).toContainText(authorization.resources['hr.identities']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(relations.copyMergeHelp('Leader'),{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Source staff',{exact:true})).toHaveValue('target-staff');
  await expect(page.getByLabel('Source liaison',{exact:true})).toHaveValue('target-liaison');
  expect(calls).toHaveLength(1);
  expect(state).toBe('available');
  const expectedItems=[{itemId:'identity',references:{natureIds:['target-staff','target-liaison'],natureMapping:{'source-staff':'target-staff','source-liaison':'target-liaison'}}},{itemId:'department',references:{}}];
  expect(calls[0]).toMatchObject({id:'batch',version:1,legacy:false,items:expectedItems});
  expect(calls[0].requestId).toBeTruthy();
  expect(calls[0].previewToken).toBeUndefined();
  expect(calls[0].items[0].references.descriptionChoice).toBeUndefined();
  const readsBefore=reads;
  await apply.click();
  await expect.poll(()=>reads).toBeGreaterThan(readsBefore);
  await expect(page.locator('.copy-batch .panel-head')).toContainText(text.batch.applied);
  expect(calls).toHaveLength(2);
  expect(calls[1]).toEqual(calls[0]);
  expect(preparations).toEqual([{id:'batch',legacy:false,tab:'incoming'}]);
  expect(retiredCalls).toEqual([]);
  await page.getByRole('button',{name:text.batch.expand,exact:true}).click();
  for(const button of await page.locator('.copy-category-toggle').all())await button.click();
  await expect(page.locator('.copy-batch-contents')).toContainText('Leader');
  await expect(page.locator('.copy-batch-contents')).toContainText('Office');
});
