import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/authorization.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
const text = ui.configurationCopy, batch = text.batch;
const sources = [
  { id: 'source-a', kind: 'venue.purposes', name: 'Meeting', payload: { text: 'Meeting' }, sourceRevision: 'a'.repeat(64) },
  { id: 'source-b', kind: 'venue.purposes', name: 'Training', payload: { text: 'Training' }, sourceRevision: 'b'.repeat(64) },
  { id: 'source-c', kind: 'hr.departments', name: 'Department with a very long name for responsive layout', payload: { name: 'Department with a very long name for responsive layout' }, sourceRevision: 'c'.repeat(64) }
];
const entries = [
  { id: 'item-a', kind: 'venue.activityRules', name: 'Meeting', payload: { name: 'Meeting', sourceVenueName: 'Original venue', cycleType: 'monthly', cycleValues: { values: [4], periodMode: 'count', periodStartDate: '2026-11-01', repeatCount: 12 }, timeStart: '16:30', timeEnd: '18:30' } },
  { id: 'item-b', kind: 'hr.departments', name: 'Department', payload: { name: 'Department', description: 'All items stay together' } }
];
async function setup(page, options = {}) {
  await mockApi(page, { activeContextId: 'ctx-admin' });
  const capabilities = ['venue.purposes.share', 'venue.purposes.receive', 'venue.activityRules.share', 'venue.activityRules.receive', 'venue.bookingWindows.receive', 'hr.departments.share', 'hr.departments.receive', 'hr.identities.receive', 'hr.assignmentNatures.receive', 'authorization.schemes.share'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: { status: 'success', mode: 'enforced', organizationId: 'org-1', contextId: 'ctx-admin', role: 'admin', capabilities, grantedCapabilities: capabilities } }));
  const calls = [], state = { value: options.state || 'available', enabled: false }, rows = options.entries || entries;
  const record = () => ({ id: options.id || 'batch-a', version: 1, draftVersion: state.value === 'applied' ? 2 : 1, legacy: !!options.legacy,
    state: state.value, enabled: true, shareAvailable: true, sourceOrganizationName: 'Source organization', createdAt: '2026-11-29T08:15:00.000Z',
    targetOrganizations: options.targetOrganizations || [{ id: 'target-a', name: 'Target organization A', state: state.value }, { id: 'target-b', name: 'Target organization B', state: 'available' }],
    items: rows.map(item => ({ ...item, activation: options.activation ? { ...options.activation, enabled: state.enabled } : item.activation })) });
  await page.route('**/api/getOrganizationConfigurationBatchWorkspace', route => {
    const data = route.request().postDataJSON(); calls.push({ name: 'workspace', data });
    return route.fulfill({ json: { status: 'success', items: data.tab === 'source' ? (options.sources || sources) : [record()], organizations: [{ id: 'target-a', name: 'Target organization A' }, { id: 'target-b', name: 'Target organization B' }], next: '', maxItems: options.maxItems || 100, maxTargets: options.maxTargets || 100 } });
  });
  await page.route('**/api/getOrganizationConfigurationBatch', route => route.fulfill({ json: { status: 'success', ...record() } }));
  await page.route('**/api/getOrganizationConfigurationBatchCandidates', route => {
    const data = route.request().postDataJSON(), item = rows.find(entry => entry.id === data.itemId);
    const result = options.candidates?.[data.itemId] || (item?.kind.startsWith('venue.') ? { references: [{ token: 'venueId', kind: 'venue', label: 'Original venue' }], choices: { venue: [{ id: 'target-venue', name: 'Target venue' }] } } : { references: [], choices: {} });
    return route.fulfill({ json: { status: 'success', ...result } });
  });
  for (const [name, api] of [['share','shareOrganizationConfigurationBatch'],['receive','receiveOrganizationConfigurationBatch'],['apply','applyOrganizationConfigurationBatch'],['preview','previewOrganizationConfigurationBatch'],['enable','enableOrganizationConfigurationBatchItem'],['revoke','revokeOrganizationConfigurationBatch']]) {
    await page.route('**/api/' + api, route => {
      calls.push({ name, data: route.request().postDataJSON() });
      if (name === 'receive' && state.value === 'available') state.value = 'draft';
      if (name === 'apply') state.value = 'applied';
      if (name === 'enable') state.enabled = true;
      return route.fulfill({ json: { status: 'success', id: options.id || 'batch-a', legacy: !!options.legacy, previewToken: 'preview-a', canApply: true, identityPreviews: [] } });
    });
  }
  return { calls, state, record };
}
async function tab(page, value) { await page.getByRole('navigation').getByRole('button', { name: text[value], exact: true }).click(); }
async function receive(page) { await tab(page, 'incoming'); await page.locator('.copy-batch').getByRole('button', { name: batch.receive, exact: true }).click(); }
async function confirm(page, label = text.confirmCopy) { await page.getByRole('dialog').getByRole('button', { name: label, exact: true }).click(); }
async function preview(page) { await page.getByRole('button', { name: batch.preview, exact: true }).click(); }
async function apply(page) {
  if (await page.getByRole('button', { name: batch.preview, exact: true }).count()) {
    await preview(page); await expect(page.getByText(batch.previewReady,{exact:true})).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.getByRole('button', { name: batch.apply, exact: true }).click();
}
async function noOverflow(page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); }

test('receiving expands one complete batch across kinds and confirms all mappings together', async ({ page }) => {
  const { calls } = await setup(page); const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/web/admin/organization-copy'); await tab(page, 'incoming');
  await expect(page.getByLabel(text.kind, { exact: true })).toHaveCount(0);
  await page.getByLabel(batch.searchBatches).fill('Meeting'); await expect(page.locator('.copy-batch')).toHaveCount(1);
  await page.getByRole('button', { name: batch.expand, exact: true }).click();
  await expect(page.locator('.copy-batch-contents')).toContainText('Meeting'); await expect(page.locator('.copy-batch-contents')).toContainText('Department');
  await expect(page.getByText(batch.itemCount(2), { exact: false })).toBeVisible();
  await page.getByRole('button', { name: batch.receive, exact: true }).click();
  await expect(page.getByRole('button', { name: batch.preview, exact: true })).toBeDisabled();
  await expect(page.getByText(text.periodCount('2026-11-01', '00:00', 12), { exact: true })).toBeVisible();
  await expect(page.getByText(text.sharedNotice, { exact: true })).toBeVisible();
  await page.getByLabel('Original venue', { exact: true }).selectOption('target-venue'); await apply(page);
  await expect(page.getByRole('dialog')).toContainText(text.mapping('Original venue', 'Target venue'));
  await confirm(page,ui.cancel); expect(calls.filter(call => call.name === 'apply')).toHaveLength(0);
  await apply(page); await confirm(page); await expect(page.getByText(batch.applied, { exact: true })).toBeVisible();
  expect(calls.find(call => call.name === 'apply').data).toEqual({ id: 'batch-a', version: 1, legacy: false, previewToken: 'preview-a', items: [{ itemId: 'item-a', references: { venueId: 'target-venue' } }, { itemId: 'item-b', references: {} }] });
  await expect(page.locator('.toast')).toHaveCount(0);await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({ path: test.info().outputPath('organization-copy-batch.png'), fullPage: true, animations: 'disabled' }); await noOverflow(page); expect(errors).toEqual([]);
});

test('group selection preserves hidden selections and shares once to multiple recipients', async ({ page }) => {
  const { calls } = await setup(page); await page.goto('/web/admin/organization-copy');
  await page.locator('.copy-source-group').first().getByRole('button', { name: batch.selectGroup, exact: true }).click();
  await page.getByLabel(batch.searchSource).fill('Department'); await page.locator('.copy-controls').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await expect(page.getByText(batch.selectedItems(3), { exact: true })).toBeVisible(); await page.getByRole('button', { name: batch.shareSelected, exact: true }).click();
  await page.getByLabel(batch.searchOrganizations).fill('A'); await page.getByRole('button', { name: 'Target organization A', exact: true }).click();
  await page.getByLabel(batch.searchOrganizations).fill('B'); await page.locator('.copy-composer').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await expect(page.getByText(batch.selectedOrganizations(2), { exact: true })).toBeVisible(); await page.getByRole('button', { name: batch.confirmShare, exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(batch.shareConfirm(3,2)); await expect(page.getByRole('dialog')).toContainText('Target organization A'); await expect(page.getByRole('dialog')).toContainText('Target organization B'); await expect(page.getByLabel(batch.searchOrganizations)).toBeDisabled();
  await confirm(page,ui.cancel); expect(calls.filter(call => call.name === 'share')).toHaveLength(0);
  await page.getByRole('button', { name: batch.confirmShare, exact: true }).click(); await confirm(page,batch.confirmShare);
  await expect.poll(() => calls.filter(call => call.name === 'share').length).toBe(1);
  const data = calls.find(call => call.name === 'share').data; expect(data.items).toEqual(sources.map(item => ({ kind:item.kind,sourceRecordId:item.id,sourceRevision:item.sourceRevision }))); expect(data.targetOrganizationIds).toEqual(['target-a','target-b']); expect(data.requestId).toBeTruthy(); await noOverflow(page);
});

test('single shortcut leaves the existing multiselection intact when cancelled', async ({ page }) => {
  const { calls } = await setup(page); await page.goto('/web/admin/organization-copy'); await page.locator('.copy-source-choice').first().click();
  await page.locator('.copy-source-item').nth(2).getByRole('button', { name:batch.shareSingle,exact:true }).click(); await expect(page.locator('.copy-composer')).toContainText(batch.itemCount(1));
  await page.getByRole('button', { name:ui.cancel,exact:true }).click(); await expect(page.getByText(batch.selectedItems(1),{exact:true})).toBeVisible(); await expect(page.locator('.copy-source-choice').first()).toHaveAttribute('aria-pressed','true');
  await page.locator('.copy-source-item').nth(2).getByRole('button',{name:batch.shareSingle,exact:true}).click(); await page.getByRole('button',{name:'Target organization A',exact:true}).click(); await page.getByRole('button',{name:batch.confirmShare,exact:true}).click(); await confirm(page,batch.confirmShare);
  await expect.poll(()=>calls.filter(call=>call.name==='share').length).toBe(1); expect(calls.find(call=>call.name==='share').data.items).toHaveLength(1); expect(calls.find(call=>call.name==='share').data.items[0].sourceRecordId).toBe('source-c');
});

test('migrated formal roles share through the same single batch shortcut',async({page})=>{
  const role={id:'compat-rule-generated',kind:'authorization.schemes',name:'Migrated venue role',payload:{name:'Migrated venue role'},sourceRevision:'d'.repeat(64),compatibilityOnly:true};
  const {calls}=await setup(page,{sources:[role]}); await page.goto('/web/admin/organization-copy'); await page.getByRole('button',{name:batch.shareSingle,exact:true}).click();await page.getByRole('button',{name:'Target organization A',exact:true}).click();await page.getByRole('button',{name:batch.confirmShare,exact:true}).click();await confirm(page,batch.confirmShare);
  await expect.poll(()=>calls.filter(call=>call.name==='share').length).toBe(1);expect(calls.find(call=>call.name==='share').data.items[0]).toEqual({kind:role.kind,sourceRecordId:role.id,sourceRevision:role.sourceRevision});
});

test('booking limits remain a draft until all content is confirmed',async({page})=>{
  const rows=[{id:'window-a',kind:'venue.bookingWindows',name:'Original venue',payload:{name:'Original venue',open:{mode:'days',days:7},deadline:{mode:'duration',hours:1,minutes:30}}}];
  const {calls}=await setup(page,{entries:rows});await page.goto('/web/admin/organization-copy');await receive(page);
  await expect(page.getByText(text.windowNotice,{exact:true})).toBeVisible();await expect(page.getByText(text.summaryRow(text.bookingOpen,text.advanceDays(7)),{exact:true})).toBeVisible();await expect(page.getByText(text.summaryRow(text.bookingDeadline,text.advanceDuration(1,30)),{exact:true})).toBeVisible();
  await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);await confirm(page,ui.cancel);expect(calls.filter(call=>call.name==='apply')).toHaveLength(0);
});

test('applied shared rules require target confirmation before enabling',async({page})=>{
  const {calls}=await setup(page,{state:'applied',entries:[{id:'open-a',kind:'venue.openRules',payload:{name:'Original name'}}],activation:{revision:'a'.repeat(64),shared:true,venueName:'Target venue',payload:{name:'Current copy',cycleType:'daily',cycleValues:[],timeStart:'08:00',timeEnd:'22:00'}}});
  await page.goto('/web/admin/organization-copy');await tab(page,'drafts');await page.getByRole('button',{name:text.open,exact:true}).click();await page.getByRole('button',{name:text.enable,exact:true}).click();await expect(page.getByRole('dialog')).toContainText(text.enableSharedConfirm('Current copy','Target venue'));await confirm(page,ui.cancel);expect(calls.filter(call=>call.name==='enable')).toHaveLength(0);
  await page.getByRole('button',{name:text.enable,exact:true}).click();await confirm(page,text.enable);await expect(page.locator('.copy-detail-item').getByText(text.enabled,{exact:true})).toBeVisible();expect(calls.find(call=>call.name==='enable').data).toEqual({id:'batch-a',itemId:'open-a',revision:'a'.repeat(64),legacy:false});
});

test('all pages finish before searching and an empty authorized page keeps scanning',async({page})=>{
  const {record}=await setup(page);const requested=[];
  await page.route('**/api/getOrganizationConfigurationBatchWorkspace',route=>{const data=route.request().postDataJSON();requested.push(data.after);return route.fulfill({json:{status:'success',items:data.after==='next-b'?[record()]:[],next:data.after===''?'next-a':data.after==='next-a'?'next-b':''}});});
  await page.goto('/web/admin/organization-copy');await tab(page,'incoming');await page.getByLabel(batch.searchBatches).fill('Department');await expect(page.locator('.copy-batch')).toHaveCount(1);expect(requested.slice(-3)).toEqual(['','next-a','next-b']);
});

test('same-batch identity references require explicit conflict choice and a valid preview',async({page})=>{
  const rows=[{id:'nature-a',kind:'hr.assignmentNatures',name:'Nature',payload:{name:'Nature'}},{id:'identity-a',kind:'hr.identities',name:'Identity',payload:{name:'Identity',description:'Incoming description',natureReferences:[{id:'source-nature',name:'Source nature'}]}}];
  const {calls}=await setup(page,{entries:rows,candidates:{'identity-a':{references:[],choices:{nature:[{id:'batch:nature-a',batchItemId:'nature-a',name:'Nature'}]}}}});
  await page.route('**/api/previewOrganizationConfigurationBatch',route=>{const data=route.request().postDataJSON();calls.push({name:'preview',data});const choice=data.items.find(item=>item.itemId==='identity-a').references.descriptionChoice;return route.fulfill({json:{status:'success',previewToken:choice?'approved-token':'',canApply:!!choice,identityPreviews:[{itemId:'identity-a',mode:'merge',descriptionConflict:true,existingDescription:'Existing description',incomingDescription:'Incoming description',natureNames:['Nature']}]}});});
  await page.goto('/web/admin/organization-copy');await receive(page);await page.getByLabel('Source nature',{exact:true}).selectOption('batch:nature-a');await preview(page);await expect(page.getByText(relations.descriptionConflictTitle,{exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);expect(calls.filter(call=>call.name==='apply')).toHaveLength(0);
  await page.getByRole('button',{name:new RegExp(relations.useIncoming)}).click();await apply(page);await confirm(page);await expect.poll(()=>calls.filter(call=>call.name==='apply').length).toBe(1);const data=calls.find(call=>call.name==='apply').data;expect(data.previewToken).toBe('approved-token');expect(data.items[1].references).toEqual({natureIds:['batch:nature-a'],natureMapping:{'source-nature':'batch:nature-a'},descriptionChoice:'incoming'});
});

test('a failed application keeps every mapping and retries the whole batch',async({page})=>{
  const {calls,state}=await setup(page);let failed=false;
  await page.route('**/api/applyOrganizationConfigurationBatch',route=>{calls.push({name:'apply',data:route.request().postDataJSON()});if(!failed){failed=true;return route.fulfill({json:{status:'invalid_copy_reference'}});}state.value='applied';return route.fulfill({json:{status:'success',id:'batch-a'}});});
  await page.goto('/web/admin/organization-copy');await receive(page);await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);await confirm(page);await expect(page.getByRole('alert')).toBeVisible();await expect(page.getByLabel('Original venue',{exact:true})).toHaveValue('target-venue');await expect(page.locator('.copy-detail-item')).toHaveCount(2);
  await apply(page);await confirm(page);await expect(page.getByText(batch.applied,{exact:true})).toBeVisible();expect(calls.filter(call=>call.name==='apply')[0].data.items).toEqual(calls.filter(call=>call.name==='apply')[1].data.items);
});

test('revoking a share acts on every recipient and never on individual items',async({page})=>{
  const {calls}=await setup(page);await page.goto('/web/admin/organization-copy');await tab(page,'outgoing');await page.getByRole('button',{name:batch.expand,exact:true}).click();await expect(page.locator('.copy-batch-contents')).toContainText('Target organization A');await expect(page.locator('.copy-batch-contents')).toContainText('Target organization B');await page.getByRole('button',{name:text.revoke,exact:true}).click();await expect(page.getByRole('dialog')).toContainText(batch.revokeConfirm(2));await confirm(page,ui.cancel);expect(calls.filter(call=>call.name==='revoke')).toHaveLength(0);
  await page.getByRole('button',{name:text.revoke,exact:true}).click();await confirm(page,text.revoke);await expect.poll(()=>calls.filter(call=>call.name==='revoke').length).toBe(1);expect(calls.find(call=>call.name==='revoke').data).toEqual({id:'batch-a',version:1,legacy:false});
});

test('changing a mapping invalidates the preview and cannot apply using its old token',async({page})=>{
  const {calls}=await setup(page);await page.goto('/web/admin/organization-copy');await receive(page);const select=page.getByLabel('Original venue',{exact:true});await select.selectOption('target-venue');await preview(page);await expect(page.getByText(batch.previewReady,{exact:true})).toBeVisible();
  await select.selectOption('');await expect(page.getByText(batch.previewReady,{exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:batch.apply,exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:batch.preview,exact:true})).toBeDisabled();expect(calls.filter(call=>call.name==='apply')).toHaveLength(0);
  await select.selectOption('target-venue');await preview(page);expect(calls.filter(call=>call.name==='preview')).toHaveLength(2);
});

test('legacy single shares keep their identity through batch receipt and application',async({page})=>{
  const {calls,state}=await setup(page,{legacy:true,id:'old-share',entries:[{id:'old-share',kind:'venue.purposes',payload:{text:'Legacy purpose'}}]});
  await page.route('**/api/receiveOrganizationConfigurationBatch',route=>{calls.push({name:'receive',data:route.request().postDataJSON()});state.value='draft';return route.fulfill({json:{status:'success',id:'old-draft',legacy:true}});});
  await page.route('**/api/getOrganizationConfigurationBatch',route=>{expect(route.request().postDataJSON()).toEqual({id:'old-draft',legacy:true,tab:'drafts'});return route.fulfill({json:{status:'success',id:'old-draft',version:1,draftVersion:1,state:state.value,legacy:true,shareAvailable:true,items:[{id:'old-draft',kind:'venue.purposes',payload:{text:'Legacy purpose'}}]}});});
  await page.route('**/api/getOrganizationConfigurationBatchCandidates',route=>route.fulfill({json:{status:'success',references:[],choices:{}}}));
  await page.goto('/web/admin/organization-copy');await receive(page);await expect(page.getByText(batch.legacyNotice,{exact:true})).toBeVisible();await apply(page);await confirm(page);await expect(page.getByText(batch.applied,{exact:true})).toBeVisible();
  expect(calls.find(call=>call.name==='receive').data).toMatchObject({id:'old-share',legacy:true,version:1});expect(calls.find(call=>call.name==='apply').data).toMatchObject({id:'old-draft',legacy:true,items:[{itemId:'old-draft',references:{}}]});
});

test('source limits refuse excess selections without truncating or writing',async({page})=>{
  const {calls}=await setup(page,{maxItems:2,maxTargets:1});await page.goto('/web/admin/organization-copy');
  await page.locator('.copy-controls').getByRole('button',{name:batch.selectVisible,exact:true}).click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(batch.itemLimit(2));await expect(page.locator('.copy-composer')).toHaveCount(0);await expect(page.getByText(batch.selectedItems(3),{exact:true})).toBeVisible();
  await page.locator('.copy-source-item').first().getByRole('button',{name:batch.shareSingle,exact:true}).click();await page.locator('.copy-composer').getByRole('button',{name:batch.selectVisible,exact:true}).click();await page.getByRole('button',{name:batch.confirmShare,exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(batch.organizationLimit(1));await expect(page.getByText(batch.selectedOrganizations(2),{exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);expect(calls.filter(call=>call.name==='share')).toHaveLength(0);
});

test('consecutive candidate loading failures retain mappings from every group',async({page})=>{
  const rows=Array.from({length:5},(_,index)=>({...entries[0],id:'item-'+index,name:'Meeting '+index}));const {calls}=await setup(page,{entries:rows});
  await page.route('**/api/previewOrganizationConfigurationBatch',route=>route.fulfill({json:{status:'invalid_copy_reference'}}));
  await page.goto('/web/admin/organization-copy');await receive(page);await expect(page.locator('.copy-detail-item select')).toHaveCount(5);
  for(const select of await page.locator('.copy-detail-item select').all()) await select.selectOption('target-venue');await preview(page);await expect(page.getByRole('alert')).toBeVisible();
  let failures=0;await page.route('**/api/getOrganizationConfigurationBatchCandidates',route=>{if(route.request().postDataJSON().itemId==='item-4'&&failures<2){failures++;return route.fulfill({json:{status:'invalid_copy_reference'}});}return route.fallback();});
  for(let attempt=0;attempt<2;attempt++){await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect.poll(()=>failures).toBe(attempt+1);await expect(page.getByRole('alert')).toBeVisible();for(const select of await page.locator('.copy-detail-item select').all()) await expect(select).toHaveValue('target-venue');}
  await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);await expect(page.getByRole('button',{name:batch.preview,exact:true})).toBeEnabled();for(const select of await page.locator('.copy-detail-item select').all()) await expect(select).toHaveValue('target-venue');expect(calls.filter(call=>call.name==='apply')).toHaveLength(0);
});

test('outgoing status follows recipients and dictionary copies do not suggest activation',async({page})=>{
  const {state}=await setup(page,{entries:[entries[1]],targetOrganizations:[{id:'target-a',name:'Target organization A',state:'applied'}]});await page.goto('/web/admin/organization-copy');await tab(page,'outgoing');
  await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.sharing);await page.locator('.copy-controls').getByRole('button',{name:batch.available,exact:true}).click();await expect(page.locator('.copy-batch')).toHaveCount(0);
  await page.locator('.copy-controls').getByRole('button',{name:batch.applied,exact:true}).click();await expect(page.locator('.copy-batch')).toHaveCount(1);await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.sharing);
  state.value='applied';await tab(page,'drafts');await page.locator('.copy-batch').getByRole('button',{name:text.open,exact:true}).click();await expect(page.getByText(text.independent,{exact:true})).toBeVisible();await expect(page.getByText(batch.activationNotice,{exact:true})).toHaveCount(0);
});

for(const action of ['share','receive','apply','revoke','enable']) {
  test('unknown '+action+' result reloads authoritative state without replaying the write',async({page})=>{
    const options=action==='enable'?{state:'applied',entries:[entries[0]],activation:{enabled:false,revision:1,shared:true,venueName:'Target venue',payload:entries[0].payload}}:{};
    const {state,record}=await setup(page,options), writes=[];
    const api={share:'shareOrganizationConfigurationBatch',receive:'receiveOrganizationConfigurationBatch',apply:'applyOrganizationConfigurationBatch',revoke:'revokeOrganizationConfigurationBatch',enable:'enableOrganizationConfigurationBatchItem'}[action];
    await page.route('**/api/'+api,async route=>{
      writes.push(route.request().postDataJSON());
      if(action==='receive') state.value='draft';if(action==='apply') state.value='applied';if(action==='enable') state.enabled=true;
      if(action==='revoke') await page.route('**/api/getOrganizationConfigurationBatchWorkspace',next=>next.fulfill({json:{status:'success',items:[{...record(),enabled:false,state:'revoked'}],next:''}}));
      if(writes.length===1)return route.abort('connectionreset');return route.fulfill({json:{status:'success',id:'batch-a'}});
    });
    await page.goto('/web/admin/organization-copy');
    if(action==='share') {await page.locator('.copy-source-choice').first().click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();await page.getByRole('button',{name:'Target organization A',exact:true}).click();await page.getByRole('button',{name:batch.confirmShare,exact:true}).click();await confirm(page,batch.confirmShare);}
    if(action==='receive') await receive(page);
    if(action==='apply') {await receive(page);await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);await confirm(page);}
    if(action==='revoke') {await tab(page,'outgoing');await page.getByRole('button',{name:text.revoke,exact:true}).click();await confirm(page,text.revoke);}
    if(action==='enable') {await tab(page,'drafts');await page.getByRole('button',{name:text.open,exact:true}).click();await page.getByRole('button',{name:text.enable,exact:true}).click();await confirm(page,text.enable);}
    await expect(page.getByRole('alert')).toContainText(batch.resultUnknown);await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);expect(writes).toHaveLength(1);
    if(action==='share') {await expect(page.locator('.copy-composer')).toHaveCount(0);await expect(page.getByRole('navigation').getByRole('button',{name:text.outgoing,exact:true})).toHaveAttribute('aria-current','page');await expect(page.locator('.copy-batch')).toHaveCount(1);await tab(page,'source');await expect(page.locator('.copy-composer')).toBeVisible();await expect(page.getByRole('button',{name:'Target organization A',exact:true})).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:batch.confirmShare,exact:true}).click();await confirm(page,batch.confirmShare);await expect.poll(()=>writes.length).toBe(2);expect(writes[1].requestId).toBe(writes[0].requestId);expect(writes[1].items).toEqual(writes[0].items);expect(writes[1].targetOrganizationIds).toEqual(writes[0].targetOrganizationIds);}
    if(action==='receive') {await expect(page.getByRole('navigation').getByRole('button',{name:text.drafts,exact:true})).toHaveAttribute('aria-current','page');await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.draft);}
    if(action==='apply') await expect(page.getByText(batch.applied,{exact:true})).toBeVisible();
    if(action==='revoke') {await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.revoked);await expect(page.getByRole('button',{name:text.revoke,exact:true})).toHaveCount(0);}
    if(action==='enable') {await expect(page.getByRole('button',{name:text.enable,exact:true})).toHaveCount(0);await expect(page.getByText(text.enabled,{exact:true})).toBeVisible();}
  });
}

test('source selection and recipient controls remain usable at every viewport',async({page})=>{
  await setup(page);await page.goto('/web/admin/organization-copy');await expect(page.locator('.copy-source-item')).toHaveCount(3);
  const shortcutMetrics=await page.locator('.copy-source-item .btn-quiet').evaluateAll(nodes=>nodes.map(node=>{const range=document.createRange();range.selectNodeContents(node);const style=getComputedStyle(node);return {textHeight:range.getBoundingClientRect().height,lineHeight:parseFloat(style.lineHeight),height:node.getBoundingClientRect().height,minHeight:parseFloat(style.getPropertyValue('--ui-compact-height'))};}));
  for(const metrics of shortcutMetrics){expect(metrics.textHeight).toBeLessThanOrEqual(metrics.lineHeight+1);expect(metrics.height).toBeGreaterThanOrEqual(metrics.minHeight);expect(metrics.height).toBeLessThan(70);}
  const checkButtons=async()=>{
    const sizes=await page.locator('.copy-toolbar .btn, .copy-actions .btn').evaluateAll(nodes=>nodes.filter(node=>node.getBoundingClientRect().width).map(node=>{const rect=node.getBoundingClientRect(),style=getComputedStyle(node);return {x:rect.x,right:rect.right,width:rect.width,height:rect.height,align:style.alignItems,justify:style.justifyContent};}));
    for(const box of sizes){expect(box.height).toBeGreaterThanOrEqual(32);expect(box.height).toBeLessThan(90);expect(box.width).toBeGreaterThan(60);expect(box.align).toBe('center');expect(box.justify).toBe('center');expect(box.x).toBeGreaterThanOrEqual(0);expect(box.right).toBeLessThanOrEqual(page.viewportSize().width+1);}await noOverflow(page);
  };
  await checkButtons();await page.screenshot({path:test.info().outputPath('copy-batch-source.png'),fullPage:true,animations:'disabled'});
  await page.locator('.copy-controls').getByRole('button',{name:batch.selectVisible,exact:true}).click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();await page.locator('.copy-composer').getByRole('button',{name:batch.selectVisible,exact:true}).click();await checkButtons();await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:test.info().outputPath('copy-batch-recipients.png'),fullPage:true,animations:'disabled'});
});
